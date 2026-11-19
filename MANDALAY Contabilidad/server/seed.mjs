// Datos de partida del sistema, tomados de los libros de control del proyecto (29-Sep-2026):
//   03 Finanzas/Tesorería/Contabilidad, 05 Permisos, 10 Booking, 02 Inversionistas, 00 Control Maestro,
//   Master Plan y el catálogo de venta del sitio (content/catalog.mjs).
// Son SUPUESTOS DE PLANEACIÓN: no hay ninguna transacción real. Los montos se guardan en centavos.
import { M } from './money.mjs';

const mm = (x) => (x == null ? null : Math.round(x * M)); // millones de MXN → centavos
const px = (pesos) => (pesos == null ? null : Math.round(pesos * 100));

// ── Catálogo de cuentas ──────────────────────────────────────────────────
// Base: COA del libro 03 (sección 05), ampliado con las subcuentas fiscales que pide la operación en México.
// sat: código agrupador del SAT (Anexo 24) a nivel de grupo. El contador debe validarlo contra la contabilidad legal.
// [code, name, type, nature, parent, postable, sat, cc_required, tax_map, notes]
const A = (code, name, type, nature, parent, sat, extra = {}) => ({ code, name, type, nature, parent, postable: 1, sat_code: sat, cc_required: 0, ...extra });
const G = (code, name, type, nature, sat) => ({ code, name, type, nature, parent: null, postable: 0, sat_code: sat, cc_required: 0 });
export const ACCOUNTS = [
  G('1000', 'Efectivo y bancos', 'activo', 'D', '102'),
  A('1010', 'Banco operativo MXN (BA-001)', 'activo', 'D', '1000', '102'),
  A('1020', 'Liquidación de boletaje / merchant (BA-002)', 'activo', 'D', '1000', '102', { notes: 'Cuenta controlada; barrido a operativa, reembolsos y contracargos.' }),
  A('1025', 'Saldo en procesador de pagos (Stripe)', 'activo', 'D', '1000', '102', { notes: 'Ventas web pendientes de depósito.' }),
  A('1026', 'Saldo en proveedor cashless', 'activo', 'D', '1000', '102'),
  A('1030', 'Banco patrocinios (BA-003)', 'activo', 'D', '1000', '102'),
  A('1040', 'Banco USD artistas (BA-004)', 'activo', 'D', '1000', '102', { notes: 'Moneda extranjera: se revalúa al tipo de cambio de cierre.' }),
  A('1050', 'Reserva fiscal (BA-005)', 'activo', 'D', '1000', '102', { notes: 'Restringida: solo pago de impuestos.' }),
  A('1060', 'Reserva post-evento / reclamaciones (BA-006)', 'activo', 'D', '1000', '102', { notes: 'Liberación con aprobación del Consejo.' }),
  A('1070', 'Caja chica', 'activo', 'D', '1000', '101'),
  A('1080', 'Efectivo en tránsito (taquillas y barras)', 'activo', 'D', '1000', '101'),
  G('1100', 'Cuentas por cobrar', 'activo', 'D', '105'),
  A('1101', 'Clientes — liquidaciones de boletera', 'activo', 'D', '1100', '105'),
  A('1110', 'Clientes — patrocinadores', 'activo', 'D', '1100', '105', { notes: 'Firmado vs. cobrado por separado.' }),
  A('1120', 'Clientes — operadores y concesiones', 'activo', 'D', '1100', '105'),
  A('1130', 'Deudores diversos', 'activo', 'D', '1100', '107'),
  A('1190', 'Estimación de cuentas incobrables', 'activo', 'A', '1100', '108'),
  G('1200', 'Anticipos y pagos anticipados', 'activo', 'D', '120'),
  A('1201', 'Anticipos a artistas', 'activo', 'D', '1200', '120', { cc_required: 1, notes: 'Reembolsable / no reembolsable según contrato.' }),
  A('1210', 'Anticipos a proveedores de producción', 'activo', 'D', '1200', '120', { cc_required: 1 }),
  A('1220', 'Pagos anticipados (seguros, licencias)', 'activo', 'D', '1200', '109'),
  G('1250', 'Inventarios', 'activo', 'D', '115'),
  A('1251', 'Inventario de bebidas y alimentos', 'activo', 'D', '1250', '115'),
  A('1260', 'Inventario de mercancía (merch / souvenirs)', 'activo', 'D', '1250', '115'),
  A('1270', 'Inventario de kits y consumibles', 'activo', 'D', '1250', '115'),
  G('1300', 'Impuestos acreditables', 'activo', 'D', '118'),
  A('1301', 'IVA acreditable pagado', 'activo', 'D', '1300', '118', { tax_map: 'IVA' }),
  A('1302', 'IVA acreditable pendiente de pago', 'activo', 'D', '1300', '119', { tax_map: 'IVA' }),
  A('1310', 'Saldos a favor de impuestos', 'activo', 'D', '1300', '113'),
  A('1400', 'Depósitos en garantía (venue, equipo)', 'activo', 'D', null, '184'),

  A('2000', 'Proveedores', 'pasivo', 'A', null, '201', { notes: 'Subcuenta auxiliar por proveedor.' }),
  A('2010', 'Artistas y agencias por pagar', 'pasivo', 'A', null, '201'),
  G('2020', 'Impuestos por pagar', 'pasivo', 'A', '213'),
  A('2021', 'IVA trasladado cobrado', 'pasivo', 'A', '2020', '208', { tax_map: 'IVA' }),
  A('2022', 'IVA trasladado no cobrado', 'pasivo', 'A', '2020', '209', { tax_map: 'IVA' }),
  A('2023', 'ISR retenido (honorarios, arrendamiento, RESICO)', 'pasivo', 'A', '2020', '216', { tax_map: 'ISR' }),
  A('2024', 'IVA retenido', 'pasivo', 'A', '2020', '216', { tax_map: 'IVA' }),
  A('2025', 'ISR retenido a residentes en el extranjero', 'pasivo', 'A', '2020', '216', { tax_map: 'ISR', notes: 'Artistas y proveedores extranjeros. Tasa según memo fiscal.' }),
  A('2026', 'Impuesto municipal sobre espectáculos por pagar', 'pasivo', 'A', '2020', '213'),
  A('2027', 'Impuesto sobre nóminas por pagar (ISN)', 'pasivo', 'A', '2020', '212'),
  A('2028', 'IVA por pagar (determinado)', 'pasivo', 'A', '2020', '213', { tax_map: 'IVA' }),
  A('2030', 'Línea de capital de trabajo', 'pasivo', 'A', null, '202'),
  A('2040', 'Intereses y comisiones devengados', 'pasivo', 'A', null, '205'),
  A('2050', 'Acreedores diversos y gastos acumulados', 'pasivo', 'A', null, '205'),
  A('2060', 'Nómina y cuotas por pagar', 'pasivo', 'A', null, '210'),
  G('2100', 'Ingresos cobrados por anticipado', 'pasivo', 'A', '206'),
  A('2101', 'Ingresos diferidos — boletos', 'pasivo', 'A', '2100', '206', { notes: 'Se reconocen como ingreso al realizarse el evento.' }),
  A('2110', 'Ingresos diferidos — patrocinios', 'pasivo', 'A', '2100', '206'),
  A('2120', 'Ingresos diferidos — hospitalidad, paquetes y add-ons', 'pasivo', 'A', '2100', '206'),
  A('2150', 'Saldos cashless de asistentes', 'pasivo', 'A', null, '206', { notes: 'Recargas no consumidas: pasivo hasta su uso, reembolso o vencimiento.' }),
  A('2160', 'Por pagar a operadores (cashless y concesiones)', 'pasivo', 'A', null, '205'),
  A('2170', 'Reembolsos y contracargos por pagar', 'pasivo', 'A', null, '205'),
  A('2180', 'Provisión post-evento / reclamaciones', 'pasivo', 'A', null, '205'),

  A('3000', 'Capital del promotor / común', 'capital', 'A', null, '301'),
  A('3010', 'Capital preferente del evento', 'capital', 'A', null, '301', { notes: 'Sujeto al tratamiento contable y legal definitivo.' }),
  A('3020', 'Aportaciones para futuros aumentos de capital', 'capital', 'A', null, '306'),
  A('3100', 'Resultados de ejercicios anteriores', 'capital', 'A', null, '304'),

  A('4000', 'Ingresos por boletaje', 'ingreso', 'A', null, '401', { tax_map: 'IVA' }),
  A('4090', 'Comisiones de boletera y procesamiento (contra-ingreso)', 'ingreso', 'D', null, '402', { notes: 'El modelo presenta el boletaje neto de IVA y de comisiones.' }),
  A('4100', 'Patrocinio en efectivo', 'ingreso', 'A', null, '401', { tax_map: 'IVA' }),
  A('4110', 'Patrocinio en especie (valor recibido)', 'ingreso', 'A', null, '401', { tax_map: 'IVA' }),
  A('4200', 'Hospitalidad, VIP, mesas y decks', 'ingreso', 'A', null, '401', { tax_map: 'IVA' }),
  A('4210', 'Paquetes oficiales', 'ingreso', 'A', null, '401', { tax_map: 'IVA' }),
  A('4300', 'Comisiones de hotel y viaje', 'ingreso', 'A', null, '401', { tax_map: 'IVA' }),
  A('4400', 'Participación de A&B (operadores)', 'ingreso', 'A', null, '401', { tax_map: 'IVA' }),
  A('4410', 'Venta de bebidas (barras propias)', 'ingreso', 'A', null, '401', { tax_map: 'IVA / IEPS' }),
  A('4420', 'Venta de alimentos (propios)', 'ingreso', 'A', null, '401', { tax_map: 'IVA' }),
  A('4500', 'Venta de mercancía y souvenirs', 'ingreso', 'A', null, '401', { tax_map: 'IVA' }),
  A('4510', 'Kits y rentas (lockers, power banks, ponchos)', 'ingreso', 'A', null, '401', { tax_map: 'IVA' }),
  A('4600', 'Estacionamiento y movilidad', 'ingreso', 'A', null, '401', { tax_map: 'IVA' }),
  A('4700', 'Medios y licencias', 'ingreso', 'A', null, '401', { tax_map: 'IVA / PI' }),
  A('4800', 'Afterparties y eventos satélite', 'ingreso', 'A', null, '401', { tax_map: 'IVA' }),
  A('4900', 'Otros ingresos (cashless no reclamado, penalizaciones)', 'ingreso', 'A', null, '403'),
  A('4990', 'Devoluciones y bonificaciones sobre ventas', 'ingreso', 'D', null, '402'),

  A('5000', 'Garantías de artistas', 'gasto', 'D', null, '501', { cc_required: 1, tax_map: 'ISR extranjero' }),
  A('5010', 'Viaje y hospitalidad de artistas', 'gasto', 'D', null, '501', { cc_required: 1 }),
  A('5100', 'Producción, escenarios y AV', 'gasto', 'D', null, '501', { cc_required: 1 }),
  A('5200', 'Venue, sitio e infraestructura temporal', 'gasto', 'D', null, '501', { cc_required: 1 }),
  A('5300', 'Energía, generadores y servicios', 'gasto', 'D', null, '501', { cc_required: 1 }),
  A('5400', 'Seguridad, médico y emergencias', 'gasto', 'D', null, '501', { cc_required: 1 }),
  A('5500', 'Transporte y tránsito', 'gasto', 'D', null, '501', { cc_required: 1 }),
  A('5600', 'Sanitarios, agua y limpieza', 'gasto', 'D', null, '501', { cc_required: 1 }),
  A('5700', 'Staff, operaciones y acreditación', 'gasto', 'D', null, '501', { cc_required: 1, tax_map: 'Nómina / contratistas' }),
  A('5800', 'Marketing y relaciones públicas', 'gasto', 'D', null, '602', { cc_required: 1 }),
  A('5810', 'Contenido y medios', 'gasto', 'D', null, '602', { cc_required: 1 }),
  A('5900', 'Seguros y asesoría legal', 'gasto', 'D', null, '603', { cc_required: 1 }),
  A('5905', 'Derechos y permisos gubernamentales', 'gasto', 'D', null, '603', { cc_required: 1, notes: 'Derechos municipales y estatales (sin IVA).' }),
  A('5910', 'Tecnología y administración', 'gasto', 'D', null, '603', { cc_required: 1 }),
  A('5915', 'Comisiones bancarias y de procesadores', 'gasto', 'D', null, '603', { cc_required: 1 }),
  A('5920', 'Atención al asistente (pulseras, agua, servicios)', 'gasto', 'D', null, '501', { cc_required: 1 }),
  A('5930', 'Costo de ventas — bebidas y alimentos', 'gasto', 'D', null, '501', { cc_required: 1 }),
  A('5940', 'Costo de ventas — mercancía', 'gasto', 'D', null, '501', { cc_required: 1 }),
  A('5950', 'Costo de kits y rentas', 'gasto', 'D', null, '501', { cc_required: 1 }),
  A('5960', 'Mermas de inventario', 'gasto', 'D', null, '501', { cc_required: 1 }),
  A('5990', 'Uso de contingencia', 'gasto', 'D', null, '501', { cc_required: 1, notes: 'Al usarse, reclasificar a la naturaleza real del gasto.' }),
  A('5995', 'Compensación de costos por patrocinio en especie', 'gasto', 'A', null, '501', { cc_required: 1, notes: 'Contra-gasto: el modelo resta el valor en especie del costo operativo.' }),
  A('6000', 'Intereses y costo financiero', 'gasto', 'D', null, '701'),
  A('6100', 'Utilidad / pérdida cambiaria', 'gasto', 'D', null, '701', { notes: 'Saldo acreedor = utilidad cambiaria.' }),
  A('6200', 'Gastos no deducibles', 'gasto', 'D', null, '603'),
];

