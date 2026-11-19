// Reportes financieros y de control. Todo se calcula desde el libro mayor y los documentos fuente.
import { balance } from './ledger.mjs';
import { addDays, addMonths, today, toMxn } from './money.mjs';
import { compQty, fxFor, invoiceBalance, ivaFor, poCommitted, soldQty, stock, avgCost, DOA_RULES, doaBand, paymentMxn } from './ops.mjs';

const NOT_DRAFT = "j.status != 'borrador'";

// ── Balanza de comprobación ──────────────────────────────────────────────
export function trialBalance(db, { from = '0000-01-01', to = '9999-12-31' } = {}) {
  const rows = db.all(
    `SELECT a.code, a.name, a.type, a.nature, a.parent, a.postable, COALESCE(x.opening,0) opening, COALESCE(x.debit,0) debit, COALESCE(x.credit,0) credit
     FROM accounts a LEFT JOIN (
       SELECT l.account,
         SUM(CASE WHEN j.date < ? THEN l.debit - l.credit ELSE 0 END) opening,
         SUM(CASE WHEN j.date BETWEEN ? AND ? THEN l.debit ELSE 0 END) debit,
         SUM(CASE WHEN j.date BETWEEN ? AND ? THEN l.credit ELSE 0 END) credit
       FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE ${NOT_DRAFT} AND j.date <= ? GROUP BY l.account
     ) x ON x.account = a.code ORDER BY a.code`,
    from,
    from,
    to,
    from,
    to,
    to,
  );
  const byCode = Object.fromEntries(rows.map((r) => [r.code, { ...r, closing: r.opening + r.debit - r.credit }]));
  for (const r of Object.values(byCode)) {
    if (r.parent && byCode[r.parent]) {
      const p = byCode[r.parent];
      p.opening += r.opening;
      p.debit += r.debit;
      p.credit += r.credit;
      p.closing += r.closing;
    }
  }
  const list = Object.values(byCode).filter((r) => r.opening || r.debit || r.credit || !r.postable);
  const posts = list.filter((r) => r.postable);
  return {
    from,
    to,
    rows: list,
    totals: { debit: posts.reduce((a, r) => a + r.debit, 0), credit: posts.reduce((a, r) => a + r.credit, 0), closing: posts.reduce((a, r) => a + r.closing, 0) },
  };
}

// Auxiliar de una cuenta con saldo corrido.
export function ledgerDetail(db, { account, from = '0000-01-01', to = '9999-12-31', party_type, party_id }) {
  const acc = db.get('SELECT * FROM accounts WHERE code = ?', account);
  if (!acc) return null;
  const like = acc.postable ? account : `${account.slice(0, 2)}%`;
  const extra = party_type ? ' AND l.party_type = ? AND l.party_id = ?' : '';
  const args = party_type ? [party_type, Number(party_id)] : [];
  const opening =
    db.val(`SELECT COALESCE(SUM(l.debit - l.credit),0) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account LIKE ? AND j.date < ? AND ${NOT_DRAFT}${extra}`, like, from, ...args) || 0;
  let run = opening;
  const lines = db
    .all(
      `SELECT j.id journal_id, j.folio, j.date, j.concept, j.type, l.account, l.debit, l.credit, l.description, l.cost_center, l.cost_code, l.currency, l.amount_fc, l.party_type, l.party_id
       FROM journal_lines l JOIN journal j ON j.id = l.journal_id
       WHERE l.account LIKE ? AND j.date BETWEEN ? AND ? AND ${NOT_DRAFT}${extra} ORDER BY j.date, j.id, l.line_no`,
      like,
      from,
      to,
      ...args,
    )
    .map((l) => ({ ...l, balance: (run += l.debit - l.credit) }));
  return { account: acc, opening, closing: run, lines };
}

// ── Estado de resultados ─────────────────────────────────────────────────
const sumAccounts = (db, accounts, from, to) => {
  if (!accounts.length) return 0;
  return (
    db.val(
      `SELECT COALESCE(SUM(l.credit - l.debit),0) FROM journal_lines l JOIN journal j ON j.id = l.journal_id
       WHERE l.account IN (${accounts.map(() => '?').join(',')}) AND j.date BETWEEN ? AND ? AND ${NOT_DRAFT}`,
      ...accounts,
      from,
      to,
    ) || 0
  );
};
const sumCodes = (db, codes, from, to) => {
  if (!codes.length) return 0;
  return (
    db.val(
      `SELECT COALESCE(SUM(l.debit - l.credit),0) FROM journal_lines l JOIN journal j ON j.id = l.journal_id JOIN accounts a ON a.code = l.account
       WHERE l.cost_code IN (${codes.map(() => '?').join(',')}) AND a.type = 'gasto' AND j.date BETWEEN ? AND ? AND ${NOT_DRAFT}`,
      ...codes,
      from,
      to,
    ) || 0
  );
};
const split = (s) => (s ? s.split(',').map((x) => x.trim()).filter(Boolean) : []);

// Lo cobrado por anticipado que aún no es ingreso, por cuenta de ingreso final (para comparar contra el presupuesto).
function deferredByRevenue(db, to) {
  const rows = db.all(
    `SELECT p.revenue_account acc, SUM(s.net - s.refunded_net) amount FROM sales s JOIN products p ON p.id = s.product_id
     WHERE s.deferred_account IS NOT NULL AND s.recognized_journal IS NULL AND s.date <= ? GROUP BY p.revenue_account`,
    to,
  );
  const out = Object.fromEntries(rows.map((r) => [r.acc, r.amount]));
  out['4100'] = (out['4100'] || 0) - balance(db, '2110', { to });
  return out;
}

