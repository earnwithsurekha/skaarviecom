const express = require('express');
const request = require('supertest');

jest.mock('../../middleware/auth', () => ({
  authMiddleware: (req, res, next) => { req.user = { id: 'admin' }; next(); },
  adminOnly: (req, res, next) => next(),
}));
jest.mock('../../middleware/upload', () => ({
  validateImageQuality: (req, res, next) => next(),
  uploadToS3: jest.fn(),
}));
jest.mock('../../models', () => ({ sequelize: { query: jest.fn() } }));

const { sequelize } = require('../../models');
const { uploadToS3 } = require('../../middleware/upload');
const app = express();
app.use(express.json());
app.use('/banners', require('./banners'));

beforeEach(() => {
  sequelize.query.mockReset();
  uploadToS3.mockReset();
});

test('creates a scheduled banner with separate desktop and mobile images', async () => {
  uploadToS3.mockResolvedValueOnce('/uploads/desktop.png').mockResolvedValueOnce('/uploads/mobile.png');
  sequelize.query.mockResolvedValueOnce([]);
  const response = await request(app).post('/banners')
    .field('title', 'Your Favourite Products')
    .field('ctaText', 'Shop Now')
    .field('displayLayout', 'split')
    .field('bannerType', 'homepage')
    .field('linkUrl', '/products')
    .field('startDate', '2026-12-01')
    .field('endDate', '2026-12-31')
    .attach('image', Buffer.from('desktop'), 'desktop.png')
    .attach('mobileImage', Buffer.from('mobile'), 'mobile.png');
  expect(response.status).toBe(200);
  expect(uploadToS3).toHaveBeenCalledTimes(2);
  const [sql, options] = sequelize.query.mock.calls[0];
  expect(sql).toMatch(/mobile_image_url, cta_text, display_layout/);
  expect(options.replacements).toEqual(expect.arrayContaining([
    '/uploads/desktop.png', '/uploads/mobile.png', 'Shop Now', 'split', '2026-12-01 00:00:00', '2026-12-31 23:59:59',
  ]));
});

test('keeps the existing mobile image when editing without replacing it', async () => {
  sequelize.query.mockResolvedValueOnce([[{ image_url: '/desktop.png', mobile_image_url: '/mobile.png', display_layout: 'image' }]])
    .mockResolvedValueOnce([]);
  const response = await request(app).put('/banners/banner-1').send({
    title: 'Promotion', ctaText: 'Shop Now', bannerType: 'homepage', linkUrl: '/products', isActive: true,
  });
  expect(response.status).toBe(200);
  expect(sequelize.query.mock.calls[1][1].replacements).toEqual(expect.arrayContaining(['/desktop.png', '/mobile.png', 'Shop Now', 1]));
});

test('rejects a CTA without a link and an invalid date range', async () => {
  const noLink = await request(app).post('/banners').send({ title: 'Promotion', bannerType: 'homepage', ctaText: 'Shop Now', displayLayout: 'split' });
  expect(noLink.status).toBe(400);
  const badDates = await request(app).post('/banners').send({
    title: 'Promotion', bannerType: 'homepage', startDate: '2026-12-31', endDate: '2026-12-01',
  });

  expect(badDates.status).toBe(400);
  expect(sequelize.query).not.toHaveBeenCalled();
});

test('defaults promotional uploads to the as-is image layout', async () => {
  sequelize.query.mockResolvedValueOnce([]);
  const response = await request(app).post('/banners').send({
    title: 'Sale', bannerType: 'promotional', imageUrl: '/sale.png', linkUrl: '/products',
  });
  expect(response.status).toBe(200);
  expect(sequelize.query.mock.calls[0][1].replacements).toContain('image');
});
