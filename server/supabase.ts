import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type {
  Appointment,
  AppointmentStatus,
  Client,
  DepositStatus,
  FixedExpenseRow,
  MonthlyExpenseSheet,
  PaymentMethod,
  PersonalBudgetCategory,
  PersonalTransaction,
  ReminderLog,
  ReminderRule,
  ReminderTriggerType,
  StudioDataState,
  StudioExpense,
  StudioExpenseCategory,
  StudioSettings,
  TransactionCategory,
  TransactionRecurrence,
  TransactionType,
  VariableExpenseRow,
} from '../src/types.ts';

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

const VALID_PAYMENT_METHODS = new Set<PaymentMethod>(['pix', 'dinheiro', 'credito', 'debito']);
const VALID_APPOINTMENT_STATUS = new Set<AppointmentStatus>([
  'agendado',
  'confirmado',
  'concluido',
  'cancelado',
  'falta',
]);
const VALID_DEPOSIT_STATUS = new Set<DepositStatus>(['pendente', 'pago', 'isento']);
const VALID_TRIGGER_TYPES = new Set<ReminderTriggerType>([
  'confirmacao',
  'antes_horas',
  'cobranca_sinal',
  'pos_tattoo_dias',
]);
const MONTH_PREFIX_RE = /^\d{4}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;
const MAX_LIST_ITEMS = 5000;

function getSupabaseServerKey(): string {
  return (
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    ''
  );
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.SUPABASE_URL?.trim();
  const key = getSupabaseServerKey();
  return Boolean(url && key);
}

function getSupabaseClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL?.trim() || '';
  const key = getSupabaseServerKey();
  if (!url || !key) {
    throw new Error('Supabase não está configurado no servidor.');
  }
  const configKey = `${url}::${key.length}`;
  if (!cachedClient || cachedConfigKey !== configKey) {
    cachedClient = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    cachedConfigKey = configKey;
  }
  return cachedClient;
}

function normalizePaymentMethod(raw: unknown): PaymentMethod {
  if (typeof raw === 'string' && VALID_PAYMENT_METHODS.has(raw as PaymentMethod)) {
    return raw as PaymentMethod;
  }
  if (raw === 'cartao') return 'credito';
  return 'pix';
}

function toSafeNumber(raw: unknown, fallback = 0): number {
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function toSafeString(raw: unknown, fallback = ''): string {
  return typeof raw === 'string' ? raw : fallback;
}

function toSafeDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

function quotePostgrestList(ids: string[]): string {
  return `(${ids.map((id) => `"${id.replace(/"/g, '""')}"`).join(',')})`;
}

async function deleteMissingIds(
  client: SupabaseClient,
  table: string,
  keepIds: string[],
): Promise<void> {
  if (keepIds.length === 0) {
    const { error } = await client.from(table).delete().neq('id', '');
    if (error) throw new Error(`Falha ao limpar registros em ${table}.`, { cause: error });
    return;
  }
  const { error } = await client.from(table).delete().not('id', 'in', quotePostgrestList(keepIds));
  if (error) throw new Error(`Falha ao remover registros antigos em ${table}.`, { cause: error });
}

