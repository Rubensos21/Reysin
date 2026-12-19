# AGENTS.md — Sistema Integral de Inventario y Operaciones

> Documento rector del proyecto. Codex debe leerlo completo antes de modificar archivos, instalar dependencias o implementar funcionalidades. Estas reglas prevalecen sobre decisiones improvisadas durante el desarrollo.

## 1. Contexto del producto

Construir una aplicación web de gestión para un negocio que administra un almacén y comercializa principalmente acumuladores, llantas y filtros. El sistema sustituirá el control distribuido en archivos Excel y centralizará la operación en una única base de datos.

La plataforma será multiusuario y multidispositivo. Distintos empleados pueden operar desde computadoras, tabletas y teléfonos, incluso desde ubicaciones físicas diferentes. La información debe estar centralizada y las existencias deben protegerse ante operaciones concurrentes.

El negocio tiene tres inventarios que deben permanecer diferenciados:

1. **Inventario comercial:** productos nuevos para venta, como acumuladores, llantas, filtros y futuras categorías.
2. **Inventario de recuperación:** cascos de acumuladores usados recibidos de clientes, que se clasifican para reconstrucción o reciclaje.
3. **Inventario de producción:** baterías reconstruidas y listas para comercialización, con costo de producción propio.

El sistema también cubre compras, proveedores, ventas de contado y crédito, pagos mixtos, clientes, cartera, abonos, caja, gastos, utilidad, inventario físico, reportes, cierres y auditoría.

### 1.1 Decisiones confirmadas por el propietario

- Frontend: **React + Vite + TypeScript**.
- Backend: **Node.js + TypeScript mediante Vercel Functions**.
- Base de datos y servicios: **Supabase administrado directamente desde Supabase**, no desde Vercel Marketplace.
- Interfaz: **shadcn/ui + Tailwind CSS**.
- Gestor de paquetes: **pnpm**.
- Despliegue de la aplicación y funciones: **Vercel**.
- Supabase proporciona PostgreSQL, Auth, Realtime y Storage.
- Las ventas pueden ser de contado, a crédito o mixtas.
- La recepción de cascos puede ser descuento, pago en especie o recepción independiente.
- Algunos productos se controlan por número de serie; otros por cantidades. El modelo debe admitir además lotes si un producto lo requiere.
- Se esperan varios usuarios simultáneos desde diferentes dispositivos y ubicaciones.

### 1.2 Aclaración de infraestructura

La aplicación, el frontend y las funciones HTTP de Node.js se despliegan en Vercel. La base de datos, la autenticación, el almacenamiento de archivos y Realtime se ejecutan como servicios administrados de Supabase. Por tanto, el runtime de la aplicación depende de dos proveedores: Vercel y Supabase. No presentar Supabase como si estuviera alojado dentro de Vercel.

No incorporar otros proveedores de hosting, bases de datos, backend-as-a-service o almacenamiento como requisito del producto. GitHub puede utilizarse como repositorio de código; no es parte del runtime de producción.

## 2. Objetivo y principios de arquitectura

Desarrollar una plataforma administrativa segura, modular, mantenible y preparada para crecer sin comenzar con microservicios.

### Principios obligatorios

1. **Monolito modular:** un único repositorio y un único dominio de negocio, dividido por módulos. No crear microservicios.
2. **API serverless:** cada endpoint HTTP se ejecuta como Vercel Function. No crear un servidor persistente ni usar `app.listen()`.
3. **PostgreSQL como fuente de verdad:** nunca mantener el inventario definitivo únicamente en estado del navegador ni en memoria de una Function.
4. **Movimientos inmutables:** las entradas, salidas, ajustes, cancelaciones y operaciones financieras importantes deben dejar trazabilidad. No borrar movimientos confirmados.
5. **Transacciones para operaciones críticas:** ventas, cobros, devoluciones, ajustes y finalización de reconstrucciones deben ser atómicos.
6. **Seguridad por capas:** autenticación, autorización en backend, privilegios SQL mínimos y Row Level Security (RLS).
7. **Dinero con precisión decimal:** no utilizar `number` de JavaScript para realizar cálculos financieros; usar `numeric` en PostgreSQL y cadenas decimales/una biblioteca decimal en TypeScript.
8. **Sin datos ficticios en producción:** no inventar productos, saldos, clientes, compras ni movimientos históricos.
9. **No confiar en el frontend:** toda regla de negocio y validación sensible se vuelve a comprobar en el backend y/o PostgreSQL.
10. **Experiencia operativa:** las tareas habituales de mostrador y almacén deben requerir pocos pasos y funcionar bien en pantallas pequeñas.
11. **Idempotencia:** las mutaciones críticas deben soportar reintentos sin duplicar ventas, abonos, entradas o reconstrucciones.
12. **Documentación y pruebas:** toda funcionalidad crítica debe incluir pruebas y documentación mínima de operación.

## 3. Stack tecnológico definitivo

### Frontend

- React.
- Vite.
- TypeScript con `strict: true`.
- React Router para navegación.
- shadcn/ui como componentes de interfaz instalados en el repositorio.
- Tailwind CSS según la configuración vigente que genere el CLI oficial de shadcn/ui para Vite.
- `lucide-react` para iconografía.
- TanStack Query para estado remoto, caché, invalidación y refetch.
- TanStack Table para tablas avanzadas cuando sea necesario.
- React Hook Form + Zod para formularios y validaciones.
- Recharts para gráficas del dashboard, si se requieren.
- `date-fns` para fechas y formato.

No añadir una librería global de estado adicional por defecto. TanStack Query gestiona datos remotos; Context o un store pequeño se reserva para estado de interfaz realmente compartido.

