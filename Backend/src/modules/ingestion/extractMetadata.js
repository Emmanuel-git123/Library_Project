// Reads a thesis PDF and guesses its metadata for the upload form.
// Split in two so the rules can be tested on plain text with no PDF:
//   extractMetadata(buffer, options) -> parses the PDF, then calls...
//   parseMetadataText(text, options) -> pure function, no I/O.
// Week 2 moves extractMetadata into a background job.
//
// Everything here reads the front matter of an NIT Trichy thesis: the title
// page, the certificate and the abstract. The output is a guess that the
// Admin checks, so when a rule can't find a field it says so in `missing`
// instead of guessing.
const pdf = require('pdf-parse-new');
const keyword_extractor = require('keyword-extractor');

// Degree Types as stored on a Thesis (catalogue's DEGREE_TYPES). The most
// specific pattern comes first, so "by research" wins over plain MTech.
const DEGREES = [
  [/^master\s+of\s+technology\s*\(?\s*by\s+research/i, 'MTech by Research'],
  [/^doctor\s+of\s+philosophy/i, 'PhD'],
  [/^master\s+of\s+technology/i, 'MTech'],
  [/^master\s+of\s+science/i, 'MSc'],
  [/^master\s+of\s+arts/i, 'MA'],
  [/^bachelor\s+of\s+technology/i, 'Btech'],
];

const MONTHS =
  'january|february|march|april|may|june|july|august|september|october|november|december';

// A role label under a signature in the certificate. Guide and Co-Guide are
// both simply Supervisors (CONTEXT.md). The whole line must be the label
// (allowing a "Date:" the PDF glued in front), so "under my supervision"
// in a sentence never counts.
const ROLE_LABEL =
  /^\s*(?:date\s*:?\s*)?(?:research\s+supervisor|co\s*-?\s*supervisor|supervisor|research\s+guide|co\s*-?\s*guide|guide)\s*$/i;

const HONORIFIC = /\b(?:Dr|Prof|Mr|Mrs|Ms)(?:\.\s*|\s+)/;

const squash = (s) => s.replace(/\s+/g, ' ').trim();

// Removes lone page numbers (roman or arabic) that pdf-parse leaves between pages.
const cleanText = (text) =>
  text
    .replace(/^\s*(i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)\s*$/gim, '')
    .replace(/^\s*\d+\s*$/gim, '')
    .replace(/\n{3,}/g, '\n\n');

// Keeps only the front matter, before the table of contents.
const cutText = (text) => {
  const index = text.search(/(table\s*of\s*contents|^\s*contents\s*$)/im);
  return index === -1 ? text : text.slice(0, index);
};

// "PRIYA VENKATESAN" -> "Priya Venkatesan". Names already in mixed case are
// left alone, so "McKenzie" keeps its capital K.
const titleCase = (s, smallWords = []) => {
  if (/[a-z]/.test(s)) return s;
  return s
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i > 0 && smallWords.includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
};

// For comparing names: no titles, dots, case or extra spaces.
const nameKey = (s) =>
  squash(
    String(s)
      .replace(new RegExp(HONORIFIC.source, 'g'), ' ')
      .replace(/[.]/g, ' ')
      .toLowerCase(),
  );

const deptKey = (s) =>
  squash(
    String(s)
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9 ]/g, ' '),
  );

const extractTitle = (text) => {
  const match = text.match(/^(.*?)(?=\s*A\s+THESIS|\s*A\s+DISSERTATION|\s*A\s+PROJECT\s+REPORT)/is);
  return match ? squash(match[1]) || null : null;
};

const extractAbstract = (text) => {
  const match = cleanText(text).match(
    /ABSTRACT\s*([\s\S]*?)(?=\bACKNOWLEDGE?MENTS?\b|\bKEYWORDS?\b|\bLIST\s+OF\s+(?:TABLES|FIGURES)\b)/i,
  );
  return match ? squash(match[1]) || null : null;
};

// The first non-empty text after "for the award of the degree of", whether
// "of" ends a line (as on most title pages) or not.
const extractDegree = (text) => {
  const match = text.match(/award\s+of\s+the\s+degree\s+of\b[ \t]*\n?\s*([^\n]+)/i);
  if (!match) return { degreeText: null, degreeType: null };
  const degreeText = squash(match[1]);
  const found = DEGREES.find(([pattern]) => pattern.test(degreeText));
  return { degreeText, degreeType: found ? found[1] : null };
};

// The "MAY 2025" line at the foot of the title page. Any other year in the
// text could be a citation, so there is no fallback.
const extractYear = (text) => {
  const match = text.match(new RegExp(`^\\s*(?:${MONTHS})[,\\s]+((?:19|20)\\d{2})\\s*$`, 'im'));
  return match ? Number(match[1]) : null;
};

// Reads "Keywords: a, b, c." including a list that wraps onto following
// lines. The list ends at a blank line or after a line ending in a full stop.
const extractKeywordsFromText = (text) => {
  const lines = cleanText(text).split('\n');
  const start = lines.findIndex((l) => /^\s*key\s*words?\s*:/i.test(l));
  if (start === -1) return null;
  const parts = [lines[start].replace(/^\s*key\s*words?\s*:/i, '')];
  for (let i = start + 1; i < lines.length && !/\.\s*$/.test(parts[parts.length - 1]); i++) {
    if (!lines[i].trim()) break;
    parts.push(lines[i]);
  }
  const keywords = parts
    .join(' ')
    .split(/[,;]/)
    .map((k) => squash(k).replace(/[.,;:]+$/, ''))
    .filter(Boolean);
  return keywords.length ? keywords : null;
};

