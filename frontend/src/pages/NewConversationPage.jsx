import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckSquare, Copy, Save, UserPlus } from 'lucide-react';
import { api } from '../api/client';
import { AppHeader } from '../components/AppHeader';
import { BottomNav } from '../components/BottomNav';
import { CategorySelector } from '../components/CategorySelector';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { normalizeQuestionSets } from '../utils/questionSets';
import { toast } from 'sonner';

const copyText = async (text) => {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const field = document.createElement('textarea');
  field.value = text;
  document.body.appendChild(field);
  field.select();
  document.execCommand('copy');
  field.remove();
};

export const NewConversationPage = () => {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [group, setGroup] = useState(null);
  const [creating, setCreating] = useState(false);
  const [savingThemes, setSavingThemes] = useState(false);
  const [categories, setCategories] = useState([]);
  const [themesOpen, setThemesOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invite, setInvite] = useState(null);

  const ensureGroup = async () => {
    if (group) return group;
    if (!name.trim()) {
      toast.error('Укажите название разговора');
      return null;
    }
    setCreating(true);
    try {
      const created = await api.createGroup(name.trim());
      setGroup(created);
      return created;
    } catch (error) {
      toast.error(error.message || 'Не удалось создать разговор');
      return null;
    } finally {
      setCreating(false);
    }
  };

  const handleInvite = async () => {
    const current = await ensureGroup();
    if (!current) return;
    try {
      const data = await api.createInvite(current.id);
      setInvite(data);
      setInviteOpen(true);
    } catch (error) {
      toast.error(error.message || 'Не удалось создать приглашение');
    }
  };

  const handleThemes = async () => {
    const current = await ensureGroup();
    if (!current) return;
    try {
      const config = await api.getGroupQuestionConfig(current.id, true);
      setCategories(normalizeQuestionSets(config.categories || []));
      setThemesOpen(true);
    } catch (error) {
      toast.error(error.message || 'Не удалось загрузить наборы вопросов');
    }
  };

  const updateThemes = async (updated) => {
    const normalized = normalizeQuestionSets(updated);
    setSavingThemes(true);
    try {
      const config = await api.updateGroupQuestionCategories(group.id, normalized);
      setCategories(normalizeQuestionSets(config.categories || []));
      toast.success('Темы сохранены');
    } catch (error) {
      toast.error(error.message || 'Не удалось сохранить темы');
    } finally {
      setSavingThemes(false);
    }
  };

  const startConversation = async () => {
    const current = await ensureGroup();
    if (current) navigate(`/group/${current.id}`);
  };

  const saveConversation = async () => {
    const current = await ensureGroup();
    if (!current) return;
    toast.success('Разговор сохранён');
    navigate('/groups');
  };

  const inviteLink = invite?.invite_url ? new URL(invite.invite_url, window.location.origin).toString() : '';

  const copyInviteCode = async () => {
    if (!invite?.invite_code) return;
    try {
      await copyText(invite.invite_code);
      toast.success('Код скопирован');
    } catch (error) {
      toast.error('Не удалось скопировать код');
    }
  };

  const copyInviteLink = async () => {
    if (!inviteLink) return;
    try {
      await copyText(inviteLink);
      toast.success('Ссылка скопирована');
    } catch (error) {
      toast.error('Не удалось скопировать ссылку');
    }
  };

  return (
    <div className="min-h-screen bg-muted/25 pb-24">
      <AppHeader onTitleClick={() => navigate('/groups')} />
      <main className="mx-auto max-w-xl px-4 py-7">
        <div className="rounded-2xl border border-border/70 bg-card p-5 text-center shadow-sm sm:p-7">
          <p className="text-sm font-semibold text-primary">Новый разговор</p>
          <h1 className="mt-2 text-2xl font-bold">Как назовём разговор?</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            <span className="block">Название — единственное</span>
            <span className="block">обязательное поле.</span>
          </p>
          <label className="mt-6 block text-center text-sm font-semibold" htmlFor="conversation-name">Название</label>
          <Input id="conversation-name" value={name} onChange={(event) => setName(event.target.value)} disabled={Boolean(group)} maxLength={80} autoFocus className="mt-2 h-12 text-center" placeholder="Мама / Анна / Друзья" />

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <Button type="button" variant="outline" className="h-12 justify-center" onClick={handleThemes} disabled={creating || savingThemes}><CheckSquare className="mr-2 h-5 w-5" />Выбрать темы</Button>
            <Button type="button" variant="outline" className="h-12 justify-center" onClick={handleInvite} disabled={creating || savingThemes}><UserPlus className="mr-2 h-5 w-5" />Пригласить участников</Button>
          </div>
          <Button type="button" variant="outline" className="mt-6 h-12 w-full rounded-xl text-base" onClick={saveConversation} disabled={creating || savingThemes || !name.trim()}>
            <Save className="mr-2 h-5 w-5" />Сохранить
          </Button>
          <Button type="button" className="mt-3 h-12 w-full rounded-xl text-base" onClick={startConversation} disabled={creating || savingThemes || !name.trim()}>
            {creating ? 'Создаём…' : savingThemes ? 'Сохраняем темы…' : 'Начать разговор'}
          </Button>
        </div>
      </main>
      <BottomNav />

      <CategorySelector categories={categories} onUpdate={updateThemes} open={themesOpen} onOpenChange={setThemesOpen} trigger={null} />
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Пригласить в разговор</DialogTitle><DialogDescription><span className="block">Отправьте эту ссылку тому,</span><span className="block">кого хотите пригласить.</span></DialogDescription></DialogHeader>
          <button type="button" onClick={copyInviteCode} className="flex w-full items-center justify-center gap-2 rounded-xl border bg-muted/40 p-3 text-sm font-semibold tracking-wide transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label={`Скопировать код ${invite?.invite_code || ''}`}>
            <span>Код: {invite?.invite_code}</span><Copy className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </button>
          <Button onClick={copyInviteLink}><Copy className="mr-2 h-4 w-4" />Скопировать ссылку</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default NewConversationPage;
