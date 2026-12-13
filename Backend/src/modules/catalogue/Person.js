const mongoose = require('mongoose');

// A Person is someone named on a thesis: a student or a professor.
// A Person never logs in, and carries no role. Whether they are an Author or
// a Supervisor is said on each thesis (see Thesis.contributors, ADR 0001).
// There is no list of theses here either: "which theses is this Person on?"
// is a query on Thesis, so archiving a thesis writes only one document.
const personSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    // A student's institute number. Professors have none, so the index is
    // sparse: uniqueness is only checked on documents that have the field.
    rollNumber: { type: String, trim: true, unique: true, sparse: true },
    yearOfEnrollment: { type: Number },
  },
  { timestamps: true },
);

// Listing a department's Persons by name.
personSchema.index({ departmentId: 1, name: 1 });

const Person = mongoose.models.Person || mongoose.model('Person', personSchema);

module.exports = { Person };
