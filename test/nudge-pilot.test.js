const assert = require('node:assert/strict');
const test = require('node:test');
const LearnerEvent = require('../models/LearnerEvent');
const {
  getNudgeQueueDecision,
  MAX_NUDGES_PER_WEEK,
  MIN_NUDGE_GAP_HOURS,
} = require('../services/nudge.service');
const { validatePilotAssignmentPlan } =
  require('../services/pilot-assignment.service');

const now = new Date('2026-12-23T12:00:00.000Z');
const optedInWatchLearner = {
  current_risk_tier: 'Watch',
  telemetry_status: 'FRESH',
  consent_status: 'ACTIVE',
  learner_nudge_opt_in: 'Opted In',
  current_automated_nudge_eligible: true,
};

test('keeps nudge cap and spacing at the product-approved values', () => {
  assert.equal(MAX_NUDGES_PER_WEEK, 2);
  assert.equal(MIN_NUDGE_GAP_HOURS, 72);
});

test('queues only opted-in Watch learners with fresh telemetry and active consent', () => {
  assert.deepEqual(getNudgeQueueDecision(optedInWatchLearner, [], now), {
    eligible: true,
    reason: 'eligible_for_queue',
  });

  assert.equal(getNudgeQueueDecision({
    ...optedInWatchLearner,
    current_risk_tier: 'Critical',
  }, [], now).reason, 'not_watch_tier');
  assert.equal(getNudgeQueueDecision({
    ...optedInWatchLearner,
    telemetry_status: 'PENDING_REFRESH',
  }, [], now).reason, 'telemetry_not_fresh');
  assert.equal(getNudgeQueueDecision({
    ...optedInWatchLearner,
    consent_status: 'HOLD',
  }, [], now).reason, 'consent_restricted');
  assert.equal(getNudgeQueueDecision({
    ...optedInWatchLearner,
    learner_nudge_opt_in: 'Opted Out',
  }, [], now).reason, 'learner_not_opted_in');
});

test('requires separate guardian nudge consent for under-18 learners', () => {
  const minor = { ...optedInWatchLearner, isUnder18: true };

  assert.equal(getNudgeQueueDecision(minor, [], now).reason,
    'guardian_nudge_consent_missing');
  assert.equal(getNudgeQueueDecision({
    ...minor,
    guardianNudgesConsent: true,
  }, [], now).eligible, true);
  assert.equal(getNudgeQueueDecision(optedInWatchLearner, [{
    eventType: 'nudge_opted_out',
    occurredAt: new Date(now.getTime() - 86400000),
  }], now).reason, 'learner_not_opted_in');
});

test('enforces a rolling weekly cap and minimum 72-hour spacing', () => {
  const lastSentAt = new Date(now.getTime() - (72 * 60 * 60 * 1000) + 1);
  const oneRecentSend = [{
    eventType: 'nudge_sent',
    queueId: 'queue-1',
    occurredAt: lastSentAt,
  }];
  assert.equal(getNudgeQueueDecision(optedInWatchLearner, oneRecentSend, now).reason,
    'minimum_nudge_interval_not_met');

  oneRecentSend[0].occurredAt = new Date(now.getTime() - (72 * 60 * 60 * 1000));
  assert.equal(getNudgeQueueDecision(optedInWatchLearner, oneRecentSend, now).eligible, true);

  const twoRecentSends = [
    { eventType: 'nudge_sent', queueId: 'queue-1', occurredAt: new Date(now.getTime() - 4 * 86400000) },
    { eventType: 'nudge_sent', queueId: 'queue-2', occurredAt: new Date(now.getTime() - 3 * 86400000) },
  ];
  assert.equal(getNudgeQueueDecision(optedInWatchLearner, twoRecentSends, now).reason,
    'weekly_nudge_cap_reached');
});

test('blocks duplicate pending queues and returns stop reasons for queued reminders', () => {
  const queue = {
    eventType: 'nudge_queued',
    queueId: 'queue-1',
    occurredAt: new Date(now.getTime() - 60 * 60 * 1000),
  };
  assert.equal(getNudgeQueueDecision(optedInWatchLearner, [queue], now).reason,
    'nudge_already_queued');

  for (const [eventType, reason] of [
    ['learner_login', 'queued_nudge_stopped_after_login'],
    ['nudge_opted_out', 'queued_nudge_stopped_after_opt_out'],
    ['mentor_contacted', 'queued_nudge_stopped_after_mentor_contact'],
  ]) {
    const decision = getNudgeQueueDecision(optedInWatchLearner, [
      queue,
      { eventType, occurredAt: now },
    ], now);
    assert.equal(decision.reason, reason);
    assert.equal(decision.cancelQueueId, 'queue-1');
  }

  const optOutWithoutAnEvent = getNudgeQueueDecision({
    ...optedInWatchLearner,
    learner_nudge_opt_in: false,
  }, [queue], now);
  assert.equal(optOutWithoutAnEvent.reason, 'learner_not_opted_in');
  assert.deepEqual(optOutWithoutAnEvent.cancelQueueIds, ['queue-1']);
});

test('validates event and time inputs rather than silently accepting malformed history', () => {
  assert.throws(() => getNudgeQueueDecision(optedInWatchLearner, {}, now),
    /event history must be an array/);
  assert.throws(() => getNudgeQueueDecision(optedInWatchLearner, [
    { eventType: 'nudge_sent', occurredAt: 'invalid' },
  ], now), /valid date/);
});

test('stores minimal pseudonymous events and validates queue and pilot fields', async () => {
  const event = new LearnerEvent({
    learnerId: 'pseudonymous-learner-1',
    eventType: 'nudge_queued',
  });
  await assert.rejects(event.validate(), (error) => {
    assert.ok(error.errors.queueId);
    return true;
  });

  const validEvent = new LearnerEvent({
    learnerId: 'pseudonymous-learner-1',
    eventType: 'pilot_assignment',
    pilotArm: 'control',
  });
  await validEvent.validate();
  assert.equal(validEvent.queueId, undefined);
});

test('requires an approved and balanced pilot assignment plan without generating assignments', () => {
  const roster = [
    { learnerId: 'coded-1', arm: 'intervention' },
    { learnerId: 'coded-2', arm: 'control' },
  ];
  const protocol = {
    approved: true,
    assignmentMethod: 'DA-approved-stratified-randomization-v1',
    maxArmSizeDifference: 0,
  };

  assert.throws(() => validatePilotAssignmentPlan(roster, {
    ...protocol,
    approved: false,
  }), /approved assignment protocol/);
  assert.deepEqual(validatePilotAssignmentPlan(roster, protocol), {
    totalLearners: 2,
    counts: { intervention: 1, control: 1 },
    armSizeDifference: 0,
    assignmentMethod: 'DA-approved-stratified-randomization-v1',
  });
  assert.throws(() => validatePilotAssignmentPlan([
    ...roster,
    { learnerId: ' coded-1 ', arm: 'control' },
  ], protocol), /Duplicate pilot learnerId/);
  assert.throws(() => validatePilotAssignmentPlan([
    { learnerId: 'coded-1', arm: 'intervention' },
  ], protocol), /size-balance tolerance/);
});
