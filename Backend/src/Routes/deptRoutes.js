const express = require('express');
const router = express.Router();
const { createDepartment, getAllDepartments, getDepartmentById, updateDepartment, deleteDepartment } = require('../Controllers/deptControllers');
const { requireAuth, requireRole } = require('../modules/access');

// Anyone may read departments; only the Library Admin may change them.
const libraryAdminOnly = [requireAuth, requireRole('LIBRARY_ADMIN')];

router.post('/', ...libraryAdminOnly, createDepartment);
router.get('/', getAllDepartments);
router.get('/:id', getDepartmentById);
router.put('/:id', ...libraryAdminOnly, updateDepartment);
router.delete('/:id', ...libraryAdminOnly, deleteDepartment);

module.exports = router;
