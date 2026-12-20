jest.mock('../config/database', () => ({ query: jest.fn() }));
const db = require('../config/database');
const content = require('./siteContent');
const seo = require('./storefrontSeo');
beforeEach(() => { jest.resetAllMocks(); });
test('unpublished legal drafts are never returned publicly', async () => {
  db.query.mockResolvedValue([{ draft_body: 'Unapproved terms', published_at: null }]);
  expect(await content.publicDocument('privacy-policy')).toMatchObject({ body: '', awaitingApproval: true, approved: false });
});
test('publication requires both approval references while draft saving leaves live content unchanged', async () => {
  await expect(content.save('privacy-policy', { content: 'Draft', action: 'publish', managementReference: 'M-1' }, 'actor')).rejects.toThrow('approval');
  await content.save('privacy-policy', { content: 'Draft', action: 'draft' }, 'actor');
  expect(db.query.mock.calls[0][1].replacements.publish).toBe(false);
});
test('social links reject executable and impersonated platform hosts', () => {
  for (const url of ['javascript:alert(1)', 'https://facebook.com.evil.test/page'])
    expect(() => content.profile(JSON.stringify({ socialLinks: [{ label: 'Facebook', url }] }))).toThrow();
});
test('public product metadata uses genuine availability and approved reviews without exposing financial records', () => {
  const data = seo.describe({ id: 'id', slug: 'blue-shirt', name: 'Blue shirt', description: '</script><b>Great</b>', selling_price: '150', stock: 0, review_count: 0, rating: null, reseller_margin: 20 }, 'https://shop.example.test');
  expect(data.url).toBe('https://shop.example.test/p/blue-shirt');
  expect(data.structuredData.offers.availability).toContain('OutOfStock');
  expect(data.structuredData.aggregateRating).toBeUndefined();
  expect(JSON.stringify(data)).not.toContain('reseller_margin');
});
