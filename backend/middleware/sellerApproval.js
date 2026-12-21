const { Manufacturer } = require('../models/user');

async function sellerApproval(req, res, next) {
  try {
    const seller = await Manufacturer.findByPk(req.user.manufacturerId);
    if (!seller || seller.approvalStatus !== 'approved')
      return res.status(403).json({ status: 'error', message: 'Admin approval of seller registration is required before managing products' });
    next();
  } catch (error) {
    console.error('Seller approval verification failed:', error);
    return res.status(500).json({ status: 'error', message: 'Unable to verify seller approval' });
  }
}
module.exports = sellerApproval;
