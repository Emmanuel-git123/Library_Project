// Fills a fresh database: every department, the Library Admin, and (unless
// --no-samples) a few made-up Persons. Run it from Backend/:
//   LIBRARY_ADMIN_EMAIL=... LIBRARY_ADMIN_PASSWORD=... npm run seed
//   npm run seed -- --no-samples      # departments and Library Admin only
// Safe to run again: each record is matched on a natural key (department
// name, admin email, Roll Number, or a professor's name in their department)
// and only created when missing. Existing records are never changed.
const mongoose = require('mongoose');
const { Department } = require('../models/Department');
const { Person } = require('../src/modules/catalogue');
const { seedLibraryAdmin } = require('./seed-library-admin');
const { DEPARTMENTS, SAMPLE_PEOPLE } = require('./seed-data');

// Creates the document matching `filter` only if there is none.
// $setOnInsert means a second run never overwrites what is there.
async function ensure(Model, filter, fields = {}) {
  await Model.updateOne(filter, { $setOnInsert: { ...filter, ...fields } }, { upsert: true, runValidators: true });
  return Model.findOne(filter).lean();
}

async function seed({ libraryAdmin = {}, samples = true, departments = DEPARTMENTS, people = SAMPLE_PEOPLE } = {}) {
  // Check settings before the first write, so a bad run leaves nothing half done.
  if (!libraryAdmin.email || !libraryAdmin.password) {
    throw new Error('LIBRARY_ADMIN_EMAIL and LIBRARY_ADMIN_PASSWORD must be set');
  }

  const deptIds = new Map();
  for (const name of departments) {
    const dept = await ensure(Department, { name });
    deptIds.set(name, dept._id);
  }

  await seedLibraryAdmin(libraryAdmin);

  let personCount = 0;
  if (samples) {
    for (const { department, ...person } of people) {
      const departmentId = deptIds.get(department);
      if (!departmentId) throw new Error(`Sample Person ${person.name} names unknown department ${department}`);
      const { name, rollNumber, ...rest } = person;
      const key = rollNumber ? { rollNumber } : { name, departmentId, rollNumber: { $exists: false } };
      const fields = rollNumber ? { name, departmentId, ...rest } : rest;
      if (rollNumber) await ensure(Person, key, fields);
      else if (!(await Person.exists(key))) await Person.create({ name, departmentId, ...rest });
      personCount += 1;
    }
  }

  return { departments: deptIds.size, people: personCount };
}

module.exports = { seed };

if (require.main === module) {
  const { config } = require('../config/env');
  const { connectDB } = require('../config/db');
  const samples = !process.argv.includes('--no-samples');
  connectDB()
    .then(() => seed({ libraryAdmin: config.libraryAdmin, samples }))
    .then(({ departments, people }) => {
      console.log(`Seeded ${departments} departments, the Library Admin, and ${people} sample Persons.`);
    })
    .catch((error) => {
      console.error('Seeding failed:', error.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
