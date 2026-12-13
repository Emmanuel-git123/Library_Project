// The one file that knows how login tokens are made and checked.
// Week 2 swaps HS256 for RS256 with a key id (kid) here, and nowhere else.
//
// There are two kinds of token, told apart by the `typ` claim:
//   access:  the Admin's claims, lasts 15 minutes, sent with every API call.
//   refresh: only the Admin's id, lasts 7 days, sent only to /api/auth/refresh,
//            which re-reads the Admin from the database before issuing a new
//            access token. That's what makes a deactivation take effect fast.
// Each verify function accepts only its own kind, so a stolen refresh token
// can't be used to call the API directly, and vice versa.
const jwt = require('jsonwebtoken');
const { config } = require('../../../config/env');

const ALGORITHM = 'HS256';
const ACCESS = 'access';
const REFRESH = 'refresh';

function signAs(typ, claims, expiresIn) {
  return jwt.sign({ ...claims, typ }, config.jwtSecret, { algorithm: ALGORITHM, expiresIn });
}

function verifyAs(typ, token) {
  const claims = jwt.verify(token, config.jwtSecret, { algorithms: [ALGORITHM] });
  if (claims.typ !== typ) throw new jwt.JsonWebTokenError(`expected a ${typ} token`);
  return claims;
}

// An access token carrying `claims` (id, role, departmentId, status).
const sign = (claims) => signAs(ACCESS, claims, config.accessTokenTtl);

// Returns the claims, or throws if the token is forged, expired, malformed
// or not an access token.
const verify = (token) => verifyAs(ACCESS, token);

const signRefresh = (adminId) => signAs(REFRESH, { id: String(adminId) }, config.refreshTokenTtl);
const verifyRefresh = (token) => verifyAs(REFRESH, token);

module.exports = { sign, verify, signRefresh, verifyRefresh };
