// Who may invite whom (the invite chain), and turning an invite into an Admin.
//
//   Library Admin --invites--> one Head Admin per department
//   Head Admin    --invites--> Admins, into their own department only
//   Admin         --invites--> nobody
const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const { Admin } = require('../../../models/Admin');
const { Invite } = require('../../../models/Invite');
const { Department } = require('../../../models/Department');
const { domainEvents } = require('../events');
const { AccessError } = require('./errors');

const INVITE_TTL_MS = 24 * 60 * 60 * 1000;

// The database keeps only a hash of each invite token, the same way it keeps
// only a hash of each password. Someone who reads the invites collection
// still can't register with them.
const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

const sameId = (a, b) => String(a) === String(b);

// Works out the role and department an invite from `actor` would grant.
async function decideGrant(actor, requestedDepartmentId) {
  if (actor.role === 'LIBRARY_ADMIN') {
    if (!requestedDepartmentId) throw new AccessError(400, 'departmentId is required');
    if (!mongoose.isValidObjectId(requestedDepartmentId)) throw new AccessError(400, 'Invalid departmentId');
    if (!(await Department.exists({ _id: requestedDepartmentId }))) throw new AccessError(404, 'Department not found');

    // One Head Admin per department: an existing one, or an invite still
    // waiting to be used, blocks another.
    const taken =
      (await Admin.exists({ role: 'HEAD_ADMIN', departmentId: requestedDepartmentId })) ||
      (await Invite.exists({
        role: 'HEAD_ADMIN',
        departmentId: requestedDepartmentId,
        used: false,
        expiresAt: { $gt: new Date() },
      }));
    if (taken) throw new AccessError(409, 'This department already has a Head Admin or a pending Head Admin invite');

    return { role: 'HEAD_ADMIN', departmentId: requestedDepartmentId };
  }

  if (actor.role === 'HEAD_ADMIN') {
    if (requestedDepartmentId && !sameId(requestedDepartmentId, actor.departmentId)) {
      throw new AccessError(403, 'Head Admins can invite only into their own department');
    }
    return { role: 'ADMIN', departmentId: actor.departmentId };
  }

  throw new AccessError(403, 'Only the Library Admin and Head Admins can send invites');
}

// actor = the logged-in caller's token claims ({ id, role, departmentId }).
async function send(actor, { email, departmentId } = {}) {
  if (!email) throw new AccessError(400, 'Email is required');
  const grant = await decideGrant(actor, departmentId);

  if (await Admin.exists({ email })) throw new AccessError(409, 'An Admin with this email already exists');
  if (await Invite.exists({ email, used: false, expiresAt: { $gt: new Date() } })) {
    throw new AccessError(409, 'An invite for this email is already pending');
  }

  const token = crypto.randomBytes(32).toString('hex');
  // Save first, then announce. The old code emailed first, so a failed save
  // left someone holding a link that could never work.
  const invite = await Invite.create({
    email,
    tokenHash: hashToken(token),
    role: grant.role,
    departmentId: grant.departmentId,
    expiresAt: new Date(Date.now() + INVITE_TTL_MS),
    createdBy: actor.id,
  });

  try {
    await domainEvents.emit('InviteSent', {
      inviteId: String(invite._id),
      email,
      role: grant.role,
      departmentId: String(grant.departmentId),
      invitedBy: String(actor.id),
      token, // needed by the email handler to build the link; never stored
      expiresAt: invite.expiresAt,
    });
  } catch (error) {
    // The email didn't go out. Remove the invite so the inviter can simply
    // try again, instead of being told an invite is already pending.
    await Invite.deleteOne({ _id: invite._id });
    console.error('Invite email failed:', error.message);
    throw new AccessError(502, 'Could not send the invite email. Please try again.');
  }

  return invite;
}

async function register({ username, email, password, inviteToken } = {}) {
  if (!username || !email || !password || !inviteToken) throw new AccessError(400, 'Missing required fields');

  const tokenHash = hashToken(inviteToken);
  const live = { tokenHash, used: false, expiresAt: { $gt: new Date() } };

  const invite = await Invite.findOne(live);
  if (!invite) throw new AccessError(400, 'Invalid or expired invite');
  if (invite.email !== email) throw new AccessError(403, 'This invite was sent to a different email');
  if (await Admin.exists({ email })) throw new AccessError(409, 'An Admin with this email already exists');

  // Claim the invite atomically: only one request can flip used false -> true,
  // so two simultaneous registrations with the same link can't both succeed.
  const claimed = await Invite.findOneAndUpdate({ ...live, email }, { used: true, usedAt: new Date() }, { new: true });
  if (!claimed) throw new AccessError(400, 'Invalid or expired invite');

  let admin;
  try {
    admin = await Admin.create({
      username,
      email,
      password: await bcrypt.hash(password, 10),
      role: claimed.role,
      departmentId: claimed.departmentId,
      status: 'active',
    });
  } catch (error) {
    // Give the invite back, so a failed save doesn't burn it.
    await Invite.updateOne({ _id: claimed._id }, { used: false, $unset: { usedAt: 1 } });
    if (error.code === 11000) throw new AccessError(409, 'An Admin with this email already exists');
    throw error;
  }

  await domainEvents.emit('AdminJoined', {
    adminId: String(admin._id),
    email,
    role: admin.role,
    departmentId: String(admin.departmentId),
    invitedBy: String(claimed.createdBy),
  });

  return admin;
}

module.exports = { send, register, hashToken };
