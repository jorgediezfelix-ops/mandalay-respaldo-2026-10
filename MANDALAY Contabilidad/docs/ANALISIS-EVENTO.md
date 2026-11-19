# Análisis financiero y operativo — MANDALAY Riviera Maya

> **Confidencial.** Este análisis usa el modelo financiero, el roster de planeación y las cifras de inversión. Nada de esto se publica en el sitio web (su build lo bloquea). Elaborado el 1 de octubre de 2026 con los libros de control del 29 de septiembre de 2026. No es asesoría fiscal ni legal: las tasas y tratamientos marcados "por confirmar" los define el asesor fiscal del SPV.

## 1. El evento en una página

- **Formato:** festival de música electrónica de destino, **4 días y 4 mundos** (I Future · II House · III Underground · IV Icons), edición inaugural en la Riviera Maya.
- **Estructura:** un SPV del festival, responsable legal y fiscal, con la marca MANDALAY licenciada por la productora.
- **Escala de planeación:** 60,000 pases equivalentes en el caso base (40,000 conservador y 80,000 upside). Roster de 19 actos internacionales y nacionales, todavía sin contratos.
- **Estado actual (Control Maestro):** Gate A — Desarrollo, en curso. Todavía no hay sede elegida, fecha, artistas contratados, patrocinios firmados ni financiamiento cerrado. Avance del plan integrado: 6.2%.
- **Financiamiento propuesto:** 160 M de capital preferente (retorno simple de 10%) y una línea de capital de trabajo de hasta 90 M. Waterfall: primero se liquida la línea, luego se devuelve el capital, después el retorno preferente y al final el remanente se reparte 70/30.

## 2. Fuentes revisadas

| Archivo (Descargas) | Contenido | Uso en el sistema |
|---|---|---|
| 00 Control Maestro | Plan integrado, hitos, gates, riesgos, KPIs | Gates y alertas del panel |
| 01 Corporativo / SPV | Entidades, poderes, matriz de facultades, firmas | Roles y segregación de funciones |
| 02 Inversionistas | Term sheet, waterfall, política de distribución, llamadas de capital | Capital, waterfall y liquidación |
| 03 Finanzas / Tesorería / Contabilidad | Modelo, presupuesto por escenario, catálogo de cuentas, códigos de costo, flujo, bancos, compras, aprobaciones, impuestos, liquidación, auditoría | Columna vertebral del sistema |
| 04 Venue / Due diligence | Criterios del predio, LOI, capacidad | Paquete de venue y depósitos en garantía |
| 05 Permisos | Matriz de 26 permisos, derechos, rutas de Playa del Carmen | Módulo de permisos y pagos de derechos |
| 06–09 Life safety, ingeniería, producción, energía | Entregables técnicos y paquetes | Códigos de costo y paquetes de contratación |
| 10 Booking | Roster, garantías, anticipos 20/30/50, hoja de liquidación | Módulo de artistas |
| 11 Migración / 12 Aduanas | Visas, carnets ATA, fianzas | Costos de producción y talento (por contratar) |
| Master Plan, Investment Case, Pitch Deck | Precios y mezcla de accesos, propiedades de patrocinio, riesgos, sensibilidad | Productos, sensibilidad y punto de equilibrio |
| MANDALAY-Patrocinadores-y-Alianzas | 154 prospectos en 20 categorías | Referencia comercial (pipeline, no efectivo) |
| Sitio web (este proyecto) | Catálogo de venta, cobro con Stripe, órdenes pagadas | Productos, sincronización e ingesta de órdenes |

## 3. Modelo económico

| Concepto (MXN millones) | Conservador | Base | Upside |
|---|---|---|---|
| Pases equivalentes | 40,000 | 60,000 | 80,000 |
| Boletaje bruto (con IVA) | 670.5 | 1,086.1 | 1,565.0 |
| Boletaje neto (sin IVA ni comisiones) | 531.1 | 860.3 | 1,239.6 |
| Patrocinio en efectivo | 90.0 | 170.0 | 250.0 |
| Otros ingresos | 68.0 | 158.0 | 281.0 |
| **Ingreso neto total** | **689.1** | **1,188.3** | **1,770.6** |
| Costo operativo total | 624.9 | 937.0 | 1,314.8 |
| **EBITDA** | **64.1** | **251.3** | **455.8** |
| Margen | 9.3% | 21.2% | 25.7% |