export async function loadStudioDataFromSupabase(): Promise<{
  configured: boolean;
  empty: boolean;
  data: Partial<StudioDataState> | null;
}> {
  if (!isSupabaseConfigured()) {
    return { configured: false, empty: true, data: null };
  }

  try {
    const supabase = getSupabaseClient();
    const [
      settingsRes,
      clientsRes,
      appointmentsRes,
      studioExpensesRes,
      fixedRes,
      variableRes,
      rulesRes,
      logsRes,
      txRes,
      budgetsRes,
    ] = await Promise.all([
      supabase.from('studio_settings').select('*').eq('id', 'default').maybeSingle(),
      supabase.from('clients').select('*').order('created_at', { ascending: false }),
      supabase.from('appointments').select('*').order('date', { ascending: false }),
      supabase.from('studio_expenses').select('*').order('date', { ascending: false }),
      supabase
        .from('fixed_expenses')
        .select('*')
        .order('month_prefix', { ascending: true })
        .order('sort_order', { ascending: true }),
      supabase
        .from('variable_expenses')
        .select('*')
        .order('month_prefix', { ascending: true })
        .order('sort_order', { ascending: true }),
      supabase.from('reminder_rules').select('*'),
      supabase.from('reminder_logs').select('*').order('sent_at', { ascending: false }).limit(500),
      supabase.from('personal_transactions').select('*').order('date', { ascending: false }),
      supabase.from('personal_budgets').select('*'),
    ]);

    const errors = [
      settingsRes.error,
      clientsRes.error,
      appointmentsRes.error,
      studioExpensesRes.error,
      fixedRes.error,
      variableRes.error,
      rulesRes.error,
      logsRes.error,
      txRes.error,
      budgetsRes.error,
    ].filter(Boolean);

    if (errors.length > 0) {
      console.error('Supabase load error:', errors[0]);
      throw new Error('Não foi possível carregar os dados do Supabase.', { cause: errors[0] });
    }

    const clientsRows = clientsRes.data ?? [];
    const aptRows = appointmentsRes.data ?? [];
    const studioExpRows = studioExpensesRes.data ?? [];
    const fixedRows = fixedRes.data ?? [];
    const variableRows = variableRes.data ?? [];
    const rulesRows = rulesRes.data ?? [];
    const logsRows = logsRes.data ?? [];
    const txRows = txRes.data ?? [];
    const budgetRows = budgetsRes.data ?? [];

    const isEmpty =
      !settingsRes.data &&
      clientsRows.length === 0 &&
      aptRows.length === 0 &&
      studioExpRows.length === 0 &&
      fixedRows.length === 0 &&
      variableRows.length === 0;

    if (isEmpty) {
      return { configured: true, empty: true, data: null };
    }

    const clients: Client[] = clientsRows.map((row) => ({
      id: toSafeString(row.id),
      name: toSafeString(row.name),
      phone: toSafeString(row.phone),
      instagram: toSafeString(row.instagram),
      email: toSafeString(row.email),
      notes: toSafeString(row.notes),
      createdAt: toSafeString(row.created_at),
    }));

    const appointments: Appointment[] = aptRows.map((row) => ({
      id: toSafeString(row.id),
      clientId: toSafeString(row.client_id),
      date: toSafeString(row.date),
      startTime: toSafeString(row.start_time),
      durationHours: Number(row.duration_hours) || 1,
      title: toSafeString(row.title),
      totalPrice: Number(row.total_price) || 0,
      depositAmount: Number(row.deposit_amount) || 0,
      depositStatus: VALID_DEPOSIT_STATUS.has(row.deposit_status)
        ? (row.deposit_status as DepositStatus)
        : 'pendente',
      depositPaidAt: row.deposit_paid_at ? toSafeString(row.deposit_paid_at) : undefined,
      depositMethod: row.deposit_method ? normalizePaymentMethod(row.deposit_method) : undefined,
      balancePaid: Boolean(row.balance_paid),
      balanceAmount:
        row.synced_to_finance_ids &&
        typeof row.synced_to_finance_ids === 'object' &&
        typeof (row.synced_to_finance_ids as { balanceAmount?: unknown }).balanceAmount === 'number'
          ? (row.synced_to_finance_ids as { balanceAmount: number }).balanceAmount
          : undefined,
      balanceMethod: row.balance_method ? normalizePaymentMethod(row.balance_method) : undefined,
      balancePaidAt: row.balance_paid_at ? toSafeString(row.balance_paid_at) : undefined,
      status: VALID_APPOINTMENT_STATUS.has(row.status)
        ? (row.status as AppointmentStatus)
        : 'agendado',
      notes: toSafeString(row.notes),
      syncedToFinanceIds:
        row.synced_to_finance_ids && typeof row.synced_to_finance_ids === 'object'
          ? (row.synced_to_finance_ids as Appointment['syncedToFinanceIds'])
          : undefined,
      createdAt: toSafeString(row.created_at),
    }));

    const studioExpenses: StudioExpense[] = studioExpRows.map((row) => ({
      id: toSafeString(row.id),
      description: toSafeString(row.description),
      amount: Number(row.amount) || 0,
      category: toSafeString(row.category, 'Outros') as StudioExpenseCategory,
      date: toSafeString(row.date),
      method: normalizePaymentMethod(row.method),
      notes: toSafeString(row.notes),
      createdAt: toSafeString(row.created_at),
    }));

    const expenseSheets: Record<string, MonthlyExpenseSheet> = {};
    for (const row of fixedRows) {
      const month = toSafeString(row.month_prefix);
      if (!month) continue;
      if (!expenseSheets[month]) expenseSheets[month] = { fixed: [], variable: [] };
      const rawId = toSafeString(row.id);
      const prefix = `${month}__`;
      const item: FixedExpenseRow = {
        id: rawId.startsWith(prefix) ? rawId.slice(prefix.length) : rawId,
        name: toSafeString(row.name),
        dueDay: Number(row.due_day) || 1,
        planned: Number(row.planned) || 0,
        spent: Number(row.spent) || 0,
        paid: Boolean(row.paid),
      };
      expenseSheets[month].fixed.push(item);
    }
    for (const row of variableRows) {
      const month = toSafeString(row.month_prefix);
      if (!month) continue;
      if (!expenseSheets[month]) expenseSheets[month] = { fixed: [], variable: [] };
      const rawId = toSafeString(row.id);
      const prefix = `${month}__`;
      const item: VariableExpenseRow = {
        id: rawId.startsWith(prefix) ? rawId.slice(prefix.length) : rawId,
        name: toSafeString(row.name),
        planned: Number(row.planned) || 0,
        spent: Number(row.spent) || 0,
      };
      expenseSheets[month].variable.push(item);
    }

    const reminderRules: ReminderRule[] = rulesRows.map((row) => ({
      id: toSafeString(row.id),
      name: toSafeString(row.name),
      description: toSafeString(row.description),
      triggerType: VALID_TRIGGER_TYPES.has(row.trigger_type)
        ? (row.trigger_type as ReminderTriggerType)
        : 'confirmacao',
      offsetValue: Number(row.offset_value) || 0,
      enabled: Boolean(row.enabled),
      template: toSafeString(row.template),
    }));

    const reminderLogs: ReminderLog[] = logsRows.map((row) => ({
      id: toSafeString(row.id),
      appointmentId: toSafeString(row.appointment_id),
      ruleId: toSafeString(row.rule_id),
      ruleName: toSafeString(row.rule_name),
      clientName: toSafeString(row.client_name),
      phone: toSafeString(row.phone),
      message: toSafeString(row.message),
      sentAt: toSafeString(row.sent_at),
      channel: row.channel === 'manual' ? 'manual' : 'whatsapp_web',
    }));

    const transactions: PersonalTransaction[] = txRows.map((row) => ({
      id: toSafeString(row.id),
      type: (row.type === 'receita' ? 'receita' : 'despesa') as TransactionType,
      description: toSafeString(row.description),
      amount: Number(row.amount) || 0,
      category: toSafeString(row.category, 'Outros') as TransactionCategory,
      date: toSafeString(row.date),
      paid: Boolean(row.paid),
      recurrence: (['unica', 'fixa', 'variavel'].includes(row.recurrence)
        ? row.recurrence
        : 'unica') as TransactionRecurrence,
      method: normalizePaymentMethod(row.method),
      notes: toSafeString(row.notes),
      sourceAppointmentId: row.source_appointment_id
        ? toSafeString(row.source_appointment_id)
        : undefined,
      createdAt: toSafeString(row.created_at),
    }));

    const personalBudgets: Partial<Record<PersonalBudgetCategory, number>> = {};
    for (const row of budgetRows) {
      const cat = toSafeString(row.category) as PersonalBudgetCategory;
      if (cat) personalBudgets[cat] = Number(row.amount) || 0;
    }

    const settings: StudioSettings | undefined = settingsRes.data
      ? {
          studioName: toSafeString(settingsRes.data.studio_name, 'Moreno Tattoo'),
          artistName: toSafeString(settingsRes.data.artist_name),
          studioPhone: toSafeString(settingsRes.data.studio_phone),
          studioAddress: toSafeString(settingsRes.data.studio_address),
          pixKey: toSafeString(settingsRes.data.pix_key),
          pixName: toSafeString(settingsRes.data.pix_name),
          defaultDepositPercent: Number(settingsRes.data.default_deposit_percent) || 30,
          defaultDurationHours: Number(settingsRes.data.default_duration_hours) || 3,
        }
      : undefined;

    return {
      configured: true,
      empty: false,
      data: {
        clients,
        appointments,
        studioExpenses,
        expenseSheets,
        reminderRules: reminderRules.length > 0 ? reminderRules : undefined,
        reminderLogs,
        transactions,
        personalBudgets: Object.keys(personalBudgets).length
          ? (personalBudgets as Record<PersonalBudgetCategory, number>)
          : undefined,
        settings,
      },
    };
  } catch (err) {
    console.error('Failed to read from Supabase:', err);
    throw new Error('Erro ao consultar o banco de dados Supabase.', { cause: err });
  }
}

