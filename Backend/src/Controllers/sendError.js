// Replies with the status a service error carries (400, 404...), or a plain
// 500. Same mapping as the central error handler in src/http/errors.js.
const { respondWithError } = require('../http/errors');

const sendError = (res, where) => (error) => respondWithError(res, error, where);

module.exports = { sendError };
