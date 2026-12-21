const assert = require('node:assert/strict');
const test = require('node:test');
const LearnerActivity = require('../models/LearnerActivity');
const User = require('../models/User');
const defaultRiskPolicy = require('../config/risk');
const {
  canProcessRisk,
  evaluateEngagementStatus,
  evaluateRiskTier,
  RISK_POLICY_STATUS,
  countWarningSigns,
  evaluateBaseRiskTier,
} = require('../services/risk.service');

const adult = { isUnder18: false };

test('counts the three warning signs and applies the Watch login-completion band', () => {
  assert.equal(countWarningSigns({
    loginFrequency: 2,
    forumActivityCount: 0,
    completionRate: 14.9,
  }), 3);
  assert.equal(evaluateBaseRiskTier({
    loginFrequency: 4,
    forumActivityCount: 2,
    completionRate: 29,
  }), 'watch');
  assert.equal(evaluateBaseRiskTier({
    loginFrequency: 3,
    forumActivityCount: 2,
    completionRate: 30,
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

test('moves healthy and watch learners up one tier during exam season', () => {
  assert.equal(evaluateRiskTier({
    completionRate: 80,
    loginFrequency: 5,
    forumActivityCount: 2,
    isExamSeason: true,
  }, adult), 'watch');
  assert.equal(evaluateRiskTier({
    completionRate: 60,
    loginFrequency: 5,
    forumActivityCount: 0,
    isExamSeason: true,
  }, adult), 'critical');
  assert.equal(evaluateRiskTier({
    completionRate: 60,
    loginFrequency: 2,
    forumActivityCount: 0,
    isExamSeason: true,
  }, adult), 'critical');
});

test('applies configured exam-window thresholds only for matching windows', () => {
  const policy = {
    ...defaultRiskPolicy,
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
    isExamSeason: false,
  }, adult, policy), 'healthy');
});

test('keeps the existing engagement status mapping for callers', () => {
  assert.equal(evaluateEngagementStatus({
    completionRate: 80,
    loginFrequency: 5,
    forumActivityCount: 2,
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
  assert.equal(activity.isUnder18, null);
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
