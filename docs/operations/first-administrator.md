# Alta del primer administrador

El registro público de Supabase Auth debe permanecer desactivado. La migración de catálogo crea las definiciones de rol y permiso, pero no asigna roles a ninguna cuenta.

## Bootstrap inicial

1. Configura en Supabase Auth el **Site URL** y los redirect URLs que se usarán en local/Preview/Production. Configura un proveedor SMTP de salida antes de invitar cuentas reales; nunca uses datos de correo ficticios.
2. Invita al usuario desde **Supabase Dashboard → Authentication → Users** y confirma que su cuenta aparece como confirmada.
3. Copia el UUID de esa cuenta desde el Dashboard. No uses el correo, metadatos del usuario ni datos recibidos desde el navegador como identidad para la asignación.
4. En **SQL Editor**, con una sesión de administrador del proyecto, ejecuta la sentencia siguiente reemplazando el UUID por el de la cuenta revisada:

```sql
begin;

insert into public.user_roles (user_id, role_id)
select target.id, role.id
from auth.users as target
cross join public.roles as role
where target.id = '00000000-0000-0000-0000-000000000000'::uuid
  and role.code = 'system_admin'
  and not exists (
    select 1 from public.user_roles existing
    where existing.user_id = target.id and existing.role_id = role.id
  );

do $$
begin
  if not exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = '00000000-0000-0000-0000-000000000000'::uuid
      and r.code = 'system_admin'
  ) then
    raise exception 'No se asignó system_admin: verifica el UUID y que las migraciones estén aplicadas.';
  end if;
end;
$$;

commit;
```

5. El usuario inicia sesión de nuevo para cargar su identidad y permisos. Desde la aplicación puede crear el primer almacén; la función transaccional le asigna acceso a ese almacén.
6. Asigna o revoca roles operativos y accesos a almacenes desde **Usuarios y permisos**. La asignación de `system_admin` y la revocación del último administrador están protegidas por permisos y validaciones SQL. No compartas la cuenta inicial.

La asignación inicial en SQL Editor se limita al bootstrap del primer administrador. Las invitaciones posteriores usan `SUPABASE_SECRET_KEY` únicamente en la Function administrativa, después de validar `users.manage`; la key nunca se devuelve al cliente. Las asignaciones y revocaciones ordinarias se ejecutan mediante RPC con permisos comprobados y auditoría.