export async function saveStudioDataToSupabase(payload: Partial<StudioDataState>): Promise<void> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase não está configurado no servidor.');
  }

  try {
    const supabase = getSupabaseClient();
    const todayIso = new Date().toISOString().slice(0, 10);

    // 1. Studio settings
    if (payload.settings) {
      const s = payload.settings;
      const { error } = await supabase.from('studio_settings').upsert({
        id: 'default',
        studio_name: toSafeString(s.studioName, 'Moreno Tattoo').slice(0, 120),
        artist_name: toSafeString(s.artistName).slice(0, 120),
        studio_phone: toSafeString(s.studioPhone).slice(0, 40),
        studio_address: toSafeString(s.studioAddress).slice(0, 240),
        pix_key: toSafeString(s.pixKey).slice(0, 160),
        pix_name: toSafeString(s.pixName).slice(0, 120),
        default_deposit_percent: Math.min(100, Math.max(0, Math.round(toSafeNumber(s.defaultDepositPercent, 30)))),
        default_duration_hours: Math.max(0.5, toSafeNumber(s.defaultDurationHours, 3)),
      });
      if (error) throw new Error('Falha ao salvar configurações.', { cause: error });
    }

    // 2. Clients (must be upserted BEFORE appointments)
    const validClientIds = new Set<string>();
    if (Array.isArray(payload.clients)) {
      const clientsList = payload.clients.slice(0, MAX_LIST_ITEMS).filter((c) => c && typeof c.id === 'string' && c.id.trim());
      for (const c of clientsList) validClientIds.add(c.id);
      if (clientsList.length > 0) {
        const rows = clientsList.map((c) => ({
          id: c.id,
          name: toSafeString(c.name).slice(0, 160),
          phone: toSafeString(c.phone).slice(0, 40),
          instagram: toSafeString(c.instagram).slice(0, 80),
          email: toSafeString(c.email).slice(0, 160),
          notes: toSafeString(c.notes).slice(0, 2000),
          created_at: toSafeDate(c.createdAt) || todayIso,
        }));
        const { error } = await supabase.from('clients').upsert(rows);
        if (error) throw new Error('Falha ao salvar clientes.', { cause: error });
      }
    }

    // 3. Appointments
    const validAppointmentIds = new Set<string>();
    if (Array.isArray(payload.appointments)) {
      const aptList = payload.appointments
        .slice(0, MAX_LIST_ITEMS)
        .filter((a) => a && typeof a.id === 'string' && validClientIds.has(a.clientId));
      for (const a of aptList) validAppointmentIds.add(a.id);

      if (aptList.length > 0) {
        const rows = aptList.map((a) => ({
          id: a.id,
          client_id: a.clientId,
          date: toSafeDate(a.date) || todayIso,
          start_time: TIME_RE.test(a.startTime) ? a.startTime : '10:00',
          duration_hours: Math.max(0.5, toSafeNumber(a.durationHours, 1)),
          title: toSafeString(a.title).slice(0, 200),
          total_price: toSafeNumber(a.totalPrice, 0),
          deposit_amount: toSafeNumber(a.depositAmount, 0),
          deposit_status: VALID_DEPOSIT_STATUS.has(a.depositStatus) ? a.depositStatus : 'pendente',
          deposit_paid_at: toSafeDate(a.depositPaidAt),
          deposit_method: a.depositMethod ? normalizePaymentMethod(a.depositMethod) : null,
          balance_paid: Boolean(a.balancePaid),
          balance_method: a.balanceMethod ? normalizePaymentMethod(a.balanceMethod) : null,
          balance_paid_at: toSafeDate(a.balancePaidAt),
          status: VALID_APPOINTMENT_STATUS.has(a.status) ? a.status : 'agendado',
          notes: toSafeString(a.notes).slice(0, 2000),
          synced_to_finance_ids: {
            ...(a.syncedToFinanceIds && typeof a.syncedToFinanceIds === 'object'
              ? a.syncedToFinanceIds
              : {}),
            ...(typeof a.balanceAmount === 'number' && Number.isFinite(a.balanceAmount)
              ? { balanceAmount: Math.max(0, a.balanceAmount) }
              : {}),
          },
          created_at: toSafeDate(a.createdAt) || todayIso,
        }));
        const { error } = await supabase.from('appointments').upsert(rows);
        if (error) throw new Error('Falha ao salvar agendamentos.', { cause: error });
      }
      await deleteMissingIds(supabase, 'appointments', Array.from(validAppointmentIds));
    }

    // Now safe to prune removed clients after appointments are pruned
    if (Array.isArray(payload.clients)) {
      await deleteMissingIds(supabase, 'clients', Array.from(validClientIds));
    }

    // 4. Studio expenses (Caixa Tattoo)
    if (Array.isArray(payload.studioExpenses)) {
      const list = payload.studioExpenses
        .slice(0, MAX_LIST_ITEMS)
        .filter((e) => e && typeof e.id === 'string' && e.id.trim());
      if (list.length > 0) {
        const rows = list.map((e) => ({
          id: e.id,
          description: toSafeString(e.description).slice(0, 200),
          amount: toSafeNumber(e.amount, 0),
          category: toSafeString(e.category, 'Outros').slice(0, 80),
          date: toSafeDate(e.date) || todayIso,
          method: normalizePaymentMethod(e.method),
          notes: toSafeString(e.notes).slice(0, 2000),
          created_at: toSafeDate(e.createdAt) || todayIso,
        }));
        const { error } = await supabase.from('studio_expenses').upsert(rows);
        if (error) throw new Error('Falha ao salvar saídas do estúdio.', { cause: error });
      }
      await deleteMissingIds(supabase, 'studio_expenses', list.map((e) => e.id));
    }

    // 5. Monthly expense sheets (Financeiro Pessoal)
    if (payload.expenseSheets && typeof payload.expenseSheets === 'object') {
      const fixedRows: Array<Record<string, unknown>> = [];
      const variableRows: Array<Record<string, unknown>> = [];

      for (const [month, sheet] of Object.entries(payload.expenseSheets)) {
        if (!MONTH_PREFIX_RE.test(month) || !sheet || typeof sheet !== 'object') continue;
        if (Array.isArray(sheet.fixed)) {
          sheet.fixed.forEach((row, index) => {
            if (!row || typeof row.id !== 'string' || !row.id.trim()) return;
            fixedRows.push({
              id: `${month}__${row.id}`.slice(0, 160),
              month_prefix: month,
              name: toSafeString(row.name).slice(0, 160),
              due_day: Math.min(31, Math.max(1, Math.round(toSafeNumber(row.dueDay, 1)))),
              planned: toSafeNumber(row.planned, 0),
              spent: toSafeNumber(row.spent, 0),
              paid: Boolean(row.paid),
              sort_order: index,
            });
          });
        }
        if (Array.isArray(sheet.variable)) {
          sheet.variable.forEach((row, index) => {
            if (!row || typeof row.id !== 'string' || !row.id.trim()) return;
            variableRows.push({
              id: `${month}__${row.id}`.slice(0, 160),
              month_prefix: month,
              name: toSafeString(row.name).slice(0, 160),
              planned: toSafeNumber(row.planned, 0),
              spent: toSafeNumber(row.spent, 0),
              sort_order: index,
            });
          });
        }
      }

      if (fixedRows.length > 0) {
        const { error } = await supabase.from('fixed_expenses').upsert(fixedRows);
        if (error) throw new Error('Falha ao salvar despesas fixas.', { cause: error });
      }
      await deleteMissingIds(supabase, 'fixed_expenses', fixedRows.map((r) => String(r.id)));

      if (variableRows.length > 0) {
        const { error } = await supabase.from('variable_expenses').upsert(variableRows);
        if (error) throw new Error('Falha ao salvar despesas variáveis.', { cause: error });
      }
      await deleteMissingIds(supabase, 'variable_expenses', variableRows.map((r) => String(r.id)));
    }

    // 6. Reminder rules
    if (Array.isArray(payload.reminderRules)) {
      const list = payload.reminderRules
        .slice(0, 100)
        .filter((r) => r && typeof r.id === 'string' && r.id.trim());
      if (list.length > 0) {
        const rows = list.map((r) => ({
          id: r.id,
          name: toSafeString(r.name).slice(0, 120),
          description: toSafeString(r.description).slice(0, 400),
          trigger_type: VALID_TRIGGER_TYPES.has(r.triggerType) ? r.triggerType : 'confirmacao',
          offset_value: Math.round(toSafeNumber(r.offsetValue, 0)),
          enabled: Boolean(r.enabled),
          template: toSafeString(r.template).slice(0, 2000),
        }));
        const { error } = await supabase.from('reminder_rules').upsert(rows);
        if (error) throw new Error('Falha ao salvar regras de lembrete.', { cause: error });
      }
      await deleteMissingIds(supabase, 'reminder_rules', list.map((r) => r.id));
    }

    // 7. Reminder logs
    if (Array.isArray(payload.reminderLogs)) {
      const list = payload.reminderLogs
        .slice(0, 500)
        .filter((l) => l && typeof l.id === 'string' && l.id.trim());
      if (list.length > 0) {
        const rows = list.map((l) => ({
          id: l.id,
          appointment_id:
            l.appointmentId && validAppointmentIds.has(l.appointmentId) ? l.appointmentId : null,
          rule_id: toSafeString(l.ruleId) || null,
          rule_name: toSafeString(l.ruleName).slice(0, 160),
          client_name: toSafeString(l.clientName).slice(0, 160),
          phone: toSafeString(l.phone).slice(0, 40),
          message: toSafeString(l.message).slice(0, 2000),
          sent_at: l.sentAt && !Number.isNaN(Date.parse(l.sentAt)) ? l.sentAt : new Date().toISOString(),
          channel: l.channel === 'manual' ? 'manual' : 'whatsapp_web',
        }));
        const { error } = await supabase.from('reminder_logs').upsert(rows);
        if (error) throw new Error('Falha ao salvar histórico de lembretes.', { cause: error });
      }
      await deleteMissingIds(supabase, 'reminder_logs', list.map((l) => l.id));
    }

    // 8. Transactions (compatibility backup table)
    if (Array.isArray(payload.transactions)) {
      const list = payload.transactions
        .slice(0, MAX_LIST_ITEMS)
        .filter((t) => t && typeof t.id === 'string' && t.id.trim());
      if (list.length > 0) {
        const rows = list.map((t) => ({
          id: t.id,
          type: t.type === 'receita' ? 'receita' : 'despesa',
          description: toSafeString(t.description).slice(0, 240),
          amount: toSafeNumber(t.amount, 0),
          category: toSafeString(t.category, 'Outros').slice(0, 80),
          date: toSafeDate(t.date) || todayIso,
          paid: Boolean(t.paid),
          recurrence: ['unica', 'fixa', 'variavel'].includes(t.recurrence) ? t.recurrence : 'unica',
          method: normalizePaymentMethod(t.method),
          notes: toSafeString(t.notes).slice(0, 2000),
          source_appointment_id:
            t.sourceAppointmentId && validAppointmentIds.has(t.sourceAppointmentId)
              ? t.sourceAppointmentId
              : null,
          created_at: toSafeDate(t.createdAt) || todayIso,
        }));
        const { error } = await supabase.from('personal_transactions').upsert(rows);
        if (error) throw new Error('Falha ao salvar transações.', { cause: error });
      }
      await deleteMissingIds(supabase, 'personal_transactions', list.map((t) => t.id));
    }

    // 9. Personal budgets
    if (payload.personalBudgets && typeof payload.personalBudgets === 'object') {
      const rows = Object.entries(payload.personalBudgets).map(([category, amount]) => ({
        category: category.slice(0, 80),
        amount: toSafeNumber(amount, 0),
      }));
      if (rows.length > 0) {
        const { error } = await supabase.from('personal_budgets').upsert(rows);
        if (error) throw new Error('Falha ao salvar orçamentos.', { cause: error });
      }
    }
  } catch (err) {
    console.error('Failed to write to Supabase:', err);
    throw new Error('Erro ao sincronizar os dados com o Supabase.', { cause: err });
  }
}
