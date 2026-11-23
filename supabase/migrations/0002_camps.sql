-- SpeakCamp Phase 2 — Camps, Camp Exercises, Camp Goals & Row-Level Security
-- Safe to run in Supabase SQL Editor or via `supabase db push`.

-- ============================================================================
-- 1. camps
-- ============================================================================
create table if not exists public.camps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null
    check (char_length(trim(name)) between 1 and 80),
  emoji text not null default '⛺'
    check (char_length(emoji) between 1 and 16),
  color text not null default 'ember'
    check (color in ('ember', 'trail', 'sky', 'violet', 'amber', 'rose', 'cyan')),
  description text not null default ''
    check (char_length(description) <= 300),
  start_date date not null,
  end_date date not null,
  num_days integer not null
    check (num_days between 1 and 365),
  practice_weekdays smallint[] not null default array[0, 1, 2, 3, 4, 5, 6]::smallint[]
    check (
      cardinality(practice_weekdays) between 1 and 7
      and practice_weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]
    ),
  reminder_time time,
  status text not null default 'active'
    check (status in ('draft', 'scheduled', 'active', 'paused', 'completed', 'abandoned')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint camps_date_range_check check (end_date >= start_date)
);

create index if not exists camps_user_id_status_idx
  on public.camps (user_id, status);

create index if not exists camps_user_id_start_date_idx
  on public.camps (user_id, start_date desc);

drop trigger if exists camps_set_updated_at on public.camps;
create trigger camps_set_updated_at
  before update on public.camps
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 2. camp_exercises
-- ============================================================================
create table if not exists public.camp_exercises (
  id uuid primary key default gen_random_uuid(),
  camp_id uuid not null references public.camps (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  exercise_type text not null
    check (exercise_type in ('shadowing', 'repeat_talk')),
  settings jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0
    check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint camp_exercises_camp_type_unique unique (camp_id, exercise_type)
);

create index if not exists camp_exercises_camp_id_idx
  on public.camp_exercises (camp_id);

create index if not exists camp_exercises_user_id_idx
  on public.camp_exercises (user_id);

drop trigger if exists camp_exercises_set_updated_at on public.camp_exercises;
create trigger camp_exercises_set_updated_at
  before update on public.camp_exercises
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 3. camp_goals (tracked metrics; nullable target = track without numeric goal)
-- ============================================================================
create table if not exists public.camp_goals (
  id uuid primary key default gen_random_uuid(),
  camp_id uuid not null references public.camps (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  metric_key text not null
    check (char_length(trim(metric_key)) between 1 and 64),
  target numeric,
  direction text not null
    check (direction in ('gte', 'lte')),
  achieved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint camp_goals_camp_metric_unique unique (camp_id, metric_key)
);

create index if not exists camp_goals_camp_id_idx
  on public.camp_goals (camp_id);

create index if not exists camp_goals_user_id_idx
  on public.camp_goals (user_id);

drop trigger if exists camp_goals_set_updated_at on public.camp_goals;
create trigger camp_goals_set_updated_at
  before update on public.camp_goals
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 4. Row-Level Security (RLS)
-- ============================================================================
alter table public.camps enable row level security;
alter table public.camp_exercises enable row level security;
alter table public.camp_goals enable row level security;

-- camps
drop policy if exists "camps_select_own" on public.camps;
create policy "camps_select_own"
  on public.camps
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "camps_insert_own" on public.camps;
create policy "camps_insert_own"
  on public.camps
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "camps_update_own" on public.camps;
create policy "camps_update_own"
  on public.camps
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "camps_delete_own" on public.camps;
create policy "camps_delete_own"
  on public.camps
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- camp_exercises
drop policy if exists "camp_exercises_select_own" on public.camp_exercises;
create policy "camp_exercises_select_own"
  on public.camp_exercises
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "camp_exercises_insert_own" on public.camp_exercises;
create policy "camp_exercises_insert_own"
  on public.camp_exercises
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.camps c
      where c.id = camp_id
        and c.user_id = (select auth.uid())
    )
  );

drop policy if exists "camp_exercises_update_own" on public.camp_exercises;
create policy "camp_exercises_update_own"
  on public.camp_exercises
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.camps c
      where c.id = camp_id
        and c.user_id = (select auth.uid())
    )
  );

drop policy if exists "camp_exercises_delete_own" on public.camp_exercises;
create policy "camp_exercises_delete_own"
  on public.camp_exercises
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- camp_goals
drop policy if exists "camp_goals_select_own" on public.camp_goals;
create policy "camp_goals_select_own"
  on public.camp_goals
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "camp_goals_insert_own" on public.camp_goals;
create policy "camp_goals_insert_own"
  on public.camp_goals
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.camps c
      where c.id = camp_id
        and c.user_id = (select auth.uid())
    )
  );

drop policy if exists "camp_goals_update_own" on public.camp_goals;
create policy "camp_goals_update_own"
  on public.camp_goals
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.camps c
      where c.id = camp_id
        and c.user_id = (select auth.uid())
    )
  );

drop policy if exists "camp_goals_delete_own" on public.camp_goals;
create policy "camp_goals_delete_own"
  on public.camp_goals
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ============================================================================
-- 5. Explicit table grants
-- ============================================================================
grant select, insert, update, delete on table public.camps to authenticated;
grant all on table public.camps to service_role;

grant select, insert, update, delete on table public.camp_exercises to authenticated;
grant all on table public.camp_exercises to service_role;

grant select, insert, update, delete on table public.camp_goals to authenticated;
grant all on table public.camp_goals to service_role;
