jest.mock('../../config/database', () => ({ query: jest.fn(), transaction: jest.fn() }));
jest.mock('../../models/notification', () => ({ create: jest.fn(), destroy: jest.fn() }));
jest.mock('../../utils/jwt', () => ({ verifyToken: jest.fn((role) => ({ id: 'actor', role })) }));
jest.mock('../../services/adminMfa', () => ({ verifySession: jest.fn() }));
const express = require('express');
const request = require('supertest');
const db = require('../../config/database');
const Notification = require('../../models/notification');
const { authMiddleware } = require('../../middleware/auth');
const app = express();
app.use(express.json());
app.get('/active-account', authMiddleware, require('../../middleware/auth').activeAccount, (req, res) => res.sendStatus(200));
app.get('/active-seller', authMiddleware, require('../../middleware/auth').manufacturerOnly, (req, res) => res.sendStatus(200));
app.use('/api/admin', authMiddleware, require('../../middleware/adminAccess'), require('./workspace'));
app.use('/api/admin/reports', require('./reports'));
beforeEach(() => {
  jest.resetAllMocks();
  require('../../utils/jwt').verifyToken.mockImplementation((role) => ({ id: 'actor', role }));
  db.query.mockResolvedValue([]);
  db.transaction.mockImplementation((fn) => fn({}));
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());
const authorize = (role = 'admin', staffRole = 'Finance') => {
  db.query.mockResolvedValueOnce([{ id: 'actor', role }]);
  if (role === 'staff') db.query.mockResolvedValueOnce([{ staff_role: staffRole }]);
};
const get = (path, role = 'admin') => request(app).get(`/api/admin${path}`).set('Authorization', `Bearer ${role}`);
test('unauthenticated, inactive and role-mismatched accounts cannot read admin data', async () => {
  expect((await request(app).get('/api/admin/customers')).status).toBe(401);
  expect((await get('/customers')).status).toBe(403);
  authorize('staff');
  expect((await get('/customers')).status).toBe(403);
});
test.each(['/staff','/settings','/activity','/coupons','/products/p1/pricing'])('limited staff cannot access %s', async (path) => {
  authorize('staff', 'Catalogue');
  const response = await (path.includes('pricing') ? request(app).put(`/api/admin${path}`).set('Authorization', 'Bearer staff') : get(path, 'staff'));
  expect(response.status).toBe(403);
});
test('assigned Finance staff can read array-shaped financial reports', async () => {
  authorize('staff'); db.query.mockResolvedValueOnce([{ period: '2026-01-01', totalRevenue: '123.00' }]);
  const response = await get('/reports/revenue?startDate=2026-01-01&endDate=2026-01-31', 'staff');
  expect(response.status).toBe(200);
  expect(response.body.data).toEqual([{ period: '2026-01-01', totalRevenue: '123.00' }]);
  expect(response.headers['cache-control']).toBe('private, no-store');
});
test('staff role changes are observed on the next request and Support cannot suspend customers', async () => {
  authorize('staff', 'Support');
  expect((await request(app).patch('/api/admin/customers/c1').set('Authorization','Bearer staff').send({ is_active: false })).status).toBe(403);
  authorize('staff', 'Catalogue');
  expect((await get('/customers', 'staff')).status).toBe(403);
});
test('customer listing returns real rows and pagination', async () => {
  authorize(); db.query.mockResolvedValueOnce([{ id: 'c1', full_name: 'Customer' }]).mockResolvedValueOnce([{ total: 1 }]);
  const response = await get('/customers?search=Customer');
  expect(response.status).toBe(200);
  expect(response.body.data.customers).toHaveLength(1);
  expect(response.body.data.pagination.total).toBe(1);
});
test('customer access update is audited without recording submitted credentials', async () => {
  authorize(); db.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ user_id: 'customer-user' }]);
  const response = await request(app).patch('/api/admin/customers/c1').set('Authorization','Bearer admin').send({ is_active: false, password: 'never-log-me' });
  expect(response.status).toBe(200);
  const audit = db.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO admin_activity_logs'));
  expect(audit[1].replacements).toMatchObject({ id: 'actor', role: 'Administrator', method: 'PATCH', path: '/api/admin/customers/c1' });
  expect(JSON.stringify(audit)).not.toContain('never-log-me');
  expect(db.query.mock.calls.some(([sql, options]) => sql.includes('UPDATE users') && options.replacements.id === 'customer-user' && options.replacements.active === false)).toBe(true);
});
test('audit storage failure fails closed before changing an account', async () => {
  authorize(); db.query.mockRejectedValueOnce(new Error('audit unavailable'));
  expect((await request(app).patch('/api/admin/customers/c1').set('Authorization','Bearer admin').send({ is_active: false })).status).toBe(503);
  expect(db.query).toHaveBeenCalledTimes(2);
});
test.each([['/active-account','customer'], ['/active-seller','manufacturer']])('disabled accounts cannot access %s', async (path, role) => {
  expect((await request(app).get(path).set('Authorization', `Bearer ${role}`)).status).toBe(403);
  db.query.mockResolvedValueOnce([{ id: 'actor' }]);
  expect((await request(app).get(path).set('Authorization', `Bearer ${role}`)).status).toBe(200);
});
test('customer profile updates accept only validated profile fields', async () => {
  authorize(); db.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ user_id: 'customer-user' }]);
  const response = await request(app).patch('/api/admin/customers/c1').set('Authorization','Bearer admin')
    .send({ full_name: 'Updated Customer', city: 'Hyderabad', role: 'admin' });
  expect(response.status).toBe(200);
  const update = db.query.mock.calls.find(([sql]) => sql.includes('UPDATE customers'));
  expect(update[1].replacements).toEqual({ id: 'c1', full_name: 'Updated Customer', city: 'Hyderabad' });
  expect(db.query.mock.calls.some(([sql]) => sql.includes('UPDATE users'))).toBe(false);
});
test.each([{ discount_type: 'percentage', discount_value: 101 }, { discount_type: 'fixed', discount_value: -1 }])('invalid coupon funding is rejected %j', async (invalid) => {
  authorize();
  const response = await request(app).post('/api/admin/coupons').set('Authorization','Bearer admin')
    .send({ code: 'SALE', minimum_spend: 0, is_active: true, ...invalid });
  expect(response.status).toBe(400);
  expect(db.query.mock.calls.some(([sql]) => sql.includes('INSERT INTO admin_coupons'))).toBe(false);
});
test('staff creation hashes passwords and never promotes an existing account', async () => {
  authorize();
  const response = await request(app).post('/api/admin/staff').set('Authorization','Bearer admin')
    .send({ email: 'staff@example.test', mobile: '9000000001', full_name: 'Staff', password: 'temporary-test-password', staff_role: 'Catalogue' });
  expect(response.status).toBe(201);
  const insert = db.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO users'));
  expect(insert[0]).toContain("'staff'");
  expect(insert[1].replacements.password).not.toBe('temporary-test-password');
  expect(await require('bcryptjs').compare('temporary-test-password', insert[1].replacements.password)).toBe(true);
});
test('notification errors are explicit and recipients must be active', async () => {
  authorize(); db.query.mockResolvedValueOnce([]);
  const response = await request(app).post('/api/admin/notifications').set('Authorization','Bearer admin')
    .send({ email: 'missing@example.test', title: 'Update', message: 'Details', priority: 'normal' });
  expect(response.status).toBe(404);
  expect(Notification.create).not.toHaveBeenCalled();
});
test.each(['startDate=2026-02-30', 'startDate=2026-03-01&endDate=2026-02-01','period=invalid','limit=-1'])
  ('reports reject invalid filters %s', async (query) => {
    authorize(); expect((await get(`/reports/revenue?${query}`)).status).toBe(400);
    expect(db.query).toHaveBeenCalledTimes(1);
  });
test('export escapes CSV and formula cells and returns the complete dataset', async () => {
  authorize(); db.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'p1', name: '=SUM(1,2)\n"quoted"', totalRevenue: 100 }]);
  const response = await get('/reports/export?report=sales');
  expect(response.status).toBe(200);
  expect(response.headers['content-type']).toContain('text/csv');
  expect(response.text).toContain(`"'=SUM(1,2)\n""quoted"""`);
  expect(response.text).toContain('"100"');
});
test('oversized exports fail explicitly instead of silently truncating', async () => {
  authorize(); db.query.mockResolvedValueOnce([]).mockResolvedValueOnce(Array.from({ length: 10000 }, () => ({ period: 'date' })));
  expect((await get('/reports/export?report=revenue')).status).toBe(422);
});