export function incomeStatement(db, { from = '0000-01-01', to = '9999-12-31', scenario } = {}) {
  scenario = scenario || db.setting('scenario', 'base');
  const lines = db.all('SELECT * FROM budget_lines WHERE scenario = ? ORDER BY sort', scenario);
  const out = lines.map((l) => {
    const actual = l.kind === 'ingreso' || l.section === 'financiero' ? sumAccounts(db, split(l.accounts), from, to) * (l.kind === 'ingreso' ? 1 : -1) : sumCodes(db, split(l.cost_codes), from, to);
    return { name: l.name, kind: l.kind, section: l.section, budget: l.amount, actual };
  });
  // Ingresos y gastos fuera del mapa del presupuesto (para que nada quede escondido).
  const mappedAcc = new Set(lines.flatMap((l) => split(l.accounts)));
  const mappedCodes = new Set(lines.flatMap((l) => split(l.cost_codes)));
  const other = db.all(
    `SELECT a.code, a.name, a.type, COALESCE(SUM(l.credit - l.debit),0) amt, l.cost_code FROM journal_lines l JOIN journal j ON j.id = l.journal_id JOIN accounts a ON a.code = l.account
     WHERE a.type IN ('ingreso','gasto') AND j.date BETWEEN ? AND ? AND ${NOT_DRAFT} GROUP BY a.code, l.cost_code`,
    from,
    to,
  );
  const unmapped = other.filter((r) => (r.type === 'ingreso' ? !mappedAcc.has(r.code) : !(r.cost_code && mappedCodes.has(r.cost_code)) && !mappedAcc.has(r.code)) && r.amt);
  for (const u of unmapped) out.push({ name: `Sin mapear · ${u.code} ${u.name}`, kind: u.type === 'ingreso' ? 'ingreso' : 'costo', section: 'operativo', budget: 0, actual: u.type === 'ingreso' ? u.amt : -u.amt, unmapped: true });
  const tot = (f) => out.filter(f).reduce((a, r) => ({ budget: a.budget + r.budget, actual: a.actual + r.actual }), { budget: 0, actual: 0 });
  const revenue = tot((r) => r.kind === 'ingreso');
  const opex = tot((r) => r.kind === 'costo' && r.section === 'operativo');
  const fin = tot((r) => r.section === 'financiero');
  return {
    from,
    to,
    scenario,
    lines: out,
    revenue,
    opex,
    ebitda: { budget: revenue.budget - opex.budget, actual: revenue.actual - opex.actual },
    financing: fin,
    result: { budget: revenue.budget - opex.budget - fin.budget, actual: revenue.actual - opex.actual - fin.actual },
  };
}

// Resultados por mes (cuentas de resultados × meses).
export function incomeByMonth(db, { from, to }) {
  const rows = db.all(
    `SELECT a.code, a.name, a.type, substr(j.date,1,7) m, SUM(l.credit - l.debit) amt FROM journal_lines l JOIN journal j ON j.id = l.journal_id JOIN accounts a ON a.code = l.account
     WHERE a.type IN ('ingreso','gasto') AND j.date BETWEEN ? AND ? AND ${NOT_DRAFT} GROUP BY a.code, m ORDER BY a.code, m`,
    from,
    to,
  );
  const months = [...new Set(rows.map((r) => r.m))].sort();
  const accounts = {};
  for (const r of rows) {
    accounts[r.code] ||= { code: r.code, name: r.name, type: r.type, values: {} };
    accounts[r.code].values[r.m] = r.amt;
  }
  return { months, accounts: Object.values(accounts) };
}

// ── Balance general ──────────────────────────────────────────────────────
export function balanceSheet(db, { to = today() } = {}) {
  const rows = db.all(
    `SELECT a.code, a.name, a.type, a.nature, a.parent, COALESCE(SUM(l.debit - l.credit),0) bal FROM accounts a
     JOIN journal_lines l ON l.account = a.code JOIN journal j ON j.id = l.journal_id AND ${NOT_DRAFT} AND j.date <= ?
     GROUP BY a.code HAVING bal != 0 ORDER BY a.code`,
    to,
  );
  const sec = (type, sign) => rows.filter((r) => r.type === type).map((r) => ({ ...r, amount: r.bal * sign }));
  const assets = sec('activo', 1);
  const liabilities = sec('pasivo', -1);
  const equity = sec('capital', -1);
  const result = -rows.filter((r) => r.type === 'ingreso' || r.type === 'gasto').reduce((a, r) => a + r.bal, 0);
  const sum = (x) => x.reduce((a, r) => a + r.amount, 0);
  const ta = sum(assets);
  const tl = sum(liabilities);
  const te = sum(equity) + result;
  return { to, assets, liabilities, equity, result, totals: { assets: ta, liabilities: tl, equity: te, check: ta - tl - te } };
}

