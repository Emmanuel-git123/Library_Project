import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach } from 'vitest';
import request from 'supertest';
import { require, connectTestDB, clearDB, disconnectTestDB } from './helpers.mjs';

const { app } = require('../src/app');
const { Department } = require('../models/Department');
const { Admin } = require('../models/Admin');
const { Invite } = require('../models/Invite');
const { tokens, mailer } = require('../src/modules/access');
const { domainEvents } = require('../src/modules/events');
const { seedLibraryAdmin } = require('../scripts/seed-library-admin');

beforeAll(connectTestDB);
afterAll(disconnectTestDB);

// Every email goes to an in-memory inbox instead of a real mail server.
let inbox;
let events;
let stopListening;
beforeEach(() => {
  inbox = [];
  mailer.useTransport(async (msg) => { inbox.push(msg); });
  events = [];
  stopListening = domainEvents.onAny((name, payload) => events.push({ name, payload }));
});
afterEach(async () => {
  stopListening();
  await clearDB();
});

const PASSWORD = 'correct horse battery staple';

async function libraryAdmin() {
  const admin = await seedLibraryAdmin({ email: 'library@nitt.edu', password: PASSWORD, username: 'Library' });
  return { admin, token: tokens.sign({ id: admin._id, role: admin.role, status: admin.status }) };
}

// Creates an Admin straight in the database (no invite) for tests that only
// need someone of a given role to exist.
async function makeAdmin(role, departmentId, email) {
  const admin = await Admin.create({ username: email, email, password: 'x', role, departmentId, status: 'active' });
  return { admin, token: tokens.sign({ id: admin._id, role, departmentId, status: 'active' }) };
}

// The invite link's raw token only ever leaves the server in the email.
const tokenFromEmail = (msg) => new URL(msg.html.match(/href="([^"]+)"/)[1]).searchParams.get('inviteToken');

const invite = (token, body) =>
  request(app).post('/api/auth/invites').set('Authorization', `Bearer ${token}`).send(body);

const register = (body) => request(app).post('/api/auth/register').send(body);

describe('Library Admin invites a Head Admin', () => {
  it('creates a HEAD_ADMIN invite for the chosen department and emails it', async () => {
    const cse = await Department.create({ name: 'CSE' });
    const { token } = await libraryAdmin();

    const res = await invite(token, { email: 'hod.cse@nitt.edu', departmentId: cse._id });

    expect(res.status).toBe(201);
    const stored = await Invite.findOne({ email: 'hod.cse@nitt.edu' });
    expect(stored.role).toBe('HEAD_ADMIN');
    expect(String(stored.departmentId)).toBe(String(cse._id));
    expect(inbox).toHaveLength(1);
    expect(inbox[0].to).toBe('hod.cse@nitt.edu');
    // Only a hash of the token is stored, never the token itself.
    expect(stored.tokenHash).not.toBe(tokenFromEmail(inbox[0]));
    expect(events.map((e) => e.name)).toContain('InviteSent');
  });

  it('requires a department that exists', async () => {
    const { token } = await libraryAdmin();
    const missing = await invite(token, { email: 'hod@nitt.edu' });
    expect(missing.status).toBe(400);
    const unknown = await invite(token, { email: 'hod@nitt.edu', departmentId: '64b000000000000000000000' });
    expect(unknown.status).toBe(404);
  });

  it('allows only one Head Admin per department', async () => {
    const cse = await Department.create({ name: 'CSE' });
    const { token } = await libraryAdmin();

    expect((await invite(token, { email: 'a@nitt.edu', departmentId: cse._id })).status).toBe(201);
    // A pending HoD invite blocks a second one...
    expect((await invite(token, { email: 'b@nitt.edu', departmentId: cse._id })).status).toBe(409);

    // ...and so does an existing HoD.
    const ece = await Department.create({ name: 'ECE' });
    await makeAdmin('HEAD_ADMIN', ece._id, 'hod.ece@nitt.edu');
    expect((await invite(token, { email: 'c@nitt.edu', departmentId: ece._id })).status).toBe(409);
  });
});

describe('when the invite email fails', () => {
  it('answers 502 and removes the invite so it can be sent again', async () => {
    const cse = await Department.create({ name: 'CSE' });
    const { token } = await makeAdmin('HEAD_ADMIN', cse._id, 'hod@nitt.edu');
    mailer.useTransport(async () => { throw new Error('mail server down'); });

    const res = await invite(token, { email: 'staff@nitt.edu' });

    expect(res.status).toBe(502);
    expect(await Invite.countDocuments()).toBe(0);

    mailer.useTransport(async (msg) => { inbox.push(msg); });
    expect((await invite(token, { email: 'staff@nitt.edu' })).status).toBe(201);
  });
});

