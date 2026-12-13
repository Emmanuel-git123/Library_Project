// The rules about theses live here, not in the HTTP controllers.
// Controllers parse the request, call one function here, and shape the reply.
const mongoose = require('mongoose');
const { Thesis, ROLES } = require('./Thesis');
const { ValidationError, NotFoundError, ForbiddenError } = require('./errors');
const { domainEvents } = require('../events');

const PERSON_FIELDS = 'name email rollNumber';

// Turns lists of Author and Supervisor ids into contributor links.
// Rejects a thesis with no Author before anything is uploaded or saved.
function toContributors({ authors = [], supervisors = [] }) {
  const ids = [...authors, ...supervisors];
  if (ids.some((id) => !mongoose.isValidObjectId(id))) {
    throw new ValidationError('Every Author and Supervisor must be an existing Person id');
  }
  if (authors.length === 0) throw new ValidationError('A thesis needs at least one Author');
  return [
    ...authors.map((person) => ({ person, role: ROLES.AUTHOR })),
    ...supervisors.map((person) => ({ person, role: ROLES.SUPERVISOR })),
  ];
}

// Adds `authors` and `supervisors` lists to a populated thesis, so pages can
// show them without filtering `contributors` themselves.
function present(thesis) {
  if (!thesis) return thesis;
  const withRole = (role) =>
    (thesis.contributors || []).filter((c) => c.role === role && c.person).map((c) => c.person);
  return { ...thesis, authors: withRole(ROLES.AUTHOR), supervisors: withRole(ROLES.SUPERVISOR) };
}

function populated(query) {
  return query
    .populate('contributors.person', PERSON_FIELDS)
    .populate('departmentId', 'name')
    .lean();
}

// Matches theses where `personId` holds `role`. $elemMatch makes both
// conditions apply to the same contributor entry.
const hasContributor = (personId, role) => ({
  contributors: { $elemMatch: { person: personId, role } },
});

// Who may write theses: an active Admin or Head Admin, and only for their
// own department. `actor` is the caller's login claims (role, status,
// departmentId). Pass `departmentId` to also check a specific thesis's
// department. Throws ForbiddenError (403) otherwise.
const WRITER_ROLES = ['ADMIN', 'HEAD_ADMIN'];

function assertCanWrite(actor, departmentId) {
  if (!actor || !WRITER_ROLES.includes(actor.role) || !actor.departmentId) {
    throw new ForbiddenError('Only department Admins can change theses');
  }
  if (actor.status !== 'active') throw new ForbiddenError('Account not active');
  if (departmentId !== undefined && String(departmentId) !== String(actor.departmentId)) {
    throw new ForbiddenError('This thesis belongs to another department');
  }
}

// Loads a thesis for a write and checks the caller may change it.
// 404 comes before 403, so a missing id never looks like a permissions problem.
async function loadForWrite(id, actor) {
  assertCanWrite(actor);
  if (!mongoose.isValidObjectId(id)) throw new NotFoundError('Thesis not found');
  const thesis = await Thesis.findById(id).select('departmentId').lean();
  if (!thesis) throw new NotFoundError('Thesis not found');
  assertCanWrite(actor, thesis.departmentId);
  return thesis;
}

// Archives a thesis: validates it, stores the PDF, then saves ONE document.
// The department is always the archiving Admin's own, whatever the form says.
// The old code also pushed the thesis id onto every Person, a second write
// that could fail halfway; the contributors list replaces that.
async function archive({ fields, authors, supervisors, pdf, storage, actor }) {
  assertCanWrite(actor);
  const contributors = toContributors({ authors, supervisors });
  const draft = new Thesis({
    ...fields,
    departmentId: actor.departmentId,
    contributors,
    pdfUrl: 'pending',
  });
  await draft.validate().catch((err) => {
    throw new ValidationError(err.message);
  });
  draft.pdfUrl = await storage.put(pdf.buffer, pdf.originalname, pdf.mimetype);
  await draft.save();
  await domainEvents.emit('ThesisArchived', {
    thesisId: String(draft._id),
    departmentId: String(draft.departmentId),
    archivedBy: actor.id ? String(actor.id) : null,
  });
  return draft.toObject();
}

async function list({ author, supervisor, departmentId, degreeType, year } = {}) {
  const filter = {};
  if (year) filter.year = year;
  if (departmentId) filter.departmentId = departmentId;
  if (degreeType) filter.degreeType = degreeType;
  const roleFilters = [];
  if (author) roleFilters.push(hasContributor(author, ROLES.AUTHOR));
  if (supervisor) roleFilters.push(hasContributor(supervisor, ROLES.SUPERVISOR));
  if (roleFilters.length) filter.$and = roleFilters;
  const theses = await populated(Thesis.find(filter));
  return theses.map(present);
}

async function getById(id) {
  if (!mongoose.isValidObjectId(id)) throw new NotFoundError('Thesis not found');
  const thesis = await populated(Thesis.findById(id));
  if (!thesis) throw new NotFoundError('Thesis not found');
  return present(thesis);
}

// A thesis can't change department: `departmentId` is dropped from the changes.
async function update(id, { fields, authors, supervisors }, actor) {
  await loadForWrite(id, actor);
  const { departmentId, ...changes } = fields || {};
  if (authors !== undefined || supervisors !== undefined) {
    changes.contributors = toContributors({ authors, supervisors });
  }
  const thesis = await Thesis.findByIdAndUpdate(id, changes, {
    new: true,
    runValidators: true,
  }).catch((err) => {
    throw new ValidationError(err.message);
  });
  if (!thesis) throw new NotFoundError('Thesis not found');
  return getById(id);
}

async function remove(id, actor) {
  await loadForWrite(id, actor);
  await Thesis.findByIdAndDelete(id);
}

// Persons who hold `role` on at least one thesis, with how many theses.
async function peopleWithRole(role) {
  return Thesis.aggregate([
    { $unwind: '$contributors' },
    { $match: { 'contributors.role': role } },
    { $group: { _id: '$contributors.person', thesisCount: { $sum: 1 } } },
    { $lookup: { from: 'people', localField: '_id', foreignField: '_id', as: 'person' } },
    { $unwind: '$person' },
    { $replaceWith: { $mergeObjects: ['$person', { thesisCount: '$thesisCount' }] } },
    { $sort: { name: 1 } },
  ]);
}

module.exports = { assertCanWrite, archive, list, getById, update, remove, peopleWithRole, ROLES };
