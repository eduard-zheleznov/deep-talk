import { contactStatus, repeatLabel, weeklyLabel } from './personContact';

const date = (y, m, d) => new Date(y, m - 1, d, 12);
const week = { amount: 1, unit: 'weeks' };

test.each([
  [1, 'weeks', 'каждую неделю'], [2, 'weeks', 'каждые 2 недели'],
  [3, 'days', 'каждые 3 дня'], [11, 'days', 'каждые 11 дней'],
  [21, 'days', 'раз в 21 день'], [24, 'months', 'каждые 24 месяца'],
  [5, 'years', 'каждые 5 лет'],
])('repeat label: %i %s', (amount, unit, expected) => {
  expect(repeatLabel(amount, unit)).toEqual('Повторять ' + expected);
});

test('the selected weekdays determine the number of contacts, not the interval', () => {
  expect(weeklyLabel(1, 2)).toEqual('2 раза в неделю');
  expect(weeklyLabel(2, 6)).toEqual('6 раз в каждую такую неделю');
  expect(weeklyLabel(1, 0)).toEqual('Выберите дни недели');
});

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

test('weekly rules use selected weekdays, the start week and the end date', () => {
  const schedule = { start: '2026-12-28', weekdays: [0, 2, 4], until: '2027-01-01' };
  const interval = { ...week, schedule };
  expect(contactStatus(date(2026, 12, 28), interval, date(2026, 12, 29)).due).toEqual(date(2026, 12, 30));
  expect(contactStatus(date(2026, 12, 30), interval, date(2027, 1, 1)).color).toBe('yellow');
  expect(contactStatus(date(2026, 12, 30), interval, date(2027, 1, 2)).finished).toBe(true);
  expect(contactStatus(null, interval, date(2026, 12, 29)).due).toEqual(date(2026, 12, 30));
  const everyOtherWeek = { ...interval, amount: 2, schedule: { ...schedule, until: undefined } };
  expect(contactStatus(date(2027, 1, 1), everyOtherWeek, date(2027, 1, 2)).due).toEqual(date(2027, 1, 11));
});

test('monthly rules support multiple days, ordinal weekdays and last days', () => {
  const next = (month_mode, month_days) => contactStatus(date(2026, 12, 29), {
    amount: 1, unit: 'months', schedule: { start: '2026-12-29', month_mode, month_days },
  }, date(2026, 12, 30)).due;
  expect(next('dates', [1, 15])).toEqual(date(2027, 1, 1));
  expect(next('last_day')).toEqual(date(2026, 12, 31));
  expect(next('last_weekday')).toEqual(date(2027, 1, 26));
  expect(next('date')).toEqual(date(2027, 1, 29));
});

test('the final occurrence is included and the rule ends after its configured count', () => {
  const interval = { ...week, schedule: { start: '2026-12-28', weekdays: [0, 2, 4], count: 2 } };
  expect(contactStatus(date(2026, 12, 28), interval, date(2026, 12, 30)).due).toEqual(date(2026, 12, 30));
  expect(contactStatus(date(2026, 12, 28), interval, date(2026, 12, 31)).finished).toBe(true);
  expect(contactStatus(date(2026, 12, 30), interval, date(2026, 12, 30)).finished).toBe(true);
});
