export function checkProductForCart(product, productId, cartItems) {
  const stock = product.stock_quantity == null ? NaN : Number(product.stock_quantity);
  if (product.id !== productId || !Number.isInteger(stock) || stock < 0 || typeof product.hasVariants !== 'boolean') {
    throw new Error('Unable to check product availability');
  }
  if (product.hasVariants) {
    if (!Array.isArray(product.variants) || !product.variants.length || product.variants.some((variant) =>
      variant.stockQuantity == null || !Number.isInteger(Number(variant.stockQuantity)) || Number(variant.stockQuantity) < 0
    )) {
      throw new Error('Unable to check variant availability');
    }
    const available = Math.min(stock, product.variants.reduce((total, variant) => total + Number(variant.stockQuantity), 0));
    return { status: available > 0 ? 'select_variant' : 'out_of_stock', stock: available };
  }
  if (!stock) return { status: 'out_of_stock', stock };
  const price = product.selling_price == null ? NaN : Number(product.selling_price);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error('This product does not have a valid selling price');
  }
  const existing = cartItems.find((item) =>
    item.productId === productId && !item.selectedSize && !item.selectedColor
  );
  if (existing && existing.quantity >= stock) return { status: 'limit', stock };
  return { status: 'add', stock, price };
}
