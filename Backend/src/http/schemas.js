// Request shapes for every route, in one place. Each schema lists the only
// fields a client may send; anything else is dropped before a controller
// sees it (zod strips unknown keys by default).
const { z } = require('zod');
const mongoose = require('mongoose');
const { DEGREE_TYPES } = require('../modules/catalogue');

const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), 'Must be a valid id');
const text = z.string().trim().min(1);
const email = z.string().trim().pipe(z.email());
// An optional form field that may arrive as "" when left blank.
const optional = (schema) => z.preprocess((v) => (v === '' || v === null ? undefined : v), schema.optional());

// Multipart forms send lists as a JSON string ('["a","b"]'), a single value,
// or a repeated field; JSON bodies send real arrays. All become arrays.
const list = (item) =>
  z.preprocess((value) => {
    if (value === undefined || Array.isArray(value)) return value;
    if (value === '') return [];
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      return [value];
    }
  }, z.array(item));

const bool = z.preprocess((v) => (typeof v === 'string' ? v === 'true' : v), z.boolean());

// ?page=2&limit=20. Pages start at 1; at most 100 items per page.
const MAX_PAGE_SIZE = 100;
const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
};

const auth = {
  login: z.object({ email: text, password: z.string().min(1) }),
  register: z.object({
    username: text,
    email,
    password: z.string().min(8, 'Use at least 8 characters'),
    inviteToken: text,
  }),
  invite: z.object({ email, departmentId: optional(objectId) }),
};

const department = z.object({ name: text });

const personFields = {
  name: text,
  email: optional(email),
  departmentId: objectId,
  rollNumber: optional(z.string().trim()),
  yearOfEnrollment: optional(z.coerce.number().int().min(1950).max(2100)),
};
const person = {
  create: z.object(personFields),
  update: z.object(personFields).partial(),
  listQuery: z.object({
    role: optional(z.string()),
    departmentId: optional(objectId),
    ...pagination,
  }),
};

const thesisFields = {
  title: text,
  abstract: text,
  degreeType: z.enum(DEGREE_TYPES),
  year: z.coerce.number().int().min(1950).max(2100),
  keywords: list(z.string().trim()),
  authors: list(z.string()),
  supervisors: list(z.string()),
};
const thesis = {
  // Required fields are left to the Thesis model, so a missing title gets
  // the same message whether it came through the form or the API.
  create: z.object({ ...thesisFields, consent: optional(bool) }).partial(),
  update: z.object(thesisFields).partial(),
  consent: z.object({ given: z.boolean() }),
  listQuery: z.object({
    author: optional(objectId),
    supervisor: optional(objectId),
    departmentId: optional(objectId),
    degreeType: optional(z.enum(DEGREE_TYPES)),
    year: optional(z.coerce.number().int()),
    ...pagination,
  }),
};

module.exports = { auth, department, person, thesis, MAX_PAGE_SIZE };
