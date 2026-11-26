-- SpeakCamp Phase 8 — Points Ledger, Shop Catalog, User Inventory & Gamification RPCs
-- Safe to run in Supabase SQL Editor or via `supabase db push`.

-- ============================================================================
-- 1. points_ledger (immutable audit log of every point earn & spend)
-- ============================================================================
create table if not exists public.points_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  amount integer not null check (amount <> 0),
  reason text not null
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
        'purchase',
        'double_points_bonus',
        'adjustment'
      )
    ),
  ref_id uuid,
  idempotency_key text,
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists points_ledger_user_created_idx
  on public.points_ledger (user_id, created_at desc);

create index if not exists points_ledger_user_reason_created_idx
  on public.points_ledger (user_id, reason, created_at desc);

create unique index if not exists points_ledger_user_idempotency_uidx
  on public.points_ledger (user_id, idempotency_key)
  where idempotency_key is not null;

-- ============================================================================
-- 2. shop_items (global read-only catalog of skins, power-ups, AI credits, cosmetics)
-- ============================================================================
create table if not exists public.shop_items (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (char_length(trim(slug)) between 2 and 64),
  name text not null
    check (char_length(trim(name)) between 1 and 80),
  description text not null default ''
    check (char_length(description) <= 300),
  kind text not null
    check (kind in ('theme', 'powerup', 'ai_credit', 'cosmetic')),
  price integer not null default 0
    check (price >= 0),
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object'),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists shop_items_kind_sort_idx
  on public.shop_items (kind, sort_order asc)
  where active = true;

drop trigger if exists shop_items_set_updated_at on public.shop_items;
create trigger shop_items_set_updated_at
  before update on public.shop_items
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 3. user_inventory (owned items, consumable quantities, equipped flags, expirations)
-- ============================================================================
create table if not exists public.user_inventory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  item_id uuid not null references public.shop_items (id) on delete cascade,
  quantity integer not null default 1 check (quantity >= 0),
  equipped boolean not null default false,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, item_id)
);

create index if not exists user_inventory_user_equipped_idx
  on public.user_inventory (user_id, equipped);

create index if not exists user_inventory_item_id_idx
  on public.user_inventory (item_id);

drop trigger if exists user_inventory_set_updated_at on public.user_inventory;
create trigger user_inventory_set_updated_at
  before update on public.user_inventory
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 4. Row-Level Security (RLS) & Explicit Grants
-- ============================================================================
alter table public.points_ledger enable row level security;
alter table public.shop_items enable row level security;
alter table public.user_inventory enable row level security;

-- points_ledger: owner can read their own ledger; mutations happen via service_role RPCs
drop policy if exists "points_ledger_select_own" on public.points_ledger;
create policy "points_ledger_select_own"
  on public.points_ledger
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- shop_items: global catalog readable by authenticated users
drop policy if exists "shop_items_select_active" on public.shop_items;
create policy "shop_items_select_active"
  on public.shop_items
  for select
  to authenticated
  using (active = true);

-- user_inventory: owner can read their own inventory; mutations happen via service_role RPCs
drop policy if exists "user_inventory_select_own" on public.user_inventory;
create policy "user_inventory_select_own"
  on public.user_inventory
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

grant select on table public.points_ledger to authenticated;
grant all on table public.points_ledger to service_role;

grant select on table public.shop_items to authenticated;
grant all on table public.shop_items to service_role;

grant select on table public.user_inventory to authenticated;
grant all on table public.user_inventory to service_role;