// ── Presupuesto vs real (libro 03, secc. 32) ─────────────────────────────
export function budgetVsActual(db, { scenario, to = '9999-12-31' } = {}) {
  scenario = scenario || db.setting('scenario', 'base');
  const lines = db.all('SELECT * FROM budget_lines WHERE scenario = ? ORDER BY sort', scenario);
  const transfers = db.all("SELECT * FROM budget_transfers WHERE status = 'aprobada'");
  const etc = Object.fromEntries(db.all('SELECT * FROM budget_etc').map((r) => [r.line_name, r]));
  const deferred = deferredByRevenue(db, to);
  const committedByCode = {};
  for (const po of db.all("SELECT * FROM pos WHERE status IN ('aprobada','emitida','recibida','por aprobar')")) {
    const c = poCommitted(db, po.id);
    const net = Math.round((c.open * (po.subtotal || 0)) / (po.total || 1)); // sin IVA (el IVA es acreditable)
    committedByCode[po.cost_code] = (committedByCode[po.cost_code] || 0) + toMxn(net, po.fx_rate);
  }
  // Compromisos de artistas contratados: garantía contratada (USD) menos lo pagado.
  // Compromisos de artistas contratados: dólares de la garantía (más bono) que aún no se pagan, al TC del día.
  const fxNow = fxFor(db, 'USD', today());
  const artistCommitted = db.all("SELECT * FROM artists WHERE status IN ('contratado','deal memo')").reduce((acc, a) => {
    const paidUsd = db.val("SELECT COALESCE(SUM(amount_usd),0) FROM artist_payments WHERE artist_id = ? AND status = 'pagado'", a.id) || 0;
    const pending = Math.max((a.contract_fee_usd || a.fee_usd) + (a.bonus_usd || 0) - paidUsd, 0);
    const gross = a.gross_up && a.withholding_pct ? 1 / (1 - a.withholding_pct) : 1;
    return acc + Math.round(pending * fxNow * gross);
  }, 0);
  committedByCode['TAL-GUA-001'] = (committedByCode['TAL-GUA-001'] || 0) + artistCommitted;
  // Anticipos a artistas pagados aún no liquidados: ya son gasto comprometido y pagado (se presentan en "Real").
  const artistAdvances = balance(db, '1201', { to });
  const supplierAdvances = db.all(
    `SELECT l.cost_code, SUM(l.debit - l.credit) amt FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = '1210' AND ${NOT_DRAFT} AND j.date <= ? GROUP BY l.cost_code`,
    to,
  );

  const ev = db.setting('event', {});
  const after = !!ev.end && today() > ev.end; // después del evento el pronóstico es real + comprometido
  const out = lines.map((l) => {
    const moved = transfers.reduce((a, t) => a + (t.to_line === l.name ? t.amount : 0) - (t.from_line === l.name ? t.amount : 0), 0);
    const current = l.amount + moved;
    let actual;
    let committed = 0;
    if (l.kind === 'ingreso') {
      actual = sumAccounts(db, split(l.accounts), '0000-01-01', to) + split(l.accounts).reduce((a, acc) => a + (deferred[acc] || 0), 0);
    } else if (l.section === 'financiero') {
      actual = -sumAccounts(db, split(l.accounts), '0000-01-01', to);
    } else {
      const codes = split(l.cost_codes);
      actual = sumCodes(db, codes, '0000-01-01', to);
      if (codes.includes('TAL-GUA-001')) actual += artistAdvances;
      actual += supplierAdvances.filter((s) => codes.includes(s.cost_code)).reduce((a, s) => a + s.amt, 0);
      committed = codes.reduce((a, c) => a + (committedByCode[c] || 0), 0);
    }
    const o = etc[l.name];
    const defaultEtc = after ? 0 : l.kind === 'ingreso' ? Math.max(current - actual, 0) : current < 0 ? 0 : Math.max(current - actual - committed, 0);
    const toComplete = o && o.etc != null ? o.etc : l.name === 'Compensación por patrocinio en especie' && !after ? Math.min(current - actual, 0) : defaultEtc;
    const fac = actual + committed + toComplete;
    const variance = l.kind === 'ingreso' ? fac - current : current - fac;
    return { name: l.name, kind: l.kind, section: l.section, cost_center: l.cost_center, owner: l.owner, original: l.amount, transfers: moved, budget: current, actual, committed, etc: toComplete, etcOverride: !!(o && o.etc != null), etcNote: o?.note || null, fac, variance, variancePct: current ? variance / Math.abs(current) : 0 };
  });
  const t = (k, f) => out.filter(f).reduce((a, r) => a + r[k], 0);
  const rev = (r) => r.kind === 'ingreso';
  const op = (r) => r.kind === 'costo' && r.section === 'operativo';
  const fin = (r) => r.section === 'financiero';
  const sumBlock = (f) => ({ budget: t('budget', f), actual: t('actual', f), committed: t('committed', f), etc: t('etc', f), fac: t('fac', f), original: t('original', f) });
  const cont = out.find((r) => r.name === 'Reserva de contingencia');
  const contUsed = transfers.filter((x) => x.from_line === 'Reserva de contingencia').reduce((a, x) => a + x.amount, 0);
  const R = sumBlock(rev);
  const O = sumBlock(op);
  const F = sumBlock(fin);
  return {
    scenario,
    lines: out,
    revenue: R,
    opex: O,
    financing: F,
    ebitda: { budget: R.budget - O.budget, fac: R.fac - O.fac, actual: R.actual - O.actual },
    result: { budget: R.budget - O.budget - F.budget, fac: R.fac - O.fac - F.fac },
    contingency: { original: cont?.original || 0, used: contUsed, pct: cont?.original ? contUsed / cont.original : 0 },
    alerts: out.filter((r) => r.kind === 'costo' && r.budget > 0 && r.fac > r.budget * 1.05).map((r) => ({ line: r.name, over: r.fac - r.budget, pct: (r.fac - r.budget) / r.budget })),
  };
}

// ── Tesorería ────────────────────────────────────────────────────────────
export function cashPosition(db, to = today()) {
  return db.all('SELECT * FROM bank_accounts ORDER BY id').map((b) => {
    const mxn = balance(db, b.account, { to });
    const fc =
      b.currency === 'MXN'
        ? mxn
        : db.val(
            `SELECT COALESCE(SUM(CASE WHEN l.debit > 0 THEN l.amount_fc ELSE -l.amount_fc END),0) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = ? AND l.currency = ? AND ${NOT_DRAFT} AND j.date <= ?`,
            b.account,
            b.currency,
            to,
          );
    const last = db.get('SELECT balance, date FROM bank_tx WHERE bank_account = ? AND balance IS NOT NULL ORDER BY date DESC, id DESC LIMIT 1', b.id);
    const pending = db.val("SELECT COUNT(*) FROM bank_tx WHERE bank_account = ? AND status = 'pendiente'", b.id);
    return { ...b, balance: mxn, balance_fc: fc, statement: last?.balance ?? null, statement_date: last?.date ?? null, unreconciled: pending };
  });
}

