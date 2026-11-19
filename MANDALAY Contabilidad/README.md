# MANDALAY · Contabilidad

Sistema de contabilidad, tesorería y control presupuestal del festival MANDALAY Riviera Maya. Cubre boletaje, patrocinios, artistas, producción, permisos, alcohol y A&B, merch, estacionamiento, cashless, impuestos, inversionistas y la liquidación post-evento.

**Uso interno y confidencial.** Corre en tu computadora y no se publica en ningún lado. La base de datos y los respaldos viven en `data/`.

## Arrancar

Requiere Node 22.13 o superior. No hay dependencias que instalar.

**Con doble clic (Mac):** abre `Abrir contabilidad.command` (base real) o `Abrir demo.command` (datos ficticios). Se abre una ventana de Terminal con el servidor y el navegador entra solo; para cerrarlo, cierra esa ventana o presiona Ctrl+C.

**Desde la terminal**, dentro de esta carpeta:

```bash
npm start
```

Abre http://localhost:5180. La primera vez te pide crear la cuenta de **Dirección / CFO**: la contraseña la eliges tú. Después crea, desde Control → Usuarios y roles, las cuentas de Contraloría, Tesorería, Compras y Comercial.

Para recorrer el sistema con datos **ficticios** (una edición completa simulada):

```bash
npm run demo
```

Abre http://localhost:5181 y elige un rol, sin contraseña. La demo usa otra base (`data/demo.db`) y nunca toca la real.

Para correr la prueba integral (cuadre de balanza, balance y bitácora):

```bash
npm test
```

## Qué incluye

| Área | Módulos |
|---|---|
| Inicio | Panel ejecutivo (EBITDA pronosticado, caja, boletos contra equilibrio, patrocinio contra Gate C, alertas) · Aprobaciones |
| Ingresos | Boletaje (5 accesos, fases, cupos, cortesías, reembolsos, importación CSV y órdenes del sitio) · Patrocinios (exhibiciones, CFDI, cobros, especie, antigüedad) · VIP, mesas y paquetes · Alimentos y bebidas (operadores, participación, permiso de alcohol) · Merch (inventario, mermas) · Estacionamiento y movilidad · Cashless · Registro de ventas y corte diario |
| Egresos | Presupuesto contra real por escenario (real + comprometido + por ejercer) · Compras y OCs con aprobaciones · Facturas con cruce triple · Pagos · Artistas (USD, retención, gross-up, liquidación) · Permisos y seguros · Proveedores |
| Tesorería | Bancos y conciliación por CSV · Flujo de 13 semanas a nivel contrato y flujo mensual · Capital preferente y línea de crédito · Tipos de cambio y revaluación |
| Contabilidad | Pólizas (automáticas y manuales) · Balanza · Libro mayor · Catálogo de cuentas con agrupador SAT · Centros y códigos de costo · Cierre de períodos |
| Fiscal | IVA en flujo de efectivo y determinación mensual · Declaraciones y retenciones · CFDI |
| Reportes | Estado de resultados · Balance general · Equilibrio y sensibilidad · Waterfall de inversionistas · Liquidación post-evento con auditoría · Paquete del Consejo (imprimible) |
| Control | Análisis del evento · Bitácora con cadena de hashes · Usuarios y roles · Configuración, integraciones y respaldos |

Los datos de partida vienen de los libros de control del proyecto (Descargas, 29-sep-2026): catálogo de cuentas, centros y códigos de costo, presupuesto de 3 escenarios, flujo base, 19 artistas del roster, 7 patrocinadores, paquetes de contratación, estructura bancaria, matriz de permisos, seguros y llamadas de capital. Son **planeación**: no hay ninguna transacción real hasta que la registres.

## Controles

- **Partida doble:** ninguna póliza se guarda si no cuadra. Lo contabilizado no se borra: se cancela con su contrapartida.
- **Matriz de facultades** (libro 03, secc. 22). Bandas: hasta 250 mil, 1 M, 5 M, 15 M y más de 15 M (esta última con acta del Consejo). Quien solicita no aprueba ni libera.
- **Pagos:** no se paga a proveedores con datos bancarios sin verificar, ni a artistas sin retención confirmada por el asesor fiscal. Las reservas fiscal y post-evento están restringidas.
- **Cruce triple** (OC + recepción + factura). Una excepción la autoriza Contraloría o Dirección, con motivo, y queda en la bitácora.
- **Presupuesto:** alerta cuando una línea va 5% arriba o la contingencia pasa de 50% (Master Plan).
- **Períodos cerrados** y **bitácora encadenada** (Control → Bitácora → Verificar integridad).
- **Sesión:** contraseñas con scrypt; bloqueo de 15 minutos tras 5 intentos fallidos; sesiones de 12 horas.
- **Seguridad del servidor:** escucha solo en 127.0.0.1, con CSP estricta y defensa CSRF.
- **Respaldos** al iniciar y cada 6 horas en `data/respaldos/` (se conservan 30). Copia respaldos fuera de la computadora.
- Las fuentes Archivo y JetBrains Mono son de licencia libre (SIL OFL) y vienen del sitio del festival.

## Conexión con el sitio web

- **Catálogo:** Configuración → Integraciones compara y aplica los precios de `content/catalog.mjs`.
- **Órdenes pagadas:** el sitio las reenvía a `ORDER_WEBHOOK_URL` y se pueden pegar en Boletaje → "Órdenes del sitio web". Para recibirlas solas, arranca con `INGEST_TOKEN=<clave larga> npm start`, publica el sistema detrás de HTTPS y apunta `ORDER_WEBHOOK_URL` a `https://…/api/ingest/web-order` con el encabezado `Authorization: Bearer <INGEST_TOKEN>`. La clave va en variables de entorno, nunca en un archivo.

## Variables de entorno

| Variable | Uso |
|---|---|
| `PORT` | Puerto (5180 real, 5181 demo) |
| `HOST` | Interfaz de red. Por defecto `127.0.0.1`; cámbialo solo en una red de confianza y detrás de HTTPS |
| `DATA_DIR` | Carpeta de la base de datos y los respaldos |
| `INGEST_TOKEN` | Activa la recepción de órdenes del sitio |
| `SITE_DIR` | Carpeta del sitio web, para leer `content/catalog.mjs`. Si no se indica, la busca en la carpeta padre y en `MANDALAY Riviera Maya web` del mismo Escritorio |

## Estructura

```
MANDALAY Contabilidad/
  Abrir contabilidad.command · Abrir demo.command   (doble clic en Mac)
  server/   main.mjs (HTTP y rutas) · db.mjs (SQLite) · ledger.mjs (partida doble) · ops.mjs (operaciones y pólizas)
            reports.mjs · importers.mjs · auth.mjs · audit.mjs · entities.mjs · seed.mjs (plan) · demo.mjs · xlsx.mjs
  app/      index.html · css/app.css · js/ (ui, gráficas, vistas por área) · fonts/ y brand/ (Archivo, JetBrains Mono, isotipo)
  docs/     ANALISIS-EVENTO.md (también en Control → Análisis del evento)
  tests/    smoke.mjs
  data/     mandalay.db (real, se crea al primer arranque) · demo.db · respaldos/
```

## Pendiente con asesores

Ver "Hallazgos" y "Pendientes para operar" en `docs/ANALISIS-EVENTO.md`:

- retención a artistas y gross-up;
- impuesto municipal de espectáculos e ISN;
- tratamiento de paquetes (bruto o neto) y del saldo cashless;
- validación del código agrupador del SAT;
- datos del SPV y fechas del evento.

El sistema **no timbra CFDI** (lo hace tu PAC) y **no calcula nómina**.
