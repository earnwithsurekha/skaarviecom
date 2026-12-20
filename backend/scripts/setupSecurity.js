require('dotenv').config();
async function run() {
  const db = require('../config/database');
  try {
    if (!process.argv.includes('--apply')) {
      console.log('Preview: add administrator email challenges and revocable MFA sessions; existing rows remain unchanged.');
      return;
    }
    if (!['localhost', '127.0.0.1', '::1'].includes(db.config.host) && !process.argv.includes('--production-approved'))
      throw new Error('Remote schema changes require separate production approval.');
    const [columns] = await db.query(`SELECT CHARACTER_SET_NAME,COLLATION_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='id'`);
    const column = columns[0];
    if (!column || !/^[a-z0-9_]+$/i.test(column.CHARACTER_SET_NAME) || !/^[a-z0-9_]+$/i.test(column.COLLATION_NAME))
      throw new Error('Cannot determine user identifier collation.');
    const userId = `CHAR(36) CHARACTER SET ${column.CHARACTER_SET_NAME} COLLATE ${column.COLLATION_NAME}`;
    await db.query(`CREATE TABLE IF NOT EXISTS admin_login_challenges(
      id CHAR(36) PRIMARY KEY,user_id ${userId} NOT NULL,credential_hash CHAR(64) NOT NULL,
      otp_hash CHAR(64) NOT NULL,attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,expires_at DATETIME NOT NULL,consumed_at DATETIME NULL,
      INDEX idx_mfa_user(user_id,created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await db.query(`CREATE TABLE IF NOT EXISTS admin_auth_sessions(
      id CHAR(36) PRIMARY KEY,user_id ${userId} NOT NULL,credential_hash CHAR(64) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,expires_at DATETIME NOT NULL,revoked_at DATETIME NULL,
      INDEX idx_mfa_session_user(user_id,expires_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    const [otpColumns] = await db.query(`SELECT COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='otp_verifications' AND COLUMN_NAME='otp_code'`);
    if (!otpColumns[0] || !/^varchar\((6|64)\)$/i.test(otpColumns[0].COLUMN_TYPE) || otpColumns[0].COLUMN_DEFAULT !== null)
      throw new Error('Unexpected OTP column definition.');
    if (/^varchar\(6\)$/i.test(otpColumns[0].COLUMN_TYPE))
      await db.query(`ALTER TABLE otp_verifications MODIFY otp_code VARCHAR(64) ${otpColumns[0].IS_NULLABLE === 'YES' ? 'NULL' : 'NOT NULL'}`);
    const [proof] = await db.query(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='email_verified_hash'`);
    if (!proof.length) await db.query('ALTER TABLE users ADD COLUMN email_verified_hash CHAR(64) NULL');
    console.log('Administrator MFA schema is ready.');
  } finally { await db.close(); }
}
if (require.main === module) run().catch((error) => { console.error('Security setup failed:', error.message); process.exitCode = 1; });
module.exports = { run };
