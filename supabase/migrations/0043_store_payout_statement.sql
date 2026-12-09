-- Payout statement for a store: every payout sent to it and every amount taken back
-- (transfer reversal after a refund) in a date range, oldest first. Owners and finance
-- members only, the same people who can read vendor_settlements.

create or replace function public.store_payout_statement(p_org uuid, p_from date, p_to date)
returns table (
  happened_at timestamptz,
  kind text,                -- 'payout' | 'taken_back'
  order_number text,
  gross_cents bigint,       -- payouts only: what the customer paid for the store's items
  commission_cents bigint,  -- payouts only
  amount_cents bigint,      -- payout: + net sent; taken_back: - amount reversed
  stripe_reference text,
  is_sandbox boolean
)
language sql stable security definer set search_path = public as $$
  select * from (
    select s.created_at, 'payout'::text, o.order_number, s.gross_cents, s.commission_cents, s.net_payout_cents,
           s.stripe_transfer_id, s.is_sandbox
    from vendor_settlements s
    join vendor_orders vo on vo.id = s.vendor_order_id
    join orders o on o.id = vo.order_id
    where s.organization_id = p_org
    union all
    select tr.created_at, 'taken_back'::text, o.order_number, null::bigint, null::bigint, -tr.amount_cents::bigint,
           tr.stripe_reversal_id, tr.is_sandbox
    from transfer_reversals tr
    join vendor_orders vo on vo.id = tr.vendor_order_id
    join orders o on o.id = vo.order_id
    where vo.organization_id = p_org
  ) x (happened_at, kind, order_number, gross_cents, commission_cents, amount_cents, stripe_reference, is_sandbox)
  where app.is_org_member(p_org, '{owner,finance}')
    and x.happened_at >= p_from::timestamp at time zone 'America/Moncton'
    and x.happened_at < (p_to + 1)::timestamp at time zone 'America/Moncton'
  order by x.happened_at, x.kind;
$$;

revoke execute on function public.store_payout_statement(uuid, date, date) from public, anon;
grant execute on function public.store_payout_statement(uuid, date, date) to authenticated;
