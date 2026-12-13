const nodemailer = require('nodemailer');
const { config } = require('./env');

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: config.email.user,
    pass: config.email.pass,
  },
});

// Checks the Gmail login once at startup. Kept out of module load so that
// importing this file (as every test does, through the routes) makes no
// network call.
const verifyMailer = () =>
  transporter.verify((err) => {
    if (err) console.error('Mailer not ready:', err.message);
    else console.log('Mailer ready');
  });

module.exports = { transporter, verifyMailer };
