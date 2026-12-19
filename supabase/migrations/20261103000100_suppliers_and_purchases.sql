-- Fase 1: proveedores y compras. Las órdenes no afectan inventario; solo la recepción lo hace.
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(trim(code)) and length(code) between 1 and 32),
  name text not null check (length(trim(name)) between 1 and 180),
  tax_id text,
  contact_name text,
  email text,
  phone text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  purchase_number text not null unique check (length(trim(purchase_number)) between 1 and 64),
  supplier_id uuid not null references public.suppliers (id) on delete restrict,
  warehouse_id uuid not null references public.warehouses (id) on delete restrict,
  status text not null default 'ORDERED' check (status in ('ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED')),
  supplier_reference text,
  notes text,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index purchases_warehouse_date_idx on public.purchases (warehouse_id, created_at desc);

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases (id) on delete restrict,
  product_id uuid not null references public.products (id) on delete restrict,
  ordered_quantity numeric(14,4) not null check (ordered_quantity > 0),
  received_quantity numeric(14,4) not null default 0 check (received_quantity >= 0 and received_quantity <= ordered_quantity),
  unit_cost numeric(14,4) not null check (unit_cost >= 0),
  created_at timestamptz not null default now(),
  unique (purchase_id, product_id),
  unique (id, purchase_id, product_id)
);

create table public.purchase_receipts (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases (id) on delete restrict,
  purchase_item_id uuid not null,
  product_id uuid not null,
  warehouse_id uuid not null,
  storage_location_id uuid not null,
  lot_id uuid references public.product_lots (id) on delete restrict,
  serial_id uuid references public.product_serials (id) on delete restrict,
  movement_id uuid not null unique references public.inventory_movements (id) on delete restrict,
  quantity numeric(14,4) not null check (quantity > 0),
  idempotency_key text not null,
  received_by uuid not null references public.profiles (id) on delete restrict,
  received_at timestamptz not null default now(),
  unique (received_by, idempotency_key),
  foreign key (purchase_item_id, purchase_id, product_id)
    references public.purchase_items (id, purchase_id, product_id) on delete restrict,
  foreign key (storage_location_id, warehouse_id)
    references public.storage_locations (id, warehouse_id) on delete restrict,
  foreign key (serial_id, product_id)
    references public.product_serials (id, product_id) on delete restrict,
  foreign key (lot_id, product_id)
    references public.product_lots (id, product_id) on delete restrict,
  check (lot_id is null or serial_id is null)
);
create index purchase_receipts_purchase_date_idx on public.purchase_receipts (purchase_id, received_at desc);

-- The product minimum is applied independently to each warehouse.
create view public.inventory_low_stock with (security_invoker = true) as
select
  p.id as product_id,
  p.sku,
  p.name as product_name,
  p.minimum_stock,
  w.id as warehouse_id,
  w.code as warehouse_code,
  w.name as warehouse_name,
  coalesce(sum(b.quantity), 0)::numeric(14,4) as available_quantity
from public.products p
cross join public.warehouses w
left join public.inventory_balances b
  on b.product_id = p.id and b.warehouse_id = w.id
where p.is_active and p.minimum_stock > 0 and w.is_active
group by p.id, p.sku, p.name, p.minimum_stock, w.id, w.code, w.name
having coalesce(sum(b.quantity), 0) < p.minimum_stock;
revoke all on public.inventory_low_stock from anon, authenticated;
grant select on public.inventory_low_stock to authenticated;

create trigger suppliers_audit after insert or update on public.suppliers
  for each row execute function public.audit_catalog_change();

insert into public.permissions (code, description) values
  ('suppliers.read', 'Consultar proveedores.'),
  ('suppliers.manage', 'Crear y mantener proveedores.'),
  ('purchases.read', 'Consultar órdenes y recepciones de compra.'),
  ('purchases.manage', 'Registrar órdenes de compra.'),
  ('purchases.receive', 'Recibir mercancía de órdenes en almacenes asignados.')
on conflict (code) do update set description = excluded.description;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r cross join public.permissions p
where r.code = 'system_admin'
  and p.code in ('suppliers.read', 'suppliers.manage', 'purchases.read', 'purchases.manage', 'purchases.receive')
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r cross join public.permissions p
where r.code = 'inventory_operator'
  and p.code in ('suppliers.read', 'purchases.read', 'purchases.receive')
on conflict do nothing;

alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.purchase_receipts enable row level security;

