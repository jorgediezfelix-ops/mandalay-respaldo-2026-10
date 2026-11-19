// Operaciones de negocio. Cada una valida, actualiza su documento y genera su póliza en la misma transacción.
import { audit } from './audit.mjs';
import { ROLES } from './auth.mjs';
import { balance, post, reverse } from './ledger.mjs';
import { AppError, addDays, allocate, bad, isDate, nowIso, splitTax, toMxn, today } from './money.mjs';

// ── Utilidades ───────────────────────────────────────────────────────────
const S = (db) => ({
  event: db.setting('event', {}),
  tax: db.setting('tax', {}),
  fees: db.setting('fees', {}),
  doa: db.setting('doa', { bands: [] }),
  fxPlan: db.setting('fx_plan', 18),
});
const must = (row, what) => {
  if (!row) throw new AppError(404, `${what} no encontrado.`);
  return row;
};
const date0 = (d) => {
  const v = d || today();
  if (!isDate(v)) throw bad('Fecha no válida (AAAA-MM-DD).');
  return v;
};
export const eventStarted = (db, date) => {
  const start = S(db).event.start;
  return !!start && date >= start;
};

export function fxFor(db, currency, date) {
  if (!currency || currency === 'MXN') return 1;
  const r = db.get('SELECT rate FROM fx_rates WHERE currency = ? AND date <= ? ORDER BY date DESC LIMIT 1', currency, date || today());
  if (r) return r.rate;
  if (currency === 'USD') return S(db).fxPlan;
  throw bad(`No hay tipo de cambio de ${currency}. Captúralo en Tesorería → Tipos de cambio.`);
}

const bank = (db, id) => {
  const b = must(db.get('SELECT * FROM bank_accounts WHERE id = ?', id), 'Cuenta bancaria');
  return b;
};

export const INV_ACCOUNT = { bebida: '1251', alimento: '1251', merch: '1260', kit: '1270', renta: '1270' };
export const COGS_CODE = { bebida: 'GST-FNB-001', alimento: 'GST-FNB-001', merch: 'GST-MER-001', kit: 'GST-KIT-001', renta: 'GST-KIT-001' };

export function stock(db, productId) {
  return db.val('SELECT COALESCE(SUM(qty),0) FROM inventory_moves WHERE product_id = ?', productId) || 0;
}
export function avgCost(db, productId) {
  const r = db.get("SELECT SUM(qty * unit_cost) v, SUM(qty) q FROM inventory_moves WHERE product_id = ? AND qty > 0 AND unit_cost IS NOT NULL", productId);
  if (r && r.q) return Math.round(r.v / r.q);
  return db.val('SELECT unit_cost FROM products WHERE id = ?', productId) || 0;
}
export function soldQty(db, productId) {
  return db.val("SELECT COALESCE(SUM(qty),0) FROM sales WHERE product_id = ? AND status IN ('pagada','reembolso parcial')", productId) || 0;
}
export function compQty(db, productId) {
  return db.val('SELECT COALESCE(SUM(qty),0) FROM comps WHERE product_id = ?', productId) || 0;
}

// ── Matriz de facultades (DOA) ───────────────────────────────────────────
// Banda 1 ≤ 250k · 2 ≤ 1M · 3 ≤ 5M · 4 ≤ 15M · 5 > 15M (umbral configurable en Configuración).
export function doaBand(db, amountMxn) {
  const bands = S(db).doa.bands || [];
  let i = 0;
  while (i < bands.length && amountMxn > bands[i]) i++;
  return i + 1;
}
export const DOA_RULES = {
  1: { label: 'Hasta 250 mil', need: 1, minLevel: 1, text: '1 aprobación (Contraloría, Tesorería o Dirección)' },
  2: { label: '250 mil – 1 M', need: 1, minLevel: 4, text: '1 aprobación de Contraloría o Dirección' },
  3: { label: '1 M – 5 M', need: 2, minLevel: 4, text: '2 aprobaciones distintas (Contraloría y/o Dirección)' },
  4: { label: '5 M – 15 M', need: 2, minLevel: 4, admin: true, text: '2 aprobaciones, una de Dirección / CFO' },
  5: { label: 'Más de 15 M', need: 2, minLevel: 4, admin: true, board: true, text: '2 aprobaciones con Dirección + acta del Consejo' },
};
function approve(db, user, doc, amountMxn, boardRef) {
  const band = doaBand(db, amountMxn);
  const rule = DOA_RULES[band];
  const level = ROLES[user.role]?.approve || 0;
  if (level < rule.minLevel) throw new AppError(403, `Tu rol no puede aprobar en la banda "${rule.label}": ${rule.text}.`);
  if (doc.requested_by === user.username) throw new AppError(403, 'Segregación de funciones: quien solicita no puede aprobar.');
  const list = JSON.parse(doc.approvals || '[]');
  if (list.some((a) => a.user === user.username)) throw bad('Ya aprobaste este documento.');
  list.push({ user: user.username, name: user.name, role: user.role, at: nowIso() });
  const board = boardRef || doc.board_ref;
  if (rule.board && !board) throw bad('Banda > 15 M: captura la referencia del acta del Consejo antes de aprobar.');
  const done = list.length >= rule.need && (!rule.admin || list.some((a) => a.role === 'admin'));
  return { list, done, band, board };
}

// ── Ventas ───────────────────────────────────────────────────────────────
const SETTLE_BY_CHANNEL = { web: '1025', boletera: '1101', b2b: '1110', transferencia: '1010' };
function settleAccount(channel, method) {
  if (method === 'cashless') return '2150';
  if (method === 'efectivo') return '1080';
  if (method === 'transferencia') return '1010';
  if (SETTLE_BY_CHANNEL[channel]) return SETTLE_BY_CHANNEL[channel];
  return '1020'; // terminal bancaria en taquilla, barra o tienda
}

export function createSale(db, user, input) {
  const date = date0(input.date);
  const p = must(db.get('SELECT * FROM products WHERE id = ?', input.product_id), 'Producto');
  if (!p.active) throw bad(`${p.name} está inactivo.`);
  const qty = Math.round(Number(input.qty));
  if (!(qty > 0)) throw bad('La cantidad debe ser mayor a cero.');
  const phase = input.phase_id ? db.get('SELECT * FROM ticket_phases WHERE id = ? AND product_id = ?', input.phase_id, p.id) : null;
  const unit = input.unit_price != null && input.unit_price !== '' ? Math.round(Number(input.unit_price)) : (phase?.price ?? p.price);
  if (!(unit > 0)) throw bad(`${p.name} no tiene precio de venta. Captúralo en Productos o escribe el precio unitario.`);
  if (p.capacity && !input.allow_over) {
    const used = soldQty(db, p.id) + compQty(db, p.id);
    if (used + qty > p.capacity) throw bad(`Sobreventa: ${p.name} tiene cupo de ${p.capacity.toLocaleString('es-MX')} y ya hay ${used.toLocaleString('es-MX')} vendidos o en cortesía.`);
  }
  if (phase?.allocation && !input.allow_over) {
    const used = db.val("SELECT COALESCE(SUM(qty),0) FROM sales WHERE phase_id = ? AND status IN ('pagada','reembolso parcial')", phase.id);
    if (used + qty > phase.allocation) throw bad(`La fase ${phase.name} de ${p.name} ya no tiene boletos (${phase.allocation} asignados).`);
  }
  if (p.track_inventory && !input.allow_negative) {
    const s = stock(db, p.id);
    if (s < qty) throw bad(`Inventario insuficiente de ${p.name}: hay ${s}.`);
  }
  const { fees } = S(db);
  const channel = input.channel || 'taquilla';
  const method = input.payment_method || (channel === 'web' ? 'tarjeta' : 'efectivo');
  const gross = qty * unit;
  const { base: net, tax: iva } = splitTax(gross, p.iva_rate);
  let fee = input.fee != null && input.fee !== '' ? Math.round(Number(input.fee)) : 0;
  if ((input.fee == null || input.fee === '') && channel === 'web' && fees.stripe_pct) fee = Math.round(gross * fees.stripe_pct + (fees.stripe_fixed || 0));
  if ((input.fee == null || input.fee === '') && channel === 'boletera' && fees.ticketing_pct) fee = Math.round(gross * fees.ticketing_pct);
  const feeIva = input.fee_iva != null && input.fee_iva !== '' ? Math.round(Number(input.fee_iva)) : Math.round(fee * (S(db).tax.iva ?? 0.16));
  const settle = input.settle_account || settleAccount(channel, method);
  const deferred = p.deferred && !eventStarted(db, date) ? (p.category === 'boleto' ? '2101' : '2120') : null;
  const revAccount = deferred || p.revenue_account;
  if (!revAccount) throw bad(`${p.name} no tiene cuenta de ingreso.`);

  return db.tx(() => {
    const folio = `VTA-${date.slice(0, 4)}-${String(db.next(`sale:${date.slice(0, 4)}`)).padStart(6, '0')}`;
    const id = db.insert('sales', {
      folio,
      date,
      channel,
      product_id: p.id,
      phase_id: phase?.id ?? null,
      qty,
      unit_price: unit,
      gross,
      iva,
      net,
      fee,
      fee_iva: feeIva,
      payment_method: method,
      settle_account: settle,
      external_ref: input.external_ref || null,
      customer: input.customer || null,
      email: input.email || null,
      rfc: input.rfc || null,
      zone: input.zone || null,
      event_day: input.event_day || null,
      deferred_account: deferred,
      created_by: user?.username,
      notes: input.notes || null,
    });
    const lines = [
      { account: settle, debit: gross - fee - feeIva, description: `${folio} ${p.name} ×${qty}` },
      { account: revAccount, credit: net, description: p.name },
      { account: '2021', credit: iva, description: 'IVA trasladado cobrado' },
    ];
    if (fee) {
      const isTicket = p.category === 'boleto';
      lines.push({ account: isTicket ? '4090' : '5915', cost_code: isTicket ? null : 'TEC-FEE-001', debit: fee, description: `Comisión ${channel}` });
      if (feeIva) lines.push({ account: '1301', debit: feeIva, description: 'IVA de comisión' });
    }
    let cogs = 0;
    if (p.track_inventory) {
      const cost = avgCost(db, p.id);
      cogs = cost * qty;
      db.insert('inventory_moves', { date, product_id: p.id, type: 'venta', qty: -qty, unit_cost: cost, ref: folio, sale_id: id });
      if (cogs) {
        lines.push({ account: db.val('SELECT account FROM cost_codes WHERE code = ?', COGS_CODE[p.category]), cost_code: COGS_CODE[p.category], debit: cogs, description: `Costo ${p.name}` });
        lines.push({ account: INV_ACCOUNT[p.category], credit: cogs, description: `Salida de inventario ${p.name}` });
      }
    }
    const jid = post(db, user, { date, type: 'I', concept: `Venta ${folio} · ${p.name} ×${qty} (${channel})`, source: { type: 'sale', id }, lines });
    db.update('sales', 'id', id, { journal_id: jid, cogs });
    return id;
  });
}

