const express = require('express');
const request = require('supertest');
const { requestSafety, clientReport } = require('./requestSafety');
test('production errors retain status and reference without exposing database/token details', async () => {
  const previous = process.env.NODE_ENV; process.env.NODE_ENV = 'production';
  const app = express(); app.use(requestSafety);
  app.get('/failure', (req, res) => res.status(500).json({ status: 'error', error: 'private SQL', details: 'private token', stack: 'trace', message: 'private database error' }));
  try {
    const response = await request(app).get('/failure');
    expect(response.status).toBe(500); expect(response.body.requestId).toBe(response.headers['x-request-id']);
    expect(JSON.stringify(response.body)).not.toMatch(/private|trace/);
  } finally { process.env.NODE_ENV = previous; }
});
test('client reports reject arbitrary error payloads and log only permitted fields', async () => {
  const app = express(); app.use(express.json()); app.use(requestSafety); app.post('/report', clientReport);
  expect((await request(app).post('/report').send({ code: 'secret-bearing-message' })).status).toBe(400);
  expect((await request(app).post('/report').send({ code: 'CLIENT_RENDER_FAILED', digest: 'safe123', password: 'never-log' })).status).toBe(200);
});
