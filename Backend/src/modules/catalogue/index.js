// Public face of the catalogue module (ADR 0004): theses, Persons and the
// rules about them. Other code imports from here, never from the files inside.
const { Person } = require('./Person');
const { Thesis, ROLES, DEGREE_TYPES } = require('./Thesis');
const thesisService = require('./thesisService');
const personService = require('./personService');
const { ValidationError, NotFoundError, ForbiddenError } = require('./errors');

module.exports = {
  Person,
  Thesis,
  ROLES,
  DEGREE_TYPES,
  thesisService,
  personService,
  ValidationError,
  NotFoundError,
  ForbiddenError,
};
