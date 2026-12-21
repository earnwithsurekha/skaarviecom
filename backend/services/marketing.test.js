jest.mock('../config/database', () => ({ query: jest.fn() }));
jest.mock('./siteContent', () => ({ configuration: jest.fn() }));
jest.mock('./adminMfa', () => ({ verifySession: jest.fn() }));
jest.mock('axios', () => ({ post: jest.fn() }));
jest.mock('../utils/email', () => ({ sendEmail: jest.fn() }));
const jwt = require('jsonwebtoken');
const db = require('../config/database');
const content = require('./siteContent');
const axios = require('axios');
const marketing = require('./marketing');
const no = { analytics: false, advertising: false, email: false, whatsapp: false };
const receipt = () => jwt.sign({ token_use: 'marketing_consent', consent_id: 'consent' }, process.env.JWT_SECRET);
beforeEach(() => {
  jest.resetAllMocks(); process.env.JWT_SECRET = 'test-only-secret-with-at-least-32-characters';
  content.configuration.mockResolvedValue({ privacyVersion: 'approved-policy', analyticsConfigured: false, advertisingConfigured: true });
  process.env.META_PIXEL_ID = '1234567'; process.env.META_CONVERSION_ACCESS_TOKEN = 'test-only';
  process.env.SITE_URL = 'https://shop.example.test';
});
test('optional opt-in is blocked until privacy publication', async () => {
  content.configuration.mockResolvedValue({ privacyVersion: null });
  await expect(marketing.consent({ ...no, analytics: true })).rejects.toThrow('approved privacy');
  expect(db.query).not.toHaveBeenCalled();
});
test('email and WhatsApp opt-in require a verified account', async () => {
  await expect(marketing.consent({ ...no, email: true })).rejects.toThrow('Verify your account email');
});
test('withdrawal updates the same anonymous receipt, revoking prior advertising permission', async () => {
  db.query.mockResolvedValueOnce([{ id: 'consent' }]).mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ id: 'consent', privacy_version: 'approved-policy', ...no }]);
  const result = await marketing.consent({ ...no, receiptToken: receipt() });
  expect(jwt.verify(result.receiptToken, process.env.JWT_SECRET).consent_id).toBe('consent');
  expect(db.query.mock.calls[1][1].replacements.slice(-4)).toEqual([false, false, false, false]);
});
test('expired policy consent cannot send server-side conversion events', async () => {
  db.query.mockResolvedValue([{ id: 'consent', privacy_version: 'old-policy', advertising: true }]);
  await expect(marketing.event({ receiptToken: receipt(), name: 'PageView' })).rejects.toThrow('Renew consent');
  expect(axios.post).not.toHaveBeenCalled();
});
test('withdrawn advertising consent cannot be replayed through a valid signed receipt', async () => {
  db.query.mockResolvedValue([{ id: 'consent', privacy_version: 'approved-policy', advertising: false }]);
  await expect(marketing.event({ receiptToken: receipt(), name: 'PageView' })).rejects.toThrow('not consented');
  expect(axios.post).not.toHaveBeenCalled();
});
test('anonymous visitors cannot claim paid purchases', async () => {
  db.query.mockResolvedValue([{ id: 'consent', privacy_version: 'approved-policy', advertising: true }]);
  await expect(marketing.event({ receiptToken: receipt(), name: 'Purchase', fbp: 'fb.1.1234567890123.test' })).rejects.toThrow('Sign in');
  expect(axios.post).not.toHaveBeenCalled();
});
test('unverified email ownership suppresses abandoned-cart messages', async () => {
  db.query.mockResolvedValue([{ is_verified: false, privacy_version: 'approved-policy', email: true, items: [{ productId: 'product', quantity: 1 }] }]);
  await marketing.remind('user');
  expect(axios.post).not.toHaveBeenCalled();
});
test('a reminder claimed by another process never sends a duplicate email', async () => {
  process.env.EMAIL_HOST = 'smtp.example.test'; process.env.EMAIL_USER = 'test'; process.env.EMAIL_PASSWORD = 'test-only';
  db.query.mockResolvedValueOnce([{ is_verified: true, privacy_version: 'approved-policy', email: true,
    address: 'buyer@example.test', mobile: '9999999999', items: [{ productId: 'product', quantity: 1 }], updated_at: new Date(0) }])
    .mockResolvedValueOnce([]).mockResolvedValueOnce([{ email: true }]).mockResolvedValueOnce([null, 0]);
  await marketing.remind('user');
  expect(require('../utils/email').sendEmail).not.toHaveBeenCalled();
});
