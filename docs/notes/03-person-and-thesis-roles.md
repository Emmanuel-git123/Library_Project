# 03: Person with per-thesis Author and Supervisor roles

## What changed

- `User` is now **`Person`** (`Backend/src/modules/catalogue/Person.js`). It has no `role` and no `thesis` array. It gained an optional `rollNumber` (unique, sparse).
- `Thesis` replaced `author` + `supervisor` with **`contributors: [{ person, role: 'AUTHOR' | 'SUPERVISOR' }]`**. The schema rejects a thesis with no Author.
- The rules moved out of the controllers into **`thesisService`** and **`personService`**. Controllers now only read the request, call one service function, and turn errors into status codes.
- New **`ingestion`** module: `storage` (the only code that imports the AWS SDK) and `extractMetadata(buffer)`, split into a PDF step and a pure `parseMetadataText(text)` step.
- Archiving emits **`ThesisArchived`** through ticket 02's `domainEvents`, so Week 2's outbox and Activity Log pick it up without code changes here.
- `/api/users` became **`/api/people`** (writes still need an Admin, from ticket 02). `GET /api/people?role=AUTHOR` (or `SUPERVISOR`) lists the Persons who hold that role on at least one thesis, with a `thesisCount`.
- Thesis JSON now has `contributors` plus derived `authors` and `supervisors` lists. The upload form picks several Authors, and the detail page lists every contributor.

## Why

**The old model couldn't describe reality.** A professor writes their own Ph.D. and supervises other theses, and a thesis can have two Authors. A fixed `role` on the person makes both impossible (ADR 0001). Putting the role on the *link* between a Person and a Thesis fixes it.

**Archiving was a dual write.** The old `createThesis` saved the thesis and then pushed its id onto each Person. If the server crashed between those writes, the data disagreed. Now the thesis is the only place the relationship is stored, so archiving writes **one document**. MongoDB writes to a single document are atomic, so there is nothing to get out of sync. "Which theses is this Person on?" is answered by a query instead.

## Concepts to be able to explain

- **Association with attributes (a "link" with data).** In SQL this would be a join table `thesis_contributors(thesis_id, person_id, role)`. In MongoDB we embed that table inside the thesis as an array, because a thesis has only a handful of contributors and we always read them with the thesis.
- **Embed vs reference.** The contributor *link* is embedded. The Person itself is referenced by id (and loaded with `populate`), because the same Person appears on many theses and their name should be stored once.
- **Single source of truth.** Storing a relationship in two places (thesis → person and person → thesis) means two writes, and they can disagree. Store it once and derive the other direction with a query (`$elemMatch`) or an aggregation (`$unwind` + `$group`).
- **`$elemMatch`.** `{ contributors: { $elemMatch: { person: X, role: 'AUTHOR' } } }` requires both conditions to hold on *the same* array entry. Without it, a thesis where X is a Supervisor and someone else is an Author would wrongly match.
- **Sparse unique index.** `rollNumber` is unique but professors have none. A sparse index only includes documents that have the field, so many Persons can lack it without colliding.
- **Thin controllers, services hold the rules.** The HTTP layer is replaceable (Week 2's worker calls the same services without HTTP). Services throw `ValidationError` / `NotFoundError` with a status, and one helper maps them to responses.
- **Validate before side effects.** `archive` checks "at least one Author" and the schema *before* uploading to S3, so a bad request never leaves an orphaned PDF in the bucket.
- **Modules with one public face (ADR 0004).** `catalogue` and `ingestion` each export only from `index.js`. Code outside imports `require('../modules/catalogue')`, never a file inside it.
- **Test seams.** Tests replace `storage.put` with `vi.spyOn(...)`, so they never touch AWS. That only works because callers use `storage.put(...)` on the shared object rather than destructuring `put` at import time.

## Tests (Backend/test/contributors.test.mjs)

- A thesis with two Authors is archived through the API and its detail lists both.
- Archiving doesn't modify Person documents (single write).
- The same Person is an Author on one thesis and a Supervisor on another, and shows up on both the Authors and Supervisors listings.
- Archiving emits `ThesisArchived` with the thesis, department and Admin.
- A thesis with no Author gets 400 from the API (and nothing is uploaded) and is rejected by the model.
- Editing contributors can't remove the last Author; editing the title leaves other fields alone.
- Person has no `role`/`thesis`; Roll Number is optional but unique.

## Interview questions this prepares you for

- "Why not keep an array of thesis ids on the person for fast lookups?" Two writes, no transaction, drift. An index on `contributors.person` makes the reverse lookup fast anyway.
- "How would you model this in Postgres?" `people`, `theses`, and `thesis_contributors(thesis_id, person_id, role)` with a composite primary key, plus a check that each thesis has an AUTHOR row (a trigger or an application rule).
- "What's left for later?" Department checks on writes (ticket 04), publishing and consent (05).