**Accesos (precio del modelo con IVA y mezcla base):** GA 4 días $10,900 (58%), GA+ $16,900 (20%), VIP $28,900 (13%), VIP Premium $44,900 (7%) y Platinum $75,000 (2%). El promedio ponderado es **$18,102 por pase**: × 60,000 = 1,086.1 M, que cuadra con el modelo. Del bruto al neto se descuentan el IVA (149.8 M) y unos 76 M de costos de boletera (≈ 8.1% del importe sin IVA).

**Mezcla de ingresos base:** boletaje 72.4%, patrocinio 14.3% y otros 13.3%. Los otros ingresos se reparten así: hospitalidad y mesas 45, comisiones de hotel 25, participación de A&B 45, merch 10, movilidad 10, medios 8 y afterparties 15.

**Costos base:** talento 350.7 M (37.4%: 304.9 de garantías y 45.7 de viaje y hospitalidad), producción y escenarios 225 M, venue 45, energía 28, seguridad y médico 26, transporte 18, sanitarios 12, staff 26, marketing 70, contenido 20, seguros, legal y permisos 18, tecnología 15 y servicio al asistente 39. A eso se suma una contingencia de 89.3 M (10%) y se restan 45 M de patrocinio en especie.

## 4. Todos los flujos de dinero del evento

| Flujo | Cómo entra o sale el dinero | Tratamiento en el sistema |
|---|---|---|
| Boletos | Sitio web (Stripe) y boletera; fases de venta; cortesías | Ingreso diferido (2101) hasta el evento; IVA al cobrar; comisiones como contra-ingreso (4090); cupo por acceso |
| Reembolsos y contracargos | Política de 5 días hábiles; contracargos bancarios | Reverso proporcional del ingreso y del IVA; la comisión no se recupera |
| Patrocinios en efectivo | Contratos con exhibiciones (50/50, 40/60) | CxC con IVA no cobrado → cobrado; ingreso diferido (2110) hasta el evento; antigüedad de saldos |
| Patrocinio en especie | Producto, equipo, vuelos, habitaciones | Costo en su código + compensación (5995), igual que el modelo |
| VIP, mesas, decks, botella, entrada rápida | Venta anticipada con cupo limitado | Ingreso de hospitalidad (4200), diferido |
| Paquetes oficiales | Boleto + hotel + shuttle | Ingreso de paquetes (4210). **Definir si es venta bruta o comisión** (ver hallazgo 9) |
| Comisiones de hotel y viaje | Bloques de habitaciones | 4300 |
| Alimentos y bebidas | Operador con participación del promotor (modelo base) o barras propias | Liquidación por operador (4400) contra cashless; barras propias con inventario y costo (4410/5930) |
| Alcohol | Permiso especial de SEFIPLAN Quintana Roo | Productos marcados como alcohol; permiso y derecho en la matriz |
| Merch y souvenirs | Preventa y tienda oficial; merch de artistas en consignación | Inventario a costo promedio, costo de ventas, mermas, reparto con el artista |
| Kits y rentas | Lockers, power banks, ponchos, kits | 4510 con inventario donde aplica |
| Estacionamiento y movilidad | General, premium, privado; park & ride; shuttles; traslados | 4600 con cupo por producto |
| Cashless | Recargas de pulseras, consumos, reembolsos, saldo no reclamado | Pasivo (2150) hasta su uso; por pagar a operadores (2160); no reclamado (4900) solo según los términos |
| Medios, licencias y afterparties | Contratos | 4700 / 4800 |
| Artistas | Garantías en USD, anticipos 20/30/50, bono o backend | Anticipos como activo (1201) → gasto al liquidar; retención ISR según memo; gross-up opcional; exposición cambiaria |
| Producción y proveedores | OCs con anticipo, avance y finiquito | Compromiso (OC) → recepción → factura (cruce triple) → pago con aprobación |
| Permisos y derechos | Municipio, Protección Civil, Medio Ambiente, Tránsito, SEFIPLAN | 5905, sin IVA, con recibo oficial |
| Seguros | RC, cancelación, no presentación, estructuras, clima | Código LEG-INS-001 |
| Impuestos | IVA, retenciones ISR/IVA, ISR a extranjeros, ISN, espectáculos | Determinación mensual, declaraciones y pago desde la reserva fiscal (BA-005) |
| Capital y deuda | Llamadas de capital por gate; disposiciones de la línea | 3010 / 2030 / 2040; waterfall |

## 5. Hallazgos que conviene resolver