const CF_CAT = {
  sale: 'Ventas y boletaje',
  sale_refund: 'Reembolsos y contracargos',
  sponsor_collection: 'Patrocinios',
  equity_call: 'Capital preferente',
  wc: 'Línea de capital de trabajo',
  payment: 'Pagos (proveedores, artistas, permisos, impuestos)',
  operator_settlement: 'Liquidaciones con operadores',
  cashless: 'Cashless',
  clearing: 'Liquidaciones de boletera y cobros',
  bank: 'Movimientos bancarios registrados',
};
export function cashflowActual(db, { from = '0000-01-01', to = '9999-12-31' } = {}) {
  const banks = db.all('SELECT account FROM bank_accounts').map((b) => b.account);
  const ph = banks.map(() => '?').join(',');
  const rows = db.all(
    `SELECT substr(j.date,1,7) m, COALESCE(j.source_type,'manual') src, SUM(l.debit) inflow, SUM(l.credit) outflow FROM journal_lines l JOIN journal j ON j.id = l.journal_id
     WHERE l.account IN (${ph}) AND j.date BETWEEN ? AND ? AND ${NOT_DRAFT}
       AND COALESCE(j.source_type,'') NOT IN ('transfer','revaluation')
     GROUP BY m, src ORDER BY m`,
    ...banks,
    from,
    to,
  );
  const months = [...new Set(rows.map((r) => r.m))].sort();
  const cats = {};
  for (const r of rows) {
    const c = CF_CAT[r.src] || 'Otros movimientos';
    cats[c] ||= {};
    cats[c][r.m] = (cats[c][r.m] || 0) + r.inflow - r.outflow;
  }
  return { months, categories: cats };
}

export function cashflowPlan(db) {
  const ev = db.setting('event', {});
  const rows = db.all("SELECT * FROM cashflow_plan WHERE scenario = 'base' ORDER BY line, month");
  const months = [...new Set(rows.map((r) => r.month))].sort((a, b) => a - b);
  const lines = {};
  for (const r of rows) (lines[r.line] ||= {})[r.month] = r.amount;
  const calendar = ev.start ? Object.fromEntries(months.map((m) => [m, addMonths(ev.start, m)])) : null;
  let actual = null;
  if (calendar) {
    const a = cashflowActual(db, { from: `${calendar[months[0]]}-01`, to: `${calendar[months[months.length - 1]]}-31` });
    actual = Object.fromEntries(months.map((m) => [m, Object.values(a.categories).reduce((s, c) => s + (c[calendar[m]] || 0), 0)]));
  }
  return { months, lines, calendar, actual };
}

// Flujo de 13 semanas a nivel contrato: cobros y pagos programados + ajustes manuales.
export function cash13(db, { start } = {}) {
  const d = new Date(`${start || today()}T12:00:00Z`);
  const monday = addDays(d.toISOString().slice(0, 10), -((d.getUTCDay() + 6) % 7));
  const weeks = Array.from({ length: 13 }, (_, i) => ({ start: addDays(monday, i * 7), end: addDays(monday, i * 7 + 6) }));
  const wk = (date) => (date ? weeks.findIndex((w) => date >= w.start && date <= w.end) : -1);
  const overdueTo = (date) => (date && date < monday ? 0 : wk(date)); // vencido → semana 1
  const lines = {};
  const add = (line, idx, amt, src) => {
    if (idx < 0 || !amt) return;
    lines[line] ||= { values: Array(13).fill(0), items: [] };
    lines[line].values[idx] += amt;
    if (src) lines[line].items.push({ week: idx, amount: amt, ...src });
  };
  const ivaRate = db.setting('tax', {}).iva ?? 0.16;
  // Cobros de patrocinio (solo firmados).
  for (const s of db.all("SELECT i.*, sp.name, sp.status sp_status FROM sponsor_installments i JOIN sponsors sp ON sp.id = i.sponsor_id WHERE i.due_date IS NOT NULL AND sp.status IN ('firmado','cobrado')")) {
    const total = s.amount + Math.round(s.amount * ivaRate);
    add('Cobranza de patrocinios', overdueTo(s.due_date), total - s.collected, { ref: `${s.name} · exh. ${s.n}`, date: s.due_date });
  }
  // Boletaje: plan mensual base repartido por semana (solo si hay fecha del evento).
  const plan = cashflowPlan(db);
  if (plan.calendar) {
    for (const [m, month] of Object.entries(plan.calendar)) {
      const amt = plan.lines['Cobranza de boletos']?.[m] || 0;
      if (!amt) continue;
      const evEnd = db.setting('event', {}).end;
      weeks.forEach((w, i) => {
        // Solo semanas futuras y antes del cierre del evento: lo ya vendido está en bancos o por cobrar.
        if (w.start.slice(0, 7) === month && w.start > today() && (!evEnd || w.start <= evEnd)) add('Cobranza de boletos (plan)', i, Math.round(amt / 4.345), null);
      });
    }
  }
  // Pagos solicitados / aprobados.
  for (const p of db.all("SELECT * FROM payments WHERE status IN ('solicitado','aprobado')")) add('Pagos en trámite', overdueTo(p.date || today()), -paymentMxn(db, p), { ref: `${p.folio} · ${p.description || ''}`, date: p.date });
  // Facturas por pagar sin solicitud.
  for (const inv of db.all("SELECT i.*, v.name vname FROM vendor_invoices i JOIN vendors v ON v.id = i.vendor_id WHERE i.journal_id IS NOT NULL AND i.status NOT IN ('pagada','cancelada')")) {
    const b = invoiceBalance(db, inv);
    const open = b.balance - b.pending;
    if (open > 0) add('Facturas de proveedores', overdueTo(inv.due_date || inv.date), -toMxn(open, inv.fx_rate || 1), { ref: `${inv.vname} · ${inv.folio || inv.id}`, date: inv.due_date });
  }
  // Hitos de OCs aún no facturados.
  for (const m of db.all("SELECT m.*, p.folio, p.fx_rate, p.currency FROM po_milestones m JOIN pos p ON p.id = m.po_id WHERE p.status IN ('aprobada','emitida','recibida') AND m.due_date IS NOT NULL")) {
    const c = poCommitted(db, m.po_id);
    if (c.open <= 0) continue;
    add('Hitos de OCs (comprometido)', overdueTo(m.due_date), -toMxn(Math.min(m.amount, c.open), m.fx_rate || 1), { ref: `${m.folio} · ${m.name}`, date: m.due_date });
  }
  // Artistas contratados: pagos programados sin solicitud.
  const fx = fxFor(db, 'USD', today());
  for (const p of db.all("SELECT ap.*, a.name FROM artist_payments ap JOIN artists a ON a.id = ap.artist_id WHERE ap.payment_id IS NULL AND ap.due_date IS NOT NULL AND a.status IN ('contratado','deal memo')"))
    add('Artistas (USD a TC del día)', overdueTo(p.due_date), -toMxn(p.amount_usd, fx), { ref: `${p.name} · ${p.kind}`, date: p.due_date });
  for (const p of db.all('SELECT * FROM permits WHERE due_date IS NOT NULL AND fee_quoted > fee_paid')) add('Derechos y permisos', overdueTo(p.due_date), -(p.fee_quoted - p.fee_paid), { ref: p.name, date: p.due_date });
  for (const t of db.all("SELECT * FROM tax_filings WHERE status = 'pendiente' AND due_date IS NOT NULL")) add('Impuestos', overdueTo(t.due_date), -t.amount, { ref: `${t.tax} ${t.period}`, date: t.due_date });
  // Ajustes manuales.
  for (const a of db.all('SELECT * FROM cash13_adjust')) {
    const ws = `${String(a.week).slice(0, 4)}-${String(a.week).slice(4, 6)}-${String(a.week).slice(6, 8)}`;
    add(a.line, wk(ws), a.amount, { ref: a.note || 'Ajuste manual', date: ws, manual: true });
  }
  const unrestricted = cashPosition(db).filter((b) => !b.restricted && ['banco', 'caja', 'procesador'].includes(b.kind));
  const opening = unrestricted.reduce((a, b) => a + b.balance, 0);
  const min = db.setting('liquidity_min', 0);
  let run = opening;
  const summary = weeks.map((w, i) => {
    const inflow = Object.values(lines).reduce((a, l) => a + Math.max(l.values[i], 0), 0);
    const outflow = Object.values(lines).reduce((a, l) => a + Math.min(l.values[i], 0), 0);
    const open = run;
    run += inflow + outflow;
    return { ...w, opening: open, inflow, outflow, closing: run, min, gap: Math.max(min - run, 0) };
  });
  return { weeks: summary, lines, opening, min, wcAvailable: (db.setting('wc', {}).limit || 0) + balance(db, '2030') };
}

