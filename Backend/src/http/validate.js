// validate({ body, query }) checks a request against zod schemas before the
// controller runs. On success the request carries the parsed values: unknown
// fields are dropped and strings like "2025" become numbers, so controllers
// and services only ever see fields that passed the schema. On failure the
// ZodError goes to the central error handler, which answers 400.
const validate = (schemas) => (req, res, next) => {
  if (schemas.body) req.body = schemas.body.parse(req.body ?? {});
  if (schemas.query) {
    // Express 5 makes req.query a read-only getter, so replace the property.
    Object.defineProperty(req, 'query', {
      value: schemas.query.parse(req.query),
      writable: true,
      configurable: true,
      enumerable: true,
    });
  }
  next();
};

module.exports = { validate };
