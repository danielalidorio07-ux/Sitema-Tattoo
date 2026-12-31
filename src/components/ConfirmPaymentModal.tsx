import { FormEvent, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Appointment, PaymentMethod } from '../types';
import {
  formatCurrency,
  formatDateISO,
  getRemainingBalance,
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
    method: PaymentMethod,
    paidDate: string,
    alsoRecordInFinance: boolean,
  ) => void;
}

export function ConfirmPaymentModal({
  open,
  onClose,
  mode,
  appointment,
  clientName,
  onConfirm,
}: ConfirmPaymentModalProps) {
  const [method, setMethod] = useState<PaymentMethod>('pix');
  const [paidDate, setPaidDate] = useState(formatDateISO(new Date()));
  const [recordInFinance, setRecordInFinance] = useState(true);

  useEffect(() => {
    if (!open) return;
    setMethod('pix');
    setPaidDate(formatDateISO(new Date()));
    setRecordInFinance(true);
  }, [open, appointment]);

  if (!open || !appointment) return null;

  const amount =
    mode === 'deposit' ? appointment.depositAmount : getRemainingBalance(appointment);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onConfirm(appointment.id, method, paidDate, recordInFinance);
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
            {mode === 'deposit' ? 'Confirmar sinal recebido' : 'Receber saldo da sessão'}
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
            <div className="pt-2 font-mono text-2xl font-medium text-[#D4AF37] tabular-nums">
              {formatCurrency(amount)}
            </div>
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
              <label className="block text-xs text-[#A6A29A] mb-1.5">Data recebida</label>
              <input
                type="date"
                value={paidDate}
                onChange={(e) => setPaidDate(e.target.value)}
                required
                className="w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2 text-sm font-mono tabular-nums text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[#A6A29A] cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={recordInFinance}
              onChange={(e) => setRecordInFinance(e.target.checked)}
              className="mt-0.5 accent-[#D4AF37] h-4 w-4 rounded"
            />
            <span>Lançar automaticamente como entrada na aba Financeiro Pessoal</span>
          </label>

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
