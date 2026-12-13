// The one file that knows how login tokens are made and checked.
// Week 2 swaps HS256 for RS256 with a key id (kid) here, and nowhere else.
const jwt = require('jsonwebtoken');
const { config } = require('../../../config/env');

const ALGORITHM = 'HS256';

function sign(claims) {
  return jwt.sign(claims, config.jwtSecret, { algorithm: ALGORITHM, expiresIn: config.jwtExpiresIn });
}

// Returns the claims, or throws if the token is forged, expired or malformed.
function verify(token) {
  return jwt.verify(token, config.jwtSecret, { algorithms: [ALGORITHM] });
}

module.exports = { sign, verify };
