const { QueryTypes } = require('sequelize');
const { ProductSave, Product, ProductImage, ProductVariant, Manufacturer, sequelize } = require('../models');

const getWishlist = async (req, res) => {
  try {
    const userId = req.user.id || req.user.userId;
    const savedProducts = await ProductSave.findAll({
      where: { userId },
      include: [{
        model: Product,
        as: 'product',
        required: true,
        where: { status: 'approved' },
        attributes: ['id', 'name', 'slug', 'brandName', 'sellingPrice', 'mrp', 'stockQuantity'],
        include: [{
          model: ProductImage,
          as: 'images',
          attributes: ['imageUrl', 'sortOrder', 'isPrimary'],
        }, {
          model: ProductVariant,
          as: 'variants',
          attributes: ['stockQuantity'],
        }, {
          model: Manufacturer,
          as: 'manufacturer',
          attributes: ['brandName'],
        }],
      }],
      order: [['createdAt', 'DESC']],
    });

    const ids = savedProducts.map((item) => item.product.id);
    const ratings = ids.length ? await sequelize.query(`SELECT product_id, AVG(rating) AS rating FROM product_reviews
      WHERE product_id IN (:ids) AND status = 'approved' GROUP BY product_id`, {
      replacements: { ids }, type: QueryTypes.SELECT,
    }) : [];
    const ratingByProduct = new Map(ratings.map((item) => [item.product_id, Number(item.rating)]));
    res.status(200).json({
      status: 'success',
      data: {
        products: savedProducts.map((savedProduct) => {
          const product = savedProduct.product.toJSON();
          const stockQuantity = product.variants.length
            ? Math.min(product.stockQuantity, product.variants.reduce((sum, variant) => sum + Number(variant.stockQuantity), 0))
            : product.stockQuantity;
          return {
            id: product.id,
            name: product.name,
            slug: product.slug,
            brandName: product.brandName,
            sellingPrice: product.sellingPrice,
            mrp: product.mrp,
            rating: ratingByProduct.get(product.id) ?? null,
            stockQuantity,
            images: product.images,
            manufacturer: product.manufacturer,
            savedAt: savedProduct.createdAt,
          };
        }),
      },
    });
  } catch (error) {
    console.error('Fetch wishlist error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to fetch wishlist',
    });
  }
};

module.exports = { getWishlist };