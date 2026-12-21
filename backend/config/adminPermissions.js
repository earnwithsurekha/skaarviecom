const staffRoles = {
  Operations: ['customers', 'orders', 'returns', 'replacements', 'inventory', 'support', 'notifications', 'shipping'],
  Finance: ['reports', 'settlements', 'withdrawals', 'wallets', 'payments', 'shipping'],
  Catalogue: ['products', 'product-reviews', 'categories', 'inventory', 'banners', 'homepage-sections', 'demand-analytics'],
  Support: ['customers', 'orders', 'support', 'notifications'],
};

function permissionFor(path, method = 'GET') {
  const parts = path.split('?')[0].replace(/^\/api\/admin\/?/, '').split('/');
  if (parts[0] === 'access') return 'access';
  if (parts[0] === 'shipping' && method !== 'GET') return parts.includes('financial-record') ? 'payments' : 'orders';
  if (parts[0] === 'seller') return parts[1] === 'tickets' ? 'support' : 'manufacturers';
  // Only full administrators can change financial configuration or manage staff.
  if (parts[0] === 'products' && parts.includes('pricing') && method !== 'GET') return 'settings';
  return parts[0];
}

module.exports = { staffRoles, permissionFor };