// ── Punto de equilibrio y sensibilidad (libro 03 + Investment Case) ──────
export function breakEven(db, q = {}) {
  const model = db.setting('model', {});
  const base = model.base;
  const M = 100_000_000;
  const netPerPass = q.netPerPass != null ? Number(q.netPerPass) : (base.net_tickets * M) / base.passes;
  const variable = q.variable != null ? Number(q.variable) : (model.variable_per_pass || 650) * 100;
  const sponsorship = q.sponsorship != null ? Number(q.sponsorship) : base.sponsorship * M;
  const other = q.other != null ? Number(q.other) : base.other * M;
  const fixed = q.fixed != null ? Number(q.fixed) : base.opex * M - variable * base.passes;
  const ebitda = (passes, realization = 1) => Math.round(passes * netPerPass * realization + sponsorship + other - fixed - variable * passes);
  const be = (realization = 1) => Math.ceil((fixed - sponsorship - other) / (netPerPass * realization - variable));
  const passes = [30000, 35000, 40000, 42500, 45000, 50000, 55000, 60000, 65000, 70000, 75000, 80000];
  const realizations = [0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1];
  const grid = realizations.map((r) => ({ realization: r, values: passes.map((p) => ebitda(p, r)), breakeven: be(r) }));
  // Mezcla de precios: modelo vs real.
  const tickets = db.all("SELECT * FROM products WHERE category = 'boleto' ORDER BY plan_price");
  const mix = tickets.map((t) => {
    const r = db.get("SELECT COALESCE(SUM(qty),0) q, COALESCE(SUM(gross - refunded),0) g FROM sales WHERE product_id = ? AND status IN ('pagada','reembolso parcial')", t.id);
    return { sku: t.sku, name: t.name, plan_price: t.plan_price, plan_mix: t.plan_mix, capacity: t.capacity, sold: r.q, comps: compQty(db, t.id), avg_price: r.q ? Math.round(r.g / r.q) : null };
  });
  const sold = mix.reduce((a, m) => a + m.sold, 0);
  const grossPlanPerPass = tickets.reduce((a, t) => a + (t.plan_price || 0) * (t.plan_mix || 0), 0);
  const realGross = mix.reduce((a, m) => a + (m.avg_price || 0) * m.sold, 0);
  return {
    params: { netPerPass, variable, sponsorship, other, fixed },
    model: { breakevenStated: base.breakeven, breakevenCalc: be(1), passesBase: base.passes },
    grid,
    passes,
    mix,
    sold,
    grossPlanPerPass: Math.round(grossPlanPerPass),
    realGrossPerPass: sold ? Math.round(realGross / sold) : null,
    realization: sold && grossPlanPerPass ? realGross / sold / grossPlanPerPass : null,
  };
}

