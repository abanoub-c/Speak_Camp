-- SpeakCamp — Fix ambiguous `item_id` column reference in `purchase_shop_item()`
-- In PL/pgSQL, `RETURNS TABLE (item_id uuid, ...)` declares OUT parameters that collide
-- with `ON CONFLICT (user_id, item_id)`. Use `#variable_conflict use_column` and target
-- the explicit unique constraint `user_inventory_user_id_item_id_key`.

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
  from public.user_stats us
  where us.user_id = p_user_id
  for update;

  select *
  into v_item
  from public.shop_items si
  where si.slug = p_item_slug
    and si.active = true
  limit 1;

  if not found then
    raise exception 'ITEM_NOT_FOUND';
  end if;

  select *
  into v_inv
  from public.user_inventory ui
  where ui.user_id = p_user_id
    and ui.item_id = v_item.id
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
    update public.user_stats us
    set
      points_balance = v_next_balance,
      streak_freezes = us.streak_freezes + 1
    where us.user_id = p_user_id;
  elsif v_item.slug = 'double-points-24h' then
    v_duration_hours := coalesce((v_item.payload ->> 'durationHours')::integer, 24);
    v_next_qty := coalesce(v_inv.quantity, 0) + 1;
    v_next_expires := greatest(coalesce(v_inv.expires_at, now()), now()) + make_interval(hours => v_duration_hours);
    update public.user_stats us
    set points_balance = v_next_balance
    where us.user_id = p_user_id;
  elsif v_item.kind = 'ai_credit' then
    v_grant := greatest(1, coalesce((v_item.payload ->> 'grantAmount')::integer, 1));
    v_next_qty := coalesce(v_inv.quantity, 0) + v_grant;
    update public.user_stats us
    set points_balance = v_next_balance
    where us.user_id = p_user_id;
  else
    v_next_qty := 1;
    update public.user_stats us
    set points_balance = v_next_balance
    where us.user_id = p_user_id;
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

revoke execute on function public.purchase_shop_item(uuid, text) from public, anon, authenticated;
grant execute on function public.purchase_shop_item(uuid, text) to service_role;
