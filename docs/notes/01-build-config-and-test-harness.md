# 01 Fix the build, config hygiene, and a test harness

Ticket: `.scratch/rebuild/issues/01-build-config-and-test-harness.md`

## What changed

| Area | Before | After |
|---|---|---|
| Frontend build | `vite build` failed on Linux | Passes |
| Component folder | `src/Components` | `src/components` (matches the `@/components/ui` imports) |
| Image files | `library_3.JPG`, `energy_dep.JPG` imported as `.jpg` | Renamed to `.jpg` |
| API address | 27 hard-coded `http://localhost:8081` strings in 18 files | `src/lib/api.js` reads `VITE_API_URL`; pages call `apiFetch("/api/...")` |
| Backend settings | `process.env.X` read in 8 files, `dotenv.config()` called in 3 | `config/env.js` is the only file that reads the environment |
| Port and CORS | Port 8081 hard-coded, CORS open to every site | `PORT` and `CORS_ORIGIN` from the environment |
| Secret logging | Startup printed the AWS access key and secret; auth printed every decoded JWT | Both removed |
| Middleware files | `requireAdmin .js`, `requireActiveAdmin .js` (trailing space) | Space removed |
| App vs server | `server.js` built the app and called `listen` | `src/app.js` builds and exports `app`; `src/server.js` connects and listens |
| Mailer | Called Gmail as soon as any file imported it | `verifyMailer()` runs only from `server.js` |
| Tests | None (`npm test` exited with an error) | Vitest + Supertest against a real throwaway MongoDB |
| Examples | None | `Backend/.env.example`, `Frontend/.env.example` |

## How to run it

```bash
cd Backend
npm install
npm test          # downloads a mongod binary the first time, then runs the tests
```

Copy `.env.example` to `.env` in each app before running them for real.

If `npm test` can't download MongoDB (a locked-down network, as in the sandbox this was built in), get mongod from conda-forge instead:

```bash
eval "$(bash scripts/test-mongo.sh)" && npm test
```

## Why each change

**The case-sensitive build.** macOS and Windows treat `Components` and `components` as the same folder; Linux does not. So the app worked on laptops and broke on every Linux machine, which includes Vercel, Render and any college server. Renaming the folder to match the imports fixes it in one place. In git, a case-only rename needs two steps (`Components` to a temporary name, then to `components`), or git on a case-insensitive disk won't notice it.

**One API helper.** A URL repeated 27 times means 27 edits to deploy, and one missed edit is a page that silently talks to `localhost` in production. Now the address lives in one variable. Vite replaces `import.meta.env.VITE_API_URL` with the literal value at build time, which has two consequences worth knowing: changing it needs a rebuild, and anything in a `VITE_` variable is visible to anyone who opens the bundle, so never put a secret there.

**One config module.** When every file reads `process.env`, nobody can say which settings the app needs without searching the codebase. `config/env.js` is that list, and `.env.example` documents it. It is also the one place to add validation later (fail fast at startup if `JWT_SECRET` is missing).

**No secrets in logs.** Logs are copied into hosting dashboards, log services and screenshots in bug reports. Printing `AWS_SECRET_ACCESS_KEY` meant anyone who saw a log could upload to or delete from the S3 bucket. The decoded JWT log leaked admin ids and roles on every request. If those keys were ever printed on a shared machine, rotate them in AWS.

**CORS from the environment.** `cors()` with no options sends `Access-Control-Allow-Origin: *`, so any website could call the API from a visitor's browser. Limiting it to the frontend's origin is a cheap layer of defence. CORS is enforced by browsers only; it doesn't stop `curl` or a server, so it is not a replacement for authentication.

**Splitting `app` from `listen`.** Supertest takes an Express app and sends requests to it in the same process, without opening a port. That only works if you can import the app without starting a server or connecting to a database. This is the standard Express pattern for testing.

**Side effects at import time.** The mailer's `verify()` ran as soon as any file imported it, so loading the routes in a test made a network call to Gmail. A good rule: importing a module should only define things; starting connections belongs in the entry point.

**`connectDB` throws instead of exiting.** It used to call `process.exit(1)` on failure. Inside a test run, that kills the whole runner with no useful message. Now it throws, and `server.js` decides to exit.

## Concepts for interviews

- **Integration test vs unit test.** These tests send real HTTP requests through Express, mongoose and a real MongoDB. They catch problems a unit test with a mocked database can't, such as a wrong `populate`, a schema validation error or a query that MongoDB rejects. The cost is speed, which is fine at this size.
- **Why a real database and not a mock.** Mocks test your assumptions about MongoDB, not MongoDB. `mongodb-memory-server` starts a real `mongod` on a random port with a temporary data folder and deletes it afterwards. Nothing touches the real database.
- **Test isolation.** `afterEach(clearDB)` empties every collection, so tests can run in any order. Test files run one at a time (`fileParallelism: false`) because they share one mongod.
- **Vitest global setup and `provide`/`inject`.** `globalSetup` runs once in the main process (starts mongod); test files run in worker processes. `provide('mongoUri', ...)` passes the address across that boundary.
- **ESM tests over CommonJS code.** The backend uses `require`. Vitest test files are ES modules. Loading the app through `createRequire` makes sure the test and the app share one copy of mongoose and the models; importing it with `import` instead loaded the models twice and mongoose raised `OverwriteModelError`.
- **Twelve-factor config.** Code is the same everywhere; settings come from the environment. That is what lets one build run on a laptop, on Vercel and on a college server.
- **Test-first.** The test for `GET /api/thesis` was written first and failed (no `src/app.js`), then the code was changed until it passed.

## Not done here (later tickets)

- `npm run lint` in Frontend reports 35 problems that were there before this change (same count before and after). Not touched here.
- The bundle is 1.6 MB in one chunk; code splitting is a later improvement.
- The test-mongo script installs MongoDB 8.3.x from conda-forge, and mongodb-memory-server prints a harmless "possible version conflict" warning because it expects a slightly different 8.3 patch.
