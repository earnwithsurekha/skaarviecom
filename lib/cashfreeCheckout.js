let sdkPromise;
export async function startCashfreeCheckout(session) {
  if (
    !['sandbox', 'production'].includes(session.mode) ||
    !session.paymentSessionId
  )
    throw new Error('Invalid payment session');
  if (typeof window.Cashfree !== 'function') {
    if (!sdkPromise)
      sdkPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
        script.onload = () => {
          if (typeof window.Cashfree === 'function') resolve();
          else {
            script.remove();
            sdkPromise = null;
            reject(new Error('Cashfree SDK did not load'));
          }
        };
        script.onerror = () => {
          script.remove();
          sdkPromise = null;
          reject(
            new Error('Cashfree checkout could not load. Retry this order.'),
          );
        };
        document.head.appendChild(script);
      });
    await sdkPromise;
  }
  const result = await window
    .Cashfree({ mode: session.mode })
    .checkout({
      paymentSessionId: session.paymentSessionId,
      redirectTarget: '_self',
    });
  if (result?.error)
    throw new Error(
      result.error.message ||
        'Cashfree checkout did not complete; retry this order',
    );
}
export function cartMatchesOrder(items, orderItems) {
  const normalize = (rows, order) =>
    rows
      .map((item) => [
        order ? item.product_id : item.productId,
        Number(item.quantity),
        (order ? item.selected_size : item.selectedSize) || '',
        (order ? item.selected_color : item.selectedColor) || '',
      ])
      .map((item) => JSON.stringify(item))
      .sort()
      .join('|');
  return normalize(items, false) === normalize(orderItems, true);
}
export async function checkoutRetryKey(body) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(body)),
  );
  const fingerprint = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const saved = sessionStorage.getItem('skaarvi-checkout-key');
  if (saved) {
    const previous = JSON.parse(saved);
    if (previous.fingerprint === fingerprint && previous.key)
      return previous.key;
  }
  const key = crypto.randomUUID();
  sessionStorage.setItem(
    'skaarvi-checkout-key',
    JSON.stringify({ fingerprint, key }),
  );
  return key;
}
