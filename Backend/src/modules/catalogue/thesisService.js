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
  Boolean(viewer && STAFF_ROLES.includes(viewer.role) && viewer.departmentId) &&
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
  if (viewer && STAFF_ROLES.includes(viewer.role) && viewer.departmentId) {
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

// Archives a thesis: validates it, stores the PDF, then saves ONE document.
// The old code also pushed the thesis id onto every Person, a second write
// that could fail halfway; the contributors list replaces that.
// Every thesis starts as a draft; publishing is its own step. If the Author
// has already told the Admin they consent, it is recorded with the archive.
async function archive({ fields, authors, supervisors, pdf, storage, actor, consentGiven = false }) {
  const contributors = toContributors({ authors, supervisors });
  const draft = new Thesis({ ...fields, contributors, pdfUrl: 'pending', status: 'draft' });
  if (consentGiven) draft.consent = { given: true, recordedBy: actor, recordedAt: new Date() };
  await draft.validate().catch((err) => {
    throw new ValidationError(err.message);
  });
  draft.pdfUrl = await storage.put(pdf.buffer, pdf.originalname, pdf.mimetype);
  await draft.save();
  await domainEvents.emit('ThesisArchived', {
    thesisId: String(draft._id),
    departmentId: String(draft.departmentId),
    archivedBy: actor ? String(actor) : null,
  });
  return draft.toObject();
}

async function list({ author, supervisor, departmentId, degreeType, year } = {}, viewer = null) {
  const filter = { ...visibleTo(viewer) };
  if (year) filter.year = year;
  if (departmentId) filter.departmentId = departmentId;
  if (degreeType) filter.degreeType = degreeType;
  const roleFilters = [];
  if (author) roleFilters.push(hasContributor(author, ROLES.AUTHOR));
  if (supervisor) roleFilters.push(hasContributor(supervisor, ROLES.SUPERVISOR));
  if (roleFilters.length) filter.$and = roleFilters;
  const theses = await populated(Thesis.find(filter));
  return theses.map((t) => presentFor(t, viewer));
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

function assertStaffOf(actor, thesis) {
  if (!isStaffOf(actor, thesis.departmentId)) {
    throw new ForbiddenError("Only an Admin of this thesis's department can do this");
  }
}

// Makes a draft public. Publishing twice is a no-op and emits nothing,
// so a double click (or a retried request) can't announce it twice.
async function publish(id, actor) {
  const thesis = await load(id);
  assertStaffOf(actor, thesis);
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
  const thesis = await load(id);
  assertStaffOf(actor, thesis);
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

async function update(id, { fields, authors, supervisors }) {
  const changes = { ...fields };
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
  // The editor sees the full record, whatever its status.
  return present(await populated(Thesis.findById(id)));
}

async function remove(id) {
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

module.exports = {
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
