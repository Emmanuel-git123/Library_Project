// Entry point for the real server: connect to MongoDB, then listen.
// Never log secrets here (or anywhere): logs end up in hosting dashboards.
const { app } = require('./app');
const { config } = require('../config/env');
const { connectDB } = require('../config/db');
const { verifyMailer } = require('../config/nodemailer');

connectDB()
  .then(() => {
    console.log('MongoDB connected');
    app.listen(config.port, () => {
      console.log(`API listening on port ${config.port}`);
    });
    // Only Gmail SMTP has a login worth checking at startup.
    if (!config.email.brevoApiKey && config.email.user) verifyMailer();
  })
  .catch((error) => {
    console.error('Could not connect to MongoDB:', error.message);
    process.exit(1);
  });
