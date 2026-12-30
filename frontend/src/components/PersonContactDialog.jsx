import React, { useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from './ui/dialog';
import { contactStatus, intervals } from '../utils/personContact';
import { ContactScheduleFields, initialSchedule, scheduleInterval } from './ContactScheduleFields';
import { AvatarCropper, AvatarPicker, useAvatarPicker } from './AvatarCropper';

const fieldStyle = 'h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
const presetFor = (value) => {
  if (!value) return 'off';
  if (value.schedule) return 'custom';
  const index = intervals.findIndex(([, amount, unit]) => amount === value.amount && unit === value.unit);
  return index === -1 ? 'custom' : String(index);
};

export function PersonContactDialog({ person, onSave, onClose, onOpenCard }) {
  const [name, setName] = useState(person.name);
  const [preset, setPreset] = useState(presetFor(person.contact_interval));
  const [draft, setDraft] = useState(() => initialSchedule(person.contact_interval, person.last_point_at));
  const [edited, setEdited] = useState(false);
  const [avatar, setAvatar] = useState(person.avatar || null);
  const picker = useAvatarPicker();
  const { photo, setPhoto, reading } = picker;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const custom = preset === 'custom';
  const selected = intervals[Number(preset)];
  const interval = custom ? (edited ? scheduleInterval(draft) : person.contact_interval) :
    selected ? { amount: selected[1], unit: selected[2] } : null;
  const validInterval = !custom || Boolean(interval);
  const { due, color, finished } = contactStatus(person.last_point_at, interval);
  const changes = {};
  if (name.trim() !== person.name) changes.name = name.trim();
  if (avatar !== (person.avatar || null)) changes.avatar = avatar;
  if (JSON.stringify(interval) !== JSON.stringify(person.contact_interval || null)) {
    changes.contact_interval = interval;
  }
  const changed = Object.keys(changes).length > 0;
  const canSave = name.trim() && validInterval && !reading && !saving && changed;

  const save = async (openCard = false) => {
    if (openCard && !changed) {
      onClose();
      onOpenCard();
      return;
    }
    if (!canSave) return;
    setSaving(true);
    setError('');
    try {
      await onSave(changes);
      onClose();
      if (openCard) onOpenCard();
    } catch (err) {
      setError(err.message || 'Не удалось сохранить настройки');
    } finally {
      setSaving(false);
    }
  };

  const close = () => {
    if (photo) setPhoto(null);
    else if (!saving) onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="grid-cols-1 max-h-[calc(100dvh-1rem)] max-w-md overflow-y-auto p-4 sm:p-6 top-[max(0.5rem,env(safe-area-inset-top))] translate-y-0 sm:top-1/2 sm:-translate-y-1/2">
        <DialogHeader className="sticky -top-4 z-10 -my-2 min-h-9 justify-center bg-background py-2 sm:-top-6">
          <DialogTitle className="px-9 leading-snug sm:pl-0">{photo ? 'Фото для аватара' : 'Настройки человека'}</DialogTitle>
          <DialogDescription className="sr-only">{photo ? 'Выбор фрагмента фото' : 'Имя, фото и частота общения'}</DialogDescription>
          <Button type="button" variant="ghost" size="icon" className="absolute right-0 top-0 !mt-0"
            aria-label={photo ? 'Закрыть кадрирование' : 'Закрыть настройки человека'} title="Закрыть" disabled={saving} onClick={close}>
            <X className="h-4 w-4" />
          </Button>
        </DialogHeader>
        {photo ? <AvatarCropper photo={photo} onCancel={close} onApply={(value) => { setAvatar(value); setPhoto(null); }} /> : (
        <form className="min-w-0 space-y-4" onSubmit={(event) => { event.preventDefault(); save(); }}>
          <div className="space-y-2">
            <label htmlFor="person-name" className="block text-sm font-semibold">Имя</label>
            <Input id="person-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120}
              className="h-11 text-base md:text-base" required disabled={saving} autoComplete="off" />
          </div>
          <AvatarPicker avatar={avatar} picker={picker} disabled={saving} onRemove={() => setAvatar(null)} />
          <div className="space-y-2">
            <label htmlFor="contact-interval" className="block text-sm font-semibold">Частота общения</label>
            <select id="contact-interval" value={preset} className={fieldStyle} disabled={saving} onChange={(event) => {
              setPreset(event.target.value);
              if (event.target.value === 'custom') setDraft({ ...draft, relative: false });
              setEdited(true);
            }}>
              <option value="off">Не задана</option>
              {intervals.map(([title], index) => <option key={title} value={index}>{title}</option>)}
              <option value="custom">Свой интервал</option>
            </select>
            {custom && <ContactScheduleFields draft={draft} disabled={saving} onChange={(value) => {
              setDraft(value);
              setEdited(true);
            }} />}
            {!validInterval && <p className="text-sm text-destructive">Проверьте интервал, дни и дату окончания.</p>}
            {due && <p role="status" className="text-sm text-muted-foreground">
              {color === 'red' ? 'Просрочено' : color === 'yellow' ? 'Срок близко' : color === 'green' ? 'Вовремя' : 'Следующая дата'} · {due.toLocaleDateString('ru-RU')}
            </p>}
            {validInterval && interval && !due && <p className="text-sm text-muted-foreground">{finished ? 'Расписание завершено' : 'Пока нет тезисов'}</p>}
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {onOpenCard && (
            <Button type="button" variant="outline" className="h-auto min-h-11 w-full gap-2 whitespace-normal"
              onClick={() => save(true)} disabled={saving || reading || (changed && !canSave)}>
              {changed ? 'Сохранить и открыть тезисы' : 'Открыть тезисы'}
              <ChevronRight className="h-4 w-4 shrink-0" />
            </Button>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>Отмена</Button>
            <Button type="submit" disabled={!canSave}>{saving ? 'Сохраняем…' : 'Сохранить'}</Button>
          </DialogFooter>
        </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
