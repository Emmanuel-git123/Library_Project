// Ticket 09: reading metadata out of a thesis's front matter.
// parseMetadataText is a pure function (text in, { fields, missing } out),
// so these tests need no PDF, database or network. Every title page below is
// made up; the real theses stay out of this public repo (see the second file,
// extractMetadata.fixtures.test.mjs).
import { describe, it, expect } from 'vitest';
import { require } from './helpers.mjs';

const { parseMetadataText, suggestPersons } = require('../src/modules/ingestion');

const DEPARTMENTS = [
  { _id: 'd-civil', name: 'Civil Engineering' },
  { _id: 'd-cse', name: 'Computer Science and Engineering' },
  { _id: 'd-arch', name: 'Architecture' },
  { _id: 'd-eee', name: 'Electrical and Electronics Engineering' },
];

// A title page laid out the way pdf-parse returns NIT Trichy theses:
// "of" alone on its line, then the degree, then the department and date.
const titlePage = ({
  title = 'SELF-HEALING CONCRETE FOR\nCOASTAL BRIDGES',
  submittedBy = 'Submitted by',
  author = 'PRIYA VENKATESAN',
  rollLine = '(Roll No.: 401199001)',
  degree = 'DOCTOR OF PHILOSOPHY',
  dept = 'DEPARTMENT OF CIVIL ENGINEERING',
  date = 'MARCH 2024',
} = {}) =>
  [
    title,
    'A THESIS',
    submittedBy,
    author,
    rollLine,
    'for the award of the degree',
    'of',
    degree,
    dept,
    'NATIONAL INSTITUTE OF TECHNOLOGY',
    'TIRUCHIRAPPALLI-620015',
    date,
  ]
    .filter((line) => line !== null)
    .join('\n');

const certificate = (signatures) =>
  [
    'THESIS CERTIFICATE',
    'This is to certify that the thesis entitled SELF-HEALING CONCRETE submitted by',
    'Ms. Priya Venkatesan to the National Institute of Technology, Tiruchirappalli for the',
    'award of the degree of Doctor of Philosophy is a bonafide record of research work',
    'carried out by her under my supervision. The contents of this thesis have not been',
    'submitted to any other Institute or University.',
    ...signatures,
  ].join('\n');

const abstract = (keywordLines) =>
  [
    'ABSTRACT',
    'Concrete cracks let chloride reach the steel, which corrodes bridges near the sea.',
    'This work embeds bacteria that seal cracks, cutting repair costs over the long term.',
    ...keywordLines,
    '',
    'ACKNOWLEDGEMENTS',
    'I thank everyone, as cited in Kumar (2000) and Rao (1998).',
  ].join('\n');

const parse = (text) => parseMetadataText(text, { departments: DEPARTMENTS });

describe('degree', () => {
  it.each([
    ['DOCTOR OF PHILOSOPHY', 'PhD'],
    ['MASTER OF TECHNOLOGY', 'MTech'],
    ['MASTER OF TECHNOLOGY (BY RESEARCH)', 'MTech by Research'],
    ['MASTER OF SCIENCE', 'MSc'],
    ['MASTER OF ARTS', 'MA'],
    ['BACHELOR OF TECHNOLOGY', 'Btech'],
    ['Doctor of Philosophy', 'PhD'],
  ])('reads "%s" on the line after a dangling "of" as %s', (degree, code) => {
    const { fields, missing } = parse(titlePage({ degree }));
    expect(fields.degreeType).toBe(code);
    expect(missing).not.toContain('degreeType');
  });

  it('reads the degree when "of" and the degree share a line', () => {
    const text = titlePage().replace('degree\nof\nDOCTOR', 'degree of DOCTOR');
    expect(parse(text).fields.degreeType).toBe('PhD');
  });

  it('reports an unknown degree as missing, keeping the raw text', () => {
    const { fields, missing } = parse(titlePage({ degree: 'DIPLOMA IN BASKET WEAVING' }));
    expect(fields.degreeType).toBeNull();
    expect(fields.degreeText).toBe('DIPLOMA IN BASKET WEAVING');
    expect(missing).toContain('degreeType');
  });
});

