# MANDALAY · Contabilidad — contexto del proyecto

Sistema de contabilidad, tesorería y control presupuestal del festival MANDALAY Riviera Maya. El usuario es el promotor y habla español: la interfaz, los textos, los mensajes de error y los comentarios del código van en español de México.

## Arranque

- `npm start` levanta la base REAL en http://localhost:5180 (`data/mandalay.db`). El primer uso pide crear la cuenta de Dirección: la crea el usuario, nunca yo.
- `npm run demo` levanta la base FICTICIA en http://localhost:5181 (`data/demo.db`), con entrada por rol y sin contraseña. Para regenerarla, borra `data/demo.db`.
- `npm test` corre la prueba integral (cuadre de balanza y balance, cadena de bitácora, bancos no negativos).
- Para previsualizar en el panel: configuraciones `contabilidad` y `contabilidad-demo` de `.claude/launch.json`.

## Arquitectura

- Node ≥ 22.13 con `node:sqlite`. **Cero dependencias**: no agregar paquetes npm sin preguntar.
- **Servidor** (`server/`):
  - `main.mjs`: rutas HTTP, sesiones, CSP y CSRF (encabezado `X-Mandalay: 1`).
  - `ledger.mjs`: partida doble. Toda póliza pasa por `post()`.
  - `ops.mjs`: operaciones de negocio que generan pólizas.
  - `reports.mjs`: reportes.
  - `entities.mjs`: campos de los catálogos; el cliente los recibe en `/api/meta`.
  - `seed.mjs`: plan tomado de los libros de Excel.
  - `demo.mjs`: edición ficticia completa.
- **Cliente** (`app/`): JS sin framework.
  - `ui.js`: `h()`, tablas, formularios, paneles.
  - `charts.js`: gráficas SVG.
  - `views/*.js`: una vista por sección. Las rutas se registran en `app.js` (NAV).
- **Dinero:** siempre en **centavos enteros**. 1 M de pesos = 1e8. Nunca uses flotantes para importes.

## Reglas que no se rompen

- Lo contabilizado no se borra: se cancela con su contrapartida (`reverse`). No hay pólizas descuadradas.
- Segregación de funciones: quien solicita no aprueba ni libera. Las bandas de facultades salen de Configuración.
- Seguridad:
  - todo el texto de datos entra con `textContent` (nunca `innerHTML`);
  - estilos solo vía CSSOM (`el.style`), porque la CSP no permite estilos en línea;
  - no hay scripts de terceros.
- Animaciones de entrada solo con desplazamiento; nunca empezar en opacidad 0.
- Gráficas: paleta `--s1…--s6`, validada para daltonismo en modo oscuro y claro. Un solo eje Y.
- **Confidencial:** el roster de artistas, los honorarios, el EBITDA y las cifras de inversión. No se publican ni se suben a ningún servicio externo.
- La retención ISR a artistas extranjeros queda vacía hasta el memo del asesor fiscal; el sistema bloquea el pago mientras falte. Las tasas fiscales son de planeación.

## Fuentes

- Libros de control del proyecto en `~/Downloads`: `Mandalay_*` 00–12, Master Plan, Investment Case, Pitch Deck y la lista de patrocinadores. La base es el libro 03 (Finanzas).
- Sitio web del festival: `~/Desktop/MANDALAY Riviera Maya web` (o la ruta de `SITE_DIR`). Precios en `content/catalog.mjs`; órdenes de Stripe por `ORDER_WEBHOOK_URL` → `/api/ingest/web-order` con `INGEST_TOKEN`.
- Análisis y hallazgos: `docs/ANALISIS-EVENTO.md`.

## Pendientes conocidos

- Recepción automática de órdenes web: falta exponerla con HTTPS y agregar el encabezado `Authorization` en `lib/stripe.mjs` del sitio.
- Decisiones de los asesores:
  - retención por artista y gross-up;
  - impuesto municipal de espectáculos e ISN;
  - paquetes como venta bruta o neta;
  - política del saldo cashless no reclamado;
  - validación del código agrupador del SAT.
- Datos del SPV y fechas del evento: Configuración → Evento y SPV.
