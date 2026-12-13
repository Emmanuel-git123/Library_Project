const tokens = require('./tokens');

// Reads "Authorization: Bearer <token>" and puts the token's claims on req.user.
function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Access denied, token is not provided' });
  }
  try {
    req.user = tokens.verify(header.slice('Bearer '.length));
    return next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
}

// requireRole('LIBRARY_ADMIN') or requireRole('ADMIN', 'HEAD_ADMIN').
// Use after requireAuth.
const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });
  if (!roles.includes(req.user.role)) return res.status(403).json({ message: 'Access denied' });
  return next();
};

module.exports = { requireAuth, requireRole };
