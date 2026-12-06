-- SpeakCamp Phase 12 — Daily Lessons, Spaced Reviews, Spoken Attempts & Focus Checks
-- Additive-only migration (no drops, no destructive deletes).
-- Safe to run in Supabase SQL Editor or via `supabase db push`.

-- ============================================================================
-- 1. Extend existing tables (mistake_occurrences, mistakes, points_ledger, practice_sessions, metric_results)
-- ============================================================================

-- 1a. Track distinct session_id on mistake_occurrences for the slip filter (>= 3 occurrences across >= 2 sessions)
alter table public.mistake_occurrences
  add column if not exists session_id uuid references public.practice_sessions (id) on delete set null;

update public.mistake_occurrences mo
set session_id = r.session_id
from public.recordings r
where mo.recording_id = r.id
  and mo.session_id is null;

create index if not exists mistake_occurrences_mistake_session_idx
  on public.mistake_occurrences (mistake_id, session_id)
  where session_id is not null;

create index if not exists mistake_occurrences_session_idx
  on public.mistake_occurrences (session_id)
  where session_id is not null;

-- 1b. Add impact weight (1=low, 2=medium, 3=high), soft-archive, and pin-next flag on mistakes
alter table public.mistakes
  add column if not exists impact smallint not null default 2
    check (impact between 1 and 3),
  add column if not exists archived_at timestamptz,
  add column if not exists pinned_next boolean not null default false;

create index if not exists mistakes_user_active_idx
  on public.mistakes (user_id, last_seen_at desc)
  where archived_at is null;

create index if not exists mistakes_user_pinned_idx
  on public.mistakes (user_id)
  where pinned_next = true and archived_at is null;

-- 1c. Expand points_ledger.reason to include 'lesson_complete' and 'lesson_learned'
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
        'lesson_complete',
        'lesson_learned',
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

-- 1d. Expand practice_sessions.exercise_type and metric_results.exercise_type to allow 'lesson'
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
    and t.relname = 'practice_sessions'
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%shadowing%'
  limit 1;

  if v_constraint_name is not null then
    execute format('alter table public.practice_sessions drop constraint %I', v_constraint_name);
  end if;

  alter table public.practice_sessions
    add constraint practice_sessions_exercise_type_check
    check (exercise_type in ('shadowing', 'repeat_talk', 'free_talk', 'read_aloud', 'lesson'));
exception
  when duplicate_object then
    null;
end
$$;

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
    and t.relname = 'metric_results'
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%shadowing%'
  limit 1;

  if v_constraint_name is not null then
    execute format('alter table public.metric_results drop constraint %I', v_constraint_name);
  end if;

  alter table public.metric_results
    add constraint metric_results_exercise_type_check
    check (exercise_type in ('shadowing', 'repeat_talk', 'free_talk', 'read_aloud', 'lesson'));
exception
  when duplicate_object then
    null;
end
$$;

-- ============================================================================
-- 2. lessons (one focused daily lesson per user per local day)
-- ============================================================================
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  local_date date not null,
  source text not null
    check (source in ('fix', 'growth')),
  mistake_id uuid references public.mistakes (id) on delete set null,
  growth_key text
    check (growth_key is null or char_length(trim(growth_key)) between 2 and 120),
  target_key text not null
    check (char_length(trim(target_key)) between 2 and 120),
  kind text not null
    check (kind in ('grammar_rule', 'chunk', 'pronunciation', 'fluency')),
  title text not null
    check (char_length(trim(title)) between 1 and 160),
  content jsonb not null default '{}'::jsonb
    check (jsonb_typeof(content) = 'object'),
  provider text not null default 'fallback'
    check (char_length(provider) <= 80),
  status text not null default 'ready'
    check (status in ('ready', 'in_progress', 'completed', 'skipped')),
  carried_from_date date,
  started_at timestamptz,
  completed_at timestamptz,
  duration_seconds integer not null default 0
    check (duration_seconds >= 0),
  score smallint
    check (score is null or score between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, local_date)
);

create index if not exists lessons_user_date_desc_idx
  on public.lessons (user_id, local_date desc);

create index if not exists lessons_user_target_idx
  on public.lessons (user_id, target_key, local_date desc);

create index if not exists lessons_mistake_id_idx
  on public.lessons (mistake_id)
  where mistake_id is not null;

