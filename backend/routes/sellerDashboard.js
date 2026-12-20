const express = require('express');
const multer = require('multer');
const { randomUUID } = require('node:crypto');
const { QueryTypes } = require('sequelize');
const sequelize = require('../config/database');
const { authMiddleware, manufacturerOnly, adminOnly } = require('../middleware/auth');
const { Manufacturer } = require('../models/user');
const { uploadLocally } = require('../middleware/upload');
const { fields, documents, validateProfile } = require('../services/sellerProfile');
const { createSellerInvoice } = require('../services/sellerInvoice');
const router = express.Router();
const adminRouter = express.Router();
const select = (sql, replacements, transaction) => sequelize.query(sql, { replacements, transaction, type: QueryTypes.SELECT });
const fail = (res, error, message) => {
  console.error(message, error);
  return res.status(500).json({ status: 'error', message });
};
const bad = (res, message, status = 400) => res.status(status).json({ status: 'error', message });
router.use(authMiddleware, manufacturerOnly, async (req, res, next) => {
  try {
    const manufacturer = await Manufacturer.findOne({ where: { userId: req.user.id || req.user.userId } });
    if (!manufacturer) return bad(res, 'Seller profile not found', 403);
    req.manufacturer = manufacturer;
    req.sellerId = manufacturer.id;
    req.actorId = req.user.id || req.user.userId;
    next();
  } catch (error) { return fail(res, error, 'Unable to verify seller'); }
});
adminRouter.use(authMiddleware, adminOnly);

router.get('/profile', async (req, res) => {
  try {
    const [review] = await select('SELECT * FROM seller_profile_requests WHERE manufacturer_id = :id', { id: req.sellerId });
    return res.json({ status: 'success', data: { manufacturer: req.manufacturer, review: review || null } });
  } catch (error) { return fail(res, error, 'Unable to load seller profile'); }
});

const upload = multer({
  storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 4 },
  fileFilter: (req, file, cb) => {
    const types = file.fieldname === 'companyLogo' ? ['image/jpeg', 'image/png'] : ['image/jpeg', 'image/png', 'application/pdf'];
    cb(types.includes(file.mimetype) ? null : new Error('Documents must be JPEG, PNG or PDF; logos must be JPEG or PNG'), types.includes(file.mimetype));
  },
}).fields(Object.keys(documents).map((name) => ({ name, maxCount: 1 })));
const parseUpload = (req, res, next) => upload(req, res, (error) => error ? bad(res, error.message) : next());

router.put('/profile', parseUpload, async (req, res) => {
  let changes;
  try { changes = validateProfile(req.body); } catch (error) { return bad(res, error.message); }
  if (!Object.keys(changes).length && !Object.keys(req.files || {}).length) return bad(res, 'Provide profile changes');
  try {
    const result = await sequelize.transaction(async (transaction) => {
      // Serialize submissions against admin review, including the first request.
      await Manufacturer.findByPk(req.sellerId, { transaction, lock: transaction.LOCK.UPDATE });
      const [current] = await select('SELECT status FROM seller_profile_requests WHERE manufacturer_id = :id FOR UPDATE', { id: req.sellerId }, transaction);
      if (current?.status === 'pending') return false;
      for (const [field, target] of Object.entries(documents)) {
        const file = req.files?.[field]?.[0];
        if (file) changes[target] = await uploadLocally(file, req.actorId, 'seller', 'documents');
      }
      await sequelize.query(`INSERT INTO seller_profile_requests (manufacturer_id, changes, status)
        VALUES (:id, :changes, 'pending') ON DUPLICATE KEY UPDATE changes = :changes, status = 'pending',
        admin_notes = NULL, reviewed_by = NULL, updated_at = NOW()`,
      { replacements: { id: req.sellerId, changes: JSON.stringify(changes) }, transaction });
      return true;
    });
    if (!result) return bad(res, 'A profile update is already awaiting admin approval', 409);
    return res.status(202).json({ status: 'success', message: 'Changes submitted for admin approval; current details remain active' });
  } catch (error) { return fail(res, error, 'Unable to submit profile changes'); }
});

