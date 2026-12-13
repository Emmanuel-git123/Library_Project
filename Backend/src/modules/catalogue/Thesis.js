const mongoose = require('mongoose');

const ROLES = Object.freeze({ AUTHOR: 'AUTHOR', SUPERVISOR: 'SUPERVISOR' });
const STATUSES = ['draft', 'published'];
const DEGREE_TYPES = ['Btech', 'MA', 'MSc', 'MTech', 'MTech by Research', 'PhD'];

// One link between a Person and this Thesis, saying which role they played.
// The same Person can be an AUTHOR here and a SUPERVISOR on another thesis.
const contributorSchema = new mongoose.Schema(
  {
    person: { type: mongoose.Schema.Types.ObjectId, ref: 'Person', required: true },
    role: { type: String, enum: Object.values(ROLES), required: true },
  },
  { _id: false },
);

const thesisSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    abstract: { type: String, required: true },
    contributors: {
      type: [contributorSchema],
      validate: {
        validator: (list) => list.some((c) => c.role === ROLES.AUTHOR),
        message: 'A thesis needs at least one Author',
      },
    },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    degreeType: { type: String, enum: DEGREE_TYPES, required: true },
    pdfUrl: { type: String, required: true },
    keywords: [{ type: String }],
    year: { type: Number, required: true },
    // A draft is seen only by Admins of its department. Publishing makes the
    // thesis's metadata public. Week 2 may add an 'extracting' status first.
    status: { type: String, enum: STATUSES, default: 'draft' },
    publishedAt: { type: Date },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    // Public Access Consent: the Author's permission for the public to read
    // the full text. The Author tells an Admin, and the Admin records it here.
    consent: {
      given: { type: Boolean, default: false },
      recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
      recordedAt: { type: Date },
    },
  },
  { timestamps: true },
);

// Lets "theses where Person X is an Author" use an index instead of a scan.
// Its first field also serves lookups by Person alone, so no separate
// { 'contributors.person': 1 } index is needed.
thesisSchema.index({ 'contributors.person': 1, 'contributors.role': 1 });
// The browse pages: by department (newest first), and by degree type.
thesisSchema.index({ departmentId: 1, year: -1 });
thesisSchema.index({ degreeType: 1, year: -1 });
// Public listings always filter on status.
thesisSchema.index({ status: 1, year: -1 });

const Thesis = mongoose.models.Thesis || mongoose.model('Thesis', thesisSchema);

module.exports = { Thesis, ROLES, DEGREE_TYPES, STATUSES };
