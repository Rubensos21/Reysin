-- Fase 1: catálogo, almacenes y libro de movimientos. Sin saldos ni productos de muestra.
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(trim(code)) and length(code) between 2 and 32),
  name text not null check (length(trim(name)) between 1 and 120),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(trim(code)) and length(code) between 2 and 32),
  name text not null check (length(trim(name)) between 1 and 120),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.units (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = lower(trim(code)) and length(code) between 1 and 16),
  name text not null check (length(trim(name)) between 1 and 64),
  decimal_places smallint not null default 0 check (decimal_places between 0 and 4),
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique check (sku = upper(trim(sku)) and length(sku) between 1 and 64),
  name text not null check (length(trim(name)) between 1 and 180),
  description text,
  category_id uuid not null references public.categories (id) on delete restrict,
  brand_id uuid references public.brands (id) on delete restrict,
  unit_id uuid not null references public.units (id) on delete restrict,
  product_type text not null check (product_type in ('SALEABLE', 'MATERIAL', 'REBUILT')),
  tracking_mode text not null check (tracking_mode in ('QUANTITY', 'SERIAL', 'LOT')),
  sale_price numeric(14,2) not null default 0 check (sale_price >= 0),
  minimum_stock numeric(14,4) not null default 0 check (minimum_stock >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(trim(code)) and length(code) between 1 and 32),
  name text not null check (length(trim(name)) between 1 and 120),
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.storage_locations (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouses (id) on delete restrict,
  code text not null check (code = upper(trim(code)) and length(code) between 1 and 32),
  name text not null check (length(trim(name)) between 1 and 120),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (warehouse_id, code),
  unique (id, warehouse_id)
);

create table public.user_warehouse_access (
  user_id uuid not null references public.profiles (id) on delete cascade,
  warehouse_id uuid not null references public.warehouses (id) on delete cascade,
  granted_at timestamptz not null default now(),
  granted_by uuid references public.profiles (id) on delete set null,
  primary key (user_id, warehouse_id)
);

create table public.product_serials (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  serial_number text not null check (length(trim(serial_number)) between 1 and 120),
  warehouse_id uuid not null,
  storage_location_id uuid not null,
  status text not null default 'AVAILABLE' check (status in ('AVAILABLE', 'RESERVED', 'SOLD', 'DAMAGED', 'RETIRED')),
  created_at timestamptz not null default now(),
  unique (product_id, serial_number),
  unique (id, product_id),
  foreign key (storage_location_id, warehouse_id) references public.storage_locations (id, warehouse_id) on delete restrict
);

create table public.product_lots (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  lot_code text not null check (length(trim(lot_code)) between 1 and 120),
  received_at timestamptz not null default now(),
  expires_on date,
  created_at timestamptz not null default now(),
  unique (product_id, lot_code),
  unique (id, product_id)
);

create table public.inventory_balances (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  warehouse_id uuid not null references public.warehouses (id) on delete restrict,
  storage_location_id uuid not null,
  lot_id uuid references public.product_lots (id) on delete restrict,
  serial_id uuid references public.product_serials (id) on delete restrict,
  quantity numeric(14,4) not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now(),
  check (lot_id is null or serial_id is null),
  foreign key (storage_location_id, warehouse_id) references public.storage_locations (id, warehouse_id) on delete restrict,
  foreign key (serial_id, product_id) references public.product_serials (id, product_id) on delete restrict,
  foreign key (lot_id, product_id) references public.product_lots (id, product_id) on delete restrict
);

create unique index inventory_balances_quantity_key
  on public.inventory_balances (product_id, warehouse_id, storage_location_id)
  where lot_id is null and serial_id is null;
create unique index inventory_balances_lot_key
  on public.inventory_balances (product_id, warehouse_id, storage_location_id, lot_id)
  where lot_id is not null;
create unique index inventory_balances_serial_key
  on public.inventory_balances (serial_id)
  where serial_id is not null;
