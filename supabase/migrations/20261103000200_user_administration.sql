insert into public.permissions (code, description) values
  ('users.administer', 'Administrar roles privilegiados y usuarios del sistema.')
on conflict (code) do update set description = excluded.description;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r cross join public.permissions p
where r.code = 'system_admin' and p.code = 'users.administer'
on conflict do nothing;

drop policy if exists "Users can read assigned warehouses" on public.warehouses;
create policy "Inventory readers or warehouse managers can read warehouses" on public.warehouses
  for select to authenticated using (
    ((select public.has_permission('inventory.read')) and (select public.has_warehouse_access(id)))
    or (select public.has_permission('warehouse.manage'))
  );
drop policy if exists "Users can read assigned storage locations" on public.storage_locations;
create policy "Inventory readers or warehouse managers can read storage locations" on public.storage_locations
  for select to authenticated using (
    ((select public.has_permission('inventory.read')) and (select public.has_warehouse_access(warehouse_id)))
    or (select public.has_permission('warehouse.manage'))
  );
revoke insert on public.user_warehouse_access from authenticated;

create function public.record_user_invitation(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_permission('users.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception using errcode = 'P0002', message = 'PROFILE_NOT_FOUND';
  end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id)
  values (auth.uid(), 'user.invited', 'user', p_user_id);
end;
$$;
revoke all on function public.record_user_invitation(uuid) from public, anon;
grant execute on function public.record_user_invitation(uuid) to authenticated;

create function public.assign_user_role(p_user_id uuid, p_role_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_role_id uuid;
  v_inserted integer := 0;
begin
  if v_actor_id is null or not public.has_permission('users.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  select id into v_role_id from public.roles where code = p_role_code;
  if not found then raise exception using errcode = 'P0002', message = 'ROLE_NOT_FOUND'; end if;
  if p_role_code = 'system_admin' and not public.has_permission('users.administer') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  insert into public.user_roles (user_id, role_id, assigned_by)
  values (p_user_id, v_role_id, v_actor_id)
  on conflict do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted > 0 then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
    values (v_actor_id, 'user.role_assigned', 'user', p_user_id, jsonb_build_object('roleCode', p_role_code));
  end if;
  return jsonb_build_object('userId', p_user_id, 'roleId', v_role_id, 'roleCode', p_role_code, 'assigned', v_inserted > 0);
end;
$$;
revoke all on function public.assign_user_role(uuid, text) from public, anon;
grant execute on function public.assign_user_role(uuid, text) to authenticated;

create function public.revoke_user_role(p_user_id uuid, p_role_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_role_id uuid;
  v_deleted integer := 0;
begin
  if v_actor_id is null or not public.has_permission('users.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  select id into v_role_id from public.roles where code = p_role_code;
  if not found then raise exception using errcode = 'P0002', message = 'ROLE_NOT_FOUND'; end if;
  if p_role_code = 'system_admin' then
    if not public.has_permission('users.administer') then
      raise exception using errcode = '42501', message = 'FORBIDDEN';
    end if;
    perform pg_advisory_xact_lock(741920260);
    if (select count(*) from public.user_roles ur where ur.role_id = v_role_id) <= 1 then
      raise exception using errcode = '22023', message = 'LAST_SYSTEM_ADMIN';
    end if;
  end if;
  delete from public.user_roles where user_id = p_user_id and role_id = v_role_id;
  get diagnostics v_deleted = row_count;
  if v_deleted > 0 then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
    values (v_actor_id, 'user.role_revoked', 'user', p_user_id, jsonb_build_object('roleCode', p_role_code));
  end if;
  return jsonb_build_object('userId', p_user_id, 'roleId', v_role_id, 'roleCode', p_role_code, 'revoked', v_deleted > 0);
end;
$$;
revoke all on function public.revoke_user_role(uuid, text) from public, anon;
grant execute on function public.revoke_user_role(uuid, text) to authenticated;

create function public.grant_user_warehouse_access(p_user_id uuid, p_warehouse_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_inserted integer := 0;
begin
  if v_actor_id is null or not public.has_permission('warehouse.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception using errcode = 'P0002', message = 'PROFILE_NOT_FOUND';
  end if;
  if not exists (select 1 from public.warehouses w where w.id = p_warehouse_id and w.is_active) then
    raise exception using errcode = 'P0002', message = 'WAREHOUSE_NOT_FOUND';
  end if;
  insert into public.user_warehouse_access (user_id, warehouse_id, granted_by)
  values (p_user_id, p_warehouse_id, v_actor_id)
  on conflict do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted > 0 then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
    values (v_actor_id, 'user.warehouse_access_granted', 'user', p_user_id,
      jsonb_build_object('warehouseId', p_warehouse_id));
  end if;
  return jsonb_build_object('userId', p_user_id, 'warehouseId', p_warehouse_id, 'granted', v_inserted > 0);
end;
$$;
revoke all on function public.grant_user_warehouse_access(uuid, uuid) from public, anon;
grant execute on function public.grant_user_warehouse_access(uuid, uuid) to authenticated;

create function public.revoke_user_warehouse_access(p_user_id uuid, p_warehouse_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_deleted integer := 0;
begin
  if v_actor_id is null or not public.has_permission('warehouse.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  delete from public.user_warehouse_access
  where user_id = p_user_id and warehouse_id = p_warehouse_id;
  get diagnostics v_deleted = row_count;
  if v_deleted > 0 then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
    values (v_actor_id, 'user.warehouse_access_revoked', 'user', p_user_id,
      jsonb_build_object('warehouseId', p_warehouse_id));
  end if;
  return jsonb_build_object('userId', p_user_id, 'warehouseId', p_warehouse_id, 'revoked', v_deleted > 0);
end;
$$;
revoke all on function public.revoke_user_warehouse_access(uuid, uuid) from public, anon;
grant execute on function public.revoke_user_warehouse_access(uuid, uuid) to authenticated;
