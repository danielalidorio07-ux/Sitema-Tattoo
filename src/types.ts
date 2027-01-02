export type NavigationTab =
  | 'calendar'
  | 'deposits'
  | 'clients'
  | 'finance';

export type AppointmentStatus =
  | 'agendado'
  | 'confirmado'
  | 'concluido'
  | 'cancelado'
  | 'falta';

export type DepositStatus = 'pendente' | 'pago' | 'isento';

export type PaymentMethod = 'pix' | 'dinheiro' | 'credito' | 'debito';

export interface Client {
  id: string;
  name: string;
  phone: string;
  instagram?: string;
  email?: string;
  notes?: string;
  createdAt: string;
}

export interface Appointment {
  id: string;
  clientId: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  durationHours: number;
  title: string;
  totalPrice: number;
  depositAmount: number;
  depositStatus: DepositStatus;
  depositPaidAt?: string; // ISO date YYYY-MM-DD
  depositMethod?: PaymentMethod;
  balancePaid: boolean;
  balanceAmount?: number;
  balanceMethod?: PaymentMethod;
  balancePaidAt?: string;
  status: AppointmentStatus;
  notes?: string;
  syncedToFinanceIds?: {
    deposit?: boolean;
    balance?: boolean;
    balanceAmount?: number;
  };
  createdAt: string;
}

export type ReminderTriggerType =
  | 'confirmacao'
  | 'antes_horas'
  | 'cobranca_sinal'
  | 'pos_tattoo_dias';

export interface ReminderRule {
  id: string;
  name: string;
  description: string;
  triggerType: ReminderTriggerType;
  offsetValue: number; // hours before or days after
  enabled: boolean;
  template: string;
}

export interface ReminderLog {
  id: string;
  appointmentId: string;
  ruleId: string;
  ruleName: string;
  clientName: string;
  phone: string;
  message: string;
  sentAt: string; // ISO datetime
  channel: 'whatsapp_web' | 'manual';
}

export type TransactionType = 'receita' | 'despesa';

export type TransactionRecurrence = 'unica' | 'fixa' | 'variavel';

export type PersonalBudgetCategory =
  | 'Alimentação'
  | 'Lazer'
  | 'Aluguel'
  | 'Água e Luz'
  | 'Maconha';

export interface FixedExpenseRow {
  id: string;
  name: string;
  dueDay: number; // 1–31
  planned: number;
  spent: number;
  paid: boolean;
}

export interface VariableExpenseRow {
  id: string;
  name: string;
  planned: number;
  spent: number;
}

export interface MonthlyExpenseSheet {
  fixed: FixedExpenseRow[];
  variable: VariableExpenseRow[];
}

export type TransactionCategory =
  | 'Pró-labore Estúdio'
  | 'Renda Extra'
  | 'Investimentos'
  | 'Alimentação'
  | 'Lazer'
  | 'Aluguel'
  | 'Água e Luz'
  | 'Maconha'
  | 'Moradia'
  | 'Transporte'
  | 'Saúde'
  | 'Materiais & Insumos'
  | 'Impostos & MEI'
  | 'Educação'
  | 'Outros';

export interface PersonalTransaction {
  id: string;
  type: TransactionType;
  description: string;
  amount: number;
  category: TransactionCategory;
  date: string; // YYYY-MM-DD
  paid: boolean;
  recurrence: TransactionRecurrence;
  method: PaymentMethod;
  notes?: string;
  sourceAppointmentId?: string;
  createdAt: string;
}

export type StudioExpenseCategory =
  | 'Equipamentos'
  | 'Materiais & Tintas'
  | 'Aluguel'
  | 'Contas & Internet'
  | 'Divulgação'
  | 'Manutenção'
  | 'Impostos & MEI'
  | 'Outros';

export interface StudioExpense {
  id: string;
  description: string;
  amount: number;
  category: StudioExpenseCategory;
  date: string; // YYYY-MM-DD
  method: PaymentMethod;
  notes?: string;
  createdAt: string;
}

export interface StudioSettings {
  studioName: string;
  artistName: string;
  studioPhone: string;
  studioAddress: string;
  pixKey: string;
  pixName: string;
  defaultDepositPercent: number;
  defaultDurationHours: number;
}

export interface StudioDataState {
  clients: Client[];
  appointments: Appointment[];
  reminderRules: ReminderRule[];
  reminderLogs: ReminderLog[];
  studioExpenses: StudioExpense[];
  transactions: PersonalTransaction[];
  personalBudgets: Record<PersonalBudgetCategory, number>;
  expenseSheets: Record<string, MonthlyExpenseSheet>;
  settings: StudioSettings;
}

