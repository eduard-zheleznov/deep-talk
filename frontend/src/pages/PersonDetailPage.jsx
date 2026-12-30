import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, ChevronDown, ChevronUp, Plus, Pencil, Settings, Trash2, UserRound, X } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { AppHeader } from '../components/AppHeader';
import { BottomNav } from '../components/BottomNav';
import { PersonContactDialog } from '../components/PersonContactDialog';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { PersonDeleteDialog } from '../components/PersonDeleteDialog';
import { toast } from 'sonner';
import { CARD_ID, appendCategory, cardTemplate, changeSection, isSummary, moveCategory, personCard } from '../utils/personCard';

const makeId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const draftKey = (userId, personId, entryId) => `pro_people_note_draft_v1:${userId}:${personId}:${entryId}`;
const pendingEntryKey = (userId, personId) => `pro_people_pending_entries_v1:${userId}:${personId}`;
const readPendingEntries = (userId, personId) => {
  try {
    const value = JSON.parse(localStorage.getItem(pendingEntryKey(userId, personId)) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
};
const readEntryDraft = (userId, personId, entryId) => {
  try { return JSON.parse(localStorage.getItem(draftKey(userId, personId, entryId)) || 'null'); }
  catch { return null; }
};
const hasEntryDraft = (userId, personId, entryId) => {
  try { return Boolean(localStorage.getItem(draftKey(userId, personId, entryId))); }
  catch { return false; }
};
const removeEntryDraft = (userId, personId, entryId) => {
  try { localStorage.removeItem(draftKey(userId, personId, entryId)); } catch { /* The server copy remains authoritative. */ }
};
const writePendingEntries = (userId, personId, entries) => {
  try {
    if (entries.length) localStorage.setItem(pendingEntryKey(userId, personId), JSON.stringify(entries));
    else localStorage.removeItem(pendingEntryKey(userId, personId));
    return true;
  } catch { return false; }
};
const shortDate = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
const fullDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeStyle: 'short' });
const NoteDate = ({ value, label }) => {
  if (!value || Number.isNaN(Date.parse(value))) return null;
  const title = `${label}: ${fullDate.format(new Date(value))}`;
  return <time dateTime={value} title={title} aria-label={title} className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">{shortDate.format(new Date(value))}</time>;
};

const ThesisField = ({ point, inputs, ...props }) => {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const field = ref.current;
    inputs.current.set(point.id, field);
    return () => inputs.current.delete(point.id);
  }, [inputs, point.id]);
  useLayoutEffect(() => {
    const field = ref.current;
    const fit = () => {
      field.style.height = 'auto';
      field.style.height = `${field.scrollHeight + 2}px`;
    };
    fit();
    // The final font may wrap a line differently after the first render.
    if (document.fonts?.status === 'loading') {
      document.fonts.ready.then(() => { if (ref.current === field) fit(); });
    }
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [point.text]);
  return <Textarea ref={ref} value={point.text} maxLength={3000} rows={1}
    className="min-h-[56px] resize-none overflow-hidden border-transparent bg-muted/30 text-base shadow-none focus-visible:border-input focus-visible:bg-background md:text-base"
    {...props} />;
};