1. **La retención a artistas extranjeros no está en el modelo.** El libro 03 la deja en cero a propósito, porque la debe definir el asesor fiscal, y cita el artículo 170 de la LISR. Si la tasa final fuera 25% y los contratos se pagaran **netos** (el SPV absorbe el impuesto: gross-up), el costo de garantías subiría 304.9 × 25/75 ≈ **101.6 M**, alrededor de 40% del EBITDA base. Mientras no haya memo, el sistema **no deja pagar** a un artista sin su retención capturada.
2. **El punto de equilibrio no coincide.** El modelo dice ≈ 42,472 pases. Con los supuestos de su propia tabla de sensibilidad, que el sistema reproduce exacta (−22.4 M a 40,000 pases y 114.4 M a 50,000), el equilibrio da **41,640** pases. La diferencia de unos 830 pases vale la pena aclararla con el CFO.
3. **El flujo de 13 semanas del libro termina en negativo.** La plantilla cierra la semana del evento con **−19 M**: 44 M debajo de la liquidez mínima de 25 M. Además pone las disposiciones de la línea en cero, mientras el calendario de deuda del mismo libro dispone 15 M en M-1 y 45 M en el mes del evento. El sistema arma el flujo de 13 semanas a nivel contrato y alerta cuando la caja libre baja del mínimo.
4. **El IVA que se paga a proveedores no está en el flujo de efectivo.** Sobre unos 586 M de costos nacionales con IVA, son ≈ 93.8 M que salen antes de acreditarse. El IVA de la preventa, en cambio, se paga al mes siguiente de cobrar: la reserva fiscal (BA-005) debe fondearse cada mes.
5. **Impuestos locales no modelados.** El impuesto municipal sobre espectáculos públicos (tasa y base según el municipio sede) y el impuesto sobre nóminas estatal, si hay personal propio. Hay casillas en Configuración, vacías hasta confirmarlos.
6. **Exposición al dólar.** Las garantías suman USD 16.875 M al tipo del plan (18.071). Cada peso que sube el dólar agrega ≈ **16.9 M** de costo. La política del libro pide cubrir 50–80% de la exposición firme a 6 meses. El sistema mide la posición firme contra la de planeación y revalúa la cuenta en dólares.
7. **El patrocinio es la segunda fuente y hoy es pipeline.** Gate C exige ≥ 75 M firmados, y el modelo supone 170 M cobrados más 45 M en especie. La lista de 154 prospectos es prospección, no efectivo. El sistema solo factura a contratos firmados y separa firmado, facturado y cobrado.
8. **Contingencia.** Es 10% del costo previo a contingencia (89.3 M). El Master Plan pide aprobación del Consejo si se usa más de la mitad o si una categoría se pasa 5%. Ambas reglas están programadas como alertas y en las aprobaciones.
9. **Paquetes con hotel: bruto o neto.** El modelo lo advierte: los contratos deben definir si el SPV vende como principal (ingreso bruto con el costo del hotel) o como agente (solo la comisión). Cambia el IVA, la presentación del ingreso y el riesgo. Hay que definirlo antes de vender paquetes.
10. **Cashless.** El saldo no usado es dinero de los asistentes. Solo se reconoce como ingreso (no reclamado) si los términos lo permiten; si no, se reembolsa. La política de reembolso del saldo todavía no está publicada.
11. **Dos canales de boletaje.** El sitio cobra boletos con Stripe Checkout, y el Master Plan prevé una boletera con control de acceso. El README del sitio advierte que el máximo por orden no limita el total vendido. El sistema lleva el cupo por acceso y por fase, sumando todos los canales y las cortesías, y bloquea la sobreventa salvo autorización.
12. **El sitio todavía no vende.** Todos los precios del catálogo están vacíos y el cobro está en modo prueba. Cuando se capturen, el sistema los sincroniza desde content/catalog.mjs y puede recibir cada orden pagada por el webhook.
13. **Detalles de las plantillas del libro 03:**
    - el balance de plantilla muestra 160 M de capital sin activos (descuadre de −160);
    - la columna "Total" del flujo acumulado suma saldos acumulados (1,909 M) y no significa nada.
    - El sistema calcula ambos desde el libro mayor.
14. **Permisos sin derechos determinados.** Los 8 derechos del libro 05 están "Not Assessed". El de ruido y emisiones puede tardar hasta 3 meses en resolverse, y el de alcohol requiere anuencia municipal previa. No se estima nada como pagado hasta tener la determinación y el recibo oficial.

## 6. Cómo lo resuelve el sistema

