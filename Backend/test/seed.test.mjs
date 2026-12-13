import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import request from 'supertest';
import { require, connectTestDB, clearDB, disconnectTestDB } from './helpers.mjs';

const { app } = require('../src/app');
const { Admin } = require('../models/Admin');
const { Department } = require('../models/Department');
const { Person } = require('../src/modules/catalogue');
const { seed } = require('../scripts/seed');
const { DEPARTMENTS, SAMPLE_PEOPLE } = require('../scripts/seed-data');

beforeAll(connectTestDB);
afterEach(clearDB);
afterAll(disconnectTestDB);

const libraryAdmin = { email: 'library@example.test', password: 'a long test password' };

describe('seed', () => {
  it('creates the departments, one Library Admin and the sample Persons', async () => {
    await seed({ libraryAdmin });

    expect(await Department.countDocuments()).toBe(DEPARTMENTS.length);
    expect(await Admin.countDocuments({ role: 'LIBRARY_ADMIN' })).toBe(1);
    expect(await Person.countDocuments()).toBe(SAMPLE_PEOPLE.length);
  });

  it('puts each sample Person in the department the data names', async () => {
    await seed({ libraryAdmin });
    const sample = SAMPLE_PEOPLE[0];
    const person = await Person.findOne({ name: sample.name }).populate('departmentId');
    expect(person.departmentId.name).toBe(sample.department);
  });

  it('changes nothing when run a second time', async () => {
    await seed({ libraryAdmin });
    const before = await Promise.all([Department.find().lean(), Person.find().lean(), Admin.find().lean()]);
    await seed({ libraryAdmin });
    const after = await Promise.all([Department.find().lean(), Person.find().lean(), Admin.find().lean()]);
    expect(after.map((list) => list.map((d) => String(d._id)))).toEqual(
      before.map((list) => list.map((d) => String(d._id))),
    );
  });

  it('can leave out the sample Persons', async () => {
    await seed({ libraryAdmin, samples: false });
    expect(await Person.countDocuments()).toBe(0);
    expect(await Department.countDocuments()).toBe(DEPARTMENTS.length);
  });

  it('lets the seeded Library Admin log in through the real login route', async () => {
    await seed({ libraryAdmin });
    const res = await request(app).post('/api/auth/login').send(libraryAdmin);
    expect(res.status).toBe(200);
  });

  it('writes nothing when the Library Admin settings are missing', async () => {
    await expect(seed({ libraryAdmin: { email: '', password: '' } })).rejects.toThrow(/LIBRARY_ADMIN/);
    expect(await Department.countDocuments()).toBe(0);
    expect(await Person.countDocuments()).toBe(0);
  });
});

describe('seed data', () => {
  it('has no duplicate department names, and every sample Person names a seeded department', () => {
    expect(new Set(DEPARTMENTS).size).toBe(DEPARTMENTS.length);
    for (const p of SAMPLE_PEOPLE) expect(DEPARTMENTS).toContain(p.department);
  });

  it('uses only made-up Persons (example.test emails, roll numbers starting 0000)', () => {
    for (const p of SAMPLE_PEOPLE) {
      if (p.email) expect(p.email).toMatch(/@example\.test$/);
      if (p.rollNumber) expect(p.rollNumber).toMatch(/^0000/);
    }
  });
});
