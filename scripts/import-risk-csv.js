const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('csv-parse/sync');
const mongoose = require('mongoose');

const DATA_FILE = path.resolve(
  __dirname,
  '..',
  'utils',
  'LearnPulse_v3_3_Rule_Test_Dataset_2026-12-20.csv'
);
const COLLECTION_NAME = 'synthetic_learner_risk_records';
const SYNTHETIC_MARKER = 'SYNTHETIC_MAKE_BELIEVE_DATA_FOR_LEARNPULSE_MVP';
const SYNTHETIC_MARKER_COLUMN = 'SYNTHETIC_MAKE_BELIEVE_DATA_FOR_LEARNPULSE_MVP';
const EXPECTED_CURRENT_STATUS_COUNTS = {
  Unknown: 102,
  'Not Applicable - Completed': 12,
};
const EXPECTED_HISTORICAL_RISK_COUNTS = { Critical: 18, Watch: 24, Healthy: 72 };
const REQUIRED_COLUMNS = [
  SYNTHETIC_MARKER_COLUMN,
  'learner_id',
  'current_assessment_status',
  'current_risk_tier',
  'current_risk_queue_eligible',
  'current_automated_nudge_eligible',
  'current_queue_exclusion_reason',
  'consent_restriction_flag',
  'historical_risk_tier_v4',
];
const NUMBER_COLUMNS = new Set([
  'cohort_duration_months',
  'days_enrolled',
  'days_since_last_login',
  'logins_last_7d',
  'logins_prev_7d',
  'completed_modules',
  'total_modules',
  'completion_pct',
  'missed_deadlines_count',
  'forum_or_peer_posts_7d',
  'v3_signal_low_logins_le2',
  'v3_signal_zero_forum_posts',
  'v3_signal_completion_lt15',
  'v3_signal_count',
  'v3_watch_login_band_3_4_and_comp_lt30',
  'learner_age_synthetic',
  'mentor_weekly_cap',
  'mentor_weekly_priority_rank',
]);
const DATE_COLUMNS = new Set([
  'cohort_start_date',
  'target_graduation_date',
  'enrollment_date',
  'last_active_date',
  'outreach_last_logged_at',
  'last_batch_sync_wat',
]);
const YES_NO_COLUMNS = new Set([
  'outreach_contacted_today',
  'mentor_overflow_flag',
  'mentor_weekly_overflow_flag',
  'current_risk_queue_eligible',
  'current_automated_nudge_eligible',
  'consent_restriction_flag',
]);

function convertValue(column, value, rowNumber) {
  if (value === '') {
    return null;
  }

  if (NUMBER_COLUMNS.has(column)) {
    const number = Number(value);
    if (!Number.isFinite(number)) {
      throw new Error(`Invalid number in column "${column}" on CSV row ${rowNumber}`);
    }
    return number;
  }

  if (DATE_COLUMNS.has(column)) {
    const slashDate = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
    const date = slashDate
      ? new Date(Date.UTC(
        Number(slashDate[3]),
        Number(slashDate[1]) - 1,
        Number(slashDate[2])
      ))
      : new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new Error(`Invalid date in column "${column}" on CSV row ${rowNumber}`);
    }
    return date;
  }

  if (YES_NO_COLUMNS.has(column)) {
    if (value === 'Yes') {
      return true;
    }
    if (value === 'No') {
      return false;
    }
    throw new Error(`Invalid Yes/No value in column "${column}" on CSV row ${rowNumber}`);
  }

  return value;
}

function countsMatch(actual, expected) {
  const sortEntries = (counts) =>
    Object.entries(counts).sort(([left], [right]) => left.localeCompare(right));
  return JSON.stringify(sortEntries(actual)) === JSON.stringify(sortEntries(expected));
}

function parseAndValidateCsv(contents) {
  const rows = parse(contents, {
    bom: true,
    skip_empty_lines: true,
    relax_column_count: false,
  });

  if (rows.length < 2) {
    throw new Error('CSV must contain a header and at least one data row');
  }

  const headers = rows[0];
  if (headers.some((header) => header === '') || new Set(headers).size !== headers.length) {
    throw new Error('CSV headers must be non-empty and unique');
  }

  for (const column of REQUIRED_COLUMNS) {
    if (!headers.includes(column)) {
      throw new Error(`CSV is missing required column "${column}"`);
    }
  }

  const learnerIds = new Set();
  const currentStatusCounts = {};
  const historicalRiskCounts = {};
  const records = rows.slice(1).map((row, index) => {
    const rowNumber = index + 2;
    if (row.length !== headers.length) {
      throw new Error(`CSV row ${rowNumber} has ${row.length} fields; expected ${headers.length}`);
    }

    const record = Object.fromEntries(
      headers.flatMap((header, columnIndex) => {
        if (header === 'mentor_daily_cap') {
          return [];
        }
        return [[header, convertValue(header, row[columnIndex], rowNumber)]];
      })
    );

    if (record[SYNTHETIC_MARKER_COLUMN] !== SYNTHETIC_MARKER) {
      throw new Error(`CSV row ${rowNumber} is missing the expected synthetic-data marker`);
    }
    if (typeof record.learner_id !== 'string' || record.learner_id.trim() === '') {
      throw new Error(`CSV row ${rowNumber} has no learner_id`);
    }
    if (learnerIds.has(record.learner_id)) {
      throw new Error(`Duplicate learner_id "${record.learner_id}" in CSV`);
    }
    learnerIds.add(record.learner_id);

    for (const column of [
      'current_risk_queue_eligible',
      'current_automated_nudge_eligible',
      'consent_restriction_flag',
    ]) {
      if (typeof record[column] !== 'boolean') {
        throw new Error(`CSV row ${rowNumber} has an invalid ${column} value`);
      }
    }
    currentStatusCounts[record.current_risk_tier] =
      (currentStatusCounts[record.current_risk_tier] || 0) + 1;
    historicalRiskCounts[record.historical_risk_tier_v4] =
      (historicalRiskCounts[record.historical_risk_tier_v4] || 0) + 1;
    return record;
  });

  if (!countsMatch(currentStatusCounts, EXPECTED_CURRENT_STATUS_COUNTS)) {
    throw new Error(
      `Unexpected current-risk status counts: ${JSON.stringify(currentStatusCounts)}; ` +
      `expected ${JSON.stringify(EXPECTED_CURRENT_STATUS_COUNTS)}`
    );
  }
  if (!countsMatch(historicalRiskCounts, EXPECTED_HISTORICAL_RISK_COUNTS)) {
    throw new Error(
      `Unexpected historical risk-tier counts: ${JSON.stringify(historicalRiskCounts)}; ` +
      `expected ${JSON.stringify(EXPECTED_HISTORICAL_RISK_COUNTS)}`
    );
  }

  return { records, currentStatusCounts, historicalRiskCounts };
}

