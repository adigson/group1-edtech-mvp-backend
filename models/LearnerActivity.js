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
    // Mirrors EdTech.csv engagement & progress signals
    loginFrequency: {
      type: Number,
      default: 0,
      min: 0,
    },
    completionRate: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    forumActivityCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isExamSeason: {
      type: Boolean,
      default: false,
    },
    lastActiveAt: {
      type: Date,
      default: Date.now,
    },
    // Aligned with dataset labels: active | at-risk | dropped
    engagementStatus: {
      type: String,
      enum: ['active', 'at-risk', 'dropped'],
      default: 'active',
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