export const COST_CENTERS = [
  ['CC100', 'Talento / Booking', 'Talent Finance', 'Garantías + viaje y hospitalidad de artistas'],
  ['CC200', 'Producción / Escenarios', 'Production Director', 'Mainstage + escenarios + AV'],
  ['CC210', 'Venue / Infraestructura del sitio', 'Venue Director', 'Venue, sitio e infraestructura temporal'],
  ['CC220', 'Energía / Servicios', 'Technical Director', 'Generadores, distribución, combustible'],
  ['CC300', 'Seguridad / Médico', 'Safety Director', 'Life safety integral'],
  ['CC310', 'Movilidad / Transporte', 'Mobility Director', 'Tránsito, shuttles, operación terrestre'],
  ['CC320', 'Sanitarios / Limpieza', 'Site Ops', 'Agua, sanitarios, residuos, limpieza'],
  ['CC400', 'Personas / Operaciones', 'COO', 'Staff, acreditación, centro de mando'],
  ['CC500', 'Marketing / PR', 'CMO', 'Adquisición internacional y PR'],
  ['CC510', 'Contenido / Medios', 'Media Director', 'Captura, broadcast, licencias'],
  ['CC600', 'Legal / Seguros / Permisos', 'Legal / Risk', 'Profesionales, permisos, seguros'],
  ['CC700', 'Tecnología / Administración', 'CTO / CFO', 'Tecnología del evento, comando, administración'],
  ['CC800', 'Atención al asistente', 'Guest Ops', 'Servicio variable por pase'],
  ['CC820', 'Costo de ventas propias', 'Concessions Lead', 'Solo si el SPV opera barras, tienda o kits propios (no modelado)'],
  ['CC900', 'Contingencia', 'CFO / Board', 'Reserva controlada'],
  ['CC910', 'Compensación por patrocinio en especie', 'Commercial', 'Meta de compensación; no es efectivo'],
];

