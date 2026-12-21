const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const app = require('../app');
const { parseAndValidateCsv } = require('../scripts/import-risk-csv');

const v3_3DataFile = path.resolve(__dirname, '..', 'LearnPulse_MVP_Updated_Dataset_v3_3.csv');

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

test('risk data endpoint evaluates warning signs and applies the priority ordering', async (t) => {
  const priorData = app.locals.riskData;
  app.locals.riskData = [
    {
      learner_id: 'critical-two-logins',
      logins_per_week: 2,
      forum_posts: 0,
      completion_pct: 80,
      days_since_last_activity: 20,
    },
    {
      learner_id: 'critical-two-logins-oldest-activity',
      logins_per_week: 2,
      forum_posts: 0,
      completion_pct: 80,
      days_since_last_activity: 30,
    },
    {
      learner_id: 'healthy',
      logins_per_week: 5,
      forum_posts: 2,
      completion_pct: 50,
      days_since_last_activity: 30,
    },
    {
      learner_id: 'critical-lowest-logins',
      logins_last_7d: 1,
      forum_or_peer_posts_7d: 0,
      completion_pct: 80,
      days_since_last_activity: 2,
    },
    {
      learner_id: 'watch-one-warning',
      logins_per_week: 5,
      forum_posts: 0,
      completion_pct: 80,
      days_since_last_activity: 10,
    },
    {
      learner_id: 'watch-login-completion-band',
      logins_per_week: 3,
      forum_posts: 2,
      completion_pct: 29,
      days_since_last_activity: 5,
    },
    {
      learner_id: 'unknown',
      logins_per_week: 2,
      forum_posts: 0,
      completion_pct: null,
      days_since_last_activity: 100,
    },
  ];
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
  assert.deepEqual(
    body.data.records.map(({ learner_id }) => learner_id),
    [
      'critical-lowest-logins',
      'critical-two-logins-oldest-activity',
      'critical-two-logins',
      'watch-one-warning',
      'watch-login-completion-band',
      'healthy',
      'unknown',
    ]
  );
  assert.deepEqual(
    body.data.records.map(({ risk_tier, warning_signs_count }) => [
      risk_tier,
      warning_signs_count,
    ]),
    [
      ['Critical', 2],
      ['Critical', 2],
      ['Critical', 2],
      ['Watch', 1],
      ['Watch', 0],
      ['Healthy', 0],
      ['Unknown', null],
    ]
  );
});

test('risk data endpoint recalculates tiers from v3_3 fixture signals', async (t) => {
  const priorData = app.locals.riskData;
  const { records } = parseAndValidateCsv(fs.readFileSync(v3_3DataFile, 'utf8'));
  app.locals.riskData = records;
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
  const recordsById = new Map(
    body.data.records.map((record) => [record.learner_id, record])
  );

  assert.equal(response.status, 200);
  assert.equal(body.data.count, 114);
  assert.equal(recordsById.get('LRN-017').warning_signs_count, 1);
  assert.equal(recordsById.get('LRN-017').risk_tier, 'Watch');
  assert.equal(recordsById.get('LRN-019').warning_signs_count, 3);
  assert.equal(recordsById.get('LRN-019').risk_tier, 'Critical');
});
