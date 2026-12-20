const { extendCheck } = require('./setupCashfreePayments');
test('extends existing VARCHAR checks without dropping their allowed values and is rerunnable', () => {
  const clause =
    "(`payment_method` in (_utf8mb4\\'razorpay\\',_utf8mb4\\'cod\\',_utf8mb4\\'upi\\',_utf8mb4\\'wallet\\'))";
  const updated = extendCheck(clause, 'payment_method', 'cashfree');
  expect(updated).toBe(
    "(`payment_method` in ('razorpay','cod','upi','wallet','cashfree'))",
  );
  expect(extendCheck(updated, 'payment_method', 'cashfree')).toBeNull();
  expect(
    extendCheck(
      "(`order_status` in ('new','processing'))",
      'order_status',
      'accepted',
    ),
  ).toContain("'accepted'");
  expect(() =>
    extendCheck(
      "(`payment_method`='cod' OR `total_amount`>0)",
      'payment_method',
      'cashfree',
    ),
  ).toThrow(/Unexpected/);
});