// [code, department, category, description, owner, account, cost_center]
export const COST_CODES = [
  ['TAL-GUA-001', 'Talento', 'Garantía', 'Garantía de presentación de artista', 'Talent Buyer', '5000', 'CC100'],
  ['TAL-TRV-001', 'Talento', 'Viaje', 'Vuelos y hospitalidad de artistas', 'Artist Relations', '5010', 'CC100'],
  ['PRO-STG-001', 'Producción', 'Escenario', 'Estructura del mainstage', 'Production Director', '5100', 'CC200'],
  ['PRO-STG-002', 'Producción', 'Escenario', 'Escenarios adicionales', 'Production Director', '5100', 'CC200'],
  ['PRO-AVL-001', 'Producción', 'AV / Láser / Video', 'Audio, iluminación, láser y video', 'Technical Director', '5100', 'CC200'],
  ['VEN-SIT-001', 'Venue', 'Sitio', 'Venue e infraestructura del sitio', 'Venue Director', '5200', 'CC210'],
  ['PWR-GEN-001', 'Energía', 'Generadores', 'Generadores, combustible y distribución', 'Technical Director', '5300', 'CC220'],
  ['SAF-SEC-001', 'Seguridad', 'Seguridad', 'Personal y equipo de seguridad', 'Security Director', '5400', 'CC300'],
  ['SAF-MED-001', 'Seguridad', 'Médico', 'Médico, ambulancias y hospital', 'Medical Director', '5400', 'CC300'],
  ['MOB-TRN-001', 'Movilidad', 'Transporte', 'Shuttles y transporte', 'Mobility Director', '5500', 'CC310'],
  ['SAN-WST-001', 'Sanitarios', 'Residuos / limpieza', 'Sanitarios, residuos y limpieza', 'Site Ops', '5600', 'CC320'],
  ['OPS-STF-001', 'Operaciones', 'Staff', 'Staff y acreditación', 'COO', '5700', 'CC400'],
  ['MKT-PAI-001', 'Marketing', 'Medios pagados', 'Compra de medios / performance', 'CMO', '5800', 'CC500'],
  ['MKT-PRS-001', 'Marketing', 'PR', 'Agencia de PR y comunicación', 'CMO', '5800', 'CC500'],
  ['MED-CAP-001', 'Contenido', 'Captura', 'Contenido, broadcast y captura', 'Media Director', '5810', 'CC510'],
  ['LEG-INS-001', 'Legal/Riesgo', 'Seguros', 'Seguros del evento', 'Risk Lead', '5900', 'CC600'],
  ['LEG-LGL-001', 'Legal/Riesgo', 'Asesoría', 'Asesoría legal, fiscal y auditoría', 'General Counsel', '5900', 'CC600'],
  ['LEG-PER-001', 'Legal/Riesgo', 'Permisos', 'Derechos y permisos gubernamentales', 'Permits Lead', '5905', 'CC600'],
  ['TEC-NET-001', 'Tecnología', 'Red', 'Red, POS y tecnología de acceso', 'CTO', '5910', 'CC700'],
  ['TEC-FEE-001', 'Tecnología', 'Comisiones', 'Comisiones bancarias y de procesadores', 'CFO', '5915', 'CC700'],
  ['GST-GST-001', 'Asistente', 'Servicio', 'Pulseras, agua y servicios al asistente', 'Guest Ops', '5920', 'CC800'],
  ['GST-FNB-001', 'Concesiones', 'Costo de ventas', 'Costo de bebidas y alimentos propios', 'Concessions Lead', '5930', 'CC820'],
  ['GST-MER-001', 'Concesiones', 'Costo de ventas', 'Costo de mercancía', 'Concessions Lead', '5940', 'CC820'],
  ['GST-KIT-001', 'Concesiones', 'Costo de ventas', 'Costo de kits y rentas', 'Concessions Lead', '5950', 'CC820'],
  ['GST-MRM-001', 'Concesiones', 'Mermas', 'Mermas de inventario', 'Concessions Lead', '5960', 'CC820'],
  ['CON-CON-001', 'Contingencia', 'Reserva', 'Uso de contingencia (reclasificar)', 'CFO', '5990', 'CC900'],
  ['SPN-OFF-001', 'Patrocinio', 'Especie', 'Compensación por patrocinio en especie', 'Commercial', '5995', 'CC910'],
];

// ── Presupuesto por escenario (libro 03, sección 03). MXN millones: [conservador, base, upside] ──
const REV = [
  ['Boletaje neto (sin IVA ni comisiones)', '4000,4090', null, [531.0664, 860.2819, 1239.6196], 'Commercial Finance'],
  ['Patrocinio en efectivo', '4100', null, [90, 170, 250], 'Commercial'],
  ['Hospitalidad / mesas / decks', '4200,4210', null, [20, 45, 80], 'Hospitality Finance'],
  ['Comisiones de hotel y viaje', '4300', null, [12, 25, 45], 'Hospitality Finance'],
  ['Participación A&B', '4400,4410,4420', null, [20, 45, 75], 'F&B Finance'],
  ['Mercancía', '4500,4510', null, [5, 10, 18], 'Commercial Finance'],
  ['Movilidad / estacionamiento', '4600', null, [4, 10, 18], 'Mobility'],
  ['Medios / licencias', '4700', null, [2, 8, 15], 'Media'],
  ['Afterparties / satélites', '4800', null, [5, 15, 30], 'Commercial Finance'],
  ['Otros ingresos', '4900,4990', null, [0, 0, 0], 'Controller'],
];
const COST = [
  ['Garantías de artistas', 'TAL-GUA-001', 'CC100', [206.4612, 304.9481, 416.9883], 'Talent Finance'],
  ['Viaje y hospitalidad de artistas', 'TAL-TRV-001', 'CC100', [30.9692, 45.7422, 62.5482], 'Talent Finance'],
  ['Mainstage monumental', 'PRO-STG-001', 'CC200', [80, 110, 140], 'Production'],
  ['Escenarios adicionales', 'PRO-STG-002', 'CC200', [40, 60, 80], 'Production'],
  ['Audio / iluminación / láser / video', 'PRO-AVL-001', 'CC200', [40, 55, 75], 'Production'],
  ['Venue / sitio / infraestructura temporal', 'VEN-SIT-001', 'CC210', [30, 45, 65], 'Venue'],
  ['Energía / generadores / servicios', 'PWR-GEN-001', 'CC220', [18, 28, 38], 'Production'],
  ['Seguridad / médico / emergencias', 'SAF-SEC-001,SAF-MED-001', 'CC300', [18, 26, 36], 'Safety'],
  ['Transporte / tránsito', 'MOB-TRN-001', 'CC310', [12, 18, 28], 'Mobility'],
  ['Sanitarios / agua / limpieza', 'SAN-WST-001', 'CC320', [8, 12, 18], 'Site Ops'],
  ['Staff / operaciones / acreditación', 'OPS-STF-001', 'CC400', [18, 26, 36], 'COO'],
  ['Marketing internacional / PR', 'MKT-PAI-001,MKT-PRS-001', 'CC500', [45, 70, 100], 'CMO'],
  ['Contenido / broadcast / captura', 'MED-CAP-001', 'CC510', [12, 20, 30], 'Media'],
  ['Seguros / legal / permisos', 'LEG-INS-001,LEG-LGL-001,LEG-PER-001', 'CC600', [12, 18, 28], 'Legal/Risk'],
  ['Administración / tecnología / centro de mando', 'TEC-NET-001,TEC-FEE-001', 'CC700', [10, 15, 22], 'CTO/CFO'],
  ['Atención variable al asistente', 'GST-GST-001', 'CC800', [26, 39, 52], 'Guest Ops'],
  ['Costo de ventas propias (no modelado)', 'GST-FNB-001,GST-MER-001,GST-KIT-001,GST-MRM-001', 'CC820', [0, 0, 0], 'Concessions Lead'],
  ['Reserva de contingencia', 'CON-CON-001', 'CC900', [48.5144, 89.269, 147.3044], 'CFO/Board'],
  ['Compensación por patrocinio en especie', 'SPN-OFF-001', 'CC910', [-30, -45, -60], 'Commercial'],
];
const FIN = [['Costo financiero (debajo de EBITDA)', '6000,6100', null, [15.8, 12.4, 6.3], 'Treasury']];

