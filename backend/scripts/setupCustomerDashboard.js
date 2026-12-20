async function run() {
  const sequelize = require("../config/database");
  try {
    const [columns] =
      await sequelize.query(`SELECT TABLE_NAME, CHARACTER_SET_NAME, COLLATION_NAME
      FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME IN ('orders', 'customers') AND COLUMN_NAME = 'id'`);
    const idType = (table) => {
      const column = columns.find((item) => item.TABLE_NAME === table);
      if (
        !column ||
        !/^[a-z0-9_]+$/i.test(column.CHARACTER_SET_NAME || "") ||
        !/^[a-z0-9_]+$/i.test(column.COLLATION_NAME || "")
      ) {
        throw new Error(`Unable to determine ${table} ID collation`);
      }
      return `CHAR(36) CHARACTER SET ${column.CHARACTER_SET_NAME} COLLATE ${column.COLLATION_NAME} NOT NULL`;
    };
    const orderId = idType("orders");
    const customerId = idType("customers");
    if (!process.argv.includes("--apply")) {
      console.log(
        "Preview: create saved addresses and replacement requests; existing orders are unchanged.",
      );
      return;
    }
    await sequelize.query(`CREATE TABLE IF NOT EXISTS customer_addresses (
      id CHAR(36) NOT NULL PRIMARY KEY,
      customer_id ${customerId},
      label VARCHAR(50) NOT NULL,
      address JSON NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX customer_address_owner (customer_id, created_at)
    )`);
    await sequelize.query(`CREATE TABLE IF NOT EXISTS customer_replacements (
      id CHAR(36) NOT NULL PRIMARY KEY,
      order_id ${orderId},
      customer_id ${customerId},
      reason VARCHAR(1000) NOT NULL,
      status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
      admin_notes VARCHAR(1000) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY replacement_order (order_id),
      INDEX replacement_owner (customer_id, created_at)
    )`);
    await sequelize.query(
      `ALTER TABLE customer_addresses MODIFY customer_id ${customerId}`,
    );
    await sequelize.query(
      `ALTER TABLE customer_replacements MODIFY order_id ${orderId}, MODIFY customer_id ${customerId}`,
    );
    console.log("Customer dashboard tables are ready.");
  } finally {
    await sequelize.close();
  }
}

if (require.main === module) {
  run().catch((error) => {
    console.error("Customer dashboard setup failed:", error.message);
    process.exitCode = 1;
  });
}
module.exports = { run };
