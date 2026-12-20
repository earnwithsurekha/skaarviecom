const express = require('express');
const { randomUUID } = require('node:crypto');
const bcrypt = require('bcryptjs');
const { QueryTypes } = require('sequelize');
const { body, query, validationResult } = require('express-validator');
const sequelize = require('../../config/database');
const Notification = require('../../models/notification');
const { staffRoles } = require('../../config/adminPermissions');
const router = express.Router();
const select = (sql, replacements = {}, transaction) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ status: 'error', message: errors.array()[0].msg, errors: errors.array() });
  next();
};
const pageRules = [query('page').optional().isInt({ min: 1, max: 1000000 }), query('limit').optional().isInt({ min: 1, max: 100 }),
  query('search').optional().isString().isLength({ max: 100 })];
const paging = (req) => {
  const page = Number(req.query.page || 1);
  const limit = Number(req.query.limit || 20);
  return { page, limit, offset: (page - 1) * limit, search: `%${req.query.search || ''}%` };
};
const fail = (res, error, message) => {
  console.error(message, error);
  return res.status(500).json({ status: 'error', message });
};
const success = (res, data) => res.json({ status: 'success', data });
router.get('/access', (req, res) => success(res, req.adminAccess));

router.get('/customers', pageRules, validate, async (req, res) => {
  try {
    const params = paging(req);
    const where = '(c.full_name LIKE :search OR u.email LIKE :search OR u.mobile LIKE :search)';
    const customers = await select(`SELECT c.id, c.full_name, u.email, u.mobile, u.is_active, c.city, c.state, c.address, c.pincode,
      c.total_orders, c.total_spent, c.created_at FROM customers c JOIN users u ON u.id = c.user_id
      WHERE ${where} ORDER BY c.created_at DESC, c.id LIMIT :limit OFFSET :offset`, params);
    const [count] = await select(`SELECT COUNT(*) AS total FROM customers c JOIN users u ON u.id = c.user_id WHERE ${where}`, params);
    return success(res, { customers, pagination: { ...params, total: Number(count.total) } });
  } catch (error) { return fail(res, error, 'Unable to load customers'); }
});
router.patch('/customers/:id', [body('is_active').optional().isBoolean({ strict: true }),
  body('full_name').optional().isString().trim().isLength({ min: 1, max: 150 }),
  body('city').optional().isString().trim().isLength({ max: 100 }),
  body('state').optional().isString().trim().isLength({ max: 100 }),
  body('address').optional().isString().trim().isLength({ max: 2000 }),
  body('pincode').optional().isString().matches(/^(\d{6})?$/)], validate, async (req, res) => {
  const fields = ['full_name','city','state','address','pincode'].filter((key) => req.body[key] !== undefined);
  if (!fields.length && req.body.is_active === undefined) return res.status(400).json({ status: 'error', message: 'Provide customer profile or access changes' });
  try {
    const found = await sequelize.transaction(async (transaction) => {
      const [customer] = await select('SELECT user_id FROM customers WHERE id = :id FOR UPDATE', { id: req.params.id }, transaction);
      if (!customer) return false;
      if (req.body.is_active !== undefined) await sequelize.query('UPDATE users SET is_active = :active, updated_at = NOW() WHERE id = :id',
        { replacements: { id: customer.user_id, active: req.body.is_active }, transaction });
      if (fields.length) {
        const replacements = Object.fromEntries(fields.map((key) => [key, req.body[key]]));
        await sequelize.query(`UPDATE customers SET ${fields.map((key) => `${key} = :${key}`).join(', ')}, updated_at = NOW() WHERE id = :id`,
          { replacements: { ...replacements, id: req.params.id }, transaction });
      }
      return true;
    });
    if (!found) return res.status(404).json({ status: 'error', message: 'Customer not found' });
    return success(res, {});
  } catch (error) { return fail(res, error, 'Unable to update customer access'); }
});
router.get('/inventory', pageRules, query('status').optional().isIn(['all', 'low', 'out']), validate, async (req, res) => {
  try {
    const params = paging(req);
    const stock = req.query.status === 'out' ? 'AND p.stock_quantity = 0' :
      req.query.status === 'low' ? 'AND p.stock_quantity <= p.low_stock_threshold' : '';
    const where = `p.deleted_at IS NULL AND (p.name LIKE :search OR p.sku LIKE :search OR m.company_name LIKE :search) ${stock}`;
    const products = await select(`SELECT p.id, p.name, p.sku, m.company_name, p.status, p.stock_quantity, p.low_stock_threshold,
      (SELECT SUM(v.stock_quantity) FROM product_variants v WHERE v.product_id = p.id) AS variant_stock,
      p.updated_at FROM products p JOIN manufacturers m ON m.id = p.manufacturer_id
      WHERE ${where} ORDER BY p.stock_quantity ASC, p.id LIMIT :limit OFFSET :offset`, params);
    const [count] = await select(`SELECT COUNT(*) AS total FROM products p JOIN manufacturers m ON m.id = p.manufacturer_id WHERE ${where}`, params);
    return success(res, { products, pagination: { ...params, total: Number(count.total) } });
  } catch (error) { return fail(res, error, 'Unable to monitor inventory'); }
});

