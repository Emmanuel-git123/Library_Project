// Every email the app sends goes through mailer.send({ to, subject, html }).
// Nothing else knows how mail is delivered. Three transports, picked from config:
//   - brevo: Brevo's HTTP API. Used in production, because Render's free tier
//     blocks outbound SMTP ports (25, 465, 587) but allows HTTPS.
//   - gmail: Gmail over SMTP with an app password. Fine for local dev.
//   - none:  nothing configured; log a warning instead of failing the request.
const { config } = require('../../../config/env');

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

// `fetch` is a parameter so tests can pass a fake (dependency injection).
function brevoTransport({ apiKey, from, fromName = 'NITT Library Admin', fetch = globalThis.fetch }) {
  async function brevo({ to, subject, html }) {
    const res = await fetch(BREVO_URL, {
      method: 'POST',
      headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: from, name: fromName },
        to: [{ email: to }],
        subject,
        htmlContent: html,
      }),
    });
    if (!res.ok) {
      // Brevo's error body says what was wrong (bad key, unverified sender).
      // It never echoes the key, so it is safe to put in the error.
      const detail = await res.text().catch(() => '');
      throw new Error(`Brevo rejected the email (HTTP ${res.status}): ${detail.slice(0, 200)}`);
    }
  }
  return brevo;
}

function gmailTransport({ user }) {
  async function gmail({ to, subject, html }) {
    // Loaded lazily so importing the app never opens a mail connection.
    const { transporter } = require('../../../config/nodemailer');
    await transporter.sendMail({ from: `"NITT Library Admin" <${user}>`, to, subject, html });
  }
  return gmail;
}

function noTransport() {
  async function none({ to, subject }) {
    console.warn(`Email not configured; not sending "${subject}" to ${to}`);
  }
  return none;
}

function pickTransport(email) {
  if (email.brevoApiKey) {
    return brevoTransport({ apiKey: email.brevoApiKey, from: email.from || email.user, fromName: email.fromName });
  }
  if (email.user) return gmailTransport({ user: email.user });
  return noTransport();
}

const defaultTransport = (message) => pickTransport(config.email)(message);

let transport = defaultTransport;

const mailer = {
  send: (message) => transport(message),
  // Tests pass an in-memory inbox here.
  useTransport(fn) {
    transport = fn || defaultTransport;
  },
};

module.exports = { mailer, brevoTransport, pickTransport };