export function refundSale(db, user, id, input = {}) {
  const s = must(db.get('SELECT * FROM sales WHERE id = ?', id), 'Venta');
  if (['reembolsada', 'contracargo', 'cancelada'].includes(s.status)) throw bad('Esta venta ya fue reembolsada o cancelada.');
  const date = date0(input.date);
  const remaining = s.gross - s.refunded;
  const amount = input.amount != null && input.amount !== '' ? Math.round(Number(input.amount)) : remaining;
  if (!(amount > 0) || amount > remaining) throw bad(`El reembolso debe estar entre 0 y ${(remaining / 100).toFixed(2)}.`);
  const full = amount === remaining;
  const netPart = full ? s.net - s.refunded_net : Math.round((s.net * amount) / s.gross);
  const ivaPart = amount - netPart;
  const p = db.get('SELECT * FROM products WHERE id = ?', s.product_id);
  const revAccount = s.deferred_account && !s.recognized_journal ? s.deferred_account : p.revenue_account;
  const chargeback = !!input.chargeback;
  const cbFee = Math.round(Number(input.chargeback_fee) || 0);
  return db.tx(() => {
    const lines = [
      { account: revAccount, debit: netPart, description: `Reembolso ${s.folio}` },
      { account: '2021', debit: ivaPart, description: 'IVA de la devolución' },
      { account: s.settle_account, credit: amount + cbFee, description: chargeback ? 'Contracargo' : 'Reembolso al cliente' },
    ];
    if (cbFee) lines.push({ account: '5915', cost_code: 'TEC-FEE-001', debit: cbFee, description: 'Cargo por contracargo' });
    if (full && p.track_inventory && input.restock) {
      const cost = s.qty ? Math.round(s.cogs / s.qty) : 0;
      db.insert('inventory_moves', { date, product_id: p.id, type: 'devolución', qty: s.qty, unit_cost: cost, ref: s.folio, sale_id: s.id });
      if (s.cogs) {
        lines.push({ account: INV_ACCOUNT[p.category], debit: s.cogs, description: 'Reingreso a inventario' });
        lines.push({ account: db.val('SELECT account FROM cost_codes WHERE code = ?', COGS_CODE[p.category]), cost_code: COGS_CODE[p.category], credit: s.cogs, description: 'Reverso de costo' });
      }
    }
    const jid = post(db, user, { date, type: 'E', concept: `${chargeback ? 'Contracargo' : 'Reembolso'} ${s.folio}${input.reason ? ` · ${input.reason}` : ''}`, source: { type: 'sale_refund', id: s.id }, lines });
    db.update('sales', 'id', s.id, {
      refunded: s.refunded + amount,
      refunded_net: s.refunded_net + netPart,
      status: full ? (chargeback ? 'contracargo' : 'reembolsada') : 'reembolso parcial',
      refund_journal: jid,
    });
    return jid;
  });
}

// Reconoce como ingreso lo cobrado por anticipado (boletos, add-ons y patrocinios) al realizarse el evento.
export function recognizeDeferred(db, user, input = {}) {
  const date = date0(input.date || S(db).event.end || today());
  const groups = db.all(
    `SELECT s.deferred_account acc, p.revenue_account rev, SUM(s.net - s.refunded_net) amount, GROUP_CONCAT(s.id) ids
     FROM sales s JOIN products p ON p.id = s.product_id
     WHERE s.deferred_account IS NOT NULL AND s.recognized_journal IS NULL AND s.date <= ?
     GROUP BY s.deferred_account, p.revenue_account`,
    date,
  );
  const sponsor = balance(db, '2110', { to: date });
  const lines = [];
  for (const g of groups) {
    if (!g.amount) continue;
    lines.push({ account: g.acc, debit: g.amount, description: 'Reconocimiento de ingreso diferido' });
    lines.push({ account: g.rev, credit: g.amount, description: 'Ingreso del evento' });
  }
  if (sponsor < 0) {
    lines.push({ account: '2110', debit: -sponsor, description: 'Patrocinios devengados' });
    lines.push({ account: '4100', credit: -sponsor, description: 'Patrocinio en efectivo' });
  }
  if (!lines.length) throw bad('No hay ingresos diferidos pendientes de reconocer a esa fecha.');
  return db.tx(() => {
    const jid = post(db, user, { date, type: 'D', concept: 'Reconocimiento de ingresos del evento', source: { type: 'recognition' }, lines });
    for (const g of groups) for (const sid of String(g.ids).split(',')) db.run('UPDATE sales SET recognized_journal = ? WHERE id = ?', jid, Number(sid));
    return jid;
  });
}

// ── Inventario ───────────────────────────────────────────────────────────
export function adjustInventory(db, user, input) {
  const date = date0(input.date);
  const p = must(db.get('SELECT * FROM products WHERE id = ?', input.product_id), 'Producto');
  if (!p.track_inventory) throw bad(`${p.name} no controla inventario.`);
  const qty = Math.round(Number(input.qty));
  if (!qty) throw bad('Indica la cantidad (negativa para merma o faltante).');
  const type = input.type || (qty < 0 ? 'merma' : 'ajuste');
  if (type === 'entrada') {
    // Entrada sin factura (p. ej., producto en consignación o en especie): se valúa al costo indicado.
    const unit = Math.round(Number(input.unit_cost) || 0);
    return db.tx(() => {
      const mid = db.insert('inventory_moves', { date, product_id: p.id, type: 'entrada', qty, unit_cost: unit, location: input.location || null, ref: input.ref || null, notes: input.notes || null });
      audit(db, user, 'inventario.entrada', 'products', p.id, `${p.name} +${qty}`);
      return mid;
    });
  }
  const cost = avgCost(db, p.id);
  const value = Math.abs(qty) * cost;
  return db.tx(() => {
    const mid = db.insert('inventory_moves', { date, product_id: p.id, type, qty, unit_cost: cost, location: input.location || null, ref: input.ref || null, notes: input.notes || null });
    if (value) {
      const lines =
        qty < 0
          ? [
              { account: '5960', cost_code: 'GST-MRM-001', debit: value, description: `${type} ${p.name}` },
              { account: INV_ACCOUNT[p.category], credit: value, description: `${type} ${p.name}` },
            ]
          : [
              { account: INV_ACCOUNT[p.category], debit: value, description: `Sobrante ${p.name}` },
              { account: '5960', cost_code: 'GST-MRM-001', credit: value, description: `Sobrante ${p.name}` },
            ];
      const jid = post(db, user, { date, type: 'D', concept: `Ajuste de inventario (${type}) · ${p.name} ${qty > 0 ? '+' : ''}${qty}`, source: { type: 'inventory', id: mid }, lines });
      db.update('inventory_moves', 'id', mid, { journal_id: jid });
    }
    return mid;
  });
}

