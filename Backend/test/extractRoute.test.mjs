// Ticket 09: POST /api/thesis/extract replies { fields, missing, suggestions }.
// The PDF parser is stubbed with a made-up title page, so this checks the
// wiring: departments come from the database, and Persons are suggested.
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import { require, connectTestDB, clearDB, disconnectTestDB } from './helpers.mjs';
import { makeDepartment, makePerson } from './fixtures.mjs';
import { tokens } from './auth.mjs';

const { app } = require('../src/app');
const ingestion = require('../src/modules/ingestion');

beforeAll(connectTestDB);
afterEach(async () => {
  vi.restoreAllMocks();
  await clearDB();
});
afterAll(disconnectTestDB);

const TITLE_PAGE = [
  'SELF-HEALING CONCRETE FOR COASTAL BRIDGES',
  'A THESIS',
  'Submitted by',
  'PRIYA VENKATESAN',
  '(Roll No.: 401199001)',
  'for the award of the degree',
  'of',
  'DOCTOR OF PHILOSOPHY',
  'DEPARTMENT OF CIVIL ENGINEERING',
  'MARCH 2024',
  'Dr. Meera Krishnan',
  'Research Supervisor',
].join('\n');

function extract() {
  vi.spyOn(ingestion, 'extractMetadata').mockImplementation(async (_buffer, options) =>
    ingestion.parseMetadataText(TITLE_PAGE, options),
  );
  return request(app)
    .post('/api/thesis/extract')
    .set('Authorization', `Bearer ${tokens.admin()}`)
    .attach('pdf', Buffer.from('%PDF-1.4 stub'), { filename: 't.pdf', contentType: 'application/pdf' });
}

describe('POST /api/thesis/extract', () => {
  it('matches the department and suggests the student and supervisor', async () => {
    const civil = await makeDepartment('Civil Engineering');
    const cse = await makeDepartment('Computer Science and Engineering');
    const student = await makePerson(civil._id, 'Priya Venkatesan', { rollNumber: '401199001' });
    const prof = await makePerson(civil._id, 'Dr. Meera Krishnan');
    await makePerson(cse._id, 'Meera Krishnan'); // same name, other department

    const res = await extract();

    expect(res.status).toBe(200);
    expect(res.body.fields.departmentId).toBe(String(civil._id));
    expect(res.body.fields.degreeType).toBe('PhD');
    expect(res.body.missing).toEqual(['abstract', 'keywords']);
    expect(res.body.suggestions).toEqual({ authors: [String(student._id)], supervisors: [String(prof._id)] });
  });

  it('suggests nobody when no Person matches', async () => {
    await makeDepartment('Civil Engineering');
    const res = await extract();
    expect(res.status).toBe(200);
    expect(res.body.suggestions).toEqual({ authors: [], supervisors: [] });
  });
});
