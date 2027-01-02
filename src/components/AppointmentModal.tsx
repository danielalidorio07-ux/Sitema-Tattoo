import { FormEvent, useEffect, useRef, useState } from 'react';
import { ChevronDown, Plus, Trash2, X } from 'lucide-react';
import {
  Appointment,
  Client,
  PaymentMethod,
  StudioSettings,
} from '../types';
import {
  formatCurrency,
  formatDateBR,
  formatDateISO,
  getPaidBalanceAmount,
  PAYMENT_METHOD_LABELS,
} from '../utils/format';

interface AppointmentModalProps {
  open: boolean;
  onClose: () => void;
  clients: Client[];
  settings: StudioSettings;
  editingAppointment?: Appointment | null;
  initialDate?: string;
  initialTime?: string;
  initialClientId?: string;
  onSaveAppointment: (
    apt: Omit<Appointment, 'id' | 'createdAt'> & { id?: string },
  ) => Appointment;
  onUpsertClient: (
    client: Omit<Client, 'id' | 'createdAt'> & { id?: string },
  ) => Client;
  onDeleteAppointment?: (id: string) => void;
}

function normalizePhoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    return digits.slice(2);
  }
  return digits;
}

function parseFlexibleAmount(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

export function AppointmentModal({
  open,
  onClose,
  clients,
  settings,
  editingAppointment,
  initialDate,
  initialTime,
  initialClientId,
  onSaveAppointment,
  onUpsertClient,
  onDeleteAppointment,
}: AppointmentModalProps) {
  const [matchedClientId, setMatchedClientId] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientInstagram, setClientInstagram] = useState('');

  const [date, setDate] = useState(formatDateISO(new Date()));
  const [startTime, setStartTime] = useState('14:00');
  const [durationHours, setDurationHours] = useState(settings.defaultDurationHours || 3);
  const [title, setTitle] = useState('');

  const [paymentScope, setPaymentScope] = useState<'none' | 'sinal' | 'total'>('none');
  const [paymentMenuOpen, setPaymentMenuOpen] = useState(false);
  const paymentMenuRef = useRef<HTMLDivElement>(null);

  const [totalPrice, setTotalPrice] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [depositPaidAt, setDepositPaidAt] = useState(formatDateISO(new Date()));
  const [depositMethod, setDepositMethod] = useState<PaymentMethod>('pix');

  // Remaining balance ("venda") payment fields
  const [recordBalance, setRecordBalance] = useState(false);
  const [balanceAmount, setBalanceAmount] = useState('');
  const [balancePaidAt, setBalancePaidAt] = useState(formatDateISO(new Date()));
  const [balanceMethod, setBalanceMethod] = useState<PaymentMethod>('pix');

  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!paymentMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (paymentMenuRef.current && !paymentMenuRef.current.contains(e.target as Node)) {
        setPaymentMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPaymentMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [paymentMenuOpen]);

  useEffect(() => {
    if (!open) return;
    const todayISO = formatDateISO(new Date());
    setError('');
    setPaymentMenuOpen(false);

    if (editingAppointment) {
      const existing = clients.find((c) => c.id === editingAppointment.clientId);
      setMatchedClientId(existing?.id || '');
      setClientPhone(existing?.phone || '');
      setClientName(existing?.name || '');
      setClientInstagram(existing?.instagram || '');
      setDate(editingAppointment.date);
      setStartTime(editingAppointment.startTime);
      setDurationHours(editingAppointment.durationHours);
      setTitle(editingAppointment.title);
      setTotalPrice(String(editingAppointment.totalPrice));

      const defaultDeposit =
        editingAppointment.depositAmount > 0
          ? editingAppointment.depositAmount
          : Math.round(
              (editingAppointment.totalPrice * (settings.defaultDepositPercent || 30)) / 100,
            );
      setDepositAmount(String(defaultDeposit));
      setDepositPaidAt(editingAppointment.depositPaidAt || todayISO);
      setDepositMethod(editingAppointment.depositMethod || 'pix');

      const paidBal = getPaidBalanceAmount(editingAppointment);
      const hasSplitHistory =
        editingAppointment.depositStatus === 'pago' &&
        editingAppointment.depositAmount > 0 &&
        editingAppointment.depositAmount < editingAppointment.totalPrice;
      const isUpfrontFull = editingAppointment.balancePaid && !hasSplitHistory;

      if (isUpfrontFull) {
        setPaymentScope('total');
      } else if (editingAppointment.depositStatus === 'pago' || paidBal > 0) {
        setPaymentScope('sinal');
      } else {
        setPaymentScope('none');
      }
      setRecordBalance(Boolean(editingAppointment.balancePaid || paidBal > 0));
      setBalanceAmount(
        paidBal > 0
          ? String(paidBal)
          : isUpfrontFull
            ? String(editingAppointment.totalPrice)
            : '',
      );
      setBalancePaidAt(editingAppointment.balancePaidAt || todayISO);
      setBalanceMethod(
        editingAppointment.balanceMethod || editingAppointment.depositMethod || 'pix',
      );
      setNotes(editingAppointment.notes || '');
    } else {
      const preset = initialClientId
        ? clients.find((c) => c.id === initialClientId)
        : undefined;
      setMatchedClientId(preset?.id || '');
      setClientPhone(preset?.phone || '');
      setClientName(preset?.name || '');
      setClientInstagram(preset?.instagram || '');
      setDate(initialDate || todayISO);
      setStartTime(initialTime || '14:00');
      setDurationHours(settings.defaultDurationHours || 3);
      setTitle('');
      setTotalPrice('');
      setDepositAmount('');
      setDepositPaidAt(todayISO);
      setDepositMethod('pix');
      setRecordBalance(false);
      setBalanceAmount('');
      setBalancePaidAt(todayISO);
      setBalanceMethod('pix');
      setPaymentScope('none');
      setNotes('');
    }
  }, [open, editingAppointment, initialDate, initialTime, initialClientId, clients, settings]);

  if (!open) return null;

  const findClientByPhone = (phoneValue: string): Client | undefined => {
    const key = normalizePhoneKey(phoneValue);
    if (key.length < 8) return undefined;
    return clients.find((c) => normalizePhoneKey(c.phone) === key);
  };

  const handlePhoneChange = (value: string) => {
    setClientPhone(value);
    const match = findClientByPhone(value);
    if (match) {
      setMatchedClientId(match.id);
      setClientName(match.name);
      setClientInstagram(match.instagram || '');
    } else {
      setMatchedClientId('');
    }
  };

  const matchedClient = matchedClientId
    ? clients.find((c) => c.id === matchedClientId)
    : undefined;

  const numericTotal = parseFlexibleAmount(totalPrice);
  const numericDeposit = parseFlexibleAmount(depositAmount);
  const numericBalance = parseFlexibleAmount(balanceAmount);

  const clampedDeposit = Math.min(numericTotal, numericDeposit);
  const effectiveDeposit = paymentScope === 'sinal' ? clampedDeposit : 0;
  const effectiveBalance = paymentScope === 'sinal' && recordBalance ? numericBalance : 0;
  const remaining =
    paymentScope === 'total'
      ? 0
      : Math.max(0, numericTotal - effectiveDeposit - effectiveBalance);

  const preserveSplitOnTotal =
    paymentScope === 'total' &&
    editingAppointment?.depositStatus === 'pago' &&
    editingAppointment.depositAmount > 0 &&
    editingAppointment.depositAmount < numericTotal;

  const applyDepositPercent = (pct: number) => {
    setDepositAmount(String(Math.round((numericTotal * pct) / 100)));
  };

  const handleOpenRecordSale = () => {
    if (!balanceAmount.trim()) {
      const pendingBal = Math.max(0, numericTotal - clampedDeposit);
      setBalanceAmount(pendingBal > 0 ? String(pendingBal) : '');
    }
    setBalancePaidAt(balancePaidAt || formatDateISO(new Date()));
    setRecordBalance(true);
  };

  const handleClearRecordSale = () => {
    setRecordBalance(false);
    setBalanceAmount('');
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!clientPhone.trim() || !clientName.trim()) {
      setError('Informe o telefone e o nome do cliente.');
      return;
    }

    const existingClient = matchedClient || findClientByPhone(clientPhone);
    let targetClient: Client;
    if (existingClient) {
      const needsUpdate =
        existingClient.name !== clientName.trim() ||
        existingClient.phone !== clientPhone.trim() ||
        (clientInstagram.trim() && (existingClient.instagram || '') !== clientInstagram.trim());
      targetClient = needsUpdate
        ? onUpsertClient({
            id: existingClient.id,
            name: clientName.trim(),
            phone: clientPhone.trim(),
            instagram: clientInstagram.trim() || existingClient.instagram || '',
          })
        : existingClient;
    } else {
      targetClient = onUpsertClient({
        name: clientName.trim(),
        phone: clientPhone.trim(),
        instagram: clientInstagram.trim(),
      });
    }

    const todayISO = formatDateISO(new Date());

    let nextFields: Pick<
      Appointment,
      | 'totalPrice'
      | 'depositAmount'
      | 'depositStatus'
      | 'depositPaidAt'
      | 'depositMethod'
      | 'balancePaid'
      | 'balanceAmount'
      | 'balanceMethod'
      | 'balancePaidAt'
      | 'status'
      | 'syncedToFinanceIds'
    >;

    if (paymentScope === 'total') {
      if (preserveSplitOnTotal && editingAppointment) {
        const splitBal = Math.max(0, numericTotal - editingAppointment.depositAmount);
        nextFields = {
          totalPrice: numericTotal,
          depositAmount: editingAppointment.depositAmount,
          depositStatus: 'pago',
          depositPaidAt: editingAppointment.depositPaidAt || todayISO,
          depositMethod: editingAppointment.depositMethod || depositMethod,
          balancePaid: true,
          balanceAmount: splitBal,
          balanceMethod,
          balancePaidAt: balancePaidAt || todayISO,
          status:
            editingAppointment.status === 'concluido' ? 'concluido' : 'confirmado',
          syncedToFinanceIds: {
            ...(editingAppointment.syncedToFinanceIds || {}),
            balanceAmount: splitBal,
          },
        };
      } else {
        nextFields = {
          totalPrice: numericTotal,
          depositAmount: 0,
          depositStatus: 'isento',
          depositPaidAt: undefined,
          depositMethod: undefined,
          balancePaid: true,
          balanceAmount: numericTotal,
          balanceMethod,
          balancePaidAt: balancePaidAt || todayISO,
          status:
            editingAppointment?.status === 'concluido' ? 'concluido' : 'confirmado',
          syncedToFinanceIds: {
            ...(editingAppointment?.syncedToFinanceIds || {}),
            balanceAmount: numericTotal,
          },
        };
      }
    } else if (paymentScope === 'sinal') {
      const hasBalancePayment = recordBalance && numericBalance > 0;
      const isFullyPaid =
        hasBalancePayment && clampedDeposit + numericBalance >= numericTotal - 0.005;
      nextFields = {
        totalPrice: numericTotal,
        depositAmount: clampedDeposit,
        depositStatus: 'pago',
        depositPaidAt: depositPaidAt || todayISO,
        depositMethod,
        balancePaid: isFullyPaid,
        balanceAmount: hasBalancePayment ? numericBalance : 0,
        balanceMethod: hasBalancePayment ? balanceMethod : undefined,
        balancePaidAt: hasBalancePayment ? balancePaidAt || todayISO : undefined,
        status: isFullyPaid
          ? editingAppointment?.status === 'concluido'
            ? 'concluido'
            : 'confirmado'
          : 'confirmado',
        syncedToFinanceIds: {
          ...(editingAppointment?.syncedToFinanceIds || {}),
          balanceAmount: hasBalancePayment ? numericBalance : 0,
        },
      };
    } else {
      nextFields = {
        totalPrice: numericTotal,
        depositAmount: 0,
        depositStatus: 'pendente',
        depositPaidAt: undefined,
        depositMethod: undefined,
        balancePaid: false,
        balanceAmount: 0,
        balanceMethod: undefined,
        balancePaidAt: undefined,
        status: editingAppointment?.status || 'agendado',
        syncedToFinanceIds: {
          ...(editingAppointment?.syncedToFinanceIds || {}),
          balanceAmount: 0,
        },
      };
    }

    onSaveAppointment({
      id: editingAppointment?.id,
      clientId: targetClient.id,
      date,
      startTime,
      durationHours: Math.max(0.5, Number(durationHours) || 1),
      title: title.trim(),
      ...nextFields,
      notes: notes.trim(),
    });

    onClose();
  };

  const inputClass =
    'w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2 text-sm text-[#F5F3EE] placeholder-[#6B675F] focus:border-[#D4AF37] focus:outline-none transition-colors';
  const labelClass = 'block text-xs font-medium text-[#A6A29A] mb-1.5';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="apt-modal-title"
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-lg border border-[#2D2A20] bg-[#141418] text-[#F5F3EE]"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#25252C] sticky top-0 bg-[#141418] z-10">
          <h2 id="apt-modal-title" className="font-display text-lg font-semibold text-[#F5F3EE]">
            {editingAppointment ? 'Editar agendamento' : 'Novo agendamento'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1.5 text-[#A6A29A] hover:text-[#F5F3EE] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="rounded-md border border-[#F87171]/40 bg-[#2A1414] px-3.5 py-2.5 text-xs text-[#FCA5A5]">
              {error}
            </div>
          )}

          {/* Cliente */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#D4AF37]">Cliente</span>
              {matchedClient ? (
                <span className="text-xs text-[#4ADE80]">Cliente já cadastrado</span>
              ) : clientPhone.trim() && clientName.trim() ? (
                <span className="text-xs text-[#78746C]">Será salvo na aba Clientes</span>
              ) : (
                <span className="text-xs text-[#78746C]">
                  Digite o telefone para buscar automaticamente
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelClass}>Telefone / WhatsApp *</label>
                <input
                  type="tel"
                  value={clientPhone}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  placeholder="(11) 99999-0000"
                  className={`${inputClass} font-mono tabular-nums`}
                  autoFocus={!editingAppointment}
                />
              </div>
              <div>
                <label className={labelClass}>Nome completo *</label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Ex: Ana Paula"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Instagram</label>
                <input
                  type="text"
                  value={clientInstagram}
                  onChange={(e) => setClientInstagram(e.target.value)}
                  placeholder="@usuario"
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          <div className="border-t border-[#25252C]" />

          {/* Data e horário */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Data da sessão *</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Horário inicial *</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                required
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Duração estimada (h)</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="12"
                value={durationHours}
                onChange={(e) => setDurationHours(Number(e.target.value))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
          </div>

          {/* Projeto */}
          <div>
            <label className={labelClass}>Projeto / descrição da tatuagem (opcional)</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Ramo botânico fine line com sombras leves"
              className={inputClass}
            />
          </div>

          <div className="border-t border-[#25252C]" />

          {/* Valores e pagamento */}
          <div className="space-y-4">
            {/* Valor total da sessão sempre visível acima do destaque */}
            <div>
              <label className={labelClass}>Valor total da sessão (R$)</label>
              <input
                type="text"
                inputMode="decimal"
                value={totalPrice}
                onChange={(e) => setTotalPrice(e.target.value)}
                placeholder="0,00"
                className={`${inputClass} sm:max-w-[240px] text-base font-mono font-medium tabular-nums`}
              />
            </div>

            {/* Destaque: Valor total + Saldo devedor */}
            <div className="rounded-lg border border-[#2D2A20] bg-[#0F0F12] p-4 space-y-3">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-[11px] font-medium text-[#A6A29A]">Valor total</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[#F5F3EE] tabular-nums">
                    {formatCurrency(numericTotal)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-medium text-[#A6A29A]">Saldo devedor</div>
                  <div
                    className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                      remaining <= 0.005 ? 'text-[#4ADE80]' : 'text-[#E5B84B]'
                    }`}
                  >
                    {remaining <= 0.005 ? 'Quitado' : formatCurrency(remaining)}
                  </div>
                </div>
              </div>

              {(paymentScope === 'sinal' || paymentScope === 'total') && (
                <div className="pt-2.5 border-t border-[#25252C] space-y-1 font-mono text-[11px] tabular-nums">
                  {paymentScope === 'sinal' && depositPaidAt && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[#D4AF37]">
                      <span>Sinal pago</span>
                      <span>
                        {formatDateBR(depositPaidAt)} · {formatCurrency(clampedDeposit)} ·{' '}
                        {PAYMENT_METHOD_LABELS[depositMethod]}
                      </span>
                    </div>
                  )}
                  {paymentScope === 'sinal' && recordBalance && numericBalance > 0 && balancePaidAt && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[#4ADE80]">
                      <span>Saldo devedor pago</span>
                      <span>
                        {formatDateBR(balancePaidAt)} · {formatCurrency(numericBalance)} ·{' '}
                        {PAYMENT_METHOD_LABELS[balanceMethod]}
                      </span>
                    </div>
                  )}
                  {paymentScope === 'total' && balancePaidAt && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[#4ADE80]">
                      <span>Valor total pago</span>
                      <span>
                        {formatDateBR(balancePaidAt)} · {formatCurrency(numericTotal)} ·{' '}
                        {PAYMENT_METHOD_LABELS[balanceMethod]}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Botão "Selecionar pagamento" */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div ref={paymentMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setPaymentMenuOpen((v) => !v)}
                  aria-expanded={paymentMenuOpen}
                  aria-haspopup="menu"
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap ${
                    paymentScope === 'none'
                      ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B0B0D] hover:bg-[#E5C35A]'
                      : 'bg-[#1D190F] border-[#D4AF37]/50 text-[#D4AF37] hover:border-[#D4AF37]'
                  }`}
                >
                  <span>
                    {paymentScope === 'none'
                      ? 'Selecionar pagamento'
                      : paymentScope === 'sinal'
                        ? 'Pagamento: Sinal'
                        : 'Pagamento: Valor total'}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      paymentMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {paymentMenuOpen && (
                  <div
                    role="menu"
                    className="absolute left-0 mt-1.5 z-30 w-52 rounded-md border border-[#332D1B] bg-[#141418] shadow-2xl p-1"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setPaymentScope('sinal');
                        setPaymentMenuOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded text-xs transition-colors ${
                        paymentScope === 'sinal'
                          ? 'bg-[#1D190F] text-[#D4AF37] font-semibold'
                          : 'text-[#F5F3EE] hover:bg-[#1E1E24]'
                      }`}
                    >
                      Sinal
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setPaymentScope('total');
                        setPaymentMenuOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded text-xs transition-colors ${
                        paymentScope === 'total'
                          ? 'bg-[#1D190F] text-[#D4AF37] font-semibold'
                          : 'text-[#F5F3EE] hover:bg-[#1E1E24]'
                      }`}
                    >
                      Valor total
                    </button>
                    {paymentScope !== 'none' && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPaymentScope('none');
                          setRecordBalance(false);
                          setPaymentMenuOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded text-xs text-[#A6A29A] hover:text-[#F5F3EE] hover:bg-[#1E1E24] border-t border-[#25252C] mt-1 pt-2"
                      >
                        Sem pagamento agora
                      </button>
                    )}
                  </div>
                )}
              </div>

              {paymentScope === 'sinal' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-[#78746C]">Calcular:</span>
                  {[20, 30, 50].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => applyDepositPercent(pct)}
                      className="px-2 py-1 border border-[#25252C] rounded text-[#A6A29A] hover:text-[#D4AF37] hover:border-[#D4AF37]/40 font-mono tabular-nums transition-colors"
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              )}
            </div>

            {paymentScope === 'sinal' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={labelClass}>Valor do sinal (R$)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={depositAmount}
                      onChange={(e) => setDepositAmount(e.target.value)}
                      placeholder="Ex: 357"
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Data de pagamento</label>
                    <input
                      type="date"
                      value={depositPaidAt}
                      onChange={(e) => setDepositPaidAt(e.target.value)}
                      required
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Forma de pagamento</label>
                    <select
                      value={depositMethod}
                      onChange={(e) => setDepositMethod(e.target.value as PaymentMethod)}
                      className={inputClass}
                    >
                      {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Botão e linha única de Registrar saldo devedor */}
                {!recordBalance ? (
                  <button
                    type="button"
                    onClick={handleOpenRecordSale}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#2D2A20] bg-[#0F0F12] text-xs font-medium text-[#D4AF37] hover:border-[#D4AF37]/60 hover:bg-[#1D190F] transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Registrar saldo devedor</span>
                  </button>
                ) : (
                  <div className="rounded-md border border-[#2D2A20] bg-[#0F0F12] p-3 space-y-2">
                    <div className="text-[11px] font-medium text-[#D4AF37]">
                      Registrar saldo devedor
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1fr_auto] gap-2.5 items-end">
                      <div>
                        <label className={labelClass}>Data</label>
                        <input
                          type="date"
                          value={balancePaidAt}
                          onChange={(e) => setBalancePaidAt(e.target.value)}
                          required
                          className={`${inputClass} font-mono tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Valor (R$)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={balanceAmount}
                          onChange={(e) => setBalanceAmount(e.target.value)}
                          placeholder="0,00"
                          className={`${inputClass} font-mono tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Forma de pagamento</label>
                        <select
                          value={balanceMethod}
                          onChange={(e) => setBalanceMethod(e.target.value as PaymentMethod)}
                          className={inputClass}
                        >
                          {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={handleClearRecordSale}
                        aria-label="Remover saldo devedor"
                        title="Remover saldo devedor"
                        className="h-[38px] px-2.5 rounded-md border border-[#25252C] text-[#A6A29A] hover:text-[#F87171] hover:border-[#F87171]/40 transition-colors flex items-center justify-center"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {paymentScope === 'total' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={labelClass}>Data</label>
                    <input
                      type="date"
                      value={balancePaidAt}
                      onChange={(e) => setBalancePaidAt(e.target.value)}
                      required
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Valor (R$)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={totalPrice}
                      onChange={(e) => setTotalPrice(e.target.value)}
                      placeholder="0,00"
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Forma de pagamento</label>
                    <select
                      value={balanceMethod}
                      onChange={(e) => setBalanceMethod(e.target.value as PaymentMethod)}
                      className={inputClass}
                    >
                      {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {preserveSplitOnTotal && editingAppointment && (
                  <div className="text-xs text-[#A6A29A] font-mono tabular-nums">
                    Sinal já registrado: {formatCurrency(editingAppointment.depositAmount)}
                    {editingAppointment.depositPaidAt
                      ? ` em ${formatDateBR(editingAppointment.depositPaidAt)}`
                      : ''}
                    {editingAppointment.depositMethod
                      ? ` (${PAYMENT_METHOD_LABELS[editingAppointment.depositMethod]})`
                      : ''}
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <label className={labelClass}>Observações e referências</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Agulhas previstas, alergias, ajustes do decalque..."
              className={inputClass}
            />
          </div>

          {/* Footer actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#25252C]">
            <div>
              {editingAppointment && onDeleteAppointment && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteAppointment(editingAppointment.id);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#F87171] hover:bg-[#2A1414] rounded-md transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Excluir</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-[#A6A29A] hover:text-[#F5F3EE] border border-[#25252C] rounded-md transition-colors whitespace-nowrap"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-sm font-semibold bg-[#D4AF37] text-[#0B0B0D] hover:bg-[#E5C35A] rounded-md transition-colors whitespace-nowrap"
              >
                {editingAppointment ? 'Salvar alterações' : 'Agendar sessão'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
