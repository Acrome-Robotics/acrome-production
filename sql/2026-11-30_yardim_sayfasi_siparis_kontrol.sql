-- Applied to the Acrome ERP database (Supabase project acrome-production-planning), not to the support project.
-- Read-only order check for the customer help page (project acrome-customer-support).
-- Returns only the order number and its product codes for a won, non-deleted order; nothing about the customer or amounts.
-- Callers must pass the shared token kept in support_link.config (not reachable through the API).
-- The same token is stored in the support project's settings table as erp_token (with erp_url, erp_key).
create schema if not exists support_link;
revoke all on schema support_link from public, anon, authenticated;

create table if not exists support_link.config (
  id    int primary key default 1 check (id = 1),
  token text not null
);
insert into support_link.config (id, token)
values (1, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (id) do nothing;

create or replace function public.support_check_order(p_key text, p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
  k text := regexp_replace(upper(coalesce(p_key, '')), '[^A-Z0-9]', '', 'g');
begin
  if p_token is null or length(k) < 3
     or p_token is distinct from (select c.token from support_link.config c where c.id = 1) then
    return null;
  end if;
  select jsonb_build_object(
           'order_no', d.order_no,
           'products', coalesce((select jsonb_agg(di.product_code order by di.qty desc)
                                 from public.deal_items di where di.deal_id = d.id), '[]'::jsonb))
    into v
    from public.deals d
   where d.deleted_at is null
     and d.stage = 'won'
     and d.order_no is not null
     and regexp_replace(upper(d.order_no), '[^A-Z0-9]', '', 'g') = k
   limit 1;
  return v;
end;
$$;

revoke execute on function public.support_check_order(text, text) from public, authenticated;
grant execute on function public.support_check_order(text, text) to anon;

-- To disconnect: drop function public.support_check_order(text, text); drop schema support_link cascade;
