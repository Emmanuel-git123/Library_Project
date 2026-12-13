import { require } from './helpers.mjs';

const { Department } = require('../models/Department');
const { Person } = require('../src/modules/catalogue');

// Small builders so each test says only what matters to it.
export async function makeDepartment(name = 'Computer Science and Engineering') {
  return Department.create({ name });
}

export async function makePerson(departmentId, name, extra = {}) {
  return Person.create({ name, departmentId, ...extra });
}

export function thesisFields(departmentId, contributors, extra = {}) {
  return {
    title: 'A study of things',
    abstract: 'Short abstract.',
    departmentId,
    degreeType: 'MTech',
    pdfUrl: 'thesis_pdfs/x.pdf',
    keywords: ['things'],
    year: 2025,
    // Published by default so listing tests see it; drafts are hidden from
    // the public (ticket 05). Pass { status: 'draft' } to test drafts.
    status: 'published',
    contributors,
    ...extra,
  };
}

export const author = (person) => ({ person: person._id, role: 'AUTHOR' });
export const supervisor = (person) => ({ person: person._id, role: 'SUPERVISOR' });
