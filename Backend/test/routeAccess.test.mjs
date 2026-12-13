import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import request from 'supertest';
import { require, connectTestDB, clearDB, disconnectTestDB } from './helpers.mjs';

const { app } = require('../src/app');
const { Department } = require('../models/Department');
const { tokens } = require('../src/modules/access');

beforeAll(connectTestDB);
afterEach(clearDB);
afterAll(disconnectTestDB);

const bearer = (role, departmentId) =>
  `Bearer ${tokens.sign({ id: '64b000000000000000000001', role, departmentId, status: 'active' })}`;

describe('department routes', () => {
  it('anyone can list departments', async () => {
    await Department.create({ name: 'CSE' });
    const res = await request(app).get('/api/depts');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
  });

  it('only the Library Admin can create, rename or delete a department', async () => {
    const anon = await request(app).post('/api/depts').send({ name: 'CSE' });
    expect(anon.status).toBe(401);

    const dept = await Department.create({ name: 'ECE' });
    for (const role of ['ADMIN', 'HEAD_ADMIN']) {
      const auth = bearer(role, dept._id);
      expect((await request(app).post('/api/depts').set('Authorization', auth).send({ name: 'CSE' })).status).toBe(403);
      expect((await request(app).put(`/api/depts/${dept._id}`).set('Authorization', auth).send({ name: 'X' })).status).toBe(403);
      expect((await request(app).delete(`/api/depts/${dept._id}`).set('Authorization', auth)).status).toBe(403);
    }

    const lib = bearer('LIBRARY_ADMIN');
    expect((await request(app).post('/api/depts').set('Authorization', lib).send({ name: 'CSE' })).status).toBe(201);
    expect((await request(app).put(`/api/depts/${dept._id}`).set('Authorization', lib).send({ name: 'EEE' })).status).toBe(200);
    expect((await request(app).delete(`/api/depts/${dept._id}`).set('Authorization', lib)).status).toBe(200);
  });
});

describe('person routes', () => {
  it('anonymous callers and the Library Admin cannot write Persons', async () => {
    expect((await request(app).post('/api/people').send({ name: 'A' })).status).toBe(401);
    expect((await request(app).delete('/api/people/64b000000000000000000002')).status).toBe(401);
    const lib = bearer('LIBRARY_ADMIN');
    expect((await request(app).post('/api/people').set('Authorization', lib).send({ name: 'A' })).status).toBe(403);
    expect((await request(app).put('/api/people/64b000000000000000000002').set('Authorization', lib).send({ name: 'A' })).status).toBe(403);
    expect((await request(app).delete('/api/people/64b000000000000000000002').set('Authorization', lib)).status).toBe(403);
  });

  it('Admins and Head Admins get past the role check', async () => {
    const dept = await Department.create({ name: 'CSE' });
    for (const role of ['ADMIN', 'HEAD_ADMIN']) {
      const res = await request(app).delete('/api/people/64b000000000000000000002').set('Authorization', bearer(role, dept._id));
      expect([200, 404]).toContain(res.status);
    }
  });

  it('anyone can still read Persons', async () => {
    expect((await request(app).get('/api/people')).status).toBe(200);
  });
});