### Backend

- Node.js en Vercel Functions.
- TypeScript.
- Vercel Node.js Runtime. Configurar Node.js 24.x, que es la versión LTS disponible y predeterminada en Vercel según la documentación consultada al definir este proyecto. Revisar compatibilidad del tooling al instalar.
- `@vercel/node` para tipos de request/response cuando aplique.
- `@supabase/supabase-js` para interactuar con Auth y PostgreSQL Data API/RPC.
- Zod para validar parámetros, query strings y cuerpos de peticiones.
- API REST versionada bajo `/api/v1`.

No usar Express, NestJS, Fastify ni un servidor HTTP persistente. No usar Supabase Edge Functions: la lógica HTTP de backend se ejecuta en Vercel Functions.

### Datos e infraestructura

- Supabase PostgreSQL como base de datos primaria.
- Supabase Auth para usuarios y sesiones.
- Supabase Realtime para notificaciones de cambios permitidos.
- Supabase Storage para documentos y comprobantes privados.
- Supabase CLI y migraciones SQL versionadas para administrar el esquema.
- Vercel para frontend estático y Functions.
- pnpm workspaces para organizar el monorepo.

### Pruebas y calidad

- Vitest para pruebas unitarias.
- React Testing Library para componentes.
- Playwright para flujos E2E importantes cuando la infraestructura de pruebas esté disponible.
- `supabase test db`/pgTAP para probar políticas y lógica SQL cuando corresponda.
- ESLint y Prettier.

Usar versiones estables compatibles entre sí. No copiar números de versión de tutoriales antiguos ni actualizar dependencias mayores automáticamente sin revisar compatibilidad. Mantener `pnpm-lock.yaml` versionado.

## 4. Arquitectura de ejecución

```text
Usuarios (PC / tablet / teléfono)
              |
              v
      Vercel: aplicación web
      React + Vite + TypeScript
              |
        HTTPS /api/v1
              |
              v
     Vercel Functions (Node.js)
       validación y autorización
       servicios de dominio
       llamadas RPC / consultas
              |
              v
        Supabase directo
   +----------+-----------+-----------+
   |          |           |           |
PostgreSQL   Auth       Realtime    Storage
   |          |           |           |
   +----------+-----------+-----------+
```

### 4.1 Límites entre frontend, API y Supabase

- El navegador utiliza Supabase Auth para iniciar/cerrar sesión, renovar sesión y escuchar canales Realtime autorizados.
- Las operaciones de negocio y las consultas de datos del sistema deben pasar por la API `/api/v1` de Vercel. No construir una aplicación donde cada componente React consulte tablas directamente y replique reglas de negocio.
- Realtime se utiliza para notificar que una entidad cambió. Después de recibir la notificación, el frontend invalida la query correspondiente de TanStack Query y vuelve a consultar la API. No enviar por canales Realtime datos financieros o personales que no sean necesarios.
- Las solicitudes al backend envían el token del usuario en `Authorization: Bearer <access_token>`.
- Cada Function valida el token con Supabase Auth y obtiene el usuario real. No confiar en un `userId`, correo o rol enviado por el navegador.
- Para operaciones normales, crear un cliente Supabase de alcance de petición usando la publishable key y el JWT del usuario en el encabezado Authorization. Esto permite que PostgreSQL aplique RLS al contexto del usuario.
- La secret key de Supabase se reserva para operaciones administrativas excepcionales que realmente la necesiten. Antes de usarla, el backend debe validar identidad y permiso explícito. Nunca usarla para evitar diseñar políticas RLS.
- No usar `SUPABASE_SECRET_KEY` para consultas ordinarias que puedan ejecutarse en contexto de usuario.

### 4.2 Vercel Functions

- Los archivos bajo `/api` son puntos de entrada HTTP de Vercel.
- Cada archivo de `/api` debe exportar el handler requerido por el runtime Node.js de Vercel y delegar la lógica a `src/server`.
- Mantener los handlers finos: método HTTP, parseo, autenticación, validación, llamada al servicio y respuesta.
- No colocar archivos helper `.ts` dentro de `/api` si Vercel pudiera interpretarlos como endpoints. Los helpers van en `/src/server`.
- No mantener estado de sesión, inventario, mutex o caché crítica en variables globales de una Function: las invocaciones pueden ejecutarse en instancias distintas.
- No iniciar tareas con `setTimeout`, promesas desacopladas o procesos de larga duración esperando que sobrevivan a la respuesta HTTP.
- Las tareas programadas deben ejecutarse con Vercel Cron y ser idempotentes. Las tareas largas deben dividirse en lotes pequeños y guardar su progreso en PostgreSQL.
- Configurar la región de las Functions cerca de la región del proyecto Supabase para reducir latencia. La región final debe decidirse al crear el proyecto Supabase.
- Asegurar que la configuración de Vercel no reescriba rutas `/api/*` hacia `index.html`. Probar rutas API y deep links SPA en un Deployment Preview antes de producción.

### 4.3 Transacciones y lógica SQL

Las operaciones que modifican varios registros relacionados deben ejecutarse en una función PostgreSQL (RPC) transaccional o una transacción equivalente que garantice atomicidad. Usar funciones SQL/RPC para:

- Registrar y confirmar venta y sus detalles.
- Validar y descontar existencias bajo concurrencia.
- Aplicar cobros y abonos a cuentas por cobrar.
- Registrar recepción de cascos y su vínculo a la venta.
- Confirmar devoluciones/cancelaciones y sus movimientos inversos.
- Finalizar una orden de reconstrucción, consumir casco/materiales y dar entrada al producto terminado.
- Aprobar ajustes de inventario.
- Cerrar periodos y generar snapshots.

