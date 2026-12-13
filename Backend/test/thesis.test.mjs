import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import request from 'supertest';
import { require, connectTestDB, clearDB, disconnectTestDB } from './helpers.mjs';

const { app } = require('../src/app');
const { Thesis } = require('../models/Thesis');
const { Department } = require('../models/Department');
const { User } = require('../models/User');

beforeAll(connectTestDB);
afterEach(clearDB);
afterAll(disconnectTestDB);

describe('GET /api/thesis', () => {
  it('returns 200 and an empty list when nothing is archived', async () => {
    const res = await request(app).get('/api/thesis');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ count: 0, required_thesis: [] });
  });
});

describe('GET /api/thesis with data', () => {
  it('returns the archived theses', async () => {
    const dept = await Department.create({ name: 'Computer Science and Engineering' });
    const person = await User.create({ name: 'A. Student', departmentId: dept._id });
    await Thesis.create({
      title: 'A study of things',
      abstract: 'Short abstract.',
      author: person._id,
      supervisor: [person._id],
      departmentId: dept._id,
      degreeType: 'MTech',
      pdfUrl: 'thesis_pdfs/x.pdf',
      keywords: ['things'],
      year: 2025,
    });

    const res = await request(app).get('/api/thesis');

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.required_thesis[0].title).toBe('A study of things');
    expect(res.body.required_thesis[0].departmentId.name).toBe('Computer Science and Engineering');
  });
});
