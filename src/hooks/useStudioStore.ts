import { useCallback, useEffect, useRef, useState } from 'react';
import { buildSeedData } from '../data/seedData';
import {
  Appointment,
  Client,
  MonthlyExpenseSheet,
  PaymentMethod,
  PersonalBudgetCategory,
  PersonalTransaction,
  ReminderLog,
  ReminderRule,
  StudioDataState,
  StudioExpense,
  StudioSettings,
} from '../types';
import { formatDateISO, generateId, getRemainingBalance } from '../utils/format';
import {
  isClientSupabaseConfigured,
  loadUserStudioData,
  saveUserStudioData,
} from '../lib/supabaseClient';

const STORAGE_KEY = 'traco_studio_data_v1';

function normalizePaymentMethod(method: unknown): PaymentMethod {
  if (method === 'dinheiro' || method === 'credito' || method === 'debito' || method === 'pix') {
    return method;
  }
  if (method === 'cartao') return 'credito';
  return 'pix';
}

function loadInitialState(): StudioDataState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StudioDataState>;
      if (parsed && Array.isArray(parsed.appointments) && Array.isArray(parsed.clients)) {
        const seed = buildSeedData();
        return {
          clients: parsed.clients,
          appointments: parsed.appointments.map((a) => ({
            ...a,
            depositMethod: a.depositMethod ? normalizePaymentMethod(a.depositMethod) : undefined,
            balanceMethod: a.balanceMethod ? normalizePaymentMethod(a.balanceMethod) : undefined,
          })),
          reminderRules: Array.isArray(parsed.reminderRules)
            ? parsed.reminderRules.map((r) => ({
                ...r,
                template: r.template
                  .replace(/\nLocal no corpo: \{local\}/g, '')
                  .replace(/ \(\{local\}\)/g, '')
                  .replace(/\{local\}/g, '')
                  .replace(/\{estilo\}/g, ''),
              }))
            : seed.reminderRules,
          reminderLogs: Array.isArray(parsed.reminderLogs) ? parsed.reminderLogs : [],
          studioExpenses: Array.isArray(parsed.studioExpenses)
            ? parsed.studioExpenses.map((e) => ({
                ...e,
                method: normalizePaymentMethod(e.method),
              }))
            : seed.studioExpenses,
          transactions: Array.isArray(parsed.transactions)
            ? parsed.transactions.map((t) => ({
                ...t,
                method: normalizePaymentMethod(t.method),
              }))
            : [],
          personalBudgets: {
            ...seed.personalBudgets,
            ...(parsed.personalBudgets || {}),
          },
          expenseSheets:
            parsed.expenseSheets && typeof parsed.expenseSheets === 'object'
              ? parsed.expenseSheets
              : seed.expenseSheets,
          settings: {
            ...seed.settings,
            ...(parsed.settings || {}),
            studioName:
              !parsed.settings?.studioName || parsed.settings.studioName === 'Traço Studio'
                ? 'Moreno Tattoo'
                : parsed.settings.studioName,
            pixName:
              !parsed.settings?.pixName || parsed.settings.pixName === 'Traço Studio Tattoo'
                ? 'Moreno Tattoo'
                : parsed.settings.pixName,
            pixKey:
              parsed.settings?.pixKey === 'financeiro@tracostudio.com.br'
                ? 'financeiro@morenotattoo.com.br'
                : parsed.settings?.pixKey || seed.settings.pixKey,
          },
        };
      }
    }
  } catch {
    // Fallback cleanly to seed data if storage is unavailable or corrupted
  }
  return buildSeedData();
}