Las funciones RPC deben recibir entradas explícitas, validar relaciones y permisos, devolver resultados tipados y emitir errores de negocio predecibles. Preferir `SECURITY INVOKER`. Si una operación requiere `SECURITY DEFINER`, justificarlo en comentarios, fijar un `search_path` seguro, revocar ejecución pública y validar permisos dentro de la propia función. No usar `SECURITY DEFINER` como atajo.

Para proteger stock ante ventas simultáneas, usar bloqueos de fila (`SELECT ... FOR UPDATE`), actualizaciones condicionales o una estrategia equivalente dentro de la transacción. La comprobación y el descuento no pueden ser consultas separadas sin protección.

## 5. Estructura de repositorio obligatoria

Mantener un monorepo pnpm con una sola aplicación Vercel. La raíz del repositorio debe ser la raíz del proyecto Vercel para que Vercel detecte `/api` y pueda compilar `apps/web`.

```text
inventory-system/
├── api/                             # Entradas HTTP detectadas por Vercel
│   ├── health.ts
│   └── v1/
│       ├── auth/
│       │   └── me.ts
│       ├── dashboard/
│       │   └── summary.ts
│       ├── catalog/
│       │   ├── products/
│       │   │   ├── index.ts
│       │   │   └── [id].ts
│       │   ├── categories.ts
│       │   └── brands.ts
│       ├── suppliers/
│       │   └── index.ts
│       ├── purchases/
│       │   ├── index.ts
│       │   └── [id].ts
│       ├── inventory/
│       │   ├── balances.ts
│       │   ├── movements.ts
│       │   ├── adjustments.ts
│       │   └── counts/
│       │       ├── index.ts
│       │       └── [id].ts
│       ├── sales/
│       │   ├── index.ts
│       │   ├── [id].ts
│       │   └── [id]/
│       │       └── cancel.ts
│       ├── customers/
│       │   └── index.ts
│       ├── receivables/
│       │   ├── index.ts
│       │   └── [id]/
│       │       └── payments.ts
│       ├── cores/
│       │   ├── receipts.ts
│       │   └── [id]/
│       │       └── classify.ts
│       ├── reconstruction/
│       │   └── orders/
│       │       ├── index.ts
│       │       └── [id]/
│       │           ├── index.ts
│       │           └── complete.ts
│       ├── cash/
│       │   ├── sessions.ts
│       │   └── movements.ts
│       ├── finance/
│       │   └── expenses.ts
│       ├── reports/
│       │   └── index.ts
│       ├── closures/
│       │   ├── index.ts
│       │   └── monthly.ts
│       └── admin/
│           └── users.ts
│
├── apps/
│   └── web/
│       ├── public/
│       ├── src/
│       │   ├── app/                 # Providers y composición raíz
│       │   ├── assets/
│       │   ├── components/
│       │   │   ├── ui/              # Componentes shadcn generados/locales
│       │   │   ├── shared/
│       │   │   └── data-table/
│       │   ├── layouts/
│       │   ├── modules/
│       │   │   ├── auth/
│       │   │   ├── dashboard/
│       │   │   ├── catalog/
│       │   │   ├── inventory/
│       │   │   ├── purchases/
│       │   │   ├── sales/
│       │   │   ├── customers/
│       │   │   ├── receivables/
│       │   │   ├── cores/
│       │   │   ├── reconstruction/
│       │   │   ├── cash/
│       │   │   ├── finance/
│       │   │   ├── reports/
│       │   │   ├── closures/
│       │   │   └── users/
│       │   ├── lib/                 # API client, supabase browser client, helpers
│       │   ├── hooks/
│       │   ├── routes/
│       │   ├── styles/
│       │   └── main.tsx
│       ├── index.html
│       ├── vite.config.ts
│       └── package.json
│
├── src/
│   └── server/                      # Lógica backend, no detectada como endpoint
│       ├── config/
│       ├── database/
│       ├── auth/
│       ├── middleware/
│       ├── errors/
│       ├── http/
│       ├── modules/
│       │   ├── dashboard/
│       │   ├── catalog/
│       │   ├── suppliers/
│       │   ├── purchases/
│       │   ├── inventory/
│       │   ├── sales/
│       │   ├── customers/
│       │   ├── receivables/
│       │   ├── cores/
│       │   ├── reconstruction/
│       │   ├── cash/
│       │   ├── finance/
│       │   ├── reports/
│       │   ├── closures/
│       │   └── users/
│       └── utils/
│
├── packages/
│   └── contracts/                   # DTOs, schemas Zod compartidos si es útil
│       └── src/
│
├── supabase/
│   ├── config.toml
│   ├── migrations/                  # SQL ordenado y versionado
│   ├── seed.sql                     # Datos no productivos explícitos
│   └── tests/                       # pgTAP/RLS cuando aplique
│
├── docs/
│   ├── architecture/
│   ├── database/
│   ├── business-rules/
│   ├── operations/
│   └── decisions/                  # ADRs breves
│
├── tests/
│   ├── integration/
│   └── e2e/
│
├── .github/                         # Solo automatización de repositorio si se necesita
├── .env.example
├── .gitignore
├── .nvmrc
├── AGENTS.md
├── CODEX_PROMPT.md
├── README.md
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
├── tsconfig.json
└── vercel.json
```

La estructura es una guía objetivo, no una orden para crear cientos de archivos vacíos. Crear carpetas y módulos conforme se implementen. Mantener los handlers en `/api` y la lógica compartida en `/src/server`.

