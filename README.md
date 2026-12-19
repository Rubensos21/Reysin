# Sistema Integral de Inventario y Operaciones

Aplicación interna para centralizar inventario y operaciones de Reysin. La solución usa React + Vite + TypeScript en el navegador, Vercel Functions con Node.js 24 para la API y Supabase administrado directamente desde Supabase para PostgreSQL, Auth, Realtime y Storage. Vercel y Supabase son proveedores separados dentro del runtime.

## Estado

- **Fase 0 — Cimientos:** monorepo pnpm, web React/Vite, configuración Tailwind 4 y shadcn/ui, API health, login real de Supabase Auth, API de identidad, migración inicial de roles/permisos con RLS y documentación.
- **Fase 1 — Seguridad, catálogo e inventario base:** implementada en el repositorio y sus cuatro migraciones están aplicadas en el proyecto Supabase remoto de desarrollo. Incluye esquema con RLS, catálogo, almacenes, saldos, movimientos inmutables, proveedores, compras con recepción parcial, alertas de stock mínimo y administración de usuarios/roles. No se insertan productos, saldos, usuarios, roles asignados ni movimientos de ejemplo.
- La configuración local apunta al proyecto remoto de desarrollo. El proyecto Supabase anterior no se modificó; Vercel todavía no está desplegado ni configurado.

## Requisitos

- Node.js 24.x (`.nvmrc`)
- pnpm 12.x
- Docker Desktop o un runtime compatible solo para ejecutar Supabase local (`db:start`, `db:reset` y `db:test`); no es necesario para usar un proyecto Supabase remoto
- Cuenta Supabase y Vercel para entornos remotos

Comprueba las versiones con `node --version` y `pnpm --version`.

## Desarrollo local

1. Instala dependencias: `pnpm install`.
2. Copia `.env.example` a `.env.local` en la raíz del repositorio.
3. Crea un proyecto de desarrollo directamente desde el dashboard de Supabase. Copia su Project URL y publishable key a `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY`. Para invitar usuarios desde la aplicación agrega también la secret key solo a `SUPABASE_SECRET_KEY` en `.env.local` y configura SMTP y las URLs de Auth en el Dashboard; la secret key no se usa para operaciones comerciales.
4. Para trabajar sin Docker, autentica la CLI con `pnpm supabase login`, enlaza el proyecto de desarrollo con `pnpm supabase link --project-ref <project-ref>`, revisa el plan con `pnpm supabase db push --remote --dry-run` y aplica las migraciones con `pnpm supabase db push --remote --yes`. El flag `--remote` es explícito para no intentar usar por accidente el stack local. Para usar la base Supabase local se requiere Docker o un runtime compatible y los comandos `pnpm db:start` y `pnpm db:reset`.
5. Para usar la aplicación completa (web y rutas `/api/*`) ejecuta `pnpm dev:vercel`; abre la URL local que indique Vercel CLI. El script carga las variables de `.env.local` para las Functions y usa `vercel.dev.json`, sin el rewrite SPA de producción, para que Vite gestione las rutas web y Vercel sirva las Functions `/api/*`. No requiere enlazar/iniciar sesión en Vercel. `pnpm dev` inicia únicamente Vite y sirve para trabajar en la interfaz; sus rutas `/api/*` no están disponibles.

El registro público está deshabilitado. Usa **Usuarios y permisos** para invitar cuentas después del bootstrap; no coloques contraseñas o usuarios de muestra en el repositorio. Sigue [el procedimiento de alta del primer administrador](./docs/operations/first-administrator.md) para asignar el rol inicial de forma controlada. Sin las variables públicas, la pantalla de acceso muestra la configuración pendiente y no intenta autenticación simulada.

## Variables de entorno

`.env.example` enumera todas las variables como plantilla sin valores específicos del proyecto ni secretos. Guarda las credenciales reales únicamente en `.env.local` para desarrollo o en el gestor de variables de Vercel. El URL y las publishable keys del cliente y de Functions deben corresponder al mismo proyecto Supabase.

