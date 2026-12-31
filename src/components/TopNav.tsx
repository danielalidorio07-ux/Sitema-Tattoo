import {
  BadgeDollarSign,
  CalendarDays,
  LogOut,
  Plus,
  Settings,
  Users,
  Wallet,
} from 'lucide-react';
import { NavigationTab, StudioSettings } from '../types';

interface TopNavProps {
  activeTab: NavigationTab;
  onSelectTab: (tab: NavigationTab) => void;
  settings: StudioSettings;
  pendingDepositsCount: number;
  onOpenSettings: () => void;
  onLogout: () => void;
  onNewAppointment: () => void;
}

const ARTIST_AVATAR = '/src/assets/images/studio_artist_avatar_1798669734772.jpg';

const NAV_ITEMS: Array<{
  id: NavigationTab;
  label: string;
  icon: typeof CalendarDays;
}> = [
  { id: 'calendar', label: 'Agenda', icon: CalendarDays },
  { id: 'deposits', label: 'Caixa Tattoo', icon: BadgeDollarSign },
  { id: 'clients', label: 'Clientes', icon: Users },
  { id: 'finance', label: 'Financeiro Pessoal', icon: Wallet },
];

export function TopNav({
  activeTab,
  onSelectTab,
  settings,
  pendingDepositsCount,
  onOpenSettings,
  onLogout,
  onNewAppointment,
}: TopNavProps) {
  const getCount = (id: NavigationTab): number => {
    if (id === 'deposits') return pendingDepositsCount;
    return 0;
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#25252C] bg-[#0F0F12]/95 backdrop-blur-sm">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Studio brand mark */}
        <button
          type="button"
          onClick={() => onSelectTab('calendar')}
          className="flex items-center gap-2.5 text-left group whitespace-nowrap shrink-0"
        >
          <span
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center border border-[#D4AF37]/50 bg-[#1D190F] text-[#D4AF37] font-display text-sm font-semibold"
          >
            {settings.studioName.trim().charAt(0).toUpperCase() || 'M'}
          </span>
          <span className="font-display text-[16px] sm:text-[17px] font-semibold tracking-tight text-[#F5F3EE] group-hover:text-[#D4AF37] transition-colors">
            {settings.studioName}
          </span>
        </button>

        {/* Desktop top navigation tabs */}
        <nav
          aria-label="Navegação principal"
          className="hidden md:flex items-center gap-1 h-full"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const count = getCount(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative h-full inline-flex items-center gap-2 px-3.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                  isActive
                    ? 'text-[#D4AF37] border-[#D4AF37]'
                    : 'text-[#A6A29A] border-transparent hover:text-[#F5F3EE]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-[#D4AF37]' : 'text-[#78746C]'
                  }`}
                />
                <span>{item.label}</span>
                {count > 0 && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      isActive ? 'text-[#E5C35A]' : 'text-[#78746C]'
                    }`}
                  >
                    ({count})
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenSettings}
            title="Configurações e Pix"
            aria-label="Configurações e Pix"
            className="inline-flex items-center gap-2 p-1 pr-2 rounded-full border border-[#25252C] bg-[#141418] hover:border-[#D4AF37]/40 transition-colors shrink-0"
          >
            <div className="h-7 w-7 shrink-0 overflow-hidden rounded-full border border-[#D4AF37]/40 bg-[#1B1B20] flex items-center justify-center">
              <img
                src={ARTIST_AVATAR}
                alt={settings.artistName}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            </div>
            <Settings className="h-3.5 w-3.5 text-[#A6A29A]" />
          </button>

          <button
            type="button"
            onClick={onLogout}
            title="Sair"
            aria-label="Sair"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#25252C] bg-[#141418] text-[#A6A29A] hover:text-[#F87171] hover:border-[#F87171]/40 transition-colors shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onNewAppointment}
            className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold bg-[#D4AF37] text-[#0B0B0D] hover:bg-[#E5C35A] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Novo agendamento</span>
            <span className="sm:hidden">Agendar</span>
          </button>
        </div>
      </div>

      {/* Mobile / narrow top navigation strip (no hamburger drawer) */}
      <nav
        aria-label="Navegação principal móvel"
        className="md:hidden border-t border-[#25252C] bg-[#0B0B0D]/80 px-2 overflow-x-auto"
      >
        <div className="flex items-center justify-between gap-1 min-w-max">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const count = getCount(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                  isActive
                    ? 'text-[#D4AF37] border-[#D4AF37]'
                    : 'text-[#A6A29A] border-transparent hover:text-[#F5F3EE]'
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    isActive ? 'text-[#D4AF37]' : 'text-[#78746C]'
                  }`}
                />
                <span>{item.label}</span>
                {count > 0 && (
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      isActive ? 'text-[#E5C35A]' : 'text-[#78746C]'
                    }`}
                  >
                    ({count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
