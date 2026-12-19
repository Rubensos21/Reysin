# Decisiones de negocio pendientes

Estas decisiones pueden cambiar valuación, saldos, documentos o permisos. No se deben asumir al implementar funciones sensibles.

- [ ] Método de valuación de inventario por cantidad: promedio ponderado o PEPS.
- [ ] Criterio e importe para valorar cascos recibidos como descuento o pago en especie.
- [ ] Asignación de mano de obra y costos indirectos de reconstrucción.
- [ ] Políticas de crédito, vencimientos, límites y autorizaciones excepcionales.
- [ ] Si precios incluyen IVA, tasas aplicables y reglas de redondeo.
- [ ] Métodos de pago que se usan en la operación.
- [ ] Número de almacenes/sucursales y alcance por usuario.
- [ ] Listas de precios por tipo de cliente.
- [ ] Requisitos CFDI; no se implementará emisión fiscal sin definición explícita.
- [ ] Diseño del ticket/recibo y datos comerciales.
- [ ] Reglas de garantías, devoluciones, mermas y disposición de reciclaje.
- [ ] Política formal de primer administrador y control de doble aprobación para cambios privilegiados.
- [ ] Confirmar el cálculo de utilidad de CQ: el libro calcula el total como precio unitario (`K=J`) sin multiplicar la cantidad y luego resta costo dos veces en la fórmula observada de utilidad (`N=M-L`, cuando `M=K-L`).
- [ ] Definir qué columnas de `PRECIOS LLANTERAMA` son precios de referencia vigentes; el bloque de 35%/7%/casco/IVA y la columna `YURI` producen rutas de cálculo distintas y hay referencias adicionales sin encabezado.
- [ ] Aprobar cómo reconstruir notas de venta con partidas que omiten fecha/folio/cliente y cómo tratar folios repetidos antes de migrar.
- [ ] Aprobar vínculo de pagos de cartera a notas y tratamiento de movimientos de caja sin fecha; no derivar fechas ni asignaciones automáticamente.

No se han creado productos, saldos ni asignaciones de usuario de desarrollo. Las migraciones crean datos estructurales de roles/permisos, pero no datos operativos ficticios.

## Reglas operativas implementadas para Fase 1

- `products.minimum_stock` se compara contra la existencia agregada del producto dentro de cada almacén visible para el usuario. La alerta no combina almacenes.
- Una orden de compra no incrementa el inventario; cada recepción parcial/final se registra por partida y actualiza saldo, movimiento, estado de compra y auditoría dentro de la misma transacción.
- El costo unitario de compra se conserva como snapshot informativo. No calcula costo promedio, valuación contable ni utilidad hasta que se apruebe el método de costeo.
- `inventory_operator` puede recibir compras, pero no crear órdenes ni administrar proveedores. Los permisos específicos se validan también en API y SQL.
