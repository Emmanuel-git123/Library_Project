// Errors a service throws when the caller asked for something invalid.
// Controllers turn them into HTTP status codes; services stay HTTP-free.
class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
    this.status = 400;
  }
}

class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NotFoundError';
    this.status = 404;
  }
}

// The caller is logged in but may not touch this thesis, for example an
// Admin from another department.
class ForbiddenError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ForbiddenError';
    this.status = 403;
  }
}

module.exports = { ValidationError, NotFoundError, ForbiddenError };
