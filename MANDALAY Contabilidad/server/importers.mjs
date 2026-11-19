// Importaciones y conciliación: CSV de bancos y de ventas, órdenes pagadas del sitio web y su catálogo.
import { pathToFileURL } from 'node:url';
import { audit } from './audit.mjs';
import { post } from './ledger.mjs';
import { allocate, bad, isDate, today } from './money.mjs';
import { createSale } from './ops.mjs';

// ── CSV (RFC 4180, separador , o ;) ──────────────────────────────────────
export function parseCsv(text) {
  const src = String(text || '').replace(/^﻿/, '');
  const first = src.split(/\r?\n/, 1)[0] || '';
  const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const clean = rows.filter((r) => r.some((c) => String(c).trim()));
  if (!clean.length) return { headers: [], rows: [] };
  const headers = clean[0].map((h) => norm(h));
  return { headers, rows: clean.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()]))) };
}
const norm = (h) =>
  String(h)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

const money = (v) => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  let s = String(v).trim().replace(/[$\s]/g, '');
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  if (/^-/.test(s)) {
    neg = true;
    s = s.slice(1);
  }
  if (/,\d{1,2}$/.test(s) && !/\.\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = Number(s);
  if (!Number.isFinite(n)) throw new Error(`importe no válido "${v}"`);
  return Math.round(n * 100) * (neg ? -1 : 1);
};
const dateOf = (v) => {
  const s = String(v || '').trim();
  if (isDate(s.slice(0, 10))) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    const d = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if (isDate(d)) return d;
  }
  throw new Error(`fecha no válida "${v}" (usa AAAA-MM-DD o DD/MM/AAAA)`);
};
const pick = (r, ...keys) => {
  for (const k of keys) if (r[k] !== undefined && r[k] !== '') return r[k];
  return undefined;
};

// ── Estados de cuenta bancarios ──────────────────────────────────────────
export function importBank(db, user, { bank_account, csv }) {
  const b = db.get('SELECT * FROM bank_accounts WHERE id = ?', bank_account);
  if (!b) throw bad('Cuenta bancaria no encontrada.');
  const { rows } = parseCsv(csv);
  if (!rows.length) throw bad('El archivo no tiene movimientos.');
  const batch = `B${Date.now()}`;
  const errors = [];
  const parsed = rows.map((r, i) => {
    try {
      const date = dateOf(pick(r, 'fecha', 'date', 'fecha_operacion', 'fecha_de_operacion'));
      let amount = money(pick(r, 'importe', 'monto', 'amount'));
      if (amount === null) {
        const abono = money(pick(r, 'abono', 'abonos', 'deposito', 'depositos', 'credito', 'credit')) || 0;
        const cargo = money(pick(r, 'cargo', 'cargos', 'retiro', 'retiros', 'debito', 'debit')) || 0;
        amount = Math.abs(abono) - Math.abs(cargo);
      }
      if (!amount) throw new Error('sin importe');
      return {
        bank_account: b.id,
        date,
        description: pick(r, 'descripcion', 'concepto', 'description', 'detalle') || '',
        reference: pick(r, 'referencia', 'reference', 'folio') || null,
        amount,
        balance: money(pick(r, 'saldo', 'balance')),
        batch,
      };
    } catch (e) {
      errors.push(`Fila ${i + 2}: ${e.message}`);
      return null;
    }
  });
  if (errors.length) throw bad(`No se importó nada. Corrige el archivo:\n${errors.slice(0, 15).join('\n')}`, { errors });
  let dup = 0;
  db.tx(() => {
    for (const r of parsed) {
      if (db.get("SELECT 1 FROM bank_tx WHERE bank_account = ? AND date = ? AND amount = ? AND COALESCE(reference,'') = COALESCE(?,'') AND description = ?", r.bank_account, r.date, r.amount, r.reference, r.description)) {
        dup++;
        continue;
      }
      db.insert('bank_tx', r);
    }
    audit(db, user, 'banco.importar', 'bank_accounts', b.id, `${parsed.length - dup} movimientos (${dup} duplicados omitidos)`);
  });
  const matched = autoMatch(db, user, b.id);
  return { imported: parsed.length - dup, duplicates: dup, matched };
}

