const { randomUUID } = require('node:crypto');
const { QueryTypes } = require('sequelize');
const sequelize = require('../config/database');
const { staffRoles, permissionFor } = require('../config/adminPermissions');

async function adminAccess(req, res, next) {
  res.set('Cache-Control', 'private, no-store');
  try {
    const id = req.user?.id || req.user?.userId;
    if (!id || !['admin', 'staff', 'customer_support'].includes(req.user.role))
      return res.status(403).json({ status: 'error', message: 'Admin or authorised staff access required' });
    const [user] = await sequelize.query(
      'SELECT id, role FROM users WHERE id = :id AND is_active = 1',
      { replacements: { id }, type: QueryTypes.SELECT },
    );
    if (!user || user.role !== req.user.role)
      return res.status(403).json({ status: 'error', message: 'Account access has been revoked' });
    let role = 'Administrator';
    let permissions = [];
    if (user.role === 'staff') {
      const [staff] = await sequelize.query('SELECT staff_role FROM admin_staff WHERE user_id = :id',
        { replacements: { id }, type: QueryTypes.SELECT });
      role = staff?.staff_role;
      permissions = staffRoles[role];
      if (!permissions) return res.status(403).json({ status: 'error', message: 'Staff role has not been assigned' });
    }
    const permission = permissionFor(req.originalUrl, req.method);
    if (user.role === 'customer_support') {
      role = 'Customer support';
      permissions = ['orders'];
      if (permission !== 'orders' || req.method !== 'GET')
        return res.status(403).json({ status: 'error', message: 'Customer support has read-only order access' });
    }
    if (role === 'Support' && ['customers', 'orders'].includes(permission) && req.method !== 'GET')
      return res.status(403).json({ status: 'error', message: 'Support staff have read-only customer and order access' });
    if (user.role !== 'admin' && permission !== 'access' && !permissions.includes(permission))
      return res.status(403).json({ status: 'error', message: 'Your staff role does not permit this action' });
    req.adminAccess = { id: user.id, superAdmin: user.role === 'admin', role, permissions };
    req.user.id = user.id;
    req.user.userId = user.id;
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) || permission === 'reports' && req.path.endsWith('/export')) {
      const auditId = randomUUID();
      await sequelize.query(`INSERT INTO admin_activity_logs (id, actor_id, actor_role, method, path, response_status)
        VALUES (:auditId, :id, :role, :method, :path, 0)`,
      { replacements: { auditId, id, role, method: req.method, path: req.originalUrl.split('?')[0].slice(0, 500) } });
      res.once('finish', () => {
        sequelize.query('UPDATE admin_activity_logs SET response_status = :status WHERE id = :id',
          { replacements: { id: auditId, status: res.statusCode } })
          .catch((error) => console.error('Unable to finalise admin activity log:', error));
      });
    }
    next();
  } catch (error) {
    console.error('Admin access verification failed:', error);
    res.status(503).json({ status: 'error', message: 'Unable to verify admin access or record activity. Check admin database setup.' });
  }
}

module.exports = adminAccess;
