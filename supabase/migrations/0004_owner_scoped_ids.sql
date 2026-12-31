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
