import { FormEvent, useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import {
  FixedExpenseRow,
  MonthlyExpenseSheet,
  VariableExpenseRow,
} from '../types';
import { formatCurrency, generateId } from '../utils/format';

interface PersonalExpenseSheetsProps {
  monthPrefix: string;
  sheet: MonthlyExpenseSheet;
  onChangeSheet: (next: MonthlyExpenseSheet) => void;
}

export function PersonalExpenseSheets({
  monthPrefix,
  sheet,
  onChangeSheet,
}: PersonalExpenseSheetsProps) {
  const now = new Date();
  const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const todayDay = now.getDate();

  // Quick-add partial spend popover state for variable rows
  const [addingRowId, setAddingRowId] = useState<string | null>(null);
  const [addValue, setAddValue] = useState('');

  // Fixed expense handlers
  const updateFixedRow = (id: string, patch: Partial<FixedExpenseRow>) => {
    onChangeSheet({
      ...sheet,
      fixed: sheet.fixed.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...patch };
        if (patch.planned !== undefined) {
          next.spent = next.paid ? Math.max(0, next.planned) : 0;
        }
        return next;
      }),
    });
  };

  const toggleFixedPaid = (row: FixedExpenseRow) => {
    const nextPaid = !row.paid;
    updateFixedRow(row.id, {
      paid: nextPaid,
      spent: nextPaid ? Math.max(0, row.planned || 0) : 0,
    });
  };

  const addFixedRow = () => {
    const newRow: FixedExpenseRow = {
      id: generateId('fix'),
      name: 'Nova despesa fixa',
      dueDay: 10,
      planned: 0,
      spent: 0,
      paid: false,
    };
    onChangeSheet({ ...sheet, fixed: [...sheet.fixed, newRow] });
  };

  const deleteFixedRow = (id: string) => {
    onChangeSheet({ ...sheet, fixed: sheet.fixed.filter((r) => r.id !== id) });
  };

  // Variable expense handlers
  const updateVariableRow = (id: string, patch: Partial<VariableExpenseRow>) => {
    onChangeSheet({
      ...sheet,
      variable: sheet.variable.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const addVariableRow = () => {
    const newRow: VariableExpenseRow = {
      id: generateId('var'),
      name: 'Nova despesa variável',
      planned: 0,
      spent: 0,
    };
    onChangeSheet({ ...sheet, variable: [...sheet.variable, newRow] });
  };

  const deleteVariableRow = (id: string) => {
    onChangeSheet({ ...sheet, variable: sheet.variable.filter((r) => r.id !== id) });
  };

  const handleQuickAddSubmit = (e: FormEvent, row: VariableExpenseRow) => {
    e.preventDefault();
    const numeric = Number(String(addValue).replace(',', '.'));
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setAddingRowId(null);
      setAddValue('');
      return;
    }
    updateVariableRow(row.id, { spent: Number((row.spent + numeric).toFixed(2)) });
    setAddingRowId(null);
    setAddValue('');
  };

  // Subtotals
  const fixedPlanned = sheet.fixed.reduce((s, r) => s + (r.planned || 0), 0);
  const fixedSpent = sheet.fixed.reduce(
    (s, r) => s + (r.paid ? r.planned || r.spent || 0 : 0),
    0,
  );
  const fixedRemaining = sheet.fixed.reduce(
    (s, r) => s + (r.paid ? 0 : Math.max(0, r.planned || 0)),
    0,
  );
  const fixedPendingCount = sheet.fixed.filter((r) => !r.paid).length;

  const varPlanned = sheet.variable.reduce((s, r) => s + (r.planned || 0), 0);
  const varSpent = sheet.variable.reduce((s, r) => s + (r.spent || 0), 0);
  const varRemaining = sheet.variable.reduce(
    (s, r) => s + Math.max(0, (r.planned || 0) - (r.spent || 0)),
    0,
  );

  const cellInputText =
    'w-full bg-transparent px-2 py-1.5 text-sm text-[#F5F3EE] rounded border border-transparent hover:border-[#2E2E38] focus:border-[#D4AF37] focus:bg-[#0B0B0D] focus:outline-none transition-colors';
  const cellInputNum =
    'w-full bg-transparent px-2 py-1.5 text-right font-mono text-xs tabular-nums text-[#F5F3EE] rounded border border-transparent hover:border-[#2E2E38] focus:border-[#D4AF37] focus:bg-[#0B0B0D] focus:outline-none transition-colors';

  return (
    <div className="space-y-6">
      {/* PLANILHA 1: DESPESAS FIXAS */}
      <div className="rounded-lg border border-[#25252C] bg-[#141418] overflow-hidden">
        <div className="px-5 py-3.5 bg-[#0F0F12] border-b border-[#25252C] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[#F5F3EE]">
              Despesas fixas
            </h3>
            <p className="text-xs text-[#78746C]">
              Clique em qualquer célula para editar nome, vencimento ou valores ·{' '}
              {fixedPendingCount > 0 ? (
                <span className="text-[#E5B84B]">{fixedPendingCount} pendente(s)</span>
              ) : (
                <span className="text-[#4ADE80]">todas pagas</span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={addFixedRow}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#D4AF37]/40 bg-[#1D190F] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0B0B0D] transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Adicionar linha</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr className="border-b border-[#25252C] bg-[#111115] text-[11px] font-medium text-[#A6A29A]">
                <th className="py-2.5 px-3 border-r border-[#25252C]">Nome da despesa</th>
                <th className="py-2.5 px-3 border-r border-[#25252C] w-32 text-center">
                  Vencimento
                </th>
                <th className="py-2.5 px-3 border-r border-[#25252C] w-40 text-right">
                  Falta pagar (R$)
                </th>
                <th className="py-2.5 px-3 border-r border-[#25252C] w-36 text-center">
                  Status
                </th>
                <th className="py-2.5 px-2 w-10" aria-label="Excluir" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#25252C]">
              {sheet.fixed.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-[#78746C]">
                    Nenhuma despesa fixa adicionada. Clique em &quot;Adicionar linha&quot;.
                  </td>
                </tr>
              ) : (
                sheet.fixed.map((row) => {
                  const isOverdue =
                    !row.paid &&
                    (monthPrefix < currentMonthPrefix ||
                      (monthPrefix === currentMonthPrefix && row.dueDay < todayDay));
                  return (
                    <tr key={row.id} className="hover:bg-[#19191E] transition-colors">
                      <td className="px-1.5 py-1 border-r border-[#25252C]">
                        <input
                          type="text"
                          value={row.name}
                          aria-label="Nome da despesa fixa"
                          onChange={(e) => updateFixedRow(row.id, { name: e.target.value })}
                          className={cellInputText}
                        />
                      </td>
                      <td className="px-2 py-1 border-r border-[#25252C]">
                        <div className="flex items-center justify-center gap-1">
                          <span className="text-[11px] text-[#78746C]">Dia</span>
                          <input
                            type="number"
                            min={1}
                            max={31}
                            value={row.dueDay}
                            aria-label={`Dia de vencimento de ${row.name}`}
                            onChange={(e) =>
                              updateFixedRow(row.id, {
                                dueDay: Math.min(31, Math.max(1, Number(e.target.value) || 1)),
                              })
                            }
                            className="w-12 bg-transparent px-1 py-1 text-center font-mono text-xs tabular-nums text-[#F5F3EE] rounded border border-transparent hover:border-[#2E2E38] focus:border-[#D4AF37] focus:bg-[#0B0B0D] focus:outline-none"
                          />
                        </div>
                      </td>
                      <td className="px-1.5 py-1 border-r border-[#25252C]">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.planned}
                          aria-label={`Valor de ${row.name}`}
                          onChange={(e) =>
                            updateFixedRow(row.id, { planned: Number(e.target.value) || 0 })
                          }
                          className={`${cellInputNum} ${
                            row.paid ? 'text-[#78746C] line-through' : 'text-[#F5F3EE]'
                          }`}
                        />
                      </td>
                      <td className="px-2 py-1 border-r border-[#25252C] text-center">
                        <button
                          type="button"
                          onClick={() => toggleFixedPaid(row)}
                          className={`inline-flex items-center justify-center gap-1 w-full py-1 px-2 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                            row.paid
                              ? 'border-[#22C55E]/35 bg-[#122419] text-[#4ADE80] hover:bg-[#193322]'
                              : isOverdue
                                ? 'border-[#F87171]/40 bg-[#2A1414] text-[#FCA5A5] hover:bg-[#3A1C1C]'
                                : 'border-[#E5B84B]/35 bg-[#1D190F] text-[#E5B84B] hover:bg-[#2A2313]'
                          }`}
                        >
                          {row.paid && <Check className="h-3 w-3" />}
                          <span>{row.paid ? 'Pago' : isOverdue ? 'Vencida' : 'Pendente'}</span>
                        </button>
                      </td>
                      <td className="px-1 py-1 text-center">
                        <button
                          type="button"
                          onClick={() => deleteFixedRow(row.id)}
                          aria-label={`Excluir ${row.name}`}
                          className="p-1.5 text-[#78746C] hover:text-[#F87171] transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className="border-t border-[#25252C] bg-[#0F0F12] font-mono text-xs tabular-nums">
                <td colSpan={2} className="py-2.5 px-3 font-sans font-medium text-[#A6A29A]">
                  Subtotal fixas · Pago: {formatCurrency(fixedSpent)}
                </td>
                <td
                  className={`py-2.5 px-3 text-right font-medium ${
                    fixedRemaining === 0 ? 'text-[#4ADE80]' : 'text-[#D4AF37]'
                  }`}
                >
                  {formatCurrency(fixedRemaining)}
                </td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* PLANILHA 2: DESPESAS VARIÁVEIS */}
      <div className="rounded-lg border border-[#25252C] bg-[#141418] overflow-hidden">
        <div className="px-5 py-3.5 bg-[#0F0F12] border-b border-[#25252C] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[#F5F3EE]">
              Despesas variáveis
            </h3>
            <p className="text-xs text-[#78746C]">
              Edite o valor ou use o botão <strong className="text-[#D4AF37]">+</strong> para somar cada gasto do dia
            </p>
          </div>
          <button
            type="button"
            onClick={addVariableRow}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#D4AF37]/40 bg-[#1D190F] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0B0B0D] transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Adicionar linha</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-[#25252C] bg-[#111115] text-[11px] font-medium text-[#A6A29A]">
                <th className="py-2.5 px-3 border-r border-[#25252C]">Nome da despesa</th>
                <th className="py-2.5 px-3 border-r border-[#25252C] w-36 text-right">
                  Valor (R$)
                </th>
                <th className="py-2.5 px-3 border-r border-[#25252C] w-48 text-right">
                  Já gasto (R$)
                </th>
                <th className="py-2.5 px-3 border-r border-[#25252C] w-40 text-right">
                  Falta pagar
                </th>
                <th className="py-2.5 px-2 w-10" aria-label="Excluir" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#25252C]">
              {sheet.variable.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-[#78746C]">
                    Nenhuma despesa variável adicionada. Clique em &quot;Adicionar linha&quot;.
                  </td>
                </tr>
              ) : (
                sheet.variable.map((row) => {
                  const remaining = (row.planned || 0) - (row.spent || 0);
                  const isAdding = addingRowId === row.id;
                  return (
                    <tr key={row.id} className="hover:bg-[#19191E] transition-colors">
                      <td className="px-1.5 py-1 border-r border-[#25252C]">
                        <input
                          type="text"
                          value={row.name}
                          aria-label="Nome da despesa variável"
                          onChange={(e) => updateVariableRow(row.id, { name: e.target.value })}
                          className={cellInputText}
                        />
                      </td>
                      <td className="px-1.5 py-1 border-r border-[#25252C]">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.planned}
                          aria-label={`Valor previsto de ${row.name}`}
                          onChange={(e) =>
                            updateVariableRow(row.id, { planned: Number(e.target.value) || 0 })
                          }
                          className={cellInputNum}
                        />
                      </td>
                      <td className="px-1.5 py-1 border-r border-[#25252C]">
                        {isAdding ? (
                          <form
                            onSubmit={(e) => handleQuickAddSubmit(e, row)}
                            className="flex items-center gap-1"
                          >
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              autoFocus
                              value={addValue}
                              onChange={(e) => setAddValue(e.target.value)}
                              placeholder="Somar..."
                              className="w-full rounded border border-[#D4AF37] bg-[#0B0B0D] px-2 py-1 text-right font-mono text-xs text-[#F5F3EE] tabular-nums focus:outline-none"
                            />
                            <button
                              type="submit"
                              className="px-2 py-1 text-[11px] font-semibold bg-[#D4AF37] text-[#0B0B0D] rounded shrink-0"
                            >
                              OK
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAddingRowId(null);
                                setAddValue('');
                              }}
                              className="px-1.5 py-1 text-[11px] text-[#A6A29A]"
                            >
                              ×
                            </button>
                          </form>
                        ) : (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={row.spent}
                              aria-label={`Valor gasto de ${row.name}`}
                              onChange={(e) =>
                                updateVariableRow(row.id, { spent: Number(e.target.value) || 0 })
                              }
                              className={cellInputNum}
                            />
                            <button
                              type="button"
                              title={`Somar novo gasto em ${row.name}`}
                              onClick={() => {
                                setAddingRowId(row.id);
                                setAddValue('');
                              }}
                              className="p-1 rounded border border-[#25252C] text-[#D4AF37] hover:border-[#D4AF37]/60 hover:bg-[#1D190F] transition-colors shrink-0"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </td>
                      <td
                        className={`px-3 py-2 border-r border-[#25252C] text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                          remaining < 0
                            ? 'text-[#F87171]'
                            : remaining === 0 && row.planned > 0
                              ? 'text-[#4ADE80]'
                              : 'text-[#D4AF37]'
                        }`}
                      >
                        {remaining < 0
                          ? `Excedeu ${formatCurrency(Math.abs(remaining))}`
                          : formatCurrency(remaining)}
                      </td>
                      <td className="px-1 py-1 text-center">
                        <button
                          type="button"
                          onClick={() => deleteVariableRow(row.id)}
                          aria-label={`Excluir ${row.name}`}
                          className="p-1.5 text-[#78746C] hover:text-[#F87171] transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className="border-t border-[#25252C] bg-[#0F0F12] font-mono text-xs tabular-nums">
                <td className="py-2.5 px-3 font-sans font-medium text-[#A6A29A]">
                  Subtotal variáveis
                </td>
                <td className="py-2.5 px-3 text-right text-[#F5F3EE] font-medium">
                  {formatCurrency(varPlanned)}
                </td>
                <td className="py-2.5 px-3 text-right text-[#F5F3EE] font-medium">
                  {formatCurrency(varSpent)}
                </td>
                <td
                  className={`py-2.5 px-3 text-right font-medium ${
                    varRemaining < 0 ? 'text-[#F87171]' : 'text-[#D4AF37]'
                  }`}
                >
                  {formatCurrency(varRemaining)}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
