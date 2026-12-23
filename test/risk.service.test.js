const assert = require('node:assert/strict');
const test = require('node:test');
const LearnerActivity = require('../models/LearnerActivity');
const User = require('../models/User');
const { refreshScheduleWat } = require('../config/scheduler');
const defaultRiskPolicy = require('../config/risk');
const {
  applyExamWindowBump,
  canProcessRisk,
  evaluateEngagementStatus,
  evaluateRiskTier,
  RISK_POLICY_STATUS,
  countWarningSigns,
  evaluateBaseRiskTier,
  getWarningSignReasons,
  getTelemetryStatus,
  isExamWindowBumpActive,
  isNewlyFlaggedWithin24Hours,
} = require('../services/risk.service');

const adult = { isUnder18: false };

test('counts the three warning signs and applies the Watch login-completion band', () => {
  const signals = {
    loginFrequency: 2,
    forumActivityCount: 0,
    completionRate: 14.9,
  };
  assert.equal(countWarningSigns(signals), 3);
  assert.deepEqual(getWarningSignReasons(signals), [
    'logins_per_week <= 2',
    'zero_forum_posts',
    'completion_pct < 15',
  ]);
  assert.equal(evaluateBaseRiskTier({
    loginFrequency: 4,
    forumActivityCount: 2,
    completionRate: 29,
  }), 'watch');
  assert.equal(evaluateBaseRiskTier({
    loginFrequency: 3,
    forumActivityCount: 2,
    completionRate: 30,
  }), 'unknown');
  assert.equal(evaluateBaseRiskTier({
    loginFrequency: 5,
    forumActivityCount: 2,
    completionRate: 80,
    pacingOnTrack: true,
  }), 'healthy');
});

test('does not classify incomplete or invalid signals as healthy', () => {
  assert.equal(countWarningSigns({
    loginFrequency: 2,
    forumActivityCount: 0,
    completionRate: null,
  }), null);
  assert.equal(evaluateBaseRiskTier({
    loginFrequency: 2,
    forumActivityCount: 0,
    completionRate: 101,
  }), 'unknown');
});

test('keeps telemetry refresh status separate from the outreach SLA', () => {
  const now = new Date('2026-12-21T12:00:00+01:00');
  const exactSlaAgo = new Date(now.getTime() - (72 * 60 * 60 * 1000));

  assert.equal(defaultRiskPolicy.telemetryPendingRefreshHours, 72);
  assert.equal(defaultRiskPolicy.outreachSlaHours, 72);
  assert.equal(refreshScheduleWat, '07:00');
  assert.equal(getTelemetryStatus({
    days_enrolled: 6,
    last_batch_sync_wat: now,
  }, now), 'INSUFFICIENT_DATA');
  assert.equal(getTelemetryStatus({
    days_enrolled: 7,
    last_batch_sync_wat: exactSlaAgo,
  }, now), 'FRESH');
  assert.equal(getTelemetryStatus({
    days_enrolled: 7,
    last_batch_sync_wat: new Date(exactSlaAgo.getTime() - 1),
  }, now), 'PENDING_REFRESH');
  assert.equal(getTelemetryStatus({
    days_enrolled: 7,
    sync_age_days_as_of_2026_12_18: 3,
    simulation_as_of_date: '12/18/2026',
  }, now), 'PENDING_REFRESH');
  assert.equal(getTelemetryStatus({
    days_enrolled: 7,
  }, now), 'PENDING_REFRESH');
});

test('marks a tier newly flagged only within the configured 24-hour window', () => {
  const now = new Date('2026-12-21T12:00:00+01:00');
  const exactly24HoursAgo = new Date(now.getTime() - (24 * 60 * 60 * 1000));

  assert.equal(isNewlyFlaggedWithin24Hours(exactly24HoursAgo, now), true);
  assert.equal(isNewlyFlaggedWithin24Hours(
    new Date(exactly24HoursAgo.getTime() - 1),
    now
  ), false);
  assert.equal(isNewlyFlaggedWithin24Hours(new Date(now.getTime() + 1), now), false);
});