// ── Patrocinios ──────────────────────────────────────────────────────────
export function invoiceInstallment(db, user, id, input = {}) {
  const ins = must(db.get('SELECT * FROM sponsor_installments WHERE id = ?', id), 'Exhibición');
  if (ins.invoice_journal) throw bad('Esta exhibición ya fue facturada.');
  const sp = db.get('SELECT * FROM sponsors WHERE id = ?', ins.sponsor_id);
  if (!['firmado', 'cobrado'].includes(sp.status)) throw bad('Solo se factura a patrocinadores con contrato firmado (el pipeline no es efectivo).');
  if (!(ins.amount > 0)) throw bad('La exhibición no tiene importe.');
  const date = date0(input.date);
  const iva = Math.round(ins.amount * (S(db).tax.iva ?? 0.16));
  const rev = eventStarted(db, date) ? '4100' : '2110';
  return db.tx(() => {
    const jid = post(db, user, {
      date,
      type: 'D',
      concept: `Factura patrocinio ${sp.code} · exhibición ${ins.n}${input.folio ? ` · ${input.folio}` : ''}`,
      source: { type: 'sponsor_invoice', id },
      lines: [
        { account: '1110', debit: ins.amount + iva, party_type: 'sponsor', party_id: sp.id, description: sp.name, cfdi_uuid: input.cfdi_uuid || null },
        { account: rev, credit: ins.amount, description: rev === '2110' ? 'Patrocinio cobrado por anticipado' : 'Patrocinio' },
        { account: '2022', credit: iva, description: 'IVA trasladado no cobrado' },
      ],
    });
    db.update('sponsor_installments', 'id', id, {
      invoice_journal: jid,
      invoiced_at: date,
      invoice_folio: input.folio || ins.invoice_folio,
      cfdi_uuid: input.cfdi_uuid || ins.cfdi_uuid,
      status: 'facturada',
    });
    if (input.cfdi_uuid) upsertCfdi(db, { direction: 'emitido', uuid: input.cfdi_uuid, date, rfc_receptor: sp.rfc, name: sp.name, subtotal: ins.amount, iva, total: ins.amount + iva, linked_type: 'sponsor_installment', linked_id: id });
    return jid;
  });
}

export function collectInstallment(db, user, id, input = {}) {
  const ins = must(db.get('SELECT * FROM sponsor_installments WHERE id = ?', id), 'Exhibición');
  if (!ins.invoice_journal) throw bad('Primero factura la exhibición.');
  const sp = db.get('SELECT * FROM sponsors WHERE id = ?', ins.sponsor_id);
  const total = ins.amount + Math.round(ins.amount * (S(db).tax.iva ?? 0.16));
  const pending = total - ins.collected;
  const amount = input.amount != null && input.amount !== '' ? Math.round(Number(input.amount)) : pending;
  if (!(amount > 0) || amount > pending) throw bad(`El cobro debe estar entre 0 y ${(pending / 100).toFixed(2)}.`);
  const b = bank(db, input.bank_account);
  const date = date0(input.date);
  const ivaPart = Math.round((amount * (total - ins.amount)) / total);
  return db.tx(() => {
    const jid = post(db, user, {
      date,
      type: 'I',
      concept: `Cobro patrocinio ${sp.code} · exhibición ${ins.n}`,
      source: { type: 'sponsor_collection', id },
      lines: [
        { account: b.account, debit: amount, description: sp.name },
        { account: '1110', credit: amount, party_type: 'sponsor', party_id: sp.id, description: sp.name },
        { account: '2022', debit: ivaPart, description: 'IVA no cobrado → cobrado' },
        { account: '2021', credit: ivaPart, description: 'IVA trasladado cobrado' },
      ],
    });
    const collected = ins.collected + amount;
    db.update('sponsor_installments', 'id', id, { collected, collected_date: date, bank_account: b.id, collect_journal: jid, status: collected >= total ? 'cobrada' : 'cobro parcial' });
    const open = db.val("SELECT COUNT(*) FROM sponsor_installments WHERE sponsor_id = ? AND status != 'cobrada' AND amount > 0", sp.id);
    if (!open) db.update('sponsors', 'id', sp.id, { status: 'cobrado' });
    return jid;
  });
}

export function recordInkind(db, user, input) {
  const sp = must(db.get('SELECT * FROM sponsors WHERE id = ?', input.sponsor_id), 'Patrocinador');
  const date = date0(input.date);
  const value = Math.round(Number(input.value));
  if (!(value > 0)) throw bad('Indica el valor en especie recibido.');
  const code = must(db.get('SELECT * FROM cost_codes WHERE code = ?', input.cost_code), 'Código de costo');
  return db.tx(() => {
    const kid = db.insert('sponsor_inkind', { sponsor_id: sp.id, date, description: input.description || null, value, cost_code: code.code });
    const jid = post(db, user, {
      date,
      type: 'D',
      concept: `Patrocinio en especie ${sp.code} · ${input.description || code.description}`,
      source: { type: 'inkind', id: kid },
      lines: [
        { account: code.account, cost_code: code.code, debit: value, description: input.description || 'Bien o servicio recibido en especie', party_type: 'sponsor', party_id: sp.id },
        { account: '5995', cost_code: 'SPN-OFF-001', credit: value, description: 'Compensación por patrocinio en especie', party_type: 'sponsor', party_id: sp.id },
      ],
    });
    db.update('sponsor_inkind', 'id', kid, { journal_id: jid });
    return kid;
  });
}

// ── Compras: órdenes de compra ───────────────────────────────────────────
export function submitPO(db, user, id) {
  const po = must(db.get('SELECT * FROM pos WHERE id = ?', id), 'OC');
  if (!['borrador', 'rechazada'].includes(po.status)) throw bad('Solo se envían a aprobación OCs en borrador.');
  if (!(po.total > 0)) throw bad('La OC no tiene importe.');
  const mxn = toMxn(po.total, po.fx_rate);
  const band = doaBand(db, mxn);
  const minQuotes = band === 1 ? 1 : band === 2 ? 2 : 3;
  if ((po.quotes || 0) < minQuotes && !po.sourcing) throw bad(`Política de compras: esta banda pide ${minQuotes} cotización(es) o la justificación de fuente única.`);
  db.update('pos', 'id', id, { status: 'por aprobar', approvals: '[]', requested_by: po.requested_by || user.username });
  audit(db, user, 'oc.enviar', 'pos', id, po.folio);
}
export function approvePO(db, user, id, input = {}) {
  const po = must(db.get('SELECT * FROM pos WHERE id = ?', id), 'OC');
  if (po.status !== 'por aprobar') throw bad('La OC no está en aprobación.');
  const r = approve(db, user, { ...po, approvals: po.approvals || '[]' }, toMxn(po.total, po.fx_rate), input.board_ref);
  db.update('pos', 'id', id, { status: r.done ? 'aprobada' : 'por aprobar', approvals: JSON.stringify(r.list), board_ref: r.board || po.board_ref });
  audit(db, user, 'oc.aprobaciones', 'pos', id, `${po.folio} · banda ${r.band}`, r.list);
  return r;
}
export function setPOStatus(db, user, id, status) {
  const po = must(db.get('SELECT * FROM pos WHERE id = ?', id), 'OC');
  const allowed = { emitida: ['aprobada'], cerrada: ['aprobada', 'emitida', 'recibida'], cancelada: ['borrador', 'por aprobar', 'aprobada', 'emitida'], rechazada: ['por aprobar'] };
  if (!allowed[status]?.includes(po.status)) throw bad(`No se puede pasar la OC de "${po.status}" a "${status}".`);
  if (status === 'cancelada' && db.val("SELECT COUNT(*) FROM vendor_invoices WHERE po_id = ? AND status != 'cancelada'", id)) throw bad('La OC tiene facturas: ciérrala en lugar de cancelarla.');
  db.update('pos', 'id', id, { status });
  audit(db, user, `oc.${status}`, 'pos', id, po.folio);
}
export function receiveMilestone(db, user, id) {
  const m = must(db.get('SELECT * FROM po_milestones WHERE id = ?', id), 'Hito');
  const po = db.get('SELECT * FROM pos WHERE id = ?', m.po_id);
  if (!['aprobada', 'emitida', 'recibida'].includes(po.status)) throw bad('Solo se reciben hitos de OCs aprobadas o emitidas.');
  db.update('po_milestones', 'id', id, { received: 1, received_at: nowIso(), received_by: user.username });
  const open = db.val('SELECT COUNT(*) FROM po_milestones WHERE po_id = ? AND received = 0', po.id);
  if (!open) db.update('pos', 'id', po.id, { status: 'recibida' });
  audit(db, user, 'oc.recepcion', 'po_milestones', id, `${po.folio} · ${m.name}`);
}
export function poCommitted(db, poId) {
  const po = db.get('SELECT * FROM pos WHERE id = ?', poId);
  const inv = db.val("SELECT COALESCE(SUM(subtotal + iva),0) FROM vendor_invoices WHERE po_id = ? AND journal_id IS NOT NULL", poId) || 0;
  return { total: po.total, invoiced: inv, open: Math.max(po.total - inv, 0) };
}

