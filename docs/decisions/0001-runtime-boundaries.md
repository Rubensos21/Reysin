# ADR 0001: límites de ejecución y proveedores

- Estado: aceptada según decisiones del propietario en `AGENTS.md`.
- Contexto: la aplicación opera para varios usuarios/dispositivos y el inventario persistente y transaccional necesita una fuente central de verdad.
- Decisión: un monolito modular en un repositorio pnpm; Vercel sirve el frontend y ejecuta Functions HTTP Node.js 24; Supabase, administrado directamente, proporciona PostgreSQL, Auth, Realtime y Storage.
- Consecuencias: las Functions son sin estado y la raíz es la raíz del proyecto Vercel. Las solicitudes de negocio validan el JWT Supabase y usan clientes de alcance de petición. No se introduce otro proveedor de runtime o base de datos.