## 6. Diseño de dominio y modelo de datos

Usar PostgreSQL relacional. Preferir UUID como identificadores, `timestamptz` para fechas de eventos y `numeric` para importes/costos. Guardar marcas de tiempo en UTC y presentar/interpretar fechas según la zona horaria configurada del negocio. La zona inicial propuesta es `America/Mexico_City`, configurable. La moneda inicial propuesta es `MXN`, configurable.

No usar `float`, `real` ni `double precision` para dinero. Usar, por ejemplo, `numeric(14,2)` para importes y una precisión apropiada para cantidades y costos unitarios. En TypeScript representar importes como strings decimales/objetos decimal, nunca convertirlos a `number` para sumar/restar.

### 6.1 Entidades mínimas previstas

**Identidad y permisos**
- `profiles` vinculado a `auth.users`.
- `roles`.
- `permissions`.
- `role_permissions`.
- `user_roles`.
- `user_warehouse_access` para limitar a qué almacenes puede acceder cada usuario.

**Catálogo**
- `categories`.
- `brands`.
- `units`.
- `products` con SKU/código, nombre, marca, modelo, categoría, unidad, precio, estado, tipo y modo de seguimiento.
- `product_serials` para unidades serializadas.
- `product_lots` cuando un producto requiera control por lote.

El producto debe permitir al menos estos modos de seguimiento: `QUANTITY`, `SERIAL` y `LOT`. La clasificación del producto debe distinguir mercancía vendible, material/insumo y producto reconstruido; el diseño no debe forzar que todo artículo sea una batería.

**Almacenes e inventario**
- `warehouses`.
- `storage_locations`.
- `inventory_balances` con clave por producto, almacén, ubicación y dimensiones de seguimiento necesarias.
- `inventory_movements` como historial inmutable.
- `inventory_movement_items` si el diseño requiere cabecera y detalle.
- `inventory_counts` e `inventory_count_items` para conteos físicos.
- `inventory_adjustments` o documentos equivalentes con aprobación.

Cada movimiento debe conservar documento de origen, usuario, timestamp, motivo, cantidad, unidad, origen/destino y referencia de costo cuando corresponda. Los traspasos crean salida de una ubicación y entrada en otra dentro de la misma transacción.

**Compras**
- `suppliers`.
- `purchases`.
- `purchase_items`.
- `purchase_receipts`/`purchase_receipt_items` si se reciben compras parcialmente.

No aumentar existencias cuando solo se captura una orden pendiente. Aumentar inventario cuando la recepción se confirme.

**Ventas y cobros**
- `customers`.
- `sales`.
- `sale_items`.
- `sale_tenders` o entidad equivalente para pagos asociados a la venta.
- `payments`.
- `receivables`.
- `receivable_payment_allocations` para aplicar pagos a una o varias cuentas/documentos.
- `returns` y `warranty_cases` según alcance de la fase.

Soportar contado, crédito y mixto. La venta debe conservar snapshots históricos del precio, descuento, impuesto aplicable y costo utilizado para calcular su margen. No recalcular ventas antiguas con el costo actual del producto.

**Cascos**
- `core_receipts` para la recepción documental.
- `cores` para cada casco/unidad identificable con estado, origen, venta asociada si existe y valoración registrada.
- `core_movements` o historial equivalente para clasificación, transferencia, reconstrucción y reciclaje.

**Reconstrucción**
- `reconstruction_orders`.
- `reconstruction_consumptions`.
- `reconstruction_labor` o costos de mano de obra.
- `reconstructed_battery_units` si se requiere trazabilidad individual; también se puede modelar el producto terminado como SKU `REBUILT` y registrar su lote/serie.

**Caja y gastos**
- `cash_registers`.
- `cash_sessions`.
- `cash_movements`.
- `expense_categories`.
- `expenses`.

**Administración**
- `period_closures`.
- Tablas snapshot de cierre o JSON estructurado versionado, sin sustituir el historial transaccional.
- `audit_logs`.
- `idempotency_records`.
- `app_settings` para zona horaria, moneda y reglas configurables.

No es necesario crear todas las tablas en la primera migración. Diseñar el esquema por fases y documentar las relaciones antes de implementar lógica sobre ellas.

### 6.2 Reglas de inventario

- Cada SKU define si se controla por cantidad, serie o lote.
- Los artículos serializados no se pueden vender sin seleccionar unidades existentes y disponibles.
- Los productos por cantidad se descuentan con la cantidad indicada y precisión de unidad.
- Los artículos por lote deben mantener el lote de origen y su saldo.
- La existencia disponible se consulta por almacén/ubicación y no solo por producto global.
- No permitir existencias negativas de forma predeterminada.
- Una excepción a stock negativo debe ser permiso separado, motivo obligatorio y auditoría; no habilitarla por defecto.
- Ningún ajuste físico puede cambiar el saldo sin un movimiento aprobado.
- Las cancelaciones generan reversos/compensaciones; no eliminan los movimientos originales.
- Productos en garantía, dañados, reservados o en revisión deben distinguirse de unidades disponibles para venta.

### 6.3 Costeo y utilidad

El método definitivo de valuación debe ser configurable y documentado. Proponer costo promedio ponderado móvil como opción inicial para artículos controlados por cantidad, costo específico por unidad para serializados cuando se registre su costo individual y costo real de materiales/mano de obra para reconstruidos. **No activar una política definitiva de producción sin documentar que el propietario debe aprobarla.** Mantener el cálculo detrás de un servicio/estrategia de costeo para no dispersar fórmulas por el código.

