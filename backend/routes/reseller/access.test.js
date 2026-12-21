jest.mock('../../config/database', () => ({ query: jest.fn(), transaction: jest.fn(), QueryTypes: { SELECT: 'SELECT' } }));
jest.mock('../../models', () => ({ sequelize: require('../../config/database') }));
jest.mock('../../config/aws', () => ({ s3: {}, bucket: 'test' }));
jest.mock('../../middleware/upload', () => ({ validateImageQuality: (req, res, next) => next() }));
jest.mock('../../middleware/auth', () => ({
  authMiddleware: (req, res, next) => {
    if (!req.headers.authorization) return res.status(401).json({ status: 'error' });
    const role = req.headers.authorization.split(' ')[1];
    req.user = { id: 'user1', role, resellerId: 'untrusted-other-reseller' };
    next();
  },
}));
const express = require('express');
const request = require('supertest');
const db = require('../../config/database');
const { authMiddleware } = require('../../middleware/auth');
const app = express();
app.use(express.json());
app.use('/reseller', authMiddleware, require('./index'));
app.use('/track', require('../track'));
const productId = '11111111-1111-4111-8111-111111111111';
const authorize = () => db.query.mockResolvedValueOnce([{ id: 'own-reseller', reseller_code: 'OWN-CODE' }]);
beforeEach(() => {
  jest.resetAllMocks();
  db.query.mockResolvedValue([]);
});
const get = (path, role = 'reseller') => request(app).get(path).set('Authorization', `Bearer ${role}`);

