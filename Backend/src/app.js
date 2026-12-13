// Builds the Express app without starting it.
// server.js calls listen(); tests hand `app` straight to Supertest, which
// sends requests to it in-process without opening a real port.
const express = require('express');
const cors = require('cors');
const { config } = require('../config/env');

const thesisRoutes = require('./Routes/thesisRoutes.js');
const deptRoutes = require('./Routes/deptRoutes');
const personRoutes = require('./Routes/personRoutes');
const authRoutes = require('./Routes/authRoutes.js');

const app = express();

app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: '30mb' }));
app.use(express.urlencoded({ extended: true, limit: '30mb' }));

app.use('/api/thesis', thesisRoutes);
app.use('/api/depts', deptRoutes);
app.use('/api/people', personRoutes);
app.use('/api/auth', authRoutes);

module.exports = { app };
