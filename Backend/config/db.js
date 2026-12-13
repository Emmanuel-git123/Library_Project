const mongoose = require('mongoose');
const { config } = require('./env');

// Connects mongoose to MongoDB. Takes the URI as an argument so tests can
// point it at a throwaway database; defaults to MONGO_URI for the real server.
// Throws on failure and leaves it to the caller (server.js) to decide whether
// to exit, so a test never kills the test runner.
const connectDB = async (uri = config.mongoUri) => {
  if (!uri) throw new Error('MONGO_URI is not set');
  await mongoose.connect(uri);
};

module.exports = { connectDB };
