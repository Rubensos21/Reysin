# Prompt inicial para Codex — Sistema Integral de Inventario

Lee primero y cumple íntegramente el archivo `AGENTS.md` ubicado en la raíz del repositorio. Ese archivo contiene la arquitectura aprobada, reglas de negocio, seguridad, estructura y criterios de aceptación. No contradigas sus decisiones.

## Contexto

Vamos a desarrollar un sistema web integral para administrar un almacén que comercializa acumuladores, llantas, filtros y otros productos. Debe reemplazar los Excel mensuales y centralizar inventario comercial, cascos usados, baterías reconstruidas, compras, ventas, cartera, abonos, caja, gastos, utilidad, reportes y usuarios.

Decisiones tecnológicas confirmadas:

- React + Vite + TypeScript para frontend.
- Node.js + TypeScript con Vercel Functions para backend.
- Supabase administrado directamente desde Supabase para PostgreSQL, Auth, Realtime y Storage.
- shadcn/ui + Tailwind CSS para UI.
- pnpm para paquetes y workspaces.
- Vercel para desplegar frontend y funciones.

No uses Express, NestJS, Supabase Edge Functions ni otro servicio de hosting. No introduzcas una base de datos distinta de Supabase PostgreSQL.

## Objetivo de esta primera ejecución

No intentes construir todos los módulos del negocio en una sola respuesta. Prepara una base de proyecto limpia, funcional y desplegable, y deja implementada la primera vertical técnica mínima de autenticación/health check/configuración sin simular funcionalidades que todavía no existen.

## Instrucciones de ejecución

### 1. Inspección

1. Inspecciona todos los archivos relevantes y el estado Git antes de modificar el repositorio.
2. Si ya existe una aplicación o estructura, reutiliza lo válido y evita sobrescribir trabajo del usuario.
3. Verifica Node.js y pnpm disponibles y usa versiones estables compatibles. Configura Node.js 24.x para Vercel.
4. Lee `AGENTS.md` completo.

### 2. Estructura inicial

Configura el monorepo pnpm respetando la estructura de `AGENTS.md`:

- `apps/web`: React + Vite + TypeScript.
- `api`: Vercel Functions Node.js.
- `src/server`: lógica de servidor compartida, sin handlers de Vercel.
- `packages/contracts`: contratos/schemas compartidos si aporta valor real.
- `supabase/migrations`: migraciones SQL versionadas.
- `supabase/tests`: pruebas RLS/SQL.
- `docs`: arquitectura, reglas y decisiones.

No crees decenas de archivos vacíos solo para completar el árbol. Agrega los módulos conforme se implementen.

### 3. Frontend

1. Inicializa Vite con plantilla React + TypeScript.
2. Configura TypeScript estricto.
3. Instala y configura shadcn/ui con su guía vigente para Vite y la versión actual compatible de Tailwind CSS. Usa el CLI oficial `shadcn` y deja `components.json` correctamente configurado.
4. Configura alias `@/` de forma consistente en Vite y TypeScript.
5. Instala únicamente las dependencias necesarias para el primer incremento: Supabase JS, React Router, TanStack Query, Zod, React Hook Form y lucide-react, además de shadcn y herramientas de calidad que correspondan.
6. Crea un layout administrativo responsive con sidebar, header, área de contenido, navegación y página de inicio. El diseño debe ser profesional, sobrio, claro y en español.
7. Crea una pantalla de inicio de sesión conectada a Supabase Auth. No simules autenticación local ni hardcodees usuarios.
8. Implementa protección de rutas en frontend como conveniencia visual, sabiendo que la autorización real vive en API/RLS.
9. Implementa estados de carga, error, sesión no iniciada y acceso denegado.

### 4. Backend Vercel Functions

1. Crea `api/health.ts` con un endpoint GET que confirme que la Function responde y retorne un JSON mínimo con estado y versión de API. No expongas secretos ni detalles internos.
2. Crea `api/v1/auth/me.ts` para validar un bearer token Supabase y devolver el perfil/roles/permisos mínimos del usuario autenticado, una vez creada la migración necesaria.
3. Crea infraestructura compartida dentro de `src/server`: parseo de bearer token, creación de cliente Supabase por petición, verificación de usuario, autorización por permisos, validación Zod, errores HTTP y respuestas consistentes.
4. No uses `app.listen()`, Express ni estado global como fuente de verdad.
5. Mantén cada handler de `/api` delgado y delega al módulo correspondiente.
6. Todas las operaciones de negocio deben validar token y permisos desde el servidor, no confiar en valores del cliente.

