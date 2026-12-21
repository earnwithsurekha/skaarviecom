const PROMOTIONS = [
  { id: '18a72ae5-716b-4aa3-926f-2df6dfb38801', title: 'Your Favourite Products. One Destination.', cta: 'Shop Now', image: '/banners/shopping-promo.svg', previousImage: '/banners/shopping.jpg', link: '/products', order: 10 },
  { id: '18a72ae5-716b-4aa3-926f-2df6dfb38802', title: 'Start Your Own Online Business.', cta: 'Become a Reseller', image: '/banners/reseller-promo.svg', previousImage: '/banners/reseller.svg', link: '/register/reseller', order: 20 },
  { id: '18a72ae5-716b-4aa3-926f-2df6dfb38803', title: 'Take Your Products to More Customers.', cta: 'Start Selling', image: '/banners/seller-promo.svg', previousImage: '/banners/seller.svg', link: '/manufacturer/register', order: 30 },
];

function getPromotions(artworkBaseUrl) {
  if (!artworkBaseUrl) return PROMOTIONS;
  const base = new URL(artworkBaseUrl);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) {
    throw new Error('Artwork base URL must be an HTTPS URL without credentials, query, or fragment');
  }
  const prefix = base.href.replace(/\/+$/, '');
  return PROMOTIONS.map((promotion) => ({
    ...promotion,
    image: `${prefix}/${promotion.image.split('/').pop().replace(/\.svg$/, '.png')}`,
  }));
}

function getArtworkToRefresh(existing, promotions = PROMOTIONS) {
  return promotions.filter((promotion) =>
    existing.some((banner) => banner.id === promotion.id && banner.image_url === promotion.previousImage)
  );
}

async function run() {
  const { sequelize } = require('../models');
  const { DataTypes, QueryTypes } = require('sequelize');
  const apply = process.argv.includes('--apply');
  const refreshArtwork = process.argv.includes('--refresh-artwork');
  const artworkOption = process.argv.find((arg) => arg.startsWith('--artwork-base-url='));
  const promotions = getPromotions(artworkOption ? artworkOption.slice('--artwork-base-url='.length) : null);
  const replaceOption = process.argv.find((arg) => arg.startsWith('--replace='));
  const replaceIds = replaceOption ? replaceOption.slice('--replace='.length).split(',') : [];
  if (replaceIds.some((id) => !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) {
    throw new Error('Replacement banner IDs must be UUIDs');
  }
  try {
    const queryInterface = sequelize.getQueryInterface();
    const columns = await queryInterface.describeTable('banners');
    const existing = await sequelize.query('SELECT id, image_url FROM banners WHERE id IN (:ids)', {
      replacements: { ids: promotions.map((banner) => banner.id) }, type: QueryTypes.SELECT,
    });
    const existingIds = new Set(existing.map((banner) => banner.id));
    const artworkToRefresh = refreshArtwork ? getArtworkToRefresh(existing, promotions) : [];
    if (replaceIds.length) {
      const selected = await sequelize.query(
        'SELECT id FROM banners WHERE id IN (:ids) AND banner_type = :type AND deleted_at IS NULL',
        { replacements: { ids: replaceIds, type: 'homepage' }, type: QueryTypes.SELECT }
      );
      if (selected.length !== new Set(replaceIds).size || selected.some((banner) => promotions.some((promotion) => promotion.id === banner.id))) {
        throw new Error('Replacement IDs must identify existing, non-promotion homepage banners');
      }
    }
    console.log(`${apply ? 'Applying' : 'Previewing'}: ${['mobile_image_url', 'cta_text', 'display_layout'].filter((column) => !columns[column]).length} new columns, ${promotions.filter((banner) => !existingIds.has(banner.id)).length} new banners, ${artworkToRefresh.length} default images to refresh, ${replaceIds.length} banners to deactivate.`);
    if (!apply) return;
    if (!columns.mobile_image_url) await queryInterface.addColumn('banners', 'mobile_image_url', { type: DataTypes.STRING(500), allowNull: true });
    if (!columns.cta_text) await queryInterface.addColumn('banners', 'cta_text', { type: DataTypes.STRING(80), allowNull: true });
    if (!columns.display_layout) {
      await queryInterface.addColumn('banners', 'display_layout', { type: DataTypes.ENUM('image', 'split'), allowNull: false, defaultValue: 'image' });
      if (existingIds.size) await sequelize.query('UPDATE banners SET display_layout = :layout WHERE id IN (:ids)', {
        replacements: { layout: 'split', ids: [...existingIds] },
      });
    }
    await sequelize.transaction(async (transaction) => {
      if (replaceIds.length) {
        await sequelize.query('UPDATE banners SET is_active = 0 WHERE id IN (:ids)', { replacements: { ids: replaceIds }, transaction });
      }
      for (const banner of artworkToRefresh) {
        await sequelize.query('UPDATE banners SET image_url = :image WHERE id = :id AND image_url = :previousImage', {
          replacements: banner, transaction,
        });
      }
      for (const banner of promotions) {
        if (existingIds.has(banner.id)) continue;
        await sequelize.query(`INSERT INTO banners
          (id, title, image_url, cta_text, display_layout, banner_type, link_url, link_type, is_active, display_order, target)
          VALUES (:id, :title, :image, :cta, 'split', 'homepage', :link, 'external', 1, :order, '_self')`,
        { replacements: banner, transaction });
      }
    });
    console.log('Homepage promotions applied. Existing banner records were retained.');
  } finally {
    await sequelize.close();
  }
}

if (require.main === module) {
  run().catch((error) => { console.error('Homepage promotion setup failed:', error.message); process.exitCode = 1; });
}

module.exports = { PROMOTIONS, getArtworkToRefresh, getPromotions };