Cada línea vendida conserva un `unit_cost_snapshot`/costo de salida al momento de la venta. La utilidad bruta se calcula con ventas netas menos costo de ventas. El resultado operativo resta los gastos operativos registrados. Cobrar una cuenta por cobrar no es una segunda venta ni debe duplicar ingresos o utilidad.

No llamar “utilidad neta contable” a un indicador que no considere impuestos, costos financieros y todos los ajustes contables necesarios. Mostrar claramente qué conceptos incluye cada indicador.

### 6.4 Casco recibido en una operación

El sistema debe modelar tres modalidades sin duplicar valor:

1. **Descuento comercial:** el casco se registra como entrada al inventario de recuperación; el valor se refleja como descuento en el documento de venta. No volver a registrarlo como pago.
2. **Pago en especie/trade-in:** se registra como medio de pago no monetario con valoración y vínculo al casco recibido. No repetir el mismo importe como descuento.
3. **Recepción independiente:** ingresa un casco sin alterar total, descuentos o pagos de una venta.

Cada casco recibido debe tener un único flujo de clasificación/destino. No puede estar asignado a dos órdenes de reconstrucción ni enviarse a reciclaje si ya fue consumido en una reconstrucción.

La forma de valorar un casco debe ser un parámetro/regla de negocio aprobada por administración. No asumir que su valor equivale siempre a un precio fijo.

### 6.5 Ventas, pagos y cartera

- Una venta de contado debe quedar totalmente cubierta por pagos.
- Una venta a crédito crea una cuenta por cobrar por el saldo financiado.
- Una venta mixta separa los pagos recibidos del saldo pendiente.
- Soportar pagos parciales y varios abonos.
- Cada abono debe conservar fecha, importe, medio de pago, usuario, recibo y asignación a la cuenta correspondiente.
- No permitir pagos superiores al saldo salvo que exista un flujo explícito de saldo a favor.
- Validar límite de crédito, plazo y permisos para excepciones.
- Registrar la entrada de efectivo/transferencia en caja cuando corresponda; un pago en especie no debe aparecer como efectivo.
- Cancelar una venta requiere autorización, motivo y reversión de su impacto en inventario, cartera, caja y documentos relacionados.

### 6.6 Reconstrucción

La finalización de una orden es una sola transacción:

1. Validar que la orden está abierta y asignada.
2. Validar que el casco está disponible para esa orden.
3. Validar y descontar insumos/materiales.
4. Registrar mano de obra y costos aprobados.
5. Cambiar el casco a estado consumido/en reconstrucción según el flujo definido.
6. Calcular el costo total de producción.
7. Crear/activar la unidad o lote de batería reconstruida.
8. Incrementar el inventario de producto terminado.
9. Registrar movimientos y auditoría.

Si cualquier paso falla, no debe quedar parcialmente aplicada la producción.

## 7. Seguridad, Auth y RLS

### 7.1 Supabase Auth

- Autenticación mediante Supabase Auth.
- El sistema es interno: preferir altas/invitaciones administradas por un administrador y deshabilitar el registro público si el negocio no lo necesita.
- Usar el SDK oficial `@supabase/supabase-js`.
- En frontend utilizar `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`.
- Mantener refresh de sesión y estados de carga/error correctamente.
- El perfil y sus roles se consultan desde datos protegidos; no confiar en roles puestos manualmente en `user_metadata`.

### 7.2 API

- Cada endpoint privado valida un token Supabase real antes de ejecutar lógica.
- Resolver roles/permisos desde tablas del sistema, no desde el body de la petición.
- Validar permisos a nivel de acción: `inventory.read`, `inventory.adjust`, `sales.create`, `sales.cancel`, `receivables.collect`, `finance.read`, `closures.execute`, etc.
- Validar esquema de body, params y query con Zod.
- Aplicar límites razonables de tamaño de body y paginación.
- Responder con formato de error consistente y no filtrar stack traces ni secretos.
- Limitar métodos HTTP; devolver `405` cuando no proceda.
- Usar request IDs y logs estructurados sin registrar tokens, contraseñas, datos personales innecesarios o información financiera sensible.
- En el mismo dominio Vercel, evitar CORS permisivo. Si se habilitan dominios externos, permitir solo orígenes explícitos configurados.
- Implementar rate limiting en operaciones sensibles cuando corresponda; no crear un limitador en memoria local de una Function como mecanismo de seguridad.

### 7.3 API keys y variables secretas

Usar las claves actuales de Supabase:

- `VITE_SUPABASE_URL`: pública.
- `VITE_SUPABASE_PUBLISHABLE_KEY`: pública; puede formar parte del bundle porque RLS limita el acceso.
- `SUPABASE_URL`: servidor.
- `SUPABASE_PUBLISHABLE_KEY`: servidor cuando se crea cliente con JWT del usuario.
- `SUPABASE_SECRET_KEY`: servidor únicamente para tareas administrativas que requieren privilegios elevados.
- `SUPABASE_JWT_SECRET`, contraseña SQL y connection string: nunca en frontend ni en Git.

No utilizar el prefijo `VITE_` para secretos. No colocar una secret/service-role key en `localStorage`, código React, HTML, repositorio, logs ni artefactos de build.

### 7.4 RLS y privilegios SQL

- Activar RLS en todas las tablas del esquema expuesto.
- Definir políticas por operación (SELECT/INSERT/UPDATE/DELETE) y por almacén/permiso cuando corresponda.
- Configurar `GRANT` explícitos. RLS no sustituye los privilegios SQL.
- Restringir acceso anónimo a lo estrictamente público. La aplicación interna no debe exponer información comercial a `anon`.
- Revisar también vistas, funciones RPC y Storage: no asumir que RLS de tablas base protege automáticamente todos los objetos derivados.
- Las funciones `SECURITY DEFINER` necesitan `search_path` fijo, permisos de ejecución limitados y validación explícita de autorización.
- Probar tanto accesos permitidos como denegados con `supabase test db`/pgTAP.

