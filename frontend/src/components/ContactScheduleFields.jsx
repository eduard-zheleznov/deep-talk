import React from 'react';
import { Input } from './ui/input';
import { limits, localDate } from '../utils/personContact';

const units = { days: 'Дни', weeks: 'Недели', months: 'Месяцы', years: 'Годы' };
const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const fullDays = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
const field = 'h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
const weekday = (date) => (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
const validNumber = (value, max) => /^[1-9]\d*$/.test(value) && Number(value) <= max;
const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '1900-01-01' && value <= '2100-12-31';

export function initialSchedule(interval) {
  const schedule = interval?.schedule;
  const start = schedule?.start || localDate(new Date());
  return {
    amount: String(interval?.amount || 1), unit: interval?.unit || 'weeks',
    start, weekdays: schedule?.weekdays || [weekday(start)],
    monthMode: schedule?.month_mode || 'date', monthDays: schedule?.month_days || [Number(start.slice(-2))],
    end: schedule?.count ? 'count' : schedule?.until ? 'until' : 'never',
    until: schedule?.until || start, count: String(schedule?.count || 10),
  };
}

export function scheduleInterval(draft) {
  const { amount, unit, start, weekdays, monthMode, monthDays, end, until, count } = draft;
  if (!validNumber(amount, limits[unit]) || !validDate(start)) return null;
  const schedule = { start };
  if (unit === 'weeks') {
    if (!weekdays.length) return null;
    schedule.weekdays = weekdays;
  }
  if (unit === 'months') {
    schedule.month_mode = monthMode;
    if (monthMode === 'dates') {
      if (!monthDays.length) return null;
      schedule.month_days = monthDays;
    }
  }
  if (end === 'until') {
    if (!validDate(until) || until < start) return null;
    schedule.until = until;
  } else if (end === 'count') {
    if (!validNumber(count, 730)) return null;
    schedule.count = Number(count);
  }
  return { amount: Number(amount), unit, schedule };
}

const toggle = (list, day) => list.includes(day) ? list.filter((value) => value !== day) : [...list, day].sort((a, b) => a - b);

export function ContactScheduleFields({ draft, onChange, disabled }) {
  const { start, unit, amount, monthMode, monthDays, end, until, count } = draft;
  const update = (values) => onChange({ ...draft, ...values });
  const day = Number(start.slice(-2));
  const ordinal = Math.ceil(day / 7);
  const changeStart = (value) => {
    const changes = { start: value };
    if (validDate(value) && draft.weekdays.length === 1 && draft.weekdays[0] === weekday(start)) {
      changes.weekdays = [weekday(value)];
    }
    if (until < value) changes.until = value;
    update(changes);
  };
  const dayButton = (title, active, action, label) => (
    <button type="button" key={title} disabled={disabled} aria-label={label} aria-pressed={active}
      className={`h-10 rounded-md border text-sm font-medium ${active ? 'border-primary bg-primary text-primary-foreground' : 'border-input hover:bg-muted'}`}
      onClick={action}>{title}</button>
  );
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3">
      <label className="block space-y-1 text-sm font-medium">
        <span>Начало</span>
        <input type="date" value={start} className={field} min="1900-01-01" max="2100-12-31" required onChange={(event) => changeStart(event.target.value)} />
      </label>
      <div className="space-y-1">
        <span className="text-sm font-medium">Период повтора</span>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-2">
          <Input type="number" min={1} max={limits[unit]} step={1} inputMode="numeric" required value={amount}
            className="h-11 text-base md:text-base" aria-label="Количество" onChange={(event) => update({ amount: event.target.value })} />
          <select className={field} aria-label="Единица времени" value={unit} onChange={(event) => update({ unit: event.target.value })}>
            {Object.entries(units).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
          </select>
        </div>
      </div>
      {unit === 'weeks' && <div className="space-y-1">
        <span className="text-sm font-medium">Дни недели</span>
        <div className="grid grid-cols-7 gap-1">
          {weekdays.map((title, index) => dayButton(title, draft.weekdays.includes(index),
            () => update({ weekdays: toggle(draft.weekdays, index) }), fullDays[index]))}
        </div>
      </div>}
      {unit === 'months' && <div className="space-y-2">
        <select className={field} aria-label="Дни месяца" value={monthMode} onChange={(event) => update({ monthMode: event.target.value })}>
          <option value="date">{day}-го числа</option>
          <option value="weekday">{ordinal}-й {fullDays[weekday(start)]?.toLowerCase()}</option>
          <option value="last_weekday">Последний {fullDays[weekday(start)]?.toLowerCase()}</option>
          <option value="last_day">Последний день месяца</option>
          <option value="dates">Выбрать числа</option>
        </select>
        {monthMode === 'dates' && <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: 31 }, (_, index) => dayButton(index + 1, monthDays.includes(index + 1),
            () => update({ monthDays: toggle(monthDays, index + 1) }), `${index + 1}-е число`))}
        </div>}
      </div>}
      <div className="space-y-1">
        <label htmlFor="contact-end" className="block text-sm font-medium">Окончание</label>
        <select id="contact-end" className={field} value={end} onChange={(event) => update({ end: event.target.value })}>
          <option value="never">Без окончания</option>
          <option value="until">До даты включительно</option>
          <option value="count">После заданного числа повторов</option>
        </select>
        {end === 'until' && <input type="date" value={until} min={start} max="2100-12-31" required className={field} aria-label="Дата окончания" onChange={(event) => update({ until: event.target.value })} />}
        {end === 'count' && <Input type="number" inputMode="numeric" className="h-11 text-base md:text-base" min={1} max={730} step={1} required value={count}
          aria-label="Число повторов" onChange={(event) => update({ count: event.target.value })} />}
      </div>
    </fieldset>
  );
}
