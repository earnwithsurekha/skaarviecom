const express = require('express');
const router = express.Router();
const { sequelize } = require('../models');
const { getSections, getSectionProducts } = require('../services/homepageSections');
const { availableStockSql, ratingSql, brandSql, visibleProductsSql, listingJoinsSql, buildProductFilters } = require('../services/productListing');

router.get('/homepage-sections', async (req, res) => {
  try {
    const sections = (await getSections(sequelize)).filter((section) => section.visible);
    const result = await Promise.all(sections.map(async (section) => ({
      key: section.key,
      title: section.title,
      type: section.type,
      ...(section.type === 'products' ? { selectionMode: section.productIds.length ? 'assigned' : 'automatic' } : {}),
      ...(section.categorySlug ? { categorySlug: section.categorySlug } : {}),
      products: section.type === 'products' ? await getSectionProducts(sequelize, section) : [],
    })));
    res.json({ status: 'success', data: { sections: result } });
  } catch (error) {
    console.error('Public homepage sections error:', error);
    res.status(500).json({ status: 'error', message: 'Failed to load homepage sections' });
  }
});

// @route   GET /api/public/banners
// @desc    Get active, scheduled homepage banners for the marketplace
// @access  Public
router.get('/banners', async (req, res) => {
  try {
    const banners = await sequelize.query(`
      SELECT
        id,
        title,
        description,
        image_url,
        mobile_image_url,
        cta_text,
        display_layout,
        link_url,
        link_type,
        link_id,
        target,
        display_order
      FROM banners
      WHERE banner_type IN (:bannerTypes)
        AND is_active = 1
        AND deleted_at IS NULL
        AND (start_date IS NULL OR start_date <= NOW())
        AND (end_date IS NULL OR end_date >= NOW())
      ORDER BY display_order ASC, created_at DESC
    `, {
      replacements: { bannerTypes: ['homepage', 'promotional'] },
      type: sequelize.QueryTypes.SELECT
    });

    res.json({
      status: 'success',
      data: { banners }
    });
  } catch (error) {
    console.error('Public banners error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to fetch banners'
    });
  }
});

// @route   POST /api/public/banners/:id/:event
// @desc    Increment a public banner view or click counter
// @access  Public
router.post('/banners/:id/:event', async (req, res) => {
  const counterColumns = {
    view: 'view_count',
    click: 'click_count'
  };
  const counterColumn = counterColumns[req.params.event];

  if (!counterColumn) {
    return res.status(400).json({
      status: 'error',
      message: 'Unsupported banner event'
    });
  }

  try {
    await sequelize.query(`
      UPDATE banners
      SET ${counterColumn} = ${counterColumn} + 1
      WHERE id = :bannerId
        AND is_active = 1
        AND deleted_at IS NULL
    `, {
      replacements: { bannerId: req.params.id }
    });

    res.json({ status: 'success' });
  } catch (error) {
    console.error('Public banner tracking error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to track banner event'
    });
  }
});

// @route   GET /api/public/products/:slug
// @desc    Get product details by slug for public viewing
// @access  Public
router.get('/products/:slug', async (req, res) => {
  try {
    const { slug } = req.params;

    // Get product details by slug or ID
    const [product] = await sequelize.query(`
      SELECT 
        p.id,
        p.name,
        p.description,
        p.slug,
        p.description,
        p.selling_price,
        p.mrp,
        p.brand_name,
        p.stock_quantity,
        p.specifications,
        p.delivery_days,
        p.shipping_info,
        p.shipping_charges,
        p.catalog_url,
        p.category_id,
        c.name as category_name,
        m.company_name as manufacturer_name,
        m.id as manufacturer_id,
        CASE 
          WHEN p.stock_quantity > 10 THEN 'in_stock'
          WHEN p.stock_quantity > 0 THEN 'low_stock'
          ELSE 'out_of_stock'
        END as stock_status
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN manufacturers m ON p.manufacturer_id = m.id
      WHERE (p.slug = :slug OR p.id = :slug)
      AND p.deleted_at IS NULL 
      AND p.status = 'approved'
    `, {
      replacements: { slug },
      type: sequelize.QueryTypes.SELECT
    });

    if (!product) {
      return res.status(404).json({
        status: 'error',
        message: 'Product not found'
      });
    }
    if (typeof product.specifications === 'string') {
      product.specifications = JSON.parse(product.specifications);
    }

    // Get product images
    const images = await sequelize.query(`
      SELECT
        image_url,
        sort_order,
        alt_text,
        variant_keys as variantKeys,
        variant_key as variantKey,
        size_label as sizeLabel,
        color_name as colorName
      FROM product_images
      WHERE product_id = :productId
      ORDER BY sort_order
    `, {
      replacements: { productId: product.id },
      type: sequelize.QueryTypes.SELECT
    });

    // Get product videos
    const videos = await sequelize.query(`
      SELECT video_url, thumbnail_url, sort_order
      FROM product_videos
      WHERE product_id = :productId
      ORDER BY sort_order
    `, {
      replacements: { productId: product.id },
      type: sequelize.QueryTypes.SELECT
    });

    const variants = await sequelize.query(`
      SELECT
        size_label as sizeLabel,
        color_name as colorName,
        color_hex as colorHex,
        stock_quantity as stockQuantity,
        sort_order as sortOrder
      FROM product_variants
      WHERE product_id = :productId
      ORDER BY sort_order, size_label
    `, {
      replacements: { productId: product.id },
      type: sequelize.QueryTypes.SELECT
    });

    // Get related products (same category)
    const relatedProducts = await sequelize.query(`
      SELECT 
        p.id,
        p.name,
        p.slug,
        p.selling_price,
        p.mrp,
        p.brand_name,
        m.brand_name AS manufacturer_brand_name,
        ${availableStockSql} AS stock_quantity,
        ${ratingSql} AS rating,
        (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY sort_order LIMIT 1) as primary_image
      FROM products p
      LEFT JOIN manufacturers m ON m.id = p.manufacturer_id
      LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN categories category_parent ON category_parent.id = c.parent_id
      WHERE p.category_id = :categoryId
      AND p.id != :productId
      AND p.deleted_at IS NULL
      AND p.status = 'approved'
      AND c.is_active = 1 AND (c.parent_id IS NULL OR category_parent.is_active = 1)
      ORDER BY RAND()
      LIMIT 4
    `, {
      replacements: { 
        categoryId: product.category_id,
        productId: product.id
      },
      type: sequelize.QueryTypes.SELECT
    });

    res.json({
      status: 'success',
      data: {
        product: {
          ...product,
          hasVariants: variants.length > 0,
          variants: variants.map((variant) => ({
            ...variant,
            stockQuantity: Number.parseInt(variant.stockQuantity, 10) || 0
          }))
        },
        images,
        videos,
        relatedProducts
      }
    });

  } catch (error) {
    console.error('Public product detail error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to fetch product details',
      error: error.message
    });
  }
});