create index inventory_balances_product_warehouse_idx
  on public.inventory_balances (product_id, warehouse_id);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  warehouse_id uuid not null references public.warehouses (id) on delete restrict,
  storage_location_id uuid not null,
  lot_id uuid references public.product_lots (id) on delete restrict,
  serial_id uuid references public.product_serials (id) on delete restrict,
  movement_type text not null check (movement_type in ('RECEIPT', 'ISSUE', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'REVERSAL')),
  quantity numeric(14,4) not null check (quantity > 0),
  source_document text not null check (length(trim(source_document)) between 1 and 120),
  reason text not null check (length(trim(reason)) between 1 and 500),
  idempotency_key text,
  occurred_at timestamptz not null default now(),
  created_by uuid not null references public.profiles (id) on delete restrict,
  check (lot_id is null or serial_id is null),
  foreign key (storage_location_id, warehouse_id) references public.storage_locations (id, warehouse_id) on delete restrict,
  foreign key (serial_id, product_id) references public.product_serials (id, product_id) on delete restrict,
  foreign key (lot_id, product_id) references public.product_lots (id, product_id) on delete restrict
);
create index inventory_movements_product_date_idx on public.inventory_movements (product_id, occurred_at desc, id desc);
create index inventory_movements_warehouse_date_idx on public.inventory_movements (warehouse_id, occurred_at desc, id desc);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

-- SECURITY DEFINER is limited to this trigger so catalog changes can be audited
-- without granting application users direct INSERT access to the immutable log.
create function public.audit_catalog_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(new);
  v_entity_id uuid := (to_jsonb(new) ->> 'id')::uuid;
begin
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(),
    lower(tg_table_name) || case when tg_op = 'INSERT' then '.created' else '.updated' end,
    tg_table_name,
    v_entity_id,
    jsonb_strip_nulls(jsonb_build_object(
      'code', v_row ->> 'code',
      'sku', v_row ->> 'sku',
      'name', v_row ->> 'name',
      'productType', v_row ->> 'product_type',
      'trackingMode', v_row ->> 'tracking_mode',
      'isActive', v_row ->> 'is_active'
    ))
  );
  return new;
end;
$$;
revoke all on function public.audit_catalog_change() from public, anon, authenticated;

create trigger categories_audit after insert or update on public.categories
  for each row execute function public.audit_catalog_change();
create trigger brands_audit after insert or update on public.brands
  for each row execute function public.audit_catalog_change();
create trigger units_audit after insert or update on public.units
  for each row execute function public.audit_catalog_change();
create trigger products_audit after insert or update on public.products
  for each row execute function public.audit_catalog_change();

create table public.idempotency_records (
  user_id uuid not null references public.profiles (id) on delete cascade,
  operation text not null,
  idempotency_key text not null,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, operation, idempotency_key)
);

insert into public.permissions (code, description) values
  ('catalog.read', 'Consultar categorías, marcas, unidades y productos.'),
  ('catalog.manage', 'Crear y mantener el catálogo de productos.'),
  ('inventory.read', 'Consultar existencias y movimientos de almacenes asignados.'),
  ('inventory.receive', 'Registrar entradas de inventario en almacenes asignados.'),
  ('inventory.manage', 'Administrar existencias, ubicaciones y ajustes aprobados.'),
  ('warehouse.manage', 'Crear almacenes y asignar usuarios a almacenes.'),
  ('users.manage', 'Invitar usuarios y administrar sus roles.'),
  ('audit.read', 'Consultar auditoría operativa.')
on conflict (code) do update set description = excluded.description;

insert into public.roles (code, name) values
  ('system_admin', 'Administrador del sistema'),
  ('inventory_operator', 'Operación de inventario')
on conflict (code) do update set name = excluded.name;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r cross join public.permissions p
where r.code = 'system_admin'
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.code = 'inventory_operator'
  and p.code in ('catalog.read', 'inventory.read', 'inventory.receive')
on conflict do nothing;

create function public.has_permission(p_permission_code text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions p on p.id = rp.permission_id
    where ur.user_id = (select auth.uid())
      and p.code = p_permission_code
  );
