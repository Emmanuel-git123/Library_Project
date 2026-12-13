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
const { validate } = require('../http/validate');
const schemas = require('../http/schemas');

// Anyone may read Persons; only department Admins may change them.
const adminsOnly = [requireAuth, requireRole('ADMIN', 'HEAD_ADMIN')];

router.post('/', ...adminsOnly, validate({ body: schemas.person.create }), createPerson);
router.get('/', validate({ query: schemas.person.listQuery }), getAllPeople);
router.get('/:id', getPersonById);
router.put('/:id', ...adminsOnly, validate({ body: schemas.person.update }), updatePerson);
router.delete('/:id', ...adminsOnly, deletePerson);

module.exports = router;
