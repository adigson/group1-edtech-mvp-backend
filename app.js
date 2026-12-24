// src/app.js
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const mongoose = require('mongoose');
const { sendResponse } = require('./utils/apiResponse');
const { COLLECTION_NAME } = require('./scripts/import-risk-csv');
const riskPolicy = require('./config/risk');
const { refreshScheduleWat } = require('./config/scheduler');
const {
  canProcessRisk,
  countWarningSigns,
  evaluateBaseRiskTier,
  evaluateRiskTier,
  getTelemetryStatus,
  getWarningSignReasons,
  isExamWindowBumpActive,
  isNewlyFlaggedWithin24Hours,
} = require('./services/risk.service');

const app = express();

const allowedOrigins = new Set([
  'https://princessbuilds.github.io',
  'https://learnpulses.vercel.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
]);

app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) {
      return callback(null, true);
    }
    const err = new Error('Origin not allowed by CORS policy');
    err.statusCode = 403;
    err.code = 'CORS_FORBIDDEN';
    return callback(err);
  },
  methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key'],
}));
app.use(express.json());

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

function getRiskSignals(record, { allowProvisionalPacing = false } = {}) {
  const explicitPacingStatus = typeof record.pacing_on_track === 'boolean'
    ? record.pacing_on_track
    : typeof record.pacingOnTrack === 'boolean'
      ? record.pacingOnTrack
      : null;
  const provisionalPacingStatus = String(record.pacing_status_provisional || '')
    .trim()
    .toLowerCase();
  return {
    loginFrequency: getNumericField(
      record,
      'current_logins_last_7d',
      'logins_last_7d',
      'logins_per_week',
      'loginFrequency'
    ),
    forumActivityCount: getNumericField(
      record,
      'current_forum_posts_last_7d',
      'forum_or_peer_posts_7d',
      'forum_posts_last_7d',
      'forum_posts',
      'forumActivityCount'
    ),
    completionRate: getNumericField(
      record,
      'current_completion_pct',
      'completion_pct',
      'completionRate'
    ),
    pacingOnTrack: explicitPacingStatus ??
      (allowProvisionalPacing &&
        ['ahead of benchmark', 'near benchmark'].includes(provisionalPacingStatus)),
  };
}

function getRiskTierLabel(tier) {
  return {
    critical: 'Critical',
    watch: 'Watch',
    healthy: 'Healthy',
    unknown: 'Unknown',
  }[tier] || 'Unknown';
}

function getComputedRiskTier(record, signals, now) {
  if (!canIncludeRiskRecord(record)) {
    return 'Unknown';
  }

  const tier = evaluateRiskTier({
    ...signals,
    isExamSeason: record.isExamSeason === true ||
      isExamWindowBumpActive(now, riskPolicy),
    assessmentDate: record.risk_assessment_at ?? record.assessmentDate ?? now,
    courseOrModule: record.courseOrModule ?? record.course_title,
  }, { isUnder18: false }, riskPolicy);
  return getRiskTierLabel(tier);
}

function getHistoricalRulePreview(record, telemetryStatus) {
  if (telemetryStatus !== 'PENDING_REFRESH') {
    return null;
  }

  const signals = getRiskSignals(record, { allowProvisionalPacing: true });
  const daysEnrolled = getNumericField(record, 'days_enrolled', 'daysEnrolled');
  if (
    signals.completionRate === 100 ||
    daysEnrolled == null ||
    daysEnrolled < riskPolicy.minimumTelemetryDays
  ) {
    return null;
  }

  const warningSignsCount = countWarningSigns(signals);
  if (warningSignsCount == null) {
    return null;
  }

  return {
    label: 'Historical / Demo Preview',
    risk_tier: getRiskTierLabel(evaluateBaseRiskTier(signals)),
    warning_signs_count: warningSignsCount,
    reasons: getWarningSignReasons(signals),
  };
}

function getDateOnly(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null;
}

