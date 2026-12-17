import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../api/client';
import { AppHeader } from '../components/AppHeader';
import { BottomNav } from '../components/BottomNav';
import { ManageCategories } from '../components/ManageCategories';
import { toast } from 'sonner';

export const MyQuestionsPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [library, setLibrary] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (!user?.id) return;
    let alive = true;
    api.getQuestionLibrary()
      .then((data) => { if (alive) setLibrary(data); })
      .catch(() => { if (alive) setLoadError(true); });
    return () => { alive = false; };
  }, [user?.id, reloadCount]);

  const refresh = async () => {
    try {
      setLibrary(await api.getQuestionLibrary());
    } catch {
      toast.error('Не удалось обновить список наборов. Откройте раздел заново.');
    }
  };

  const createSet = async (draft) => {
    const { question_set } = await api.createLibraryQuestionSet(draft);
    setLibrary((current) => ({
      ...current,
      sets: [...current.sets.filter(({ key }) => key !== question_set.id), {
        key: question_set.id, kind: 'personal', question_set, group_ids: [],
      }],
    }));
  };

  const updateSet = async (record, questionSet) => {
    try {
      const updated = await api.updateLibraryQuestionSet(record, questionSet);
      if (record.kind === 'legacy') await refresh();
      else setLibrary((current) => ({
        ...current,
        sets: current.sets.map((entry) => entry.key === record.key ? { ...entry, question_set: updated.question_set } : entry),
      }));
      toast.success('Изменения сохранены');
    } catch (error) {
      if (error.status === 409) await refresh();
      throw error;
    }
  };

  const deleteSet = async (record) => {
    try {
      await api.deleteLibraryQuestionSet(record);
      setLibrary((current) => ({ ...current, sets: current.sets.filter(({ key }) => key !== record.key) }));
      toast.success('Набор удалён');
    } catch (error) {
      if (error.status === 409) await refresh();
      throw error;
    }
  };

  const attachSet = async (key, groups) => {
    await api.attachLibraryQuestionSet(key, groups);
    await refresh();
    toast.success('Набор подключён');
  };

  return (
    <div className="min-h-screen bg-muted/25 pb-24">
      <AppHeader onTitleClick={() => navigate('/groups')} />
      <main className="mx-auto max-w-2xl px-4 py-6">
        {loadError ? (
          <div className="mt-6 rounded-xl border bg-card p-5 text-center">
            <p role="alert" className="text-sm text-muted-foreground">Не удалось загрузить библиотеку вопросов.</p>
            <button type="button" onClick={() => { setLoadError(false); setReloadCount((count) => count + 1); }} className="mt-3 text-sm font-semibold text-primary hover:underline">
              Повторить
            </button>
          </div>
        ) : !library && (
          <div className="flex min-h-24 items-center justify-center" role="status" aria-label="Загрузка наборов">
            <span className="h-8 w-8 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
          </div>
        )}
      </main>
      <BottomNav />
      {library && (
        <ManageCategories
          entries={library.sets}
          groups={library.conversations}
          onCreateSet={createSet}
          onUpdate={updateSet}
          onDeleteSet={deleteSet}
          onAttachSet={attachSet}
          onOpenChange={(open) => { if (!open) navigate('/settings', { replace: true }); }}
        />
      )}
    </div>
  );
};

export default MyQuestionsPage;