// Flujo mensual base (libro 03, sección 07): meses relativos al evento (0 = mes del evento).
const CASHFLOW_BASE = {
  'Cobranza de boletos': [0, 43.0141, 43.0141, 60.2197, 68.8226, 86.0282, 86.0282, 103.2338, 129.0423, 154.8508, 86.0282, 0],
  'Cobranza de patrocinios': [17, 0, 17, 0, 25.5, 0, 34, 0, 42.5, 0, 34, 0],
  'Otros ingresos': [0, 0, 0, 0, 0, 7.9, 7.9, 15.8, 23.7, 31.6, 63.2, 7.9],
  'Egresos totales': [-3.5, -56.1036, -32.8135, -7, -104.417, -13.8135, -77.6269, -90.765, -103.4404, -195.8919, -244.7744, -6.8135],
};

// ── Terceros y contratos del plan ────────────────────────────────────────
const SPONSORS = [
  ['SP-001', 'Title / Founding Partner', 'Title', 50, [0.5, 0.5]],
  ['SP-002', 'Payment Partner', 'Pagos', 20, [0.5, 0.5]],
  ['SP-003', 'Beverage Partner', 'Bebidas', 20, [0.5, 0.5]],
  ['SP-004', 'Hotel / Hospitality Partner', 'Hotel', 25, [0.4, 0.6]],
  ['SP-005', 'Airline / Mobility Partner', 'Aerolínea / viaje', 15, [0.5, 0.5]],
  ['SP-006', 'Telecom / Technology', 'Telecom', 15, [0.5, 0.5]],
  ['SP-007', 'Auto / Luxury / Supporting', 'Automotriz / portafolio', 25, [0.5, 0.5]],
];

// Planning roster (libro 10): honorarios de planeación, NO contratos. Confidencial.
const ARTISTS = [
  ['ART-001', 'Massano', 'Día 1', 'Melodic / Future', 'Support / International', 175000],
  ['ART-002', 'Miss Monique', 'Día 1', 'Melodic / Future', 'Support / International', 175000],
  ['ART-003', 'Argy', 'Día 1', 'Melodic / Future', 'Support / International', 225000],
  ['ART-004', 'HUGEL', 'Día 2', 'House / Ibiza', 'Support / International', 250000],
  ['ART-005', 'ARTBAT', 'Día 1', 'Melodic / Future', 'Upper-mid', 400000],
  ['ART-006', 'Adriatique', 'Día 1', 'Melodic / Future', 'Upper-mid', 400000],
  ['ART-007', 'Michael Bibi', 'Día 2', 'House / Ibiza', 'Upper-mid', 500000],
  ['ART-008', 'Chris Lake', 'Día 2', 'House / Ibiza', 'Upper-mid', 550000],
  ['ART-009', 'Black Coffee', 'Día 2', 'House / Ibiza', 'Headliner', 700000],
  ['ART-010', 'Solomun', 'Día 3', 'Underground / Immersive', 'Headliner', 700000],
  ['ART-011', 'Charlotte de Witte', 'Día 3', 'Underground / Immersive', 'Headliner', 450000],
  ['ART-012', 'FISHER', 'Día 2', 'House / Ibiza', 'Headliner', 600000],
  ['ART-013', 'John Summit', 'Día 2', 'House / Ibiza', 'Headliner', 800000],
  ['ART-014', 'Anyma', 'Día 1', 'Melodic / Future', 'Super-headliner', 2000000],
  ['ART-015', 'Eric Prydz', 'Día 3', 'Underground / Immersive', 'Headliner', 900000],
  ['ART-016', 'Swedish House Mafia', 'Día 4', 'Global Mainstage', 'Super-headliner', 2000000],
  ['ART-017', 'Martin Garrix', 'Día 4', 'Global Mainstage', 'Super-headliner', 1300000],
  ['ART-018', 'David Guetta', 'Día 4', 'Global Mainstage', 'Super-headliner', 2000000],
  ['ART-019', 'Calvin Harris', 'Día 4', 'Global Mainstage', 'Super-headliner', 2750000],
];

// Paquetes de contratación (libro 03 secc. 15 + Master Plan secc. 20).
const PACKAGES = [
  ['Mainstage', 110, 'PRO-STG-001', [0.2, 'M-6'], [0.5, 'M-2'], [0.3, 'Post-evento'], 'M-12 RFP → M-8 adjudicación', 'Ingeniería, viento, lastre, mano de obra, montaje/desmontaje, seguros'],
  ['Escenarios adicionales', 60, 'PRO-STG-002', [0.2, 'M-6'], [0.5, 'M-2'], [0.3, 'Post-evento'], 'M-12 → M-8', 'Ambientes complementarios sin cruce de sonido'],
  ['Audio / iluminación / láser / video', 55, 'PRO-AVL-001', [0.2, 'M-5'], [0.5, 'M-1'], [0.3, 'Post-evento'], 'M-11 → M-8', 'Audio, video, iluminación, láser, control, redundancia, plan de ruido'],
  ['Venue / infraestructura del sitio', 45, 'VEN-SIT-001', [0.25, 'M-8'], [0.5, 'M-2'], [0.25, 'Post-evento'], 'Con la opción del venue', 'Vallas, decking, BOH, oficinas, caminos, barreras, señalización'],
  ['Energía / generadores', 28, 'PWR-GEN-001', [0.2, 'M-4'], [0.5, 'M-1'], [0.3, 'Post-evento'], 'M-10 → M-7', 'Cuadro de cargas, redundancia, combustible, energía de emergencia'],
  ['Seguridad / médico', 26, 'SAF-SEC-001', [0.1, 'M-3'], [0.5, 'M-1'], [0.4, 'Post-evento'], 'M-10 → M-7', 'Registro, modelo de staffing, comando, hospital/ambulancias'],
  ['Transporte', 18, 'MOB-TRN-001', [0.1, 'M-3'], [0.5, 'M-1'], [0.4, 'Post-evento'], 'M-10 → M-7', 'Flota, depósitos, despacho, operación de tránsito, vehículos accesibles'],
  ['Sanitarios / limpieza', 12, 'SAN-WST-001', [0.1, 'M-3'], [0.5, 'M-1'], [0.4, 'Post-evento'], 'M-8 → M-5', 'Capacidad, servicio, accesibilidad, separación de residuos'],
  ['Tecnología / centro de mando', 15, 'TEC-NET-001', [0.2, 'M-4'], [0.5, 'M-1'], [0.3, 'Post-evento'], 'M-10 → M-7', 'Hardware, backhaul, liquidación, modo offline, seguridad'],
  ['Contenido / broadcast', 20, 'MED-CAP-001', [null, ''], [null, ''], [null, ''], 'M-9 → M-5', 'Derechos, plan de cámaras, entregables de patrocinio, conectividad'],
  ['Staff temporal', 26, 'OPS-STF-001', [null, ''], [null, ''], [null, ''], 'M-6 → M-3', 'Acreditación, servicio al asistente, logística, capacitación'],
  ['Broker y aseguradoras', null, 'LEG-INS-001', [null, ''], [null, ''], [null, ''], 'M-16 en adelante', 'RC, cancelación, no presentación, clima'],
  ['Boletera / control de acceso', null, 'TEC-FEE-001', [null, ''], [null, ''], [null, ''], 'M-14 → M-11', 'Comisiones, liquidación, propiedad de datos, APIs, fraude, soporte'],
  ['Cashless / POS / red', null, 'TEC-NET-001', [null, ''], [null, ''], [null, ''], 'M-10 → M-7', 'Hardware, liquidación, modo offline, PCI'],
];