drop trigger if exists lessons_set_updated_at on public.lessons;
create trigger lessons_set_updated_at
  before update on public.lessons
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 3. lesson_reviews (spaced repetition queue & free-speech graduation tracker)
-- ============================================================================
create table if not exists public.lesson_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade unique,
  mistake_id uuid references public.mistakes (id) on delete set null,
  target_key text not null
    check (char_length(trim(target_key)) between 2 and 120),
  title text not null
    check (char_length(trim(title)) between 1 and 160),
  kind text not null
    check (kind in ('grammar_rule', 'chunk', 'pronunciation', 'fluency')),
  step smallint not null default 0
    check (step between 0 and 5),
  due_date date not null,
  last_reviewed_at timestamptz,
  lapses integer not null default 0
    check (lapses >= 0),
  status text not null default 'learning'
    check (status in ('learning', 'learned', 'relapsed')),
  good_use_dates date[] not null default '{}'::date[],
  relapse_count integer not null default 0
    check (relapse_count >= 0),
  learned_at timestamptz,
  before_recording_id uuid references public.recordings (id) on delete set null,
  after_recording_id uuid references public.recordings (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists lesson_reviews_user_due_idx
  on public.lesson_reviews (user_id, due_date asc)
  where status in ('learning', 'relapsed');

create index if not exists lesson_reviews_user_status_idx
  on public.lesson_reviews (user_id, status, updated_at desc);

create index if not exists lesson_reviews_user_target_idx
  on public.lesson_reviews (user_id, target_key);

create index if not exists lesson_reviews_mistake_id_idx
  on public.lesson_reviews (mistake_id)
  where mistake_id is not null;

create index if not exists lesson_reviews_before_rec_idx
  on public.lesson_reviews (before_recording_id)
  where before_recording_id is not null;

create index if not exists lesson_reviews_after_rec_idx
  on public.lesson_reviews (after_recording_id)
  where after_recording_id is not null;

drop trigger if exists lesson_reviews_set_updated_at on public.lesson_reviews;
create trigger lesson_reviews_set_updated_at
  before update on public.lesson_reviews
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 4. lesson_attempts (spoken tries inside a daily lesson)
-- ============================================================================
create table if not exists public.lesson_attempts (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  review_id uuid references public.lesson_reviews (id) on delete set null,
  step text not null
    check (step in ('try', 'practice', 'review', 'use')),
  item_id text not null
    check (char_length(trim(item_id)) between 1 and 80),
  item_prompt text not null default ''
    check (char_length(item_prompt) <= 1500),
  audio_path text,
  transcript text not null default ''
    check (char_length(transcript) <= 4000),
  passed boolean not null default false,
  score smallint
    check (score is null or score between 0 and 100),
  feedback text not null default ''
    check (char_length(feedback) <= 2000),
  improved_sentence text not null default ''
    check (char_length(improved_sentence) <= 1000),
  created_at timestamptz not null default now()
);

create index if not exists lesson_attempts_lesson_created_idx
  on public.lesson_attempts (lesson_id, created_at desc);

create index if not exists lesson_attempts_user_created_idx
  on public.lesson_attempts (user_id, created_at desc);

create index if not exists lesson_attempts_review_id_idx
  on public.lesson_attempts (review_id)
  where review_id is not null;

-- ============================================================================
-- 5. lesson_focus_checks (today's focus measured inside normal practice sessions)
-- ============================================================================
create table if not exists public.lesson_focus_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  recording_id uuid not null references public.recordings (id) on delete cascade,
  session_id uuid not null references public.practice_sessions (id) on delete cascade,
  target_key text not null
    check (char_length(trim(target_key)) between 2 and 120),
  local_date date not null,
  correct_uses integer not null default 0
    check (correct_uses >= 0),
  errors integer not null default 0
    check (errors >= 0),
  examples jsonb not null default '[]'::jsonb
    check (jsonb_typeof(examples) = 'array'),
  created_at timestamptz not null default now(),
  unique (lesson_id, recording_id)
);

create index if not exists lesson_focus_checks_session_idx
  on public.lesson_focus_checks (session_id);

create index if not exists lesson_focus_checks_recording_idx
  on public.lesson_focus_checks (recording_id);

create index if not exists lesson_focus_checks_user_date_idx
  on public.lesson_focus_checks (user_id, local_date desc);

-- ============================================================================
-- 6. Row-Level Security (RLS)
-- ============================================================================
alter table public.lessons enable row level security;
alter table public.lesson_reviews enable row level security;
alter table public.lesson_attempts enable row level security;
alter table public.lesson_focus_checks enable row level security;

-- lessons
drop policy if exists "lessons_select_own" on public.lessons;
create policy "lessons_select_own"
  on public.lessons
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "lessons_insert_own" on public.lessons;
create policy "lessons_insert_own"
  on public.lessons
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      mistake_id is null
      or exists (
        select 1
        from public.mistakes m
        where m.id = mistake_id
          and m.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "lessons_update_own" on public.lessons;
create policy "lessons_update_own"
  on public.lessons
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      mistake_id is null
      or exists (
        select 1
        from public.mistakes m
        where m.id = mistake_id
          and m.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "lessons_delete_own" on public.lessons;
create policy "lessons_delete_own"
  on public.lessons
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- lesson_reviews
drop policy if exists "lesson_reviews_select_own" on public.lesson_reviews;
create policy "lesson_reviews_select_own"
  on public.lesson_reviews
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "lesson_reviews_insert_own" on public.lesson_reviews;
create policy "lesson_reviews_insert_own"
  on public.lesson_reviews
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.lessons l
      where l.id = lesson_id
        and l.user_id = (select auth.uid())
    )
  );

drop policy if exists "lesson_reviews_update_own" on public.lesson_reviews;
create policy "lesson_reviews_update_own"
  on public.lesson_reviews
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.lessons l
      where l.id = lesson_id
        and l.user_id = (select auth.uid())
    )
  );