// ── Waterfall de inversionistas (Investment Case) ────────────────────────
export function waterfall(db, q = {}) {
  const w = { ...db.setting('waterfall', {}), ...Object.fromEntries(Object.entries(q).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, Number(v)])) };
  const model = db.setting('model', {});
  const M = 100_000_000;
  const calc = (ebitda, financing) => {
    const dist = Math.max(ebitda - financing - (w.reserve || 0), 0);
    const back = Math.min(dist, w.preferred);
    const pref = Math.min(Math.max(dist - back, 0), Math.round(w.preferred * w.pref_rate));
    const resid = Math.max(dist - back - pref, 0);
    const inv = Math.round(resid * w.investor_split);
    const total = back + pref + inv;
    const moic = w.preferred ? total / w.preferred : 0;
    return { ebitda, financing, distributable: dist, returnCapital: back, prefReturn: pref, residual: resid, investorResidual: inv, mandalay: resid - inv, investorTotal: total, moic, irr: moic > 0 ? Math.pow(moic, 12 / (w.hold_months || 15)) - 1 : -1 };
  };
  const bva = budgetVsActual(db);
  return {
    terms: w,
    scenarios: [
      { name: 'Conservador (modelo)', ...calc(model.conservative.ebitda * M, 15.8 * M) },
      { name: 'Base (modelo)', ...calc(model.base.ebitda * M, 12.4 * M) },
      { name: 'Upside (modelo)', ...calc(model.upside.ebitda * M, 6.3 * M) },
      { name: 'Pronóstico actual (FAC)', ...calc(bva.ebitda.fac, bva.financing.fac || w.financing_cost), forecast: true },
    ],
    distributionPolicy: [
      'Pagar impuestos y obligaciones legales exigibles',
      'Liquidar la línea de capital de trabajo (capital, comisiones e intereses)',
      'Retener la reserva post-evento aprobada por el Consejo',
      'Devolver el capital preferente',
      'Pagar el retorno preferente simple',
      `Repartir el remanente ${Math.round(w.investor_split * 100)}% inversionista / ${Math.round((1 - w.investor_split) * 100)}% Mandalay`,
      'Ajuste final después de la auditoría / AUP',
    ],
  };
}

// ── Antigüedad de saldos ─────────────────────────────────────────────────
const bucket = (due, at) => {
  if (!due) return 'Sin vencimiento';
  const days = Math.floor((Date.parse(at) - Date.parse(due)) / 86400000);
  if (days <= 0) return 'Corriente';
  if (days <= 30) return '1–30';
  if (days <= 60) return '31–60';
  if (days <= 90) return '61–90';
  return '> 90';
};
export const BUCKETS = ['Corriente', '1–30', '31–60', '61–90', '> 90', 'Sin vencimiento'];
export function aging(db, kind, at = today()) {
  const rows = [];
  if (kind === 'cxp') {
    for (const inv of db.all("SELECT i.*, v.name party FROM vendor_invoices i JOIN vendors v ON v.id = i.vendor_id WHERE i.journal_id IS NOT NULL AND i.status NOT IN ('pagada','cancelada')")) {
      const b = invoiceBalance(db, inv);
      if (b.balance > 0) rows.push({ party: inv.party, doc: inv.folio || `FAC-${inv.id}`, id: inv.id, date: inv.date, due: inv.due_date, currency: inv.currency, amount: b.balance, mxn: toMxn(b.balance, inv.fx_rate || 1), bucket: bucket(inv.due_date, at) });
    }
  } else {
    const ivaRate = db.setting('tax', {}).iva ?? 0.16;
    for (const s of db.all('SELECT i.*, sp.name party FROM sponsor_installments i JOIN sponsors sp ON sp.id = i.sponsor_id WHERE i.invoice_journal IS NOT NULL')) {
      const total = s.amount + Math.round(s.amount * ivaRate);
      if (total - s.collected > 0) rows.push({ party: s.party, doc: s.invoice_folio || `Exh. ${s.n}`, id: s.id, date: s.invoiced_at, due: s.due_date, currency: 'MXN', amount: total - s.collected, mxn: total - s.collected, bucket: bucket(s.due_date, at) });
    }
  }
  const totals = Object.fromEntries(BUCKETS.map((b) => [b, rows.filter((r) => r.bucket === b).reduce((a, r) => a + r.mxn, 0)]));
  return { at, rows, totals, total: rows.reduce((a, r) => a + r.mxn, 0) };
}

// ── Boletaje e ingresos por categoría ────────────────────────────────────
export function productSummary(db, categories) {
  const ph = categories.map(() => '?').join(',');
  return db.all(`SELECT * FROM products WHERE category IN (${ph}) ORDER BY category, sku`, ...categories).map((p) => {
    const s = db.get(
      `SELECT COALESCE(SUM(CASE WHEN status IN ('pagada','reembolso parcial') THEN qty END),0) qty, COALESCE(SUM(gross),0) gross, COALESCE(SUM(refunded),0) refunded,
        COALESCE(SUM(net - refunded_net),0) net, COALESCE(SUM(fee),0) fee, COALESCE(SUM(cogs),0) cogs, COUNT(*) n FROM sales WHERE product_id = ?`,
      p.id,
    );
    const comps = compQty(db, p.id);
    const inv = p.track_inventory ? { stock: stock(db, p.id), avg_cost: avgCost(db, p.id) } : {};
    return { ...p, sold: s.qty, gross: s.gross - s.refunded, refunded: s.refunded, net: s.net, fee: s.fee, cogs: s.cogs, margin: s.net - s.cogs - (p.category === 'boleto' ? 0 : 0), comps, available: p.capacity ? p.capacity - s.qty - comps : null, orders: s.n, ...inv };
  });
}

export function salesCurve(db, { category = 'boleto' } = {}) {
  const rows = db.all(
    `SELECT s.date d, SUM(CASE WHEN s.status IN ('pagada','reembolso parcial') THEN s.qty ELSE 0 END) q, SUM(s.gross - s.refunded) g FROM sales s JOIN products p ON p.id = s.product_id
     WHERE p.category = ? GROUP BY s.date ORDER BY s.date`,
    category,
  );
  let q = 0;
  let g = 0;
  return rows.map((r) => ({ date: r.d, qty: r.q, gross: r.g, cumQty: (q += r.q), cumGross: (g += r.g) }));
}

export function salesDaily(db, { from = '0000-01-01', to = '9999-12-31' } = {}) {
  return db.all(
    `SELECT s.date, s.channel, s.payment_method, p.category, COUNT(*) orders, SUM(s.qty) qty, SUM(s.gross - s.refunded) gross, SUM(s.iva) iva, SUM(s.fee + s.fee_iva) fees
     FROM sales s JOIN products p ON p.id = s.product_id WHERE s.date BETWEEN ? AND ? GROUP BY s.date, s.channel, s.payment_method, p.category ORDER BY s.date DESC`,
    from,
    to,
  );
}

