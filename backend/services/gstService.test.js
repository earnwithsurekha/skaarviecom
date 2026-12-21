const gst = require('./gstService');
afterEach(() => {
  delete process.env.GST_CONFIG_JSON;
});
test('no policy means no invented GST; incomplete or unapproved policies fail closed', async () => {
  delete process.env.GST_CONFIG_JSON;
  expect(await gst.snapshotCheckout([], {}, 0, {}, {})).toBeNull();
  process.env.GST_CONFIG_JSON = '{"approved":true}';
  expect(() => gst.readConfiguration()).toThrow(/approved GST/);
});
test.each([
  ['29', '29', { cgst: 9, sgst: 9, utgst: 0, igst: 0 }],
  ['29', '27', { cgst: 0, sgst: 0, utgst: 0, igst: 18 }],
  ['04', '04', { cgst: 9, sgst: 0, utgst: 9, igst: 0 }],
  ['07', '07', { cgst: 9, sgst: 9, utgst: 0, igst: 0 }],
  ['38', '38', { cgst: 9, sgst: 0, utgst: 9, igst: 0 }],
])(
  'splits approved tax from supplier state %s to place of supply %s',
  (supplier, buyer, expected) => {
    expect(gst.calculateTax(100, 18, false, supplier, buyer)).toMatchObject({
      ...expected,
      taxableAmount: 100,
      total: 118,
    });
  },
);
test('inclusive prices and odd-paise split balance without changing recorded gross', () => {
  expect(gst.calculateTax(118, 18, true, '29', '29')).toMatchObject({
    taxableAmount: 100,
    taxAmount: 18,
    total: 118,
  });
  const result = gst.calculateTax(0.05, 18, false, '29', '29');
  expect(result.cgst + result.sgst).toBe(result.taxAmount);
  expect(Math.round((result.taxableAmount + result.taxAmount) * 100)).toBe(
    Math.round(result.total * 100),
  );
  expect(() => gst.calculateTax(100, 18, false, '29', '00')).toThrow(/state/);
  expect(() => gst.calculateTax(100, undefined, false, '29', '29')).toThrow(
    /rate/,
  );
});
test('discount allocations preserve every paise and never exceed merchandise', () => {
  expect(gst.allocateDiscount([1, 1, 1], 1)).toEqual([0.34, 0.33, 0.33]);
  expect(gst.allocateDiscount([0, 5], 5)).toEqual([0, 5]);
  expect(() => gst.allocateDiscount([1], 2)).toThrow(/exceeds/);
});
test('multi-seller snapshots use approved identities and platform-funded coupon treatment', async () => {
  const supplier = (gstin, invoicePrefix) => ({
    legalName: 'Approved seller',
    address: 'Approved address',
    stateCode: '29',
    gstin,
    invoicePrefix,
    reverseCharge: false,
  });
  process.env.GST_CONFIG_JSON = JSON.stringify({
    approved: true,
    approvalReference: 'TEST',
    pricing: 'exclusive',
    couponTreatment: 'platform-funded',
    requiresEinvoice: false,
    invoiceDeclaration: 'Draft pending supplier authorisation',
    financialTreatment: 'separate-tax-ledger',
    suppliers: {
      seller1: supplier('29ABCDE1234F1Z5', 'A'),
      seller2: supplier('29ABCDE1234F2Z5', 'B'),
      platform: supplier('29ABCDE1234F3Z5', 'P'),
    },
    productRules: {
      p1: { rate: 18, hsn: '1234', unitCode: 'NOS' },
      p2: { rate: 5, hsn: '5678', unitCode: 'NOS' },
    },
    charges: {
      shipping: {
        rate: 0,
        hsn: '1234',
        unitCode: 'NOS',
        inclusive: true,
        issuer: 'platform',
      },
      platform: {
        rate: 0,
        hsn: '1234',
        unitCode: 'NOS',
        inclusive: true,
        issuer: 'platform',
      },
    },
  });
  const db = {
    query: jest.fn(async (sql, { replacements }) => [
      {
        id: replacements[0],
        manufacturer_id: replacements[0] === 'p1' ? 'seller1' : 'seller2',
        selling_price: 100,
        name: 'Product',
      },
    ]),
  };
  const result = await gst.snapshotCheckout(
    [
      { productId: 'p1', quantity: 1 },
      { productId: 'p2', quantity: 1 },
    ],
    { shippingFee: 50, platformFee: 10 },
    20,
    { stateCode: '27' },
    db,
  );
  expect(result.invoices).toHaveLength(3);
  expect(result.finalAmount).toBe(263);
  expect(result.lines.map((line) => line.discount)).toEqual([0, 0]);
  const saved = JSON.stringify(result);
  process.env.GST_CONFIG_JSON = '{}';
  expect(JSON.stringify(result)).toBe(saved);
});
