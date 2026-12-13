// Public face of the ingestion module (ADR 0004): storing PDFs and reading
// metadata out of them. Other code imports from here only.
const { storage } = require('./storage');
const { extractMetadata, parseMetadataText, suggestPersons } = require('./extractMetadata');

module.exports = { storage, extractMetadata, parseMetadataText, suggestPersons };
