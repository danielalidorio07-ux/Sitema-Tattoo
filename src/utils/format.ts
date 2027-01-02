import { Appointment, Client, PaymentMethod, StudioSettings } from '../types';

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatPhoneBR(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  const local = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return phone;
}

export function normalizeWhatsAppDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    return digits;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = normalizeWhatsAppDigits(phone);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function formatDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatDateBR(dateStr: string): string {
  if (!dateStr) return '';
  const date = parseISODate(dateStr);
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function formatDateShortBR(dateStr: string): string {
  if (!dateStr) return '';
  const date = parseISODate(dateStr);
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
  })
    .format(date)
    .replace('.', '');
}

export function formatMonthYear(year: number, monthIndex: number): string {
  const label = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, monthIndex, 1));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function formatWeekdayLong(dateStr: string): string {
  const date = parseISODate(dateStr);
  const label = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function formatDateTimeBR(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function addDays(dateStr: string, days: number): string {
  const date = parseISODate(dateStr);
  date.setDate(date.getDate() + days);
  return formatDateISO(date);
}

export function getAppointmentDateTime(appointment: Pick<Appointment, 'date' | 'startTime'>): Date {
  const [y, m, d] = appointment.date.split('-').map(Number);
  const [hh, mm] = appointment.startTime.split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0);
}

export function formatEndTime(startTime: string, durationHours: number): string {
  const [hh, mm] = startTime.split(':').map(Number);
  const totalMinutes = (hh || 0) * 60 + (mm || 0) + Math.round(durationHours * 60);
  const endH = Math.floor(totalMinutes / 60) % 24;
  const endM = totalMinutes % 60;
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
}

export function getRemainingBalance(appointment: Appointment): number {
  const deducted = appointment.depositStatus === 'pago' ? appointment.depositAmount : 0;
  return Math.max(0, appointment.totalPrice - deducted);
}

export function getPaidBalanceAmount(appointment: Appointment): number {
  if (
    typeof appointment.balanceAmount === 'number' &&
    Number.isFinite(appointment.balanceAmount) &&
    appointment.balanceAmount >= 0
  ) {
    return appointment.balanceAmount;
  }
  return appointment.balancePaid ? getRemainingBalance(appointment) : 0;
}

export function getDebtBalance(appointment: Appointment): number {
  if (appointment.balancePaid) return 0;
  const depositPaid = appointment.depositStatus === 'pago' ? appointment.depositAmount : 0;
  const partialBalance =
    typeof appointment.balanceAmount === 'number' &&
    Number.isFinite(appointment.balanceAmount) &&
    appointment.balanceAmount > 0
      ? appointment.balanceAmount
      : 0;
  return Math.max(0, appointment.totalPrice - depositPaid - partialBalance);
}

export function interpolateReminderTemplate(
  template: string,
  appointment: Appointment,
  client: Client | undefined,
  settings: StudioSettings,
): string {
  const firstName = (client?.name || 'Cliente').trim().split(' ')[0];
  const remaining = getRemainingBalance(appointment);
  const replacements: Record<string, string> = {
    '{cliente}': firstName,
    '{nome_completo}': client?.name || 'Cliente',
    '{data}': formatDateBR(appointment.date),
    '{hora}': appointment.startTime,
    '{tatuagem}': appointment.title || 'sua tatuagem',
    '{sinal}': formatCurrency(appointment.depositAmount),
    '{total}': formatCurrency(appointment.totalPrice),
    '{restante}': formatCurrency(remaining),
    '{pix}': settings.pixKey || '(configurar chave Pix)',
    '{endereco}': settings.studioAddress || '(configurar endereço)',
    '{estudio}': settings.studioName,
    '{artista}': settings.artistName,
  };

  let output = template;
  Object.entries(replacements).forEach(([key, val]) => {
    output = output.split(key).join(val);
  });
  return output;
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function exportTransactionsToCsv(
  rows: Array<{
    date: string;
    type: string;
    description: string;
    category: string;
    method: string;
    paid: boolean;
    amount: number;
    notes?: string;
  }>,
  filename: string,
): void {
  const header = ['Data', 'Tipo', 'Descrição', 'Categoria', 'Pagamento', 'Status', 'Valor (R$)', 'Observações'];
  const escapeCell = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    header.join(';'),
    ...rows.map((r) =>
      [
        formatDateBR(r.date),
        r.type === 'receita' ? 'Receita' : 'Despesa',
        r.description,
        r.category,
        r.method,
        r.paid ? 'Pago' : 'Pendente',
        r.amount.toFixed(2).replace('.', ','),
        r.notes || '',
      ]
        .map(escapeCell)
        .join(';'),
    ),
  ];
  downloadTextFile(filename, '\uFEFF' + lines.join('\n'), 'text/csv;charset=utf-8;');
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  credito: 'Crédito',
  debito: 'Débito',
};

export const STATUS_LABELS: Record<string, string> = {
  agendado: 'Agendado',
  confirmado: 'Confirmado',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
  falta: 'Falta',
};

export const DEPOSIT_STATUS_LABELS: Record<string, string> = {
  pendente: 'Pendente',
  pago: 'Pago',
  isento: 'Isento',
};