// ── Facturas de proveedores (cruce triple) ───────────────────────────────
export function matchInvoice(db, inv) {
  if (!inv.po_id) return { status: 'sin OC', ok: false, text: 'Sin orden de compra: excepción a la política de compras.' };
  const po = db.get('SELECT * FROM pos WHERE id = ?', inv.po_id);
  if (!['aprobada', 'emitida', 'recibida', 'cerrada'].includes(po.status)) return { status: 'OC no aprobada', ok: false, text: `La OC ${po.folio} está "${po.status}".` };
  if (po.vendor_id !== inv.vendor_id) return { status: 'proveedor distinto', ok: false, text: 'El proveedor de la factura no coincide con el de la OC.' };
  if (po.currency !== inv.currency) return { status: 'moneda distinta', ok: false, text: 'La moneda de la factura no coincide con la OC.' };
  const prior = db.val('SELECT COALESCE(SUM(subtotal + iva),0) FROM vendor_invoices WHERE po_id = ? AND journal_id IS NOT NULL AND id != ?', inv.po_id, inv.id) || 0;
  const cum = prior + inv.subtotal + inv.iva;
  if (cum > Math.round(po.total * 1.005)) return { status: 'excede OC', ok: false, text: `Facturado acumulado ${(cum / 100).toLocaleString('es-MX')} > OC ${(po.total / 100).toLocaleString('es-MX')}.` };
  const ms = db.get('SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN received = 1 THEN amount END),0) rec FROM po_milestones WHERE po_id = ?', inv.po_id);
  if (ms.n && cum > Math.round(ms.rec * 1.005) && !inv.is_advance) return { status: 'sin recepción', ok: false, text: 'Lo facturado supera lo recibido (hitos sin confirmar).' };
  return { status: 'cuadra', ok: true, text: 'OC + recepción + factura cuadran.' };
}

export function postInvoice(db, user, id, input = {}) {
  const inv = must(db.get('SELECT * FROM vendor_invoices WHERE id = ?', id), 'Factura');
  if (inv.journal_id) throw bad('La factura ya está contabilizada.');
  const v = must(db.get('SELECT * FROM vendors WHERE id = ?', inv.vendor_id), 'Proveedor');
  const m = matchInvoice(db, inv);
  if (!m.ok) {
    if (!input.override) throw new AppError(409, `Cruce triple: ${m.text}`, { match: m });
    if (!['admin', 'contador'].includes(user.role)) throw new AppError(403, 'Solo Contraloría o Dirección pueden autorizar una excepción al cruce triple.');
    if (!input.reason) throw bad('Escribe el motivo de la excepción.');
  }
  const foreign = v.residence !== 'MX';
  if (!foreign && inv.iva > 0 && !inv.cfdi_uuid) throw bad('Captura el UUID del CFDI: sin él el IVA no es acreditable.');
  const fx = inv.currency === 'MXN' ? 1 : inv.fx_rate || fxFor(db, inv.currency, inv.date);
  const sub = toMxn(inv.subtotal, fx);
  const iva = toMxn(inv.iva, fx);
  const rIsr = toMxn(inv.ret_isr, fx);
  const rIva = toMxn(inv.ret_iva, fx);
  const total = sub + iva - rIsr - rIva;
  const adv = toMxn(inv.advance_applied || 0, fx);
  let code = inv.cost_code ? db.get('SELECT * FROM cost_codes WHERE code = ?', inv.cost_code) : null;
  let product = inv.product_id ? db.get('SELECT * FROM products WHERE id = ?', inv.product_id) : null;
  let account = inv.is_advance ? '1210' : inv.account || (product && INV_ACCOUNT[product.category]) || code?.account;
  if (!account) throw bad('Indica el código de costo o la cuenta de la factura.');
  const acc = db.get('SELECT * FROM accounts WHERE code = ?', account);
  if (acc?.cc_required && !code) throw bad(`La cuenta ${account} requiere código de costo.`);
  return db.tx(() => {
    const lines = [
      { account, cost_code: acc?.cc_required ? code.code : null, debit: sub, description: inv.description, party_type: 'vendor', party_id: v.id, cfdi_uuid: inv.cfdi_uuid },
      { account: '1302', debit: iva, description: 'IVA acreditable pendiente de pago' },
      { account: '2000', credit: total, currency: inv.currency, fx_rate: fx, amount_fc: inv.total, party_type: 'vendor', party_id: v.id, description: v.name, cfdi_uuid: inv.cfdi_uuid },
      { account: foreign ? '2025' : '2023', credit: rIsr, description: foreign ? 'ISR retenido a residente en el extranjero' : 'ISR retenido' },
      { account: '2024', credit: rIva, description: 'IVA retenido' },
    ];
    if (adv) {
      if (!code) throw bad('Para aplicar un anticipo indica el código de costo del gasto.');
      lines.push({ account: code.account, cost_code: code.code, debit: adv, description: 'Aplicación de anticipo', party_type: 'vendor', party_id: v.id });
      lines.push({ account: '1210', cost_code: code.code, credit: adv, description: 'Aplicación de anticipo', party_type: 'vendor', party_id: v.id });
    }
    if (product && inv.qty > 0) db.insert('inventory_moves', { date: inv.date, product_id: product.id, type: 'entrada', qty: inv.qty, unit_cost: Math.round(sub / inv.qty), ref: inv.folio || `FAC-${inv.id}` });
    const jid = post(db, user, {
      date: inv.date,
      type: 'D',
      concept: `Provisión factura ${inv.folio || inv.id} · ${v.name} · ${inv.description}`,
      source: { type: 'vendor_invoice', id },
      lines,
    });
    db.update('vendor_invoices', 'id', id, { journal_id: jid, status: 'contabilizada', notes: m.ok ? inv.notes : `${inv.notes ? `${inv.notes}\n` : ''}EXCEPCIÓN (${m.status}) autorizada por ${user.username}: ${input.reason}` });
    if (!m.ok) audit(db, user, 'factura.excepcion', 'vendor_invoices', id, `${m.status}: ${input.reason}`);
    if (inv.cfdi_uuid) upsertCfdi(db, { direction: 'recibido', uuid: inv.cfdi_uuid, date: inv.date, rfc_emisor: v.rfc, name: v.name, subtotal: sub, iva, ret_isr: rIsr, ret_iva: rIva, total, linked_type: 'vendor_invoice', linked_id: id });
    return jid;
  });
}

export function invoicePaid(db, invId) {
  return db.val("SELECT COALESCE(SUM(amount),0) FROM payments WHERE invoice_id = ? AND status = 'pagado'", invId) || 0;
}
export function invoiceBalance(db, inv) {
  const pending = db.val("SELECT COALESCE(SUM(amount),0) FROM payments WHERE invoice_id = ? AND status IN ('solicitado','aprobado')", inv.id) || 0;
  return { paid: invoicePaid(db, inv.id), pending, balance: inv.total - invoicePaid(db, inv.id) };
}

