const express = require('express');
const { randomUUID } = require('node:crypto');
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../models');
const { authMiddleware, adminOnly } = require('../middleware/auth');

const publicRouter = express.Router();
const adminRouter = express.Router();
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

publicRouter.get('/:productId', async (req, res) => {
  const { productId } = req.params;
  const page = Number(req.query.page || 1);
  if (!uuid.test(productId) || !Number.isSafeInteger(page) || page < 1 || page > 10000) {
    return res.status(400).json({ status: 'error', message: 'Invalid product or page' });
  }
  try {
    const [summary] = await sequelize.query(`SELECT COUNT(*) AS count, AVG(rating) AS average
      FROM product_reviews WHERE product_id = :productId AND status = 'approved'`, {
      replacements: { productId }, type: QueryTypes.SELECT,
    });
    const reviews = await sequelize.query(`SELECT rating, comment, created_at FROM product_reviews
      WHERE product_id = :productId AND status = 'approved'
      ORDER BY created_at DESC, id DESC LIMIT 10 OFFSET :offset`, {
      replacements: { productId, offset: (page - 1) * 10 }, type: QueryTypes.SELECT,
    });
    return res.json({ status: 'success', data: { reviews, count: Number(summary.count), average: summary.average === null ? null : Number(summary.average), page } });
  } catch (error) {
    console.error('Product reviews fetch error:', error);
    return res.status(500).json({ status: 'error', message: 'Unable to load reviews' });
  }
});

publicRouter.post('/:productId', authMiddleware, async (req, res) => {
  const { productId } = req.params;
  const userId = req.user.id || req.user.userId;
  const { rating, comment } = req.body || {};
  if (!uuid.test(productId) || !Number.isInteger(rating) || rating < 1 || rating > 5 ||
      typeof comment !== 'string' || !comment.trim() || comment.trim().length > 1000) {
    return res.status(400).json({ status: 'error', message: 'Choose a rating from 1 to 5 and enter a review of up to 1000 characters.' });
  }
  try {
    const [eligible] = await sequelize.query(`SELECT p.id FROM products p
      JOIN order_items oi ON oi.product_id = p.id
      JOIN orders o ON o.id = oi.order_id
      JOIN customers c ON c.id = o.customer_id
      WHERE p.id = :productId AND p.status = 'approved' AND p.deleted_at IS NULL
        AND c.user_id = :userId AND o.order_status = 'delivered'
      LIMIT 1`, { replacements: { productId, userId }, type: QueryTypes.SELECT });
    if (!eligible) {
      return res.status(403).json({ status: 'error', message: 'Only customers with a delivered order for this product can review it.' });
    }
    await sequelize.query(`INSERT INTO product_reviews (id, product_id, user_id, rating, comment, status)
      VALUES (:id, :productId, :userId, :rating, :comment, 'pending')`, {
      replacements: { id: randomUUID(), productId, userId, rating, comment: comment.trim() },
    });
    return res.status(201).json({ status: 'success', message: 'Review submitted for administrator approval.' });
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ status: 'error', message: 'You have already submitted a review for this product.' });
    }
    console.error('Product review submission error:', error);
    return res.status(500).json({ status: 'error', message: 'Unable to submit review' });
  }
});

adminRouter.use(authMiddleware, adminOnly);
adminRouter.get('/', async (req, res) => {
  const status = req.query.status || 'pending';
  const page = Number(req.query.page || 1);
  if (!['pending', 'approved', 'rejected'].includes(status) || !Number.isSafeInteger(page) || page < 1 || page > 10000) {
    return res.status(400).json({ status: 'error', message: 'Invalid review filter' });
  }
  try {
    const reviews = await sequelize.query(`SELECT r.id, r.product_id, p.name AS product_name,
      r.rating, r.comment, r.status, r.created_at
      FROM product_reviews r JOIN products p ON p.id = r.product_id
      WHERE r.status = :status ORDER BY r.created_at DESC, r.id DESC LIMIT 21 OFFSET :offset`, {
      replacements: { status, offset: (page - 1) * 20 }, type: QueryTypes.SELECT,
    });
    return res.json({ status: 'success', data: { reviews: reviews.slice(0, 20), hasMore: reviews.length > 20 } });
  } catch (error) {
    console.error('Review moderation fetch error:', error);
    return res.status(500).json({ status: 'error', message: 'Unable to load reviews' });
  }
});
adminRouter.patch('/:id', async (req, res) => {
  const { id } = req.params;
  const { status } = req.body || {};
  if (!uuid.test(id) || !['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ status: 'error', message: 'Invalid review decision' });
  }
  try {
    const [, affected] = await sequelize.query('UPDATE product_reviews SET status = :status WHERE id = :id AND status <> :status', {
      replacements: { id, status }, type: QueryTypes.UPDATE,
    });
    if (!affected) return res.status(404).json({ status: 'error', message: 'Review not found or already has that status' });
    return res.json({ status: 'success', message: 'Review status updated' });
  } catch (error) {
    console.error('Review moderation error:', error);
    return res.status(500).json({ status: 'error', message: 'Unable to update review' });
  }
});

module.exports = { publicRouter, adminRouter };
