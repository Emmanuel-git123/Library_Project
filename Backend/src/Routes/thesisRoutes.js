const express = require('express');
const upload = require('../../middleware/upload');
const authMiddleware = require('../../middleware/authMiddleware');
const { requireAuth, optionalAuth, requireRole } = require('../modules/access');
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

const deptStaff = [requireAuth, requireRole('ADMIN', 'HEAD_ADMIN')];

router.post('/extract', authMiddleware, upload.single('pdf'), extractMetadata);
router.post('/create', authMiddleware, upload.single('pdf'), createThesis);

// Public. The service decides: 404 for a draft, 403 without consent.
router.get('/pdf/:id', getSignedURL);
// Public, but an Admin's token also shows their own department's drafts.
router.get('/', optionalAuth, getAllThesis);
router.get('/:id', optionalAuth, getThesisById);

router.post('/:id/publish', ...deptStaff, publishThesis);
router.put('/:id/consent', ...deptStaff, setConsent);

router.put('/:id', authMiddleware, updateThesis);
router.delete('/:id', authMiddleware, deleteThesis);

module.exports = router;
