jest.mock('../config/database', () => ({ query: jest.fn(), transaction: jest.fn() }));
jest.mock('../models/user', () => ({ Manufacturer: { findOne: jest.fn(), findByPk: jest.fn() } }));
jest.mock('../middleware/upload', () => ({ uploadLocally: jest.fn() }));
jest.mock('../middleware/auth', () => ({
  authMiddleware: (req, res, next) => {
    if (!req.headers.authorization) return res.sendStatus(401);
    req.user = { id: 'user1', manufacturerId: 'seller1', role: req.headers.authorization === 'Bearer admin' ? 'admin' : 'manufacturer' };
    next();
  },
  manufacturerOnly: (req, res, next) => req.user.role === 'manufacturer' ? next() : res.sendStatus(403),
  adminOnly: (req, res, next) => req.user.role === 'admin' ? next() : res.sendStatus(403),
}));
const express = require('express');
const request = require('supertest');
const db = require('../config/database');
const { Manufacturer } = require('../models/user');
const { router, adminRouter } = require('./sellerDashboard');
const sellerApproval = require('../middleware/sellerApproval');
const app = express();
app.use(express.json());
app.use('/seller', router);
app.use('/admin', adminRouter);
app.post('/approval', require('../middleware/auth').authMiddleware, sellerApproval, (req, res) => res.sendStatus(200));
let seller;
beforeEach(() => {
  jest.clearAllMocks();
  seller = { id: 'seller1', companyName: 'Test Seller', approvalStatus: 'approved', update: jest.fn() };
  Manufacturer.findOne.mockResolvedValue(seller);
  Manufacturer.findByPk.mockResolvedValue(seller);
  db.query.mockResolvedValue([]);
  db.transaction.mockImplementation((fn) => fn({ LOCK: { UPDATE: 'UPDATE' } }));
});
const get = (path) => request(app).get(path).set('Authorization', 'Bearer seller');
test('seller and admin endpoints enforce roles', async () => {
  expect((await request(app).get('/seller/profile')).status).toBe(401);
  expect((await get('/admin/profile-requests')).status).toBe(403);
  expect((await request(app).get('/seller/profile').set('Authorization', 'Bearer admin')).status).toBe(403);
});
test.each(['pending', 'rejected'])('unapproved seller %s cannot manage listings', async (status) => {
  seller.approvalStatus = status;
  expect((await request(app).post('/approval').set('Authorization', 'Bearer seller')).status).toBe(403);
});
test('profile changes are staged without modifying current bank details', async () => {
  const response = await request(app).put('/seller/profile').set('Authorization', 'Bearer seller')
    .send({ bankAccountNumber: '12345678901' });
  expect(response.status).toBe(202);
  expect(seller.update).not.toHaveBeenCalled();
  expect(db.query.mock.calls[1][1].replacements.changes).toBe('{"bankAccountNumber":"12345678901"}');
});
test.each([{ approvalStatus: 'approved' }, { bankAccountNumber: '123' }, { gstNumber: 'invalid' }, { bankIfscCode: '' }])('invalid or protected profile changes are rejected %j', async (body) => {
  const response = await request(app).put('/seller/profile').set('Authorization', 'Bearer seller').send(body);
  expect(response.status).toBe(400);
  expect(db.transaction).not.toHaveBeenCalled();
});
test('pending profile request cannot be overwritten', async () => {
  db.query.mockResolvedValueOnce([{ status: 'pending' }]);
  expect((await request(app).put('/seller/profile').set('Authorization', 'Bearer seller').send({ companyName: 'Updated' })).status).toBe(409);
  expect(db.query).toHaveBeenCalledTimes(1);
});
test.each(['approved', 'rejected'])('admin %s review applies changes only on approval', async (status) => {
  db.query.mockResolvedValueOnce([{ status: 'pending', changes: { companyName: 'Updated' } }]);
  const response = await request(app).patch('/admin/profile-requests/seller1').set('Authorization', 'Bearer admin').send({ status, notes: 'Reviewed' });
  expect(response.status).toBe(200);
  expect(seller.update).toHaveBeenCalledTimes(status === 'approved' ? 1 : 0);
});
test('admin cannot review a request twice', async () => {
  db.query.mockResolvedValueOnce([{ status: 'approved' }]);
  expect((await request(app).patch('/admin/profile-requests/seller1').set('Authorization', 'Bearer admin').send({ status: 'approved' })).status).toBe(409);
  expect(seller.update).not.toHaveBeenCalled();
});
test('invoice access excludes other sellers before loading order information', async () => {
  expect((await get('/seller/invoices/other-order')).status).toBe(404);
  expect(db.query).toHaveBeenCalledTimes(1);
  expect(db.query.mock.calls[0][0]).toContain('manufacturer_id = :id');
  expect(db.query.mock.calls[0][1].replacements.id).toBe('seller1');
});
test('owned invoice downloads a PDF with seller items only', async () => {
  db.query.mockResolvedValueOnce([{ product_name: 'Owned product', quantity: 1, selling_price: 100, item_total: 100, manufacturer_amount: 80 }])
    .mockResolvedValueOnce([{ order_number: 'ORDER-1', created_at: '2026-01-01', payment_status: 'paid' }]);
  const response = await get('/seller/invoices/order1');
  expect(response.status).toBe(200);
  expect(response.headers['content-type']).toContain('application/pdf');
  expect(response.body.subarray(0, 4).toString()).toBe('%PDF');
});
test.each(['/seller/returns', '/seller/finances', '/seller/invoices'])('%s scopes queries to the current seller', async (path) => {
  expect((await get(path)).status).toBe(200);
  for (const [sql, options] of db.query.mock.calls) {
    expect(sql).toContain('manufacturer_id = :id');
    expect(options.replacements.id).toBe('seller1');
  }
});
test.each(['get', 'post'])('%s cannot read or reply to another seller ticket', async (method) => {
  const response = await request(app)[method](`/seller/tickets/other${method === 'post' ? '/reply' : ''}`).set('Authorization', 'Bearer seller').send({ message: 'Reply' });
  expect(response.status).toBe(404);
  expect(db.query).toHaveBeenCalledTimes(1);
  expect(db.query.mock.calls[0][0]).toContain('user_id = :user AND user_type = :type');
});
test('seller cannot set admin ticket status', async () => {
  expect((await request(app).post('/seller/tickets/t1/reply').set('Authorization', 'Bearer seller').send({ message: 'Reply', status: 'resolved' })).status).toBe(400);
});
test('ticket creation uses shared support tables with manufacturer ownership', async () => {
  expect((await request(app).post('/seller/tickets').set('Authorization', 'Bearer seller').send({ subject: 'Shipping help', description: 'Please assist' })).status).toBe(201);
  expect(db.query.mock.calls[0][1].replacements.user).toBe('user1');
  expect(db.query.mock.calls[0][0]).toContain("'manufacturer'");
});
test.each(['seller', 'admin'])('%s can reply to an accessible ticket with the appropriate author and status', async (actor) => {
  db.query.mockResolvedValueOnce([{ id: 'ticket1' }]);
  const response = await request(app).post(`/${actor === 'admin' ? 'admin' : 'seller'}/tickets/ticket1/reply`)
    .set('Authorization', `Bearer ${actor}`).send({ message: 'Reply', ...(actor === 'admin' && { status: 'resolved' }) });
  expect(response.status).toBe(200);
  expect(db.query.mock.calls[1][1].replacements.type).toBe(actor === 'admin' ? 'admin' : 'manufacturer');
  expect(db.query.mock.calls[2][1].replacements.status).toBe(actor === 'admin' ? 'resolved' : 'open');
});
test.each(['reseller', 'customer'])('admins can access %s tickets through marketplace support', async (type) => {
  db.query.mockResolvedValueOnce([{ id: 'ticket', user_type: type }]).mockResolvedValueOnce([]);
  const response = await request(app).get('/admin/tickets/ticket').set('Authorization', 'Bearer admin');
  expect(response.status).toBe(200);
  expect(response.body.data.ticket.user_type).toBe(type);
  expect(db.query.mock.calls[0][0]).toContain("user_type IN ('manufacturer', 'reseller', 'customer')");
});