describe('year', () => {
  it('takes the month-year line on the title page, not a later reference year', () => {
    const text = `${titlePage({ date: 'MAY 2025' })}\n\n${abstract([])}`;
    expect(parse(text).fields.year).toBe(2025);
  });

  it('accepts a mixed-case month', () => {
    expect(parse(titlePage({ date: 'February 2023' })).fields.year).toBe(2023);
  });

  it('reports the year missing rather than guessing from other numbers', () => {
    const text = `${titlePage({ date: 'TIRUCHIRAPPALLI' })}\n\n${abstract([])}`;
    const { fields, missing } = parse(text);
    expect(fields.year).toBeNull();
    expect(missing).toContain('year');
  });
});

describe('keywords', () => {
  it('trims trailing punctuation', () => {
    const text = `${titlePage()}\n\n${abstract(['Keywords: bacteria, chloride, SHA-256.'])}`;
    expect(parse(text).fields.keywords).toEqual(['bacteria', 'chloride', 'SHA-256']);
  });

  it('joins a keyword list that wraps over several lines', () => {
    const text = `${titlePage()}\n\n${abstract([
      'Keywords: Structural Health Monitoring, Finite Element Model ',
      'Updating, Self-Healing Concrete.',
    ])}`;
    expect(parse(text).fields.keywords).toEqual([
      'Structural Health Monitoring',
      'Finite Element Model Updating',
      'Self-Healing Concrete',
    ]);
  });

  it('falls back to keywords generated from the abstract', () => {
    const { fields } = parse(`${titlePage()}\n\n${abstract([])}`);
    expect(fields.keywords.length).toBeGreaterThan(0);
    expect(fields.keywords).toContain('concrete');
  });
});

describe('author and roll number', () => {
  it('reads the name after "Submitted by" and turns ALL CAPS into Title Case', () => {
    const { fields } = parse(titlePage());
    expect(fields.author).toEqual({ name: 'Priya Venkatesan', rollNumber: '401199001' });
  });

  it('keeps an initial and accepts a lower-case "submitted by"', () => {
    const { fields } = parse(titlePage({ submittedBy: ' submitted by', author: 'KAVYA S' }));
    expect(fields.author.name).toBe('Kavya S');
  });

  it('keeps a name that is already mixed case', () => {
    expect(parse(titlePage({ author: 'Arjun McKenzie' })).fields.author.name).toBe('Arjun McKenzie');
  });

  it('reads a bare roll number in brackets', () => {
    expect(parse(titlePage({ rollLine: '(406119077)' })).fields.author.rollNumber).toBe('406119077');
  });

  it('falls back to the roll number in the certificate', () => {
    const text = `${titlePage({ rollLine: null })}\n\n${certificate([]).replace(
      'Ms. Priya Venkatesan',
      'Ms.Priya Venkatesan (403499002)',
    )}`;
    expect(parse(text).fields.author.rollNumber).toBe('403499002');
  });

  it('reports a missing roll number', () => {
    const { fields, missing } = parse(titlePage({ rollLine: null }));
    expect(fields.author.rollNumber).toBeNull();
    expect(missing).toContain('rollNumber');
  });
});

describe('department', () => {
  it('reads the department and matches it to a Department record', () => {
    const { fields } = parse(titlePage({ dept: 'DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING' }));
    expect(fields.departmentName).toBe('Computer Science and Engineering');
    expect(fields.departmentId).toBe('d-cse');
  });

  it('matches "&" to "and"', () => {
    const { fields } = parse(titlePage({ dept: 'DEPARTMENT OF ELECTRICAL & ELECTRONICS ENGINEERING' }));
    expect(fields.departmentId).toBe('d-eee');
  });

  it('keeps the name but reports the department missing when no record matches', () => {
    const { fields, missing } = parse(titlePage({ dept: 'DEPARTMENT OF ASTROLOGY' }));
    expect(fields.departmentName).toBe('Astrology');
    expect(fields.departmentId).toBeNull();
    expect(missing).toContain('departmentId');
  });
});

