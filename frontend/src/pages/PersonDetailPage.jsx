import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronDown, ChevronUp, Plus, Pencil, Trash2, UserRound, X } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { AppHeader } from '../components/AppHeader';
import { BottomNav } from '../components/BottomNav';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../components/ui/alert-dialog';
import { toast } from 'sonner';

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
const formatDate = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Дата не указана';
  return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'full', timeStyle: 'short' }).format(date);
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
  const [templateSaving, setTemplateSaving] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameSaving, setRenameSaving] = useState(false);
  const [deletePersonOpen, setDeletePersonOpen] = useState(false);
  const [deleteEntryId, setDeleteEntryId] = useState(null);
  const [savingEntryIds, setSavingEntryIds] = useState(() => new Set());
  const [failedEntryIds, setFailedEntryIds] = useState(() => new Set());
  const [pendingEntryIds, setPendingEntryIds] = useState(() => new Set());
  const [storageFailedEntryIds, setStorageFailedEntryIds] = useState(() => new Set());
  const timers = useRef(new Map());
  const pointInputs = useRef(new Map());
  const currentPerson = useRef(null);

  const setCurrentPerson = useCallback((next) => {
    currentPerson.current = next;
    setPerson(next);
  }, []);

  const persistEntry = useCallback(async (entryId) => {
    const current = currentPerson.current;
    const entry = current?.entries?.find((item) => item.id === entryId);
    if (!entry || !user?.id) return;
    setSavingEntryIds((items) => new Set(items).add(entryId));
    try {
      const pending = readPendingEntries(user.id, personId);
      if (pending.some((item) => item.id === entryId)) {
        await api.createPersonEntry(personId, { id: entry.id, created_at: entry.created_at });
        writePendingEntries(user.id, personId, pending.filter((item) => item.id !== entryId));
      }
      await api.updatePersonEntry(personId, entryId, entry.sections);
      const draft = readEntryDraft(user.id, personId, entryId);
      if (draft && JSON.stringify(draft.sections) === JSON.stringify(entry.sections)) removeEntryDraft(user.id, personId, entryId);
      setFailedEntryIds((items) => { const next = new Set(items); next.delete(entryId); return next; });
      setPendingEntryIds((items) => { const next = new Set(items); next.delete(entryId); return next; });
      setStorageFailedEntryIds((items) => { const next = new Set(items); next.delete(entryId); return next; });
    } catch (error) {
      setFailedEntryIds((items) => new Set(items).add(entryId));
    } finally {
      setSavingEntryIds((items) => { const next = new Set(items); next.delete(entryId); return next; });
    }
  }, [personId, user?.id]);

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
          return draft?.sections ? { ...entry, sections: draft.sections } : entry;
        });
        const recovered = entries.filter((entry, index) => entry.sections !== combined[index].sections);
        const next = { ...loaded, entries: entries.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)) };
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
      timers.current.forEach((timer) => window.clearTimeout(timer));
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
    const next = {
      ...currentPerson.current,
      entries: currentPerson.current.entries.map((entry) => entry.id === entryId ? update(entry) : entry),
    };
    setCurrentPerson(next);
    const entry = next.entries.find((item) => item.id === entryId);
    if (user?.id) {
      try {
        localStorage.setItem(draftKey(user.id, personId, entryId), JSON.stringify({ sections: entry.sections, savedAt: Date.now() }));
        setStorageFailedEntryIds((items) => { const copy = new Set(items); copy.delete(entryId); return copy; });
      } catch {
        setStorageFailedEntryIds((items) => new Set(items).add(entryId));
      }
    }
    const previous = timers.current.get(entryId);
    if (previous) window.clearTimeout(previous);
    timers.current.set(entryId, window.setTimeout(() => {
      timers.current.delete(entryId);
      persistEntry(entryId);
    }, 650));
  };

  const createEntry = async () => {
    const now = new Date().toISOString();
    const entry = {
      id: makeId(),
      created_at: now,
      sections: person.template_sections.map((section) => ({ ...section, points: [] })),
    };
    if (!online) {
      if (!user?.id) { toast.error('Не удалось сохранить запись на этом устройстве'); return; }
      if (!writePendingEntries(user.id, personId, [...readPendingEntries(user.id, personId), entry])) {
        toast.error('Недостаточно места на устройстве для сохранения записи');
        return;
      }
      setCurrentPerson({ ...currentPerson.current, entries: [entry, ...currentPerson.current.entries] });
      setPendingEntryIds((items) => new Set(items).add(entry.id));
      toast.success('Запись сохранена на устройстве и отправится при подключении');
      return;
    }
    try {
      const saved = await api.createPersonEntry(personId, { id: entry.id, created_at: entry.created_at });
      const next = { ...currentPerson.current, entries: [saved, ...currentPerson.current.entries] };
      setCurrentPerson(next);
    } catch (error) {
      toast.error(error.message || 'Не удалось создать запись');
    }
  };

  const changeTopics = (index, value) => setTopicsDraft((items) => items.map((item, itemIndex) => itemIndex === index ? value : item));
  const saveTopics = async () => {
    setTopicsSaving(true);
    try {
      const updated = await api.updatePerson(personId, { discussion_topics: topicsDraft.map((topic) => topic.trim()).filter(Boolean) });
      setCurrentPerson(updated);
      setTopicsEditing(false);
      toast.success('Темы сохранены');
    } catch (error) { toast.error(error.message || 'Не удалось сохранить темы'); }
    finally { setTopicsSaving(false); }
  };

  const saveTemplate = async () => {
    const sections = templateDraft.map((section) => ({ ...section, label: section.label.trim() })).filter((section) => section.label);
    if (!sections.length) { toast.error('Оставьте хотя бы один раздел шаблона'); return; }
    setTemplateSaving(true);
    try {
      const updated = await api.updatePerson(personId, { template_sections: sections });
      setCurrentPerson(updated);
      setTemplateOpen(false);
      toast.success('Шаблон обновлён. Существующие записи не изменились.');
    } catch (error) { toast.error(error.message || 'Не удалось сохранить шаблон'); }
    finally { setTemplateSaving(false); }
  };

  const saveName = async () => {
    setRenameSaving(true);
    try {
      const updated = await api.updatePerson(personId, { name: renameDraft.trim() });
      setCurrentPerson(updated);
      setRenameOpen(false);
    } catch (error) { toast.error(error.message || 'Не удалось изменить имя'); }
    finally { setRenameSaving(false); }
  };

  const removePerson = async () => {
    try {
      await api.deletePerson(personId);
      if (user?.id) {
        try {
          const prefix = `pro_people_note_draft_v1:${user.id}:${personId}:`;
          Object.keys(localStorage).filter((key) => key.startsWith(prefix)).forEach((key) => localStorage.removeItem(key));
          localStorage.removeItem(pendingEntryKey(user.id, personId));
        } catch { /* Removing the server record is still authoritative. */ }
      }
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current.clear();
      navigate('/people', { replace: true });
      toast.success('Человек и его заметки удалены');
    } catch (error) { toast.error(error.message || 'Не удалось удалить человека'); }
  };

  const removeEntry = async () => {
    if (!deleteEntryId) return;
    try {
      await api.deletePersonEntry(personId, deleteEntryId);
      if (user?.id) removeEntryDraft(user.id, personId, deleteEntryId);
      if (user?.id) writePendingEntries(user.id, personId, readPendingEntries(user.id, personId).filter((entry) => entry.id !== deleteEntryId));
      const timer = timers.current.get(deleteEntryId);
      if (timer) window.clearTimeout(timer);
      timers.current.delete(deleteEntryId);
      const next = { ...currentPerson.current, entries: currentPerson.current.entries.filter((entry) => entry.id !== deleteEntryId) };
      setCurrentPerson(next);
      setDeleteEntryId(null);
    } catch (error) { toast.error(error.message || 'Не удалось удалить запись'); }
  };

  const addPoint = (entryId, sectionId) => {
    const pointId = makeId();
    updateEntry(entryId, (entry) => ({
      ...entry,
      sections: entry.sections.map((section) => section.id === sectionId
        ? { ...section, points: [...section.points, { id: pointId, text: '' }] }
        : section),
    }));
    window.setTimeout(() => pointInputs.current.get(pointId)?.focus(), 0);
  };

  const changePoint = (entryId, sectionId, pointId, text) => updateEntry(entryId, (entry) => ({
    ...entry,
    sections: entry.sections.map((section) => section.id === sectionId
      ? { ...section, points: section.points.map((point) => point.id === pointId ? { ...point, text } : point) }
      : section),
  }));

  const removePoint = (entryId, sectionId, pointId) => updateEntry(entryId, (entry) => ({
    ...entry,
    sections: entry.sections.map((section) => section.id === sectionId
      ? { ...section, points: section.points.filter((point) => point.id !== pointId) }
      : section),
  }));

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
            <Button type="button" variant="ghost" size="icon" aria-label="Переименовать человека" title="Переименовать" onClick={() => { setRenameDraft(person.name); setRenameOpen(true); }}><Pencil className="h-4 w-4" /></Button>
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

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-xl font-bold tracking-tight">История общения</h2><p className="mt-1 text-sm text-muted-foreground">Новые записи появляются сверху</p></div>
          <Button type="button" onClick={createEntry} className="h-11 rounded-xl"><Plus className="mr-2 h-4 w-4" />Новая запись</Button>
        </div>
        {!online && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Нет интернета. Новые записи и тезисы сохраняются на этом устройстве и синхронизируются при подключении.</p>}
        <div className="mt-4 space-y-4">
          {!person.entries.length ? (
            <div className="rounded-2xl border border-dashed border-border bg-card/60 px-5 py-10 text-center">
              <p className="font-semibold">Записей пока нет</p><p className="mt-1 text-sm text-muted-foreground">Создайте первую запись после общения или начните заполнять её прямо сейчас.</p>
            </div>
          ) : person.entries.map((entry) => (
            <article key={entry.id} className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm">
              <header className="flex items-start justify-between gap-3 border-b border-border/60 px-4 py-3">
                <div><h3 className="font-semibold">{formatDate(entry.created_at)}</h3><p className="mt-0.5 text-xs text-muted-foreground">{savingEntryIds.has(entry.id) ? 'Сохраняем…' : storageFailedEntryIds.has(entry.id) ? 'Не сохранено на устройстве' : pendingEntryIds.has(entry.id) ? 'На устройстве · ждёт подключения' : failedEntryIds.has(entry.id) ? 'Черновик сохранён на устройстве' : 'Сохранено'}</p></div>
                <Button type="button" variant="ghost" size="icon" aria-label={`Удалить запись от ${formatDate(entry.created_at)}`} title="Удалить запись" onClick={() => setDeleteEntryId(entry.id)}><Trash2 className="h-4 w-4" /></Button>
              </header>
              <div className="divide-y divide-border/60 px-4">
                {entry.sections.map((section) => (
                  <section key={section.id} className="py-4">
                    <h4 className="text-sm font-semibold text-foreground">{section.label}</h4>
                    {section.points.length > 0 && <ul className="mt-2 space-y-2">
                      {section.points.map((point) => (
                        <li key={point.id} className="flex items-start gap-2">
                          <span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70" />
                          <Textarea ref={(node) => { if (node) pointInputs.current.set(point.id, node); else pointInputs.current.delete(point.id); }} value={point.text} maxLength={3000} rows={2} aria-label={`${section.label}: тезис`} placeholder="Одна отдельная мысль" onChange={(event) => changePoint(entry.id, section.id, point.id, event.target.value)} className="min-h-[52px] resize-y border-transparent bg-muted/30 text-sm shadow-none focus-visible:border-input focus-visible:bg-background" />
                          <Button type="button" variant="ghost" size="icon" aria-label={`Удалить тезис из раздела ${section.label}`} title="Удалить тезис" onClick={() => removePoint(entry.id, section.id, point.id)}><X className="h-4 w-4" /></Button>
                        </li>
                      ))}
                    </ul>}
                    <Button type="button" variant="ghost" size="sm" onClick={() => addPoint(entry.id, section.id)} className="mt-1 h-8 px-2 text-primary"><Plus className="mr-1 h-4 w-4" />Тезис</Button>
                  </section>
                ))}
              </div>
            </article>
          ))}
        </div>

        <Button type="button" variant="outline" className="mt-6 w-full" onClick={() => { setTemplateDraft(person.template_sections.map((item) => ({ ...item }))); setTemplateOpen(true); }}><Pencil className="mr-2 h-4 w-4" />Настроить шаблон записей</Button>
      </main>
      <BottomNav />

      <Dialog open={templateOpen} onOpenChange={setTemplateOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] max-w-lg overflow-y-auto top-[max(0.5rem,env(safe-area-inset-top))] translate-y-0 sm:top-1/2 sm:-translate-y-1/2">
          <DialogHeader><DialogTitle>Шаблон записей</DialogTitle><DialogDescription>Изменения применятся к новым записям. История останется прежней.</DialogDescription></DialogHeader>
          <div className="space-y-2">
            {templateDraft.map((section, index) => <div key={section.id} className="flex items-center gap-2"><Input value={section.label} maxLength={80} aria-label={`Раздел шаблона ${index + 1}`} onChange={(event) => setTemplateDraft((items) => items.map((item, i) => i === index ? { ...item, label: event.target.value } : item))} /><Button type="button" variant="ghost" size="icon" aria-label={`Удалить раздел ${section.label || index + 1}`} onClick={() => setTemplateDraft((items) => items.filter((_, i) => i !== index))}><X className="h-4 w-4" /></Button></div>)}
            <Button type="button" variant="outline" size="sm" onClick={() => setTemplateDraft((items) => [...items, { id: makeId(), label: '' }])}><Plus className="mr-1.5 h-4 w-4" />Добавить раздел</Button>
          </div>
          <DialogFooter><Button type="button" variant="ghost" onClick={() => setTemplateOpen(false)}>Отмена</Button><Button type="button" onClick={saveTemplate} disabled={templateSaving}>{templateSaving ? 'Сохраняем…' : 'Сохранить шаблон'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent className="max-w-md"><DialogHeader><DialogTitle>Изменить имя</DialogTitle><DialogDescription>Существующие записи и тезисы сохранятся.</DialogDescription></DialogHeader><Input value={renameDraft} maxLength={120} aria-label="Имя человека" onChange={(event) => setRenameDraft(event.target.value)} /><DialogFooter><Button type="button" variant="ghost" onClick={() => setRenameOpen(false)}>Отмена</Button><Button type="button" onClick={saveName} disabled={!renameDraft.trim() || renameSaving}>{renameSaving ? 'Сохраняем…' : 'Сохранить'}</Button></DialogFooter></DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleteEntryId)} onOpenChange={(open) => { if (!open) setDeleteEntryId(null); }}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Удалить запись?</AlertDialogTitle><AlertDialogDescription>Её тезисы будут удалены без возможности восстановления.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Отмена</AlertDialogCancel><AlertDialogAction onClick={(event) => { event.preventDefault(); removeEntry(); }}>Удалить запись</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={deletePersonOpen} onOpenChange={setDeletePersonOpen}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Удалить {person.name}?</AlertDialogTitle><AlertDialogDescription>Все темы и записи этого человека будут удалены без возможности восстановления.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Отмена</AlertDialogCancel><AlertDialogAction onClick={(event) => { event.preventDefault(); removePerson(); }}>Удалить человека</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default PersonDetailPage;
