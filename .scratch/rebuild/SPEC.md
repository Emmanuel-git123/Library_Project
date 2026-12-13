# Spec: ethesis rebuild (Week 1 and Week 2)

Vocabulary follows [CONTEXT.md](../../CONTEXT.md). Decisions: [docs/adr](../../docs/adr).

## Goal

A portfolio-ready ethesis@nitt within two weeks, built so it can be pitched to NIT Trichy for hosting on college servers.

- **Week 1:** a correct, secure, deployed core.
- **Week 2:** reliability and operations features layered on top.
- **Later:** a full UI redesign. Out of scope here.

## Who does what

| Actor | Can |
|---|---|
| Public | Browse and search published theses. Read the full text of a thesis only if it has Public Access Consent, in the view-only reader. |
| Admin (department staff or professor) | Archive, edit, publish and delete theses in **their own department**. Record consent on the student's behalf. |
| Head Admin (HoD) | Everything an Admin can do, plus invite Admins to their department. In Week 2, also read the Activity Log. |
| Library Admin | Invite one Head Admin per department. Manage departments. |

Students and other Persons never log in.

## Week 1: what must be true at the end

1. The frontend builds on Linux. The backend runs from environment config alone (no hard-coded `localhost:8081`, and no secrets printed to logs).
2. There is an automated test suite (backend API tests against a real MongoDB), and it runs with one command.
3. A Thesis has one or more Authors and zero or more Supervisors. Author and Supervisor are roles on the link between a Person and a Thesis (ADR 0001). The Person's back-reference array is removed, so creating a thesis is a single write.
4. Every Admin belongs to one Department. An invite carries the role and department it grants. Each department's Head Admin is invited by the Library Admin, and each Admin by their own Head Admin. The Library Admin is created by a one-off seed script.
5. Every write route checks the caller's role and department. The department and person routes are no longer open to anonymous callers.
6. A thesis is either a **draft** (visible to Admins only) or **published**. Public listings and details show only published theses.
7. Consent is recorded by an Admin, along with who recorded it and when. The PDF link endpoint returns a 10-minute link only for **published + consented** theses. Otherwise it returns 404 for drafts or 403 for no consent. The reader stays view-only, with the name overlay (ADR 0002).
8. The database is seeded fresh with departments, a Library Admin and sample Persons, and the 5 existing PDFs are re-archived through the new flow.
9. Deployed: frontend on Vercel, API on Render, MongoDB Atlas, PDFs on S3. The README describes the real product and how to run it.

## Seams to leave for Week 2

Week 1 code must put these in place so Week 2 only *adds behaviour* behind them.

- **Thin controllers over services.** Route handlers parse the request and call a service (`thesisService.create`, `inviteService.send`, and so on). Business rules live in services, which tests call through the HTTP API.
- **One `domainEvents.emit(name, payload)` call** at every meaningful change: `ThesisArchived`, `ThesisPublished`, `ConsentChanged`, `InviteSent`, `AdminJoined`. In Week 1 it runs the side effect inline (for example, sending the invite email). In Week 2 the same call writes an outbox record inside the transaction instead, and the Activity Log reads the same events.
- **One `tokens` module** with `sign(claims)` and `verify(token)`. Week 2 swaps HS256 for RS256 with a key id in this one file.
- **One `storage` module** for S3 put and signed-get. Nothing else imports the AWS SDK.
- **The PDF is parsed in one function**, `extractMetadata(buffer)`, which Week 2 moves into a background job.

## Week 2: features (to be ticketed after Week 1)

- Outbox plus a BullMQ worker on Redis (ADR 0003) for metadata extraction, the S3 upload and invite emails. Every handler is safe to run twice.
- The Activity Log for Head Admins, built on the domain events.
- An `Idempotency-Key` header on archiving a thesis and sending an invite.
- RS256 JWTs with a `kid` header. Keys come from the environment.
- nginx and Docker Compose for college servers: serve the frontend build, proxy `/api` to the backend, rate-limit requests, and run MongoDB as a replica set.

## After Week 2

- OCR as a background job, run only on pages with no text layer.

## Out of scope

Student logins, server-side watermarking, full-text search, and the UI redesign.
