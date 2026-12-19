# Operación de las hojas de Reyquin

## Captura diaria

En **Inicio**, elige una de las diez **Hojas de Reyquin**. Si tienes permiso de edición verás **Captura**. Selecciona la operación y completa los campos. Revisa el resumen automático antes de pulsar **Guardar**. **Ver en la hoja** abre la página del registro guardado.

| Hoja                 | Qué registrar                                            | Resultado                                                                                                     |
| -------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| INVENTARIO           | Compra, venta, devolución o alta de producto por sección | Existencias del bloque y finales. En altas, IVA, precio y valor.                                              |
| CQ                   | Batería o venta                                          | Total, costo y utilidad según la hoja.                                                                        |
| CARTERA              | Cliente, cargo o abono                                   | Saldo de la nota y subtotales previstos en la hoja. Para abonar elige primero el cliente y la nota pendiente. |
| CASCO                | Entrada o salida por grupo y bloque                      | Existencias del bloque y finales.                                                                             |
| CONSECUTIVO DE NOTAS | Una nota con hasta 25 productos                          | Venta, costo y utilidad de todas las líneas.                                                                  |
| CORTE DE CAJA        | Ingreso o egreso, concepto y referencias                 | Saldo anterior y actualizado.                                                                                 |
| PRECIOS LLANTERAMA   | Alta o actualización de precio                           | Descuentos del 35 % y 7 %, casco, IVA, precio Yuri y factor.                                                  |
| Hoja1                | Modelo y par de precios de LTH o América                 | Conserva ambos precios independientes.                                                                        |
| Hoja2                | Filtro o aditivo con IVA, referencia y existencia        | Base, IVA y precio sugerido.                                                                                  |
| Hoja3                | Producto por sección desde precio con o sin IVA          | Base, IVA e importe final.                                                                                    |

Los bloques siguen el orden de las columnas del archivo, incluso cuando se repite un día. En INVENTARIO la primera fórmula omite la devolución. Solo se ofrecen devoluciones desde el segundo bloque. En CQ el total copia el precio sin multiplicarlo por la cantidad y la utilidad resta el costo dos veces. Confirma estas reglas con el responsable antes de usarlas para tomar decisiones.

**Descargar Excel** en Inicio o en cualquier hoja genera una copia de las diez hojas con los cambios guardados. Se conserva el nombre original «INVETARIO» dentro del archivo. Las modificaciones a la copia se quedan en esa copia. El libro contiene información de caja y cartera, así que compártelo solo con personas autorizadas.

Si otra persona guarda primero, usa **Actualizar formulario** y revisa el cliente, periodo e importes. Al actualizar, cambiar de operación o salir de la hoja se descartan los datos sin guardar. Ante un error de red puedes repetir el mismo envío sin duplicarlo.

## Consulta y edición avanzada

En Inicio, abre **Hojas de Reyquin** y elige el nombre que usabas en Excel. En **Ver hoja**, la búsqueda por columna conserva el orden de captura. En CARTERA, buscar un cliente en «Todas» incluye las filas de su grupo. Al pasar el puntero sobre un resultado se muestra la fórmula.

**Editar** abre la fila. **Insertar debajo** añade un registro dentro del grupo y **Agregar al final** continúa la hoja. Para un registro nuevo elige como modelo una fila con el mismo tipo de operación. Revisa las fórmulas que se copian y captura los datos. En columnas que combinan folios, fechas, precios y encabezados, el selector permite elegir el tipo de cada valor. Guarda la fila completa. Si otra persona guardó antes, actualiza la hoja y revisa los cambios.

**Historial de cambios** muestra los valores anteriores y nuevos y la posición de las inserciones. Las fórmulas se calculan en la API con aritmética decimal sobre la versión guardada. Las referencias circulares de origen conservan su valor de Excel. El sistema reproduce los errores de cálculo guardados en CASCO.

El permiso `workbook.read` da acceso a las diez hojas, incluidas cartera y caja. Para modificar filas también se requiere `workbook.edit`. La migración concede ambos al rol administrador del sistema. Los módulos previos de inventario y compras conservan sus propios documentos. Para operar con el libro importado, captura cada operación una vez en la hoja correspondiente.

## Importación

La carga inicial se realizó en el proyecto de desarrollo `miycsohjfseksxvjxogt`. La herramienta de administración `node scripts/import-reyquin.mjs "ruta al libro.xlsx"` valida los resultados del archivo y muestra los conteos. Un segundo argumento permite generar el SQL de carga en una ruta privada fuera del código publicado. Ese archivo contiene los datos comerciales. La importación usa una transacción, comprueba la huella del original y conserva los cambios posteriores al repetir el mismo archivo.

La verificación de edición e inserción contra el libro importado está en `tests/integration/workbook-transactions.sql`. Se ejecuta sobre desarrollo con el CLI de Supabase y revierte todos sus cambios. Las solicitudes ordinarias de la aplicación pasan por `GET /api/v1/workbook` y `PATCH /api/v1/workbook` con la sesión del usuario.

## Plantilla y comprobaciones

Después de las migraciones y la importación, ejecuta `node scripts/reyquin-template.mjs "ruta al libro.xlsx" "ruta privada de salida.sql"` y aplica el SQL en el mismo proyecto con una cuenta de administración. El archivo temporal contiene el libro completo. Usa una ubicación privada fuera del despliegue y elimínalo después. Solo se acepta la plantilla cuya huella SHA-256 coincide con las diez hojas. Desarrollo ya tiene esta plantilla.

La API ofrece los formularios en `GET /api/v1/workbook?view=capture&name=...` y la descarga en `GET /api/v1/workbook?view=export`. La vista previa y el guardado pasan por `POST /api/v1/workbook`. El servidor valida los campos, genera las fórmulas y comprueba la revisión. El guardado usa `Idempotency-Key` y una sola transacción para todas las filas. La descarga lee una instantánea de las diez hojas y reutiliza el paquete XLSX original.

Con `REYQUIN_SOURCE` apuntando al libro original, `pnpm test` incluye la prueba de captura y reapertura de las diez hojas en memoria. Sin esa variable se omite esa prueba. `tests/integration/workbook-captures.sql` comprueba permisos, reintentos, revisión, escritura atómica y plantilla en desarrollo con reversión al finalizar.