router.get('/staff', pageRules, validate, async (req, res) => {
  try {
    const params = paging(req);
    const staff = await select(`SELECT u.id, u.email, u.mobile, u.full_name, u.is_active, s.staff_role FROM admin_staff s
      JOIN users u ON u.id = s.user_id WHERE u.role = 'staff' AND (u.email LIKE :search OR u.full_name LIKE :search)
      ORDER BY u.created_at DESC, u.id LIMIT :limit OFFSET :offset`, params);
    const [count] = await select(`SELECT COUNT(*) AS total FROM admin_staff s JOIN users u ON u.id = s.user_id
      WHERE u.role = 'staff' AND (u.email LIKE :search OR u.full_name LIKE :search)`, params);
    return success(res, { staff, roles: staffRoles, pagination: { ...params, total: Number(count.total) } });
  } catch (error) { return fail(res, error, 'Unable to load staff'); }
});
router.post('/staff', [body('email').isEmail().normalizeEmail(), body('mobile').isString().matches(/^\d{10}$/),
  body('full_name').isString().trim().isLength({ min: 1, max: 150 }),
  body('password').isString().isLength({ min: 12, max: 72 }), body('staff_role').isIn(Object.keys(staffRoles))], validate, async (req, res) => {
  try {
    const id = randomUUID();
    const password = await bcrypt.hash(req.body.password, 12);
    await sequelize.transaction(async (transaction) => {
      await sequelize.query(`INSERT INTO users (id, email, mobile, full_name, password, role, status, is_active, created_at, updated_at)
        VALUES (:id, :email, :mobile, :name, :password, 'staff', 'approved', 1, NOW(), NOW())`,
      { replacements: { id, email: req.body.email, mobile: req.body.mobile, name: req.body.full_name, password }, transaction });
      await sequelize.query('INSERT INTO admin_staff (user_id, staff_role) VALUES (:id, :role)',
        { replacements: { id, role: req.body.staff_role }, transaction });
    });
    return res.status(201).json({ status: 'success', data: { id } });
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') return res.status(409).json({ status: 'error', message: 'Email or mobile already registered' });
    return fail(res, error, 'Unable to create staff account');
  }
});
router.patch('/staff/:id', [body('staff_role').isIn(Object.keys(staffRoles)), body('is_active').isBoolean({ strict: true }),
  body('password').optional().isString().isLength({ min: 12, max: 72 })], validate, async (req, res) => {
  try {
    const password = req.body.password ? await bcrypt.hash(req.body.password, 12) : null;
    const found = await sequelize.transaction(async (transaction) => {
      const [staff] = await select("SELECT id FROM users WHERE id = :id AND role = 'staff' FOR UPDATE", { id: req.params.id }, transaction);
      if (!staff) return false;
      await sequelize.query(`UPDATE users SET is_active = :active, password = COALESCE(:password, password), updated_at = NOW()
        WHERE id = :id AND role = 'staff'`, { replacements: { id: staff.id, active: req.body.is_active, password }, transaction });
      await sequelize.query('UPDATE admin_staff SET staff_role = :role WHERE user_id = :id',
        { replacements: { id: staff.id, role: req.body.staff_role }, transaction });
      return true;
    });
    if (!found) return res.status(404).json({ status: 'error', message: 'Staff account not found' });
    return success(res, {});
  } catch (error) { return fail(res, error, 'Unable to update staff account'); }
});

router.get('/activity', pageRules, validate, async (req, res) => {
  try {
    const params = paging(req);
    const logs = await select(`SELECT id, actor_id, actor_role, method, path, response_status, created_at
      FROM admin_activity_logs WHERE path LIKE :search ORDER BY created_at DESC, id LIMIT :limit OFFSET :offset`, params);
    const [count] = await select('SELECT COUNT(*) AS total FROM admin_activity_logs WHERE path LIKE :search', params);
    return success(res, { logs, pagination: { ...params, total: Number(count.total) } });
  } catch (error) { return fail(res, error, 'Unable to load activity logs'); }
});

