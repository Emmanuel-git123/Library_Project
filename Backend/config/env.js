// Loads Backend/.env into process.env when the file exists (local dev).
// On a host, set the same variables in its dashboard instead.
require('dotenv').config({ quiet: true });

// The one place that reads settings from the environment.
// Every other file imports from here instead of touching process.env, so the
// full list of settings the app needs lives in one file (and in .env.example).
const config = {
  port: Number(process.env.PORT) || 8081,
  // Comma-separated list of origins allowed to call the API from a browser.
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  mongoUri: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET,
  // How long each token lasts, in jsonwebtoken's format ("15m", "7d").
  // The access token is short so a deactivated Admin is locked out quickly;
  // the refresh token keeps them logged in without re-typing the password.
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL || '15m',
  refreshTokenTtl: process.env.REFRESH_TOKEN_TTL || '7d',
  // Login cookies are Secure (HTTPS only). Browsers still accept Secure
  // cookies on http://localhost, so only turn this off for unusual setups.
  cookieSecure: process.env.COOKIE_SECURE !== 'false',
  // How many proxies sit in front of the API (Vercel, Render, nginx). Express
  // uses it to find the caller's real IP address for the login rate limit.
  trustProxy: process.env.TRUST_PROXY === undefined ? 1 : Number(process.env.TRUST_PROXY),
  // Failed /api/auth attempts allowed per IP address per 15 minutes.
  authRateLimit: Number(process.env.AUTH_RATE_LIMIT) || 10,
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  aws: {
    region: process.env.AWS_REGION,
    accessKeyId: process.env.AWS_ACCESS_KEY,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    bucket: process.env.AWS_BUCKET_NAME,
  },
  // Read only by scripts/seed-library-admin.js, never by the running API.
  libraryAdmin: {
    email: process.env.LIBRARY_ADMIN_EMAIL,
    password: process.env.LIBRARY_ADMIN_PASSWORD,
    username: process.env.LIBRARY_ADMIN_USERNAME || 'Library Admin',
  },
  email: {
    // Production (Render): Brevo's HTTP API, because Render's free tier blocks SMTP.
    brevoApiKey: process.env.BREVO_API_KEY,
    // The verified Brevo sender. Falls back to EMAIL_USER.
    from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
    fromName: process.env.EMAIL_FROM_NAME || 'NITT Library Admin',
    // Local dev alternative: Gmail SMTP with an app password.
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
};

module.exports = { config };
