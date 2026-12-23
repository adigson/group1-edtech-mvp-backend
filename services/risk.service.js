const defaultRiskPolicy = require('../config/risk');
const RISK_POLICY_STATUS = defaultRiskPolicy.status;

function hasVerifiedGuardianScoringConsent(privacy = {}) {
  const verifiedAt =
    privacy.guardianConsentVerifiedAt == null
      ? Number.NaN
      : new Date(privacy.guardianConsentVerifiedAt).getTime();

  return (
    privacy.guardianConsentVerified === true &&
    privacy.guardianRiskScoringConsent === true &&
    privacy.guardianConsentWithdrawnAt == null &&
    Number.isFinite(verifiedAt) &&
    verifiedAt <= Date.now() &&
    typeof privacy.guardianConsentTextVersion === 'string' &&
    privacy.guardianConsentTextVersion.trim() !== ''
  );
}

function canProcessRisk(privacy = {}) {
  if (privacy.isUnder18 === false) {
    return true;
  }

  return privacy.isUnder18 === true && hasVerifiedGuardianScoringConsent(privacy);
}

function countWarningSigns(signals, thresholds = defaultRiskPolicy.thresholds) {
  if (!signals || typeof signals !== 'object') {
    return null;
  }

  const { completionRate, loginFrequency, forumActivityCount } = signals;
  if (
    !Number.isFinite(completionRate) ||
    completionRate < 0 ||
    completionRate > 100 ||
    !Number.isInteger(loginFrequency) ||
    loginFrequency < 0 ||
    !Number.isInteger(forumActivityCount) ||
    forumActivityCount < 0
  ) {
    return null;
  }

  return [
    loginFrequency <= thresholds.critical.loginFrequencyMax,
    forumActivityCount === thresholds.critical.forumActivityCount,
    completionRate < thresholds.critical.completionRateBelow,
  ].filter(Boolean).length;
}

function getWarningSignReasons(signals, thresholds = defaultRiskPolicy.thresholds) {
  if (countWarningSigns(signals, thresholds) == null) {
    return [];
  }

  const reasons = [];
  if (signals.loginFrequency <= thresholds.critical.loginFrequencyMax) {
    reasons.push('logins_per_week <= 2');
  }
  if (signals.forumActivityCount === thresholds.critical.forumActivityCount) {
    reasons.push('zero_forum_posts');
  }
  if (signals.completionRate < thresholds.critical.completionRateBelow) {
    reasons.push('completion_pct < 15');
  }
  return reasons;
}

function evaluateBaseRiskTier(signals, thresholds = defaultRiskPolicy.thresholds) {
  const warningSignsCount = countWarningSigns(signals, thresholds);
  if (warningSignsCount == null) {
    return 'unknown';
  }

  if (warningSignsCount >= 2) {
    return 'critical';
  }
  if (
    warningSignsCount === 1 ||
    (
      signals.loginFrequency >= thresholds.watch.loginFrequencyMin &&
      signals.loginFrequency <= thresholds.watch.loginFrequencyMax &&
      signals.completionRate < thresholds.watch.completionRateBelow
    )
  ) {
    return 'watch';
  }
  return signals.pacingOnTrack === true ? 'healthy' : 'unknown';
}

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

function getTelemetryStatus(record, now = new Date(), policy = defaultRiskPolicy) {
  const asOf = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(asOf.getTime())) {
    throw new TypeError('Telemetry assessment time must be a valid date');
  }

  const insufficientFlag = record.insufficient_data_flag ?? record.insufficientData;
  if (
    insufficientFlag === true ||
    (typeof insufficientFlag === 'string' && /^yes\b/i.test(insufficientFlag.trim()))
  ) {
    return 'INSUFFICIENT_DATA';
  }

  let historyDays = getNumericField(record, 'days_enrolled', 'daysEnrolled');
  if (historyDays == null) {
    const enrolledAt = record.enrollment_date ?? record.enrolledAt;
    const enrollmentTime = enrolledAt == null ? Number.NaN : new Date(enrolledAt).getTime();
    if (Number.isFinite(enrollmentTime)) {
      historyDays = (asOf.getTime() - enrollmentTime) / (24 * 60 * 60 * 1000);
    }
  }
  if (historyDays == null || historyDays < policy.minimumTelemetryDays) {
    return 'INSUFFICIENT_DATA';
  }

  const syncAt = record.last_batch_sync_wat ??
    record.lastTelemetrySyncAt ??
    record.last_telemetry_sync_at ??
    record.last_sync_at;
  let syncAgeHours;
  if (syncAt != null) {
    const syncTime = new Date(syncAt).getTime();
    if (!Number.isFinite(syncTime)) {
      return 'PENDING_REFRESH';
    }
    syncAgeHours = (asOf.getTime() - syncTime) / (60 * 60 * 1000);
  } else {
    const explicitAgeHours = getNumericField(record, 'sync_age_hours', 'telemetrySyncAgeHours');
    const explicitAgeDays = getNumericField(record, 'syncAgeDays');
    const historicalAgeDays = getNumericField(
      record,
      'sync_age_days_as_of_2026_12_18'
    );
    if (explicitAgeHours != null) {
      syncAgeHours = explicitAgeHours;
    } else if (explicitAgeDays != null) {
      syncAgeHours = explicitAgeDays * 24;
    } else if (historicalAgeDays != null && record.simulation_as_of_date != null) {
      const simulationTime = new Date(record.simulation_as_of_date).getTime();
      syncAgeHours = Number.isFinite(simulationTime)
        ? historicalAgeDays * 24 + ((asOf.getTime() - simulationTime) / (60 * 60 * 1000))
        : null;
    } else {
      syncAgeHours = null;
    }
  }

  if (
    syncAgeHours == null ||
    syncAgeHours < 0 ||
    syncAgeHours > policy.telemetryPendingRefreshHours
  ) {
    return 'PENDING_REFRESH';
  }
  return 'FRESH';
}

