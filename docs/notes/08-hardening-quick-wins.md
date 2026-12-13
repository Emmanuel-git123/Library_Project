# 08: Hardening quick wins

## What changed

**Login (ADR 0005)**
- Login now sets two **httpOnly, Secure, SameSite=Strict cookies** and returns no token in the body:
  - `access_token`: 15 minutes, sent to every `/api` route.
  - `refresh_token`: 7 days, sent only to `/api/auth/refresh`.
- New routes:
  - `POST /api/auth/refresh` swaps a refresh cookie for new cookies. It re-reads the Admin first, so a deactivated or deleted Admin is refused.
  - `POST /api/auth/logout` clears both cookies.
  - `GET /api/auth/me` tells the frontend who is logged in, because the frontend can no longer read the token.
- `tokens.js` has two token kinds (`typ: access | refresh`), and each verify function accepts only its own kind. It is still the only file that knows the algorithm, so the RS256 swap in Week 2 stays a one-file change.
- Login answers **"Invalid email or password"** (401) for both an unknown email and a wrong password. It also runs bcrypt against a dummy hash when the email is unknown, so response timing doesn't give the answer away.
- **Rate limit:** 10 failed `/api/auth` attempts per IP per 15 minutes, then 429. Successful requests and GETs don't count.

**API**
- **zod validation**: every route that takes a body or a query has a schema in `src/http/schemas.js`, applied by one middleware (`src/http/validate.js`). Unknown fields are dropped and strings like `"2025"` become numbers. Thesis and Person edits use `$set` with only the validated fields, plus `runValidators`.
- **One error handler** (`src/http/errors.js`) turns zod, multer, JSON-parse and service errors into 4xx answers, and anything else into a plain 500. Details go only to the log. Unknown `/api/...` routes get a JSON 404.
- **`GET /api/health`** pings MongoDB: 200 `{status:"ok", db:"up"}`, or 503.
- **Pagination**: `GET /api/thesis` and `GET /api/people` take `?page=&limit=`. The default is 20 and the maximum 100. Responses add `total`, `page`, `limit` and `totalPages`, and keep the old keys. Persons by role are now filtered by department inside the database, before paging.
- **Indexes**: Thesis `{departmentId:1, year:-1}` and `{degreeType:1, year:-1}`; Person `{departmentId:1, name:1}`. The existing `{contributors.person, contributors.role}` index already serves lookups by Person, because a compound index serves any query on its first field.
- **Deleting a thesis deletes its PDF** through `storage.remove`, and emits `ThesisDeleted`.
- **Dead code removed**: Cloudinary, `firebase-admin`, `multer-storage-cloudinary`, `exp.js`. `nodemon` moved to devDependencies.

**Frontend**
- Calls go to `/api` on the site's own origin. `npm run dev` proxies them to the backend (`API_PROXY_TARGET`, default `http://localhost:8081`).
- `localStorage` and `jwt-decode` are gone. `lib/session.js` (`useSession`) asks `/api/auth/me`. `apiFetch` sends the cookie, and on a 401 it refreshes once and retries.
- The pdf.js worker is bundled from `pdfjs-dist`, pinned to react-pdf's exact version, instead of loading from unpkg.
- Removed the unused `react-cmdk`, `@react-pdf/renderer`, `jwt-decode` and `axios`.
- Pages that still count over every thesis in the browser (charts, department counts) ask for `limit=100`.

## Why

These are findings 6, 8, 9, 12, 15 and 16 of `docs/architecture-review.md`. Each one is small, but together they are what a reviewer checks first: can a script steal the login, can I find out which emails have accounts, can I guess passwords forever, what happens when I send garbage, and does a stack trace leak.

## Concepts to be able to explain

- **httpOnly cookie vs localStorage.** Both are readable by the browser, but only `localStorage` is readable by JavaScript. With XSS, an attacker's script runs as your page, so anything in `localStorage` is theirs. An httpOnly cookie is still *sent* by the browser, but script can't read or copy it out.
- **SameSite and CSRF.** Cookies are sent automatically, which is the CSRF risk: another site makes your browser call our API. `SameSite=Strict` means the browser only sends the cookie when the request starts from our own site. That's also why `/api` must be same-origin (ADR 0005).
- **Access and refresh tokens.** A JWT can't be revoked; it's valid until it expires. So the access token is kept short (15 min), and the long-lived refresh token is exchanged only at one route that checks the database. The cost of a database read is paid once every 15 minutes, not on every request.
- **Token confusion.** Both tokens are signed with the same key, so without the `typ` check a refresh token would work as an access token. Typing tokens and checking the type is cheap insurance.
- **User enumeration and timing.** Different messages ("user not found" or "wrong password") reveal which emails exist. Even with the same message, skipping bcrypt for unknown emails makes those replies faster. The dummy-hash compare evens that out.
- **Rate limiting behind proxies.** The limiter keys on the client IP. Behind Render, Vercel or nginx, the TCP peer is the proxy, so Express must be told how many proxy hops to trust (`trust proxy`) before it will read `X-Forwarded-For`. Too few hops and every user shares the proxy's IP, so one attacker locks everyone out. Too many and an attacker can fake the header to dodge the limit.
- **Validate at the edge, $set in the middle.** Schema validation rejects bad input with a useful 400 before any business code runs. `$set` with only the validated fields means a missing field is "unchanged", never "set to undefined".
- **Central error handling.** One place decides what the outside world sees. Known errors become 4xx with a message. Unknown ones become a bare 500, with details in the log only.
- **Offset pagination and its limit.** `skip/limit` is simple and fine at this size. On very large collections `skip` gets slow, and cursor pagination ("after id X") is the fix. A stable sort (`year, _id`) keeps pages from overlapping.
- **Compound index prefixes.** An index on `{a, b}` also serves queries on `a` alone, so a separate `{a}` index is wasted write cost.
- **Ordering two writes (DB and S3).** We delete the database row first. If S3 then fails, the result is an orphaned file (harmless and logged) rather than a thesis pointing at a missing PDF. Week 2 makes the S3 delete a retried job.

## Tests

`Backend/test/cookieAuth.test.mjs` and `Backend/test/hardening.test.mjs` cover:
- Cookie flags and paths, and that no token is in the body.
- The 15-minute lifetime.
- `/me`, and that neither token kind works in the other's place.
- Refresh rotation, and that refresh picks up role changes and refuses deactivated or deleted Admins.
- Logout.
- The health check.
- Bad JSON, unknown routes, non-PDF uploads, and that internal errors don't leak.
- Validation on login, Person, thesis edit and department.
- That partial edits keep the other fields.
- The identical login error, the rate limit, and that successful logins don't count.
- Thesis, Person and role pagination, the indexes, and the S3 delete, including when S3 fails.

The frontend login was also checked by hand in Chromium:
- The cookies are httpOnly and invisible to `document.cookie`.
- When the access cookie is removed, the app refreshes it without a visible logout.
- Logout clears both cookies.
