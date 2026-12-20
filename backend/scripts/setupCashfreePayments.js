function extendCheck(clause, column, value) {
  const normalized = clause
    .replace(/\\'/g, "'")
    .replace(/_[a-z0-9]+(?=')/gi, '');
  const pattern = new RegExp(
    '^\\(`?' +
      column +
      "`?\\s+in\\s*\\('[a-z_]+'(?:\\s*,\\s*'[a-z_]+')*\\)\\)$",
    'i',
  );
  if (!pattern.test(normalized))
    throw new Error(`Unexpected ${column} check constraint`);
  if (normalized.includes(`'${value}'`)) return null;
  return normalized.replace(/\)\)$/, `,'${value}'))`);
}
async function run() {
  const db = require('../config/database');
  try {
    if (!process.argv.includes('--apply')) {
      console.log(
        'Preview: add Cashfree payment/refund/webhook ledgers, checkout idempotency and GST snapshots/invoices. No existing payments are changed.',
      );
      return;
    }
    const [identifiers] =
      await db.query(`SELECT CHARACTER_SET_NAME, COLLATION_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='id'`);
    const id = identifiers[0];
    if (
      !id ||
      !/^[a-z0-9_]+$/i.test(id.CHARACTER_SET_NAME) ||
      !/^[a-z0-9_]+$/i.test(id.COLLATION_NAME)
    )
      throw new Error('Cannot determine order identifier collation');
    const identifier = `CHAR(36) CHARACTER SET ${id.CHARACTER_SET_NAME} COLLATE ${id.COLLATION_NAME}`;
    const [methods] =
      await db.query(`SELECT COLUMN_TYPE, COLUMN_DEFAULT, IS_NULLABLE FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='payment_method'`);
    const method = methods[0];
    const enumType =
      method && /^enum\('[a-z_]+'(,'[a-z_]+')*\)$/i.test(method.COLUMN_TYPE);
    const stringType =
      method && /^(?:var)?char\((\d+)\)$/i.exec(method.COLUMN_TYPE);
    if (!enumType && !(stringType && Number(stringType[1]) >= 8))
      throw new Error('Unexpected payment method schema');
    if (
      method.COLUMN_DEFAULT !== null &&
      !/^[a-z_]+$/.test(method.COLUMN_DEFAULT)
    )
      throw new Error('Unexpected payment method default');
    if (enumType && !method.COLUMN_TYPE.includes("'cashfree'"))
      await db.query(`ALTER TABLE orders MODIFY payment_method
      ${method.COLUMN_TYPE.slice(0, -1)},'cashfree') ${method.IS_NULLABLE === 'YES' ? 'NULL' : 'NOT NULL'}
      ${method.COLUMN_DEFAULT !== null ? `DEFAULT '${method.COLUMN_DEFAULT}'` : ''}`);
    const [checks] =
      await db.query(`SELECT tc.CONSTRAINT_NAME,cc.CHECK_CLAUSE FROM information_schema.TABLE_CONSTRAINTS tc
      JOIN information_schema.CHECK_CONSTRAINTS cc ON cc.CONSTRAINT_SCHEMA=tc.CONSTRAINT_SCHEMA AND cc.CONSTRAINT_NAME=tc.CONSTRAINT_NAME
      WHERE tc.TABLE_SCHEMA=DATABASE() AND tc.TABLE_NAME='orders' AND tc.CONSTRAINT_TYPE='CHECK'`);
    for (const constraint of checks)
      for (const [column, value] of [
        ['payment_method', 'cashfree'],
        ['order_status', 'accepted'],
      ]) {
        if (!constraint.CHECK_CLAUSE.includes(column)) continue;
        if (!/^[a-z0-9_]+$/i.test(constraint.CONSTRAINT_NAME))
          throw new Error('Unexpected order constraint name');
        const extended = extendCheck(constraint.CHECK_CLAUSE, column, value);
        if (extended)
          await db.query(`ALTER TABLE orders DROP CHECK \`${constraint.CONSTRAINT_NAME}\`,
        ADD CONSTRAINT \`${constraint.CONSTRAINT_NAME}\` CHECK (${extended})`);
      }
    const [columns] = await db.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders'`,
    );
    for (const [name, definition] of [
      ['checkout_key', 'CHAR(36) NULL'],
      ['checkout_hash', 'CHAR(64) NULL'],
      ['gst_snapshot', 'JSON NULL'],
    ])
      if (!columns.some((column) => column.COLUMN_NAME === name))
        await db.query(`ALTER TABLE orders ADD COLUMN ${name} ${definition}`);
    const [indexes] = await db.query(
      `SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND INDEX_NAME='idx_order_checkout_key'`,
    );
    if (!indexes.length)
      await db.query(
        'ALTER TABLE orders ADD UNIQUE INDEX idx_order_checkout_key (customer_id, checkout_key)',
      );
    await db.query(`CREATE TABLE IF NOT EXISTS cashfree_orders (
      order_id ${identifier} PRIMARY KEY, gateway_order_id VARCHAR(45) NOT NULL UNIQUE,
      gateway_environment VARCHAR(10) NOT NULL DEFAULT 'sandbox',
      idempotency_key CHAR(36) NOT NULL UNIQUE, request_payload JSON NOT NULL,
      payment_session_id TEXT NULL, gateway_status VARCHAR(40) NOT NULL DEFAULT 'CREATING',
      expected_amount DECIMAL(12,2) NOT NULL, remote_amount DECIMAL(12,2) NULL,
      reconciliation_status VARCHAR(40) NOT NULL DEFAULT 'unchecked', error_code VARCHAR(80) NULL,
      notification_pending BOOLEAN NOT NULL DEFAULT TRUE,
      notification_claimed_at DATETIME NULL,
      expires_at DATETIME NULL, checked_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await db.query(`CREATE TABLE IF NOT EXISTS cashfree_payments (
      payment_id VARCHAR(100) PRIMARY KEY, order_id ${identifier} NOT NULL,
      status VARCHAR(40) NOT NULL, amount DECIMAL(12,2) NOT NULL, currency CHAR(3) NOT NULL,
      payment_group VARCHAR(50) NULL, error_code VARCHAR(100) NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_cashfree_payment_order (order_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await db.query(`CREATE TABLE IF NOT EXISTS cashfree_refunds (
      id CHAR(36) PRIMARY KEY, order_id ${identifier} NOT NULL UNIQUE,
      refund_id VARCHAR(40) NOT NULL UNIQUE, idempotency_key CHAR(36) NOT NULL UNIQUE,
      amount DECIMAL(12,2) NOT NULL, status VARCHAR(40) NOT NULL DEFAULT 'REQUESTED',
      note VARCHAR(100) NOT NULL, gateway_refund_id VARCHAR(100) NULL, arn VARCHAR(100) NULL,
      error_code VARCHAR(100) NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      checked_at DATETIME NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    const [refundChecks] =
      await db.query(`SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
      AND TABLE_NAME='cashfree_refunds' AND COLUMN_NAME='checked_at'`);
    if (!refundChecks.length)
      await db.query(
        'ALTER TABLE cashfree_refunds ADD COLUMN checked_at DATETIME NULL',
      );
    await db.query(`CREATE TABLE IF NOT EXISTS cashfree_webhooks (
      event_key CHAR(64) PRIMARY KEY, gateway_order_id VARCHAR(45) NOT NULL,
      event_type VARCHAR(60) NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'received',
      received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, processed_at DATETIME NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await db.query(`CREATE TABLE IF NOT EXISTS gst_invoices (
      id CHAR(36) PRIMARY KEY,
      order_id ${identifier} NOT NULL, supplier_id VARCHAR(36) NOT NULL,
      invoice_number VARCHAR(16) NULL UNIQUE, snapshot JSON NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE INDEX idx_gst_invoice_order_supplier (order_id,supplier_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await db.query(`CREATE TABLE IF NOT EXISTS gst_invoice_sequences (
      financial_year CHAR(4) NOT NULL, supplier_id VARCHAR(36) NOT NULL, counter INT UNSIGNED NOT NULL DEFAULT 0,
      PRIMARY KEY (financial_year,supplier_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    const [itemIdentifiers] =
      await db.query(`SELECT CHARACTER_SET_NAME, COLLATION_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_items' AND COLUMN_NAME='id'`);
    const item = itemIdentifiers[0];
    if (
      !item ||
      !/^[a-z0-9_]+$/i.test(item.CHARACTER_SET_NAME) ||
      !/^[a-z0-9_]+$/i.test(item.COLLATION_NAME)
    )
      throw new Error('Cannot determine item identifier collation');
    await db.query(`CREATE TABLE IF NOT EXISTS order_item_taxes (
      order_item_id CHAR(36) CHARACTER SET ${item.CHARACTER_SET_NAME} COLLATE ${item.COLLATION_NAME} PRIMARY KEY,
      gst_rate DECIMAL(5,2) NOT NULL, hsn VARCHAR(8) NOT NULL, seller_gstin CHAR(15) NOT NULL,
      taxable_amount DECIMAL(12,2) NOT NULL, cgst DECIMAL(12,2) NOT NULL, sgst DECIMAL(12,2) NOT NULL,
      utgst DECIMAL(12,2) NOT NULL, igst DECIMAL(12,2) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log(
      'Cashfree/GST schema ready. Existing payment statuses, prices and financial calculations are unchanged.',
    );
  } finally {
    await db.close();
  }
}
if (require.main === module)
  run().catch((error) => {
    console.error('Cashfree setup failed:', error.message);
    process.exitCode = 1;
  });
module.exports = { run, extendCheck };
