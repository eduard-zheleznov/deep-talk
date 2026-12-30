import { RRule, Weekday } from 'rrule';

export const intervals = [
  ['Раз в неделю', 1, 'weeks'],
  ['Раз в две недели', 2, 'weeks'],
  ['Раз в месяц', 1, 'months'],
  ['Раз в два месяца', 2, 'months'],
  ['Раз в квартал', 3, 'months'],
  ['Раз в полгода', 6, 'months'],
  ['Раз в год', 1, 'years'],
];
export const limits = { days: 3650, weeks: 520, months: 120, years: 10 };

const plural = new Intl.PluralRules('ru');
const units = {
  days: ['день', 'дня', 'дней'],
  weeks: ['неделю', 'недели', 'недель'],
  months: ['месяц', 'месяца', 'месяцев'],
  years: ['год', 'года', 'лет'],
};

export function intervalUnit(amount, unit) {
  const category = plural.select(Number(amount));
  return units[unit][category === 'one' ? 0 : category === 'few' ? 1 : 2];
}

export function repeatLabel(amount, unit) {
  const number = Number(amount);
  if (!Number.isInteger(number) || number < 1 || number > limits[unit]) return 'Повторять';
  const name = intervalUnit(number, unit);
  if (number === 1) return `Повторять ${unit === 'weeks' ? 'каждую' : 'каждый'} ${name}`;
  const prefix = plural.select(number) === 'one' ? 'раз в' : 'каждые';
  return `Повторять ${prefix} ${number} ${name}`;
}

export function weeklyLabel(amount, count) {
  if (!count) return 'Выберите дни недели';
  const times = count === 1 ? '1 раз' : `${count} ${plural.select(count) === 'few' ? 'раза' : 'раз'}`;
  return Number(amount) === 1 ? `${times} в неделю` : `${times} в каждую такую неделю`;
}

// Compare local calendar dates, not elapsed hours across a daylight-saving change.
const day = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;

export const localDate = (date) => new Date(day(date) * 86400000).toISOString().slice(0, 10);

const fromUTC = (date) => new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12);

export function calendarRule({ amount, unit, schedule }) {
  const start = new Date(`${schedule.start}T00:00:00Z`);
  const options = {
    freq: { days: RRule.DAILY, weeks: RRule.WEEKLY, months: RRule.MONTHLY, years: RRule.YEARLY }[unit],
    interval: amount,
    dtstart: start,
    wkst: RRule.MO,
  };
  if (schedule.until) options.until = new Date(`${schedule.until}T00:00:00Z`);
  if (schedule.count) options.count = schedule.count;
  if (unit === 'weeks') options.byweekday = schedule.weekdays;
  if (unit === 'months') {
    const weekday = (start.getUTCDay() + 6) % 7;
    if (schedule.month_mode === 'last_day') options.bymonthday = -1;
    if (schedule.month_mode === 'dates') options.bymonthday = schedule.month_days;
    if (schedule.month_mode === 'weekday' || schedule.month_mode === 'last_weekday') {
      const ordinal = schedule.month_mode === 'last_weekday' ? -1 : Math.ceil(start.getUTCDate() / 7);
      options.byweekday = new Weekday(weekday, ordinal);
    }
  }
  return new RRule(options);
}

const stateAt = (start, due, today) => {
  const remaining = day(due) - day(today);
  const near = (day(due) - day(start)) * 0.2;
  const color = remaining < 0 ? 'red' : remaining <= near ? 'yellow' : 'green';
  return { color, due };
};

function calendarStatus(lastPoint, interval, today) {
  const rule = calendarRule(interval);
  const current = new Date(day(today) * 86400000);
  const last = lastPoint ? new Date(lastPoint) : null;
  const hasPoint = last && !Number.isNaN(last.getTime());
  const reference = hasPoint ? new Date(day(last) * 86400000) : current;
  const next = rule.after(reference, !hasPoint);
  if (!next || (interval.schedule.until && localDate(today) > interval.schedule.until) ||
    (interval.schedule.count && next < current && !rule.after(current, true))) {
    return { color: 'neutral', due: null, finished: true };
  }
  const due = fromUTC(next);
  if (!hasPoint) return { color: 'neutral', due };
  const start = fromUTC(rule.options.dtstart);
  return stateAt(last < start ? start : last, due, today);
}

export function contactStatus(lastPoint, interval, today = new Date()) {
  if (interval?.schedule) return calendarStatus(lastPoint, interval, today);
  const start = new Date(lastPoint);
  if (!interval || !lastPoint || Number.isNaN(start.getTime())) return { color: 'neutral', due: null };
  const { unit, amount } = interval;
  const due = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 12);
  if (unit === 'days' || unit === 'weeks') {
    due.setDate(due.getDate() + amount * (unit === 'weeks' ? 7 : 1));
  } else {
    due.setDate(1);
    due.setMonth(due.getMonth() + amount * (unit === 'years' ? 12 : 1));
    const lastDay = new Date(due.getFullYear(), due.getMonth() + 1, 0).getDate();
    due.setDate(Math.min(start.getDate(), lastDay));
  }
  return stateAt(start, due, today);
}

export async function loadAvatarPhoto(file) {
  if (file.size > 20 * 1024 * 1024) throw new Error('Выберите фото до 20 МБ');
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') throw new Error('Выберите фотографию');
  const url = URL.createObjectURL(file);
  try {
    const photo = new Image();
    photo.src = url;
    await photo.decode();
    if (!photo.naturalWidth || !photo.naturalHeight) throw new Error();
    return photo;
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('Не удалось открыть фото. Выберите другое изображение.');
  }
}

export function avatarThumbnail(photo, area) {
  const { x, y, width, height } = area;
  if (width <= 0 || height <= 0) throw new Error('Выберите область на фото');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 160;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, 160, 160);
  context.drawImage(photo, x, y, width, height, 0, 0, 160, 160);
  const result = canvas.toDataURL('image/jpeg', 0.82);
  if (!result.startsWith('data:image/jpeg;base64,') || result.length > 65536) {
    throw new Error('Не удалось обработать фото. Выберите другое изображение.');
  }
  return result;
}
