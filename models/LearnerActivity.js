const mongoose = require('mongoose');
// Engagement and risk tracking 
const learnerActivitySchema = new mongoose.Schema(
  {
    learner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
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
      default: false,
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
    // Placeholder for Data Analytics' model/rule output after Thursday's freeze
    riskScore: {
      type: Number,
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('LearnerActivity', learnerActivitySchema);