-- ============================================================================
-- 5. Seed Shop Catalog (idempotent upsert by slug)
-- ============================================================================
insert into public.shop_items (slug, name, description, kind, price, payload, sort_order, active)
values
  -- Themes / Skins
  (
    'theme-midnight',
    'Midnight Campfire',
    'Default dark campfire palette with calm navy surfaces and warm ember glow.',
    'theme',
    0,
    '{"themeKey":"midnight","mode":"dark","isFree":true}'::jsonb,
    10,
    true
  ),
  (
    'theme-daybreak',
    'Daybreak',
    'Crisp sunlit paper surfaces with warm terracotta-ember accents.',
    'theme',
    0,
    '{"themeKey":"daybreak","mode":"light","isFree":true}'::jsonb,
    20,
    true
  ),
  (
    'theme-desert-sun',
    'Desert Sun',
    'Warm canyon sandstone light theme with sunbaked terracotta actions and oasis teal progress.',
    'theme',
    1100,
    '{"themeKey":"desert-sun","mode":"light"}'::jsonb,
    30,
    true
  ),
  (
    'theme-forest',
    'Forest Canopy',
    'Deep evergreen surfaces with fresh moss-emerald highlights and golden campfire sparks.',
    'theme',
    1400,
    '{"themeKey":"forest","mode":"dark"}'::jsonb,
    40,
    true
  ),
  (
    'theme-ocean',
    'Ocean Depths',
    'Midnight abyssal navy paired with luminous turquoise accents and coastal sky trails.',
    'theme',
    1750,
    '{"themeKey":"ocean","mode":"dark"}'::jsonb,
    50,
    true
  ),
  (
    'theme-sakura',
    'Sakura Blossom',
    'Soft cherry-blossom alabaster light skin with vibrant rose actions and spring sage progress.',
    'theme',
    2100,
    '{"themeKey":"sakura","mode":"light"}'::jsonb,
    60,
    true
  ),
  (
    'theme-neon-night',
    'Neon Night',
    'Obsidian pitch-dark studio with electric cyan highlights and vivid magenta energy.',
    'theme',
    2600,
    '{"themeKey":"neon-night","mode":"dark"}'::jsonb,
    70,
    true
  ),

  -- Power-ups
  (
    'streak-freeze',
    'Streak Freeze',
    'Automatically protects your speaking streak if you miss a practice day. Hold up to 5 at once.',
    'powerup',
    400,
    '{"powerupType":"streak_freeze","maxStack":5}'::jsonb,
    110,
    true
  ),
  (
    'double-points-24h',
    'Double Points (24h)',
    'Earn 2x points on every session, practice minute, goal hit, personal best, and milestone for 24 hours.',
    'powerup',
    650,
    '{"powerupType":"double_points","durationHours":24}'::jsonb,
    120,
    true
  ),

  -- AI Credits
  (
    'deep-feedback-report',
    'Deep Feedback Report',
    'Unlocks 1 detailed AI coaching report credit for in-depth fluency, grammar, and cadence analysis.',
    'ai_credit',
    250,
    '{"creditKind":"deep_report","grantAmount":1}'::jsonb,
    210,
    true
  ),
  (
    'ai-topic-pack',
    'AI Topic Pack',
    'Grants 1 custom AI topic pack credit to generate tailored Repeat Talk prompts for any category.',
    'ai_credit',
    300,
    '{"creditKind":"topic_pack","grantAmount":1}'::jsonb,
    220,
    true
  ),
  (
    'ai-voice-credits-5',
    'AI Voice Credits (+5)',
    'Adds 5 extra AI 1-minute shadowing voice generations used automatically after your 3/day free quota.',
    'ai_credit',
    350,
    '{"creditKind":"tts","grantAmount":5}'::jsonb,
    230,
    true
  ),

  -- Cosmetics
  (
    'badge-campfire-keeper',
    'Campfire Keeper Badge',
    'Displays a glowing Flame emblem medal next to your name on your Profile card.',
    'cosmetic',
    500,
    '{"cosmeticSlot":"profile_badge","badgeStyle":"campfire-keeper","icon":"flame"}'::jsonb,
    310,
    true
  ),
  (
    'badge-fluency-spark',
    'Fluency Spark Badge',
    'Displays a Sparkles emblem medal next to your name on your Profile card.',
    'cosmetic',
    650,
    '{"cosmeticSlot":"profile_badge","badgeStyle":"fluency-spark","icon":"sparkles"}'::jsonb,
    320,
    true
  ),
  (
    'frame-ember-glow',
    'Ember Halo Frame',
    'A warm glowing ember ring around your avatar across the top bar and profile.',
    'cosmetic',
    800,
    '{"cosmeticSlot":"avatar_frame","frameStyle":"ember-glow"}'::jsonb,
    330,
    true
  ),
  (
    'frame-trail-crown',
    'Trailblazer Ring',
    'Crisp trail-green double halo frame celebrating consistent daily fluency.',
    'cosmetic',
    1000,
    '{"cosmeticSlot":"avatar_frame","frameStyle":"trail-crown"}'::jsonb,
    340,
    true
  ),
  (
    'celebration-fireflies',
    'Fireflies Confetti',
    'Upgrades your level-up celebrations with golden-trail campfire firefly bursts.',
    'cosmetic',
    1250,
    '{"cosmeticSlot":"celebration","celebrationStyle":"fireflies"}'::jsonb,
    350,
    true
  ),
  (
    'frame-summit-gold',
    'Summit Gold Frame',
    'Radiant golden-amber double border reserved for ambitious speaking campers.',
    'cosmetic',
    1800,
    '{"cosmeticSlot":"avatar_frame","frameStyle":"summit-gold"}'::jsonb,
    360,
    true
  )
