import { FormEvent, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  MessageCircle,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  Appointment,
  Client,
  PaymentMethod,
  StudioExpense,
  StudioExpenseCategory,
  StudioSettings,
} from '../types';
import { DatePickerPopover } from './DatePickerPopover';
import { DateRangePickerPopover, getMonthRange } from './DateRangePickerPopover';
import {
  addDays,
  buildWhatsAppUrl,
  downloadTextFile,
  formatCurrency,
  formatDateBR,
  formatDateISO,
  formatMonthYear,
  formatWeekdayLong,
  getDebtBalance,
  getPaidBalanceAmount,
  parseISODate,
  PAYMENT_METHOD_LABELS,
} from '../utils/format';

type PeriodMode = 'month' | 'day' | 'range';
type FlowFilter = 'tudo' | 'entradas' | 'saidas' | 'pendentes';

interface CashEntry {
  id: string;
  date: string;
  kind: 'sinal' | 'pagamento' | 'saida';
  direction: 'in' | 'out';
  title: string;
  subtitle: string;
  category: string;
  method?: PaymentMethod;
  amount: number;
  appointment?: Appointment;
  expense?: StudioExpense;
}

interface CaixaTattooViewProps {
  appointments: Appointment[];
  clients: Client[];
  studioExpenses: StudioExpense[];
  settings: StudioSettings;
  onOpenPayment: (apt: Appointment, mode: 'deposit' | 'balance') => void;
  onEditAppointment: (apt: Appointment) => void;
  onUpsertExpense: (expense: Omit<StudioExpense, 'id' | 'createdAt'> & { id?: string }) => void;
  onDeleteExpense: (expenseId: string) => void;
  onLogWhatsApp: (apt: Appointment, client: Client, message: string) => void;
}

const EXPENSE_CATEGORIES: StudioExpenseCategory[] = [
  'Equipamentos',
  'Materiais & Tintas',
  'Aluguel',
  'Contas & Internet',
  'Divulgação',
  'Manutenção',
  'Impostos & MEI',
  'Outros',
];

