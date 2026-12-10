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
