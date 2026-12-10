import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, CircleHelp, Download, FileQuestion, LogOut, MessageCircleQuestion, UserRound } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { AppHeader } from '../components/AppHeader';
import { BottomNav } from '../components/BottomNav';
import { InstructionsDialog } from '../components/InstructionsDialog';
import { SupportDialog } from '../components/SupportDialog';
import { InstallAppButtons, InstallAppGuideDialog } from '../components/InstallAppGuide';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { toast } from 'sonner';

const SettingRow = ({ icon: Icon, title, description, onClick, tone = 'default' }) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${tone === 'danger' ? 'text-destructive' : ''}`}
  >
    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone === 'danger' ? 'bg-destructive/10' : 'bg-primary/10 text-primary'}`}>
      <Icon className="h-5 w-5" />
    </span>
    <span className="min-w-0 flex-1">
      <span className="block font-semibold">{title}</span>
      {description && <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">{description}</span>}
    </span>
    {tone !== 'danger' && <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />}
  </button>
);

export const SettingsPage = () => {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { installed, canPrompt, install } = usePwaInstall();
  const [supportOpen, setSupportOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [installPlatform, setInstallPlatform] = useState(null);

  const handleInstall = (platform) => setInstallPlatform(platform);

  const handleNativeInstall = async () => {
    try {
      const accepted = await install();
      if (accepted) toast.success('Установка начата');
      return accepted;
    } catch (error) {
      toast.error(error.message || 'Не удалось начать установку');
      return false;
    }
  };

  return (
    <div className="min-h-screen bg-muted/25 pb-24">
      <AppHeader onTitleClick={() => navigate('/groups')} />
      <main className="mx-auto max-w-2xl px-4 py-6">
        <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm divide-y divide-border/60">
          <SettingRow icon={CircleHelp} title="Инструкция" description="Как пользоваться" onClick={() => setHelpOpen(true)} />
          <SettingRow icon={MessageCircleQuestion} title="Поддержка" description="Контакты и помощь" onClick={() => setSupportOpen(true)} />
          <SettingRow icon={FileQuestion} title="Вопросы" description="Наборы и темы общения" onClick={() => navigate('/settings/questions')} />
          <SettingRow icon={UserRound} title="Про вас" description="Ваши данные и контакты" onClick={() => navigate('/profile')} />
        </section>

        {!installed && (
          <section className="mt-5 rounded-2xl border border-primary/20 bg-card p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><Download className="h-5 w-5" /></span>
              <div>
                <h2 className="font-semibold">Скачать PWA-приложение</h2>
                <p className="text-sm text-muted-foreground">Быстрый доступ с экрана телефона</p>
              </div>
            </div>
            <div className="mt-4">
              <InstallAppButtons onSelect={handleInstall} />
            </div>
          </section>
        )}

        <button type="button" onClick={() => { logout(); navigate('/login'); }} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-destructive hover:bg-destructive/5">
          <LogOut className="h-4 w-4" />Выйти из аккаунта
        </button>
      </main>
      <BottomNav />

      <SupportDialog open={supportOpen} onOpenChange={setSupportOpen} trigger={null} />
      <InstructionsDialog open={helpOpen} onOpenChange={setHelpOpen} trigger={null} />
      <InstallAppGuideDialog
        platform={installPlatform}
        onOpenChange={(open) => { if (!open) setInstallPlatform(null); }}
        canPrompt={canPrompt}
        onInstall={handleNativeInstall}
      />
    </div>
  );
};

export default SettingsPage;
