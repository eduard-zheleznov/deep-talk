import React, { useEffect, useState } from 'react';
import { Apple, Bot, Check, Download, X } from 'lucide-react';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogClose,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { toast } from 'sonner';

const BROWSERS = {
  iphone: ['Safari', 'Chrome', 'Яндекс Браузер', 'Edge', 'Firefox', 'Другой'],
  android: ['Chrome', 'Samsung Internet', 'Яндекс Браузер', 'Edge', 'Firefox', 'Другой'],
};

const DEFAULT_BROWSER = { iphone: 'Safari', android: 'Chrome' };

const STEPS = {
  iphone: {
    Safari: [
      ['Нажмите кнопку', '«Поделиться»'],
      ['Если список свёрнут, нажмите', '«Показать больше»'],
      ['Выберите пункт', '«На экран „Домой“»'],
      ['В правом верхнем углу нажмите', '«Добавить»'],
    ],
    Chrome: [
      ['Нажмите такую кнопку', '«Поделиться»'],
      ['После этого такую кнопку', 'с надписью «Показать больше»'],
      ['Потом такую кнопку', '«Добавить на экран „Домой“»'],
      ['Остаётся лишь нажать на', 'синюю кнопку «Добавить»'],
    ],
    'Яндекс Браузер': [
      ['В меню Умной строки выберите', '«Добавить ярлык на телефон»'],
      ['Затем нажмите', '«Добавить на экран „Домой“»'],
      ['В правом верхнем углу нажмите', '«Добавить»'],
    ],
    Edge: [
      ['В меню Edge нажмите', '«Поделиться»'],
      ['Если список свёрнут, нажмите', '«Показать больше»'],
      ['Выберите пункт', '«На экран „Домой“»'],
      ['В правом верхнем углу нажмите', '«Добавить»'],
    ],
    Firefox: [
      ['В адресной строке Firefox нажмите', '«Поделиться»'],
      ['Если список свёрнут, нажмите', '«Показать больше»'],
      ['Выберите пункт', '«На экран „Домой“»'],
      ['В правом верхнем углу нажмите', '«Добавить»'],
    ],
    'Другой': [
      ['Откройте меню', '«Поделиться»'],
      ['Если список свёрнут, нажмите', '«Показать больше»'],
      ['Выберите пункт', '«На экран „Домой“»'],
      ['В правом верхнем углу нажмите', '«Добавить»'],
    ],
  },
  android: {
    Chrome: [
      ['Нажмите', '«Меню»'],
      ['Выберите пункт', '«Установить и создать ярлык»'],
      ['Нажмите кнопку', '«Установить»'],
    ],
    'Samsung Internet': [
      ['На нижней панели нажмите', '«Меню»'],
      ['Выберите пункт', '«Добавить страницу в»'],
      ['Затем выберите', '«Главный экран»'],
      ['Подтвердите действие', '«Добавить» или «Установить»'],
    ],
    'Яндекс Браузер': [
      ['Нажмите', '«Меню»'],
      ['Выберите пункт', '«Добавить ярлык на рабочий стол»'],
      ['В системном окне нажмите', '«Добавить»'],
    ],
    Edge: [
      ['На нижней панели нажмите', '«Меню»'],
      ['Выберите пункт', '«Добавить на телефон»'],
      ['Подтвердите действие', '«Добавить» или «Установить»'],
    ],
    Firefox: [
      ['Нажмите', '«Меню»'],
      ['Выберите пункт', '«Установить»'],
      ['Добавьте значок на экран', '«Добавить автоматически»'],
    ],
    'Другой': [
      ['Нажмите', '«Меню»'],
      ['Найдите подходящий пункт', '«Установить» или «Добавить на главный экран»'],
      ['В системном окне нажмите', '«Добавить»'],
    ],
  },
};

