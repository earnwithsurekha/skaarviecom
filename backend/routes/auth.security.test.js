const express = require('express');
const request = require('supertest');

jest.mock('../models/user', () => ({
  User: { findOne: jest.fn(), create: jest.fn() },
  Manufacturer: { findOne: jest.fn() },
  OTP: { findOne: jest.fn(), create: jest.fn(), update: jest.fn() },
}));
jest.mock('../config/database', () => ({ query: jest.fn() }));
jest.mock('../middleware/upload', () => ({
  uploadToS3: jest.fn(),
  uploadLocally: jest.fn(),
  validateImageQuality: jest.fn(),
}));
jest.mock('../utils/email', () => ({ sendOTPEmail: jest.fn(), sendWelcomeEmail: jest.fn() }));

const { User, OTP } = require('../models/user');
const { generateToken, generateRefreshToken, verifyToken } = require('../utils/jwt');
const { hashOtp } = require('../utils/otp');
const originalEnvironment = {
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_EXPIRE: process.env.JWT_EXPIRE,
  JWT_REFRESH_EXPIRE: process.env.JWT_REFRESH_EXPIRE,
};
const app = express();
app.set('trust proxy', 'loopback');
app.use(express.json());
app.use('/api/auth', require('./auth'));

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  process.env.JWT_SECRET = 'isolated-security-test-secret-not-for-production';
  process.env.JWT_EXPIRE = '15m';
  process.env.JWT_REFRESH_EXPIRE = '7d';
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => {
  for (const [name, value] of Object.entries(originalEnvironment)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

test.each(['admin', 'customer', 'manufacturer'])('email-only login is unavailable for %s', async (role) => {
  const response = await request(app).post('/api/auth/login-bypass').send({
    email: 'fixture@example.invalid', userType: role,
  });
  expect(response.status).toBe(410);
  expect(response.body.data?.token).toBeUndefined();
  expect(User.findOne).not.toHaveBeenCalled();
});

test('seller registration cannot change an existing user password', async () => {
  const update = jest.fn();
  User.findOne.mockResolvedValue({ id: 'existing-user', update });
  const fields = {
    companyName: 'Example Company', brandName: 'Example Brand', contactPersonName: 'Example Person',
    mobile: '+919876543210', email: 'fixture@example.invalid', password: 'new-password',
    address: 'Example address', city: 'Hyderabad', state: 'Telangana', pincode: '500001',
    businessType: 'proprietorship', accountHolderName: 'Example Person', accountNumber: '123456789',
    ifscCode: 'SBIN0001234', bankName: 'Example Bank',
  };
  let registration = request(app).post('/api/auth/register');
  for (const [key, value] of Object.entries(fields)) registration = registration.field(key, value);
  for (const name of ['panCard', 'cancelledCheque', 'companyLogo']) {
    registration = registration.attach(name, Buffer.from('fixture'), { filename: 'fixture.png', contentType: 'image/png' });
  }
  const response = await registration;
  expect(response.status).toBe(409);
  expect(update).not.toHaveBeenCalled();
  expect(User.create).not.toHaveBeenCalled();
});

test('refresh tokens cannot be used as access tokens', () => {
  expect(() => verifyToken(generateRefreshToken({ id: 'fixture-user', role: 'customer' }))).toThrow();
});

test('access tokens cannot be used at the refresh endpoint', async () => {
  const response = await request(app).post('/api/auth/refresh').send({
    refreshToken: generateToken({ id: 'fixture-user', role: 'customer' }),
  });
  expect(response.status).toBe(401);
  expect(response.body.data?.token).toBeUndefined();
});

test('wrong OTP attempts are counted and stop after three guesses', async () => {
  const record = {
    id: 'fixture-otp', identifier: 'fixture@example.invalid', attempts: 0,
    otpCode: hashOtp('fixture-otp', '654321'), expiresAt: new Date(Date.now() + 60000),
  };
  OTP.findOne.mockImplementation(async () => ({ ...record }));
  OTP.update.mockImplementation(async ({ attempts }) => {
    record.attempts = attempts;
    return [1];
  });
  for (let attempt = 1; attempt <= 3; attempt++) {
    const response = await request(app).post('/api/auth/verify-otp').send({
      email: record.identifier, otp: '100001',
    });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_OTP');
    expect(record.attempts).toBe(attempt);
  }
  const locked = await request(app).post('/api/auth/verify-otp').send({
    email: record.identifier, otp: '654321',
  });
  expect(locked.body.code).toBe('MAX_ATTEMPTS_EXCEEDED');
  expect(OTP.update).toHaveBeenCalledTimes(3);
  expect(require('../config/database').query).not.toHaveBeenCalled();
});

test('registration limit is shared across registration roles', async () => {
  for (let attempt = 0; attempt < 10; attempt++) {
    const response = await request(app).post('/api/auth/register/customer').set('X-Forwarded-For', '198.51.100.45').send({});
    expect(response.status).toBe(400);
  }
  const response = await request(app).post('/api/auth/register/reseller').set('X-Forwarded-For', '198.51.100.45').send({});
  expect(response.status).toBe(429);
});
