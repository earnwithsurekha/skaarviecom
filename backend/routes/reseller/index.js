const express = require('express');
const router = express.Router();

router.use(require('../../middleware/resellerAccess'));

// Import route modules
const dashboardRoutes = require('./dashboard');
const productsRoutes = require('./products');
const walletRoutes = require('./wallet');
const earningsRoutes = require('./earnings');
const ordersRoutes = require('./orders');
const referralsRoutes = require('./referrals');
const profileRoutes = require('./profile');
const withdrawalsRoutes = require('./withdrawals');
const mediaRoutes = require('./media');
const myStoreRoutes = require('./myStore');
const analyticsRoutes = require('./analytics');
const leaderboardRoutes = require('./leaderboard');
const supportRoutes = require('./support');

// Mount routes
router.use('/dashboard', dashboardRoutes);
router.use('/products', productsRoutes);
router.use('/wallet', walletRoutes);
router.use('/earnings', earningsRoutes);
router.use('/orders', ordersRoutes);
router.use('/referrals', referralsRoutes);
router.use('/profile', profileRoutes);
router.use('/withdrawals', withdrawalsRoutes);
router.use('/media', mediaRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/leaderboard', leaderboardRoutes);
router.use('/support', supportRoutes);
router.use('/', myStoreRoutes);

module.exports = router;
