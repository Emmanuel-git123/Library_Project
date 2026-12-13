// Thin HTTP layer: parse the request, call thesisService, shape the reply.
// The rules about theses live in src/modules/catalogue/thesisService.js.
const { thesisService } = require('../modules/catalogue');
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
// departmentId is not one of them: it comes from the Admin's login.
const thesisFields = (body) => {
  const fields = {
    title: body.title,
    abstract: body.abstract,
    degreeType: body.degreeType,
    year: body.year === undefined ? undefined : Number(body.year),
    keywords: body.keywords === undefined ? undefined : idList(body.keywords),
    allowDownload: body.allowDownload === undefined ? undefined : String(body.allowDownload) === 'true',
  };
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
};

const extractMetadata = async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'PDF file is required' });
  try {
    res.status(200).json(await ingestion.extractMetadata(req.file.buffer));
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
    });
    res.status(201).json({ message: 'Thesis successfully created', thesis });
  } catch (error) {
    sendError(res, 'createThesis')(error);
  }
};

const getAllThesis = async (req, res) => {
  try {
    const theses = await thesisService.list(req.query);
    res.status(200).json({ count: theses.length, required_thesis: theses });
  } catch (error) {
    sendError(res, 'getAllThesis')(error);
  }
};

const getThesisById = async (req, res) => {
  try {
    res.status(200).json({ thesis: await thesisService.getById(req.params.id) });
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
    await thesisService.remove(req.params.id, req.user);
    res.status(200).json({ message: 'Deleted successfully' });
  } catch (error) {
    sendError(res, 'deleteThesis')(error);
  }
};

// Ticket 05 adds the publish and consent checks here.
const getSignedURL = async (req, res) => {
  try {
    const thesis = await thesisService.getById(req.params.id);
    res.json({ url: await ingestion.storage.signedGetUrl(thesis.pdfUrl, 600) });
  } catch (error) {
    sendError(res, 'getSignedURL')(error);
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
};
