import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Plus,
  Check,
  Search,
} from 'lucide-react';
import { Appointment, Client, StudioSettings } from '../types';
import { DatePickerPopover } from './DatePickerPopover';
import {
  addDays,
  buildWhatsAppUrl,
  DEPOSIT_STATUS_LABELS,
  formatCurrency,
  formatDateBR,
  formatDateISO,
  formatEndTime,
  formatMonthYear,
  formatWeekdayLong,
  getDebtBalance,
  getPaidBalanceAmount,
  parseISODate,
  PAYMENT_METHOD_LABELS,
  STATUS_LABELS,
} from '../utils/format';

type CalendarMode = 'week' | 'day' | 'month';

interface CalendarViewProps {
  appointments: Appointment[];
  clients: Client[];
  settings: StudioSettings;
  onNewAppointment: (date?: string, time?: string) => void;
  onEditAppointment: (apt: Appointment) => void;
  onOpenPayment: (apt: Appointment, mode: 'deposit' | 'balance') => void;
  onLogWhatsApp: (apt: Appointment, client: Client, message: string) => void;
}

const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const START_HOUR = 8;
const END_HOUR = 21; // exclusive end -> labels 08:00 through 20:00, total 13 hours grid
const HOUR_HEIGHT = 64; // px per hour -> 3h tattoo = 192px tall
const HOURS = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i);
const GRID_TOTAL_HEIGHT = HOURS.length * HOUR_HEIGHT;

function statusTextColor(status: Appointment['status']): string {
  switch (status) {
    case 'confirmado':
      return 'text-[#4ADE80]';
    case 'concluido':
      return 'text-[#D4AF37]';
    case 'cancelado':
    case 'falta':
      return 'text-[#F87171]';
    default:
      return 'text-[#A6A29A]';
  }
}

function getMinutesFromStart(timeStr: string): number {
  const [hh, mm] = timeStr.split(':').map(Number);
  return (hh || 0) * 60 + (mm || 0) - START_HOUR * 60;
}

interface PositionedEvent {
  apt: Appointment;
  topPx: number;
  heightPx: number;
  lane: number;
  totalLanes: number;
}

function computePositionedEvents(
  dayAppointments: Appointment[],
  hourHeight = HOUR_HEIGHT,
): PositionedEvent[] {
  const sorted = [...dayAppointments].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const raw = sorted.map((apt) => {
    const startMin = getMinutesFromStart(apt.startTime);
    const durationMin = Math.max(30, Math.round(apt.durationHours * 60));
    const clampedStart = Math.max(0, startMin);
    const clampedEnd = Math.min(HOURS.length * 60, startMin + durationMin);
    return {
      apt,
      startMin: clampedStart,
      endMin: Math.max(clampedStart + 30, clampedEnd),
      topPx: (clampedStart / 60) * hourHeight,
      heightPx: Math.max(
        hourHeight >= 56 ? 34 : 28,
        ((Math.max(clampedStart + 30, clampedEnd) - clampedStart) / 60) * hourHeight,
      ),
      lane: 0,
      totalLanes: 1,
    };
  });

  // Simple overlap lane grouping
  const active: typeof raw = [];
  for (const item of raw) {
    for (let i = active.length - 1; i >= 0; i--) {
      if (active[i].endMin <= item.startMin) active.splice(i, 1);
    }
    const usedLanes = new Set(active.map((a) => a.lane));
    let lane = 0;
    while (usedLanes.has(lane)) lane++;
    item.lane = lane;
    active.push(item);
    const maxLanes = active.reduce((m, a) => Math.max(m, a.lane + 1), 1);
    active.forEach((a) => {
      a.totalLanes = Math.max(a.totalLanes, maxLanes);
    });
  }

  return raw.map(({ apt, topPx, heightPx, lane, totalLanes }) => ({
    apt,
    topPx,
    heightPx,
    lane,
    totalLanes,
  }));
}

const MONTH_DAY_COL_WIDTH = 136; // px per day column in scrollable Month timeline

