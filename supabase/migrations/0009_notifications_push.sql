-- SpeakCamp Phase 10 — Notifications & Web Push Subscriptions
-- Safe to run in Supabase SQL Editor or via `supabase db push`.

-- ============================================================================
-- 1. notifications (in-app notification center + audit trail for push events)
-- ============================================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null
    check (
      type in (
        'daily_reminder',
        'streak_at_risk',
        'camp_starts_tomorrow',
        'camp_ends_soon',
        'camp_completed',
        'goal_achieved',
        'level_up',
        'personal_best',
        'streak_milestone',
        'weekly_summary',
        'test'
      )
    ),
  title text not null
    check (char_length(trim(title)) between 1 and 160),
  body text not null default ''
    check (char_length(body) <= 600),
  link text not null default '/today'
    check (char_length(link) <= 300),
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  dedupe_key text
    check (dedupe_key is null or char_length(trim(dedupe_key)) between 1 and 200),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- Inbox timeline query
create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

-- Partial index for fast bell unread badge count & unread filter
create index if not exists notifications_user_unread_idx
  on public.notifications (user_id, created_at desc)
  where read_at is null;

-- Partial unique index for idempotent cron & event delivery
create unique index if not exists notifications_user_dedupe_uidx
  on public.notifications (user_id, dedupe_key)
  where dedupe_key is not null;

-- ============================================================================
-- 2. push_subscriptions (Web Push VAPID browser subscriptions per user/device)
-- ============================================================================
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null
    check (char_length(trim(endpoint)) between 10 and 2048),
  p256dh text not null
    check (char_length(trim(p256dh)) between 10 and 512),
  auth text not null
    check (char_length(trim(auth)) between 10 and 256),
  user_agent text not null default ''
    check (char_length(user_agent) <= 400),
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);

drop trigger if exists push_subscriptions_set_updated_at on public.push_subscriptions;
create trigger push_subscriptions_set_updated_at
  before update on public.push_subscriptions
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 3. Row-Level Security (RLS)
-- ============================================================================
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;

-- notifications
drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own"
  on public.notifications
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "notifications_insert_own" on public.notifications;
create policy "notifications_insert_own"
  on public.notifications
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own"
  on public.notifications
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "notifications_delete_own" on public.notifications;
create policy "notifications_delete_own"
  on public.notifications
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- push_subscriptions
drop policy if exists "push_subscriptions_select_own" on public.push_subscriptions;
create policy "push_subscriptions_select_own"
  on public.push_subscriptions
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "push_subscriptions_insert_own" on public.push_subscriptions;
create policy "push_subscriptions_insert_own"
  on public.push_subscriptions
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "push_subscriptions_update_own" on public.push_subscriptions;
create policy "push_subscriptions_update_own"
  on public.push_subscriptions
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "push_subscriptions_delete_own" on public.push_subscriptions;
create policy "push_subscriptions_delete_own"
  on public.push_subscriptions
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ============================================================================
-- 4. Explicit table grants
-- ============================================================================
grant select, insert, update, delete on table public.notifications to authenticated;
grant all on table public.notifications to service_role;

grant select, insert, update, delete on table public.push_subscriptions to authenticated;
grant all on table public.push_subscriptions to service_role;

-- ============================================================================
-- 5. Optional Supabase pg_cron schedule reference (run in SQL Editor after deploy)
-- ============================================================================
-- Requires pg_cron and pg_net extensions enabled in your Supabase project:
--
-- select cron.schedule(
--   'speakcamp-hourly-reminders',
--   '0 * * * *',
--   $$
--   select net.http_post(
--     url := 'https://YOUR_APP_DOMAIN/api/cron/reminders',
--     headers := jsonb_build_object(
--       'Authorization', 'Bearer YOUR_CRON_SECRET',
--       'Content-Type', 'application/json'
--     ),
--     body := '{}'::jsonb
--   );
--   $$
-- );
--
-- select cron.schedule(
--   'speakcamp-hourly-rollover',
--   '5 * * * *',
--   $$
--   select net.http_post(
--     url := 'https://YOUR_APP_DOMAIN/api/cron/daily-rollover',
--     headers := jsonb_build_object(
--       'Authorization', 'Bearer YOUR_CRON_SECRET',
--       'Content-Type', 'application/json'
--     ),
--     body := '{}'::jsonb
--   );
--   $$
-- );
