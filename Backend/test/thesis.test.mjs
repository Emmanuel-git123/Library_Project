import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import request from 'supertest';
import { require, connectTestDB, clearDB, disconnectTestDB } from './helpers.mjs';
import { makeDepartment, makePerson, thesisFields, author, supervisor } from './fixtures.mjs';

const { app } = require('../src/app');
const { Thesis } = require('../src/modules/catalogue');

beforeAll(connectTestDB);
afterEach(clearDB);
afterAll(disconnectTestDB);

describe('GET /api/thesis', () => {
  it('returns 200 and an empty list when nothing is archived', async () => {
    const res = await request(app).get('/api/thesis');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ count: 0, total: 0, required_thesis: [] });
  });

  it('returns the archived theses with their department and contributors', async () => {
    const dept = await makeDepartment();
    const student = await makePerson(dept._id, 'A. Student');
    const prof = await makePerson(dept._id, 'B. Professor');
    await Thesis.create(thesisFields(dept._id, [author(student), supervisor(prof)]));

    const res = await request(app).get('/api/thesis');

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    const [thesis] = res.body.required_thesis;
    expect(thesis.title).toBe('A study of things');
    expect(thesis.departmentId.name).toBe('Computer Science and Engineering');
    expect(thesis.authors.map((p) => p.name)).toEqual(['A. Student']);
    expect(thesis.supervisors.map((p) => p.name)).toEqual(['B. Professor']);
  });
});
