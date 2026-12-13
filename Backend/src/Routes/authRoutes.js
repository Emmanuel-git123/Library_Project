const express = require('express');
const router = express.Router();
const { userLogin, userRegister, sendInvite } = require('../Controllers/authControllers');
const { requireAuth, requireRole } = require('../modules/access');

router.post('/login', userLogin);
router.post('/register', userRegister);

// The service decides what each role may grant; this only keeps out callers
// who can never invite.
const canInvite = [requireAuth, requireRole('LIBRARY_ADMIN', 'HEAD_ADMIN')];
router.post('/invites', ...canInvite, sendInvite);
// Old name, still called by the current frontend (AdminInvite.jsx).
router.post('/accept-invite', ...canInvite, sendInvite);

module.exports = router;