| Variable                        | Uso                                                                                                            |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `VITE_SUPABASE_URL`             | URL pública del proyecto Supabase para Auth en el navegador                                                    |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key pública; el acceso a datos depende de RLS                                                      |
| `VITE_API_BASE_URL`             | Base API del navegador; por defecto `/api/v1`                                                                  |
| `SUPABASE_URL`                  | URL para clientes Supabase por petición en Vercel Functions                                                    |
| `SUPABASE_PUBLISHABLE_KEY`      | Key pública usada con el bearer JWT del usuario para aplicar RLS                                               |
| `SUPABASE_SECRET_KEY`           | Solo para invitar/listar cuentas en el backend, después de validar `users.manage`; nunca se envía al navegador |
| `APP_TIMEZONE`                  | Zona de negocio, inicialmente `America/Mexico_City`                                                            |
| `APP_CURRENCY`                  | Moneda de negocio, inicialmente `MXN`                                                                          |
| `APP_ENV`                       | Entorno de ejecución                                                                                           |

No añadas secretos a `VITE_*`, al navegador, al repositorio, a logs ni al bundle. No compartas una key ni URL de proyecto real en archivos versionados.

## Supabase y migraciones

La revisión inicial de la fuente de migración Excel está documentada en [`docs/migration/excel-source-audit.md`](docs/migration/excel-source-audit.md), y la cobertura de las diez hojas y la secuencia para una migración integral en [`docs/migration/full-workbook-migration-plan.md`](docs/migration/full-workbook-migration-plan.md). El 4 de diciembre de 2026 se importaron las diez hojas en ReysinDesarollo. Consulta [Operación de las hojas](docs/operations/hojas-reyquin.md) para captura, cálculos e historial.

El CLI se invoca con `pnpm supabase login`, `pnpm supabase link --project-ref <project-ref>`, o los scripts `pnpm db:*`. `supabase/config.toml` habilita Auth local con registro público desactivado. Las migraciones crean perfiles, definiciones de roles/permisos, catálogo, almacenes, inventario, proveedores y compras; no se crean asignaciones de rol, productos ni saldos por defecto. RLS protege las tablas y las RPC transaccionales validan usuario, permiso y acceso al almacén. El trigger de Auth solo crea un perfil vacío/nombre opcional. Las migraciones `20261102000200_catalog_inventory.sql`, `20261103000100_suppliers_and_purchases.sql` y `20261103000200_user_administration.sql` agregan inventario por seguimiento, libro inmutable, recepciones idempotentes, compras con recepción parcial, alertas de stock y administración auditada de roles.

Para ejecutar pruebas pgTAP: `pnpm db:test` (base Supabase local ya iniciada). El proyecto remoto de desarrollo tiene las migraciones `20261102000100_identity_and_access.sql`, `20261102000200_catalog_inventory.sql`, `20261103000100_suppliers_and_purchases.sql` y `20261103000200_user_administration.sql` registradas y al día. No apliques migraciones a producción hasta revisar el diff y conectar explícitamente el proyecto correcto.

## API

- `GET /api/health` — estado mínimo de la Function (`status`, `apiVersion`), sin secretos ni dependencias de base de datos.
- `GET /api/v1/auth/me` — requiere `Authorization: Bearer <access_token>` de Supabase; valida el token con Auth y devuelve usuario, perfil, roles y permisos leídos mediante el JWT y sujetos a RLS.
- `GET/POST /api/v1/catalog/products`, `PATCH /api/v1/catalog/products/:id` — lectura, alta y actualización validada de productos.
- `POST /api/v1/catalog/import-preview` — genera una vista previa temporal (sin escritura) de las hojas `INVETARIO`, `Hoja1`, `Hoja2` y `Hoja3`; requiere `catalog.manage`, acepta `.xlsx` de hasta 2 MiB y marca SKU exactos/repetidos y posibles alias.
- `GET/POST /api/v1/catalog/categories`, `/brands`, `/units` — referencias del catálogo.
- `GET/POST /api/v1/warehouses` — almacenes; crear uno asigna al creador acceso mediante RPC transaccional.
- `GET /api/v1/inventory/balances`, `GET /api/v1/inventory/movements` — consultas limitadas por permisos y almacenes asignados.
- `GET /api/v1/inventory/low-stock` — alertas calculadas desde saldos persistidos; compara el mínimo del producto por almacén asignado.
- `POST /api/v1/inventory/receipts` — recepción idempotente de cantidades, lotes o seriales con `Idempotency-Key`, saldo, movimiento y auditoría atómicos.
- `GET/POST /api/v1/suppliers` — consulta y alta de proveedores.
- `GET/POST /api/v1/purchases`, `GET /api/v1/purchases/:id` — registro y consulta de órdenes; crear una orden no aumenta existencias.
- `POST /api/v1/purchases/:id/receipts` — recepción parcial/final de una partida con validación de cantidad pendiente, tracking del producto, movimiento, saldo y auditoría en una transacción idempotente.
- `GET/POST /api/v1/admin/users`, `POST/DELETE /api/v1/admin/users/:id/roles`, `POST/DELETE /api/v1/admin/users/:id/warehouses` — invitaciones, consulta de cuentas y gestión auditada de roles/almacenes. Solo un administrador puede conceder `system_admin`, y no puede revocarse el último.