// Concilia por importe exacto y fecha ±5 días contra movimientos del libro en la cuenta contable del banco.
export function autoMatch(db, user, bankId) {
  const b = db.get('SELECT * FROM bank_accounts WHERE id = ?', bankId);
  let n = 0;
  db.tx(() => {
    for (const t of db.all("SELECT * FROM bank_tx WHERE bank_account = ? AND status = 'pendiente' ORDER BY date", bankId)) {
      const field = b.currency === 'MXN' ? '(l.debit - l.credit)' : "(CASE WHEN l.debit > 0 THEN l.amount_fc ELSE -l.amount_fc END)";
      const cand = db.get(
        `SELECT l.id FROM journal_lines l JOIN journal j ON j.id = l.journal_id
         WHERE l.account = ? AND ${field} = ? AND j.status != 'borrador' AND j.date BETWEEN date(?, '-5 day') AND date(?, '+5 day')
           AND NOT EXISTS (SELECT 1 FROM bank_tx x WHERE x.line_id = l.id)
         ORDER BY ABS(julianday(j.date) - julianday(?)) LIMIT 1`,
        b.account,
        t.amount,
        t.date,
        t.date,
        t.date,
      );
      if (cand) {
        db.update('bank_tx', 'id', t.id, { line_id: cand.id, status: 'conciliado' });
        n++;
      }
    }
    if (n) audit(db, user, 'banco.conciliar_auto', 'bank_accounts', bankId, `${n} movimientos`);
  });
  return n;
}

export function matchTx(db, user, { tx_id, line_id }) {
  const t = db.get('SELECT * FROM bank_tx WHERE id = ?', tx_id);
  if (!t) throw bad('Movimiento no encontrado.');
  if (line_id) {
    const b = db.get('SELECT * FROM bank_accounts WHERE id = ?', t.bank_account);
    const l = db.get('SELECT * FROM journal_lines WHERE id = ?', line_id);
    if (!l || l.account !== b.account) throw bad('El movimiento del libro no es de esta cuenta.');
    if (db.get('SELECT 1 FROM bank_tx WHERE line_id = ? AND id != ?', line_id, tx_id)) throw bad('Ese movimiento del libro ya está conciliado con otro.');
    db.update('bank_tx', 'id', tx_id, { line_id, status: 'conciliado' });
  } else db.update('bank_tx', 'id', tx_id, { line_id: null, status: 'pendiente' });
  audit(db, user, line_id ? 'banco.conciliar' : 'banco.desconciliar', 'bank_tx', tx_id);
}
export function ignoreTx(db, user, id) {
  db.update('bank_tx', 'id', id, { status: 'ignorado' });
  audit(db, user, 'banco.ignorar', 'bank_tx', id);
}

// Registra en el libro un movimiento que solo está en el banco (comisiones, intereses, depósitos no identificados).
export function postFromBank(db, user, { tx_id, account, cost_code, concept }) {
  const t = db.get('SELECT * FROM bank_tx WHERE id = ?', tx_id);
  if (!t) throw bad('Movimiento no encontrado.');
  if (t.status !== 'pendiente') throw bad('El movimiento ya está conciliado o ignorado.');
  const b = db.get('SELECT * FROM bank_accounts WHERE id = ?', t.bank_account);
  if (b.currency !== 'MXN') throw bad('Para cuentas en moneda extranjera registra la póliza manual con el tipo de cambio.');
  return db.tx(() => {
    const amt = Math.abs(t.amount);
    const jid = post(db, user, {
      date: t.date,
      type: t.amount > 0 ? 'I' : 'E',
      concept: concept || t.description || 'Movimiento bancario',
      source: { type: 'bank', id: t.id },
      lines:
        t.amount > 0
          ? [
              { account: b.account, debit: amt, description: t.description },
              { account, cost_code: cost_code || null, credit: amt, description: t.description },
            ]
          : [
              { account, cost_code: cost_code || null, debit: amt, description: t.description },
              { account: b.account, credit: amt, description: t.description },
            ],
    });
    const line = db.get('SELECT id FROM journal_lines WHERE journal_id = ? AND account = ?', jid, b.account);
    db.update('bank_tx', 'id', t.id, { line_id: line.id, status: 'conciliado' });
    return jid;
  });
}

