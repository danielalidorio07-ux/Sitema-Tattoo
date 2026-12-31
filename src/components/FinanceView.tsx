import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { MonthlyExpenseSheet } from '../types';
import { PersonalExpenseSheets } from './PersonalExpenseSheets';
import { downloadTextFile, formatCurrency, formatMonthYear } from '../utils/format';

interface FinanceViewProps {
  expenseSheets: Record<string, MonthlyExpenseSheet>;
  onUpdateMonthlySheet: (monthPrefix: string, nextSheet: MonthlyExpenseSheet) => void;
}

export function FinanceView({
  expenseSheets,
  onUpdateMonthlySheet,
}: FinanceViewProps) {
  const now = new Date();
  const [cursorYear, setCursorYear] = useState(now.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(now.getMonth());

  const monthPrefix = `${cursorYear}-${String(cursorMonth + 1).padStart(2, '0')}`;

  const changeMonth = (dir: -1 | 1) => {
    const next = new Date(cursorYear, cursorMonth + dir, 1);
    setCursorYear(next.getFullYear());
    setCursorMonth(next.getMonth());
  };

  const activeSheet = useMemo<MonthlyExpenseSheet>(() => {
    if (expenseSheets[monthPrefix]) return expenseSheets[monthPrefix];
    const keys = Object.keys(expenseSheets).sort();
    const fallbackKey = keys[keys.length - 1];
    if (fallbackKey && expenseSheets[fallbackKey]) {
      const base = expenseSheets[fallbackKey];
      return {
        fixed: base.fixed.map((r) => ({ ...r, spent: 0, paid: false })),
        variable: base.variable.map((r) => ({ ...r, spent: 0 })),
      };
    }
    return {
      fixed: [
        { id: 'fix_aluguel', name: 'Aluguel', dueDay: 5, planned: 0, spent: 0, paid: false },
        { id: 'fix_luz', name: 'Conta de luz', dueDay: 10, planned: 0, spent: 0, paid: false },
        { id: 'fix_agua', name: 'Conta de água', dueDay: 15, planned: 0, spent: 0, paid: false },
      ],
      variable: [
        { id: 'var_alimentacao', name: 'Alimentação', planned: 0, spent: 0 },
        { id: 'var_lazer', name: 'Lazer', planned: 0, spent: 0 },
        { id: 'var_maconha', name: 'Maconha', planned: 0, spent: 0 },
        { id: 'var_cuidados', name: 'Cuidados pessoais', planned: 0, spent: 0 },
      ],
    };
  }, [expenseSheets, monthPrefix]);

  const sheetTotals = useMemo(() => {
    const fixedSpent = activeSheet.fixed.reduce(
      (s, r) => s + (r.paid ? r.planned || r.spent || 0 : 0),
      0,
    );
    const variableSpent = activeSheet.variable.reduce((s, r) => s + (r.spent || 0), 0);
    const totalSpent = fixedSpent + variableSpent;
    const fixedPlanned = activeSheet.fixed.reduce((s, r) => s + (r.planned || 0), 0);
    const variablePlanned = activeSheet.variable.reduce((s, r) => s + (r.planned || 0), 0);
    const totalPlanned = fixedPlanned + variablePlanned;
    const fixedRemaining = activeSheet.fixed.reduce(
      (s, r) => s + (r.paid ? 0 : Math.max(0, r.planned || 0)),
      0,
    );
    const variableRemaining = activeSheet.variable.reduce(
      (s, r) => s + Math.max(0, (r.planned || 0) - (r.spent || 0)),
      0,
    );
    const totalRemaining = fixedRemaining + variableRemaining;
    return {
      totalSpent,
      totalPlanned,
      totalRemaining,
      fixedRemaining,
      variableRemaining,
    };
  }, [activeSheet]);

  const expenseBreakdown = useMemo(() => {
    const map = new Map<string, { label: string; amount: number; detail: string }>();

    for (const r of activeSheet.fixed) {
      const label = r.name.trim() || 'Despesa fixa';
      const amount = Math.max(0, r.planned || r.spent || 0);
      if (amount <= 0) continue;
      const key = label.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.amount += amount;
      } else {
        map.set(key, {
          label,
          amount,
          detail: r.paid ? 'Pago' : 'Falta pagar',
        });
      }
    }

    for (const r of activeSheet.variable) {
      const label = r.name.trim() || 'Despesa variável';
      const amount = Math.max(0, r.spent || 0, r.planned || 0);
      if (amount <= 0) continue;
      const key = label.toLowerCase();
      const existing = map.get(key);
      const detail =
        r.spent > 0 ? `Gasto: ${formatCurrency(r.spent)}` : 'Falta pagar';
      if (existing) {
        existing.amount += amount;
      } else {
        map.set(key, { label, amount, detail });
      }
    }

    const items = Array.from(map.values()).sort((a, b) => b.amount - a.amount);
    const total = items.reduce((s, item) => s + item.amount, 0);
    return items.map((item) => ({
      ...item,
      percent: total > 0 ? Math.round((item.amount / total) * 100) : 0,
    }));
  }, [activeSheet]);

  const handleExportCsv = () => {
    const escapeCell = (val: string | number) => {
      const s = String(val ?? '');
      if (s.includes(';') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };
    const rows: Array<Array<string | number>> = [
      ['Tipo', 'Despesa', 'Vencimento', 'Valor (R$)', 'Já gasto (R$)', 'Falta pagar (R$)', 'Status'],
      ...activeSheet.fixed.map((r) => [
        'Fixa',
        r.name,
        `Dia ${r.dueDay}`,
        r.planned.toFixed(2).replace('.', ','),
        (r.paid ? r.planned : 0).toFixed(2).replace('.', ','),
        (r.paid ? 0 : r.planned).toFixed(2).replace('.', ','),
        r.paid ? 'Pago' : 'Pendente',
      ]),
      ...activeSheet.variable.map((r) => [
        'Variável',
        r.name,
        '-',
        r.planned.toFixed(2).replace('.', ','),
        r.spent.toFixed(2).replace('.', ','),
        Math.max(0, r.planned - r.spent).toFixed(2).replace('.', ','),
        r.spent >= r.planned && r.planned > 0 ? 'Concluído' : 'Em andamento',
      ]),
    ];
    const csv = '\uFEFF' + rows.map((row) => row.map(escapeCell).join(';')).join('\n');
    downloadTextFile(`financeiro-pessoal-${monthPrefix}.csv`, csv, 'text/csv;charset=utf-8;');
  };

  return (
    <div className="space-y-6">
      {/* Month selector + CSV export */}
      <div className="flex flex-wrap items-center justify-between gap-4">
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

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#25252C] bg-[#141418] text-[#A6A29A] hover:text-[#F5F3EE] transition-colors whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" />
          <span>CSV</span>
        </button>
      </div>

      {/* KPI Strip — Gastos, Falta pagar e Total do mês */}
      <div className="grid grid-cols-1 sm:grid-cols-3 border border-[#25252C] rounded-lg bg-[#141418] divide-y sm:divide-y-0 sm:divide-x divide-[#25252C]">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#A6A29A]">Gastos</div>
          <div className="mt-1.5 font-mono text-2xl font-medium text-[#F87171] tabular-nums">
            {formatCurrency(sheetTotals.totalSpent)}
          </div>
          <div className="mt-1 text-[11px] text-[#78746C]">
            Total pago na planilha do mês
          </div>
        </div>
        <div className="p-4 sm:p-5 bg-[#12110C]">
          <div className="text-xs text-[#D4AF37]">Falta pagar</div>
          <div
            className={`mt-1.5 font-mono text-2xl font-medium tabular-nums ${
              sheetTotals.totalRemaining > 0 ? 'text-[#E5B84B]' : 'text-[#4ADE80]'
            }`}
          >
            {formatCurrency(sheetTotals.totalRemaining)}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#A6A29A] tabular-nums">
            Fixas: {formatCurrency(sheetTotals.fixedRemaining)} · Variáveis:{' '}
            {formatCurrency(sheetTotals.variableRemaining)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#A6A29A]">Total do mês</div>
          <div className="mt-1.5 font-mono text-2xl font-medium text-[#F5F3EE] tabular-nums">
            {formatCurrency(sheetTotals.totalPlanned)}
          </div>
          <div className="mt-1 text-[11px] text-[#78746C]">
            Fixas e variáveis somadas
          </div>
        </div>
      </div>

      {/* Planilhas editáveis: Despesas Fixas e Variáveis */}
      <PersonalExpenseSheets
        monthPrefix={monthPrefix}
        sheet={activeSheet}
        onChangeSheet={(next) => onUpdateMonthlySheet(monthPrefix, next)}
      />

      {/* Despesas breakdown using exact names from the spreadsheets */}
      <div className="rounded-lg border border-[#25252C] bg-[#141418] p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-[#F5F3EE]">Despesas</h3>
          <p className="text-xs text-[#78746C]">Distribuição dos nomes lançados nas planilhas</p>
        </div>

        {expenseBreakdown.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#78746C]">
            Preencha os valores nas planilhas acima para visualizar a distribuição.
          </p>
        ) : (
          <div className="space-y-3.5">
            {expenseBreakdown.map((item) => (
              <div key={item.label} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[#F5F3EE] truncate">{item.label}</span>
                    <span
                      className={`text-[11px] whitespace-nowrap ${
                        item.detail === 'Pago' ? 'text-[#4ADE80]' : 'text-[#78746C]'
                      }`}
                    >
                      · {item.detail}
                    </span>
                  </div>
                  <span className="font-mono text-[#A6A29A] tabular-nums whitespace-nowrap">
                    {formatCurrency(item.amount)} · {item.percent}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#0B0B0D] overflow-hidden">
                  <div
                    className="h-full bg-[#D4AF37] rounded-full transition-all"
                    style={{ width: `${Math.max(4, item.percent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
