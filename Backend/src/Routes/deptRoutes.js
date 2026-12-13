const express = require('express');
const router = express.Router();
const { createDepartment, getAllDepartments, getDepartmentById, updateDepartment, deleteDepartment } = require('../Controllers/deptControllers');
const { requireAuth, requireRole } = require('../modules/access');
const { validate } = require('../http/validate');
const schemas = require('../http/schemas');

// Anyone may read departments; only the Library Admin may change them.
const libraryAdminOnly = [requireAuth, requireRole('LIBRARY_ADMIN')];

router.post('/', ...libraryAdminOnly, validate({ body: schemas.department }), createDepartment);
router.get('/', getAllDepartments);
router.get('/:id', getDepartmentById);
router.put('/:id', ...libraryAdminOnly, validate({ body: schemas.department }), updateDepartment);
router.delete('/:id', ...libraryAdminOnly, deleteDepartment);

module.exports = router;
