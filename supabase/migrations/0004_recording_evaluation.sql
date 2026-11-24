-- SpeakCamp Phase 4 — Practice Sessions, Recordings, Metric Results & Private Storage
-- Safe to run in Supabase SQL Editor or via `supabase db push`.

-- ============================================================================
-- 1. practice_sessions
-- ============================================================================
create table if not exists public.practice_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  camp_id uuid references public.camps (id) on delete set null,
  exercise_type text not null
    check (exercise_type in ('shadowing', 'repeat_talk', 'free_talk', 'read_aloud')),
  category_id uuid,
  topic text not null default ''
    check (char_length(topic) <= 300),
  video_id uuid,
  ai_clip_id uuid,
  pattern numeric[],
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_seconds integer not null default 0
    check (duration_seconds >= 0),
  local_date date not null,
  comfort_score smallint
    check (comfort_score is null or comfort_score between 1 and 5),
  difficulty smallint
    check (difficulty is null or difficulty between 1 and 5),
  notes text not null default ''
    check (char_length(notes) <= 2000),
  status text not null default 'in_progress'
    check (status in ('in_progress', 'uploading', 'transcribing', 'analyzing', 'processing', 'done', 'failed')),
  points_awarded integer not null default 0
    check (points_awarded >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists practice_sessions_user_local_date_idx
  on public.practice_sessions (user_id, local_date desc);

create index if not exists practice_sessions_user_camp_date_idx
  on public.practice_sessions (user_id, camp_id, local_date desc)
  where camp_id is not null;

create index if not exists practice_sessions_camp_id_idx
  on public.practice_sessions (camp_id)
  where camp_id is not null;

create index if not exists practice_sessions_user_created_idx
  on public.practice_sessions (user_id, created_at desc);

drop trigger if exists practice_sessions_set_updated_at on public.practice_sessions;
create trigger practice_sessions_set_updated_at
  before update on public.practice_sessions
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 2. recordings
-- ============================================================================
create table if not exists public.recordings (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.practice_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  round_index integer not null default 0
    check (round_index >= 0),
  target_seconds integer
    check (target_seconds is null or target_seconds > 0),
  audio_path text not null
    check (char_length(trim(audio_path)) > 0),
  duration_seconds numeric(10, 2) not null default 0
    check (duration_seconds >= 0),
  mime_type text not null
    check (char_length(trim(mime_type)) > 0),
  transcript text,
  words jsonb,
  pauses jsonb not null default '[]'::jsonb,
  analysis jsonb,
  status text not null default 'uploaded'
    check (status in ('uploading', 'uploaded', 'transcribing', 'analyzing', 'processing', 'done', 'failed')),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists recordings_session_round_idx
  on public.recordings (session_id, round_index);

create index if not exists recordings_user_created_idx
  on public.recordings (user_id, created_at desc);

drop trigger if exists recordings_set_updated_at on public.recordings;
create trigger recordings_set_updated_at
  before update on public.recordings
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 3. metric_results (long format for generic charting & goal tracking)
-- ============================================================================
create table if not exists public.metric_results (
  id uuid primary key default gen_random_uuid(),
  recording_id uuid references public.recordings (id) on delete cascade,
  session_id uuid not null references public.practice_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  camp_id uuid references public.camps (id) on delete set null,
  metric_key text not null
    check (char_length(trim(metric_key)) between 1 and 64),
  value numeric not null,
  local_date date not null,
  exercise_type text not null
    check (exercise_type in ('shadowing', 'repeat_talk', 'free_talk', 'read_aloud')),
  created_at timestamptz not null default now()
);

create index if not exists metric_results_user_metric_date_idx
  on public.metric_results (user_id, metric_key, local_date);

create index if not exists metric_results_session_idx
  on public.metric_results (session_id);

create index if not exists metric_results_recording_idx
  on public.metric_results (recording_id)
  where recording_id is not null;

create index if not exists metric_results_camp_id_idx
  on public.metric_results (camp_id)
  where camp_id is not null;

-- ============================================================================
-- 4. Row-Level Security (RLS)
-- ============================================================================
alter table public.practice_sessions enable row level security;
alter table public.recordings enable row level security;
alter table public.metric_results enable row level security;

-- practice_sessions
drop policy if exists "practice_sessions_select_own" on public.practice_sessions;
create policy "practice_sessions_select_own"
  on public.practice_sessions
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "practice_sessions_insert_own" on public.practice_sessions;
create policy "practice_sessions_insert_own"
  on public.practice_sessions
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      camp_id is null
      or exists (
        select 1
        from public.camps c
        where c.id = camp_id
          and c.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "practice_sessions_update_own" on public.practice_sessions;
create policy "practice_sessions_update_own"
  on public.practice_sessions
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      camp_id is null
      or exists (
        select 1
        from public.camps c
        where c.id = camp_id
          and c.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "practice_sessions_delete_own" on public.practice_sessions;
create policy "practice_sessions_delete_own"
  on public.practice_sessions
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- recordings
drop policy if exists "recordings_select_own" on public.recordings;
create policy "recordings_select_own"
  on public.recordings
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "recordings_insert_own" on public.recordings;
create policy "recordings_insert_own"
  on public.recordings
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.practice_sessions ps
      where ps.id = session_id
        and ps.user_id = (select auth.uid())
    )
  );

drop policy if exists "recordings_update_own" on public.recordings;
create policy "recordings_update_own"
  on public.recordings
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.practice_sessions ps
      where ps.id = session_id
        and ps.user_id = (select auth.uid())
    )
  );

drop policy if exists "recordings_delete_own" on public.recordings;
create policy "recordings_delete_own"
  on public.recordings
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- metric_results
drop policy if exists "metric_results_select_own" on public.metric_results;
create policy "metric_results_select_own"
  on public.metric_results
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "metric_results_insert_own" on public.metric_results;
create policy "metric_results_insert_own"
  on public.metric_results
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.practice_sessions ps
      where ps.id = session_id
        and ps.user_id = (select auth.uid())
    )
  );

drop policy if exists "metric_results_update_own" on public.metric_results;
create policy "metric_results_update_own"
  on public.metric_results
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.practice_sessions ps
      where ps.id = session_id
        and ps.user_id = (select auth.uid())
    )
  );

drop policy if exists "metric_results_delete_own" on public.metric_results;
create policy "metric_results_delete_own"
  on public.metric_results
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ============================================================================
-- 5. Explicit table grants
-- ============================================================================
grant select, insert, update, delete on table public.practice_sessions to authenticated;
grant all on table public.practice_sessions to service_role;

grant select, insert, update, delete on table public.recordings to authenticated;
grant all on table public.recordings to service_role;

grant select, insert, update, delete on table public.metric_results to authenticated;
grant all on table public.metric_results to service_role;

-- ============================================================================
-- 6. Private Storage Bucket `recordings` + owner-scoped RLS policies
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'recordings',
  'recordings',
  false,
  26214400,
  array[
    'audio/webm',
    'audio/mp4',
    'audio/mpeg',
    'audio/ogg',
    'audio/wav',
    'audio/x-m4a'
  ]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "recordings_storage_select_own" on storage.objects;
create policy "recordings_storage_select_own"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'recordings'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "recordings_storage_insert_own" on storage.objects;
create policy "recordings_storage_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'recordings'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "recordings_storage_update_own" on storage.objects;
create policy "recordings_storage_update_own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'recordings'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'recordings'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "recordings_storage_delete_own" on storage.objects;
create policy "recordings_storage_delete_own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'recordings'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