### 7.5 Storage

- Buckets privados para facturas, comprobantes, recibos y documentos internos.
- Aplicar políticas a `storage.objects`.
- Utilizar URLs firmadas de corta duración cuando un usuario autorizado necesite descargar un archivo.
- Validar tamaño, MIME type, extensión y nombre; generar rutas no predecibles.
- No guardar archivos privados en buckets públicos.

## 8. API REST

Base path: `/api/v1`.

Convenciones:

- Colecciones en plural: `GET /api/v1/products`, `POST /api/v1/products`.
- Entidad: `GET /api/v1/products/:id`, `PATCH /api/v1/products/:id`.
- Acciones explícitas para operaciones de dominio: `POST /api/v1/sales`, `POST /api/v1/sales/:id/cancel`, `POST /api/v1/receivables/:id/payments`, `POST /api/v1/reconstruction/orders/:id/complete`.
- Paginación por cursor o page/limit con límites máximos documentados.
- Filtros y ordenamiento validados con Zod; no interpolar SQL desde parámetros.
- Fechas ISO 8601 con zona explícita en el transporte.
- Importes decimales transmitidos como strings.
- Respuestas con DTOs explícitos; no devolver filas completas si revelan datos sensibles.
- Errores con código estable (`VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `INSUFFICIENT_STOCK`, `CREDIT_LIMIT_EXCEEDED`, `CONFLICT`, `INTERNAL_ERROR`) y mensaje entendible.
- Operaciones de creación financiera/inventario aceptan `Idempotency-Key` y guardan resultado para impedir duplicados por reintento.

## 9. Realtime

- Utilizar canales privados con autorización.
- Preferir Broadcast privado activado desde triggers PostgreSQL para notificaciones de cambios, de acuerdo con las recomendaciones vigentes de Supabase. Postgres Changes puede utilizarse para un MVP de bajo volumen si la decisión se documenta y las políticas son correctas.
- Los eventos deben transportar el identificador del recurso, tipo de cambio y datos mínimos. No publicar detalles de cartera, utilidad, costos o datos personales en canales amplios.
- El frontend recibe el evento y realiza invalidación/refetch mediante TanStack Query.
- Desuscribirse al desmontar componentes y evitar canales duplicados.
- Probar que usuarios sin acceso a un almacén/recurso no reciben eventos privados de ese recurso.

## 10. Interfaz y experiencia de usuario

Crear una interfaz administrativa profesional, sobria y consistente, basada en shadcn/ui. Debe priorizar legibilidad, rapidez y claridad sobre adornos visuales.

### Layout principal

- Sidebar adaptable con navegación por permisos.
- Header con nombre del módulo, búsqueda contextual, estado de sesión y menú del usuario.
- Área de contenido con breadcrumbs cuando ayuden.
- Dashboard con KPIs, gráficas y alertas.
- Tablas con búsqueda, filtros, orden, paginación, selección y acciones contextualizadas.
- Formularios con etiquetas, validaciones visibles y mensajes claros.
- Estados `loading`, `empty`, `error`, `success` y permisos insuficientes.
- Confirmación explícita para cancelar ventas, ajustar stock, cerrar caja o cerrar periodo.
- Accesibilidad por teclado, foco visible y etiquetas semánticas.

### Navegación funcional

1. Dashboard.
2. Inventario.
3. Catálogo de productos.
4. Compras y proveedores.
5. Movimientos.
6. Ventas / Punto de venta.
7. Clientes.
8. Cartera y abonos.
9. Cascos usados.
10. Reconstrucciones.
11. Caja y gastos.
12. Reportes y cierres.
13. Usuarios y configuración.

Ocultar o deshabilitar menús según permisos, pero nunca considerar eso una medida de seguridad suficiente: la API y RLS deben volver a validar.

### Responsividad

- Desktop: navegación lateral persistente y tablas completas.
- Tablet: sidebar colapsable y formularios en columnas adaptables.
- Mobile: navegación compacta, formularios de una columna y acciones principales accesibles.
- El punto de venta debe priorizar búsqueda de SKU, selección rápida, cantidad, precio, descuentos autorizados, medio de pago y confirmación.

## 11. Módulos funcionales y orden de implementación

Implementar gradualmente. No generar una maqueta que parezca terminada sin lógica persistente.

### Fase 0 — Descubrimiento y cimientos

- Revisar el repositorio existente antes de modificar.
- Crear monorepo pnpm si no existe.
- Crear React + Vite + TypeScript.
- Configurar shadcn/ui, Tailwind, alias `@/`, ESLint, Prettier y scripts.
- Configurar Node.js/Vercel Functions con endpoint `/api/health`.
- Configurar variables de entorno de ejemplo y validación de configuración.
- Preparar Supabase CLI, estructura de migraciones y proyecto de desarrollo.
- Crear `README.md` con setup local/deploy y decisiones de arquitectura.
- Documentar comandos y decisiones iniciales.

### Fase 1 — Seguridad, catálogo e inventario base

- Auth e invitaciones/alta administrativa.
- Profiles, roles, permissions y asignación de almacén.
- Categorías, marcas, unidades y productos.
- Almacenes y ubicaciones.
- Seguimiento por cantidad, número de serie y lote.
- Recepción inicial/entrada de compra.
- Saldos y movimientos.
- Proveedores y compras.
- Stock mínimo y alertas.
- Auditoría.
- Pruebas RLS y de concurrencia de saldo.

Criterio de salida: el administrador registra catálogo, usuarios, almacenes, proveedores, recibe mercancía y consulta existencias e historial con permisos correctos.

### Fase 2 — Ventas, cobros y cartera

- Clientes.
- Punto de venta.
- Ventas contado/crédito/mixtas.
- Métodos de pago.
- Ticket/recibo imprimible.
- Cuentas por cobrar.
- Abonos y asignación de pagos.
- Sesiones de caja y movimientos de efectivo.
- Cancelaciones/devoluciones con reversos auditados.
- Recepción de cascos en sus tres modalidades.

Criterio de salida: las ventas afectan stock una sola vez; pagos y saldos cuadran; no se duplica un casco como descuento y pago; los reintentos no duplican operaciones.

### Fase 3 — Cascos, reconstrucción y costos

- Registro y clasificación de cascos.
- Transferencias a zona de reconstrucción/reciclaje.
- Órdenes de trabajo asignadas a Manuel u otros responsables.
- Consumo de insumos.
- Mano de obra y costos.
- Alta de batería reconstruida al finalizar.
- Venta de producto reconstruido.
- Reportes de productividad y costo.

Criterio de salida: una reconstrucción terminada consume un casco y materiales y genera exactamente el producto terminado correspondiente.

### Fase 4 — Finanzas, reportes y cierres

- Gastos.
- Reportes de utilidad bruta/resultado operativo.
- Inventario físico y conciliación.
- Reportes diarios, semanales y mensuales.
- Exportación Excel/CSV/PDF.
- Cierre de caja.
- Cierre mensual histórico.
- Vercel Cron para revisar y generar cierres pendientes de forma idempotente, además de cierre manual autorizado.

Criterio de salida: periodos y reportes históricos reproducibles, saldos conciliables y exportaciones verificadas.

### Fase 5 — Endurecimiento y puesta en producción

- Pruebas E2E de flujos principales.
- Pruebas de roles y seguridad.
- Pruebas de concurrencia con inventario limitado.
- Revisión de rendimiento y paginación.
- Plan de respaldo y restauración.
- Monitoreo y revisión de logs.
- Migración controlada desde Excel.
- Capacitación y guía de usuario.

## 12. Reglas especiales para cierre mensual y Cron

- No crear archivos nuevos de base de datos ni duplicar tablas completas cada mes.
- El cierre genera snapshots/reportes inmutables a partir de los movimientos persistidos y un `cutoff_at` explícito.
- El cierre debe ser idempotente por periodo y compañía/negocio.
- El periodo cerrado no debe aceptar modificaciones retroactivas silenciosas; utilizar ajustes autorizados y mantener el cierre original identificable.
- Proporcionar opción de cierre manual autorizado y un job programado de respaldo.
- Vercel Cron invoca una Function; no es un proceso persistente.
- Los planes Hobby de Vercel permiten Cron diario y la precisión puede variar dentro de la hora programada; no prometer un cierre exactamente a las 00:00 en ese plan. Si el negocio exige precisión de minuto, verificar el plan y sus límites actuales (Pro o superior según documentación vigente).
- El cron debe llamar una función SQL idempotente que calcule el corte del mes anterior con su zona horaria, no usar el instante de ejecución como límite contable.

## 13. Migración de datos desde Excel

La migración se realizará únicamente cuando los archivos fuente estén disponibles y se hayan revisado.

1. Inventariar archivos y hojas existentes.
2. Mapear columnas al modelo nuevo.
3. Normalizar SKU, marcas, modelos, categorías y unidades.
4. Detectar duplicados e inconsistencias.
5. Validar cantidades y costos con el encargado.
6. Importar saldos iniciales como movimientos de apertura identificados, no como ventas/compras históricas ficticias.
7. Importar saldos de cartera abiertos con documento de origen y fecha conocida.
8. Validar un conteo físico y conciliación.
9. Conservar los archivos originales como evidencia histórica fuera de las operaciones normales del sistema.

No inventar datos ni inferir movimientos históricos que no estén en los archivos. Crear scripts de importación reproducibles y reportes de errores.

## 14. Variables de entorno

Crear `.env.example` sin valores reales. Como mínimo contemplar:

```dotenv
# Frontend (públicas; se empaquetan en el navegador)
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
VITE_API_BASE_URL=/api/v1

# Backend (solo Vercel Functions)
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=
APP_TIMEZONE=America/Mexico_City
APP_CURRENCY=MXN
APP_ENV=development

# Configuración adicional de Supabase CLI / migraciones, si corresponde
# SUPABASE_DB_URL=
# CRON_SECRET=
```

No exponer la contraseña SQL, service-role/secret key, JWT secret ni tokens de terceros. `VITE_*` nunca debe contener un secreto.

Validar variables del backend al iniciar cada handler/configuración sin romper el build si las variables de runtime no están presentes en un entorno de compilación estática. Mensajes de error deben indicar el nombre de la variable faltante, nunca su valor.

## 15. Convenciones de código

- TypeScript estricto; evitar `any`. Si es inevitable, justificarlo y limitarlo.
- Preferir nombres de dominio en inglés en código/DB y textos de interfaz en español.
- Usar `camelCase` en TypeScript, `PascalCase` en componentes y `snake_case` en PostgreSQL.
- Componentes pequeños y orientados a una responsabilidad.
- Separar presentación, hooks, acceso API y reglas de dominio.
- No mezclar consultas Supabase directamente dentro de componentes visuales.
- Mantener los servicios de dominio independientes de Vercel Request/Response.
- Validar entradas con Zod en el borde de API.
- Usar enums/constantes compartidos donde eviten errores de escritura.
- No duplicar cálculos de importes en distintos módulos.
- Manejar errores de forma tipada; no usar `catch {}` silencioso.
- No dejar `TODO`, datos mock o botones sin acción en funcionalidades declaradas como terminadas.
- No utilizar localStorage como fuente de verdad para datos operativos.
- No utilizar fechas locales ambiguas; transportar ISO 8601 y aplicar zona horaria del negocio.
- Mantener funciones cortas, nombres expresivos y comentarios para reglas de negocio no obvias.

## 16. Pruebas obligatorias de negocio

Crear pruebas automatizadas para los siguientes escenarios antes de considerar terminadas las fases que los implementan:

1. Dos usuarios intentan vender la última unidad simultáneamente: solo una operación puede confirmarse.
2. Reintentar la misma petición de venta con idéntica `Idempotency-Key`: no crea segunda venta ni segundo movimiento.
3. Venta por cantidad descuenta exactamente esa cantidad.
4. Venta serializada exige serie disponible y la marca como vendida.
5. Venta a crédito genera saldo pendiente correcto.
6. Venta mixta registra tender y cuenta por cobrar por el saldo restante.
7. Registrar abono parcial actualiza saldo y no registra una segunda venta.
8. Un casco como descuento no se registra de nuevo como tender.
9. Un casco como pago en especie no se contabiliza como efectivo.
10. Recepción independiente de casco no altera el total de ventas ni pagos.
11. No se puede asignar un casco a dos órdenes.
12. Finalización de reconstrucción consume casco/materiales y genera producto terminado atómicamente.
13. Cancelación genera movimientos inversos sin borrar el original.
14. Usuario sin permiso no puede ajustar inventario ni consultar utilidad.
15. Usuario asignado a un almacén no consulta/modifica stock de otro sin permiso.
16. RLS deniega accesos anónimos y accesos no autorizados.
17. Cierre mensual idempotente conserva corte y no duplica snapshots.
18. Operaciones de dinero conservan centavos con exactitud decimal.

## 17. Criterios de aceptación generales

Una funcionalidad solo se considera lista cuando:

- Tiene modelo de datos y migración revisables.
- Tiene validación de entrada.
- Tiene autenticación/autorización.
- Tiene RLS y privilegios correctos cuando accede a tablas expuestas.
- Maneja estados de carga, vacío, error y éxito en UI.
- Es adaptable a desktop y móvil.
- Tiene pruebas razonables.
- No contiene secretos.
- No introduce operaciones financieras/inventario no transaccionales.
- Está documentada con pasos para ejecutar y verificar.

## 18. Instrucciones de trabajo para Codex

Antes de actuar:

1. Leer este archivo completo y el `README.md` existente.
2. Inspeccionar el repositorio y su estado Git. No borrar ni sobrescribir trabajo previo sin entenderlo.
3. Identificar qué fase está implementada y qué falta. No asumir que el repositorio está vacío.
4. Presentar un plan corto para una tarea grande, pero continuar con la implementación sin pedir confirmaciones sobre decisiones ya establecidas aquí.
5. Si falta una decisión funcional que pueda afectar cálculos contables o migración de datos, documentarla como decisión pendiente y aislarla mediante configuración/estrategia; no inventarla.

Durante la implementación:

- Trabajar en incrementos completos y ejecutables.
- Preferir una funcionalidad vertical de extremo a extremo sobre muchas pantallas sin persistencia.
- Crear migraciones SQL antes de depender de tablas/columnas nuevas.
- Añadir pruebas para cada flujo crítico.
- Ejecutar typecheck, lint, tests y build aplicables después de cambios relevantes.
- Resolver los errores introducidos antes de terminar.
- Actualizar `README.md`, documentación y `.env.example` cuando cambien comandos o configuración.
- No añadir infraestructura externa que contradiga la arquitectura.
- No cambiar el stack acordado sin justificación técnica y una decisión documentada.

Al terminar cada tarea, informar:

1. Qué se implementó.
2. Archivos/carpetas relevantes creados o modificados.
3. Migraciones SQL agregadas.
4. Variables de entorno necesarias (sin valores secretos).
5. Comandos ejecutados y resultados de pruebas.
6. Qué queda pendiente y cualquier decisión que requiera aprobación del propietario.

## 19. Decisiones aún pendientes de aprobación del negocio

Codex debe llevar una lista actualizada en `docs/business-rules/open-decisions.md` y no asumir silenciosamente:

- Método de valuación de inventario para productos por cantidad: costo promedio ponderado o PEPS.
- Criterio/importe para valorar cascos entregados como descuento o pago en especie.
- Método de asignación de mano de obra y costos indirectos de reconstrucción.
- Políticas de crédito, vencimientos, límites y autorización de excepciones.
- Si precios incluyen IVA, tasas aplicables y reglas de redondeo.
- Catálogo de métodos de pago realmente utilizados.
- Cantidad de almacenes/sucursales y permisos físicos por usuario.
- Si se requieren listas de precios por tipo de cliente.
- Requisitos fiscales/CFDI: no implementar emisión fiscal sin definición explícita.
- Formato oficial de ticket, logotipo y datos comerciales.
- Reglas para garantías, devoluciones, mermas y disposición de reciclaje.

Hasta su aprobación, implementar estructuras configurables y pruebas con datos de desarrollo claramente marcados. No presentar resultados financieros como definitivos si alguna regla pendiente altera su cálculo.
