const express = require('express');
const upload = require('../../middleware/upload');
const { requireAuth, requireRole } = require('../modules/access');
const { createThesis, getAllThesis, getThesisById, getSignedURL, updateThesis, deleteThesis, extractMetadata } = require('../Controllers/thesisController');
const router = express.Router();

// Writes need a login (401) from a department Admin or Head Admin (403),
// checked before multer reads the PDF. thesisService then checks that the
// account is active and that the thesis is in the Admin's own department.
const departmentAdmins = [requireAuth, requireRole('ADMIN', 'HEAD_ADMIN')];

router.post('/extract', ...departmentAdmins, upload.single('pdf'), extractMetadata);
router.post('/create', ...departmentAdmins, upload.single('pdf'), createThesis);

router.get('/pdf/:id', getSignedURL);
router.get('/', getAllThesis);
router.get('/:id', getThesisById);

router.put('/:id', ...departmentAdmins, updateThesis);
router.delete('/:id', ...departmentAdmins, deleteThesis);

module.exports = router;