const BANKS = [
  ['BA-001', 'Cuenta operativa', 'Capital, transferencias, cobros operativos → proveedores, nómina, impuestos', 'MXN', '1010', 'banco', 0, 'Firma mancomunada', 'Maker-checker + matriz de facultades'],
  ['BA-002', 'Liquidación de boletaje / merchant', 'Liquidaciones del procesador → barrido a operativa, reembolsos, contracargos', 'MXN', '1020', 'banco', 1, 'Controlada', 'Conciliación diaria'],
  ['BA-003', 'Cobranza de patrocinios', 'Facturas de patrocinio → barrido / obligaciones del evento', 'MXN', '1030', 'banco', 0, 'Firma mancomunada', 'Conciliación contra CxC'],
  ['BA-004', 'Cuenta USD artistas', 'Compras de USD → artistas/agencias y costos extranjeros aprobados', 'USD', '1040', 'banco', 0, 'Firma mancomunada', 'Checklist de contrato y pago'],
  ['BA-005', 'Reserva fiscal', 'Traspasos de reserva → solo pago de impuestos', 'MXN', '1050', 'banco', 1, 'Restringida', 'CFO + Fiscal'],
  ['BA-006', 'Reserva post-evento / reclamaciones', 'Reserva de cierre → solo liquidaciones aprobadas', 'MXN', '1060', 'banco', 1, 'Restringida', 'Liberación del Consejo'],
  ['PSP-01', 'Stripe (ventas web)', 'Cobros con tarjeta del sitio → depósito a BA-002', 'MXN', '1025', 'procesador', 0, '', 'Conciliar contra depósitos'],
  ['CLS-01', 'Proveedor cashless', 'Recargas de pulseras → liquidación al SPV', 'MXN', '1026', 'procesador', 0, '', 'Conciliación diaria en el evento'],
  ['CAJA-01', 'Caja chica', 'Solo gastos menores con comprobante', 'MXN', '1070', 'caja', 0, 'Custodio nombrado', 'Arqueo diario en montaje/evento'],
  ['TRN-01', 'Efectivo en tránsito', 'Efectivo de taquillas y barras por depositar', 'MXN', '1080', 'caja', 0, 'Custodio + traslado de valores', 'Corte y arqueo por turno'],
];

// Matriz de permisos (libro 05, sección 01) + permisos del Master Plan (alcohol, ZOFEMAT).
const PERMITS = [
  ['MRM-05-PER-003', 'Permiso/autorización municipal del evento', 'Secretaría General / Municipio', 'Requerido', 'Crítico', 'Gate C', 'M-10', 'M-7', 'MPDC-SG-D-AEECP-009', 'Tarifa municipal / tipo de evento'],
  ['MRM-05-PER-004', 'Anuencia para evento masivo', 'Protección Civil', 'Requerido', 'Crítico', 'Gate C', 'M-10', 'M-7', 'MPDC-SPCPRYB-DT-AESO-004', 'Derechos municipales vigentes'],
  ['MRM-05-PER-005', 'Autorización de Secretaría General', 'Secretaría General', 'Requerido', 'Crítico', 'Gate C', 'M-10', 'M-7', 'Ruta de autorización de eventos de SG', null],
  ['MRM-05-PER-006', 'Protección Civil (programa e inspección)', 'Protección Civil', 'Requerido', 'Crítico', 'Gate D/E', 'M-10', 'M-7', 'MPDC-SPCPRYB-DT-AESO-004 + inspección', null],
  ['MRM-05-PER-007', 'Bomberos', 'PC / Bomberos', 'Condicional', 'Crítico', 'Gate D/E', 'M-6', 'M-3', 'Confirmar revisión de bomberos por separado', null],
  ['MRM-05-PER-008', 'Medio Ambiente', 'Medio Ambiente', 'Condicional', 'Crítico', 'Gate C/D', 'M-10', 'M-7', 'MPDC-SMASyCC-PAO-EA-EE-003', null],
  ['MRM-05-PER-009', 'Uso de suelo cuando corresponda', 'Desarrollo Urbano', 'Condicional', 'Crítico', 'Gate B/C', 'M-10', 'M-7', 'Certificado de uso de suelo', null],
  ['MRM-05-PER-010', 'Tránsito', 'Dirección de Tránsito', 'Condicional', 'Crítico', 'Gate C/D', 'M-6', 'M-3', 'Anuencia de Tránsito', null],
  ['MRM-05-PER-011', 'Seguridad Pública', 'Seguridad Ciudadana', 'Condicional', 'Crítico', 'Gate D/E', 'M-6', 'M-3', 'Coordinación / despliegue', null],
  ['MRM-05-PER-012', 'Turismo cuando corresponda', 'Turismo', 'Condicional', 'Medio', 'Gate C', 'Continuo', 'Continuo', 'Notificación / coordinación', null],
  ['MRM-05-PER-013', 'Espectáculos públicos', 'Secretaría General / Tesorería', 'Condicional', 'Alto', 'Gate C', 'M-10', 'Continuo', 'Ruta municipal de espectáculos', null],
  ['MRM-05-PER-014', 'Anuncios / publicidad exterior', 'Desarrollo Urbano', 'Condicional', 'Alto', 'Gate C/D', 'M-6', 'M-3', 'MPDC-SOT-DDUYF-SEU-LAPT-014', 'Tipo / área / duración'],
  ['MRM-05-PER-015', 'Licencias temporales (construcción)', 'Desarrollo Urbano / Tesorería', 'Condicional', 'Alto', 'Gate C/D', 'M-6', 'M-3', 'MPDC-SOT-DDUYF-SOAYC-PT-010', 'Alcance / área / tarifa municipal'],
  ['MRM-05-PER-016', 'Ocupación de vía pública', 'Obras Públicas / Municipio', 'Condicional', 'Alto', 'Gate C/D', 'M-6', 'M-3', 'MPDC-SIyOP-SUBSIyOP-PUVP-002', 'Área / duración / tarifa'],
  ['MRM-05-PER-017', 'Cierres viales', 'Secretaría General / Tránsito', 'Condicional', 'Crítico', 'Gate D', 'M-6', 'M-3', 'MPDC-SG-D-CPC-001', 'Determinación municipal'],
  ['MRM-05-PER-018', 'Horarios extraordinarios', 'Tesorería / Ingresos', 'Condicional', 'Alto', 'Gate D', 'M-6', 'M-3', 'MPDC-TM-DI-EHE-005', 'Horas × categoría municipal (no reembolsable)'],
  ['MRM-05-PER-019', 'Permiso de sonido / emisiones', 'Medio Ambiente', 'Condicional', 'Crítico', 'Gate D', 'M-10', 'M-3', 'MPDC-SMASyCC-PAO-EA-EE-003', 'Derechos municipales vigentes'],
  ['MRM-05-PER-020', 'Permisos por estructuras temporales', 'Desarrollo Urbano / PC', 'Condicional', 'Crítico', 'Gate D', 'M-6', 'M-3', 'MPDC-SOT-DDUYF-SOAYC-PT-010 + PC', null],
  ['MRM-05-PER-021', 'Inspecciones', 'Autoridades', 'Requerido', 'Crítico', 'Gate D/E', 'Continuo', 'Continuo', null, null],
  ['MRM-05-PER-022', 'Dictámenes técnicos', 'Autoridades / profesionales', 'Requerido', 'Crítico', 'Gate D/E', 'Continuo', 'Continuo', null, null],
  ['MRM-05-PER-023', 'Recibos de derechos', 'Tesorería / Autoridades', 'Requerido', 'Alto', 'Por trámite', 'Continuo', 'Continuo', null, null],
  ['MRM-05-PER-024', 'Actas de visita', 'Inspectores', 'Requerido', 'Alto', 'Inspección', 'Continuo', 'Continuo', null, null],
  ['MRM-05-PER-025', 'Resoluciones', 'Autoridades', 'Requerido', 'Crítico', 'Por permiso', 'Continuo', 'Continuo', null, null],
  ['MRM-05-PER-026', 'Evidencias de cumplimiento', 'PMO / Legal / Operaciones', 'Requerido', 'Crítico', 'Gate E / Cierre', 'Continuo', 'Continuo', null, null],
  ['MP-ALC-001', 'Permiso especial de venta de bebidas alcohólicas', 'SEFIPLAN Quintana Roo', 'Requerido si hay venta de alcohol', 'Crítico', 'Gate E', 'M-4', 'M-2', 'QROO-SEFIPLAN-TS-010', 'Requiere anuencia municipal y registros fiscales'],
  ['MP-ZOF-001', 'Factibilidad ZOFEMAT para evento especial', 'Municipio — ZOFEMAT', 'Condicional (si usa playa)', 'Alto', 'Gate C/D', 'M-9', 'M-4', 'MPDC-SMASyCC-ZOFEMAT-FUAEE-019', null],
  ['MP-ZOF-002', 'Permiso / concesión federal ZOFEMAT', 'SEMARNAT', 'Condicional (si usa playa)', 'Alto', 'Gate B/C', 'M-12', 'M-6', 'SEMARNAT-01-005 / SEMARNAT219', null],
  ['MP-FX-001', 'Pirotecnia / efectos especiales', 'Autoridades competentes', 'Solo si se usan', 'Alto', 'Gate E', 'M-4', 'M-1', null, 'Evitar por defecto hasta confirmar permiso y seguro'],
];

