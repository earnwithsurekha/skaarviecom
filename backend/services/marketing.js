const { randomUUID, createHash } = require('node:crypto');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const { QueryTypes } = require('sequelize');
const db = require('../config/database');
const content = require('./siteContent');
const { verifyToken } = require('../utils/jwt');
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const select = (sql, replacements) => db.query(sql, { replacements, type: QueryTypes.SELECT });
const write = (sql, replacements) => db.query(sql, { replacements });
const digest = (value) => createHash('sha256').update(value).digest('hex');
async function account(token) {
  if (!token) return null;
  let claims;
  try { claims = verifyToken(token); } catch { throw fail('Sign in again to manage account preferences.', 401); }
  await require('./adminMfa').verifySession(claims);
  const [user] = await select('SELECT id,email,mobile,email_verified_hash=SHA2(LOWER(TRIM(email)),256) AS is_verified FROM users WHERE id=? AND is_active=1', [claims.id || claims.userId]);
  if (!user) throw fail('Sign in again to manage account preferences.', 401);
  return user;
}
async function configuration() {
  const site = await content.configuration();
  return { privacyVersion: site.privacyVersion, ga4Id: site.privacyVersion && site.analyticsConfigured ? process.env.GA4_MEASUREMENT_ID : null,
    pixelId: site.privacyVersion && site.advertisingConfigured ? process.env.META_PIXEL_ID : null,
    capiConfigured: Boolean(site.privacyVersion && site.advertisingConfigured && process.env.META_CONVERSION_ACCESS_TOKEN) };
}
async function consent(input, token) {
  const config = await configuration();
  const user = await account(token);
  const choices = {};
  for (const key of ['analytics', 'advertising', 'email', 'whatsapp']) {
    if (typeof input[key] !== 'boolean') throw fail('Choose each optional consent preference.');
    choices[key] = input[key];
  }
  if (Object.values(choices).some(Boolean) && !config.privacyVersion) throw fail('Optional marketing awaits an approved privacy policy.', 409);
  if ((choices.email || choices.whatsapp) && (!user || !user.is_verified)) throw fail('Verify your account email using email-code login before enabling marketing messages.', 409);
  if (choices.whatsapp && !/^(?:91)?[6-9]\d{9}$/.test(String(user.mobile).replace(/\D/g, ''))) throw fail('A valid registered phone number is required for WhatsApp consent.');
  let [existing] = user ? await select('SELECT id FROM marketing_consents WHERE user_id=?', [user.id]) : [];
  if (!user && input.receiptToken) {
    let receipt;
    try { receipt = jwt.verify(input.receiptToken, process.env.JWT_SECRET, { ignoreExpiration: true }); }
    catch { throw fail('Prior consent receipt could not be verified.'); }
    if (receipt.token_use !== 'marketing_consent') throw fail('Invalid consent receipt.');
    [existing] = await select('SELECT id FROM marketing_consents WHERE id=? AND user_id IS NULL', [receipt.consent_id]);
    if (!existing) throw fail('Sign in to update account consent.', 401);
  }
  const id = existing?.id || randomUUID();
  await write(`INSERT INTO marketing_consents(id,user_id,privacy_version,analytics,advertising,email,whatsapp)
    VALUES(?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE privacy_version=VALUES(privacy_version),analytics=VALUES(analytics),
    advertising=VALUES(advertising),email=VALUES(email),whatsapp=VALUES(whatsapp),updated_at=NOW()`,
  [id, user?.id || null, config.privacyVersion, choices.analytics, choices.advertising, choices.email, choices.whatsapp]);
  const [stored] = await select('SELECT * FROM marketing_consents WHERE id=? OR user_id=?', [id, user?.id || null]);
  if (!stored) throw fail('Consent persistence could not be confirmed.', 503);
  return { analytics: Boolean(stored.analytics), advertising: Boolean(stored.advertising), email: Boolean(stored.email), whatsapp: Boolean(stored.whatsapp), privacyVersion: stored.privacy_version,
    receiptToken: jwt.sign({ token_use: 'marketing_consent', consent_id: stored.id }, process.env.JWT_SECRET, { expiresIn: '180d' }) };
}
async function currentConsent(receipt, token) {
  let claims;
  try { claims = jwt.verify(receipt, process.env.JWT_SECRET); } catch { throw fail('Consent receipt expired. Update preferences.', 409); }
  if (claims.token_use !== 'marketing_consent') throw fail('Invalid consent receipt.');
  const [row] = await select('SELECT * FROM marketing_consents WHERE id=?', [claims.consent_id]);
  const config = await configuration();
  if (!row || row.privacy_version !== config.privacyVersion || !config.privacyVersion) throw fail('Renew consent for the current approved privacy policy.', 409);
  const user = await account(token);
  if (row.user_id && row.user_id !== user?.id) throw fail('Sign in to the account that owns these preferences.', 401);
  return { row, user, config };
}
async function event(input, token) {
  const { row, user, config } = await currentConsent(input.receiptToken, token);
  if (!row.advertising || !config.capiConfigured) throw fail('Advertising conversion tracking is disabled or not consented.', 409);
  if (!['PageView', 'ViewContent', 'AddToCart', 'Purchase'].includes(input.name)) throw fail('Invalid marketing event.');
  const data = { event_name: input.name, event_time: Math.floor(Date.now() / 1000), action_source: 'website', user_data: {} };
  if (user?.is_verified) data.user_data.em = [digest(user.email.trim().toLowerCase())];
  for (const key of ['fbp', 'fbc']) if (typeof input[key] === 'string' && /^fb\.\d\.\d{10,16}\.[A-Za-z0-9_-]{1,200}$/.test(input[key])) data.user_data[key] = input[key];
  if (!Object.keys(data.user_data).length) throw fail('No consented conversion identifiers are available.', 422);
  const siteOrigin = require('./storefrontSeo').origin();
  data.event_source_url = `${siteOrigin}/`;
  if (input.name === 'Purchase') {
    if (!user) throw fail('Sign in to confirm the purchase event.', 401);
    const [order] = await select(`SELECT o.id,o.final_amount FROM orders o JOIN customers c ON c.id=o.customer_id
      WHERE o.id=? AND c.user_id=? AND o.payment_status='paid'`, [input.orderId, user.id]);
    if (!order) throw fail('A verified paid order owned by this account is required.', 409);
    data.event_id = `order:${order.id}:paid`;
    data.custom_data = { currency: 'INR', value: Number(order.final_amount) };
  } else {
    if (!/^[a-f0-9-]{36}$/i.test(input.eventId || '')) throw fail('A valid event identity is required.');
    data.event_id = input.eventId;
    if (input.name !== 'PageView') {
      const [product] = await require('./storefrontSeo').products(input.productId);
      if (!product) throw fail('Approved product not found.', 404);
      data.event_source_url = require('./storefrontSeo').describe(product).url;
      data.custom_data = { content_ids: [product.id], content_type: 'product', currency: 'INR', value: Number(product.selling_price) };
    }
  }
  const response = await axios.post(`https://graph.facebook.com/v23.0/${process.env.META_PIXEL_ID}/events`,
    { data: [data] }, { headers: { Authorization: `Bearer ${process.env.META_CONVERSION_ACCESS_TOKEN}` }, timeout: 15000, maxRedirects: 0 });
  if (response.data?.events_received !== 1) throw fail('Conversion submission was not confirmed.', 503);
  return { eventId: data.event_id };
}
async function saveCart(input, token) {
  const { row, user } = await currentConsent(input.receiptToken, token);
  if (!user || (!row.email && !row.whatsapp)) throw fail('Account marketing consent is required to save reminder carts.', 409);
  if (!Array.isArray(input.items) || input.items.length > 100 || input.items.some((item) => typeof item.productId !== 'string' || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000))
    throw fail('Invalid reminder cart.');
  const items = input.items.map((item) => ({ productId: item.productId, quantity: item.quantity }));
  await write(`INSERT INTO abandoned_carts(user_id,items,updated_at) VALUES(?,?,NOW())
    ON DUPLICATE KEY UPDATE items=VALUES(items),updated_at=NOW()`, [user.id, JSON.stringify(items)]);
}
async function remind(userId) {
  const config = await configuration();
  const [row] = await select(`SELECT a.*,u.email AS address,u.mobile,u.email_verified_hash=SHA2(LOWER(TRIM(u.email)),256) AS is_verified,c.email,c.whatsapp,c.privacy_version
    FROM abandoned_carts a JOIN users u ON u.id=a.user_id JOIN marketing_consents c ON c.user_id=u.id
    WHERE a.user_id=? AND u.is_active=1`, [userId]);
  if (!row || !row.is_verified || row.privacy_version !== config.privacyVersion || !config.privacyVersion) return;
  const items = typeof row.items === 'string' ? JSON.parse(row.items) : row.items;
  if (!items.length) return;
  const [purchase] = await select('SELECT o.id FROM orders o JOIN customers c ON c.id=o.customer_id WHERE c.user_id=? AND o.created_at>=? LIMIT 1', [userId, row.updated_at]);
  if (purchase) return;
  const url = `${require('./storefrontSeo').origin()}/cart`;
  const daily = (date) => !date || Date.now() - new Date(date).getTime() >= 86400000;
  const eligible = async (channel) => {
    const [current] = await select(`SELECT c.email,c.whatsapp FROM marketing_consents c JOIN users u ON u.id=c.user_id
      WHERE c.user_id=? AND c.privacy_version=? AND u.is_active=1 AND u.email_verified_hash=SHA2(LOWER(TRIM(u.email)),256)
      AND u.email=? AND u.mobile=?`, [userId, config.privacyVersion, row.address, row.mobile]);
    return Boolean(current?.[channel]);
  };
  const claim = async (channel) => {
    // A persisted daily attempt prevents duplicate sends across processes and uncertain provider outcomes.
    const [, changed] = await db.query(`UPDATE abandoned_carts a JOIN users u ON u.id=a.user_id
      JOIN marketing_consents c ON c.user_id=u.id SET a.${channel}_attempt_at=NOW()
      WHERE a.user_id=? AND c.${channel}=1 AND c.privacy_version=? AND u.is_active=1
      AND u.email_verified_hash=SHA2(LOWER(TRIM(u.email)),256) AND u.email=? AND u.mobile=?
      AND a.updated_at<DATE_SUB(NOW(),INTERVAL 1 HOUR)
      AND (a.${channel}_sent_at IS NULL OR a.${channel}_sent_at<=DATE_SUB(NOW(),INTERVAL 1 DAY))
      AND (a.${channel}_attempt_at IS NULL OR a.${channel}_attempt_at<=DATE_SUB(NOW(),INTERVAL 1 DAY))
      AND NOT EXISTS(SELECT 1 FROM orders o JOIN customers customer ON customer.id=o.customer_id
        WHERE customer.user_id=a.user_id AND o.created_at>=a.updated_at)`,
    { replacements: [userId, config.privacyVersion, row.address, row.mobile], type: QueryTypes.UPDATE });
    return changed === 1;
  };
  if (row.email && daily(row.email_sent_at) && await eligible('email')) {
    if (!process.env.EMAIL_HOST || !process.env.EMAIL_USER || !process.env.EMAIL_PASSWORD) throw fail('Marketing email is not configured.', 503);
    if (await claim('email') && await eligible('email')) {
      await require('../utils/email').sendEmail({ to: row.address, subject: 'Your Skaarvi Shop cart', text: `You left items in your cart. Review current prices and availability: ${url}\nManage optional messages in the website privacy preferences.`,
        html: `<p>You left items in your cart.</p><p><a href="${url}">Review current prices and availability</a></p><p>Manage optional messages in the website privacy preferences.</p>` });
      await write('UPDATE abandoned_carts SET email_sent_at=NOW() WHERE user_id=?', [userId]);
    }
  }
  if (row.whatsapp && daily(row.whatsapp_sent_at) && await eligible('whatsapp')) {
    if (!/^\d{5,30}$/.test(process.env.WHATSAPP_PHONE_NUMBER_ID || '') || !process.env.WHATSAPP_ACCESS_TOKEN || !/^[a-z0-9_]{1,512}$/.test(process.env.WHATSAPP_ABANDONED_CART_TEMPLATE || '') || !/^[a-z]{2}(?:_[A-Z]{2})?$/.test(process.env.WHATSAPP_TEMPLATE_LANGUAGE || ''))
      throw fail('An approved WhatsApp template and business credentials are required.', 503);
    if (!await claim('whatsapp') || !await eligible('whatsapp')) return;
    const phone = String(row.mobile).replace(/\D/g, '').replace(/^(?=\d{10}$)/, '91');
    const response = await axios.post(`https://graph.facebook.com/v23.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      messaging_product: 'whatsapp', to: phone, type: 'template', template: { name: process.env.WHATSAPP_ABANDONED_CART_TEMPLATE,
        language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE }, components: [{ type: 'body', parameters: [{ type: 'text', text: url }] }] },
    }, { headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}` }, timeout: 15000, maxRedirects: 0 });
    if (!response.data?.messages?.[0]?.id) throw fail('WhatsApp submission was not confirmed.', 503);
    await write('UPDATE abandoned_carts SET whatsapp_sent_at=NOW() WHERE user_id=?', [userId]);
  }
}
function startReminders() {
  if (process.env.ABANDONED_CART_REMINDERS_ENABLED !== 'true') return;
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const rows = await select(`SELECT user_id FROM abandoned_carts WHERE updated_at<DATE_SUB(NOW(),INTERVAL 1 HOUR)
        AND (checked_at IS NULL OR checked_at<DATE_SUB(NOW(),INTERVAL 1 HOUR)) ORDER BY COALESCE(checked_at,updated_at) LIMIT 20`, []);
      for (const row of rows) {
        await write('UPDATE abandoned_carts SET checked_at=NOW() WHERE user_id=?', [row.user_id]);
        try { await remind(row.user_id); } catch (error) { console.error('[Marketing] Reminder failed:', error.code || error.name); }
      }
    } catch (error) { console.error('[Marketing] Reminder worker failed:', error.code || error.name); }
    finally { running = false; }
  }, 60000);
  timer.unref();
}
async function preferences(input, token) {
  const { row } = await currentConsent(input.receiptToken, token);
  return { analytics: Boolean(row.analytics), advertising: Boolean(row.advertising), email: Boolean(row.email), whatsapp: Boolean(row.whatsapp),
    privacyVersion: row.privacy_version, receiptToken: input.receiptToken };
}
async function sendOrderWhatsApp({ orderId, event }) {
  if (!process.env.WHATSAPP_ORDER_STATUS_TEMPLATE) return;
  const config = await configuration();
  if (!config.privacyVersion) return;
  const [row] = await select(`SELECT o.order_number,u.mobile FROM orders o JOIN customers customer ON customer.id=o.customer_id
    JOIN users u ON u.id=customer.user_id JOIN marketing_consents c ON c.user_id=u.id
    WHERE o.id=? AND c.whatsapp=1 AND c.privacy_version=? AND u.is_active=1
    AND u.email_verified_hash=SHA2(LOWER(TRIM(u.email)),256)`, [orderId, config.privacyVersion]);
  if (!row) return;
  if (!/^\d{5,30}$/.test(process.env.WHATSAPP_PHONE_NUMBER_ID || '') || !process.env.WHATSAPP_ACCESS_TOKEN ||
    !/^[a-z0-9_]{1,512}$/.test(process.env.WHATSAPP_ORDER_STATUS_TEMPLATE) || !/^[a-z]{2}(?:_[A-Z]{2})?$/.test(process.env.WHATSAPP_TEMPLATE_LANGUAGE || ''))
    throw new Error('Approved WhatsApp order template configuration is incomplete.');
  try {
    const response = await axios.post(`https://graph.facebook.com/v23.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      messaging_product: 'whatsapp', to: String(row.mobile).replace(/\D/g, '').replace(/^(?=\d{10}$)/, '91'), type: 'template',
      template: { name: process.env.WHATSAPP_ORDER_STATUS_TEMPLATE, language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE },
        components: [{ type: 'body', parameters: [{ type: 'text', text: row.order_number }, { type: 'text', text: event.replace(/_/g, ' ') }] }] },
    }, { headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}` }, timeout: 15000, maxRedirects: 0 });
    if (!response.data?.messages?.[0]?.id) throw new Error('Message acceptance was not confirmed.');
  } catch (error) {
    console.error('[WhatsApp] Order message failed:', error.code || error.name);
    throw new Error('WhatsApp order update could not be confirmed.');
  }
}
module.exports = { configuration, consent, currentConsent, preferences, event, saveCart, remind, startReminders, sendOrderWhatsApp };
