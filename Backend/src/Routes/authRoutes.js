const express = require('express');
const router = express.Router();
const { userLogin, userRegister, sendInvite, refreshSession, logout, me } = require('../Controllers/authControllers');
const { requireAuth, requireRole } = require('../modules/access');
const { validate } = require('../http/validate');
const schemas = require('../http/schemas');

// app.js puts a rate limit in front of this whole router.
router.post('/login', validate({ body: schemas.auth.login }), userLogin);
router.post('/register', validate({ body: schemas.auth.register }), userRegister);
router.post('/refresh', refreshSession);
router.post('/logout', logout);
// The frontend can't read the httpOnly cookie, so it asks who is logged in.
router.get('/me', requireAuth, me);

// The service decides what each role may grant; this only keeps out callers
// who can never invite.
const canInvite = [requireAuth, requireRole('LIBRARY_ADMIN', 'HEAD_ADMIN'), validate({ body: schemas.auth.invite })];
router.post('/invites', ...canInvite, sendInvite);
// Old name, still called by the current frontend (AdminInvite.jsx).
router.post('/accept-invite', ...canInvite, sendInvite);

module.exports = router;
