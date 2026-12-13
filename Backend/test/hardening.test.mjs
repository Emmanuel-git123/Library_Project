// Ticket 08: hardening quick wins.
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { require, connectTestDB, clearDB, disconnectTestDB } from './helpers.mjs';
import { makeDepartment, makePerson, thesisFields, author, supervisor } from './fixtures.mjs';
import { tokens } from './auth.mjs';

const { app, buildApp } = require('../src/app');
const { Thesis, Person } = require('../src/modules/catalogue');
const { Admin } = require('../models/Admin');
const { storage } = require('../src/modules/ingestion');

beforeAll(connectTestDB);
afterEach(async () => {
  vi.restoreAllMocks();
  await clearDB();
});
afterAll(disconnectTestDB);

const PASSWORD = 'correct horse battery staple';

async function makeAdmin(email = 'staff@nitt.edu') {
  const dept = await makeDepartment();
  return Admin.create({
    username: 'Staff',
    email,
    password: await bcrypt.hash(PASSWORD, 4),
    role: 'ADMIN',
    departmentId: dept._id,
    status: 'active',
  });
}

const asAdminOf = (departmentId) =>
  `Bearer ${tokens.admin({ departmentId: String(departmentId) })}`;

describe('GET /api/health', () => {
  it('reports the API and database as up', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'up' });
  });
});

describe('central error handling', () => {
  it('answers malformed JSON with 400, not 500', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/json/i);
  });

  it('answers an unknown API route with a JSON 404', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.message).toBeDefined();
  });

  it('rejects a non-PDF upload with 400', async () => {
    const dept = await makeDepartment();
    const res = await request(app)
      .post('/api/thesis/extract')
      .set('Authorization', asAdminOf(dept._id))
      .attach('pdf', Buffer.from('hello'), { filename: 'a.txt', contentType: 'text/plain' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/pdf/i);
  });

  it('never leaks internal error details', async () => {
    vi.spyOn(Thesis, 'find').mockImplementation(() => {
      throw new Error('secret connection string mongodb://user:pw@host');
    });
    const res = await request(app).get('/api/thesis');
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toMatch(/secret|mongodb:/);
  });
});

describe('request validation', () => {
  it('rejects a login without an email, listing what is wrong', async () => {
    const res = await request(app).post('/api/auth/login').send({ password: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.issues.map((i) => i.path)).toContain('email');
  });

  it('rejects a Person with a bad department id', async () => {
    const dept = await makeDepartment();
    const res = await request(app)
      .post('/api/people')
      .set('Authorization', asAdminOf(dept._id))
      .send({ name: 'A', departmentId: 'not-an-id' });
    expect(res.status).toBe(400);
  });

  it('a thesis edit changes only the validated fields it was given', async () => {
    const dept = await makeDepartment();
    const student = await makePerson(dept._id, 'Asha');
    const thesis = await Thesis.create(thesisFields(dept._id, [author(student)]));

    const res = await request(app)
      .put(`/api/thesis/${thesis._id}`)
      .set('Authorization', asAdminOf(dept._id))
      .send({ title: 'New title', status: 'draft', pdfUrl: 'evil', abstract: undefined });

    expect(res.status).toBe(200);
    const stored = await Thesis.findById(thesis._id).lean();
    expect(stored.title).toBe('New title');
    expect(stored.abstract).toBe('Short abstract.');
    expect(stored.status).toBe('published');
    expect(stored.pdfUrl).toBe('thesis_pdfs/x.pdf');
  });

  it('rejects a thesis edit with a year that is not a number', async () => {
    const dept = await makeDepartment();
    const student = await makePerson(dept._id, 'Asha');
    const thesis = await Thesis.create(thesisFields(dept._id, [author(student)]));
    const res = await request(app)
      .put(`/api/thesis/${thesis._id}`)
      .set('Authorization', asAdminOf(dept._id))
      .send({ year: 'soon' });
    expect(res.status).toBe(400);
  });

  it('a Person edit does not wipe fields it was not given', async () => {
    const dept = await makeDepartment();
    const person = await makePerson(dept._id, 'Asha', { rollNumber: '401120052' });
    const res = await request(app)
      .put(`/api/people/${person._id}`)
      .set('Authorization', asAdminOf(dept._id))
      .send({ name: 'Asha Rao' });
    expect(res.status).toBe(200);
    const stored = await Person.findById(person._id).lean();
    expect(stored).toMatchObject({ name: 'Asha Rao', rollNumber: '401120052' });
  });

  it('rejects a department without a name', async () => {
    const res = await request(app)
      .post('/api/depts')
      .set('Authorization', `Bearer ${tokens.admin({ role: 'LIBRARY_ADMIN' })}`)
      .send({});
    expect(res.status).toBe(400);
  });
});

describe('login', () => {
  it('gives the same answer for an unknown email and a wrong password', async () => {
    await makeAdmin();
    const unknown = await request(app).post('/api/auth/login').send({ email: 'nobody@nitt.edu', password: PASSWORD });
    const wrong = await request(app).post('/api/auth/login').send({ email: 'staff@nitt.edu', password: 'wrong' });

    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
    expect(unknown.body.message).toBe('Invalid email or password');
  });

  it('is rate-limited per address after repeated failures', async () => {
    const limited = buildApp({ authRateLimit: { limit: 3 } });
    const attempt = () => request(limited).post('/api/auth/login').send({ email: 'x@nitt.edu', password: 'bad' });
    for (let i = 0; i < 3; i += 1) expect((await attempt()).status).toBe(401);
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/too many/i);
  });

  it('does not count successful logins against the limit', async () => {
    await makeAdmin();
    const limited = buildApp({ authRateLimit: { limit: 2 } });
    for (let i = 0; i < 4; i += 1) {
      const res = await request(limited).post('/api/auth/login').send({ email: 'staff@nitt.edu', password: PASSWORD });
      expect(res.status).toBe(200);
    }
  });
});

