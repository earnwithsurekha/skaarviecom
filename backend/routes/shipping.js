const express = require('express');
const { QueryTypes } = require('sequelize');
const db = require('../config/database');
const shipping = require('../services/shipping');
const { authMiddleware, activeAccount } = require('../middleware/auth');
const adminRouter = express.Router();
const router = express.Router();
const handler = (fn) => async (req, res) => {
  try { await fn(req, res); }
  catch (error) { console.error('[Shipping API] Request failed:', error.code || error.name);
    res.status(error.statusCode || 503).json({ status: 'error', message: error.statusCode ? error.message : 'Carrier operation could not be confirmed. Reconcile before retrying.' }); }
};
adminRouter.get('/', handler(async (req, res) => {
  const exporting = req.query.export === 'csv';
  const rows = await db.query('SELECT * FROM fulfillment_shipments ORDER BY created_at DESC,id LIMIT ?',
    { replacements: [exporting ? 50001 : 500], type: QueryTypes.SELECT });
  if (exporting && rows.length > 50000) throw Object.assign(new Error('Shipping export exceeds 50,000 records. Ask the operator for a complete bounded export.'), { statusCode: 413 });
  if (exporting) return res.type('text/csv').set('Content-Disposition', 'attachment; filename="shipping-reconciliation.csv"')
    .send('\uFEFF' + require('../services/adminReports').csv(rows, ['id','order_id','manufacturer_id','kind','status','awb','courier_name','quoted_cost','actual_cost','cost_reference','cod_expected','cod_remitted','cod_reference']));
  res.json({ status: 'success', data: rows });
}));
adminRouter.post('/', handler(async (req, res) => res.json({ status: 'success', data: await shipping.create(req.body.orderId, req.body.sellerId, req.body.kind, req.body, req.user.id) })));
adminRouter.post('/:id/bind', handler(async (req, res) => { await shipping.bind(req.params.id, req.body.providerOrderId); res.json({ status: 'success' }); }));
adminRouter.post('/:id/pickup', handler(async (req, res) => { await shipping.dispatch(req.params.id); res.json({ status: 'success' }); }));
adminRouter.post('/:id/refresh', handler(async (req, res) => { await shipping.refresh(req.params.id); res.json({ status: 'success' }); }));
adminRouter.post('/:id/cancel', handler(async (req, res) => { await shipping.cancel(req.params.id); res.json({ status: 'success', message: 'Carrier cancellation verified; use the separate order cancellation workflow.' }); }));
adminRouter.post('/:id/financial-record', handler(async (req, res) => {
  if (!req.adminAccess?.superAdmin && req.adminAccess?.role !== 'Finance') return res.status(403).json({ status: 'error', message: 'Finance access required.' });
  const { amount, reference, type } = req.body;
  if (!['cost', 'cod'].includes(type) || typeof reference !== 'string' || !reference.trim() || reference.length > 200 || !/^\d+(\.\d{1,2})?$/.test(String(amount)))
    return res.status(400).json({ status: 'error', message: 'Enter a verified amount and invoice/remittance reference.' });
  const [row] = await db.query('SELECT * FROM fulfillment_shipments WHERE id=?', { replacements: [req.params.id], type: QueryTypes.SELECT });
  if (!row || Number(amount) > 9999999999 || type === 'cod' && (row.status !== 'DELIVERED' || Number(row.cod_expected) <= 0))
    return res.status(409).json({ status: 'error', message: 'No eligible delivered COD shipment exists.' });
  await db.query(type === 'cost' ? 'UPDATE fulfillment_shipments SET actual_cost=?,cost_reference=? WHERE id=?' : 'UPDATE fulfillment_shipments SET cod_remitted=?,cod_reference=? WHERE id=?',
    { replacements: [Number(amount), reference.trim(), row.id] });
  res.json({ status: 'success', message: 'Verified financial record saved. Order payment confirmation remains a separate Finance action.' });
}));
router.get('/orders/:id', authMiddleware, activeAccount, handler(async (req, res) => {
  const [owner] = await db.query(`SELECT o.id FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.id=? AND c.user_id=?`,
    { replacements: [req.params.id, req.user.id || req.user.userId], type: QueryTypes.SELECT });
  if (!owner) return res.status(404).json({ status: 'error', message: 'Order not found.' });
  const rows = await db.query('SELECT id,kind,status,awb,courier_name,eta,tracking_events FROM fulfillment_shipments WHERE order_id=? ORDER BY created_at',
    { replacements: [owner.id], type: QueryTypes.SELECT });
  res.set('Cache-Control', 'private, no-store').json({ status: 'success', data: rows });
}));
module.exports = { adminRouter, router };
