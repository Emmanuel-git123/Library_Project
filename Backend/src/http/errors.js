// One place that turns any error into an HTTP answer.
//
// Services throw errors that carry a 4xx `status` (ValidationError,
// AccessError...). Zod, body-parser and multer throw their own kinds. Anything
// else is a bug: the caller gets a plain 500 and the details go to the log
// only, so a stack trace or connection string never reaches the browser.
const { ZodError } = require('zod');
const multer = require('multer');

function toHttp(error) {
  if (error instanceof ZodError) {
    return {
      status: 400,
      body: {
        message: 'Invalid request',
        issues: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    };
  }
  if (error.type === 'entity.parse.failed') return { status: 400, body: { message: 'Malformed JSON in request body' } };
  if (error.type === 'entity.too.large') return { status: 413, body: { message: 'Request body too large' } };
  if (error instanceof multer.MulterError) {
    const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return { status, body: { message: error.message } };
  }
  // Our own errors (ValidationError, AccessError...) carry a deliberate status
  // and a message written for the caller, e.g. 404 or 502 "Could not send".
  const status = error.status || error.statusCode;
  if (status >= 400 && status < 600 && status !== 500) return { status, body: { message: error.message } };
  return null;
}

function respondWithError(res, error, where = 'request') {
  const known = toHttp(error);
  if (known) return res.status(known.status).json(known.body);
  console.error(`Error in ${where}:`, error);
  return res.status(500).json({ message: 'Internal Server Error' });
}

// Express error middleware: the last app.use(). Express 5 sends rejected
// promises from async handlers here too.
// eslint-disable-next-line no-unused-vars
function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  return respondWithError(res, error, `${req.method} ${req.originalUrl}`);
}

function notFound(req, res) {
  res.status(404).json({ message: `No route for ${req.method} ${req.originalUrl}` });
}

module.exports = { errorHandler, notFound, respondWithError };
