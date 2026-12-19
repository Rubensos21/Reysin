# Plan de migración integral del libro Reysin

**Fuente:** `INVENTARIO NOV 2026 REYQUIN.xlsx`  
**Estado al 4 de diciembre de 2026.** Las diez hojas están cargadas en ReysinDesarollo como libro editable con historial. El plan que sigue documenta la propuesta anterior de convertir las hojas a módulos de negocio. Para el flujo vigente consulta [Operación de las hojas](../operations/hojas-reyquin.md).

## Objetivo

Conservar los procesos que el cliente ya conoce (capturar existencias, ventas, compras, pagos y caja) mientras se trasladan a pantallas guiadas y a registros transaccionales. El Excel se conserva como fuente de auditoría; la aplicación debe tener un solo saldo vigente y no recalcular documentos históricos con reglas nuevas.

## Cobertura actual y destino

| Hoja                   | Contenido y destino en el sistema                                                             | Estado y tratamiento requerido                                                                                                                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INVETARIO`            | Catálogo, precios de referencia, existencias y movimientos históricos → Catálogo e Inventario | Vista previa parcial de catálogo. Los bloques de periodos no son importables como saldo sin resolver fechas, almacenes y duplicados. Migrar el saldo de apertura como movimiento auditado, no como edición directa. |
| `CQ`                   | Inventario/estado de baterías y ventas CQ → Inventario, Ventas y reportes de margen           | Sin módulo CQ. Separar sus dos secciones; conservar valores y fórmulas de origen. La fórmula de utilidad reportada tiene inconsistencias documentadas.                                                              |
| `CARTERA`              | Clientes, documentos de deuda y abonos → Clientes y Cuentas por cobrar                        | Sin módulo. Los bloques paralelos necesitan reconstrucción de clientes, cargos, pagos y aplicaciones. No inventar la asignación de abonos a notas.                                                                  |
| `CASCO`                | Recepción, clasificación y movimientos de cascos → Recuperación                               | Sin módulo. Importar cada evento con fecha y referencia si están explícitas; conciliar existencias contra las otras hojas para evitar doble conteo.                                                                 |
| `CONSECUTIVO DE NOTAS` | Notas y partidas → Ventas, pagos, crédito y devoluciones                                      | Sin módulo. Agrupar partidas continuadas, resolver folios repetidos y campos faltantes, preservando fila/hoja original.                                                                                             |
| `CORTE DE CAJA`        | Entradas, salidas, saldo y cortes → Caja y gastos                                             | Sin módulo. Conservar orden original y filas sin fecha. Confirmar el movimiento con fecha 2026-11-30 antes de definir corte.                                                                                        |
| `PRECIOS LLANTERAMA`   | Listas y reglas de precio → Catálogo/listas de precios                                        | Sin módulo de precios. Mapear por separado fórmulas 35%/7%/casco/IVA y referencia YURI; no elegir una como precio vigente automáticamente.                                                                          |
| `Hoja2`                | Catálogo de filtros y referencias de precio/stock → Catálogo e Inventario                     | Vista previa parcial. Los valores derivados y factores quedan como evidencia; requieren decidir precio y existencia inicial.                                                                                        |
| `Hoja1`                | Catálogo de baterías LTH/AMERICA y referencias de precio → Catálogo e Inventario              | Vista previa parcial. Bloques paralelos y precios múltiples; no hay un precio de venta inequívoco.                                                                                                                  |
| `Hoja3`                | Catálogo de baterías e inventario → Catálogo e Inventario                                     | Vista previa parcial. IVA/base inconsistentes en algunas filas; conciliar con `INVETARIO` antes de sumar existencias.                                                                                               |

## Estado del producto

El proyecto tiene pantallas funcionales de catálogo, inventario, compras/proveedores y usuarios. La vista **Importar catálogo** analiza solo `INVETARIO`, `Hoja1`, `Hoja2` y `Hoja3`, marca coincidencias SKU y no escribe registros. El esquema ya contempla movimientos inmutables e inventario por cantidad, serie o lote. Todavía no existen los módulos transaccionales para ventas/notas, clientes, cartera/abonos, caja/gastos, cascos ni reconstrucción; por eso no se deben cargar esas hojas a tablas improvisadas.

## Secuencia de entrega

1. **Captura fiel de las diez hojas:** extender la vista previa para todas las hojas y guardar por fila la coordenada, valor visible, fórmula y valor almacenado. Mostrar incidencias por fila, permitir búsqueda y exportar un reporte de conciliación. No escribir datos.
2. **Operación familiar:** completar pantallas de ventas tipo nota, clientes y cuenta corriente, entrada/salida de caja y recepción/clasificación de cascos. Mantener nombres y secuencia de captura conocidos, con autocompletado y valores por defecto solo cuando estén aprobados. El usuario siempre confirma almacén, pago/fiado y tratamiento de casco.
3. **Reglas y conciliación:** decidir faltantes listados en `open-decisions.md`; comparar conteos, ventas, cartera, cascos y caja contra el libro y aprobar diferencias con hoja/fila como evidencia.
4. **Carga histórica controlada:** preparar paquete de importación con huella SHA-256, errores y totales por hoja; vista de cambios; carga idempotente y atómica por dominio; guardar hoja/fila de origen en cada registro importado; registrar usuario, hora y resumen de la importación. Ejecutar primero como previsualización, luego solicitar confirmación antes de escribir en Supabase.
5. **Arranque diario:** elegir fecha/hora de corte, aprobar inventario inicial, cartera abierta, caja inicial y saldos de cascos; entrenar con procesos de prueba aislados y retirar el Excel como fuente de operación solo después de conciliar.

## Decisiones que bloquean la carga definitiva

- Fecha/hora de corte y tratamiento de filas del 2026-11-30.
- Resolución de folios repetidos y partidas de notas que heredan folio/fecha/cliente.
- Asignación de abonos a clientes/documentos y saldo de cartera a la fecha de corte.
- Qué lista/cálculo es el precio de venta vigente para baterías, filtros y llantas; IVA y redondeo.
- Cruce de existencias entre `INVETARIO`, `Hoja3`, `CQ` y `CASCO`, además del número y nombre de almacenes.
- Tratamiento de movimientos de caja sin fecha y saldo inicial del corte.
- Interpretación de utilidad de CQ, valoración de cascos, política de costos y devoluciones.

No se generarán saldos, clientes o documentos faltantes por inferencia silenciosa. Los casos ambiguos deben quedar como errores para revisión, no como datos inventados.

