const riskPolicy = Object.freeze({
  status: 'provisional',
  thresholds: Object.freeze({
    critical: Object.freeze({
      loginFrequencyMax: 2,
      forumActivityCount: 0,
      completionRateBelow: 15,
    }),
    watch: Object.freeze({
      loginFrequencyMin: 3,
      loginFrequencyMax: 4,
      completionRateBelow: 30,
    }),
  }),
  examSeasonTierAdjustment: 1,
  examWindows: Object.freeze([]),
  minimumTelemetryDays: 7,
  telemetryPendingRefreshHours: 72,
  outreachSlaHours: 72,
  newlyFlaggedWindowHours: 24,
  mentorWeeklyCap: 20,
  examWindowBumpProvisional: process.env.RISK_EXAM_WINDOW_BUMP_PROVISIONAL === 'true',
  examWindowBumpStart: '2026-12-22T00:00:00+01:00',
  examWindowBumpEnd: '2026-12-23T00:00:00+01:00',
});

module.exports = riskPolicy;
