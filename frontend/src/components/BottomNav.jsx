import React from 'react';
import { MessageCircle, Settings, UsersRound } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';

const TABS = [
  { label: 'Разговоры', path: '/groups', icon: MessageCircle },
  { label: 'Люди', path: '/people', icon: UsersRound },
  { label: 'Настройки', path: '/settings', icon: Settings },
];

export const BottomNav = () => {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-border/70 bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md" aria-label="Основная навигация">
      <div className="mx-auto grid h-16 max-w-lg grid-cols-3">
        {TABS.map(({ label, path, icon: Icon }) => {
          const active = path === '/groups'
            ? location.pathname === '/groups' || location.pathname.startsWith('/group/') || location.pathname === '/new-conversation'
            : path === '/people'
              ? location.pathname.startsWith('/people')
              : location.pathname.startsWith('/settings') || location.pathname === '/profile';
          return (
            <button
              key={path}
              type="button"
              onClick={() => navigate(path)}
              className="group flex min-w-0 items-center justify-center rounded-lg px-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground"
              aria-current={active ? 'page' : undefined}
            >
              <span className={`flex h-12 w-full flex-col items-center justify-center gap-0.5 rounded-lg transition-colors ${active ? 'bg-[#2d6597] text-white dark:bg-[#94c6f2] dark:text-[#112c45]' : 'text-muted-foreground group-hover:bg-muted group-hover:text-foreground'}`}>
                <Icon className="h-5 w-5" strokeWidth={active ? 2.5 : 1.9} aria-hidden="true" />
                <span>{label}</span>
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default BottomNav;
