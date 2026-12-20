const express = require('express');
const { authMiddleware, adminOnly } = require('../../middleware/auth');
const { report, kinds, csv, reportColumns } = require('../../services/adminReports');
const router = express.Router();
router.use(authMiddleware, adminOnly);
router.get('/export', async (req, res) => {
  try {
    const kind = req.query.report;
    if (!kinds.includes(kind)) return res.status(400).json({ status: 'error', message: 'Unknown report' });
    // Reject oversized exports rather than silently truncating the report.
    const rows = await report(kind, { ...req.query, limit: 10000, offset: 0 });
    if (rows.length === 10000) return res.status(422).json({ status: 'error', message: 'Report is too large. Select a narrower date range (fewer than 10,000 rows).' });
    return res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${kind}-report.csv"`,
      'Cache-Control': 'private, no-store' }).send('\uFEFF' + csv(rows, reportColumns[kind]));
  } catch (error) {
    console.error('Admin report export failed:', error);
    return res.status(error.statusCode || 500).json({ status: 'error', message: error.statusCode ? error.message : 'Unable to export report' });
  }
});
router.get('/:kind', async (req, res) => {
  try {
    const data = await report(req.params.kind, req.query);
    return res.json({ status: 'success', data, columns: reportColumns[req.params.kind] });
  } catch (error) {
    console.error('Admin report failed:', error);
    return res.status(error.statusCode || 500).json({ status: 'error', message: error.statusCode ? error.message : 'Unable to load report' });
  }
});
module.exports = router;
