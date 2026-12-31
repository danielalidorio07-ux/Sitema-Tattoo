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