// ── Pagos: solicitud → aprobación (DOA) → liberación ─────────────────────
export function requestPayment(db, user, input) {
  const type = input.payee_type;
  const row = { payee_type: type, description: input.description || null, bank_account: input.bank_account || null, date: input.date || null, requested_by: user.username, requested_at: nowIso(), board_ref: input.board_ref || null };
  if (type === 'proveedor') {
    const inv = must(db.get('SELECT * FROM vendor_invoices WHERE id = ?', input.invoice_id), 'Factura');
    if (!inv.journal_id) throw bad('Contabiliza la factura antes de pagarla.');
    const { balance: bal, pending } = invoiceBalance(db, inv);
    const amount = input.amount != null && input.amount !== '' ? Math.round(Number(input.amount)) : bal - pending;
    if (!(amount > 0) || amount > bal - pending) throw bad(`El pago debe estar entre 0 y ${((bal - pending) / 100).toFixed(2)} ${inv.currency} (saldo menos pagos en trámite).`);
    Object.assign(row, { payee_id: inv.vendor_id, invoice_id: inv.id, currency: inv.currency, fx_rate: inv.fx_rate, amount, description: row.description || inv.description });
  } else if (type === 'artista') {
    const ap = must(db.get('SELECT * FROM artist_payments WHERE id = ?', input.artist_payment_id), 'Pago de artista');
    if (ap.payment_id) throw bad('Ese pago ya tiene una solicitud.');
    const a = db.get('SELECT * FROM artists WHERE id = ?', ap.artist_id);
    if (!['contratado', 'deal memo'].includes(a.status)) throw bad(`${a.name} no tiene contrato (estado "${a.status}"): no se pagan anticipos sobre planeación.`);
    Object.assign(row, { payee_id: a.id, artist_payment_id: ap.id, currency: 'USD', amount: ap.amount_usd, description: row.description || `${a.name} · ${ap.kind}`, account: '1201', cost_code: 'TAL-GUA-001' });
  } else if (type === 'permiso') {
    const pm = must(db.get('SELECT * FROM permits WHERE id = ?', input.permit_id), 'Permiso');
    const due = (pm.fee_quoted || 0) - pm.fee_paid;
    const amount = input.amount != null && input.amount !== '' ? Math.round(Number(input.amount)) : due;
    if (!(amount > 0)) throw bad('Captura primero el derecho determinado por la autoridad.');
    Object.assign(row, { payee_id: pm.id, permit_id: pm.id, currency: 'MXN', amount, account: '5905', cost_code: 'LEG-PER-001', description: row.description || `Derechos: ${pm.name}` });
  } else if (type === 'impuesto' || type === 'otro') {
    if (type === 'otro' && !['admin', 'contador'].includes(user.role)) throw new AppError(403, 'Pagos sin factura: solo Contraloría o Dirección (excepción a la política de compras).');
    const acc = must(db.get('SELECT * FROM accounts WHERE code = ?', input.account), 'Cuenta');
    if (acc.cc_required && !input.cost_code) throw bad(`La cuenta ${acc.code} requiere código de costo.`);
    const amount = Math.round(Number(input.amount));
    if (!(amount > 0)) throw bad('Indica el importe.');
    Object.assign(row, { currency: input.currency || 'MXN', fx_rate: input.fx_rate || 1, amount, account: acc.code, cost_code: input.cost_code || null });
  } else throw bad('Tipo de pago no válido.');
  return db.tx(() => {
    const folio = `PAG-${(row.date || today()).slice(0, 4)}-${String(db.next('payment')).padStart(5, '0')}`;
    const id = db.insert('payments', { ...row, folio, status: 'solicitado', approvals: '[]' });
    if (row.artist_payment_id) db.update('artist_payments', 'id', row.artist_payment_id, { payment_id: id, status: 'solicitado' });
    audit(db, user, 'pago.solicitar', 'payments', id, `${folio} · ${(row.amount / 100).toFixed(2)} ${row.currency}`);
    return id;
  });
}

export const paymentMxn = (db, p) => toMxn(p.amount, p.currency === 'MXN' ? 1 : p.fx_rate || fxFor(db, p.currency, p.date || today()));

export function approvePayment(db, user, id, input = {}) {
  const p = must(db.get('SELECT * FROM payments WHERE id = ?', id), 'Pago');
  if (p.status !== 'solicitado') throw bad('El pago no está pendiente de aprobación.');
  const r = approve(db, user, p, paymentMxn(db, p), input.board_ref);
  db.update('payments', 'id', id, { approvals: JSON.stringify(r.list), status: r.done ? 'aprobado' : 'solicitado', board_ref: r.board || p.board_ref });
  audit(db, user, 'pago.aprobar', 'payments', id, `${p.folio} · banda ${r.band}${r.done ? ' · completo' : ''}`);
  return r;
}
export function rejectPayment(db, user, id, input = {}) {
  const p = must(db.get('SELECT * FROM payments WHERE id = ?', id), 'Pago');
  if (!['solicitado', 'aprobado'].includes(p.status)) throw bad('Solo se rechazan pagos en trámite.');
  if ((ROLES[user.role]?.approve || 0) < 1 && p.requested_by !== user.username) throw new AppError(403, 'Tu rol no puede rechazar pagos.');
  db.tx(() => {
    db.update('payments', 'id', id, { status: 'rechazado' });
    if (p.artist_payment_id) db.update('artist_payments', 'id', p.artist_payment_id, { payment_id: null, status: 'programado' });
    audit(db, user, 'pago.rechazar', 'payments', id, `${p.folio}${input.reason ? ` · ${input.reason}` : ''}`);
  });
}

