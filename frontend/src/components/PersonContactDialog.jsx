import React, { useRef, useState } from 'react';
import { Camera, UserRound, Trash2, X } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from './ui/dialog';
import { avatarThumbnail, contactStatus, intervals, limits } from '../utils/personContact';

const units = { days: 'Дни', weeks: 'Недели', months: 'Месяцы', years: 'Годы' };
const fieldStyle = 'h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
const presetFor = (value) => {
  if (!value) return 'off';
  const index = intervals.findIndex(([, amount, unit]) => amount === value.amount && unit === value.unit);
  return index === -1 ? 'custom' : String(index);
};

export function PersonContactDialog({ person, onSave, onClose }) {
  const [name, setName] = useState(person.name);
  const [preset, setPreset] = useState(presetFor(person.contact_interval));
  const [amount, setAmount] = useState(String(person.contact_interval?.amount || 1));
  const [unit, setUnit] = useState(person.contact_interval?.unit || 'days');
  const [avatar, setAvatar] = useState(person.avatar || null);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const picker = useRef(null);
  const custom = preset === 'custom';
  const validInterval = !custom || (/^[1-9]\d*$/.test(amount) && Number(amount) <= limits[unit]);
  const selected = intervals[Number(preset)];
  const interval = custom ? { amount: Number(amount), unit } :
    selected ? { amount: selected[1], unit: selected[2] } : null;
  const { due, color } = contactStatus(person.last_point_at, validInterval ? interval : null);
  const changes = {};
  if (name.trim() !== person.name) changes.name = name.trim();
  if (avatar !== (person.avatar || null)) changes.avatar = avatar;
  if (interval?.amount !== person.contact_interval?.amount || interval?.unit !== person.contact_interval?.unit) {
    changes.contact_interval = interval;
  }
  const canSave = name.trim() && validInterval && !reading && !saving && Object.keys(changes).length > 0;

  const choosePhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setReading(true);
    setError('');
    try {
      setAvatar(await avatarThumbnail(file));
    } catch (err) {
      setError(err.message);
    } finally {
      setReading(false);
    }
  };

  const save = async (event) => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setError('');
    try {
      await onSave(changes);
      onClose();
    } catch (err) {
      setError(err.message || 'Не удалось сохранить настройки');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="grid-cols-1 max-h-[calc(100dvh-1rem)] max-w-md overflow-y-auto p-4 sm:p-6 top-[max(0.5rem,env(safe-area-inset-top))] translate-y-0 sm:top-1/2 sm:-translate-y-1/2">
        <DialogHeader className="relative min-h-9 justify-center">
          <DialogTitle className="px-9 leading-snug sm:pl-0">Настройки человека</DialogTitle>
          <DialogDescription className="sr-only">Имя, фото и частота общения</DialogDescription>
          <Button type="button" variant="ghost" size="icon" className="absolute right-0 top-0 !mt-0"
            aria-label="Закрыть настройки человека" title="Закрыть" disabled={saving} onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </DialogHeader>
        <form className="min-w-0 space-y-4" onSubmit={save}>
          <div className="space-y-2">
            <label htmlFor="person-name" className="block text-sm font-semibold">Имя</label>
            <Input id="person-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120}
              className="h-11 text-base md:text-base" required disabled={saving} autoComplete="off" />
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-primary/10 text-primary sm:h-16 sm:w-16">
              {avatar ? <img src={avatar} alt="Аватар" className="h-full w-full object-cover" /> : <UserRound className="h-7 w-7" />}
            </span>
            <input type="file" hidden ref={picker} accept="image/*" aria-label="Фотография" onChange={choosePhoto} />
            <Button type="button" variant="outline" className="px-2 sm:px-4" disabled={saving || reading} onClick={() => picker.current.click()}>
              <Camera className="mr-2 h-4 w-4" />{reading ? 'Загрузка…' : avatar ? 'Сменить фото' : 'Добавить фото'}
            </Button>
            {avatar && <Button type="button" variant="ghost" size="icon" disabled={saving || reading} aria-label="Удалить фото" title="Удалить фото" onClick={() => setAvatar(null)}><Trash2 className="h-4 w-4" /></Button>}
          </div>
          <div className="space-y-2">
            <label htmlFor="contact-interval" className="block text-sm font-semibold">Частота общения</label>
            <select id="contact-interval" value={preset} className={fieldStyle} disabled={saving} onChange={(event) => setPreset(event.target.value)}>
              <option value="off">Не задана</option>
              {intervals.map(([title], index) => <option key={title} value={index}>{title}</option>)}
              <option value="custom">Свой интервал</option>
            </select>
            {custom && (
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-2">
                <Input type="number" inputMode="numeric" min={1} max={limits[unit]} step={1} required value={amount}
                  className="h-11 text-base md:text-base" aria-label="Количество" onChange={(event) => setAmount(event.target.value)} disabled={saving} />
                <select value={unit} className={fieldStyle} aria-label="Единица времени" onChange={(event) => setUnit(event.target.value)} disabled={saving}>
                  {Object.entries(units).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
                </select>
              </div>
            )}
            {!validInterval && <p className="text-sm text-destructive">Укажите целое число от 1 до {limits[unit]}.</p>}
            {due && <p role="status" className="text-sm text-muted-foreground">
              {color === 'red' ? 'Просрочено' : color === 'yellow' ? 'Срок близко' : 'Вовремя'} · {due.toLocaleDateString('ru-RU')}
            </p>}
            {validInterval && interval && !due && <p className="text-sm text-muted-foreground">Пока нет тезисов</p>}
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>Отмена</Button>
            <Button type="submit" disabled={!canSave}>{saving ? 'Сохраняем…' : 'Сохранить'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
