const express = require('express');
const router = express.Router();

// Health check endpoint for ALB
// Mounted at /api/health in server.js, so route is just /
router.get('/', async (req, res) => {
  try { await require('../config/database').authenticate(); }
  catch (error) {
    console.error('[Readiness] Database unavailable:', error.code || error.name);
    return res.status(503).json({ status: 'unhealthy', service: 'skaarvi-backend', message: 'Database unavailable.' });
  }
  res.status(200).json({ 
    status: 'healthy', 
    service: 'skaarvi-backend',
    timestamp: new Date().toISOString() 
  });
});

module.exports = router;
