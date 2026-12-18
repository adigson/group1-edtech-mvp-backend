const assert = require('node:assert/strict');
const test = require('node:test');
const {
  createDailyRiskScheduler,
  getNextRunAt,
} = require('../services/daily-risk-scheduler.service');

test('calculates the next configured wall-clock time in its timezone', () => {
  const lagosSchedule = { hour: 7, minute: 0, timeZone: 'Africa/Lagos' };
  assert.equal(
    getNextRunAt(new Date('2026-12-14T05:59:59.000Z'), lagosSchedule).toISOString(),
    '2026-12-14T06:00:00.000Z'
  );
  assert.equal(
    getNextRunAt(new Date('2026-12-14T06:00:00.000Z'), lagosSchedule).toISOString(),
    '2026-12-15T06:00:00.000Z'
  );

  const schedule = { hour: 7, minute: 0, timeZone: 'America/New_York' };

  assert.equal(
    getNextRunAt(new Date('2026-12-14T11:59:59.000Z'), schedule).toISOString(),
    '2026-12-14T12:00:00.000Z'
  );
  assert.equal(
    getNextRunAt(new Date('2026-12-14T12:00:00.000Z'), schedule).toISOString(),
    '2026-12-15T12:00:00.000Z'
  );
  assert.equal(
    getNextRunAt(new Date('2026-07-14T10:00:00.000Z'), schedule).toISOString(),
    '2026-07-14T11:00:00.000Z'
  );
});

test('rejects invalid scheduler dates and times', () => {
  assert.throws(
    () => getNextRunAt(new Date('invalid'), { hour: 7, minute: 0, timeZone: 'UTC' }),
    /valid date/
  );
  assert.throws(
    () => getNextRunAt(new Date(), { hour: 24, minute: 0, timeZone: 'UTC' }),
    /hour must be/
  );
});

test('schedules once when enabled and cancels the next run when stopped', async () => {
  const now = new Date('2026-12-14T06:00:00.000Z');
  let scheduledCallback;
  const delays = [];
  const cancelled = [];
  const schedule = {
    enabled: true,
    hour: 7,
    minute: 0,
    timeZone: 'UTC',
  };
  const scheduler = createDailyRiskScheduler({
    schedule,
    now: () => now,
    run: async () => {},
    scheduleAt: (callback, delay) => {
      scheduledCallback = callback;
      delays.push(delay);
      return delays.length;
    },
    cancelScheduled: (handle) => cancelled.push(handle),
  });

  assert.equal(scheduler.start(), true);
  assert.equal(scheduler.start(), false);
  assert.equal(delays[0], 60 * 60 * 1000);
  await scheduledCallback();
  assert.equal(delays.length, 2);
  assert.equal(scheduler.stop(), true);
  assert.deepEqual(cancelled, [2]);
  assert.equal(scheduler.stop(), false);
});

test('does not start while disabled and reports a failed run before rescheduling', async () => {
  let disabledSchedules = 0;
  const disabledScheduler = createDailyRiskScheduler({
    schedule: { enabled: false, hour: 7, minute: 0, timeZone: 'UTC' },
    run: async () => {},
    scheduleAt: () => {
      disabledSchedules += 1;
    },
  });
  assert.equal(disabledScheduler.start(), false);
  assert.equal(disabledSchedules, 0);

  let callback;
  let reportedError;
  let rescheduled = 0;
  const scheduler = createDailyRiskScheduler({
    schedule: { enabled: true, hour: 7, minute: 0, timeZone: 'UTC' },
    now: () => new Date('2026-12-14T06:00:00.000Z'),
    run: async () => {
      throw new Error('test failure');
    },
    onError: (error) => {
      reportedError = error;
    },
    scheduleAt: (nextCallback) => {
      if (!callback) {
        callback = nextCallback;
      } else {
        rescheduled += 1;
      }
      return rescheduled;
    },
  });
  scheduler.start();
  await callback();

  assert.match(reportedError.message, /test failure/);
  assert.equal(rescheduled, 1);
  scheduler.stop();
});
