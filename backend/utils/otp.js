const { randomInt, createHmac, timingSafeEqual } = require('node:crypto');
const generateOtp = () => String(randomInt(100000, 1000000));
const hashOtp = (id, code) => createHmac('sha256', process.env.JWT_SECRET).update(`email-otp:${id}:${code}`).digest('hex');
const matchesOtp = (expected, id, code) => {
  if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected) || typeof code !== 'string' || !/^\d{6}$/.test(code)) return false;
  return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(hashOtp(id, code), 'hex'));
};
module.exports = { generateOtp, hashOtp, matchesOtp };