$$;
revoke all on function public.has_permission(text) from public, anon;
grant execute on function public.has_permission(text) to authenticated;

create function public.has_warehouse_access(p_warehouse_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.user_warehouse_access uwa
    where uwa.user_id = (select auth.uid())
      and uwa.warehouse_id = p_warehouse_id
  );
$$;
revoke all on function public.has_warehouse_access(uuid) from public, anon;
grant execute on function public.has_warehouse_access(uuid) to authenticated;

alter table public.categories enable row level security;
alter table public.brands enable row level security;
alter table public.units enable row level security;
alter table public.products enable row level security;
alter table public.warehouses enable row level security;
alter table public.storage_locations enable row level security;
alter table public.user_warehouse_access enable row level security;
alter table public.product_serials enable row level security;
alter table public.product_lots enable row level security;
alter table public.inventory_balances enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.audit_logs enable row level security;
alter table public.idempotency_records enable row level security;

revoke all on public.categories, public.brands, public.units, public.products,
  public.warehouses, public.storage_locations, public.user_warehouse_access,
  public.product_serials, public.product_lots, public.inventory_balances,
  public.inventory_movements, public.audit_logs, public.idempotency_records
from anon, authenticated;

grant select on public.categories, public.brands, public.units, public.products,
  public.warehouses, public.storage_locations, public.user_warehouse_access,
  public.product_serials, public.product_lots, public.inventory_balances,
  public.inventory_movements, public.audit_logs to authenticated;
grant insert, update on public.categories, public.brands, public.units, public.products to authenticated;
grant insert on public.warehouses, public.storage_locations, public.user_warehouse_access to authenticated;

create policy "Catalog readers can read categories" on public.categories
  for select to authenticated using ((select public.has_permission('catalog.read')));
create policy "Catalog managers can maintain categories" on public.categories
  for all to authenticated using ((select public.has_permission('catalog.manage')))
  with check ((select public.has_permission('catalog.manage')));

create policy "Catalog readers can read brands" on public.brands
  for select to authenticated using ((select public.has_permission('catalog.read')));
create policy "Catalog managers can maintain brands" on public.brands
  for all to authenticated using ((select public.has_permission('catalog.manage')))
  with check ((select public.has_permission('catalog.manage')));

create policy "Catalog readers can read units" on public.units
  for select to authenticated using ((select public.has_permission('catalog.read')));
create policy "Catalog managers can maintain units" on public.units
  for all to authenticated using ((select public.has_permission('catalog.manage')))
  with check ((select public.has_permission('catalog.manage')));

create policy "Catalog readers can read products" on public.products
  for select to authenticated using ((select public.has_permission('catalog.read')));
create policy "Catalog managers can maintain products" on public.products
  for all to authenticated using ((select public.has_permission('catalog.manage')))
  with check ((select public.has_permission('catalog.manage')));

create policy "Users can read their warehouse assignments" on public.user_warehouse_access
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Warehouse managers can assign warehouse access" on public.user_warehouse_access
  for insert to authenticated
  with check ((select public.has_permission('warehouse.manage')));
create policy "Warehouse managers can revoke warehouse access" on public.user_warehouse_access
  for delete to authenticated using ((select public.has_permission('warehouse.manage')));

create policy "Users can read assigned warehouses" on public.warehouses
  for select to authenticated using (
    (select public.has_permission('inventory.read')) and (select public.has_warehouse_access(id))
  );
create policy "Warehouse managers can create warehouses" on public.warehouses
  for insert to authenticated with check ((select public.has_permission('warehouse.manage')));

create policy "Users can read assigned storage locations" on public.storage_locations
  for select to authenticated using (
    (select public.has_permission('inventory.read')) and (select public.has_warehouse_access(warehouse_id))
  );
create policy "Warehouse managers can create storage locations" on public.storage_locations
  for insert to authenticated with check (
    (select public.has_permission('warehouse.manage')) and (select public.has_warehouse_access(warehouse_id))
  );

create policy "Inventory readers can read serial records in assigned warehouses" on public.product_serials
  for select to authenticated using (
    (select public.has_permission('inventory.read')) and (select public.has_warehouse_access(warehouse_id))
  );