const INSURANCE = [
  'Responsabilidad civil general / terceros',
  'Cancelación o abandono del evento',
  'No presentación de artistas (anchors)',
  'Estructuras temporales, propiedad y equipo',
  'Riesgos de trabajo / personal',
  'Ciber y privacidad (boletaje y datos)',
  'Clima y tormentas con nombre',
];

// Productos: catálogo del sitio + productos de operación. Precios de los accesos: modelo de planeación (con IVA).
const t = (sku, web_id, name, category, extra = {}) => ({ sku, web_id, name, category, iva_rate: 0.16, ...extra });
const PRODUCTS = [
  t('BOL-GA', 'ticket-ga', 'GA 4 días', 'boleto', { plan_price: px(10900), plan_mix: 0.58, capacity: 34800, revenue_account: '4000', max_per_order: 8 }),
  t('BOL-GAP', 'ticket-gaplus', 'GA+', 'boleto', { plan_price: px(16900), plan_mix: 0.2, capacity: 12000, revenue_account: '4000', max_per_order: 8 }),
  t('BOL-VIP', 'ticket-vip', 'VIP', 'boleto', { plan_price: px(28900), plan_mix: 0.13, capacity: 7800, revenue_account: '4000', max_per_order: 8 }),
  t('BOL-VIPP', 'ticket-vippremium', 'VIP Premium', 'boleto', { plan_price: px(44900), plan_mix: 0.07, capacity: 4200, revenue_account: '4000', max_per_order: 6 }),
  t('BOL-PLAT', 'ticket-platinum', 'Platinum Experience', 'boleto', { plan_price: px(75000), plan_mix: 0.02, capacity: 1200, revenue_account: '4000', max_per_order: 4 }),
  t('PAQ-ESS', 'package-essential', 'Paquete Solo boleto', 'paquete', { revenue_account: '4210', max_per_order: 6 }),
  t('PAQ-EXP', 'package-plus', 'Paquete Express', 'paquete', { revenue_account: '4210', max_per_order: 6 }),
  t('PAQ-VIP', 'package-premium', 'Paquete VIP Completo', 'paquete', { revenue_account: '4210', max_per_order: 6 }),
  t('PAQ-STAY', 'package-stay', 'Paquete Estancia', 'paquete', { revenue_account: '4210', max_per_order: 6 }),
  t('PAQ-SIG', 'package-signature', 'Paquete Signature', 'paquete', { revenue_account: '4210', max_per_order: 4 }),
  t('VIP-M6', 'vip-table6', 'Mesa VIP para 6', 'vip', { revenue_account: '4200', max_per_order: 1 }),
  t('VIP-M10', 'vip-table10', 'Mesa VIP para 10', 'vip', { revenue_account: '4200', max_per_order: 1 }),
  t('VIP-DECK', 'vip-deck', 'Deck privado', 'vip', { revenue_account: '4200', max_per_order: 1 }),
  t('VIP-BOT', 'vip-bottle', 'Servicio de botella', 'vip', { revenue_account: '4200', max_per_order: 4, alcohol: 1 }),
  t('VIP-FAST', 'vip-fast', 'Entrada rápida', 'vip', { revenue_account: '4200', max_per_order: 8 }),
  t('EST-PRIV', 'vip-parking', 'Estacionamiento privado (VIP)', 'estacionamiento', { revenue_account: '4600', max_per_order: 2 }),
  t('EST-GEN', null, 'Estacionamiento general (4 días)', 'estacionamiento', { revenue_account: '4600', notes: 'Cupo limitado; se reserva con el boleto.' }),
  t('EST-PRE', null, 'Estacionamiento premium (4 días)', 'estacionamiento', { revenue_account: '4600' }),
  t('MOV-PNR', null, 'Park & ride (4 días)', 'movilidad', { revenue_account: '4600', notes: 'Si la sede lo requiere.' }),
  t('MOV-SHT', null, 'Shuttle desde zona hotelera (4 días)', 'movilidad', { revenue_account: '4600' }),
  t('MOV-APT', null, 'Traslado aeropuerto ↔ hotel', 'movilidad', { revenue_account: '4600' }),
  t('MOV-PRV', null, 'Traslado privado (VIP / Platinum)', 'movilidad', { revenue_account: '4600' }),
  t('KIT-ESS', 'kit-essential', 'Kit Esencial', 'kit', { revenue_account: '4510', track_inventory: 1, max_per_order: 8 }),
  t('KIT-CNF', 'kit-comfort', 'Kit Confort', 'kit', { revenue_account: '4510', track_inventory: 1, max_per_order: 8 }),
  t('KIT-FES', 'kit-festival', 'Kit Festival', 'kit', { revenue_account: '4510', track_inventory: 1, max_per_order: 8 }),
  t('KIT-VIP', 'kit-vip', 'Kit VIP', 'kit', { revenue_account: '4510', track_inventory: 1, max_per_order: 8 }),
  t('KIT-VIA', 'kit-traveler', 'Kit Viajero', 'kit', { revenue_account: '4510', track_inventory: 1, max_per_order: 8 }),
  t('REN-LCK', 'rental-locker', 'Locker (4 días)', 'renta', { revenue_account: '4510', max_per_order: 4 }),
  t('REN-PWB', 'rental-powerbank', 'Power bank (4 días)', 'renta', { revenue_account: '4510', max_per_order: 4 }),
  t('REN-PON', 'rental-poncho', 'Poncho', 'renta', { revenue_account: '4510', track_inventory: 1, max_per_order: 8 }),
  ...['Playera', 'Hoodie', 'Gorra', 'Bandana', 'Póster', 'Vaso', 'Termo', 'Bolsa', 'Edición limitada', 'Coleccionable'].map((n, i) =>
    t(`MER-${String(i + 1).padStart(2, '0')}`, null, n, 'merch', { revenue_account: '4500', track_inventory: 1, deferred: 0 }),
  ),
  t('MER-ART', null, 'Merch de artistas (consignación)', 'merch', { revenue_account: '4500', track_inventory: 1, deferred: 0, notes: 'Reparto con el artista según contrato.' }),
  t('AYB-CER', null, 'Cerveza', 'bebida', { revenue_account: '4410', track_inventory: 1, deferred: 0, alcohol: 1, notes: 'Solo si el SPV opera barras propias.' }),
  t('AYB-COC', null, 'Coctel / destilado', 'bebida', { revenue_account: '4410', track_inventory: 1, deferred: 0, alcohol: 1, notes: 'Solo si el SPV opera barras propias.' }),
  t('AYB-BOT', null, 'Botella (barra / VIP)', 'bebida', { revenue_account: '4410', track_inventory: 1, deferred: 0, alcohol: 1 }),
  t('AYB-AGU', null, 'Agua embotellada', 'bebida', { revenue_account: '4410', track_inventory: 1, deferred: 0 }),
  t('AYB-ENE', null, 'Bebida energética / refresco', 'bebida', { revenue_account: '4410', track_inventory: 1, deferred: 0 }),
  t('AYB-ALI', null, 'Alimentos', 'alimento', { revenue_account: '4420', track_inventory: 0, deferred: 0 }),
];

