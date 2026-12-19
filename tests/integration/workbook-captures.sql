-- Run only on the imported development workbook. All changes roll back.
begin;
select set_config('request.jwt.claim.sub',(
 select ur.user_id::text from public.user_roles ur join public.roles r on r.id=ur.role_id
 where r.code='system_admin' limit 1),true) is not null as has_test_identity;
set local role authenticated;
do $$
declare
 rev integer; n integer; result integer; snapshot jsonb;
 key uuid:=gen_random_uuid(); steps jsonb; digest text:=repeat('a',64);
begin
 select revision,rows into strict rev,n from public.reyquin_sheets where name='CARTERA';
 steps:=jsonb_build_array(
 jsonb_build_object('row',n+1,'heading',true,'styleRow',1,'changes',jsonb_build_object('A'||(n+1),'{"t":"s","v":"Prueba transaccional"}'::jsonb)),
 jsonb_build_object('row',n+2,'styleRow',2,'changes',jsonb_build_object('A'||(n+2),'{"t":"s","v":"FECHA"}'::jsonb)));
 result:=public.save_reyquin_capture('CARTERA',rev,key,steps,digest,'{}');
 if result<>rev+2 or public.save_reyquin_capture('CARTERA',rev,key,steps,digest,'{}')<>result then raise exception 'Se duplicó la captura'; end if;
 snapshot:=public.reyquin_export_snapshot();
 if snapshot is null or jsonb_array_length(snapshot->'sheets')<>10 or
  encode(sha256(decode(snapshot->>'template','base64')),'hex')<>snapshot->>'hash' or
  not exists(select from jsonb_array_elements(snapshot->'sheets') x where x->>'name'='CARTERA'
   and (x->>'rows')::int=n+2 and (x#>>'{merges,-1,s,r}')::int=n and x#>>'{layout,-1,style}'='2')
 then raise exception 'Snapshot incompleto';end if;
 begin
 perform public.save_reyquin_capture('CARTERA',rev,gen_random_uuid(),steps,digest,'{}');
 raise exception 'Aceptó una revisión obsoleta';
 exception when serialization_failure then null; end;
 begin
 perform public.save_reyquin_capture('CARTERA',result,gen_random_uuid(),
 '[{"row":3,"changes":{"A3":{"t":"n","v":"1"}}},{"row":4,"changes":{"A5":{"t":"n","v":"1"}}}]',digest,'{}');
 raise exception 'Se aceptó una fila inválida';
 exception when others then if sqlerrm<>'INVALID_ADDRESS' then raise; end if; end;
 if (select revision from public.reyquin_sheets where name='CARTERA')<>result then raise exception 'Captura parcial';end if;
 perform set_config('request.jwt.claim.sub','',true);
 if public.reyquin_export_snapshot() is not null then raise exception 'Se expuso la plantilla';end if;
 begin
 perform public.save_reyquin_capture('CARTERA',result,gen_random_uuid(),steps,digest,'{}');
 raise exception 'Aceptó una captura sin permisos';
 exception when insufficient_privilege then null;end;
end $$;
rollback;
