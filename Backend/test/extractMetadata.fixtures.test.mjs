// Ticket 09: the same extraction, checked against the text of real NIT
// Trichy theses. Neither those texts nor the values expected from them are in
// this repo (it is public, and they hold students' names and roll numbers).
// Both live in a private folder: THESIS_FIXTURES_DIR, or the project's shared
// folder at /mnt/project-files/thesis-fixtures. Without it this file skips.
//
// expected.json in that folder looks like:
//   { "degreeType": "PhD", "year": 2025, "cases": [
//       { "rollNumber": "...", "author": "...", "departmentId": "<department name>",
//         "supervisors": [{ "name": "..." }], "keywordCount": 8, "keywordsInclude": "..." } ] }
// Each case's text file is the one whose name contains its roll number.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { require } from './helpers.mjs';

const { parseMetadataText } = require('../src/modules/ingestion');

const DIR = process.env.THESIS_FIXTURES_DIR || '/mnt/project-files/thesis-fixtures';
const EXPECTED = path.join(DIR, 'expected.json');
const present = fs.existsSync(EXPECTED);
const expected = present ? JSON.parse(fs.readFileSync(EXPECTED, 'utf8')) : { cases: [] };

// Departments are matched by name; here a department's id is simply its name.
const departments = [...new Set(expected.cases.map((c) => c.departmentId))].map((name) => ({ _id: name, name }));

// The text dumps start with a note from the converter, not from the PDF.
const load = (rollNumber) => {
  const file = fs.readdirSync(DIR).find((f) => f.includes(rollNumber) && f.endsWith('.txt'));
  return fs
    .readFileSync(path.join(DIR, file), 'utf8')
    .replace(/^\[This note is not part of the document\.[^\n]*\n/, '');
};

describe.skipIf(!present)('real thesis fixtures', () => {
  it.each(expected.cases.map((c, i) => [i + 1, c]))('thesis %i', (_n, c) => {
    const { fields, missing } = parseMetadataText(load(c.rollNumber), { departments });
    expect(fields.degreeType).toBe(expected.degreeType);
    expect(fields.year).toBe(expected.year);
    expect(fields.author).toEqual({ name: c.author, rollNumber: c.rollNumber });
    expect(fields.departmentId).toBe(c.departmentId);
    expect(fields.supervisors).toEqual(c.supervisors);
    expect(fields.title).toBeTruthy();
    expect(fields.abstract).toBeTruthy();
    expect(fields.keywords.length).toBeGreaterThan(0);
    if (c.keywordCount) expect(fields.keywords).toHaveLength(c.keywordCount);
    if (c.keywordsInclude) expect(fields.keywords).toContain(c.keywordsInclude);
    expect(missing).toEqual(c.supervisors.length ? [] : ['supervisors']);
  });
});