function canIncludeRiskRecord(record) {
  if (typeof record.isUnder18 === 'boolean') {
    return canProcessRisk(record);
  }

  const syntheticAge = getNumericField(record, 'learner_age_synthetic');
  if (syntheticAge == null) {
    return false;
  }
  if (syntheticAge >= 18) {
    return true;
  }

  return (
    record.guardian_consent_required_synthetic === 'Yes' &&
    record.guardian_consent_status_synthetic === 'Granted' &&
    record.consent_rule_test_status_synthetic === 'PASS: Consent conditions met'
  );
}

const CURRENT_RISK_TIERS = new Set([
  'Critical',
  'Watch',
  'Healthy',
  'Unknown',
  'Not Applicable - Completed',
]);

function getBooleanField(record, fieldName) {
  const value = record[fieldName];
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value !== 'string') {
    return false;
  }
  return ['yes', 'true', '1'].includes(value.trim().toLowerCase());
}

function getCurrentTelemetryStatus(record, assessmentStatus, now) {
  const status = assessmentStatus.toLowerCase();
  if (status.includes('completed')) {
    return null;
  }
  const daysEnrolled = getNumericField(record, 'days_enrolled', 'daysEnrolled');
  if (daysEnrolled != null && daysEnrolled < riskPolicy.minimumTelemetryDays) {
    return 'INSUFFICIENT_DATA';
  }
  if (status.includes('insufficient data')) {
    return 'INSUFFICIENT_DATA';
  }
  if (status.includes('pending refresh')) {
    return 'PENDING_REFRESH';
  }
  const explicitStatus = record.telemetry_status;
  if (explicitStatus === 'PENDING_REFRESH' || explicitStatus === 'INSUFFICIENT_DATA') {
    return explicitStatus;
  }
  const hasTelemetryEvidence = [
    'days_enrolled',
    'daysEnrolled',
    'last_batch_sync_wat',
    'lastTelemetrySyncAt',
    'last_telemetry_sync_at',
    'last_sync_at',
    'sync_age_hours',
    'telemetrySyncAgeHours',
    'syncAgeDays',
    'sync_age_days_as_of_2026_12_18',
  ].some((fieldName) => record[fieldName] != null);
  if (hasTelemetryEvidence) {
    const derivedStatus = getTelemetryStatus(record, now, riskPolicy);
    if (derivedStatus !== 'FRESH') {
      return derivedStatus;
    }
  }
  if (explicitStatus === 'FRESH') {
    return 'FRESH';
  }
  if (status.includes('fresh')) {
    return 'FRESH';
  }
  return null;
}

function getConsentStatus(record) {
  const consentValue = String(
    record.consent_status ?? record.learner_data_consent_status_synthetic ?? ''
  ).trim().toUpperCase();
  const outreachStatus = String(record.consent_outreach_status || '').toLowerCase();
  if (consentValue === 'BLOCK' || consentValue === 'WITHDRAWN' ||
    consentValue === 'BLOCKED') {
    return 'BLOCK';
  }
  if (consentValue === 'HOLD' || consentValue === 'PENDING') {
    return 'HOLD';
  }
  if (consentValue === 'ACTIVE' || consentValue === 'GRANTED' ||
    consentValue === 'PERMITTED') {
    return getBooleanField(record, 'consent_restriction_flag') ||
      outreachStatus.includes('blocked')
      ? 'HOLD'
      : 'ACTIVE';
  }
  return outreachStatus.includes('permitted') &&
    !getBooleanField(record, 'consent_restriction_flag')
    ? 'ACTIVE'
    : 'HOLD';
}

function getCurrentReasons(record, isFresh) {
  if (!isFresh) {
    return [];
  }
  const value = record.current_risk_reasons ?? record.current_reasons ?? record.reasons;
  if (Array.isArray(value)) {
    const reasons = value.map(String).map((reason) => reason.trim()).filter(Boolean);
    return reasons.length > 0 ? reasons : getWarningSignReasons(getRiskSignals(record));
  }
  if (typeof value !== 'string' || value.trim() === '') {
    return getWarningSignReasons(getRiskSignals(record));
  }

  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      const reasons = parsed.map(String).map((reason) => reason.trim()).filter(Boolean);
      return reasons.length > 0 ? reasons : getWarningSignReasons(getRiskSignals(record));
    }
  } catch {
    return value.split(/[;|]/).map((reason) => reason.trim()).filter(Boolean);
  }
  return [];
}

