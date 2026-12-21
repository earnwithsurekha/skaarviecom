const { PRODUCT_STATUS } = require('../config/constants');

function sellerProductStatus(requested, current) {
  if (requested !== undefined && ![PRODUCT_STATUS.DRAFT, PRODUCT_STATUS.PENDING_APPROVAL, PRODUCT_STATUS.INACTIVE].includes(requested))
    throw new Error('Sellers may only save drafts, submit for admin approval or deactivate products');
  if (requested) return requested;
  if (current === PRODUCT_STATUS.DRAFT || current === PRODUCT_STATUS.INACTIVE) return current;
  return PRODUCT_STATUS.PENDING_APPROVAL;
}
module.exports = { sellerProductStatus };
