const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const app = require('../app');
const { parseAndValidateCsv } = require('../scripts/import-risk-csv');

const v3_3DataFile = path.resolve(
  __dirname,
  '..',
  'utils',
  'LearnPulse_v3_3_Rule_Test_Dataset_2026-12-20.csv'
);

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
  assert.equal(body.message, 'LearnPulse API is healthy');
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

test('risk data endpoint evaluates current fresh signals and returns their reasons', async (t) => {
  const priorData = app.locals.riskData;
  app.locals.riskData = [{
    learner_id: 'LRN-001',
    isUnder18: false,
    days_enrolled: 14,
    last_batch_sync_wat: new Date(),
    logins_last_7d: 2,
    forum_or_peer_posts_7d: 0,
    completion_pct: 12,
  }];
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
  assert.equal(body.data.learners.length, 1);
  assert.equal(body.data.learners[0].learner_id, 'LRN-001');
  assert.equal(body.data.learners[0].current_risk_tier, 'Critical');
  assert.equal(body.data.learners[0].warning_signs_count, 3);
  assert.deepEqual(body.data.learners[0].reasons, [
    'logins_per_week <= 2',
    'zero_forum_posts',
    'completion_pct < 15',
  ]);
});

test('stale telemetry cannot expose an actionable tier but retains a labeled rules preview', async (t) => {
  const priorData = app.locals.riskData;
  app.locals.riskData = [{
    learner_id: 'stale-critical',
    isUnder18: false,
    current_assessment_status: 'Fresh',
    current_risk_tier: 'Critical',
    current_risk_queue_eligible: true,
    current_automated_nudge_eligible: true,
    days_enrolled: 28,
    last_batch_sync_wat: new Date(Date.now() - (96 * 60 * 60 * 1000)),
    logins_last_7d: 1,
    forum_or_peer_posts_7d: 0,
    completion_pct: 12,
    newly_flagged_24h: true,
    consent_status: 'ACTIVE',
  }, {
    learner_id: 'insufficient-stale',
    isUnder18: false,
    current_assessment_status: 'Unknown - Pending Refresh (sync stale >72h)',
    current_risk_tier: 'Critical',
    current_risk_queue_eligible: true,
    current_automated_nudge_eligible: true,
    days_enrolled: 6,
    last_batch_sync_wat: new Date(Date.now() - (96 * 60 * 60 * 1000)),
    logins_last_7d: 0,
    forum_or_peer_posts_7d: 0,
    completion_pct: 10,
    consent_status: 'ACTIVE',
  }];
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
  const learner = body.data.learners.find(({ learner_id }) =>
    learner_id === 'stale-critical'
  );
  const insufficientLearner = body.data.learners.find(({ learner_id }) =>
    learner_id === 'insufficient-stale'
  );

  assert.equal(response.status, 200);
  assert.equal(learner.current_assessment_status,
    'Unknown - Pending Refresh (sync stale >72h)');
  assert.equal(learner.current_risk_tier, 'Unknown');
  assert.equal(learner.newly_flagged_24h, false);
  assert.equal(learner.current_risk_queue_eligible, false);
  assert.equal(learner.current_automated_nudge_eligible, false);
  assert.equal(learner.warning_signs_count, null);
  assert.deepEqual(learner.reasons, []);
  assert.deepEqual(learner.historical_rule_preview, {
    label: 'Historical / Demo Preview',
    risk_tier: 'Critical',
    warning_signs_count: 3,
    reasons: [
      'logins_per_week <= 2',
      'zero_forum_posts',
      'completion_pct < 15',
    ],
  });
  assert.equal(body.data.telemetry_pending_refresh_hours, 72);
  assert.equal(insufficientLearner.current_assessment_status,
    'Unknown - Insufficient Data (<7 days)');
  assert.equal(insufficientLearner.telemetry_status, 'INSUFFICIENT_DATA');
  assert.equal(insufficientLearner.current_risk_tier, 'Unknown');
  assert.equal(insufficientLearner.historical_rule_preview, null);
});

test('consent restrictions suppress a current Critical outreach trigger', async (t) => {
  const priorData = app.locals.riskData;
  app.locals.riskData = [{
    learner_id: 'held-consent-critical',
    isUnder18: false,
    current_assessment_status: 'Fresh',
    current_risk_tier: 'Critical',
    current_risk_queue_eligible: true,
    current_automated_nudge_eligible: false,
    consent_status: 'HOLD',
    consent_restriction_flag: true,
  }];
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
  const learner = body.data.learners[0];

  assert.equal(learner.current_risk_tier, 'Critical');
  assert.equal(learner.consent_status, 'HOLD');
  assert.equal(learner.consent_restriction_flag, true);
  assert.equal(learner.current_risk_queue_eligible, false);
  assert.equal(learner.outreach_eligible, false);
  assert.match(learner.recommended_action, /suppress outreach and nudges/);
});