function getRecommendedAction(record) {
  if (record.current_risk_tier === 'Not Applicable - Completed') {
    return 'No active monitoring; learner completed the course';
  }
  if (record.consent_restriction_flag) {
    return 'Confirm consent status; suppress outreach and nudges';
  }
  if (record.telemetry_status === 'INSUFFICIENT_DATA') {
    return 'Wait for at least seven days of telemetry before classifying';
  }
  if (record.telemetry_status === 'PENDING_REFRESH') {
    return 'Await the 07:00 WAT telemetry refresh; do not contact or nudge from stale data';
  }
  if (record.current_risk_tier === 'Critical' && record.outreach_eligible) {
    return 'Prioritise supportive mentor outreach within 72 hours';
  }
  if (record.current_risk_tier === 'Watch' && record.current_automated_nudge_eligible) {
    return 'Automated nudge only; no mentor call required';
  }
  if (record.current_risk_tier === 'Unknown') {
    return 'Wait for an authoritative current assessment';
  }
  return 'Continue normal learning support';
}

function evaluateRiskRecord(record, now = new Date()) {
  const hasAssessmentStatus = typeof record.current_assessment_status === 'string' &&
    record.current_assessment_status.trim()
    ? true
    : false;
  const sourceAssessmentStatus = hasAssessmentStatus
    ? record.current_assessment_status.trim()
    : 'Unknown - No authoritative current assessment';
  const rawTier = record.current_risk_tier;
  const completed = rawTier === 'Not Applicable - Completed' ||
    sourceAssessmentStatus.toLowerCase().includes('completed') ||
    getNumericField(record, 'current_completion_pct', 'completion_pct', 'completionRate') === 100;
  const currentTelemetryStatus = completed
    ? null
    : getCurrentTelemetryStatus(record, sourceAssessmentStatus, now) ??
      getTelemetryStatus(record, now, riskPolicy);
  const assessmentStatus = completed
    ? hasAssessmentStatus ? sourceAssessmentStatus : 'Completed'
    : currentTelemetryStatus === 'PENDING_REFRESH'
      ? 'Unknown - Pending Refresh (sync stale >72h)'
      : currentTelemetryStatus === 'INSUFFICIENT_DATA'
        ? 'Unknown - Insufficient Data (<7 days)'
        : hasAssessmentStatus
          ? sourceAssessmentStatus
          : 'Fresh';
  const hasAuthoritativeCurrentTier =
    hasAssessmentStatus && typeof rawTier === 'string';
  const currentRiskTier = completed
    ? 'Not Applicable - Completed'
    : currentTelemetryStatus !== 'FRESH'
      ? 'Unknown'
      : hasAuthoritativeCurrentTier
        ? CURRENT_RISK_TIERS.has(rawTier) ? rawTier : 'Unknown'
        : getComputedRiskTier(record, getRiskSignals(record), now);
  const consentStatus = getConsentStatus(record);
  const consentRestrictionFlag = getBooleanField(record, 'consent_restriction_flag') ||
    consentStatus !== 'ACTIVE';
  const hasCurrentStatusFields =
    typeof record.current_assessment_status === 'string' &&
    typeof record.current_risk_tier === 'string' &&
    Object.prototype.hasOwnProperty.call(record, 'current_risk_queue_eligible') &&
    Object.prototype.hasOwnProperty.call(record, 'current_automated_nudge_eligible');
  const telemetryAllowsAction =
    !['PENDING_REFRESH', 'INSUFFICIENT_DATA'].includes(currentTelemetryStatus) &&
    currentRiskTier !== 'Not Applicable - Completed';
  const currentQueueEligible = hasCurrentStatusFields &&
    getBooleanField(record, 'current_risk_queue_eligible') &&
    currentRiskTier === 'Critical' &&
    !consentRestrictionFlag &&
    telemetryAllowsAction;
  const currentNudgeEligible = hasCurrentStatusFields &&
    getBooleanField(record, 'current_automated_nudge_eligible') &&
    currentRiskTier === 'Watch' &&
    !consentRestrictionFlag &&
    telemetryAllowsAction;
  const isFresh = currentTelemetryStatus === 'FRESH' ||
    currentQueueEligible ||
    currentNudgeEligible;
  const tierChangedAt =
    record.risk_tier_changed_at ?? record.riskTierChangedAt ?? record.newly_flagged_at;
  const explicitWarningSignsCount = getNumericField(
    record,
    'current_warning_signs_count',
    'warning_signs_count'
  );
  const warningSignsCount = isFresh
    ? explicitWarningSignsCount ?? countWarningSigns(getRiskSignals(record))
    : null;
  const historicalRulePreview = getHistoricalRulePreview(record, currentTelemetryStatus);
  const evaluatedRecord = {
    id: record.learner_id || record.id || null,
    learner_id: record.learner_id || record.id || null,
    track: record.track || null,
    assigned_mentor_id: record.assigned_mentor_id || null,
    current_assessment_status: assessmentStatus,
    current_risk_tier: currentRiskTier,
    current_risk_queue_eligible: currentQueueEligible,
    historical_risk_tier_v4: record.historical_risk_tier_v4 || null,
    historical_queue_status_v4: record.historical_queue_status_v4 || null,
    historical_nudge_eligibility_v4: record.historical_nudge_eligibility_v4 || null,
    warning_signs_count: warningSignsCount,
    reasons: getCurrentReasons(record, isFresh),
    historical_signals: {
      logins_last_7d: getNumericField(record, 'logins_last_7d'),
      forum_posts_last_7d: getNumericField(record, 'forum_or_peer_posts_7d'),
      completion_pct: getNumericField(record, 'completion_pct'),
      days_since_last_login: getNumericField(record, 'days_since_last_login'),
      last_activity: record.last_active_date || null,
    },
    historical_rule_preview: historicalRulePreview,
    days_enrolled: getNumericField(record, 'days_enrolled'),
    last_sync_date: getDateOnly(
      record.last_batch_sync_wat || record.last_sync_date_synthetic_check
    ),
    telemetry_status: currentTelemetryStatus,
    consent_status: consentStatus,
    consent_restriction_flag: consentRestrictionFlag,
    consent_outreach_status: record.consent_outreach_status || null,
    outreach_eligible: currentQueueEligible,
    current_automated_nudge_eligible: currentNudgeEligible,
    current_queue_exclusion_reason: record.current_queue_exclusion_reason || null,
    current_nudge_exclusion_reason: record.current_nudge_exclusion_reason || null,
    outreach_sla_hours: riskPolicy.outreachSlaHours,
    newly_flagged_24h: isFresh &&
      ['Critical', 'Watch'].includes(currentRiskTier) &&
      (getBooleanField(record, 'newly_flagged_24h') ||
        isNewlyFlaggedWithin24Hours(tierChangedAt, now, riskPolicy)),
    exam_window_bump_provisional: isFresh && isExamWindowBumpActive(now, riskPolicy),
    refresh_schedule_wat: refreshScheduleWat,
    mentor_weekly_cap: riskPolicy.mentorWeeklyCap,
  };

  const previewSignals = evaluatedRecord.historical_rule_preview || {};
  const previewReasons = Array.isArray(previewSignals.reasons) ? previewSignals.reasons : [];
  evaluatedRecord.display_risk_tier =
    previewSignals.risk_tier || evaluatedRecord.current_risk_tier || 'Unknown';
  evaluatedRecord.display_reasons =
    evaluatedRecord.reasons.length > 0 ? evaluatedRecord.reasons : previewReasons;
  evaluatedRecord.logins_last_7d =
    evaluatedRecord.historical_signals.logins_last_7d ?? 0;
  evaluatedRecord.completion_pct =
    evaluatedRecord.historical_signals.completion_pct ?? 0;
  evaluatedRecord.days_since_last_login =
    evaluatedRecord.historical_signals.days_since_last_login ?? null;
  evaluatedRecord.last_activity =
    evaluatedRecord.historical_signals.last_activity || evaluatedRecord.last_sync_date || null;
  evaluatedRecord.risk_tier = evaluatedRecord.current_risk_tier;
  evaluatedRecord.recommended_action = getRecommendedAction(evaluatedRecord);
  return evaluatedRecord;
}

