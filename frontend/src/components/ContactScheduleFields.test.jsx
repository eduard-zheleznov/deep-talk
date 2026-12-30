jest.mock('@/lib/utils', () => jest.requireActual('../lib/utils'), { virtual: true });

import { initialSchedule, scheduleInterval } from './ContactScheduleFields';

test('legacy intervals remain relative until a calendar date is explicitly set', () => {
  const interval = { amount: 3, unit: 'days' };
  const draft = initialSchedule(interval, new Date(2026, 11, 28, 12));
  expect(draft.start).toEqual('2026-12-28');
  expect(scheduleInterval(draft)).toEqual(interval);
  expect(scheduleInterval({ ...draft, amount: '4' })).toEqual({ amount: 4, unit: 'days' });
  expect(scheduleInterval({ ...draft, relative: false })).toEqual({ ...interval, schedule: { start: draft.start } });
});

test('a weekly calendar rule preserves the interval and its selected days independently', () => {
  const rule = { amount: 2, unit: 'weeks', schedule: { start: '2026-12-28', weekdays: [0, 2, 3, 4, 5, 6] } };
  const draft = initialSchedule(rule);
  expect(scheduleInterval(draft)).toEqual(rule);
  expect(scheduleInterval({ ...draft, weekdays: [] })).toBeNull();
});
