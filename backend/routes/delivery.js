const express = require('express');
const rateLimit = require('express-rate-limit');
const { checkDelivery, DeliveryError } = require('../services/deliveryService');

const router = express.Router();
router.use(rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: 'error', message: 'Too many delivery checks. Please try again later.' },
}));

router.post('/serviceability', async (req, res) => {
  try {
    const products = await checkDelivery(req.body || {});
    return res.json({ status: 'success', data: { products } });
  } catch (error) {
    if (error instanceof DeliveryError) {
      return res.status(error.statusCode).json({ status: 'error', message: error.message });
    }
    console.error('[Delivery] Product lookup failed:', error.name);
    return res.status(503).json({ status: 'error', message: 'Delivery availability could not be checked. Please try again.' });
  }
});

module.exports = router;