### 5. Supabase

1. Prepara Supabase CLI y `supabase/config.toml`.
2. Crea migraciones iniciales pequeñas para perfiles, roles, permisos y asignación de roles, vinculadas a `auth.users`.
3. Activa RLS en todas las tablas creadas y configura grants/policies mínimos; no basta con activar RLS sin revisar grants.
4. Incluye las pruebas de acceso permitido y denegado.
5. Define el cliente de navegador con `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`.
6. Define el cliente backend de alcance por petición usando `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` y el JWT del usuario para respetar RLS.
7. La `SUPABASE_SECRET_KEY` solo puede usarse en servidor para una tarea administrativa justificada; no incluirla en frontend, `VITE_*`, archivos de ejemplo con valor real ni logs.
8. No inventes URL, keys ni contraseñas. Si no hay credenciales, deja `.env.example`, validación clara y pasos en README.
9. No realices cambios de esquema directamente sin migración SQL versionada.

### 6. Despliegue Vercel

1. Configura la raíz del proyecto Vercel en la raíz del repositorio para que el directorio `/api` sea reconocido.
2. Configura el build de `apps/web` y el directorio de salida correspondiente (`apps/web/dist`).
3. Configura Vercel Functions Node.js 24.x.
4. Verifica que las rutas `/api/*` no sean capturadas por el fallback SPA.
5. Configura variables de entorno documentadas para Development, Preview y Production, sin escribir secretos reales en Git.
6. No dependas de un servidor Node persistente ni de procesos que deban permanecer vivos.
7. Documenta cómo conectar el repositorio a Vercel y cómo conectar el proyecto Supabase creado directamente en Supabase.

### 7. Calidad

Crea scripts pnpm para:

- `dev` (frontend local).
- `build`.
- `typecheck`.
- `lint`.
- `test`.
- `format` o `format:check`.
- comandos Supabase para validar/aplicar migraciones cuando proceda.

Ejecuta typecheck, lint, tests y build. Resuelve los errores introducidos. Comprueba que `api/health` es detectable por Vercel o documenta cómo validarlo mediante Preview.

### 8. Documentación

Crea o actualiza:

- `README.md`: propósito, stack, requisitos, instalación local, variables de entorno, comandos, Supabase, despliegue Vercel y estado de fases.
- `docs/architecture/overview.md`: diagrama y responsabilidad de cada capa.
- `docs/business-rules/open-decisions.md`: decisiones de negocio pendientes según AGENTS.md.
- `.env.example`: solamente nombres de variables, sin secretos reales.
- `AGENTS.md`: conservar las reglas entregadas; solo modificarlo si se detecta contradicción real y documentar el cambio.

## Restricciones

- No generar datos de inventario reales ni usuarios/contraseñas de ejemplo en producción.
- No implementar cálculos financieros aproximados con `number`.
- No modificar stock directamente desde componentes React.
- No crear ventas, pagos, abonos o reconstrucciones mediante múltiples llamadas independientes que puedan quedar a medias.
- No crear funcionalidades de botones que solo muestren alertas o datos simulados.
- No usar la secret key de Supabase en el navegador.
- No usar una variable local/in-memory como bloqueo de stock.
- No prometer ejecución exacta a medianoche de Vercel Cron en Hobby; documentar límites del plan y usar una función SQL idempotente para cierres.
- No agregar integración fiscal CFDI, facturación electrónica, contabilidad formal o multiempresa sin requisitos aprobados.
- No borrar archivos existentes sin justificarlo.

## Entrega de esta ejecución

Al finalizar, proporciona un resumen preciso con:

1. Estructura creada y decisiones implementadas.
2. Dependencias principales instaladas.
3. Migraciones y políticas RLS creadas.
4. Endpoints disponibles.
5. Variables que el propietario debe completar en local y Vercel.
6. Pasos para crear/vincular el proyecto Supabase y desplegar desde Vercel.
7. Comandos ejecutados y resultados de build, typecheck, lint y pruebas.
8. Pendientes concretos para comenzar la Fase 1 del inventario.

Empieza inspeccionando el repositorio y luego implementa. No te limites a devolver un plan: realiza los cambios en los archivos del proyecto.
