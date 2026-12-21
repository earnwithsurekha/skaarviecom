const { QueryTypes } = require('sequelize');
const db = require('../config/database');
const { availableStockSql, ratingSql, brandSql, visibleProductsSql, listingJoinsSql } = require('./productListing');
function origin() {
  const value = process.env.SITE_URL;
  if (!value) throw new Error('SITE_URL must be configured for canonical URLs and public feeds.');
  const url = new URL(value);
  if (url.username || url.password || url.pathname !== '/' || !['https:', 'http:'].includes(url.protocol) ||
    process.env.NODE_ENV === 'production' && url.protocol !== 'https:') throw new Error('Configure an HTTPS site origin.');
  return url.origin;
}
async function products(identifier) {
  const rows = await db.query(`SELECT p.id,p.slug,p.name,p.description,p.selling_price,${brandSql} AS brand,
    ${availableStockSql} AS stock,${ratingSql} AS rating,
    (SELECT COUNT(*) FROM product_reviews pr WHERE pr.product_id=p.id AND pr.status='approved') AS review_count,
    (SELECT image_url FROM product_images pi WHERE pi.product_id=p.id ORDER BY sort_order LIMIT 1) AS image
    ${listingJoinsSql} JOIN users seller ON seller.id=m.user_id
    WHERE ${visibleProductsSql} AND m.approval_status='approved' AND seller.is_active=1
    ${identifier ? 'AND (p.id=:identifier OR p.slug=:identifier)' : ''} ORDER BY p.id LIMIT 50001`,
  { replacements: identifier ? { identifier } : {}, type: QueryTypes.SELECT });
  if (rows.length > 50000) throw new Error('Catalogue exceeds one feed; configure partitioned feeds before publishing.');
  return rows;
}
function describe(product, siteOrigin = origin()) {
  const url = `${siteOrigin}/${product.slug ? 'p' : 'products'}/${encodeURIComponent(product.slug || product.id)}`;
  const description = String(product.description || product.name).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 5000);
  let image;
  if (product.image) {
    const candidate = new URL(product.image, siteOrigin);
    if (['https:', 'http:'].includes(candidate.protocol) && !candidate.username && !candidate.password) image = candidate.toString();
  }
  const structuredData = { '@context': 'https://schema.org', '@type': 'Product', name: product.name, description, url,
    ...(image && { image: [image] }), ...(product.brand && { brand: { '@type': 'Brand', name: product.brand } }) };
  const price = Number(product.selling_price);
  if (product.selling_price !== null && Number.isFinite(price) && price >= 0)
    structuredData.offers = { '@type': 'Offer', price: price.toFixed(2), priceCurrency: 'INR', url,
      availability: Number(product.stock) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' };
  if (Number(product.review_count) > 0 && Number(product.rating) >= 1 && Number(product.rating) <= 5)
    structuredData.aggregateRating = { '@type': 'AggregateRating', ratingValue: Number(product.rating).toFixed(2), reviewCount: Number(product.review_count) };
  return { id: product.id, title: `${product.name} | Skaarvi Shop`, description: description.slice(0, 160), url, image, structuredData };
}
const xml = (value) => String(value).replace(/[<>&"']/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[char]));
async function feed() {
  if (process.env.MERCHANT_FEED_ENABLED !== 'true') throw new Error('Merchant feed is not enabled or approved.');
  if (!['new', 'used', 'refurbished'].includes(process.env.MERCHANT_PRODUCT_CONDITION)) throw new Error('Configure the approved catalogue condition before enabling the merchant feed.');
  const content = await require('./siteContent').configuration();
  if (!content.privacyVersion || !content.profile.legalName) throw new Error('Publish approved privacy and company details before enabling the merchant feed.');
  const items = (await products()).map((product) => {
    const data = describe(product);
    if (!data.image || !data.structuredData.offers) throw new Error('Every feed product needs a genuine image and selling price.');
    return `<item><g:id>${xml(product.id)}</g:id><g:title>${xml(product.name)}</g:title><g:description>${xml(data.structuredData.description)}</g:description><g:link>${xml(data.url)}</g:link><g:image_link>${xml(data.image)}</g:image_link><g:availability>${Number(product.stock) > 0 ? 'in_stock' : 'out_of_stock'}</g:availability><g:price>${data.structuredData.offers.price} INR</g:price><g:condition>${process.env.MERCHANT_PRODUCT_CONDITION}</g:condition>${product.brand ? `<g:brand>${xml(product.brand)}</g:brand>` : ''}</item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>Skaarvi Shop</title><link>${xml(origin())}</link><description>Approved marketplace products</description>${items.join('')}</channel></rss>`;
}
module.exports = { origin, products, describe, feed };
