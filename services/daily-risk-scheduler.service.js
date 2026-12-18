const { dailyRiskRecalculation } = require('../config/scheduler');

const MAX_TIMEOUT = 2 ** 31 - 1;

function validateSchedule({ hour, minute, timeZone }) {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new RangeError('Scheduler hour must be an integer from 0 to 23');
  }
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
    throw new RangeError('Scheduler minute must be an integer from 0 to 59');
  }
  if (typeof timeZone !== 'string' || timeZone.trim() === '') {
    throw new TypeError('Scheduler timeZone must be a non-empty IANA time zone');
  }

  return new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
}

function readDateParts(formatter, date) {
  return Object.fromEntries(
    formatter.formatToParts(date)
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, Number(value)])
  );
}

function getDateInTimeZone(formatter, date) {
  const { year, month, day } = readDateParts(formatter, date);
  return { year, month, day };
}

function localDateTimeToDate(formatter, { year, month, day }, hour, minute) {
  const targetUtc = Date.UTC(year, month - 1, day, hour, minute);
  let timestamp = targetUtc;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = readDateParts(formatter, new Date(timestamp));
    const representedUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second
    );
    timestamp = targetUtc - (representedUtc - timestamp);
  }

  const result = new Date(timestamp);
  const parts = readDateParts(formatter, result);
  if (
    parts.year !== year ||
    parts.month !== month ||
    parts.day !== day ||
    parts.hour !== hour ||
    parts.minute !== minute
  ) {
    throw new RangeError('Configured scheduler time does not exist in the selected time zone');
  }
  return result;
}

function getNextRunAt(from = new Date(), schedule = dailyRiskRecalculation) {
  const fromDate = from instanceof Date ? from : new Date(from);
  if (!Number.isFinite(fromDate.getTime())) {
    throw new TypeError('Scheduler reference time must be a valid date');
  }

  const formatter = validateSchedule(schedule);
  const localDate = getDateInTimeZone(formatter, fromDate);
  let nextRun = localDateTimeToDate(formatter, localDate, schedule.hour, schedule.minute);

  if (nextRun.getTime() <= fromDate.getTime()) {
    const tomorrow = new Date(Date.UTC(localDate.year, localDate.month - 1, localDate.day + 1));
    nextRun = localDateTimeToDate(
      formatter,
      {
        year: tomorrow.getUTCFullYear(),
        month: tomorrow.getUTCMonth() + 1,
        day: tomorrow.getUTCDate(),
      },
      schedule.hour,
      schedule.minute
    );
  }

  return nextRun;
}

function createDailyRiskScheduler({
  run,
  schedule = dailyRiskRecalculation,
  now = () => new Date(),
  scheduleAt = setTimeout,
  cancelScheduled = clearTimeout,
  onError = (error) => console.error('Daily risk recalculation failed', error),
} = {}) {
  if (typeof run !== 'function') {
    throw new TypeError('A risk recalculation function is required');
  }
  if (typeof onError !== 'function') {
    throw new TypeError('onError must be a function');
  }

  let active = false;
  let timer;

  function scheduleNextRun() {
    if (!active) {
      return;
    }

    const referenceTime = now();
    const scheduledFor = getNextRunAt(referenceTime, schedule);
    const delay = Math.min(scheduledFor.getTime() - referenceTime.getTime(), MAX_TIMEOUT);
    timer = scheduleAt(async () => {
      try {
        await run({ scheduledFor });
      } catch (error) {
        onError(error);
      } finally {
        scheduleNextRun();
      }
    }, delay);
    if (timer && typeof timer.unref === 'function') {
      timer.unref();
    }
  }

  return {
    start() {
      if (!schedule.enabled || active) {
        return false;
      }
      active = true;
      scheduleNextRun();
      return true;
    },
    stop() {
      if (!active) {
        return false;
      }
      active = false;
      cancelScheduled(timer);
      timer = undefined;
      return true;
    },
  };
}

module.exports = { createDailyRiskScheduler, getNextRunAt };