describe('supervisors', () => {
  it('reads a Research Supervisor whose name is on the line above', () => {
    const text = certificate([
      'Tiruchirappalli - 620015',
      'Date: 02-04-2024',
      'Dr. Meera Krishnan',
      'Research Supervisor',
      'Department of Civil Engineering',
    ]);
    expect(parse(text).fields.supervisors).toEqual([{ name: 'Meera Krishnan' }]);
  });

  it('reads a Guide and a "Co- Guide", ignoring place and date text around them', () => {
    const text = certificate([
      'Tiruchirappalli- 620 015. Dr. Nikhil Raman',
      'Date: Guide',
      'Department of Civil Engineering',
      'Tiruchirappalli- 620 015. Prof. Lata Iyer',
      'Date: Co- Guide',
      'Department of Civil Engineering',
    ]);
    expect(parse(text).fields.supervisors).toEqual([{ name: 'Nikhil Raman' }, { name: 'Lata Iyer' }]);
  });

  it('does not count "under my supervision" as a supervisor', () => {
    const { fields, missing } = parse(`${titlePage()}\n\n${certificate([])}`);
    expect(fields.supervisors).toEqual([]);
    expect(missing).toContain('supervisors');
  });

  it('lists a supervisor once even if the certificate repeats', () => {
    const sig = ['Dr. Meera Krishnan', 'Research Supervisor'];
    expect(parse(certificate([...sig, ...sig])).fields.supervisors).toHaveLength(1);
  });
});

describe('whole title page', () => {
  it('reads every field from a complete front matter, with Windows line endings', () => {
    const text = [
      titlePage(),
      certificate(['Dr. Meera Krishnan', 'Research Supervisor']),
      abstract(['Keywords: bacteria, chloride.']),
    ]
      .join('\n\n')
      .replace(/\n/g, '\r\n');
    const { fields, missing } = parse(text);
    expect(fields).toMatchObject({
      title: 'SELF-HEALING CONCRETE FOR COASTAL BRIDGES',
      degreeType: 'PhD',
      year: 2024,
      author: { name: 'Priya Venkatesan', rollNumber: '401199001' },
      departmentName: 'Civil Engineering',
      departmentId: 'd-civil',
      supervisors: [{ name: 'Meera Krishnan' }],
      keywords: ['bacteria', 'chloride'],
    });
    expect(fields.abstract).toMatch(/^Concrete cracks/);
    expect(missing).toEqual([]);
  });

  it('reports every field missing for text with no front matter', () => {
    const { missing } = parseMetadataText('just some text');
    expect(missing).toEqual(
      expect.arrayContaining(['title', 'abstract', 'degreeType', 'year', 'author', 'departmentId', 'supervisors']),
    );
  });
});

describe('suggestPersons', () => {
  const people = [
    { _id: 'p1', name: 'Priya Venkatesan', rollNumber: '401199001', departmentId: 'd-civil' },
    { _id: 'p2', name: 'Priya Venkatesan', departmentId: 'd-civil' },
    { _id: 'p3', name: 'Meera Krishnan', departmentId: 'd-civil' },
    { _id: 'p4', name: 'Meera Krishnan', departmentId: 'd-cse' },
    { _id: 'p5', name: 'Dr. Lata Iyer', departmentId: 'd-civil' },
  ];
  const fields = {
    departmentId: 'd-civil',
    author: { name: 'Priya Venkatesan', rollNumber: '401199001' },
    supervisors: [{ name: 'Meera Krishnan' }, { name: 'Lata Iyer' }, { name: 'Nobody Known' }],
  };

  it('matches the student by Roll Number only', () => {
    expect(suggestPersons(fields, people).authors).toEqual(['p1']);
  });

  it('does not match a student by name when the roll number is unknown', () => {
    const f = { ...fields, author: { name: 'Priya Venkatesan', rollNumber: '999999999' } };
    expect(suggestPersons(f, people).authors).toEqual([]);
  });

  it('suggests professors by name within the department, ignoring titles', () => {
    expect(suggestPersons(fields, people).supervisors).toEqual(['p3', 'p5']);
  });
});