export function CalendarView({
  appointments,
  clients,
  settings,
  onNewAppointment,
  onEditAppointment,
  onOpenPayment,
  onLogWhatsApp,
}: CalendarViewProps) {
  const now = new Date();
  const todayStr = formatDateISO(now);
  const currentTimeMinutes = now.getHours() * 60 + now.getMinutes() - START_HOUR * 60;
  const showCurrentTimeLine =
    currentTimeMinutes >= 0 && currentTimeMinutes <= HOURS.length * 60;
  const currentTimeTopPx = (currentTimeMinutes / 60) * HOUR_HEIGHT;

  // Default to Google Calendar-style week view showing hourly axis on left
  const [mode, setMode] = useState<CalendarMode>('week');
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [cursorYear, setCursorYear] = useState<number>(now.getFullYear());
  const [cursorMonth, setCursorMonth] = useState<number>(now.getMonth());
  const [search, setSearch] = useState('');
  const monthScrollRef = useRef<HTMLDivElement | null>(null);

  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);

  const filteredAppointments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return appointments
      .filter((a) => a.status !== 'cancelado')
      .filter((a) => {
        if (!q) return true;
        const c = clientMap.get(a.clientId);
        return (
          a.title.toLowerCase().includes(q) ||
          (c?.name || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  }, [appointments, clientMap, search]);

  const byDate = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const apt of filteredAppointments) {
      const list = map.get(apt.date) || [];
      list.push(apt);
      map.set(apt.date, list);
    }
    return map;
  }, [filteredAppointments]);

  const countsByDate = useMemo(() => {
    const map = new Map<string, number>();
    byDate.forEach((list, date) => map.set(date, list.length));
    return map;
  }, [byDate]);

  const handleSelectDateSynced = (iso: string) => {
    setSelectedDate(iso);
    const d = parseISODate(iso);
    setCursorYear(d.getFullYear());
    setCursorMonth(d.getMonth());
  };

  // Full list of days in the current month for the horizontal Month timeline
  const monthDays = useMemo(() => {
    const lastDay = new Date(cursorYear, cursorMonth + 1, 0).getDate();
    return Array.from({ length: lastDay }, (_, i) => {
      const d = new Date(cursorYear, cursorMonth, i + 1);
      return {
        iso: formatDateISO(d),
        label: WEEKDAYS_SHORT[d.getDay()],
        dayNumber: i + 1,
      };
    });
  }, [cursorYear, cursorMonth]);

  // Auto-scroll Month timeline so the selected day sits cleanly in view next to the sticky hour column
  useEffect(() => {
    if (mode !== 'month' || !monthScrollRef.current) return;
    const dayIndex = monthDays.findIndex((md) => md.iso === selectedDate);
    if (dayIndex < 0) {
      monthScrollRef.current.scrollLeft = 0;
      return;
    }
    const container = monthScrollRef.current;
    const targetLeft = Math.max(0, (dayIndex - 1) * MONTH_DAY_COL_WIDTH);
    container.scrollTo({ left: targetLeft, behavior: 'smooth' });
  }, [mode, selectedDate, monthDays]);

  // Week days around selectedDate
  const weekDays = useMemo(() => {
    const base = parseISODate(selectedDate);
    const start = new Date(base);
    start.setDate(base.getDate() - base.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return {
        iso: formatDateISO(d),
        label: WEEKDAYS_SHORT[i],
        dayNumber: d.getDate(),
      };
    });
  }, [selectedDate]);

  // Month KPIs
  const currentMonthPrefix = `${cursorYear}-${String(cursorMonth + 1).padStart(2, '0')}`;
  const monthStats = useMemo(() => {
    const inMonth = appointments.filter(
      (a) => a.date.startsWith(currentMonthPrefix) && a.status !== 'cancelado',
    );
    const revenue = inMonth.reduce((sum, a) => sum + a.totalPrice, 0);
    const depositsPaid = inMonth
      .filter((a) => a.depositStatus === 'pago')
      .reduce((sum, a) => sum + a.depositAmount, 0);
    const depositsPending = inMonth
      .filter((a) => a.depositStatus === 'pendente')
      .reduce((sum, a) => sum + a.depositAmount, 0);
    return { count: inMonth.length, revenue, depositsPaid, depositsPending };
  }, [appointments, currentMonthPrefix]);

  const handleNavigate = (direction: -1 | 1) => {
    if (mode === 'month') {
      const next = new Date(cursorYear, cursorMonth + direction, 1);
      setCursorYear(next.getFullYear());
      setCursorMonth(next.getMonth());
    } else if (mode === 'week') {
      handleSelectDateSynced(addDays(selectedDate, direction * 7));
    } else {
      handleSelectDateSynced(addDays(selectedDate, direction));
    }
  };

  const handleGoToday = () => {
    handleSelectDateSynced(todayStr);
  };

  const sendQuickWhatsApp = (apt: Appointment) => {
    const client = clientMap.get(apt.clientId);
    if (!client) return;
    const remaining = getDebtBalance(apt);
    const sessionLabel = apt.title ? `sessão de ${apt.title}` : 'sessão';
    const msg = apt.balancePaid
      ? `Olá, ${client.name.split(' ')[0]}! Lembrando sua ${sessionLabel} no ${settings.studioName} em ${formatDateBR(apt.date)} às ${apt.startTime}. Valor já quitado. Endereço: ${settings.studioAddress}.`
      : apt.depositStatus === 'pendente' && apt.depositAmount > 0
        ? `Oi, ${client.name.split(' ')[0]}! Confirmando sua ${sessionLabel} no dia ${formatDateBR(apt.date)} às ${apt.startTime}. O sinal de ${formatCurrency(apt.depositAmount)} ainda está pendente. Chave Pix: ${settings.pixKey}.`
        : `Olá, ${client.name.split(' ')[0]}! Lembrando sua ${sessionLabel} no ${settings.studioName} em ${formatDateBR(apt.date)} às ${apt.startTime}. Saldo restante no dia: ${formatCurrency(remaining)}. Endereço: ${settings.studioAddress}.`;
    const anchor = document.createElement('a');
    anchor.href = buildWhatsAppUrl(client.phone, msg);
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.click();
    onLogWhatsApp(apt, client, msg);
  };

  const selectedDayAppointments = byDate.get(selectedDate) || [];
  const selectedDayPositioned = useMemo(
    () => computePositionedEvents(selectedDayAppointments, HOUR_HEIGHT),
    [selectedDayAppointments],
  );

  const titleText =
    mode === 'month'
      ? formatMonthYear(cursorYear, cursorMonth)
      : mode === 'week'
        ? `${formatDateBR(weekDays[0].iso).slice(0, 5)} – ${formatDateBR(weekDays[6].iso)}`
        : formatWeekdayLong(selectedDate);

  const renderAgendaSidePanel = () => (
    <div className="rounded-lg border border-[#25252C] bg-[#141418] p-5 space-y-4">
      <div className="space-y-2.5 pb-4 border-b border-[#25252C]">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs text-[#D4AF37]">Agenda do dia</div>
          <button
            type="button"
            onClick={() => onNewAppointment(selectedDate, '14:00')}
            aria-label="Novo agendamento neste dia"
            className="p-1.5 rounded-md border border-[#D4AF37]/40 bg-[#1D190F] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0B0B0D] transition-colors shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        <DatePickerPopover
          selectedDate={selectedDate}
          onSelectDate={handleSelectDateSynced}
          countsByDate={countsByDate}
        />
      </div>

      {selectedDayAppointments.length === 0 ? (
        <div className="py-10 text-center space-y-3">
          <p className="text-sm text-[#A6A29A]">Nenhuma sessão marcada para este dia.</p>
          <button
            type="button"
            onClick={() => onNewAppointment(selectedDate, '14:00')}
            className="px-4 py-2 text-xs font-semibold bg-[#D4AF37] text-[#0B0B0D] hover:bg-[#E5C35A] rounded-md transition-colors"
          >
            Agendar neste dia
          </button>
        </div>
      ) : (
        <div className="space-y-4 divide-y divide-[#25252C]">
          {selectedDayAppointments.map((apt, idx) => {
            const client = clientMap.get(apt.clientId);
            const debt = getDebtBalance(apt);
            const paidBalance = getPaidBalanceAmount(apt);
            const isFullUpfront = apt.balancePaid && apt.depositStatus !== 'pago';
            return (
              <div key={apt.id} className={idx > 0 ? 'pt-4 space-y-2.5' : 'space-y-2.5'}>
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onEditAppointment(apt)}
                    className="text-left group min-w-0"
                  >
                    <div className="font-mono text-xs text-[#D4AF37] tabular-nums">
                      {apt.startTime} – {formatEndTime(apt.startTime, apt.durationHours)} ·{' '}
                      {apt.durationHours}h
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-[#F5F3EE] group-hover:text-[#D4AF37] transition-colors truncate">
                      {client?.name || 'Cliente'}
                    </div>
                    {apt.title && (
                      <div className="text-xs text-[#A6A29A] truncate">{apt.title}</div>
                    )}
                  </button>
                  <span className={`text-xs whitespace-nowrap ${statusTextColor(apt.status)}`}>
                    {STATUS_LABELS[apt.status]}
                  </span>
                </div>

                <div className="space-y-1 text-[11px] font-mono tabular-nums pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#78746C]">Total</span>
                    <span className="text-[#F5F3EE] font-medium">
                      {formatCurrency(apt.totalPrice)}
                    </span>
                  </div>

                  {isFullUpfront ? (
                    <div className="text-[#4ADE80]">
                      Valor total pago
                      {apt.balancePaidAt ? ` em ${formatDateBR(apt.balancePaidAt)}` : ''}
                      {apt.balanceMethod ? ` (${PAYMENT_METHOD_LABELS[apt.balanceMethod]})` : ''}
                    </div>
                  ) : (
                    <>
                      <div
                        className={
                          apt.depositStatus === 'pago' ? 'text-[#D4AF37]' : 'text-[#A6A29A]'
                        }
                      >
                        {apt.depositStatus === 'pago' ? (
                          <>
                            Sinal: {formatCurrency(apt.depositAmount)}
                            {apt.depositPaidAt ? ` · ${formatDateBR(apt.depositPaidAt)}` : ''}
                            {apt.depositMethod
                              ? ` (${PAYMENT_METHOD_LABELS[apt.depositMethod]})`
                              : ''}
                          </>
                        ) : (
                          `Sinal: ${DEPOSIT_STATUS_LABELS[apt.depositStatus]} (${formatCurrency(apt.depositAmount)})`
                        )}
                      </div>

                      {paidBalance > 0 && (
                        <div className="text-[#4ADE80]">
                          Restante pago: {formatCurrency(paidBalance)}
                          {apt.balancePaidAt ? ` · ${formatDateBR(apt.balancePaidAt)}` : ''}
                          {apt.balanceMethod
                            ? ` (${PAYMENT_METHOD_LABELS[apt.balanceMethod]})`
                            : ''}
                        </div>
                      )}

                      {!apt.balancePaid && debt > 0 && (
                        <div className="flex items-center justify-between gap-2 text-[#E5B84B]">
                          <span>Saldo devedor</span>
                          <span className="font-medium">{formatCurrency(debt)}</span>
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => sendQuickWhatsApp(apt)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#22C55E]/35 bg-[#122419] text-[#4ADE80] hover:bg-[#193322] transition-colors whitespace-nowrap"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>WhatsApp</span>
                  </button>

                  {apt.depositStatus === 'pendente' && apt.depositAmount > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenPayment(apt, 'deposit')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#D4AF37]/40 bg-[#1D190F] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0B0B0D] transition-colors whitespace-nowrap"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Confirmar sinal</span>
                    </button>
                  )}

                  {apt.depositStatus !== 'pendente' && !apt.balancePaid && debt > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenPayment(apt, 'balance')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#25252C] text-[#F5F3EE] hover:border-[#D4AF37]/40 transition-colors whitespace-nowrap"
                    >
                      <span>Receber {formatCurrency(debt)}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Compact hairline KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#25252C] rounded-lg bg-[#141418] divide-y lg:divide-y-0 lg:divide-x divide-[#25252C]">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#A6A29A]">Sessões no mês</div>
          <div className="mt-1.5 font-mono text-2xl font-medium text-[#F5F3EE] tabular-nums">
            {monthStats.count}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#A6A29A]">Previsto na agenda</div>
          <div className="mt-1.5 font-mono text-2xl font-medium text-[#F5F3EE] tabular-nums">
            {formatCurrency(monthStats.revenue)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#A6A29A]">Sinais recebidos</div>
          <div className="mt-1.5 font-mono text-2xl font-medium text-[#D4AF37] tabular-nums">
            {formatCurrency(monthStats.depositsPaid)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#A6A29A]">Sinais pendentes</div>
          <div className="mt-1.5 font-mono text-2xl font-medium text-[#E5B84B] tabular-nums">
            {formatCurrency(monthStats.depositsPending)}
          </div>
        </div>
      </div>

      {/* Agenda toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center border border-[#25252C] rounded-md bg-[#141418]">
            <button
              type="button"
              onClick={() => handleNavigate(-1)}
              aria-label="Anterior"
              className="p-2 text-[#A6A29A] hover:text-[#D4AF37] transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleGoToday}
              className="px-3 py-1.5 text-xs font-medium text-[#F5F3EE] hover:text-[#D4AF37] border-x border-[#25252C] transition-colors whitespace-nowrap"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => handleNavigate(1)}
              aria-label="Próximo"
              className="p-2 text-[#A6A29A] hover:text-[#D4AF37] transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <h2 className="font-display text-lg sm:text-xl font-semibold text-[#F5F3EE] whitespace-nowrap">
            {titleText}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:flex-none">
            <Search className="h-3.5 w-3.5 text-[#78746C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar cliente ou projeto..."
              className="w-full sm:w-56 rounded-md border border-[#25252C] bg-[#141418] pl-9 pr-3 py-2 text-xs text-[#F5F3EE] placeholder-[#6B675F] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div
            role="tablist"
            aria-label="Modo de visualização"
            className="flex items-center p-1 rounded-md border border-[#25252C] bg-[#141418]"
          >
            {(
              [
                { id: 'day', label: 'Dia' },
                { id: 'week', label: 'Semana' },
                { id: 'month', label: 'Mês' },
              ] as Array<{ id: CalendarMode; label: string }>
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={mode === m.id}
                onClick={() => setMode(m.id)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  mode === m.id
                    ? 'bg-[#D4AF37] text-[#0B0B0D]'
                    : 'text-[#A6A29A] hover:text-[#F5F3EE]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* GOOGLE CALENDAR STYLE — WEEK VIEW */}
      {mode === 'week' && (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-6 items-start">
          <div className="rounded-lg border border-[#25252C] bg-[#141418] overflow-x-auto">
            <div className="min-w-[780px]">
              {/* Day headers */}
              <div className="grid grid-cols-[64px_repeat(7,1fr)] border-b border-[#25252C] bg-[#0F0F12] sticky top-0 z-20">
                <div className="p-2 flex items-end justify-center font-mono text-[10px] text-[#78746C]">
                  Hora
                </div>
                {weekDays.map((wd) => {
                  const isToday = wd.iso === todayStr;
                  const isSelected = wd.iso === selectedDate;
                  return (
                    <button
                      key={wd.iso}
                      type="button"
                      onClick={() => handleSelectDateSynced(wd.iso)}
                      onDoubleClick={() => {
                        handleSelectDateSynced(wd.iso);
                        setMode('day');
                      }}
                      className={`py-2.5 px-1 text-center border-l border-[#25252C] transition-colors hover:bg-[#19191E] ${
                        isSelected ? 'bg-[#1D190F]' : ''
                      }`}
                    >
                      <div className="text-[11px] text-[#A6A29A]">{wd.label}</div>
                      <div
                        className={`mt-1 mx-auto inline-flex h-7 w-7 items-center justify-center rounded-full font-mono text-xs tabular-nums ${
                          isToday
                            ? 'bg-[#D4AF37] text-[#0B0B0D] font-semibold'
                            : isSelected
                              ? 'border border-[#D4AF37]/60 text-[#D4AF37] font-semibold'
                              : 'text-[#F5F3EE]'
                        }`}
                      >
                        {wd.dayNumber}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Time grid body */}
              <div className="grid grid-cols-[64px_repeat(7,1fr)] relative">
                {/* Left hourly axis (Google Calendar style) */}
                <div
                  className="relative bg-[#0F0F12] border-r border-[#25252C]"
                  style={{ height: GRID_TOTAL_HEIGHT }}
                >
                  {HOURS.map((hour, i) => (
                    <div
                      key={hour}
                      className="absolute left-0 right-0 pr-2 text-right font-mono text-[11px] text-[#78746C] tabular-nums select-none"
                      style={{ top: i === 0 ? 2 : i * HOUR_HEIGHT - 8 }}
                    >
                      {String(hour).padStart(2, '0')}:00
                    </div>
                  ))}
                </div>

                {/* 7 Day columns with proportional spanning event blocks */}
                {weekDays.map((wd) => {
                  const positioned = computePositionedEvents(byDate.get(wd.iso) || []);
                  const isToday = wd.iso === todayStr;
                  const isSelected = wd.iso === selectedDate;
                  return (
                    <div
                      key={wd.iso}
                      className={`relative border-l border-[#25252C] ${
                        isSelected ? 'bg-[#17150F]/60' : ''
                      }`}
                      style={{ height: GRID_TOTAL_HEIGHT }}
                    >
                      {/* Clickable hour slots */}
                      {HOURS.map((hour, i) => {
                        const hourStr = `${String(hour).padStart(2, '0')}:00`;
                        return (
                          <div
                            key={hour}
                            onClick={() => onNewAppointment(wd.iso, hourStr)}
                            title={`Agendar em ${formatDateBR(wd.iso)} às ${hourStr}`}
                            className="absolute left-0 right-0 border-b border-[#25252C] hover:bg-[#1D190F]/40 cursor-pointer transition-colors"
                            style={{ top: i * HOUR_HEIGHT, height: HOUR_HEIGHT }}
                          >
                            <div
                              aria-hidden="true"
                              className="absolute left-0 right-0 top-1/2 border-t border-dashed border-[#1E1E24]"
                            />
                          </div>
                        );
                      })}

                      {/* Current time indicator line */}
                      {isToday && showCurrentTimeLine && (
                        <div
                          aria-hidden="true"
                          className="absolute left-0 right-0 z-20 flex items-center pointer-events-none"
                          style={{ top: currentTimeTopPx }}
                        >
                          <span className="h-2 w-2 -ml-1 rounded-full bg-[#D4AF37]" />
                          <div className="h-[1.5px] flex-1 bg-[#D4AF37]" />
                        </div>
                      )}

                      {/* Proportional event blocks (e.g., 3h = 3 full hour rows!) */}
                      {positioned.map(({ apt, topPx, heightPx, lane, totalLanes }) => {
                        const client = clientMap.get(apt.clientId);
                        const widthPct = 100 / totalLanes;
                        const leftPct = lane * widthPct;
                        const isPendingDeposit = apt.depositStatus === 'pendente';
                        return (
                          <button
                            key={apt.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectDateSynced(wd.iso);
                              onEditAppointment(apt);
                            }}
                            style={{
                              top: topPx + 2,
                              height: heightPx - 4,
                              left: `calc(${leftPct}% + 3px)`,
                              width: `calc(${widthPct}% - 6px)`,
                            }}
                            className={`absolute z-10 rounded-md border px-2 py-1.5 text-left overflow-hidden flex flex-col justify-start transition-colors shadow-sm ${
                              apt.status === 'concluido'
                                ? 'border-[#D4AF37]/50 bg-[#1D180B] hover:bg-[#262010]'
                                : isPendingDeposit
                                  ? 'border-[#E5B84B]/50 bg-[#211A0E] hover:bg-[#2B2212]'
                                  : 'border-[#D4AF37]/40 bg-[#1B1B22] hover:bg-[#23232C]'
                            }`}
                          >
                            <div className="font-mono text-[10px] font-medium text-[#D4AF37] tabular-nums leading-tight truncate">
                              {apt.startTime} – {formatEndTime(apt.startTime, apt.durationHours)}
                            </div>
                            <div className="mt-0.5 text-xs font-semibold text-[#F5F3EE] truncate leading-tight">
                              {client?.name || 'Cliente'}
                            </div>
                            {heightPx >= 64 && apt.title && (
                              <div className="mt-0.5 text-[11px] text-[#A6A29A] line-clamp-2 leading-tight">
                                {apt.title}
                              </div>
                            )}
                            {heightPx >= 110 && (
                              <div className="mt-auto pt-1 flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums">
                                <span
                                  className={
                                    isPendingDeposit ? 'text-[#E5B84B]' : 'text-[#4ADE80]'
                                  }
                                >
                                  {apt.balancePaid
                                    ? 'Quitado'
                                    : DEPOSIT_STATUS_LABELS[apt.depositStatus]}
                                </span>
                                <span className="text-[#A6A29A]">{apt.durationHours}h</span>
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {renderAgendaSidePanel()}
        </div>
      )}

      {/* GOOGLE CALENDAR STYLE — DAY VIEW */}
      {mode === 'day' && (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-6 items-start">
          <div className="rounded-lg border border-[#25252C] bg-[#141418] overflow-hidden">
            <div className="grid grid-cols-[68px_1fr] border-b border-[#25252C] bg-[#0F0F12]">
              <div className="py-3 text-center font-mono text-[10px] text-[#78746C]">
                Hora
              </div>
              <div className="py-3 px-4 border-l border-[#25252C] flex items-center justify-between">
                <span className="font-display text-sm font-semibold text-[#F5F3EE]">
                  {formatWeekdayLong(selectedDate)}
                </span>
                <span className="font-mono text-xs text-[#A6A29A] tabular-nums">
                  {selectedDayAppointments.length}{' '}
                  {selectedDayAppointments.length === 1 ? 'sessão' : 'sessões'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-[68px_1fr] relative">
              {/* Left hourly axis */}
              <div
                className="relative bg-[#0F0F12] border-r border-[#25252C]"
                style={{ height: GRID_TOTAL_HEIGHT }}
              >
                {HOURS.map((hour, i) => (
                  <div
                    key={hour}
                    className="absolute left-0 right-0 pr-2.5 text-right font-mono text-[11px] text-[#78746C] tabular-nums select-none"
                    style={{ top: i === 0 ? 2 : i * HOUR_HEIGHT - 8 }}
                  >
                    {String(hour).padStart(2, '0')}:00
                  </div>
                ))}
              </div>

              {/* Single day vertical timeline */}
              <div
                className="relative"
                style={{ height: GRID_TOTAL_HEIGHT }}
              >
                {HOURS.map((hour, i) => {
                  const hourStr = `${String(hour).padStart(2, '0')}:00`;
                  return (
                    <div
                      key={hour}
                      onClick={() => onNewAppointment(selectedDate, hourStr)}
                      title={`Agendar às ${hourStr}`}
                      className="absolute left-0 right-0 border-b border-[#25252C] hover:bg-[#1D190F]/35 cursor-pointer transition-colors"
                      style={{ top: i * HOUR_HEIGHT, height: HOUR_HEIGHT }}
                    >
                      <div
                        aria-hidden="true"
                        className="absolute left-0 right-0 top-1/2 border-t border-dashed border-[#1E1E24]"
                      />
                    </div>
                  );
                })}

                {selectedDate === todayStr && showCurrentTimeLine && (
                  <div
                    aria-hidden="true"
                    className="absolute left-0 right-0 z-20 flex items-center pointer-events-none"
                    style={{ top: currentTimeTopPx }}
                  >
                    <span className="h-2.5 w-2.5 -ml-1.5 rounded-full bg-[#D4AF37]" />
                    <div className="h-[1.5px] flex-1 bg-[#D4AF37]" />
                  </div>
                )}

                {selectedDayPositioned.map(({ apt, topPx, heightPx, lane, totalLanes }) => {
                  const client = clientMap.get(apt.clientId);
                  const debt = getDebtBalance(apt);
                  const widthPct = 100 / totalLanes;
                  const leftPct = lane * widthPct;
                  const isPendingDeposit = apt.depositStatus === 'pendente';

                  return (
                    <div
                      key={apt.id}
                      onClick={() => onEditAppointment(apt)}
                      style={{
                        top: topPx + 3,
                        height: heightPx - 6,
                        left: `calc(${leftPct}% + 8px)`,
                        width: `calc(${widthPct}% - 16px)`,
                      }}
                      className={`absolute z-10 rounded-md border p-3 overflow-hidden flex flex-col justify-between cursor-pointer transition-colors ${
                        apt.status === 'concluido'
                          ? 'border-[#D4AF37]/50 bg-[#1D180B] hover:bg-[#262010]'
                          : isPendingDeposit
                            ? 'border-[#E5B84B]/50 bg-[#211A0E] hover:bg-[#2B2212]'
                            : 'border-[#D4AF37]/40 bg-[#1B1B22] hover:bg-[#23232C]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <div className="font-mono text-xs text-[#D4AF37] tabular-nums">
                            {apt.startTime} – {formatEndTime(apt.startTime, apt.durationHours)} ·{' '}
                            {apt.durationHours}h
                          </div>
                          <div className="mt-0.5 text-sm font-semibold text-[#F5F3EE] truncate">
                            {client?.name || 'Cliente'}
                          </div>
                          {heightPx >= 76 && apt.title && (
                            <div className="text-xs text-[#A6A29A] truncate">{apt.title}</div>
                          )}
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="text-xs font-medium text-[#F5F3EE]">
                            {formatCurrency(apt.totalPrice)}
                          </div>
                          <div
                            className={`text-[10px] ${
                              apt.balancePaid
                                ? 'text-[#4ADE80]'
                                : isPendingDeposit
                                  ? 'text-[#E5B84B]'
                                  : 'text-[#D4AF37]'
                            }`}
                          >
                            {apt.balancePaid
                              ? apt.balancePaidAt
                                ? `Quitado · ${formatDateBR(apt.balancePaidAt)}`
                                : 'Quitado'
                              : apt.depositStatus === 'pago' && apt.depositPaidAt
                                ? `Sinal · ${formatDateBR(apt.depositPaidAt)}`
                                : `Sinal: ${DEPOSIT_STATUS_LABELS[apt.depositStatus]}`}
                          </div>
                        </div>
                      </div>

                      {heightPx >= 112 && (
                        <div
                          className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#25252C]/80"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => sendQuickWhatsApp(apt)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-[#22C55E]/35 bg-[#122419] text-[#4ADE80] hover:bg-[#193322]"
                          >
                            <MessageCircle className="h-3 w-3" />
                            <span>WhatsApp</span>
                          </button>
                          {isPendingDeposit && apt.depositAmount > 0 ? (
                            <button
                              type="button"
                              onClick={() => onOpenPayment(apt, 'deposit')}
                              className="px-2.5 py-1 text-[11px] font-semibold rounded bg-[#D4AF37] text-[#0B0B0D] hover:bg-[#E5C35A]"
                            >
                              Confirmar sinal
                            </button>
                          ) : !apt.balancePaid && debt > 0 ? (
                            <button
                              type="button"
                              onClick={() => onOpenPayment(apt, 'balance')}
                              className="px-2.5 py-1 text-[11px] font-medium rounded border border-[#D4AF37]/40 bg-[#1D190F] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0B0B0D]"
                            >
                              Receber {formatCurrency(debt)}
                            </button>
                          ) : null}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {renderAgendaSidePanel()}
        </div>
      )}

      {/* GOOGLE CALENDAR STYLE — MONTH TIMELINE VIEW (sticky left hourly axis + all days of month) */}
      {mode === 'month' && (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-6 items-start">
          <div
            ref={monthScrollRef}
            className="rounded-lg border border-[#25252C] bg-[#141418] overflow-x-auto"
          >
            <div className="w-max min-w-full">
              {/* Day headers */}
              <div className="flex border-b border-[#25252C] bg-[#0F0F12] sticky top-0 z-20">
                <div className="sticky left-0 z-30 w-[64px] shrink-0 p-2 flex items-end justify-center font-mono text-[10px] text-[#78746C] bg-[#0F0F12] border-r border-[#25252C]">
                  Hora
                </div>
                {monthDays.map((md) => {
                  const isToday = md.iso === todayStr;
                  const isSelected = md.iso === selectedDate;
                  return (
                    <button
                      key={md.iso}
                      type="button"
                      onClick={() => handleSelectDateSynced(md.iso)}
                      onDoubleClick={() => {
                        handleSelectDateSynced(md.iso);
                        setMode('day');
                      }}
                      style={{ width: MONTH_DAY_COL_WIDTH }}
                      className={`shrink-0 py-2.5 px-1 text-center border-l border-[#25252C] transition-colors hover:bg-[#19191E] ${
                        isSelected ? 'bg-[#1D190F]' : ''
                      }`}
                    >
                      <div className="text-[11px] text-[#A6A29A]">{md.label}</div>
                      <div
                        className={`mt-1 mx-auto inline-flex h-7 w-7 items-center justify-center rounded-full font-mono text-xs tabular-nums ${
                          isToday
                            ? 'bg-[#D4AF37] text-[#0B0B0D] font-semibold'
                            : isSelected
                              ? 'border border-[#D4AF37]/60 text-[#D4AF37] font-semibold'
                              : 'text-[#F5F3EE]'
                        }`}
                      >
                        {md.dayNumber}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Time grid body */}
              <div className="flex relative">
                {/* Sticky left hourly axis (always visible while scrolling days horizontally) */}
                <div
                  className="sticky left-0 z-20 w-[64px] shrink-0 bg-[#0F0F12] border-r border-[#25252C]"
                  style={{ height: GRID_TOTAL_HEIGHT }}
                >
                  {HOURS.map((hour, i) => (
                    <div
                      key={hour}
                      className="absolute left-0 right-0 pr-2 text-right font-mono text-[11px] text-[#78746C] tabular-nums select-none"
                      style={{ top: i === 0 ? 2 : i * HOUR_HEIGHT - 8 }}
                    >
                      {String(hour).padStart(2, '0')}:00
                    </div>
                  ))}
                </div>

                {/* All days of the month with proportional spanning event blocks */}
                {monthDays.map((md) => {
                  const positioned = computePositionedEvents(byDate.get(md.iso) || []);
                  const isToday = md.iso === todayStr;
                  const isSelected = md.iso === selectedDate;
                  return (
                    <div
                      key={md.iso}
                      style={{ width: MONTH_DAY_COL_WIDTH, height: GRID_TOTAL_HEIGHT }}
                      className={`shrink-0 relative border-l border-[#25252C] ${
                        isSelected ? 'bg-[#17150F]/60' : ''
                      }`}
                    >
                      {/* Clickable hour slots */}
                      {HOURS.map((hour, i) => {
                        const hourStr = `${String(hour).padStart(2, '0')}:00`;
                        return (
                          <div
                            key={hour}
                            onClick={() => onNewAppointment(md.iso, hourStr)}
                            title={`Agendar em ${formatDateBR(md.iso)} às ${hourStr}`}
                            className="absolute left-0 right-0 border-b border-[#25252C] hover:bg-[#1D190F]/40 cursor-pointer transition-colors"
                            style={{ top: i * HOUR_HEIGHT, height: HOUR_HEIGHT }}
                          >
                            <div
                              aria-hidden="true"
                              className="absolute left-0 right-0 top-1/2 border-t border-dashed border-[#1E1E24]"
                            />
                          </div>
                        );
                      })}

                      {/* Current time indicator line */}
                      {isToday && showCurrentTimeLine && (
                        <div
                          aria-hidden="true"
                          className="absolute left-0 right-0 z-10 flex items-center pointer-events-none"
                          style={{ top: currentTimeTopPx }}
                        >
                          <span className="h-2 w-2 -ml-1 rounded-full bg-[#D4AF37]" />
                          <div className="h-[1.5px] flex-1 bg-[#D4AF37]" />
                        </div>
                      )}

                      {/* Proportional event blocks (e.g., 3h = 3 full hour rows!) */}
                      {positioned.map(({ apt, topPx, heightPx, lane, totalLanes }) => {
                        const client = clientMap.get(apt.clientId);
                        const widthPct = 100 / totalLanes;
                        const leftPct = lane * widthPct;
                        const isPendingDeposit = apt.depositStatus === 'pendente';
                        return (
                          <button
                            key={apt.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectDateSynced(md.iso);
                              onEditAppointment(apt);
                            }}
                            style={{
                              top: topPx + 2,
                              height: heightPx - 4,
                              left: `calc(${leftPct}% + 3px)`,
                              width: `calc(${widthPct}% - 6px)`,
                            }}
                            className={`absolute z-10 rounded-md border px-2 py-1.5 text-left overflow-hidden flex flex-col justify-start transition-colors shadow-sm ${
                              apt.status === 'concluido'
                                ? 'border-[#D4AF37]/50 bg-[#1D180B] hover:bg-[#262010]'
                                : isPendingDeposit
                                  ? 'border-[#E5B84B]/50 bg-[#211A0E] hover:bg-[#2B2212]'
                                  : 'border-[#D4AF37]/40 bg-[#1B1B22] hover:bg-[#23232C]'
                            }`}
                          >
                            <div className="font-mono text-[10px] font-medium text-[#D4AF37] tabular-nums leading-tight truncate">
                              {apt.startTime} – {formatEndTime(apt.startTime, apt.durationHours)}
                            </div>
                            <div className="mt-0.5 text-xs font-semibold text-[#F5F3EE] truncate leading-tight">
                              {client?.name || 'Cliente'}
                            </div>
                            {heightPx >= 64 && apt.title && (
                              <div className="mt-0.5 text-[11px] text-[#A6A29A] line-clamp-2 leading-tight">
                                {apt.title}
                              </div>
                            )}
                            {heightPx >= 110 && (
                              <div className="mt-auto pt-1 flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums">
                                <span
                                  className={
                                    isPendingDeposit ? 'text-[#E5B84B]' : 'text-[#4ADE80]'
                                  }
                                >
                                  {apt.balancePaid
                                    ? 'Quitado'
                                    : DEPOSIT_STATUS_LABELS[apt.depositStatus]}
                                </span>
                                <span className="text-[#A6A29A]">{apt.durationHours}h</span>
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {renderAgendaSidePanel()}
        </div>
      )}
    </div>
  );
}
