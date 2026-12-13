// Reads a thesis PDF and guesses its metadata for the upload form.
// Split in two so the rules can be tested on plain text with no PDF:
//   extractMetadata(buffer)  -> parses the PDF, then calls...
//   parseMetadataText(text)  -> pure function, no I/O.
// Week 2 moves extractMetadata into a background job; ticket 09 replaces the
// regexes below. These are moved here unchanged from thesisController.
const pdf = require('pdf-parse-new');
const keyword_extractor = require('keyword-extractor');

const cleanText = (text) =>
  text
    .replace(/^\s*(i|ii|iii|iv|v|vi|vii|viii|ix|x)\s*$/gim, '')
    .replace(/^\s*\d+\s*$/gim, '')
    .replace(/\n{3,}/g, '\n\n');

const generateKeywordsFromAbstract = (abstract) =>
  keyword_extractor
    .extract(abstract, {
      language: 'english',
      remove_digits: true,
      return_changed_case: true,
      remove_duplicates: true,
    })
    .slice(0, 8);

const extractAbstract = (text) => {
  const match = cleanText(text).match(
    /ABSTRACT\s*([\s\S]*?)(?=\bACKNOWLEDGEMENTS\b|\bKEYWORDS\b|\bKeywords\s*:)/i,
  );
  if (!match) return null;
  return match[1].replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
};

const extractTitle = (text) => {
  const match = text.match(/^(.*?)(?=\s*A\s+THESIS|\s*A\s+DISSERTATION)/is);
  if (!match) return null;
  return match[1].replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
};

const extractDegree = (text) => {
  const match = text.match(/for the award of the degree\s*of\s*(.*?)(?=\n|$)/i);
  if (!match) return null;
  return match[1].replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
};

const extractYear = (text) => {
  const matches = text.match(/\b(19|20)\d{2}\b/g);
  if (!matches) return null;
  return matches[matches.length - 1];
};

const extractKeywordsFromText = (text) => {
  const match = text.match(/Keywords\s*:\s*(.*)/i);
  if (!match) return null;
  return match[1]
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
};

// Keeps only the front matter, before the table of contents.
const cutText = (text) => {
  const index = text.search(/(table\s*of\s*contents|^\s*contents\s*$)/im);
  return index === -1 ? text : text.slice(0, index);
};

function parseMetadataText(fullText) {
  const text = cutText(fullText);
  const abstract = extractAbstract(text);
  let keywords = extractKeywordsFromText(text);
  if (!keywords && abstract) keywords = generateKeywordsFromAbstract(abstract);
  return {
    text,
    abstract,
    keywords,
    title: extractTitle(text),
    degreeType: extractDegree(text),
    year: extractYear(text),
  };
}

async function extractMetadata(buffer) {
  const data = await pdf(buffer);
  return parseMetadataText(data.text);
}

module.exports = { extractMetadata, parseMetadataText };
