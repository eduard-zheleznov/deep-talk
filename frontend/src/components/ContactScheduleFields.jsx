import React from 'react';
import { Input } from './ui/input';
import { intervalUnit, limits, localDate, repeatLabel, weeklyLabel } from '../utils/personContact';

const units = ['days', 'weeks', 'months', 'years'];
const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const fullDays = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
const field = 'h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
const dateField = `${field} block max-w-full appearance-none text-center`;
const weekday = (date) => (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
const validNumber = (value, max) => /^[1-9]\d*$/.test(value) && Number(value) <= max;
const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '1900-01-01' && value <= '2100-12-31';

export function initialSchedule(interval, lastPoint) {
  const schedule = interval?.schedule;
  const last = new Date(lastPoint);
  const start = schedule?.start || localDate(interval && lastPoint && !Number.isNaN(last.getTime()) ? last : new Date());
  return {
    relative: Boolean(interval && !schedule),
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
  if (draft.relative) return { amount: Number(amount), unit };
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
  const weekdayIndex = weekday(start);
  const weekdayName = fullDays[weekdayIndex]?.toLowerCase();
  const feminine = [2, 4, 5].includes(weekdayIndex);
  const last = feminine ? 'Последняя' : weekdayIndex === 6 ? 'Последнее' : 'Последний';
  const ordinalEnding = feminine ? 'я' : weekdayIndex === 6 ? 'е' : 'й';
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
      className={`h-10 min-w-0 rounded-md border text-sm font-medium ${active ? 'border-transparent bg-[#2d6597] text-white' : 'border-input hover:bg-muted'}`}
      onClick={action}>{title}</button>
  );
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3">
      <div className="space-y-1">
        <div aria-live="polite" className="text-sm font-semibold">{repeatLabel(amount, unit)}</div>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2">
          <Input type="number" min={1} max={limits[unit]} step={1} inputMode="numeric" required value={amount}
            className="h-11 text-center text-base md:text-base" aria-label="Интервал повторения" onChange={(event) => update({ amount: event.target.value })} />
          <select className={field} aria-label="Единица времени" value={unit} onChange={(event) => update({ unit: event.target.value, relative: false })}>
            {units.map((key) => <option key={key} value={key}>{intervalUnit(amount, key)}</option>)}
          </select>
        </div>
      </div>
      {unit === 'weeks' && <div className="space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
          <span className="font-medium">Дни недели</span>
          <span aria-live="polite" className="text-muted-foreground">{weeklyLabel(amount, draft.weekdays.length)}</span>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {weekdays.map((title, index) => dayButton(title, draft.weekdays.includes(index),
            () => update({ weekdays: toggle(draft.weekdays, index) }), fullDays[index]))}
        </div>
      </div>}
      {draft.relative ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>От последнего тезиса</span>
          <button type="button" className="min-h-10 font-medium text-foreground underline underline-offset-4" onClick={() => update({ relative: false })}>Указать дату</button>
        </div>
      ) : (
        <label className="block min-w-0 space-y-1 text-sm font-medium">
          <span>Начало</span>
          <input type="date" value={start} className={dateField} min="1900-01-01" max="2100-12-31" required onChange={(event) => changeStart(event.target.value)} />
        </label>
      )}
      {unit === 'months' && <div className="space-y-2">
        <select className={field} aria-label="Дни месяца" value={monthMode} onChange={(event) => update({ monthMode: event.target.value })}>
          <option value="date">{day}-го числа</option>
          <option value="weekday">{ordinal}-{ordinalEnding} {weekdayName}</option>
          <option value="last_weekday">{last} {weekdayName}</option>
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
        <select id="contact-end" className={field} value={end} onChange={(event) => update({ end: event.target.value, relative: false })}>
          <option value="never">Без окончания</option>
          <option value="until">До даты включительно</option>
          <option value="count">После заданного числа повторов</option>
        </select>
        {end === 'until' && <input type="date" value={until} min={start} max="2100-12-31" required className={dateField} aria-label="Дата окончания" onChange={(event) => update({ until: event.target.value })} />}
        {end === 'count' && <Input type="number" inputMode="numeric" className="h-11 text-base md:text-base" min={1} max={730} step={1} required value={count}
          aria-label="Число повторов" onChange={(event) => update({ count: event.target.value })} />}
      </div>
    </fieldset>
  );
}
