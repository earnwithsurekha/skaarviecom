require('dotenv').config();
async function run() {
  const db = require('../config/database');
  try {
    const email = process.env.ADMIN_BOOTSTRAP_EMAIL;
    const password = process.env.ADMIN_BOOTSTRAP_PASSWORD;
    if (!process.argv.includes('--apply') || !email || typeof password !== 'string' || password.length < 12)
      throw new Error('Provide an existing administrator email and a unique password of at least 12 characters through local environment variables, then use --apply.');
    const bcrypt = require('bcryptjs');
    const { QueryTypes } = require('sequelize');
    await db.transaction(async (transaction) => {
      const [user] = await db.query("SELECT id FROM users WHERE email=? AND role IN ('admin','staff') AND is_active=1 FOR UPDATE",
        { replacements: [email], transaction, type: QueryTypes.SELECT });
      if (!user) throw new Error('An existing active administrator or staff account is required.');
      await db.query('UPDATE users SET password=?,updated_at=NOW() WHERE id=?',
        { replacements: [await bcrypt.hash(password, 12), user.id], transaction });
      await db.query('UPDATE admin_auth_sessions SET revoked_at=NOW() WHERE user_id=? AND revoked_at IS NULL',
        { replacements: [user.id], transaction });
      await db.query('UPDATE admin_login_challenges SET consumed_at=NOW() WHERE user_id=? AND consumed_at IS NULL',
        { replacements: [user.id], transaction });
    });
    console.log('Password updated; prior administrator sessions and challenges revoked. Email verification is still mandatory.');
  } finally { await db.close(); }
}
if (require.main === module) run().catch((error) => { console.error('Password setup failed:', error.message); process.exitCode = 1; });
module.exports = { run };
