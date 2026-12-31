import { FormEvent, useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import {
  Appointment,
  Client,
  PaymentMethod,
  StudioSettings,
} from '../types';
import {
  formatCurrency,
  formatDateISO,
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
  const [totalPrice, setTotalPrice] = useState('600');
  const [depositAmount, setDepositAmount] = useState('180');
  const [paymentScope, setPaymentScope] = useState<'sinal' | 'total'>('sinal');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pix');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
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
      const isFullPaid =
        editingAppointment.balancePaid ||
        (editingAppointment.depositStatus === 'pago' &&
          editingAppointment.totalPrice > 0 &&
          editingAppointment.depositAmount >= editingAppointment.totalPrice);
      setPaymentScope(isFullPaid ? 'total' : 'sinal');
      setPaymentMethod(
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
      setDate(initialDate || formatDateISO(new Date()));
      setStartTime(initialTime || '14:00');
      setDurationHours(settings.defaultDurationHours || 3);
      setTitle('');
      const defaultTotal = 600;
      setTotalPrice(String(defaultTotal));
      setDepositAmount(
        String(Math.round((defaultTotal * (settings.defaultDepositPercent || 30)) / 100)),
      );
      setPaymentScope('sinal');
      setPaymentMethod('pix');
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

  const numericTotal = Math.max(0, Number(totalPrice) || 0);
  const numericDeposit = Math.max(0, Number(depositAmount) || 0);
  const remaining =
    paymentScope === 'total' ? 0 : Math.max(0, numericTotal - numericDeposit);

  const applyDepositPercent = (pct: number) => {
    setDepositAmount(String(Math.round((numericTotal * pct) / 100)));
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
    const preserveSplitHistory =
      paymentScope === 'total' &&
      editingAppointment?.depositStatus === 'pago' &&
      editingAppointment.depositAmount > 0 &&
      editingAppointment.depositAmount < numericTotal;

    const nextFields =
      paymentScope === 'total'
        ? preserveSplitHistory
          ? {
              depositAmount: editingAppointment.depositAmount,
              depositStatus: 'pago' as const,
              depositPaidAt: editingAppointment.depositPaidAt || todayISO,
              depositMethod: editingAppointment.depositMethod || paymentMethod,
              balancePaid: true,
              balanceMethod: editingAppointment.balanceMethod || paymentMethod,
              balancePaidAt: editingAppointment.balancePaidAt || todayISO,
              status:
                editingAppointment.status === 'concluido'
                  ? ('concluido' as const)
                  : ('confirmado' as const),
            }
          : {
              depositAmount: 0,
              depositStatus: 'isento' as const,
              depositPaidAt: undefined,
              depositMethod: undefined,
              balancePaid: true,
              balanceMethod: paymentMethod,
              balancePaidAt: editingAppointment?.balancePaidAt || todayISO,
              status:
                editingAppointment?.status === 'concluido'
                  ? ('concluido' as const)
                  : ('confirmado' as const),
            }
        : {
            depositAmount: Math.min(numericTotal, numericDeposit),
            depositStatus: 'pago' as const,
            depositPaidAt: editingAppointment?.depositPaidAt || todayISO,
            depositMethod: paymentMethod,
            balancePaid: false,
            balanceMethod: undefined,
            balancePaidAt: undefined,
            status: 'confirmado' as const,
          };

    onSaveAppointment({
      id: editingAppointment?.id,
      clientId: targetClient.id,
      date,
      startTime,
      durationHours: Math.max(0.5, Number(durationHours) || 1),
      title: title.trim(),
      totalPrice: numericTotal,
      ...nextFields,
      notes: notes.trim(),
      syncedToFinanceIds: editingAppointment?.syncedToFinanceIds,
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
                <span className="text-xs text-[#4ADE80]">
                  Cliente já cadastrado
                </span>
              ) : clientPhone.trim() && clientName.trim() ? (
                <span className="text-xs text-[#78746C]">
                  Será salvo na aba Clientes
                </span>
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

          {/* Valores e pagamento recebido */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#D4AF37]">Valores e pagamento</span>
              {paymentScope === 'sinal' && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#78746C]">Calcular sinal:</span>
                  {[20, 30, 50].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => applyDepositPercent(pct)}
                      className="px-2 py-0.5 border border-[#25252C] rounded text-[#A6A29A] hover:text-[#D4AF37] hover:border-[#D4AF37]/40 font-mono tabular-nums transition-colors"
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="inline-flex rounded-md border border-[#25252C] bg-[#0B0B0D] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPaymentScope('sinal')}
                className={`px-3.5 py-1.5 rounded-sm font-medium transition-colors whitespace-nowrap ${
                  paymentScope === 'sinal'
                    ? 'bg-[#D4AF37] text-[#0B0B0D]'
                    : 'text-[#A6A29A] hover:text-[#F5F3EE]'
                }`}
              >
                Pagou sinal
              </button>
              <button
                type="button"
                onClick={() => setPaymentScope('total')}
                className={`px-3.5 py-1.5 rounded-sm font-medium transition-colors whitespace-nowrap ${
                  paymentScope === 'total'
                    ? 'bg-[#D4AF37] text-[#0B0B0D]'
                    : 'text-[#A6A29A] hover:text-[#F5F3EE]'
                }`}
              >
                Pagou valor total
              </button>
            </div>

            <div
              className={`grid grid-cols-1 gap-3 ${
                paymentScope === 'sinal' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
              }`}
            >
              <div>
                <label className={labelClass}>Valor total (R$)</label>
                <input
                  type="number"
                  min="0"
                  step="10"
                  value={totalPrice}
                  onChange={(e) => setTotalPrice(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              {paymentScope === 'sinal' && (
                <div>
                  <label className={labelClass}>Valor do sinal pago (R$)</label>
                  <input
                    type="number"
                    min="0"
                    step="10"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
              )}
              <div>
                <label className={labelClass}>Forma de pagamento</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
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

            <div className="flex items-center justify-between pt-2 text-xs border-t border-[#25252C]/70">
              <span className="text-[#A6A29A]">Saldo restante no dia da sessão</span>
              <span
                className={`font-mono text-sm font-medium tabular-nums ${
                  remaining === 0 ? 'text-[#4ADE80]' : 'text-[#F5F3EE]'
                }`}
              >
                {remaining === 0 ? 'Quitado (R$ 0,00)' : formatCurrency(remaining)}
              </span>
            </div>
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
