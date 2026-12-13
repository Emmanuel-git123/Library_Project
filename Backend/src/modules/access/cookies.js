// Where the login tokens live in the browser: httpOnly cookies (ADR 0005).
// httpOnly: page scripts can't read them, so an XSS bug can't steal them.
// Secure: sent over HTTPS only. SameSite=Strict: a page on another site
// can't make the browser send them, which is the main CSRF defence.
// This only works because the browser calls the API on the SAME origin as the
// frontend (/api, via a Vercel rewrite or nginx). Cross-site, the browser would
// drop Strict cookies.
const { config } = require('../../../config/env');

const ACCESS_COOKIE = 'access_token';
const REFRESH_COOKIE = 'refresh_token';
// The refresh cookie goes to one route only, so it isn't sent (and can't
// leak into logs) on every other request.
const REFRESH_PATH = '/api/auth/refresh';

const base = () => ({ httpOnly: true, secure: config.cookieSecure, sameSite: 'strict' });

// jsonwebtoken TTL strings like "15m" or "7d" in milliseconds.
const UNITS = { s: 1e3, m: 60e3, h: 3600e3, d: 86400e3 };
function ttlMs(ttl) {
  const match = /^(\d+)([smhd])$/.exec(String(ttl));
  if (!match) throw new Error(`Unsupported token lifetime "${ttl}" (use e.g. 15m or 7d)`);
  return Number(match[1]) * UNITS[match[2]];
}

function setSessionCookies(res, { accessToken, refreshToken }) {
  res.cookie(ACCESS_COOKIE, accessToken, { ...base(), path: '/api', maxAge: ttlMs(config.accessTokenTtl) });
  res.cookie(REFRESH_COOKIE, refreshToken, { ...base(), path: REFRESH_PATH, maxAge: ttlMs(config.refreshTokenTtl) });
}

function clearSessionCookies(res) {
  res.clearCookie(ACCESS_COOKIE, { ...base(), path: '/api' });
  res.clearCookie(REFRESH_COOKIE, { ...base(), path: REFRESH_PATH });
}

const readAccessToken = (req) => req.cookies?.[ACCESS_COOKIE];
const readRefreshToken = (req) => req.cookies?.[REFRESH_COOKIE];

module.exports = { setSessionCookies, clearSessionCookies, readAccessToken, readRefreshToken };
