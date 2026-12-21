const { QueryTypes } = require('sequelize');
const sequelize = require('../config/database');
const kinds = ['revenue', 'sales', 'growth', 'product-demand', 'gst', 'financial'];
const error = (message) => Object.assign(new Error(message), { statusCode: 400 });
function date(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
function parameters(query) {
  if (query.startDate !== undefined && !date(query.startDate) || query.endDate !== undefined && !date(query.endDate))
    throw error('Use valid YYYY-MM-DD report dates');
  if (query.startDate && query.endDate && query.startDate > query.endDate) throw error('Start date must not be after end date');
  const limit = query.limit === undefined ? 100 : Number(query.limit);
  const offset = query.offset === undefined ? 0 : Number(query.offset);
  if (!Number.isInteger(limit) || limit < 1 || limit > 10000 || !Number.isInteger(offset) || offset < 0)
    throw error('Invalid report pagination');
  return { startDate: query.startDate || '1000-01-01', endDate: query.endDate || '9999-12-30', limit, offset };
}
const dates = (alias, column = 'ordered_at') => `${alias}.${column} >= :startDate AND ${alias}.${column} < DATE_ADD(:endDate, INTERVAL 1 DAY)`;
const sold = "o.order_status NOT IN ('cancelled','returned')";
const totals = `SELECT order_id, SUM(quantity) AS quantity, SUM(item_total) AS itemRevenue,
  SUM(manufacturer_amount) AS manufacturerRevenue, SUM(platform_fee) AS platformFees,
  SUM(skaarvi_revenue) AS skaarviRevenue, SUM(reseller_commission) AS resellerCommissions
  FROM order_items GROUP BY order_id`;

async function report(kind, query) {
  if (!kinds.includes(kind)) throw error('Unknown report');
  const params = parameters(query);
  const formats = { daily: '%Y-%m-%d', weekly: '%Y-%u', monthly: '%Y-%m', annual: '%Y' };
  if (query.period !== undefined && !formats[query.period]) throw error('Unknown reporting period');
  const format = formats[query.period || (kind === 'growth' ? 'monthly' : 'daily')];
  let sql;
  if (kind === 'revenue') sql = `SELECT DATE_FORMAT(o.ordered_at, '${format}') AS period, COUNT(*) AS orderCount,
    SUM(o.final_amount) AS totalRevenue, SUM(o.discount_amount) AS discounts, SUM(o.shipping_fee) AS shippingFees,
    SUM(COALESCE(i.manufacturerRevenue,0)) AS manufacturerRevenue, SUM(COALESCE(i.platformFees,0)) AS platformFees,
    SUM(COALESCE(i.skaarviRevenue,0)) AS skaarviRevenue, SUM(COALESCE(i.resellerCommissions,0)) AS resellerCommissions
    FROM orders o LEFT JOIN (${totals}) i ON i.order_id = o.id WHERE ${sold} AND ${dates('o')}
    GROUP BY period ORDER BY period`;
  if (kind === 'sales') {
    const group = query.groupBy || 'product';
    if (!['product', 'manufacturer', 'reseller'].includes(group)) throw error('Unknown sales grouping');
    if (group === 'product') sql = `SELECT oi.product_id AS id, COALESCE(p.name,oi.product_name) AS name,
      COUNT(DISTINCT o.id) AS orderCount, SUM(oi.quantity) AS totalQuantity, SUM(oi.item_total) AS totalRevenue
      FROM order_items oi JOIN orders o ON o.id = oi.order_id LEFT JOIN products p ON p.id = oi.product_id
      WHERE ${sold} AND ${dates('o')} GROUP BY oi.product_id, COALESCE(p.name,oi.product_name)
      ORDER BY totalRevenue DESC, id`;
    if (group === 'manufacturer') sql = `SELECT m.id, m.company_name AS name, COUNT(DISTINCT o.id) AS orderCount,
      SUM(oi.quantity) AS totalQuantity, SUM(oi.item_total) AS totalRevenue,
      SUM(oi.manufacturer_amount) AS manufacturerRevenue, SUM(oi.platform_fee) AS platformFees
      FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN manufacturers m ON m.id = oi.manufacturer_id
      WHERE ${sold} AND ${dates('o')} GROUP BY m.id, m.company_name ORDER BY totalRevenue DESC, m.id`;
    if (group === 'reseller') sql = `SELECT r.id, r.full_name AS name, COUNT(*) AS orderCount,
      SUM(COALESCE(i.quantity,0)) AS totalQuantity, SUM(o.final_amount) AS totalRevenue,
      SUM(COALESCE(i.resellerCommissions,0)) AS resellerCommissions
      FROM orders o JOIN resellers r ON r.id = o.reseller_id LEFT JOIN (${totals}) i ON i.order_id = o.id
      WHERE ${sold} AND ${dates('o')} GROUP BY r.id, r.full_name ORDER BY totalRevenue DESC, r.id`;
  }
  if (kind === 'growth') sql = `SELECT period, SUM(newUsers) AS newUsers, SUM(newManufacturers) AS newManufacturers,
    SUM(newResellers) AS newResellers, SUM(newProducts) AS newProducts, SUM(newOrders) AS newOrders FROM (
    SELECT DATE_FORMAT(u.created_at,'${format}') AS period, 1 AS newUsers, 0 AS newManufacturers, 0 AS newResellers, 0 AS newProducts, 0 AS newOrders FROM users u WHERE ${dates('u', 'created_at')}
    UNION ALL SELECT DATE_FORMAT(m.created_at,'${format}'),0,1,0,0,0 FROM manufacturers m WHERE ${dates('m', 'created_at')}
    UNION ALL SELECT DATE_FORMAT(r.created_at,'${format}'),0,0,1,0,0 FROM resellers r WHERE ${dates('r', 'created_at')}
    UNION ALL SELECT DATE_FORMAT(p.created_at,'${format}'),0,0,0,1,0 FROM products p WHERE ${dates('p', 'created_at')}
    UNION ALL SELECT DATE_FORMAT(o.ordered_at,'${format}'),0,0,0,0,1 FROM orders o WHERE ${dates('o')}
    ) g GROUP BY period ORDER BY period`;
  if (kind === 'product-demand') sql = `SELECT p.id, p.name, COUNT(DISTINCT o.id) AS orderCount,
    COALESCE(SUM(CASE WHEN o.id IS NOT NULL THEN oi.quantity ELSE 0 END),0) AS totalQuantitySold,
    COUNT(DISTINCT o.id) AS demandScore FROM products p LEFT JOIN order_items oi ON oi.product_id = p.id
    LEFT JOIN orders o ON o.id = oi.order_id AND ${sold} AND ${dates('o')}
    WHERE p.deleted_at IS NULL AND p.status = 'approved' GROUP BY p.id, p.name
    ORDER BY demandScore DESC, totalQuantitySold DESC, p.id`;
  if (kind === 'gst') sql = `SELECT o.order_number, o.ordered_at, m.company_name AS seller,
    COALESCE(t.seller_gstin,m.gst_number) AS sellerGST,
    oi.product_name, oi.quantity, oi.item_total AS recordedSales, t.gst_rate AS gstRate, t.taxable_amount AS taxableAmount,
    t.cgst AS cgst, t.sgst AS sgst, t.utgst AS utgst, t.igst AS igst,
    CASE WHEN t.order_item_id IS NULL THEN 'Not recorded - not a GST filing report'
      ELSE 'Recorded item tax - excludes charge invoices; not a GST filing report' END AS taxStatus
    FROM orders o JOIN order_items oi ON oi.order_id = o.id LEFT JOIN order_item_taxes t ON t.order_item_id=oi.id
    JOIN manufacturers m ON m.id = oi.manufacturer_id WHERE ${sold} AND ${dates('o')} ORDER BY o.ordered_at, o.id, oi.id`;
  if (kind === 'financial') sql = `SELECT * FROM (
    SELECT CONVERT(o.order_number USING utf8mb4) COLLATE utf8mb4_unicode_ci AS reference,
    'order' AS recordType, o.ordered_at AS recordedAt, o.final_amount AS amount,
    o.discount_amount AS platformFundedDiscount, CONVERT(o.payment_status USING utf8mb4) COLLATE utf8mb4_unicode_ci AS status FROM orders o WHERE ${dates('o')}
    UNION ALL SELECT CAST(s.settlementId AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_ci, 'seller_settlement', s.createdAt, s.amount, 0,
    CONVERT(s.status USING utf8mb4) COLLATE utf8mb4_unicode_ci
    FROM settlements s WHERE ${dates('s', 'createdAt')}
    UNION ALL SELECT CAST(w.withdrawalId AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_ci, 'reseller_payout', w.createdAt, w.amount, 0,
    CONVERT(w.status USING utf8mb4) COLLATE utf8mb4_unicode_ci
    FROM withdrawals w WHERE ${dates('w', 'createdAt')} AND w.deletedAt IS NULL
    ) f ORDER BY recordedAt, recordType, reference`;
  return sequelize.query(`${sql} LIMIT :limit OFFSET :offset`, { replacements: params, type: QueryTypes.SELECT });
}

function csv(rows, columns) {
  const cell = (value) => {
    let text = value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value);
    if (typeof value === 'string' && /^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  return `${columns.map(cell).join(',')}\r\n${rows.map((row) => columns.map((key) => cell(row[key])).join(',')).join('\r\n')}\r\n`;
}
const reportColumns = {
  revenue: ['period','orderCount','totalRevenue','discounts','shippingFees','manufacturerRevenue','platformFees','skaarviRevenue','resellerCommissions'],
  sales: ['id','name','orderCount','totalQuantity','totalRevenue','manufacturerRevenue','platformFees','resellerCommissions'],
  growth: ['period','newUsers','newManufacturers','newResellers','newProducts','newOrders'],
  'product-demand': ['id','name','orderCount','totalQuantitySold','demandScore'],
  gst: ['order_number','ordered_at','seller','sellerGST','product_name','quantity','recordedSales','gstRate','taxableAmount','cgst','sgst','utgst','igst','taxStatus'],
  financial: ['reference','recordType','recordedAt','amount','platformFundedDiscount','status'],
};
module.exports = { report, kinds, csv, reportColumns };