function sortRiskRecords(records) {
  return records
    .map((record) => {
      const evaluatedRecord = evaluateRiskRecord(record);
      const mayRankCurrentActivity = evaluatedRecord.telemetry_status === 'FRESH';
      return {
        record: evaluatedRecord,
        warningSignsCount: evaluatedRecord.warning_signs_count,
        loginFrequency: mayRankCurrentActivity
          ? getNumericField(record, 'current_logins_last_7d', 'logins_last_7d')
          : null,
        daysSinceLastActivity: mayRankCurrentActivity
          ? getNumericField(record, 'current_days_since_last_activity', 'days_since_last_login')
          : null,
      };
    })
    .sort((left, right) => {
      const leftWarnings = left.warningSignsCount ?? -1;
      const rightWarnings = right.warningSignsCount ?? -1;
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

function getConsentFilteredRiskRecords(records) {
  const consentedRecords = records.filter(canIncludeRiskRecord);
  return {
    records: sortRiskRecords(consentedRecords),
    consentExcludedCount: records.length - consentedRecords.length,
  };
}

function getRiskSummary(sourceRecords, learners, consentExcludedCount, now = new Date()) {
  const assessedRecords = sourceRecords.map((record) => evaluateRiskRecord(record, now));
  const historicalBreakdown = { Critical: 0, Watch: 0, Healthy: 0 };
  for (const record of sourceRecords) {
    if (Object.prototype.hasOwnProperty.call(
      historicalBreakdown,
      record.historical_risk_tier_v4
    )) {
      historicalBreakdown[record.historical_risk_tier_v4] += 1;
    }
  }

  const sourceStaleCount = sourceRecords.filter((record, index) => {
    const syncTime = new Date(
      record.last_batch_sync_wat || record.last_sync_date_synthetic_check || Number.NaN
    ).getTime();
    return Number.isFinite(syncTime)
      ? now.getTime() - syncTime > riskPolicy.telemetryPendingRefreshHours * 60 * 60 * 1000
      : assessedRecords[index].telemetry_status === 'PENDING_REFRESH';
  }).length;

  return {
    total_records: sourceRecords.length,
    tracks: new Set(sourceRecords.map((record) => record.track).filter(Boolean)).size,
    source_stale_count: sourceStaleCount,
    completed_excluded_count: assessedRecords.filter(
      (record) => record.current_risk_tier === 'Not Applicable - Completed'
    ).length,
    insufficient_data_excluded_count: assessedRecords.filter(
      (record) => record.telemetry_status === 'INSUFFICIENT_DATA'
    ).length,
    post_exclusion_pending_refresh_count: assessedRecords.filter(
      (record) => record.telemetry_status === 'PENDING_REFRESH'
    ).length,
    current_actionable_queue_count: learners.filter(
      (record) => record.current_risk_queue_eligible
    ).length,
    consent_excluded_count: consentExcludedCount,
    historical_breakdown: historicalBreakdown,
  };
}

function getRiskDataPayload(sourceRecords) {
  const { records, consentExcludedCount } = getConsentFilteredRiskRecords(sourceRecords);
  return {
    version: 'v3_3',
    refresh_schedule_wat: refreshScheduleWat,
    telemetry_pending_refresh_hours: riskPolicy.telemetryPendingRefreshHours,
    outreach_sla_hours: riskPolicy.outreachSlaHours,
    mentor_weekly_cap: riskPolicy.mentorWeeklyCap,
    exam_window_bump_provisional: riskPolicy.examWindowBumpProvisional,
    summary: getRiskSummary(sourceRecords, records, consentExcludedCount),
    learners: records,
  };
}

app.get('/api/v1/health', (req, res) => {
  return sendResponse(res, 200, true, 'LearnPulse API is healthy', {
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/v1/risk-data', async (req, res, next) => {
  if (Array.isArray(app.locals.riskData)) {
    const data = getRiskDataPayload(app.locals.riskData);
    const message = data.summary.consent_excluded_count > 0
      ? 'Risk data retrieved; records without verified age/consent eligibility were excluded'
      : 'Synthetic learner risk data retrieved';
    return sendResponse(res, 200, true, message, data);
  }

  if (mongoose.connection.readyState !== 1) {
    return sendResponse(res, 503, false, 'Database is not connected');
  }

  try {
    const records = await mongoose.connection.db
      .collection(COLLECTION_NAME)
      .find({})
      .toArray();
    const data = getRiskDataPayload(records);
    const message = data.summary.consent_excluded_count > 0
      ? 'Risk data retrieved; records without verified age/consent eligibility were excluded'
      : 'Synthetic learner risk data retrieved';
    return sendResponse(res, 200, true, message, data);
  } catch (error) {
    return next(error);
  }
});

app.patch('/api/v1/learners/:id/reassign', async (req, res, next) => {
  const { id } = req.params;
  const assignedMentorId = typeof req.body?.assigned_mentor_id === 'string'
    ? req.body.assigned_mentor_id.trim()
    : '';

  if (!assignedMentorId) {
    return sendResponse(res, 400, false, 'assigned_mentor_id is required', {
      code: 'VALIDATION_ERROR',
      alert_role: 'alert',
    });
  }

  try {
    let updatedSourceRecord = null;

    if (Array.isArray(app.locals.riskData)) {
      const idx = app.locals.riskData.findIndex(
        (item) => (item.learner_id || item.id) === id
      );
      if (idx !== -1) {
        app.locals.riskData[idx] = {
          ...app.locals.riskData[idx],
          assigned_mentor_id: assignedMentorId,
        };
        updatedSourceRecord = app.locals.riskData[idx];
      }
    }

    if (mongoose.connection.readyState === 1) {
      const result = await mongoose.connection.db
        .collection(COLLECTION_NAME)
        .findOneAndUpdate(
          { $or: [{ learner_id: id }, { id }] },
          { $set: { assigned_mentor_id: assignedMentorId } },
          { returnDocument: 'after' }
        );
      updatedSourceRecord = result?.value || result || updatedSourceRecord;
    } else if (!Array.isArray(app.locals.riskData)) {
      return sendResponse(res, 503, false, 'Database is not connected', {
        code: 'DB_UNAVAILABLE',
        alert_role: 'alert',
      });
    }

    if (!updatedSourceRecord) {
      return sendResponse(res, 404, false, `Learner ${id} not found`, {
        code: 'NOT_FOUND',
        alert_role: 'alert',
      });
    }

    return sendResponse(res, 200, true, `Learner ${id} reassigned to ${assignedMentorId}`, {
      learner: evaluateRiskRecord(updatedSourceRecord),
    });
  } catch (error) {
    return next(error);
  }
});

// Centralized error handler
/*app.use((err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  return sendResponse(
    res,
    statusCode,
    false,
    err.message || 'Internal Server Error'
  );
}); */

app.use((err, req, res, next) => {
  const statusCode = err.statusCode || err.status || 500;
  const isProd = process.env.NODE_ENV === 'production';
  return sendResponse(
    res,
    statusCode,
    false,
    statusCode >= 500 && isProd
      ? 'Internal Server Error'
      : err.message || 'Internal Server Error',
    {
      code: err.code || (statusCode === 403 ? 'CORS_FORBIDDEN' : 'INTERNAL_ERROR'),
      alert_role: 'alert',
    }
  );
});

module.exports = app;