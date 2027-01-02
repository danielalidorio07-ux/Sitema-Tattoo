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
} from '../types';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const SUPABASE_PUBLISHABLE_KEY =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() || '';

export const isClientSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

export const supabase: SupabaseClient | null = isClientSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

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

async function deleteMissingOwnerIds(
  client: SupabaseClient,
  table: string,
  ownerId: string,
  keepIds: string[],
): Promise<void> {
  if (keepIds.length === 0) {
    const { error } = await client.from(table).delete().eq('owner_id', ownerId);
    if (error) throw error;
    return;
  }
  const { error } = await client
    .from(table)
    .delete()
    .eq('owner_id', ownerId)
    .not('id', 'in', quotePostgrestList(keepIds));
  if (error) throw error;
}

export async function loadUserStudioData(ownerId: string): Promise<{
  empty: boolean;
  data: Partial<StudioDataState> | null;
}> {
  if (!supabase) throw new Error('Supabase não configurado.');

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
    supabase
      .from('studio_settings')
      .select('*')
      .eq('owner_id', ownerId)
      .eq('id', 'default')
      .maybeSingle(),
    supabase
      .from('clients')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false }),
    supabase
      .from('appointments')
      .select('*')
      .eq('owner_id', ownerId)
      .order('date', { ascending: false }),
    supabase
      .from('studio_expenses')
      .select('*')
      .eq('owner_id', ownerId)
      .order('date', { ascending: false }),
    supabase
      .from('fixed_expenses')
      .select('*')
      .eq('owner_id', ownerId)
      .order('month_prefix', { ascending: true })
      .order('sort_order', { ascending: true }),
    supabase
      .from('variable_expenses')
      .select('*')
      .eq('owner_id', ownerId)
      .order('month_prefix', { ascending: true })
      .order('sort_order', { ascending: true }),
    supabase.from('reminder_rules').select('*').eq('owner_id', ownerId),
    supabase
      .from('reminder_logs')
      .select('*')
      .eq('owner_id', ownerId)
      .order('sent_at', { ascending: false })
      .limit(500),
    supabase
      .from('personal_transactions')
      .select('*')
      .eq('owner_id', ownerId)
      .order('date', { ascending: false }),
    supabase.from('personal_budgets').select('*').eq('owner_id', ownerId),
  ]);

  const firstError = [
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
  ].find(Boolean);

  if (firstError) throw firstError;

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
    return { empty: true, data: null };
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
}