const generateKeywordsFromAbstract = (abstract) =>
  keyword_extractor
    .extract(abstract, {
      language: 'english',
      remove_digits: true,
      return_changed_case: true,
      remove_duplicates: true,
    })
    .slice(0, 8);

const cleanPersonName = (raw) => {
  const name = squash(
    raw
      .replace(/\(.*$/, '') // "(Roll No.: ...)" or "(999999999) to the ..."
      .replace(/^(?:Dr|Prof|Mr|Mrs|Ms)(?:\.\s*|\s+)/i, '')
      .replace(/[,.;:]+$/, ''),
  );
  return name ? titleCase(name) : null;
};

// The student's name is the first line after "Submitted by" on the title page.
const extractAuthorName = (text) => {
  const match = text.match(/submitted\s+by\s*\n\s*([^\n]+)/i);
  if (!match || /roll\s*no|award\s+of/i.test(match[1])) return null;
  return cleanPersonName(match[1]);
};

// NIT Trichy roll numbers have 9 digits: "(Roll No.: 999999999)" on the title
// page, or a bare "(999999998)" there or after the name in the certificate.
const extractRollNumber = (text) => {
  const match = text.match(/roll\s*no\.?\s*:?\s*(\d{9})\b/i) || text.match(/\(\s*(\d{9})\s*\)/);
  return match ? match[1] : null;
};

const extractDepartment = (text, departments) => {
  const match = text.match(/^\s*department\s+of\s+([^\n]+?)\s*$/im);
  if (!match) return { departmentName: null, departmentId: null };
  const departmentName = titleCase(squash(match[1]), ['and', 'of', 'the', '&']);
  const found = departments.find((d) => deptKey(d.name) === deptKey(departmentName));
  return { departmentName, departmentId: found ? found._id : null };
};

// In the certificate each Supervisor signs above a role label:
//   Tiruchirappalli- 620 015. Dr. Asha Rao
//   Date: Guide
// so the name is taken from the end of the line above the label.
const extractSupervisors = (text) => {
  const lines = text.split('\n');
  const supervisors = [];
  const seen = new Set();
  lines.forEach((line, i) => {
    if (i === 0 || !ROLE_LABEL.test(line)) return;
    const above = lines[i - 1];
    const titled = above.match(new RegExp(`${HONORIFIC.source}([A-Z][^\\n]*)$`));
    const plain = /^\s*[A-Z][A-Za-z.\s]{2,60}$/.test(above) ? above : null;
    const name = cleanPersonName(titled ? titled[1] : plain || '');
    if (!name || seen.has(nameKey(name))) return;
    seen.add(nameKey(name));
    supervisors.push({ name });
  });
  return supervisors;
};

/**
 * @param {string} fullText  text of the PDF, as pdf-parse returns it
 * @param {{ departments?: { _id: any, name: string }[] }} options
 *   departments to match the title page's "DEPARTMENT OF ..." against
 * @returns {{ fields: object, missing: string[] }}
 */
function parseMetadataText(fullText, { departments = [] } = {}) {
  const text = cutText(String(fullText).replace(/\r\n?/g, '\n'));
  const abstract = extractAbstract(text);
  const keywords =
    extractKeywordsFromText(text) || (abstract ? generateKeywordsFromAbstract(abstract) : []);
  const { degreeText, degreeType } = extractDegree(text);
  const authorName = extractAuthorName(text);
  const rollNumber = extractRollNumber(text);
  const { departmentName, departmentId } = extractDepartment(text, departments);

  const fields = {
    title: extractTitle(text),
    abstract,
    keywords,
    degreeType,
    degreeText,
    year: extractYear(text),
    author: authorName ? { name: authorName, rollNumber } : null,
    departmentName,
    departmentId,
    supervisors: extractSupervisors(text),
  };

  const missing = [];
  for (const key of ['title', 'abstract', 'degreeType', 'year', 'author', 'departmentId']) {
    if (fields[key] === null) missing.push(key);
  }
  if (!rollNumber) missing.push('rollNumber');
  if (!keywords.length) missing.push('keywords');
  if (!fields.supervisors.length) missing.push('supervisors');

  return { fields, missing };
}

/**
 * Suggests existing Persons for the extracted names. The Admin confirms them
 * on the upload form; nothing is linked automatically.
 * - A student is matched by Roll Number only (names repeat; roll numbers don't).
 * - A professor has no Roll Number, so is suggested by name within the
 *   thesis's department.
 * @param {object} fields  `fields` from parseMetadataText
 * @param {{ _id: any, name: string, rollNumber?: string, departmentId: any }[]} persons
 * @returns {{ authors: any[], supervisors: any[] }} Person ids
 */
function suggestPersons(fields, persons) {
  const roll = fields.author && fields.author.rollNumber;
  const authors = roll ? persons.filter((p) => p.rollNumber === roll).map((p) => p._id) : [];

  const wanted = new Set((fields.supervisors || []).map((s) => nameKey(s.name)));
  const supervisors = fields.departmentId
    ? persons
        .filter((p) => String(p.departmentId) === String(fields.departmentId))
        .filter((p) => wanted.has(nameKey(p.name)))
        .map((p) => p._id)
    : [];

  return { authors, supervisors };
}

async function extractMetadata(buffer, options) {
  const data = await pdf(buffer);
  return parseMetadataText(data.text, options);
}

module.exports = { extractMetadata, parseMetadataText, suggestPersons };