test('risk data endpoint preserves current tiers and applies current priority ordering', async (t) => {
  const priorData = app.locals.riskData;
  app.locals.riskData = [
    {
      learner_id: 'critical-two-logins',
      isUnder18: false,
      current_assessment_status: 'Fresh',
      current_risk_tier: 'Critical',
      current_risk_queue_eligible: true,
      current_automated_nudge_eligible: false,
      current_warning_signs_count: 2,
      current_logins_last_7d: 2,
      current_days_since_last_activity: 20,
      current_risk_reasons: ['logins_per_week <= 2', 'forum_posts_7d = 0'],
      consent_status: 'ACTIVE',
    },
    {
      learner_id: 'critical-two-logins-oldest-activity',
      isUnder18: false,
      current_assessment_status: 'Fresh',
      current_risk_tier: 'Critical',
      current_risk_queue_eligible: true,
      current_automated_nudge_eligible: false,
      current_warning_signs_count: 2,
      current_logins_last_7d: 2,
      current_days_since_last_activity: 30,
      current_risk_reasons: ['logins_per_week <= 2', 'forum_posts_7d = 0'],
      consent_status: 'ACTIVE',
    },
    {
      learner_id: 'healthy',
      isUnder18: false,
      current_assessment_status: 'Fresh',
      current_risk_tier: 'Healthy',
      current_risk_queue_eligible: false,
      current_automated_nudge_eligible: false,
      current_warning_signs_count: 0,
      current_logins_last_7d: 5,
      current_days_since_last_activity: 30,
      consent_status: 'ACTIVE',
    },
    {
      learner_id: 'critical-lowest-logins',
      isUnder18: false,
      current_assessment_status: 'Fresh',
      current_risk_tier: 'Critical',
      current_risk_queue_eligible: true,
      current_automated_nudge_eligible: false,
      current_warning_signs_count: 2,
      current_logins_last_7d: 1,
      current_days_since_last_activity: 2,
      current_risk_reasons: ['logins_per_week <= 2', 'forum_posts_7d = 0'],
      risk_tier_changed_at: new Date(Date.now() - (12 * 60 * 60 * 1000)),
      consent_status: 'ACTIVE',
    },
    {
      learner_id: 'watch-one-warning',
      isUnder18: false,
      current_assessment_status: 'Fresh',
      current_risk_tier: 'Watch',
      current_risk_queue_eligible: false,
      current_automated_nudge_eligible: true,
      current_warning_signs_count: 1,
      current_logins_last_7d: 5,
      current_days_since_last_activity: 10,
      current_risk_reasons: ['forum_posts_7d = 0'],
      consent_status: 'ACTIVE',
    },
    {
      learner_id: 'watch-login-completion-band',
      isUnder18: false,
      current_assessment_status: 'Fresh',
      current_risk_tier: 'Watch',
      current_risk_queue_eligible: false,
      current_automated_nudge_eligible: true,
      current_warning_signs_count: 0,
      current_logins_last_7d: 3,
      current_days_since_last_activity: 5,
      consent_status: 'ACTIVE',
    },
    {
      learner_id: 'unknown',
      isUnder18: false,
      current_assessment_status: 'Unknown - Pending Refresh (sync stale >72h)',
      current_risk_tier: 'Unknown',
      current_risk_queue_eligible: false,
      current_automated_nudge_eligible: false,
      current_warning_signs_count: 3,
      logins_last_7d: 0,
      days_since_last_login: 100,
      telemetry_status: 'PENDING_REFRESH',
      consent_status: 'ACTIVE',
      historical_risk_tier_v4: 'Critical',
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
    body.data.learners.map(({ learner_id }) => learner_id),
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
    body.data.learners.map(({ risk_tier, warning_signs_count }) => [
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
  assert.deepEqual(body.data.learners[0].reasons, [
    'logins_per_week <= 2',
    'forum_posts_7d = 0',
  ]);
  assert.deepEqual(body.data.learners[3].reasons, ['forum_posts_7d = 0']);
  assert.equal(body.data.learners[0].telemetry_status, 'FRESH');
  assert.equal(body.data.learners[0].outreach_sla_hours, 72);
  assert.equal(body.data.learners[0].newly_flagged_24h, true);
  assert.equal(body.data.learners[0].exam_window_bump_provisional, false);
  assert.equal(body.data.refresh_schedule_wat, '07:00');
  assert.equal(body.data.telemetry_pending_refresh_hours, 72);
  assert.equal(body.data.mentor_weekly_cap, 20);
  assert.equal(body.data.learners[0].mentor_weekly_cap, 20);
  assert.equal(body.data.learners[1].newly_flagged_24h, false);
  assert.equal(body.data.learners[6].warning_signs_count, null);
  assert.deepEqual(body.data.learners[6].reasons, []);
  assert.equal(body.data.learners[6].current_risk_tier, 'Unknown');
  assert.equal(body.data.learners[6].historical_risk_tier_v4, 'Critical');
});

test('risk data endpoint exposes DA current status and historical tiers separately', async (t) => {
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
  const learnersById = new Map(
    body.data.learners.map((record) => [record.learner_id, record])
  );

  assert.equal(response.status, 200);
  assert.equal(body.data.version, 'v3_3');
  assert.equal(body.data.learners.length, 111);
  assert.equal(body.data.summary.total_records, 114);
  assert.equal(body.data.summary.consent_excluded_count, 3);
  assert.equal(body.data.summary.tracks, 6);
  assert.equal(body.data.summary.source_stale_count, 114);
  assert.equal(body.data.summary.completed_excluded_count, 12);
  assert.equal(body.data.summary.insufficient_data_excluded_count, 6);
  assert.equal(body.data.summary.post_exclusion_pending_refresh_count, 96);
  assert.equal(body.data.summary.current_actionable_queue_count, 0);
  assert.deepEqual(body.data.summary.historical_breakdown, {
    Critical: 18,
    Watch: 24,
    Healthy: 72,
  });
  assert.match(body.message, /without verified age\/consent eligibility were excluded/);
  assert.equal(learnersById.has('LRN-017'), false);
  assert.equal(learnersById.get('LRN-001').telemetry_status, 'PENDING_REFRESH');
  assert.equal(learnersById.get('LRN-001').current_assessment_status,
    'Unknown - Pending Refresh (sync stale >72h)');
  assert.equal(learnersById.get('LRN-001').current_risk_tier, 'Unknown');
  assert.equal(learnersById.get('LRN-001').risk_tier, 'Unknown');
  assert.equal(learnersById.get('LRN-001').current_risk_queue_eligible, false);
  assert.equal(learnersById.get('LRN-001').warning_signs_count, null);
  assert.deepEqual(learnersById.get('LRN-001').reasons, []);
  assert.equal(learnersById.get('LRN-001').historical_risk_tier_v4, 'Critical');
  assert.equal(learnersById.get('LRN-001').historical_rule_preview.risk_tier, 'Critical');
  assert.equal(learnersById.get('LRN-001').historical_rule_preview.warning_signs_count, 3);
  assert.equal(learnersById.get('LRN-001').outreach_eligible, false);
  assert.equal(learnersById.get('LRN-001').current_automated_nudge_eligible, false);
  assert.equal(learnersById.get('LRN-001').outreach_sla_hours, 72);
  assert.equal(learnersById.get('LRN-001').newly_flagged_24h, false);
  assert.equal(body.data.refresh_schedule_wat, '07:00');
  assert.equal(body.data.mentor_weekly_cap, 20);
  assert.equal(learnersById.get('LRN-019').telemetry_status, 'INSUFFICIENT_DATA');
  assert.equal(learnersById.get('LRN-019').current_risk_tier, 'Unknown');
  assert.equal(learnersById.has('LRN-028'), false);
  assert.equal(learnersById.has('LRN-105'), false);
  for (const consentedMinorId of ['LRN-004', 'LRN-026', 'LRN-049', 'LRN-062', 'LRN-101']) {
    assert.equal(learnersById.has(consentedMinorId), true);
  }
});

test('risk data endpoint includes minors only with verified guardian scoring consent', async (t) => {
  const priorData = app.locals.riskData;
  app.locals.riskData = [
    {
      learner_id: 'consented-minor',
      isUnder18: true,
      guardianConsentVerified: true,
      guardianConsentVerifiedAt: new Date(),
      guardianConsentTextVersion: 'consent-v1',
      guardianRiskScoringConsent: true,
      completion_pct: 75,
      logins_per_week: 5,
      forum_posts: 1,
    },
    {
      learner_id: 'minor-without-consent',
      isUnder18: true,
      completion_pct: 75,
      logins_per_week: 5,
      forum_posts: 1,
    },
    {
      learner_id: 'age-unknown',
      completion_pct: 75,
      logins_per_week: 5,
      forum_posts: 1,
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
  assert.equal(body.data.learners.length, 1);
  assert.equal(body.data.summary.consent_excluded_count, 2);
  assert.match(body.message, /without verified age\/consent eligibility were excluded/);
  assert.deepEqual(
    body.data.learners.map(({ learner_id }) => learner_id),
    ['consented-minor']
  );
});
