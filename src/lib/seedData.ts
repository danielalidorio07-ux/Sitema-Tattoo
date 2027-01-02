import { ReminderRule, StudioDataState } from '../types';

// Os ids 'rule_24h' e 'rule_deposit' são usados em App.tsx no registro de lembretes.
function buildReminderRules(): ReminderRule[] {
  return [
    {
      id: 'rule_confirm',
      name: 'Confirmação de agendamento',
      description: 'Enviada para confirmar data e horário da sessão.',
      triggerType: 'confirmacao',
      offsetValue: 0,
      enabled: true,
      template:
        'Oi, {cliente}! Sua sessão no {estudio} está marcada para {data} às {hora}. Posso confirmar?',
    },
    {
      id: 'rule_24h',
      name: 'Lembrete 24h antes',
      description: 'Enviada um dia antes da sessão.',
      triggerType: 'antes_horas',
      offsetValue: 24,
      enabled: true,
      template:
        'Oi, {cliente}! Passando para lembrar da sua sessão no dia {data} às {hora}, no {estudio}.\nEndereço: {endereco}',
    },
    {
      id: 'rule_deposit',
      name: 'Cobrança de sinal pendente',
      description: 'Enviada quando o sinal da sessão ainda não foi pago.',
      triggerType: 'cobranca_sinal',
      offsetValue: 48,
      enabled: true,
      template:
        'Oi, {cliente}! Para garantir seu horário do dia {data} às {hora}, falta o sinal de {sinal}.\nPix: {pix}',
    },
    {
      id: 'rule_aftercare',
      name: 'Acompanhamento pós-tattoo',
      description: 'Enviada alguns dias depois da sessão.',
      triggerType: 'pos_tattoo_dias',
      offsetValue: 7,
      enabled: true,
      template: 'Oi, {cliente}! Como está a cicatrização da tattoo? Qualquer dúvida, me chama.',
    },
  ];
}

// Estado inicial sem clientes nem valores fictícios: no primeiro login ele é gravado no Supabase.
export function buildSeedData(): StudioDataState {
  return {
    clients: [],
    appointments: [],
    reminderRules: buildReminderRules(),
    reminderLogs: [],
    studioExpenses: [],
    transactions: [],
    personalBudgets: {
      Alimentação: 0,
      Lazer: 0,
      Aluguel: 0,
      'Água e Luz': 0,
      Maconha: 0,
    },
    expenseSheets: {},
    settings: {
      studioName: 'Moreno Tattoo',
      artistName: '',
      studioPhone: '',
      studioAddress: '',
      pixKey: '',
      pixName: 'Moreno Tattoo',
      defaultDepositPercent: 30,
      defaultDurationHours: 3,
    },
  };
}
