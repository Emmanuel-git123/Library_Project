// Creates the Library Admin: the one account that isn't invited by anyone.
// Run once per database:
//   LIBRARY_ADMIN_EMAIL=... LIBRARY_ADMIN_PASSWORD=... npm run seed:library-admin
// Safe to run again: if that email already has an account, nothing changes.
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const { Admin } = require('../models/Admin');

async function seedLibraryAdmin({ email, password, username = 'Library Admin' } = {}) {
  if (!email || !password) throw new Error('LIBRARY_ADMIN_EMAIL and LIBRARY_ADMIN_PASSWORD must be set');
  const existing = await Admin.findOne({ email });
  if (existing) return existing;
  return Admin.create({
    username,
    email,
    password: await bcrypt.hash(password, 10),
    role: 'LIBRARY_ADMIN',
    status: 'active',
  });
}

module.exports = { seedLibraryAdmin };

if (require.main === module) {
  const { config } = require('../config/env');
  const { connectDB } = require('../config/db');
  connectDB()
    .then(() => seedLibraryAdmin(config.libraryAdmin))
    .then((admin) => console.log(`Library Admin ready: ${admin.email}`))
    .catch((error) => {
      console.error('Seeding the Library Admin failed:', error.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