export function releasePayment(db, user, id, input = {}) {
  const p = must(db.get('SELECT * FROM payments WHERE id = ?', id), 'Pago');
  if (p.status !== 'aprobado') throw bad('Solo se liberan pagos aprobados.');
  if (!(ROLES[user.role]?.release || user.role === 'admin')) throw new AppError(403, 'Solo Tesorería o Dirección liberan pagos.');
  if (p.requested_by === user.username) throw new AppError(403, 'Segregación de funciones: quien solicitó no puede liberar el pago.');
  const b = bank(db, input.bank_account || p.bank_account);
  if (b.status !== 'activa') throw bad(`La cuenta ${b.code} no está activa (${b.status}).`);
  if (b.account === '1050' && p.payee_type !== 'impuesto') throw bad('La reserva fiscal (BA-005) solo paga impuestos.');
  if (b.account === '1060' && !p.board_ref) throw bad('La reserva post-evento (BA-006) requiere el acta del Consejo.');
  const date = date0(input.date);
  const fx = p.currency === 'MXN' ? 1 : Number(input.fx_rate) || fxFor(db, p.currency, date);
  const bankFc = (mxn, fc) => (b.currency === 'MXN' ? { currency: 'MXN' } : { currency: b.currency, fx_rate: fx, amount_fc: b.currency === p.currency ? fc : Math.round(mxn / fxFor(db, b.currency, date)) });
  const lines = [];
  let concept = `Pago ${p.folio} · ${p.description || ''}`;
  let after = () => {};

  if (p.payee_type === 'proveedor') {
    const inv = db.get('SELECT * FROM vendor_invoices WHERE id = ?', p.invoice_id);
    const v = db.get('SELECT * FROM vendors WHERE id = ?', inv.vendor_id);
    if (!v.bank_verified) throw bad(`Los datos bancarios de ${v.name} no están verificados (política de caja: verificación por llamada antes del primer pago).`);
    const { balance: bal } = invoiceBalance(db, inv);
    if (p.amount > bal) throw bad('El pago supera el saldo de la factura.');
    const liab = toMxn(p.amount, inv.fx_rate || 1);
    const paid = toMxn(p.amount, fx);
    lines.push({ account: '2000', debit: liab, currency: inv.currency, fx_rate: inv.fx_rate, amount_fc: p.amount, party_type: 'vendor', party_id: v.id, description: v.name, cfdi_uuid: inv.cfdi_uuid });
    lines.push({ account: b.account, credit: paid, ...bankFc(paid, p.amount), description: v.name });
    if (paid !== liab) lines.push({ account: '6100', debit: paid - liab, description: 'Diferencia cambiaria realizada' });
    const ivaMxn = toMxn(inv.iva, inv.fx_rate || 1);
    const ivaPart = Math.round((ivaMxn * p.amount) / inv.total);
    if (ivaPart) {
      lines.push({ account: '1301', debit: ivaPart, description: 'IVA acreditable pagado' });
      lines.push({ account: '1302', credit: ivaPart, description: 'IVA pendiente → pagado' });
    }
    concept = `Pago ${p.folio} · ${v.name} · factura ${inv.folio || inv.id}`;
    after = () => {
      if (invoicePaid(db, inv.id) >= inv.total) db.update('vendor_invoices', 'id', inv.id, { status: 'pagada' });
      else db.update('vendor_invoices', 'id', inv.id, { status: 'pago parcial' });
    };
  } else if (p.payee_type === 'artista') {
    const a = db.get('SELECT * FROM artists WHERE id = ?', p.payee_id);
    if (a.withholding_pct === null || a.withholding_pct === undefined) throw bad(`No se puede pagar a ${a.name}: falta la clasificación fiscal (retención ISR del memo). Libro 03, secc. 29: CxP no paga hasta clasificar.`);
    if (a.vendor_id) {
      const v = db.get('SELECT * FROM vendors WHERE id = ?', a.vendor_id);
      if (!v?.bank_verified) throw bad(`Los datos bancarios de la agencia de ${a.name} no están verificados.`);
    } else throw bad(`Vincula a ${a.name} con su proveedor (agencia o entidad beneficiaria) para validar los datos bancarios.`);
    const r = a.withholding_pct;
    const wh = a.gross_up ? Math.round((p.amount * r) / (1 - r)) : Math.round(p.amount * r);
    const cash = a.gross_up ? p.amount : p.amount - wh;
    const cashMxn = toMxn(cash, fx);
    const whMxn = toMxn(wh, fx);
    lines.push({ account: '1201', cost_code: 'TAL-GUA-001', debit: cashMxn + whMxn, currency: 'USD', fx_rate: fx, amount_fc: cash + wh, party_type: 'artist', party_id: a.id, description: `${a.name} · ${p.description}` });
    lines.push({ account: b.account, credit: cashMxn, ...bankFc(cashMxn, cash), description: a.name });
    lines.push({ account: '2025', credit: whMxn, description: `ISR retenido ${a.name} (${(r * 100).toFixed(2)}%)` });
    concept = `Pago ${p.folio} · ${a.name} · ${p.description}`;
    after = () => {
      db.update('payments', 'id', p.id, { withholding: wh });
      db.update('artist_payments', 'id', p.artist_payment_id, { status: 'pagado' });
    };
  } else {
    const mxn = toMxn(p.amount, fx);
    lines.push({ account: p.account, cost_code: p.cost_code, debit: mxn, description: p.description });
    lines.push({ account: b.account, credit: mxn, ...bankFc(mxn, p.amount), description: p.description });
    if (p.payee_type === 'permiso')
      after = () => {
        const pm = db.get('SELECT * FROM permits WHERE id = ?', p.permit_id);
        db.update('permits', 'id', pm.id, { fee_paid: pm.fee_paid + p.amount, paid_date: date, payment_id: p.id });
      };
  }
  const bal = balance(db, b.account, { to: date });
  const out = lines.filter((l) => l.account === b.account).reduce((a, l) => a + (l.credit || 0), 0);
  if (bal - out < 0 && !input.allow_overdraft) throw new AppError(409, `Saldo insuficiente en ${b.code}: ${(bal / 100).toLocaleString('es-MX')} disponibles.`, { balance: bal });
  return db.tx(() => {
    const jid = post(db, user, { date, type: 'E', concept, source: { type: 'payment', id: p.id }, lines });
    db.update('payments', 'id', p.id, { status: 'pagado', released_by: user.username, released_at: nowIso(), date, fx_rate: fx, bank_account: b.id, reference: input.reference || p.reference, journal_id: jid });
    after();
    return jid;
  });
}

// ── Artistas ─────────────────────────────────────────────────────────────
export function settleArtist(db, user, id, input = {}) {
  const a = must(db.get('SELECT * FROM artists WHERE id = ?', id), 'Artista');
  if (a.settled) throw bad('El artista ya está liquidado.');
  const date = date0(input.date);
  const r = db.get("SELECT COALESCE(SUM(debit - credit),0) bal FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = '1201' AND l.party_type = 'artist' AND l.party_id = ? AND j.status != 'borrador'", id);
  if (!(r.bal > 0)) throw bad('No hay anticipos pagados que aplicar a gasto.');
  return db.tx(() => {
    const jid = post(db, user, {
      date,
      type: 'D',
      concept: `Liquidación de artista ${a.code} · ${a.name} (anticipos → gasto)`,
      source: { type: 'artist_settlement', id },
      lines: [
        { account: '5000', cost_code: 'TAL-GUA-001', debit: r.bal, party_type: 'artist', party_id: id, description: `Garantía ${a.name}` },
        { account: '1201', cost_code: 'TAL-GUA-001', credit: r.bal, party_type: 'artist', party_id: id, description: 'Aplicación de anticipos' },
      ],
    });
    db.update('artists', 'id', id, { settled: 1, settle_journal: jid });
    return jid;
  });
}

// ── Cashless ─────────────────────────────────────────────────────────────
const CASHLESS = {
  recarga: (a) => [
    ['1026', a, 0, 'Recarga de pulseras'],
    ['2150', 0, a, 'Saldo de asistentes'],
  ],
  comision: (a) => [
    ['5915', a, 0, 'Comisión del proveedor cashless', 'TEC-FEE-001'],
    ['1026', 0, a, 'Comisión cashless'],
  ],
  'consumo operador': (a) => [
    ['2150', a, 0, 'Consumo en concesión'],
    ['2160', 0, a, 'Por pagar al operador'],
  ],
  reembolso: (a) => [
    ['2150', a, 0, 'Reembolso de saldo'],
    ['1026', 0, a, 'Reembolso de saldo'],
  ],
  'no reclamado': (a) => [
    ['2150', a, 0, 'Saldo no reclamado'],
    ['4900', 0, a, 'Saldo cashless no reclamado (según términos)'],
  ],
};
export function cashlessTx(db, user, input) {
  const date = date0(input.date);
  const amount = Math.round(Number(input.amount));
  if (!(amount > 0)) throw bad('Indica el importe.');
  const type = input.type;
  let lines;
  if (type === 'liquidacion') {
    const b = bank(db, input.bank_account);
    lines = [
      { account: b.account, debit: amount, description: 'Liquidación del proveedor cashless' },
      { account: '1026', credit: amount, description: 'Liquidación cashless' },
    ];
  } else if (CASHLESS[type]) {
    if (type === 'consumo operador' && !input.operator_id) throw bad('Indica el operador.');
    lines = CASHLESS[type](amount).map(([account, debit, credit, description, cost_code]) => ({ account, debit, credit, description, cost_code, party_type: input.operator_id ? 'operator' : null, party_id: input.operator_id || null }));
  } else throw bad('Tipo de movimiento cashless no válido.');
  if (['reembolso', 'no reclamado', 'consumo operador'].includes(type)) {
    const liab = -balance(db, '2150', { to: date });
    if (amount > liab) throw bad(`El saldo cashless de asistentes es ${(liab / 100).toLocaleString('es-MX')}: no alcanza.`);
  }
  return db.tx(() => {
    const id = db.insert('cashless_tx', { date, type, amount, operator_id: input.operator_id || null, method: input.method || null, ref: input.ref || null, event_day: input.event_day || null, notes: input.notes || null });
    const jid = post(db, user, { date, type: type === 'recarga' ? 'I' : 'D', concept: `Cashless · ${type}${input.ref ? ` · ${input.ref}` : ''}`, source: { type: 'cashless', id }, lines });
    db.update('cashless_tx', 'id', id, { journal_id: jid });
    return id;
  });
}

