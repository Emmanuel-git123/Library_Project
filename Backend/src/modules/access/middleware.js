const tokens = require('./tokens');
const { readAccessToken } = require('./cookies');

// The access token comes from the httpOnly cookie the browser sends (ADR 0005).
// An "Authorization: Bearer <token>" header is still accepted for scripts and
// tests; a cross-site page can't make a browser send that header, so it adds
// no CSRF risk.
function tokenFrom(req) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) return header.slice('Bearer '.length);
  return readAccessToken(req);
}

// Puts the token's claims on req.user, or answers 401.
function requireAuth(req, res, next) {
  const token = tokenFrom(req);
  if (!token) return res.status(401).json({ message: 'Access denied, token is not provided' });
  try {
    req.user = tokens.verify(token);
    return next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
}

// For public routes that show more to a logged-in Admin (e.g. their drafts).
// A missing or bad token simply means "anonymous", never a 401.
function optionalAuth(req, res, next) {
  const token = tokenFrom(req);
  if (token) {
    try {
      req.user = tokens.verify(token);
    } catch {
      req.user = undefined;
    }
  }
  return next();
}

// requireRole('LIBRARY_ADMIN') or requireRole('ADMIN', 'HEAD_ADMIN').
// Use after requireAuth.
const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });
  if (!roles.includes(req.user.role)) return res.status(403).json({ message: 'Access denied' });
  return next();
};

module.exports = { requireAuth, optionalAuth, requireRole };