// ── Ventas por CSV (boletera, POS de barras y tienda, taquilla) ──────────
export const SALES_TEMPLATE = 'fecha,canal,sku,cantidad,precio_unitario,metodo_pago,referencia,cliente,correo,rfc,zona,dia_evento,comision\n2027-01-15,boletera,BOL-GA,2,10900.00,tarjeta,ORD-0001,Nombre Apellido,correo@ejemplo.com,,,,\n';
export function importSales(db, user, { csv, allow_over }) {
  const { rows } = parseCsv(csv);
  if (!rows.length) throw bad('El archivo no tiene ventas.');
  const ids = [];
  const errors = [];
  try {
    db.tx(() => {
      rows.forEach((r, i) => {
        try {
          const sku = pick(r, 'sku', 'producto');
          const p = db.get('SELECT id FROM products WHERE sku = ? OR web_id = ?', sku, sku);
          if (!p) throw new Error(`SKU "${sku}" no existe`);
          const ref = pick(r, 'referencia', 'reference', 'orden');
          if (ref && db.get('SELECT 1 FROM sales WHERE external_ref = ? AND product_id = ?', ref, p.id)) throw new Error(`la referencia ${ref} ya está registrada`);
          const fee = money(pick(r, 'comision', 'fee'));
          ids.push(
            createSale(db, user, {
              date: dateOf(pick(r, 'fecha', 'date')),
              channel: pick(r, 'canal', 'channel') || 'taquilla',
              product_id: p.id,
              qty: Number(pick(r, 'cantidad', 'qty') || 1),
              unit_price: money(pick(r, 'precio_unitario', 'precio', 'price')),
              payment_method: pick(r, 'metodo_pago', 'metodo', 'payment_method'),
              external_ref: ref,
              customer: pick(r, 'cliente', 'customer'),
              email: pick(r, 'correo', 'email'),
              rfc: pick(r, 'rfc'),
              zone: pick(r, 'zona', 'zone'),
              event_day: pick(r, 'dia_evento', 'event_day'),
              fee: fee === null ? undefined : fee,
              allow_over,
            }),
          );
        } catch (e) {
          errors.push(`Fila ${i + 2}: ${e.message}`);
        }
      });
      if (errors.length) throw new Error('rollback');
    });
  } catch (e) {
    if (errors.length) throw bad(`No se importó nada. Corrige el archivo:\n${errors.slice(0, 20).join('\n')}`, { errors });
    throw e;
  }
  return { imported: ids.length };
}

