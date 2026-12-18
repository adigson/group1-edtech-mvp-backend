const assert = require('node:assert/strict');
const test = require('node:test');
const app = require('../app');

test('health endpoint returns a successful response with a timestamp', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  }));

  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}/api/v1/health`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.message, 'Group 1 EdTech MVP API is healthy');
  assert.ok(Number.isFinite(Date.parse(body.data.timestamp)));
});

test('risk data endpoint reports when MongoDB is not connected', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  }));

  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}/api/v1/risk-data`);
  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(body.success, false);
  assert.equal(body.message, 'Database is not connected');
});

test('risk data endpoint serves the local synthetic CSV records', async (t) => {
  const priorData = app.locals.riskData;
  app.locals.riskData = [{ learner_id: 'LRN-001', risk_tier: 'Critical' }];
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  t.after(() => {
    app.locals.riskData = priorData;
    return new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    });
  });

  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}/api/v1/risk-data`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.data.count, 1);
  assert.equal(body.data.records[0].learner_id, 'LRN-001');
});
