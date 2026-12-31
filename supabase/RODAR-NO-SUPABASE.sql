-- Moreno Tattoo — Migração inicial (PostgreSQL / Supabase)
-- Cria todas as tabelas, relacionamentos, validações, índices e triggers de atualização.

begin;

-- Função reutilizável para atualizar updated_at automaticamente
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Configurações do estúdio (registro único 'default')
create table if not exists public.studio_settings (
  id text primary key default 'default',
  studio_name text not null default 'Moreno Tattoo',
  artist_name text not null default '',
  studio_phone text not null default '',
  studio_address text not null default '',
  pix_key text not null default '',
  pix_name text not null default '',
  default_deposit_percent integer not null default 30 check (default_deposit_percent between 0 and 100),
  default_duration_hours numeric(5,2) not null default 3 check (default_duration_hours > 0),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_studio_settings_updated_at on public.studio_settings;
create trigger trg_studio_settings_updated_at
  before update on public.studio_settings
  for each row execute function public.set_updated_at();

-- 2. Clientes
create table if not exists public.clients (
  id text primary key,
  name text not null,
  phone text not null,
  instagram text not null default '',
  email text not null default '',
  notes text not null default '',
  created_at date not null default current_date,
  updated_at timestamptz not null default now()
);

create index if not exists idx_clients_phone on public.clients (phone);
create index if not exists idx_clients_name on public.clients (name);

drop trigger if exists trg_clients_updated_at on public.clients;
create trigger trg_clients_updated_at
  before update on public.clients
  for each row execute function public.set_updated_at();

-- 3. Agendamentos (Agenda)
create table if not exists public.appointments (
  id text primary key,
  client_id text not null references public.clients(id) on delete cascade,
  date date not null,
  start_time text not null check (start_time ~ '^\d{2}:\d{2}$'),
  duration_hours numeric(5,2) not null check (duration_hours > 0),
  title text not null default '',
  total_price numeric(12,2) not null default 0 check (total_price >= 0),
  deposit_amount numeric(12,2) not null default 0 check (deposit_amount >= 0),
  deposit_status text not null default 'pendente' check (deposit_status in ('pendente', 'pago', 'isento')),
  deposit_paid_at date,
  deposit_method text check (deposit_method in ('pix', 'dinheiro', 'credito', 'debito')),
  balance_paid boolean not null default false,
  balance_method text check (balance_method in ('pix', 'dinheiro', 'credito', 'debito')),
  balance_paid_at date,
  status text not null default 'agendado' check (status in ('agendado', 'confirmado', 'concluido', 'cancelado', 'falta')),
  notes text not null default '',
  synced_to_finance_ids jsonb not null default '{}'::jsonb,
  created_at date not null default current_date,
  updated_at timestamptz not null default now()
);

create index if not exists idx_appointments_date on public.appointments (date);
create index if not exists idx_appointments_client_id on public.appointments (client_id);
create index if not exists idx_appointments_status on public.appointments (status);

drop trigger if exists trg_appointments_updated_at on public.appointments;
create trigger trg_appointments_updated_at
  before update on public.appointments
  for each row execute function public.set_updated_at();

-- 4. Saídas do estúdio (Caixa Tattoo)
create table if not exists public.studio_expenses (
  id text primary key,
  description text not null,
  amount numeric(12,2) not null default 0 check (amount >= 0),
  category text not null,
  date date not null,
  method text not null default 'pix' check (method in ('pix', 'dinheiro', 'credito', 'debito')),
  notes text not null default '',
  created_at date not null default current_date,
  updated_at timestamptz not null default now()
);

create index if not exists idx_studio_expenses_date on public.studio_expenses (date);

drop trigger if exists trg_studio_expenses_updated_at on public.studio_expenses;
create trigger trg_studio_expenses_updated_at
  before update on public.studio_expenses
  for each row execute function public.set_updated_at();

-- 5. Financeiro Pessoal — Despesas fixas (planilha mensal)
create table if not exists public.fixed_expenses (
  id text primary key,
  month_prefix text not null check (month_prefix ~ '^\d{4}-\d{2}$'),
  name text not null,
  due_day integer not null default 1 check (due_day between 1 and 31),
  planned numeric(12,2) not null default 0 check (planned >= 0),
  spent numeric(12,2) not null default 0 check (spent >= 0),
  paid boolean not null default false,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists idx_fixed_expenses_month on public.fixed_expenses (month_prefix, sort_order);

drop trigger if exists trg_fixed_expenses_updated_at on public.fixed_expenses;
create trigger trg_fixed_expenses_updated_at
  before update on public.fixed_expenses
  for each row execute function public.set_updated_at();

-- 6. Financeiro Pessoal — Despesas variáveis (planilha mensal)
create table if not exists public.variable_expenses (
  id text primary key,
  month_prefix text not null check (month_prefix ~ '^\d{4}-\d{2}$'),
  name text not null,
  planned numeric(12,2) not null default 0 check (planned >= 0),
  spent numeric(12,2) not null default 0 check (spent >= 0),
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists idx_variable_expenses_month on public.variable_expenses (month_prefix, sort_order);

drop trigger if exists trg_variable_expenses_updated_at on public.variable_expenses;
create trigger trg_variable_expenses_updated_at
  before update on public.variable_expenses
  for each row execute function public.set_updated_at();

-- 7. Regras de lembretes (mensagens rápidas WhatsApp)
create table if not exists public.reminder_rules (
  id text primary key,
  name text not null,
  description text not null default '',
  trigger_type text not null check (trigger_type in ('confirmacao', 'antes_horas', 'cobranca_sinal', 'pos_tattoo_dias')),
  offset_value integer not null default 0,
  enabled boolean not null default true,
  template text not null,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_reminder_rules_updated_at on public.reminder_rules;
create trigger trg_reminder_rules_updated_at
  before update on public.reminder_rules
  for each row execute function public.set_updated_at();

-- 8. Histórico de lembretes enviados
create table if not exists public.reminder_logs (
  id text primary key,
  appointment_id text references public.appointments(id) on delete set null,
  rule_id text,
  rule_name text not null,
  client_name text not null,
  phone text not null,
  message text not null,
  sent_at timestamptz not null default now(),
  channel text not null default 'whatsapp_web' check (channel in ('whatsapp_web', 'manual'))
);

create index if not exists idx_reminder_logs_sent_at on public.reminder_logs (sent_at desc);

-- 9. Lançamentos financeiros legados / compatibilidade de backup
create table if not exists public.personal_transactions (
  id text primary key,
  type text not null check (type in ('receita', 'despesa')),
  description text not null,
  amount numeric(12,2) not null default 0 check (amount >= 0),
  category text not null,
  date date not null,
  paid boolean not null default false,
  recurrence text not null default 'unica' check (recurrence in ('unica', 'fixa', 'variavel')),
  method text not null default 'pix' check (method in ('pix', 'dinheiro', 'credito', 'debito')),
  notes text not null default '',
  source_appointment_id text references public.appointments(id) on delete set null,
  created_at date not null default current_date,
  updated_at timestamptz not null default now()
);

create index if not exists idx_personal_transactions_date on public.personal_transactions (date);

drop trigger if exists trg_personal_transactions_updated_at on public.personal_transactions;
create trigger trg_personal_transactions_updated_at
  before update on public.personal_transactions
  for each row execute function public.set_updated_at();

-- 10. Metas/orçamentos pessoais (compatibilidade de backup)
create table if not exists public.personal_budgets (
  category text primary key,
  amount numeric(12,2) not null default 0 check (amount >= 0),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_personal_budgets_updated_at on public.personal_budgets;
create trigger trg_personal_budgets_updated_at
  before update on public.personal_budgets
  for each row execute function public.set_updated_at();

commit;
-- Moreno Tattoo — Row Level Security (RLS)
-- Ativa RLS em todas as tabelas e bloqueia acesso público/anônimo.
-- O backend Express usa SUPABASE_SERVICE_ROLE_KEY apenas no servidor após validar o login do usuário.

begin;

alter table public.studio_settings enable row level security;
alter table public.clients enable row level security;
alter table public.appointments enable row level security;
alter table public.studio_expenses enable row level security;
alter table public.fixed_expenses enable row level security;
alter table public.variable_expenses enable row level security;
alter table public.reminder_rules enable row level security;
alter table public.reminder_logs enable row level security;
alter table public.personal_transactions enable row level security;
alter table public.personal_budgets enable row level security;

-- Garante que roles anon e authenticated não tenham acesso direto às tabelas sem política explícita.
revoke all on table public.studio_settings from anon, authenticated;
revoke all on table public.clients from anon, authenticated;
revoke all on table public.appointments from anon, authenticated;
revoke all on table public.studio_expenses from anon, authenticated;
revoke all on table public.fixed_expenses from anon, authenticated;
revoke all on table public.variable_expenses from anon, authenticated;
revoke all on table public.reminder_rules from anon, authenticated;
revoke all on table public.reminder_logs from anon, authenticated;
revoke all on table public.personal_transactions from anon, authenticated;
revoke all on table public.personal_budgets from anon, authenticated;

commit;
-- Moreno Tattoo — Migração 0003: Supabase Auth + RLS por usuário
-- Permite usar apenas SUPABASE_URL + SUPABASE_PUBLISHABLE_KEY com segurança total.
-- Cada usuário autenticado enxerga e altera apenas os próprios registros (owner_id = auth.uid()).

begin;

-- 1. Adiciona coluna owner_id em todas as tabelas (idempotente)
alter table public.studio_settings add column if not exists owner_id uuid not null default auth.uid();
alter table public.clients add column if not exists owner_id uuid not null default auth.uid();
alter table public.appointments add column if not exists owner_id uuid not null default auth.uid();
alter table public.studio_expenses add column if not exists owner_id uuid not null default auth.uid();
alter table public.fixed_expenses add column if not exists owner_id uuid not null default auth.uid();
alter table public.variable_expenses add column if not exists owner_id uuid not null default auth.uid();
alter table public.reminder_rules add column if not exists owner_id uuid not null default auth.uid();
alter table public.reminder_logs add column if not exists owner_id uuid not null default auth.uid();
alter table public.personal_transactions add column if not exists owner_id uuid not null default auth.uid();
alter table public.personal_budgets add column if not exists owner_id uuid not null default auth.uid();

-- 2. Índices por owner_id para performance nas consultas com RLS
create index if not exists idx_studio_settings_owner on public.studio_settings (owner_id);
create index if not exists idx_clients_owner on public.clients (owner_id);
create index if not exists idx_appointments_owner on public.appointments (owner_id);
create index if not exists idx_studio_expenses_owner on public.studio_expenses (owner_id);
create index if not exists idx_fixed_expenses_owner on public.fixed_expenses (owner_id);
create index if not exists idx_variable_expenses_owner on public.variable_expenses (owner_id);
create index if not exists idx_reminder_rules_owner on public.reminder_rules (owner_id);
create index if not exists idx_reminder_logs_owner on public.reminder_logs (owner_id);
create index if not exists idx_personal_transactions_owner on public.personal_transactions (owner_id);
create index if not exists idx_personal_budgets_owner on public.personal_budgets (owner_id);

-- 3. Chaves primárias compostas nas tabelas de registro único/categoria para suportar múltiplos usuários
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.studio_settings'::regclass
      and contype = 'p'
      and pg_get_constraintdef(oid) = 'PRIMARY KEY (id)'
  ) then
    alter table public.studio_settings drop constraint studio_settings_pkey;
    alter table public.studio_settings add primary key (owner_id, id);
  end if;

  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.personal_budgets'::regclass
      and contype = 'p'
      and pg_get_constraintdef(oid) = 'PRIMARY KEY (category)'
  ) then
    alter table public.personal_budgets drop constraint personal_budgets_pkey;
    alter table public.personal_budgets add primary key (owner_id, category);
  end if;
end $$;

-- 4. Bloqueia acesso anônimo e libera apenas para usuários autenticados (filtrado pelo RLS)
revoke all on table public.studio_settings from anon;
revoke all on table public.clients from anon;
revoke all on table public.appointments from anon;
revoke all on table public.studio_expenses from anon;
revoke all on table public.fixed_expenses from anon;
revoke all on table public.variable_expenses from anon;
revoke all on table public.reminder_rules from anon;
revoke all on table public.reminder_logs from anon;
revoke all on table public.personal_transactions from anon;
revoke all on table public.personal_budgets from anon;

grant select, insert, update, delete on table public.studio_settings to authenticated;
grant select, insert, update, delete on table public.clients to authenticated;
grant select, insert, update, delete on table public.appointments to authenticated;
grant select, insert, update, delete on table public.studio_expenses to authenticated;
grant select, insert, update, delete on table public.fixed_expenses to authenticated;
grant select, insert, update, delete on table public.variable_expenses to authenticated;
grant select, insert, update, delete on table public.reminder_rules to authenticated;
grant select, insert, update, delete on table public.reminder_logs to authenticated;
grant select, insert, update, delete on table public.personal_transactions to authenticated;
grant select, insert, update, delete on table public.personal_budgets to authenticated;

-- 5. Garante RLS ativado e cria políticas owner_id = auth.uid() em todas as tabelas
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'studio_settings',
    'clients',
    'appointments',
    'studio_expenses',
    'fixed_expenses',
    'variable_expenses',
    'reminder_rules',
    'reminder_logs',
    'personal_transactions',
    'personal_budgets'
  ]
  loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('drop policy if exists %I on public.%I', tbl || '_owner_all', tbl);
    execute format(
      'create policy %I on public.%I for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())',
      tbl || '_owner_all',
      tbl
    );
  end loop;
end $$;

commit;
-- Moreno Tattoo — Migração 0004: ids por usuário
-- Regras de lembrete e linhas padrão das planilhas usam ids fixos (ex.: 'rule_24h').
-- Com a chave só em (id), uma segunda conta não conseguiria salvar. A chave passa a ser (owner_id, id).

begin;

do $$
declare
  tbl text;
begin
  foreach tbl in array array['fixed_expenses', 'variable_expenses', 'reminder_rules']
  loop
    if exists (
      select 1 from pg_constraint
      where conrelid = format('public.%I', tbl)::regclass
        and contype = 'p'
        and pg_get_constraintdef(oid) = 'PRIMARY KEY (id)'
    ) then
      execute format('alter table public.%I drop constraint %I', tbl, tbl || '_pkey');
      execute format('alter table public.%I add primary key (owner_id, id)', tbl);
    end if;
  end loop;
end $$;

commit;
