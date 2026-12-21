const express = require('express');
const content = require('../services/siteContent');
const seo = require('../services/storefrontSeo');
const publicRouter = express.Router();
const adminRouter = express.Router();
const handle = (fn) => async (req, res) => {
  try { await fn(req, res); }
  catch (error) {
    console.error('[Site] Request failed:', error.code || error.name);
    res.status(error.statusCode || 503).json({ status: 'error', message: error.statusCode ? error.message : 'Site content or feed is unavailable. Check approved configuration.' });
  }
};
publicRouter.get('/config', handle(async (req, res) => res.json({ status: 'success', data: await content.configuration() })));
publicRouter.get('/documents/:slug', handle(async (req, res) => {
  const document = await content.publicDocument(req.params.slug);
  if (!document) return res.status(404).json({ status: 'error', message: 'Document not found.' });
  res.json({ status: 'success', data: document });
}));
publicRouter.get('/products/:identifier', handle(async (req, res) => {
  const [product] = await seo.products(req.params.identifier);
  if (!product) return res.status(404).json({ status: 'error', message: 'Product not found.' });
  res.json({ status: 'success', data: seo.describe(product) });
}));
publicRouter.get('/sitemap', handle(async (req, res) => res.json({ status: 'success', data: (await seo.products()).map((product) => ({ url: seo.describe(product).url })) })));
publicRouter.get('/merchant-feed', handle(async (req, res) => res.type('application/xml').send(await seo.feed())));
adminRouter.get('/documents', handle(async (req, res) => res.json({ status: 'success', data: await content.list() })));
adminRouter.put('/documents/:slug', handle(async (req, res) => {
  if (!req.adminAccess?.superAdmin) return res.status(403).json({ status: 'error', message: 'Full administrator approval is required.' });
  await content.save(req.params.slug, req.body, req.adminAccess.id);
  res.json({ status: 'success', message: req.body.action === 'publish' ? 'Approved document published.' : 'Draft saved; current approved version unchanged.' });
}));
module.exports = { publicRouter, adminRouter };
