async function run() {
  const sequelize = require('../config/database');
  try {
    if (!process.argv.includes('--apply')) {
      console.log('Preview: add staff role, admin staff/activity/coupon tables and order coupon snapshot. No existing rows are changed.');
      return;
    }
    const [columns] = await sequelize.query(`SELECT COLUMN_TYPE, COLUMN_DEFAULT, IS_NULLABLE FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'`);
    const roleType = columns[0]?.COLUMN_TYPE;
    if (!/^enum\('[a-z_]+'(,'[a-z_]+')*\)$/i.test(roleType || '')) throw new Error('Unexpected users role definition');
    const roleDefault = columns[0].COLUMN_DEFAULT;
    if (roleDefault !== null && !/^[a-z_]+$/.test(roleDefault)) throw new Error('Unexpected default user role');
    if (!roleType.includes("'staff'"))
      await sequelize.query(`ALTER TABLE users MODIFY role ${roleType.slice(0, -1)},'staff') ${columns[0].IS_NULLABLE === 'YES' ? 'NULL' : 'NOT NULL'} ${roleDefault !== null ? `DEFAULT '${roleDefault}'` : ''}`);
    const [identifiers] = await sequelize.query(`SELECT CHARACTER_SET_NAME, COLLATION_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'id'`);
    const identifier = identifiers[0];
    if (!identifier || !/^[a-z0-9_]+$/i.test(identifier.CHARACTER_SET_NAME) || !/^[a-z0-9_]+$/i.test(identifier.COLLATION_NAME))
      throw new Error('Cannot determine user identifier collation');
    await sequelize.query(`CREATE TABLE IF NOT EXISTS admin_staff (
      user_id CHAR(36) CHARACTER SET ${identifier.CHARACTER_SET_NAME} COLLATE ${identifier.COLLATION_NAME} PRIMARY KEY,
      staff_role ENUM('Operations','Finance','Catalogue','Support') NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await sequelize.query(`CREATE TABLE IF NOT EXISTS admin_activity_logs (
      id CHAR(36) PRIMARY KEY, actor_id CHAR(36) NOT NULL, actor_role VARCHAR(50) NOT NULL,
      method VARCHAR(10) NOT NULL, path VARCHAR(500) NOT NULL, response_status SMALLINT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_admin_activity_date (created_at), INDEX idx_admin_activity_actor (actor_id, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await sequelize.query(`CREATE TABLE IF NOT EXISTS admin_coupons (
      id CHAR(36) PRIMARY KEY, code VARCHAR(40) NOT NULL UNIQUE,
      discount_type ENUM('fixed','percentage') NOT NULL, discount_value DECIMAL(12,2) NOT NULL,
      minimum_spend DECIMAL(12,2) NOT NULL DEFAULT 0, expires_at DATETIME NULL,
      is_active BOOLEAN NOT NULL DEFAULT FALSE,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    const [couponColumns] = await sequelize.query(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'coupon_code'`);
    if (!couponColumns.length) await sequelize.query('ALTER TABLE orders ADD COLUMN coupon_code VARCHAR(40) NULL');
    const [sellerColumns] = await sequelize.query(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'manufacturers' AND COLUMN_NAME = 'suspension_reason'`);
    if (!sellerColumns.length) await sequelize.query('ALTER TABLE manufacturers ADD COLUMN suspension_reason TEXT NULL');
    console.log('Admin dashboard schema is ready; existing financial calculations and user roles are preserved.');
  } finally { await sequelize.close(); }
}
if (require.main === module) run().catch((error) => {
  console.error('Admin dashboard setup failed:', error.message);
  process.exitCode = 1;
});
module.exports = { run };