- **Contabilidad de partida doble.**
  - Catálogo de cuentas con código agrupador del SAT a nivel de grupo; lo valida el contador.
  - Centros y códigos de costo con el formato del libro 03.
  - Pólizas de ingreso, egreso y diario.
  - Cierre mensual y cancelaciones siempre con contrapartida (nada se borra).
- **Pólizas automáticas.** Las generan las ventas, los reembolsos, las facturas, los pagos, los cobros, los traspasos, el cashless, las liquidaciones, el capital, la línea de crédito, la revaluación y el IVA.
- **Presupuesto contra real** por escenario. El pronóstico al cierre suma lo real, lo comprometido (OCs y contratos de artistas) y lo que falta por ejercer. Las transferencias de presupuesto requieren aprobación.
- **Compras:** paquetes por contratar con su política de cotizaciones por monto, OC, recepción por hitos, cruce triple y excepciones autorizadas por Contraloría.
- **Pagos con matriz de facultades.** Las bandas son: hasta 250 mil, 1 M, 5 M, 15 M y más de 15 M con acta del Consejo.
  - Quien solicita no aprueba ni libera.
  - No se paga a proveedores con datos bancarios sin verificar, ni a artistas sin memo fiscal.
  - Las reservas fiscal y post-evento están restringidas.
- **Tesorería:**
  - las 6 cuentas del libro 03, más el procesador de pagos, el proveedor cashless, la caja chica y el efectivo en tránsito;
  - conciliación bancaria por CSV con cruce automático;
  - flujo de 13 semanas a nivel contrato y tipos de cambio.
- **Fiscal:** IVA en flujo de efectivo (trasladado cobrado o no cobrado; acreditable pagado o pendiente), retenciones, ISR a extranjeros, determinación mensual, declaraciones con vencimiento el día 17 y registro de CFDI.
- **Reportes:** estado de resultados, balance, balanza, libro mayor, sensibilidad, waterfall de inversionistas, liquidación post-evento con lista de auditoría y el paquete mensual del Consejo.
- **Control:** bitácora con cadena de hashes (detecta alteraciones directas a la base), roles, respaldos automáticos y exportación a Excel.

## 7. El sitio web y su conexión con la contabilidad

- **Páginas que venden:** /boletos, /vip, /paquetes, /tienda y /carrito. Los precios vienen de content/catalog.mjs, que hoy tiene todos los importes vacíos.
- **Cobro:** Stripe Checkout con débito, crédito y meses sin intereses. La orden pagada se reenvía a `ORDER_WEBHOOK_URL` como `order.paid`, con productos, total y RFC opcional.
- **En el sistema:**
  - Configuración → Integraciones compara y sincroniza el catálogo.
  - Boletaje → "Órdenes del sitio web" registra órdenes pegadas.
  - `POST /api/ingest/web-order` recibe las órdenes en automático; requiere `INGEST_TOKEN` y HTTPS.
- **Antes de vender, falta:**
  - datos del SPV;
  - aprobación legal de términos y aviso de privacidad;
  - términos de admisión;
  - quién emite los boletos y las facturas CFDI;
  - control de cupo en la boletera;
  - llaves de Stripe en Cloudflare, que solo captura el equipo del SPV.

## 8. Pendientes para operar con datos reales

1. Crear los usuarios: Contraloría, Tesorería, Compras y Comercial. Nadie debe tener dos roles que se revisen entre sí.
2. Capturar los datos del SPV y, cuando existan, las fechas y la sede (Configuración).
3. Activar cada cuenta bancaria al abrirla y verificar por llamada los datos de cada proveedor.
4. Pedir al asesor fiscal:
   - retención por artista y si habrá gross-up;
   - impuesto municipal de espectáculos;
   - ISN;
   - tratamiento de paquetes y del saldo cashless.
5. Validar con el contador el código agrupador del SAT y el catálogo de cuentas.
6. Capturar los contratos conforme se firmen (artistas, patrocinios, OCs). Los supuestos de planeación se quedan como presupuesto.
7. Copiar los respaldos fuera de esta computadora con regularidad.

## 9. Límites

- El sistema **no timbra CFDI**: eso lo hace el PAC o el portal del SAT. Solo registra los UUID.
- **No calcula nómina**: registra el costo y las retenciones que vengan del proveedor de nómina.
- **No es asesoría fiscal ni legal.**
- La **base de demostración** (`npm run demo`) usa nombres, fechas y montos ficticios, y está separada de la base real.
