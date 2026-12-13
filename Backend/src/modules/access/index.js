// Public surface of the access module (Admins, invites, login tokens).
// Other modules and the routes import only this file (ADR 0004).
const tokens = require('./tokens');
const { mailer } = require('./mailer');
const inviteService = require('./inviteService');
const authService = require('./authService');
const { AccessError } = require('./errors');
const { requireAuth, optionalAuth, requireRole } = require('./middleware');
const { registerEmailHandlers } = require('./emailHandlers');
const cookies = require('./cookies');

registerEmailHandlers();

module.exports = {
  tokens,
  cookies,
  mailer,
  inviteService,
  authService,
  AccessError,
  requireAuth,
  optionalAuth,
  requireRole,
};
