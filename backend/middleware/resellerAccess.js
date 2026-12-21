const { QueryTypes } = require('sequelize');
const sequelize = require('../config/database');

async function resellerAccess(req, res, next) {
  const userId = req.user?.id || req.user?.userId;
  if (!userId) return res.status(401).json({ status: 'error', message: 'Authentication required' });
  if (!['reseller', 'customer'].includes(req.user.role))
    return res.status(403).json({ status: 'error', message: 'Reseller access only' });
  try {
    const [reseller] = await sequelize.query(`SELECT r.id, r.reseller_code FROM resellers r
      JOIN users u ON u.id = r.user_id WHERE r.user_id = :userId AND u.is_active = 1`,
    { replacements: { userId }, type: QueryTypes.SELECT });
    if (!reseller) return res.status(403).json({ status: 'error', message: 'An active reseller account is required' });
    req.reseller = reseller;
    req.user = { ...req.user, id: userId, resellerId: reseller.id };
    res.set('Cache-Control', 'private, no-store');
    next();
  } catch (error) {
    console.error('Reseller access verification failed:', error);
    return res.status(500).json({ status: 'error', message: 'Unable to verify reseller access' });
  }
}
module.exports = resellerAccess;