const couponRules = [body('code').isString().trim().toUpperCase().matches(/^[A-Z0-9_-]{3,40}$/),
  body('discount_type').isIn(['fixed', 'percentage']), body('discount_value').isFloat({ gt: 0, max: 1000000 }),
  body('minimum_spend').isFloat({ min: 0, max: 100000000 }), body('is_active').isBoolean({ strict: true }),
  body('expires_at').optional({ nullable: true }).isISO8601()];
router.get('/coupons', pageRules, validate, async (req, res) => {
  try {
    const params = paging(req);
    const coupons = await select('SELECT * FROM admin_coupons WHERE code LIKE :search ORDER BY created_at DESC, id LIMIT :limit OFFSET :offset', params);
    const [count] = await select('SELECT COUNT(*) AS total FROM admin_coupons WHERE code LIKE :search', params);
    return success(res, { coupons, pagination: { ...params, total: Number(count.total) } });
  } catch (error) { return fail(res, error, 'Unable to load coupons'); }
});
async function saveCoupon(req, res) {
  if (req.body.discount_type === 'percentage' && Number(req.body.discount_value) > 100)
    return res.status(400).json({ status: 'error', message: 'Percentage discount cannot exceed 100%' });
  try {
    const params = { ...req.body, id: req.params.id || randomUUID(), expires_at: req.body.expires_at ? new Date(req.body.expires_at) : null };
    if (req.params.id) {
      const [coupon] = await select('SELECT id FROM admin_coupons WHERE id = :id', { id: req.params.id });
      if (!coupon) return res.status(404).json({ status: 'error', message: 'Coupon not found' });
      await sequelize.query(`UPDATE admin_coupons SET code = :code, discount_type = :discount_type,
        discount_value = :discount_value, minimum_spend = :minimum_spend, expires_at = :expires_at, is_active = :is_active WHERE id = :id`,
      { replacements: params });
    } else await sequelize.query(`INSERT INTO admin_coupons (id, code, discount_type, discount_value, minimum_spend, expires_at, is_active)
      VALUES (:id, :code, :discount_type, :discount_value, :minimum_spend, :expires_at, :is_active)`, { replacements: params });
    return res.status(req.params.id ? 200 : 201).json({ status: 'success', data: { id: params.id } });
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') return res.status(409).json({ status: 'error', message: 'Coupon code already exists' });
    return fail(res, error, 'Unable to save coupon');
  }
}
router.post('/coupons', couponRules, validate, saveCoupon);
router.put('/coupons/:id', couponRules, validate, saveCoupon);

router.get('/notifications', pageRules, validate, async (req, res) => {
  try {
    const params = paging(req);
    const notifications = await select(`SELECT n.id, n.user_id, u.email, n.title, n.message, n.priority, n.is_read, n.created_at
      FROM notifications n JOIN users u ON u.id = n.user_id WHERE (n.title LIKE :search OR u.email LIKE :search)
      ORDER BY n.created_at DESC, n.id LIMIT :limit OFFSET :offset`, params);
    const [count] = await select(`SELECT COUNT(*) AS total FROM notifications n JOIN users u ON u.id = n.user_id
      WHERE (n.title LIKE :search OR u.email LIKE :search)`, params);
    return success(res, { notifications, pagination: { ...params, total: Number(count.total) } });
  } catch (error) { return fail(res, error, 'Unable to load notifications'); }
});
router.post('/notifications', [body('email').isEmail().normalizeEmail(),
  body('title').isString().trim().isLength({ min: 1, max: 255 }), body('message').isString().trim().isLength({ min: 1, max: 10000 }),
  body('priority').isIn(['low', 'normal', 'high', 'urgent'])], validate, async (req, res) => {
  try {
    const [user] = await select('SELECT id FROM users WHERE email = :email AND is_active = 1', { email: req.body.email });
    if (!user) return res.status(404).json({ status: 'error', message: 'Active recipient not found' });
    const notification = await Notification.create({ userId: user.id, type: 'admin_message', title: req.body.title,
      message: req.body.message, priority: req.body.priority });
    return res.status(201).json({ status: 'success', data: { id: notification.id } });
  } catch (error) { return fail(res, error, 'Unable to send in-app notification'); }
});
router.delete('/notifications/:id', async (req, res) => {
  try {
    const count = await Notification.destroy({ where: { id: req.params.id } });
    if (!count) return res.status(404).json({ status: 'error', message: 'Notification not found' });
    return success(res, {});
  } catch (error) { return fail(res, error, 'Unable to remove notification'); }
});
module.exports = router;
