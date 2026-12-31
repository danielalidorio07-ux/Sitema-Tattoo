import {
  Appointment,
  Client,
  ReminderLog,
  ReminderRule,
  StudioSettings,
} from '../types';
import {
  getAppointmentDateTime,
  interpolateReminderTemplate,
} from '../utils/format';

export type QueueUrgency = 'atrasado' | 'hoje' | 'proximo';

export interface ReminderQueueItem {
  key: string;
  appointment: Appointment;
  client: Client | undefined;
  rule: ReminderRule;
  scheduledFor: Date;
  urgency: QueueUrgency;
  message: string;
  alreadySent: boolean;
}

export function computeReminderQueue(
  appointments: Appointment[],
  clients: Client[],
  rules: ReminderRule[],
  logs: ReminderLog[],
  settings: StudioSettings,
  now: Date = new Date(),
): ReminderQueueItem[] {
  const clientMap = new Map(clients.map((c) => [c.id, c]));
  const sentKeys = new Set(logs.map((l) => `${l.appointmentId}::${l.ruleId}`));
  const items: ReminderQueueItem[] = [];

  const activeRules = rules.filter((r) => r.enabled);

  for (const appointment of appointments) {
    if (appointment.status === 'cancelado' || appointment.status === 'falta') continue;
    const client = clientMap.get(appointment.clientId);
    if (!client) continue;

    const aptTime = getAppointmentDateTime(appointment);
    const hoursUntil = (aptTime.getTime() - now.getTime()) / (1000 * 60 * 60);

    for (const rule of activeRules) {
      const key = `${appointment.id}::${rule.id}`;
      const alreadySent = sentKeys.has(key);
      if (alreadySent) continue;

      let shouldQueue = false;
      let scheduledFor = aptTime;

      if (rule.triggerType === 'confirmacao') {
        // Upcoming sessions not yet confirmed by message
        if (appointment.status !== 'concluido' && hoursUntil >= -2) {
          shouldQueue = true;
          scheduledFor = now;
        }
      } else if (rule.triggerType === 'cobranca_sinal') {
        if (
          appointment.status !== 'concluido' &&
          appointment.depositStatus === 'pendente' &&
          appointment.depositAmount > 0
        ) {
          shouldQueue = true;
          scheduledFor = new Date(
            Math.max(now.getTime(), aptTime.getTime() - rule.offsetValue * 3600_000),
          );
          // If session is closer than offset or past, mark overdue
          if (hoursUntil < rule.offsetValue) {
            scheduledFor = new Date(aptTime.getTime() - rule.offsetValue * 3600_000);
          }
        }
      } else if (rule.triggerType === 'antes_horas') {
        if (appointment.status !== 'concluido' && hoursUntil > -1 && hoursUntil <= 96) {
          shouldQueue = true;
          scheduledFor = new Date(aptTime.getTime() - rule.offsetValue * 3600_000);
        }
      } else if (rule.triggerType === 'pos_tattoo_dias') {
        if (appointment.status === 'concluido') {
          const afterDate = new Date(aptTime.getTime() + rule.offsetValue * 24 * 3600_000);
          const daysSinceEnd = (now.getTime() - aptTime.getTime()) / (1000 * 60 * 60 * 24);
          if (daysSinceEnd >= 0 && daysSinceEnd <= 21) {
            shouldQueue = true;
            scheduledFor = afterDate;
          }
        }
      }

      if (!shouldQueue) continue;

      const diffHours = (scheduledFor.getTime() - now.getTime()) / (1000 * 60 * 60);
      let urgency: QueueUrgency = 'proximo';
      if (diffHours < -1) {
        urgency = 'atrasado';
      } else if (
        scheduledFor.getFullYear() === now.getFullYear() &&
        scheduledFor.getMonth() === now.getMonth() &&
        scheduledFor.getDate() === now.getDate()
      ) {
        urgency = 'hoje';
      } else if (rule.triggerType === 'cobranca_sinal') {
        urgency = hoursUntil <= 48 ? 'atrasado' : 'hoje';
      }

      items.push({
        key,
        appointment,
        client,
        rule,
        scheduledFor,
        urgency,
        message: interpolateReminderTemplate(rule.template, appointment, client, settings),
        alreadySent: false,
      });
    }
  }

  const urgencyRank: Record<QueueUrgency, number> = {
    atrasado: 0,
    hoje: 1,
    proximo: 2,
  };

  return items.sort((a, b) => {
    if (urgencyRank[a.urgency] !== urgencyRank[b.urgency]) {
      return urgencyRank[a.urgency] - urgencyRank[b.urgency];
    }
    return a.scheduledFor.getTime() - b.scheduledFor.getTime();
  });
}
