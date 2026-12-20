const { randomUUID } = require('node:crypto');
const { QueryTypes } = require('sequelize');
const db = require('../config/database');
const delivery = require('./deliveryService');
const notifications = require('./orderLifecycleNotificationService');
const select = (sql, replacements, transaction) => db.query(sql, { replacements, transaction, type: QueryTypes.SELECT });
const write = (sql, replacements, transaction) => db.query(sql, { replacements, transaction });
const fail = (message, statusCode = 409) => Object.assign(new Error(message), { statusCode });
const money = (value) => Math.round(Number(value) * 100);
function configuration() {
  if (process.env.SHIPROCKET_SHIPPING_ENABLED !== 'true' || !process.env.SHIPROCKET_EMAIL || !process.env.SHIPROCKET_PASSWORD)
    throw fail('Shipment management is not configured.', 503);
  let pickups;
  try { pickups = JSON.parse(process.env.SHIPROCKET_PICKUPS_JSON || '{}'); }
  catch { throw fail('Approved seller pickup configuration is invalid.', 503); }
  if (!pickups || typeof pickups !== 'object' || Array.isArray(pickups))
    throw fail('Approved seller pickup configuration is invalid.', 503);
  return pickups;
}
function validatePackage(input) {
  for (const field of ['length', 'breadth', 'height', 'weight'])
    if (!Number.isFinite(Number(input[field])) || Number(input[field]) <= 0 || Number(input[field]) > 10000) throw fail(`Enter valid packaged ${field}.`, 400);
  if (!Number.isSafeInteger(Number(input.courierId)) || Number(input.courierId) < 1 || Number(input.courierId) > 2147483647) throw fail('Select a valid courier.', 400);
}
async function create(orderId, sellerId, kind, input, actorId) {
  if (!['forward', 'return'].includes(kind) || typeof orderId !== 'string' || !orderId || typeof sellerId !== 'string' || !sellerId)
    throw fail('Enter an order, seller and valid shipment type.', 400);
  const pickups = configuration();
  validatePackage(input);
  const pickup = pickups[sellerId];
  if (!pickup || !pickup.name || !/^[1-9]\d{5}$/.test(String(pickup.pincode))) throw fail('Register and approve this seller pickup location first.', 503);
  const intent = await db.transaction(async (transaction) => {
    const [order] = await select('SELECT * FROM orders WHERE id=? FOR UPDATE', [orderId], transaction);
    if (!order) throw fail('Order not found.', 404);
    if (order.payment_method === 'cashfree' && order.payment_status !== 'paid') throw fail('Verified payment is required before fulfillment.');
    if (order.gst_snapshot) throw fail('Approve carrier GST invoice mapping before shipping GST-enabled orders.', 503);
    if (kind === 'forward' && !['new', 'accepted', 'processing'].includes(order.order_status) ||
      kind === 'return' && order.return_status !== 'approved') throw fail('Order is not eligible for this shipment.');
    const items = await select('SELECT oi.*,p.weight FROM order_items oi JOIN products p ON p.id=oi.product_id WHERE oi.order_id=? ORDER BY oi.product_id', [orderId], transaction);
    const sellers = new Set(items.map((item) => item.manufacturer_id));
    if (kind === 'forward' && order.payment_method === 'cod' && sellers.size > 1)
      throw fail('Multi-seller COD collection allocation requires management approval.');
    const group = items.filter((item) => item.manufacturer_id === sellerId);
    if (!group.length) throw fail('This seller has no items in the order.', 400);
    if (group.some((item) => !Number.isSafeInteger(Number(item.quantity)) || Number(item.quantity) < 1 ||
      item.selling_price === null || !Number.isFinite(Number(item.selling_price)) || Number(item.selling_price) < 0 ||
      money(item.item_total) !== money(Number(item.selling_price) * Number(item.quantity))))
      throw fail('Recorded shipment merchandise requires reconciliation.');
    if (group.some((item) => !Number.isFinite(Number(item.weight)) || Number(item.weight) <= 0) ||
      Number(input.weight) < group.reduce((sum, item) => sum + Number(item.weight) * Number(item.quantity), 0))
      throw fail('Packaged weight must cover the recorded product weights.', 400);
    const [existing] = await select('SELECT * FROM fulfillment_shipments WHERE order_id=? AND manufacturer_id=? AND kind=?', [orderId, sellerId, kind], transaction);
    if (existing && existing.status !== 'not_created') throw fail('A shipment intent already exists. Reconcile it instead of creating another.');
    const address = typeof order.shipping_address === 'string' ? JSON.parse(order.shipping_address) : order.shipping_address;
    if (!address?.fullName || !address.address || !address.city || !address.state || !/^[1-9]\d{5}$/.test(String(address.pincode)) || !/^[6-9]\d{9}$/.test(String(address.mobile)))
      throw fail('The recorded shipping address is incomplete.', 400);
    const id = existing?.id || randomUUID();
    const reference = id.replace(/-/g, '');
    const subtotal = group.reduce((sum, item) => sum + money(item.item_total), 0);
    const cod = kind === 'forward' && order.payment_method === 'cod';
    const transactionCharges = cod ? money(order.total_amount) - subtotal : 0;
    if (cod && (transactionCharges < 0 || subtotal + transactionCharges + money(order.shipping_fee) - money(order.discount_amount) !== money(order.final_amount)))
      throw fail('Recorded COD totals require financial reconciliation.');
    const payload = { order_id: reference, order_date: new Date().toISOString().slice(0, 10),
      order_items: group.map((item) => ({ name: item.product_name, sku: item.product_sku || item.product_id, units: Number(item.quantity), selling_price: Number(item.selling_price) })),
      payment_method: cod ? 'COD' : 'PREPAID', sub_total: subtotal / 100,
      length: Number(input.length), breadth: Number(input.breadth), height: Number(input.height), weight: Number(input.weight),
      ...(kind === 'forward' ? { pickup_location: pickup.name, billing_customer_name: address.fullName, billing_last_name: '',
        billing_address: address.address, billing_city: address.city, billing_state: address.state, billing_country: 'India',
        billing_pincode: address.pincode, billing_phone: address.mobile, billing_email: address.email || '',
        shipping_is_billing: true, transaction_charges: transactionCharges / 100, shipping_charges: cod ? Number(order.shipping_fee) : 0, total_discount: cod ? Number(order.discount_amount) : 0 } :
        { pickup_customer_name: address.fullName, pickup_last_name: '', pickup_address: address.address, pickup_city: address.city,
          pickup_state: address.state, pickup_country: 'India', pickup_pincode: address.pincode, pickup_phone: address.mobile,
          pickup_email: address.email || '', shipping_customer_name: pickup.contactName, shipping_address: pickup.address,
          shipping_city: pickup.city, shipping_state: pickup.state, shipping_country: 'India', shipping_pincode: pickup.pincode,
          shipping_phone: pickup.phone, shipping_email: pickup.email || '' }) };
    if (kind === 'return' && (!pickup.contactName || !pickup.address || !pickup.city || !pickup.state || !pickup.phone))
      throw fail('Approved warehouse return details are incomplete.', 503);
    await write(`INSERT INTO fulfillment_shipments(id,order_id,manufacturer_id,kind,merchant_reference,status,courier_id,cod_expected,created_by)
      VALUES(?,?,?,?,?,'creation_unknown',?,?,?) ON DUPLICATE KEY UPDATE status='creation_unknown',courier_id=VALUES(courier_id)`, [id, orderId, sellerId, kind, reference, input.courierId, cod ? Number(order.final_amount) : 0, actorId], transaction);
    return { id, payload, pickup, address };
  });
  let submitted = false;
  try {
    const quote = await delivery.shiprocketRequest('GET', '/courier/serviceability/', {
      pickup_postcode: kind === 'forward' ? pickup.pincode : intent.address.pincode,
      delivery_postcode: kind === 'forward' ? intent.address.pincode : pickup.pincode,
      weight: input.weight, cod: intent.payload.payment_method === 'COD' ? 1 : 0,
      length: Number(input.length), breadth: Number(input.breadth), height: Number(input.height),
      ...(kind === 'return' && { is_return: 1, declared_value: intent.payload.sub_total }),
    });
    const courier = quote?.data?.available_courier_companies?.find((item) => Number(item.courier_company_id) === Number(input.courierId));
    if (!courier || courier.rate === null || String(courier.rate).trim() === '' || !Number.isFinite(Number(courier.rate)) || Number(courier.rate) < 0) throw fail('Selected courier is not serviceable or has no valid quote.');
    await write('UPDATE fulfillment_shipments SET quoted_cost=? WHERE id=?', [Number(courier.rate), intent.id]);
    submitted = true;
    const remote = await delivery.shiprocketRequest('POST', kind === 'forward' ? '/orders/create/adhoc' : '/orders/create/return', intent.payload);
    if (!Number.isSafeInteger(remote.order_id) || !Number.isSafeInteger(remote.shipment_id)) throw fail('Carrier creation response needs reconciliation.');
    await write("UPDATE fulfillment_shipments SET provider_order_id=?,shipment_id=?,status='created' WHERE id=?", [remote.order_id, remote.shipment_id, intent.id]);
    return { id: intent.id };
  } catch (error) {
    if (!submitted) await write("UPDATE fulfillment_shipments SET status='not_created' WHERE id=?", [intent.id]);
    console.error('[Shipping] Creation needs reconciliation:', error.code || error.name);
    throw fail('Shipment creation could not be confirmed. Reconcile the existing intent; do not create a duplicate.', 503);
  }
}
async function bind(id, providerOrderId) {
  configuration();
  if (!Number.isSafeInteger(Number(providerOrderId)) || Number(providerOrderId) < 1) throw fail('Invalid carrier order ID.', 400);
  const [shipment] = await select("SELECT * FROM fulfillment_shipments WHERE id=? AND status='creation_unknown'", [id]);
  if (!shipment) throw fail('No unconfirmed intent exists.');
  const remote = await delivery.shiprocketRequest('GET', `/orders/show/${providerOrderId}`);
  if (remote?.data?.channel_order_id !== shipment.merchant_reference || !Number.isSafeInteger(remote?.data?.shipments?.id)) throw fail('Carrier order does not match the saved shipment reference.');
  const [, changed] = await db.query("UPDATE fulfillment_shipments SET provider_order_id=?,shipment_id=?,status='created' WHERE id=? AND status='creation_unknown'",
    { replacements: [Number(providerOrderId), remote.data.shipments.id, id], type: QueryTypes.UPDATE });
  if (changed !== 1) throw fail('Shipment changed during binding. Refresh and reconcile the saved intent.');
}
async function dispatch(id) {
  configuration();
  const [shipment] = await select('SELECT * FROM fulfillment_shipments WHERE id=?', [id]);
  if (!shipment?.shipment_id) throw fail('Reconcile carrier creation first.');
  if (['CANCELLED','CANCELLATIONUNKNOWN','DELIVERED','RETURNDELIVERED','VOIDED'].includes(shipment.status) || shipment.status?.startsWith('RTO'))
    throw fail('This shipment is no longer eligible for pickup.');
  const [order] = await select('SELECT * FROM orders WHERE id=?', [shipment.order_id]);
  if (order.payment_method === 'cashfree' && order.payment_status !== 'paid' ||
    shipment.kind === 'forward' && !['new', 'accepted', 'processing', 'shipped'].includes(order.order_status) ||
    shipment.kind === 'return' && order.return_status !== 'approved') throw fail('Order is no longer eligible for pickup.');
  if (!shipment.awb) {
    const saved = await delivery.shiprocketRequest('GET', `/orders/show/${shipment.provider_order_id}`);
    if (saved?.data?.channel_order_id !== shipment.merchant_reference || Number(saved?.data?.shipments?.id) !== Number(shipment.shipment_id))
      throw fail('Carrier order identity requires reconciliation.');
    if (saved.data.shipments.awb) {
      shipment.awb = String(saved.data.shipments.awb);
      await write("UPDATE fulfillment_shipments SET awb=?,awb_state='assigned' WHERE id=?", [shipment.awb, id]);
    }
  }
  if (!shipment.awb) {
    const [, claimed] = await db.query("UPDATE fulfillment_shipments SET awb_state='unknown' WHERE id=? AND awb_state='not_requested' AND awb IS NULL AND status NOT IN ('CANCELLED','CANCELLATIONUNKNOWN','DELIVERED','RETURNDELIVERED','VOIDED') AND status NOT LIKE 'RTO%'",
      { replacements: [id], type: QueryTypes.UPDATE });
    if (claimed !== 1) throw fail('AWB assignment is pending or unconfirmed. Reconcile the existing carrier order.');
    const remote = await delivery.shiprocketRequest('POST', '/courier/assign/awb', { shipment_id: Number(shipment.shipment_id), courier_id: Number(shipment.courier_id), is_return: shipment.kind === 'return' ? 1 : 0 });
    const assigned = remote?.response?.data;
    if (remote.awb_assign_status !== 1 || Number(assigned?.shipment_id) !== Number(shipment.shipment_id) || !assigned.awb_code) throw fail('Air waybill assignment needs reconciliation.');
    await write("UPDATE fulfillment_shipments SET awb=?,courier_name=?,awb_state='assigned' WHERE id=?", [String(assigned.awb_code), assigned.courier_name || null, id]);
  }
  // Unknown pickup outcomes are never blindly submitted again.
  const [, claimed] = await db.query("UPDATE fulfillment_shipments SET pickup_state='unknown' WHERE id=? AND pickup_state='not_requested' AND status NOT IN ('CANCELLED','CANCELLATIONUNKNOWN','DELIVERED','RETURNDELIVERED','VOIDED') AND status NOT LIKE 'RTO%'", { replacements: [id], type: QueryTypes.UPDATE });
  if (claimed !== 1) throw fail('Pickup already requested or unconfirmed. Check carrier tracking.');
  const result = await delivery.shiprocketRequest('POST', '/courier/generate/pickup', { shipment_id: [Number(shipment.shipment_id)] });
  if (result.pickup_status !== 1) throw fail('Carrier pickup request needs reconciliation.');
  await write("UPDATE fulfillment_shipments SET pickup_state='requested' WHERE id=?", [id]);
  await notifications.sendOrderLifecycleNotifications({ sequelize: db, orderId: order.id, event: shipment.kind === 'return' ? 'return_pickup' : 'pickup_requested', details: {} });
}
async function refresh(id) {
  configuration();
  const [shipment] = await select('SELECT * FROM fulfillment_shipments WHERE id=?', [id]);
  if (!shipment?.shipment_id) throw fail('Carrier shipment is not confirmed.');
  const data = (await delivery.shiprocketRequest('GET', `/courier/track/shipment/${shipment.shipment_id}`))?.tracking_data;
  const current = data?.shipment_track?.find((item) => Number(item.shipment_id) === Number(shipment.shipment_id));
  if (!current || shipment.awb && String(current.awb_code) !== shipment.awb || typeof current.current_status !== 'string') throw fail('Carrier tracking identity could not be verified.');
  const normalized = current.current_status.toUpperCase().replace(/[^A-Z]/g, '');
  const status = normalized === 'CANCELED' ? 'CANCELLED' : normalized;
  if (!status) throw fail('Carrier status is missing.');
  if (['DELIVERED', 'RTODELIVERED', 'RETURNDELIVERED'].includes(shipment.status) && status !== shipment.status) throw fail('Carrier status regression requires review.');
  const activities = (data.shipment_track_activities || []).slice(0, 100).map((item) => ({ date: item.date, activity: item.activity, location: item.location }));
  await db.transaction(async (transaction) => {
    const [locked] = await select('SELECT status FROM fulfillment_shipments WHERE id=? FOR UPDATE', [id], transaction);
    if (!locked) throw fail('Shipment not found.', 404);
    if (locked.status === 'CANCELLATIONUNKNOWN' && status !== 'CANCELLED')
      throw fail('Carrier cancellation is still unconfirmed. Reconcile it before continuing.');
    if (['DELIVERED','RTODELIVERED','RETURNDELIVERED','CANCELLED'].includes(locked.status) && locked.status !== status)
      throw fail('Carrier status regression requires review.');
    await write('UPDATE fulfillment_shipments SET status=?,eta=?,tracking_events=?,checked_at=NOW() WHERE id=?',
      [status.slice(0, 80), typeof data.etd === 'string' ? data.etd.slice(0, 40) : null, JSON.stringify(activities), id], transaction);
  });
  if (status.startsWith('RTO') && status !== shipment.status)
    await notifications.sendOrderLifecycleNotifications({ sequelize: db, orderId: shipment.order_id, event: 'rto_update', details: { reason: `Carrier status: ${status}` } });
  if (['PICKUPSCHEDULED','PICKEDUP','INTRANSIT','OUTFORDELIVERY','DELIVERED','RETURNDELIVERED','RTODELIVERED'].includes(status))
    await write("UPDATE fulfillment_shipments SET pickup_state='requested' WHERE id=?", [id]);
  if (shipment.kind === 'forward' && ['PICKEDUP', 'INTRANSIT', 'OUTFORDELIVERY', 'DELIVERED'].includes(status)) {
    const [order] = await select('SELECT * FROM orders WHERE id=?', [shipment.order_id]);
    const tracking = { trackingNumber: String(current.awb_code), courierPartner: shipment.courier_name || 'Shiprocket' };
    if (['new', 'accepted'].includes(order.order_status)) await transition(order, 'processing', tracking);
    if (['new', 'accepted', 'processing'].includes(order.order_status)) await transition({ ...order, order_status: 'processing' }, 'shipped', tracking);
    const [remaining] = await select(`SELECT COUNT(*) AS count FROM
      (SELECT DISTINCT manufacturer_id FROM order_items WHERE order_id=?) sellers
      LEFT JOIN fulfillment_shipments s ON s.order_id=? AND s.manufacturer_id=sellers.manufacturer_id AND s.kind='forward'
      WHERE s.id IS NULL OR s.status<>'DELIVERED'`, [order.id, order.id]);
    if (Number(remaining.count) === 0) await transition({ ...order, order_status: 'shipped' }, 'delivered', tracking);
  }
}
async function cancel(id) {
    configuration();
    const shipment = await db.transaction(async (transaction) => {
      const [current] = await select('SELECT * FROM fulfillment_shipments WHERE id=? FOR UPDATE', [id], transaction);
      if (!current?.provider_order_id) throw fail('Reconcile the existing carrier order before cancellation.');
      if (['DELIVERED','RTODELIVERED','RETURNDELIVERED'].includes(current.status))
        throw fail('Terminal delivery cannot be cancelled.');
      if (current.awb_state === 'unknown' || current.pickup_state === 'unknown')
        throw fail('Reconcile the pending AWB or pickup request before cancellation.');
      if (!['CANCELLED','CANCELLATIONUNKNOWN'].includes(current.status))
        await write("UPDATE fulfillment_shipments SET status='CANCELLATIONUNKNOWN' WHERE id=?", [id], transaction);
      return current;
    });
    if (shipment.status === 'CANCELLED') return;
    if (!shipment?.provider_order_id) throw fail('Reconcile the existing carrier order before cancellation.');
    if (shipment.status !== 'CANCELLATIONUNKNOWN')
      await delivery.shiprocketRequest('POST', '/orders/cancel', { ids: [Number(shipment.provider_order_id)] });
    const remote = await delivery.shiprocketRequest('GET', `/orders/show/${shipment.provider_order_id}`);
    if (remote?.data?.channel_order_id !== shipment.merchant_reference ||
      !['CANCELED','CANCELLED'].includes(String(remote?.data?.status).toUpperCase())) throw fail('Carrier cancellation is not confirmed. Check the carrier portal and reconcile.');
    await db.transaction(async (transaction) => {
      const [current] = await select('SELECT status FROM fulfillment_shipments WHERE id=? FOR UPDATE', [id], transaction);
      if (['DELIVERED','RTODELIVERED','RETURNDELIVERED'].includes(current.status)) throw fail('Terminal delivery conflicts with carrier cancellation. Investigate before changing the order.');
      await write("UPDATE fulfillment_shipments SET status='CANCELLED',checked_at=NOW() WHERE id=?", [id], transaction);
    });
}
async function transition(order, status, tracking) {
  if (await require('./cashfreePayments').changeStatus(order.id, status, 'Verified carrier tracking', null, tracking)) return;
  const changed = await db.transaction(async (transaction) => {
    const [current] = await select('SELECT order_status FROM orders WHERE id=? FOR UPDATE', [order.id], transaction);
    if (current.order_status === status) return false;
    if (status === 'shipped' && !['new', 'accepted', 'processing'].includes(current.order_status) ||
      status === 'delivered' && current.order_status !== 'shipped' ||
      status === 'processing' && !['new', 'accepted'].includes(current.order_status)) throw fail('Order status requires reconciliation.');
    await write(`UPDATE orders SET order_status=?,tracking_number=?,courier_partner=?,delivered_at=IF(?='delivered',NOW(),delivered_at),updated_at=NOW() WHERE id=?`,
      [status, tracking.trackingNumber, tracking.courierPartner, status, order.id], transaction);
    await write('INSERT INTO order_status_history(order_id,status,notes,created_at) VALUES(?,?,?,NOW())', [order.id, status, 'Verified carrier tracking'], transaction);
    if (status === 'delivered') await require('./commissionService').releaseCommission(order.id, db, transaction);
    return true;
  });
  if (changed) await notifications.sendOrderLifecycleNotifications({ sequelize: db, orderId: order.id, event: status, details: tracking });
}
async function hasActiveShipment(id, connection = db, transaction) {
  const [shipment] = await connection.query("SELECT id FROM fulfillment_shipments WHERE order_id=? AND kind='forward' AND status NOT IN ('not_created','CANCELLED','VOIDED') LIMIT 1",
    { replacements: [id], type: QueryTypes.SELECT, transaction });
  return Boolean(shipment);
}
async function validateReceipt(id, input, transaction) {
  if (input.confirmedReceived !== true || typeof input.receiptReference !== 'string' || !input.receiptReference.trim() || input.receiptReference.length > 200)
    throw fail('Confirm physical warehouse receipt and provide its supporting reference.', 400);
  const [existing] = await select('SELECT order_id FROM return_receipts WHERE order_id=?', [id], transaction);
  if (existing) throw fail('Warehouse receipt has already been processed.');
  const reverse = await select("SELECT id FROM fulfillment_shipments WHERE order_id=? AND kind='return'", [id], transaction);
  if (reverse.length) {
    const [remaining] = await select(`SELECT COUNT(*) AS count FROM
      (SELECT DISTINCT manufacturer_id FROM order_items WHERE order_id=?) sellers
      LEFT JOIN fulfillment_shipments s ON s.order_id=? AND s.manufacturer_id=sellers.manufacturer_id AND s.kind='return'
      WHERE s.id IS NULL OR s.status NOT IN ('DELIVERED','RETURNDELIVERED')`, [id, id], transaction);
    if (Number(remaining.count) !== 0) throw fail('All return packages must have verified carrier delivery before warehouse receipt.');
  }
}
function startTracking() {
  if (process.env.SHIPROCKET_SHIPPING_ENABLED !== 'true') return;
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const rows = await select(`SELECT id FROM fulfillment_shipments WHERE shipment_id IS NOT NULL
        AND status NOT IN ('DELIVERED','RETURNDELIVERED','RTODELIVERED','CANCELLED')
        AND (checked_at IS NULL OR checked_at<DATE_SUB(NOW(),INTERVAL 2 MINUTE))
        ORDER BY COALESCE(checked_at,created_at),id LIMIT 20`, []);
      for (const row of rows) {
        await write('UPDATE fulfillment_shipments SET checked_at=NOW() WHERE id=?', [row.id]);
        try { await refresh(row.id); }
        catch (error) { console.error('[Shipping] Tracking reconciliation failed:', error.code || error.name); }
      }
    } catch (error) { console.error('[Shipping] Tracking worker failed:', error.code || error.name); }
    finally { running = false; }
  }, 60000);
  timer.unref();
}
module.exports = { create, dispatch, refresh, bind, cancel, configuration, validatePackage, hasActiveShipment, validateReceipt, startTracking };