describe('Head Admin invites Admins', () => {
  it('invites an ADMIN into their own department', async () => {
    const cse = await Department.create({ name: 'CSE' });
    const { token } = await makeAdmin('HEAD_ADMIN', cse._id, 'hod@nitt.edu');

    const res = await invite(token, { email: 'staff@nitt.edu' });

    expect(res.status).toBe(201);
    const stored = await Invite.findOne({ email: 'staff@nitt.edu' });
    expect(stored.role).toBe('ADMIN');
    expect(String(stored.departmentId)).toBe(String(cse._id));
  });

  it("can't invite into another department", async () => {
    const cse = await Department.create({ name: 'CSE' });
    const ece = await Department.create({ name: 'ECE' });
    const { token } = await makeAdmin('HEAD_ADMIN', cse._id, 'hod@nitt.edu');

    const res = await invite(token, { email: 'staff@nitt.edu', departmentId: ece._id });

    expect(res.status).toBe(403);
    expect(await Invite.countDocuments()).toBe(0);
    expect(inbox).toHaveLength(0);
  });
});

describe('who may not invite', () => {
  it('an Admin cannot invite at all', async () => {
    const cse = await Department.create({ name: 'CSE' });
    const { token } = await makeAdmin('ADMIN', cse._id, 'staff@nitt.edu');
    const res = await invite(token, { email: 'x@nitt.edu' });
    expect(res.status).toBe(403);
    expect(await Invite.countDocuments()).toBe(0);
  });

  it('an anonymous caller gets 401', async () => {
    const res = await request(app).post('/api/auth/invites').send({ email: 'x@nitt.edu' });
    expect(res.status).toBe(401);
  });
});

describe('registering with an invite', () => {
  async function invitedStaff() {
    const cse = await Department.create({ name: 'CSE' });
    const { token } = await makeAdmin('HEAD_ADMIN', cse._id, 'hod@nitt.edu');
    await invite(token, { email: 'staff@nitt.edu' });
    return { cse, inviteToken: tokenFromEmail(inbox.at(-1)) };
  }

  it("gives the new Admin the invite's role and department", async () => {
    const { cse, inviteToken } = await invitedStaff();

    const res = await register({ username: 'Staff', email: 'staff@nitt.edu', password: PASSWORD, inviteToken });

    expect(res.status).toBe(201);
    const admin = await Admin.findOne({ email: 'staff@nitt.edu' });
    expect(admin.role).toBe('ADMIN');
    expect(String(admin.departmentId)).toBe(String(cse._id));
    expect(events.map((e) => e.name)).toContain('AdminJoined');

    // The login token carries the role and department for later checks.
    const login = await request(app).post('/api/auth/login').send({ email: 'staff@nitt.edu', password: PASSWORD });
    expect(login.status).toBe(200);
    const accessCookie = login.headers['set-cookie'].find((c) => c.startsWith('access_token='));
    const claims = tokens.verify(accessCookie.split(';')[0].slice('access_token='.length));
    expect(claims.role).toBe('ADMIN');
    expect(claims.departmentId).toBe(String(cse._id));
  });

  it('makes a Head Admin from a Library Admin invite', async () => {
    const cse = await Department.create({ name: 'CSE' });
    const { token } = await libraryAdmin();
    await invite(token, { email: 'hod@nitt.edu', departmentId: cse._id });

    const res = await register({ username: 'HoD', email: 'hod@nitt.edu', password: PASSWORD, inviteToken: tokenFromEmail(inbox[0]) });

    expect(res.status).toBe(201);
    const hod = await Admin.findOne({ email: 'hod@nitt.edu' });
    expect(hod.role).toBe('HEAD_ADMIN');
    expect(String(hod.departmentId)).toBe(String(cse._id));
  });

  it('rejects an invite that was already used', async () => {
    const { inviteToken } = await invitedStaff();
    const body = { username: 'Staff', email: 'staff@nitt.edu', password: PASSWORD, inviteToken };
    expect((await register(body)).status).toBe(201);

    const again = await register({ ...body, username: 'Again' });
    expect(again.status).toBe(400);
    expect(await Admin.countDocuments({ email: 'staff@nitt.edu' })).toBe(1);
  });

  it('rejects an expired invite', async () => {
    const { inviteToken } = await invitedStaff();
    await Invite.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });

    const res = await register({ username: 'Staff', email: 'staff@nitt.edu', password: PASSWORD, inviteToken });

    expect(res.status).toBe(400);
    expect(await Admin.countDocuments({ email: 'staff@nitt.edu' })).toBe(0);
  });

  it('rejects an invite used with a different email, and leaves it usable', async () => {
    const { inviteToken } = await invitedStaff();

    const wrong = await register({ username: 'X', email: 'someone.else@nitt.edu', password: PASSWORD, inviteToken });
    expect(wrong.status).toBe(403);

    const right = await register({ username: 'Staff', email: 'staff@nitt.edu', password: PASSWORD, inviteToken });
    expect(right.status).toBe(201);
  });

  it('rejects a made-up token', async () => {
    const res = await register({ username: 'X', email: 'x@nitt.edu', password: PASSWORD, inviteToken: 'nope' });
    expect(res.status).toBe(400);
  });
});