test('keeps the Dec 22 exam-window bump disabled by default and toggleable', () => {
  const enabledPolicy = {
    ...defaultRiskPolicy,
    examWindowBumpProvisional: true,
  };
  const disabledPolicy = {
    ...defaultRiskPolicy,
    examWindowBumpProvisional: false,
  };

  assert.equal(isExamWindowBumpActive(
    new Date('2026-12-22T12:00:00+01:00'),
    disabledPolicy
  ), false);
  assert.equal(isExamWindowBumpActive(
    new Date('2026-12-21T23:59:59+01:00'),
    enabledPolicy
  ), false);
  assert.equal(isExamWindowBumpActive(
    new Date('2026-12-22T00:00:00+01:00'),
    enabledPolicy
  ), true);
  assert.equal(isExamWindowBumpActive(
    new Date('2026-12-23T00:00:00+01:00'),
    enabledPolicy
  ), false);
  assert.equal(applyExamWindowBump('healthy'), 'watch');
  assert.equal(applyExamWindowBump('watch'), 'critical');
  assert.equal(applyExamWindowBump('critical'), 'critical');
});

test('returns unknown when engagement signals are missing or invalid', () => {
  assert.equal(evaluateRiskTier(), 'unknown');
  assert.equal(evaluateRiskTier(null, adult), 'unknown');
  assert.equal(evaluateRiskTier({ completionRate: 80 }, adult), 'unknown');
  assert.equal(evaluateEngagementStatus({
    completionRate: '80',
    loginFrequency: 5,
    forumActivityCount: 2,
    isExamSeason: false,
  }, adult), 'unknown');
});

test('applies the provisional critical and watch rules', () => {
  assert.equal(RISK_POLICY_STATUS, 'provisional');
  assert.equal(evaluateRiskTier({
    completionRate: 60,
    loginFrequency: 2,
    forumActivityCount: 0,
    isExamSeason: false,
  }, adult), 'critical');
  assert.equal(evaluateRiskTier({
    completionRate: 60,
    loginFrequency: 5,
    forumActivityCount: 0,
    isExamSeason: false,
  }, adult), 'watch');
  assert.equal(evaluateRiskTier({
    completionRate: 29,
    loginFrequency: 3,
    forumActivityCount: 2,
    isExamSeason: false,
  }, adult), 'watch');
});

test('keeps exam tier bumps disabled until the provisional policy is enabled', () => {
  const healthyDuringExam = {
    completionRate: 80,
    loginFrequency: 5,
    forumActivityCount: 2,
    pacingOnTrack: true,
    isExamSeason: true,
  };
  const watchDuringExam = {
    completionRate: 60,
    loginFrequency: 5,
    forumActivityCount: 0,
    isExamSeason: true,
  };
  const enabledPolicy = {
    ...defaultRiskPolicy,
    examWindowBumpProvisional: true,
  };

  assert.equal(evaluateRiskTier(healthyDuringExam, adult), 'healthy');
  assert.equal(evaluateRiskTier(watchDuringExam, adult), 'watch');
  assert.equal(evaluateRiskTier(healthyDuringExam, adult, enabledPolicy), 'watch');
  assert.equal(evaluateRiskTier(watchDuringExam, adult, enabledPolicy), 'critical');
  assert.equal(evaluateRiskTier({
    completionRate: 60,
    loginFrequency: 2,
    forumActivityCount: 0,
    isExamSeason: true,
  }, adult, enabledPolicy), 'critical');
});

test('applies configured exam-window thresholds only when provisional exam mode is enabled', () => {
  const policy = {
    ...defaultRiskPolicy,
    examWindowBumpProvisional: true,
    examWindows: [{
      id: 'module-exams',
      startDate: '2026-12-10T00:00:00.000Z',
      endDate: '2026-12-20T23:59:59.999Z',
      courseOrModule: 'module-1',
      tierAdjustment: 2,
      thresholds: {
        critical: { loginFrequencyMax: 5 },
      },
    }],
  };
  const signals = {
    completionRate: 80,
    loginFrequency: 5,
    forumActivityCount: 2,
    courseOrModule: 'module-1',
    assessmentDate: '2026-12-14T12:00:00.000Z',
  };

  assert.equal(evaluateRiskTier(signals, adult, policy), 'critical');
  assert.equal(evaluateRiskTier({
    ...signals,
    courseOrModule: 'module-2',
    pacingOnTrack: true,
    isExamSeason: false,
  }, adult, policy), 'healthy');
});

test('does not inspect or apply configured exam windows while exam mode is disabled', () => {
  const disabledPolicy = {
    ...defaultRiskPolicy,
    examWindows: [{
      id: 'disabled-exam',
      startDate: 'invalid',
      endDate: 'invalid',
    }],
  };

  assert.equal(evaluateRiskTier({
    completionRate: 80,
    loginFrequency: 5,
    forumActivityCount: 2,
    pacingOnTrack: true,
    isExamSeason: true,
  }, adult, disabledPolicy), 'healthy');
});

