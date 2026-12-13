const bcrypt = require('bcrypt');
const { Admin } = require('../../../models/Admin');
const tokens = require('./tokens');
const { AccessError } = require('./errors');

// The claims every access token carries. Route guards read role and
// departmentId from here without a database lookup.
const claimsFor = (admin) => ({
  id: String(admin._id),
  role: admin.role,
  departmentId: admin.departmentId ? String(admin.departmentId) : undefined,
  status: admin.status,
});

const issue = (admin) => ({ accessToken: tokens.sign(claimsFor(admin)), refreshToken: tokens.signRefresh(admin._id) });

// One answer for "no such email" and "wrong password", so the login form
// can't be used to find out which emails have accounts.
const INVALID = 'Invalid email or password';

// Compared against when the email is unknown, so both cases take about as long
// (otherwise the missing bcrypt step would give the answer away by timing).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

async function login({ email, password }) {
  const admin = await Admin.findOne({ email });
  const ok = await bcrypt.compare(password, admin ? admin.password : DUMMY_HASH);
  if (!admin || !ok) throw new AccessError(401, INVALID);
  // Only someone who knows the password learns the account is inactive.
  if (admin.status !== 'active') throw new AccessError(403, 'Account not active');
  return { admin, ...issue(admin) };
}

// Swaps a valid refresh token for new tokens. The Admin is re-read from the
// database, so a role change, deactivation or deletion takes effect here.
async function refresh(refreshToken) {
  let claims;
  try {
    claims = tokens.verifyRefresh(refreshToken);
  } catch {
    throw new AccessError(401, 'Session expired, please log in again');
  }
  const admin = await Admin.findById(claims.id);
  if (!admin || admin.status !== 'active') throw new AccessError(401, 'Session expired, please log in again');
  return { admin, ...issue(admin) };
}

module.exports = { login, refresh, claimsFor };
