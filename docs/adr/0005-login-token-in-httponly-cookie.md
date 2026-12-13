# The login token lives in an httpOnly cookie, so /api must stay same-origin

Admins used to keep a 10-hour JWT in `localStorage`, where any injected script can read it and send it elsewhere. We moved it to cookies the API sets: a 15-minute access token (`Path=/api`) and a 7-day refresh token (`Path=/api/auth/refresh`), both `httpOnly; Secure; SameSite=Strict`. Page scripts can't read them, so an XSS bug can no longer steal a login. The refresh route re-reads the Admin from the database, so a deactivation or role change takes effect within 15 minutes, not 10 hours. `SameSite=Strict` is the CSRF defence: the browser won't send the cookies on a request started by another site.

This only works if the browser calls the API on the **same origin** as the frontend. Cross-site, browsers drop `SameSite=Strict` cookies, and many block third-party cookies entirely. So every deployment must serve `/api` from the site's own origin: Vite's dev proxy locally, a Vercel rewrite to Render for the demo, and nginx on college servers. Pointing the frontend at a different API domain (the old `VITE_API_URL=https://api...`) will break login. Splitting them again would need `SameSite=None` plus an explicit CSRF token.

## Considered options

- **Keep `localStorage`**: no setup cost, but any XSS steals a 10-hour login. Rejected because it's the first thing a security reviewer asks about, and the same-origin proxy is needed anyway.
- **Server-side sessions** (a session id in a cookie, sessions in MongoDB or Redis): instant revocation, but a lookup on every request and more to run. The short access token gets most of the benefit. We may revisit in Week 2 if we need instant logout everywhere.

## Consequences

- A `Bearer` header is still accepted, for scripts and tests. A cross-site page can't make a browser add that header, so it adds no CSRF risk.
- The refresh token is stateless. Logging out clears the cookies, but a copied refresh token keeps working until it expires or the Admin is deactivated. A per-Admin token version would fix that if needed.
- Express must know how many proxies sit in front of it (`TRUST_PROXY`) to see the real client IP for the login rate limit.
