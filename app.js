// src/app.js
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { sendResponse } = require('./utils/apiResponse');
const { COLLECTION_NAME } = require('./scripts/import-risk-csv');
const {
  countWarningSigns,
  evaluateBaseRiskTier,
} = require('./services/risk.service');

const app = express();

app.use(cors());
app.use(express.json());

function getNumericField(record, ...fieldNames) {
  for (const fieldName of fieldNames) {
    const value = record[fieldName];
    if (value == null || value === '') {
      continue;
    }

    const number = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(number) ? number : null;
  }
  return null;
}

function getUtcDayNumber(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return null;
  }
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) /
    (24 * 60 * 60 * 1000);
}

function getDaysSinceLastActivity(record) {
  const explicitValue = getNumericField(record, 'days_since_last_activity');
  if (explicitValue != null) {
    return explicitValue;
  }

  const activityDay = getUtcDayNumber(record.last_active_date);
  const referenceDay = getUtcDayNumber(record.simulation_as_of_date || new Date());
  if (activityDay != null && referenceDay != null) {
    return Math.max(0, referenceDay - activityDay);
  }

  return getNumericField(record, 'days_since_last_login');
}

function evaluateRiskRecord(record) {
  const signals = {
    loginFrequency: getNumericField(record, 'logins_per_week', 'logins_last_7d'),
    forumActivityCount: getNumericField(
      record,
      'forum_posts',
      'forum_or_peer_posts_7d'
    ),
    completionRate: getNumericField(record, 'completion_pct'),
  };
  const warningSignsCount = countWarningSigns(signals);
  const tier = evaluateBaseRiskTier(signals);
  const tierLabels = {
    critical: 'Critical',
    watch: 'Watch',
    healthy: 'Healthy',
    unknown: 'Unknown',
  };

  return {
    ...record,
    warning_signs_count: warningSignsCount,
    risk_tier: tierLabels[tier],
  };
}

function sortRiskRecords(records) {
  return records
    .map((record) => ({
      record: evaluateRiskRecord(record),
      loginFrequency: getNumericField(record, 'logins_per_week', 'logins_last_7d'),
      daysSinceLastActivity: getDaysSinceLastActivity(record),
    }))
    .sort((left, right) => {
      const leftWarnings = left.record.warning_signs_count ?? -1;
      const rightWarnings = right.record.warning_signs_count ?? -1;
      if (leftWarnings !== rightWarnings) {
        return rightWarnings - leftWarnings;
      }

      const leftLogins = left.loginFrequency ?? Number.POSITIVE_INFINITY;
      const rightLogins = right.loginFrequency ?? Number.POSITIVE_INFINITY;
      if (leftLogins !== rightLogins) {
        return leftLogins - rightLogins;
      }

      const leftInactiveDays = left.daysSinceLastActivity ?? Number.NEGATIVE_INFINITY;
      const rightInactiveDays = right.daysSinceLastActivity ?? Number.NEGATIVE_INFINITY;
      return rightInactiveDays - leftInactiveDays;
    })
    .map(({ record }) => record);
}

app.get('/api/v1/health', (req, res) => {
  return sendResponse(res, 200, true, 'Group 1 EdTech MVP API is healthy', {
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/v1/risk-data', async (req, res, next) => {
  if (Array.isArray(app.locals.riskData)) {
    const records = sortRiskRecords(app.locals.riskData);
    return sendResponse(res, 200, true, 'Synthetic learner risk data retrieved', {
      count: records.length,
      records,
    });
  }

  if (mongoose.connection.readyState !== 1) {
    return sendResponse(res, 503, false, 'Database is not connected');
  }

  try {
    const records = await mongoose.connection.db
      .collection(COLLECTION_NAME)
      .find({})
      .toArray();
    const rankedRecords = sortRiskRecords(records);
    return sendResponse(res, 200, true, 'Synthetic learner risk data retrieved', {
      count: rankedRecords.length,
      records: rankedRecords,
    });
  } catch (error) {
    return next(error);
  }
});

// Centralized error handler
app.use((err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  return sendResponse(
    res,
    statusCode,
    false,
    err.message || 'Internal Server Error'
  );
});

module.exports = app;