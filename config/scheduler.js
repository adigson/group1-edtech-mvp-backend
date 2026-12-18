const dailyRiskRecalculation = Object.freeze({
  enabled: process.env.RISK_RECALCULATION_ENABLED === 'true',
  hour: Number(process.env.RISK_RECALCULATION_HOUR || 7),
  minute: Number(process.env.RISK_RECALCULATION_MINUTE || 0),
  timeZone: process.env.RISK_RECALCULATION_TIME_ZONE || 'Africa/Lagos',
});

module.exports = { dailyRiskRecalculation };
