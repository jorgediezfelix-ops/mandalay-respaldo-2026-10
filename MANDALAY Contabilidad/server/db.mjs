// Base de datos: SQLite integrado en Node (node:sqlite), un solo archivo en data/.
// Todo el dinero se guarda en CENTAVOS (enteros) para que las sumas nunca pierdan precisión.
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- ── Usuarios, sesiones y bitácora ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
  role TEXT NOT NULL, pass TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, last_login TEXT, failed INTEGER NOT NULL DEFAULT 0, locked_until TEXT);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, expires_at TEXT NOT NULL, ip TEXT);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY, ts TEXT NOT NULL, user_id INTEGER, username TEXT, action TEXT NOT NULL,
  entity TEXT, entity_id TEXT, summary TEXT, detail TEXT, prev_hash TEXT, hash TEXT NOT NULL);

-- ── Contabilidad general ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS accounts (
  code TEXT PRIMARY KEY, name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('activo','pasivo','capital','ingreso','gasto')),
  nature TEXT NOT NULL CHECK (nature IN ('D','A')), parent TEXT, postable INTEGER NOT NULL DEFAULT 1,
  sat_code TEXT, cc_required INTEGER NOT NULL DEFAULT 0, tax_map TEXT, notes TEXT, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS cost_centers (code TEXT PRIMARY KEY, name TEXT NOT NULL, owner TEXT, notes TEXT, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS cost_codes (
  code TEXT PRIMARY KEY, department TEXT, category TEXT, description TEXT NOT NULL, owner TEXT,
  account TEXT REFERENCES accounts(code), cost_center TEXT REFERENCES cost_centers(code), active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS periods (id TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'abierto', closed_by TEXT, closed_at TEXT);
CREATE TABLE IF NOT EXISTS fx_rates (date TEXT NOT NULL, currency TEXT NOT NULL, rate REAL NOT NULL, source TEXT, PRIMARY KEY (date, currency));

CREATE TABLE IF NOT EXISTS journal (
  id INTEGER PRIMARY KEY, folio TEXT NOT NULL UNIQUE, type TEXT NOT NULL CHECK (type IN ('I','E','D')),
  date TEXT NOT NULL, period TEXT NOT NULL, concept TEXT NOT NULL, source_type TEXT, source_id INTEGER,
  status TEXT NOT NULL DEFAULT 'contabilizada', reversal_of INTEGER, reversed_by INTEGER,
  created_by TEXT, created_at TEXT NOT NULL, total INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS ix_journal_date ON journal(date);
CREATE INDEX IF NOT EXISTS ix_journal_source ON journal(source_type, source_id);
CREATE TABLE IF NOT EXISTS journal_lines (
  id INTEGER PRIMARY KEY, journal_id INTEGER NOT NULL REFERENCES journal(id), line_no INTEGER NOT NULL,
  account TEXT NOT NULL REFERENCES accounts(code), cost_center TEXT, cost_code TEXT,
  debit INTEGER NOT NULL DEFAULT 0, credit INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'MXN', fx_rate REAL NOT NULL DEFAULT 1, amount_fc INTEGER,
  description TEXT, party_type TEXT, party_id INTEGER, cfdi_uuid TEXT);
CREATE INDEX IF NOT EXISTS ix_jl_account ON journal_lines(account);
CREATE INDEX IF NOT EXISTS ix_jl_journal ON journal_lines(journal_id);
CREATE INDEX IF NOT EXISTS ix_jl_code ON journal_lines(cost_code);

-- ── Presupuesto ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS budget_lines (
  id INTEGER PRIMARY KEY, scenario TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('ingreso','costo')),
  name TEXT NOT NULL, accounts TEXT, cost_codes TEXT, cost_center TEXT, amount INTEGER NOT NULL DEFAULT 0,
  section TEXT NOT NULL DEFAULT 'operativo', owner TEXT, sort INTEGER NOT NULL DEFAULT 0, notes TEXT);
CREATE TABLE IF NOT EXISTS budget_etc (line_name TEXT PRIMARY KEY, etc INTEGER, note TEXT, updated_by TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS budget_transfers (
  id INTEGER PRIMARY KEY, date TEXT NOT NULL, from_line TEXT NOT NULL, to_line TEXT NOT NULL, amount INTEGER NOT NULL,
  reason TEXT, status TEXT NOT NULL DEFAULT 'solicitada', requested_by TEXT, approved_by TEXT, approved_at TEXT, board_ref TEXT);
CREATE TABLE IF NOT EXISTS cashflow_plan (scenario TEXT NOT NULL, line TEXT NOT NULL, month INTEGER NOT NULL, amount INTEGER NOT NULL, PRIMARY KEY (scenario, line, month));
CREATE TABLE IF NOT EXISTS cash13_adjust (week INTEGER NOT NULL, line TEXT NOT NULL, amount INTEGER NOT NULL, note TEXT, PRIMARY KEY (week, line));

-- ── Terceros ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS vendors (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE, name TEXT NOT NULL, legal_name TEXT, rfc TEXT,
  residence TEXT NOT NULL DEFAULT 'MX', country TEXT, foreign_tax_id TEXT, person_type TEXT DEFAULT 'moral',
  category TEXT, default_code TEXT, currency TEXT NOT NULL DEFAULT 'MXN', email TEXT, phone TEXT,
  bank TEXT, account_no TEXT, clabe TEXT, swift TEXT, bank_verified INTEGER NOT NULL DEFAULT 0,
  bank_verified_by TEXT, bank_verified_at TEXT, kyb TEXT DEFAULT 'pendiente', insurance TEXT DEFAULT 'pendiente',
  ret_isr REAL, ret_iva REAL, notes TEXT, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS sponsors (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE, name TEXT NOT NULL, category TEXT, rfc TEXT,
  cash_value INTEGER NOT NULL DEFAULT 0, inkind_value INTEGER NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'MXN',
  status TEXT NOT NULL DEFAULT 'pipeline', signed_date TEXT, contract_ref TEXT, rights TEXT, contact TEXT, notes TEXT);
CREATE TABLE IF NOT EXISTS sponsor_installments (
  id INTEGER PRIMARY KEY, sponsor_id INTEGER NOT NULL REFERENCES sponsors(id), n INTEGER NOT NULL, pct REAL,
  amount INTEGER NOT NULL DEFAULT 0, due_date TEXT, invoice_folio TEXT, cfdi_uuid TEXT, invoiced_at TEXT,
  invoice_journal INTEGER, collected INTEGER NOT NULL DEFAULT 0, collected_date TEXT, bank_account INTEGER,
  collect_journal INTEGER, status TEXT NOT NULL DEFAULT 'programada');
CREATE TABLE IF NOT EXISTS sponsor_inkind (
  id INTEGER PRIMARY KEY, sponsor_id INTEGER NOT NULL REFERENCES sponsors(id), date TEXT NOT NULL, description TEXT,
  value INTEGER NOT NULL, cost_code TEXT, journal_id INTEGER);

-- ── Artistas ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS artists (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE, name TEXT NOT NULL, day TEXT, world TEXT, tier TEXT, agency TEXT,
  fee_usd INTEGER NOT NULL DEFAULT 0, fx_plan REAL, contract_fee_usd INTEGER, backend TEXT, bonus_usd INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'planeacion', tax_residence TEXT, residency_cert INTEGER DEFAULT 0, treaty_review TEXT DEFAULT 'requerida',
  withholding_pct REAL, gross_up INTEGER DEFAULT 0, travel_budget INTEGER DEFAULT 0, vendor_id INTEGER,
  settled INTEGER NOT NULL DEFAULT 0, settle_journal INTEGER, checklist TEXT, notes TEXT);
CREATE TABLE IF NOT EXISTS artist_payments (
  id INTEGER PRIMARY KEY, artist_id INTEGER NOT NULL REFERENCES artists(id), kind TEXT NOT NULL, pct REAL,
  amount_usd INTEGER NOT NULL DEFAULT 0, due_date TEXT, payment_id INTEGER, status TEXT NOT NULL DEFAULT 'programado', notes TEXT);

-- ── Compras y cuentas por pagar ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS packages (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, budget INTEGER, cost_code TEXT,
  deposit_pct REAL, deposit_when TEXT, progress_pct REAL, progress_when TEXT, final_pct REAL, final_when TEXT,
  window TEXT, focus TEXT, po_id INTEGER, status TEXT NOT NULL DEFAULT 'por licitar');
CREATE TABLE IF NOT EXISTS pos (
  id INTEGER PRIMARY KEY, folio TEXT UNIQUE, date TEXT NOT NULL, vendor_id INTEGER REFERENCES vendors(id),
  description TEXT NOT NULL, cost_code TEXT, cost_center TEXT, currency TEXT NOT NULL DEFAULT 'MXN', fx_rate REAL DEFAULT 1,
  subtotal INTEGER NOT NULL DEFAULT 0, iva INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0,
  quotes INTEGER DEFAULT 0, sourcing TEXT, contract_ref TEXT, status TEXT NOT NULL DEFAULT 'borrador',
  requested_by TEXT, approvals TEXT, board_ref TEXT, notes TEXT);
CREATE TABLE IF NOT EXISTS po_milestones (
  id INTEGER PRIMARY KEY, po_id INTEGER NOT NULL REFERENCES pos(id), name TEXT NOT NULL, pct REAL, amount INTEGER NOT NULL DEFAULT 0,
  due_date TEXT, received INTEGER NOT NULL DEFAULT 0, received_at TEXT, received_by TEXT);
CREATE TABLE IF NOT EXISTS vendor_invoices (
  id INTEGER PRIMARY KEY, vendor_id INTEGER REFERENCES vendors(id), po_id INTEGER REFERENCES pos(id), folio TEXT, cfdi_uuid TEXT,
  date TEXT NOT NULL, due_date TEXT, currency TEXT NOT NULL DEFAULT 'MXN', fx_rate REAL NOT NULL DEFAULT 1,
  subtotal INTEGER NOT NULL DEFAULT 0, iva INTEGER NOT NULL DEFAULT 0, ret_isr INTEGER NOT NULL DEFAULT 0, ret_iva INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0, cost_code TEXT, cost_center TEXT, account TEXT, is_advance INTEGER NOT NULL DEFAULT 0,
  advance_applied INTEGER NOT NULL DEFAULT 0, product_id INTEGER, qty INTEGER, description TEXT, status TEXT NOT NULL DEFAULT 'capturada', journal_id INTEGER, notes TEXT);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY, folio TEXT UNIQUE, payee_type TEXT NOT NULL, payee_id INTEGER, invoice_id INTEGER, artist_payment_id INTEGER,
  permit_id INTEGER, description TEXT, bank_account INTEGER, date TEXT, currency TEXT NOT NULL DEFAULT 'MXN', fx_rate REAL NOT NULL DEFAULT 1,
  amount INTEGER NOT NULL, withholding INTEGER NOT NULL DEFAULT 0, account TEXT, cost_code TEXT, cost_center TEXT,
  status TEXT NOT NULL DEFAULT 'solicitado', requested_by TEXT, requested_at TEXT, approvals TEXT, released_by TEXT,
  released_at TEXT, reference TEXT, board_ref TEXT, journal_id INTEGER);

-- ── Ingresos y ventas ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY, sku TEXT UNIQUE, web_id TEXT, name TEXT NOT NULL, category TEXT NOT NULL,
  price INTEGER, plan_price INTEGER, iva_rate REAL NOT NULL DEFAULT 0.16, unit_cost INTEGER, track_inventory INTEGER NOT NULL DEFAULT 0,
  capacity INTEGER, plan_mix REAL, max_per_order INTEGER, revenue_account TEXT, deferred INTEGER NOT NULL DEFAULT 1, alcohol INTEGER NOT NULL DEFAULT 0,
  artist_id INTEGER, artist_share REAL, active INTEGER NOT NULL DEFAULT 1, notes TEXT);
CREATE TABLE IF NOT EXISTS ticket_phases (
  id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id), name TEXT NOT NULL, price INTEGER,
  allocation INTEGER, start_date TEXT, end_date TEXT, sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY, folio TEXT UNIQUE, date TEXT NOT NULL, channel TEXT NOT NULL, product_id INTEGER NOT NULL REFERENCES products(id),
  phase_id INTEGER, qty INTEGER NOT NULL, unit_price INTEGER NOT NULL, gross INTEGER NOT NULL, iva INTEGER NOT NULL, net INTEGER NOT NULL,
  fee INTEGER NOT NULL DEFAULT 0, fee_iva INTEGER NOT NULL DEFAULT 0, payment_method TEXT, settle_account TEXT,
  external_ref TEXT, customer TEXT, email TEXT, rfc TEXT, zone TEXT, event_day TEXT,
  status TEXT NOT NULL DEFAULT 'pagada', refunded INTEGER NOT NULL DEFAULT 0, refunded_net INTEGER NOT NULL DEFAULT 0,
  deferred_account TEXT, recognized_journal INTEGER, journal_id INTEGER, refund_journal INTEGER,
  cogs INTEGER NOT NULL DEFAULT 0, created_by TEXT, notes TEXT);
CREATE INDEX IF NOT EXISTS ix_sales_product ON sales(product_id);
CREATE INDEX IF NOT EXISTS ix_sales_date ON sales(date);
CREATE INDEX IF NOT EXISTS ix_sales_ext ON sales(external_ref);
CREATE TABLE IF NOT EXISTS comps (id INTEGER PRIMARY KEY, date TEXT NOT NULL, product_id INTEGER NOT NULL REFERENCES products(id), qty INTEGER NOT NULL, bucket TEXT, beneficiary TEXT, approved_by TEXT, notes TEXT);
CREATE TABLE IF NOT EXISTS inventory_moves (
  id INTEGER PRIMARY KEY, date TEXT NOT NULL, product_id INTEGER NOT NULL REFERENCES products(id), type TEXT NOT NULL,
  qty INTEGER NOT NULL, unit_cost INTEGER, location TEXT, ref TEXT, sale_id INTEGER, journal_id INTEGER, notes TEXT);
CREATE TABLE IF NOT EXISTS operators (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'ayb', rfc TEXT, share_pct REAL, min_guarantee INTEGER,
  vendor_id INTEGER, contract_ref TEXT, alcohol INTEGER NOT NULL DEFAULT 0, notes TEXT, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS operator_settlements (
  id INTEGER PRIMARY KEY, operator_id INTEGER NOT NULL REFERENCES operators(id), date TEXT NOT NULL, event_day TEXT,
  gross_sales INTEGER NOT NULL DEFAULT 0, cashless_sales INTEGER NOT NULL DEFAULT 0, share INTEGER NOT NULL DEFAULT 0,
  share_iva INTEGER NOT NULL DEFAULT 0, payout INTEGER NOT NULL DEFAULT 0, bank_account INTEGER, status TEXT NOT NULL DEFAULT 'borrador',
  journal_id INTEGER, notes TEXT);
CREATE TABLE IF NOT EXISTS cashless_tx (
  id INTEGER PRIMARY KEY, date TEXT NOT NULL, type TEXT NOT NULL, amount INTEGER NOT NULL, operator_id INTEGER, product_id INTEGER,
  method TEXT, ref TEXT, event_day TEXT, journal_id INTEGER, notes TEXT);

-- ── Permisos y seguros ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS permits (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE, name TEXT NOT NULL, authority TEXT, applicability TEXT, criticality TEXT, gate TEXT,
  target_submission TEXT, target_approval TEXT, status TEXT NOT NULL DEFAULT 'sin iniciar', folio TEXT, route TEXT, url TEXT,
  fee_basis TEXT, fee_quoted INTEGER, fee_paid INTEGER NOT NULL DEFAULT 0, paid_date TEXT, receipt TEXT, refundable TEXT,
  owner TEXT, due_date TEXT, payment_id INTEGER, notes TEXT);
CREATE TABLE IF NOT EXISTS insurance (
  id INTEGER PRIMARY KEY, coverage TEXT NOT NULL, carrier TEXT, broker TEXT, policy TEXT, limit_amount INTEGER, deductible INTEGER,
  premium INTEGER, start_date TEXT, end_date TEXT, status TEXT NOT NULL DEFAULT 'por cotizar', notes TEXT);

-- ── Tesorería y financiamiento ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS bank_accounts (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE, name TEXT NOT NULL, purpose TEXT, currency TEXT NOT NULL DEFAULT 'MXN',
  bank TEXT, account_no TEXT, clabe TEXT, account TEXT NOT NULL REFERENCES accounts(code), kind TEXT NOT NULL DEFAULT 'banco',
  restricted INTEGER NOT NULL DEFAULT 0, min_balance INTEGER, signatories TEXT, control TEXT, status TEXT NOT NULL DEFAULT 'no abierta');
CREATE TABLE IF NOT EXISTS bank_tx (
  id INTEGER PRIMARY KEY, bank_account INTEGER NOT NULL REFERENCES bank_accounts(id), date TEXT NOT NULL, description TEXT,
  reference TEXT, amount INTEGER NOT NULL, balance INTEGER, batch TEXT, line_id INTEGER, status TEXT NOT NULL DEFAULT 'pendiente');
CREATE TABLE IF NOT EXISTS equity_calls (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE, investor TEXT, commitment INTEGER, amount INTEGER NOT NULL, gate TEXT,
  notice_date TEXT, funding_date TEXT, cp_status TEXT DEFAULT 'pendiente', bank_verified INTEGER DEFAULT 0, bank_account INTEGER,
  status TEXT NOT NULL DEFAULT 'borrador', journal_id INTEGER);
CREATE TABLE IF NOT EXISTS wc_moves (
  id INTEGER PRIMARY KEY, date TEXT NOT NULL, type TEXT NOT NULL, amount INTEGER NOT NULL, bank_account INTEGER, note TEXT, journal_id INTEGER);
CREATE TABLE IF NOT EXISTS tax_filings (
  id INTEGER PRIMARY KEY, period TEXT NOT NULL, tax TEXT NOT NULL, amount INTEGER NOT NULL DEFAULT 0, due_date TEXT, filed_date TEXT,
  receipt TEXT, payment_id INTEGER, status TEXT NOT NULL DEFAULT 'pendiente', notes TEXT);
CREATE TABLE IF NOT EXISTS cfdi (
  id INTEGER PRIMARY KEY, direction TEXT NOT NULL, uuid TEXT UNIQUE, serie TEXT, folio TEXT, date TEXT, rfc_emisor TEXT, rfc_receptor TEXT,
  name TEXT, use TEXT, method TEXT, subtotal INTEGER, iva INTEGER, ret_isr INTEGER, ret_iva INTEGER, total INTEGER,
  status TEXT NOT NULL DEFAULT 'vigente', linked_type TEXT, linked_id INTEGER, notes TEXT);
CREATE TABLE IF NOT EXISTS checklist (id INTEGER PRIMARY KEY, list TEXT NOT NULL, item TEXT NOT NULL, procedure TEXT, owner TEXT, status TEXT NOT NULL DEFAULT 'sin iniciar', output TEXT, sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
`;

export class Db {
  constructor(file) {
    this.file = file;
    this.raw = new DatabaseSync(file);
    this.raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000;');
    this.raw.exec(SCHEMA);
    this.cache = new Map();
    this.depth = 0;
  }
  stmt(sql) {
    let s = this.cache.get(sql);
    if (!s) this.cache.set(sql, (s = this.raw.prepare(sql)));
    return s;
  }
  all(sql, ...p) {
    return this.stmt(sql).all(...p);
  }
  get(sql, ...p) {
    return this.stmt(sql).get(...p);
  }
  run(sql, ...p) {
    return this.stmt(sql).run(...p);
  }
  val(sql, ...p) {
    const r = this.get(sql, ...p);
    return r ? Object.values(r)[0] : undefined;
  }
  // Transacción anidable (SAVEPOINT): si algo falla, nada de lo escrito dentro queda a medias.
  tx(fn) {
    const sp = `sp${this.depth++}`;
    this.raw.exec(`SAVEPOINT ${sp}`);
    try {
      const out = fn();
      this.raw.exec(`RELEASE ${sp}`);
      return out;
    } catch (err) {
      this.raw.exec(`ROLLBACK TO ${sp}`);
      this.raw.exec(`RELEASE ${sp}`);
      throw err;
    } finally {
      this.depth--;
    }
  }
  insert(table, row) {
    const keys = Object.keys(row);
    const r = this.run(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, ...keys.map((k) => norm(row[k])));
    return Number(r.lastInsertRowid);
  }
  update(table, key, id, row) {
    const keys = Object.keys(row);
    if (!keys.length) return;
    this.run(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE ${key} = ?`, ...keys.map((k) => norm(row[k])), id);
  }
  setting(key, fallback = null) {
    const r = this.get('SELECT value FROM settings WHERE key = ?', key);
    return r ? JSON.parse(r.value) : fallback;
  }
  setSetting(key, value) {
    this.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
  }
  // Folios consecutivos sin huecos dentro de la misma transacción.
  next(name) {
    this.run('INSERT INTO counters (name, value) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1', name);
    return this.val('SELECT value FROM counters WHERE name = ?', name);
  }
  backup(target) {
    this.raw.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  }
  close() {
    this.raw.close();
  }
}

const norm = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
