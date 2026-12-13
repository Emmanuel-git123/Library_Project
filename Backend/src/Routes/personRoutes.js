const express = require('express');
const router = express.Router();

const {
  createPerson,
  getAllPeople,
  getPersonById,
  updatePerson,
  deletePerson,
} = require('../Controllers/personControllers');
const { requireAuth, requireRole } = require('../modules/access');

// Anyone may read Persons; only department Admins may change them.
const adminsOnly = [requireAuth, requireRole('ADMIN', 'HEAD_ADMIN')];

router.post('/', ...adminsOnly, createPerson);
router.get('/', getAllPeople);
router.get('/:id', getPersonById);
router.put('/:id', ...adminsOnly, updatePerson);
router.delete('/:id', ...adminsOnly, deletePerson);

module.exports = router;
