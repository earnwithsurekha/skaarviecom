const express = require('express');
const request = require('supertest');

jest.mock('../../middleware/auth', () => ({
  authMiddleware: (req, res, next) => next(),
  adminOnly: (req, res, next) => next(),
}));
jest.mock('../../models', () => ({ sequelize: { query: jest.fn(), transaction: jest.fn() } }));

const { sequelize } = require('../../models');
const { HOMEPAGE_SECTIONS } = require('../../config/homepageSections');
const app = express();
app.use(express.json());
app.use('/homepage', require('./homepageSections'));

const defaults = () => HOMEPAGE_SECTIONS.map((section) => ({ key: section.key, visible: true, productIds: [] }));

beforeEach(() => {
  sequelize.query.mockReset();
  sequelize.transaction.mockImplementation((callback) => callback({}));
});

test('rejects duplicate sections and product assignments on non-product sections', async () => {
  const sections = defaults();
  sections[1].key = sections[0].key;
  expect((await request(app).put('/homepage').send({ sections })).status).toBe(400);

  const invalid = defaults();
  invalid[0].productIds = ['00000000-0000-0000-0000-000000000001'];
  expect((await request(app).put('/homepage').send({ sections: invalid })).status).toBe(400);
  expect(sequelize.transaction).not.toHaveBeenCalled();
});

test('saves section order, visibility and assigned product order transactionally', async () => {
  const productId = '00000000-0000-0000-0000-000000000001';
  const sections = defaults();
  [sections[0], sections[1]] = [sections[1], sections[0]];
  sections[0].visible = false;
  sections.find((section) => section.key === 'new_arrivals').productIds = [productId];
  sequelize.query.mockImplementation(async (sql) => {
    if (sql.startsWith('SELECT section_key')) return HOMEPAGE_SECTIONS.map((section) => ({ section_key: section.key }));
    if (sql.startsWith('SELECT id FROM products')) return [{ id: productId }];
    return [];
  });

  const response = await request(app).put('/homepage').send({ sections });
  expect(response.status).toBe(200);
  expect(sequelize.transaction).toHaveBeenCalledTimes(1);
  const update = sequelize.query.mock.calls.find(([sql]) => sql.startsWith('UPDATE homepage_sections'));
  expect(update[1].replacements).toMatchObject({ key: 'promotional_banners', visible: false, sortOrder: 0 });
  const insert = sequelize.query.mock.calls.find(([sql]) => sql.startsWith('INSERT INTO homepage_section_products'));
  expect(insert[1].replacements).toMatchObject({ key: 'new_arrivals', productId, sortOrder: 0 });
});

test('rejects assignments to products that no longer exist', async () => {
  const sections = defaults();
  sections.find((section) => section.key === 'new_arrivals').productIds = ['00000000-0000-0000-0000-000000000001'];
  sequelize.query.mockImplementation(async (sql) => sql.startsWith('SELECT section_key')
    ? HOMEPAGE_SECTIONS.map((section) => ({ section_key: section.key }))
    : []);
  const response = await request(app).put('/homepage').send({ sections });
  expect(response.status).toBe(400);
  expect(sequelize.query.mock.calls.some(([sql]) => sql.startsWith('UPDATE homepage_sections'))).toBe(false);
});
