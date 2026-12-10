import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../api/client';
import { AppHeader } from '../components/AppHeader';
import { BottomNav } from '../components/BottomNav';
import { ManageCategories } from '../components/ManageCategories';
import { normalizeQuestionSets } from '../utils/questionSets';
import { toast } from 'sonner';

const ADMIN_EMAILS = ['info@biz-vip.ru'];

export const MyQuestionsPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const hasAccess = ADMIN_EMAILS.includes((user?.email || '').toLowerCase()) || user?.subscription_active === true;
  const [groups, setGroups] = useState([]);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [categories, setCategories] = useState([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let cancelled = false;

    if (!hasAccess) {
      setLoading(false);
      return () => { cancelled = true; };
    }

    const loadQuestionSets = async () => {
      setLoading(true);
      setLoadError(false);
      setEditorOpen(false);

      try {
        const loadedGroups = await api.getGroups();
        if (cancelled) return;

        setGroups(loadedGroups);
        const activeGroup = loadedGroups.find((group) => !group.is_archived) || loadedGroups[0];
        if (!activeGroup) {
          setSelectedGroup(null);
          setCategories([]);
          return;
        }

        const config = await api.getGroupQuestionConfig(activeGroup.id);
        if (cancelled) return;

        setSelectedGroup(activeGroup);
        setCategories(normalizeQuestionSets(config.categories || []));
        setEditorOpen(true);
      } catch (error) {
        if (!cancelled) {
          setLoadError(true);
          toast.error(error.message || 'Не удалось загрузить наборы вопросов');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadQuestionSets();
    return () => { cancelled = true; };
  }, [hasAccess, reloadCount]);

  const persistCategories = async (updated) => {
    const normalized = normalizeQuestionSets(updated);
    const config = await api.updateGroupQuestionCategories(selectedGroup.id, normalized);
    setCategories(normalizeQuestionSets(config.categories || []));
    toast.success('Мои вопросы обновлены');
  };

  const addToAllGroups = async (newSet) => {
    await Promise.all(groups.map(async (group) => {
      const config = group.id === selectedGroup.id ? { categories } : await api.getGroupQuestionConfig(group.id);
      return api.updateGroupQuestionCategories(group.id, [...normalizeQuestionSets(config.categories || []), newSet]);
    }));
    const config = await api.getGroupQuestionConfig(selectedGroup.id);
    setCategories(normalizeQuestionSets(config.categories || []));
    toast.success('Набор добавлен во все разговоры');
  };

  return (
    <div className="min-h-screen bg-muted/25 pb-24">
      <AppHeader onTitleClick={() => navigate('/groups')} />
      <main className="mx-auto max-w-2xl px-4 py-6">
        {!hasAccess ? (
          <div className="mt-6 rounded-2xl border border-border/70 bg-card p-6 text-center shadow-sm">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-primary/10 text-primary"><LockKeyhole className="h-6 w-6" /></span>
            <h2 className="mt-4 font-semibold">Раздел доступен по подписке</h2>
            <p className="mt-2 text-sm text-muted-foreground">Создание своих наборов и вопросов доступно администратору и пользователям с активной подпиской.</p>
          </div>
        ) : loading ? (
          <div className="flex min-h-24 items-center justify-center" role="status" aria-label="Загрузка наборов вопросов">
            <span className="h-8 w-8 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
          </div>
        ) : loadError ? (
          <div className="mt-6 rounded-xl border border-border/70 bg-card p-5 text-center shadow-sm">
            <p className="text-sm text-muted-foreground">Не удалось открыть настройки наборов.</p>
            <button type="button" onClick={() => setReloadCount((count) => count + 1)} className="mt-3 text-sm font-semibold text-primary hover:underline">
              Повторить
            </button>
          </div>
        ) : !selectedGroup ? (
          <div className="mt-6 rounded-xl border border-border/70 bg-card p-5 text-center shadow-sm">
            <p className="text-sm text-muted-foreground">Сначала создайте разговор.</p>
            <button type="button" onClick={() => navigate('/groups')} className="mt-3 text-sm font-semibold text-primary hover:underline">
              К разговорам
            </button>
          </div>
        ) : null}
      </main>
      <BottomNav />
      {selectedGroup && <ManageCategories categories={categories} onUpdate={persistCategories} activeGroupId={selectedGroup.id} allGroups={groups} onUpdateForAllGroups={addToAllGroups} open={editorOpen} onOpenChange={(open) => { setEditorOpen(open); if (!open) navigate('/settings', { replace: true }); }} trigger={null} />}
    </div>
  );
};

export default MyQuestionsPage;
