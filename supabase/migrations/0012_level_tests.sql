-- SpeakCamp — English Speaking Level Test (CEFR Verification & World Benchmarks)
-- Safe to run in Supabase SQL Editor or via `supabase db push`.

-- ============================================================================
-- 1. level_tests (one row per speaking proficiency test attempt)
-- ============================================================================
create table if not exists public.level_tests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  mode text not null default 'full'
    check (mode in ('full', 'quick')),
  form_id text not null
    check (char_length(trim(form_id)) between 1 and 40),
  status text not null default 'in_progress'
    check (status in ('in_progress', 'scoring', 'completed', 'abandoned', 'failed')),
  current_part_index integer not null default 0
    check (current_part_index >= 0),
  overall_score numeric(5, 2)
    check (overall_score is null or (overall_score >= 0 and overall_score <= 100)),
  cefr_level text
    check (cefr_level is null or cefr_level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  cefr_sub_level text
    check (cefr_sub_level is null or char_length(cefr_sub_level) <= 8),
  band_progress_pct smallint
    check (band_progress_pct is null or band_progress_pct between 0 and 100),
  points_to_next_level numeric(5, 2)
    check (points_to_next_level is null or points_to_next_level >= 0),
  next_cefr_level text
    check (next_cefr_level is null or next_cefr_level in ('A2', 'B1', 'B2', 'C1', 'C2')),
  skill_scores jsonb,
  metric_benchmarks jsonb,
  equivalents jsonb,
  coach_summary jsonb,
  applied_to_profile boolean not null default false,
  local_date date not null,
  duration_seconds integer not null default 0
    check (duration_seconds >= 0),
  points_awarded integer not null default 0
    check (points_awarded >= 0),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists level_tests_user_created_idx
  on public.level_tests (user_id, created_at desc);

create index if not exists level_tests_user_completed_idx
  on public.level_tests (user_id, completed_at desc)
  where status = 'completed';

create index if not exists level_tests_user_in_progress_idx
  on public.level_tests (user_id, updated_at desc)
  where status = 'in_progress';

drop trigger if exists level_tests_set_updated_at on public.level_tests;
create trigger level_tests_set_updated_at
  before update on public.level_tests
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 2. level_test_items (individual spoken tasks within a level test)
-- ============================================================================
create table if not exists public.level_test_items (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.level_tests (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  part_key text not null
    check (
      part_key in (
        'read_aloud',
        'listen_repeat',
        'quick_fire',
        'long_turn',
        'listen_summarize'
      )
    ),
  part_order integer not null
    check (part_order >= 0),
  item_index integer not null default 0
    check (item_index >= 0),
  target_cefr text not null
    check (target_cefr in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  prompt_payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(prompt_payload) = 'object'),
  audio_path text,
  duration_seconds numeric(10, 2) not null default 0
    check (duration_seconds >= 0),
  mime_type text,
  transcript text,
  words jsonb,
  pauses jsonb not null default '[]'::jsonb,
  metrics jsonb,
  analysis jsonb,
  item_score numeric(5, 2)
    check (item_score is null or (item_score >= 0 and item_score <= 100)),
  status text not null default 'pending'
    check (
      status in (
        'pending',
        'uploaded',
        'transcribing',
        'analyzing',
        'done',
        'failed',
        'skipped'
      )
    ),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (test_id, part_key, item_index)
);

create index if not exists level_test_items_test_order_idx
  on public.level_test_items (test_id, part_order asc, item_index asc);

create index if not exists level_test_items_user_updated_idx
  on public.level_test_items (user_id, updated_at desc);

drop trigger if exists level_test_items_set_updated_at on public.level_test_items;
create trigger level_test_items_set_updated_at
  before update on public.level_test_items
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 3. Non-destructive profile verified-level metadata
-- ============================================================================
alter table public.profiles
  add column if not exists verified_cefr_level text
    check (verified_cefr_level is null or verified_cefr_level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  add column if not exists verified_cefr_score numeric(5, 2)
    check (verified_cefr_score is null or (verified_cefr_score >= 0 and verified_cefr_score <= 100)),
  add column if not exists verified_cefr_at timestamptz;

-- ============================================================================
-- 4. Expand points_ledger.reason constraint to allow 'level_test_complete'
-- ============================================================================
do $$
declare
  v_constraint_name text;
begin
  select c.conname
  into v_constraint_name
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public'
    and t.relname = 'points_ledger'
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%session_complete%'
  limit 1;

  if v_constraint_name is not null then
    execute format('alter table public.points_ledger drop constraint %I', v_constraint_name);
  end if;

  alter table public.points_ledger
    add constraint points_ledger_reason_check
    check (
      reason in (
        'session_complete',
        'practice_minutes',
        'camp_tasks_done',
        'goal_hit',
        'personal_best',
        'streak_milestone',
        'camp_complete',
        'mistake_mastered',
        'level_test_complete',
        'purchase',
        'double_points_bonus',
        'adjustment'
      )
    );
exception
  when duplicate_object then
    null;
end
$$;

-- ============================================================================
-- 5. Row-Level Security (RLS)
-- ============================================================================
alter table public.level_tests enable row level security;
alter table public.level_test_items enable row level security;

-- level_tests
drop policy if exists "level_tests_select_own" on public.level_tests;
create policy "level_tests_select_own"
  on public.level_tests
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "level_tests_insert_own" on public.level_tests;
create policy "level_tests_insert_own"
  on public.level_tests
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "level_tests_update_own" on public.level_tests;
create policy "level_tests_update_own"
  on public.level_tests
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "level_tests_delete_own" on public.level_tests;
create policy "level_tests_delete_own"
  on public.level_tests
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- level_test_items
drop policy if exists "level_test_items_select_own" on public.level_test_items;
create policy "level_test_items_select_own"
  on public.level_test_items
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "level_test_items_insert_own" on public.level_test_items;
create policy "level_test_items_insert_own"
  on public.level_test_items
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.level_tests lt
      where lt.id = test_id
        and lt.user_id = (select auth.uid())
    )
  );

drop policy if exists "level_test_items_update_own" on public.level_test_items;
create policy "level_test_items_update_own"
  on public.level_test_items
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.level_tests lt
      where lt.id = test_id
        and lt.user_id = (select auth.uid())
    )
  );

drop policy if exists "level_test_items_delete_own" on public.level_test_items;
create policy "level_test_items_delete_own"
  on public.level_test_items
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ============================================================================
-- 6. Explicit grants
-- ============================================================================
grant select, insert, update, delete on table public.level_tests to authenticated;
grant all on table public.level_tests to service_role;

grant select, insert, update, delete on table public.level_test_items to authenticated;
grant all on table public.level_test_items to service_role;
