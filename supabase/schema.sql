-- Minha Carteira: esquema do banco (rode no SQL Editor do Supabase)
-- Todas as tabelas têm Row Level Security: cada usuário só enxerga as próprias linhas.

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  ticker text not null,
  type text not null check (type in ('buy','sell','split','inplit','bonus','conv_in','conv_out')),
  quantity numeric not null,
  price numeric not null default 0,
  fees numeric not null default 0,
  broker text,
  source text default 'manual',
  import_key text,
  notes text,
  created_at timestamptz default now(),
  unique (user_id, import_key)
);

create table if not exists public.dividends (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  ticker text not null,
  type text not null default 'Dividendo',
  amount numeric not null,
  broker text,
  source text default 'manual',
  import_key text,
  created_at timestamptz default now(),
  unique (user_id, import_key)
);

create table if not exists public.fixed_income (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  kind text not null default 'CDB',
  issuer text,
  broker text,
  start_date date not null,
  maturity_date date,
  amount numeric not null,
  indexer text not null default 'CDI' check (indexer in ('PRE','CDI','CDI_SPREAD','IPCA','SELIC')),
  rate numeric not null default 100,
  tax_exempt boolean not null default false,
  source text default 'manual',
  import_key text,
  current_value_override numeric,
  redeemed_at date,
  redeemed_amount numeric,
  notes text,
  created_at timestamptz default now(),
  unique (user_id, import_key)
);

create table if not exists public.assets (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ticker text not null,
  class text,
  name text,
  target_pct numeric,
  manual_price numeric,
  last_price numeric,
  last_price_date date,
  primary key (user_id, ticker)
);

create table if not exists public.settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  brapi_token text,
  targets jsonb default '{}'::jsonb,
  usd_brl numeric
);

create table if not exists public.snapshots (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  total numeric not null,
  invested numeric not null,
  primary key (user_id, date)
);

-- Atualização de bancos criados com a versão anterior (pode rodar de novo sem problema)
alter table public.transactions drop constraint if exists transactions_type_check;
alter table public.transactions add constraint transactions_type_check
  check (type in ('buy','sell','split','inplit','bonus','conv_in','conv_out'));
alter table public.fixed_income add column if not exists source text default 'manual';
alter table public.fixed_income add column if not exists import_key text;
do $$ begin
  alter table public.fixed_income add constraint fixed_income_user_id_import_key_key unique (user_id, import_key);
exception when duplicate_table or duplicate_object then null; end $$;
alter table public.assets add column if not exists last_price numeric;
alter table public.assets add column if not exists last_price_date date;
alter table public.settings add column if not exists usd_brl numeric;
alter table public.settings add column if not exists cash numeric;
alter table public.settings add column if not exists wallets jsonb;
alter table public.settings add column if not exists cash_date date;
alter table public.fixed_income add column if not exists ref_value numeric;
alter table public.fixed_income add column if not exists ref_date date;

do $$
declare t text;
begin
  foreach t in array array['transactions','dividends','fixed_income','assets','settings','snapshots'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "dono" on public.%I', t);
    execute format('create policy "dono" on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;
