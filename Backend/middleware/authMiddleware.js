// Kept so existing routes (thesisRoutes) keep working. New code should use
// requireAuth from src/modules/access, which this simply re-exports.
const { requireAuth } = require('../src/modules/access');

module.exports = requireAuth;
