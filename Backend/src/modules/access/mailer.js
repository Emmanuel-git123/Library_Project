// Every email the app sends goes through mailer.send({ to, subject, html }).
// Nothing else knows how mail is delivered, so swapping Gmail SMTP for an
// HTTP email API (Brevo, ticket 07) means changing only defaultTransport.
const { config } = require('../../../config/env');

async function defaultTransport({ to, subject, html }) {
  if (!config.email.user) {
    // Local dev with no mail settings: say so instead of failing the request.
    console.warn(`Email not configured; not sending "${subject}" to ${to}`);
    return;
  }
  // Loaded lazily so importing the app never opens a mail connection.
  const { transporter } = require('../../../config/nodemailer');
  await transporter.sendMail({ from: `"NITT Library Admin" <${config.email.user}>`, to, subject, html });
}

let transport = defaultTransport;

const mailer = {
  send: (message) => transport(message),
  // Tests pass an in-memory inbox here.
  useTransport(fn) {
    transport = fn || defaultTransport;
  },
};

module.exports = { mailer };
