const jwt = require('jsonwebtoken');

const generateToken = (payload, expiresIn = ['admin', 'staff'].includes(payload.role) ? '15m' : process.env.JWT_EXPIRE || '15m') => {
  if (['admin', 'staff'].includes(payload.role) && (!payload.mfa_verified || !payload.session_id))
    throw new Error('Administrator MFA is required');
  return jwt.sign({ ...payload, token_use: 'access' }, process.env.JWT_SECRET, { expiresIn });
};

const verifyToken = (token) => {
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (!payload || typeof payload !== 'object' || payload.token_use !== 'access') throw new Error('Not an access token');
    if (['admin', 'staff'].includes(payload.role) && (payload.mfa_verified !== true || typeof payload.session_id !== 'string'))
      throw new Error('Administrator MFA is required');
    return payload;
  } catch (error) {
    throw new Error('Invalid or expired token');
  }
};

const generateRefreshToken = (payload) => {
  return jwt.sign({ ...payload, token_use: 'refresh' }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_REFRESH_EXPIRE || '7d'
  });
};

const verifyRefreshToken = (token) => {
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (!payload || typeof payload !== 'object' || payload.token_use !== 'refresh') throw new Error('Not a refresh token');
    return payload;
  } catch {
    throw Object.assign(new Error('Invalid refresh token'), { statusCode: 401 });
  }
};

module.exports = {
  generateToken,
  verifyToken,
  generateRefreshToken,
  verifyRefreshToken
};
