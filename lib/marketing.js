export async function trackMarketing(name, details = {}) {
  const raw = localStorage.getItem('skaarviPrivacy');
  if (!raw) return;
  const consent = JSON.parse(raw);
  if (!consent.advertising) return;
  const publicPath = (location.pathname === '/' || /^\/(?:products|p|information)(?:\/|$)/.test(location.pathname)) && !location.search;
  if (name !== 'Purchase' && !publicPath) return;
  const eventId = name === 'Purchase' ? `order:${details.orderId}:paid` : crypto.randomUUID();
  if (publicPath && window.fbq?.callMethod) window.fbq('track', name, {}, { eventID: eventId });
  const configResponse = await fetch('/api/marketing/config');
  if (!configResponse.ok) throw new Error('Conversion configuration is unavailable.');
  if (!(await configResponse.json()).data.capiConfigured) return;
  const cookies = Object.fromEntries(document.cookie.split(';').map((cookie) => { const [key, ...value] = cookie.trim().split('='); return [key, value.join('=')]; }));
  const token = localStorage.getItem('token');
  const response = await fetch('/api/marketing/event', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify({ receiptToken: consent.receiptToken, name, eventId, ...details, fbp: cookies._fbp, fbc: cookies._fbc }) });
  if (!response.ok) throw new Error('Optional conversion submission was not confirmed.');
}
