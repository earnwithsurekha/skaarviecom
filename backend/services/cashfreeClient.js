const axios = require('axios');
const { createHmac, timingSafeEqual } = require('node:crypto');

class PaymentError extends Error {
  constructor(message, statusCode = 502, code = 'PAYMENT_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}
function configuration() {
  const mode = process.env.CASHFREE_ENVIRONMENT || 'sandbox';
  if (!['sandbox', 'production'].includes(mode))
    throw new PaymentError(
      'Invalid Cashfree environment',
      503,
      'NOT_CONFIGURED',
    );
  if (process.env.CASHFREE_ENABLED !== 'true')
    throw new PaymentError(
      'Online payments are not enabled',
      503,
      'NOT_CONFIGURED',
    );
  const clientId = process.env.CASHFREE_CLIENT_ID;
  const secret = process.env.CASHFREE_CLIENT_SECRET;
  if (!clientId || !secret)
    throw new PaymentError(
      'Cashfree credentials are not configured',
      503,
      'NOT_CONFIGURED',
    );
  let origin, webhook;
  try {
    origin = new URL(process.env.CASHFREE_RETURN_ORIGIN);
    webhook = new URL(process.env.CASHFREE_WEBHOOK_URL);
  } catch {
    throw new PaymentError(
      'Cashfree callback URLs are not configured',
      503,
      'NOT_CONFIGURED',
    );
  }
  for (const url of [origin, webhook]) {
    if (
      url.username ||
      url.password ||
      url.hash ||
      !['http:', 'https:'].includes(url.protocol) ||
      (url.protocol !== 'https:' &&
        !(
          mode === 'sandbox' &&
          ['localhost', '127.0.0.1'].includes(url.hostname)
        ))
    )
      throw new PaymentError(
        'Cashfree callbacks require HTTPS (localhost is sandbox-only)',
        503,
        'NOT_CONFIGURED',
      );
  }
  if (origin.pathname !== '/' || origin.search || webhook.search)
    throw new PaymentError(
      'Use an origin for the return URL and an exact webhook endpoint',
      503,
      'NOT_CONFIGURED',
    );
  return {
    mode,
    clientId,
    secret,
    origin: origin.origin,
    webhook: webhook.href,
    baseUrl:
      mode === 'production'
        ? 'https://api.cashfree.com/pg'
        : 'https://sandbox.cashfree.com/pg',
    version: '2026-01-01',
  };
}
function publicConfiguration() {
  try {
    const config = configuration();
    return { enabled: true, mode: config.mode };
  } catch (error) {
    if (!(error instanceof PaymentError)) throw error;
    return { enabled: false, message: error.message };
  }
}
async function request(method, endpoint, data, idempotencyKey) {
  const config = configuration();
  try {
    const response = await axios.request({
      method,
      url: config.baseUrl + endpoint,
      data,
      timeout: 15000,
      maxRedirects: 0,
      headers: {
        'x-client-id': config.clientId,
        'x-client-secret': config.secret,
        'x-api-version': config.version,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(idempotencyKey && { 'x-idempotency-key': idempotencyKey }),
      },
    });
    return response.data;
  } catch (error) {
    // Axios errors include request headers; never log the error object or provider payload.
    const status = error.response?.status;
    if (status === 404)
      throw new PaymentError(
        'Cashfree record not found',
        404,
        'GATEWAY_NOT_FOUND',
      );
    throw new PaymentError(
      status
        ? 'Cashfree rejected the request. Check gateway configuration or reconcile before retrying.'
        : 'Cashfree could not be reached. The result is unknown; reconcile or retry the same request.',
      502,
      status ? `GATEWAY_HTTP_${status}` : 'GATEWAY_UNREACHABLE',
    );
  }
}
function verifyWebhook(rawBody, headers) {
  const { secret } = configuration();
  const signature = headers['x-webhook-signature'];
  const timestamp = headers['x-webhook-timestamp'];
  if (
    !Buffer.isBuffer(rawBody) ||
    typeof timestamp !== 'string' ||
    !/^\d{10,16}$/.test(timestamp) ||
    typeof signature !== 'string' ||
    !/^[A-Za-z0-9+/]{43}=$/.test(signature)
  )
    throw new PaymentError(
      'Invalid Cashfree webhook authentication',
      401,
      'INVALID_SIGNATURE',
    );
  if (
    !['2023-08-01', '2025-01-01', '2026-01-01'].includes(
      headers['x-webhook-version'],
    )
  )
    throw new PaymentError(
      'Unsupported Cashfree webhook version',
      400,
      'INVALID_WEBHOOK_VERSION',
    );
  const received = Buffer.from(signature, 'base64');
  const expected = createHmac('sha256', secret)
    .update(timestamp)
    .update(rawBody)
    .digest();
  if (
    received.length !== expected.length ||
    !timingSafeEqual(received, expected)
  )
    throw new PaymentError(
      'Invalid Cashfree webhook signature',
      401,
      'INVALID_SIGNATURE',
    );
  try {
    return JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw new PaymentError('Invalid webhook JSON', 400, 'INVALID_WEBHOOK');
  }
}
module.exports = {
  PaymentError,
  configuration,
  publicConfiguration,
  request,
  verifyWebhook,
};
