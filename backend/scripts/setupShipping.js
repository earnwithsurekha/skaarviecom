require('dotenv').config();
async function run() {
  const db = require('../config/database');
  try {
    if (!process.argv.includes('--apply')) { console.log('Preview: add shipment intents, carrier tracking and warehouse return receipts.'); return; }
    if (!['localhost', '127.0.0.1', '::1'].includes(db.config.host) && !process.argv.includes('--production-approved')) throw new Error('Remote schema changes require separate production approval.');
    const [columns] = await db.query(`SELECT CHARACTER_SET_NAME,COLLATION_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='id'`);
    const column = columns[0];
    if (!column || !/^[a-z0-9_]+$/i.test(column.CHARACTER_SET_NAME) || !/^[a-z0-9_]+$/i.test(column.COLLATION_NAME)) throw new Error('Cannot determine order identifier collation.');
    const orderId = `CHAR(36) CHARACTER SET ${column.CHARACTER_SET_NAME} COLLATE ${column.COLLATION_NAME}`;
    const [manufacturers] = await db.query(`SELECT CHARACTER_SET_NAME,COLLATION_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='manufacturers' AND COLUMN_NAME='id'`);
    const manufacturer = manufacturers[0];
    if (!manufacturer || !/^[a-z0-9_]+$/i.test(manufacturer.CHARACTER_SET_NAME) || !/^[a-z0-9_]+$/i.test(manufacturer.COLLATION_NAME)) throw new Error('Cannot determine seller identifier collation.');
    const manufacturerId = `CHAR(36) CHARACTER SET ${manufacturer.CHARACTER_SET_NAME} COLLATE ${manufacturer.COLLATION_NAME}`;
    await db.query(`CREATE TABLE IF NOT EXISTS fulfillment_shipments(
      id CHAR(36) PRIMARY KEY,order_id ${orderId} NOT NULL,manufacturer_id ${manufacturerId} NOT NULL,
      kind ENUM('forward','return') NOT NULL,merchant_reference CHAR(32) NOT NULL UNIQUE,
      provider_order_id BIGINT NULL UNIQUE,shipment_id BIGINT NULL UNIQUE,status VARCHAR(80) NOT NULL,
      awb VARCHAR(100) NULL,courier_id INT NOT NULL,courier_name VARCHAR(150) NULL,
      quoted_cost DECIMAL(12,2) NULL,actual_cost DECIMAL(12,2) NULL,cost_reference VARCHAR(200) NULL,
      cod_expected DECIMAL(12,2) NOT NULL DEFAULT 0,cod_remitted DECIMAL(12,2) NULL,cod_reference VARCHAR(200) NULL,
      pickup_state ENUM('not_requested','unknown','requested') NOT NULL DEFAULT 'not_requested',
      awb_state ENUM('not_requested','unknown','assigned') NOT NULL DEFAULT 'not_requested',
      eta VARCHAR(40) NULL,tracking_events JSON NULL,checked_at DATETIME NULL,created_by CHAR(36) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(order_id,manufacturer_id,kind)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    const [awbColumns] = await db.query(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='fulfillment_shipments' AND COLUMN_NAME='awb_state'`);
    if (!awbColumns.length) await db.query("ALTER TABLE fulfillment_shipments ADD COLUMN awb_state ENUM('not_requested','unknown','assigned') NOT NULL DEFAULT 'not_requested'");
    await db.query(`CREATE TABLE IF NOT EXISTS return_receipts(
      order_id ${orderId} PRIMARY KEY,reference VARCHAR(200) NOT NULL,received_by CHAR(36) NOT NULL,
      received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log('Shipping and warehouse receipt schema ready.');
  } finally { await db.close(); }
}
if (require.main === module) run().catch((error) => { console.error('Shipping setup failed:', error.message); process.exitCode = 1; });
module.exports = { run };
