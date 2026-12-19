# Arquitectura inicial

## Contexto de ejecución

```text
Navegador
  ├─ Supabase Auth: inicio/cierre y renovación de sesión
  └─ HTTPS /api/v1 + Authorization: Bearer <access_token>
                 │
                 ▼
       Vercel Functions (Node.js 24)
       validación de token y DTOs
                 │
                 ▼
       Supabase Data API/Auth
       JWT del usuario + publishable key
                 │
                 ▼
       PostgreSQL administrado por Supabase
       RLS como límite de acceso a datos
```

Vercel aloja los archivos de frontend y ejecuta las Functions. Supabase es un proveedor independiente que administra PostgreSQL, Auth, Realtime y Storage. La raíz del repositorio es la raíz del proyecto Vercel para que `/api` se detecte como Functions.

## Límites

- `apps/web` contiene React, rutas, composición, estado remoto con TanStack Query y clientes de navegador. Supabase Auth se usa en el navegador; consultas de negocio pasan por `/api/v1`.
- `api` contiene exclusivamente handlers HTTP delgados. No contiene lógica compartida ni un proceso `listen()`.
- `src/server` contiene creación de cliente Supabase por petición, autenticación, validación, errores y servicios. El cliente usa la publishable key junto con el JWT del usuario para respetar RLS.
- `supabase/migrations` es el único camino versionado para cambios de esquema. Las operaciones críticas de negocio deberán ser RPC transaccionales.
- PostgreSQL es la fuente de verdad. No hay datos operativos en memoria ni en el navegador.

## Seguridad de identidad inicial

`/api/v1/auth/me` valida el token llamando `auth.getUser(token)`, luego consulta `profiles` y `user_roles` con el mismo cliente Supabase de la petición. La migración limita la fila del perfil y las asignaciones al usuario autenticado. Los permisos se derivan de relaciones de roles consultables; no se confía en `user_metadata` para autorización. La clave secret se usa únicamente en operaciones administrativas de invitación/listado, después de validar `users.manage`; las asignaciones de roles se ejecutan con el JWT del administrador mediante RPC auditadas.

Las definiciones globales de roles/permisos son visibles solo para sesiones autenticadas. No se asigna ningún rol automáticamente. El bootstrap del primer administrador está documentado y las asignaciones posteriores se realizan desde la pantalla administrativa, con la concesión de `system_admin` reservada a administradores actuales.

## Inventario y compras

Las órdenes y líneas se guardan sin modificar saldos. La RPC de recepción bloquea la orden y la línea correspondientes, valida la cantidad pendiente, aplica la dimensión de seguimiento del producto y registra recepción, saldo, movimiento, estado y auditoría atómicamente. Las claves de idempotencia son por usuario y operación.

La vista de alertas de stock usa `security_invoker` para aplicar RLS de productos, almacenes y saldos al solicitante. El stock mínimo configurado en producto se evalúa independientemente por almacén.

## Decisiones registradas

- [Reglas de negocio pendientes](../business-rules/open-decisions.md)
- [ADR 0001: proveedores y límites de ejecución](../decisions/0001-runtime-boundaries.md)
