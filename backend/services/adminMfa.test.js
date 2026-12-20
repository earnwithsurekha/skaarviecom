jest.mock('../config/database', () => ({ query: jest.fn(), transaction: jest.fn() }));
jest.mock('../utils/email', () => ({ sendOTPEmail: jest.fn() }));
const db = require('../config/database');
const { hashOtp } = require('../utils/otp');
const { generateToken, generateRefreshToken, verifyToken, verifyRefreshToken } = require('../utils/jwt');
const jwt = require('jsonwebtoken');
const mfa = require('./adminMfa');
const id = 'a3d97587-c29a-4837-927f-a090d6135d37';
const user = { id, email: 'operator@example.test', password: 'hashed-password', role: 'admin', is_active: 1 };
beforeEach(() => {
  jest.resetAllMocks();
  process.env.JWT_SECRET = 'test-only-secret-with-at-least-32-characters';
  db.transaction.mockImplementation((callback) => callback({}));
});
test('challenge and refresh tokens cannot be used as access tokens', () => {
  expect(() => verifyToken(jwt.sign({ token_use: 'admin_mfa', challenge_id: id }, process.env.JWT_SECRET))).toThrow();
  expect(() => verifyToken(generateRefreshToken({ id, role: 'customer' }))).toThrow();
  expect(() => verifyRefreshToken(generateToken({ id, role: 'customer' }))).toThrow();
  expect(() => generateToken({ id, role: 'admin' })).toThrow('MFA');
});
test('an old administrator token cannot bypass mandatory MFA', async () => {
  await expect(mfa.verifySession({ id, role: 'admin' })).rejects.toThrow('verification');
  expect(db.query).not.toHaveBeenCalled();
});
test('administrator refresh cannot inherit the longer customer access-token lifetime', () => {
  process.env.JWT_EXPIRE = '7d';
  const claims = verifyToken(generateToken({ id, role: 'admin', mfa_verified: true, session_id: id }));
  expect(claims.exp - claims.iat).toBe(900);
});
test.each([{ consumed_at: new Date() }, { attempts: 5 }, { expires_at: new Date(0) }])('used, exhausted and expired challenges cannot create sessions: %j', async (extra) => {
  db.query.mockResolvedValue([{ id, attempts: 0, expires_at: new Date(Date.now() + 60000), ...extra }]);
  const token = jwt.sign({ token_use: 'admin_mfa', challenge_id: id }, process.env.JWT_SECRET);
  await expect(mfa.complete(token, '123456')).rejects.toThrow();
  expect(db.query).toHaveBeenCalledTimes(1);
});
test('wrong codes commit their attempt increment without creating a session', async () => {
  const credential = require('node:crypto').createHmac('sha256', process.env.JWT_SECRET).update(`${user.password}:${user.email}`).digest('hex');
  db.query.mockResolvedValueOnce([{ id, user_id: id, attempts: 0, expires_at: new Date(Date.now() + 60000), credential_hash: credential, otp_hash: hashOtp(id, '654321') }])
    .mockResolvedValueOnce([user]).mockResolvedValueOnce([]);
  await expect(mfa.complete(jwt.sign({ token_use: 'admin_mfa', challenge_id: id }, process.env.JWT_SECRET), '123456')).rejects.toThrow('Invalid verification');
  expect(db.query.mock.calls[2][0]).toContain('attempts=attempts+1');
  expect(db.query).toHaveBeenCalledTimes(3);
});
test('revoked or changed-account sessions fail refresh and access verification', async () => {
  db.query.mockResolvedValue([]);
  await expect(mfa.verifySession({ id, role: 'admin', mfa_verified: true, session_id: id })).rejects.toThrow('revoked');
});
test('an unavailable session database returns a service error, not invalid credentials', async () => {
  const express = require('express');
  const request = require('supertest');
  const app = express();
  app.get('/', require('../middleware/auth').authMiddleware, (req, res) => res.sendStatus(200));
  db.query.mockRejectedValue(new Error('session database unavailable'));
  const token = generateToken({ id, role: 'admin', mfa_verified: true, session_id: id });
  expect((await request(app).get('/').set('Authorization', `Bearer ${token}`)).status).toBe(503);
});
test('a verified code is consumed once and produces separated access and refresh tokens', async () => {
  const credential = require('node:crypto').createHmac('sha256', process.env.JWT_SECRET).update(`${user.password}:${user.email}`).digest('hex');
  db.query.mockResolvedValueOnce([{ id, user_id: id, attempts: 0, expires_at: new Date(Date.now() + 60000), credential_hash: credential, otp_hash: hashOtp(id, '123456') }])
    .mockResolvedValueOnce([user]).mockResolvedValue([]);
  const result = await mfa.complete(jwt.sign({ token_use: 'admin_mfa', challenge_id: id }, process.env.JWT_SECRET), '123456');
  expect(verifyToken(result.token)).toMatchObject({ role: 'admin', mfa_verified: true, token_use: 'access' });
  expect(verifyRefreshToken(result.refreshToken)).toMatchObject({ token_use: 'refresh', session_id: expect.any(String) });
  expect(db.query.mock.calls.some(([sql]) => sql.includes('consumed_at=NOW()'))).toBe(true);
});