Los errores usan un objeto estable `{ error: { code, message, requestId? } }`. Los handlers rechazan métodos no permitidos. Ajustes y conteos físicos siguen pendientes. No registres entradas iniciales salvo que representen una recepción real y autorizada.

## Calidad y comandos

| Comando                                          | Propósito                                                                                |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `pnpm dev`                                       | Vite para trabajar únicamente en la interfaz                                             |
| `pnpm dev:vercel`                                | Aplicación completa con Vercel Functions locales (`/api/*`), sin autenticación de Vercel |
| `pnpm build`                                     | Typecheck/build de producción de `apps/web`                                              |
| `pnpm typecheck`                                 | TypeScript de web y Functions                                                            |
| `pnpm lint`                                      | ESLint con TypeScript y React Hooks                                                      |
| `pnpm test`                                      | Vitest                                                                                   |
| `pnpm format` / `pnpm format:check`              | Prettier                                                                                 |
| `pnpm db:start`, `pnpm db:reset`, `pnpm db:test` | Supabase local/migraciones/pgTAP                                                         |

## Pruebas de interfaz con Playwright

Con las variables públicas de desarrollo ya configuradas, ejecuta `pnpm exec playwright install chromium` si falta el navegador y después `pnpm test:ui`. La suite inicia Vite en `127.0.0.1:5188` y usa Chromium en escritorio y en un perfil móvil con movimiento reducido. Para un solo perfil ejecuta `pnpm test:ui --project=movil` o `pnpm test:ui --project=escritorio`.

El acceso se prueba desde una sesión vacía, sin enviar credenciales. Las pruebas de los formularios montan los componentes en `apps/web/playwright/gallery`, una página de desarrollo que no entra al build. Las peticiones de esa página se interceptan en `tests/e2e/workbook.pw.ts` y las vistas previas usan el cálculo del servidor con datos de prueba. Los escenarios de guardado y descarga comprueban la interacción de la interfaz sin escribir en Supabase. La comprobación con datos reales del Excel y las pruebas SQL se describen en [Operación de las hojas](docs/operations/hojas-reyquin.md).

## Despliegue

1. Crea y administra el proyecto PostgreSQL/Auth/Realtime/Storage desde Supabase. Revisa región y configuración antes de copiar las variables a Vercel.
2. En Vercel importa el repositorio y mantén **Root Directory** en la raíz. El `vercel.json` compila el workspace y publica `apps/web/dist`; conserva `/api/*` como Functions y el resto como SPA.
3. Configura las variables de entorno documentadas en `.env.example` en Development, Preview y Production según corresponda. Nunca incluyas secret keys en variables `VITE_*`.
4. Vincula el proyecto Supabase local con el correcto y aplica migraciones tras revisar `pnpm supabase db push --dry-run`.
5. Prueba en un Deployment Preview: `GET /api/health`, `/api/v1/auth/me` sin/con token, y un deep link SPA antes de producción.

No se ha desplegado ni conectado ningún proveedor remoto en esta ejecución.

## Estructura inicial

- `apps/web`: React, Vite, Auth UI y cliente de API.
- `api`: entradas HTTP delgadas detectadas por Vercel.
- `src/server`: configuración, autenticación, errores y servicio de identidad.
- `supabase/migrations`, `supabase/tests`: esquema versionado y pgTAP.
- `docs`: arquitectura, decisiones pendientes y ADRs.

Las reglas completas y decisiones de negocio están en [AGENTS.md](./AGENTS.md). Las reglas pendientes están registradas en [open-decisions.md](./docs/business-rules/open-decisions.md).
