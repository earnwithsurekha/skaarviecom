const fs = require('node:fs');
const path = require('node:path');

async function run() {
  const sequelize = require('../config/database');
  try {
    if (!process.argv.includes('--apply')) {
      console.log('Preview: create seller profile review requests and ensure shared support tables exist.');
      return;
    }
    const [columns] = await sequelize.query(`SELECT CHARACTER_SET_NAME, COLLATION_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'manufacturers' AND COLUMN_NAME = 'id'`);
    const column = columns[0];
    if (!column || !/^[a-z0-9_]+$/i.test(column.CHARACTER_SET_NAME) || !/^[a-z0-9_]+$/i.test(column.COLLATION_NAME))
      throw new Error('Cannot determine manufacturer identifier collation');
    await sequelize.query(`CREATE TABLE IF NOT EXISTS seller_profile_requests (
      manufacturer_id CHAR(36) CHARACTER SET ${column.CHARACTER_SET_NAME} COLLATE ${column.COLLATION_NAME} PRIMARY KEY,
      changes JSON NOT NULL,
      status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
      admin_notes VARCHAR(1000) NULL,
      reviewed_by CHAR(36) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )`);
    const supportSql = fs.readFileSync(path.resolve(__dirname, '..', '..', 'docs', 'migration-add-support-tables.sql'), 'utf8');
    const statements = supportSql.match(/CREATE TABLE IF NOT EXISTS `support_(?:tickets|ticket_replies)`[\s\S]*?;/g);
    if (!statements || statements.length !== 2) throw new Error('Shared support table definitions missing');
    for (const statement of statements) await sequelize.query(statement);
    console.log('Seller dashboard tables are ready. Existing manufacturer details are unchanged.');
  } finally {
    await sequelize.close();
  }
}
if (require.main === module) run().catch((error) => {
  console.error('Seller dashboard setup failed:', error.message);
  process.exitCode = 1;
});
module.exports = { run };