drop policy if exists "lesson_reviews_delete_own" on public.lesson_reviews;
create policy "lesson_reviews_delete_own"
  on public.lesson_reviews
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- lesson_attempts
drop policy if exists "lesson_attempts_select_own" on public.lesson_attempts;
create policy "lesson_attempts_select_own"
  on public.lesson_attempts
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "lesson_attempts_insert_own" on public.lesson_attempts;
create policy "lesson_attempts_insert_own"
  on public.lesson_attempts
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.lessons l
      where l.id = lesson_id
        and l.user_id = (select auth.uid())
    )
  );

drop policy if exists "lesson_attempts_update_own" on public.lesson_attempts;
create policy "lesson_attempts_update_own"
  on public.lesson_attempts
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.lessons l
      where l.id = lesson_id
        and l.user_id = (select auth.uid())
    )
  );

drop policy if exists "lesson_attempts_delete_own" on public.lesson_attempts;
create policy "lesson_attempts_delete_own"
  on public.lesson_attempts
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- lesson_focus_checks
drop policy if exists "lesson_focus_checks_select_own" on public.lesson_focus_checks;
create policy "lesson_focus_checks_select_own"
  on public.lesson_focus_checks
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "lesson_focus_checks_insert_own" on public.lesson_focus_checks;
create policy "lesson_focus_checks_insert_own"
  on public.lesson_focus_checks
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.lessons l
      where l.id = lesson_id
        and l.user_id = (select auth.uid())
    )
    and exists (
      select 1
      from public.recordings r
      where r.id = recording_id
        and r.user_id = (select auth.uid())
    )
  );

drop policy if exists "lesson_focus_checks_update_own" on public.lesson_focus_checks;
create policy "lesson_focus_checks_update_own"
  on public.lesson_focus_checks
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.lessons l
      where l.id = lesson_id
        and l.user_id = (select auth.uid())
    )
    and exists (
      select 1
      from public.recordings r
      where r.id = recording_id
        and r.user_id = (select auth.uid())
    )
  );

drop policy if exists "lesson_focus_checks_delete_own" on public.lesson_focus_checks;
create policy "lesson_focus_checks_delete_own"
  on public.lesson_focus_checks
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ============================================================================
-- 7. Explicit table grants
-- ============================================================================
grant select, insert, update, delete on table public.lessons to authenticated;
grant all on table public.lessons to service_role;

grant select, insert, update, delete on table public.lesson_reviews to authenticated;
grant all on table public.lesson_reviews to service_role;

grant select, insert, update, delete on table public.lesson_attempts to authenticated;
grant all on table public.lesson_attempts to service_role;

grant select, insert, update, delete on table public.lesson_focus_checks to authenticated;
grant all on table public.lesson_focus_checks to service_role;
