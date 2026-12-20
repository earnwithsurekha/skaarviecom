const { randomUUID } = require('node:crypto');
const { QueryTypes } = require('sequelize');
const db = require('../config/database');
const documents = {
  'about-skaarvi-shop': ['About Skaarvi Shop', false],
  'contact-us': ['Contact Us', false],
  'help-centre': ['Help Centre', false],
  faq: ['Frequently Asked Questions', false],
  'shipping-delivery-policy': ['Shipping & Delivery Policy', true],
  'return-refund-policy': ['Return & Refund Policy', true],
  'cancellation-policy': ['Cancellation Policy', true],
  'privacy-policy': ['Privacy Policy', true],
  'terms-conditions': ['Terms & Conditions', true],
  'seller-agreement': ['Seller Agreement', true],
  'reseller-agreement': ['Reseller Agreement', true],
  'grievance-officer': ['Grievance Officer Details', true],
  'registered-company': ['Registered Company Details', true],
  'company-profile': ['Approved Contact and Social Details (JSON)', true],
};
const defaults = {
  'help-centre': 'Sign in to My Orders for tracking, invoices, cancellations and return requests. Customer Support is available from your dashboard.',
  faq: 'How do I check delivery? Enter your PIN code on the product page or at checkout.\n\nHow do I track an order? Sign in and open My Orders.\n\nWhat is the customer shipping fee? INR 50 for a merchandise subtotal of INR 500 or less; free above INR 500. Checkout shows the final charges.\n\nHow do I request a return? Open your delivered order and submit a request. Approval and verified return receipt are required before restocking or refunding.',
};
const fail = (message) => Object.assign(new Error(message), { statusCode: 400 });
function profile(value) {
  let data;
  try { data = JSON.parse(value); } catch { throw fail('Company profile must be valid JSON.'); }
  if (!data || Array.isArray(data) || typeof data !== 'object') throw fail('Company profile must be an object.');
  const result = {};
  for (const key of ['legalName', 'address', 'email', 'phone']) {
    if (data[key] === undefined) continue;
    if (typeof data[key] !== 'string' || !data[key].trim() || data[key].length > (key === 'address' ? 1000 : 200)) throw fail(`Invalid ${key}.`);
    result[key] = data[key].trim();
  }
  if (result.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)) throw fail('Invalid contact email.');
  if (result.phone && !/^\+?[\d ()-]{7,25}$/.test(result.phone)) throw fail('Invalid contact phone.');
  const hosts = { Facebook: ['facebook.com'], Instagram: ['instagram.com'], X: ['x.com', 'twitter.com'], LinkedIn: ['linkedin.com'], YouTube: ['youtube.com', 'youtu.be'], WhatsApp: ['wa.me'] };
  if (data.socialLinks !== undefined && (!Array.isArray(data.socialLinks) || data.socialLinks.length > 6)) throw fail('Invalid social links.');
  result.socialLinks = (data.socialLinks || []).map((link) => {
    let url;
    try { url = new URL(link.url); } catch { throw fail('Invalid social URL.'); }
    if (!hosts[link.label] || url.protocol !== 'https:' || url.username || url.password ||
      !hosts[link.label].some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))) throw fail('Use an HTTPS URL on the selected social platform.');
    return { label: link.label, url: url.toString() };
  });
  return result;
}
async function list() {
  const rows = await db.query('SELECT * FROM site_documents ORDER BY slug', { type: QueryTypes.SELECT });
  return Object.entries(documents).map(([slug, [title, legal]]) => ({ slug, title, legal, ...rows.find((row) => row.slug === slug) }));
}
async function publicDocument(slug) {
  if (!Object.hasOwn(documents, slug) || slug === 'company-profile') return null;
  const [row] = await db.query('SELECT published_body,version,published_at FROM site_documents WHERE slug=?',
    { replacements: [slug], type: QueryTypes.SELECT });
  return { slug, title: documents[slug][0], approved: Boolean(row?.published_at), version: row?.version || null,
    body: row?.published_at ? row.published_body : defaults[slug] || '', awaitingApproval: !row?.published_at && !defaults[slug] };
}
async function configuration() {
  const rows = await db.query('SELECT slug,published_body,version,published_at FROM site_documents WHERE published_at IS NOT NULL', { type: QueryTypes.SELECT });
  const company = rows.find((row) => row.slug === 'company-profile');
  return { profile: company ? profile(company.published_body) : {}, privacyVersion: rows.find((row) => row.slug === 'privacy-policy')?.version || null,
    documents: Object.entries(documents).filter(([slug]) => slug !== 'company-profile').map(([slug, [title]]) => ({ slug, title, indexable: rows.some((row) => row.slug === slug) || Boolean(defaults[slug]) })),
    analyticsConfigured: /^G-[A-Z0-9]{5,20}$/.test(process.env.GA4_MEASUREMENT_ID || ''),
    advertisingConfigured: /^\d{5,30}$/.test(process.env.META_PIXEL_ID || '') };
}
async function save(slug, body, actorId) {
  if (!Object.hasOwn(documents, slug) || typeof body.content !== 'string' || body.content.length > 100000) throw fail('Invalid document or content.');
  if (!['draft', 'publish'].includes(body.action)) throw fail('Choose draft or publish.');
  if (slug === 'company-profile') profile(body.content);
  const publishing = body.action === 'publish';
  const management = typeof body.managementReference === 'string' ? body.managementReference.trim() : '';
  const legal = typeof body.legalReference === 'string' ? body.legalReference.trim() : '';
  if (publishing && (!body.content.trim() || !management || management.length > 500 || documents[slug][1] && (!legal || legal.length > 500)))
    throw fail('Publication requires content and recorded management/legal approval references.');
  await db.query(`INSERT INTO site_documents(slug,draft_body,published_body,version,published_at,management_reference,legal_reference,published_by)
    VALUES(:slug,:content,:published,:version,:date,:management,:legal,:actor)
    ON DUPLICATE KEY UPDATE draft_body=VALUES(draft_body),
    published_body=IF(:publish,VALUES(published_body),published_body),version=IF(:publish,VALUES(version),version),
    published_at=IF(:publish,VALUES(published_at),published_at),management_reference=IF(:publish,VALUES(management_reference),management_reference),
    legal_reference=IF(:publish,VALUES(legal_reference),legal_reference),published_by=IF(:publish,VALUES(published_by),published_by)`,
  { replacements: { slug, content: body.content, published: publishing ? body.content : null, version: publishing ? randomUUID() : null,
    date: publishing ? new Date() : null, management: publishing ? management : null, legal: publishing ? legal : null, actor: publishing ? actorId : null, publish: publishing } });
}
module.exports = { documents, list, publicDocument, configuration, save, profile };