export function cashlessSummary(db) {
  const by = Object.fromEntries(db.all('SELECT type, SUM(amount) amt, COUNT(*) n FROM cashless_tx GROUP BY type').map((r) => [r.type, r]));
  const ownSpend = db.val("SELECT COALESCE(SUM(gross),0) FROM sales WHERE payment_method = 'cashless'") || 0;
  return {
    topups: by.recarga?.amt || 0,
    operatorSpend: by['consumo operador']?.amt || 0,
    ownSpend,
    refunds: by.reembolso?.amt || 0,
    breakage: by['no reclamado']?.amt || 0,
    fees: by.comision?.amt || 0,
    settled: by.liquidacion?.amt || 0,
    liability: -balance(db, '2150'),
    owedOperators: -balance(db, '2160'),
    providerBalance: balance(db, '1026'),
  };
}

// ── Liquidación post-evento (libro 03, secc. 35) ─────────────────────────
export function settlement(db) {
  const g = (sql, ...p) => db.val(sql, ...p) || 0;
  const fx = fxFor(db, 'USD', today());
  const salesGross = g('SELECT SUM(gross) FROM sales');
  const refunded = g('SELECT SUM(refunded) FROM sales');
  const ivaRate = db.setting('tax', {}).iva ?? 0.16;
  const spInvoiced = db.all('SELECT amount FROM sponsor_installments WHERE invoice_journal IS NOT NULL').reduce((a, r) => a + r.amount + Math.round(r.amount * ivaRate), 0);
  const spCollected = g('SELECT SUM(collected) FROM sponsor_installments');
  const opShare = g('SELECT SUM(share + share_iva) FROM operator_settlements');
  let artistsContract = 0;
  let artistsPaid = 0;
  for (const a of db.all("SELECT * FROM artists WHERE status IN ('contratado','deal memo')")) {
    const paidMxn = g("SELECT SUM(l.debit) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = '1201' AND l.party_type = 'artist' AND l.party_id = ? AND j.source_type = 'payment'", a.id);
    const paidUsd = g("SELECT SUM(ap.amount_usd) FROM artist_payments ap WHERE ap.artist_id = ? AND ap.status = 'pagado'", a.id);
    const gross = a.gross_up && a.withholding_pct ? 1 / (1 - a.withholding_pct) : 1;
    const remaining = Math.max((a.contract_fee_usd || a.fee_usd) + (a.bonus_usd || 0) - paidUsd, 0);
    artistsPaid += paidMxn;
    artistsContract += paidMxn + Math.round(toMxn(remaining, fx) * gross);
  }
  const vendorsInvoiced = g("SELECT SUM(l.credit) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = '2000' AND j.source_type = 'vendor_invoice'");
  const vendorsPaid = g("SELECT SUM(l.debit) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = '2000' AND j.source_type = 'payment'");
  const taxes = -['2021', '2022', '2023', '2024', '2025', '2026', '2027', '2028'].reduce((a, c) => a + balance(db, c), 0);
  const wc = -balance(db, '2030') - balance(db, '2040');
  const claims = -balance(db, '2180');
  const rows = [
    { item: 'Boletaje / liquidación del procesador', accrued: salesGross - refunded, cash: salesGross - refunded - balance(db, '1025') - balance(db, '1101'), outstanding: balance(db, '1025') + balance(db, '1101'), owner: 'Commercial Finance' },
    { item: 'Reembolsos y contracargos', accrued: refunded, cash: refunded, outstanding: -balance(db, '2170'), owner: 'Commercial Finance' },
    { item: 'Patrocinios', accrued: spInvoiced, cash: spCollected, outstanding: spInvoiced - spCollected, owner: 'Commercial' },
    { item: 'Participación de A&B', accrued: opShare, cash: opShare - balance(db, '1120'), outstanding: balance(db, '1120'), owner: 'F&B Finance' },
    { item: 'Saldos cashless de asistentes', accrued: -balance(db, '2150'), cash: 0, outstanding: -balance(db, '2150'), owner: 'Tesorería', liability: true },
    { item: 'Por pagar a operadores', accrued: -balance(db, '2160'), cash: 0, outstanding: -balance(db, '2160'), owner: 'F&B Finance', liability: true },
    { item: 'Artistas', accrued: artistsContract, cash: artistsPaid, outstanding: Math.max(artistsContract - artistsPaid, 0), owner: 'Talent Finance', liability: true },
    { item: 'Proveedores de producción', accrued: vendorsInvoiced, cash: vendorsPaid, outstanding: -balance(db, '2000'), owner: 'CxP / Compras', liability: true },
    { item: 'Impuestos y retenciones', accrued: taxes, cash: 0, outstanding: taxes, owner: 'Fiscal', liability: true },
    { item: 'Línea de capital de trabajo / intereses', accrued: wc, cash: 0, outstanding: wc, owner: 'Tesorería', liability: true },
    { item: 'Reclamaciones / deducibles', accrued: claims, cash: 0, outstanding: claims, owner: 'Legal / Riesgo', liability: true },
  ];
  const cash = cashPosition(db).reduce((a, b) => a + b.balance, 0);
  const liabilities = rows.filter((r) => r.liability).reduce((a, r) => a + r.outstanding, 0);
  const receivables = rows.filter((r) => !r.liability && r.item !== 'Reembolsos y contracargos').reduce((a, r) => a + r.outstanding, 0);
  const reserve = db.setting('waterfall', {}).reserve || 0;
  return { rows, cash, receivables, liabilities, reserve, distributable: Math.max(cash + receivables - liabilities - reserve, 0), audit: db.all("SELECT * FROM checklist WHERE list = 'auditoria' ORDER BY sort") };
}

