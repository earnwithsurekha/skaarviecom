const { HOMEPAGE_SECTIONS } = require('../config/homepageSections');

async function run() {
  const { sequelize } = require('../models');
  const apply = process.argv.includes('--apply');
  try {
    if (!apply) {
      console.log(`Preview: create homepage section tables if needed and add ${HOMEPAGE_SECTIONS.length} default sections without replacing existing settings.`);
      return;
    }

    const [productColumns] = await sequelize.query(`SELECT CHARACTER_SET_NAME, COLLATION_NAME
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'id'`);
    const productId = productColumns[0];
    if (!productId || !/^[a-z0-9_]+$/i.test(productId.CHARACTER_SET_NAME || '') ||
        !/^[a-z0-9_]+$/i.test(productId.COLLATION_NAME || '')) {
      throw new Error('Unable to determine products.id character set and collation');
    }
    const productIdType = `CHAR(36) CHARACTER SET ${productId.CHARACTER_SET_NAME} COLLATE ${productId.COLLATION_NAME} NOT NULL`;

    await sequelize.query(`CREATE TABLE IF NOT EXISTS homepage_sections (
      section_key VARCHAR(64) NOT NULL PRIMARY KEY,
      sort_order INT NOT NULL,
      is_visible BOOLEAN NOT NULL DEFAULT TRUE,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )`);
    await sequelize.query(`CREATE TABLE IF NOT EXISTS homepage_section_products (
      section_key VARCHAR(64) NOT NULL,
      product_id ${productIdType},
      sort_order INT NOT NULL,
      PRIMARY KEY (section_key, product_id),
      INDEX homepage_section_product_order (section_key, sort_order)
    )`);
    const [assignmentColumns] = await sequelize.query(`SELECT CHARACTER_SET_NAME, COLLATION_NAME
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'homepage_section_products' AND COLUMN_NAME = 'product_id'`);
    if (!assignmentColumns[0]) throw new Error('Homepage product assignment column is missing');
    if (assignmentColumns[0].CHARACTER_SET_NAME !== productId.CHARACTER_SET_NAME ||
        assignmentColumns[0].COLLATION_NAME !== productId.COLLATION_NAME) {
      await sequelize.query(`ALTER TABLE homepage_section_products MODIFY COLUMN product_id ${productIdType}`);
    }
    await sequelize.transaction(async (transaction) => {
      for (const [index, section] of HOMEPAGE_SECTIONS.entries()) {
        await sequelize.query(
          'INSERT IGNORE INTO homepage_sections (section_key, sort_order, is_visible) VALUES (:key, :sortOrder, 1)',
          { replacements: { key: section.key, sortOrder: index }, transaction }
        );
      }
    });
    console.log('Homepage section tables and defaults are ready; existing settings were retained.');
  } finally {
    await sequelize.close();
  }
}

if (require.main === module) {
  run().catch((error) => { console.error('Homepage section setup failed:', error.message); process.exitCode = 1; });
}

module.exports = { run };
