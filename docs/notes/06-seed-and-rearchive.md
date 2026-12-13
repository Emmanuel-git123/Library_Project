# 06: Fresh seed data and re-archiving the existing PDFs

## What changed

- **`npm run seed`** (`Backend/scripts/seed.js`) fills a fresh database with:
  - all 19 departments (from the old `depts.json`, with the "Istrumentation" typo fixed),
  - the Library Admin, from `LIBRARY_ADMIN_EMAIL` and `LIBRARY_ADMIN_PASSWORD` (it reuses ticket 02's `seedLibraryAdmin`),
  - 7 made-up sample Persons: students with Roll Numbers, and professors without them. Pass `-- --no-samples` to skip these.
  The data lives in `scripts/seed-data.js`.
- **`npm run rearchive -- <manifest.json>`** (`Backend/scripts/rearchive.js`) puts existing PDFs through the real archive flow. For each entry it archives a draft as a named Admin, records Public Access Consent if the Author gave it, and publishes. Missing metadata is read from the PDF with ticket 09's extractor. Anything the manifest gives wins. There's an example at `scripts/rearchive.example.json`.
- `Backend/rearchive/` is git-ignored, so the real manifest and PDFs live there.
- The old `Backend/data/*.json` files are deleted. They held fake v2 data in the old shape, where each user had one fixed role (and there was a `subject` collection that no longer exists).
- Tests: `test/seed.test.mjs` (8) and `test/rearchive.test.mjs` (14). `test/tinyPdf.mjs` builds a tiny, real PDF in memory, so the tests run the real parser without committing anyone's thesis.

## Why

The old JSON files didn't match the new model (Persons without roles, contributors on the thesis, draft/published, consent), and nothing loaded them anyway. A fresh database needs departments before anyone can be invited, and the Library Admin before anyone can invite. The 5 real theses have to go back in under the new rules. Pushing them through `thesisService` instead of inserting documents directly means they get the same checks and events as anything archived in the app.

## Concepts to be able to explain

- **Idempotent seeding.** Each record is matched on a natural key: department name, admin email, Roll Number, or a professor's name within their department. It is created only if missing, with `updateOne(..., { $setOnInsert }, { upsert: true })`. `$setOnInsert` only writes on insert, so a re-run never overwrites a record someone has since edited. Deploy steps get re-run, by people and by CI, so they must be safe to repeat.
- **Validate everything, then write.** Both scripts check all their input before the first write. The seed checks the admin settings first. The re-archive reads every PDF, checks every Admin and Author, and fills in metadata for every entry before uploading anything. One bad entry can't leave a database half-seeded or put a stray PDF in S3. It's a cheap stand-in for a transaction across MongoDB *and* S3, which no single transaction can cover.
- **Go through the service layer, not the database.** `rearchive` calls `thesisService.archive`, `publish` and the consent recorded at archive time. So department scope (`assertCanWrite`), the "at least one Author" rule and the `ThesisArchived` / `ThesisPublished` events all apply. A raw `insertMany` would skip those, and the Week 2 Activity Log would never hear about these theses.
- **The Library Admin can't archive.** Archiving needs an active Admin or Head Admin *of a department*, because the thesis goes into that Admin's department. So each manifest entry names who archives it (`archivedBy`), and that Admin must have joined through the invite chain first. The script enforces the same rule as the app instead of working around it.
- **Natural keys for people.** A student is the same Person wherever their Roll Number appears, across departments too. A professor has no number, so they are matched by exact name within the department. The manifest is the Admin's confirmation that the match is right (see CONTEXT.md, Roll Number).
- **Dependency injection for side effects.** `rearchive({ storage })` takes the storage object as an argument. Tests pass a fake that records uploads, and the CLI passes the real S3 module. `thesisService.archive` already takes `storage` the same way.
- **Keeping personal data out of a public repo.** Sample Persons use the reserved `example.test` domain and Roll Numbers starting `0000`, and a test checks this. The real manifest names real students, so it lives in a git-ignored folder. Test PDFs are generated in memory, not copied from real theses.
