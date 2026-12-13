import { createRequire } from 'node:module';
import { inject } from 'vitest';

// The backend is CommonJS. Load it with Node's own require (not Vitest's
// import) so the app, the models and these helpers all share one copy of
// each module, and so one mongoose connection.
export const require = createRequire(import.meta.url);

const mongoose = require('mongoose');
const { connectDB } = require('../config/db');

// Connect once per test file, and wipe every collection between tests
// so one test's data can never leak into another.
export async function connectTestDB() {
  await connectDB(inject('mongoUri'));
}

export async function clearDB() {
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
}

export async function disconnectTestDB() {
  await mongoose.disconnect();
}
