// Thin controllers: read the request, call the access module, shape the reply.
// The rules (who may invite whom, what an invite grants) live in
// src/modules/access/inviteService.js.
const { authService, inviteService, AccessError } = require('../modules/access');

const fail = (res, error, what) => {
    if (error instanceof AccessError) return res.status(error.status).json({ message: error.message });
    console.error(`Error ${what}:`, error);
    return res.status(500).json({ message: 'Internal server error' });
};

const adminSummary = (admin) => ({
    username: admin.username,
    email: admin.email,
    role: admin.role,
    departmentId: admin.departmentId,
});

const userLogin = async (req, res) => {
    try {
        const { admin, token } = await authService.login(req.body);
        res.status(200).json({ message: 'Login Successfull', token, admin: adminSummary(admin) });
    } catch (error) {
        fail(res, error, 'logging in');
    }
};

const userRegister = async (req, res) => {
    try {
        const admin = await inviteService.register(req.body);
        res.status(201).json({ message: 'Admin successfully created', admin: adminSummary(admin) });
    } catch (error) {
        fail(res, error, 'registering');
    }
};

const sendInvite = async (req, res) => {
    try {
        const invite = await inviteService.send(req.user, req.body);
        res.status(201).json({
            message: 'Invite sent successfully',
            invite: { email: invite.email, role: invite.role, departmentId: invite.departmentId, expiresAt: invite.expiresAt },
        });
    } catch (error) {
        fail(res, error, 'sending invite');
    }
};

module.exports = { userLogin, userRegister, sendInvite };