const AUDIT_LIST = [
  ['Bancos / efectivo', 'Confirmar saldos; conciliar todas las cuentas del evento', 'Controller / Auditor', 'Conciliación / confirmación bancaria'],
  ['Boletaje', 'Conciliar boletos emitidos, vendidos, reembolsados, contracargos, comisiones y efectivo', 'Commercial Finance', 'Liquidación de boletaje'],
  ['Patrocinios', 'Conciliar contratos, facturación, cobranza y derechos entregados', 'Commercial / Controller', 'CxC y calendario de ingresos de patrocinio'],
  ['Artistas', 'Ligar contratos, anticipos, liquidaciones, retenciones y viajes', 'Talent Finance / Fiscal', 'Liquidación por artista'],
  ['Proveedores', 'Cruce triple contrato/OC + recepción + factura + pago', 'CxP / Compras', 'Liquidación de proveedores'],
  ['Nómina / staff', 'Ligar plantilla, tiempos, nómina y staff tercerizado', 'RH / Controller', 'Conciliación de nómina'],
  ['Impuestos', 'Conciliar IVA, retenciones, nómina estatal/federal y declaraciones', 'Fiscal', 'Memo de cierre fiscal'],
  ['Deuda / financiamiento', 'Conciliar disposiciones, intereses, comisiones y liquidación', 'Tesorería', 'Constancia de liquidación de la línea'],
  ['Saldos anticipados', 'Depurar anticipos, provisiones y depósitos pendientes', 'Controller', 'Balance depurado'],
  ['Partes relacionadas', 'Identificar y validar aprobaciones, precios y soporte', 'Legal / CFO', 'Relación de partes relacionadas'],
  ['Waterfall', 'Recalcular la distribución después de reservas finales', 'CFO / Auditor', 'Certificado de distribución'],
  ['Excepciones de control', 'Reportar overrides, fraude, pagos duplicados y gasto sin soporte', 'Auditor / Consejo', 'Carta de observaciones'],
];
const PLAN90 = [
  ['S1', 'Nombrar Controller, líder de Tesorería y asesor fiscal', 'CFO', 'Crítica'],
  ['S1–2', 'Congelar catálogo de cuentas, centros y códigos de costo', 'Controller', 'Crítica'],
  ['S1–3', 'Abrir la arquitectura bancaria del SPV y controles de pago', 'Tesorería', 'Crítica'],
  ['S2–4', 'Cargar el presupuesto aprobado al libro de control y OCs', 'FP&A / Compras', 'Crítica'],
  ['S2–5', 'Convertir estimaciones de artistas y proveedores a calendarios por contrato', 'Talent Finance / Compras', 'Crítica'],
  ['S3–5', 'Auxiliares de CxC de patrocinio y liquidación de preventa', 'Commercial Finance', 'Alta'],
  ['S3–6', 'Flujo de 13 semanas a nivel contrato', 'Tesorería', 'Crítica'],
  ['S4–6', 'Negociar la línea de capital de trabajo y cerrar el calendario de deuda', 'CFO / Tesorería', 'Crítica'],
  ['S4–8', 'Matriz fiscal de ingresos, proveedores, artistas y pagos al extranjero', 'Asesor fiscal', 'Crítica'],
  ['S5–8', 'Implementar compras / OC / cruce triple en CxP', 'Compras / Controller', 'Crítica'],
  ['S6–10', 'Iniciar estados financieros mensuales y ciclo de variaciones', 'Controller / FP&A', 'Alta'],
  ['S8–12', 'Simulacro de liquidación, distribución y paquete de auditoría', 'CFO / Auditor', 'Alta'],
];

