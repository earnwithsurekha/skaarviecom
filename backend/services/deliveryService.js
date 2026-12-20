const axios = require('axios');

class DeliveryError extends Error {
  constructor(message, statusCode = 503) {
    super(message);
    this.statusCode = statusCode;
  }
}

let cachedToken;
let tokenExpiresAt = 0;
let tokenRequest;

function courierEstimate(couriers) {
  const dates = couriers.map((courier) => {
    const raw = typeof courier.etd === 'string' ? courier.etd.trim() : '';
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    const named = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2}), (\d{4})$/.exec(raw);
    if (!iso && !named) return null;
    const year = Number(iso ? iso[1] : named[3]);
    const month = iso ? Number(iso[2]) : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(named[1]) + 1;
    const day = Number(iso ? iso[3] : named[2]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return date.toISOString().slice(0, 10);
  }).filter(Boolean).sort();
  return dates.length ? { estimatedDeliveryFrom: dates[0], estimatedDeliveryTo: dates[dates.length - 1] } : {};
}

async function getShiprocketToken() {
  if (cachedToken && Date.now() < tokenExpiresAt) return cachedToken;
  if (!process.env.SHIPROCKET_EMAIL || !process.env.SHIPROCKET_PASSWORD) {
    throw new DeliveryError('Delivery checking is not configured yet.');
  }
  if (!tokenRequest) {
    tokenRequest = axios.post('https://apiv2.shiprocket.in/v1/external/auth/login', {
      email: process.env.SHIPROCKET_EMAIL,
      password: process.env.SHIPROCKET_PASSWORD,
    }, { timeout: 10000, maxRedirects: 0 }).then(({ data }) => {
      if (typeof data?.token !== 'string' || !data.token) throw new Error('Invalid authentication response');
      cachedToken = data.token;
      tokenExpiresAt = Date.now() + 6 * 60 * 60 * 1000;
      return cachedToken;
    }).finally(() => { tokenRequest = undefined; });
  }
  return tokenRequest;
}

async function checkCourier(pickupPin, pin, weight, cod) {
  let token = await getShiprocketToken();
  const request = async () => {
    const { data } = await axios.get('https://apiv2.shiprocket.in/v1/external/courier/serviceability/', {
      params: { pickup_postcode: pickupPin, delivery_postcode: pin, weight, cod },
      headers: { Authorization: `Bearer ${token}` },
      timeout: 10000,
      maxRedirects: 0,
    });
    if ((data?.status !== undefined && data.status !== 200 && data.status !== true) ||
        !Array.isArray(data?.data?.available_courier_companies)) {
      throw new Error('Invalid serviceability response');
    }
    const couriers = data.data.available_courier_companies;
    return { available: couriers.length > 0, ...courierEstimate(couriers) };
  };
  try {
    return await request();
  } catch (error) {
    if (error.response?.status !== 401) throw error;
    if (cachedToken === token) {
      cachedToken = undefined;
      tokenExpiresAt = 0;
    }
    token = await getShiprocketToken();
    return request();
  }
}

async function checkDelivery({ items, pin, paymentMethod }) {
  const { Product, Manufacturer } = require('../models');
  if (typeof pin !== 'string' || !/^[1-9]\d{5}$/.test(pin)) {
    throw new DeliveryError('Enter a valid six-digit delivery PIN.', 400);
  }
  if (!['cod', 'razorpay', 'cashfree'].includes(paymentMethod)) {
    throw new DeliveryError('Select a valid payment method.', 400);
  }
  if (!Array.isArray(items) || items.length === 0 || items.some((item) => (
    !item || typeof item.productId !== 'string' || !item.productId.trim() ||
    !Number.isInteger(Number(item.quantity)) || Number(item.quantity) < 1
  ))) {
    throw new DeliveryError('The cart contains invalid products or quantities.', 400);
  }
  const productIds = [...new Set(items.map((item) => item.productId))];
  const products = await Product.findAll({
    attributes: ['id', 'name', 'weight'],
    where: { id: productIds, status: 'approved' },
    include: [{ model: Manufacturer, as: 'manufacturer', attributes: ['pincode'] }],
  });
  const byId = new Map(products.map((product) => [product.id, product]));
  const checks = new Map();
  const results = [];

  for (const id of productIds) {
    const product = byId.get(id);
    if (!product) {
      results.push({ productId: id, name: null, available: false });
      continue;
    }
    const weight = Number(product.weight);
    if (!Number.isFinite(weight) || weight <= 0) {
      results.push({ productId: id, name: product.name, available: null, message: 'Product weight is missing. Please contact support.' });
      continue;
    }
    const pickupPin = product.manufacturer?.pincode?.trim();
    if (!/^[1-9]\d{5}$/.test(pickupPin || '')) {
      results.push({ productId: id, name: product.name, available: null, message: 'Manufacturer pickup PIN is missing. Please contact support.' });
      continue;
    }
    const chargeWeight = Math.max(0.5, weight);
    const cod = paymentMethod === 'cod' ? 1 : 0;
    const key = `${pickupPin}:${chargeWeight}:${cod}`;
    if (!checks.has(key)) checks.set(key, checkCourier(pickupPin, pin, chargeWeight, cod));
    try {
      const delivery = await checks.get(key);
      results.push({ productId: id, name: product.name, ...delivery });
    } catch (error) {
      if (!(error instanceof DeliveryError)) {
        console.error('[Delivery] Shiprocket check failed:', error.response?.status || error.code || error.name);
      }
      results.push({
        productId: id, name: product.name, available: null,
        message: error instanceof DeliveryError ? error.message : 'Delivery availability could not be checked. Please try again.',
      });
    }
  }
  return results;
}

async function shiprocketRequest(method, path, data) {
  if (!/^\/[a-z0-9/_-]+$/i.test(path)) throw new DeliveryError('Invalid logistics operation.', 400);
  let token = await getShiprocketToken();
  const request = () => axios.request({
    method, url: `https://apiv2.shiprocket.in/v1/external${path}`, timeout: 15000, maxRedirects: 0,
    headers: { Authorization: `Bearer ${token}` },
    ...(method === 'GET' ? { params: data } : { data }),
  });
  let response;
  try { response = await request(); }
  catch (error) {
    if (error.response?.status !== 401) throw error;
    if (cachedToken === token) { cachedToken = undefined; tokenExpiresAt = 0; }
    token = await getShiprocketToken();
    response = await request();
  }
  return response.data;
}
module.exports = { checkDelivery, DeliveryError, shiprocketRequest };
