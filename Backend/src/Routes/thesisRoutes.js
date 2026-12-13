const express = require('express');
const upload = require('../../middleware/upload');
const { requireAuth, optionalAuth, requireRole } = require('../modules/access');
const { validate } = require('../http/validate');
const schemas = require('../http/schemas');
const {
  createThesis,
  getAllThesis,
  getThesisById,
  getSignedURL,
  updateThesis,
  deleteThesis,
  extractMetadata,
  publishThesis,
  setConsent,
} = require('../Controllers/thesisController');
const router = express.Router();

// Writes need a login (401) from a department Admin or Head Admin (403),
// checked before multer reads the PDF. thesisService then checks that the
// account is active and that the thesis is in the Admin's own department.
const departmentAdmins = [requireAuth, requireRole('ADMIN', 'HEAD_ADMIN')];

router.post('/extract', ...departmentAdmins, upload.single('pdf'), extractMetadata);
router.post('/create', ...departmentAdmins, upload.single('pdf'), validate({ body: schemas.thesis.create }), createThesis);

// Public. The service decides: 404 for a draft, 403 without consent.
router.get('/pdf/:id', getSignedURL);
// Public, but an Admin's token also shows their own department's drafts.
router.get('/', optionalAuth, validate({ query: schemas.thesis.listQuery }), getAllThesis);
router.get('/:id', optionalAuth, getThesisById);

router.post('/:id/publish', ...departmentAdmins, publishThesis);
router.put('/:id/consent', ...departmentAdmins, validate({ body: schemas.thesis.consent }), setConsent);

router.put('/:id', ...departmentAdmins, validate({ body: schemas.thesis.update }), updateThesis);
router.delete('/:id', ...departmentAdmins, deleteThesis);

module.exports = router;
