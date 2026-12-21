export function getCheckoutSummary(cart, coupon, quote) {
  const subtotal = quote?.subtotal ?? coupon?.subtotal ?? cart.subtotal;
  const shipping = quote?.shipping ?? coupon?.shipping ?? cart.shipping;
  const platformFee = quote?.platformFee ?? coupon?.platformFee ?? cart.platformFee;
  const discount = quote?.discount ?? coupon?.discount ?? 0;
  const total = quote?.total ?? coupon?.total ?? cart.total;
  const additionalTax = quote?.gstEnabled
    ? Math.max(0, Math.round((total - subtotal - shipping - platformFee + discount) * 100) / 100)
    : 0;
  return { subtotal, shipping, platformFee, discount, additionalTax, total };
}