const PersonDetailPage = () => {
  const { personId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [person, setPerson] = useState(null);
  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(typeof navigator === 'undefined' || navigator.onLine);
  const [topicsOpen, setTopicsOpen] = useState(true);
  const [topicsEditing, setTopicsEditing] = useState(false);
  const [topicsDraft, setTopicsDraft] = useState([]);
  const [topicsSaving, setTopicsSaving] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateDraft, setTemplateDraft] = useState([]);
  const [addedCategory, setAddedCategory] = useState(null);
  const addedInput = useRef(null);
  useLayoutEffect(() => {
    if (!addedCategory) return;
    addedInput.current?.scrollIntoView({ block: 'center' });
    addedInput.current?.focus({ preventScroll: true });
    setAddedCategory(null);
  }, [addedCategory]);
  const [templateSaving, setTemplateSaving] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deletePersonOpen, setDeletePersonOpen] = useState(false);
  const [savingEntryIds, setSavingEntryIds] = useState(() => new Set());
  const [failedEntryIds, setFailedEntryIds] = useState(() => new Set());
  const [pendingEntryIds, setPendingEntryIds] = useState(() => new Set());
  const [storageFailedEntryIds, setStorageFailedEntryIds] = useState(() => new Set());
  const timers = useRef(new Map());
  const inFlight = useRef(new Set());
  const queued = useRef(new Set());
  const pointInputs = useRef(new Map());
  const currentPerson = useRef(null);

  const setCurrentPerson = useCallback((next) => {
    currentPerson.current = next;
    setPerson(next);
  }, []);

  const applySettings = (updated) => {
    const next = { ...updated, entries: currentPerson.current.entries };
    setCurrentPerson(next);
    api.writeCache(`/api/people/${encodeURIComponent(personId)}`, next);
  };

  const persistEntry = useCallback(async (entryId) => {
    const entry = currentPerson.current?.entries.find((item) => item.id === entryId);
    if (!entry || !user?.id) return;
    if (inFlight.current.has(entryId)) {
      queued.current.add(entryId);
      return;
    }
    inFlight.current.add(entryId);
    setSavingEntryIds((items) => new Set(items).add(entryId));
    try {
      const pending = readPendingEntries(user.id, personId);
      if (pending.some((item) => item.id === entryId)) {
        await api.createPersonEntry(personId, { id: entry.id, created_at: entry.created_at });
        writePendingEntries(user.id, personId, readPendingEntries(user.id, personId).filter((item) => item.id !== entryId));
        setPendingEntryIds((items) => { const next = new Set(items); next.delete(entryId); return next; });
      }
      const saved = await api.updatePersonEntry(personId, entryId, entry.sections, entry.updated_at ?? null);
      const draft = readEntryDraft(user.id, personId, entryId);
      if (draft && JSON.stringify(draft.sections) === JSON.stringify(entry.sections)) {
        removeEntryDraft(user.id, personId, entryId);
      } else if (draft) {
        localStorage.setItem(draftKey(user.id, personId, entryId), JSON.stringify({ ...draft, updated_at: saved.updated_at }));
      }
      const current = currentPerson.current;
      const entries = current.entries.map((item) => item.id === entryId ? { ...item, updated_at: saved.updated_at } : item);
      setCurrentPerson({ ...current, entries });
      const path = `/api/people/${encodeURIComponent(personId)}`;
      const cached = api.readCache(path);
      if (cached) {
        api.writeCache(path, { ...cached, entries: [...cached.entries.filter((item) => item.id !== entryId), { ...entry, updated_at: saved.updated_at }] });
      }
      setFailedEntryIds((items) => { const next = new Set(items); next.delete(entryId); return next; });
      setStorageFailedEntryIds((items) => { const next = new Set(items); next.delete(entryId); return next; });
    } catch (error) {
      setFailedEntryIds((items) => new Set(items).add(entryId));
      if (error.status === 409) {
        queued.current.delete(entryId);
        toast.error(error.message);
      }
    } finally {
      inFlight.current.delete(entryId);
      setSavingEntryIds((items) => { const next = new Set(items); next.delete(entryId); return next; });
      if (queued.current.delete(entryId)) persistEntry(entryId);
    }
  }, [personId, setCurrentPerson, user?.id]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const loaded = await api.getPerson(personId);
        const pending = readPendingEntries(user?.id, personId);
        const knownIds = new Set(loaded.entries.map((entry) => entry.id));
        const combined = [...loaded.entries, ...pending.filter((entry) => !knownIds.has(entry.id))];
        const entries = combined.map((entry) => {
          const draft = readEntryDraft(user?.id, personId, entry.id);
          return draft?.sections ? { ...entry, sections: draft.sections, updated_at: draft.updated_at ?? null } : entry;
        });
        const recovered = entries.filter((entry, index) => entry.sections !== combined[index].sections);
        const next = { ...loaded, template_sections: cardTemplate(loaded.template_sections, loaded.categories_ordered), entries };
        if (!active) return;
        setCurrentPerson(next);
        setFailedEntryIds(new Set(recovered.map((entry) => entry.id)));
        setPendingEntryIds(new Set(pending.map((entry) => entry.id)));
        if (navigator.onLine) entries.filter((entry) => pending.some((item) => item.id === entry.id) || recovered.includes(entry))
          .forEach((entry) => persistEntry(entry.id));
      } catch (error) {
        if (active) toast.error(error.message || 'Не удалось загрузить записи');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
      timers.current.forEach((timer, entryId) => {
        window.clearTimeout(timer);
        if (navigator.onLine) persistEntry(entryId);
      });
      timers.current.clear();
    };
  }, [personId, persistEntry, setCurrentPerson, user?.id]);

  useEffect(() => {
    const onlineHandler = () => {
      setOnline(true);
      (currentPerson.current?.entries || []).forEach((entry) => {
        if (user?.id && (hasEntryDraft(user.id, personId, entry.id)
          || readPendingEntries(user.id, personId).some((item) => item.id === entry.id))) persistEntry(entry.id);
      });
    };
    const offlineHandler = () => setOnline(false);
    window.addEventListener('online', onlineHandler);
    window.addEventListener('offline', offlineHandler);
    return () => {
      window.removeEventListener('online', onlineHandler);
      window.removeEventListener('offline', offlineHandler);
    };
  }, [personId, persistEntry, user?.id]);

  const updateEntry = (entryId, update) => {
    const current = currentPerson.current;
    const existing = current.entries.find((item) => item.id === entryId);
    const entry = update(existing || { id: CARD_ID, created_at: new Date().toISOString(), sections: [] });
    const entries = existing ? current.entries.map((item) => item.id === entryId ? entry : item) : [entry, ...current.entries];
    setCurrentPerson({ ...current, entries });
    if (user?.id) {
      try {
        if (!existing) {
          const pending = [...readPendingEntries(user.id, personId), entry];
          if (!writePendingEntries(user.id, personId, pending)) throw new Error('Storage unavailable');
          setPendingEntryIds((items) => new Set(items).add(entry.id));
        }
        localStorage.setItem(draftKey(user.id, personId, entryId), JSON.stringify({
          sections: entry.sections, updated_at: entry.updated_at ?? null, savedAt: Date.now(),
        }));
        setStorageFailedEntryIds((items) => { const copy = new Set(items); copy.delete(entryId); return copy; });
      } catch {
        setStorageFailedEntryIds((items) => new Set(items).add(entryId));
      }
    }
    const previous = timers.current.get(entryId);
    if (previous) window.clearTimeout(previous);
    if (!navigator.onLine) {
      timers.current.delete(entryId);
      return;
    }
    timers.current.set(entryId, window.setTimeout(() => {
      timers.current.delete(entryId);
      persistEntry(entryId);
    }, 650));
  };

  const changeTopics = (index, value) => setTopicsDraft((items) => items.map((item, itemIndex) => itemIndex === index ? value : item));
  const saveTopics = async () => {
    setTopicsSaving(true);
    try {
      const updated = await api.updatePerson(personId, { discussion_topics: topicsDraft.map((topic) => topic.trim()).filter(Boolean) });
      applySettings(updated);
      setTopicsEditing(false);
      toast.success('Темы сохранены');
    } catch (error) { toast.error(error.message || 'Не удалось сохранить темы'); }
    finally { setTopicsSaving(false); }
  };

  const saveTemplate = async () => {
    const sections = templateDraft.map(({ id, label }) => ({ id, label: label.trim() }));
    if (sections.some(({ label }) => !label)) { toast.error('Укажите название каждой категории'); return; }
    if (new Set(sections.map(({ label }) => label.toLowerCase())).size !== sections.length) {
      toast.error('Названия категорий не должны повторяться');
      return;
    }
    const shareIds = templateDraft.filter(({ scope }) => scope === 'all').map(({ id }) => id);
    setTemplateSaving(true);
    try {
      const updated = await api.updatePerson(personId, { template_sections: sections, share_category_ids: shareIds });
      applySettings(updated);
      setTemplateOpen(false);
      toast.success('Категории обновлены');
    } catch (error) { toast.error(error.message || 'Не удалось сохранить категории'); }
    finally { setTemplateSaving(false); }
  };

  const saveContact = async (settings) => {
    const updated = await api.updatePerson(personId, settings);
    applySettings(updated);
    const people = api.readCache('/api/people');
    if (Array.isArray(people)) {
      api.writeCache('/api/people', people.map((item) => item.id === updated.id ? updated : item));
    }
    toast.success('Настройки сохранены');
  };

  const removePerson = async () => {
    await api.deletePerson(personId, user?.id);
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current.clear();
    navigate('/people', { replace: true });
  };

  const addPoint = (section, text = '') => {
    const id = makeId();
    const now = new Date().toISOString();
    updateEntry(CARD_ID, (entry) => changeSection(entry, section, (points) => [
      { id, text, created_at: now }, ...points,
    ], now));
    window.setTimeout(() => pointInputs.current.get(id)?.focus(), 0);
  };

  const changePoint = (section, point, text) => {
    const now = new Date().toISOString();
    updateEntry(point.entryId, (entry) => changeSection(entry, section, (points) => (
      points.map((item) => item.id === point.id ? { ...item, text } : item)
    ), now));
  };

  const removePoint = (section, point) => {
    updateEntry(point.entryId, (entry) => changeSection(entry, section, (points) => (
      points.filter((item) => item.id !== point.id)
    ), new Date().toISOString()));
  };

  if (loading) return <div className="min-h-screen bg-muted/25"><AppHeader /><main className="py-20 text-center text-sm text-muted-foreground">Загрузка…</main><BottomNav /></div>;
  if (!person) return <div className="min-h-screen bg-muted/25"><AppHeader /><main className="mx-auto max-w-lg px-4 py-16 text-center"><h1 className="font-semibold">Человек не найден</h1><Button className="mt-4" onClick={() => navigate('/people')}>К списку людей</Button></main><BottomNav /></div>;

  return (
    <div className="min-h-screen bg-muted/25 pb-24">
      <AppHeader onTitleClick={() => navigate('/groups')} />
      <div className="sticky top-[78px] z-30 border-b border-border/70 bg-background/95 backdrop-blur-md">
        <div className="mx-auto grid min-h-14 max-w-3xl grid-cols-[auto_1fr_auto] items-center gap-2 px-3 sm:px-4">
          <Button type="button" variant="ghost" size="icon" aria-label="Назад к людям" onClick={() => navigate('/people')}><ArrowLeft className="h-5 w-5" /></Button>
          <h1 className="truncate text-center text-lg font-semibold">{person.name}</h1>
          <div className="flex items-center">
            <Button type="button" variant="ghost" size="icon" aria-label="Настройки человека" title="Настройки человека" onClick={() => setSettingsOpen(true)}><Settings className="h-5 w-5" /></Button>
            <Button type="button" variant="ghost" size="icon" aria-label="Удалить человека" title="Удалить человека" onClick={() => setDeletePersonOpen(true)}><Trash2 className="h-4 w-4" /></Button>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-3xl px-4 py-5 sm:py-7">
        <section className="overflow-hidden rounded-2xl border border-primary/20 bg-card shadow-sm">
          <div className="flex items-center gap-2 px-4 py-3">
            <button type="button" onClick={() => setTopicsOpen((open) => !open)} aria-expanded={topicsOpen} className="flex min-w-0 flex-1 items-center gap-2 text-left font-semibold">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><UserRound className="h-4 w-4" /></span>
              <span className="min-w-0 whitespace-normal leading-tight">Темы для разговора</span>
              {topicsOpen ? <ChevronUp className="ml-auto h-4 w-4 text-muted-foreground" /> : <ChevronDown className="ml-auto h-4 w-4 text-muted-foreground" />}
            </button>
            {topicsOpen && !topicsEditing && <Button type="button" variant="ghost" size="icon" aria-label="Изменить темы" onClick={() => { setTopicsDraft([...person.discussion_topics]); setTopicsEditing(true); }}><Pencil className="h-4 w-4" /></Button>}
          </div>
          {topicsOpen && (
            <div className="border-t border-border/60 px-4 pb-4 pt-3">
              {topicsEditing ? (
                <div className="space-y-2">
                  {topicsDraft.map((topic, index) => (
                    <div key={`topic-${index}`} className="flex items-center gap-2">
                      <Input value={topic} maxLength={500} aria-label={`Тема ${index + 1}`} placeholder="Тема или важный момент" onChange={(event) => changeTopics(index, event.target.value)} />
                      <Button type="button" variant="ghost" size="icon" aria-label={`Удалить тему ${index + 1}`} onClick={() => setTopicsDraft((items) => items.filter((_, i) => i !== index))}><X className="h-4 w-4" /></Button>
                    </div>
                  ))}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button type="button" variant="outline" size="sm" onClick={() => setTopicsDraft((items) => [...items, ''])}><Plus className="mr-1.5 h-4 w-4" />Добавить тему</Button>
                    <div className="flex gap-2"><Button type="button" variant="ghost" size="sm" onClick={() => setTopicsEditing(false)}>Отмена</Button><Button type="button" size="sm" onClick={saveTopics} disabled={topicsSaving}>{topicsSaving ? 'Сохраняем…' : 'Сохранить'}</Button></div>
                  </div>
                </div>
              ) : person.discussion_topics.length ? (
                <ul className="space-y-2">{person.discussion_topics.map((topic, index) => <li key={`${index}-${topic}`} className="flex items-start gap-2 text-sm"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" /><span className="min-w-0 whitespace-pre-wrap">{topic}</span></li>)}</ul>
              ) : (
                <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground"><span>Добавьте темы, которые важно обсудить.</span><Button type="button" variant="outline" size="sm" onClick={() => { setTopicsDraft(['']); setTopicsEditing(true); }}><Plus className="mr-1 h-4 w-4" />Добавить</Button></div>
              )}
            </div>
          )}
        </section>

        <div className="mt-6 flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold">История общения</h2>
          <span className="text-right text-xs text-muted-foreground" role="status">
            {storageFailedEntryIds.size ? 'Не сохранено на устройстве' : !online ? 'Нет сети · на устройстве' :
              savingEntryIds.size ? 'Сохраняем…' : failedEntryIds.size ? 'Черновик на устройстве' :
              pendingEntryIds.size || timers.current.size ? 'Ожидает сохранения' : 'Сохранено'}
          </span>
        </div>
        <article className="mt-4 overflow-hidden rounded-2xl border border-border/70 bg-card px-4 shadow-sm" aria-label="Карточка общения">
          <div className="divide-y divide-border/60">
            {personCard(person).map((section) => (
              <section key={section.id} className="py-4" aria-label={section.label}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="min-w-0 break-words text-sm font-semibold">{section.label}</h3>
                  <NoteDate value={section.updated_at} label="Изменено" />
                </div>
                {section.points.length > 0 && <ul className="mt-2 space-y-2">
                  {section.points.map((point) => (
                    <li key={`${point.entryId}:${point.id}`} className="flex items-start gap-2">
                      <span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70" />
                      <div className="min-w-0 flex-1">
                        <ThesisField point={point} inputs={pointInputs} aria-label={`${section.label}: тезис`}
                          placeholder={isSummary(section) ? 'Итоговое резюме' : 'Одна отдельная мысль'}
                          onChange={(event) => changePoint(section, point, event.target.value)}
                        />
                      </div>
                      <div className="flex shrink-0 flex-col items-center">
                        <Button type="button" variant="ghost" size="icon" aria-label={`Удалить тезис из раздела ${section.label}`} title="Удалить тезис" onClick={() => removePoint(section, point)}><X className="h-4 w-4" /></Button>
                        <NoteDate value={point.created_at} label="Добавлено" />
                      </div>
                    </li>
                  ))}
                </ul>}
                {isSummary(section) ? !section.points.length && (
                  <Textarea aria-label="Итоговое резюме" placeholder="Итоговое резюме" value="" maxLength={3000} rows={2}
                    className="mt-2 text-base md:text-base" onChange={(event) => addPoint(section, event.target.value)} />
                ) : (
                  <Button type="button" variant="ghost" size="sm" onClick={() => addPoint(section)} aria-label={`Добавить тезис: ${section.label}`} className="mt-1 h-8 px-2 text-primary"><Plus className="mr-1 h-4 w-4" />Тезис</Button>
                )}
              </section>
            ))}
          </div>
        </article>

        <Button type="button" variant="outline" className="mt-6 w-full" onClick={() => { setTemplateDraft(person.template_sections.map((item) => ({ ...item }))); setTemplateOpen(true); }}><Pencil className="mr-2 h-4 w-4" />Настроить категории</Button>
      </main>
      <BottomNav />

      <Dialog open={templateOpen} onOpenChange={setTemplateOpen}>
        <DialogContent className="flex max-h-[calc(100dvh-1rem)] max-w-lg flex-col gap-3 p-4 sm:p-6 top-[max(0.5rem,env(safe-area-inset-top))] translate-y-0 sm:top-1/2 sm:-translate-y-1/2">
          <DialogHeader><DialogTitle>Категории</DialogTitle><DialogDescription className="break-words">{person.name}</DialogDescription></DialogHeader>
          <div className="min-h-0 space-y-2 overflow-y-auto">
            {templateDraft.map((section, index) => (
              <div key={section.id} className="space-y-2">
                <div className="flex items-center gap-1">
                  <Input ref={section.id === addedCategory ? addedInput : undefined} value={section.label} maxLength={80} aria-label={`Категория ${index + 1}`} placeholder="Название категории"
                    className="min-w-0 flex-1 text-base md:text-base" disabled={templateSaving}
                    onChange={(event) => setTemplateDraft((items) => items.map((item, i) => i === index ? { ...item, label: event.target.value } : item))} />
                  <Button type="button" variant="ghost" size="icon" className="shrink-0" title="Выше" aria-label={`Выше: ${section.label || index + 1}`}
                    disabled={!index || templateSaving} onClick={() => setTemplateDraft((items) => moveCategory(items, index, -1))}><ArrowUp className="h-4 w-4" /></Button>
                  <Button type="button" variant="ghost" size="icon" className="shrink-0" title="Ниже" aria-label={`Ниже: ${section.label || index + 1}`}
                    disabled={index === templateDraft.length - 1 || templateSaving} onClick={() => setTemplateDraft((items) => moveCategory(items, index, 1))}><ArrowDown className="h-4 w-4" /></Button>
                  <Button type="button" variant="ghost" size="icon" className="shrink-0" title="Удалить категорию" aria-label={`Удалить категорию ${section.label || index + 1}`}
                    disabled={templateSaving || isSummary(section) || section.id === 'other' || person.shared_category_ids?.includes(section.id) ||
                      person.entries.some((entry) => entry.sections.some((item) => item.id === section.id && item.points.length))}
                    onClick={() => setTemplateDraft((items) => items.filter((_, i) => i !== index))}><X className="h-4 w-4" /></Button>
                </div>
                {section.scope && <select aria-label="Для кого добавить категорию" value={section.scope}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-base" disabled={templateSaving}
                  onChange={(event) => setTemplateDraft((items) => items.map((item, i) => i === index ? { ...item, scope: event.target.value } : item))}>
                  <option value="person">Только для этого человека</option>
                  <option value="all">Для всех людей</option>
                </select>}
              </div>
            ))}
          </div>
          <Button type="button" variant="outline" size="sm" disabled={templateDraft.length >= 30 || templateSaving}
            onClick={() => {
              const id = makeId();
              setAddedCategory(id);
              setTemplateDraft((items) => appendCategory(items, id));
            }}><Plus className="mr-1.5 h-4 w-4" />Добавить категорию</Button>
          <DialogFooter><Button type="button" variant="ghost" onClick={() => setTemplateOpen(false)} disabled={templateSaving}>Отмена</Button><Button type="button" onClick={saveTemplate} disabled={templateSaving}>{templateSaving ? 'Сохраняем…' : 'Сохранить'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {settingsOpen && <PersonContactDialog person={person} onSave={saveContact} onClose={() => setSettingsOpen(false)} />}

      {deletePersonOpen && <PersonDeleteDialog person={person} onDelete={removePerson} onClose={() => setDeletePersonOpen(false)} />}
    </div>
  );
};

export default PersonDetailPage;