// Liquidación con operador de A&B / concesión: participación del promotor + pago del saldo cashless.
export function settleOperator(db, user, input) {
  const op = must(db.get('SELECT * FROM operators WHERE id = ?', input.operator_id), 'Operador');
  const date = date0(input.date);
  const gross = Math.round(Number(input.gross_sales) || 0);
  const cashless = Math.round(Number(input.cashless_sales) || 0);
  const ivaRate = S(db).tax.iva ?? 0.16;
  const share = input.share != null && input.share !== '' ? Math.round(Number(input.share)) : Math.round((gross / (1 + ivaRate)) * (op.share_pct || 0));
  const shareIva = Math.round(share * ivaRate);
  const payout = cashless - share - shareIva;
  const owed = -balance(db, '2160');
  if (cashless > owed + 1) throw bad(`Las ventas cashless del operador (${(cashless / 100).toLocaleString('es-MX')}) superan lo registrado por pagar (${(owed / 100).toLocaleString('es-MX')}). Registra primero los consumos cashless.`);
  const lines = [
    { account: '2160', debit: cashless, party_type: 'operator', party_id: op.id, description: 'Ventas cashless del operador' },
    { account: '4400', credit: share, description: `Participación ${op.share_pct ? `${(op.share_pct * 100).toFixed(1)}%` : ''} ${op.name}` },
    { account: '2021', credit: shareIva, description: 'IVA de la participación' },
  ];
  if (payout > 0) {
    const b = bank(db, input.bank_account);
    lines.push({ account: b.account, credit: payout, description: `Pago a ${op.name}` });
  } else if (payout < 0) lines.push({ account: '1120', debit: -payout, party_type: 'operator', party_id: op.id, description: `${op.name} adeuda participación` });
  return db.tx(() => {
    const id = db.insert('operator_settlements', { operator_id: op.id, date, event_day: input.event_day || null, gross_sales: gross, cashless_sales: cashless, share, share_iva: shareIva, payout, bank_account: input.bank_account || null, status: 'contabilizada', notes: input.notes || null });
    const jid = post(db, user, { date, type: 'D', concept: `Liquidación ${op.name}${input.event_day ? ` · ${input.event_day}` : ''}`, source: { type: 'operator_settlement', id }, lines });
    db.update('operator_settlements', 'id', id, { journal_id: jid });
    return id;
  });
}

// ── Tesorería ────────────────────────────────────────────────────────────
export function transfer(db, user, input) {
  const date = date0(input.date);
  const from = bank(db, input.from);
  const to = bank(db, input.to);
  if (from.id === to.id) throw bad('Elige cuentas distintas.');
  const amount = Math.round(Number(input.amount));
  if (!(amount > 0)) throw bad('Indica el importe.');
  if (from.account === '1050' || from.account === '1060') {
    if (!input.board_ref && from.account === '1060') throw bad('La reserva post-evento requiere acta del Consejo.');
    if (from.account === '1050' && !['admin'].includes(user.role)) throw new AppError(403, 'Solo Dirección mueve la reserva fiscal.');
  }
  const fxFrom = fxFor(db, from.currency, date);
  const fxTo = fxFor(db, to.currency, date);
  const mxn = from.currency === 'MXN' ? amount : toMxn(amount, input.fx_rate || fxFrom);
  const toAmount = input.to_amount ? Math.round(Number(input.to_amount)) : to.currency === from.currency ? amount : to.currency === 'MXN' ? mxn : Math.round(mxn / (input.fx_rate || fxTo));
  const toMxnAmt = to.currency === 'MXN' ? toAmount : from.currency === 'MXN' ? mxn : toMxn(toAmount, input.fx_rate || fxTo);
  const lines = [
    { account: to.account, debit: toMxnAmt, currency: to.currency, fx_rate: to.currency === 'MXN' ? 1 : toMxnAmt / toAmount, amount_fc: to.currency === 'MXN' ? null : toAmount, description: input.description || `Traspaso desde ${from.code}` },
    { account: from.account, credit: mxn, currency: from.currency, fx_rate: from.currency === 'MXN' ? 1 : mxn / amount, amount_fc: from.currency === 'MXN' ? null : amount, description: input.description || `Traspaso a ${to.code}` },
  ];
  if (toMxnAmt !== mxn) lines.push({ account: '6100', debit: mxn - toMxnAmt, description: 'Diferencia cambiaria en compra/venta de divisas' });
  const avail = balance(db, from.account, { to: date });
  if (avail < mxn && !input.allow_overdraft) throw new AppError(409, `Saldo insuficiente en ${from.code}: ${(avail / 100).toLocaleString('es-MX')} disponibles al ${date}.`, { balance: avail });
  return post(db, user, { date, type: 'D', concept: `Traspaso ${from.code} → ${to.code}${input.description ? ` · ${input.description}` : ''}`, source: { type: 'transfer' }, lines });
}

// Depósito de una cuenta por cobrar: liquidación de la boletera, adeudos de operadores, deudores diversos.
const CLEARING = { 1101: 'Liquidación de boletera', 1120: 'Cobro a operador / concesión', 1130: 'Cobro a deudor diverso' };
export function settleClearing(db, user, input) {
  const date = date0(input.date);
  if (!CLEARING[input.account]) throw bad('Cuenta por cobrar no válida para este cobro.');
  const b = bank(db, input.bank_account);
  const open = balance(db, input.account, { to: date });
  const amount = input.amount != null && input.amount !== '' ? Math.round(Number(input.amount)) : open;
  const fee = Math.round(Number(input.fee) || 0);
  if (!(amount > 0)) throw bad('No hay saldo por cobrar.');
  if (amount > open) throw bad(`El cobro (${(amount / 100).toLocaleString('es-MX')}) supera el saldo por cobrar (${(open / 100).toLocaleString('es-MX')}).`);
  const lines = [
    { account: b.account, debit: amount - fee, description: input.description || CLEARING[input.account] },
    { account: input.account, credit: amount, description: input.description || CLEARING[input.account] },
  ];
  if (fee) lines.push({ account: '5915', cost_code: 'TEC-FEE-001', debit: fee, description: 'Comisión retenida en la liquidación' });
  return post(db, user, { date, type: 'I', concept: `${CLEARING[input.account]}${input.description ? ` · ${input.description}` : ''}`, source: { type: 'clearing' }, lines });
}

export function fundEquityCall(db, user, id, input = {}) {
  const c = must(db.get('SELECT * FROM equity_calls WHERE id = ?', id), 'Llamada de capital');
  if (c.journal_id) throw bad('La llamada ya está fondeada.');
  if (!c.bank_verified) throw bad('Verifica las instrucciones bancarias antes de registrar el fondeo.');
  if (c.cp_status === 'pendiente') throw bad('Las condiciones precedentes de esta llamada siguen pendientes.');
  const b = bank(db, input.bank_account || c.bank_account);
  const date = date0(input.date || c.funding_date);
  const amount = input.amount ? Math.round(Number(input.amount)) : c.amount;
  return db.tx(() => {
    const jid = post(db, user, {
      date,
      type: 'I',
      concept: `Fondeo de capital preferente ${c.code} · ${c.gate || ''}`,
      source: { type: 'equity_call', id },
      lines: [
        { account: b.account, debit: amount, description: c.investor },
        { account: '3010', credit: amount, description: c.investor },
      ],
    });
    db.update('equity_calls', 'id', id, { journal_id: jid, status: 'fondeada', funding_date: date, bank_account: b.id, amount });
    return jid;
  });
}

export function wcMove(db, user, input) {
  const date = date0(input.date);
  const amount = Math.round(Number(input.amount));
  if (!(amount > 0)) throw bad('Indica el importe.');
  const wc = db.setting('wc', {});
  const drawn = -balance(db, '2030', { to: date });
  const b = ['disposicion', 'pago capital', 'pago interes', 'comision'].includes(input.type) ? bank(db, input.bank_account) : null;
  const M = {
    disposicion: () => {
      if (drawn + amount > wc.limit) throw bad(`La disposición rebasa el límite de la línea (${(wc.limit / 100).toLocaleString('es-MX')}).`);
      return [
        { account: b.account, debit: amount },
        { account: '2030', credit: amount },
      ];
    },
    'pago capital': () => {
      if (amount > drawn) throw bad('El pago supera el saldo dispuesto.');
      return [
        { account: '2030', debit: amount },
        { account: b.account, credit: amount },
      ];
    },
    'interes devengado': () => [
      { account: '6000', debit: amount, description: 'Intereses de la línea' },
      { account: '2040', credit: amount },
    ],
    'pago interes': () => [
      { account: '2040', debit: amount },
      { account: b.account, credit: amount },
    ],
    comision: () => [
      { account: '6000', debit: amount, description: 'Comisión de la línea' },
      { account: b.account, credit: amount },
    ],
  };
  if (!M[input.type]) throw bad('Movimiento no válido.');
  const lines = M[input.type]();
  return db.tx(() => {
    const id = db.insert('wc_moves', { date, type: input.type, amount, bank_account: b?.id ?? null, note: input.note || null });
    const jid = post(db, user, { date, type: 'D', concept: `Línea de capital de trabajo · ${input.type}`, source: { type: 'wc', id }, lines });
    db.update('wc_moves', 'id', id, { journal_id: jid });
    return id;
  });
}