// ── Exposición cambiaria ─────────────────────────────────────────────────
export function fxExposure(db) {
  const fx = fxFor(db, 'USD', today());
  const artists = db.all('SELECT * FROM artists');
  const paidUsd = (id) =>
    db.val("SELECT COALESCE(SUM(CASE WHEN l.debit > 0 THEN l.amount_fc ELSE -l.amount_fc END),0) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.party_type = 'artist' AND l.party_id = ? AND l.account = '1201' AND l.currency = 'USD' AND j.status != 'borrador'", id) || 0;
  const firm = artists.filter((a) => ['contratado', 'deal memo'].includes(a.status)).reduce((s, a) => s + Math.max((a.contract_fee_usd || a.fee_usd) + (a.bonus_usd || 0) - paidUsd(a.id), 0), 0);
  const planning = artists.filter((a) => !['contratado', 'deal memo', 'cancelado'].includes(a.status)).reduce((s, a) => s + a.fee_usd, 0);
  const usdPayables = db.val("SELECT COALESCE(SUM(CASE WHEN l.credit > 0 THEN l.amount_fc ELSE -l.amount_fc END),0) FROM journal_lines l JOIN journal j ON j.id = l.journal_id WHERE l.account = '2000' AND l.currency = 'USD' AND j.status != 'borrador'") || 0;
  const usdCash = cashPosition(db).filter((b) => b.currency === 'USD').reduce((a, b) => a + b.balance_fc, 0);
  return { rate: fx, firm, planning, usdPayables, usdCash, netFirm: firm + usdPayables - usdCash, mxnAtRisk: toMxn(firm + usdPayables - usdCash, fx) };
}

// ── Panel ejecutivo ──────────────────────────────────────────────────────
export function dashboard(db) {
  const bva = budgetVsActual(db);
  const cash = cashPosition(db);
  const c13 = cash13(db);
  const be = breakEven(db);
  const sponsors = db.all('SELECT * FROM sponsors');
  const signedCash = sponsors.filter((s) => ['firmado', 'cobrado'].includes(s.status)).reduce((a, s) => a + s.cash_value, 0);
  const collected = db.val('SELECT COALESCE(SUM(collected),0) FROM sponsor_installments') || 0;
  const pipeline = sponsors.filter((s) => !['perdido'].includes(s.status)).reduce((a, s) => a + s.cash_value, 0);
  const pendingApprovals = db.all("SELECT * FROM payments WHERE status IN ('solicitado','aprobado') ORDER BY id DESC").map((p) => ({ ...p, mxn: paymentMxn(db, p), band: doaBand(db, paymentMxn(db, p)), rule: DOA_RULES[doaBand(db, paymentMxn(db, p))].text }));
  const posPending = db.val("SELECT COUNT(*) FROM pos WHERE status = 'por aprobar'");
  const permits = db.get("SELECT COUNT(*) n, SUM(CASE WHEN status = 'aprobado' THEN 1 ELSE 0 END) ok, SUM(CASE WHEN criticality = 'Crítico' THEN 1 ELSE 0 END) crit FROM permits WHERE status != 'no aplica'");
  const iva = ivaFor(db, today().slice(0, 7));
  const fx = fxExposure(db);
  const unrestricted = cash.filter((b) => !b.restricted).reduce((a, b) => a + b.balance, 0);
  const minLiq = db.setting('liquidity_min', 0);
  const alerts = [];
  for (const a of bva.alerts) alerts.push({ level: 'critical', text: `${a.line}: pronóstico ${(a.pct * 100).toFixed(1)}% sobre presupuesto. El Master Plan pide aprobación del Consejo arriba de 5%.` });
  if (bva.contingency.pct > 0.5) alerts.push({ level: 'critical', text: `Contingencia usada ${(bva.contingency.pct * 100).toFixed(0)}% (> 50% requiere Consejo).` });
  const gap = c13.weeks.find((w) => w.closing < w.min);
  if (gap) alerts.push({ level: 'serious', text: `Flujo 13 semanas: la caja libre baja de la liquidez mínima la semana del ${gap.start}.` });
  if (signedCash < 75 * 100_000_000) alerts.push({ level: 'warning', text: `Patrocinio en efectivo firmado ${(signedCash / 100_000_000).toFixed(1)} M de 75 M que exige Gate C.` });
  const noTax = db.val("SELECT COUNT(*) FROM artists WHERE status IN ('contratado','deal memo') AND withholding_pct IS NULL");
  if (noTax) alerts.push({ level: 'serious', text: `${noTax} artista(s) contratado(s) sin retención confirmada por el asesor fiscal: no se pueden pagar.` });
  const unverified = db.val("SELECT COUNT(DISTINCT v.id) FROM vendors v JOIN vendor_invoices i ON i.vendor_id = v.id WHERE v.bank_verified = 0 AND i.status NOT IN ('pagada','cancelada')");
  if (unverified) alerts.push({ level: 'warning', text: `${unverified} proveedor(es) con facturas abiertas sin datos bancarios verificados.` });
  const tickets = be.mix.reduce((a, m) => a + m.sold, 0);
  const unrecorded = db.val("SELECT COUNT(*) FROM bank_tx WHERE status = 'pendiente'");
  if (unrecorded) alerts.push({ level: 'warning', text: `${unrecorded} movimiento(s) bancario(s) sin conciliar.` });
  return {
    scenario: bva.scenario,
    bva: { revenue: bva.revenue, opex: bva.opex, ebitda: bva.ebitda, contingency: bva.contingency, lines: bva.lines },
    cash: { total: cash.reduce((a, b) => a + b.balance, 0), unrestricted, min: minLiq, accounts: cash },
    cash13: c13.weeks,
    tickets: { sold: tickets, breakeven: be.model.breakevenCalc, breakevenStated: be.model.breakevenStated, base: be.model.passesBase, mix: be.mix },
    curve: salesCurve(db),
    sponsors: { signedCash, collected, pipeline, gateC: 75 * 100_000_000 },
    approvals: { payments: pendingApprovals, pos: posPending },
    permits,
    iva,
    fx,
    alerts,
    gates: db.setting('gates', []),
    event: db.setting('event', {}),
    model: db.setting('model', {}),
  };
}
