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
  const isMainAdmin = ADMIN_EMAILS.includes((user?.email || '').toLowerCase());
  const hasAccess = isMainAdmin || user?.subscription_active === true;
  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [loadedSets, setLoadedSets] = useState(null);
  const [setsError, setSetsError] = useState(null);
  const [setsReload, setSetsReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let cancelled = false;

    if (!hasAccess) {
      setLoading(false);
      return () => { cancelled = true; };
    }

    const loadGroups = async () => {
      setLoading(true);
      setLoadError(false);
      try {
        const loadedGroups = await api.getGroups();
        if (!cancelled) setGroups(loadedGroups);
      } catch (error) {
        if (!cancelled) {
          setLoadError(true);
          toast.error(error.message || 'Не удалось загрузить наборы вопросов');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadGroups();
    return () => { cancelled = true; };
  }, [hasAccess, reloadCount]);

  const editableGroups = groups.filter(({ current_user_role }) => current_user_role === 'host');
  const selectedGroup = editableGroups.find(({ id }) => id === selectedGroupId);
  const categories = loadedSets?.id === selectedGroupId ? loadedSets.categories : [];
  const loadSetsFailed = setsError === selectedGroupId;

  useEffect(() => {
    if (!hasAccess || !selectedGroupId) return;
    let cancelled = false;
    api.getGroupQuestionConfig(selectedGroupId)
      .then((config) => {
        if (!cancelled) setLoadedSets({ id: selectedGroupId, categories: normalizeQuestionSets(config.categories) });
      })
      .catch(() => { if (!cancelled) setSetsError(selectedGroupId); });
    return () => { cancelled = true; };
  }, [hasAccess, selectedGroupId, setsReload]);

  const selectGroup = (id) => {
    setSelectedGroupId(id);
    setLoadedSets(null);
    setSetsError(null);
  };

  const persistCategories = async (updated) => {
    if (!selectedGroup || loadedSets?.id !== selectedGroup.id) throw new Error('Выберите разговор.');
    const normalized = normalizeQuestionSets(updated);
    const contentShape = (set) => set && ({
      id: set.id,
      name: set.name,
      subcategories: set.subcategories.map(({ id, name, questions, questionIds }) => ({ id, name, questions, questionIds })),
    });
    const previousGlobal = categories.find((set) => set.id === 'set_for_parents');
    const updatedGlobal = normalized.find((set) => set.id === 'set_for_parents');
    if (isMainAdmin && JSON.stringify(contentShape(previousGlobal)) !== JSON.stringify(contentShape(updatedGlobal))) {
      await api.updateGlobalParentQuestionSet(updatedGlobal);
    }
    let config;
    try {
      config = await api.updateGroupQuestionCategories(selectedGroup.id, normalized);
    } catch (error) {
      if (isMainAdmin && JSON.stringify(contentShape(previousGlobal)) !== JSON.stringify(contentShape(updatedGlobal))) {
        const refreshed = await api.getGroupQuestionConfig(selectedGroup.id).catch(() => null);
        if (refreshed) setLoadedSets({ id: selectedGroup.id, categories: normalizeQuestionSets(refreshed.categories) });
        throw new Error('Общий набор сохранён, но настройки разговора не обновились. Перезагрузите раздел и проверьте выбор тем.');
      }
      throw error;
    }
    setLoadedSets({ id: selectedGroup.id, categories: normalizeQuestionSets(config.categories) });
    toast.success('Мои вопросы обновлены');
  };

  const createSet = async (newSet, destination) => {
    const targets = destination === 'all' ? editableGroups : editableGroups.filter(({ id }) => id === destination);
    if (!targets.length) throw new Error('Выберите разговор, которым вы управляете.');

    const results = await Promise.allSettled(targets.map(async (group) => {
      const config = await api.getGroupQuestionConfig(group.id);
      const existingSets = normalizeQuestionSets(config.categories);
      const updated = await api.updateGroupQuestionCategories(group.id, [...existingSets.filter(({ id }) => id !== newSet.id), newSet]);
      return { id: group.id, categories: normalizeQuestionSets(updated.categories) };
    }));
    const selectedResult = results.find((result) => result.status === 'fulfilled' && result.value.id === selectedGroupId);
    if (selectedResult) setLoadedSets(selectedResult.value);
    const failed = results.filter((result) => result.status === 'rejected');
    if (failed.length === 1 && targets.length === 1) throw failed[0].reason;
    if (failed.length) throw new Error(`Сохранено: ${targets.length - failed.length} из ${targets.length}. Нажмите «Создать» ещё раз, чтобы повторить без дубликатов.`);
    if (destination !== 'all' && destination !== selectedGroupId) {
      setSelectedGroupId(destination);
      setLoadedSets(results[0].value);
      setSetsError(null);
    }
    toast.success(destination === 'all' ? 'Набор добавлен во все доступные разговоры' : `Набор создан в разговоре «${targets[0].name}»`);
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
        ) : !editableGroups.length ? (
          <div className="mt-6 rounded-xl border border-border/70 bg-card p-5 text-center shadow-sm">
            <p className="text-sm text-muted-foreground">{groups.length ? 'Редактировать наборы можно только в разговорах, которыми вы управляете.' : 'Сначала создайте разговор.'}</p>
            <button type="button" onClick={() => navigate('/groups')} className="mt-3 text-sm font-semibold text-primary hover:underline">
              К разговорам
            </button>
          </div>
        ) : null}
      </main>
      <BottomNav />
      {hasAccess && !loading && !loadError && !!editableGroups.length && (
        <ManageCategories
          categories={categories}
          onUpdate={persistCategories}
          onCreateSet={createSet}
          groups={editableGroups}
          selectedGroup={selectedGroup}
          onSelectGroup={selectGroup}
          loadingSets={!!selectedGroup && loadedSets?.id !== selectedGroup.id && !loadSetsFailed}
          loadSetsFailed={loadSetsFailed}
          onReloadSets={() => { setSetsError(null); setSetsReload((count) => count + 1); }}
          canManageGlobalSet={isMainAdmin}
          open
          onOpenChange={(open) => { if (!open) navigate('/settings', { replace: true }); }}
          trigger={null}
        />
      )}
    </div>
  );
};

export default MyQuestionsPage;