// Intereses del mes sobre saldo promedio (método del libro 03: promedio inicial/final × tasa anual ÷ 12).
export function accrueInterest(db, user, input = {}) {
  const period = input.period || today().slice(0, 7);
  const { from: start, to: end } = periodRange(period);
  const open = -balance(db, '2030', { to: addDays(start, -1) });
  const close = -balance(db, '2030', { to: end });
  const rate = db.setting('wc', {}).rate || 0;
  const amount = Math.round((((open + close) / 2) * rate) / 12);
  if (!amount) throw bad('No hay saldo dispuesto en el período.');
  return wcMove(db, user, { date: end, type: 'interes devengado', amount, note: `Intereses ${period} (${(rate * 100).toFixed(2)}% anual)` });
}

export function revalue(db, user, input = {}) {
  const date = date0(input.date);
  const results = [];
  db.tx(() => {
    for (const b of db.all("SELECT * FROM bank_accounts WHERE currency != 'MXN'")) {
      const rate = input.rate ? Number(input.rate) : fxFor(db, b.currency, date);
      const r = db.get(
        `SELECT COALESCE(SUM(CASE WHEN l.debit > 0 THEN l.amount_fc ELSE -l.amount_fc END),0) fc, COALESCE(SUM(l.debit - l.credit),0) mxn
         FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = ? AND l.currency = ? AND j.status != 'borrador' AND j.date <= ?`,
        b.account,
        b.currency,
        date,
      );
      const book = balance(db, b.account, { to: date });
      const target = Math.round(r.fc * rate);
      const diff = target - book;
      if (diff) {
        post(db, user, {
          date,
          type: 'D',
          concept: `Revaluación ${b.code} (${b.currency} ${(r.fc / 100).toLocaleString('es-MX')} × ${rate})`,
          source: { type: 'revaluation', id: b.id },
          lines: [
            { account: b.account, debit: diff, currency: b.currency, fx_rate: rate, amount_fc: 0, description: 'Revaluación cambiaria' },
            { account: '6100', credit: diff, description: diff > 0 ? 'Utilidad cambiaria no realizada' : 'Pérdida cambiaria no realizada' },
          ],
        });
      }
      results.push({ code: b.code, currency: b.currency, fc: r.fc, rate, book, target, diff });
    }
  });
  return results;
}

// ── Fiscal ───────────────────────────────────────────────────────────────
const periodRange = (period) => {
  const [y, m] = period.split('-').map(Number);
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { from: `${period}-01`, to: end };
};
export function ivaFor(db, period) {
  const { from, to } = periodRange(period);
  const sum = (acc, side) =>
    db.val(
      `SELECT COALESCE(SUM(${side}),0) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = ? AND j.date BETWEEN ? AND ? AND j.status != 'borrador' AND COALESCE(j.source_type,'') != 'iva'`,
      acc,
      from,
      to,
    ) || 0;
  const trasladado = sum('2021', 'credit') - sum('2021', 'debit');
  const acreditable = sum('1301', 'debit') - sum('1301', 'credit');
  const retenido = sum('2024', 'credit') - sum('2024', 'debit');
  const noCobrado = sum('2022', 'credit') - sum('2022', 'debit');
  const pendiente = sum('1302', 'debit') - sum('1302', 'credit');
  return { period, from, to, trasladado, acreditable, neto: trasladado - acreditable, retenido, noCobrado, pendiente, determined: db.get("SELECT id, folio FROM journal WHERE source_type = 'iva' AND source_id = ?", Number(period.replace('-', ''))) || null };
}
export function determineIva(db, user, period) {
  if (!/^\d{4}-\d{2}$/.test(period || '')) throw bad('Período no válido (AAAA-MM).');
  const r = ivaFor(db, period);
  if (r.determined) throw bad(`El IVA de ${period} ya está determinado (${r.determined.folio}).`);
  if (!r.trasladado && !r.acreditable) throw bad('No hay IVA en el período.');
  const lines = [
    { account: '2021', debit: r.trasladado, description: 'Cancelación de IVA trasladado del mes' },
    { account: '1301', credit: r.acreditable, description: 'Cancelación de IVA acreditable del mes' },
  ];
  if (r.neto > 0) lines.push({ account: '2028', credit: r.neto, description: 'IVA por pagar' });
  else lines.push({ account: '1310', debit: -r.neto, description: 'IVA a favor' });
  return db.tx(() => {
    const jid = post(db, user, { date: r.to, type: 'D', concept: `Determinación de IVA ${period}`, source: { type: 'iva', id: Number(period.replace('-', '')) }, lines });
    const [y, m] = period.split('-').map(Number);
    const due = new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 17)).toISOString().slice(0, 10);
    db.insert('tax_filings', { period, tax: 'IVA', amount: Math.max(r.neto, 0), due_date: due, status: r.neto > 0 ? 'pendiente' : 'sin pago', notes: r.neto < 0 ? `Saldo a favor ${(-r.neto / 100).toFixed(2)}` : null });
    for (const [acc, tax] of [
      ['2023', 'ISR retenciones'],
      ['2024', 'IVA retenido'],
      ['2025', 'ISR residentes extranjero'],
    ]) {
      const amt =
        db.val(
          `SELECT COALESCE(SUM(credit - debit),0) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = ? AND j.date BETWEEN ? AND ? AND j.status != 'borrador'`,
          acc,
          r.from,
          r.to,
        ) || 0;
      if (amt > 0) db.insert('tax_filings', { period, tax, amount: amt, due_date: due, status: 'pendiente' });
    }
    return jid;
  });
}

export function closePeriod(db, user, period, reopen = false, reason = '') {
  if (!['admin', 'contador'].includes(user.role)) throw new AppError(403, 'Solo Contraloría o Dirección cierran períodos.');
  if (reopen && user.role !== 'admin') throw new AppError(403, 'Solo Dirección reabre períodos.');
  if (!/^\d{4}-\d{2}$/.test(period)) throw bad('Período no válido.');
  if (!reopen && db.val("SELECT COUNT(*) FROM journal WHERE period = ? AND status = 'borrador'", period)) throw bad('Hay pólizas en borrador en el período: contabilízalas o descártalas.');
  if (reopen && !reason) throw bad('Escribe el motivo de la reapertura.');
  db.run('INSERT INTO periods (id, status) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET status = excluded.status, closed_by = ?, closed_at = ?', period, reopen ? 'abierto' : 'cerrado', user.username, nowIso());
  audit(db, user, reopen ? 'periodo.reabrir' : 'periodo.cerrar', 'periods', period, reason || null);
}

// ── Presupuesto ──────────────────────────────────────────────────────────
export function approveTransfer(db, user, id, input = {}) {
  if (user.role !== 'admin') throw new AppError(403, 'Las transferencias de presupuesto las aprueba Dirección / CFO.');
  const t = must(db.get('SELECT * FROM budget_transfers WHERE id = ?', id), 'Transferencia');
  if (t.status !== 'solicitada') throw bad('La transferencia no está pendiente.');
  if (t.requested_by === user.username) throw new AppError(403, 'Segregación de funciones: quien solicita no aprueba.');
  const scenario = db.setting('scenario', 'base');
  if (t.from_line === 'Reserva de contingencia') {
    const cont = db.val("SELECT amount FROM budget_lines WHERE scenario = ? AND name = 'Reserva de contingencia'", scenario) || 0;
    const used = db.val("SELECT COALESCE(SUM(amount),0) FROM budget_transfers WHERE from_line = 'Reserva de contingencia' AND status = 'aprobada'") || 0;
    if (cont && (used + t.amount) / cont > 0.5 && !(input.board_ref || t.board_ref)) throw bad('El uso de contingencia superaría 50%: el Master Plan exige aprobación del Consejo (captura el acta).');
  }
  db.update('budget_transfers', 'id', id, { status: 'aprobada', approved_by: user.username, approved_at: nowIso(), board_ref: input.board_ref || t.board_ref });
  audit(db, user, 'presupuesto.transferencia', 'budget_transfers', id, `${t.from_line} → ${t.to_line} · ${(t.amount / 100).toFixed(2)}`);
}

// ── CFDI ─────────────────────────────────────────────────────────────────
export function upsertCfdi(db, row) {
  const uuid = String(row.uuid).toUpperCase();
  const ex = db.get('SELECT id FROM cfdi WHERE uuid = ?', uuid);
  if (ex) db.update('cfdi', 'id', ex.id, { ...row, uuid });
  else db.insert('cfdi', { ...row, uuid });
}

// ── Asignación de un total entre partidas (órdenes web) ──────────────────
export { allocate };
