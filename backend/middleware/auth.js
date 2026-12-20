const { verifyToken } = require('../utils/jwt');
const { ROLES } = require('../config/constants');

// Verify JWT token
const authMiddleware = async (req, res, next) => {
  let decoded;
  try {
    const token = req.headers.authorization?.split(' ')[1];

    if (!token) {
      console.log('[Auth] No token found');
      return res.status(401).json({
        status: 'error',
        message: 'Access denied. No token provided'
      });
    }

    decoded = verifyToken(token);
  } catch (error) {
    console.error('[Auth] Token verification error:', error.message);
    return res.status(401).json({
      status: 'error',
      message: 'Invalid or expired token'
    });
  }
  try {
    await require('../services/adminMfa').verifySession(decoded);
    req.user = decoded;
    next();
  } catch (error) {
    console.error('[Auth] Session verification failed:', error.code || error.name);
    return res.status(error.statusCode || 503).json({
      status: 'error', message: error.statusCode ? error.message : 'Unable to verify administrator access. Try again later.',
    });
  }
};

const activeAccount = async (req, res, next) => {
  try {
    const { QueryTypes } = require('sequelize');
    const [account] = await require('../config/database').query('SELECT id FROM users WHERE id = :id AND is_active = 1',
      { replacements: { id: req.user.id || req.user.userId }, type: QueryTypes.SELECT });
    if (!account) return res.status(403).json({ status: 'error', message: 'Your account has been deactivated' });
    next();
  } catch (error) {
    console.error('Unable to verify active account:', error);
    return res.status(503).json({ status: 'error', message: 'Unable to verify account access' });
  }
};

// Check if user is a manufacturer
const manufacturerOnly = (req, res, next) => {
  if (req.user.role !== ROLES.MANUFACTURER) {
    return res.status(403).json({
      status: 'error',
      message: 'Access denied. Manufacturers only'
    });
  }
  return activeAccount(req, res, next);
};

// Check if user is an admin
const adminOnly = (req, res, next) => {
  if (req.adminAccess && ['admin', 'staff'].includes(req.user.role)) return next();
  if (req.user.role !== ROLES.ADMIN) {
    return res.status(403).json({
      status: 'error',
      message: 'Access denied. Admins only'
    });
  }
  next();
};

const customerSupportOnly = (req, res, next) => {
  if (req.user.role !== ROLES.CUSTOMER_SUPPORT) {
    return res.status(403).json({
      status: 'error',
      message: 'Access denied. Customer support only'
    });
  }
  next();
};

const adminOrCustomerSupport = (req, res, next) => {
  if (req.adminAccess && req.user.role === 'staff') return next();
  if (![ROLES.ADMIN, ROLES.CUSTOMER_SUPPORT].includes(req.user.role)) {
    return res.status(403).json({
      status: 'error',
      message: 'Access denied'
    });
  }
  next();
};

// Check if user is admin or manufacturer
const adminOrManufacturer = (req, res, next) => {
  if (req.user.role !== ROLES.ADMIN && req.user.role !== ROLES.MANUFACTURER) {
    return res.status(403).json({
      status: 'error',
      message: 'Access denied'
    });
  }
  next();
};

module.exports = {
  authMiddleware,
  activeAccount,
  manufacturerOnly,
  adminOnly,
  customerSupportOnly,
  adminOrCustomerSupport,
  adminOrManufacturer
};
