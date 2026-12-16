-- trading.log — Supabase schema
-- Paste this whole file into Supabase → SQL Editor → New query, then press Run.
-- Safe to run on a fresh project. Re-running it is also safe (it drops and recreates functions/policies).

create extension if not exists pgcrypto with schema extensions;

-- ─────────────────────────────────────────────
-- Tables
-- ─────────────────────────────────────────────

create table if not exists public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  username            text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  pin_hash            text,            -- bcrypt hash; the random salt is stored inside the hash
  pin_failed_attempts integer not null default 0,
  pin_locked_until    timestamptz,
  unlocked_session    uuid,            -- Supabase session that last entered the correct PIN
  unlocked_at         timestamptz,
  created_at          timestamptz not null default now()
);

create table if not exists public.trading_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  entry_date  date not null check (entry_date between '2000-01-01' and '2100-12-31'),
  pnl         bigint not null check (pnl between -1000000000000 and 1000000000000),
  note        text not null default '' check (char_length(note) <= 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, entry_date)          -- one entry per day; also serves as the lookup index
);

-- ─────────────────────────────────────────────
-- Create a profile automatically when a user signs up
-- ─────────────────────────────────────────────

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uname text := lower(trim(coalesce(new.raw_user_meta_data ->> 'username', '')));
begin
  if uname !~ '^[a-z0-9_]{3,20}$' then
    raise exception 'Invalid username';
  end if;
  if new.email is distinct from uname || '@users.tradinglog.invalid' then
    raise exception 'Username does not match account identity';
  end if;
  insert into public.profiles (id, username) values (new.id, uname);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trading_entries_touch on public.trading_entries;
create trigger trading_entries_touch
  before update on public.trading_entries
  for each row execute function public.touch_updated_at();

-- ─────────────────────────────────────────────
-- PIN lock helpers (all PIN logic runs here, on the server)
-- ─────────────────────────────────────────────

-- The current Supabase session id from the user's JWT.
create or replace function public.current_session_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select nullif(auth.jwt() ->> 'session_id', '')::uuid;
$$;

-- True when this exact session entered the correct PIN in the last 12 hours.
create or replace function public.is_unlocked()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.unlocked_session is not null
      and p.unlocked_session = public.current_session_id()
      and p.unlocked_at > now() - interval '12 hours'
  );
$$;

-- True when the user typed their password within the last 10 minutes (needed to reset a forgotten PIN).
create or replace function public.recent_password_login()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(max((a ->> 'timestamp')::bigint), 0) > extract(epoch from now()) - 600
  from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
  where a ->> 'method' = 'password';
$$;

create or replace function public.pin_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'username',     p.username,
    'has_pin',      p.pin_hash is not null,
    'unlocked',     public.is_unlocked(),
    'locked_until', case when p.pin_locked_until > now() then p.pin_locked_until end,
    'can_reset',    public.recent_password_login()
  )
  from public.profiles p
  where p.id = auth.uid();
$$;