// ── Órdenes pagadas del sitio web (POST de lib/stripe.mjs → ORDER_WEBHOOK_URL) ──
// Formato: { type:'order.paid', session, total, currency, items:'ticket-gax2,kit-essentialx1', email, name, tax_ids, created }
export function ingestWebOrder(db, user, order) {
  if (!order || order.type !== 'order.paid') throw bad('Se esperaba una orden "order.paid".');
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(order.session || '')) throw bad('Sesión de Stripe no válida.');
  if (String(order.currency || 'mxn').toLowerCase() !== 'mxn') throw bad('Solo se registran órdenes en MXN.');
  if (db.get('SELECT 1 FROM sales WHERE external_ref = ?', order.session)) return { duplicate: true };
  const total = Math.round(Number(order.total));
  if (!(total > 0)) throw bad('La orden no tiene total.');
  const items = String(order.items || '')
    .split(',')
    .map((s) => s.trim().match(/^(.+)x(\d+)$/))
    .filter(Boolean)
    .map(([, webId, q]) => ({ webId, qty: Number(q) }));
  if (!items.length) throw bad('La orden no tiene productos.');
  const lines = items.map((it) => {
    const p = db.get('SELECT * FROM products WHERE web_id = ?', it.webId);
    if (!p) throw bad(`El producto web "${it.webId}" no existe en el catálogo contable. Sincroniza el catálogo.`);
    return { p, qty: it.qty, weight: (p.price || p.plan_price || 1) * it.qty };
  });
  const parts = allocate(total, lines.map((l) => l.weight));
  const fees = db.setting('fees', {});
  const feeTotal = fees.stripe_pct ? Math.round(total * fees.stripe_pct + (fees.stripe_fixed || 0)) : 0;
  const feeParts = allocate(feeTotal, parts);
  const date = order.created ? new Date((Number(order.created) - 5 * 3600) * 1000).toISOString().slice(0, 10) : today(); // America/Cancun = UTC−5
  const ids = db.tx(() =>
    lines.map((l, i) => {
      const unit = Math.round(parts[i] / l.qty);
      const adj = parts[i] - unit * l.qty; // si el total no se reparte exacto por unidad, va como 1 partida por el importe completo
      const id = createSale(db, user, {
        date,
        channel: 'web',
        product_id: l.p.id,
        qty: adj ? 1 : l.qty,
        unit_price: adj ? parts[i] : unit,
        payment_method: 'tarjeta',
        external_ref: order.session,
        customer: order.name || null,
        email: order.email || null,
        rfc: (order.tax_ids || '').replace(/^mx_rfc:/, '') || null,
        fee: feeParts[i],
        allow_over: true,
        notes: adj ? `Orden web con ${l.qty} unidades (total no divisible por unidad).` : null,
      });
      return id;
    }),
  );
  audit(db, user, 'web.orden', 'sales', order.session, `${ids.length} partidas · ${(total / 100).toFixed(2)} MXN`);
  return { sales: ids };
}

// ── Catálogo del sitio (content/catalog.mjs) ─────────────────────────────
const KIND_CATEGORY = { ticket: 'boleto', package: 'paquete', vip: 'vip', kit: 'kit', rental: 'renta' };
const KIND_ACCOUNT = { ticket: '4000', package: '4210', vip: '4200', kit: '4510', rental: '4510' };
export async function syncCatalog(db, user, file, apply = false) {
  let mod;
  try {
    mod = await import(`${pathToFileURL(file).href}?t=${Date.now()}`);
  } catch (e) {
    throw bad(`No pude leer el catálogo del sitio (${file}): ${e.message}`);
  }
  const changes = [];
  for (const it of mod.catalog || []) {
    const p = db.get('SELECT * FROM products WHERE web_id = ?', it.id);
    const name = it.name?.es || it.id;
    if (!p) changes.push({ action: 'crear', web_id: it.id, name, price: it.amount, max: it.max });
    else if (p.price !== (it.amount ?? null) || p.max_per_order !== (it.max ?? null)) changes.push({ action: 'actualizar', id: p.id, web_id: it.id, name: p.name, from: p.price, price: it.amount ?? null, max: it.max });
  }
  if (apply && changes.length) {
    db.tx(() => {
      for (const c of changes) {
        const it = mod.catalog.find((x) => x.id === c.web_id);
        if (c.action === 'crear')
          db.insert('products', { sku: `WEB-${it.id}`.toUpperCase().slice(0, 30), web_id: it.id, name: c.name, category: KIND_CATEGORY[it.kind] || 'otro', price: it.amount ?? null, max_per_order: it.max ?? null, revenue_account: KIND_ACCOUNT[it.kind] || '4900', deferred: 1 });
        else db.update('products', 'id', c.id, { price: c.price, max_per_order: c.max ?? null });
      }
      audit(db, user, 'catalogo.sincronizar', 'products', null, `${changes.length} cambios desde el sitio`, changes);
    });
  }
  return { source: file, items: (mod.catalog || []).length, changes, applied: apply }; // 'file' lo reserva el servidor para descargas
}
