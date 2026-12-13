// Ticket 03: Author and Supervisor are roles on the link between a Person
// and a Thesis (ADR 0001), not kinds of Person.
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import { require, connectTestDB, clearDB, disconnectTestDB } from './helpers.mjs';
import { makeDepartment, makePerson, thesisFields, author, supervisor } from './fixtures.mjs';

const { app } = require('../src/app');
const { Thesis, Person } = require('../src/modules/catalogue');
const { storage } = require('../src/modules/ingestion');
import { tokens } from './auth.mjs';
const { domainEvents } = require('../src/modules/events');

beforeAll(connectTestDB);
afterEach(async () => {
  vi.restoreAllMocks();
  await clearDB();
});
afterAll(disconnectTestDB);

// Archives a thesis through the HTTP API, the way the upload form does.
// S3 is replaced with a stub so tests never touch AWS.
function archive(dept, { authors = [], supervisors = [] }) {
  vi.spyOn(storage, 'put').mockResolvedValue('thesis_pdfs/test.pdf');
  return request(app)
    .post('/api/thesis/create')
    .set('Authorization', `Bearer ${tokens.admin({ departmentId: String(dept._id) })}`)
    .field('title', 'Graph neural networks for traffic')
    .field('abstract', 'We study traffic.')
    .field('departmentId', String(dept._id))
    .field('degreeType', 'MTech')
    .field('year', '2025')
    .field('keywords', JSON.stringify(['traffic']))
    .field('authors', JSON.stringify(authors.map((p) => String(p._id))))
    .field('supervisors', JSON.stringify(supervisors.map((p) => String(p._id))))
    .attach('pdf', Buffer.from('%PDF-1.4 test'), { filename: 't.pdf', contentType: 'application/pdf' });
}

describe('a thesis with several Authors', () => {
  it('is archived with both Authors and listed on its detail page', async () => {
    const dept = await makeDepartment();
    const a1 = await makePerson(dept._id, 'Asha Rao', { rollNumber: '401120052' });
    const a2 = await makePerson(dept._id, 'Bala Kumar', { rollNumber: '401120053' });
    const guide = await makePerson(dept._id, 'Dr. Meena Iyer');

    const created = await archive(dept, { authors: [a1, a2], supervisors: [guide] });
    expect(created.status).toBe(201);

    // A new thesis is a draft, so read it as an Admin of its department.
    const res = await request(app)
      .get(`/api/thesis/${created.body.thesis._id}`)
      .set('Authorization', `Bearer ${tokens.admin({ departmentId: String(dept._id) })}`);
    expect(res.status).toBe(200);
    const { thesis } = res.body;
    expect(thesis.authors.map((p) => p.name)).toEqual(['Asha Rao', 'Bala Kumar']);
    expect(thesis.supervisors.map((p) => p.name)).toEqual(['Dr. Meena Iyer']);
    expect(thesis.contributors).toHaveLength(3);
    expect(thesis.pdfUrl).toBe('thesis_pdfs/test.pdf');
  });

  it('announces ThesisArchived once it is saved', async () => {
    const dept = await makeDepartment();
    const a1 = await makePerson(dept._id, 'Asha Rao');
    const seen = [];
    const stop = domainEvents.onAny((name, payload) => seen.push({ name, payload }));
    try {
      const res = await archive(dept, { authors: [a1] });
      expect(seen).toEqual([
        {
          name: 'ThesisArchived',
          payload: { thesisId: res.body.thesis._id, departmentId: String(dept._id), archivedBy: '64b000000000000000000001' },
        },
      ]);
    } finally {
      stop();
    }
  });

  it('is a single write: archiving never modifies the Person records', async () => {
    const dept = await makeDepartment();
    const a1 = await makePerson(dept._id, 'Asha Rao');
    const before = (await Person.findById(a1._id).lean()).updatedAt;

    await archive(dept, { authors: [a1] });

    const after = await Person.findById(a1._id).lean();
    expect(after.updatedAt).toEqual(before);
    expect(after).not.toHaveProperty('thesis');
  });
});

