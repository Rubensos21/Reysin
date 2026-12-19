begin;
select plan(16);

select ok((select relrowsecurity from pg_class where oid = 'public.categories'::regclass), 'categories has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.products'::regclass), 'products has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.warehouses'::regclass), 'warehouses has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.storage_locations'::regclass), 'storage_locations has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.user_warehouse_access'::regclass), 'user_warehouse_access has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.inventory_balances'::regclass), 'inventory_balances has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.inventory_movements'::regclass), 'inventory_movements has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.audit_logs'::regclass), 'audit_logs has RLS enabled');
select ok(not has_table_privilege('anon', 'public.products', 'select'), 'anonymous cannot read products');
select ok(not has_table_privilege('anon', 'public.inventory_balances', 'select'), 'anonymous cannot read balances');
select ok(not has_table_privilege('authenticated', 'public.inventory_balances', 'insert'), 'users cannot write balances directly');
select ok(not has_table_privilege('authenticated', 'public.inventory_movements', 'insert'), 'users cannot write movements directly');
select ok(has_function_privilege('authenticated', 'public.receive_inventory_quantity(text,uuid,uuid,uuid,numeric,text,text,text,text)', 'execute'), 'authenticated can call receipt RPC');
select ok(not has_function_privilege('anon', 'public.receive_inventory_quantity(text,uuid,uuid,uuid,numeric,text,text,text,text)', 'execute'), 'anonymous cannot call receipt RPC');
select is((select count(*)::integer from public.permissions where code in ('catalog.read', 'catalog.manage', 'inventory.read', 'inventory.receive', 'inventory.manage', 'warehouse.manage', 'users.manage', 'audit.read')), 8, 'Fase 1 permission definitions exist');
select ok((select count(*) = 2 from public.roles where code in ('system_admin', 'inventory_operator')), 'initial system roles exist without user assignments');

select * from finish();
rollback;
