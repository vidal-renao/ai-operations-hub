# Revisión del origen de SheetJS

Revisión local del 2026-11-29 para H-07. El parser actual utiliza `xlsx@0.18.5`, con los avisos `GHSA-4r6h-8v6p-xvw6` y `GHSA-5pgg-2g8v-p4x9`. La consulta al registro npm sigue devolviendo 0.18.5 como versión publicada del paquete `xlsx`.

El contrato de extracción existente es síncrono. Produce bloques CSV por hoja, conserva nombres y orden de hojas, usa el texto formateado de las celdas y devuelve el número de hojas. Tanto la extracción de documentos como los fixtures usan la API de SheetJS. Estos consumidores necesitan pruebas de documentos reales antes de sustituir el parser.

Se comprobó el acceso a la distribución oficial candidata `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` y a las instrucciones oficiales `https://docs.sheetjs.com/docs/getting-started/installation/nodejs/`. Ambos destinos respondieron mediante el proxy con HTTP 403. La distribución no pudo descargarse ni verificarse en esta máquina.

El repositorio oficial de GitHub consultado no devolvió tags `v0.20.2` o `v0.20.3`. El package.json visible en su rama master declara 0.18.12. Esa copia sigue siendo anterior a las correcciones de los avisos. La ausencia de tags en esa consulta tampoco demuestra disponibilidad de una distribución corregida por GitHub.

Se inspeccionaron como alternativas `read-excel-file@9.3.20` y `exceljs@4.4.0` mediante metadata de npm. `read-excel-file` implica cambiar la interfaz asíncrona y verificar la representación de fechas, números, fórmulas almacenadas y CSV. ExcelJS añade otro árbol de parsers y ZIP que requiere auditoría propia. La revisión de metadata no valida equivalencia ni seguridad completa de esas alternativas.

La actualización de XLSX queda pendiente de acceso verificable a la fuente oficial o de una sustitución probada. Para reintentar la distribución oficial hacen falta los destinos `cdn.sheetjs.com` y `docs.sheetjs.com` en la política de red del entorno. Después se debe fijar el artefacto con integridad en el lockfile, conservar verificación TLS y ejecutar pruebas de extracción multihoja, CSV, formatos y contenido calculado almacenado. También debe repetirse la auditoría del árbol resultante.

El paquete y el parser actuales conservan los avisos mencionados. Esta revisión no declara resuelto H-07 para archivos Excel.
