const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { parseAndValidateCsv } = require('../scripts/import-risk-csv');
const { evaluateBaseRiskTier } = require('../services/risk.service');

const dataFile = path.resolve(
  __dirname,
  '..',
  'utils',
  'LearnPulse_v3_3_Rule_Test_Dataset_2026-12-20.csv'
);

test('validates DA current status and keeps historical risk counts separate', () => {
  const { records, currentStatusCounts, historicalRiskCounts } =
    parseAndValidateCsv(fs.readFileSync(dataFile, 'utf8'));

  assert.equal(records.length, 114);
  assert.deepEqual(currentStatusCounts, {
    Unknown: 102,
    'Not Applicable - Completed': 12,
  });
  assert.deepEqual(historicalRiskCounts, { Critical: 18, Healthy: 72, Watch: 24 });
  assert.equal(records[0].course_title, 'PM-101: Product Discovery, Roadmapping & Prioritisation');
  assert.equal(records[0].completion_pct, 12.5);
  assert.equal(records[0].cohort_start_date.toISOString(), '2026-09-01T00:00:00.000Z');
  assert.equal(records[0].outreach_contacted_today, true);
  assert.equal(records[0].mentor_overflow_flag, false);
  assert.equal(records[0].mentor_daily_cap, undefined);
  assert.equal(records[0].mentor_weekly_cap, 20);
  assert.equal(records[0].current_assessment_status,
    'Unknown - Pending Refresh (sync stale >72h)');
  assert.equal(records[0].current_risk_tier, 'Unknown');
  assert.equal(records[0].current_risk_queue_eligible, false);
  assert.equal(records[0].current_automated_nudge_eligible, false);
  assert.equal(records[0].consent_restriction_flag, false);
  assert.equal(records[0].historical_risk_tier_v4, 'Critical');
});

test('rejects CSV rows without the expected synthetic-data marker', () => {
  const contents = fs.readFileSync(dataFile, 'utf8').replace(
    'SYNTHETIC_MAKE_BELIEVE_DATA_FOR_LEARNPULSE_MVP,LRN-001',
    'UNMARKED_DATA,LRN-001'
  );

  assert.throws(
    () => parseAndValidateCsv(contents),
    /expected synthetic-data marker/
  );
});

test('rejects CSVs without authoritative current-status columns', () => {
  const contents = fs.readFileSync(dataFile, 'utf8').replace(
    'current_risk_tier,',
    'legacy_risk_tier,'
  );

  assert.throws(
    () => parseAndValidateCsv(contents),
    /missing required column "current_risk_tier"/
  );
});

test('replays v3 rules for eligible rows after completion and data exclusions', () => {
  const { records } = parseAndValidateCsv(fs.readFileSync(dataFile, 'utf8'));
  let eligibleCount = 0;

  for (const record of records) {
    if (record.completion_pct === 100 || record.days_enrolled < 7) {
      continue;
    }

    eligibleCount += 1;
    const pacingStatus = String(record.pacing_status_provisional || '')
      .trim()
      .toLowerCase();
    const pacingOnTrack = ['ahead of benchmark', 'near benchmark']
      .includes(pacingStatus);
    const computedTier = evaluateBaseRiskTier({
      loginFrequency: record.logins_last_7d,
      forumActivityCount: record.forum_or_peer_posts_7d,
      completionRate: record.completion_pct,
      pacingOnTrack,
    });
    const expectedTier = record.v3_base_risk_tier.toLowerCase() === 'healthy' &&
      !pacingOnTrack
      ? 'unknown'
      : record.v3_base_risk_tier.toLowerCase();

    assert.equal(
      computedTier,
      expectedTier,
      `Rule replay mismatch for ${record.learner_id}`
    );
  }

  assert.equal(eligibleCount, 96);
});
