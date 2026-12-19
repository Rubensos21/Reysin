begin;
select plan(23);

select ok((select relrowsecurity from pg_class where oid = 'public.suppliers'::regclass), 'suppliers has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.purchases'::regclass), 'purchases has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.purchase_items'::regclass), 'purchase_items has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.purchase_receipts'::regclass), 'purchase_receipts has RLS enabled');
select ok((select reloptions @> array['security_invoker=true'] from pg_class where oid = 'public.inventory_low_stock'::regclass), 'low stock view runs as the requesting user');
select ok(not has_table_privilege('anon', 'public.suppliers', 'select'), 'anonymous cannot read suppliers');
select ok(not has_table_privilege('anon', 'public.purchases', 'select'), 'anonymous cannot read purchases');
select ok(not has_table_privilege('authenticated', 'public.purchases', 'insert'), 'purchase creation requires the RPC');
select ok(not has_table_privilege('authenticated', 'public.purchase_items', 'insert'), 'purchase lines are immutable from the API role');
select ok(not has_table_privilege('authenticated', 'public.purchase_receipts', 'insert'), 'purchase receipts require the RPC');
select ok(not has_table_privilege('authenticated', 'public.user_warehouse_access', 'insert'), 'warehouse access changes require the audited RPC');
select ok(has_function_privilege('authenticated', 'public.create_purchase(text,text,uuid,uuid,text,text,jsonb)', 'execute'), 'authenticated can invoke purchase creation');
select ok(has_function_privilege('authenticated', 'public.receive_purchase_item(text,uuid,uuid,uuid,numeric,text,text,text)', 'execute'), 'authenticated can invoke atomic purchase receipt');
select ok(not has_function_privilege('anon', 'public.receive_purchase_item(text,uuid,uuid,uuid,numeric,text,text,text)', 'execute'), 'anonymous cannot invoke purchase receipt');
select ok(has_function_privilege('authenticated', 'public.assign_user_role(uuid,text)', 'execute'), 'authenticated role assignment is checked inside RPC');
select ok(not has_function_privilege('anon', 'public.revoke_user_role(uuid,text)', 'execute'), 'anonymous cannot revoke roles');
select ok(has_function_privilege('authenticated', 'public.record_user_invitation(uuid)', 'execute'), 'invitation audit RPC is granted to authenticated requests and checks permission');
select ok(has_function_privilege('authenticated', 'public.grant_user_warehouse_access(uuid,uuid)', 'execute'), 'authenticated warehouse assignment RPC checks warehouse.manage');
select ok(not has_function_privilege('anon', 'public.revoke_user_warehouse_access(uuid,uuid)', 'execute'), 'anonymous cannot revoke warehouse access');
select is((select count(*)::integer from public.permissions where code in ('suppliers.read', 'suppliers.manage', 'purchases.read', 'purchases.manage', 'purchases.receive')), 5, 'supplier and purchase permissions exist');
select ok(exists (select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id join public.permissions p on p.id = rp.permission_id where r.code = 'system_admin' and p.code = 'users.administer'), 'system administrators can administer privileged roles');
select ok(not exists (select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id join public.permissions p on p.id = rp.permission_id where r.code = 'inventory_operator' and p.code = 'users.administer'), 'inventory operators cannot grant administrator roles');
select ok(exists (select 1 from pg_proc where oid = 'public.receive_purchase_item(text,uuid,uuid,uuid,numeric,text,text,text)'::regprocedure and prosecdef and proconfig @> array['search_path=""']), 'purchase receipt RPC is definer with a fixed search path');

select * from finish();
rollback;
