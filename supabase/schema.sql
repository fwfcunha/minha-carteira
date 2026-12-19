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

-- ---------------------------------------------------------------------------
-- Contas de clientes (login por e-mail, Google ou Facebook)
-- Cada conta nova ganha um perfil automaticamente, começa em teste por 14 dias
-- e só o administrador muda situação, prazo do teste e papel.
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text,
  avatar_url text,
  provider text,
  role text not null default 'cliente' check (role in ('cliente','admin')),
  status text not null default 'teste' check (status in ('teste','ativo','bloqueado')),
  trial_ends date default (current_date + 14),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

-- pode usar a carteira: administrador, assinante ativo ou teste dentro do prazo
create or replace function public.has_access() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and (role = 'admin' or status = 'ativo' or (status = 'teste' and trial_ends >= current_date))
  )
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name, avatar_url, provider)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
    coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture'),
    coalesce(new.raw_app_meta_data->>'provider', 'email')
  )
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- contas que já existiam antes desta versão ficam ativas
insert into public.profiles (id, email, provider, status)
select id, email, coalesce(raw_app_meta_data->>'provider', 'email'), 'ativo' from auth.users
on conflict (id) do nothing;

drop policy if exists "ver perfil" on public.profiles;
create policy "ver perfil" on public.profiles for select using (id = auth.uid() or public.is_admin());
drop policy if exists "admin altera" on public.profiles;
create policy "admin altera" on public.profiles for update using (public.is_admin()) with check (public.is_admin());

-- lista de clientes para a página Clientes (só administrador)
create or replace function public.admin_list_users()
returns table (
  id uuid, email text, name text, avatar_url text, provider text, role text, status text,
  trial_ends date, created_at timestamptz, last_sign_in_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'acesso negado'; end if;
  return query
    select p.id, p.email, p.name, p.avatar_url, p.provider, p.role, p.status, p.trial_ends, p.created_at, u.last_sign_in_at
    from public.profiles p join auth.users u on u.id = p.id
    order by p.created_at desc;
end $$;
revoke execute on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;

-- Dados da carteira: cada um só lê os próprios; gravar exige acesso liberado (teste no prazo, ativo ou admin).
-- Com o acesso vencido a pessoa ainda consegue ler e baixar os próprios dados.
do $$
declare t text;
begin
  foreach t in array array['transactions','dividends','fixed_income','assets','settings','snapshots'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "dono" on public.%I', t);
    execute format('drop policy if exists "dono le" on public.%I', t);
    execute format('drop policy if exists "dono grava" on public.%I', t);
    execute format('drop policy if exists "dono altera" on public.%I', t);
    execute format('drop policy if exists "dono apaga" on public.%I', t);
    execute format('create policy "dono le" on public.%I for select using (user_id = auth.uid())', t);
    execute format('create policy "dono grava" on public.%I for insert with check (user_id = auth.uid() and public.has_access())', t);
    execute format('create policy "dono altera" on public.%I for update using (user_id = auth.uid() and public.has_access()) with check (user_id = auth.uid())', t);
    execute format('create policy "dono apaga" on public.%I for delete using (user_id = auth.uid() and public.has_access())', t);
  end loop;
end $$;

-- Para virar administrador (rode uma vez, com o seu e-mail):
-- update public.profiles set role = 'admin', status = 'ativo' where email = 'seu-email@exemplo.com';
