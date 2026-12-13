import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { require, connectTestDB, clearDB, disconnectTestDB } from './helpers.mjs';
import { tinyPdf } from './tinyPdf.mjs';

const bcrypt = require('bcrypt');
const { app } = require('../src/app');
const { Admin } = require('../models/Admin');
const { Department } = require('../models/Department');
const { Person, Thesis } = require('../src/modules/catalogue');
const { domainEvents } = require('../src/modules/events');
const { rearchive } = require('../scripts/rearchive');

beforeAll(connectTestDB);
afterEach(clearDB);
afterAll(disconnectTestDB);

// Stands in for S3: remembers what was "uploaded" and signs fake links.
function fakeStorage() {
  const puts = [];
  return {
    puts,
    async put(buffer, name) {
      puts.push(name);
      return `thesis_pdfs/fake-${puts.length}-${name}`;
    },
    async signedGetUrl(key) {
      return `https://fake.test/${key}`;
    },
  };
}

const PDF_LINES = [
  'Sample Things in Large Graphs',
  'A THESIS',
  'ABSTRACT',
  'A made up abstract used only by the test suite.',
  'Keywords: graphs, samples',
  'ACKNOWLEDGEMENTS',
  'May 2024',
];

let dir;
let cse;
let civil;
let hod;

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rearchive-'));
  fs.writeFileSync(path.join(dir, 'one.pdf'), tinyPdf(PDF_LINES));
  fs.writeFileSync(path.join(dir, 'two.pdf'), tinyPdf(['Another Sample', 'A THESIS', 'ABSTRACT', 'Second.', 'ACKNOWLEDGEMENTS']));
  cse = await Department.create({ name: 'Computer Science and Engineering' });
  civil = await Department.create({ name: 'Civil Engineering' });
  hod = await Admin.create({
    username: 'HoD CSE',
    email: 'hod.cse@example.test',
    password: await bcrypt.hash('pw', 4),
    role: 'HEAD_ADMIN',
    departmentId: cse._id,
    status: 'active',
  });
});

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const entry = (extra = {}) => ({
  pdf: 'one.pdf',
  archivedBy: 'hod.cse@example.test',
  degreeType: 'MTech',
  authors: [{ name: 'Test Student', rollNumber: '000011' }],
  supervisors: [{ name: 'Test Professor' }],
  consent: true,
  ...extra,
});

