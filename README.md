# ethesis@nitt

A public archive of theses from NIT Tiruchirappalli, run by the central library. Department staff archive each thesis with its PDF and metadata. Anyone can browse and search the archive. The full text can be read in the browser only when the student has given consent, and even then it is view-only.

> **Live demo:** _link added after the first deploy_. The API runs on Render's free tier, which sleeps after about 15 minutes with no traffic. The first request after a pause can take up to a minute while it wakes up. After that it's fast.

| Home | Browse | Thesis record |
|---|---|---|
| ![Home page](docs/screenshots/home.jpg) | ![All theses](docs/screenshots/listing.png) | ![Thesis detail with Read button](docs/screenshots/detail.png) |

_The screenshots use made-up theses and people._

## Who uses it

| Role | Can |
|---|---|
| **Public** | Browse published theses by year, department, author, supervisor and degree type. Read the full text only if the Author gave Public Access Consent, in a view-only reader with the Author's name overlaid. |
| **Admin** (department staff or professor) | Archive, edit, publish and delete theses in **their own department**. Record consent on the student's behalf. |
| **Head Admin** (the HoD) | Everything an Admin can do, plus invite Admins to their department. |
| **Library Admin** | Invite one Head Admin per department. |

Students never log in. Admins join only by invitation, so the chain of trust runs Library Admin → Head Admin → Admin. The words used here (Person, Author, Supervisor, Public Access Consent, Publishing) are defined in [CONTEXT.md](CONTEXT.md).

## Why consent and a view-only reader?

Professors wanted to limit forgery and copying of theses. So a thesis's metadata is public, but its PDF is not. The server hands out a PDF link only for a thesis that is **published and has consent**, and that link expires after 10 minutes. Otherwise it answers 404 (draft) or 403 (no consent). This check is on the server, not just a hidden button. See [ADR 0002](docs/adr/0002-view-only-reader-as-anti-forgery.md).

## Architecture

```
Browser ── https://<app>.vercel.app  (React + Vite SPA on Vercel)
             │  /api/*  is rewritten by Vercel to the API, so the browser sees one origin
             ▼
Express API on Render  ── one codebase, split into modules:
  catalogue  theses, Persons, departments, publishing, consent
  access     Admins, invites, JWT tokens, mailer (Brevo HTTP API)
  ingestion  PDF storage on S3, metadata extraction
  events     domain events (ThesisArchived, ThesisPublished, ConsentChanged, InviteSent, ...)
        │                                  │
  MongoDB Atlas                     AWS S3 (private bucket, 10-minute signed links)
```

It is a **modular monolith**: one deployable, where each module exposes only its `index.js` (a lint rule to enforce that is planned, see ADR 0004). A low-traffic archive run by one developer doesn't need microservices, but clear modules make it easy to add a background worker later. Each route handler is thin and calls a service, and every important change emits a domain event. These are the seams the planned outbox and Activity Log plug into.

Design decisions are recorded as ADRs:

- [0001: Author and Supervisor are roles on a thesis, not kinds of person](docs/adr/0001-thesis-roles-live-on-the-link.md)
- [0002: Consented theses are view-only, with an on-screen watermark](docs/adr/0002-view-only-reader-as-anti-forgery.md)
- [0003: Background work goes through an outbox in MongoDB; Redis is disposable](docs/adr/0003-outbox-in-mongo-redis-is-disposable.md)
- [0004: One codebase, with API and worker as two entry points](docs/adr/0004-modular-monolith.md)
- [0005: The login token lives in an httpOnly cookie, so the API is same-origin](docs/adr/0005-login-token-in-httponly-cookie.md)

There is also an [architecture review](docs/architecture-review.md) of the code this rebuild started from, and per-change learning notes in [docs/notes](docs/notes).

**Stack:** React 18, Vite, Tailwind, react-pdf · Node 22, Express 5, Mongoose · MongoDB · AWS S3 · Brevo for email · Vitest and Supertest for tests.

## Run it locally

You need Node 22 and a MongoDB (a local `mongod`, or a free Atlas cluster).

```bash
# API
cd Backend
cp .env.example .env          # fill in MONGO_URI, JWT_SECRET, LIBRARY_ADMIN_*; AWS_* to upload PDFs
npm install
npm run seed                  # departments, the Library Admin, sample Persons (safe to re-run)
npm run dev                   # http://localhost:8081

# Frontend, in another terminal
cd Frontend
cp .env.example .env          # leave VITE_API_URL unset; Vite forwards /api to :8081
npm install
npm run dev                   # http://localhost:5173
```

Log in as the Library Admin from your `.env`, invite a Head Admin for a department, then archive a thesis as that Head Admin. Without email settings, the API logs a warning instead of sending invites. Set `BREVO_API_KEY` (or Gmail's `EMAIL_USER`/`EMAIL_PASS`) to send them.

To load existing PDFs through the same archive flow, see `npm run rearchive` in [docs/notes/06-seed-and-rearchive.md](docs/notes/06-seed-and-rearchive.md).

## Tests

```bash
cd Backend
npm test
```

The API tests run against a real, throwaway MongoDB that `mongodb-memory-server` starts for you. If it can't download `mongod` (some sandboxes block it), run `eval "$(bash scripts/test-mongo.sh)"` first. No test touches real email or S3.

## Deploy

Frontend on Vercel, API on Render, database on MongoDB Atlas, PDFs on S3. `render.yaml` and `Frontend/vercel.json` hold the platform config. Secrets live only in each platform's settings. The step-by-step guide is [docs/deploy.md](docs/deploy.md).

## Roadmap

- **Next:** an outbox plus a BullMQ worker for metadata extraction, uploads and emails; an Activity Log for Head Admins; idempotency keys; RS256 tokens; nginx and Docker Compose for hosting on college servers.
- **Later:** OCR for scanned pages, server-side watermarking, and a UI redesign.

## Contributors

Emmanuel ([Emmanuel-git123](https://github.com/Emmanuel-git123)), Muni-27, Vedanth2309.
