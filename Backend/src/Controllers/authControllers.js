// Thin controllers: read the request, call the access module, shape the reply.
// The rules (who may invite whom, what an invite grants) live in
// src/modules/access/inviteService.js.
const { authService, inviteService, cookies } = require('../modules/access');
const { sendError } = require('./sendError');

const adminSummary = (admin) => ({
    username: admin.username,
    email: admin.email,
    role: admin.role,
    departmentId: admin.departmentId,
});

// The tokens go into httpOnly cookies only, never the response body, so no
// page script ever holds them (ADR 0005).
const userLogin = async (req, res) => {
    try {
        const { admin, accessToken, refreshToken } = await authService.login(req.body);
        cookies.setSessionCookies(res, { accessToken, refreshToken });
        res.status(200).json({ message: 'Login successful', admin: adminSummary(admin) });
    } catch (error) {
        sendError(res, 'userLogin')(error);
    }
};

const refreshSession = async (req, res) => {
    try {
        const { admin, accessToken, refreshToken } = await authService.refresh(cookies.readRefreshToken(req));
        cookies.setSessionCookies(res, { accessToken, refreshToken });
        res.status(200).json({ admin: adminSummary(admin) });
    } catch (error) {
        sendError(res, 'refreshSession')(error);
    }
};

const logout = (req, res) => {
    cookies.clearSessionCookies(res);
    res.status(200).json({ message: 'Logged out' });
};

const me = (req, res) => {
    const { id, role, departmentId, status } = req.user;
    res.status(200).json({ admin: { id, role, departmentId, status } });
};

const userRegister = async (req, res) => {
    try {
        const admin = await inviteService.register(req.body);
        res.status(201).json({ message: 'Admin successfully created', admin: adminSummary(admin) });
    } catch (error) {
        sendError(res, 'userRegister')(error);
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
        sendError(res, 'sendInvite')(error);
    }
};

module.exports = { userLogin, userRegister, sendInvite, refreshSession, logout, me };
