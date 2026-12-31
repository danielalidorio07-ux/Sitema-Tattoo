import { useEffect, useMemo, useState } from 'react';
import { AppointmentModal } from './components/AppointmentModal';
import { CalendarView } from './components/CalendarView';
import { CaixaTattooView } from './components/CaixaTattooView';
import { ClientsView } from './components/ClientsView';
import { ConfirmPaymentModal } from './components/ConfirmPaymentModal';
import { FinanceView } from './components/FinanceView';
import { LoginScreen } from './components/LoginScreen';
import { SettingsModal } from './components/SettingsModal';
import { TopNav } from './components/TopNav';
import { useStudioStore } from './hooks/useStudioStore';
import { isClientSupabaseConfigured, supabase } from './lib/supabaseClient';
import { Appointment, Client, NavigationTab, PaymentMethod } from './types';

const TAB_TITLES: Record<NavigationTab, { title: string; subtitle: string }> = {
  calendar: {
    title: 'Agenda',
    subtitle: 'Horários, duração das sessões e confirmações',
  },
  deposits: {
    title: 'Caixa Tattoo',
    subtitle: 'Entradas de sinais e pagamentos, saídas do estúdio e fechamento por período',
  },
  clients: {
    title: 'Clientes',
    subtitle: 'Contatos, histórico de tatuagens e ficha de observações',
  },
  finance: {
    title: 'Financeiro Pessoal',
    subtitle: 'Controle de gastos fixos, variáveis e o que falta pagar',
  },
};