export async function saveUserStudioData(
  ownerId: string,
  payload: StudioDataState,
): Promise<void> {
  if (!supabase) throw new Error('Supabase não configurado.');
  const todayIso = new Date().toISOString().slice(0, 10);

  // 1. Settings (composite PK: owner_id, id)
  if (payload.settings) {
    const s = payload.settings;
    const { error } = await supabase.from('studio_settings').upsert(
      {
        owner_id: ownerId,
        id: 'default',
        studio_name: toSafeString(s.studioName, 'Moreno Tattoo').slice(0, 120),
        artist_name: toSafeString(s.artistName).slice(0, 120),
        studio_phone: toSafeString(s.studioPhone).slice(0, 40),
        studio_address: toSafeString(s.studioAddress).slice(0, 240),
        pix_key: toSafeString(s.pixKey).slice(0, 160),
        pix_name: toSafeString(s.pixName).slice(0, 120),
        default_deposit_percent: Math.min(
          100,
          Math.max(0, Math.round(toSafeNumber(s.defaultDepositPercent, 30))),
        ),
        default_duration_hours: Math.max(0.5, toSafeNumber(s.defaultDurationHours, 3)),
      },
      { onConflict: 'owner_id,id' },
    );
    if (error) throw error;
  }

  // 2. Clients (upsert before appointments)
  const validClientIds = new Set<string>();
  const clientsList = payload.clients.filter((c) => c && c.id);
  for (const c of clientsList) validClientIds.add(c.id);
  if (clientsList.length > 0) {
    const { error } = await supabase.from('clients').upsert(
      clientsList.map((c) => ({
        id: c.id,
        owner_id: ownerId,
        name: toSafeString(c.name).slice(0, 160),
        phone: toSafeString(c.phone).slice(0, 40),
        instagram: toSafeString(c.instagram).slice(0, 80),
        email: toSafeString(c.email).slice(0, 160),
        notes: toSafeString(c.notes).slice(0, 2000),
        created_at: toSafeDate(c.createdAt) || todayIso,
      })),
    );
    if (error) throw error;
  }

  // 3. Appointments
  const validAptIds = new Set<string>();
  const aptList = payload.appointments.filter((a) => a && a.id && validClientIds.has(a.clientId));
  for (const a of aptList) validAptIds.add(a.id);
  if (aptList.length > 0) {
    const { error } = await supabase.from('appointments').upsert(
      aptList.map((a) => ({
        id: a.id,
        owner_id: ownerId,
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
      })),
    );
    if (error) throw error;
  }
  await deleteMissingOwnerIds(supabase, 'appointments', ownerId, Array.from(validAptIds));
  await deleteMissingOwnerIds(supabase, 'clients', ownerId, Array.from(validClientIds));

  // 4. Studio expenses
  const expList = payload.studioExpenses.filter((e) => e && e.id);
  if (expList.length > 0) {
    const { error } = await supabase.from('studio_expenses').upsert(
      expList.map((e) => ({
        id: e.id,
        owner_id: ownerId,
        description: toSafeString(e.description).slice(0, 200),
        amount: toSafeNumber(e.amount, 0),
        category: toSafeString(e.category, 'Outros').slice(0, 80),
        date: toSafeDate(e.date) || todayIso,
        method: normalizePaymentMethod(e.method),
        notes: toSafeString(e.notes).slice(0, 2000),
        created_at: toSafeDate(e.createdAt) || todayIso,
      })),
    );
    if (error) throw error;
  }
  await deleteMissingOwnerIds(
    supabase,
    'studio_expenses',
    ownerId,
    expList.map((e) => e.id),
  );

  // 5. Personal monthly expense sheets
  const fixedRows: Array<Record<string, unknown>> = [];
  const variableRows: Array<Record<string, unknown>> = [];
  for (const [month, sheet] of Object.entries(payload.expenseSheets || {})) {
    if (!MONTH_PREFIX_RE.test(month) || !sheet) continue;
    sheet.fixed.forEach((row, index) => {
      if (!row?.id) return;
      fixedRows.push({
        id: `${month}__${row.id}`.slice(0, 160),
        owner_id: ownerId,
        month_prefix: month,
        name: toSafeString(row.name).slice(0, 160),
        due_day: Math.min(31, Math.max(1, Math.round(toSafeNumber(row.dueDay, 1)))),
        planned: toSafeNumber(row.planned, 0),
        spent: toSafeNumber(row.spent, 0),
        paid: Boolean(row.paid),
        sort_order: index,
      });
    });
    sheet.variable.forEach((row, index) => {
      if (!row?.id) return;
      variableRows.push({
        id: `${month}__${row.id}`.slice(0, 160),
        owner_id: ownerId,
        month_prefix: month,
        name: toSafeString(row.name).slice(0, 160),
        planned: toSafeNumber(row.planned, 0),
        spent: toSafeNumber(row.spent, 0),
        sort_order: index,
      });
    });
  }
  if (fixedRows.length > 0) {
    const { error } = await supabase.from('fixed_expenses').upsert(fixedRows);
    if (error) throw error;
  }
  await deleteMissingOwnerIds(
    supabase,
    'fixed_expenses',
    ownerId,
    fixedRows.map((r) => String(r.id)),
  );
  if (variableRows.length > 0) {
    const { error } = await supabase.from('variable_expenses').upsert(variableRows);
    if (error) throw error;
  }
  await deleteMissingOwnerIds(
    supabase,
    'variable_expenses',
    ownerId,
    variableRows.map((r) => String(r.id)),
  );

  // 6. Reminder rules & logs
  const rulesList = payload.reminderRules.filter((r) => r && r.id);
  if (rulesList.length > 0) {
    const { error } = await supabase.from('reminder_rules').upsert(
      rulesList.map((r) => ({
        id: r.id,
        owner_id: ownerId,
        name: toSafeString(r.name).slice(0, 120),
        description: toSafeString(r.description).slice(0, 400),
        trigger_type: VALID_TRIGGER_TYPES.has(r.triggerType) ? r.triggerType : 'confirmacao',
        offset_value: Math.round(toSafeNumber(r.offsetValue, 0)),
        enabled: Boolean(r.enabled),
        template: toSafeString(r.template).slice(0, 2000),
      })),
    );
    if (error) throw error;
  }
  await deleteMissingOwnerIds(
    supabase,
    'reminder_rules',
    ownerId,
    rulesList.map((r) => r.id),
  );

  const logsList = payload.reminderLogs.slice(0, 500).filter((l) => l && l.id);
  if (logsList.length > 0) {
    const { error } = await supabase.from('reminder_logs').upsert(
      logsList.map((l) => ({
        id: l.id,
        owner_id: ownerId,
        appointment_id:
          l.appointmentId && validAptIds.has(l.appointmentId) ? l.appointmentId : null,
        rule_id: toSafeString(l.ruleId) || null,
        rule_name: toSafeString(l.ruleName).slice(0, 160),
        client_name: toSafeString(l.clientName).slice(0, 160),
        phone: toSafeString(l.phone).slice(0, 40),
        message: toSafeString(l.message).slice(0, 2000),
        sent_at:
          l.sentAt && !Number.isNaN(Date.parse(l.sentAt)) ? l.sentAt : new Date().toISOString(),
        channel: l.channel === 'manual' ? 'manual' : 'whatsapp_web',
      })),
    );
    if (error) throw error;
  }
  await deleteMissingOwnerIds(
    supabase,
    'reminder_logs',
    ownerId,
    logsList.map((l) => l.id),
  );

  // 7. Budgets (composite PK: owner_id, category)
  const budgetRows = Object.entries(payload.personalBudgets || {}).map(([category, amount]) => ({
    owner_id: ownerId,
    category: category.slice(0, 80),
    amount: toSafeNumber(amount, 0),
  }));
  if (budgetRows.length > 0) {
    const { error } = await supabase
      .from('personal_budgets')
      .upsert(budgetRows, { onConflict: 'owner_id,category' });
    if (error) throw error;
  }
}