describe('rearchive', () => {
  it('archives, records consent and publishes, so the public can read it', async () => {
    const storage = fakeStorage();
    const report = await rearchive({ manifest: { theses: [entry()] }, baseDir: dir, storage });

    expect(report).toEqual([expect.objectContaining({ pdf: 'one.pdf', result: 'archived' })]);
    const thesis = await Thesis.findOne().lean();
    expect(thesis.status).toBe('published');
    expect(thesis.consent.given).toBe(true);
    expect(String(thesis.consent.recordedBy)).toBe(String(hod._id));
    expect(String(thesis.publishedBy)).toBe(String(hod._id));
    expect(String(thesis.departmentId)).toBe(String(cse._id));
    expect(storage.puts).toEqual(['one.pdf']);

    // Published, so the public listing shows it.
    const list = await request(app).get('/api/thesis');
    expect(list.body.required_thesis).toHaveLength(1);
  });

  it('fills title, abstract, keywords and year from the PDF when the manifest leaves them out', async () => {
    await rearchive({ manifest: { theses: [entry()] }, baseDir: dir, storage: fakeStorage() });
    const thesis = await Thesis.findOne().lean();
    expect(thesis.title).toBe('Sample Things in Large Graphs');
    expect(thesis.abstract).toBe('A made up abstract used only by the test suite.');
    expect(thesis.keywords).toContain('graphs');
    expect(thesis.year).toBe(2024);
  });

  it('lets the manifest override what the PDF says', async () => {
    await rearchive({
      manifest: { theses: [entry({ title: 'Corrected Title', year: 2023 })] },
      baseDir: dir,
      storage: fakeStorage(),
    });
    const thesis = await Thesis.findOne().lean();
    expect(thesis.title).toBe('Corrected Title');
    expect(thesis.year).toBe(2023);
  });

  it('without consent, publishes the metadata only', async () => {
    await rearchive({ manifest: { theses: [entry({ consent: false })] }, baseDir: dir, storage: fakeStorage() });
    const thesis = await Thesis.findOne().lean();
    expect(thesis.status).toBe('published');
    expect(thesis.consent.given).toBe(false);
    const res = await request(app).get(`/api/thesis/pdf/${thesis._id}`);
    expect(res.status).toBe(403);
  });

  it('can leave a thesis as a draft', async () => {
    await rearchive({ manifest: { theses: [entry({ publish: false })] }, baseDir: dir, storage: fakeStorage() });
    expect((await Thesis.findOne().lean()).status).toBe('draft');
  });

  it('reuses a student by Roll Number and a professor by name within the department', async () => {
    const student = await Person.create({ name: 'Test Student', rollNumber: '000011', departmentId: cse._id });
    const prof = await Person.create({ name: 'Test Professor', departmentId: cse._id });
    // Same name in another department is a different Person.
    await Person.create({ name: 'Test Professor', departmentId: civil._id });

    await rearchive({ manifest: { theses: [entry()] }, baseDir: dir, storage: fakeStorage() });

    const thesis = await Thesis.findOne().lean();
    expect(thesis.contributors).toEqual([
      { person: student._id, role: 'AUTHOR' },
      { person: prof._id, role: 'SUPERVISOR' },
    ]);
    expect(await Person.countDocuments()).toBe(3);
  });

  it('creates missing Persons in the archiving Admin\'s department', async () => {
    await rearchive({ manifest: { theses: [entry()] }, baseDir: dir, storage: fakeStorage() });
    const people = await Person.find().lean();
    expect(people.map((p) => p.name).sort()).toEqual(['Test Professor', 'Test Student']);
    for (const p of people) expect(String(p.departmentId)).toBe(String(cse._id));
  });

  it('skips a thesis already archived in that department, so it is safe to run again', async () => {
    const storage = fakeStorage();
    const manifest = { theses: [entry()] };
    await rearchive({ manifest, baseDir: dir, storage });
    const events = [];
    const off = domainEvents.onAny((name) => events.push(name));
    const report = await rearchive({ manifest, baseDir: dir, storage });
    off();

    expect(report[0].result).toBe('skipped');
    expect(await Thesis.countDocuments()).toBe(1);
    expect(storage.puts).toHaveLength(1);
    expect(events).toEqual([]);
  });

  it('checks every entry before writing anything', async () => {
    const storage = fakeStorage();
    const manifest = { theses: [entry(), entry({ pdf: 'missing.pdf' })] };
    await expect(rearchive({ manifest, baseDir: dir, storage })).rejects.toThrow(/missing\.pdf/);
    expect(await Thesis.countDocuments()).toBe(0);
    expect(await Person.countDocuments()).toBe(0);
    expect(storage.puts).toEqual([]);
  });

  it.each([
    ['an unknown Admin', { archivedBy: 'nobody@example.test' }, /nobody@example\.test/],
    ['no Author', { authors: [] }, /Author/],
    ['no degree type anywhere', { degreeType: undefined }, /degreeType/],
    ['an Author without a Roll Number', { authors: [{ name: 'X' }] }, /Roll Number/],
  ])('rejects an entry with %s', async (_label, extra, message) => {
    await expect(
      rearchive({ manifest: { theses: [entry(extra)] }, baseDir: dir, storage: fakeStorage() }),
    ).rejects.toThrow(message);
    expect(await Thesis.countDocuments()).toBe(0);
  });

  it('refuses an Admin who is not active, or the Library Admin', async () => {
    await Admin.create({
      username: 'Library', email: 'lib@example.test', password: 'x', role: 'LIBRARY_ADMIN', status: 'active',
    });
    await Admin.create({
      username: 'Pending', email: 'pending@example.test', password: 'x', role: 'ADMIN', departmentId: cse._id,
    });
    for (const email of ['lib@example.test', 'pending@example.test']) {
      await expect(
        rearchive({ manifest: { theses: [entry({ archivedBy: email })] }, baseDir: dir, storage: fakeStorage() }),
      ).rejects.toThrow(email);
    }
    expect(await Thesis.countDocuments()).toBe(0);
  });
});