export function CaixaTattooView({
  appointments,
  clients,
  studioExpenses,
  settings,
  onOpenPayment,
  onEditAppointment,
  onUpsertExpense,
  onDeleteExpense,
  onLogWhatsApp,
}: CaixaTattooViewProps) {
  const now = new Date();
  const todayIso = formatDateISO(now);
  const currentMonthPrefix = todayIso.slice(0, 7);

  const [periodMode, setPeriodMode] = useState<PeriodMode>('month');
  const [cursorYear, setCursorYear] = useState(now.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(now.getMonth());
  const [selectedDay, setSelectedDay] = useState(todayIso);
  const [rangeStart, setRangeStart] = useState(addDays(todayIso, -6));
  const [rangeEnd, setRangeEnd] = useState(todayIso);
  const [rangeOpenSignal, setRangeOpenSignal] = useState(0);
  const [flowFilter, setFlowFilter] = useState<FlowFilter>('tudo');
  const [search, setSearch] = useState('');

  // Expense modal state
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<StudioExpense | null>(null);
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState<StudioExpenseCategory>('Materiais & Tintas');
  const [expDate, setExpDate] = useState(todayIso);
  const [expMethod, setExpMethod] = useState<PaymentMethod>('pix');
  const [expNotes, setExpNotes] = useState('');

  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);

  // Build unified cash ledger (all paid deposits + all paid balances + all studio expenses)
  const allEntries = useMemo<CashEntry[]>(() => {
    const rows: CashEntry[] = [];

    for (const apt of appointments) {
      if (apt.status === 'cancelado') continue;
      const clientName = clientMap.get(apt.clientId)?.name || 'Cliente';

      if (apt.depositStatus === 'pago' && apt.depositAmount > 0) {
        const depDate = apt.depositPaidAt || apt.date;
        rows.push({
          id: `in_dep_${apt.id}`,
          date: depDate,
          kind: 'sinal',
          direction: 'in',
          title: clientName,
          subtitle: apt.title
            ? `Sinal pago em ${formatDateBR(depDate)} · ${apt.title}`
            : `Sinal pago em ${formatDateBR(depDate)}`,
          category: 'Sinal recebido',
          method: apt.depositMethod,
          amount: apt.depositAmount,
          appointment: apt,
        });
      }

      const paidBalance = getPaidBalanceAmount(apt);
      if (paidBalance > 0) {
        const balDate = apt.balancePaidAt || apt.date;
        const isUpfront = apt.depositStatus === 'isento';
        rows.push({
          id: `in_bal_${apt.id}`,
          date: balDate,
          kind: 'pagamento',
          direction: 'in',
          title: clientName,
          subtitle: isUpfront
            ? apt.title
              ? `Valor total pago em ${formatDateBR(balDate)} · ${apt.title}`
              : `Valor total pago em ${formatDateBR(balDate)}`
            : apt.title
              ? `${apt.balancePaid ? 'Restante pago' : 'Pagamento parcial'} em ${formatDateBR(balDate)} · ${apt.title}`
              : `${apt.balancePaid ? 'Restante pago' : 'Pagamento parcial'} em ${formatDateBR(balDate)}`,
          category: isUpfront ? 'Pagamento total' : 'Restante pago',
          method: apt.balanceMethod,
          amount: paidBalance,
          appointment: apt,
        });
      }
    }

    for (const exp of studioExpenses) {
      rows.push({
        id: `out_${exp.id}`,
        date: exp.date,
        kind: 'saida',
        direction: 'out',
        title: exp.description,
        subtitle: exp.notes || exp.category,
        category: exp.category,
        method: exp.method,
        amount: exp.amount,
        expense: exp,
      });
    }

    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [appointments, studioExpenses, clientMap]);

  // Movement counts per date for the DatePickerPopover dot indicators
  const countsByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of allEntries) {
      map.set(entry.date, (map.get(entry.date) || 0) + 1);
    }
    return map;
  }, [allEntries]);

  // Always compute CURRENT MONTH total (or selected month when in month mode)
  const referenceMonthPrefix =
    periodMode === 'month'
      ? `${cursorYear}-${String(cursorMonth + 1).padStart(2, '0')}`
      : currentMonthPrefix;

  const monthTotals = useMemo(() => {
    const inMonth = allEntries.filter((e) => e.date.startsWith(referenceMonthPrefix));
    const income = inMonth
      .filter((e) => e.direction === 'in')
      .reduce((s, e) => s + e.amount, 0);
    const expenses = inMonth
      .filter((e) => e.direction === 'out')
      .reduce((s, e) => s + e.amount, 0);
    return { income, expenses, net: income - expenses };
  }, [allEntries, referenceMonthPrefix]);

  // Entries filtered by selected period
  const periodEntries = useMemo(() => {
    return allEntries.filter((e) => {
      if (periodMode === 'month') {
        const prefix = `${cursorYear}-${String(cursorMonth + 1).padStart(2, '0')}`;
        return e.date.startsWith(prefix);
      }
      if (periodMode === 'day') {
        return e.date === selectedDay;
      }
      const start = rangeStart <= rangeEnd ? rangeStart : rangeEnd;
      const end = rangeStart <= rangeEnd ? rangeEnd : rangeStart;
      return e.date >= start && e.date <= end;
    });
  }, [allEntries, periodMode, cursorYear, cursorMonth, selectedDay, rangeStart, rangeEnd]);

  const periodTotals = useMemo(() => {
    const income = periodEntries
      .filter((e) => e.direction === 'in')
      .reduce((s, e) => s + e.amount, 0);
    const expenses = periodEntries
      .filter((e) => e.direction === 'out')
      .reduce((s, e) => s + e.amount, 0);
    return { income, expenses, net: income - expenses };
  }, [periodEntries]);

  // Filtered entries by flow type & search
  const visibleEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodEntries.filter((e) => {
      if (flowFilter === 'entradas' && e.direction !== 'in') return false;
      if (flowFilter === 'saidas' && e.direction !== 'out') return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.subtitle.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q)
      );
    });
  }, [periodEntries, flowFilter, search]);

  // Group visible entries by date for clear daily breakdown
  const groupedByDate = useMemo(() => {
    const map = new Map<string, CashEntry[]>();
    for (const entry of visibleEntries) {
      const list = map.get(entry.date) || [];
      list.push(entry);
      map.set(entry.date, list);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, entries]) => {
        const dayIn = entries
          .filter((e) => e.direction === 'in')
          .reduce((s, e) => s + e.amount, 0);
        const dayOut = entries
          .filter((e) => e.direction === 'out')
          .reduce((s, e) => s + e.amount, 0);
        return { date, entries, dayIn, dayOut, dayNet: dayIn - dayOut };
      });
  }, [visibleEntries]);

  // Pending deposits & open balances (for Pendentes tab)
  const pendingItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return appointments
      .filter((a) => a.status !== 'cancelado')
      .filter((a) => {
        const needsDeposit = a.depositStatus === 'pendente' && a.depositAmount > 0;
        const needsBalance = a.depositStatus !== 'pendente' && !a.balancePaid && getDebtBalance(a) > 0;
        return needsDeposit || needsBalance;
      })
      .filter((a) => {
        if (!q) return true;
        const clientName = clientMap.get(a.clientId)?.name || '';
        return (
          clientName.toLowerCase().includes(q) ||
          a.title.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  }, [appointments, clientMap, search]);

  const changeMonth = (dir: -1 | 1) => {
    const next = new Date(cursorYear, cursorMonth + dir, 1);
    setCursorYear(next.getFullYear());
    setCursorMonth(next.getMonth());
  };

  const openNewExpense = () => {
    setEditingExpense(null);
    setExpDesc('');
    setExpAmount('');
    setExpCategory('Materiais & Tintas');
    setExpDate(periodMode === 'day' ? selectedDay : todayIso);
    setExpMethod('pix');
    setExpNotes('');
    setExpenseModalOpen(true);
  };

  const openEditExpense = (expense: StudioExpense) => {
    setEditingExpense(expense);
    setExpDesc(expense.description);
    setExpAmount(String(expense.amount));
    setExpCategory(expense.category);
    setExpDate(expense.date);
    setExpMethod(expense.method);
    setExpNotes(expense.notes || '');
    setExpenseModalOpen(true);
  };

  const handleSaveExpense = (e: FormEvent) => {
    e.preventDefault();
    const numeric = Number(String(expAmount).replace(',', '.'));
    if (!expDesc.trim() || !Number.isFinite(numeric) || numeric <= 0) return;
    onUpsertExpense({
      id: editingExpense?.id,
      description: expDesc.trim(),
      amount: numeric,
      category: expCategory,
      date: expDate,
      method: expMethod,
      notes: expNotes.trim(),
    });
    setExpenseModalOpen(false);
  };

  const handleChargeWhatsApp = (apt: Appointment) => {
    const client = clientMap.get(apt.clientId);
    if (!client) return;
    const msg = `Oi, ${client.name.split(' ')[0]}! Passando para lembrar do sinal de ${formatCurrency(apt.depositAmount)} referente à sua tatuagem${apt.title ? ` (${apt.title})` : ''} no dia ${formatDateBR(apt.date)} às ${apt.startTime}.\n\nChave Pix: ${settings.pixKey}\nFavorecido: ${settings.pixName}`;
    const anchor = document.createElement('a');
    anchor.href = buildWhatsAppUrl(client.phone, msg);
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.click();
    onLogWhatsApp(apt, client, msg);
  };

  const handleExportCsv = () => {
    const header = ['Data', 'Tipo', 'Categoria', 'Descrição', 'Detalhes', 'Pagamento', 'Valor (R$)'];
    const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      header.join(';'),
      ...visibleEntries.map((e) =>
        [
          formatDateBR(e.date),
          e.direction === 'in' ? 'Entrada' : 'Saída',
          e.category,
          e.title,
          e.subtitle,
          e.method ? PAYMENT_METHOD_LABELS[e.method] || e.method : '',
          (e.direction === 'in' ? e.amount : -e.amount).toFixed(2).replace('.', ','),
        ]
          .map(esc)
          .join(';'),
      ),
    ];
    downloadTextFile(`caixa-tattoo-${todayIso}.csv`, '\uFEFF' + lines.join('\n'), 'text/csv;charset=utf-8;');
  };

  const periodLabel =
    periodMode === 'month'
      ? formatMonthYear(cursorYear, cursorMonth)
      : periodMode === 'day'
        ? `Caixa de ${formatDateBR(selectedDay)}`
        : `${formatDateBR(rangeStart)} a ${formatDateBR(rangeEnd)}`;

  const refMonthDate = parseISODate(`${referenceMonthPrefix}-01`);
  const refMonthName = formatMonthYear(refMonthDate.getFullYear(), refMonthDate.getMonth());

  return (
    <div className="space-y-6">
      {/* Period selector bar + Primary actions */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center p-1 rounded-md border border-[#25252C] bg-[#141418]">
            {(
              [
                { id: 'month', label: 'Mês' },
                { id: 'day', label: 'Caixa do dia' },
                { id: 'range', label: 'Período' },
              ] as Array<{ id: PeriodMode; label: string }>
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setPeriodMode(m.id);
                  if (m.id === 'range') {
                    setRangeOpenSignal((n) => n + 1);
                  }
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  periodMode === m.id
                    ? 'bg-[#D4AF37] text-[#0B0B0D]'
                    : 'text-[#A6A29A] hover:text-[#F5F3EE]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {periodMode === 'month' && (
            <div className="flex items-center border border-[#25252C] rounded-md bg-[#141418]">
              <button
                type="button"
                onClick={() => changeMonth(-1)}
                aria-label="Mês anterior"
                className="p-2 text-[#A6A29A] hover:text-[#D4AF37]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-4 py-1.5 font-display text-sm font-semibold text-[#F5F3EE] whitespace-nowrap">
                {formatMonthYear(cursorYear, cursorMonth)}
              </span>
              <button
                type="button"
                onClick={() => changeMonth(1)}
                aria-label="Próximo mês"
                className="p-2 text-[#A6A29A] hover:text-[#D4AF37]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {periodMode === 'day' && (
            <div className="w-64">
              <DatePickerPopover
                selectedDate={selectedDay}
                onSelectDate={setSelectedDay}
                countsByDate={countsByDate}
              />
            </div>
          )}

          {periodMode === 'range' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <DateRangePickerPopover
                startDate={rangeStart}
                endDate={rangeEnd}
                onApplyRange={(start, end) => {
                  setRangeStart(start);
                  setRangeEnd(end);
                }}
                countsByDate={countsByDate}
                openSignal={rangeOpenSignal}
              />
              <button
                type="button"
                onClick={() => {
                  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
                  const r = getMonthRange(prev.getFullYear(), prev.getMonth());
                  setRangeStart(r.start);
                  setRangeEnd(r.end);
                }}
                className="px-2.5 py-2 rounded border border-[#25252C] text-[#A6A29A] hover:text-[#D4AF37] hover:border-[#D4AF37]/40 transition-colors whitespace-nowrap"
              >
                Mês passado
              </button>
              <button
                type="button"
                onClick={() => {
                  const r = getMonthRange(now.getFullYear(), now.getMonth());
                  setRangeStart(r.start);
                  setRangeEnd(r.end);
                }}
                className="px-2.5 py-2 rounded border border-[#25252C] text-[#A6A29A] hover:text-[#D4AF37] hover:border-[#D4AF37]/40 transition-colors whitespace-nowrap"
              >
                Mês atual
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#25252C] bg-[#141418] text-[#A6A29A] hover:text-[#F5F3EE] transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={openNewExpense}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#D4AF37] text-[#0B0B0D] hover:bg-[#E5C35A] transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Registrar saída</span>
          </button>
        </div>
      </div>

      {/* KPI strip — always shows selected period AND full month total */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#25252C] rounded-lg bg-[#141418] divide-y lg:divide-y-0 lg:divide-x divide-[#25252C]">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#A6A29A]">
            Entradas · {periodMode === 'day' ? 'dia' : periodMode === 'range' ? 'período' : 'mês'}
          </div>
          <div className="mt-1.5 font-mono text-2xl font-medium text-[#4ADE80] tabular-nums">
            {formatCurrency(periodTotals.income)}
          </div>
          <div className="mt-1 text-[11px] text-[#78746C]">
            Sinais e pagamentos
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#A6A29A]">
            Saídas · {periodMode === 'day' ? 'dia' : periodMode === 'range' ? 'período' : 'mês'}
          </div>
          <div className="mt-1.5 font-mono text-2xl font-medium text-[#F87171] tabular-nums">
            {formatCurrency(periodTotals.expenses)}
          </div>
          <div className="mt-1 text-[11px] text-[#78746C]">
            Equipamentos, aluguel e insumos
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#A6A29A]">
            Saldo {periodMode === 'day' ? 'do dia' : periodMode === 'range' ? 'do período' : 'do mês'}
          </div>
          <div
            className={`mt-1.5 font-mono text-2xl font-medium tabular-nums ${
              periodTotals.net >= 0 ? 'text-[#D4AF37]' : 'text-[#F87171]'
            }`}
          >
            {formatCurrency(periodTotals.net)}
          </div>
          <div className="mt-1 text-[11px] text-[#78746C] truncate">
            {periodLabel}
          </div>
        </div>
        <div className="p-4 sm:p-5 bg-[#12110C]">
          <div className="text-xs text-[#D4AF37]">Total do mês ({refMonthName.split(' ')[0]})</div>
          <div
            className={`mt-1.5 font-mono text-2xl font-medium tabular-nums ${
              monthTotals.net >= 0 ? 'text-[#F5F3EE]' : 'text-[#F87171]'
            }`}
          >
            {formatCurrency(monthTotals.net)}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#A6A29A] tabular-nums">
            +{formatCurrency(monthTotals.income)} · −{formatCurrency(monthTotals.expenses)}
          </div>
        </div>
      </div>

      {/* Type filter + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center p-1 rounded-md border border-[#25252C] bg-[#141418] w-fit">
          {(
            [
              { id: 'tudo', label: 'Tudo' },
              { id: 'entradas', label: 'Entradas' },
              { id: 'saidas', label: 'Saídas' },
              { id: 'pendentes', label: `A receber (${pendingItems.length})` },
            ] as Array<{ id: FlowFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFlowFilter(f.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                flowFilter === f.id
                  ? 'bg-[#1D190F] text-[#D4AF37]'
                  : 'text-[#A6A29A] hover:text-[#F5F3EE]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="h-3.5 w-3.5 text-[#78746C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente, saída ou categoria..."
            className="w-full md:w-64 rounded-md border border-[#25252C] bg-[#141418] pl-9 pr-3 py-2 text-xs text-[#F5F3EE] placeholder-[#6B675F] focus:border-[#D4AF37] focus:outline-none"
          />
        </div>
      </div>

      {/* CASHFLOW GROUPED BY DATE */}
      {flowFilter !== 'pendentes' ? (
        groupedByDate.length === 0 ? (
          <div className="rounded-lg border border-[#25252C] bg-[#141418] py-14 text-center space-y-3">
            <p className="text-sm text-[#A6A29A]">
              Nenhuma movimentação registrada neste período.
            </p>
            <button
              type="button"
              onClick={openNewExpense}
              className="px-4 py-2 text-xs font-semibold bg-[#D4AF37] text-[#0B0B0D] rounded-md"
            >
              Registrar saída do estúdio
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByDate.map((group) => (
              <div
                key={group.date}
                className="rounded-lg border border-[#25252C] bg-[#141418] overflow-hidden"
              >
                {/* Date header with daily subtotals */}
                <div className="px-4 sm:px-5 py-3 bg-[#0F0F12] border-b border-[#25252C] flex flex-wrap items-center justify-between gap-2">
                  <div className="font-display text-sm font-semibold text-[#F5F3EE]">
                    {formatWeekdayLong(group.date)}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums">
                    {group.dayIn > 0 && (
                      <span className="text-[#4ADE80]">+{formatCurrency(group.dayIn)}</span>
                    )}
                    {group.dayOut > 0 && (
                      <span className="text-[#F87171]">−{formatCurrency(group.dayOut)}</span>
                    )}
                    <span className="text-[#D4AF37] font-medium">
                      Dia: {formatCurrency(group.dayNet)}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-[#25252C]">
                  {group.entries.map((entry) => (
                    <div
                      key={entry.id}
                      className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#19191E] transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 p-1.5 rounded border shrink-0 ${
                            entry.direction === 'in'
                              ? 'border-[#22C55E]/30 bg-[#122419] text-[#4ADE80]'
                              : 'border-[#F87171]/30 bg-[#2A1414] text-[#F87171]'
                          }`}
                        >
                          {entry.direction === 'in' ? (
                            <ArrowDownLeft className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          )}
                        </span>

                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (entry.expense) openEditExpense(entry.expense);
                              else if (entry.appointment) onEditAppointment(entry.appointment);
                            }}
                            className="text-left text-sm font-medium text-[#F5F3EE] hover:text-[#D4AF37] transition-colors truncate block"
                          >
                            {entry.title}
                          </button>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#78746C]">
                            <span className={entry.kind === 'sinal' ? 'text-[#D4AF37]' : ''}>
                              {entry.subtitle}
                            </span>
                            {entry.method && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{PAYMENT_METHOD_LABELS[entry.method]}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pl-10 sm:pl-0">
                        <span
                          className={`font-mono text-sm font-medium tabular-nums whitespace-nowrap ${
                            entry.direction === 'in' ? 'text-[#4ADE80]' : 'text-[#F87171]'
                          }`}
                        >
                          {entry.direction === 'in' ? '+' : '−'} {formatCurrency(entry.amount)}
                        </span>

                        {entry.expense ? (
                          <button
                            type="button"
                            onClick={() => onDeleteExpense(entry.expense!.id)}
                            aria-label="Excluir saída"
                            className="p-1.5 text-[#78746C] hover:text-[#F87171] transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <span className="w-[26px]" aria-hidden="true" />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        /* PENDING DEPOSITS & OPEN BALANCES TAB */
        <div className="rounded-lg border border-[#25252C] bg-[#141418] overflow-x-auto">
          {pendingItems.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#A6A29A]">
              Nenhum sinal ou saldo em aberto no momento.
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[720px]">
              <thead>
                <tr className="border-b border-[#25252C] bg-[#0F0F12] text-xs font-medium text-[#A6A29A]">
                  <th className="py-3 px-4">Cliente e sessão</th>
                  <th className="py-3 px-4">Sessão</th>
                  <th className="py-3 px-4">Situação</th>
                  <th className="py-3 px-4 text-right">Saldo devedor</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#25252C] text-sm">
                {pendingItems.map((apt) => {
                  const client = clientMap.get(apt.clientId);
                  const needsDeposit = apt.depositStatus === 'pendente' && apt.depositAmount > 0;
                  const amount = needsDeposit ? apt.depositAmount : getDebtBalance(apt);
                  return (
                    <tr key={apt.id} className="hover:bg-[#19191E] transition-colors">
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => onEditAppointment(apt)}
                          className="text-left group"
                        >
                          <div className="font-medium text-[#F5F3EE] group-hover:text-[#D4AF37]">
                            {client?.name || 'Cliente'}
                          </div>
                          {apt.title && (
                            <div className="text-xs text-[#78746C] truncate max-w-[260px]">
                              {apt.title}
                            </div>
                          )}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-[#A6A29A] tabular-nums whitespace-nowrap">
                        {formatDateBR(apt.date)} · {apt.startTime}
                      </td>
                      <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                        {needsDeposit ? (
                          <span className="text-[#E5B84B]">Sinal pendente</span>
                        ) : (
                          <div className="space-y-0.5">
                            <div className="text-[#A6A29A]">Restante em aberto</div>
                            {apt.depositStatus === 'pago' && apt.depositPaidAt && (
                              <div className="font-mono text-[11px] text-[#78746C] tabular-nums">
                                Sinal pago em {formatDateBR(apt.depositPaidAt)}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs font-medium text-[#D4AF37] tabular-nums whitespace-nowrap">
                        {formatCurrency(amount)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {needsDeposit && (
                            <button
                              type="button"
                              onClick={() => handleChargeWhatsApp(apt)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-[#22C55E]/35 bg-[#122419] text-[#4ADE80] hover:bg-[#193322]"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              <span>Cobrar</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenPayment(apt, needsDeposit ? 'deposit' : 'balance')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded bg-[#D4AF37] text-[#0B0B0D] hover:bg-[#E5C35A]"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>{needsDeposit ? 'Receber sinal' : 'Receber saldo'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Modal: Registrar / Editar Saída do Estúdio */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-[2px]">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-lg border border-[#2D2A20] bg-[#141418] text-[#F5F3EE]"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#25252C]">
              <h2 className="font-display text-base font-semibold">
                {editingExpense ? 'Editar saída do estúdio' : 'Registrar saída do estúdio'}
              </h2>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                aria-label="Fechar"
                className="p-1 text-[#A6A29A] hover:text-[#F5F3EE]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveExpense} className="p-5 space-y-4">
              <div>
                <label className="block text-xs text-[#A6A29A] mb-1.5">Descrição *</label>
                <input
                  type="text"
                  required
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder="Ex: Aluguel, agulhas, tinta preta, fonte..."
                  className="w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2 text-sm text-[#F5F3EE] placeholder-[#6B675F] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#A6A29A] mb-1.5">Valor (R$) *</label>
                  <input
                    type="number"
                    required
                    step="0.01"
                    min="0.01"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="0,00"
                    className="w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2 text-sm font-mono tabular-nums text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A6A29A] mb-1.5">Data *</label>
                  <input
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2 text-sm font-mono tabular-nums text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#A6A29A] mb-1.5">Categoria</label>
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value as StudioExpenseCategory)}
                    className="w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#A6A29A] mb-1.5">Pagamento</label>
                  <select
                    value={expMethod}
                    onChange={(e) => setExpMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  >
                    {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#A6A29A] mb-1.5">Observações</label>
                <textarea
                  rows={2}
                  value={expNotes}
                  onChange={(e) => setExpNotes(e.target.value)}
                  placeholder="Fornecedor, número da nota, detalhes..."
                  className="w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#25252C]">
                {editingExpense ? (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteExpense(editingExpense.id);
                      setExpenseModalOpen(false);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs text-[#F87171] hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Excluir
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setExpenseModalOpen(false)}
                    className="px-4 py-2 text-xs text-[#A6A29A] border border-[#25252C] rounded-md"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 text-xs font-semibold bg-[#D4AF37] text-[#0B0B0D] hover:bg-[#E5C35A] rounded-md"
                  >
                    Salvar saída
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