adminRouter.get('/profile-requests', async (req, res) => {
  try {
    const requests = await select(`SELECT r.*, m.company_name, m.approval_status FROM seller_profile_requests r
      JOIN manufacturers m ON m.id = r.manufacturer_id ORDER BY r.updated_at DESC`, {});
    return res.json({ status: 'success', data: { requests } });
  } catch (error) { return fail(res, error, 'Unable to load profile requests'); }
});
adminRouter.patch('/profile-requests/:id', async (req, res) => {
  const { status, notes = '' } = req.body;
  if (!['approved', 'rejected'].includes(status) || typeof notes !== 'string' || notes.length > 1000)
    return bad(res, 'Choose approved or rejected and notes up to 1000 characters');
  try {
    const result = await sequelize.transaction(async (transaction) => {
      const manufacturer = await Manufacturer.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!manufacturer) return 404;
      const [review] = await select('SELECT * FROM seller_profile_requests WHERE manufacturer_id = :id FOR UPDATE', { id: manufacturer.id }, transaction);
      if (!review) return 404;
      if (review.status !== 'pending') return 409;
      if (status === 'approved') {
        const changes = typeof review.changes === 'string' ? JSON.parse(review.changes) : review.changes;
        if (Object.keys(changes).some((key) => !fields.includes(key) && !Object.values(documents).includes(key))) throw new Error('Invalid stored profile changes');
        await manufacturer.update(changes, { transaction });
      }
      await sequelize.query(`UPDATE seller_profile_requests SET status = :status, admin_notes = :notes,
        reviewed_by = :actor, updated_at = NOW() WHERE manufacturer_id = :id`,
      { replacements: { id: manufacturer.id, status, notes, actor: req.user.id || req.user.userId }, transaction });
      return 200;
    });
    if (result !== 200) return bad(res, result === 404 ? 'Request not found' : 'Request already reviewed', result);
    return res.json({ status: 'success', message: `Profile request ${status}` });
  } catch (error) { return fail(res, error, 'Unable to review profile request'); }
});

router.get('/returns', async (req, res) => {
  try {
    const returns = await select(`SELECT o.id, o.order_number, o.order_status, o.return_status, o.return_reason,
      r.status AS replacement_status, r.reason AS replacement_reason, r.admin_notes,
      oi.product_name, oi.quantity FROM order_items oi JOIN orders o ON o.id = oi.order_id
      LEFT JOIN customer_replacements r ON r.order_id = o.id
      WHERE oi.manufacturer_id = :id AND (o.return_status IS NOT NULL OR r.id IS NOT NULL)
      ORDER BY o.created_at DESC, oi.id`, { id: req.sellerId });
    return res.json({ status: 'success', data: { returns } });
  } catch (error) { return fail(res, error, 'Unable to load returns'); }
});
router.get('/finances', async (req, res) => {
  try {
    const products = await select(`SELECT id, name, cost_price, selling_price, skaarvi_margin, reseller_margin
      FROM products WHERE manufacturer_id = :id ORDER BY name, id`, { id: req.sellerId });
    const payments = await select(`SELECT id, settlement_id, settlement_date, gross_revenue, platform_fee_total,
      net_payable, status, payment_method, payment_reference, payment_date
      FROM manufacturer_settlements WHERE manufacturer_id = :id ORDER BY settlement_date DESC, id`, { id: req.sellerId });
    return res.json({ status: 'success', data: { products, payments } });
  } catch (error) { return fail(res, error, 'Unable to load commission and payment history'); }
});
router.get('/invoices', async (req, res) => {
  try {
    const invoices = await select(`SELECT o.id, o.order_number, o.created_at, o.payment_status,
      SUM(oi.item_total) AS seller_items_total FROM orders o JOIN order_items oi ON oi.order_id = o.id
      WHERE oi.manufacturer_id = :id GROUP BY o.id, o.order_number, o.created_at, o.payment_status ORDER BY o.created_at DESC, o.id`, { id: req.sellerId });
    return res.json({ status: 'success', data: { invoices } });
  } catch (error) { return fail(res, error, 'Unable to load invoices'); }
});
router.get('/invoices/:id', async (req, res) => {
  try {
    const items = await select(`SELECT product_name, quantity, selling_price, item_total, manufacturer_amount,
      selected_size, selected_color FROM order_items WHERE order_id = :orderId AND manufacturer_id = :id`,
    { orderId: req.params.id, id: req.sellerId });
    if (!items.length) return bad(res, 'Invoice not found', 404);
    const [order] = await select('SELECT order_number, created_at, payment_status FROM orders WHERE id = :id', { id: req.params.id });
    if (!order) return bad(res, 'Invoice not found', 404);
    const pdf = await createSellerInvoice(order, items, req.manufacturer);
    res.set('Content-Type', 'application/pdf');
    res.set('Content-Disposition', 'attachment; filename="seller-order-invoice.pdf"');
    return res.send(pdf);
  } catch (error) { return fail(res, error, 'Unable to generate seller invoice'); }
});