create policy "Inventory readers can read product lots" on public.product_lots
  for select to authenticated using (
    (select public.has_permission('inventory.read')) and exists (
      select 1 from public.inventory_balances b
      where b.lot_id = id and (select public.has_warehouse_access(b.warehouse_id))
    )
  );

create policy "Inventory readers can read balances in assigned warehouses" on public.inventory_balances
  for select to authenticated using (
    (select public.has_permission('inventory.read')) and (select public.has_warehouse_access(warehouse_id))
  );
create policy "Inventory readers can read movements in assigned warehouses" on public.inventory_movements
  for select to authenticated using (
    (select public.has_permission('inventory.read')) and (select public.has_warehouse_access(warehouse_id))
  );
create policy "Audit readers can read audit log" on public.audit_logs
  for select to authenticated using ((select public.has_permission('audit.read')));

create function public.create_warehouse(
  p_code text,
  p_name text,
  p_location_code text,
  p_location_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_warehouse_id uuid;
  v_location_id uuid;
begin
  if auth.uid() is null or not public.has_permission('warehouse.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if length(trim(p_code)) not between 1 and 32
    or length(trim(p_name)) not between 1 and 120
    or length(trim(p_location_code)) not between 1 and 32
    or length(trim(p_location_name)) not between 1 and 120 then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;

  insert into public.warehouses (code, name)
  values (upper(trim(p_code)), trim(p_name))
  returning id into v_warehouse_id;

  insert into public.storage_locations (warehouse_id, code, name)
  values (v_warehouse_id, upper(trim(p_location_code)), trim(p_location_name))
  returning id into v_location_id;

  insert into public.user_warehouse_access (user_id, warehouse_id, granted_by)
  values (auth.uid(), v_warehouse_id, auth.uid());

  insert into public.audit_logs (actor_id, action, entity_type, entity_id)
  values (auth.uid(), 'warehouse.created', 'warehouse', v_warehouse_id);

  return jsonb_build_object('id', v_warehouse_id, 'locationId', v_location_id);
end;
$$;
revoke all on function public.create_warehouse(text, text, text, text) from public, anon;
grant execute on function public.create_warehouse(text, text, text, text) to authenticated;

create function public.receive_inventory_quantity(
  p_idempotency_key text,
  p_product_id uuid,
  p_warehouse_id uuid,
  p_storage_location_id uuid,
  p_quantity numeric,
  p_reason text,
  p_source_document text,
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
  v_product public.products%rowtype;
  v_movement_id uuid;
  v_balance_id uuid;
  v_balance_quantity numeric(14,4);
  v_lot_id uuid;
  v_serial_id uuid;
  v_response jsonb;
begin
  if v_actor_id is null or not public.has_permission('inventory.receive') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if length(trim(p_idempotency_key)) not between 1 and 128
    or p_quantity is null or p_quantity <= 0
    or length(trim(p_reason)) not between 1 and 500
    or length(trim(p_source_document)) not between 1 and 120 then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;
  if not public.has_warehouse_access(p_warehouse_id) then
    raise exception using errcode = '42501', message = 'WAREHOUSE_FORBIDDEN';
  end if;

  insert into public.idempotency_records (user_id, operation, idempotency_key)
  values (v_actor_id, 'inventory.receive_quantity', p_idempotency_key)
  on conflict do nothing;

  select response into v_response
  from public.idempotency_records
  where user_id = v_actor_id and operation = 'inventory.receive_quantity'
    and idempotency_key = p_idempotency_key
  for update;
  if v_response is not null then return v_response; end if;

  select * into v_product
  from public.products
  where id = p_product_id and is_active
  for share;
  if not found then raise exception using errcode = 'P0002', message = 'PRODUCT_NOT_FOUND'; end if;
  if v_product.tracking_mode = 'QUANTITY' and (p_lot_code is not null or p_serial_number is not null) then
    raise exception using errcode = '22023', message = 'TRACKING_DIMENSION_NOT_ALLOWED';
  elsif v_product.tracking_mode = 'LOT' then
    if nullif(trim(p_lot_code), '') is null or p_serial_number is not null then
      raise exception using errcode = '22023', message = 'LOT_CODE_REQUIRED';
    end if;
    insert into public.product_lots (product_id, lot_code)
    values (p_product_id, upper(trim(p_lot_code)))
    on conflict (product_id, lot_code) do update set lot_code = excluded.lot_code
    returning id into v_lot_id;
  elsif v_product.tracking_mode = 'SERIAL' then
    if nullif(trim(p_serial_number), '') is null or p_lot_code is not null or p_quantity <> 1 then
      raise exception using errcode = '22023', message = 'SERIAL_NUMBER_AND_UNIT_QUANTITY_REQUIRED';
    end if;
    insert into public.product_serials (
      product_id, serial_number, warehouse_id, storage_location_id
    ) values (
      p_product_id, upper(trim(p_serial_number)), p_warehouse_id, p_storage_location_id
    ) returning id into v_serial_id;
  end if;
  if not exists (
    select 1 from public.storage_locations sl
    where sl.id = p_storage_location_id and sl.warehouse_id = p_warehouse_id and sl.is_active
  ) then
    raise exception using errcode = '22023', message = 'LOCATION_NOT_AVAILABLE';
  end if;

  if v_product.tracking_mode = 'QUANTITY' then
    insert into public.inventory_balances (
      product_id, warehouse_id, storage_location_id, quantity
    ) values (
      p_product_id, p_warehouse_id, p_storage_location_id, p_quantity
    )
    on conflict (product_id, warehouse_id, storage_location_id)
      where lot_id is null and serial_id is null
    do update set quantity = public.inventory_balances.quantity + excluded.quantity,
      updated_at = now()
    returning id, quantity into v_balance_id, v_balance_quantity;
  elsif v_product.tracking_mode = 'LOT' then
    insert into public.inventory_balances (
      product_id, warehouse_id, storage_location_id, lot_id, quantity
    ) values (
      p_product_id, p_warehouse_id, p_storage_location_id, v_lot_id, p_quantity
    )
    on conflict (product_id, warehouse_id, storage_location_id, lot_id)
      where lot_id is not null
    do update set quantity = public.inventory_balances.quantity + excluded.quantity,
      updated_at = now()
    returning id, quantity into v_balance_id, v_balance_quantity;
  else
    insert into public.inventory_balances (
      product_id, warehouse_id, storage_location_id, serial_id, quantity
    ) values (
      p_product_id, p_warehouse_id, p_storage_location_id, v_serial_id, 1
    ) returning id, quantity into v_balance_id, v_balance_quantity;
  end if;

  insert into public.inventory_movements (
    product_id, warehouse_id, storage_location_id, lot_id, serial_id, movement_type,
    quantity, source_document, reason, idempotency_key, created_by
  ) values (
    p_product_id, p_warehouse_id, p_storage_location_id, v_lot_id, v_serial_id, 'RECEIPT',
    p_quantity, trim(p_source_document), trim(p_reason), p_idempotency_key, v_actor_id
  ) returning id into v_movement_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (
    v_actor_id, 'inventory.received', 'inventory_movement', v_movement_id,
    jsonb_build_object('productId', p_product_id, 'warehouseId', p_warehouse_id, 'quantity', p_quantity::text)
  );

  v_response := jsonb_build_object(
    'movementId', v_movement_id,
    'balanceId', v_balance_id,
    'quantityReceived', p_quantity::text,
    'balanceQuantity', v_balance_quantity::text
  );
  update public.idempotency_records
  set response = v_response
  where user_id = v_actor_id and operation = 'inventory.receive_quantity'
    and idempotency_key = p_idempotency_key;
  return v_response;
end;
$$;
revoke all on function public.receive_inventory_quantity(text, uuid, uuid, uuid, numeric, text, text, text, text) from public, anon;
grant execute on function public.receive_inventory_quantity(text, uuid, uuid, uuid, numeric, text, text, text, text) to authenticated;
