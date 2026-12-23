const MAX_NUDGES_PER_WEEK = 2;
const MIN_NUDGE_GAP_HOURS = 72;
const WEEK_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_NUDGE_GAP_MS = MIN_NUDGE_GAP_HOURS * 60 * 60 * 1000;

const SUPPORTED_EVENT_TYPES = new Set([
  'learner_login',
  'mentor_contacted',
  'mentor_contact_undone',
  'nudge_opted_in',
  'nudge_opted_out',
  'nudge_queued',
  'nudge_sent',
  'nudge_cancelled',
  'risk_tier_changed',
  'learner_returned_to_activity',
  'dropout_confirmed',
  'pilot_assignment',
]);

function parseDate(value, label) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new TypeError(`${label} must be a valid date`);
  }
  return date;
}

function isExplicitlyTrue(value) {
  if (value === true) {
    return true;
  }
  return typeof value === 'string' &&
    ['yes', 'true', '1', 'opted in'].includes(value.trim().toLowerCase());
}

function isRestricted(learner) {
  const value = learner.consent_restriction_flag ?? learner.consentRestrictionFlag;
  if (value === true || (typeof value === 'string' &&
    ['yes', 'true', '1'].includes(value.trim().toLowerCase()))) {
    return true;
  }
  const status = String(learner.consent_status ?? learner.consentStatus ?? '')
    .trim()
    .toUpperCase();
  return status !== 'ACTIVE';
}

function validateEvents(events, now) {
  const queuedIds = new Set();
  return events.map((event) => {
    if (!event || typeof event !== 'object' ||
      !SUPPORTED_EVENT_TYPES.has(event.eventType)) {
      throw new TypeError('Nudge history contains an unsupported event');
    }

    const occurredAt = parseDate(event.occurredAt, 'Event occurredAt');
    if (occurredAt.getTime() > now.getTime() &&
      event.eventType !== 'nudge_queued') {
      throw new RangeError('Nudge history contains an event in the future');
    }
    if (
      ['nudge_queued', 'nudge_sent', 'nudge_cancelled'].includes(event.eventType) &&
      (typeof event.queueId !== 'string' || event.queueId.trim() === '')
    ) {
      throw new TypeError('Nudge queue events require a queueId');
    }
    if (event.eventType === 'nudge_queued') {
      if (queuedIds.has(event.queueId)) {
        throw new Error(`Duplicate queued nudge queueId: ${event.queueId}`);
      }
      queuedIds.add(event.queueId);
    }
    return { ...event, occurredAt };
  });
}

function getActiveQueuedNudges(events) {
  return events.filter((event) =>
    event.eventType === 'nudge_queued' &&
    !events.some((resolution) =>
      ['nudge_sent', 'nudge_cancelled'].includes(resolution.eventType) &&
      resolution.queueId === event.queueId &&
      resolution.occurredAt.getTime() >= event.occurredAt.getTime()
    )
  );
}

function getQueueStopReason(events, queuedEvent) {
  const stopEvent = events
    .filter((event) =>
      event.occurredAt.getTime() >= queuedEvent.occurredAt.getTime() &&
      ['learner_login', 'nudge_opted_out', 'mentor_contacted']
        .includes(event.eventType)
    )
    .sort((left, right) => left.occurredAt - right.occurredAt)[0];

  if (!stopEvent) {
    return null;
  }
  return {
    learner_login: 'queued_nudge_stopped_after_login',
    nudge_opted_out: 'queued_nudge_stopped_after_opt_out',
    mentor_contacted: 'queued_nudge_stopped_after_mentor_contact',
  }[stopEvent.eventType];
}

function getIneligibleDecision(reason, activeQueuedNudges = []) {
  const decision = { eligible: false, reason };
  const cancelQueueIds = activeQueuedNudges.map((event) => event.queueId);
  if (cancelQueueIds.length > 0) {
    decision.cancelQueueIds = cancelQueueIds;
  }
  return decision;
}

function getNudgeQueueDecision(learner, eventHistory = [], now = new Date()) {
  if (!learner || typeof learner !== 'object' || Array.isArray(learner)) {
    throw new TypeError('A learner record is required');
  }
  if (!Array.isArray(eventHistory)) {
    throw new TypeError('Nudge event history must be an array');
  }

  const currentTime = parseDate(now, 'Nudge decision time');
  const events = validateEvents(eventHistory, currentTime);
  const activeQueuedNudges = getActiveQueuedNudges(events);

  for (const queuedEvent of activeQueuedNudges) {
    const stopReason = getQueueStopReason(events, queuedEvent);
    if (stopReason) {
      return {
        eligible: false,
        reason: stopReason,
        cancelQueueId: queuedEvent.queueId,
      };
    }
  }

  const latestPreferenceEvent = events
    .filter((event) =>
      ['nudge_opted_in', 'nudge_opted_out'].includes(event.eventType)
    )
    .sort((left, right) => right.occurredAt - left.occurredAt)[0];
  if (latestPreferenceEvent?.eventType === 'nudge_opted_out') {
    return getIneligibleDecision('learner_not_opted_in', activeQueuedNudges);
  }

  if ((learner.current_risk_tier ?? learner.riskTier) !== 'Watch') {
    return getIneligibleDecision('not_watch_tier', activeQueuedNudges);
  }
  if ((learner.telemetry_status ?? learner.telemetryStatus) !== 'FRESH') {
    return getIneligibleDecision('telemetry_not_fresh', activeQueuedNudges);
  }
  if (isRestricted(learner)) {
    return getIneligibleDecision('consent_restricted', activeQueuedNudges);
  }

  const isUnder18 = learner.isUnder18 === true ||
    (Number(learner.learner_age_synthetic) < 18);
  if (!isExplicitlyTrue(
    learner.learner_nudge_opt_in ??
    learner.learnerNudgeOptIn ??
    learner.nudgeOptIn
  )) {
    return getIneligibleDecision('learner_not_opted_in', activeQueuedNudges);
  }
  if (isUnder18 && learner.guardianNudgesConsent !== true) {
    return getIneligibleDecision(
      'guardian_nudge_consent_missing',
      activeQueuedNudges
    );
  }
  if (
    Object.prototype.hasOwnProperty.call(learner, 'current_automated_nudge_eligible') &&
    !isExplicitlyTrue(learner.current_automated_nudge_eligible)
  ) {
    return getIneligibleDecision(
      'current_assessment_disallows_nudge',
      activeQueuedNudges
    );
  }
  if (activeQueuedNudges.length > 0) {
    return { eligible: false, reason: 'nudge_already_queued' };
  }

  const windowStart = currentTime.getTime() - WEEK_WINDOW_MS;
  const sentNudges = events.filter((event) =>
    event.eventType === 'nudge_sent' &&
    event.occurredAt.getTime() > windowStart &&
    event.occurredAt.getTime() <= currentTime.getTime()
  );
  if (sentNudges.length >= MAX_NUDGES_PER_WEEK) {
    return { eligible: false, reason: 'weekly_nudge_cap_reached' };
  }

  const lastSentAt = sentNudges
    .map((event) => event.occurredAt.getTime())
    .sort((left, right) => right - left)[0];
  if (
    lastSentAt != null &&
    currentTime.getTime() - lastSentAt < MIN_NUDGE_GAP_MS
  ) {
    return { eligible: false, reason: 'minimum_nudge_interval_not_met' };
  }

  return { eligible: true, reason: 'eligible_for_queue' };
}

module.exports = {
  MAX_NUDGES_PER_WEEK,
  MIN_NUDGE_GAP_HOURS,
  getNudgeQueueDecision,
};
