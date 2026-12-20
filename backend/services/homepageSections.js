const { QueryTypes } = require('sequelize');
const { HOMEPAGE_SECTIONS } = require('../config/homepageSections');
const { availableStockSql, ratingSql } = require('./productListing');

const PRODUCT_SELECT = `
  SELECT p.id, p.name, p.slug, p.selling_price, p.mrp, p.brand_name,
         m.brand_name AS manufacturer_brand_name, ${availableStockSql} AS stock_quantity, ${ratingSql} AS rating, p.created_at,
         p.views_count, p.sales_count,
         (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY sort_order LIMIT 1) AS primary_image
  FROM products p
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN categories category_parent ON category_parent.id = c.parent_id
  LEFT JOIN manufacturers m ON m.id = p.manufacturer_id
  WHERE p.deleted_at IS NULL AND p.status = 'approved'
    AND (p.category_id IS NULL OR (c.is_active = 1 AND (c.parent_id IS NULL OR category_parent.is_active = 1)))
`;

async function getSections(sequelize) {
  const rows = await sequelize.query('SELECT section_key, sort_order, is_visible FROM homepage_sections ORDER BY sort_order, section_key', {
    type: QueryTypes.SELECT,
  });
  const assignments = await sequelize.query(`
    SELECT hp.section_key, hp.product_id, p.name
    FROM homepage_section_products hp
    LEFT JOIN products p ON p.id = hp.product_id
    ORDER BY hp.section_key, hp.sort_order, hp.product_id
  `, { type: QueryTypes.SELECT });
  const definitions = new Map(HOMEPAGE_SECTIONS.map((section) => [section.key, section]));
  return rows.filter((row) => definitions.has(row.section_key)).map((row) => {
    const products = assignments.filter((item) => item.section_key === row.section_key);
    return {
      ...definitions.get(row.section_key),
      visible: Boolean(row.is_visible),
      productIds: products.map((item) => item.product_id),
      assignedProducts: products.map((item) => ({ id: item.product_id, name: item.name })),
    };
  });
}

async function getSectionProducts(sequelize, section) {
  let condition = '';
  let order = 'p.created_at DESC, p.id';
  const replacements = { limit: 10 };
  if (section.productIds.length) {
    condition = ' AND p.id IN (:ids)';
    replacements.ids = section.productIds;
    replacements.limit = section.productIds.length;
  } else if (section.categorySlug) {
    condition = ' AND (c.slug = :categorySlug OR category_parent.slug = :categorySlug)';
    replacements.categorySlug = section.categorySlug;
  } else if (section.key === 'trending_products') {
    condition = ' AND (p.is_trending = 1 OR p.views_count > 0)';
    order = 'p.is_trending DESC, p.views_count DESC, p.created_at DESC, p.id';
  } else if (section.key === 'best_sellers') {
    condition = ' AND p.sales_count > 0';
    order = 'p.sales_count DESC, p.created_at DESC, p.id';
  }

  const products = await sequelize.query(`${PRODUCT_SELECT} ${condition} ORDER BY ${order} LIMIT :limit`, {
    replacements, type: QueryTypes.SELECT,
  });
  if (!section.productIds.length) return products;
  const byId = new Map(products.map((product) => [product.id, product]));
  return section.productIds.map((id) => byId.get(id)).filter(Boolean);
}

module.exports = { getSections, getSectionProducts };
