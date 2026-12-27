import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, ChevronRight, Plus, UserRound, UsersRound } from 'lucide-react';
import { api } from '../api/client';
import { AppHeader } from '../components/AppHeader';
import { BottomNav } from '../components/BottomNav';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { toast } from 'sonner';

const formatDate = (value) => {
  if (!value) return 'Пока нет тезисов';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Пока нет тезисов';
  return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium' }).format(date);
};

const PeoplePage = () => {
  const navigate = useNavigate();
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api.getPeople()
      .then((items) => { if (active) setPeople(items); })
      .catch((error) => { if (active) setLoadError(error.message || 'Не удалось загрузить список людей'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const createPerson = async (event) => {
    event.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const person = await api.createPerson(name.trim());
      setPeople((items) => [person, ...items]);
      setCreateOpen(false);
      setName('');
      navigate(`/people/${person.id}`);
    } catch (error) {
      toast.error(error.message || 'Не удалось добавить человека');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-muted/25 pb-24">
      <AppHeader onTitleClick={() => navigate('/groups')} />
      <main className="mx-auto max-w-2xl px-4 py-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Люди</h1>
            <p className="mt-1 text-sm text-muted-foreground">Личные заметки о важных разговорах</p>
          </div>
          <Button type="button" onClick={() => setCreateOpen(true)} className="h-11 shrink-0 rounded-xl px-4">
            <Plus className="mr-2 h-4 w-4" />Добавить
          </Button>
        </div>

        <section className="mt-5" aria-label="Список людей" aria-live="polite">
          {loading ? (
            <div className="py-16 text-center text-sm text-muted-foreground">Загрузка…</div>
          ) : loadError ? (
            <p className="py-16 text-center text-sm text-muted-foreground" role="alert">{loadError}</p>
          ) : people.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card/70 px-5 py-12 text-center">
              <UsersRound className="mx-auto h-9 w-9 text-primary/70" />
              <h2 className="mt-4 font-semibold">Здесь будут ваши люди</h2>
              <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">Добавьте человека, чтобы сохранять мысли и темы для будущих разговоров.</p>
              <Button type="button" onClick={() => setCreateOpen(true)} className="mt-5 rounded-xl">
                <Plus className="mr-2 h-4 w-4" />Добавить человека
              </Button>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm divide-y divide-border/60">
              {people.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => navigate(`/people/${person.id}`)}
                  className="flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><UserRound className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{person.name}</span>
                    <span className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                      <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                      <span>{formatDate(person.last_note_at)}</span>
                      {person.points_count > 0 && <span className="ml-1">· {person.points_count} {{ one: 'тезис', few: 'тезиса', many: 'тезисов' }[new Intl.PluralRules('ru').select(person.points_count)]}</span>}
                    </span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
                </button>
              ))}
            </div>
          )}
        </section>
      </main>
      <BottomNav />

      <Dialog open={createOpen} onOpenChange={(open) => { if (!saving) setCreateOpen(open); }}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] max-w-md overflow-y-auto top-[max(0.5rem,env(safe-area-inset-top))] translate-y-0 sm:top-1/2 sm:-translate-y-1/2">
          <DialogHeader>
            <DialogTitle>Добавить человека</DialogTitle>
            <DialogDescription>Записи и темы будут видны только в вашем аккаунте.</DialogDescription>
          </DialogHeader>
          <form onSubmit={createPerson} className="space-y-4">
            <Input value={name} onChange={(event) => setName(event.target.value)} autoFocus maxLength={120} placeholder="Имя человека" aria-label="Имя человека" />
            <DialogFooter><Button type="submit" disabled={saving || !name.trim()}>{saving ? 'Сохраняем…' : 'Создать'}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default PeoplePage;
