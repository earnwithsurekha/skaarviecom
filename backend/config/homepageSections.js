const HOMEPAGE_SECTIONS = [
  { key: 'category_navigation', title: 'Horizontal Product Categories', type: 'categories' },
  { key: 'promotional_banners', title: 'Promotional Banners', type: 'banners' },
  { key: 'shop_by_category', title: 'Shop by Category', type: 'category_grid' },
  { key: 'trending_products', title: 'Trending Products', type: 'products' },
  { key: 'new_arrivals', title: 'New Arrivals', type: 'products' },
  { key: 'best_sellers', title: 'Best Sellers', type: 'products' },
  { key: 'fashion_collection', title: 'Fashion Collection', type: 'products', categorySlug: 'fashion' },
  { key: 'electronics_collection', title: 'Electronics Collection', type: 'products', categorySlug: 'electronics' },
  { key: 'home_kitchen_collection', title: 'Home & Kitchen Collection', type: 'products', categorySlug: 'home-kitchen' },
  { key: 'become_reseller', title: 'Become a Reseller', type: 'reseller' },
  { key: 'become_seller', title: 'Become a Seller', type: 'seller' },
  { key: 'customer_support', title: 'Customer Support & Trust Features', type: 'support' },
];

module.exports = { HOMEPAGE_SECTIONS };
