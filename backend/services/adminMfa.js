const { randomUUID, createHmac } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { QueryTypes } = require('sequelize');
const db = require('../config/database');
const { sendOTPEmail } = require('../utils/email');
const { generateToken, generateRefreshToken } = require('../utils/jwt');
const { generateOtp, hashOtp, matchesOtp } = require('../utils/otp');

const privileged = (role) => ['admin', 'staff'].includes(role);
const hash = (value) => createHmac('sha256', process.env.JWT_SECRET).update(value).digest('hex');
const credential = (user) => hash(`${user.password}:${user.email}`);
const fail = (message, statusCode = 401) => Object.assign(new Error(message), { statusCode });
const select = (sql, replacements, transaction) => db.query(sql, { replacements, transaction, type: QueryTypes.SELECT });
const write = (sql, replacements, transaction) => db.query(sql, { replacements, transaction });

async function start(user) {
  if (!process.env.EMAIL_HOST || !process.env.EMAIL_USER || !process.env.EMAIL_PASSWORD)
    throw fail('Administrator email verification is not configured. Contact the operator.', 503);
  const id = randomUUID();
  const code = generateOtp();
  await db.transaction(async (transaction) => {
    const [current] = await select('SELECT id, email, password, role, is_active FROM users WHERE id=? FOR UPDATE', [user.id], transaction);
    if (!current || !current.is_active || !privileged(current.role) || credential(current) !== credential(user))
      throw fail('Account access has changed. Sign in again.');
    const [recent] = await select('SELECT id FROM admin_login_challenges WHERE user_id=? AND created_at>DATE_SUB(NOW(), INTERVAL 60 SECOND)', [user.id], transaction);
    if (recent) throw fail('Wait one minute before requesting another code.', 429);
    await write('UPDATE admin_login_challenges SET consumed_at=NOW() WHERE user_id=? AND consumed_at IS NULL', [user.id], transaction);
    await write(`INSERT INTO admin_login_challenges(id,user_id,credential_hash,otp_hash,expires_at)
      VALUES(?,?,?,?,DATE_ADD(NOW(), INTERVAL 5 MINUTE))`, [id, user.id, credential(user), hashOtp(id, code)], transaction);
  });
  try {
    await sendOTPEmail(user.email, code);
  } catch (error) {
    await write('UPDATE admin_login_challenges SET consumed_at=NOW() WHERE id=?', [id]);
    console.error('[Admin MFA] Email delivery failed:', error.code || error.name);
    throw fail('Verification email could not be delivered. Try again after one minute.', 503);
  }
  return { mfaRequired: true, challengeToken: jwt.sign({ token_use: 'admin_mfa', challenge_id: id }, process.env.JWT_SECRET, { expiresIn: '5m' }) };
}

async function complete(token, code) {
  if (typeof token !== 'string' || typeof code !== 'string' || !/^\d{6}$/.test(code))
    throw fail('Enter the six-digit verification code.', 400);
  let claims;
  try { claims = jwt.verify(token, process.env.JWT_SECRET); }
  catch { throw fail('Verification has expired. Sign in again.'); }
  if (claims.token_use !== 'admin_mfa' || !/^[a-f0-9-]{36}$/i.test(claims.challenge_id || ''))
    throw fail('Invalid verification challenge.');
  const result = await db.transaction(async (transaction) => {
    const [challenge] = await select('SELECT * FROM admin_login_challenges WHERE id=? FOR UPDATE', [claims.challenge_id], transaction);
    if (!challenge || challenge.consumed_at || new Date(challenge.expires_at).getTime() <= Date.now() || challenge.attempts >= 5)
      return { error: 'Verification is expired or already used. Sign in again.' };
    const [user] = await select('SELECT id,full_name,email,password,role,is_active FROM users WHERE id=? FOR UPDATE', [challenge.user_id], transaction);
    if (!user || !user.is_active || !privileged(user.role) || credential(user) !== challenge.credential_hash)
      return { error: 'Account access has changed. Sign in again.' };
    await write('UPDATE admin_login_challenges SET attempts=attempts+1 WHERE id=?', [challenge.id], transaction);
    if (!matchesOtp(challenge.otp_hash, challenge.id, code))
      return { error: 'Invalid verification code.' };
    const sessionId = randomUUID();
    await write('UPDATE admin_login_challenges SET consumed_at=NOW() WHERE id=?', [challenge.id], transaction);
    await write(`INSERT INTO admin_auth_sessions(id,user_id,credential_hash,expires_at)
      VALUES(?,?,?,DATE_ADD(NOW(), INTERVAL 8 HOUR))`, [sessionId, user.id, credential(user)], transaction);
    await write('UPDATE users SET last_login=NOW(),is_verified=1,email_verified_hash=SHA2(LOWER(TRIM(email)),256) WHERE id=?', [user.id], transaction);
    return { user, sessionId };
  });
  // Invalid attempts must commit instead of being rolled back by an exception.
  if (result.error) throw fail(result.error);
  const user = { id: result.user.id, email: result.user.email, name: result.user.full_name, role: result.user.role };
  const payload = { ...user, mfa_verified: true, session_id: result.sessionId };
  return { user, token: generateToken(payload, '15m'), refreshToken: generateRefreshToken(payload) };
}

async function verifySession(claims) {
  if (!privileged(claims.role)) return;
  if (claims.mfa_verified !== true || typeof claims.session_id !== 'string') throw fail('Password and email verification are required.');
  const [session] = await select(`SELECT s.credential_hash,u.email,u.password,u.role,u.is_active
    FROM admin_auth_sessions s JOIN users u ON u.id=s.user_id
    WHERE s.id=? AND s.user_id=? AND s.revoked_at IS NULL AND s.expires_at>NOW()`,
  [claims.session_id, claims.id || claims.userId]);
  if (!session || !session.is_active || session.role !== claims.role || session.credential_hash !== credential(session))
    throw fail('Administrator session has expired or been revoked.');
}

async function revoke(claims) {
  if (privileged(claims.role))
    await write('UPDATE admin_auth_sessions SET revoked_at=NOW() WHERE id=? AND user_id=?', [claims.session_id, claims.id || claims.userId]);
}
module.exports = { start, complete, verifySession, revoke, privileged };
