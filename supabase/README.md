# Integração com Supabase — Moreno Tattoo

Este diretório contém as migrações SQL prontas para o seu projeto Supabase usando **`SUPABASE_URL`** e **`SUPABASE_PUBLISHABLE_KEY`** com **Supabase Auth + RLS por usuário**.

## 1. Aplicar as migrações (na ordem)

No painel do Supabase, abra **SQL Editor → New query** e execute os arquivos nesta ordem:

1. `migrations/0001_initial_schema.sql` — cria todas as tabelas, índices e triggers.
2. `migrations/0002_rls_policies.sql` — ativa o Row Level Security (RLS) e bloqueia acesso anônimo.
3. `migrations/0003_supabase_auth_rls.sql` — adiciona `owner_id`, libera acesso apenas para usuários autenticados (`auth.uid() = owner_id`) e habilita o login/cadastro pelo próprio Supabase Auth.
4. `migrations/0004_owner_scoped_ids.sql` — permite que mais de uma conta use os ids padrão.

Atalho: `RODAR-NO-SUPABASE.sql` junta as quatro migrações em um arquivo só.

Ou pelo Supabase CLI:
```bash
npx supabase link --project-ref SEU_PROJECT_REF
npx supabase db push
```

## 2. Variáveis de ambiente (GitHub / hospedagem / AI Studio)

Configure apenas as duas informações públicas do seu projeto:

- `SUPABASE_URL` (ou `VITE_SUPABASE_URL`)
- `SUPABASE_PUBLISHABLE_KEY` (ou `VITE_SUPABASE_PUBLISHABLE_KEY`)

Não é necessário configurar nenhuma chave secreta no frontend — toda a segurança fica garantida pelo **Supabase Auth** e pelas políticas **RLS** criadas na migração `0003`.
