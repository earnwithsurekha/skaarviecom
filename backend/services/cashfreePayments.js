const { randomUUID, createHash } = require('node:crypto');
const { QueryTypes } = require('sequelize');
const db = require('../config/database');
const client = require('./cashfreeClient');
const {
  creditPendingCommission,
  cancelCommission,
  releaseCommission,
} = require('./commissionService');
const {
  sendOrderLifecycleNotifications,
} = require('./orderLifecycleNotificationService');
const { createInvoices } = require('./gstService');
const select = (sql, replacements, transaction) =>
  db.query(sql, { replacements, type: QueryTypes.SELECT, transaction });
const write = (sql, replacements, transaction) =>
  db.query(sql, { replacements, transaction });
const minor = (amount) =>
  Number.isFinite(Number(amount)) ? Math.round(Number(amount) * 100) : NaN;
const parse = (value) =>
  typeof value === 'string' ? JSON.parse(value) : value;
const fail = (message, code = 'PAYMENT_CONFLICT') =>
  new client.PaymentError(message, 409, code);

async function ownedOrder(id, userId) {
  const [order] = await select(
    `SELECT o.* FROM orders o JOIN customers c ON c.id=o.customer_id
    JOIN users u ON u.id=c.user_id WHERE o.id=? AND c.user_id=? AND u.is_active=1`,
    [id, userId],
  );
  if (!order)
    throw new client.PaymentError('Order not found', 404, 'ORDER_NOT_FOUND');
  return order;
}
async function restoreStock(order, transaction) {
  const items = await select(
    `SELECT product_id, quantity, selected_size, selected_color FROM order_items
    WHERE order_id=? ORDER BY product_id`,
    [order.id],
    transaction,
  );
  for (const item of items) {
    const [product] = await select(
      'SELECT id FROM products WHERE id=? FOR UPDATE',
      [item.product_id],
      transaction,
    );
    if (!product)
      throw fail(
        'Cancelled product stock requires administrator review',
        'STOCK_REVIEW',
      );
    await write(
      'UPDATE products SET stock_quantity=stock_quantity+ ? WHERE id=?',
      [item.quantity, item.product_id],
      transaction,
    );
    if (item.selected_size || item.selected_color) {
      const [variant] = await select(
        `SELECT id FROM product_variants WHERE product_id=?
        AND size_label <=> ? AND color_name <=> ? FOR UPDATE`,
        [item.product_id, item.selected_size, item.selected_color],
        transaction,
      );
      if (!variant)
        throw fail(
          'Cancelled variant stock requires administrator review',
          'STOCK_REVIEW',
        );
      await write(
        'UPDATE product_variants SET stock_quantity=stock_quantity+ ? WHERE id=?',
        [item.quantity, variant.id],
        transaction,
      );
    }
  }
}
async function cancelLocked(order, reason, actor, transaction) {
  if (order.order_status === 'cancelled') return false;
  if (!['new', 'accepted', 'processing'].includes(order.order_status))
    throw fail('This order requires a return rather than cancellation');
  if (await require('./shipping').hasActiveShipment(order.id, db, transaction))
    throw fail('Reconcile and cancel the carrier shipment before cancelling this order');
  await restoreStock(order, transaction);
  await write(
    `UPDATE orders SET order_status='cancelled', cancelled_reason=?, cancelled_at=NOW(), updated_at=NOW(),
    refund_status=CASE WHEN payment_status='paid' THEN 'pending' ELSE refund_status END,
    refund_amount=CASE WHEN payment_status='paid' THEN final_amount ELSE refund_amount END WHERE id=?`,
    [reason, order.id],
    transaction,
  );
  await write(
    `INSERT INTO order_status_history (order_id,status,notes,changed_by,created_at)
    VALUES (?,'cancelled',?,?,NOW())`,
    [order.id, reason, actor || null],
    transaction,
  );
  await cancelCommission(order.id, db, transaction);
  return true;
}
async function cancelOrder(id, reason, actor) {
  if (typeof reason !== 'string' || !reason.trim() || reason.length > 1000)
    throw new client.PaymentError('A cancellation reason is required', 400);
  const changed = await db.transaction(async (transaction) => {
    const [order] = await select(
      'SELECT * FROM orders WHERE id=? FOR UPDATE',
      [id],
      transaction,
    );
    if (!order) throw new client.PaymentError('Order not found', 404);
    if (order.payment_method !== 'cashfree')
      throw fail(
        'Use the existing cancellation workflow for this payment method',
      );
    return cancelLocked(order, reason, actor, transaction);
  });
  if (changed)
    await sendOrderLifecycleNotifications({
      sequelize: db,
      orderId: id,
      event: 'cancelled',
      details: { reason },
    });
}
async function notifyPaid(id) {
  const claimed = await db.transaction(async (transaction) => {
    const [order] = await select(
      `SELECT g.notification_pending, g.notification_claimed_at FROM cashfree_orders g
      JOIN orders o ON o.id=g.order_id WHERE g.order_id=? AND o.payment_status='paid'
      AND o.order_status NOT IN ('cancelled','returned') FOR UPDATE`,
      [id],
      transaction,
    );
    if (
      !order?.notification_pending ||
      (order.notification_claimed_at &&
        Date.now() - new Date(order.notification_claimed_at).getTime() <
          10 * 60000)
    )
      return false;
    await write(
      'UPDATE cashfree_orders SET notification_claimed_at=NOW() WHERE order_id=?',
      [id],
      transaction,
    );
    return true;
  });
  if (!claimed) return;
  try {
    const results = await sendOrderLifecycleNotifications({
      sequelize: db,
      orderId: id,
      event: 'placed',
    });
    if (results.some((result) => result.status === 'rejected'))
      throw new Error('One or more payment confirmation notifications failed');
    await write(
      'UPDATE cashfree_orders SET notification_pending=0, notification_claimed_at=NULL WHERE order_id=?',
      [id],
    );
  } catch (error) {
    console.error('Paid order notifications remain queued:', id, error.message);
    await write(
      'UPDATE cashfree_orders SET notification_claimed_at=NULL WHERE order_id=?',
      [id],
    );
  }
}
async function reconcile(id) {
  const [mapping] = await select(
    'SELECT * FROM cashfree_orders WHERE order_id=?',
    [id],
  );
  if (!mapping)
    throw new client.PaymentError(
      'Cashfree session has not been created',
      404,
      'SESSION_NOT_CREATED',
    );
  if (mapping.gateway_environment !== client.configuration().mode)
    throw fail(
      'Gateway environment differs from this saved payment; administrator review is required',
      'ENVIRONMENT_MISMATCH',
    );
  let remote, payments;
  try {
    remote = await client.request(
      'GET',
      `/orders/${encodeURIComponent(mapping.gateway_order_id)}`,
    );
    payments = await client.request(
      'GET',
      `/orders/${encodeURIComponent(mapping.gateway_order_id)}/payments`,
    );
    if (!Array.isArray(payments))
      throw new client.PaymentError(
        'Invalid Cashfree payment response',
        502,
        'INVALID_GATEWAY_RESPONSE',
      );
  } catch (error) {
    await write(
      `UPDATE cashfree_orders SET reconciliation_status='error',error_code=?,checked_at=NOW() WHERE order_id=?`,
      [
        error instanceof client.PaymentError
          ? error.code
          : 'RECONCILIATION_FAILED',
        id,
      ],
    );
    throw error;
  }
  const result = await db.transaction(async (transaction) => {
    const [order] = await select(
      'SELECT * FROM orders WHERE id=? FOR UPDATE',
      [id],
      transaction,
    );
    const [current] = await select(
      'SELECT * FROM cashfree_orders WHERE order_id=? FOR UPDATE',
      [id],
      transaction,
    );
    const successful = payments.filter(
      (payment) => payment.payment_status === 'SUCCESS',
    );
    let cancelled = false;
    const valid =
      remote.order_id === current.gateway_order_id &&
      remote.order_currency === 'INR' &&
      minor(remote.order_amount) === minor(current.expected_amount) &&
      minor(order.final_amount) === minor(current.expected_amount);
    const validPayment =
      successful.length === 1 &&
      successful[0].order_id === current.gateway_order_id &&
      successful[0].payment_currency === 'INR' &&
      successful[0].order_currency === 'INR' &&
      minor(successful[0].order_amount) === minor(current.expected_amount) &&
      minor(successful[0].payment_amount) === minor(current.expected_amount) &&
      successful[0].is_captured === true;
    let issue =
      !valid || (remote.order_status === 'PAID' && !validPayment)
        ? 'AMOUNT_OR_CURRENCY_MISMATCH'
        : null;
    if (
      ![
        'ACTIVE',
        'PAID',
        'EXPIRED',
        'TERMINATED',
        'TERMINATION_REQUESTED',
      ].includes(remote.order_status)
    )
      issue = 'UNKNOWN_GATEWAY_STATUS';
    if (
      ['paid', 'refunded'].includes(order.payment_status) &&
      remote.order_status !== 'PAID'
    )
      issue = 'REMOTE_REGRESSION';
    for (const payment of payments) {
      if (
        !payment.cf_payment_id ||
        !Number.isFinite(minor(payment.payment_amount)) ||
        typeof payment.payment_status !== 'string' ||
        typeof payment.payment_currency !== 'string'
      )
        throw new client.PaymentError(
          'Invalid Cashfree payment details',
          502,
          'INVALID_GATEWAY_RESPONSE',
        );
      const [recorded] = await select(
        'SELECT order_id FROM cashfree_payments WHERE payment_id=? FOR UPDATE',
        [String(payment.cf_payment_id)],
        transaction,
      );
      if (recorded && recorded.order_id !== id)
        throw fail(
          'Payment identity is already linked to another order',
          'PAYMENT_IDENTITY_MISMATCH',
        );
      await write(
        `INSERT INTO cashfree_payments (payment_id,order_id,status,amount,currency,payment_group,error_code)
        VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE
        status=IF(status='SUCCESS','SUCCESS',VALUES(status)), amount=VALUES(amount),currency=VALUES(currency),
        payment_group=VALUES(payment_group),error_code=VALUES(error_code)`,
        [
          String(payment.cf_payment_id),
          id,
          payment.payment_status,
          Number(payment.payment_amount),
          payment.payment_currency,
          payment.payment_group || null,
          payment.error_details?.error_code?.slice(0, 100) || null,
        ],
        transaction,
      );
    }
    if (
      !issue &&
      remote.order_status === 'PAID' &&
      !['paid', 'refunded'].includes(order.payment_status)
    ) {
      await write(
        `UPDATE orders SET payment_status='paid', updated_at=NOW() WHERE id=?`,
        [id],
        transaction,
      );
      order.payment_status = 'paid';
      if (['cancelled', 'returned'].includes(order.order_status)) {
        await write(
          `UPDATE orders SET refund_status='pending',refund_amount=final_amount WHERE id=?`,
          [id],
          transaction,
        );
      } else {
        const [commission] = await select(
          'SELECT SUM(reseller_commission) AS amount FROM order_items WHERE order_id=?',
          [id],
          transaction,
        );
        if (order.reseller_id && Number(commission.amount) > 0)
          await creditPendingCommission(
            id,
            order.order_number,
            order.reseller_id,
            Number(commission.amount),
            db,
            transaction,
          );
        await write(
          `UPDATE customers SET total_orders=total_orders+1,total_spent=total_spent+ ?,updated_at=NOW() WHERE id=?`,
          [order.final_amount, order.customer_id],
          transaction,
        );
        const items = await select(
          'SELECT product_id,quantity FROM order_items WHERE order_id=? ORDER BY product_id',
          [id],
          transaction,
        );
        for (const item of items)
          await write(
            'UPDATE products SET sales_count=sales_count+ ? WHERE id=?',
            [item.quantity, item.product_id],
            transaction,
          );
        await createInvoices(order, db, transaction);
      }
    } else if (
      !issue &&
      ['EXPIRED', 'TERMINATED'].includes(remote.order_status) &&
      !['paid', 'refunded'].includes(order.payment_status)
    ) {
      if (order.order_status !== 'cancelled')
        cancelled = await cancelLocked(
          order,
          'Cashfree confirmed payment order expiry',
          null,
          transaction,
        );
      order.order_status = 'cancelled';
      await write(
        `UPDATE orders SET payment_status='failed' WHERE id=?`,
        [id],
        transaction,
      );
    } else if (
      !issue &&
      remote.order_status === 'ACTIVE' &&
      !['paid', 'refunded'].includes(order.payment_status)
    ) {
      const status =
        payments.length &&
        payments.every((payment) =>
          ['FAILED', 'USER_DROPPED', 'CANCELLED', 'VOID'].includes(
            payment.payment_status,
          ),
        )
          ? 'failed'
          : 'pending';
      await write(
        'UPDATE orders SET payment_status=?,updated_at=NOW() WHERE id=?',
        [status, id],
        transaction,
      );
    }
    const state = issue
      ? 'mismatch'
      : order.payment_status === 'paid' &&
          ['cancelled', 'returned'].includes(order.order_status)
        ? 'refund_required'
        : 'matched';
    const expiry = remote.order_expiry_time
      ? new Date(remote.order_expiry_time)
      : null;
    await write(
      `UPDATE cashfree_orders SET gateway_status=?,remote_amount=?,reconciliation_status=?,error_code=?,
      expires_at=?,checked_at=NOW() WHERE order_id=?`,
      [
        remote.order_status,
        Number.isFinite(Number(remote.order_amount))
          ? Number(remote.order_amount)
          : null,
        state,
        issue,
        expiry && Number.isFinite(expiry.getTime()) ? expiry : null,
        id,
      ],
      transaction,
    );
    return { issue, cancelled };
  });
  if (result.issue)
    throw fail(
      'Payment reconciliation requires administrator review',
      result.issue,
    );
  if (result.cancelled)
    await sendOrderLifecycleNotifications({
      sequelize: db,
      orderId: id,
      event: 'cancelled',
      details: { reason: 'Cashfree confirmed payment order expiry' },
    });
  await notifyPaid(id);
  return status(id);
}
async function createSession(id) {
  const config = client.configuration();
  const mapping = await db.transaction(async (transaction) => {
    const [order] = await select(
      'SELECT * FROM orders WHERE id=? FOR UPDATE',
      [id],
      transaction,
    );
    if (!order || order.payment_method !== 'cashfree')
      throw fail('This order does not use Cashfree');
    if (
      ['paid', 'refunded'].includes(order.payment_status) ||
      ['cancelled', 'returned'].includes(order.order_status)
    )
      throw fail('This order cannot start another payment');
    if (minor(order.final_amount) < 100)
      throw fail('Cashfree requires an order amount of at least INR 1');
    const [existing] = await select(
      'SELECT * FROM cashfree_orders WHERE order_id=?',
      [id],
      transaction,
    );
    if (existing) {
      if (existing.gateway_environment !== config.mode)
        throw fail(
          'Cannot reuse a payment from another gateway environment',
          'ENVIRONMENT_MISMATCH',
        );
      return existing;
    }
    const address = parse(order.shipping_address);
    const phone = String(address.mobile)
      .replace(/\D/g, '')
      .replace(/^91(?=\d{10}$)/, '');
    if (!/^[6-9]\d{9}$/.test(phone))
      throw new client.PaymentError(
        'Cashfree requires a valid Indian mobile number',
        400,
      );
    const gatewayId = `SK${randomUUID().replace(/-/g, '')}`;
    const key = randomUUID();
    const payload = {
      order_id: gatewayId,
      order_amount: Number(order.final_amount),
      order_currency: 'INR',
      customer_details: {
        customer_id: order.customer_id,
        customer_name: address.fullName,
        customer_email: address.email,
        customer_phone: phone,
      },
      order_meta: {
        return_url: `${config.origin}/customer/payment/${id}?order_id={order_id}`,
        notify_url: config.webhook,
      },
    };
    await write(
      `INSERT INTO cashfree_orders (order_id,gateway_order_id,idempotency_key,request_payload,expected_amount,gateway_environment)
      VALUES (?,?,?,?,?,?)`,
      [
        id,
        gatewayId,
        key,
        JSON.stringify(payload),
        order.final_amount,
        config.mode,
      ],
      transaction,
    );
    return {
      gateway_order_id: gatewayId,
      idempotency_key: key,
      request_payload: payload,
      gateway_environment: config.mode,
    };
  });
  if (mapping.payment_session_id) {
    const verified = await reconcile(id);
    if (
      verified.order.payment_status === 'paid' ||
      verified.order.order_status === 'cancelled'
    )
      throw fail('Payment already completed or expired; refresh the order');
    if (verified.gateway.reconciliation_status !== 'matched')
      throw fail('Reconcile this order before retrying');
    return { paymentSessionId: mapping.payment_session_id, mode: config.mode };
  }
  let remote;
  try {
    remote = await client.request(
      'POST',
      '/orders',
      parse(mapping.request_payload),
      mapping.idempotency_key,
    );
  } catch (error) {
    await write(
      `UPDATE cashfree_orders SET reconciliation_status='error',error_code=? WHERE order_id=?`,
      [
        error instanceof client.PaymentError ? error.code : 'SESSION_FAILED',
        id,
      ],
    );
    throw error;
  }
  if (
    remote.order_id !== mapping.gateway_order_id ||
    minor(remote.order_amount) !==
      minor(parse(mapping.request_payload).order_amount) ||
    remote.order_currency !== 'INR' ||
    typeof remote.payment_session_id !== 'string' ||
    !remote.payment_session_id
  )
    throw new client.PaymentError(
      'Cashfree returned an inconsistent order',
      502,
      'INVALID_GATEWAY_RESPONSE',
    );
  await write(
    'UPDATE cashfree_orders SET payment_session_id=?,gateway_status=? WHERE order_id=?',
    [remote.payment_session_id, remote.order_status, id],
  );
  return { paymentSessionId: remote.payment_session_id, mode: config.mode };
}
async function status(id) {
  const [order] = await select(
    `SELECT id,order_number,payment_method,payment_status,order_status,final_amount,refund_status,refund_amount
    FROM orders WHERE id=?`,
    [id],
  );
  if (!order)
    throw new client.PaymentError('Order not found', 404, 'ORDER_NOT_FOUND');
  const [gateway] = await select(
    `SELECT gateway_order_id,gateway_status,reconciliation_status,error_code,
    notification_pending,expires_at,checked_at FROM cashfree_orders WHERE order_id=?`,
    [id],
  );
  const attempts = await select(
    `SELECT payment_id,status,amount,currency,payment_group,error_code,updated_at FROM cashfree_payments WHERE order_id=? ORDER BY updated_at DESC`,
    [id],
  );
  const [refund] = await select(
    'SELECT refund_id,amount,status,arn,error_code,checked_at,updated_at FROM cashfree_refunds WHERE order_id=?',
    [id],
  );
  const cartItems = await select(
    'SELECT product_id,quantity,selected_size,selected_color FROM order_items WHERE order_id=? ORDER BY product_id',
    [id],
  );
  return {
    order,
    gateway: gateway || null,
    attempts,
    refund: refund || null,
    cartItems,
  };
}
async function changeStatus(id, nextStatus, notes, actor, tracking) {
  let changed = false;
  const handled = await db.transaction(async (transaction) => {
    const [order] = await select(
      'SELECT * FROM orders WHERE id=? FOR UPDATE',
      [id],
      transaction,
    );
    if (!order) throw new client.PaymentError('Order not found', 404);
    if (order.payment_method !== 'cashfree') return false;
    if (nextStatus === 'cancelled') {
      changed = await cancelLocked(
        order,
        notes || 'Order cancelled by authorised staff',
        actor,
        transaction,
      );
      return true;
    }
    if (order.order_status === nextStatus) return true;
    if (order.payment_status !== 'paid')
      throw fail(
        'Online payment must be verified before fulfillment',
        'PAYMENT_NOT_VERIFIED',
      );
    const allowed = {
      new: ['accepted', 'processing'],
      accepted: ['processing'],
      processing: ['shipped'],
      shipped: ['delivered'],
    };
    if (!allowed[order.order_status]?.includes(nextStatus))
      throw fail('Invalid transition. Returns require the approval workflow.');
    if (
      nextStatus === 'shipped' &&
      (!tracking?.trackingNumber || !tracking?.courierPartner)
    )
      throw fail('Shipping requires courier and tracking information');
    await write(
      `UPDATE orders SET order_status=?,updated_at=NOW(),
      tracking_number=COALESCE(?,tracking_number),courier_partner=COALESCE(?,courier_partner),
      shipped_at=CASE WHEN ?='shipped' THEN NOW() ELSE shipped_at END,
      delivered_at=CASE WHEN ?='delivered' THEN NOW() ELSE delivered_at END WHERE id=?`,
      [
        nextStatus,
        tracking?.trackingNumber || null,
        tracking?.courierPartner || null,
        nextStatus,
        nextStatus,
        id,
      ],
      transaction,
    );
    await write(
      'INSERT INTO order_status_history (order_id,status,notes,changed_by,created_at) VALUES (?,?,?,?,NOW())',
      [id, nextStatus, notes || null, actor || null],
      transaction,
    );
    if (nextStatus === 'delivered')
      await releaseCommission(id, db, transaction);
    changed = true;
    return true;
  });
  if (changed) {
    const results = await sendOrderLifecycleNotifications({
      sequelize: db,
      orderId: id,
      event: nextStatus,
      details: {
        reason: notes,
        trackingNumber: tracking?.trackingNumber,
        courierPartner: tracking?.courierPartner,
      },
    });
    if (results.some((result) => result.status === 'rejected'))
      console.error(
        'Order status saved; lifecycle notification failed:',
        id,
        nextStatus,
      );
  }
  return handled;
}
function startReconciliation() {
  if (!client.publicConfiguration().enabled) return;
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const orders = await select(
        `SELECT g.order_id FROM cashfree_orders g JOIN orders o ON o.id=g.order_id
        WHERE ((o.payment_status IN ('pending','failed') AND g.gateway_status NOT IN ('EXPIRED','TERMINATED'))
          OR (o.payment_status='paid' AND g.notification_pending=1 AND o.order_status NOT IN ('cancelled','returned')))
        AND (g.checked_at IS NULL OR g.checked_at<DATE_SUB(NOW(),INTERVAL 2 MINUTE))
        ORDER BY COALESCE(g.checked_at,g.created_at) LIMIT 20`,
        [],
      );
      for (const order of orders) {
        try {
          await reconcile(order.order_id);
        } catch (error) {
          console.error(
            'Scheduled payment reconciliation failed:',
            order.order_id,
            error.code || 'INTERNAL_ERROR',
            error.message,
          );
        }
      }
      const refunds = await select(
        `SELECT order_id FROM cashfree_refunds WHERE status IN ('PENDING','PENDING_APPROVAL','ONHOLD','REQUESTED')
        AND (checked_at IS NULL OR checked_at<DATE_SUB(NOW(),INTERVAL 2 MINUTE))
        ORDER BY COALESCE(checked_at,created_at) LIMIT 10`,
        [],
      );
      for (const refund of refunds) {
        try {
          await reconcileRefund(refund.order_id);
        } catch (error) {
          console.error(
            'Scheduled refund reconciliation failed:',
            refund.order_id,
            error.code || 'INTERNAL_ERROR',
            error.message,
          );
        }
      }
    } catch (error) {
      console.error('Payment reconciliation worker failed:', error.message);
    } finally {
      running = false;
    }
  }, 60000);
  timer.unref();
}
async function saveRefund(id, remote) {
  const [refund] = await select(
    'SELECT * FROM cashfree_refunds WHERE order_id=?',
    [id],
  );
  const [gateway] = await select(
    'SELECT gateway_order_id FROM cashfree_orders WHERE order_id=?',
    [id],
  );
  if (
    !refund ||
    remote.refund_id !== refund.refund_id ||
    remote.order_id !== gateway?.gateway_order_id ||
    remote.refund_currency !== 'INR' ||
    minor(remote.refund_amount) !== minor(refund.amount) ||
    ![
      'SUCCESS',
      'PENDING',
      'PENDING_APPROVAL',
      'CANCELLED',
      'ONHOLD',
      'REJECTED',
      'FAILED',
    ].includes(remote.refund_status)
  )
    throw fail(
      'Refund amount/currency or identity does not match the recorded request',
      'REFUND_MISMATCH',
    );
  await db.transaction(async (transaction) => {
    const [order] = await select(
      'SELECT * FROM orders WHERE id=? FOR UPDATE',
      [id],
      transaction,
    );
    const [current] = await select(
      'SELECT * FROM cashfree_refunds WHERE order_id=? FOR UPDATE',
      [id],
      transaction,
    );
    if (current.status === 'SUCCESS' && remote.refund_status !== 'SUCCESS')
      return;
    await write(
      `UPDATE cashfree_refunds SET status=?,gateway_refund_id=?,arn=?,error_code=NULL,checked_at=NOW() WHERE order_id=?`,
      [
        remote.refund_status,
        String(remote.cf_refund_id),
        remote.refund_arn || null,
        id,
      ],
      transaction,
    );
    const success = remote.refund_status === 'SUCCESS';
    await write(
      `UPDATE orders SET payment_status=?,refund_status=?,refund_amount=?,updated_at=NOW() WHERE id=?`,
      [
        success ? 'refunded' : order.payment_status,
        success
          ? 'completed'
          : ['REJECTED', 'FAILED', 'CANCELLED'].includes(remote.refund_status)
            ? 'failed'
            : 'pending',
        refund.amount,
        id,
      ],
      transaction,
    );
  });
  return status(id);
}
async function reconcileRefund(id) {
  const [refund] = await select(
    'SELECT * FROM cashfree_refunds WHERE order_id=?',
    [id],
  );
  const [gateway] = await select(
    'SELECT gateway_order_id FROM cashfree_orders WHERE order_id=?',
    [id],
  );
  if (!refund || !gateway)
    throw new client.PaymentError('Refund request not found', 404);
  let remote;
  try {
    remote = await client.request(
      'GET',
      `/orders/${gateway.gateway_order_id}/refunds/${refund.refund_id}`,
    );
  } catch (error) {
    await write(
      'UPDATE cashfree_refunds SET checked_at=NOW(),error_code=? WHERE order_id=?',
      [
        error instanceof client.PaymentError
          ? error.code
          : 'REFUND_CHECK_FAILED',
        id,
      ],
    );
    throw error;
  }
  return saveRefund(id, remote);
}
async function refundOrder(id, note) {
  if (typeof note !== 'string' || note.trim().length < 3 || note.length > 100)
    throw new client.PaymentError(
      'Refund note must contain 3-100 characters',
      400,
    );
  await reconcile(id);
  const refund = await db.transaction(async (transaction) => {
    const [order] = await select(
      'SELECT * FROM orders WHERE id=? FOR UPDATE',
      [id],
      transaction,
    );
    if (
      !['cancelled', 'returned'].includes(order.order_status) ||
      !['paid', 'refunded'].includes(order.payment_status)
    )
      throw fail(
        'Full refunds require a verified payment and an approved cancellation or return',
      );
    const [existing] = await select(
      'SELECT * FROM cashfree_refunds WHERE order_id=?',
      [id],
      transaction,
    );
    if (existing) return existing;
    const row = {
      refund_id: `RF${randomUUID().replace(/-/g, '')}`,
      idempotency_key: randomUUID(),
      amount: Number(order.final_amount),
      note: note.trim(),
    };
    await write(
      `INSERT INTO cashfree_refunds (id,order_id,refund_id,idempotency_key,amount,note) VALUES (?,?,?,?,?,?)`,
      [
        randomUUID(),
        id,
        row.refund_id,
        row.idempotency_key,
        row.amount,
        row.note,
      ],
      transaction,
    );
    return row;
  });
  try {
    return await reconcileRefund(id);
  } catch (error) {
    if (
      !(error instanceof client.PaymentError) ||
      error.code !== 'GATEWAY_NOT_FOUND'
    )
      throw error;
  }
  const [gateway] = await select(
    'SELECT gateway_order_id FROM cashfree_orders WHERE order_id=?',
    [id],
  );
  try {
    const remote = await client.request(
      'POST',
      `/orders/${gateway.gateway_order_id}/refunds`,
      {
        refund_id: refund.refund_id,
        refund_amount: Number(refund.amount),
        refund_note: refund.note,
        refund_speed: 'STANDARD',
      },
      refund.idempotency_key,
    );
    return await saveRefund(id, remote);
  } catch (error) {
    await write('UPDATE cashfree_refunds SET error_code=? WHERE order_id=?', [
      error instanceof client.PaymentError ? error.code : 'REFUND_FAILED',
      id,
    ]);
    throw error;
  }
}
async function webhook(raw, headers) {
  const event = client.verifyWebhook(raw, headers);
  if (
    ![
      'PAYMENT_SUCCESS_WEBHOOK',
      'PAYMENT_FAILED_WEBHOOK',
      'PAYMENT_USER_DROPPED_WEBHOOK',
      'REFUND_STATUS_WEBHOOK',
    ].includes(event.type)
  ) {
    console.warn(
      'Ignoring unsupported signed Cashfree event:',
      String(event.type).slice(0, 60),
    );
    return { ignored: true };
  }
  const gatewayId =
    event.type === 'REFUND_STATUS_WEBHOOK'
      ? event.data?.refund?.order_id
      : event.data?.order?.order_id;
  if (typeof gatewayId !== 'string' || gatewayId.length > 45)
    throw new client.PaymentError('Invalid webhook order identity', 400);
  const [mapping] = await select(
    'SELECT order_id FROM cashfree_orders WHERE gateway_order_id=?',
    [gatewayId],
  );
  if (!mapping) {
    console.warn(
      'Signed Cashfree event references an unknown merchant order:',
      gatewayId,
    );
    return { ignored: true };
  }
  const key = createHash('sha256').update(raw).digest('hex');
  await write(
    `INSERT INTO cashfree_webhooks (event_key,gateway_order_id,event_type) VALUES (?,?,?)
    ON DUPLICATE KEY UPDATE event_key=VALUES(event_key)`,
    [key, gatewayId, event.type],
  );
  const [record] = await select(
    'SELECT status FROM cashfree_webhooks WHERE event_key=?',
    [key],
  );
  if (record.status === 'processed') return { duplicate: true };
  if (event.type === 'REFUND_STATUS_WEBHOOK')
    await reconcileRefund(mapping.order_id);
  else await reconcile(mapping.order_id);
  await write(
    `UPDATE cashfree_webhooks SET status='processed',processed_at=NOW() WHERE event_key=?`,
    [key],
  );
  return { processed: true };
}
module.exports = {
  ownedOrder,
  createSession,
  reconcile,
  status,
  cancelOrder,
  changeStatus,
  refundOrder,
  reconcileRefund,
  webhook,
  startReconciliation,
};
