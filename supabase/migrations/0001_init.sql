-- SpeakCamp Phase 1 — Profiles, User Stats, Triggers & Row-Level Security
-- Safe to run in Supabase SQL Editor or via `supabase db push`.

-- ============================================================================
-- 1. Helper trigger for updated_at
-- ============================================================================
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 2. profiles
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  cefr_level text not null default 'B1'
    check (cefr_level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  timezone text not null default 'UTC',
  daily_goal_minutes integer not null default 15
    check (daily_goal_minutes between 5 and 240),
  reminder_time time,
  theme text not null default 'midnight'
    check (theme in ('midnight', 'daybreak', 'forest', 'ocean', 'sakura', 'neon-night', 'desert-sun')),
  filler_words text[] not null default array[
    'um', 'uh', 'er', 'ah', 'hmm',
    'like', 'you know', 'I mean', 'so',
    'basically', 'actually', 'literally',
    'kind of', 'sort of', 'well', 'right', 'okay'
  ],
  long_pause_ms integer not null default 1000
    check (long_pause_ms between 700 and 3000),
  streak_min_minutes integer not null default 5
    check (streak_min_minutes between 1 and 60),
  notification_prefs jsonb not null default '{
    "daily_reminder": true,
    "streak_at_risk": true,
    "camp_events": true,
    "goal_achieved": true,
    "level_up": true,
    "weekly_summary": true,
    "quiet_hours_start": null,
    "quiet_hours_end": null
  }'::jsonb,
  onboarded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 3. user_stats
-- ============================================================================
create table if not exists public.user_stats (
  user_id uuid primary key references auth.users (id) on delete cascade,
  points_balance integer not null default 0 check (points_balance >= 0),
  lifetime_points integer not null default 0 check (lifetime_points >= 0),
  level integer not null default 1 check (level >= 1),
  current_streak integer not null default 0 check (current_streak >= 0),
  longest_streak integer not null default 0 check (longest_streak >= 0),
  total_practice_days integer not null default 0 check (total_practice_days >= 0),
  last_practice_date date,
  streak_freezes integer not null default 0 check (streak_freezes >= 0),
  total_practice_seconds integer not null default 0 check (total_practice_seconds >= 0),
  total_sessions integer not null default 0 check (total_sessions >= 0),
  camps_completed integer not null default 0 check (camps_completed >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists user_stats_set_updated_at on public.user_stats;
create trigger user_stats_set_updated_at
  before update on public.user_stats
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 4. handle_new_user() trigger on auth.users
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  initial_name text;
  initial_avatar text;
begin
  initial_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    ''
  );
  initial_avatar := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'picture'), '')
  );

  insert into public.profiles (id, display_name, avatar_url)
  values (new.id, initial_name, initial_avatar)
  on conflict (id) do nothing;

  insert into public.user_stats (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- ============================================================================
-- 5. Row-Level Security (RLS)
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.user_stats enable row level security;

-- profiles: owner can read, insert, update, delete their own row
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own"
  on public.profiles
  for delete
  to authenticated
  using ((select auth.uid()) = id);

-- user_stats: owner can read their own row; mutations go through triggers,
-- security-definer functions, or the server-side service role.
drop policy if exists "user_stats_select_own" on public.user_stats;
create policy "user_stats_select_own"
  on public.user_stats
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- ============================================================================
-- 6. Explicit table grants & trigger function execute restrictions
-- ============================================================================
grant select, insert, update, delete on table public.profiles to authenticated;
grant all on table public.profiles to service_role;

grant select on table public.user_stats to authenticated;
grant all on table public.user_stats to service_role;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_updated_at() from public, anon, authenticated;
