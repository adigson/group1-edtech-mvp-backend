const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { parseAndValidateCsv } = require('../scripts/import-risk-csv');

const dataFile = path.resolve(
  __dirname,
  '..',
  'utils',
  'learnpulse_mvp_synthetic_data_all_tracks_v3_2.csv'
);

test('validates and converts the synthetic risk CSV for MongoDB', () => {
  const { records, riskCounts } = parseAndValidateCsv(fs.readFileSync(dataFile, 'utf8'));

  assert.equal(records.length, 114);
  assert.deepEqual(riskCounts, { Healthy: 72, Watch: 24, Critical: 18 });
  assert.equal(records[0].course_title, 'PM-101: Product Discovery, Roadmapping & Prioritisation');
  assert.equal(records[0].completion_pct, 12.5);
  assert.equal(records[0].cohort_start_date.toISOString(), '2026-09-01T00:00:00.000Z');
  assert.equal(records[0].outreach_contacted_today, true);
  assert.equal(records[0].mentor_overflow_flag, false);
});

test('rejects CSV rows without the expected synthetic-data marker', () => {
  const contents = fs.readFileSync(dataFile, 'utf8').replace(
    'SYNTHETIC_MAKE_BELIEVE_DATA_FOR_LEARNPULSE_MVP',
    'UNMARKED_DATA'
  );

  assert.throws(
    () => parseAndValidateCsv(contents),
    /expected synthetic-data marker/
  );
});