on conflict (slug) do update
set
  name = excluded.name,
  description = excluded.description,
  kind = excluded.kind,
  price = excluded.price,
  payload = excluded.payload,
  sort_order = excluded.sort_order,
  active = excluded.active;

-- ============================================================================
-- 6. Level Curve Function (PRD §3.12: level L -> L+1 = 100 + 50 * (L - 1))
-- ============================================================================
create or replace function public.calculate_level_from_points(p_lifetime_points integer)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_remaining integer := greatest(0, coalesce(p_lifetime_points, 0));
  v_level integer := 1;
  v_needed integer;
begin
  loop
    v_needed := 100 + 50 * (v_level - 1);
    exit when v_remaining < v_needed;
    v_remaining := v_remaining - v_needed;
    v_level := v_level + 1;
  end loop;
  return v_level;
end;
$$;

-- ============================================================================
-- 7. award_points() — atomic ledger insert + balance/lifetime/level update
-- ============================================================================
create or replace function public.award_points(
  p_user_id uuid,
  p_amount integer,
  p_reason text,
  p_ref_id uuid default null,
  p_idempotency_key text default null,
  p_apply_double_points boolean default true
)
returns table (
  awarded_amount integer,
  new_balance integer,
  new_lifetime_points integer,
  previous_level integer,
  new_level integer,
  leveled_up boolean,
  double_points_applied boolean,
  duplicate_skipped boolean
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_stats public.user_stats%rowtype;
  v_existing_id uuid;
  v_has_double boolean := false;
  v_final_amount integer := p_amount;
  v_next_balance integer;
  v_next_lifetime integer;
  v_next_level integer;
  v_meta jsonb := '{}'::jsonb;
begin
  -- Ensure user_stats row exists and acquire row lock
  insert into public.user_stats (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  select *
  into v_stats
  from public.user_stats
  where user_id = p_user_id
  for update;

  if p_amount = 0 then
    return query select
      0,
      v_stats.points_balance,
      v_stats.lifetime_points,
      v_stats.level,
      v_stats.level,
      false,
      false,
      false;
    return;
  end if;

  -- Idempotency check (prevents double-awarding on retries or repeated autosaves)
  if p_idempotency_key is not null then
    select pl.id
    into v_existing_id
    from public.points_ledger pl
    where pl.user_id = p_user_id
      and pl.idempotency_key = p_idempotency_key
    limit 1;

    if v_existing_id is not null then
      return query select
        0,
        v_stats.points_balance,
        v_stats.lifetime_points,
        v_stats.level,
        v_stats.level,
        false,
        false,
        true;
      return;
    end if;
  end if;

  -- Apply 2x Double Points power-up on positive gameplay rewards if active
  if p_amount > 0
    and p_apply_double_points
    and p_reason not in ('purchase', 'adjustment', 'double_points_bonus')
  then
    select exists (
      select 1
      from public.user_inventory ui
      join public.shop_items si on si.id = ui.item_id
      where ui.user_id = p_user_id
        and si.slug = 'double-points-24h'
        and ui.expires_at is not null
        and ui.expires_at > now()
    )
    into v_has_double;

    if v_has_double then
      v_final_amount := p_amount * 2;
      v_meta := jsonb_build_object('base_amount', p_amount, 'multiplier', 2);
    end if;
  end if;

  v_next_balance := v_stats.points_balance + v_final_amount;
  if v_next_balance < 0 then
    raise exception 'INSUFFICIENT_POINTS';
  end if;

  v_next_lifetime := v_stats.lifetime_points + greatest(0, v_final_amount);
  v_next_level := public.calculate_level_from_points(v_next_lifetime);

  insert into public.points_ledger (user_id, amount, reason, ref_id, idempotency_key, metadata)
  values (p_user_id, v_final_amount, p_reason, p_ref_id, p_idempotency_key, v_meta);

  update public.user_stats
  set
    points_balance = v_next_balance,
    lifetime_points = v_next_lifetime,
    level = v_next_level
  where user_id = p_user_id;

  return query select
    v_final_amount,
    v_next_balance,
    v_next_lifetime,
    v_stats.level,
    v_next_level,
    (v_next_level > v_stats.level),
    v_has_double,
    false;
end;
$$;

-- ============================================================================
-- 8. refresh_streak() — tz-aware daily streak + auto Streak Freeze + milestones
-- ============================================================================
create or replace function public.refresh_streak(
  p_user_id uuid,
  p_local_date date
)
returns table (
  current_streak integer,
  longest_streak integer,
  total_practice_days integer,
  last_practice_date date,
  streak_freezes integer,
  streak_incremented boolean,
  freezes_consumed integer,
  milestone_reached integer,
  qualified_today boolean,
  today_minutes numeric
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_stats public.user_stats%rowtype;
  v_min_minutes integer := 5;
  v_today_seconds integer := 0;
  v_today_minutes numeric := 0;
  v_gap integer;
  v_new_streak integer;
  v_new_longest integer;
  v_new_total_days integer;
  v_new_freezes integer;
  v_freezes_used integer := 0;
  v_milestone integer := null;
  v_freeze_item_id uuid;
begin
  insert into public.user_stats (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  select *
  into v_stats
  from public.user_stats
  where user_id = p_user_id
  for update;

  select coalesce(p.streak_min_minutes, 5)
  into v_min_minutes
  from public.profiles p
  where p.id = p_user_id;

  v_min_minutes := greatest(1, coalesce(v_min_minutes, 5));

  select coalesce(sum(greatest(0, ps.duration_seconds)), 0)::integer
  into v_today_seconds
  from public.practice_sessions ps
  where ps.user_id = p_user_id
    and ps.local_date = p_local_date
    and ps.status = 'done';

  v_today_minutes := round((v_today_seconds::numeric / 60.0), 2);

  -- Not enough practice minutes yet today
  if v_today_seconds < (v_min_minutes * 60) then
    return query select
      v_stats.current_streak,
      v_stats.longest_streak,
      v_stats.total_practice_days,
      v_stats.last_practice_date,
      v_stats.streak_freezes,
      false,
      0,
      null::integer,
      false,
      v_today_minutes;
    return;
  end if;

  -- Already counted today (or older backdated session)
  if v_stats.last_practice_date is not null and v_stats.last_practice_date >= p_local_date then
    return query select
      v_stats.current_streak,
      v_stats.longest_streak,
      v_stats.total_practice_days,
      v_stats.last_practice_date,
      v_stats.streak_freezes,
      false,
      0,
      null::integer,
      true,
      v_today_minutes;
    return;
  end if;

  v_new_freezes := v_stats.streak_freezes;

  if v_stats.last_practice_date is null then
    v_new_streak := 1;
  else
    v_gap := (p_local_date - v_stats.last_practice_date);
    if v_gap = 1 then
      v_new_streak := greatest(0, v_stats.current_streak) + 1;
    elsif v_gap > 1 and v_stats.current_streak > 0 and v_stats.streak_freezes >= (v_gap - 1) then
      v_freezes_used := v_gap - 1;
      v_new_freezes := v_stats.streak_freezes - v_freezes_used;
      v_new_streak := v_stats.current_streak + 1;
    else
      v_new_streak := 1;
    end if;
  end if;

  v_new_longest := greatest(v_stats.longest_streak, v_new_streak);
  v_new_total_days := v_stats.total_practice_days + 1;

  update public.user_stats
  set
    current_streak = v_new_streak,
    longest_streak = v_new_longest,
    total_practice_days = v_new_total_days,
    last_practice_date = p_local_date,
    streak_freezes = v_new_freezes
  where user_id = p_user_id;

  -- Keep shop inventory streak-freeze count synced when auto-consumed
  if v_freezes_used > 0 then
    select si.id
    into v_freeze_item_id
    from public.shop_items si
    where si.slug = 'streak-freeze'
    limit 1;

    if v_freeze_item_id is not null then
      update public.user_inventory
      set quantity = greatest(0, quantity - v_freezes_used)
      where user_id = p_user_id
        and item_id = v_freeze_item_id;
    end if;
  end if;

  if v_new_streak in (3, 7, 14, 30, 50, 100, 365) then
    v_milestone := v_new_streak;
  end if;

  return query select
    v_new_streak,
    v_new_longest,
    v_new_total_days,
    p_local_date,
    v_new_freezes,
    true,
    v_freezes_used,
    v_milestone,
    true,
    v_today_minutes;
end;
$$;

-- ============================================================================
-- 9. purchase_shop_item() — atomic balance check, ledger spend & inventory grant
-- ============================================================================
create or replace function public.purchase_shop_item(
  p_user_id uuid,
  p_item_slug text
)
returns table (
  item_id uuid,
  slug text,
  kind text,
  price_paid integer,
  new_balance integer,
  new_quantity integer,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_stats public.user_stats%rowtype;
  v_item public.shop_items%rowtype;
  v_inv public.user_inventory%rowtype;
  v_has_inv boolean := false;
  v_grant integer := 1;
  v_max_stack integer := 5;
  v_duration_hours integer := 24;
  v_next_balance integer;
  v_next_qty integer;
  v_next_expires timestamptz := null;
begin
  insert into public.user_stats (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  select *
  into v_stats
  from public.user_stats
  where user_id = p_user_id
  for update;

  select *
  into v_item
  from public.shop_items
  where shop_items.slug = p_item_slug
    and active = true
  limit 1;

  if not found then
    raise exception 'ITEM_NOT_FOUND';
  end if;

  select *
  into v_inv
  from public.user_inventory
  where user_id = p_user_id
    and user_inventory.item_id = v_item.id
  for update;

  v_has_inv := found;

  if v_item.kind in ('theme', 'cosmetic') and v_has_inv and v_inv.quantity > 0 then
    raise exception 'ALREADY_OWNED';
  end if;

  if v_item.slug = 'streak-freeze' then
    v_max_stack := coalesce((v_item.payload ->> 'maxStack')::integer, 5);
    if v_stats.streak_freezes >= v_max_stack then
      raise exception 'MAX_STACK_REACHED';
    end if;
  end if;

  if v_stats.points_balance < v_item.price then
    raise exception 'INSUFFICIENT_POINTS';
  end if;

  v_next_balance := v_stats.points_balance - v_item.price;

  if v_item.price > 0 then
    insert into public.points_ledger (user_id, amount, reason, ref_id, metadata)
    values (
      p_user_id,
      -v_item.price,
      'purchase',
      v_item.id,
      jsonb_build_object('slug', v_item.slug, 'name', v_item.name, 'kind', v_item.kind)
    );
  end if;

  if v_item.slug = 'streak-freeze' then
    v_next_qty := coalesce(v_inv.quantity, 0) + 1;
    update public.user_stats
    set
      points_balance = v_next_balance,
      streak_freezes = streak_freezes + 1
    where user_id = p_user_id;
  elsif v_item.slug = 'double-points-24h' then
    v_duration_hours := coalesce((v_item.payload ->> 'durationHours')::integer, 24);
    v_next_qty := coalesce(v_inv.quantity, 0) + 1;
    v_next_expires := greatest(coalesce(v_inv.expires_at, now()), now()) + make_interval(hours => v_duration_hours);
    update public.user_stats
    set points_balance = v_next_balance
    where user_id = p_user_id;
  elsif v_item.kind = 'ai_credit' then
    v_grant := greatest(1, coalesce((v_item.payload ->> 'grantAmount')::integer, 1));
    v_next_qty := coalesce(v_inv.quantity, 0) + v_grant;
    update public.user_stats
    set points_balance = v_next_balance
    where user_id = p_user_id;
  else
    v_next_qty := 1;
    update public.user_stats
    set points_balance = v_next_balance
    where user_id = p_user_id;
  end if;

  insert into public.user_inventory (user_id, item_id, quantity, equipped, expires_at)
  values (p_user_id, v_item.id, v_next_qty, false, v_next_expires)
  on conflict on constraint user_inventory_user_id_item_id_key do update
  set
    quantity = excluded.quantity,
    expires_at = coalesce(excluded.expires_at, public.user_inventory.expires_at);

  return query select
    v_item.id,
    v_item.slug,
    v_item.kind,
    v_item.price,
    v_next_balance,
    v_next_qty,
    v_next_expires;
end;
$$;

-- ============================================================================
-- 10. consume_inventory_credit() — atomic consumable decrement (e.g. AI TTS credits)
-- ============================================================================
create or replace function public.consume_inventory_credit(
  p_user_id uuid,
  p_item_slug text,
  p_amount integer default 1
)
returns table (
  consumed boolean,
  remaining_quantity integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item_id uuid;
  v_inv public.user_inventory%rowtype;
  v_dec integer := greatest(1, coalesce(p_amount, 1));
begin
  select si.id
  into v_item_id
  from public.shop_items si
  where si.slug = p_item_slug
  limit 1;

  if v_item_id is null then
    return query select false, 0;
    return;
  end if;

  select *
  into v_inv
  from public.user_inventory ui
  where ui.user_id = p_user_id
    and ui.item_id = v_item_id
  for update;

  if not found or v_inv.quantity < v_dec then
    return query select false, coalesce(v_inv.quantity, 0);
    return;
  end if;

  update public.user_inventory
  set quantity = quantity - v_dec
  where id = v_inv.id;

  return query select true, (v_inv.quantity - v_dec);
end;
$$;

-- ============================================================================
-- 11. Lock down SECURITY DEFINER RPC execution to service_role only
-- ============================================================================
revoke execute on function public.award_points(uuid, integer, text, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.award_points(uuid, integer, text, uuid, text, boolean) to service_role;

revoke execute on function public.refresh_streak(uuid, date) from public, anon, authenticated;
grant execute on function public.refresh_streak(uuid, date) to service_role;

revoke execute on function public.purchase_shop_item(uuid, text) from public, anon, authenticated;
grant execute on function public.purchase_shop_item(uuid, text) to service_role;

revoke execute on function public.consume_inventory_credit(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.consume_inventory_credit(uuid, text, integer) to service_role;

grant execute on function public.calculate_level_from_points(integer) to authenticated, service_role;