function getErrorCodes(error) {
  const codes = new Set();
  const collect = (candidate) => {
    let current = candidate;
    for (let depth = 0; current && depth < 4; depth += 1) {
      if (current.code) {
        codes.add(current.code);
      }
      current = current.cause;
    }
  };

  collect(error);
  const servers = error.reason && error.reason.servers;
  if (servers && typeof servers.values === 'function') {
    for (const server of servers.values()) {
      collect(server.error);
    }
  }
  return Array.from(codes);
}

function redactUri(message) {
  return String(message).replace(/mongodb(?:\+srv)?:\/\/[^\s"'`]+/gi, '[redacted MongoDB URI]');
}

async function importRecords(collection, records) {
  await collection.createIndex({ learner_id: 1 }, { unique: true });

  const learnerIds = records.map((record) => record.learner_id);
  const result = await collection.bulkWrite(
    records.map((record) => ({
      replaceOne: {
        filter: { learner_id: record.learner_id },
        replacement: record,
        upsert: true,
      },
    })),
    { ordered: true }
  );
  const verifiedCount = await collection.countDocuments({
    learner_id: { $in: learnerIds },
  });

  if (verifiedCount !== records.length) {
    throw new Error(`Import verification found ${verifiedCount} of ${records.length} records`);
  }

  console.log('CSV import completed:', JSON.stringify({
    rows: records.length,
    inserted: result.upsertedCount,
    updated: result.modifiedCount,
    verified: verifiedCount,
  }));
  return { inserted: result.upsertedCount, updated: result.modifiedCount, verified: verifiedCount };
}

async function loadCsvIntoConnectedDatabase() {
  if (mongoose.connection.readyState !== 1) {
    throw new Error('MongoDB must be connected before importing the CSV');
  }
  const { records } = parseAndValidateCsv(fs.readFileSync(DATA_FILE, 'utf8'));
  const result = await importRecords(
    mongoose.connection.db.collection(COLLECTION_NAME),
    records
  );
  return { ...result, rows: records.length, collection: COLLECTION_NAME };
}

async function connectAndImport() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    throw new Error('MONGO_URI is required to import the CSV');
  }
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    maxPoolSize: 10,
    family: 4,
  });
  console.log('Target database:', mongoose.connection.db.databaseName);
  return loadCsvIntoConnectedDatabase();
}

async function main() {
  require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });
  const { records, currentStatusCounts, historicalRiskCounts } =
    parseAndValidateCsv(fs.readFileSync(DATA_FILE, 'utf8'));

  if (process.argv.includes('--dry-run')) {
    console.log('CSV validated; no database changes made:', JSON.stringify({
      file: DATA_FILE,
      rows: records.length,
      currentStatusCounts,
      historicalRiskCounts,
    }));
    return;
  }

  await connectAndImport();
}

async function runCli() {
  try {
    await main();
  } catch (error) {
    const codes = getErrorCodes(error);
    console.error(
      'CSV import failed:',
      error.name || 'Error',
      codes.length ? `(cause codes: ${codes.join(', ')})` : ''
    );

    if (codes.includes('ENOTFOUND')) {
      console.error(
        'The MongoDB hostname in MONGO_URI did not resolve. Copy the full connection string ' +
        'again from Atlas > Connect > Drivers and verify DNS can resolve its hostname.'
      );
    } else if (codes.includes(8000)) {
      console.error(
        'Atlas rejected authentication or authorization. Check the Database Access user, ' +
        'password, and readWrite access to the target database.'
      );
    } else {
      console.error(redactUri(error.message || 'No additional error message'));
    }
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

module.exports = {
  COLLECTION_NAME,
  DATA_FILE,
  loadCsvIntoConnectedDatabase,
  parseAndValidateCsv,
};

if (require.main === module) {
  runCli();
}
