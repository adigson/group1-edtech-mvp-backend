const assert = require('node:assert/strict');
const test = require('node:test');
const LearnerActivity = require('../models/LearnerActivity');
const { evaluateEngagementStatus } = require('../services/risk.service');

test('returns unknown when engagement signals are missing or invalid', () => {
  assert.equal(evaluateEngagementStatus(), 'unknown');
  assert.equal(evaluateEngagementStatus(null), 'unknown');
  assert.equal(evaluateEngagementStatus({ completionRate: 80 }), 'unknown');
  assert.equal(evaluateEngagementStatus({
    completionRate: '80',
    loginFrequency: 5,
    forumActivityCount: 2,
  }), 'unknown');
});

test('flags low completion as at risk instead of dropped', () => {
  assert.equal(evaluateEngagementStatus({
    completionRate: 0,
    loginFrequency: 0,
    forumActivityCount: 0,
  }), 'at-risk');
});

test('flags low login and no forum activity as at risk', () => {
  assert.equal(evaluateEngagementStatus({
    completionRate: 60,
    loginFrequency: 1,
    forumActivityCount: 0,
  }), 'at-risk');
});

test('returns active when all signals are present and no risk rule is met', () => {
  assert.equal(evaluateEngagementStatus({
    completionRate: 80,
    loginFrequency: 5,
    forumActivityCount: 2,
  }), 'active');
});

test('new activity records preserve unknown signals and status', () => {
  const activity = new LearnerActivity({
    learner: '507f1f77bcf86cd799439011',
    courseOrModule: 'module-1',
  });

  assert.equal(activity.engagementStatus, 'unknown');
  assert.equal(activity.loginFrequency, undefined);
  assert.equal(activity.completionRate, undefined);
  assert.equal(activity.forumActivityCount, undefined);
  assert.equal(activity.lastActiveAt, undefined);
});
