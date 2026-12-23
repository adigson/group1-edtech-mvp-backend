const mongoose = require('mongoose');

const LEARNER_EVENT_TYPES = Object.freeze([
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

const NUDGE_QUEUE_EVENT_TYPES = new Set([
  'nudge_queued',
  'nudge_sent',
  'nudge_cancelled',
]);

const learnerEventSchema = new mongoose.Schema(
  {
    learnerId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    eventType: {
      type: String,
      required: true,
      enum: LEARNER_EVENT_TYPES,
    },
    occurredAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    queueId: {
      type: String,
      trim: true,
      required() {
        return NUDGE_QUEUE_EVENT_TYPES.has(this.eventType);
      },
      validate: {
        validator(value) {
          return !NUDGE_QUEUE_EVENT_TYPES.has(this.eventType) ||
            (typeof value === 'string' && value.trim() !== '');
        },
        message: 'A queueId is required for nudge queue events',
      },
    },
    pilotArm: {
      type: String,
      enum: ['intervention', 'control'],
      required() {
        return this.eventType === 'pilot_assignment';
      },
      validate: {
        validator(value) {
          return this.eventType !== 'pilot_assignment' ||
            value === 'intervention' ||
            value === 'control';
        },
        message: 'A valid pilotArm is required for pilot assignments',
      },
    },
  },
  {
    timestamps: true,
    strict: 'throw',
  }
);

learnerEventSchema.index({ learnerId: 1, occurredAt: -1 });

module.exports = mongoose.model('LearnerEvent', learnerEventSchema);
