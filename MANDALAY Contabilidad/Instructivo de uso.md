# Instructivo de uso · MANDALAY Contabilidad

**Evento:** Mandalay Riviera Maya  
**Versión del instructivo:** 1.0 · 4 de octubre de 2026  
**Dirigido a:** Dirección, Contraloría, Tesorería, Compras, Comercial y Auditoría.

Este instructivo corresponde al software instalado en `Escritorio/Mandalay/05_Contabilidad/MANDALAY Contabilidad`. Se elaboró revisando su documentación, pantallas definidas y código de operación. No se capturaron operaciones ni se modificó la base para prepararlo. Los botones disponibles dependen del rol y del estado de cada documento.

## 1. Inicio rápido

1. Abre la carpeta **MANDALAY Contabilidad**.
2. Haz doble clic en **Abrir contabilidad.command**.
3. Mantén abierta la ventana de Terminal que inicia el servidor.
4. Entra a [http://localhost:5180](http://localhost:5180).
5. Si aparece **Primer uso**, crea la cuenta de Dirección / CFO. Si ya existe, introduce usuario y contraseña.
6. Revisa **Control → Configuración** antes de registrar operaciones.
7. Crea usuarios individuales en **Control → Usuarios y roles**.
8. Consulta **Inicio → Panel ejecutivo** para identificar pendientes y alertas.

**Para practicar:** abre **Abrir demo.command** y entra a `http://localhost:5181`. La demo contiene datos ficticios y permite elegir un rol sin contraseña. Usa una base distinta de la principal.

**Para terminar:** pulsa **Salir** en la barra superior. Cuando ya nadie use el sistema, cierra la ventana de Terminal del servidor o presiona Control+C en ella. Cerrar solamente la pestaña del navegador no apaga el servidor.

## 2. Primer acceso y usuarios

### Crear la cuenta inicial

En **Crea la cuenta de Dirección / CFO**:

1. Escribe el nombre completo de la persona responsable.
2. Elige un usuario de 3 a 32 caracteres; admite letras, números, punto, guion y guion bajo.
3. Introduce una contraseña de al menos 10 caracteres, combinando letras y números.
4. Repite la contraseña y pulsa **Crear y entrar**.

### Crear las cuentas del equipo

Desde Dirección, entra a **Control → Usuarios y roles → Nuevo usuario**. Captura nombre, usuario, rol y contraseña inicial. Cada persona puede cambiarla mediante el ícono de llave de la barra superior. Para modificar un usuario, abre su fila; allí puedes cambiar el rol, su estado activo o su contraseña.

| Rol | Uso principal |
|---|---|
| Dirección / CFO | Configuración, usuarios, supervisión y aprobaciones según las reglas del sistema. |
| Contraloría | Contabilidad, fiscal, revisión de operaciones y aprobaciones dentro de sus facultades. |
| Tesorería | Bancos, conciliación, flujo y liberación de pagos; aprobación de la primera banda. |
| Compras / Cuentas por pagar | Proveedores, órdenes de compra, facturas y solicitudes de pago. |
| Comercial / Ventas | Ventas, patrocinios y otros ingresos. |
| Auditoría | Consulta en modo de solo lectura. |

**Regla de operación:** quien solicita una operación no puede aprobarla ni liberar su propio pago. Se necesitan usuarios distintos para completar esos pasos. Tener el rol de Dirección no elimina esta separación.

La sesión dura 12 horas. Cinco intentos de acceso fallidos provocan un bloqueo temporal de 15 minutos.

## 3. Configuración antes de operar

Entra a **Control → Configuración** y revisa cada pestaña:

| Pestaña | Qué revisar |
|---|---|
| Evento y SPV | Nombre, edición, días, fechas, sede, municipio y estado; razón social, RFC, régimen y domicilio de la entidad responsable. |
| Evento y SPV · escenario | Escenario presupuestal activo: Conservador, Base o Upside. |
| Impuestos y comisiones | Tasas y retenciones configuradas, comisiones de cobro y notas del asesor. |
| Facultades y liquidez | Bandas de autorización y liquidez mínima. |
| Financiamiento | Capital preferente, términos de distribución y línea de capital de trabajo. |
| Gates | Estado de los hitos y condiciones de autorización del proyecto. |
| Integraciones y respaldos | Comparación del catálogo web, exportación del libro y copias de seguridad. |

Pulsa **Guardar** en la sección que hayas modificado. Revisa también **Contabilidad → Catálogo de cuentas**, **Centros y códigos de costo**, **Egresos → Proveedores** y **Tesorería → Bancos y conciliación**.

Los presupuestos, artistas, patrocinios y términos precargados son datos de planeación. Verifica contratos y documentos antes de tratarlos como compromisos firmes. Las tasas mostradas por el software son parámetros de su modelo: su validación corresponde al asesor fiscal.

## 4. Cómo moverse por el sistema

El menú lateral organiza los módulos en Inicio, Ingresos, Egresos, Tesorería, Contabilidad, Fiscal, Reportes y Control. En una ventana estrecha, el botón **Menú** despliega las secciones.

- Abre una fila para consultar o editar su detalle cuando la tabla lo permita.
- Usa los filtros de fecha y pulsa **Filtrar** o **Aplicar** cuando aparezcan.
- Revisa el mensaje de confirmación después de guardar.
- La ausencia de un botón puede deberse a permisos, estado del documento o separación de funciones.
- El ícono de sol cambia el tema; la llave cambia la contraseña; **Salir** termina la sesión.

En **Panel ejecutivo** revisa el pronóstico, caja disponible, boletaje, patrocinio, presupuesto y alertas. Un pronóstico no equivale a dinero recibido. En **Aprobaciones** consulta las operaciones que requieren revisión.

## 5. Registrar ingresos

### Boletaje y ventas

1. Entra a **Ingresos → Boletaje** o **Registro de ventas**.
2. Pulsa **Registrar venta**.
3. Selecciona producto y, cuando corresponda, fase de venta.
4. Captura cantidad, fecha, canal y forma de pago.
5. Revisa el precio unitario con IVA y la comisión. Si no capturas comisión, se usa la configurada para el canal.
6. Agrega cliente, referencia externa y, si aplica, día del evento, zona y RFC.
7. Pulsa **Registrar venta** y verifica el folio y su póliza.

Las formas de pago incluyen tarjeta, efectivo, cashless y transferencia. No registres otra vez una venta que ya se importó. Las cortesías se administran en la pestaña correspondiente de Boletaje; no deben confundirse con cobros.

**Importación CSV:** utiliza la opción de importación de Boletaje. El archivo admite columnas como `fecha, canal, sku, cantidad, precio_unitario, metodo_pago, referencia, cliente, correo, rfc, zona, dia_evento, comision`. El SKU debe existir. Si una fila tiene error, no se importa el lote; corrige el archivo y vuelve a intentarlo. Conserva referencias que permitan detectar duplicados.

**Órdenes del sitio:** en **Órdenes del sitio web**, pega el JSON de órdenes pagadas y pulsa **Registrar**. El sistema omite sesiones ya registradas. La recepción automática necesita configuración técnica adicional; abrir el software no la activa.

**Reembolso:** localiza la venta y pulsa **Reembolso**. Captura importe, fecha y motivo; identifica si es contracargo y si procede regresar inventario. Verifica el registro resultante. Esta opción contabiliza el reembolso: la devolución efectiva debe gestionarse con el banco o procesador correspondiente. La comisión del procesador no se recupera según el modelo del sistema.

### Patrocinios

1. Entra a **Ingresos → Patrocinios** y abre el patrocinador.
2. Revisa importe, etapa comercial y condiciones del contrato.
3. Usa **Agregar exhibición** para registrar el calendario de cobro.
4. Registra la facturación de cada exhibición y su UUID cuando corresponda.
5. Al recibir dinero, registra el cobro con fecha, cuenta y referencia.
6. Usa **Registrar especie** para aportaciones no monetarias respaldadas por documentación.

Las etapas incluyen pipeline, calificado, propuesta, term sheet, firmado, cobrado y perdido. Una propuesta no es un cobro. Mantén separados el efectivo recibido, las cuentas pendientes y las aportaciones en especie.

### VIP, paquetes, merch, movilidad y alimentos y bebidas

Utiliza el módulo que corresponda al producto. Revisa precio, cupo e inventario antes de vender. En merch registra ajustes y mermas para mantener el inventario. En alimentos y bebidas distingue ventas propias de ventas del operador y registra su liquidación conforme al reporte y contrato.

### Cashless

En **Ingresos → Cashless → Registrar movimiento**, selecciona el tipo: recarga, consumo operador, reembolso, no reclamado, comisión o liquidación. Captura importe, fecha, referencia y, según el caso, operador o cuenta receptora.

Las recargas representan saldo de asistentes pendiente de consumir o devolver. Registra las ventas propias pagadas con cashless mediante el flujo de ventas; evita contabilizar dos veces el mismo consumo. Compara el saldo de asistentes y del proveedor con su reporte. El tratamiento de saldo no reclamado debe estar sustentado en los términos y validación correspondientes.

## 6. Compras, facturas y pagos

### Proveedor

En **Egresos → Proveedores**, revisa nombre, RFC, residencia fiscal y datos bancarios. Verifica la cuenta antes de pagar. Cambiar los datos bancarios elimina su verificación y exige confirmarla de nuevo.

### Orden de compra (OC)

1. Entra a **Egresos → Compras y OCs → Nueva OC**.
2. Captura proveedor, descripción, moneda, importes y código de costo.
3. Revisa la orden y pulsa **Enviar a aprobación**.
4. Otro usuario autorizado la revisa en **Aprobaciones** o en el detalle de la OC.
5. Si se requieren varias firmas, completa todas antes de continuar.
6. Una vez aprobada, usa **Emitir al proveedor** y realiza el envío del documento al proveedor por el canal habitual.
7. Registra la recepción de los bienes o servicios.
8. Captura y vincula la factura correspondiente.

El recorrido es: **OC → aprobación → emisión → recepción → factura → solicitud de pago**. El cruce triple compara OC, recepción y factura. Una excepción requiere autorización y motivo registrado.

### Factura de proveedor

En **Egresos → Facturas de proveedores → Capturar factura**, registra proveedor, fecha, moneda, tipo de cambio si aplica, importes, impuestos, retenciones y UUID. Vincula la OC y recepción cuando corresponda. Revisa la contabilización antes de solicitar el pago.

### Solicitar, aprobar y liberar un pago

1. Solicita el pago desde la factura o el módulo correspondiente. Para impuestos u otros conceptos, usa **Pago de impuesto / otro**.
2. Un usuario distinto revisa beneficiario, concepto, monto, moneda, vencimiento y documentación.
3. Pulsa **Aprobar** o **Rechazar**; registra las firmas que requiera la banda.
4. Tesorería revisa el estado aprobado y los datos bancarios verificados.
5. Realiza la transferencia en el banco conforme al procedimiento del equipo.
6. En **Egresos → Pagos → Liberar**, captura cuenta de salida, fecha real, referencia y tipo de cambio cuando aplique.
7. Pulsa **Liberar y contabilizar** y después concilia el movimiento bancario.

**Alcance del botón:** “Liberar y contabilizar” registra el pago en este software; el código revisado no ejecuta una transferencia bancaria. Usa la referencia de la transferencia efectivamente realizada.

Las bandas iniciales contemplan umbrales de 250 mil, 1 millón, 5 millones y 15 millones de pesos, con acta del Consejo para la banda superior. Consulta la configuración vigente y las firmas que pide cada operación.

### Artistas, permisos y seguros

En **Egresos → Artistas**, revisa garantía, moneda, calendario, tipo de cambio y clasificación fiscal. Confirma la retención antes de pagar. Después de la presentación, Contraloría puede usar **Liquidar (anticipos → gasto)**; esta acción cambia el tratamiento contable de los anticipos.

En **Permisos y seguros**, actualiza la matriz y el soporte de cada trámite. Registra derechos pagados con determinación y recibo oficial.

## 7. Presupuesto y tesorería

### Presupuesto y costos

En **Egresos → Presupuesto y costos**, compara presupuesto, real, comprometido y por ejercer. Mantén actualizado el estimado pendiente mediante **Ajustar “por ejercer”**. Para mover recursos entre líneas usa la solicitud de transferencia presupuestal y su aprobación.

Editar el presupuesto original deja rastro en la bitácora. Usa esa opción para cambios aprobados, conservando el soporte que los justifica. Revisa las alertas de desviación y uso de contingencia.

### Bancos y conciliación

1. Entra a **Tesorería → Bancos y conciliación** y selecciona la cuenta.
2. En **Estado de cuenta**, pulsa **Importar CSV**.
3. Usa un archivo con fecha, descripción, referencia, cargo/abono o importe y, cuando esté disponible, saldo.
4. Pulsa **Conciliar automático**.
5. Revisa las coincidencias y movimientos pendientes; el emparejamiento automático usa importe y cercanía de fecha.
6. Relaciona manualmente las partidas pendientes con el movimiento correcto en libros.
7. Usa **Registrar en el libro** para partidas del banco aún no contabilizadas, como comisiones, con la cuenta adecuada.
8. Explica las diferencias restantes, incluidas partidas en tránsito.

Importar el estado de cuenta no sustituye registrar una venta o un pago. Comprueba si la operación ya existe antes de crear otra. **Traspaso** registra movimientos entre cuentas en libros; el traslado efectivo se realiza en el banco.

### Flujo, capital y tipo de cambio

- **Flujo de efectivo:** consulta las 13 semanas y el plan mensual. Actualiza vencimientos y compromisos para mejorar el pronóstico. Usa **Ajuste manual** solo con una razón documentada.
- **Capital y crédito:** registra fondeos y movimientos según documentación real; los términos precargados pueden ser ilustrativos.
- **Tipos de cambio:** pulsa **Registrar TC** para capturar fecha, moneda, pesos por unidad y fuente. Contraloría usa **Revaluar** para el ajuste de cierre correspondiente.

## 8. Contabilidad y fiscal

Las operaciones generan pólizas automáticamente. Antes de usar **Contabilidad → Pólizas → Nueva póliza**, confirma que el asiento no exista.

Para una póliza manual, captura fecha y concepto, agrega cuentas y líneas, e identifica centros, códigos y referencias aplicables. Revisa que cargos y abonos sean iguales y positivos antes de guardar.

Para corregir una póliza contabilizada, abre su detalle y utiliza la cancelación con fecha y motivo. Se genera una contrapartida. Si proviene de una venta, factura o pago, revisa también el documento de origen: cancelar la póliza no sustituye corregir todo el flujo.

| Pantalla | Qué comprobar |
|---|---|
| Balanza de comprobación | Saldos iniciales, movimientos y finales del período; cuadre de cargos y abonos. |
| Libro mayor | Movimientos y saldo de una cuenta, filtrados por fecha. |
| Catálogo de cuentas | Cuenta y naturaleza correctas; agrupadores validados por el contador. |
| Centros y códigos de costo | Clasificación consistente de compras, facturas y compromisos. |
| IVA y declaraciones | Cobros, pagos, UUIDs y retenciones del período antes de determinarlo. |
| CFDI | Comprobantes registrados y correspondencia con las operaciones. |

**Determinar** genera el cálculo y registros internos del módulo fiscal. Presentar declaraciones y pagar impuestos requiere el procedimiento externo correspondiente. El software no timbra CFDI; el timbrado se realiza mediante el PAC o servicio autorizado. Tampoco calcula nómina. Este instructivo explica el funcionamiento del programa, sin validar tasas ni obligaciones fiscales.

## 9. Reportes y exportación

| Reporte | Para qué usarlo |
|---|---|
| Estado de resultados | Revisar ingresos y gastos devengados del período. |
| Balance general | Revisar activos, pasivos y capital a una fecha. |
| Equilibrio y sensibilidad | Evaluar el resultado del modelo al cambiar supuestos. |
| Inversionistas (waterfall) | Consultar la distribución propuesta según términos configurados. |
| Liquidación post-evento | Revisar conciliaciones, pendientes y efectivo disponible antes de distribuir. |
| Paquete del Consejo | Preparar el resumen de posición financiera y alertas. |

Antes del evento, boletos y patrocinios cobrados pueden aparecer como ingresos diferidos. Por eso el estado de resultados no tiene que coincidir con los cobros del banco.

Usa **Imprimir** o **Imprimir / PDF** en los reportes que lo ofrecen; en el diálogo del navegador elige guardar como PDF. Para Excel, entra a **Control → Configuración → Integraciones y respaldos → Descargar libro contable (.xlsx)**. Incluye balanza, diario, presupuesto contra real y balance.

## 10. Rutinas de trabajo

### Diariamente

1. Revisar alertas y aprobaciones.
2. Registrar o importar ventas, cobros y facturas del día sin duplicarlos.
3. Cuadrar efectivo con arqueo, tarjetas con terminal/procesador y cashless con su proveedor.
4. Registrar transferencias efectivamente realizadas y sus referencias.
5. Conciliar bancos y explicar pendientes.
6. Revisar caja libre, pagos próximos y compromisos.

### Semanalmente

1. Actualizar cobros esperados y vencimientos.
2. Revisar el flujo de 13 semanas.
3. Comparar presupuesto contra real y comprometido; actualizar por ejercer.
4. Revisar patrocinios vencidos, OCs abiertas y facturas pendientes.
5. Crear y conservar una copia externa del respaldo.

### Cierre mensual

1. Completar registros del mes y conciliaciones.
2. Revisar facturas, cobros, pagos, anticipos y retenciones.
3. Registrar ajustes y revaluación que procedan.
4. Revisar la determinación fiscal con Contraloría y el asesor.
5. Verificar balanza, mayor, resultados y balance.
6. Exportar el libro y reportes; crear un respaldo.
7. En **Contabilidad → Cierre de períodos**, pulsa **Cerrar período** para el mes revisado.

Un período cerrado no acepta pólizas con esa fecha. Solo Dirección puede **Reabrir** un período, indicando el motivo.

### Después del evento

Conciliar boletera, POS, cashless, operadores, bancos, patrocinios, artistas, proveedores y reembolsos. Revisar anticipos, impuestos y reservas. Consultar **Liquidación post-evento** antes de autorizar distribuciones a inversionistas; el waterfall es un modelo y sus retornos no están garantizados.

## 11. Respaldos y bitácora

En **Control → Configuración → Integraciones y respaldos**, Dirección dispone de **Respaldar ahora** y **Descargar respaldo**. El sistema también respalda al iniciar y cada seis horas mientras está en ejecución; conserva 30 copias en la carpeta `data/respaldos` del software.

Conserva copias fechadas fuera de la computadora. La exportación Excel sirve para consultar y revisar, pero no sustituye la base de datos de respaldo. La pantalla revisada no incluye una opción de restauración: solicita asistencia técnica para restaurar una copia, conservando antes la base actual.

En **Control → Bitácora de auditoría**, pulsa **Verificar integridad**. Si se detecta un problema, conserva la base y los respaldos para revisión. La integridad de la bitácora verifica su cadena de registros; no confirma por sí sola que cada operación sea contablemente correcta.

## 12. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| No abre localhost o dice que no hay conexión | Abre el lanzador y verifica que su Terminal siga funcionando. El programa requiere Node.js 22.13 o superior. |
| La sesión terminó | Vuelve a entrar con tu usuario. |
| Cuenta bloqueada | Espera los 15 minutos de bloqueo y revisa tus datos de acceso. |
| No aparece un botón | Revisa rol, estado del documento y si tú solicitaste la operación. |
| Falta aprobación | Consulta las firmas y la banda; pide completar la autorización requerida. |
| Pago bloqueado | Revisa cuenta bancaria verificada, clasificación fiscal del artista, firmas y cuenta de salida. |
| No importa CSV de ventas | Corrige la fila señalada, SKU, fechas, importes o referencias duplicadas; vuelve a importar el lote. |
| No guarda póliza | Revisa cargos, abonos, campos obligatorios y que el período esté abierto. |
| Venta excede cupo | Revisa producto y fase. Usa sobreventa únicamente cuando exista autorización operativa. |
| Ingresos del reporte difieren de cobros | Revisa ingresos diferidos, comisiones, cuentas por cobrar, reembolsos y fecha del reporte. |
| Conciliación muestra diferencia | Busca partidas en tránsito, comisiones, movimientos faltantes o duplicados y fechas distintas. |

## 13. Glosario breve

**OC:** orden de compra. **CxP:** cuentas por pagar. **CxC:** cuentas por cobrar. **SPV:** entidad responsable del proyecto. **UUID:** identificador del CFDI. **Póliza:** asiento contable. **Comprometido:** obligación registrada pendiente de convertirse en costo real según el flujo. **Por ejercer:** estimado de costo restante. **Gate:** hito de autorización. **Waterfall:** orden de distribución a inversionistas. **Caja libre:** efectivo considerado disponible después de separar cuentas restringidas.

---

**Fuentes internas revisadas:** README del software; menú y acceso en `app/js/app.js`; módulos de ingresos, egresos, tesorería, contabilidad, reportes y control; flujos de aprobación y liberación en `app/js/actions.js`; permisos en `server/auth.mjs`; importaciones en `server/importers.mjs`.
