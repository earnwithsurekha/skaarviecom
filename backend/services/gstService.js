const { randomUUID } = require('node:crypto');
const { QueryTypes } = require('sequelize');
const { PaymentError } = require('./cashfreeClient');

const states = new Set([
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
  '12',
  '13',
  '14',
  '15',
  '16',
  '17',
  '18',
  '19',
  '20',
  '21',
  '22',
  '23',
  '24',
  '26',
  '27',
  '29',
  '30',
  '31',
  '32',
  '33',
  '34',
  '35',
  '36',
  '37',
  '38',
]);
const utgstStates = new Set(['04', '26', '31', '35', '38']);
const cents = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0)
    throw new PaymentError('Invalid taxable amount', 400, 'GST_INVALID_AMOUNT');
  return Math.round(number * 100);
};
const money = (value) => value / 100;
function readConfiguration() {
  if (!process.env.GST_CONFIG_JSON) return null;
  let config;
  try {
    config = JSON.parse(process.env.GST_CONFIG_JSON);
  } catch {
    throw new PaymentError(
      'GST configuration is invalid JSON',
      503,
      'GST_NOT_CONFIGURED',
    );
  }
  if (config?.enabled === false) return null;
  if (
    !config ||
    config.approved !== true ||
    !config.approvalReference ||
    !['inclusive', 'exclusive'].includes(config.pricing) ||
    !['platform-funded', 'reduce-taxable-value'].includes(
      config.couponTreatment,
    ) ||
    typeof config.requiresEinvoice !== 'boolean' ||
    !config.invoiceDeclaration ||
    config.financialTreatment !== 'separate-tax-ledger' ||
    !config.suppliers ||
    !config.productRules ||
    !config.charges
  )
    throw new PaymentError(
      'Complete, management-approved GST rules are required',
      503,
      'GST_NOT_CONFIGURED',
    );
  if (config.requiresEinvoice)
    throw new PaymentError(
      'Required e-invoice/IRN integration is not configured; GST checkout is blocked',
      503,
      'GST_EINVOICE_REQUIRED',
    );
  const prefixes = new Set();
  for (const [id, supplier] of Object.entries(config.suppliers)) {
    if (
      !supplier.legalName ||
      !supplier.address ||
      !states.has(supplier.stateCode) ||
      !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(
        supplier.gstin || '',
      ) ||
      supplier.gstin.slice(0, 2) !== supplier.stateCode ||
      !/^[A-Z0-9]{1,3}$/.test(supplier.invoicePrefix || '') ||
      !/^[a-z0-9_-]{1,36}$/i.test(id) ||
      supplier.reverseCharge !== false ||
      prefixes.has(supplier.invoicePrefix)
    )
      throw new PaymentError(
        'Approved supplier identity, GSTIN, state and unique invoice prefix are required',
        503,
        'GST_NOT_CONFIGURED',
      );
    prefixes.add(supplier.invoicePrefix);
  }
  return config;
}
function validateRule(rule) {
  if (
    !rule ||
    typeof rule.rate !== 'number' ||
    !Number.isFinite(rule.rate) ||
    rule.rate < 0 ||
    rule.rate > 100 ||
    Math.round(rule.rate * 100) / 100 !== rule.rate ||
    !/^(?:\d{4}|\d{6}|\d{8})$/.test(rule.hsn || '') ||
    !/^[A-Z]{3}$/.test(rule.unitCode || '')
  )
    throw new PaymentError(
      'Approved GST rate, HSN/SAC and unit code are required for every item/charge',
      503,
      'GST_NOT_CONFIGURED',
    );
}
function calculateTax(gross, rate, inclusive, supplierState, destinationState) {
  if (!states.has(supplierState) || !states.has(destinationState))
    throw new PaymentError(
      'A valid GST place-of-supply state code is required',
      400,
      'GST_INVALID_STATE',
    );
  if (
    typeof rate !== 'number' ||
    !Number.isFinite(rate) ||
    rate < 0 ||
    rate > 100
  )
    throw new PaymentError('Invalid GST rate', 503, 'GST_NOT_CONFIGURED');
  const input = cents(gross);
  const taxable = inclusive ? Math.round((input * 100) / (100 + rate)) : input;
  const tax = inclusive ? input - taxable : Math.round((taxable * rate) / 100);
  const interstate = supplierState !== destinationState;
  // Allocate the odd paise to the state/UT component so the invoice always balances.
  const central = interstate ? 0 : Math.floor(tax / 2);
  return {
    taxableAmount: money(taxable),
    taxAmount: money(tax),
    total: money(taxable + tax),
    cgst: money(central),
    sgst:
      !interstate && !utgstStates.has(supplierState) ? money(tax - central) : 0,
    utgst:
      !interstate && utgstStates.has(supplierState) ? money(tax - central) : 0,
    igst: interstate ? money(tax) : 0,
  };
}
function allocateDiscount(values, discount) {
  const amounts = values.map(cents);
  const sum = amounts.reduce((a, b) => a + b, 0),
    total = cents(discount);
  if (total > sum)
    throw new PaymentError(
      'Discount exceeds merchandise value',
      400,
      'GST_INVALID_AMOUNT',
    );
  if (!total) return amounts.map(() => 0);
  const allocations = amounts.map((amount, index) => ({
    index,
    value: Math.floor((total * amount) / sum),
    remainder: (total * amount) % sum,
  }));
  let remaining = total - allocations.reduce((a, b) => a + b.value, 0);
  for (const row of [...allocations].sort(
    (a, b) => b.remainder - a.remainder || a.index - b.index,
  )) {
    if (!remaining) break;
    row.value++;
    remaining--;
  }
  return allocations.map((row) => money(row.value));
}
async function snapshotCheckout(
  items,
  quote,
  discount,
  address,
  db,
  transaction,
) {
  const config = readConfiguration();
  if (!config) return null;
  const state = address.stateCode;
  if (!states.has(state))
    throw new PaymentError(
      'Select the delivery state code for GST place of supply',
      400,
      'GST_INVALID_STATE',
    );
  if (
    address.gstin &&
    (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(address.gstin) ||
      address.gstin.slice(0, 2) !== state)
  )
    throw new PaymentError(
      'Recipient GSTIN must match the place-of-supply state',
      400,
      'GST_INVALID_GSTIN',
    );
  const products = [];
  for (const item of items) {
    const [product] = await db.query(
      'SELECT id, manufacturer_id, name, sku, selling_price FROM products WHERE id=?',
      { replacements: [item.productId], type: QueryTypes.SELECT, transaction },
    );
    if (!product) throw new PaymentError('GST product not found', 409);
    products.push(product);
  }
  const discounts = allocateDiscount(
    products.map((p, i) => Number(p.selling_price) * items[i].quantity),
    config.couponTreatment === 'reduce-taxable-value' ? discount : 0,
  );
  const groups = new Map();
  function add(supplierId, line) {
    const supplier = config.suppliers[supplierId];
    if (!supplier)
      throw new PaymentError(
        'Approved GST supplier details are missing',
        503,
        'GST_NOT_CONFIGURED',
      );
    if (!groups.has(supplierId))
      groups.set(supplierId, { supplierId, supplier, lines: [] });
    groups.get(supplierId).lines.push(line);
  }
  const lines = products.map((p, i) => {
    const rule = config.productRules[p.id];
    validateRule(rule);
    const supplier = config.suppliers[p.manufacturer_id];
    if (!supplier)
      throw new PaymentError(
        'Approved seller GST details are missing',
        503,
        'GST_NOT_CONFIGURED',
      );
    const gross = money(cents(Number(p.selling_price) * items[i].quantity));
    const line = {
      itemIndex: i,
      productId: p.id,
      name: p.name,
      sku: p.sku,
      quantity: items[i].quantity,
      hsn: rule.hsn,
      unitCode: rule.unitCode,
      rate: rule.rate,
      gross,
      discount: discounts[i],
      ...calculateTax(
        gross - discounts[i],
        rule.rate,
        config.pricing === 'inclusive',
        supplier.stateCode,
        state,
      ),
    };
    add(p.manufacturer_id, line);
    return line;
  });
  for (const [key, amount] of [
    ['shipping', quote.shippingFee],
    ['platform', quote.platformFee],
  ]) {
    const rule = config.charges[key];
    validateRule(rule);
    if (typeof rule.inclusive !== 'boolean' || !config.suppliers[rule.issuer])
      throw new PaymentError(
        'Approved charge issuer and tax-inclusive treatment are required',
        503,
        'GST_NOT_CONFIGURED',
      );
    if (amount > 0)
      add(rule.issuer, {
        name: key === 'shipping' ? 'Shipping charge' : 'Platform fee',
        quantity: 1,
        hsn: rule.hsn,
        unitCode: rule.unitCode,
        rate: rule.rate,
        gross: amount,
        discount: 0,
        ...calculateTax(
          amount,
          rule.rate,
          rule.inclusive,
          config.suppliers[rule.issuer].stateCode,
          state,
        ),
      });
  }
  const invoices = [...groups.values()].map((group) => ({
    ...group,
    totals: Object.fromEntries(
      [
        'taxableAmount',
        'cgst',
        'sgst',
        'utgst',
        'igst',
        'taxAmount',
        'total',
      ].map((key) => [
        key,
        money(group.lines.reduce((sum, line) => sum + cents(line[key]), 0)),
      ]),
    ),
  }));
  const payable =
    invoices.reduce((sum, invoice) => sum + cents(invoice.totals.total), 0) -
    (config.couponTreatment === 'platform-funded' ? cents(discount) : 0);
  return {
    version: 1,
    approvalReference: config.approvalReference,
    declaration: config.invoiceDeclaration,
    pricing: config.pricing,
    couponTreatment: config.couponTreatment,
    couponDiscount: discount,
    buyer: { ...address, stateCode: state },
    lines,
    invoices,
    finalAmount: money(payable),
    totalAmount: money(payable + cents(discount)),
  };
}
async function createInvoices(order, db, transaction) {
  const snapshot =
    typeof order.gst_snapshot === 'string'
      ? JSON.parse(order.gst_snapshot)
      : order.gst_snapshot;
  if (!snapshot) return;
  const now = new Date(Date.now() + 330 * 60000);
  const start =
    now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const year = `${String(start).slice(-2)}${String(start + 1).slice(-2)}`;
  for (const invoice of snapshot.invoices) {
    const [existing] = await db.query(
      'SELECT id FROM gst_invoices WHERE order_id=? AND supplier_id=?',
      {
        replacements: [order.id, invoice.supplierId],
        type: QueryTypes.SELECT,
        transaction,
      },
    );
    if (existing) continue;
    await db.query(
      `INSERT INTO gst_invoice_sequences (financial_year,supplier_id,counter) VALUES (?,?,0)
      ON DUPLICATE KEY UPDATE supplier_id=VALUES(supplier_id)`,
      { replacements: [year, invoice.supplierId], transaction },
    );
    const [sequence] = await db.query(
      'SELECT counter FROM gst_invoice_sequences WHERE financial_year=? AND supplier_id=? FOR UPDATE',
      {
        replacements: [year, invoice.supplierId],
        type: QueryTypes.SELECT,
        transaction,
      },
    );
    const counter = Number(sequence.counter) + 1;
    if (counter > 999999)
      throw new PaymentError(
        'GST invoice series is exhausted',
        503,
        'GST_INVOICE_SERIES_EXHAUSTED',
      );
    await db.query(
      'UPDATE gst_invoice_sequences SET counter=? WHERE financial_year=? AND supplier_id=?',
      { replacements: [counter, year, invoice.supplierId], transaction },
    );
    const number = `${invoice.supplier.invoicePrefix}/${year}/${String(counter).padStart(6, '0')}`;
    await db.query(
      'INSERT INTO gst_invoices (id,order_id,supplier_id,invoice_number,snapshot) VALUES (?,?,?,?,?)',
      {
        replacements: [
          randomUUID(),
          order.id,
          invoice.supplierId,
          number,
          JSON.stringify({
            ...invoice,
            buyer: snapshot.buyer,
            declaration: snapshot.declaration,
            approvalReference: snapshot.approvalReference,
            couponTreatment: snapshot.couponTreatment,
            orderNumber: order.order_number,
          }),
        ],
        transaction,
      },
    );
  }
}
module.exports = {
  readConfiguration,
  calculateTax,
  allocateDiscount,
  snapshotCheckout,
  createInvoices,
};
