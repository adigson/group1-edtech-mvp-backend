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
});

module.exports = riskPolicy;
