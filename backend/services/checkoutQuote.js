const { QueryTypes } = require('sequelize');
function invalid(message, statusCode = 400) {
  return Object.assign(new Error(message), { statusCode });
}
const cents = (value) => Math.round(Number(value) * 100);

async function quoteCheckout(items, sequelize, transaction) {
  if (!Array.isArray(items) || !items.length || items.length > 100 ||
      items.some((item) => !item || typeof item.productId !== 'string' || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000))
    throw invalid('Provide valid cart products and quantities');
  const ids = [...new Set(items.map((item) => item.productId))].sort();
  const products = await sequelize.query(`SELECT p.id, p.name, p.sku, p.manufacturer_id,
    p.cost_price, p.reseller_margin, p.skaarvi_margin, p.selling_price, p.stock_quantity
    FROM products p WHERE p.id IN (:ids) AND p.status = 'approved' AND p.deleted_at IS NULL
    ORDER BY p.id ${transaction ? 'FOR UPDATE' : ''}`,
  { replacements: { ids }, type: QueryTypes.SELECT, transaction });
  const byId = new Map(products.map((p) => [p.id, p]));
  let subtotal = 0;
  let quantity = 0;
  for (const item of items) {
    const product = byId.get(item.productId);
    if (!product || !Number.isFinite(Number(product.selling_price)) || Number(product.selling_price) < 0)
      throw invalid('A cart product is unavailable or has invalid pricing', 409);
    subtotal += cents(product.selling_price) * item.quantity;
    quantity += item.quantity;
  }
  // Match the existing cart rules; promotions do not alter item commissions.
  const shippingFee = subtotal > 50000 ? 0 : 50;
  const platformFee = quantity * 5;
  return { subtotal: subtotal / 100, shippingFee, platformFee, total: subtotal / 100 + shippingFee + platformFee, products: byId };
}

async function couponDiscount(code, subtotal, sequelize, transaction) {
  if (typeof code !== 'string' || !/^[A-Z0-9_-]{3,40}$/.test(code))
    throw invalid('Enter a valid coupon code');
  const [coupon] = await sequelize.query(`SELECT code, discount_type, discount_value, minimum_spend
    FROM admin_coupons WHERE code = :code AND is_active = 1 AND (expires_at IS NULL OR expires_at > NOW())
    ${transaction ? 'FOR UPDATE' : ''}`,
  { replacements: { code }, type: QueryTypes.SELECT, transaction });
  if (!coupon) throw invalid('Coupon is inactive, expired or not found');
  if (subtotal < Number(coupon.minimum_spend)) throw invalid(`Minimum spend for this coupon is ${coupon.minimum_spend}`);
  const amount = coupon.discount_type === 'percentage'
    ? Math.round(cents(subtotal) * Number(coupon.discount_value) / 100)
    : cents(coupon.discount_value);
  if (!Number.isFinite(amount) || amount <= 0) throw invalid('Coupon configuration is invalid', 409);
  return Math.min(cents(subtotal), amount) / 100;
}
module.exports = { quoteCheckout, couponDiscount };