export const SETTINGS = {
  event: { name: 'MANDALAY Riviera Maya', edition: '', days: 4, start: '', end: '', venue: '', municipality: '', state: 'Quintana Roo', timezone: 'America/Cancun' },
  company: { legal_name: '', rfc: '', regime: '', address: '', fiscal_year_start: '01' },
  scenario: 'base',
  scenarios: {
    conservative: { name: 'Conservador', passes: 40000 },
    base: { name: 'Base', passes: 60000 },
    upside: { name: 'Upside', passes: 80000 },
  },
  // Resumen del Master Financial Model (libro 03, secc. 02), MXN millones.
  model: {
    conservative: { passes: 40000, gross_tickets: 670.48, net_tickets: 531.0664, sponsorship: 90, other: 68, revenue: 689.0664, opex: 624.9448, ebitda: 64.1216 },
    base: { passes: 60000, gross_tickets: 1086.12, net_tickets: 860.2819, sponsorship: 170, other: 158, revenue: 1188.2819, opex: 936.9594, ebitda: 251.3226, breakeven: 42472 },
    upside: { passes: 80000, gross_tickets: 1565.04, net_tickets: 1239.6196, sponsorship: 250, other: 281, revenue: 1770.6196, opex: 1314.841, ebitda: 455.7787 },
    variable_per_pass: 650,
    source: 'Mandalay_Riviera_Maya_03_Finanzas_Tesoreria_Contabilidad — modelo base 29-Sep-2026',
  },
  tax: {
    iva: 0.16,
    ret_isr_honorarios: 0.1,
    ret_iva_pf: 0.106667,
    ret_iva_fletes: 0.04,
    ret_isr_resico: 0.0125,
    isn: 0.03,
    espectaculos: null,
    foreign_artist: null,
    note: 'Tasas de planeación. El libro 03 exige que la retención a artistas extranjeros la confirme el asesor fiscal: queda vacía hasta su memo.',
  },
  fees: { stripe_pct: 0.036, stripe_fixed: 300, ticketing_pct: 0, cashless_pct: 0, note: 'Stripe México: tarifa estándar publicada para tarjetas nacionales (verificar contra el contrato). Boletera y cashless: según contrato.' },
  doa: { bands: [mm(0.25), mm(1), mm(5), mm(15)], note: 'Libro 03, secc. 22: umbrales ilustrativos; conciliar con la matriz corporativa y los poderes bancarios.' },
  liquidity_min: mm(25),
  fx_plan: 18.071,
  waterfall: { preferred: mm(160), pref_rate: 0.1, investor_split: 0.7, financing_cost: mm(12.4), hold_months: 15, reserve: 0 },
  wc: { limit: mm(90), rate: 0.15, commitment_fee: 0, arrangement_fee: 0, note: 'Tasa ILUSTRATIVA: reemplazar con el term sheet del acreedor.' },
  gates: [
    { gate: 'Gate 0', stage: 'Baseline / Concepto', target: 'M-24', status: 'Aprobado', condition: 'Línea base PMO; modelo inicial; mandato confirmado' },
    { gate: 'Gate A', stage: 'Desarrollo', target: 'M-22', status: 'En curso', condition: 'Ruta del SPV; criterios de venue; estrategia de booking; concepto de producción; inventario de patrocinio' },
    { gate: 'Gate B', stage: 'Validación comercial', target: 'M-16', status: 'Sin iniciar', condition: 'Opción/LOI del venue; ≥3 holds/ofertas anchor; pipeline de patrocinio calificado >100M; term sheet de boletera' },
    { gate: 'Gate C', stage: 'Lanzamiento / FID', target: 'M-10', status: 'Sin iniciar', condition: '≥2 headliners anchor contratados; patrocinio en efectivo firmado ≥75M; ruta de permisos; seguro asegurable; KPIs de preventa; prueba de liquidez' },
    { gate: 'Gate D', stage: 'Bloqueo de ejecución', target: 'M-5', status: 'Sin iniciar', condition: 'Permisos núcleo ingresados; ingeniería 60%; adjudicaciones de producción; prueba de cobertura de caja' },
    { gate: 'Gate E', stage: 'Preparación', target: 'M-1', status: 'Sin iniciar', condition: 'Permisos núcleo obtenidos; seguro emitido; ingeniería IFC; simulacro; checklist final' },
  ],
  ingest: { stripe_fee_estimate: true },
};

export function seed(db) {
  if (db.val('SELECT COUNT(*) FROM accounts')) return false;
  db.tx(() => {
    for (const [k, v] of Object.entries(SETTINGS)) db.setSetting(k, v);
    for (const a of ACCOUNTS) db.insert('accounts', a);
    for (const [code, name, owner, notes] of COST_CENTERS) db.insert('cost_centers', { code, name, owner, notes });
    for (const [code, department, category, description, owner, account, cost_center] of COST_CODES)
      db.insert('cost_codes', { code, department, category, description, owner, account, cost_center });

    const scen = ['conservative', 'base', 'upside'];
    let sort = 0;
    for (const [rows, kind, section] of [
      [REV, 'ingreso', 'operativo'],
      [COST, 'costo', 'operativo'],
      [FIN, 'costo', 'financiero'],
    ]) {
      for (const [name, map, cc, values, owner] of rows) {
        sort++;
        scen.forEach((s, i) =>
          db.insert('budget_lines', {
            scenario: s,
            kind,
            name,
            accounts: kind === 'ingreso' || section === 'financiero' ? map : null,
            cost_codes: kind === 'costo' && section !== 'financiero' ? map : null,
            cost_center: cc,
            amount: mm(values[i]),
            section,
            owner,
            sort,
          }),
        );
      }
    }
    for (const [line, values] of Object.entries(CASHFLOW_BASE))
      values.forEach((v, i) => db.insert('cashflow_plan', { scenario: 'base', line, month: i - 10, amount: mm(v) }));

    for (const [code, name, category, value, pcts] of SPONSORS) {
      const id = db.insert('sponsors', { code, name: `${name} (por definir)`, category, cash_value: mm(value), status: 'pipeline', notes: 'Meta del modelo, no comprometido.' });
      pcts.forEach((p, i) => db.insert('sponsor_installments', { sponsor_id: id, n: i + 1, pct: p, amount: Math.round(mm(value) * p) }));
    }
    for (const [code, name, day, world, tier, fee] of ARTISTS) {
      const id = db.insert('artists', {
        code,
        name,
        day,
        world,
        tier,
        fee_usd: fee * 100,
        fx_plan: 18.071,
        status: 'planeacion',
        travel_budget: Math.round(fee * 100 * 18.071 * 0.15),
        notes: 'Planning placeholder: honorario de planeación, no oferta ni contrato.',
      });
      [
        ['Anticipo 1', 0.2],
        ['Anticipo 2', 0.3],
        ['Saldo', 0.5],
      ].forEach(([kind, p]) => db.insert('artist_payments', { artist_id: id, kind, pct: p, amount_usd: Math.round(fee * 100 * p) }));
    }
    for (const [name, budget, cost_code, d, p, f, window, focus] of PACKAGES)
      db.insert('packages', { name, budget: mm(budget), cost_code, deposit_pct: d[0], deposit_when: d[1], progress_pct: p[0], progress_when: p[1], final_pct: f[0], final_when: f[1], window, focus });
    for (const [code, name, purpose, currency, account, kind, restricted, signatories, control] of BANKS)
      db.insert('bank_accounts', { code, name, purpose, currency, account, kind, restricted, signatories, control, status: kind === 'banco' ? 'no abierta' : 'por contratar' });
    for (const [code, name, authority, applicability, criticality, gate, target_submission, target_approval, route, fee_basis] of PERMITS)
      db.insert('permits', { code, name, authority, applicability, criticality, gate, target_submission, target_approval, route, fee_basis, owner: 'Permits Lead' });
    for (const coverage of INSURANCE) db.insert('insurance', { coverage });
    [
      ['CC-001', 35, 'Gate A — Desarrollo'],
      ['CC-002', 55, 'Gate B — Validación comercial'],
      ['CC-003', 70, 'Gate C — Lanzamiento / FID'],
    ].forEach(([code, amount, gate]) => db.insert('equity_calls', { code, investor: '[Inversionista líder]', commitment: mm(160), amount: mm(amount), gate }));
    for (const p of PRODUCTS) {
      const id = db.insert('products', { deferred: 1, ...p });
      if (p.category === 'boleto') {
        db.insert('ticket_phases', { product_id: id, name: 'Preventa', price: p.plan_price, sort: 1 });
        db.insert('ticket_phases', { product_id: id, name: 'Venta general', price: p.plan_price, sort: 2 });
      }
    }
    db.insert('operators', { name: 'Operador A&B principal (por licitar)', type: 'ayb', alcohol: 1, notes: 'Modelo base: participación del promotor. Definir % y mínimo garantizado en la licitación (M-9 → M-6).' });
    AUDIT_LIST.forEach(([item, procedure, owner, output], i) => db.insert('checklist', { list: 'auditoria', item, procedure, owner, output, sort: i }));
    PLAN90.forEach(([when, item, owner, output], i) => db.insert('checklist', { list: 'plan90', item: `${when} · ${item}`, owner, output: `Prioridad ${output}`, sort: i }));
  });
  return true;
}
