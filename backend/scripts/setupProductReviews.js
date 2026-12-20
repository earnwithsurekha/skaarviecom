async function run() {
  const { sequelize } = require('../models');
  try {
    const [columns] = await sequelize.query(`SELECT TABLE_NAME, CHARACTER_SET_NAME, COLLATION_NAME
      FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
      AND ((TABLE_NAME = 'products' AND COLUMN_NAME = 'id') OR (TABLE_NAME = 'users' AND COLUMN_NAME = 'id'))`);
    const idType = (table) => {
      const column = columns.find((item) => item.TABLE_NAME === table);
      if (!column || !/^[a-z0-9_]+$/i.test(column.CHARACTER_SET_NAME || '') ||
          !/^[a-z0-9_]+$/i.test(column.COLLATION_NAME || '')) {
        throw new Error(`Unable to determine ${table} ID collation`);
      }
      return `CHAR(36) CHARACTER SET ${column.CHARACTER_SET_NAME} COLLATE ${column.COLLATION_NAME} NOT NULL`;
    };
    const productId = idType('products');
    const userId = idType('users');
    if (!process.argv.includes('--apply')) {
      console.log('Preview: create the product reviews table if it does not exist.');
      return;
    }
    await sequelize.query(`CREATE TABLE IF NOT EXISTS product_reviews (
      id CHAR(36) NOT NULL PRIMARY KEY,
      product_id ${productId},
      user_id ${userId},
      rating TINYINT UNSIGNED NOT NULL,
      comment VARCHAR(1000) NOT NULL,
      status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY product_review_author (product_id, user_id),
      INDEX product_review_public (product_id, status, created_at),
      INDEX product_review_moderation (status, created_at)
    )`);
    console.log('Product review table is ready; existing reviews were retained.');
  } finally {
    await sequelize.close();
  }
}

if (require.main === module) {
  run().catch((error) => { console.error('Product review setup failed:', error.message); process.exitCode = 1; });
}

module.exports = { run };
