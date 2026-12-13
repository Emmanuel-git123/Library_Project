# Architecture review: ethesis@nitt

**Date:** 2026-12-13
**Scope:** `v3-experimental` (the code at `v2-experimental`), plus the planned Week 1 and Week 2 work in [.scratch/rebuild/SPEC.md](../.scratch/rebuild/SPEC.md).
**Constraints:** portfolio-ready in 1 to 2 weeks; free tiers for the demo; possibly hosted on NIT Trichy servers later; one developer.

## 1. The system today

```
Browser (React SPA, Vite)
  │  JWT in localStorage, hard-coded http://localhost:8081
  ▼
Express 5 API (one process)
  ├── /api/thesis   extract metadata (pdf-parse) · create · list · detail · signed PDF link
  ├── /api/auth     login · register (with invite) · send invite (nodemailer/Gmail)
  ├── /api/users    Persons (named "User")      ← no auth on any route
  └── /api/depts    Departments                 ← no auth on any route
        │                    │
   MongoDB (Mongoose)     AWS S3 (PDFs, private; 10-minute signed GET links)
```

**Overall shape: right for the problem.** This is a single API with a single-page frontend in front of a document store and object storage. It's a small, low-traffic archive maintained by one developer and likely to be self-hosted by a college. Microservices, GraphQL or a separate search service would add cost without benefit. Keep it a **modular monolith**: one deployable, with clear internal modules. Week 2 adds a worker as a second *entry point* into the same codebase, not a second service (see ADR 0004).

The problems are inside the boxes, not in the boxes themselves.

## 2. Findings

Severity: **Critical** = breaks a promise made to students or professors, or leaks secrets. **High** = a correctness or security bug that will show up in the demo or the pitch. **Medium** = a design issue that slows Week 2. **Low** = cleanup.

| # | Severity | Finding | Where | Covered by |
|---|---|---|---|---|
| 1 | Critical | AWS access key **and secret** are printed to the console on every start. | `src/server.js` | Ticket 01 (also rotate the key) |
| 2 | Critical | The PDF link endpoint needs no login and checks neither consent nor publish status, so anyone with an ID gets a downloadable S3 link. | `getSignedURL` | Ticket 05 |
| 3 | Critical | `/api/users` and `/api/depts` allow anonymous create, update and **delete**. | Routes | Ticket 02 |
| 4 | High | **The public cannot read a consented thesis at all.** The viewer route is behind `ProtectedRoute` and the detail page redirects to login. This is the opposite of the intended design: public reading with consent. | `App.jsx`, `ThesisDetail.jsx` | **Ticket 05 (amended)** |
| 5 | High | No Head Admin can ever be created through the app (register always creates `ADMIN`), and Admins have no department, so department scoping is impossible. | `authControllers`, `Admin` | Ticket 02 |
| 6 | High | Thesis update and delete only check for "any logged-in Admin". Update overwrites fields with `undefined` and skips schema validation. Delete leaves the PDF orphaned in S3. | `updateThesis`, `deleteThesis` | Tickets 04 + **08** |
| 7 | High | The invite email is sent **before** the invite is saved. If the save fails, the person gets a link that doesn't work. This is the dual-write problem the outbox solves. | `acceptInvite` | Ticket 02 (save first), outbox in Week 2 |
| 8 | High | Login answers "User not found" and "Incorrect password" differently, which lets anyone check which emails have accounts, and there is no rate limit. | `userLogin` | **Ticket 08** |
| 9 | Medium | The JWT lives 10 hours and embeds `status`, so deactivating an Admin takes up to 10 hours to take effect. It's also stored in `localStorage`, where any XSS can read it. | `authControllers`, frontend | **Decision below**, ticket 08 |
| 10 | Medium | Creating a thesis is a dual write (save the thesis, then push its id onto each Person). A crash in between leaves them inconsistent. | `createThesis` | Ticket 03 removes the back-reference |
| 11 | Medium | The PDF goes over the network twice (once to extract, once to create) and is held whole in memory and parsed inside the request. | `extract` + `create` | Week 2 job; acceptable for Week 1 |
| 12 | Medium | No input validation layer, no central error handler, no health check, and no pagination on listings. There are no indexes for the department, year and degree filters. | API-wide | **Ticket 08** |
| 13 | Medium | CORS allows any origin, and the JSON body limit is 30 MB even though PDFs come through multer. | `server.js` | Ticket 01 |
| 14 | Low | Four UI systems (Chakra, MUI, shadcn/Radix, Tailwind), three animation libraries and three.js. This means a heavy bundle and inconsistent styling. | Frontend | The later redesign; don't fight it now |
| 15 | Low | Dead code and dependencies: Cloudinary, `firebase-admin`, `exp.js` (has a hard-coded password), `multer-storage-cloudinary`, both `cmdk` and `react-cmdk`, `@react-pdf/renderer` next to `react-pdf`. | Both apps | **Ticket 08** |
| 16 | Low | The pdf.js worker loads from unpkg at runtime. College networks may block it, and it's an extra outside dependency. | `PDFViewer.jsx` | **Ticket 08**: bundle the worker locally |

