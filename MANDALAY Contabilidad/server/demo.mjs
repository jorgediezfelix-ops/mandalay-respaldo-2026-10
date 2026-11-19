// DATOS DE DEMOSTRACIÓN — 100% FICTICIOS. Solo se cargan en data/demo.db con `npm run demo`.
// Simulan una edición completa (preventa → evento → liquidación) usando las MISMAS operaciones que el sistema real,
// así que también sirven como prueba integral: si algo no cuadra, la generación se detiene.
import { hashPassword } from './auth.mjs';
import { addDays, M, today } from './money.mjs';
import * as ops from './ops.mjs';

const mm = (x) => Math.round(x * M);
const px = (x) => Math.round(x * 100);

function rng(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildDemo(db) {
  const rand = rng(20260917);
  const U = {};
  const users = [
    ['demo.direccion', 'Dirección DEMO', 'admin'],
    ['demo.contraloria', 'Contraloría DEMO', 'contador'],
    ['demo.tesoreria', 'Tesorería DEMO', 'tesoreria'],
    ['demo.compras', 'Compras DEMO', 'cxp'],
    ['demo.comercial', 'Comercial DEMO', 'comercial'],
    ['demo.auditoria', 'Auditoría DEMO', 'auditor'],
  ];
  for (const [username, name, role] of users) {
    const id = db.insert('users', { username, name, role, pass: hashPassword(globalThis.crypto.randomUUID()), created_at: new Date().toISOString() });
    U[role] = { id, username, name, role };
  }
  const { admin: DIR, contador: CON, tesoreria: TES, cxp: CXP, comercial: COM } = U;

  db.setSetting('event', { ...db.setting('event'), edition: 'DEMO', start: '2026-09-17', end: '2026-09-20', venue: 'Sede DEMO (ficticia)', municipality: 'Municipio DEMO' });
  db.setSetting('company', { legal_name: 'SPV DEMO Mandalay, S.A.P.I. de C.V. (ficticio)', rfc: 'DEM260101AB1', regime: '601 General de Ley PM', address: 'Domicilio DEMO' });
  db.setSetting('fees', { ...db.setting('fees'), ticketing_pct: 0.06, cashless_pct: 0.015, note: 'DEMO: comisiones ilustrativas.' });
  db.setSetting('tax', { ...db.setting('tax'), foreign_artist: 0.25, note: 'DEMO: la retención de 25% a artistas es ILUSTRATIVA. En el sistema real queda vacía hasta el memo fiscal.' });
  db.run("UPDATE bank_accounts SET status = 'activa', bank = 'Banco DEMO'");
  const bankId = (code) => db.val('SELECT id FROM bank_accounts WHERE code = ?', code);
  const B = { op: bankId('BA-001'), mer: bankId('BA-002'), spo: bankId('BA-003'), usd: bankId('BA-004'), tax: bankId('BA-005'), res: bankId('BA-006'), psp: bankId('PSP-01'), cls: bankId('CLS-01'), caja: bankId('CAJA-01'), trn: bankId('TRN-01') };

  // Tipos de cambio ficticios.
  const fxs = [
    ['2025-12-01', 18.2],
    ['2026-01-01', 18.05],
    ['2026-02-01', 17.9],
    ['2026-03-01', 18.3],
    ['2026-04-01', 18.6],
    ['2026-05-01', 18.4],
    ['2026-06-01', 18.1],
    ['2026-07-01', 17.95],
    ['2026-08-01', 18.2],
    ['2026-09-01', 18.35],
    ['2026-09-15', 18.5],
    ['2026-09-30', 18.42],
  ];
  for (const [date, rate] of fxs) db.insert('fx_rates', { date, currency: 'USD', rate, source: 'DEMO' });

  // ── Proveedores ficticios ──
  const V = {};
  const vendor = (key, name, code, extra = {}) => {
    V[key] = db.insert('vendors', { code: `PRV-${String(Object.keys(V).length + 1).padStart(3, '0')}`, name: `${name} (DEMO)`, legal_name: `${name}, S.A. de C.V. (DEMO)`, rfc: `DEM${String(100000 + Object.keys(V).length).slice(-6)}X${String(Object.keys(V).length).padStart(2, '0')}`, residence: 'MX', category: code, default_code: code, currency: 'MXN', bank: 'Banco DEMO', clabe: String(Math.floor(rand() * 1e17)).padStart(18, '0'), bank_verified: 1, bank_verified_by: 'demo.tesoreria', bank_verified_at: '2026-01-10', kyb: 'aprobado', insurance: 'vigente', ...extra });
  };
  vendor('stage', 'Escenarios Monumentales del Caribe', 'PRO-STG-001');
  vendor('stages2', 'Estructuras y Rigging Peninsular', 'PRO-STG-002');
  vendor('av', 'AudioVisual Global Tours LLC', 'PRO-AVL-001', { residence: 'Extranjero', country: 'Estados Unidos', rfc: null, foreign_tax_id: 'US-DEMO-001', currency: 'USD', legal_name: 'AudioVisual Global Tours LLC (DEMO)' });
  vendor('venue', 'Infraestructura Temporal QR', 'VEN-SIT-001');
  vendor('power', 'Energía Móvil del Sureste', 'PWR-GEN-001');
  vendor('sec', 'Seguridad Integral Riviera', 'SAF-SEC-001');
  vendor('med', 'Servicios Médicos de Eventos', 'SAF-MED-001');
  vendor('trn', 'Transportes Turísticos Maya', 'MOB-TRN-001');
  vendor('san', 'Sanitarios y Residuos Verdes', 'SAN-WST-001');
  vendor('staff', 'Staff y Acreditación Pro', 'OPS-STF-001');
  vendor('media', 'Agencia de Medios Digitales', 'MKT-PAI-001');
  vendor('pr', 'Comunicación y PR Internacional', 'MKT-PRS-001');
  vendor('content', 'Producciones de Contenido Aéreo', 'MED-CAP-001');
  vendor('ins', 'Aseguradora de Espectáculos', 'LEG-INS-001');
  vendor('legal', 'Despacho Legal y Fiscal', 'LEG-LGL-001');
  vendor('pc', 'Consultor de Protección Civil', 'LEG-LGL-001', { person_type: 'física', ret_isr: 0.1, ret_iva: 0.106667, legal_name: 'Consultor de Protección Civil (persona física, DEMO)' });
  vendor('tech', 'Red y Cashless Tecnología', 'TEC-NET-001');
  vendor('guest', 'Pulseras y Servicios al Asistente', 'GST-GST-001');
  vendor('travel', 'Hospitalidad de Artistas y Viajes', 'TAL-TRV-001');
  vendor('merch', 'Merch Textil Mexicana', 'GST-MER-001');
  for (const k of ['A', 'B', 'C']) vendor(`ag${k}`, `Agencia Internacional ${k}`, 'TAL-GUA-001', { residence: 'Extranjero', country: 'Países Bajos', rfc: null, foreign_tax_id: `NL-DEMO-${k}`, currency: 'USD', legal_name: `Agencia Internacional ${k} B.V. (DEMO)` });

  // ── Productos con precio (ficticio) ──
  const setPrice = (sku, pesos, extra = {}) => db.run(`UPDATE products SET price = ?, ${Object.keys(extra).map((k) => `${k} = ?`).concat('active = 1').join(', ')} WHERE sku = ?`, px(pesos), ...Object.values(extra), sku);
  for (const [sku, p] of [
    ['BOL-GA', 10900],
    ['BOL-GAP', 16900],
    ['BOL-VIP', 28900],
    ['BOL-VIPP', 44900],
    ['BOL-PLAT', 75000],
  ])
    setPrice(sku, p);
  db.run("UPDATE ticket_phases SET price = CAST(price * 0.85 AS INTEGER), allocation = (SELECT CAST(capacity * 0.25 AS INTEGER) FROM products WHERE products.id = ticket_phases.product_id), start_date = '2026-01-20', end_date = '2026-03-31' WHERE name = 'Preventa'");
  db.run("UPDATE ticket_phases SET start_date = '2026-04-01', end_date = '2026-09-20' WHERE name = 'Venta general'");
  const P = Object.fromEntries(db.all('SELECT id, sku FROM products').map((p) => [p.sku, p.id]));
  setPrice('PAQ-EXP', 13900);
  setPrice('PAQ-VIP', 34900);
  setPrice('VIP-M6', 120000, { capacity: 60 });
  setPrice('VIP-M10', 190000, { capacity: 40 });
  setPrice('VIP-DECK', 450000, { capacity: 12 });
  setPrice('VIP-BOT', 9500);
  setPrice('VIP-FAST', 1500, { capacity: 4000 });
  setPrice('EST-PRIV', 4800, { capacity: 150 });
  setPrice('EST-GEN', 1600, { capacity: 3000 });
  setPrice('EST-PRE', 3200, { capacity: 600 });
  setPrice('MOV-SHT', 1900, { capacity: 8000 });
  setPrice('MOV-APT', 1400);
  setPrice('MOV-PNR', 1200, { capacity: 2500 });
  setPrice('KIT-ESS', 690);
  setPrice('KIT-FES', 1190);
  setPrice('KIT-VIP', 2490);
  setPrice('REN-LCK', 1100, { capacity: 2500 });
  setPrice('REN-PWB', 650, { capacity: 3000 });
  setPrice('REN-PON', 180);
  const merch = [
    ['MER-01', 650, 0.34, 1400],
    ['MER-02', 1450, 0.38, 450],
    ['MER-03', 550, 0.3, 700],
    ['MER-05', 350, 0.25, 350],
    ['MER-06', 150, 0.2, 2200],
    ['MER-07', 450, 0.33, 600],
    ['MER-08', 390, 0.3, 450],
    ['MER-09', 1900, 0.4, 180],
    ['MER-10', 600, 0.35, 250],
  ];
  for (const [sku, price] of merch) setPrice(sku, price);

  // ── Línea de tiempo: cada operación se ejecuta en orden de fecha ──
  const T = [];
  let seq = 0;
  const at = (date, fn) => {
    const item = { date, fn, n: seq++ };
    let lo = 0;
    let hi = T.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (T[mid].date < date || (T[mid].date === date && T[mid].n < item.n)) lo = mid + 1;
      else hi = mid;
    }
    T.splice(lo, 0, item);
  };

  // Capital preferente.
  db.run("UPDATE equity_calls SET investor = 'Fondo Inversionista DEMO', bank_verified = 1, cp_status = 'cumplidas', bank_account = ?", B.op);
  for (const [code, date] of [
    ['CC-001', '2026-01-12'],
    ['CC-002', '2026-04-08'],
    ['CC-003', '2026-06-18'],
  ])
    at(date, () => ops.fundEquityCall(db, TES, db.val('SELECT id FROM equity_calls WHERE code = ?', code), { date }));

  // Pagos con flujo completo: solicita Compras → aprueba(n) Contraloría/Dirección → libera Tesorería.
  const pay = (input, date, bank = B.op, extra = {}) => {
    const requester = input.payee_type === 'otro' ? CON : CXP;
    const id = ops.requestPayment(db, requester, { ...input, date, bank_account: bank });
    const p = db.get('SELECT * FROM payments WHERE id = ?', id);
    const band = ops.doaBand(db, ops.paymentMxn(db, p));
    const board = band === 5 ? 'Acta CA-2026-03 (DEMO)' : undefined;
    const approvers = requester === CON ? [DIR] : band <= 2 ? [CON] : [CON, DIR];
    for (const a of approvers) ops.approvePayment(db, a, id, { board_ref: board });
    return ops.releasePayment(db, TES, id, { date, bank_account: bank, reference: `SPEI-${date.replace(/-/g, '')}-${id}`, ...extra });
  };

  // ── Artistas (nombres reemplazados: datos ficticios) ──
  const agencies = [V.agA, V.agB, V.agC];
  const artists = db.all('SELECT * FROM artists ORDER BY id');
  artists.forEach((a, i) => {
    const contracted = !['ART-002', 'ART-019'].includes(a.code);
    db.update('artists', 'id', a.id, {
      name: `Acto ${String(i + 1).padStart(2, '0')} — DEMO`,
      agency: `Agencia Internacional ${'ABC'[i % 3]} (DEMO)`,
      vendor_id: agencies[i % 3],
      status: a.code === 'ART-002' ? 'cancelado' : contracted ? 'contratado' : 'planeacion',
      contract_fee_usd: contracted ? Math.round(a.fee_usd * (0.92 + rand() * 0.16)) : null,
      tax_residence: 'Países Bajos (DEMO)',
      residency_cert: 1,
      treaty_review: 'concluida',
      withholding_pct: contracted ? 0.25 : null,
      gross_up: contracted && i % 4 === 0 ? 1 : 0,
      notes: 'DEMO: nombre y montos ficticios. Retención ilustrativa.',
    });
    if (!contracted) return;
    const fee = db.val('SELECT contract_fee_usd FROM artists WHERE id = ?', a.id);
    const pays = db.all('SELECT * FROM artist_payments WHERE artist_id = ? ORDER BY id', a.id);
    const dates = [addDays('2026-02-06', i * 2), addDays('2026-05-10', i * 2), '2026-09-14'];
    pays.forEach((p, k) => {
      db.update('artist_payments', 'id', p.id, { amount_usd: Math.round(fee * p.pct), due_date: dates[k] });
      at(dates[k], () => pay({ payee_type: 'artista', artist_payment_id: p.id }, dates[k], B.usd));
    });
    at('2026-09-21', () => ops.settleArtist(db, CON, a.id, { date: '2026-09-21' }));
  });
  // Compras de dólares para fondear BA-004 antes de cada ola de pagos.
  for (const [date, usd] of [
    ['2026-02-05', 3_300_000],
    ['2026-05-08', 4_900_000],
    ['2026-09-11', 9_400_000],
  ])
    at(date, () => ops.transfer(db, TES, { date, from: B.op, to: B.usd, amount: Math.round(usd * 100 * ops.fxFor(db, 'USD', date)), to_amount: usd * 100, description: 'Compra de USD para artistas' }));

  // ── Órdenes de compra, hitos, facturas y pagos ──
  const iva = (x) => Math.round(x * 0.16);
  const po = (vendorKey, code, desc, subtotalPesos, schedule, opts = {}) => {
    const cur = opts.currency || 'MXN';
    const fx = cur === 'MXN' ? 1 : 18.3;
    const sub = px(subtotalPesos);
    const tax = cur === 'MXN' ? iva(sub) : 0;
    const date = opts.date || addDays(schedule[0][2], -10);
    const row = { date, vendor_id: V[vendorKey], description: desc, cost_code: code, currency: cur, fx_rate: fx, subtotal: sub, iva: tax, total: sub + tax, quotes: 3, contract_ref: `CT-${code}-DEMO`, requested_by: CXP.username, status: 'borrador', folio: `OC-2026-${String(db.next('po')).padStart(4, '0')}` };
    const id = db.insert('pos', row);
    const ms = schedule.map(([name, pct, due]) => db.insert('po_milestones', { po_id: id, name, pct, amount: Math.round((sub + tax) * pct), due_date: due }));
    at(date, () => {
      ops.submitPO(db, CXP, id);
      const band = ops.doaBand(db, Math.round((sub + tax) * fx));
      for (const a of band <= 2 ? [CON] : [CON, DIR]) ops.approvePO(db, a, id, { board_ref: band === 5 ? 'Acta CA-2026-02 (DEMO)' : undefined });
      ops.setPOStatus(db, CXP, id, 'emitida');
    });
    let advanceBase = 0;
    schedule.forEach(([name, pct, due, opt = {}], k) => {
      const recv = opt.recv || due;
      const base = Math.round(sub * pct);
      const tx = cur === 'MXN' ? iva(base) : 0;
      const isAdvance = k === 0 && schedule.length > 1;
      at(recv, () => ops.receiveMilestone(db, CXP, ms[k]));
      const invDate = opt.inv || recv;
      at(invDate, () => {
        const v = db.get('SELECT * FROM vendors WHERE id = ?', V[vendorKey]);
        const retIsr = v.ret_isr ? Math.round(base * v.ret_isr) : 0;
        const retIva = v.ret_iva ? Math.round(base * v.ret_iva) : 0;
        const inv = db.insert('vendor_invoices', {
          vendor_id: v.id,
          po_id: id,
          folio: `F-${code.slice(0, 3)}-${k + 1}`,
          cfdi_uuid: cur === 'MXN' ? globalThis.crypto.randomUUID().toUpperCase() : null,
          date: invDate,
          due_date: addDays(invDate, opt.terms ?? 15),
          currency: cur,
          fx_rate: cur === 'MXN' ? 1 : ops.fxFor(db, cur, invDate),
          subtotal: base,
          iva: tx,
          ret_isr: retIsr,
          ret_iva: retIva,
          total: base + tx - retIsr - retIva,
          cost_code: code,
          is_advance: isAdvance ? 1 : 0,
          advance_applied: !isAdvance && k === 1 ? advanceBase : 0,
          description: `${desc} · ${name}`,
        });
        if (isAdvance) advanceBase = base;
        ops.postInvoice(db, CON, inv);
        if (opt.pay !== false) {
          const payDate = opt.paid || addDays(invDate, opt.terms ?? 12);
          at(payDate, () => pay({ payee_type: 'proveedor', invoice_id: inv }, payDate, cur === 'USD' ? B.usd : B.op));
        }
      });
    });
    return id;
  };
  const sched = (d1, d2, d3, f = {}) => [
    ['Anticipo', 0.2, d1],
    ['Avance', 0.5, d2],
    ['Finiquito', 0.3, d3, f],
  ];
  po('stage', 'PRO-STG-001', 'Mainstage monumental', 103_500_000, sched('2026-03-17', '2026-07-17', '2026-09-22', { terms: 20, pay: false }));
  po('stages2', 'PRO-STG-002', 'Escenarios adicionales', 52_800_000, sched('2026-03-20', '2026-07-20', '2026-09-22', { terms: 15, paid: '2026-09-29' }));
  po('av', 'PRO-AVL-001', 'Audio, iluminación, láser y video', 3_050_000, sched('2026-04-15', '2026-08-14', '2026-09-23', { terms: 30, pay: false }), { currency: 'USD' });
  po('venue', 'VEN-SIT-001', 'Infraestructura temporal del sitio', 41_500_000, [['Anticipo', 0.25, '2026-01-20'], ['Avance', 0.5, '2026-07-20'], ['Finiquito', 0.25, '2026-09-24', { terms: 10, paid: '2026-09-30' }]]);
  po('power', 'PWR-GEN-001', 'Generación y distribución eléctrica', 29_600_000, sched('2026-05-15', '2026-08-17', '2026-09-23', { terms: 20, pay: false }));
  po('sec', 'SAF-SEC-001', 'Seguridad privada registrada', 17_400_000, [['Anticipo', 0.1, '2026-06-15'], ['Avance', 0.5, '2026-08-17'], ['Finiquito', 0.4, '2026-09-22', { terms: 8, paid: '2026-09-30' }]]);
  po('med', 'SAF-MED-001', 'Servicio médico y ambulancias', 8_300_000, [['Anticipo', 0.1, '2026-06-16'], ['Avance', 0.5, '2026-08-18'], ['Finiquito', 0.4, '2026-09-22', { terms: 25, pay: false }]]);
  po('trn', 'MOB-TRN-001', 'Shuttles y operación de tránsito', 16_800_000, [['Anticipo', 0.1, '2026-06-17'], ['Avance', 0.5, '2026-08-19'], ['Finiquito', 0.4, '2026-09-23', { terms: 30, pay: false }]]);
  po('san', 'SAN-WST-001', 'Sanitarios, limpieza y residuos', 11_200_000, [['Anticipo', 0.1, '2026-06-18'], ['Avance', 0.5, '2026-08-20'], ['Finiquito', 0.4, '2026-09-24', { terms: 30, pay: false }]]);
  po('staff', 'OPS-STF-001', 'Staff temporal y acreditación', 24_500_000, [['Anticipo', 0.2, '2026-07-01'], ['Finiquito', 0.8, '2026-09-21', { terms: 7, paid: '2026-09-28' }]]);
  po('media', 'MKT-PAI-001', 'Compra de medios internacional', 54_000_000, [['Ola 1', 0.3, '2026-02-01'], ['Ola 2', 0.4, '2026-05-01'], ['Ola 3', 0.3, '2026-08-01']]);
  po('pr', 'MKT-PRS-001', 'PR internacional', 13_200_000, [['Retainer 1', 0.5, '2026-03-01'], ['Retainer 2', 0.5, '2026-09-01', { terms: 30, pay: false }]]);
  po('content', 'MED-CAP-001', 'Captura, aftermovie y broadcast', 18_600_000, [['Anticipo', 0.3, '2026-07-10'], ['Finiquito', 0.7, '2026-09-25', { terms: 30, pay: false }]]);
  po('tech', 'TEC-NET-001', 'Red, POS, control de acceso y cashless', 13_800_000, sched('2026-05-20', '2026-08-25', '2026-09-24', { terms: 20, pay: false }));
  po('guest', 'GST-GST-001', 'Pulseras, agua y servicios al asistente', 35_200_000, [['Pedido', 0.6, '2026-07-15'], ['Operación', 0.4, '2026-09-21', { terms: 20, pay: false }]]);
  po('travel', 'TAL-TRV-001', 'Vuelos y hospitalidad de artistas', 39_000_000, [['Bloqueo', 0.4, '2026-06-01'], ['Liquidación', 0.6, '2026-09-10']]);
  po('legal', 'LEG-LGL-001', 'Asesoría legal, fiscal y auditoría', 3_900_000, [['Honorarios', 1, '2026-08-01']]);
  po('pc', 'LEG-LGL-001', 'Programa de Protección Civil', 580_000, [['Honorarios', 1, '2026-07-05']]);
  po('ins', 'LEG-INS-001', 'Programa de seguros del evento', 7_400_000, [['Primas', 1, '2026-07-25']]);

  // Inventario de merch, kits y ponchos (compra con factura ligada a producto).
  const buyStock = (date, items) =>
    at(date, () => {
      for (let [sku, price, costPct, qty] of items) {
        const unit = Math.round(px(price) * costPct);
        qty = Math.round(qty * 1.25); // se compra con margen para no quedar sin existencias
        const sub = unit * qty;
        const inv = db.insert('vendor_invoices', { vendor_id: V.merch, folio: `F-MER-${sku}`, cfdi_uuid: globalThis.crypto.randomUUID().toUpperCase(), date, due_date: addDays(date, 30), currency: 'MXN', fx_rate: 1, subtotal: sub, iva: iva(sub), total: sub + iva(sub), product_id: P[sku], qty, description: `Compra de inventario ${sku}` });
        ops.postInvoice(db, CON, inv, { override: true, reason: 'Compra de inventario por pedido directo (DEMO)' });
        at(addDays(date, 29), () => pay({ payee_type: 'proveedor', invoice_id: inv }, addDays(date, 29)));
      }
    });
  buyStock('2026-03-25', [['KIT-ESS', 690, 0.4, 2500], ['KIT-FES', 1190, 0.42, 1500], ['KIT-VIP', 2490, 0.4, 900], ['REN-PON', 180, 0.3, 6000]]);
  buyStock('2026-08-10', merch);

  // ── Patrocinios ──
  const sponsors = db.all('SELECT * FROM sponsors ORDER BY code');
  const spPlan = [
    ['Marca Title — DEMO', 45, 0, 'firmado', '2026-02-10', [['2026-03-15', '2026-03-28'], ['2026-08-15', '2026-09-05']]],
    ['Marca de Pagos — DEMO', 18, 0, 'firmado', '2026-03-01', [['2026-04-01', '2026-04-20'], ['2026-09-01', null]]],
    ['Marca de Bebidas — DEMO', 22, 6, 'firmado', '2026-02-20', [['2026-03-20', '2026-04-02'], ['2026-08-20', '2026-09-12']]],
    ['Marca Hotelera — DEMO', 20, 0, 'firmado', '2026-03-15', [['2026-04-15', '2026-05-05'], ['2026-09-10', null, '2026-10-15']]],
    ['Aerolínea — DEMO', 12, 8, 'firmado', '2026-04-10', [['2026-05-10', '2026-05-30'], ['2026-08-30', '2026-09-18']]],
    ['Telecom — DEMO', 10, 0, 'firmado', '2026-05-20', [['2026-06-20', '2026-07-10'], [null, null, '2026-10-20']]],
    ['Automotriz — DEMO', 25, 0, 'perdido', null, []],
  ];
  sponsors.forEach((s, i) => {
    const [name, cash, inkind, status, signed, plan] = spPlan[i];
    db.update('sponsors', 'id', s.id, { name, cash_value: mm(cash), inkind_value: mm(inkind), status, signed_date: signed, rfc: `DSP${String(i).padStart(6, '0')}AA${i}`, notes: 'DEMO' });
    const ins = db.all('SELECT * FROM sponsor_installments WHERE sponsor_id = ? ORDER BY n', s.id);
    ins.forEach((x, k) => {
      db.update('sponsor_installments', 'id', x.id, { amount: Math.round(mm(cash) * x.pct) });
      const [invDate, colDate, due] = plan[k] || [];
      db.update('sponsor_installments', 'id', x.id, { due_date: due || (invDate ? addDays(invDate, 20) : null) });
      if (invDate) at(invDate, () => ops.invoiceInstallment(db, COM, x.id, { date: invDate, folio: `FP-${s.code}-${k + 1}`, cfdi_uuid: globalThis.crypto.randomUUID().toUpperCase() }));
      if (colDate) at(colDate, () => ops.collectInstallment(db, TES, x.id, { date: colDate, bank_account: B.spo }));
    });
  });
  const sp = (code) => db.val('SELECT id FROM sponsors WHERE code = ?', code);
  at('2026-09-15', () => ops.recordInkind(db, COM, { sponsor_id: sp('SP-003'), date: '2026-09-15', description: 'Mobiliario, hielo y coolers para barras', value: mm(3), cost_code: 'VEN-SIT-001' }));
  at('2026-09-16', () => ops.recordInkind(db, COM, { sponsor_id: sp('SP-003'), date: '2026-09-16', description: 'Producto para hospitalidad VIP', value: mm(3), cost_code: 'GST-GST-001' }));
  at('2026-09-12', () => ops.recordInkind(db, COM, { sponsor_id: sp('SP-005'), date: '2026-09-12', description: 'Vuelos de artistas y crew', value: mm(8), cost_code: 'TAL-TRV-001' }));

  // ── Boletaje: liquidación diaria de la boletera + ventas web ──
  const tiers = [
    ['BOL-GA', 30200],
    ['BOL-GAP', 10500],
    ['BOL-VIP', 6950],
    ['BOL-VIPP', 3550],
    ['BOL-PLAT', 960],
  ];
  const days = [];
  for (let d = '2026-01-20'; d <= '2026-09-19'; d = addDays(d, 1)) days.push(d);
  const weight = (d, i) => {
    const t = i / days.length;
    let w = 0.25 + 1.8 * t * t;
    if (d === '2026-01-20' || d === '2026-01-21') w += 18; // apertura de preventa
    if (d >= '2026-03-02' && d <= '2026-03-04') w += 6; // anuncio de headliners
    if (d >= '2026-06-10' && d <= '2026-06-12') w += 4; // line-up completo
    if (d >= '2026-09-01') w += 2.5;
    return w * (0.7 + rand() * 0.6);
  };
  const W = days.map((d, i) => weight(d, i));
  const SW = W.reduce((a, b) => a + b, 0);
  const phases = Object.fromEntries(db.all('SELECT * FROM ticket_phases').map((ph) => [`${ph.product_id}:${ph.name}`, ph]));
  for (const [sku, total] of tiers) {
    let sold = 0;
    const presaleCap = phases[`${P[sku]}:Preventa`].allocation;
    let presold = 0;
    days.forEach((d, i) => {
      let q = i === days.length - 1 ? total - sold : Math.round((total * W[i]) / SW);
      if (q <= 0) return;
      const isPre = d <= '2026-03-31' && presold < presaleCap;
      const phase = phases[`${P[sku]}:${isPre ? 'Preventa' : 'Venta general'}`];
      if (isPre && presold + q > presaleCap) q = presaleCap - presold;
      if (isPre) presold += q;
      sold += q;
      const web = Math.round(q * 0.15);
      at(d, () => {
        if (q - web > 0) ops.createSale(db, COM, { date: d, channel: 'boletera', product_id: P[sku], phase_id: phase.id, qty: q - web, payment_method: 'tarjeta', external_ref: `BOL-${d}-${sku}`, allow_over: true });
        if (web > 0) ops.createSale(db, COM, { date: d, channel: 'web', product_id: P[sku], phase_id: phase.id, qty: web, payment_method: 'tarjeta', external_ref: `WEB-${d}-${sku}`, fee: Math.round(web * phase.price * 0.036 + 300 * Math.ceil(web / 2)), allow_over: true });
      });
    });
  }
  // Add-ons vendidos en línea antes del evento.
  const addons = [
    ['PAQ-EXP', 1400],
    ['PAQ-VIP', 520],
    ['VIP-M6', 54],
    ['VIP-M10', 37],
    ['VIP-DECK', 11],
    ['VIP-BOT', 900],
    ['VIP-FAST', 2600],
    ['EST-PRIV', 140],
    ['EST-GEN', 2350],
    ['EST-PRE', 520],
    ['MOV-SHT', 6100],
    ['MOV-APT', 3900],
    ['MOV-PNR', 1500],
    ['KIT-ESS', 1700],
    ['KIT-FES', 1050],
    ['KIT-VIP', 610],
    ['REN-LCK', 1900],
    ['REN-PWB', 2100],
  ];
  const addDaysList = days.filter((d) => d >= '2026-04-01');
  for (const [sku, total] of addons) {
    let left = total;
    addDaysList.forEach((d, i) => {
      if (left <= 0) return;
      const q = i === addDaysList.length - 1 ? left : Math.min(left, Math.round((total * W[days.indexOf(d)]) / W.slice(days.indexOf(addDaysList[0])).reduce((a, b) => a + b, 0)));
      if (q <= 0) return;
      left -= q;
      at(d, () => ops.createSale(db, COM, { date: d, channel: 'web', product_id: P[sku], qty: q, payment_method: 'tarjeta', external_ref: `WEB-${d}-${sku}`, allow_negative: true }));
    });
  }
  // Liquidaciones semanales: boletera → BA-002, Stripe → BA-002, barrido BA-002 → operativa, reserva fiscal.
  for (let d = '2026-01-26'; d <= '2026-09-28'; d = addDays(d, 7)) {
    const date = d;
    at(date, () => {
      const boletera = db.val("SELECT COALESCE(SUM(l.debit - l.credit),0) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = '1101' AND j.date <= ?", addDays(date, -3));
      if (boletera > 0) ops.settleClearing(db, TES, { date, account: '1101', bank_account: B.mer, amount: boletera, description: `Semana al ${addDays(date, -3)}` });
      const stripe = db.val("SELECT COALESCE(SUM(l.debit - l.credit),0) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = '1025' AND j.date <= ?", addDays(date, -2));
      if (stripe > 0) ops.transfer(db, TES, { date, from: B.psp, to: B.mer, amount: stripe, description: 'Depósito de Stripe' });
      const mer = db.val("SELECT COALESCE(SUM(l.debit - l.credit),0) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = '1020' AND j.date <= ?", date);
      if (mer > 1_000_000) ops.transfer(db, TES, { date, from: B.mer, to: B.op, amount: Math.round(mer * 0.97), description: 'Barrido a operativa' });
      const sp3 = db.val("SELECT COALESCE(SUM(l.debit - l.credit),0) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = '1030' AND j.date <= ?", date);
      if (sp3 > 0) ops.transfer(db, TES, { date, from: B.spo, to: B.op, amount: sp3, description: 'Barrido de patrocinios' });
    });
  }
  // Reembolsos y contracargos.
  at('2026-08-12', () => {
    const s = db.all("SELECT s.id FROM sales s JOIN products p ON p.id = s.product_id WHERE p.sku = 'BOL-GA' AND s.channel = 'web' AND s.qty >= 2 ORDER BY s.date LIMIT 12");
    s.slice(0, 8).forEach((x) => ops.refundSale(db, COM, x.id, { date: '2026-08-12', reason: 'Cancelación dentro de 5 días hábiles' }));
    s.slice(8, 12).forEach((x) => ops.refundSale(db, COM, x.id, { date: '2026-08-14', chargeback: true, chargeback_fee: px(250), reason: 'Contracargo bancario' }));
  });
  // Cortesías.
  at('2026-09-10', () => {
    for (const [sku, qty, bucket] of [
      ['BOL-GA', 500, 'patrocinadores'],
      ['BOL-VIP', 300, 'patrocinadores'],
      ['BOL-VIP', 220, 'artistas'],
      ['BOL-GA', 180, 'prensa'],
      ['BOL-VIPP', 90, 'autoridades'],
      ['BOL-PLAT', 40, 'invitados'],
    ])
      db.insert('comps', { date: '2026-09-10', product_id: P[sku], qty, bucket, approved_by: 'demo.direccion', notes: 'DEMO' });
  });

  // ── Permisos y derechos ──
  const permitFees = [
    ['MRM-05-PER-003', 1_850_000, '2026-06-15'],
    ['MRM-05-PER-004', 420_000, '2026-06-20'],
    ['MRM-05-PER-019', 380_000, '2026-07-10'],
    ['MRM-05-PER-018', 960_000, '2026-08-25'],
    ['MRM-05-PER-017', 150_000, '2026-08-28'],
    ['MRM-05-PER-016', 220_000, '2026-08-20'],
    ['MRM-05-PER-014', 180_000, '2026-07-01'],
    ['MRM-05-PER-015', 650_000, '2026-07-15'],
    ['MP-ALC-001', 1_200_000, '2026-08-05'],
  ];
  for (const [code, fee, date] of permitFees) {
    const id = db.val('SELECT id FROM permits WHERE code = ?', code);
    db.update('permits', 'id', id, { fee_quoted: px(fee), status: 'aprobado', folio: `FOL-${code.slice(-3)}-DEMO`, receipt: `REC-${code.slice(-3)}-DEMO`, due_date: date });
    at(date, () => pay({ payee_type: 'permiso', permit_id: id }, date));
  }
  db.run("UPDATE permits SET status = 'no aplica' WHERE code IN ('MP-ZOF-001','MP-ZOF-002','MP-FX-001')");
  db.run("UPDATE permits SET status = 'aprobado' WHERE status = 'sin iniciar' AND code LIKE 'MRM-05-PER-0%' AND code NOT IN ('MRM-05-PER-012','MRM-05-PER-026')");
  db.run("UPDATE insurance SET carrier = 'Aseguradora de Espectáculos (DEMO)', status = 'pagada', premium = ? WHERE id IN (1,2,3,4)", px(1_850_000));

  // ── Evento (17–20 sep): cashless, A&B, merch en sitio, estacionamiento ──
  db.run("UPDATE operators SET name = 'Operador A&B principal (DEMO)', share_pct = 0.28, min_guarantee = ?, contract_ref = 'CT-AYB-DEMO' WHERE id = 1", mm(30));
  const evDays = ['2026-09-17', '2026-09-18', '2026-09-19', '2026-09-20'];
  const topups = [14.2, 16.1, 15.4, 17.9];
  const opSpend = [10.6, 12.3, 11.8, 13.1];
  evDays.forEach((d, i) => {
    at(d, () => {
      ops.cashlessTx(db, TES, { date: d, type: 'recarga', amount: mm(topups[i]), event_day: `Día ${i + 1}`, method: 'tarjeta / app' });
      ops.cashlessTx(db, TES, { date: d, type: 'consumo operador', amount: mm(opSpend[i]), operator_id: 1, event_day: `Día ${i + 1}` });
      for (const [sku, price, , total] of merch) {
        const q = Math.round((total / 4) * (0.85 + rand() * 0.3));
        const cl = Math.round(q * 0.7);
        ops.createSale(db, COM, { date: d, channel: 'tienda', product_id: P[sku], qty: cl, payment_method: 'cashless', event_day: `Día ${i + 1}`, zone: 'Tienda oficial', allow_negative: true });
        ops.createSale(db, COM, { date: d, channel: 'tienda', product_id: P[sku], qty: q - cl, payment_method: 'tarjeta', fee: Math.round((q - cl) * px(price) * 0.025), event_day: `Día ${i + 1}`, zone: 'Tienda oficial', allow_negative: true });
      }
      ops.createSale(db, COM, { date: d, channel: 'taquilla', product_id: P['EST-GEN'], qty: 140 + Math.round(rand() * 60), payment_method: 'efectivo', event_day: `Día ${i + 1}`, zone: 'Estacionamiento', allow_over: true });
      ops.createSale(db, COM, { date: d, channel: 'taquilla', product_id: P['REN-PON'], qty: 300 + Math.round(rand() * 400), payment_method: 'cashless', event_day: `Día ${i + 1}`, allow_negative: true });
      ops.createSale(db, COM, { date: d, channel: 'taquilla', product_id: P['REN-LCK'], qty: 90 + Math.round(rand() * 40), payment_method: 'cashless', event_day: `Día ${i + 1}`, allow_over: true });
    });
    at(addDays(d, 1), () => {
      const cash = db.val("SELECT COALESCE(SUM(l.debit - l.credit),0) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = '1080' AND j.date <= ?", addDays(d, 1));
      if (cash > 0) ops.transfer(db, TES, { date: addDays(d, 1), from: B.trn, to: B.op, amount: cash, description: `Depósito de efectivo · Día ${i + 1}` });
    });
  });
  at('2026-09-20', () => ops.adjustInventory(db, COM, { date: '2026-09-20', product_id: P['MER-01'], qty: -24, type: 'merma', notes: 'Faltante en conteo de cierre (DEMO)' }));
  at('2026-09-20', () => ops.recognizeDeferred(db, CON, { date: '2026-09-20' }));
  at('2026-09-21', () => ops.cashlessTx(db, TES, { date: '2026-09-21', type: 'comision', amount: Math.round(mm(63.6) * 0.015), ref: 'Comisión proveedor 1.5%' }));
  for (const [d, amt] of [
    ['2026-09-23', 1.9],
    ['2026-09-26', 1.6],
  ])
    at(d, () => ops.cashlessTx(db, TES, { date: d, type: 'reembolso', amount: mm(amt), ref: 'Reembolsos de saldo no usado' }));
  at('2026-09-23', () => ops.settleOperator(db, CON, { operator_id: 1, date: '2026-09-23', gross_sales: mm(56.4), cashless_sales: mm(47.8), bank_account: B.op, notes: 'Liquidación final del evento (DEMO)' }));
  at('2026-09-27', () => {
    const bal = db.val("SELECT COALESCE(SUM(l.debit - l.credit),0) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = '1026'");
    ops.cashlessTx(db, TES, { date: '2026-09-27', type: 'liquidacion', amount: Math.round(bal * 0.92), bank_account: B.op, ref: 'Liquidación del proveedor cashless' });
  });

  // ── Línea de capital de trabajo ──
  at('2026-08-20', () => ops.wcMove(db, TES, { date: '2026-08-20', type: 'disposicion', amount: mm(20), bank_account: B.op }));
  at('2026-09-08', () => ops.wcMove(db, TES, { date: '2026-09-08', type: 'disposicion', amount: mm(25), bank_account: B.op }));
  at('2026-08-31', () => ops.accrueInterest(db, CON, { period: '2026-08' }));
  at('2026-09-30', () => ops.accrueInterest(db, CON, { period: '2026-09' }));
  at('2026-09-29', () => ops.wcMove(db, TES, { date: '2026-09-29', type: 'pago capital', amount: mm(30), bank_account: B.op }));

  // ── Caja chica ──
  at('2026-09-14', () => ops.transfer(db, TES, { date: '2026-09-14', from: B.op, to: B.caja, amount: px(60000), description: 'Fondo de caja chica para el evento' }));
  at('2026-09-18', () => pay({ payee_type: 'otro', account: '5700', cost_code: 'OPS-STF-001', amount: px(18450), description: 'Insumos de oficina en sitio (caja chica)' }, '2026-09-18', B.caja));

  // ── Fiscal: IVA mensual pagado desde la reserva fiscal ──
  for (const m of ['01', '02', '03', '04', '05', '06', '07', '08']) {
    const period = `2026-${m}`;
    const end = new Date(Date.UTC(2026, Number(m), 0)).toISOString().slice(0, 10);
    const due = new Date(Date.UTC(2026, Number(m), 17)).toISOString().slice(0, 10);
    at(end, () => ops.determineIva(db, CON, period));
    at(addDays(due, -2), () => {
      const filings = db.all("SELECT * FROM tax_filings WHERE period = ? AND status = 'pendiente'", period);
      const need = filings.reduce((a, f) => a + f.amount, 0);
      if (!need) return;
      ops.transfer(db, DIR, { date: addDays(due, -2), from: B.op, to: B.tax, amount: need, description: `Reserva para impuestos de ${period}` });
      for (const f of filings) {
        const acc = { IVA: '2028', 'ISR retenciones': '2023', 'IVA retenido': '2024', 'ISR residentes extranjero': '2025' }[f.tax];
        const pid = ops.requestPayment(db, CXP, { payee_type: 'impuesto', account: acc, amount: f.amount, description: `${f.tax} ${period}`, date: due, bank_account: B.tax });
        const p = db.get('SELECT * FROM payments WHERE id = ?', pid);
        const band = ops.doaBand(db, p.amount);
        for (const a of band <= 2 ? [CON] : [CON, DIR]) ops.approvePayment(db, a, pid, { board_ref: band === 5 ? 'Acta CA-2026-IMP (DEMO)' : undefined });
        ops.releasePayment(db, TES, pid, { date: due, bank_account: B.tax, reference: `Línea de captura ${f.tax} ${period}` });
        db.update('tax_filings', 'id', f.id, { status: 'pagada', filed_date: due, receipt: `ACUSE-${period}-${f.id}`, payment_id: pid });
      }
    });
  }

  // Presupuesto: uso de contingencia aprobado.
  at('2026-08-18', () => {
    for (const [to, amount] of [
      ['Energía / generadores / servicios', 1.6],
      ['Seguridad / médico / emergencias', 2.2],
    ]) {
      const id = db.insert('budget_transfers', { date: '2026-08-18', from_line: 'Reserva de contingencia', to_line: to, amount: mm(amount), reason: 'Ajuste de alcance aprobado (DEMO)', requested_by: 'demo.contraloria' });
      ops.approveTransfer(db, DIR, id, {});
    }
  });

  // ── Ejecutar la línea de tiempo en orden ──
  while (T.length) {
    const item = T.shift();
    try {
      item.fn();
    } catch (err) {
      throw new Error(`Demo: falló la operación del ${item.date} (#${item.n}): ${err.message}`);
    }
  }
  // Simulación de control: el proveedor de PR pidió por correo cambiar su cuenta → queda sin verificar.
  db.update('vendors', 'id', V.pr, { clabe: '012180001234567897', bank_verified: 0, bank_verified_by: null, bank_verified_at: null, notes: 'DEMO: cambio de cuenta solicitado por correo el 2026-09-28. Verificar por llamada antes de pagar.' });
  // Una OC esperando aprobación.
  const extraPo = db.insert('pos', { folio: `OC-2026-${String(db.next('po')).padStart(4, '0')}`, date: '2026-09-29', vendor_id: V.venue, description: 'Restauración del sitio y retiro de residuos post-evento', cost_code: 'VEN-SIT-001', currency: 'MXN', fx_rate: 1, subtotal: px(1_480_000), iva: px(236_800), total: px(1_716_800), quotes: 3, status: 'borrador', requested_by: CXP.username });
  db.insert('po_milestones', { po_id: extraPo, name: 'Restauración', pct: 1, amount: px(1_716_800), due_date: '2026-10-15' });
  ops.submitPO(db, CXP, extraPo);

  // Revaluación de la cuenta en dólares al cierre de septiembre.
  ops.revalue(db, CON, { date: '2026-09-30' });
  // Cierre de períodos enero–julio.
  for (const m of ['01', '02', '03', '04', '05', '06', '07']) ops.closePeriod(db, CON, `2026-${m}`);

  // Estado de cuenta de septiembre de BA-001 (como si se hubiera importado) + partidas solo-banco.
  const acc = db.val('SELECT account FROM bank_accounts WHERE id = ?', B.op);
  let bal = db.val("SELECT COALESCE(SUM(l.debit - l.credit),0) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = ? AND j.date < '2026-09-01'", acc);
  for (const l of db.all("SELECT l.id, j.date, j.concept, l.debit - l.credit amt FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = ? AND j.date BETWEEN '2026-09-01' AND '2026-09-30' ORDER BY j.date, j.id", acc)) {
    bal += l.amt;
    db.insert('bank_tx', { bank_account: B.op, date: l.date, description: l.concept.slice(0, 80), reference: `EDO-${l.id}`, amount: l.amt, balance: bal, batch: 'DEMO-SEP' });
  }
  for (const [date, desc, amt] of [
    ['2026-09-15', 'COMISION POR MANEJO DE CUENTA', -px(1250)],
    ['2026-09-30', 'INTERESES GANADOS', px(3420.55)],
    ['2026-09-30', 'IVA COMISION', -px(200)],
  ]) {
    bal += amt;
    db.insert('bank_tx', { bank_account: B.op, date, description: desc, reference: 'BANCO', amount: amt, balance: bal, batch: 'DEMO-SEP' });
  }
  // Conciliación automática parcial (lo demás queda para mostrar el flujo).
  const tx = db.all("SELECT * FROM bank_tx WHERE bank_account = ? AND reference LIKE 'EDO-%'", B.op);
  tx.forEach((t, i) => {
    if (i % 9 !== 0) db.update('bank_tx', 'id', t.id, { line_id: Number(t.reference.slice(4)), status: 'conciliado' });
  });

  // Un pago en trámite para la bandeja de aprobaciones.
  const pend = db.get("SELECT i.id FROM vendor_invoices i WHERE i.status = 'contabilizada' AND i.currency = 'MXN' ORDER BY i.total DESC LIMIT 1");
  if (pend) ops.requestPayment(db, CXP, { payee_type: 'proveedor', invoice_id: pend.id, date: today(), bank_account: B.op });

  // Comprobación final: la balanza debe cuadrar.
  const r = db.get("SELECT SUM(debit) d, SUM(credit) c FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE j.status != 'borrador'");
  if (r.d !== r.c) throw new Error(`Demo: la balanza no cuadra (${r.d} ≠ ${r.c}).`);
  console.log(`Demo lista: ${db.val('SELECT COUNT(*) FROM journal')} pólizas, ${db.val('SELECT COUNT(*) FROM sales')} ventas, ${db.val('SELECT COUNT(*) FROM payments')} pagos.`);
}
