-- Existing standalone sales keep their original IDs and values. A single
-- multi-row insert into sales retains the existing per-product FK, RLS, and
-- any per-line stock triggers. Line 1 owns the order's delivery.
begin;
set local lock_timeout = '3s';

alter table public.sales
  add column order_group_id uuid,
  add column order_line_number integer,
  add constraint sales_order_line_shape check (
    (order_group_id is null and order_line_number is null)
    or (order_group_id is not null and order_line_number is not null and order_line_number > 0)
  ),
  add constraint sales_order_single_delivery check (
    order_line_number is null or order_line_number = 1 or (
      has_delivery is not true
      and delivery_company is null
      and delivery_status is null
      and delivery_updated_at is null
      and coalesce(delivery_charge, 0) = 0
      and coalesce(delivery_cost, 0) = 0
    )
  );

create unique index sales_order_line_key
  on public.sales (order_group_id, order_line_number)
  where order_group_id is not null;

notify pgrst, 'reload schema';
commit;