// @route   GET /api/public/products
// @desc    Get products for public browsing (optional, for homepage)
// @access  Public
router.get('/products', async (req, res) => {
  let filter;
  try {
    filter = buildProductFilters(req.query);
  } catch (error) {
    return res.status(400).json({ status: 'error', message: error.message });
  }
  try {
    const { where, replacements, page, limit, order } = filter;

    const products = await sequelize.query(`
      SELECT 
        p.id,
        p.name,
        p.sku,
        p.slug,
        p.selling_price,
        p.mrp,
        ${availableStockSql} AS stock_quantity,
        ${ratingSql} AS rating,
        p.category_id,
        p.created_at,
        p.sales_count,
        p.views_count,
        p.brand_name,
        m.brand_name as manufacturer_brand_name,
        c.name as category_name,
        (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY sort_order LIMIT 1) as primary_image,
        CASE 
          WHEN ${availableStockSql} > 10 THEN 'in_stock'
          WHEN ${availableStockSql} > 0 THEN 'low_stock'
          ELSE 'out_of_stock'
        END as stock_status
      ${listingJoinsSql}
      WHERE ${where}
      ORDER BY ${order}
      LIMIT :limit OFFSET :offset
    `, {
      replacements,
      type: sequelize.QueryTypes.SELECT
    });

    const [countResult] = await sequelize.query(`
      SELECT COUNT(*) as total
      ${listingJoinsSql}
      WHERE ${where}
    `, {
      replacements,
      type: sequelize.QueryTypes.SELECT
    });

    res.json({
      status: 'success',
      data: {
        products,
        pagination: {
          currentPage: page,
          totalPages: Math.ceil(Number(countResult.total) / limit),
          totalProducts: Number(countResult.total),
          limit
        }
      }
    });

  } catch (error) {
    console.error('Public products list error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to fetch products',
      error: error.message
    });
  }
});

router.get('/product-filters', async (req, res) => {
  try {
    const options = await sequelize.query(`
      SELECT 'brand' AS kind, ${brandSql} AS value ${listingJoinsSql}
      WHERE ${visibleProductsSql} AND ${brandSql} IS NOT NULL
      UNION
      SELECT 'size' AS kind, TRIM(pv.size_label) AS value ${listingJoinsSql}
      JOIN product_variants pv ON pv.product_id = p.id
      WHERE ${visibleProductsSql} AND pv.size_label IS NOT NULL AND TRIM(pv.size_label) <> ''
      UNION
      SELECT 'color' AS kind, TRIM(pv.color_name) AS value ${listingJoinsSql}
      JOIN product_variants pv ON pv.product_id = p.id
      WHERE ${visibleProductsSql} AND pv.color_name IS NOT NULL AND TRIM(pv.color_name) <> ''
      ORDER BY kind, value`, { type: sequelize.QueryTypes.SELECT });
    const result = { brands: [], sizes: [], colors: [] };
    const keys = { brand: 'brands', size: 'sizes', color: 'colors' };
    for (const option of options) result[keys[option.kind]].push(option.value);
    return res.json({ status: 'success', data: result });
  } catch (error) {
    console.error('Public product filters error:', error);
    return res.status(500).json({ status: 'error', message: 'Failed to load product filter options' });
  }
});

// @route   GET /api/public/categories
// @desc    Get all active categories for public viewing
// @access  Public
router.get('/categories', async (req, res) => {
  try {
    const categories = await sequelize.query(`
      SELECT 
        c.id,
        c.name,
        c.slug,
        c.description,
        c.parent_id as parentId,
        c.image_url as imageUrl,
        c.sort_order as sortOrder
      FROM categories c
      LEFT JOIN categories parent ON c.parent_id = parent.id
      WHERE c.is_active = 1 AND (c.parent_id IS NULL OR parent.is_active = 1)
      ORDER BY c.sort_order ASC, c.name ASC
    `, {
      type: sequelize.QueryTypes.SELECT
    });

    // Build category tree (parent-child structure)
    const categoryTree = categories
      .filter(cat => !cat.parentId)
      .map(parent => ({
        ...parent,
        children: categories.filter(child => child.parentId === parent.id)
      }));

    res.status(200).json({
      status: 'success',
      message: 'Categories retrieved successfully',
      data: {
        categories: categoryTree,
        allCategories: categories // Flat list for dropdowns
      }
    });
  } catch (error) {
    console.error('Get public categories error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to retrieve categories',
      error: error.message
    });
  }
});

module.exports = router;
