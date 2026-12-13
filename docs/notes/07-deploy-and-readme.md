# 07: Deploy config, Brevo email, and a README for the real product

## What changed

- **`render.yaml`** (repo root): a Render Blueprint for the API. One free web service in Singapore, `rootDir: Backend`, `npm ci` then `npm start`, health check at `/api/health` (from ticket 08). Every secret is declared with `sync: false`, so Render asks for it when the Blueprint is created and it never sits in git. `JWT_SECRET` uses `generateValue: true`, so Render creates a long random one.
- **`Frontend/vercel.json`**: rewrites `/api/*` to the Render service, then sends every other path to `index.html` so that deep links like `/thesis/<id>` work on refresh. `VITE_API_URL` stays unset, so the app calls `/api/...` on its own origin, as it does in dev through Vite's proxy (ticket 08).
- **Email goes through Brevo's HTTP API in production.** `mailer.js` now picks one of three transports from config: `brevo` when `BREVO_API_KEY` is set, `gmail` (SMTP) when only `EMAIL_USER` is set, and `none` (log a warning) otherwise. New settings: `BREVO_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME`. The startup Gmail login check only runs when Gmail is the transport.
- `Backend/package.json` pins `engines.node` to `22.x`, so Render runs the same Node version as local dev and the tests.
- **`README.md`** rewritten: it described a book-lending system that never existed. It now covers what ethesis@nitt is, the roles, screenshots, the architecture, running locally, tests, the ADRs, and the Render cold-start warning.
- **`docs/deploy.md`**: the step-by-step deploy guide (Atlas, S3 with a least-privilege IAM user and CORS, Brevo, Render, Vercel, seeding, smoke test, rollback).
- Tests: `test/mailer.test.mjs` (5). The Brevo transport takes `fetch` as a parameter, so the test checks the exact request without any network.

## Why

- **Render's free tier blocks outbound SMTP** (ports 25, 465 and 587) to stop spam from free accounts. Gmail through nodemailer would just time out once deployed, and every invite would fail. HTTPS is allowed, so an email API that you call over HTTPS works. Because ticket 02 put all sending behind `mailer.send({ to, subject, html })`, the swap touched one file and no invite logic.
- **A rewrite instead of cross-origin calls.** With the rewrite, the browser only ever talks to the Vercel origin. That matches the nginx setup planned for college servers, so the frontend code is the same in both places, and it makes an httpOnly login cookie possible later (architecture review, section 4).
- **Config as code, secrets as settings.** The *shape* of the deployment (service type, region, build and start commands, which variables exist) is in git and reviewable. The *values* of secrets are not.

## Concepts to be able to explain

- **Reverse proxy / rewrite vs CORS.** CORS is the browser asking another origin "may this page read your response?". A rewrite avoids the question: the browser calls its own origin, and the server (Vercel's edge) forwards the request. S3 still needs CORS, because the reader fetches the signed PDF link from S3 directly.
- **12-factor config.** The same build runs everywhere. Only environment variables change between laptop, Render and college servers. `config/env.js` is the one place that reads them, and `.env.example` lists them all.
- **Build-time vs run-time variables.** Render's variables are read when the API starts, so changing one just needs a restart. `VITE_*` variables are baked into the JavaScript bundle at build time, so changing one needs a rebuild.
- **Least privilege.** The API's AWS key can only put, get and delete objects in one bucket. If it leaks, the damage is limited to that bucket, not the whole AWS account. The old key was printed to logs, so it is rotated (replaced), not reused.
- **Cold starts.** Free Render services sleep after about 15 minutes with no traffic, and the next request waits while the container starts. It's a cost trade-off, not a bug, so the README says so up front.
- **SPA fallback.** The React router handles `/thesis/<id>` in the browser. The static host has no such file, so it must serve `index.html` for unknown paths, or a refresh gives a 404.
- **Dependency injection for I/O.** `brevoTransport({ fetch })` takes `fetch` as an argument, the same idea as `rearchive({ storage })` in ticket 06. The test passes a fake and checks the exact request, so it needs no network and no real key.
- **Trusting proxies.** Behind proxies, the TCP peer is the last proxy, not the visitor. `TRUST_PROXY=2` tells Express how many hops of `X-Forwarded-For` to believe. Too few and everyone shares one IP for rate limiting; too many and a visitor can fake their IP by sending their own header.
- **Health checks.** Render calls `/api/health` after each deploy and only routes traffic to the new version once it answers 200. A bad deploy then fails safely while the old version keeps serving.
