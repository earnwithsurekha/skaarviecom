jest.mock('../config/database', () => ({
  query: jest.fn(),
  transaction: jest.fn(),
}));
jest.mock('./commissionService', () => ({
  creditPendingCommission: jest.fn(),
  cancelCommission: jest.fn(),
  releaseCommission: jest.fn(),
}));
jest.mock('./orderLifecycleNotificationService', () => ({
  sendOrderLifecycleNotifications: jest.fn(async () => []),
}));
jest.mock('./gstService', () => ({ createInvoices: jest.fn() }));
const db = require('../config/database'),
  client = require('./cashfreeClient'),
  service = require('./cashfreePayments');
const commissions = require('./commissionService');
const { createInvoices } = require('./gstService');
let order, gateway, refund, stock, remote, attempts, events;
beforeEach(() => {
  jest.clearAllMocks();
  order = {
    id: 'order1',
    customer_id: 'customer1',
    order_number: 'ORD1',
    payment_method: 'cashfree',
    payment_status: 'pending',
    order_status: 'new',
    final_amount: 120,
    reseller_id: 'reseller1',
    shipping_address: JSON.stringify({
      mobile: '9876543210',
      fullName: 'Test',
      email: 'customer@example.test',
    }),
  };
  gateway = {
    order_id: 'order1',
    gateway_order_id: 'SK1',
    expected_amount: 120,
    gateway_status: 'ACTIVE',
    notification_pending: 0,
    gateway_environment: 'sandbox',
  };
  jest
    .spyOn(client, 'configuration')
    .mockReturnValue({
      mode: 'sandbox',
      origin: 'http://localhost:3000',
      webhook: 'http://localhost:5000/api/payments/cashfree/webhook',
    });
  remote = {
    order_id: 'SK1',
    order_amount: 120,
    order_currency: 'INR',
    order_status: 'ACTIVE',
  };
  attempts = [];
  refund = null;
  stock = 10;
  events = new Map();
  jest
    .spyOn(client, 'request')
    .mockImplementation(async (method, path) =>
      path.endsWith('/payments') ? attempts : remote,
    );
  db.transaction.mockImplementation(async (callback) => callback({}));
  db.query.mockImplementation(
    async (sql, { replacements: values = [] } = {}) => {
      if (sql.startsWith('SELECT')) {
        if (sql.includes('FROM orders'))
          return sql.includes('JOIN customers') && values[1] !== 'owner'
            ? []
            : [{ ...order }];
        if (sql.includes('SELECT g.notification')) return [];
        if (sql.includes('FROM cashfree_orders'))
          return gateway ? [{ ...gateway }] : [];
        if (sql.includes('SUM(reseller_commission)')) return [{ amount: 20 }];
        if (sql.includes('FROM order_items'))
          return [
            {
              product_id: 'p1',
              quantity: 2,
              selected_size: null,
              selected_color: null,
            },
          ];
        if (sql.includes('FROM products')) return [{ id: 'p1' }];
        if (sql.includes('FROM cashfree_refunds'))
          return refund ? [{ ...refund }] : [];
        if (sql.includes('SELECT order_id FROM cashfree_payments')) return [];
        if (sql.includes('FROM cashfree_payments')) return attempts;
        if (sql.includes('FROM cashfree_webhooks'))
          return [{ status: events.get(values[0]) }];
      }
      if (sql.includes('INSERT INTO cashfree_orders'))
        gateway = {
          order_id: values[0],
          gateway_order_id: values[1],
          idempotency_key: values[2],
          request_payload: values[3],
          expected_amount: values[4],
          gateway_environment: values[5],
          notification_pending: 0,
        };
      if (sql.includes('SET payment_session_id=')) {
        gateway.payment_session_id = values[0];
        gateway.gateway_status = values[1];
      }
      if (sql.includes("SET payment_status='paid'"))
        order.payment_status = 'paid';
      if (sql.includes('SET payment_status=?')) {
        order.payment_status = values[0];
        if (sql.includes('refund_status=?')) order.refund_status = values[1];
      }
      if (sql.includes("SET payment_status='failed'"))
        order.payment_status = 'failed';
      if (sql.includes("SET order_status='cancelled'"))
        order.order_status = 'cancelled';
      if (sql.includes('SET order_status=?')) order.order_status = values[0];
      if (sql.includes('stock_quantity=stock_quantity+')) stock += values[0];
      if (sql.includes('SET gateway_status='))
        Object.assign(gateway, {
          gateway_status: values[0],
          reconciliation_status: values[2],
          error_code: values[3],
        });
      if (sql.includes('INSERT INTO cashfree_refunds'))
        refund = {
          order_id: values[1],
          refund_id: values[2],
          idempotency_key: values[3],
          amount: values[4],
          note: values[5],
          status: 'REQUESTED',
        };
      if (sql.includes('UPDATE cashfree_refunds SET status='))
        refund.status = values[0];
      if (sql.includes('INSERT INTO cashfree_webhooks')) {
        if (!events.has(values[0])) events.set(values[0], 'received');
      }
      if (sql.includes("SET status='processed'"))
        events.set(values[0], 'processed');
      return [];
    },
  );
});
afterEach(() => {
  jest.restoreAllMocks();
});
const paid = () => {
  remote.order_status = 'PAID';
  attempts = [
    {
      cf_payment_id: 'CF1',
      order_id: 'SK1',
      order_amount: 120,
      order_currency: 'INR',
      payment_amount: 120,
      payment_currency: 'INR',
      payment_status: 'SUCCESS',
      is_captured: true,
    },
  ];
};
test('failed attempts retain stock and the same order; success is credited and invoiced only once', async () => {
  attempts = [
    {
      cf_payment_id: 'CF1',
      payment_amount: 120,
      payment_currency: 'INR',
      payment_status: 'FAILED',
    },
  ];
  await service.reconcile('order1');
  expect(order.payment_status).toBe('failed');
  expect(stock).toBe(10);
  paid();
  await service.reconcile('order1');
  await service.reconcile('order1');
  expect(order.payment_status).toBe('paid');
  expect(commissions.creditPendingCommission).toHaveBeenCalledTimes(1);
  expect(createInvoices).toHaveBeenCalledTimes(1);
});
test.each(['amount', 'currency', 'capture', 'order'])(
  'rejects %s discrepancies without fulfillment or wallet credit',
  async (kind) => {
    paid();
    if (kind === 'amount') attempts[0].payment_amount = 119;
    if (kind === 'currency') attempts[0].payment_currency = 'USD';
    if (kind === 'capture') attempts[0].is_captured = false;
    if (kind === 'order') remote.order_id = 'another-order';
    await expect(service.reconcile('order1')).rejects.toMatchObject({
      code: 'AMOUNT_OR_CURRENCY_MISMATCH',
    });
    expect(order.payment_status).toBe('pending');
    expect(gateway.reconciliation_status).toBe('mismatch');
    expect(commissions.creditPendingCommission).not.toHaveBeenCalled();
  },
);
test('confirmed expiry restores stock once; late payment requires refund and never reopens fulfillment', async () => {
  remote.order_status = 'EXPIRED';
  await service.reconcile('order1');
  await service.reconcile('order1');
  expect(stock).toBe(12);
  expect(order.order_status).toBe('cancelled');
  paid();
  const result = await service.reconcile('order1');
  expect(result.gateway.reconciliation_status).toBe('refund_required');
  expect(order.order_status).toBe('cancelled');
  expect(commissions.creditPendingCommission).not.toHaveBeenCalled();
  await expect(
    service.changeStatus('order1', 'processing', '', null),
  ).rejects.toThrow(/transition/);
});
test('late failure cannot downgrade a paid order', async () => {
  paid();
  await service.reconcile('order1');
  remote.order_status = 'ACTIVE';
  attempts[0].payment_status = 'FAILED';
  await expect(service.reconcile('order1')).rejects.toMatchObject({
    code: 'REMOTE_REGRESSION',
  });
  expect(order.payment_status).toBe('paid');
});
test('unpaid fulfillment and another customer are rejected', async () => {
  await expect(
    service.changeStatus('order1', 'processing', '', null),
  ).rejects.toMatchObject({ code: 'PAYMENT_NOT_VERIFIED' });
  await expect(service.ownedOrder('order1', 'other')).rejects.toMatchObject({
    statusCode: 404,
  });
});
test('duplicate signed events reconcile only once', async () => {
  jest
    .spyOn(client, 'verifyWebhook')
    .mockReturnValue({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: { order: { order_id: 'SK1' } },
    });
  paid();
  const raw = Buffer.from('signed-event');
  expect(await service.webhook(raw, {})).toEqual({ processed: true });
  const count = client.request.mock.calls.length;
  expect(await service.webhook(raw, {})).toEqual({ duplicate: true });
  expect(client.request.mock.calls).toHaveLength(count);
});
test('full refund uses the final paid amount and one persisted identity across repeated approval', async () => {
  paid();
  order.order_status = 'cancelled';
  let providerRefund = null;
  client.request.mockImplementation(async (method, path, payload) => {
    if (path.endsWith('/payments')) return attempts;
    if (path.includes('/refunds')) {
      if (method === 'GET' && !providerRefund)
        throw new client.PaymentError('not found', 404, 'GATEWAY_NOT_FOUND');
      if (method === 'POST')
        providerRefund = {
          ...payload,
          order_id: 'SK1',
          refund_currency: 'INR',
          refund_status: 'PENDING',
          cf_refund_id: 'R1',
        };
      return providerRefund;
    }
    return remote;
  });
  await service.refundOrder('order1', 'Approved cancellation');
  providerRefund.refund_status = 'SUCCESS';
  await service.refundOrder('order1', 'Repeated approval');
  expect(order.payment_status).toBe('refunded');
  expect(
    client.request.mock.calls.filter(
      ([method, path]) => method === 'POST' && path.endsWith('/refunds'),
    ),
  ).toHaveLength(1);
  expect(providerRefund.refund_amount).toBe(120);
});
test('lost create-session response retries the frozen provider request and idempotency key', async () => {
  gateway = null;
  let first = true;
  client.request.mockImplementation(async (method, path, payload) => {
    if (method === 'POST') {
      if (first) {
        first = false;
        throw new client.PaymentError(
          'Unknown result',
          502,
          'GATEWAY_UNREACHABLE',
        );
      }
      return {
        ...payload,
        payment_session_id: 'saved-session',
        order_status: 'ACTIVE',
      };
    }
    if (path.endsWith('/payments')) return [];
    return {
      order_id: gateway.gateway_order_id,
      order_amount: 120,
      order_currency: 'INR',
      order_status: 'ACTIVE',
    };
  });
  await expect(service.createSession('order1')).rejects.toMatchObject({
    code: 'GATEWAY_UNREACHABLE',
  });
  const session = await service.createSession('order1');
  expect(session.paymentSessionId).toBe('saved-session');
  const requests = client.request.mock.calls.filter(
    ([method]) => method === 'POST',
  );
  expect(requests).toHaveLength(2);
  expect(requests[0][2]).toEqual(requests[1][2]);
  expect(requests[0][3]).toBe(requests[1][3]);
  await service.createSession('order1');
  expect(
    client.request.mock.calls.filter(([method]) => method === 'POST'),
  ).toHaveLength(2);
});
