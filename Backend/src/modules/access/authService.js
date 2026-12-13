const bcrypt = require('bcrypt');
const { Admin } = require('../../../models/Admin');
const tokens = require('./tokens');
const { AccessError } = require('./errors');

// The claims every login token carries. Route guards read role and
// departmentId from here without a database lookup.
const claimsFor = (admin) => ({
  id: String(admin._id),
  role: admin.role,
  departmentId: admin.departmentId ? String(admin.departmentId) : undefined,
  status: admin.status,
});

async function login({ email, password } = {}) {
  if (!email || !password) throw new AccessError(400, 'Missing required fields');
  const admin = await Admin.findOne({ email });
  if (!admin) throw new AccessError(404, 'User not found');
  if (admin.status !== 'active') throw new AccessError(403, 'Account not active');
  if (!(await bcrypt.compare(password, admin.password))) throw new AccessError(401, 'Incorrect password');
  return { admin, token: tokens.sign(claimsFor(admin)) };
}

module.exports = { login, claimsFor };
