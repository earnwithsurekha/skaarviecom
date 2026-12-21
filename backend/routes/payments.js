const express = require('express');
const { QueryTypes } = require('sequelize');
const db = require('../config/database');
const { authMiddleware, activeAccount } = require('../middleware/auth');
const payments = require('../services/cashfreePayments');
const {
  PaymentError,
  publicConfiguration,
} = require('../services/cashfreeClient');
const { quoteCheckout, couponDiscount } = require('../services/checkoutQuote');
const { snapshotCheckout } = require('../services/gstService');
const { createGstInvoice } = require('../services/customerInvoice');
const router = express.Router();
router.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const handler = (action) => async (req, res) => {
  try {
    await action(req, res);
  } catch (error) {
    console.error(
      'Payment request failed:',
      error.code || 'INTERNAL_ERROR',
      error.message,
    );
    res
      .status(error.statusCode || 500)
      .json({
        status: 'error',
        message: error.statusCode
          ? error.message
          : 'Unable to process payment request',
        code: error.code,
      });
  }
};
router.get(
  '/config',
  handler(async (req, res) =>
    res.json({ status: 'success', data: publicConfiguration() }),
  ),
);
router.post(
  '/quote',
  authMiddleware,
  activeAccount,
  handler(async (req, res) => {
    const quote = await quoteCheckout(req.body.items, db);
    const code = req.body.couponCode === undefined ? '' : req.body.couponCode;
    if (typeof code !== 'string')
      throw new PaymentError('Invalid coupon code', 400);
    const discount = code
      ? await couponDiscount(code.trim().toUpperCase(), quote.subtotal, db)
      : 0;
    const snapshot = await snapshotCheckout(
      req.body.items,
      quote,
      discount,
      req.body.shippingAddress || {},
      db,
    );
    res.json({
      status: 'success',
      data: {
        subtotal: quote.subtotal,
        shipping: quote.shippingFee,
        platformFee: quote.platformFee,
        discount,
        total: snapshot ? snapshot.finalAmount : quote.total - discount,
        gstEnabled: Boolean(snapshot),
        tax: snapshot
          ? snapshot.invoices.reduce(
              (sum, invoice) => sum + invoice.totals.taxAmount,
              0,
            )
          : null,
      },
    });
  }),
);
router.use('/orders', authMiddleware, activeAccount);
router.use('/orders/:id', async (req, res, next) => {
  try {
    if (!uuid.test(req.params.id))
      throw new PaymentError('Invalid order identifier', 400);
    await payments.ownedOrder(req.params.id, req.user.id || req.user.userId);
    next();
  } catch (error) {
    console.error('Payment ownership check failed:', error.message);
    res
      .status(error.statusCode || 500)
      .json({
        status: 'error',
        message: error.statusCode
          ? error.message
          : 'Unable to verify order access',
      });
  }
});
router.get(
  '/orders/:id/status',
  handler(async (req, res) =>
    res.json({ status: 'success', data: await payments.status(req.params.id) }),
  ),
);
router.post(
  '/orders/:id/session',
  handler(async (req, res) =>
    res.json({
      status: 'success',
      data: await payments.createSession(req.params.id),
    }),
  ),
);
router.post(
  '/orders/:id/verify',
  handler(async (req, res) =>
    res.json({
      status: 'success',
      data: await payments.reconcile(req.params.id),
    }),
  ),
);
router.post(
  '/orders/:id/refund/verify',
  handler(async (req, res) =>
    res.json({
      status: 'success',
      data: await payments.reconcileRefund(req.params.id),
    }),
  ),
);
router.get(
  '/orders/:id/invoices',
  handler(async (req, res) => {
    const rows = await db.query(
      'SELECT id,invoice_number,created_at FROM gst_invoices WHERE order_id=? ORDER BY invoice_number',
      { replacements: [req.params.id], type: QueryTypes.SELECT },
    );
    res.json({ status: 'success', data: rows });
  }),
);
router.get(
  '/orders/:id/invoices/:invoiceId',
  handler(async (req, res) => {
    if (!uuid.test(req.params.invoiceId))
      throw new PaymentError('Invalid invoice identifier', 400);
    const [invoice] = await db.query(
      'SELECT * FROM gst_invoices WHERE id=? AND order_id=?',
      {
        replacements: [req.params.invoiceId, req.params.id],
        type: QueryTypes.SELECT,
      },
    );
    if (!invoice) throw new PaymentError('Invoice not found', 404);
    res
      .set('Content-Type', 'application/pdf')
      .set(
        'Content-Disposition',
        `attachment; filename="${invoice.invoice_number.replace(/\//g, '-')}.pdf"`,
      )
      .send(await createGstInvoice(invoice));
  }),
);
const webhookHandler = handler(async (req, res) =>
  res.json({
    status: 'success',
    data: await payments.webhook(req.body, req.headers),
  }),
);
module.exports = { router, webhookHandler, handler };
