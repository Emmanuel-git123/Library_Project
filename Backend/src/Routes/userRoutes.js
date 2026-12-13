const express = require('express');
const router = express.Router();

const {
    createUser,
    getAllUsers,
    getUserById,
    updateUser,
    deleteUser
} = require('../Controllers/userControllers');
const { requireAuth, requireRole } = require('../modules/access');

// Anyone may read Persons; only department Admins may change them.
const adminsOnly = [requireAuth, requireRole('ADMIN', 'HEAD_ADMIN')];

router.post('/', ...adminsOnly, createUser);
router.get('/', getAllUsers);
router.get('/:id', getUserById);
router.put('/:id', ...adminsOnly, updateUser);
router.delete('/:id', ...adminsOnly, deleteUser);

module.exports = router;