describe('pagination', () => {
  async function archiveMany(n) {
    const dept = await makeDepartment();
    const student = await makePerson(dept._id, 'Asha');
    await Thesis.insertMany(
      Array.from({ length: n }, (_, i) => thesisFields(dept._id, [author(student)], { title: `T${i}`, year: 2000 + i })),
    );
    return { dept, student };
  }

  it('pages the thesis list, newest year first, and says how many there are', async () => {
    await archiveMany(5);
    const res = await request(app).get('/api/thesis?page=2&limit=2');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ page: 2, limit: 2, total: 5, totalPages: 3, count: 2 });
    expect(res.body.required_thesis.map((t) => t.year)).toEqual([2002, 2001]);
  });

  it('defaults to 20 per page and caps the page size at 100', async () => {
    await archiveMany(25);
    expect((await request(app).get('/api/thesis')).body.count).toBe(20);
    expect((await request(app).get('/api/thesis?limit=1000')).status).toBe(400);
  });

  it('pages the Person list', async () => {
    const dept = await makeDepartment();
    for (const name of ['C', 'A', 'B']) await makePerson(dept._id, name);
    const res = await request(app).get('/api/people?limit=2');
    expect(res.body).toMatchObject({ total: 3, page: 1, limit: 2, count: 2 });
    expect(res.body.people.map((p) => p.name)).toEqual(['A', 'B']);
  });

  it('pages Persons by role, filtering by department in the database', async () => {
    const cse = await makeDepartment('CSE');
    const ece = await makeDepartment('ECE');
    const a = await makePerson(cse._id, 'A');
    const b = await makePerson(cse._id, 'B');
    const c = await makePerson(ece._id, 'C');
    const prof = await makePerson(cse._id, 'Prof');
    await Thesis.create(thesisFields(cse._id, [author(a), author(b), supervisor(prof)]));
    await Thesis.create(thesisFields(ece._id, [author(c)]));

    const res = await request(app).get(`/api/people?role=AUTHOR&departmentId=${cse._id}&limit=1&page=2`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 2, page: 2, count: 1 });
    expect(res.body.people.map((p) => p.name)).toEqual(['B']);
    expect(res.body.people[0].thesisCount).toBe(1);
  });
});

describe('indexes', () => {
  it('Thesis has indexes for the department, year and degree filters', async () => {
    await Thesis.syncIndexes();
    const keys = (await Thesis.listIndexes()).map((i) => JSON.stringify(i.key));
    expect(keys).toContain(JSON.stringify({ departmentId: 1, year: -1 }));
    expect(keys).toContain(JSON.stringify({ degreeType: 1, year: -1 }));
    // Its first field serves "theses this Person is on" lookups too.
    expect(keys).toContain(JSON.stringify({ 'contributors.person': 1, 'contributors.role': 1 }));
  });
});

describe('deleting a thesis', () => {
  it('also deletes its PDF from storage', async () => {
    const dept = await makeDepartment();
    const student = await makePerson(dept._id, 'Asha');
    const thesis = await Thesis.create(thesisFields(dept._id, [author(student)], { pdfUrl: 'thesis_pdfs/gone.pdf' }));
    const removeSpy = vi.spyOn(storage, 'remove').mockResolvedValue();

    const res = await request(app).delete(`/api/thesis/${thesis._id}`).set('Authorization', asAdminOf(dept._id));

    expect(res.status).toBe(200);
    expect(await Thesis.exists({ _id: thesis._id })).toBeNull();
    expect(removeSpy).toHaveBeenCalledWith('thesis_pdfs/gone.pdf');
  });

  it('still deletes the thesis if storage fails, and logs the orphaned key', async () => {
    const dept = await makeDepartment();
    const student = await makePerson(dept._id, 'Asha');
    const thesis = await Thesis.create(thesisFields(dept._id, [author(student)], { pdfUrl: 'thesis_pdfs/stuck.pdf' }));
    vi.spyOn(storage, 'remove').mockRejectedValue(new Error('S3 down'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(app).delete(`/api/thesis/${thesis._id}`).set('Authorization', asAdminOf(dept._id));

    expect(res.status).toBe(200);
    expect(await Thesis.exists({ _id: thesis._id })).toBeNull();
    expect(log.mock.calls.flat().join(' ')).toContain('thesis_pdfs/stuck.pdf');
  });
});
