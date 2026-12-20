const express = require('express');
const { QueryTypes } = require('sequelize');
const { authMiddleware, adminOnly } = require('../../middleware/auth');
const { sequelize } = require('../../models');
const { HOMEPAGE_SECTIONS } = require('../../config/homepageSections');
const { getSections } = require('../../services/homepageSections');

const router = express.Router();
const definitions = new Map(HOMEPAGE_SECTIONS.map((section) => [section.key, section]));
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function validateSections(sections) {
  if (!Array.isArray(sections) || sections.length !== HOMEPAGE_SECTIONS.length) return 'All homepage sections are required';
  const seen = new Set();
  for (const section of sections) {
    const definition = section && definitions.get(section.key);
    if (!definition || seen.has(section.key)) return 'Invalid or duplicate homepage section';
    seen.add(section.key);
    if (typeof section.visible !== 'boolean') return 'Section visibility must be true or false';
    if (!Array.isArray(section.productIds) || section.productIds.length > 20 ||
        section.productIds.some((id) => typeof id !== 'string' || !uuid.test(id)) ||
        new Set(section.productIds).size !== section.productIds.length) return 'Invalid assigned products';
    if (definition.type !== 'products' && section.productIds.length) return 'Products cannot be assigned to this section';
  }
  return null;
}

router.get('/', authMiddleware, adminOnly, async (req, res) => {
  try {
    res.json({ status: 'success', data: { sections: await getSections(sequelize) } });
  } catch (error) {
    console.error('Homepage sections fetch error:', error);
    res.status(500).json({ status: 'error', message: 'Failed to load homepage sections' });
  }
});

router.put('/', authMiddleware, adminOnly, async (req, res) => {
  const sections = req.body?.sections;
  const error = validateSections(sections);
  if (error) return res.status(400).json({ status: 'error', message: error });

  try {
    await sequelize.transaction(async (transaction) => {
      const current = await sequelize.query('SELECT section_key FROM homepage_sections FOR UPDATE', { type: QueryTypes.SELECT, transaction });
      if (current.length !== HOMEPAGE_SECTIONS.length || current.some((row) => !definitions.has(row.section_key))) {
        throw new Error('Homepage section configuration is incomplete');
      }
      const ids = [...new Set(sections.flatMap((section) => section.productIds))];
      if (ids.length) {
        const products = await sequelize.query('SELECT id FROM products WHERE id IN (:ids) AND deleted_at IS NULL', {
          replacements: { ids }, type: QueryTypes.SELECT, transaction,
        });
        if (products.length !== ids.length) {
          const validationError = new Error('One or more assigned products no longer exist');
          validationError.statusCode = 400;
          throw validationError;
        }
      }
      for (const [index, section] of sections.entries()) {
        await sequelize.query('UPDATE homepage_sections SET sort_order = :sortOrder, is_visible = :visible WHERE section_key = :key', {
          replacements: { sortOrder: index, visible: section.visible, key: section.key }, transaction,
        });
        await sequelize.query('DELETE FROM homepage_section_products WHERE section_key = :key', {
          replacements: { key: section.key }, transaction,
        });
        for (const [sortOrder, productId] of section.productIds.entries()) {
          await sequelize.query('INSERT INTO homepage_section_products (section_key, product_id, sort_order) VALUES (:key, :productId, :sortOrder)', {
            replacements: { key: section.key, productId, sortOrder }, transaction,
          });
        }
      }
    });
    res.json({ status: 'success', message: 'Homepage sections updated' });
  } catch (error) {
    console.error('Homepage sections update error:', error);
    res.status(error.statusCode || 500).json({ status: 'error', message: error.statusCode ? error.message : 'Failed to update homepage sections' });
  }
});

module.exports = router;
module.exports.validateSections = validateSections;
