async function run() {
  const { sequelize } = require('../models');
  const { DataTypes } = require('sequelize');
  try {
    const queryInterface = sequelize.getQueryInterface();
    const columns = await queryInterface.describeTable('products');
    const apply = process.argv.includes('--apply');
    if (!columns.mrp && apply) {
      await queryInterface.addColumn('products', 'mrp', {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: true,
      });
    }
    console.log(columns.mrp ? 'Product MRP column already exists.' :
      apply ? 'Product MRP column added; existing products have no MRP.' :
        'Preview: add a nullable product MRP column.');
  } finally {
    await sequelize.close();
  }
}

if (require.main === module) {
  run().catch((error) => { console.error('Product MRP setup failed:', error.message); process.exitCode = 1; });
}

module.exports = { run };