const ticketOwner = (req) => ({ user: req.actorId, type: 'manufacturer', id: req.params.id });
router.get('/tickets', async (req, res) => {
  try {
    const tickets = await select(`SELECT * FROM support_tickets WHERE user_id = :user AND user_type = 'manufacturer'
      ORDER BY updated_at DESC, id`, { user: req.actorId });
    return res.json({ status: 'success', data: { tickets } });
  } catch (error) { return fail(res, error, 'Unable to load tickets'); }
});
router.post('/tickets', async (req, res) => {
  const { subject, description, category = 'general', priority = 'medium' } = req.body;
  if (typeof subject !== 'string' || !subject.trim() || subject.length > 255 ||
      typeof description !== 'string' || !description.trim() || description.length > 10000 ||
      !['general', 'technical', 'billing', 'products', 'account', 'other'].includes(category) ||
      !['low', 'medium', 'high', 'urgent'].includes(priority)) return bad(res, 'Invalid ticket details');
  try {
    const id = randomUUID();
    await sequelize.query(`INSERT INTO support_tickets
      (id, ticket_number, user_id, user_type, subject, category, priority, status, description)
      VALUES (:id, :number, :user, 'manufacturer', :subject, :category, :priority, 'open', :description)`,
    { replacements: { id, number: `TKT-${id}`, user: req.actorId, subject: subject.trim(), description: description.trim(), category, priority } });
    return res.status(201).json({ status: 'success', message: 'Support ticket created', data: { id } });
  } catch (error) { return fail(res, error, 'Unable to create ticket'); }
});
adminRouter.get('/tickets', async (req, res) => {
  try {
    const tickets = await select(`SELECT t.*, COALESCE(m.company_name, r.full_name, c.full_name) AS company_name FROM support_tickets t
      LEFT JOIN manufacturers m ON m.user_id COLLATE utf8mb4_unicode_ci = t.user_id COLLATE utf8mb4_unicode_ci AND t.user_type = 'manufacturer'
      LEFT JOIN resellers r ON r.user_id COLLATE utf8mb4_unicode_ci = t.user_id COLLATE utf8mb4_unicode_ci AND t.user_type = 'reseller'
      LEFT JOIN customers c ON c.user_id COLLATE utf8mb4_unicode_ci = t.user_id COLLATE utf8mb4_unicode_ci AND t.user_type = 'customer'
      WHERE t.user_type IN ('manufacturer', 'reseller', 'customer') ORDER BY t.updated_at DESC, t.id`, {});
    return res.json({ status: 'success', data: { tickets } });
  } catch (error) { return fail(res, error, 'Unable to load seller tickets'); }
});
function ticketRoutes(target, admin) {
  const condition = admin ? "user_type IN ('manufacturer', 'reseller', 'customer')" : "user_id = :user AND user_type = :type";
  target.get('/tickets/:id', async (req, res) => {
    try {
      const [ticket] = await select(`SELECT * FROM support_tickets WHERE id = :id AND ${condition}`, ticketOwner(req));
      if (!ticket) return bad(res, 'Ticket not found', 404);
      const replies = await select(`SELECT message, replied_by_type, created_at FROM support_ticket_replies
        WHERE ticket_id = :id ORDER BY created_at, id`, { id: req.params.id });
      return res.json({ status: 'success', data: { ticket, replies } });
    } catch (error) { return fail(res, error, 'Unable to load ticket'); }
  });
  target.post('/tickets/:id/reply', async (req, res) => {
    const { message, status } = req.body;
    if (typeof message !== 'string' || !message.trim() || message.length > 10000 ||
        (status !== undefined && (!admin || !['open', 'in_progress', 'resolved', 'closed'].includes(status))))
      return bad(res, 'Invalid reply or status');
    try {
      const found = await sequelize.transaction(async (transaction) => {
        const [ticket] = await select(`SELECT id FROM support_tickets WHERE id = :id AND ${condition} FOR UPDATE`, ticketOwner(req), transaction);
        if (!ticket) return false;
        await sequelize.query(`INSERT INTO support_ticket_replies (id, ticket_id, message, replied_by_id, replied_by_type)
          VALUES (:id, :ticket, :message, :actor, :type)`, {
          replacements: { id: randomUUID(), ticket: ticket.id, message: message.trim(), actor: req.actorId || req.user.id || req.user.userId, type: admin ? 'admin' : 'manufacturer' }, transaction,
        });
        await sequelize.query('UPDATE support_tickets SET status = :status, updated_at = NOW() WHERE id = :id',
          { replacements: { id: ticket.id, status: admin ? (status || 'in_progress') : 'open' }, transaction });
        return true;
      });
      if (!found) return bad(res, 'Ticket not found', 404);
      return res.json({ status: 'success', message: 'Reply sent' });
    } catch (error) { return fail(res, error, 'Unable to reply to ticket'); }
  });
}
ticketRoutes(router, false);
ticketRoutes(adminRouter, true);
module.exports = { router, adminRouter };
