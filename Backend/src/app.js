// Builds the Express app without starting it.
// server.js calls listen(); tests hand `app` straight to Supertest, which
// sends requests to it in-process without opening a real port.
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { rateLimit } = require('express-rate-limit');
const mongoose = require('mongoose');
const { config } = require('../config/env');
const { errorHandler, notFound } = require('./http/errors');

const thesisRoutes = require('./Routes/thesisRoutes.js');
const deptRoutes = require('./Routes/deptRoutes');
const personRoutes = require('./Routes/personRoutes');
const authRoutes = require('./Routes/authRoutes.js');

// Slows down password guessing: after `limit` failed attempts from one IP
// address in 15 minutes, /api/auth answers 429 until the window passes.
// Successful requests and GETs (/me) don't count.
function authLimiter({ limit = config.authRateLimit } = {}) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    skipSuccessfulRequests: true,
    skip: (req) => req.method === 'GET',
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many attempts. Please try again in 15 minutes.' },
  });
}

// Health check for the host (Render) and uptime monitors. 503 when the
// database is unreachable, so a broken instance is taken out of rotation.
async function health(req, res) {
  try {
    await mongoose.connection.db.admin().ping();
    res.status(200).json({ status: 'ok', db: 'up' });
  } catch {
    res.status(503).json({ status: 'degraded', db: 'down' });
  }
}

// Options exist for tests (e.g. a tiny rate limit); the server uses defaults.
function buildApp({ authRateLimit } = {}) {
  const app = express();

  // Behind Render, Vercel or nginx the caller's IP is in X-Forwarded-For.
  // This says how many proxy hops to trust when reading it (rate limit).
  app.set('trust proxy', config.trustProxy);

  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '30mb' }));
  app.use(express.urlencoded({ extended: true, limit: '30mb' }));
  app.use(cookieParser());

  app.get('/api/health', health);
  app.use('/api/thesis', thesisRoutes);
  app.use('/api/depts', deptRoutes);
  app.use('/api/people', personRoutes);
  app.use('/api/auth', authLimiter(authRateLimit), authRoutes);

  app.use('/api', notFound);
  app.use(errorHandler);
  return app;
}

const app = buildApp();

module.exports = { app, buildApp };