test('keeps the existing engagement status mapping for callers', () => {
  assert.equal(evaluateEngagementStatus({
    completionRate: 80,
    loginFrequency: 5,
    forumActivityCount: 2,
    pacingOnTrack: true,
    isExamSeason: false,
  }, adult), 'active');
  assert.equal(evaluateEngagementStatus({
    completionRate: 60,
    loginFrequency: 5,
    forumActivityCount: 0,
    isExamSeason: false,
  }, adult), 'at-risk');
});

test('does not score minors without current, verified guardian scoring consent', () => {
  const signals = {
    completionRate: 80,
    loginFrequency: 5,
    forumActivityCount: 2,
    pacingOnTrack: true,
    isExamSeason: false,
  };
  const consentedMinor = {
    isUnder18: true,
    guardianConsentVerified: true,
    guardianConsentVerifiedAt: new Date(),
    guardianConsentTextVersion: 'v1',
    guardianRiskScoringConsent: true,
  };

  assert.equal(canProcessRisk({ isUnder18: null }), false);
  assert.equal(evaluateRiskTier(signals, { isUnder18: true }), 'unknown');
  assert.equal(evaluateRiskTier(signals, consentedMinor), 'healthy');
  assert.equal(evaluateRiskTier(signals, {
    ...consentedMinor,
    guardianConsentWithdrawnAt: new Date(),
  }), 'unknown');
  assert.equal(evaluateRiskTier(signals, {
    ...consentedMinor,
    guardianRiskScoringConsent: false,
  }), 'unknown');
  assert.equal(evaluateRiskTier(signals, {
    ...consentedMinor,
    guardianConsentVerifiedAt: new Date(Date.now() + 60_000),
  }), 'unknown');
});

test('new activity records preserve unknown signals and status', () => {
  const activity = new LearnerActivity({
    learnerId: 'pseudonymous-learner-1',
    courseOrModule: 'module-1',
  });

  assert.equal(activity.engagementStatus, 'unknown');
  assert.equal(activity.riskTier, 'unknown');
  assert.equal(activity.riskTierChangedAt, null);
  assert.equal(activity.isUnder18, null);
  assert.equal(activity.daysEnrolled, undefined);
  assert.equal(activity.lastTelemetrySyncAt, undefined);
  assert.equal(activity.telemetryStatus, 'INSUFFICIENT_DATA');
  assert.equal(activity.outreachSlaHours, 72);
  assert.equal(activity.mentorWeeklyCap, 20);
  assert.equal(activity.examWindowBumpProvisional, false);
  assert.equal(activity.loginFrequency, undefined);
  assert.equal(activity.completionRate, undefined);
  assert.equal(activity.forumActivityCount, undefined);
  assert.equal(activity.isExamSeason, undefined);
  assert.equal(activity.lastActiveAt, undefined);
});

test('verified guardian consent requires a timestamp and notice version', async () => {
  const learner = new User({
    fullName: 'Test Learner',
    email: 'consent@example.test',
    passwordHash: 'test-hash',
    isUnder18: true,
    guardianConsentVerified: true,
    guardianRiskScoringConsent: true,
  });

  await assert.rejects(learner.validate(), (validationError) => {
    assert.ok(validationError.errors.guardianConsentVerifiedAt);
    assert.ok(validationError.errors.guardianConsentTextVersion);
    return true;
  });
});

test('new learner accounts receive pseudonymous IDs and default to no consent', () => {
  const learner = new User({
    fullName: 'Test Learner',
    email: 'learner@example.test',
    passwordHash: 'test-hash',
  });
  const mentor = new User({
    fullName: 'Test Mentor',
    email: 'mentor@example.test',
    passwordHash: 'test-hash',
    role: 'mentor',
  });
  const manager = new User({
    fullName: 'Test Programme Manager',
    email: 'manager@example.test',
    passwordHash: 'test-hash',
    role: 'manager',
  });

  assert.match(learner.learnerId, /^[0-9a-f-]{36}$/i);
  assert.equal(learner.isUnder18, null);
  assert.equal(learner.guardianConsentVerified, false);
  assert.equal(learner.guardianRiskScoringConsent, false);
  assert.equal(mentor.learnerId, undefined);
  assert.equal(manager.role, 'manager');
  assert.equal(manager.learnerId, undefined);
});