create or replace function public.set_pin(p_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing text;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    raise exception 'PIN must be exactly 4 digits';
  end if;

  select pin_hash into existing from public.profiles where id = auth.uid() for update;
  if not found then
    raise exception 'Profile not found';
  end if;
  if existing is not null and not public.recent_password_login() then
    raise exception 'Please sign in with your password again to reset your PIN';
  end if;

  update public.profiles set
    pin_hash            = extensions.crypt(p_pin, extensions.gen_salt('bf', 10)),
    pin_failed_attempts = 0,
    pin_locked_until    = null,
    unlocked_session    = public.current_session_id(),
    unlocked_at         = now()
  where id = auth.uid();
end;
$$;

-- Returns { ok, reason?, remaining?, locked_until? }. Never raises on a wrong PIN,
-- so the failed-attempt counter is always saved.
create or replace function public.verify_pin(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.profiles%rowtype;
  attempts integer;
  lock_until timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into p from public.profiles where id = auth.uid() for update;
  if not found or p.pin_hash is null then
    return jsonb_build_object('ok', false, 'reason', 'no_pin');
  end if;
  if p.pin_locked_until > now() then
    return jsonb_build_object('ok', false, 'reason', 'locked', 'locked_until', p.pin_locked_until);
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;

  if extensions.crypt(p_pin, p.pin_hash) = p.pin_hash then
    update public.profiles set
      pin_failed_attempts = 0,
      pin_locked_until    = null,
      unlocked_session    = public.current_session_id(),
      unlocked_at         = now()
    where id = p.id;
    return jsonb_build_object('ok', true);
  end if;

  -- Wrong PIN: 5 tries, then a 5-minute lock; from the 10th failure on, 1 hour per failure.
  attempts := p.pin_failed_attempts + 1;
  lock_until := case
    when attempts >= 10 then now() + interval '1 hour'
    when attempts >= 5  then now() + interval '5 minutes'
  end;

  update public.profiles set
    pin_failed_attempts = attempts,
    pin_locked_until    = lock_until
  where id = p.id;

  if lock_until is not null then
    return jsonb_build_object('ok', false, 'reason', 'locked', 'locked_until', lock_until);
  end if;
  return jsonb_build_object('ok', false, 'reason', 'wrong', 'remaining', 5 - attempts);
end;
$$;

create or replace function public.lock_app()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set unlocked_session = null, unlocked_at = null where id = auth.uid();
$$;

-- ─────────────────────────────────────────────
-- Permissions & Row Level Security
-- ─────────────────────────────────────────────

alter table public.profiles enable row level security;
alter table public.trading_entries enable row level security;

-- Profiles: users can read only their own id/username. PIN columns are never readable or writable directly.
revoke all on public.profiles from anon, authenticated;
grant select (id, username, created_at) on public.profiles to authenticated;

drop policy if exists "Read own profile" on public.profiles;
create policy "Read own profile" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

-- Entries: own rows only, and only while this session is unlocked with the PIN.
revoke all on public.trading_entries from anon, authenticated;
grant select on public.trading_entries to authenticated;
grant insert (user_id, entry_date, pnl, note) on public.trading_entries to authenticated;
grant update (pnl, note) on public.trading_entries to authenticated;
grant delete on public.trading_entries to authenticated;

drop policy if exists "Read own entries" on public.trading_entries;
drop policy if exists "Insert own entries" on public.trading_entries;
drop policy if exists "Update own entries" on public.trading_entries;
drop policy if exists "Delete own entries" on public.trading_entries;

create policy "Read own entries" on public.trading_entries
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_unlocked()));

create policy "Insert own entries" on public.trading_entries
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_unlocked()));

create policy "Update own entries" on public.trading_entries
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_unlocked()))
  with check (user_id = (select auth.uid()) and (select public.is_unlocked()));

create policy "Delete own entries" on public.trading_entries
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.is_unlocked()));

-- Functions: only signed-in users may call the PIN functions; nobody may call the trigger functions.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.touch_updated_at() from public, anon, authenticated;
revoke execute on function public.current_session_id() from public, anon;
revoke execute on function public.is_unlocked() from public, anon;
revoke execute on function public.recent_password_login() from public, anon;
revoke execute on function public.pin_status() from public, anon;
revoke execute on function public.set_pin(text) from public, anon;
revoke execute on function public.verify_pin(text) from public, anon;
revoke execute on function public.lock_app() from public, anon;

grant execute on function public.current_session_id() to authenticated;
grant execute on function public.is_unlocked() to authenticated;
grant execute on function public.recent_password_login() to authenticated;
grant execute on function public.pin_status() to authenticated;
grant execute on function public.set_pin(text) to authenticated;
grant execute on function public.verify_pin(text) to authenticated;
grant execute on function public.lock_app() to authenticated;
