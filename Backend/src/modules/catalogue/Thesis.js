const mongoose = require('mongoose');

const ROLES = Object.freeze({ AUTHOR: 'AUTHOR', SUPERVISOR: 'SUPERVISOR' });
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
    status: {
      type: String,
      enum: ['uploaded', 'extracting', 'awaiting_review', 'published'],
      default: 'uploaded',
    },
    allowDownload: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// Lets "theses where Person X is an Author" use an index instead of a scan.
thesisSchema.index({ 'contributors.person': 1, 'contributors.role': 1 });

const Thesis = mongoose.models.Thesis || mongoose.model('Thesis', thesisSchema);

module.exports = { Thesis, ROLES, DEGREE_TYPES };
