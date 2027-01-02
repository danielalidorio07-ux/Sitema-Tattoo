import { FormEvent, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Appointment, PaymentMethod } from '../types';
import {
  formatCurrency,
  formatDateBR,
  formatDateISO,
  getDebtBalance,
  getPaidBalanceAmount,
  PAYMENT_METHOD_LABELS,
} from '../utils/format';

interface ConfirmPaymentModalProps {
  open: boolean;
  onClose: () => void;
  mode: 'deposit' | 'balance';
  appointment: Appointment | null;
  clientName: string;
  onConfirm: (
    appointmentId: string,
    amount: number,
    method: PaymentMethod,
    paidDate: string,
    alsoRecordInFinance: boolean,
  ) => void;
}

function parseFlexibleAmount(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

export function ConfirmPaymentModal({
  open,
  onClose,
  mode,
  appointment,
  clientName,
  onConfirm,
}: ConfirmPaymentModalProps) {
  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('pix');
  const [paidDate, setPaidDate] = useState(formatDateISO(new Date()));

  useEffect(() => {
    if (!open || !appointment) return;
    const defaultAmount =
      mode === 'deposit' ? appointment.depositAmount : getDebtBalance(appointment);
    setAmountInput(defaultAmount > 0 ? String(defaultAmount) : '');
    setMethod(
      mode === 'deposit'
        ? appointment.depositMethod || 'pix'
        : appointment.balanceMethod || 'pix',
    );
    setPaidDate(formatDateISO(new Date()));
  }, [open, appointment, mode]);

  if (!open || !appointment) return null;

  const numericAmount = parseFlexibleAmount(amountInput);
  const depositAlreadyPaid =
    appointment.depositStatus === 'pago' ? appointment.depositAmount : 0;
  const partialBalancePaid =
    mode === 'balance' && !appointment.balancePaid ? getPaidBalanceAmount(appointment) : 0;

  const projectedRemaining =
    mode === 'deposit'
      ? Math.max(0, appointment.totalPrice - numericAmount)
      : Math.max(0, appointment.totalPrice - depositAlreadyPaid - partialBalancePaid - numericAmount);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onConfirm(appointment.id, numericAmount, method, paidDate, false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-lg border border-[#2D2A20] bg-[#141418] text-[#F5F3EE]"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#25252C]">
          <h2 className="font-display text-base font-semibold">
            {mode === 'deposit' ? 'Registrar pagamento do sinal' : 'Registrar pagamento do restante'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1 text-[#A6A29A] hover:text-[#F5F3EE]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="pb-3 border-b border-[#25252C] space-y-1">
            <div className="text-sm font-medium text-[#F5F3EE]">{clientName}</div>
            {appointment.title && (
              <div className="text-xs text-[#A6A29A]">{appointment.title}</div>
            )}
            <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-[#78746C] font-mono tabular-nums">
              <span>Total: {formatCurrency(appointment.totalPrice)}</span>
              {mode === 'balance' && appointment.depositStatus === 'pago' && (
                <span>
                  Sinal pago: {formatCurrency(appointment.depositAmount)}
                  {appointment.depositPaidAt ? ` (${formatDateBR(appointment.depositPaidAt)})` : ''}
                </span>
              )}
            </div>
            {partialBalancePaid > 0 && (
              <div className="text-xs text-[#A6A29A] font-mono tabular-nums">
                Já pago do restante: {formatCurrency(partialBalancePaid)}
                {appointment.balancePaidAt ? ` (${formatDateBR(appointment.balancePaidAt)})` : ''}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs text-[#A6A29A] mb-1.5">
              {mode === 'deposit' ? 'Valor pago do sinal (R$)' : 'Valor pago (R$)'}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="0,00"
              required
              autoFocus
              className="w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2.5 text-lg font-mono font-medium tabular-nums text-[#D4AF37] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#A6A29A] mb-1.5">Forma de pagamento</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
              >
                {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#A6A29A] mb-1.5">
                {mode === 'deposit' ? 'Data do pagamento do sinal' : 'Data do pagamento'}
              </label>
              <input
                type="date"
                value={paidDate}
                onChange={(e) => setPaidDate(e.target.value)}
                required
                className="w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2 text-sm font-mono tabular-nums text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 text-xs border-t border-[#25252C]/70">
            <span className="text-[#A6A29A]">Saldo devedor após este pagamento</span>
            <span
              className={`font-mono text-sm font-medium tabular-nums ${
                projectedRemaining <= 0.005 ? 'text-[#4ADE80]' : 'text-[#F5F3EE]'
              }`}
            >
              {projectedRemaining <= 0.005 ? 'Quitado (R$ 0,00)' : formatCurrency(projectedRemaining)}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#25252C]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-[#A6A29A] hover:text-[#F5F3EE] border border-[#25252C] rounded-md"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold bg-[#D4AF37] text-[#0B0B0D] hover:bg-[#E5C35A] rounded-md"
            >
              Confirmar recebimento
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