describe('the same Person in different roles', () => {
  it('is an Author on one thesis and a Supervisor on another', async () => {
    const dept = await makeDepartment();
    const prof = await makePerson(dept._id, 'Dr. Meena Iyer');
    const student = await makePerson(dept._id, 'Asha Rao');
    const ownPhd = await Thesis.create(thesisFields(dept._id, [author(prof)], { title: 'Her Ph.D.' }));
    const guided = await Thesis.create(
      thesisFields(dept._id, [author(student), supervisor(prof)], { title: 'Guided M.Tech' }),
    );

    const asAuthor = await request(app).get(`/api/thesis?author=${prof._id}`);
    const asSupervisor = await request(app).get(`/api/thesis?supervisor=${prof._id}`);

    expect(asAuthor.body.required_thesis.map((t) => t._id)).toEqual([String(ownPhd._id)]);
    expect(asSupervisor.body.required_thesis.map((t) => t._id)).toEqual([String(guided._id)]);
  });

  it('appears on both the Authors and the Supervisors pages', async () => {
    const dept = await makeDepartment();
    const prof = await makePerson(dept._id, 'Dr. Meena Iyer');
    const student = await makePerson(dept._id, 'Asha Rao');
    const nobody = await makePerson(dept._id, 'Not On Any Thesis');
    await Thesis.create(thesisFields(dept._id, [author(prof)]));
    await Thesis.create(thesisFields(dept._id, [author(student), supervisor(prof)]));

    const authors = await request(app).get('/api/people?role=AUTHOR');
    const supervisors = await request(app).get('/api/people?role=SUPERVISOR');

    expect(authors.status).toBe(200);
    const authorNames = authors.body.people.map((p) => p.name).sort();
    expect(authorNames).toEqual(['Asha Rao', 'Dr. Meena Iyer']);
    expect(supervisors.body.people.map((p) => [p.name, p.thesisCount])).toEqual([['Dr. Meena Iyer', 1]]);
    expect(authorNames).not.toContain(nobody.name);
  });
});

describe('a thesis with no Author', () => {
  it('is rejected by the API with 400', async () => {
    const dept = await makeDepartment();
    const guide = await makePerson(dept._id, 'Dr. Meena Iyer');

    const res = await archive(dept, { authors: [], supervisors: [guide] });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/at least one Author/i);
    expect(await Thesis.countDocuments()).toBe(0);
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('is rejected by the model too', async () => {
    const dept = await makeDepartment();
    const guide = await makePerson(dept._id, 'Dr. Meena Iyer');
    await expect(Thesis.create(thesisFields(dept._id, [supervisor(guide)]))).rejects.toThrow(
      /at least one Author/i,
    );
  });
});

describe('editing contributors', () => {
  it('replaces the Authors, and refuses to leave a thesis with none', async () => {
    const dept = await makeDepartment();
    const a1 = await makePerson(dept._id, 'Asha Rao');
    const a2 = await makePerson(dept._id, 'Bala Kumar');
    const thesis = await Thesis.create(thesisFields(dept._id, [author(a1)]));
    const put = (body) =>
      request(app)
        .put(`/api/thesis/${thesis._id}`)
        .set('Authorization', `Bearer ${tokens.admin({ departmentId: String(dept._id) })}`)
        .send(body);

    const ok = await put({ authors: [String(a1._id), String(a2._id)] });
    expect(ok.status).toBe(200);
    expect(ok.body.thesis.authors.map((p) => p.name)).toEqual(['Asha Rao', 'Bala Kumar']);

    const bad = await put({ authors: [] });
    expect(bad.status).toBe(400);
    expect((await Thesis.findById(thesis._id)).contributors).toHaveLength(2);
  });

  it('leaves other fields alone when only the title changes', async () => {
    const dept = await makeDepartment();
    const a1 = await makePerson(dept._id, 'Asha Rao');
    const thesis = await Thesis.create(thesisFields(dept._id, [author(a1)]));
    const res = await request(app)
      .put(`/api/thesis/${thesis._id}`)
      .set('Authorization', `Bearer ${tokens.admin({ departmentId: String(dept._id) })}`)
      .send({ title: 'New title' });
    expect(res.status).toBe(200);
    expect(res.body.thesis.title).toBe('New title');
    expect(res.body.thesis.abstract).toBe('Short abstract.');
    expect(res.body.thesis.authors).toHaveLength(1);
  });
});

describe('Person', () => {
  it('carries no role and no thesis list', async () => {
    expect(Person.schema.path('role')).toBeUndefined();
    expect(Person.schema.path('thesis')).toBeUndefined();
  });

  it('has an optional, unique Roll Number', async () => {
    const dept = await makeDepartment();
    await makePerson(dept._id, 'Prof One');
    await makePerson(dept._id, 'Prof Two'); // professors have no Roll Number
    await makePerson(dept._id, 'Asha Rao', { rollNumber: '401120052' });
    await Person.init();
    await expect(makePerson(dept._id, 'Copy', { rollNumber: '401120052' })).rejects.toThrow(/duplicate/i);
  });

  it('is created through /api/people', async () => {
    const dept = await makeDepartment();
    const res = await request(app)
      .post('/api/people')
      .set('Authorization', `Bearer ${tokens.admin()}`)
      .send({ name: 'Asha Rao', departmentId: String(dept._id), rollNumber: '401120052' });
    expect(res.status).toBe(201);
    expect(res.body.person.name).toBe('Asha Rao');
  });
});
