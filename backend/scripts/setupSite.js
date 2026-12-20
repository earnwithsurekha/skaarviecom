require('dotenv').config();
async function run() {
  const db = require('../config/database');
  try {
    if (!process.argv.includes('--apply')) { console.log('Preview: add approved site documents. No content is seeded or published.'); return; }
    if (!['localhost', '127.0.0.1', '::1'].includes(db.config.host) && !process.argv.includes('--production-approved'))
      throw new Error('Remote schema changes require separate production approval.');
    await db.query(`CREATE TABLE IF NOT EXISTS site_documents(
      slug VARCHAR(80) PRIMARY KEY,draft_body MEDIUMTEXT NOT NULL,published_body MEDIUMTEXT NULL,
      version CHAR(36) NULL,published_at DATETIME NULL,published_by CHAR(36) NULL,
      management_reference VARCHAR(500) NULL,legal_reference VARCHAR(500) NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    const [columns] = await db.query(`SELECT CHARACTER_SET_NAME,COLLATION_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='id'`);
    const column = columns[0];
    if (!column || !/^[a-z0-9_]+$/i.test(column.CHARACTER_SET_NAME) || !/^[a-z0-9_]+$/i.test(column.COLLATION_NAME)) throw new Error('Cannot determine consent owner identifier collation.');
    const userId = `CHAR(36) CHARACTER SET ${column.CHARACTER_SET_NAME} COLLATE ${column.COLLATION_NAME}`;
    await db.query(`CREATE TABLE IF NOT EXISTS marketing_consents(
      id CHAR(36) PRIMARY KEY,user_id ${userId} NULL UNIQUE,privacy_version CHAR(36) NULL,
      analytics BOOLEAN NOT NULL DEFAULT FALSE,advertising BOOLEAN NOT NULL DEFAULT FALSE,
      email BOOLEAN NOT NULL DEFAULT FALSE,whatsapp BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await db.query(`CREATE TABLE IF NOT EXISTS abandoned_carts(
      user_id ${userId} PRIMARY KEY,items JSON NOT NULL,updated_at DATETIME NOT NULL,
      checked_at DATETIME NULL,email_sent_at DATETIME NULL,whatsapp_sent_at DATETIME NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    for (const name of ['email_attempt_at', 'whatsapp_attempt_at']) {
      const [existing] = await db.query(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='abandoned_carts' AND COLUMN_NAME=?`, { replacements: [name] });
      if (!existing.length) await db.query(`ALTER TABLE abandoned_carts ADD COLUMN ${name} DATETIME NULL`);
    }
    console.log('Site document schema ready; no legal drafts or company details have been published.');
  } finally { await db.close(); }
}
if (require.main === module) run().catch((error) => { console.error('Site setup failed:', error.message); process.exitCode = 1; });
module.exports = { run };
