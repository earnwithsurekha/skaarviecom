const { randomUUID } = require('node:crypto');
function requestSafety(req, res, next) {
  req.requestId = randomUUID();
  res.set('X-Request-ID', req.requestId);
  const json = res.json.bind(res);
  res.json = (body) => {
    if (body && typeof body === 'object' && (body.status === 'error' || res.statusCode >= 400)) {
      body = { ...body, requestId: req.requestId };
      if (process.env.NODE_ENV === 'production') {
        delete body.error; delete body.stack; delete body.details;
        if (res.statusCode === 500) body.message = 'Unable to complete your request. Retry or contact support with the reference ID.';
      }
    }
    return json(body);
  };
  res.once('finish', () => {
    if (res.statusCode >= 500) console.error('[Request failure]', JSON.stringify({ requestId: req.requestId,
      method: req.method, path: typeof req.route?.path === 'string' ? req.route.path : '/unmatched', status: res.statusCode }));
  });
  if (process.env.ENFORCE_HTTPS === 'true' && !req.secure && !['/health', '/api/health'].includes(req.path)) {
    const origin = process.env.SITE_URL;
    if (!origin || new URL(origin).protocol !== 'https:') return res.status(503).json({ status: 'error', message: 'Secure site origin is not configured.' });
    return res.redirect(308, new URL(origin).origin + req.originalUrl);
  }
  next();
}
function clientReport(req, res) {
  if (!['CLIENT_RENDER_FAILED', 'GLOBAL_RENDER_FAILED'].includes(req.body.code) ||
    req.body.digest !== undefined && (typeof req.body.digest !== 'string' || !/^[a-z0-9_-]{0,100}$/i.test(req.body.digest)))
    return res.status(400).json({ status: 'error', message: 'Invalid error report.' });
  console.error('[Client render failure]', JSON.stringify({ requestId: req.requestId, code: req.body.code, digest: req.body.digest }));
  res.json({ status: 'success', requestId: req.requestId });
}
module.exports = { requestSafety, clientReport };