function isNewlyFlaggedWithin24Hours(changedAt, now = new Date(), policy = defaultRiskPolicy) {
  if (changedAt == null) {
    return false;
  }
  const changeTime = new Date(changedAt).getTime();
  const currentTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (!Number.isFinite(changeTime) || !Number.isFinite(currentTime)) {
    return false;
  }
  const elapsed = currentTime - changeTime;
  return elapsed >= 0 && elapsed <= policy.newlyFlaggedWindowHours * 60 * 60 * 1000;
}

function isExamWindowBumpActive(now = new Date(), policy = defaultRiskPolicy) {
  if (!policy.examWindowBumpProvisional) {
    return false;
  }
  const currentTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const windowStart = new Date(policy.examWindowBumpStart).getTime();
  const windowEnd = new Date(policy.examWindowBumpEnd).getTime();
  return (
    Number.isFinite(currentTime) &&
    Number.isFinite(windowStart) &&
    Number.isFinite(windowEnd) &&
    currentTime >= windowStart &&
    currentTime < windowEnd
  );
}

function applyExamWindowBump(tier) {
  if (tier === 'healthy') {
    return 'watch';
  }
  if (tier === 'watch') {
    return 'critical';
  }
  return tier;
}

function findExamWindow(signals, policy, assessmentDate) {
  const activeWindows = policy.examWindows.filter((window) => {
    const start = new Date(window.startDate).getTime();
    const end = new Date(window.endDate).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) {
      throw new RangeError(`Invalid exam window: ${window.id || 'unnamed'}`);
    }
    return (
      assessmentDate >= start &&
      assessmentDate <= end &&
      (window.courseOrModule == null || window.courseOrModule === signals.courseOrModule)
    );
  });

  if (activeWindows.length > 1) {
    throw new Error('Multiple exam windows match the same risk assessment');
  }
  return activeWindows[0];
}

function evaluateRiskTier(signals, privacy, policy = defaultRiskPolicy) {
  if (!canProcessRisk(privacy) || !signals || typeof signals !== 'object') {
    return 'unknown';
  }

  const { completionRate, loginFrequency, forumActivityCount, isExamSeason } = signals;
  const assessmentDate = signals.assessmentDate == null
    ? new Date()
    : new Date(signals.assessmentDate);
  if (!Number.isFinite(assessmentDate.getTime())) {
    return 'unknown';
  }
  const examBumpEnabled = policy.examWindowBumpProvisional === true;
  const examWindow = examBumpEnabled
    ? findExamWindow(signals, policy, assessmentDate.getTime())
    : undefined;
  const examSeason = examBumpEnabled &&
    (isExamSeason === true || Boolean(examWindow));
  if (
    !Number.isFinite(completionRate) ||
    completionRate < 0 ||
    completionRate > 100 ||
    !Number.isFinite(loginFrequency) ||
    loginFrequency < 0 ||
    !Number.isInteger(forumActivityCount) ||
    forumActivityCount < 0 ||
    (typeof isExamSeason !== 'boolean' && !examWindow)
  ) {
    return 'unknown';
  }

  const thresholds = examWindow && examWindow.thresholds
    ? {
      critical: { ...policy.thresholds.critical, ...examWindow.thresholds.critical },
      watch: { ...policy.thresholds.watch, ...examWindow.thresholds.watch },
    }
    : policy.thresholds;
  const tier = evaluateBaseRiskTier(signals, thresholds);

  if (examSeason) {
    const adjustment = examWindow && examWindow.tierAdjustment != null
      ? examWindow.tierAdjustment
      : policy.examSeasonTierAdjustment;
    if (!Number.isInteger(adjustment) || adjustment < 0 || adjustment > 2) {
      throw new RangeError('Exam season tierAdjustment must be an integer from 0 to 2');
    }
    const tiers = ['healthy', 'watch', 'critical'];
    return tiers[Math.min(tiers.indexOf(tier) + adjustment, tiers.length - 1)];
  }

  return tier;
}

function evaluateEngagementStatus(signals, privacy, policy = defaultRiskPolicy) {
  const tier = evaluateRiskTier(signals, privacy, policy);
  if (tier === 'critical' || tier === 'watch') {
    return 'at-risk';
  }
  if (tier === 'healthy') {
    return 'active';
  }
  return 'unknown';
}

module.exports = {
  RISK_POLICY_STATUS,
  applyExamWindowBump,
  canProcessRisk,
  countWarningSigns,
  evaluateBaseRiskTier,
  evaluateEngagementStatus,
  evaluateRiskTier,
  getWarningSignReasons,
  getTelemetryStatus,
  isExamWindowBumpActive,
  isNewlyFlaggedWithin24Hours,
};