// Ticket 08: the login token lives in an httpOnly cookie (ADR 0005).
// Page scripts can't read it, so an XSS bug can't steal it. The access cookie
// lasts 15 minutes; a refresh cookie, sent only to /api/auth/refresh, gets a
// new one and re-reads the Admin from the database each time.
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { require, connectTestDB, clearDB, disconnectTestDB } from './helpers.mjs';

const { app } = require('../src/app');
const { Admin } = require('../models/Admin');
const { Department } = require('../models/Department');
const { tokens } = require('../src/modules/access');

beforeAll(connectTestDB);
afterEach(clearDB);
afterAll(disconnectTestDB);

const PASSWORD = 'correct horse battery staple';

async function makeAdmin(extra = {}) {
  const dept = await Department.create({ name: 'CSE' });
  return Admin.create({
    username: 'Staff',
    email: 'staff@nitt.edu',
    password: await bcrypt.hash(PASSWORD, 4),
    role: 'ADMIN',
    departmentId: dept._id,
    status: 'active',
    ...extra,
  });
}

// Parses Set-Cookie headers into { name: { value, attrs } }.
function cookiesOf(res) {
  const out = {};
  for (const line of res.headers['set-cookie'] || []) {
    const [pair, ...attrs] = line.split(';').map((s) => s.trim());
    const [name, ...rest] = pair.split('=');
    out[name] = { value: rest.join('='), attrs: attrs.map((a) => a.toLowerCase()) };
  }
  return out;
}

const login = (body = { email: 'staff@nitt.edu', password: PASSWORD }) =>
  request(app).post('/api/auth/login').send(body);

describe('logging in', () => {
  it('sets httpOnly, Secure, SameSite=Strict cookies and puts no token in the body', async () => {
    await makeAdmin();
    const res = await login();

    expect(res.status).toBe(200);
    expect(res.body.token).toBeUndefined();
    expect(res.body.admin).toMatchObject({ email: 'staff@nitt.edu', role: 'ADMIN' });

    const { access_token: access, refresh_token: refresh } = cookiesOf(res);
    for (const c of [access, refresh]) {
      expect(c).toBeDefined();
      expect(c.attrs).toContain('httponly');
      expect(c.attrs).toContain('secure');
      expect(c.attrs).toContain('samesite=strict');
    }
    expect(access.attrs).toContain('path=/api');
    expect(access.attrs).toContain('max-age=900');
    // The refresh cookie is sent to one route only.
    expect(refresh.attrs).toContain('path=/api/auth/refresh');
  });

  it('the access token lasts 15 minutes', async () => {
    await makeAdmin();
    const { access_token: access } = cookiesOf(await login());
    const claims = tokens.verify(access.value);
    expect(claims.exp - claims.iat).toBe(15 * 60);
  });
});

describe('using the session', () => {
  it('the access cookie authenticates requests, and /me says who is logged in', async () => {
    const admin = await makeAdmin();
    const agent = request.agent(app);
    // Supertest's agent drops Secure cookies over plain http, so pass it on by hand.
    const { access_token: access } = cookiesOf(await agent.post('/api/auth/login').send({ email: admin.email, password: PASSWORD }));

    const me = await request(app).get('/api/auth/me').set('Cookie', `access_token=${access.value}`);
    expect(me.status).toBe(200);
    expect(me.body.admin).toMatchObject({ id: String(admin._id), role: 'ADMIN', departmentId: String(admin.departmentId) });
  });

  it('/me without a cookie is 401', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
  });

  it('a refresh token cannot be used as an access token', async () => {
    await makeAdmin();
    const { refresh_token: refresh } = cookiesOf(await login());
    const res = await request(app).get('/api/auth/me').set('Cookie', `access_token=${refresh.value}`);
    expect(res.status).toBe(401);
  });

  it('an access token cannot be used to refresh', async () => {
    await makeAdmin();
    const { access_token: access } = cookiesOf(await login());
    const res = await request(app).post('/api/auth/refresh').set('Cookie', `refresh_token=${access.value}`);
    expect(res.status).toBe(401);
  });
});

describe('refreshing', () => {
  it('gives a fresh access cookie and a rotated refresh cookie', async () => {
    await makeAdmin();
    const { refresh_token: refresh } = cookiesOf(await login());

    const res = await request(app).post('/api/auth/refresh').set('Cookie', `refresh_token=${refresh.value}`);

    expect(res.status).toBe(200);
    const fresh = cookiesOf(res);
    expect(tokens.verify(fresh.access_token.value).role).toBe('ADMIN');
    expect(fresh.refresh_token).toBeDefined();
  });

  it('picks up role changes from the database', async () => {
    const admin = await makeAdmin();
    const { refresh_token: refresh } = cookiesOf(await login());
    await Admin.updateOne({ _id: admin._id }, { role: 'HEAD_ADMIN' });

    const res = await request(app).post('/api/auth/refresh').set('Cookie', `refresh_token=${refresh.value}`);
    expect(tokens.verify(cookiesOf(res).access_token.value).role).toBe('HEAD_ADMIN');
  });

  it('refuses a deactivated Admin, so deactivation takes effect within 15 minutes', async () => {
    const admin = await makeAdmin();
    const { refresh_token: refresh } = cookiesOf(await login());
    await Admin.updateOne({ _id: admin._id }, { status: 'pending' });

    const res = await request(app).post('/api/auth/refresh').set('Cookie', `refresh_token=${refresh.value}`);
    expect(res.status).toBe(401);
  });

  it('refuses a deleted Admin', async () => {
    const admin = await makeAdmin();
    const { refresh_token: refresh } = cookiesOf(await login());
    await Admin.deleteOne({ _id: admin._id });

    const res = await request(app).post('/api/auth/refresh').set('Cookie', `refresh_token=${refresh.value}`);
    expect(res.status).toBe(401);
  });

  it('without a refresh cookie is 401', async () => {
    expect((await request(app).post('/api/auth/refresh')).status).toBe(401);
  });
});

describe('logging out', () => {
  it('clears both cookies', async () => {
    const res = await request(app).post('/api/auth/logout');
    expect(res.status).toBe(200);
    const { access_token: access, refresh_token: refresh } = cookiesOf(res);
    expect(access.value).toBe('');
    expect(refresh.value).toBe('');
    expect(refresh.attrs).toContain('path=/api/auth/refresh');
  });
});