export const InstallAppButtons = ({ onSelect, compact = false }) => (
  <div className={`grid grid-cols-2 ${compact ? 'gap-2' : 'gap-3'}`}>
    <Button
      type="button"
      variant="outline"
      className={`${compact ? 'h-11' : 'h-14'} rounded-xl bg-background`}
      onClick={() => onSelect('iphone')}
      aria-label="Установка на iPhone"
    >
      <Apple className={compact ? 'h-5 w-5' : 'mr-2 h-6 w-6'} />
      <span>iPhone</span>
    </Button>
    <Button
      type="button"
      variant="outline"
      className={`${compact ? 'h-11' : 'h-14'} rounded-xl bg-background`}
      onClick={() => onSelect('android')}
      aria-label="Установка на Android"
    >
      <Bot className={compact ? 'h-5 w-5' : 'mr-2 h-6 w-6'} />
      <span>Android</span>
    </Button>
  </div>
);

export const InstallAppGuideDialog = ({
  platform,
  onOpenChange,
  canPrompt = false,
  onInstall,
}) => {
  const [browser, setBrowser] = useState(DEFAULT_BROWSER[platform] || DEFAULT_BROWSER.iphone);
  const platformName = platform === 'android' ? 'Android' : 'iPhone';
  const steps = STEPS[platform]?.[browser] || STEPS.iphone[DEFAULT_BROWSER.iphone];

  useEffect(() => {
    setBrowser(DEFAULT_BROWSER[platform] || DEFAULT_BROWSER.iphone);
  }, [platform]);

  const handleNativeInstall = async () => {
    const accepted = await onInstall?.();
    if (accepted) onOpenChange(false);
  };

  return (
    <Dialog open={Boolean(platform)} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(88dvh,44rem)] w-[calc(100vw-2rem)] max-w-lg flex-col gap-0 overflow-hidden p-0">
        <DialogClose asChild>
          <button
            type="button"
            className="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label="Закрыть инструкцию"
          >
            <X className="h-4 w-4" />
          </button>
        </DialogClose>
        <DialogHeader className="shrink-0 border-b border-border/70 px-5 py-5 pr-12 text-left sm:px-6">
          <p className="text-sm font-medium text-primary">{platformName}</p>
          <DialogTitle className="mt-1 text-xl">Просто сделайте это шаг за шагом</DialogTitle>
          <DialogDescription className="mt-1">(это займёт примерно 30 секунд)</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <label className="mb-2 block text-sm font-medium" htmlFor="install-browser">
            Выберите ваш браузер
          </label>
          <Select value={browser} onValueChange={setBrowser}>
            <SelectTrigger id="install-browser" className="h-12 rounded-xl bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {BROWSERS[platform]?.map((item) => (
                <SelectItem key={item} value={item}>{item}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <ol className="mt-5 space-y-3" aria-live="polite">
            {steps.map(([lead, action], index) => (
              <li key={`${browser}-${index}`} className="flex items-start gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                  {index + 1}
                </span>
                <p className="min-w-0 pt-1 text-sm leading-relaxed text-muted-foreground">
                  {lead} <strong className="font-semibold text-foreground">{action}</strong>
                </p>
              </li>
            ))}
          </ol>

          <p className="mt-5 text-sm leading-relaxed text-muted-foreground">
            Если что-то не получается, просто смените браузер.
          </p>
        </div>

        <div className="shrink-0 border-t border-border/70 bg-background px-5 py-4 sm:px-6">
          {platform === 'android' && canPrompt && onInstall && (
            <Button type="button" className="mb-2 h-11 w-full" onClick={handleNativeInstall}>
              <Download className="h-4 w-4" />
              Установить автоматически
            </Button>
          )}
          <Button type="button" variant="outline" className="h-11 w-full" onClick={() => onOpenChange(false)}>
            <Check className="h-4 w-4" />
            Понятно
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export const InstallAppPromo = () => {
  const { installed, canPrompt, install } = usePwaInstall();
  const [platform, setPlatform] = useState(null);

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

  if (installed) return null;

  return (
    <>
      <section className="mt-5 rounded-xl border border-primary/20 bg-card p-4 shadow-sm">
        <h2 className="mb-3 text-center font-semibold">Установить приложение</h2>
        <InstallAppButtons onSelect={setPlatform} />
      </section>
      <InstallAppGuideDialog
        platform={platform}
        onOpenChange={(open) => { if (!open) setPlatform(null); }}
        canPrompt={canPrompt}
        onInstall={handleNativeInstall}
      />
    </>
  );
};
