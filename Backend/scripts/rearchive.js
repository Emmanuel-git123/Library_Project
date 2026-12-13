// Archives existing PDFs through the same flow an Admin uses in the app:
// archive (as a draft), record Public Access Consent if the Author gave it,
// then publish. It calls catalogue's thesisService, so every rule the API
// enforces (department scope, at least one Author, domain events) applies.
//
//   npm run rearchive -- rearchive/manifest.json
//
// The manifest lists one entry per thesis. PDF paths are relative to the
// manifest's folder. Anything left out (title, abstract, keywords, year,
// degreeType) is read from the PDF; what the manifest says wins.
//   {
//     "theses": [{
//       "pdf": "pdfs/some-thesis.pdf",
//       "archivedBy": "hod.cse@nitt.edu",     // an active Admin or Head Admin
//       "authors": [{ "name": "…", "rollNumber": "…" }],
//       "supervisors": [{ "name": "…" }],
//       "degreeType": "MTech",                // optional if the PDF says it
//       "consent": true,                      // did the Author agree?
//       "publish": true                       // optional, default true
//     }]
//   }
// The thesis goes in the archiving Admin's department, like in the app.
// Keep the manifest and PDFs out of git: they name real students, and the
// repository is public. Backend/rearchive/ is git-ignored for this.
//
// Safe to run again: a thesis with the same title in the same department is
// skipped. Every entry is checked before anything is written or uploaded.
const fs = require('node:fs/promises');
const path = require('node:path');
const mongoose = require('mongoose');
const { Admin } = require('../models/Admin');
const { Person, Thesis, thesisService, DEGREE_TYPES } = require('../src/modules/catalogue');
const { authService } = require('../src/modules/access');
const ingestion = require('../src/modules/ingestion');

const WRITER_ROLES = ['ADMIN', 'HEAD_ADMIN'];
const METADATA = ['title', 'abstract', 'keywords', 'year', 'degreeType'];

// Reads, parses and checks one entry. Writes nothing.
async function prepare(entry, baseDir) {
  const label = entry.pdf || '(entry with no pdf)';
  const fail = (why) => {
    throw new Error(`${label}: ${why}`);
  };
  if (!entry.pdf) fail('`pdf` is required');

  const admin = await Admin.findOne({ email: entry.archivedBy }).lean();
  if (!admin) fail(`no Admin with email ${entry.archivedBy}`);
  if (!WRITER_ROLES.includes(admin.role) || admin.status !== 'active') {
    fail(`${entry.archivedBy} must be an active Admin or Head Admin of a department`);
  }

  const authors = entry.authors || [];
  if (!authors.length) fail('a thesis needs at least one Author');
  for (const a of authors) {
    if (!a.name || !a.rollNumber) fail('every Author needs a name and a Roll Number');
  }
  const supervisors = entry.supervisors || [];
  for (const s of supervisors) if (!s.name) fail('every Supervisor needs a name');

  const buffer = await fs.readFile(path.resolve(baseDir, entry.pdf)).catch(() => fail('PDF file not found'));
  const { fields: extracted } = await ingestion.extractMetadata(buffer);
  const fields = {};
  for (const key of METADATA) {
    const value = entry[key] ?? extracted[key];
    if (value !== null && value !== undefined) fields[key] = value;
  }
  for (const key of ['title', 'abstract', 'year', 'degreeType']) {
    if (fields[key] === undefined) fail(`\`${key}\` is not in the PDF; add it to the manifest`);
  }
  if (!DEGREE_TYPES.includes(fields.degreeType)) {
    fail(`degreeType must be one of ${DEGREE_TYPES.join(', ')}`);
  }

  return {
    label,
    actor: authService.claimsFor(admin),
    departmentId: admin.departmentId,
    fields,
    authors,
    supervisors,
    pdf: { buffer, originalname: path.basename(entry.pdf), mimetype: 'application/pdf' },
    consent: entry.consent === true,
    publish: entry.publish !== false,
  };
}

// A student is the same Person wherever their Roll Number appears.
// A professor is matched by exact name within the department: the manifest
// is the Admin's confirmation that it's the same person (CONTEXT.md).
async function findOrCreatePerson({ name, rollNumber }, departmentId) {
  const filter = rollNumber ? { rollNumber } : { name, departmentId, rollNumber: { $exists: false } };
  const existing = await Person.findOne(filter).lean();
  if (existing) return existing._id;
  const created = await Person.create(rollNumber ? { name, rollNumber, departmentId } : { name, departmentId });
  return created._id;
}

async function archiveOne(item, storage) {
  const { actor, departmentId, fields } = item;
  const existing = await Thesis.findOne({ title: fields.title, departmentId }).lean();
  if (existing) return { pdf: item.label, result: 'skipped', thesisId: String(existing._id) };

  const authors = [];
  for (const a of item.authors) authors.push(await findOrCreatePerson(a, departmentId));
  const supervisors = [];
  for (const s of item.supervisors) supervisors.push(await findOrCreatePerson(s, departmentId));

  const thesis = await thesisService.archive({
    fields,
    authors,
    supervisors,
    pdf: item.pdf,
    storage,
    actor,
    consentGiven: item.consent,
  });
  if (item.publish) await thesisService.publish(thesis._id, actor);
  return { pdf: item.label, result: 'archived', thesisId: String(thesis._id) };
}

async function rearchive({ manifest, baseDir, storage = ingestion.storage }) {
  const entries = manifest?.theses;
  if (!Array.isArray(entries) || entries.length === 0) throw new Error('The manifest needs a non-empty `theses` list');

  // Check everything first: one bad entry stops the run before any upload.
  const items = [];
  for (const entry of entries) items.push(await prepare(entry, baseDir));

  const report = [];
  for (const item of items) report.push(await archiveOne(item, storage));
  return report;
}

module.exports = { rearchive };

if (require.main === module) {
  const { connectDB } = require('../config/db');
  const manifestPath = process.argv[2];
  if (!manifestPath) {
    console.error('Usage: npm run rearchive -- <path/to/manifest.json>');
    process.exit(1);
  }
  const run = async () => {
    const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    await connectDB();
    return rearchive({ manifest, baseDir: path.dirname(path.resolve(manifestPath)) });
  };
  run()
    .then((report) => {
      for (const r of report) console.log(`${r.result.padEnd(8)} ${r.pdf}  (${r.thesisId})`);
    })
    .catch((error) => {
      console.error('Re-archiving failed:', error.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
