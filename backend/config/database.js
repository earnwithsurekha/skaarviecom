const { Sequelize } = require('sequelize');
const fs = require('node:fs');
require('dotenv').config();
if (process.env.NODE_ENV === 'production' && /\.rds\.amazonaws\.com$/.test(process.env.DB_HOST || '') && !process.env.DB_SSL_CA_FILE)
  throw new Error('Production RDS requires a verified CA bundle through DB_SSL_CA_FILE.');

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 3306,
    dialect: 'mysql',
    logging: process.env.NODE_ENV === 'development' ? console.log : false,
    pool: {
      max: 10,
      min: 0,
      acquire: 30000,
      idle: 10000
    },
    define: {
      timestamps: true,
      underscored: true,
      freezeTableName: true
    },
    dialectOptions: {
      charset: 'utf8mb4',
      collate: 'utf8mb4_unicode_ci',
      ...(process.env.DB_SSL_CA_FILE && { ssl: { ca: fs.readFileSync(process.env.DB_SSL_CA_FILE, 'utf8'), rejectUnauthorized: true, verifyIdentity: true } }),
    }
  }
);

const testConnection = async () => {
  try {
    await sequelize.authenticate();
    console.log('✅ Database connection established successfully');
  } catch (error) {
    console.error('⚠️  Database connection failed:', error.message);
    console.log('⚠️  Server will run without database. Please configure MySQL to enable full functionality.');
    // Don't exit - allow server to run for UI testing
  }
};

testConnection();

module.exports = sequelize;