## 3. The planned architecture (end of Week 2)

```
            ┌───────────── nginx (college) / Vercel rewrite (demo) ─────────────┐
            │  /        → SPA static files                                      │
            │  /api/*   → API                         rate limit on /api/auth   │
            └──────────────────────────────┬────────────────────────────────────┘
                                           ▼
     API process: routes → services → domainEvents.emit ─┐
                                 │                         │ same Mongo transaction
                                 ▼                         ▼
                              MongoDB  ◄──── outbox ──► relay ──► BullMQ (Redis)
                                 ▲                                    │
                                 └─────── worker (extract, S3, email) ◄┘
                                          Activity Log ← domain events
     tokens module: RS256 + kid  ·  storage module: S3  ·  Idempotency-Key on writes
```

**Assessment of each Week 2 piece**

- **Outbox + BullMQ: sound,** and ADR 0003 already handles losing Redis's data. One condition: MongoDB transactions need a replica set. Atlas has one by default; Docker Compose must start `mongod --replSet`. Keep the relay's polling interval in an environment variable.
- **Activity Log: sound,** and nearly free once domain events exist. Store events in an append-only collection indexed by department and time.
- **Idempotency keys: sound.** Store each key with the hash of its request and the response it produced, delete them after 24 hours (a TTL index), and return the stored response when the same key comes in again.
- **RS256: fine, but be honest about why.** With one API and an in-process worker, nothing yet *needs* to verify tokens without the private key. Its value is in practising key rotation (`kid`) and preparing for a second service or for nginx to check tokens. That's a fair line for a portfolio, as long as it isn't claimed as a security fix.
- **Reverse proxy: sound, and it unlocks a better auth design** (below). If the demo uses Vercel rewrites to send `/api` to Render, the frontend and API share one origin, exactly as they would behind nginx on college servers.

## 4. Decision needed: where the login token lives

The browser currently keeps the JWT in `localStorage`. Once `/api` is same-origin (Vercel rewrite for the demo, nginx on college servers), the API can set it as an **httpOnly, Secure, SameSite=Strict cookie** instead. Page scripts can't read it then, so an XSS bug can't steal it, and it's what an interviewer will expect. A short-lived token (15 minutes) plus a refresh cookie also fixes finding 9. The cost is roughly half a day in Week 1 and a CSRF check on write routes (SameSite=Strict covers most of it).

**Recommendation:** move to cookies in Ticket 08, built on the `tokens` module so RS256 still lands in Week 2 unchanged.

## 5. Changes made to the plan

- **Ticket 05 amended:** make the viewer route public, and show "Read" for consented theses without asking for a login.
- **Ticket 08 added:** hardening quick wins (findings 6, 8, 12, 15, 16, plus the cookie decision).
- **ADR 0004 added:** modular monolith, with API and worker as two entry points.
