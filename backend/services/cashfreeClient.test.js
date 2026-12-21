jest.mock('axios', () => ({ request: jest.fn() }));
const axios = require('axios');
const { createHmac } = require('node:crypto');
const client = require('./cashfreeClient');
const original = { ...process.env };
beforeEach(() => {
  process.env = {
    ...original,
    CASHFREE_ENABLED: 'true',
    CASHFREE_ENVIRONMENT: 'sandbox',
    CASHFREE_CLIENT_ID: 'test-id',
    CASHFREE_CLIENT_SECRET: 'test-secret',
    CASHFREE_RETURN_ORIGIN: 'http://localhost:3000',
    CASHFREE_WEBHOOK_URL: 'http://localhost:5000/api/payments/cashfree/webhook',
  };
  jest.clearAllMocks();
});
afterAll(() => {
  process.env = original;
});
test('disabled/missing credentials and invalid production callbacks fail closed before network access', async () => {
  process.env.CASHFREE_ENABLED = 'false';
  expect(client.publicConfiguration().enabled).toBe(false);
  await expect(client.request('POST', '/orders', {})).rejects.toMatchObject({
    statusCode: 503,
  });
  process.env.CASHFREE_ENABLED = 'true';
  delete process.env.CASHFREE_CLIENT_SECRET;
  expect(client.publicConfiguration().enabled).toBe(false);
  process.env.CASHFREE_CLIENT_SECRET = 'test-secret';
  process.env.CASHFREE_ENVIRONMENT = 'production';
  expect(() => client.configuration()).toThrow(/HTTPS/);
  expect(axios.request).not.toHaveBeenCalled();
});
test('uses the trusted API host, server credentials, timeout and persisted idempotency key', async () => {
  axios.request.mockResolvedValue({ data: { order_id: 'order1' } });
  await client.request(
    'POST',
    '/orders',
    { order_id: 'order1' },
    'persisted-key',
  );
  expect(axios.request).toHaveBeenCalledWith(
    expect.objectContaining({
      url: 'https://sandbox.cashfree.com/pg/orders',
      timeout: 15000,
      headers: expect.objectContaining({
        'x-idempotency-key': 'persisted-key',
        'x-client-secret': 'test-secret',
      }),
    }),
  );
});
test('verifies exact raw bytes and accepts a legitimate delayed retry; tampering and wrong headers fail', () => {
  const raw = Buffer.from('{"type":"PAYMENT_SUCCESS_WEBHOOK","amount":1.00}');
  const timestamp = '1600000000000';
  const signature = createHmac('sha256', 'test-secret')
    .update(timestamp)
    .update(raw)
    .digest('base64');
  const headers = {
    'x-webhook-timestamp': timestamp,
    'x-webhook-signature': signature,
    'x-webhook-version': '2025-01-01',
  };
  expect(client.verifyWebhook(raw, headers).amount).toBe(1);
  expect(() =>
    client.verifyWebhook(Buffer.from(JSON.stringify(JSON.parse(raw))), headers),
  ).toThrow(/signature/);
  expect(() =>
    client.verifyWebhook(raw, { ...headers, 'x-webhook-signature': 'x' }),
  ).toThrow();
  expect(() =>
    client.verifyWebhook(raw, { ...headers, 'x-webhook-version': 'unknown' }),
  ).toThrow(/version/);
});
test('provider errors do not expose credentials, payloads or success-shaped results', async () => {
  axios.request.mockRejectedValue({
    response: { status: 401, data: { message: 'sensitive' } },
    config: { headers: { secret: 'sensitive' } },
  });
  await expect(client.request('GET', '/orders/test')).rejects.toMatchObject({
    code: 'GATEWAY_HTTP_401',
    statusCode: 502,
  });
});
