// Ticket 04: an Admin archives, edits and deletes theses for their own
// department only, and the department comes from their login, not the form.
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import { require, connectTestDB, clearDB, disconnectTestDB } from './helpers.mjs';
import { makeDepartment, makePerson, thesisFields, author } from './fixtures.mjs';
import { tokens } from './auth.mjs';

const { app } = require('../src/app');
const { Thesis } = require('../src/modules/catalogue');
const { storage } = require('../src/modules/ingestion');

beforeAll(connectTestDB);
afterEach(async () => {
  vi.restoreAllMocks();
  await clearDB();
});
afterAll(disconnectTestDB);

const bearer = (claims) => `Bearer ${tokens.admin(claims)}`;

// Two departments, each with one archived thesis by a student of its own.
async function twoDepartments() {
  const cse = await makeDepartment('Computer Science and Engineering');
  const ece = await makeDepartment('Electronics and Communication Engineering');
  const student = await makePerson(cse._id, 'Asha Rao');
  const thesis = await Thesis.create(thesisFields(cse._id, [author(student)]));
  return { cse, ece, student, thesis };
}

function archiveAs(auth, { student, departmentId }) {
  vi.spyOn(storage, 'put').mockResolvedValue('thesis_pdfs/test.pdf');
  const req = request(app).post('/api/thesis/create');
  if (auth) req.set('Authorization', auth);
  req
    .field('title', 'Graph neural networks for traffic')
    .field('abstract', 'We study traffic.')
    .field('degreeType', 'MTech')
    .field('year', '2025')
    .field('authors', JSON.stringify([String(student._id)]));
  if (departmentId) req.field('departmentId', String(departmentId));
  return req.attach('pdf', Buffer.from('%PDF-1.4 test'), { filename: 't.pdf', contentType: 'application/pdf' });
}

describe('an Admin from another department', () => {
  it.each(['ADMIN', 'HEAD_ADMIN'])('as %s gets 403 on edit and delete, and the thesis is unchanged', async (role) => {
    const { ece, thesis } = await twoDepartments();
    const auth = bearer({ role, departmentId: String(ece._id) });

    const edit = await request(app).put(`/api/thesis/${thesis._id}`).set('Authorization', auth).send({ title: 'Hijacked' });
    expect(edit.status).toBe(403);

    const del = await request(app).delete(`/api/thesis/${thesis._id}`).set('Authorization', auth);
    expect(del.status).toBe(403);

    const stored = await Thesis.findById(thesis._id);
    expect(stored.title).toBe('A study of things');
  });
});

describe('an anonymous caller', () => {
  it('gets 401 on archive, edit and delete', async () => {
    const { student, cse, thesis } = await twoDepartments();
    expect((await archiveAs(null, { student, departmentId: cse._id })).status).toBe(401);
    expect((await request(app).put(`/api/thesis/${thesis._id}`).send({ title: 'X' })).status).toBe(401);
    expect((await request(app).delete(`/api/thesis/${thesis._id}`)).status).toBe(401);
    expect(await Thesis.countDocuments()).toBe(1);
  });
});

describe('an Admin of the thesis\'s own department', () => {
  it('can edit and then delete it', async () => {
    const { cse, thesis } = await twoDepartments();
    const auth = bearer({ departmentId: String(cse._id) });

    const edit = await request(app).put(`/api/thesis/${thesis._id}`).set('Authorization', auth).send({ title: 'Better title' });
    expect(edit.status).toBe(200);
    expect(edit.body.thesis.title).toBe('Better title');

    const del = await request(app).delete(`/api/thesis/${thesis._id}`).set('Authorization', auth);
    expect(del.status).toBe(200);
    expect(await Thesis.findById(thesis._id)).toBeNull();
  });

  it('cannot move a thesis into another department by editing it', async () => {
    const { cse, ece, thesis } = await twoDepartments();
    const res = await request(app)
      .put(`/api/thesis/${thesis._id}`)
      .set('Authorization', bearer({ departmentId: String(cse._id) }))
      .send({ departmentId: String(ece._id), title: 'Still CSE' });
    expect(res.status).toBe(200);
    const stored = await Thesis.findById(thesis._id);
    expect(String(stored.departmentId)).toBe(String(cse._id));
    expect(stored.title).toBe('Still CSE');
  });

  it('gets 404 for a thesis that does not exist', async () => {
    const { cse } = await twoDepartments();
    const auth = bearer({ departmentId: String(cse._id) });
    const missing = '64b0000000000000000000ff';
    expect((await request(app).put(`/api/thesis/${missing}`).set('Authorization', auth).send({ title: 'X' })).status).toBe(404);
    expect((await request(app).delete(`/api/thesis/${missing}`).set('Authorization', auth)).status).toBe(404);
  });
});

describe('archiving a thesis', () => {
  it('takes the department from the Admin\'s login and ignores the one in the form', async () => {
    const { cse, ece, student } = await twoDepartments();
    const res = await archiveAs(bearer({ departmentId: String(cse._id) }), { student, departmentId: ece._id });
    expect(res.status).toBe(201);
    const stored = await Thesis.findById(res.body.thesis._id);
    expect(String(stored.departmentId)).toBe(String(cse._id));
  });

  it('works when the form sends no department at all', async () => {
    const { cse, student } = await twoDepartments();
    const res = await archiveAs(bearer({ departmentId: String(cse._id) }), { student });
    expect(res.status).toBe(201);
    expect(String(res.body.thesis.departmentId)).toBe(String(cse._id));
  });
});

describe('callers who are not active department Admins', () => {
  it('a pending Admin gets 403 on archive, edit and delete', async () => {
    const { cse, student, thesis } = await twoDepartments();
    const auth = bearer({ departmentId: String(cse._id), status: 'pending' });
    expect((await archiveAs(auth, { student })).status).toBe(403);
    expect((await request(app).put(`/api/thesis/${thesis._id}`).set('Authorization', auth).send({ title: 'X' })).status).toBe(403);
    expect((await request(app).delete(`/api/thesis/${thesis._id}`).set('Authorization', auth)).status).toBe(403);
  });

  it('the Library Admin, who has no department, gets 403 on archive, edit and delete', async () => {
    const { student, thesis } = await twoDepartments();
    const auth = bearer({ role: 'LIBRARY_ADMIN', departmentId: undefined });
    expect((await archiveAs(auth, { student })).status).toBe(403);
    expect((await request(app).put(`/api/thesis/${thesis._id}`).set('Authorization', auth).send({ title: 'X' })).status).toBe(403);
    expect((await request(app).delete(`/api/thesis/${thesis._id}`).set('Authorization', auth)).status).toBe(403);
  });

  it('only department Admins can use metadata extraction', async () => {
    const anon = await request(app).post('/api/thesis/extract');
    expect(anon.status).toBe(401);
    const lib = await request(app)
      .post('/api/thesis/extract')
      .set('Authorization', bearer({ role: 'LIBRARY_ADMIN', departmentId: undefined }));
    expect(lib.status).toBe(403);
  });
});
