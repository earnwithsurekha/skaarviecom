jest.mock('../models', () => ({
  ProductSave: { findAll: jest.fn() },
  Product: {}, ProductImage: {}, ProductVariant: {}, Manufacturer: {},
  sequelize: { query: jest.fn().mockResolvedValue([{ product_id: 'p1', rating: '4.5' }]) },
}));

const { ProductSave } = require('../models');
const { getWishlist } = require('./wishlist');

test('excludes margin data and limits stock to available variant inventory', async () => {
  ProductSave.findAll.mockResolvedValue([{
    createdAt: '2026-01-01',
    product: { id: 'p1', toJSON: () => ({
      id: 'p1', name: 'Shirt', stockQuantity: 8, sellingPrice: '100',
      mrp: '150', resellerMargin: '20', costPrice: '40',
      variants: [{ stockQuantity: 2 }, { stockQuantity: 1 }],
      images: [], manufacturer: { brandName: 'Brand' },
    }) },
  }]);
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  await getWishlist({ user: { id: 'customer' } }, res);
  const product = res.json.mock.calls[0][0].data.products[0];
  expect(product).toMatchObject({ stockQuantity: 3, mrp: '150', rating: 4.5, manufacturer: { brandName: 'Brand' } });
  expect(product).not.toHaveProperty('resellerMargin');
  expect(product).not.toHaveProperty('costPrice');
  expect(product).not.toHaveProperty('variants');
});
