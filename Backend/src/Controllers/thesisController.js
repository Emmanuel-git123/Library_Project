// Thin HTTP layer: parse the request, call thesisService, shape the reply.
// The rules about theses live in src/modules/catalogue/thesisService.js.
const { thesisService, Person } = require('../modules/catalogue');
const { Department } = require('../../models/Department');
const ingestion = require('../modules/ingestion');
const { sendError } = require('./sendError');

// Multipart forms send arrays as JSON strings; JSON bodies send real arrays.
const idList = (value) => {
  if (value === undefined) return undefined;
  if (Array.isArray(value)) return value;
  if (value === '') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [value];
  }
};

// Only the fields an Admin may set; anything else in the body is ignored.
// departmentId is not one of them: it comes from the Admin's login. Status
// and consent aren't either: they change only through publish and consent.
const thesisFields = (body) => {
  const fields = {
    title: body.title,
    abstract: body.abstract,
    degreeType: body.degreeType,
    year: body.year === undefined ? undefined : Number(body.year),
    keywords: body.keywords === undefined ? undefined : idList(body.keywords),
  };
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
};

// Reads the PDF's front matter and suggests existing Persons for the names it
// finds. Replies { fields, missing, suggestions }; the Admin confirms on the form.
const extractMetadata = async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'PDF file is required' });
  try {
    const departments = await Department.find({}, 'name').lean();
    const { fields, missing } = await ingestion.extractMetadata(req.file.buffer, { departments });
    const rollNumber = fields.author && fields.author.rollNumber;
    const or = [];
    if (rollNumber) or.push({ rollNumber });
    if (fields.departmentId) or.push({ departmentId: fields.departmentId });
    const persons = or.length ? await Person.find({ $or: or }, 'name rollNumber departmentId').lean() : [];
    res.status(200).json({ fields, missing, suggestions: ingestion.suggestPersons(fields, persons) });
  } catch (error) {
    console.error('Error extracting metadata:', error);
    res.status(500).json({ message: 'Metadata extraction failed' });
  }
};

const createThesis = async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'PDF file is required' });
  try {
    const thesis = await thesisService.archive({
      fields: thesisFields(req.body),
      authors: idList(req.body.authors) || [],
      supervisors: idList(req.body.supervisors) || [],
      pdf: req.file,
      storage: ingestion.storage,
      actor: req.user,
      consentGiven: String(req.body.consent) === 'true',
    });
    res.status(201).json({ message: 'Thesis successfully created', thesis });
  } catch (error) {
    sendError(res, 'createThesis')(error);
  }
};

const getAllThesis = async (req, res) => {
  try {
    const { items, total, page, limit } = await thesisService.list(req.query, req.user);
    res.status(200).json({
      count: items.length,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      required_thesis: items,
    });
  } catch (error) {
    sendError(res, 'getAllThesis')(error);
  }
};

const getThesisById = async (req, res) => {
  try {
    res.status(200).json({ thesis: await thesisService.getById(req.params.id, req.user) });
  } catch (error) {
    sendError(res, 'getThesisById')(error);
  }
};

const updateThesis = async (req, res) => {
  try {
    const thesis = await thesisService.update(req.params.id, {
      fields: thesisFields(req.body),
      authors: idList(req.body.authors),
      supervisors: idList(req.body.supervisors),
    }, req.user);
    res.status(200).json({ thesis });
  } catch (error) {
    sendError(res, 'updateThesis')(error);
  }
};

const deleteThesis = async (req, res) => {
  try {
    await thesisService.remove(req.params.id, req.user, { storage: ingestion.storage });
    res.status(200).json({ message: 'Deleted successfully' });
  } catch (error) {
    sendError(res, 'deleteThesis')(error);
  }
};

// Public: 404 for a draft, 403 without consent, else a 10-minute link.
const getSignedURL = async (req, res) => {
  try {
    res.json({ url: await thesisService.getReadLink(req.params.id, ingestion.storage) });
  } catch (error) {
    sendError(res, 'getSignedURL')(error);
  }
};

const publishThesis = async (req, res) => {
  try {
    res.status(200).json({ thesis: await thesisService.publish(req.params.id, req.user) });
  } catch (error) {
    sendError(res, 'publishThesis')(error);
  }
};

const setConsent = async (req, res) => {
  try {
    const thesis = await thesisService.setConsent(req.params.id, req.body?.given, req.user);
    res.status(200).json({ thesis });
  } catch (error) {
    sendError(res, 'setConsent')(error);
  }
};

module.exports = {
  createThesis,
  getAllThesis,
  getThesisById,
  deleteThesis,
  updateThesis,
  extractMetadata,
  getSignedURL,
  publishThesis,
  setConsent,
};
