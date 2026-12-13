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

// Admins and Head Admins work on their own department's theses, drafts
// included. Everyone else (the public, the Library Admin) is a reader.
const STAFF_ROLES = ['ADMIN', 'HEAD_ADMIN'];
const isStaffOf = (viewer, departmentId) =>
  Boolean(viewer && STAFF_ROLES.includes(viewer.role) && viewer.status === 'active' && viewer.departmentId) &&
  String(viewer.departmentId) === String(departmentId?._id || departmentId);

// What a reader may see of a thesis. The storage key and who recorded consent
// stay with staff; the public only learns whether consent was given.
function presentFor(thesis, viewer) {
  const shown = present(thesis);
  if (isStaffOf(viewer, thesis.departmentId)) return shown;
  const { pdfUrl, publishedBy, consent, ...rest } = shown;
  return { ...rest, consent: { given: Boolean(consent?.given) } };
}

// Readers see only published theses; staff also see their department's drafts.
function visibleTo(viewer) {
  if (viewer && STAFF_ROLES.includes(viewer.role) && viewer.status === 'active' && viewer.departmentId) {
    return { $or: [{ status: 'published' }, { departmentId: viewer.departmentId }] };
  }
  return { status: 'published' };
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
// Every thesis starts as a draft; publishing is its own step. If the Author
// has already told the Admin they consent, it is recorded with the archive.
async function archive({ fields, authors, supervisors, pdf, storage, actor, consentGiven = false }) {
  assertCanWrite(actor);
  const contributors = toContributors({ authors, supervisors });
  const draft = new Thesis({
    ...fields,
    departmentId: actor.departmentId,
    contributors,
    pdfUrl: 'pending',
    status: 'draft',
  });
  if (consentGiven) draft.consent = { given: true, recordedBy: actor.id, recordedAt: new Date() };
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

// One page of theses, newest year first. `page` starts at 1. Returns the
// items plus `total`, so the client can show "page 2 of 7".
async function list({ author, supervisor, departmentId, degreeType, year, page = 1, limit = 20 } = {}, viewer = null) {
  const filter = { ...visibleTo(viewer) };
  if (year) filter.year = year;
  if (departmentId) filter.departmentId = departmentId;
  if (degreeType) filter.degreeType = degreeType;
  const roleFilters = [];
  if (author) roleFilters.push(hasContributor(author, ROLES.AUTHOR));
  if (supervisor) roleFilters.push(hasContributor(supervisor, ROLES.SUPERVISOR));
  if (roleFilters.length) filter.$and = roleFilters;
  const [theses, total] = await Promise.all([
    populated(Thesis.find(filter).sort({ year: -1, _id: -1 }).skip((page - 1) * limit).limit(limit)),
    Thesis.countDocuments(filter),
  ]);
  return { items: theses.map((t) => presentFor(t, viewer)), total, page, limit };
}

// Loads a raw (unpopulated) thesis document, or throws NotFound.
async function load(id) {
  const thesis = mongoose.isValidObjectId(id) ? await Thesis.findById(id) : null;
  if (!thesis) throw new NotFoundError('Thesis not found');
  return thesis;
}

// A draft answers 404, not 403, to anyone who can't see it: the public
// shouldn't even learn that an unpublished thesis exists.
async function getById(id, viewer = null) {
  if (!mongoose.isValidObjectId(id)) throw new NotFoundError('Thesis not found');
  const thesis = await populated(Thesis.findById(id));
  if (!thesis) throw new NotFoundError('Thesis not found');
  if (thesis.status !== 'published' && !isStaffOf(viewer, thesis.departmentId)) {
    throw new NotFoundError('Thesis not found');
  }
  return presentFor(thesis, viewer);
}

// Makes a draft public. Publishing twice is a no-op and emits nothing,
// so a double click (or a retried request) can't announce it twice.
async function publish(id, actor) {
  assertCanWrite(actor);
  const thesis = await load(id);
  assertCanWrite(actor, thesis.departmentId);
  if (thesis.status !== 'published') {
    thesis.status = 'published';
    thesis.publishedAt = new Date();
    thesis.publishedBy = actor.id;
    await thesis.save();
    await domainEvents.emit('ThesisPublished', {
      thesisId: String(thesis._id),
      departmentId: String(thesis.departmentId),
      publishedBy: String(actor.id),
    });
  }
  return getById(id, actor);
}

// Records that the Author gave, or withdrew, Public Access Consent.
// Only a real change is saved and announced.
async function setConsent(id, given, actor) {
  if (typeof given !== 'boolean') throw new ValidationError('`given` must be true or false');
  assertCanWrite(actor);
  const thesis = await load(id);
  assertCanWrite(actor, thesis.departmentId);
  if (Boolean(thesis.consent?.given) !== given) {
    thesis.consent = { given, recordedBy: actor.id, recordedAt: new Date() };
    await thesis.save();
    await domainEvents.emit('ConsentChanged', {
      thesisId: String(thesis._id),
      departmentId: String(thesis.departmentId),
      given,
      recordedBy: String(actor.id),
    });
  }
  return getById(id, actor);
}

// The only way to the full text. Checked on every request, so withdrawing
// consent stops new links at once. A link already issued keeps working until
// it expires, which is why links are short-lived (10 minutes).
const READ_LINK_SECONDS = 600;
async function getReadLink(id, storage) {
  const thesis = mongoose.isValidObjectId(id) ? await Thesis.findById(id).lean() : null;
  if (!thesis || thesis.status !== 'published') throw new NotFoundError('Thesis not found');
  if (!thesis.consent?.given) {
    throw new ForbiddenError('The Author has not given consent for the public to read this thesis');
  }
  return storage.signedGetUrl(thesis.pdfUrl, READ_LINK_SECONDS);
}

// A thesis can't change department: `departmentId` is dropped from the changes.
async function update(id, { fields, authors, supervisors }, actor) {
  await loadForWrite(id, actor);
  const { departmentId, ...changes } = fields || {};
  if (authors !== undefined || supervisors !== undefined) {
    changes.contributors = toContributors({ authors, supervisors });
  }
  // $set with only the fields that passed validation: a field the request
  // didn't mention is left alone, never overwritten with undefined.
  const thesis = await Thesis.findByIdAndUpdate(id, { $set: changes }, {
    new: true,
    runValidators: true,
  }).catch((err) => {
    throw new ValidationError(err.message);
  });
  if (!thesis) throw new NotFoundError('Thesis not found');
  // The editor sees the full record, whatever its status.
  return present(await populated(Thesis.findById(id)));
}

// Deletes the thesis, then its PDF. The database goes first: if S3 then
// fails, we're left with an unused file (logged, so it can be cleaned up),
// never with a thesis whose PDF is missing. Week 2 moves the S3 delete into a
// retried background job.
async function remove(id, actor, { storage } = {}) {
  await loadForWrite(id, actor);
  const thesis = await Thesis.findByIdAndDelete(id).lean();
  if (!thesis) throw new NotFoundError('Thesis not found');
  await domainEvents.emit('ThesisDeleted', {
    thesisId: String(thesis._id),
    departmentId: String(thesis.departmentId),
    deletedBy: actor.id ? String(actor.id) : null,
  });
  if (storage && thesis.pdfUrl) {
    await storage.remove(thesis.pdfUrl).catch((error) => {
      console.error(`Thesis ${thesis._id} deleted, but its PDF ${thesis.pdfUrl} could not be removed:`, error.message);
    });
  }
}

// One page of Persons who hold `role` on at least one thesis, with how many
// theses, sorted by name. The department filter runs in the database, before
// paging, so every page is full.
async function peopleWithRole(role, { departmentId, page = 1, limit = 20 } = {}) {
  const [result] = await Thesis.aggregate([
    { $unwind: '$contributors' },
    { $match: { 'contributors.role': role } },
    { $group: { _id: '$contributors.person', thesisCount: { $sum: 1 } } },
    { $lookup: { from: 'people', localField: '_id', foreignField: '_id', as: 'person' } },
    { $unwind: '$person' },
    { $replaceWith: { $mergeObjects: ['$person', { thesisCount: '$thesisCount' }] } },
    ...(departmentId ? [{ $match: { departmentId: new mongoose.Types.ObjectId(String(departmentId)) } }] : []),
    { $sort: { name: 1, _id: 1 } },
    {
      $facet: {
        items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        total: [{ $count: 'n' }],
      },
    },
  ]);
  return { items: result.items, total: result.total[0]?.n ?? 0, page, limit };
}

module.exports = {
  assertCanWrite,
  archive,
  list,
  getById,
  update,
  remove,
  publish,
  setConsent,
  getReadLink,
  peopleWithRole,
  ROLES,
};
