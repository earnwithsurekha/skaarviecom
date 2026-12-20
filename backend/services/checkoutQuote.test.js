const { quoteCheckout, couponDiscount } = require('./checkoutQuote');
const product = { id: 'p1', selling_price: '250.00' };
test('checkout totals use recorded prices and preserve existing fee and shipping boundaries', async () => {
  const db = { query: jest.fn().mockResolvedValue([product]) };
  expect(await quoteCheckout([{ productId: 'p1', quantity: 2, price: 0.01 }], db)).toMatchObject({ subtotal: 500, platformFee: 10, shippingFee: 50, total: 560 });
  expect(await quoteCheckout([{ productId: 'p1', quantity: 3 }], db)).toMatchObject({ subtotal: 750, platformFee: 15, shippingFee: 0, total: 765 });
});
test.each([[], [{ productId: 'p1', quantity: 1.5 }], [{ productId: 'p1', quantity: -1 }]].map((items) => [items]))('invalid carts cannot be priced %j', async (items) => {
  const db = { query: jest.fn() };
  await expect(quoteCheckout(items, db)).rejects.toMatchObject({ statusCode: 400 });
  expect(db.query).not.toHaveBeenCalled();
});
test('missing products do not become zero-priced successful orders', async () => {
  await expect(quoteCheckout([{ productId: 'missing', quantity: 1 }], { query: jest.fn().mockResolvedValue([]) })).rejects.toMatchObject({ statusCode: 409 });
});
test.each([['fixed', 1000, 500], ['percentage', 12.5, 62.5]])('coupon %s uses merchandise only and never exceeds its value', async (type, amount, expected) => {
  const db = { query: jest.fn().mockResolvedValue([{ discount_type: type, discount_value: amount, minimum_spend: 0 }]) };
  expect(await couponDiscount('SALE', 500, db)).toBe(expected);
});
test('minimum spend and inactive/expired coupons reject checkout', async () => {
  const db = { query: jest.fn().mockResolvedValueOnce([{ minimum_spend: 500 }]).mockResolvedValueOnce([]) };
  await expect(couponDiscount('SALE', 499, db)).rejects.toMatchObject({ statusCode: 400 });
  await expect(couponDiscount('SALE', 500, db)).rejects.toMatchObject({ statusCode: 400 });
});
