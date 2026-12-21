const router = require('express').Router();
const marketing = require('../services/marketing');
router.use(require('express-rate-limit')({ windowMs: 60000, limit: 30, standardHeaders: true, legacyHeaders: false,
  message: { status: 'error', message: 'Too many marketing preference requests.' } }));
const handler = (fn) => async (req, res) => {
  try { res.json({ status: 'success', data: await fn(req.body, req.headers.authorization?.split(' ')[1]) }); }
  catch (error) { console.error('[Marketing] Request failed:', error.code || error.name);
    res.status(error.statusCode || 503).json({ status: 'error', message: error.statusCode ? error.message : 'Marketing service is unavailable.' }); }
};
router.get('/config', handler(marketing.configuration));
router.post('/consent', handler(marketing.consent));
router.post('/preferences', handler(marketing.preferences));
router.post('/event', handler(marketing.event));
router.post('/cart', handler(marketing.saveCart));
module.exports = router;
