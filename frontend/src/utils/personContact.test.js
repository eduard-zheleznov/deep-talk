import { contactStatus } from './personContact';

const date = (y, m, d) => new Date(y, m - 1, d, 12);
const week = { amount: 1, unit: 'weeks' };

test('unconfigured or empty contacts never look overdue', () => {
  expect(contactStatus(null, week).color).toBe('neutral');
  expect(contactStatus(date(2026, 1, 1), null).color).toBe('neutral');
});

test('the last 20 percent and due day are yellow, only later days are red', () => {
  const start = date(2026, 12, 1);
  const status = (day) => contactStatus(start, week, date(2026, 12, day)).color;
  expect([status(1), status(6), status(7), status(8), status(9)]).toEqual(['green', 'green', 'yellow', 'yellow', 'red']);
  expect(contactStatus(start, { amount: 10, unit: 'days' }, date(2026, 12, 9)).color).toBe('yellow');
});

test('calendar months and years clamp to the end of the target month', () => {
  expect(contactStatus(date(2026, 1, 31), { amount: 1, unit: 'months' }).due).toEqual(date(2026, 2, 28));
  expect(contactStatus(date(2024, 2, 29), { amount: 1, unit: 'years' }).due).toEqual(date(2025, 2, 28));
  expect(contactStatus(date(2026, 12, 29), { amount: 2, unit: 'weeks' }).due).toEqual(date(2027, 1, 12));
});