export function useStudioStore(authToken?: string | null, supabaseUserId?: string | null) {
  const [data, setData] = useState<StudioDataState>(() => loadInitialState());
  const remoteModeRef = useRef<'none' | 'supabase' | 'server'>('none');
  const skipNextSyncRef = useRef(false);
  const initializedKeyRef = useRef<string | null>(null);
  const latestDataRef = useRef<StudioDataState>(data);

  useEffect(() => {
    latestDataRef.current = data;
  }, [data]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors silently
    }
  }, [data]);

  // Load initial data from Supabase (Auth+RLS client mode or server proxy fallback)
  useEffect(() => {
    const useDirectSupabase = Boolean(isClientSupabaseConfigured && supabaseUserId);
    const syncKey = useDirectSupabase
      ? `supa:${supabaseUserId}`
      : authToken
        ? `srv:${authToken}`
        : null;

    if (!syncKey) {
      remoteModeRef.current = 'none';
      initializedKeyRef.current = null;
      return;
    }
    if (initializedKeyRef.current === syncKey) return;
    initializedKeyRef.current = syncKey;

    let cancelled = false;

    const applyHydrated = (remote: Partial<StudioDataState>) => {
      const seed = buildSeedData();
      skipNextSyncRef.current = true;
      setData((prev) => ({
        clients: Array.isArray(remote.clients) ? remote.clients : prev.clients,
        appointments: Array.isArray(remote.appointments)
          ? remote.appointments.map((a) => ({
              ...a,
              depositMethod: a.depositMethod ? normalizePaymentMethod(a.depositMethod) : undefined,
              balanceMethod: a.balanceMethod ? normalizePaymentMethod(a.balanceMethod) : undefined,
            }))
          : prev.appointments,
        reminderRules:
          Array.isArray(remote.reminderRules) && remote.reminderRules.length > 0
            ? remote.reminderRules
            : prev.reminderRules,
        reminderLogs: Array.isArray(remote.reminderLogs) ? remote.reminderLogs : prev.reminderLogs,
        studioExpenses: Array.isArray(remote.studioExpenses)
          ? remote.studioExpenses.map((e) => ({
              ...e,
              method: normalizePaymentMethod(e.method),
            }))
          : prev.studioExpenses,
        transactions: Array.isArray(remote.transactions)
          ? remote.transactions.map((t) => ({
              ...t,
              method: normalizePaymentMethod(t.method),
            }))
          : prev.transactions,
        personalBudgets: remote.personalBudgets
          ? { ...seed.personalBudgets, ...remote.personalBudgets }
          : prev.personalBudgets,
        expenseSheets:
          remote.expenseSheets && typeof remote.expenseSheets === 'object'
            ? remote.expenseSheets
            : prev.expenseSheets,
        settings: remote.settings ? { ...prev.settings, ...remote.settings } : prev.settings,
      }));
    };

    const hydrate = async () => {
      try {
        if (useDirectSupabase && supabaseUserId) {
          const result = await loadUserStudioData(supabaseUserId);
          if (cancelled) return;
          remoteModeRef.current = 'supabase';
          if (!result.empty && result.data) {
            applyHydrated(result.data);
          } else {
            await saveUserStudioData(supabaseUserId, latestDataRef.current).catch(() => {});
          }
          return;
        }

        if (authToken) {
          const res = await fetch('/api/studio/data', {
            headers: { Authorization: `Bearer ${authToken}` },
            cache: 'no-store',
          });
          if (!res.ok || cancelled) return;
          const payload = (await res.json()) as {
            configured?: boolean;
            empty?: boolean;
            data?: Partial<StudioDataState> | null;
          };
          if (cancelled || !payload.configured) return;

          remoteModeRef.current = 'server';
          if (!payload.empty && payload.data) {
            applyHydrated(payload.data);
          } else {
            await fetch('/api/studio/data', {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${authToken}`,
              },
              body: JSON.stringify(latestDataRef.current),
            }).catch(() => {});
          }
        }
      } catch {
        // Keep local cache operational if remote read fails
      }
    };

    hydrate();
    return () => {
      cancelled = true;
    };
  }, [authToken, supabaseUserId]);

  // Debounced sync back to Supabase whenever state changes
  useEffect(() => {
    const mode = remoteModeRef.current;
    if (mode === 'none') return;
    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      if (mode === 'supabase' && supabaseUserId) {
        saveUserStudioData(supabaseUserId, data).catch(() => {});
      } else if (mode === 'server' && authToken) {
        fetch('/api/studio/data', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(data),
        }).catch(() => {});
      }
    }, 900);

    return () => window.clearTimeout(timer);
  }, [data, authToken, supabaseUserId]);

  const upsertClient = useCallback((clientInput: Omit<Client, 'id' | 'createdAt'> & { id?: string }): Client => {
    const created: Client = {
      id: clientInput.id || generateId('cli'),
      name: clientInput.name.trim(),
      phone: clientInput.phone.trim(),
      instagram: clientInput.instagram?.trim() || '',
      email: clientInput.email?.trim() || '',
      notes: clientInput.notes?.trim() || '',
      createdAt: formatDateISO(new Date()),
    };

    setData((prev) => {
      const existingIdx = prev.clients.findIndex((c) => c.id === created.id);
      if (existingIdx >= 0) {
        const current = prev.clients[existingIdx];
        const updated = [...prev.clients];
        updated[existingIdx] = {
          ...current,
          name: created.name,
          phone: created.phone,
          instagram: clientInput.instagram !== undefined ? created.instagram : current.instagram,
          email: clientInput.email !== undefined ? created.email : current.email,
          notes: clientInput.notes !== undefined ? created.notes : current.notes,
          createdAt: current.createdAt,
        };
        return { ...prev, clients: updated };
      }
      return { ...prev, clients: [created, ...prev.clients] };
    });

    return created;
  }, []);

  const deleteClient = useCallback((clientId: string) => {
    setData((prev) => ({
      ...prev,
      clients: prev.clients.filter((c) => c.id !== clientId),
    }));
  }, []);

  const upsertAppointment = useCallback(
    (input: Omit<Appointment, 'id' | 'createdAt'> & { id?: string }): Appointment => {
      const existing = data.appointments.find((a) => a.id === input.id);
      const record: Appointment = {
        ...input,
        id: input.id || generateId('apt'),
        createdAt: existing?.createdAt || formatDateISO(new Date()),
      };

      setData((prev) => {
        const idx = prev.appointments.findIndex((a) => a.id === record.id);
        if (idx >= 0) {
          const updated = [...prev.appointments];
          updated[idx] = record;
          return { ...prev, appointments: updated };
        }
        return { ...prev, appointments: [record, ...prev.appointments] };
      });

      return record;
    },
    [data.appointments],
  );

  const deleteAppointment = useCallback((appointmentId: string) => {
    setData((prev) => ({
      ...prev,
      appointments: prev.appointments.filter((a) => a.id !== appointmentId),
    }));
  }, []);

  const confirmDepositPaid = useCallback(
    (
      appointmentId: string,
      amount: number,
      method: PaymentMethod,
      paidDate: string,
      alsoRecordInFinance: boolean,
    ) => {
      setData((prev) => {
        const apt = prev.appointments.find((a) => a.id === appointmentId);
        if (!apt) return prev;
        const client = prev.clients.find((c) => c.id === apt.clientId);
        const safeAmount = Math.max(0, Number.isFinite(amount) ? amount : apt.depositAmount);

        const nextAppointments = prev.appointments.map((a) =>
          a.id === appointmentId
            ? {
                ...a,
                depositAmount: safeAmount,
                depositStatus: 'pago' as const,
                depositMethod: method,
                depositPaidAt: paidDate,
                status: a.status === 'agendado' ? ('confirmado' as const) : a.status,
                syncedToFinanceIds: {
                  ...a.syncedToFinanceIds,
                  deposit: alsoRecordInFinance ? true : a.syncedToFinanceIds?.deposit,
                },
              }
            : a,
        );

        let nextTransactions = prev.transactions;
        if (alsoRecordInFinance && !apt.syncedToFinanceIds?.deposit && safeAmount > 0) {
          const newTx: PersonalTransaction = {
            id: generateId('tx'),
            type: 'receita',
            description: apt.title
              ? `Sinal — ${client?.name || 'Cliente'} (${apt.title})`
              : `Sinal — ${client?.name || 'Cliente'}`,
            amount: safeAmount,
            category: 'Pró-labore Estúdio',
            date: paidDate,
            paid: true,
            recurrence: 'unica',
            method,
            sourceAppointmentId: apt.id,
            createdAt: formatDateISO(new Date()),
          };
          nextTransactions = [newTx, ...prev.transactions];
        }

        return {
          ...prev,
          appointments: nextAppointments,
          transactions: nextTransactions,
        };
      });
    },
    [],
  );

  const confirmBalancePaid = useCallback(
    (
      appointmentId: string,
      amount: number,
      method: PaymentMethod,
      paidDate: string,
      alsoRecordInFinance: boolean,
    ) => {
      setData((prev) => {
        const apt = prev.appointments.find((a) => a.id === appointmentId);
        if (!apt) return prev;
        const client = prev.clients.find((c) => c.id === apt.clientId);
        const safeAmount = Math.max(0, Number.isFinite(amount) ? amount : getRemainingBalance(apt));
        const previousBalance =
          typeof apt.balanceAmount === 'number' && Number.isFinite(apt.balanceAmount) && apt.balanceAmount > 0
            ? apt.balanceAmount
            : 0;
        const nextBalanceAmount = previousBalance + safeAmount;
        const depositPaid = apt.depositStatus === 'pago' ? apt.depositAmount : 0;
        const isFullyPaid = depositPaid + nextBalanceAmount >= apt.totalPrice - 0.005;

        const nextAppointments = prev.appointments.map((a) =>
          a.id === appointmentId
            ? {
                ...a,
                balancePaid: isFullyPaid,
                balanceAmount: nextBalanceAmount,
                balanceMethod: method,
                balancePaidAt: paidDate,
                status: isFullyPaid
                  ? ('concluido' as const)
                  : a.status === 'agendado'
                    ? ('confirmado' as const)
                    : a.status,
                syncedToFinanceIds: {
                  ...a.syncedToFinanceIds,
                  balance: alsoRecordInFinance ? true : a.syncedToFinanceIds?.balance,
                  balanceAmount: nextBalanceAmount,
                },
              }
            : a,
        );

        let nextTransactions = prev.transactions;
        if (alsoRecordInFinance && !apt.syncedToFinanceIds?.balance && safeAmount > 0) {
          const newTx: PersonalTransaction = {
            id: generateId('tx'),
            type: 'receita',
            description: apt.title
              ? `Saldo sessão — ${client?.name || 'Cliente'} (${apt.title})`
              : `Saldo sessão — ${client?.name || 'Cliente'}`,
            amount: safeAmount,
            category: 'Pró-labore Estúdio',
            date: paidDate,
            paid: true,
            recurrence: 'unica',
            method,
            sourceAppointmentId: apt.id,
            createdAt: formatDateISO(new Date()),
          };
          nextTransactions = [newTx, ...prev.transactions];
        }

        return {
          ...prev,
          appointments: nextAppointments,
          transactions: nextTransactions,
        };
      });
    },
    [],
  );

  const syncStudioEntriesToFinance = useCallback(
    (items: Array<{ appointmentId: string; kind: 'deposit' | 'balance' }>) => {
      if (items.length === 0) return;
      setData((prev) => {
        const clientMap = new Map(prev.clients.map((c) => [c.id, c]));
        const nextAppointments = prev.appointments.map((a) => ({
          ...a,
          syncedToFinanceIds: { ...(a.syncedToFinanceIds || {}) },
        }));
        const createdTransactions: PersonalTransaction[] = [];

        for (const item of items) {
          const apt = nextAppointments.find((a) => a.id === item.appointmentId);
          if (!apt) continue;
          const client = clientMap.get(apt.clientId);

          if (item.kind === 'deposit' && apt.depositStatus === 'pago' && !apt.syncedToFinanceIds?.deposit) {
            apt.syncedToFinanceIds = { ...apt.syncedToFinanceIds, deposit: true };
            createdTransactions.push({
              id: generateId('tx'),
              type: 'receita',
              description: apt.title
                ? `Sinal — ${client?.name || 'Cliente'} (${apt.title})`
                : `Sinal — ${client?.name || 'Cliente'}`,
              amount: apt.depositAmount,
              category: 'Pró-labore Estúdio',
              date: apt.depositPaidAt || apt.date,
              paid: true,
              recurrence: 'unica',
              method: apt.depositMethod || 'pix',
              sourceAppointmentId: apt.id,
              createdAt: formatDateISO(new Date()),
            });
          }

          if (item.kind === 'balance' && apt.balancePaid && !apt.syncedToFinanceIds?.balance) {
            const remaining = getRemainingBalance(apt);
            apt.syncedToFinanceIds = { ...apt.syncedToFinanceIds, balance: true };
            if (remaining > 0) {
              const label = apt.depositStatus === 'isento' ? 'Pagamento sessão' : 'Saldo sessão';
              createdTransactions.push({
                id: generateId('tx'),
                type: 'receita',
                description: apt.title
                  ? `${label} — ${client?.name || 'Cliente'} (${apt.title})`
                  : `${label} — ${client?.name || 'Cliente'}`,
                amount: remaining,
                category: 'Pró-labore Estúdio',
                date: apt.balancePaidAt || apt.date,
                paid: true,
                recurrence: 'unica',
                method: apt.balanceMethod || 'pix',
                sourceAppointmentId: apt.id,
                createdAt: formatDateISO(new Date()),
              });
            }
          }
        }

        return {
          ...prev,
          appointments: nextAppointments,
          transactions: [...createdTransactions, ...prev.transactions],
        };
      });
    },
    [],
  );

  const updateAppointmentStatus = useCallback((appointmentId: string, status: Appointment['status']) => {
    setData((prev) => ({
      ...prev,
      appointments: prev.appointments.map((a) => (a.id === appointmentId ? { ...a, status } : a)),
    }));
  }, []);

  const updateReminderRule = useCallback((ruleId: string, patch: Partial<ReminderRule>) => {
    setData((prev) => ({
      ...prev,
      reminderRules: prev.reminderRules.map((r) => (r.id === ruleId ? { ...r, ...patch } : r)),
    }));
  }, []);

  const logReminderSent = useCallback((entry: Omit<ReminderLog, 'id' | 'sentAt'>) => {
    const newLog: ReminderLog = {
      ...entry,
      id: generateId('log'),
      sentAt: new Date().toISOString(),
    };
    setData((prev) => ({
      ...prev,
      reminderLogs: [newLog, ...prev.reminderLogs],
    }));
  }, []);

  const upsertTransaction = useCallback(
    (input: Omit<PersonalTransaction, 'id' | 'createdAt'> & { id?: string }) => {
      setData((prev) => {
        if (input.id) {
          return {
            ...prev,
            transactions: prev.transactions.map((t) =>
              t.id === input.id ? { ...t, ...input } : t,
            ),
          };
        }
        const created: PersonalTransaction = {
          ...input,
          id: generateId('tx'),
          createdAt: formatDateISO(new Date()),
        };
        return {
          ...prev,
          transactions: [created, ...prev.transactions],
        };
      });
    },
    [],
  );

  const toggleTransactionPaid = useCallback((txId: string) => {
    setData((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) => (t.id === txId ? { ...t, paid: !t.paid } : t)),
    }));
  }, []);

  const deleteTransaction = useCallback((txId: string) => {
    setData((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((t) => t.id !== txId),
    }));
  }, []);

  const updateSettings = useCallback((patch: Partial<StudioSettings>) => {
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const upsertStudioExpense = useCallback(
    (input: Omit<StudioExpense, 'id' | 'createdAt'> & { id?: string }) => {
      setData((prev) => {
        if (input.id) {
          return {
            ...prev,
            studioExpenses: prev.studioExpenses.map((e) =>
              e.id === input.id ? { ...e, ...input } : e,
            ),
          };
        }
        const created: StudioExpense = {
          ...input,
          id: generateId('sexp'),
          createdAt: formatDateISO(new Date()),
        };
        return {
          ...prev,
          studioExpenses: [created, ...prev.studioExpenses],
        };
      });
    },
    [],
  );

  const deleteStudioExpense = useCallback((expenseId: string) => {
    setData((prev) => ({
      ...prev,
      studioExpenses: prev.studioExpenses.filter((e) => e.id !== expenseId),
    }));
  }, []);

  const updatePersonalBudget = useCallback(
    (category: PersonalBudgetCategory, amount: number) => {
      setData((prev) => ({
        ...prev,
        personalBudgets: {
          ...prev.personalBudgets,
          [category]: Math.max(0, Number.isFinite(amount) ? amount : 0),
        },
      }));
    },
    [],
  );

  const updateMonthlySheet = useCallback(
    (monthPrefix: string, nextSheet: MonthlyExpenseSheet) => {
      setData((prev) => ({
        ...prev,
        expenseSheets: {
          ...prev.expenseSheets,
          [monthPrefix]: nextSheet,
        },
      }));
    },
    [],
  );

  const importBackupJson = useCallback((jsonStr: string): boolean => {
    try {
      const parsed = JSON.parse(jsonStr) as StudioDataState;
      if (
        parsed &&
        Array.isArray(parsed.clients) &&
        Array.isArray(parsed.appointments) &&
        Array.isArray(parsed.transactions)
      ) {
        const seed = buildSeedData();
        setData({
          clients: parsed.clients,
          appointments: parsed.appointments,
          reminderRules: Array.isArray(parsed.reminderRules)
            ? parsed.reminderRules
            : seed.reminderRules,
          reminderLogs: Array.isArray(parsed.reminderLogs) ? parsed.reminderLogs : [],
          studioExpenses: Array.isArray(parsed.studioExpenses)
            ? parsed.studioExpenses
            : seed.studioExpenses,
          transactions: parsed.transactions,
          personalBudgets: {
            ...seed.personalBudgets,
            ...(parsed.personalBudgets || {}),
          },
          expenseSheets:
            parsed.expenseSheets && typeof parsed.expenseSheets === 'object'
              ? parsed.expenseSheets
              : seed.expenseSheets,
          settings: { ...seed.settings, ...(parsed.settings || {}) },
        });
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, []);

  const resetToSeed = useCallback(() => {
    setData(buildSeedData());
  }, []);

  return {
    data,
    upsertClient,
    deleteClient,
    upsertAppointment,
    deleteAppointment,
    confirmDepositPaid,
    confirmBalancePaid,
    syncStudioEntriesToFinance,
    updateAppointmentStatus,
    updateReminderRule,
    logReminderSent,
    upsertStudioExpense,
    deleteStudioExpense,
    upsertTransaction,
    toggleTransactionPaid,
    deleteTransaction,
    updatePersonalBudget,
    updateMonthlySheet,
    updateSettings,
    importBackupJson,
    resetToSeed,
  };
}