export default function App() {
  const authMode: 'supabase' | 'server' = isClientSupabaseConfigured ? 'supabase' : 'server';

  // Auth state — server tokens stay strictly in memory; Supabase Auth manages its own session
  const [authLoading, setAuthLoading] = useState(true);
  const [authConfigured, setAuthConfigured] = useState(false);
  const [authEnvManaged, setAuthEnvManaged] = useState(false);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [supabaseUserId, setSupabaseUserId] = useState<string | null>(null);
  const [authUsername, setAuthUsername] = useState('');
  const [authCheckError, setAuthCheckError] = useState(false);

  const {
    data,
    upsertClient,
    deleteClient,
    upsertAppointment,
    deleteAppointment,
    confirmDepositPaid,
    confirmBalancePaid,
    logReminderSent,
    upsertStudioExpense,
    deleteStudioExpense,
    updateMonthlySheet,
    updateSettings,
    importBackupJson,
    resetToSeed,
  } = useStudioStore(authToken, supabaseUserId);

  const [activeTab, setActiveTab] = useState<NavigationTab>('calendar');
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    let active = true;

    if (authMode === 'supabase' && supabase) {
      supabase.auth
        .getSession()
        .then(({ data: sessionData }) => {
          if (!active) return;
          const session = sessionData.session;
          if (session) {
            setAuthToken(session.access_token);
            setSupabaseUserId(session.user.id);
            setAuthUsername(session.user.email || '');
          } else {
            setAuthToken(null);
            setSupabaseUserId(null);
            setAuthUsername('');
          }
          setAuthConfigured(true);
          setAuthCheckError(false);
        })
        .catch(() => {
          if (!active) return;
          setAuthCheckError(true);
        })
        .finally(() => {
          if (active) setAuthLoading(false);
        });

      const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!active) return;
        if (session) {
          setAuthToken(session.access_token);
          setSupabaseUserId(session.user.id);
          setAuthUsername(session.user.email || '');
        } else {
          setAuthToken(null);
          setSupabaseUserId(null);
          setAuthUsername('');
        }
      });

      return () => {
        active = false;
        sub.subscription.unsubscribe();
      };
    }

    const loadAuthStatus = async () => {
      try {
        const res = await fetch('/api/auth/status', { cache: 'no-store' });
        if (!res.ok) throw new Error('Falha ao consultar acesso');
        const payload = (await res.json()) as {
          configured?: boolean;
          envManaged?: boolean;
        };
        if (!active) return;
        setAuthConfigured(Boolean(payload.configured));
        setAuthEnvManaged(Boolean(payload.envManaged));
        setAuthCheckError(false);
      } catch {
        if (!active) return;
        setAuthCheckError(true);
      } finally {
        if (active) setAuthLoading(false);
      }
    };
    loadAuthStatus();
    return () => {
      active = false;
    };
  }, [authMode]);

  const handleLogout = async () => {
    const token = authToken;
    setAuthToken(null);
    setSupabaseUserId(null);
    setAuthUsername('');
    setSettingsOpen(false);
    setAptModalOpen(false);
    setPaymentModal({ open: false, mode: 'deposit', appointment: null });
    if (authMode === 'supabase' && supabase) {
      await supabase.auth.signOut().catch(() => {});
      return;
    }
    if (token) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  };

  // Appointment modal state
  const [aptModalOpen, setAptModalOpen] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState<Appointment | null>(null);
  const [aptInitialDate, setAptInitialDate] = useState<string | undefined>(undefined);
  const [aptInitialTime, setAptInitialTime] = useState<string | undefined>(undefined);
  const [aptInitialClientId, setAptInitialClientId] = useState<string | undefined>(undefined);

  // Payment confirmation modal state
  const [paymentModal, setPaymentModal] = useState<{
    open: boolean;
    mode: 'deposit' | 'balance';
    appointment: Appointment | null;
  }>({ open: false, mode: 'deposit', appointment: null });

  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  const pendingDepositsCount = useMemo(
    () =>
      data.appointments.filter(
        (a) => a.status !== 'cancelado' && a.depositStatus === 'pendente' && a.depositAmount > 0,
      ).length,
    [data.appointments],
  );

  const clientMap = useMemo(() => new Map(data.clients.map((c) => [c.id, c])), [data.clients]);

  const handleOpenNewAppointment = (date?: string, time?: string, clientId?: string) => {
    setEditingAppointment(null);
    setAptInitialDate(date);
    setAptInitialTime(time);
    setAptInitialClientId(clientId);
    setAptModalOpen(true);
  };

  const handleEditAppointment = (apt: Appointment) => {
    setEditingAppointment(apt);
    setAptInitialDate(undefined);
    setAptInitialTime(undefined);
    setAptInitialClientId(undefined);
    setAptModalOpen(true);
  };

  const handleOpenPayment = (apt: Appointment, mode: 'deposit' | 'balance') => {
    setPaymentModal({ open: true, mode, appointment: apt });
  };

  const handleConfirmPayment = (
    appointmentId: string,
    method: PaymentMethod,
    paidDate: string,
    alsoRecordInFinance: boolean,
  ) => {
    if (paymentModal.mode === 'deposit') {
      confirmDepositPaid(appointmentId, method, paidDate, alsoRecordInFinance);
      showToast(
        alsoRecordInFinance
          ? 'Sinal confirmado e lançado no Financeiro Pessoal.'
          : 'Sinal marcado como pago.',
      );
    } else {
      confirmBalancePaid(appointmentId, method, paidDate, alsoRecordInFinance);
      showToast(
        alsoRecordInFinance
          ? 'Saldo recebido e lançado no Financeiro Pessoal.'
          : 'Sessão quitada e concluída.',
      );
    }
  };

  const handleLogQuickWhatsApp = (apt: Appointment, client: Client, message: string) => {
    const ruleId = apt.depositStatus === 'pendente' ? 'rule_deposit' : 'rule_24h';
    const ruleName =
      apt.depositStatus === 'pendente' ? 'Cobrança de sinal pendente' : 'Lembrete 24h antes';
    logReminderSent({
      appointmentId: apt.id,
      ruleId,
      ruleName,
      clientName: client.name,
      phone: client.phone,
      message,
      channel: 'whatsapp_web',
    });
    showToast(`WhatsApp aberto para ${client.name.split(' ')[0]}.`);
  };

  const headerInfo = TAB_TITLES[activeTab];

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0B0B0D] text-[#A6A29A] text-xs">
        Verificando acesso...
      </div>
    );
  }

  if (authCheckError) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#0B0B0D] px-4 text-center text-[#F5F3EE]">
        <p className="text-sm text-[#FCA5A5]">
          Não foi possível conectar ao servidor de autenticação.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-md bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0B0B0D] hover:bg-[#E5C35A]"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  if (!authToken) {
    return (
      <LoginScreen
        studioName={data.settings.studioName}
        authMode={authMode}
        configured={authConfigured}
        onAuthenticated={({ token, username, envManaged }) => {
          setAuthConfigured(true);
          setAuthEnvManaged(envManaged);
          setAuthUsername(username);
          setAuthToken(token);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0B0D] text-[#F5F3EE]">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        settings={data.settings}
        pendingDepositsCount={pendingDepositsCount}
        onOpenSettings={() => setSettingsOpen(true)}
        onLogout={handleLogout}
        onNewAppointment={() => handleOpenNewAppointment()}
      />

      {/* Main view */}
      <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
        <div className="mb-5">
          <h1 className="font-display text-xl font-semibold text-[#F5F3EE]">
            {headerInfo.title}
          </h1>
          <p className="text-xs text-[#78746C] mt-0.5">{headerInfo.subtitle}</p>
        </div>

        {activeTab === 'calendar' && (
            <CalendarView
              appointments={data.appointments}
              clients={data.clients}
              settings={data.settings}
              onNewAppointment={(d, t) => handleOpenNewAppointment(d, t)}
              onEditAppointment={handleEditAppointment}
              onOpenPayment={handleOpenPayment}
              onLogWhatsApp={handleLogQuickWhatsApp}
            />
          )}

          {activeTab === 'deposits' && (
            <CaixaTattooView
              appointments={data.appointments}
              clients={data.clients}
              studioExpenses={data.studioExpenses}
              settings={data.settings}
              onOpenPayment={handleOpenPayment}
              onEditAppointment={handleEditAppointment}
              onUpsertExpense={(exp) => {
                upsertStudioExpense(exp);
                showToast('Saída salva no Caixa Tattoo.');
              }}
              onDeleteExpense={(id) => {
                deleteStudioExpense(id);
                showToast('Saída excluída do Caixa Tattoo.');
              }}
              onLogWhatsApp={handleLogQuickWhatsApp}
            />
          )}

          {activeTab === 'clients' && (
            <ClientsView
              clients={data.clients}
              appointments={data.appointments}
              onUpsertClient={(c) => {
                const saved = upsertClient(c);
                showToast(`Cliente ${saved.name} salvo.`);
                return saved;
              }}
              onDeleteClient={(id) => {
                deleteClient(id);
                showToast('Cliente removido.');
              }}
              onScheduleForClient={(clientId) => {
                handleOpenNewAppointment(undefined, undefined, clientId);
              }}
            />
          )}

          {activeTab === 'finance' && (
            <FinanceView
              expenseSheets={data.expenseSheets}
              onUpdateMonthlySheet={(monthPrefix, nextSheet) => {
                updateMonthlySheet(monthPrefix, nextSheet);
              }}
            />
          )}
      </main>

      {/* Modals */}
      <AppointmentModal
        open={aptModalOpen}
        onClose={() => setAptModalOpen(false)}
        clients={data.clients}
        settings={data.settings}
        editingAppointment={editingAppointment}
        initialDate={aptInitialDate}
        initialTime={aptInitialTime}
        initialClientId={aptInitialClientId}
        onSaveAppointment={(apt) => {
          const saved = upsertAppointment(apt);
          showToast(editingAppointment ? 'Agendamento atualizado.' : 'Sessão agendada com sucesso.');
          return saved;
        }}
        onUpsertClient={upsertClient}
        onDeleteAppointment={(id) => {
          deleteAppointment(id);
          showToast('Agendamento excluído.');
        }}
      />

      <ConfirmPaymentModal
        open={paymentModal.open}
        onClose={() => setPaymentModal((prev) => ({ ...prev, open: false }))}
        mode={paymentModal.mode}
        appointment={paymentModal.appointment}
        clientName={
          paymentModal.appointment
            ? clientMap.get(paymentModal.appointment.clientId)?.name || 'Cliente'
            : ''
        }
        onConfirm={handleConfirmPayment}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={data.settings}
        fullData={data}
        onSaveSettings={(patch) => {
          updateSettings(patch);
          showToast('Configurações do estúdio salvas.');
        }}
        onImportBackup={importBackupJson}
        onResetSeed={resetToSeed}
        authToken={authToken}
        authUsername={authUsername}
        authEnvManaged={authEnvManaged}
        authMode={authMode}
        onAuthUpdated={({ token, username }) => {
          setAuthToken(token);
          setAuthUsername(username);
          showToast('Login e senha atualizados.');
        }}
      />

      {/* Quiet feedback toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 rounded-md border border-[#D4AF37]/50 bg-[#141418] px-4 py-2.5 text-xs font-medium text-[#F5F3EE] shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
