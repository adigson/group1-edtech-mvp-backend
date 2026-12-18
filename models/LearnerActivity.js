const mongoose = require('mongoose');
// Engagement and risk tracking 
const learnerActivitySchema = new mongoose.Schema(
  {
    learnerId: {
      type: String,
      required: true,
      index: true,
    },
    isUnder18: {
      type: Boolean,
      default: null,
    },
    courseOrModule: {
      type: String,
      required: true,
      trim: true,
    },
    // Missing signals remain unset until their collection window is known.
    loginFrequency: {
      type: Number,
      min: 0,
    },
    completionRate: {
      type: Number,
      min: 0,
      max: 100,
    },
    forumActivityCount: {
      type: Number,
      min: 0,
    },
    isExamSeason: {
      type: Boolean,
    },
    lastActiveAt: {
      type: Date,
    },
    // Dropped is reserved for an observed outcome, not inferred from activity.
    engagementStatus: {
      type: String,
      enum: ['unknown', 'active', 'at-risk', 'dropped'],
      default: 'unknown',
    },
    riskTier: {
      type: String,
      enum: ['unknown', 'healthy', 'watch', 'critical'],
      default: 'unknown',
    },
    // Placeholder for Data Analytics' model/rule output after Thursday's freeze
    riskScore: {
      type: Number,
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('LearnerActivity', learnerActivitySchema);