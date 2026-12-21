const { getArtworkToRefresh, getPromotions } = require('./setupHomepagePromotions');

test('refreshes only matching seeded artwork, preserving customized and unrelated images', () => {
  const result = getArtworkToRefresh([
    { id: '18a72ae5-716b-4aa3-926f-2df6dfb38801', image_url: '/banners/shopping.jpg' },
    { id: '18a72ae5-716b-4aa3-926f-2df6dfb38802', image_url: '/uploads/custom.jpg' },
    { id: 'another-banner', image_url: '/banners/seller.svg' },
  ]);

  expect(result.map((banner) => banner.id)).toEqual(['18a72ae5-716b-4aa3-926f-2df6dfb38801']);
});

test('uses externally hosted artwork and rejects unsafe base URLs', () => {
  const promotions = getPromotions('https://images.example.com/promotions/');
  expect(promotions.map((banner) => banner.image)).toEqual([
    'https://images.example.com/promotions/shopping-promo.png',
    'https://images.example.com/promotions/reseller-promo.png',
    'https://images.example.com/promotions/seller-promo.png',
  ]);
  expect(() => getPromotions('http://images.example.com/promotions')).toThrow('HTTPS URL');
  expect(() => getPromotions('https://images.example.com/promotions?token=secret')).toThrow('HTTPS URL');
});
