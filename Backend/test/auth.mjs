// Signs tokens for tests that call login-protected routes.
import { require } from './helpers.mjs';

const { tokens: accessTokens } = require('../src/modules/access');

export const tokens = {
  admin: (claims = {}) =>
    accessTokens.sign({ id: '64b000000000000000000001', role: 'ADMIN', status: 'active', ...claims }),
};
