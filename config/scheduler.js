const hour = Number(process.env.RISK_RECALCULATION_HOUR || 7);
const minute = Number(process.env.RISK_RECALCULATION_MINUTE || 0);
const timeZone = process.env.RISK_RECALCULATION_TIME_ZONE || 'Africa/Lagos';

const dailyRiskRecalculation = Object.freeze({
  enabled: process.env.RISK_RECALCULATION_ENABLED === 'true',
  hour,
  minute,
  timeZone,
});

const refreshScheduleWat =
  `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

module.exports = { dailyRiskRecalculation, refreshScheduleWat };
