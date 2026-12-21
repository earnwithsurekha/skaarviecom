const express = require('express');
const { QueryTypes } = require('sequelize');
const db = require('../../config/database');
const payments = require('../../services/cashfreePayments');
const {
  PaymentError,
  publicConfiguration,
} = require('../../services/cashfreeClient');
const { handler } = require('../payments');
const { csv } = require('../../services/adminReports');
const { createInvoices } = require('../../services/gstService');
const router = express.Router();
router.get(
  '/',
  handler(async (req, res) => {
    const limit =
      req.query.export === 'csv'
        ? 10000
        : req.query.limit === undefined
          ? 20
          : Number(req.query.limit);
    const offset =
      req.query.offset === undefined ? 0 : Number(req.query.offset);
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 10000 ||
      !Number.isInteger(offset) ||
      offset < 0
    )
      throw new PaymentError('Invalid payment pagination', 400);
    const rows = await db.query(
      `SELECT o.id,o.order_number,o.payment_method,o.payment_status,o.order_status,o.final_amount,
    g.gateway_status,g.reconciliation_status,g.error_code,g.remote_amount,g.checked_at,
    r.refund_id,r.status AS refund_status,r.amount AS refund_amount,r.arn
    FROM orders o LEFT JOIN cashfree_orders g ON g.order_id=o.id LEFT JOIN cashfree_refunds r ON r.order_id=o.id
    WHERE o.payment_method IN ('cashfree','cod') ORDER BY o.created_at DESC,o.id LIMIT ? OFFSET ?`,
      { replacements: [limit, offset], type: QueryTypes.SELECT },
    );
    if (req.query.export === 'csv')
      return res
        .set('Content-Type', 'text/csv; charset=utf-8')
        .set(
          'Content-Disposition',
          'attachment; filename="payment-reconciliation.csv"',
        )
        .send(
          '\uFEFF' +
            csv(rows, [
              'order_number',
              'payment_method',
              'payment_status',
              'order_status',
              'final_amount',
              'gateway_status',
              'remote_amount',
              'reconciliation_status',
              'error_code',
              'checked_at',
              'refund_id',
              'refund_status',
              'refund_amount',
              'arn',
            ]),
        );
    const [count] = await db.query(
      `SELECT COUNT(*) AS total FROM orders WHERE payment_method IN ('cashfree','cod')`,
      { type: QueryTypes.SELECT },
    );
    res.json({
      status: 'success',
      data: {
        rows,
        total: Number(count.total),
        configuration: publicConfiguration(),
      },
    });
  }),
);
router.get(
  '/gst-invoices',
  handler(async (req, res) => {
    const records = await db.query(
      `SELECT i.id,i.invoice_number,i.created_at,i.snapshot,o.order_number,o.payment_status
    FROM gst_invoices i JOIN orders o ON o.id=i.order_id ORDER BY i.created_at DESC,i.id LIMIT 10000`,
      { type: QueryTypes.SELECT },
    );
    const rows = records.map((record) => {
      const snapshot =
        typeof record.snapshot === 'string'
          ? JSON.parse(record.snapshot)
          : record.snapshot;
      return {
        id: record.id,
        invoice_number: record.invoice_number,
        created_at: record.created_at,
        order_number: record.order_number,
        payment_status: record.payment_status,
        supplier: snapshot.supplier.legalName,
        gstin: snapshot.supplier.gstin,
        supplier_state: snapshot.supplier.stateCode,
        place_of_supply: snapshot.buyer.stateCode,
        ...snapshot.totals,
      };
    });
    if (req.query.export === 'csv')
      return res
        .set('Content-Type', 'text/csv; charset=utf-8')
        .set(
          'Content-Disposition',
          'attachment; filename="gst-invoice-ledger.csv"',
        )
        .send(
          '\uFEFF' +
            csv(rows, [
              'invoice_number',
              'created_at',
              'order_number',
              'payment_status',
              'supplier',
              'gstin',
              'supplier_state',
              'place_of_supply',
              'taxableAmount',
              'cgst',
              'sgst',
              'utgst',
              'igst',
              'taxAmount',
              'total',
            ]),
        );
    res.json({ status: 'success', data: rows });
  }),
);
router.use('/:id', (req, res, next) => {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(req.params.id))
    return res
      .status(400)
      .json({ status: 'error', message: 'Invalid order identifier' });
  next();
});
router.get(
  '/:id',
  handler(async (req, res) =>
    res.json({ status: 'success', data: await payments.status(req.params.id) }),
  ),
);
router.post(
  '/:id/reconcile',
  handler(async (req, res) =>
    res.json({
      status: 'success',
      data: await payments.reconcile(req.params.id),
    }),
  ),
);
router.post(
  '/:id/refund',
  handler(async (req, res) =>
    res.json({
      status: 'success',
      data: await payments.refundOrder(req.params.id, req.body.note),
    }),
  ),
);
router.post(
  '/:id/refund/verify',
  handler(async (req, res) =>
    res.json({
      status: 'success',
      data: await payments.reconcileRefund(req.params.id),
    }),
  ),
);
router.post(
  '/:id/cod/confirm',
  handler(async (req, res) => {
    await db.transaction(async (transaction) => {
      const [order] = await db.query(
        'SELECT * FROM orders WHERE id=? FOR UPDATE',
        { replacements: [req.params.id], type: QueryTypes.SELECT, transaction },
      );
      if (
        !order ||
        order.payment_method !== 'cod' ||
        order.order_status !== 'delivered'
      )
        throw new PaymentError(
          'Confirm cash collection only for a delivered COD order',
          409,
        );
      if (order.payment_status === 'paid') return;
      if (order.payment_status === 'refunded')
        throw new PaymentError('This order was already refunded', 409);
      await db.query(
        `UPDATE orders SET payment_status='paid',updated_at=NOW() WHERE id=?`,
        { replacements: [order.id], transaction },
      );
      await createInvoices(order, db, transaction);
    });
    res.json({
      status: 'success',
      message: 'COD collection confirmed',
      data: await payments.status(req.params.id),
    });
  }),
);
module.exports = router;
