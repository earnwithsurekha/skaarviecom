const availableStockSql = `CASE WHEN EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = p.id)
  THEN LEAST(p.stock_quantity, (SELECT COALESCE(SUM(pv.stock_quantity), 0) FROM product_variants pv WHERE pv.product_id = p.id))
  ELSE p.stock_quantity END`;

const ratingSql = `(SELECT AVG(pr.rating) FROM product_reviews pr WHERE pr.product_id = p.id AND pr.status = 'approved')`;

const brandSql = "COALESCE(NULLIF(TRIM(p.brand_name), ''), NULLIF(TRIM(m.brand_name), ''))";
const visibleProductsSql = "p.deleted_at IS NULL AND p.status = 'approved' AND (p.category_id IS NULL OR (c.is_active = 1 AND (c.parent_id IS NULL OR category_parent.is_active = 1)))";
const listingJoinsSql = `FROM products p
  LEFT JOIN categories c ON p.category_id = c.id
  LEFT JOIN categories category_parent ON c.parent_id = category_parent.id
  LEFT JOIN manufacturers m ON p.manufacturer_id = m.id`;
const sortOrders = {
  newest: 'p.created_at DESC, p.id ASC',
  price_low: 'p.selling_price IS NULL, p.selling_price ASC, p.id ASC',
  price_high: 'p.selling_price IS NULL, p.selling_price DESC, p.id ASC',
  popular: 'p.sales_count DESC, p.views_count DESC, p.created_at DESC, p.id ASC',
  rating: `${ratingSql} IS NULL, ${ratingSql} DESC, p.created_at DESC, p.id ASC`,
};

function buildProductFilters(query) {
  const strings = ['search', 'category', 'brand', 'size', 'color', 'availability', 'sort'];
  for (const key of strings) {
    if (query[key] !== undefined && (typeof query[key] !== 'string' || query[key].length > 200)) {
      throw new Error(`Invalid ${key}`);
    }
  }
  const integer = (key, fallback, min, max) => {
    const raw = query[key] === undefined ? String(fallback) : query[key];
    if (typeof raw !== 'string' || !/^\d+$/.test(raw)) throw new Error(`Invalid ${key}`);
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`Invalid ${key}`);
    return value;
  };
  const decimal = (key, min, max) => {
    if (query[key] === undefined || query[key] === '') return null;
    if (typeof query[key] !== 'string' || !/^\d+(?:\.\d{1,2})?$/.test(query[key])) throw new Error(`Invalid ${key}`);
    const value = Number(query[key]);
    if (!Number.isFinite(value) || value < min || value > max) throw new Error(`Invalid ${key}`);
    return value;
  };
  const page = integer('page', 1, 1, 100000);
  const limit = integer('limit', 12, 1, 100);
  const minPrice = decimal('minPrice', 0, 9999999999);
  const maxPrice = decimal('maxPrice', 0, 9999999999);
  const minRating = decimal('minRating', 1, 5);
  const minDiscount = decimal('minDiscount', 0, 100);
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) throw new Error('Minimum price cannot exceed maximum price');
  const sort = query.sort || 'newest';
  const availability = query.availability || '';
  if (!Object.hasOwn(sortOrders, sort)) throw new Error('Invalid sort');
  if (!['', 'in_stock', 'out_of_stock'].includes(availability)) throw new Error('Invalid availability');
  const conditions = [visibleProductsSql];
  const replacements = { limit, offset: (page - 1) * limit };
  const search = (query.search || '').trim();
  const category = (query.category || '').trim();
  const brand = (query.brand || '').trim();
  const size = (query.size || '').trim();
  const color = (query.color || '').trim();
  if (search) {
    conditions.push('(p.name LIKE :search OR p.sku LIKE :search OR p.description LIKE :search OR p.brand_name LIKE :search OR m.brand_name LIKE :search OR c.name LIKE :search)');
    replacements.search = `%${search}%`;
  }
  if (category) {
    conditions.push('(p.category_id = :categoryId OR c.parent_id = :categoryId)');
    replacements.categoryId = category;
  }
  if (brand) {
    conditions.push(`${brandSql} = :brand`);
    replacements.brand = brand;
  }
  if (minPrice !== null) { conditions.push('p.selling_price >= :minPrice'); replacements.minPrice = minPrice; }
  if (maxPrice !== null) { conditions.push('p.selling_price <= :maxPrice'); replacements.maxPrice = maxPrice; }
  if (minRating !== null) { conditions.push(`${ratingSql} >= :minRating`); replacements.minRating = minRating; }
  if (minDiscount !== null) {
    conditions.push('p.mrp > p.selling_price AND p.selling_price > 0 AND ((p.mrp - p.selling_price) * 100 / p.mrp) >= :minDiscount');
    replacements.minDiscount = minDiscount;
  }
  if (availability) conditions.push(`${availableStockSql} ${availability === 'in_stock' ? '>' : '<='} 0`);
  if (size || color) {
    const variantConditions = ['pv_filter.product_id = p.id'];
    if (size) { variantConditions.push('TRIM(pv_filter.size_label) = :size'); replacements.size = size; }
    if (color) { variantConditions.push('TRIM(pv_filter.color_name) = :color'); replacements.color = color; }
    if (availability === 'in_stock') variantConditions.push('pv_filter.stock_quantity > 0');
    conditions.push(`EXISTS (SELECT 1 FROM product_variants pv_filter WHERE ${variantConditions.join(' AND ')})`);
  }
  return { where: conditions.join(' AND '), replacements, page, limit, order: sortOrders[sort] };
}

module.exports = { availableStockSql, ratingSql, brandSql, visibleProductsSql, listingJoinsSql, buildProductFilters };
