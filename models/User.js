const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');
// Learner / Mentor / Admin Account
const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address'],
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['learner', 'mentor', 'manager', 'admin'],
      default: 'learner',
    },
    learnerId: {
      type: String,
      unique: true,
      sparse: true,
      immutable: true,
      default: function () {
        return this.role === 'learner' ? randomUUID() : undefined;
      },
    },
    isUnder18: {
      type: Boolean,
      default: null,
    },
    guardianConsentVerified: {
      type: Boolean,
      default: false,
    },
    guardianConsentVerifiedAt: {
      type: Date,
      required: function () {
        return this.guardianConsentVerified;
      },
    },
    guardianConsentTextVersion: {
      type: String,
      trim: true,
      required: function () {
        return this.guardianConsentVerified;
      },
    },
    guardianRiskScoringConsent: {
      type: Boolean,
      default: false,
    },
    guardianNudgesConsent: {
      type: Boolean,
      default: false,
    },
    guardianConsentWithdrawnAt: {
      type: Date,
    },
    cohortOrTrack: {
      type: String,
      trim: true,
      default: 'general',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);