revoke all on public.suppliers, public.purchases, public.purchase_items, public.purchase_receipts from anon, authenticated;
grant select, insert, update on public.suppliers to authenticated;
grant select on public.purchases, public.purchase_items, public.purchase_receipts to authenticated;

create policy "Supplier readers can read suppliers" on public.suppliers
  for select to authenticated using ((select public.has_permission('suppliers.read')));
create policy "Supplier managers can maintain suppliers" on public.suppliers
  for all to authenticated using ((select public.has_permission('suppliers.manage')))
  with check ((select public.has_permission('suppliers.manage')));
create policy "Purchase readers can read assigned warehouse purchases" on public.purchases
  for select to authenticated using (
    (select public.has_permission('purchases.read')) and (select public.has_warehouse_access(warehouse_id))
  );
create policy "Purchase readers can read purchase items" on public.purchase_items
  for select to authenticated using (exists (
    select 1 from public.purchases p where p.id = purchase_id
  ));
create policy "Purchase readers can read purchase receipts" on public.purchase_receipts
  for select to authenticated using (exists (
    select 1 from public.purchases p where p.id = purchase_id
  ));

create function public.create_purchase(
  p_idempotency_key text,
  p_purchase_number text,
  p_supplier_id uuid,
  p_warehouse_id uuid,
  p_supplier_reference text,
  p_notes text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_purchase_id uuid;
  v_cached_response jsonb;
  v_item jsonb;
  v_product public.products%rowtype;
  v_product_id uuid;
  v_quantity numeric(14,4);
  v_unit_cost numeric(14,4);
  v_item_count integer := 0;
begin
  if v_actor_id is null or not public.has_permission('purchases.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if not public.has_warehouse_access(p_warehouse_id) then
    raise exception using errcode = '42501', message = 'WAREHOUSE_FORBIDDEN';
  end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) not between 1 and 128
     or p_purchase_number is null or length(trim(p_purchase_number)) not between 1 and 64
     or p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;
  if jsonb_array_length(p_items) not between 1 and 100 then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;
  insert into public.idempotency_records (user_id, operation, idempotency_key)
  values (v_actor_id, 'purchases.create', p_idempotency_key)
  on conflict do nothing;
  select response into v_cached_response from public.idempotency_records
  where user_id = v_actor_id and operation = 'purchases.create'
    and idempotency_key = p_idempotency_key for update;
  if v_cached_response is not null then return v_cached_response; end if;
  if not exists (select 1 from public.suppliers s where s.id = p_supplier_id and s.is_active) then
    raise exception using errcode = 'P0002', message = 'SUPPLIER_NOT_FOUND';
  end if;

  insert into public.purchases (
    purchase_number, supplier_id, warehouse_id, supplier_reference, notes, created_by
  ) values (
    upper(trim(p_purchase_number)), p_supplier_id, p_warehouse_id,
    nullif(trim(p_supplier_reference), ''), nullif(trim(p_notes), ''), v_actor_id
  ) returning id into v_purchase_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if not (v_item ? 'productId' and v_item ? 'quantity' and v_item ? 'unitCost') then
      raise exception using errcode = '22023', message = 'PURCHASE_ITEM_INVALID';
    end if;
    if exists (
      select 1 from jsonb_array_elements(p_items) as entries(value)
      where entries.value ->> 'productId' = v_item ->> 'productId'
      group by entries.value ->> 'productId' having count(*) > 1
    ) then
      raise exception using errcode = '22023', message = 'DUPLICATE_PURCHASE_PRODUCT';
    end if;
    begin
      v_quantity := (v_item ->> 'quantity')::numeric;
      v_unit_cost := (v_item ->> 'unitCost')::numeric;
    exception when invalid_text_representation then
      raise exception using errcode = '22023', message = 'PURCHASE_ITEM_INVALID';
    end;
    if v_quantity is null or v_unit_cost is null or v_quantity <= 0 or v_unit_cost < 0
       or v_quantity > 9999999999.9999 or v_unit_cost > 9999999999.9999 then
      raise exception using errcode = '22023', message = 'PURCHASE_ITEM_INVALID';
    end if;
    begin
      v_product_id := (v_item ->> 'productId')::uuid;
    exception when invalid_text_representation then
      raise exception using errcode = '22023', message = 'PURCHASE_ITEM_INVALID';
    end;
    select * into v_product from public.products p where p.id = v_product_id and p.is_active for share;
    if not found then raise exception using errcode = 'P0002', message = 'PRODUCT_NOT_FOUND'; end if;
    if v_product.tracking_mode = 'SERIAL' and v_quantity <> trunc(v_quantity) then
      raise exception using errcode = '22023', message = 'SERIAL_QUANTITY_MUST_BE_INTEGER';
    end if;
    insert into public.purchase_items (purchase_id, product_id, ordered_quantity, unit_cost)
    values (v_purchase_id, v_product.id, v_quantity, v_unit_cost);
    v_item_count := v_item_count + 1;
  end loop;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (v_actor_id, 'purchase.created', 'purchase', v_purchase_id,
    jsonb_build_object('purchaseNumber', upper(trim(p_purchase_number)), 'itemCount', v_item_count));
  v_cached_response := jsonb_build_object('id', v_purchase_id, 'purchaseNumber', upper(trim(p_purchase_number)), 'status', 'ORDERED');
  update public.idempotency_records set response = v_cached_response
  where user_id = v_actor_id and operation = 'purchases.create' and idempotency_key = p_idempotency_key;
  return v_cached_response;
end;
$$;
revoke all on function public.create_purchase(text, text, uuid, uuid, text, text, jsonb) from public, anon;
grant execute on function public.create_purchase(text, text, uuid, uuid, text, text, jsonb) to authenticated;

create function public.receive_purchase_item(
  p_idempotency_key text,
  p_purchase_id uuid,
  p_purchase_item_id uuid,
  p_storage_location_id uuid,
  p_quantity numeric,
  p_reason text,
  p_lot_code text default null,
  p_serial_number text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_purchase public.purchases%rowtype;
  v_item public.purchase_items%rowtype;
  v_product public.products%rowtype;
  v_receipt_id uuid;
  v_movement_id uuid;
  v_balance_id uuid;
  v_balance_quantity numeric(14,4);
  v_lot_id uuid;
  v_serial_id uuid;
  v_result jsonb;
begin
  if v_actor_id is null or not public.has_permission('purchases.receive') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) not between 1 and 128
     or p_quantity is null or p_quantity::text in ('NaN', 'Infinity', '-Infinity') or p_quantity <= 0
     or p_reason is null or length(trim(p_reason)) not between 1 and 500 then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;
  insert into public.idempotency_records (user_id, operation, idempotency_key)
  values (v_actor_id, 'purchases.receive_item', p_idempotency_key)
  on conflict do nothing;
  select response into v_result from public.idempotency_records
  where user_id = v_actor_id and operation = 'purchases.receive_item'
    and idempotency_key = p_idempotency_key for update;
  if v_result is not null then return v_result; end if;

  select * into v_purchase from public.purchases p where p.id = p_purchase_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'PURCHASE_NOT_FOUND'; end if;
  if not public.has_warehouse_access(v_purchase.warehouse_id) then
    raise exception using errcode = '42501', message = 'WAREHOUSE_FORBIDDEN';
  end if;
  if v_purchase.status in ('RECEIVED', 'CANCELLED') then
    raise exception using errcode = '22023', message = 'PURCHASE_NOT_RECEIVABLE';
  end if;
  select * into v_item from public.purchase_items pi
  where pi.id = p_purchase_item_id and pi.purchase_id = p_purchase_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'PURCHASE_ITEM_NOT_FOUND'; end if;
  if v_item.received_quantity + p_quantity > v_item.ordered_quantity then
    raise exception using errcode = '22023', message = 'RECEIPT_EXCEEDS_ORDERED_QUANTITY';
  end if;
  select * into v_product from public.products p where p.id = v_item.product_id for share;
  if v_product.tracking_mode = 'QUANTITY' and (p_lot_code is not null or p_serial_number is not null) then
    raise exception using errcode = '22023', message = 'TRACKING_DIMENSION_NOT_ALLOWED';
  elsif v_product.tracking_mode = 'LOT' then
    if nullif(trim(p_lot_code), '') is null or p_serial_number is not null then
      raise exception using errcode = '22023', message = 'LOT_CODE_REQUIRED';
    end if;
    insert into public.product_lots (product_id, lot_code)
    values (v_item.product_id, upper(trim(p_lot_code)))
    on conflict (product_id, lot_code) do update set lot_code = excluded.lot_code
    returning id into v_lot_id;
  elsif v_product.tracking_mode = 'SERIAL' then
    if nullif(trim(p_serial_number), '') is null or p_lot_code is not null or p_quantity <> 1 then
      raise exception using errcode = '22023', message = 'SERIAL_NUMBER_AND_UNIT_QUANTITY_REQUIRED';
    end if;
    insert into public.product_serials (product_id, serial_number, warehouse_id, storage_location_id)
    values (v_item.product_id, upper(trim(p_serial_number)), v_purchase.warehouse_id, p_storage_location_id)
    returning id into v_serial_id;
  end if;
  if not exists (
    select 1 from public.storage_locations sl
    where sl.id = p_storage_location_id and sl.warehouse_id = v_purchase.warehouse_id and sl.is_active
  ) then raise exception using errcode = '22023', message = 'LOCATION_NOT_AVAILABLE'; end if;

  if v_product.tracking_mode = 'QUANTITY' then
    insert into public.inventory_balances (product_id, warehouse_id, storage_location_id, quantity)
    values (v_item.product_id, v_purchase.warehouse_id, p_storage_location_id, p_quantity)
    on conflict (product_id, warehouse_id, storage_location_id) where lot_id is null and serial_id is null
    do update set quantity = public.inventory_balances.quantity + excluded.quantity, updated_at = now()
    returning id, quantity into v_balance_id, v_balance_quantity;
  elsif v_product.tracking_mode = 'LOT' then
    insert into public.inventory_balances (product_id, warehouse_id, storage_location_id, lot_id, quantity)
    values (v_item.product_id, v_purchase.warehouse_id, p_storage_location_id, v_lot_id, p_quantity)
    on conflict (product_id, warehouse_id, storage_location_id, lot_id) where lot_id is not null
    do update set quantity = public.inventory_balances.quantity + excluded.quantity, updated_at = now()
    returning id, quantity into v_balance_id, v_balance_quantity;
  else
    insert into public.inventory_balances (product_id, warehouse_id, storage_location_id, serial_id, quantity)
    values (v_item.product_id, v_purchase.warehouse_id, p_storage_location_id, v_serial_id, 1)
    returning id, quantity into v_balance_id, v_balance_quantity;
  end if;

  insert into public.inventory_movements (
    product_id, warehouse_id, storage_location_id, lot_id, serial_id, movement_type,
    quantity, source_document, reason, idempotency_key, created_by
  ) values (
    v_item.product_id, v_purchase.warehouse_id, p_storage_location_id, v_lot_id, v_serial_id,
    'RECEIPT', p_quantity, v_purchase.purchase_number, trim(p_reason), p_idempotency_key, v_actor_id
  ) returning id into v_movement_id;
  insert into public.purchase_receipts (
    purchase_id, purchase_item_id, product_id, warehouse_id, storage_location_id,
    lot_id, serial_id, movement_id, quantity, idempotency_key, received_by
  ) values (
    p_purchase_id, p_purchase_item_id, v_item.product_id, v_purchase.warehouse_id, p_storage_location_id,
    v_lot_id, v_serial_id, v_movement_id, p_quantity, p_idempotency_key, v_actor_id
  ) returning id into v_receipt_id;

  update public.purchase_items set received_quantity = received_quantity + p_quantity where id = p_purchase_item_id;
  update public.purchases p set status = case
    when not exists (select 1 from public.purchase_items pi where pi.purchase_id = p_purchase_id and pi.received_quantity < pi.ordered_quantity)
      then 'RECEIVED'
    else 'PARTIALLY_RECEIVED'
  end, updated_at = now() where p.id = p_purchase_id;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (v_actor_id, 'purchase.received', 'purchase_receipt', v_receipt_id,
    jsonb_build_object('purchaseId', p_purchase_id, 'purchaseItemId', p_purchase_item_id,
      'movementId', v_movement_id, 'quantity', p_quantity::text));
  v_result := jsonb_build_object('receiptId', v_receipt_id, 'movementId', v_movement_id,
    'balanceId', v_balance_id, 'quantityReceived', p_quantity::text,
    'balanceQuantity', v_balance_quantity::text, 'purchaseStatus',
    case when not exists (select 1 from public.purchase_items pi where pi.purchase_id = p_purchase_id and pi.received_quantity < pi.ordered_quantity)
      then 'RECEIVED' else 'PARTIALLY_RECEIVED' end);
  update public.idempotency_records set response = v_result
  where user_id = v_actor_id and operation = 'purchases.receive_item' and idempotency_key = p_idempotency_key;
  return v_result;
end;
$$;
revoke all on function public.receive_purchase_item(text, uuid, uuid, uuid, numeric, text, text, text) from public, anon;
grant execute on function public.receive_purchase_item(text, uuid, uuid, uuid, numeric, text, text, text) to authenticated;