test.each(['/products', '/earnings/summary', '/wallet/balance', '/withdrawals', '/profile', '/support/tickets'])(
  '%s denies unauthenticated users and non-reseller accounts before exposing data', async (path) => {
    expect((await request(app).get(`/reseller${path}`)).status).toBe(401);
    expect((await get(`/reseller${path}`, 'manufacturer')).status).toBe(403);
    expect(db.query).not.toHaveBeenCalled();
    expect((await get(`/reseller${path}`, 'customer')).status).toBe(403);
    expect(db.query).toHaveBeenCalledTimes(1);
    expect(db.query.mock.calls[0][0]).toContain('u.is_active = 1');
  },
);
test.each(['customer', 'reseller'])('%s uses verified account ownership rather than the claimed reseller ID', async (role) => {
  authorize();
  db.query.mockResolvedValueOnce([{ period_earnings: 25, lifetime_earnings: 100 }]);
  const response = await get('/reseller/earnings/summary', role);
  expect(response.status).toBe(200);
  expect(response.body.data.period_earnings).toBe(25);
  expect(db.query.mock.calls[1][1].replacements.resellerId).toBe('own-reseller');
  expect(response.headers['cache-control']).toBe('private, no-store');
});
test('payout history is scoped to the current user and canonical reseller', async () => {
  authorize();
  db.query.mockResolvedValueOnce([{ id: 'own-reseller' }]).mockResolvedValueOnce([{ total: 0 }]).mockResolvedValueOnce([]);
  expect((await get('/reseller/withdrawals?resellerId=other')).status).toBe(200);
  expect(db.query.mock.calls[1][1].replacements).toEqual(['user1']);
  expect(db.query.mock.calls[2][1].replacements).toEqual(['own-reseller']);
});
test('KYC writes map the existing Aadhaar column and use the owner user ID', async () => {
  authorize();
  const response = await request(app).put('/reseller/profile/kyc').set('Authorization', 'Bearer reseller')
    .send({ pan_number: 'ABCDE1234F', resellerId: 'other' });
  expect(response.status).toBe(200);
  const [sql, options] = db.query.mock.calls[1];
  expect(sql).toContain('SET aadhar_number');
  expect(sql).toContain('WHERE user_id = :resellerId');
  expect(options.replacements.resellerId).toBe('user1');
  expect(options.replacements.hasAadhaar).toBe(false);
  expect(options.replacements.hasPan).toBe(true);
});
test.each([{ aadhaar_number: '123' }, { pan_number: 'invalid' }])('KYC rejects invalid details without writing %j', async (body) => {
  authorize();
  expect((await request(app).put('/reseller/profile/kyc').set('Authorization', 'Bearer reseller').send(body)).status).toBe(400);
  expect(db.query).toHaveBeenCalledTimes(1);
});
test('profile includes existing private KYC fields', async () => {
  authorize(); db.query.mockResolvedValueOnce([{ id: 'user1' }]);
  expect((await get('/reseller/profile')).status).toBe(200);
  expect(db.query.mock.calls[1][0]).toContain('r.aadhar_number as aadhaar_number');
  expect(db.query.mock.calls[1][0]).toContain('r.pan_number');
});
test('invalid bank details are rejected before updating', async () => {
  authorize();
  expect((await request(app).put('/reseller/profile/bank').set('Authorization', 'Bearer reseller')
    .send({ bank_account_number: 'invalid', bank_ifsc: 'invalid', bank_account_holder: 'Test' })).status).toBe(400);
  expect(db.query).toHaveBeenCalledTimes(1);
});
test('sharing links use the owner code, an approved product and a working ID fallback', async () => {
  authorize();
  db.query.mockResolvedValueOnce([{ reseller_code: 'OWN CODE' }]).mockResolvedValueOnce([{ id: productId, name: 'Test Product', slug: null }]);
  const response = await request(app).post('/reseller/referrals/generate-link').set('Authorization', 'Bearer reseller')
    .send({ productId, resellerCode: 'OTHER' });
  expect(response.status).toBe(200);
  expect(response.body.data.referralPath).toBe(`/p/${productId}?ref=OWN%20CODE`);
  expect(db.query.mock.calls[1][1].replacements.userId).toBe('user1');
  expect(db.query.mock.calls[2][0]).toContain("status = 'approved'");
});
test('missing or unavailable sharing products are rejected explicitly', async () => {
  authorize();
  expect((await request(app).post('/reseller/referrals/generate-link').set('Authorization', 'Bearer reseller').send({})).status).toBe(400);
  authorize(); db.query.mockResolvedValueOnce([{ reseller_code: 'OWN' }]).mockResolvedValueOnce([]);
  expect((await request(app).post('/reseller/referrals/generate-link').set('Authorization', 'Bearer reseller').send({ productId })).status).toBe(404);
});
test('another reseller order cannot be loaded', async () => {
  authorize();
  expect((await get('/reseller/orders/other-order')).status).toBe(404);
  expect(db.query).toHaveBeenCalledTimes(2);
  expect(db.query.mock.calls[1][0]).toContain('o.reseller_id = :resellerId');
  expect(db.query.mock.calls[1][1].replacements.resellerId).toBe('own-reseller');
});
test('owned order details read recorded address and prices without legacy tables', async () => {
  authorize();
  db.query.mockResolvedValueOnce([{ id: 'order1', shipping_address: '{"city":"Demo"}', total_amount: 100, shipping_fee: 10 }])
    .mockResolvedValueOnce([{ id: 'item1', selling_price: 100, item_total: 100, reseller_commission: 10 }]).mockResolvedValueOnce([]);
  const response = await get('/reseller/orders/order1');
  expect(response.status).toBe(200);
  expect(response.body.data.order.shipping_address.city).toBe('Demo');
  expect(response.body.data.items[0].unit_price).toBe(100);
  expect(db.query.mock.calls[1][0]).not.toContain('JOIN addresses');
});
test.each(['get', 'post'])('%s cannot access another reseller support ticket', async (method) => {
  authorize();
  const response = await request(app)[method](`/reseller/support/tickets/other${method === 'post' ? '/reply' : ''}`)
    .set('Authorization', 'Bearer reseller').send({ message: 'Reply' });
  expect(response.status).toBe(404);
  expect(db.query).toHaveBeenCalledTimes(2);
  expect(db.query.mock.calls[1][1].replacements.resellerId).toBe('user1');
});
test('support conversations load replies without nonexistent admin tables', async () => {
  authorize(); db.query.mockResolvedValueOnce([{ id: 'ticket1' }]).mockResolvedValueOnce([]);
  expect((await get('/reseller/support/tickets/ticket1')).status).toBe(200);
  expect(db.query.mock.calls[2][0]).not.toContain('JOIN admins');
});
test('referral lists do not select peer earnings', async () => {
  authorize();
  db.query.mockResolvedValueOnce([{ id: 'own-reseller' }]).mockResolvedValueOnce([{ total_referrals: 1, active_referrals: 1, pending_referrals: 0 }])
    .mockResolvedValueOnce([{ id: 'peer1', total_orders: 2 }]).mockResolvedValueOnce([{ total: 1 }]);
  const response = await get('/reseller/referrals');
  expect(response.status).toBe(200);
  expect(response.body.data.referrals[0]).not.toHaveProperty('total_earnings');
  expect(db.query.mock.calls[3][0]).not.toContain('total_earnings');
});
test('leaderboard and podium redact peer finances while preserving own recorded values', async () => {
  authorize(); db.query.mockResolvedValueOnce([{ id: 'own-reseller' }]).mockResolvedValueOnce([
    { id: 'peer1', total_earnings: 999, total_sales: 2000, avg_commission_per_order: 50 },
    { id: 'own-reseller', total_earnings: 100, total_sales: 500, avg_commission_per_order: 10 },
  ]);
  const response = await get('/reseller/leaderboard');
  expect(response.status).toBe(200);
  expect(response.body.data.leaderboard[0].total_earnings).toBeNull();
  expect(response.body.data.top_three[0].total_sales).toBeNull();
  expect(response.body.data.leaderboard[0].avg_commission_per_order).toBeNull();
  expect(response.body.data.current_user_position.total_earnings).toBe(100);
});
test('product sales analytics aggregate only owned order items', async () => {
  authorize(); db.query.mockResolvedValueOnce([{ id: 'own-reseller' }]).mockResolvedValueOnce([{ total_clicks: 0 }])
    .mockResolvedValueOnce([{ total_orders: 0 }]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
  expect((await get('/reseller/analytics/performance')).status).toBe(200);
  expect(db.query.mock.calls[4][0]).toContain('SUM(CASE WHEN o.id IS NOT NULL THEN oi.reseller_commission ELSE 0 END)');
});
test('click statistics are private to their owner or admin', async () => {
  expect((await request(app).get('/track/click-stats/CODE')).status).toBe(401);
  expect((await get('/track/click-stats/OTHER')).status).toBe(404);
  expect(db.query.mock.calls[0][0]).toContain('AND r.user_id = :userId');
  db.query.mockResolvedValueOnce([{ id: 'own-reseller' }]).mockResolvedValueOnce([{ total_clicks: 3 }]).mockResolvedValueOnce([]);
  expect((await get('/track/click-stats/OWN')).status).toBe(200);
  db.query.mockResolvedValueOnce([{ id: 'peer1' }]).mockResolvedValueOnce([{ total_clicks: 3 }]).mockResolvedValueOnce([]);
  expect((await get('/track/click-stats/OTHER', 'admin')).status).toBe(200);
  expect(db.query.mock.calls[4][0]).not.toContain('AND r.user_id = :userId');
});
