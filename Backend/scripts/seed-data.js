// What `npm run seed` puts in a fresh database.
// Department names come from the old Backend/data/depts.json, with the
// "Istrumentation" typo fixed.
const DEPARTMENTS = [
  'Architecture',
  'CECASE',
  'Chemical Engineering',
  'Chemistry',
  'Civil Engineering',
  'Computer Applications',
  'Computer Science and Engineering',
  'Electrical and Electronics Engineering',
  'Electronics and Communication Engineering',
  'Energy and Environment',
  'English',
  'Humanities and Social Sciences',
  'Instrumentation and Control Engineering',
  'Mathematics',
  'MBA',
  'Mechanical Engineering',
  'Metallurgical and Materials Engineering',
  'Physics',
  'Production Engineering',
];

// Made-up Persons, so a fresh database has someone to pick in the upload
// form. None of them is real: emails use the reserved example.test domain and
// student Roll Numbers start with 0000, which no real NIT Trichy number does.
// Students have a Roll Number; professors don't (see CONTEXT.md).
const SAMPLE_PEOPLE = [
  { name: 'Asha Raman', rollNumber: '000010001', department: 'Computer Science and Engineering', yearOfEnrollment: 2021 },
  { name: 'Vikram Iyer', rollNumber: '000010002', department: 'Computer Science and Engineering', yearOfEnrollment: 2021 },
  { name: 'Dr. Meera Krishnan', email: 'meera.krishnan@example.test', department: 'Computer Science and Engineering' },
  { name: 'Karthik Subramanian', rollNumber: '000020001', department: 'Civil Engineering', yearOfEnrollment: 2020 },
  { name: 'Dr. Arun Prakash', email: 'arun.prakash@example.test', department: 'Civil Engineering' },
  { name: 'Divya Natarajan', rollNumber: '000030001', department: 'Physics', yearOfEnrollment: 2019 },
  { name: 'Dr. Lakshmi Venkatesh', email: 'lakshmi.venkatesh@example.test', department: 'Physics' },
];

module.exports = { DEPARTMENTS, SAMPLE_PEOPLE };
