const { Person } = require('./Person');
const { ROLES } = require('./Thesis');
const thesisService = require('./thesisService');
const { ValidationError, NotFoundError } = require('./errors');

const asValidationError = (err) => {
  if (err.code === 11000) return new ValidationError('A Person with this Roll Number already exists');
  if (err.name === 'ValidationError' || err.name === 'CastError') return new ValidationError(err.message);
  return err;
};

async function create(data) {
  return (await Person.create(data).catch((e) => Promise.reject(asValidationError(e)))).toObject();
}

// With a role, lists only Persons who hold that role on some thesis
// (the Authors and Supervisors pages). Without one, lists every Person
// (the upload form's pickers).
// Returns one page: { items, total, page, limit }.
async function list({ role, departmentId, page = 1, limit = 20 } = {}) {
  if (role) {
    const wanted = String(role).toUpperCase();
    if (!Object.values(ROLES).includes(wanted)) throw new ValidationError(`Unknown role ${role}`);
    return thesisService.peopleWithRole(wanted, { departmentId, page, limit });
  }
  const filter = departmentId ? { departmentId } : {};
  const [items, total] = await Promise.all([
    Person.find(filter)
      .populate('departmentId', 'name')
      .sort({ name: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Person.countDocuments(filter),
  ]);
  return { items, total, page, limit };
}

async function getById(id) {
  const person = await Person.findById(id).populate('departmentId', 'name').lean().catch(() => null);
  if (!person) throw new NotFoundError('Person not found');
  return person;
}

async function update(id, data) {
  // $set only the validated fields that were sent; the rest stay as they are.
  const person = await Person.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true })
    .lean()
    .catch((e) => Promise.reject(asValidationError(e)));
  if (!person) throw new NotFoundError('Person not found');
  return person;
}

async function remove(id) {
  await Person.findByIdAndDelete(id);
}

module.exports = { create, list, getById, update, remove };
