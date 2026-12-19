begin;
select plan(8);

select ok((select relrowsecurity from pg_class where oid = 'public.profiles'::regclass), 'profiles has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.roles'::regclass), 'roles has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.permissions'::regclass), 'permissions has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.role_permissions'::regclass), 'role_permissions has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.user_roles'::regclass), 'user_roles has RLS enabled');
select ok(not has_table_privilege('anon', 'public.profiles', 'select'), 'anonymous cannot read profiles');
select ok(not has_table_privilege('anon', 'public.user_roles', 'select'), 'anonymous cannot read role assignments');
select ok(not has_table_privilege('authenticated', 'public.user_roles', 'insert'), 'users cannot assign their own roles');

select * from finish();
rollback;
