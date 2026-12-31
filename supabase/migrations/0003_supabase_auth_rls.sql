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
