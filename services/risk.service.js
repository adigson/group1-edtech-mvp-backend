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
  return 'healthy';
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
  const examWindow = findExamWindow(signals, policy, assessmentDate.getTime());
  const examSeason = isExamSeason === true || Boolean(examWindow);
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
  canProcessRisk,
  countWarningSigns,
  evaluateBaseRiskTier,
  evaluateEngagementStatus,
  evaluateRiskTier,
};