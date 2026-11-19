// MANDALAY · Contabilidad — servidor local. `npm start` → http://localhost:5180
// Sin dependencias: Node ≥ 22.13 (node:sqlite). Escucha solo en 127.0.0.1 salvo que se indique HOST.
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { timingSafeEqual } from 'node:crypto';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { audit, verifyChain } from './audit.mjs';
import { ROLES, canWrite, changePassword, createUser, hashPassword, login, logout, requireAdmin, requireWrite, sessionUser, validatePassword } from './auth.mjs';
import { Db } from './db.mjs';
import { ENTITIES, coerce, meta } from './entities.mjs';
import { autoMatch, ignoreTx, importBank, importSales, ingestWebOrder, matchTx, postFromBank, SALES_TEMPLATE, syncCatalog } from './importers.mjs';
import { journalWithLines, post, postDraft, reverse } from './ledger.mjs';
import { AppError, bad, isDate, nowIso, today } from './money.mjs';
import * as ops from './ops.mjs';
import * as rep from './reports.mjs';
import { seed } from './seed.mjs';
import { xlsx } from './xlsx.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const APP = join(ROOT, 'app');
// Catálogo de precios del sitio web: SITE_DIR, o el sitio junto a esta carpeta (dentro de él o en el mismo Escritorio).
const SITE_CATALOG = [process.env.SITE_DIR, join(ROOT, '..'), join(ROOT, '../MANDALAY Riviera Maya web')]
  .filter(Boolean)
  .map((d) => join(d, 'content/catalog.mjs'))
  .find((f) => existsSync(f)) || join(ROOT, '../MANDALAY Riviera Maya web/content/catalog.mjs');
const DEMO = process.argv.includes('--demo') || process.env.MANDALAY_DEMO === '1';
const DATA = process.env.DATA_DIR || join(ROOT, 'data');
const FILE = join(DATA, DEMO ? 'demo.db' : 'mandalay.db');
const PORT = Number(process.env.PORT) || (DEMO ? 5181 : 5180);
const HOST = process.env.HOST || '127.0.0.1';
const INGEST_TOKEN = process.env.INGEST_TOKEN || '';

mkdirSync(join(DATA, 'respaldos'), { recursive: true });
const fresh = !existsSync(FILE);
const db = new Db(FILE);
if (seed(db)) console.log('Base de datos nueva: plan de cuentas, presupuesto y catálogos cargados desde los libros del proyecto.');
if (DEMO && fresh) {
  const { buildDemo } = await import('./demo.mjs');
  console.log('Generando datos de DEMOSTRACIÓN (ficticios)…');
  buildDemo(db);
}

// ── Respaldos automáticos (al iniciar y cada 6 horas; se conservan 30) ──
function backup(label = 'auto') {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13);
  const target = join(DATA, 'respaldos', `${DEMO ? 'demo' : 'mandalay'}-${stamp}-${label}.db`);
  if (existsSync(target)) unlinkSync(target);
  db.backup(target);
  const files = readdirSync(join(DATA, 'respaldos'))
    .filter((f) => f.startsWith(DEMO ? 'demo-' : 'mandalay-'))
    .sort();
  for (const f of files.slice(0, Math.max(files.length - 30, 0))) unlinkSync(join(DATA, 'respaldos', f));
  return target;
}
if (!fresh) backup('inicio');
setInterval(() => backup(), 6 * 3600 * 1000).unref();

// ── HTTP ─────────────────────────────────────────────────────────────────
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8' };
const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};
const send = (res, status, body, headers = {}) => {
  const isBuf = Buffer.isBuffer(body);
  res.writeHead(status, { ...SECURITY, 'Content-Type': isBuf ? 'application/octet-stream' : 'application/json; charset=utf-8', ...headers });
  res.end(isBuf ? body : typeof body === 'string' ? body : JSON.stringify(body));
};
const cookie = (req, name) => (req.headers.cookie || '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === name)?.[1];
async function readBody(req, limit = 12 * 1024 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new AppError(413, 'El archivo es demasiado grande.');
    chunks.push(c);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw bad('Cuerpo JSON no válido.');
  }
}
const allowedHost = (h) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(h || '') || (HOST !== '127.0.0.1' && (h || '').split(':')[0] === HOST) || process.env.ALLOWED_HOST === (h || '').split(':')[0];

// Router mínimo: [método, patrón, manejador(ctx), opciones]
const routes = [];
const r = (method, pattern, fn, opts = {}) => routes.push({ method, re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), fn, opts });

// ── Públicas ─────────────────────────────────────────────────────────────
r('GET', '/api/status', () => ({ setup: !db.val('SELECT COUNT(*) FROM users'), demo: DEMO, event: db.setting('event', {}).name, version: '1.0.0' }), { public: true });
r(
  'POST',
  '/api/setup',
  ({ body, ip }) => {
    if (db.val('SELECT COUNT(*) FROM users')) throw new AppError(409, 'El sistema ya tiene usuarios.');
    createUser(db, null, { ...body, role: 'admin' });
    const s = login(db, body, ip);
    return { cookie: s };
  },
  { public: true },
);
r('POST', '/api/login', ({ body, ip }) => ({ cookie: login(db, body, ip) }), { public: true });
r(
  'POST',
  '/api/demo-login',
  ({ body, ip }) => {
    if (!DEMO) throw new AppError(404, 'No disponible.');
    const u = db.get('SELECT * FROM users WHERE role = ? AND username LIKE ? LIMIT 1', body.role, 'demo.%');
    if (!u) throw bad('Rol de demostración no válido.');
    const token = (globalThis.crypto.randomUUID() + globalThis.crypto.randomUUID()).replace(/-/g, '');
    db.insert('sessions', { token, user_id: u.id, created_at: nowIso(), expires_at: new Date(Date.now() + 12 * 3600000).toISOString(), ip });
    audit(db, u, 'sesion.inicio', 'users', u.id, `demo ${ip}`);
    return { cookie: { token, maxAge: 12 * 3600 } };
  },
  { public: true },
);
r('POST', '/api/logout', ({ token, user }) => (logout(db, token, user), { cookie: { token: '', maxAge: 0 } }), { public: true });
// Órdenes pagadas del sitio web (ORDER_WEBHOOK_URL). Requiere INGEST_TOKEN en el entorno.
r(
  'POST',
  '/api/ingest/web-order',
  ({ req, body }) => {
    const given = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!INGEST_TOKEN || given.length !== INGEST_TOKEN.length || !timingSafeEqual(Buffer.from(given), Buffer.from(INGEST_TOKEN))) throw new AppError(401, 'No autorizado.');
    return ingestWebOrder(db, { id: null, username: 'sitio-web', role: 'comercial' }, body);
  },
  { public: true, external: true },
);

// ── Sesión y metadatos ───────────────────────────────────────────────────
r('GET', '/api/me', ({ user }) => user);
r('POST', '/api/me/password', ({ user, body }) => (changePassword(db, user, body), { ok: true, cookie: { token: '', maxAge: 0 } }));
r('GET', '/api/meta', ({ user }) => ({
  entities: meta(),
  roles: Object.fromEntries(Object.entries(ROLES).map(([k, v]) => [k, { name: v.name, write: v.write, approve: v.approve, release: !!v.release }])),
  can: Object.fromEntries(['contabilidad', 'fiscal', 'presupuesto', 'ventas', 'ingresos', 'compras', 'tesoreria', 'catalogos'].map((g) => [g, canWrite(user, g)])),
  doa: { bands: db.setting('doa', {}).bands, rules: ops.DOA_RULES },
  demo: DEMO,
  today: today(),
  settings: Object.fromEntries(['event', 'company', 'scenario', 'scenarios', 'tax', 'fees', 'liquidity_min', 'fx_plan', 'waterfall', 'wc', 'model', 'gates'].map((k) => [k, db.setting(k)])),
}));
r('GET', '/api/inbox', ({ user }) => {
  const approve = ROLES[user.role]?.approve || 0;
  const pay = approve ? db.val("SELECT COUNT(*) FROM payments WHERE status = 'solicitado' AND COALESCE(requested_by,'') != ?", user.username) : 0;
  const release = ROLES[user.role]?.release || user.role === 'admin' ? db.val("SELECT COUNT(*) FROM payments WHERE status = 'aprobado' AND COALESCE(requested_by,'') != ?", user.username) : 0;
  const pos = approve ? db.val("SELECT COUNT(*) FROM pos WHERE status = 'por aprobar' AND COALESCE(requested_by,'') != ?", user.username) : 0;
  const transfers = user.role === 'admin' ? db.val("SELECT COUNT(*) FROM budget_transfers WHERE status = 'solicitada'") : 0;
  return { payments: pay, release, pos, transfers, total: pay + release + pos + transfers };
});
r('GET', '/api/lookups', () => ({
  accounts: db.all('SELECT code, name, type, nature, postable, cc_required, active FROM accounts ORDER BY code'),
  cost_centers: db.all('SELECT code, name FROM cost_centers WHERE active = 1 ORDER BY code'),
  cost_codes: db.all('SELECT code, description, account, cost_center FROM cost_codes WHERE active = 1 ORDER BY code'),
  vendors: db.all('SELECT id, code, name, residence, currency, bank_verified FROM vendors WHERE active = 1 ORDER BY name'),
  sponsors: db.all('SELECT id, code, name, status FROM sponsors ORDER BY code'),
  artists: db.all('SELECT id, code, name, status FROM artists ORDER BY code'),
  products: db.all('SELECT id, sku, name, category, price, plan_price, capacity, track_inventory, iva_rate, active FROM products ORDER BY category, sku'),
  phases: db.all('SELECT id, product_id, name, price FROM ticket_phases ORDER BY product_id, sort'),
  operators: db.all('SELECT id, name, share_pct FROM operators WHERE active = 1'),
  banks: db.all('SELECT id, code, name, currency, account, kind, restricted, status FROM bank_accounts ORDER BY id'),
  permits: db.all('SELECT id, code, name FROM permits ORDER BY code'),
  pos: db.all('SELECT id, folio, description, vendor_id, status FROM pos ORDER BY id DESC'),
}));

// ── CRUD genérico ────────────────────────────────────────────────────────
const ent = (name) => {
  const e = ENTITIES[name];
  if (!e) throw new AppError(404, 'Catálogo no encontrado.');
  return e;
};
r('GET', '/api/e/:entity', ({ params, query }) => {
  const e = ent(params.entity);
  const where = [];
  const args = [];
  for (const f of e.fields) {
    if (query[f.k] !== undefined && query[f.k] !== '') {
      where.push(`${f.k} = ?`);
      args.push(query[f.k]);
    }
  }
  if (query.status) {
    where.push('status = ?');
    args.push(query.status);
  }
  if (query.q && e.search?.length) {
    where.push(`(${e.search.map((k) => `${k} LIKE ?`).join(' OR ')})`);
    args.push(...e.search.map(() => `%${query.q}%`));
  }
  const limit = Math.min(Number(query.limit) || 5000, 20000);
  return db.all(`SELECT * FROM ${e.table}${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY ${e.order || 'id'} LIMIT ${limit}`, ...args);
});
r('GET', '/api/e/:entity/:id', ({ params }) => {
  const e = ent(params.entity);
  const row = db.get(`SELECT * FROM ${e.table} WHERE ${e.key || 'id'} = ?`, params.id);
  if (!row) throw new AppError(404, 'Registro no encontrado.');
  return { ...row, _locked: e.locked ? e.locked(row) : false };
});
function save(user, name, id, body) {
  const e = ent(name);
  requireWrite(user, e.group);
  const key = e.key || 'id';
  const prev = id != null ? db.get(`SELECT * FROM ${e.table} WHERE ${key} = ?`, id) : null;
  if (id != null && !prev) throw new AppError(404, 'Registro no encontrado.');
  const locked = prev && e.locked ? e.locked(prev) : false;
  const row = {};
  const errors = [];
  for (const f of e.fields) {
    if (!(f.k in body)) continue;
    if (f.ro) continue;
    if (locked && f.k !== 'notes') continue;
    if (prev && f.keyField) continue;
    try {
      row[f.k] = coerce(f, body[f.k]);
      if (f.pattern && row[f.k] && !new RegExp(f.pattern).test(row[f.k])) throw new Error(`${f.l}: formato no válido${f.hint ? ` (${f.hint})` : ''}`);
      if (f.t === 'select' && row[f.k] != null && !f.options.includes(row[f.k])) throw new Error(`${f.l}: opción no válida`);
    } catch (err) {
      errors.push(err.message);
    }
  }
  if (!prev) for (const f of e.fields) if (f.def !== undefined && row[f.k] == null) row[f.k] = f.def;
  for (const f of e.fields) if (f.req && (prev ? f.k in row && row[f.k] == null : row[f.k] == null)) errors.push(`${f.l} es obligatorio.`);
  if (errors.length) throw bad(errors.join('\n'), { errors });
  const merged = { ...(prev || {}), ...row };
  if (e.onSave) e.onSave(merged, prev, user);
  const out = {};
  for (const [k, v] of Object.entries(merged)) {
    if (k === 'id' || (prev && k === key)) continue;
    if (!prev || v !== prev[k]) out[k] = v;
  }
  return db.tx(() => {
    let rid = id;
    try {
      if (prev) db.update(e.table, key, id, out);
      else {
        if (name === 'pos') {
          out.folio = `OC-${(out.date || today()).slice(0, 4)}-${String(db.next('po')).padStart(4, '0')}`;
          out.requested_by = user.username;
          out.status = 'borrador';
        }
        rid = db.insert(e.table, out);
        if (key !== 'id') rid = out[key];
      }
    } catch (err) {
      if (/UNIQUE/.test(err.message)) throw bad('Ya existe un registro con esa clave.');
      if (/FOREIGN KEY/.test(err.message)) throw bad('Una referencia no existe.');
      throw err;
    }
    audit(db, user, prev ? `${name}.editar` : `${name}.crear`, name, rid, merged.name || merged.folio || merged.code || merged.description || null, prev ? diff(prev, out) : out);
    return db.get(`SELECT * FROM ${e.table} WHERE ${key} = ?`, rid);
  });
}
const diff = (a, b) => Object.fromEntries(Object.keys(b).filter((k) => a[k] !== b[k]).map((k) => [k, [a[k], b[k]]]));
r('POST', '/api/e/:entity', ({ user, params, body }) => save(user, params.entity, null, body));
r('PUT', '/api/e/:entity/:id', ({ user, params, body }) => save(user, params.entity, params.id, body));
r('DELETE', '/api/e/:entity/:id', ({ user, params }) => {
  const e = ent(params.entity);
  requireWrite(user, e.group);
  const key = e.key || 'id';
  const row = db.get(`SELECT * FROM ${e.table} WHERE ${key} = ?`, params.id);
  if (!row) throw new AppError(404, 'Registro no encontrado.');
  if ((e.locked && e.locked(row)) || row.journal_id) throw bad('Este registro ya tiene efectos contables: no se borra (cancélalo con su contrapartida).');
  if (params.entity === 'accounts' && db.val('SELECT COUNT(*) FROM journal_lines WHERE account = ?', row.code)) throw bad('La cuenta tiene movimientos: desactívala en lugar de borrarla.');
  try {
    db.run(`DELETE FROM ${e.table} WHERE ${key} = ?`, params.id);
  } catch (err) {
    if (/FOREIGN KEY/.test(err.message)) throw bad('Otros registros dependen de este: no se puede borrar.');
    throw err;
  }
  audit(db, user, `${params.entity}.borrar`, params.entity, params.id, row.name || row.folio || row.code || null, row);
  return { ok: true };
});

// ── Usuarios y configuración ─────────────────────────────────────────────
r('GET', '/api/users', ({ user }) => (requireAdmin(user), db.all('SELECT id, username, name, role, active, created_at, last_login, locked_until FROM users ORDER BY id')));
r('POST', '/api/users', ({ user, body }) => (requireAdmin(user), { id: createUser(db, user, body) }));
r('PUT', '/api/users/:id', ({ user, params, body }) => {
  requireAdmin(user);
  const u = db.get('SELECT * FROM users WHERE id = ?', params.id);
  if (!u) throw new AppError(404, 'Usuario no encontrado.');
  const row = {};
  if (body.role) {
    if (!ROLES[body.role]) throw bad('Rol no válido.');
    row.role = body.role;
  }
  if (body.active !== undefined) row.active = body.active ? 1 : 0;
  if (body.name) row.name = String(body.name).trim();
  if (body.password) {
    validatePassword(body.password);
    row.pass = hashPassword(body.password);
  }
  if (u.id === user.id && (row.active === 0 || (row.role && row.role !== 'admin'))) throw bad('No puedes desactivarte ni quitarte el rol de Dirección.');
  db.update('users', 'id', u.id, { ...row, failed: 0, locked_until: null });
  if (row.pass || row.active === 0) db.run('DELETE FROM sessions WHERE user_id = ?', u.id);
  audit(db, user, 'usuario.editar', 'users', u.id, u.username, { ...row, pass: row.pass ? '•••' : undefined });
  return { ok: true };
});
const EDITABLE_SETTINGS = ['event', 'company', 'scenario', 'tax', 'fees', 'doa', 'liquidity_min', 'fx_plan', 'waterfall', 'wc', 'gates'];
r('PUT', '/api/settings/:key', ({ user, params, body }) => {
  requireAdmin(user);
  if (!EDITABLE_SETTINGS.includes(params.key)) throw bad('Configuración no editable.');
  if (params.key === 'scenario' && !['conservative', 'base', 'upside'].includes(body.value)) throw bad('Escenario no válido.');
  const prev = db.setting(params.key);
  db.setSetting(params.key, body.value);
  audit(db, user, 'configuracion.editar', 'settings', params.key, null, { prev, next: body.value });
  return { ok: true };
});

// ── Pólizas ──────────────────────────────────────────────────────────────
r('GET', '/api/journal', ({ query }) => {
  const where = ['1=1'];
  const args = [];
  if (query.from) where.push('j.date >= ?') && args.push(query.from);
  if (query.to) where.push('j.date <= ?') && args.push(query.to);
  if (query.type) where.push('j.type = ?') && args.push(query.type);
  if (query.source) where.push('j.source_type = ?') && args.push(query.source);
  if (query.status) where.push('j.status = ?') && args.push(query.status);
  if (query.q) where.push('(j.folio LIKE ? OR j.concept LIKE ?)') && args.push(`%${query.q}%`, `%${query.q}%`);
  if (query.account) where.push('EXISTS (SELECT 1 FROM journal_lines l WHERE l.journal_id = j.id AND l.account = ?)') && args.push(query.account);
  return db.all(`SELECT j.* FROM journal j WHERE ${where.join(' AND ')} ORDER BY j.date DESC, j.id DESC LIMIT ${Math.min(Number(query.limit) || 2000, 20000)}`, ...args);
});
r('GET', '/api/journal/:id', ({ params }) => {
  const j = journalWithLines(db, Number(params.id));
  if (!j) throw new AppError(404, 'Póliza no encontrada.');
  return j;
});
r('POST', '/api/journal', ({ user, body }) => (requireWrite(user, 'contabilidad'), { id: post(db, user, { ...body, source: { type: 'manual' }, draft: !!body.draft }) }));
r('POST', '/api/journal/:id/post', ({ user, params }) => (requireWrite(user, 'contabilidad'), postDraft(db, user, Number(params.id)), { ok: true }));
r('POST', '/api/journal/:id/reverse', ({ user, params, body }) => (requireWrite(user, 'contabilidad'), { id: reverse(db, user, Number(params.id), body) }));

// ── Reportes ─────────────────────────────────────────────────────────────
r('GET', '/api/reports/dashboard', () => rep.dashboard(db));
r('GET', '/api/reports/trial', ({ query }) => rep.trialBalance(db, query));
r('GET', '/api/reports/ledger', ({ query }) => rep.ledgerDetail(db, query) || (() => { throw new AppError(404, 'Cuenta no encontrada.'); })());
r('GET', '/api/reports/income', ({ query }) => rep.incomeStatement(db, query));
r('GET', '/api/reports/income-monthly', ({ query }) => rep.incomeByMonth(db, { from: query.from || '0000-01-01', to: query.to || '9999-12-31' }));
r('GET', '/api/reports/balance', ({ query }) => rep.balanceSheet(db, { to: query.to || today() }));
r('GET', '/api/reports/bva', ({ query }) => rep.budgetVsActual(db, query));
r('GET', '/api/reports/cash', ({ query }) => rep.cashPosition(db, query.to || today()));
r('GET', '/api/reports/cashflow', ({ query }) => ({ actual: rep.cashflowActual(db, query), plan: rep.cashflowPlan(db) }));
r('GET', '/api/reports/cash13', ({ query }) => rep.cash13(db, query));
r('GET', '/api/reports/breakeven', ({ query }) => rep.breakEven(db, query));
r('GET', '/api/reports/waterfall', ({ query }) => rep.waterfall(db, query));
r('GET', '/api/reports/aging', ({ query }) => rep.aging(db, query.kind === 'cxc' ? 'cxc' : 'cxp', query.at || today()));
r('GET', '/api/reports/settlement', () => rep.settlement(db));
r('GET', '/api/reports/fx', () => rep.fxExposure(db));
r('GET', '/api/reports/iva', ({ query }) => {
  const months = db.all("SELECT DISTINCT substr(date,1,7) m FROM journal WHERE status != 'borrador' ORDER BY m DESC").map((x) => x.m);
  return { months, periods: (query.period ? [query.period] : months.slice(0, 18)).map((m) => ops.ivaFor(db, m)), filings: db.all('SELECT * FROM tax_filings ORDER BY due_date DESC, id DESC') };
});
r('GET', '/api/reports/products', ({ query }) => rep.productSummary(db, String(query.cat || 'boleto').split(',')));
r('GET', '/api/reports/sales-curve', ({ query }) => rep.salesCurve(db, query));
r('GET', '/api/reports/sales-daily', ({ query }) => rep.salesDaily(db, query));
r('GET', '/api/reports/cashless', () => ({ summary: rep.cashlessSummary(db), tx: db.all('SELECT c.*, o.name operator FROM cashless_tx c LEFT JOIN operators o ON o.id = c.operator_id ORDER BY c.date DESC, c.id DESC LIMIT 2000'), settlements: db.all('SELECT s.*, o.name operator FROM operator_settlements s JOIN operators o ON o.id = s.operator_id ORDER BY s.date DESC') }));
r('GET', '/api/reports/periods', () => {
  const months = db.all("SELECT substr(date,1,7) m, COUNT(*) n, SUM(CASE WHEN status = 'borrador' THEN 1 ELSE 0 END) drafts FROM journal GROUP BY m ORDER BY m DESC").map((x) => ({ ...x, status: db.val('SELECT status FROM periods WHERE id = ?', x.m) || 'abierto', closed_by: db.val('SELECT closed_by FROM periods WHERE id = ?', x.m) }));
  return months;
});

// ── Listas con detalle (joins) ───────────────────────────────────────────
r('GET', '/api/sales', ({ query }) => {
  const where = ['1=1'];
  const args = [];
  if (query.cat) where.push(`p.category IN (${String(query.cat).split(',').map(() => '?').join(',')})`) && args.push(...String(query.cat).split(','));
  if (query.product_id) where.push('s.product_id = ?') && args.push(query.product_id);
  if (query.from) where.push('s.date >= ?') && args.push(query.from);
  if (query.to) where.push('s.date <= ?') && args.push(query.to);
  if (query.channel) where.push('s.channel = ?') && args.push(query.channel);
  if (query.q) where.push('(s.folio LIKE ? OR s.customer LIKE ? OR s.email LIKE ? OR s.external_ref LIKE ?)') && args.push(...Array(4).fill(`%${query.q}%`));
  return db.all(`SELECT s.*, p.name product, p.sku, p.category FROM sales s JOIN products p ON p.id = s.product_id WHERE ${where.join(' AND ')} ORDER BY s.date DESC, s.id DESC LIMIT ${Math.min(Number(query.limit) || 3000, 20000)}`, ...args);
});
r('GET', '/api/payments', ({ query }) => {
  const rows = db.all(`SELECT * FROM payments ${query.status ? 'WHERE status = ?' : ''} ORDER BY id DESC LIMIT 3000`, ...(query.status ? [query.status] : []));
  return rows.map((p) => {
    const payee = p.payee_type === 'proveedor' ? db.val('SELECT name FROM vendors WHERE id = ?', p.payee_id) : p.payee_type === 'artista' ? db.val('SELECT name FROM artists WHERE id = ?', p.payee_id) : p.payee_type === 'permiso' ? db.val('SELECT authority FROM permits WHERE id = ?', p.payee_id) : p.description;
    const mxn = ops.paymentMxn(db, p);
    const band = ops.doaBand(db, mxn);
    return { ...p, payee, mxn, band, rule: ops.DOA_RULES[band].text, bank: p.bank_account ? db.val('SELECT code FROM bank_accounts WHERE id = ?', p.bank_account) : null };
  });
});
r('GET', '/api/invoices', ({ query }) =>
  db
    .all(`SELECT i.*, v.name vendor, v.residence, p.folio po_folio FROM vendor_invoices i JOIN vendors v ON v.id = i.vendor_id LEFT JOIN pos p ON p.id = i.po_id ${query.status ? 'WHERE i.status = ?' : ''} ORDER BY i.date DESC, i.id DESC`, ...(query.status ? [query.status] : []))
    .map((i) => ({ ...i, ...ops.invoiceBalance(db, i), match: ops.matchInvoice(db, i) })),
);
r('GET', '/api/pos', () =>
  db.all('SELECT p.*, v.name vendor FROM pos p LEFT JOIN vendors v ON v.id = p.vendor_id ORDER BY p.id DESC').map((p) => ({ ...p, ...ops.poCommitted(db, p.id), milestones: db.all('SELECT * FROM po_milestones WHERE po_id = ? ORDER BY id', p.id), band: ops.doaBand(db, Math.round(p.total * (p.fx_rate || 1))) })),
);
r('GET', '/api/artists', () => {
  const fx = ops.fxFor(db, 'USD', today());
  return db.all('SELECT a.*, v.name vendor FROM artists a LEFT JOIN vendors v ON v.id = a.vendor_id ORDER BY a.code').map((a) => {
    const pays = db.all('SELECT ap.*, p.folio, p.status pay_status, p.withholding, p.fx_rate pay_fx, p.date pay_date FROM artist_payments ap LEFT JOIN payments p ON p.id = ap.payment_id WHERE ap.artist_id = ? ORDER BY ap.id', a.id);
    const paidUsd = pays.filter((p) => p.pay_status === 'pagado').reduce((s, p) => s + p.amount_usd, 0);
    const whUsd = pays.filter((p) => p.pay_status === 'pagado').reduce((s, p) => s + (p.withholding || 0), 0);
    const fee = (a.contract_fee_usd || a.fee_usd) + (a.bonus_usd || 0);
    return { ...a, payments: pays, fee_total_usd: fee, paid_usd: paidUsd, withheld_usd: whUsd, balance_usd: fee - paidUsd, fee_mxn: Math.round(fee * fx), fx };
  });
});
r('GET', '/api/sponsors', () => {
  const ivaRate = db.setting('tax', {}).iva ?? 0.16;
  return db.all('SELECT * FROM sponsors ORDER BY code').map((s) => {
    const ins = db.all('SELECT * FROM sponsor_installments WHERE sponsor_id = ? ORDER BY n', s.id);
    const invoiced = ins.filter((i) => i.invoice_journal).reduce((a, i) => a + i.amount + Math.round(i.amount * ivaRate), 0);
    const collected = ins.reduce((a, i) => a + i.collected, 0);
    const inkind = db.val('SELECT COALESCE(SUM(value),0) FROM sponsor_inkind WHERE sponsor_id = ?', s.id);
    return { ...s, installments: ins, invoiced, collected, receivable: invoiced - collected, inkind_received: inkind };
  });
});
r('GET', '/api/permits', () => db.all('SELECT * FROM permits ORDER BY code'));
r('GET', '/api/inventory', () =>
  db.all('SELECT * FROM products WHERE track_inventory = 1 ORDER BY category, sku').map((p) => ({ ...p, stock: ops.stock(db, p.id), avg_cost: ops.avgCost(db, p.id), moves: db.all('SELECT * FROM inventory_moves WHERE product_id = ? ORDER BY date DESC, id DESC LIMIT 200', p.id) })),
);
r('GET', '/api/budget', ({ query }) => ({ lines: db.all('SELECT * FROM budget_lines WHERE scenario = ? ORDER BY sort', query.scenario || db.setting('scenario', 'base')), transfers: db.all('SELECT * FROM budget_transfers ORDER BY id DESC'), etc: db.all('SELECT * FROM budget_etc') }));
r('PUT', '/api/budget/line/:id', ({ user, params, body }) => {
  requireAdmin(user);
  const l = db.get('SELECT * FROM budget_lines WHERE id = ?', params.id);
  if (!l) throw new AppError(404, 'Línea no encontrada.');
  const amount = Math.round(Number(body.amount));
  if (!Number.isFinite(amount)) throw bad('Importe no válido.');
  db.update('budget_lines', 'id', l.id, { amount });
  audit(db, user, 'presupuesto.editar', 'budget_lines', l.id, `${l.scenario} · ${l.name}`, { from: l.amount, to: amount });
  return { ok: true };
});
r('PUT', '/api/budget/etc', ({ user, body }) => {
  requireWrite(user, 'presupuesto');
  if (body.etc === null || body.etc === '') db.run('DELETE FROM budget_etc WHERE line_name = ?', body.line_name);
  else db.run('INSERT INTO budget_etc (line_name, etc, note, updated_by, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(line_name) DO UPDATE SET etc = excluded.etc, note = excluded.note, updated_by = excluded.updated_by, updated_at = excluded.updated_at', body.line_name, Math.round(Number(body.etc)), body.note || null, user.username, nowIso());
  audit(db, user, 'presupuesto.etc', 'budget_etc', body.line_name, null, body);
  return { ok: true };
});
r('POST', '/api/budget/transfer', ({ user, body }) => {
  requireWrite(user, 'presupuesto');
  const amount = Math.round(Number(body.amount));
  if (!(amount > 0)) throw bad('Indica el importe.');
  if (!body.from_line || !body.to_line || body.from_line === body.to_line) throw bad('Elige líneas de origen y destino distintas.');
  const id = db.insert('budget_transfers', { date: today(), from_line: body.from_line, to_line: body.to_line, amount, reason: body.reason || null, requested_by: user.username, board_ref: body.board_ref || null });
  audit(db, user, 'presupuesto.solicitar_transferencia', 'budget_transfers', id, `${body.from_line} → ${body.to_line}`);
  return { id };
});
r('PUT', '/api/cash13/adjust', ({ user, body }) => {
  requireWrite(user, 'tesoreria');
  if (!isDate(body.week)) throw bad('Semana no válida.');
  const week = Number(body.week.replace(/-/g, ''));
  if (!body.amount) db.run('DELETE FROM cash13_adjust WHERE week = ? AND line = ?', week, body.line);
  else db.run('INSERT INTO cash13_adjust (week, line, amount, note) VALUES (?, ?, ?, ?) ON CONFLICT(week, line) DO UPDATE SET amount = excluded.amount, note = excluded.note', week, body.line, Math.round(Number(body.amount)), body.note || null);
  audit(db, user, 'flujo13.ajuste', 'cash13_adjust', `${week}`, body.line, body);
  return { ok: true };
});
r('GET', '/api/fx', () => db.all('SELECT * FROM fx_rates ORDER BY date DESC, currency LIMIT 1000'));
r('PUT', '/api/fx', ({ user, body }) => {
  requireWrite(user, 'tesoreria');
  if (!isDate(body.date) || !['USD', 'EUR'].includes(body.currency) || !(Number(body.rate) > 0)) throw bad('Fecha, moneda (USD/EUR) y tipo de cambio son obligatorios.');
  db.run('INSERT INTO fx_rates (date, currency, rate, source) VALUES (?, ?, ?, ?) ON CONFLICT(date, currency) DO UPDATE SET rate = excluded.rate, source = excluded.source', body.date, body.currency, Number(body.rate), body.source || 'manual');
  audit(db, user, 'tc.registrar', 'fx_rates', `${body.date} ${body.currency}`, String(body.rate));
  return { ok: true };
});

// ── Bancos y conciliación ────────────────────────────────────────────────
r('GET', '/api/bank/:id/tx', ({ params }) => {
  const b = db.get('SELECT * FROM bank_accounts WHERE id = ?', params.id);
  if (!b) throw new AppError(404, 'Cuenta no encontrada.');
  const tx = db.all('SELECT t.*, j.folio, j.concept FROM bank_tx t LEFT JOIN journal_lines l ON l.id = t.line_id LEFT JOIN journal j ON j.id = l.journal_id WHERE t.bank_account = ? ORDER BY t.date DESC, t.id DESC', b.id);
  const unmatched = db.all(
    `SELECT l.id, j.folio, j.date, j.concept, l.debit, l.credit, l.amount_fc, l.description FROM journal_lines l JOIN journal j ON j.id = l.journal_id
     WHERE l.account = ? AND j.status != 'borrador' AND NOT EXISTS (SELECT 1 FROM bank_tx x WHERE x.line_id = l.id) ORDER BY j.date DESC LIMIT 1000`,
    b.account,
  );
  return { account: b, tx, unmatched, ledger: rep.ledgerDetail(db, { account: b.account }) };
});
r('POST', '/api/bank/import', ({ user, body }) => (requireWrite(user, 'tesoreria'), importBank(db, user, body)));
r('POST', '/api/bank/automatch', ({ user, body }) => (requireWrite(user, 'tesoreria'), { matched: autoMatch(db, user, body.bank_account) }));
r('POST', '/api/bank/match', ({ user, body }) => (requireWrite(user, 'tesoreria'), matchTx(db, user, body), { ok: true }));
r('POST', '/api/bank/ignore', ({ user, body }) => (requireWrite(user, 'tesoreria'), ignoreTx(db, user, body.tx_id), { ok: true }));
r('POST', '/api/bank/post', ({ user, body }) => (requireWrite(user, 'contabilidad'), { id: postFromBank(db, user, body) }));

// ── Acciones de negocio ──────────────────────────────────────────────────
const anyOf = (...groups) => (user) => {
  if (!groups.some((g) => canWrite(user, g))) throw new AppError(403, 'Tu rol no tiene permiso para esta operación.');
};
const none = () => {};
const ACTIONS = {
  'sale.create': [anyOf('ventas'), (u, b) => ({ id: ops.createSale(db, u, b) })],
  'sale.refund': [anyOf('ventas'), (u, b) => ({ id: ops.refundSale(db, u, b.id, b) })],
  'revenue.recognize': [anyOf('contabilidad'), (u, b) => ({ id: ops.recognizeDeferred(db, u, b) })],
  'inventory.adjust': [anyOf('ventas', 'compras'), (u, b) => ({ id: ops.adjustInventory(db, u, b) })],
  'sponsor.invoice': [anyOf('ingresos'), (u, b) => ({ id: ops.invoiceInstallment(db, u, b.id, b) })],
  'sponsor.collect': [anyOf('ingresos', 'tesoreria'), (u, b) => ({ id: ops.collectInstallment(db, u, b.id, b) })],
  'sponsor.inkind': [anyOf('ingresos'), (u, b) => ({ id: ops.recordInkind(db, u, b) })],
  'po.submit': [anyOf('compras'), (u, b) => (ops.submitPO(db, u, b.id), { ok: true })],
  'po.approve': [none, (u, b) => ops.approvePO(db, u, b.id, b)],
  'po.status': [anyOf('compras'), (u, b) => (ops.setPOStatus(db, u, b.id, b.status), { ok: true })],
  'po.receive': [anyOf('compras', 'contabilidad'), (u, b) => (ops.receiveMilestone(db, u, b.id), { ok: true })],
  'invoice.post': [anyOf('compras', 'contabilidad'), (u, b) => ({ id: ops.postInvoice(db, u, b.id, b) })],
  'payment.request': [anyOf('compras', 'contabilidad', 'fiscal'), (u, b) => ({ id: ops.requestPayment(db, u, b) })],
  'payment.approve': [none, (u, b) => ops.approvePayment(db, u, b.id, b)],
  'payment.reject': [none, (u, b) => (ops.rejectPayment(db, u, b.id, b), { ok: true })],
  'payment.release': [none, (u, b) => ({ id: ops.releasePayment(db, u, b.id, b) })],
  'artist.settle': [anyOf('contabilidad'), (u, b) => ({ id: ops.settleArtist(db, u, b.id, b) })],
  'cashless.tx': [anyOf('tesoreria', 'ingresos'), (u, b) => ({ id: ops.cashlessTx(db, u, b) })],
  'operator.settle': [anyOf('ingresos'), (u, b) => ({ id: ops.settleOperator(db, u, b) })],
  'treasury.transfer': [anyOf('tesoreria'), (u, b) => ({ id: ops.transfer(db, u, b) })],
  'treasury.collect': [anyOf('tesoreria'), (u, b) => ({ id: ops.settleClearing(db, u, b) })],
  'equity.fund': [anyOf('tesoreria'), (u, b) => ({ id: ops.fundEquityCall(db, u, b.id, b) })],
  'wc.move': [anyOf('tesoreria'), (u, b) => ({ id: ops.wcMove(db, u, b) })],
  'wc.accrue': [anyOf('tesoreria', 'contabilidad'), (u, b) => ({ id: ops.accrueInterest(db, u, b) })],
  'fx.revalue': [anyOf('contabilidad'), (u, b) => ({ results: ops.revalue(db, u, b) })],
  'iva.determine': [anyOf('fiscal'), (u, b) => ({ id: ops.determineIva(db, u, b.period) })],
  'period.close': [none, (u, b) => (ops.closePeriod(db, u, b.period, false), { ok: true })],
  'period.reopen': [none, (u, b) => (ops.closePeriod(db, u, b.period, true, b.reason), { ok: true })],
  'budget.approveTransfer': [none, (u, b) => (ops.approveTransfer(db, u, b.id, b), { ok: true })],
  'catalog.sync': [anyOf('ventas'), async (u, b) => syncCatalog(db, u, SITE_CATALOG, !!b.apply)],
  'sales.import': [anyOf('ventas'), (u, b) => importSales(db, u, b)],
  'web.import': [anyOf('ventas'), (u, b) => {
    const list = Array.isArray(b.orders) ? b.orders : [b.orders];
    let created = 0;
    let dup = 0;
    db.tx(() => {
      for (const o of list) {
        const res = ingestWebOrder(db, u, o);
        if (res.duplicate) dup++;
        else created++;
      }
    });
    return { created, duplicates: dup };
  }],
};
r('POST', '/api/actions/:name', async ({ user, params, body }) => {
  const a = ACTIONS[params.name];
  if (!a) throw new AppError(404, 'Acción no encontrada.');
  if (user.role === 'auditor') throw new AppError(403, 'Auditoría es de solo lectura.');
  a[0](user);
  return await a[1](user, body);
});

// ── Exportaciones, bitácora, respaldos y documentos ──────────────────────
r('POST', '/api/export/xlsx', ({ body }) => {
  if (!Array.isArray(body.sheets) || !body.sheets.length) throw bad('Nada que exportar.');
  return { file: xlsx(body.sheets), name: `${String(body.name || 'reporte').replace(/[^\w\-áéíóúñ ]/gi, '').slice(0, 60) || 'reporte'}.xlsx` };
});
r('GET', '/api/export/libro.xlsx', () => {
  const tb = rep.trialBalance(db, {});
  const jr = db.all("SELECT j.folio, j.date, j.type, j.concept, l.line_no, l.account, a.name, l.cost_center, l.cost_code, l.debit, l.credit, l.currency, l.amount_fc, l.description, l.cfdi_uuid FROM journal_lines l JOIN journal j ON j.id = l.journal_id JOIN accounts a ON a.code = l.account WHERE j.status != 'borrador' ORDER BY j.date, j.id, l.line_no");
  const bva = rep.budgetVsActual(db);
  const bs = rep.balanceSheet(db, {});
  const sheets = [
    { name: 'Balanza', title: 'Balanza de comprobación', columns: [{ l: 'Cuenta' }, { l: 'Nombre' }, { l: 'Saldo inicial', t: 'money' }, { l: 'Cargos', t: 'money' }, { l: 'Abonos', t: 'money' }, { l: 'Saldo final', t: 'money' }], rows: tb.rows.map((x) => [x.code, x.name, x.opening, x.debit, x.credit, x.closing]) },
    { name: 'Diario', title: 'Libro diario', columns: [{ l: 'Folio' }, { l: 'Fecha' }, { l: 'Tipo' }, { l: 'Concepto' }, { l: 'Línea', t: 'int' }, { l: 'Cuenta' }, { l: 'Nombre' }, { l: 'Centro' }, { l: 'Código' }, { l: 'Cargo', t: 'money' }, { l: 'Abono', t: 'money' }, { l: 'Moneda' }, { l: 'Importe ME', t: 'money' }, { l: 'Descripción' }, { l: 'UUID CFDI' }], rows: jr.map((x) => Object.values(x)) },
    { name: 'Presupuesto vs real', title: `Presupuesto vs real · escenario ${bva.scenario}`, columns: [{ l: 'Línea' }, { l: 'Tipo' }, { l: 'Presupuesto', t: 'money' }, { l: 'Real', t: 'money' }, { l: 'Comprometido', t: 'money' }, { l: 'Por ejercer', t: 'money' }, { l: 'Pronóstico (FAC)', t: 'money' }, { l: 'Variación', t: 'money' }, { l: 'Var %', t: 'pct' }], rows: bva.lines.map((x) => [x.name, x.kind, x.budget, x.actual, x.committed, x.etc, x.fac, x.variance, x.variancePct]) },
    { name: 'Balance', title: `Balance general al ${bs.to}`, columns: [{ l: 'Sección' }, { l: 'Cuenta' }, { l: 'Nombre' }, { l: 'Importe', t: 'money' }], rows: [...bs.assets.map((x) => ['Activo', x.code, x.name, x.amount]), ...bs.liabilities.map((x) => ['Pasivo', x.code, x.name, x.amount]), ...bs.equity.map((x) => ['Capital', x.code, x.name, x.amount]), ['Capital', '', 'Resultado del proyecto', bs.result]] },
  ];
  return { file: xlsx(sheets), name: `Libro contable MANDALAY ${today()}.xlsx` };
});
r('GET', '/api/import/sales-template.csv', () => ({ file: Buffer.from(`﻿${SALES_TEMPLATE}`), name: 'plantilla-ventas.csv', type: 'text/csv; charset=utf-8' }));
r('GET', '/api/audit', ({ query }) => {
  const args = [];
  let where = '1=1';
  if (query.q) {
    where += ' AND (action LIKE ? OR summary LIKE ? OR username LIKE ? OR entity LIKE ?)';
    args.push(...Array(4).fill(`%${query.q}%`));
  }
  if (query.entity) {
    where += ' AND entity = ? AND entity_id = ?';
    args.push(query.entity, String(query.entity_id));
  }
  return db.all(`SELECT id, ts, username, action, entity, entity_id, summary, detail FROM audit WHERE ${where} ORDER BY id DESC LIMIT ${Math.min(Number(query.limit) || 500, 5000)}`, ...args);
});
r('GET', '/api/audit/verify', () => verifyChain(db));
r('GET', '/api/checklist', ({ query }) => db.all('SELECT * FROM checklist WHERE list = ? ORDER BY sort', query.list || 'auditoria'));
r('POST', '/api/backup', ({ user }) => {
  requireAdmin(user);
  const f = backup('manual');
  audit(db, user, 'respaldo.crear', null, null, f.split(sep).pop());
  return { backup: f.split(sep).pop() };
});
r('GET', '/api/backup/download', ({ user }) => {
  requireAdmin(user);
  const f = backup('descarga');
  audit(db, user, 'respaldo.descargar', null, null, f.split(sep).pop());
  return { stream: f, name: f.split(sep).pop() };
});
r('GET', '/api/docs/:name', async ({ params }) => {
  const allowed = { analisis: 'ANALISIS-EVENTO.md', manual: '../README.md' };
  if (!allowed[params.name]) throw new AppError(404, 'Documento no encontrado.');
  return { text: await readFile(join(ROOT, 'docs', allowed[params.name]), 'utf8').catch(() => 'Documento no disponible.') };
});

// ── Servidor ─────────────────────────────────────────────────────────────
async function serveStatic(req, res, path) {
  const base = APP;
  let rel = path;
  if (path === '/' || !extname(path)) rel = '/index.html';
  let p;
  try {
    p = normalize(join(base, decodeURIComponent(rel)));
  } catch {
    return send(res, 400, { error: 'Ruta no válida.' });
  }
  if (!(p.startsWith(base + sep) || p === base)) return send(res, 403, { error: 'Prohibido.' });
  try {
    const st = statSync(p);
    if (!st.isFile()) throw new Error('no');
    res.writeHead(200, { ...SECURITY, 'Content-Type': TYPES[extname(p)] || 'application/octet-stream', 'Cache-Control': path.startsWith('/fonts/') || path.startsWith('/brand/') ? 'public, max-age=86400' : 'no-cache' });
    createReadStream(p).pipe(res);
  } catch {
    send(res, 404, { error: 'No encontrado.' });
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  try {
    if (!allowedHost(req.headers.host)) return send(res, 421, { error: 'Host no permitido.' });
    if (!path.startsWith('/api/')) return serveStatic(req, res, path);
    const route = routes.find((x) => x.method === req.method && x.re.test(path));
    if (!route) return send(res, 404, { error: 'Ruta no encontrada.' });
    const params = path.match(route.re).groups || {};
    const query = Object.fromEntries(url.searchParams);
    const token = cookie(req, 'mdl_session');
    const user = sessionUser(db, token);
    if (!route.opts.public && !user) return send(res, 401, { error: 'Tu sesión terminó. Vuelve a entrar.' });
    if (req.method !== 'GET' && !route.opts.external) {
      // Defensa CSRF: solo JSON y encabezado propio (los formularios de otros sitios no pueden mandarlo).
      if (req.headers['x-mandalay'] !== '1' || !String(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 403, { error: 'Solicitud no permitida.' });
    }
    const body = req.method === 'GET' ? {} : await readBody(req);
    const ip = req.socket.remoteAddress;
    const out = await route.fn({ req, user, token, params, query, body, ip });
    if (out && out.cookie) {
      const { token: t, maxAge } = out.cookie;
      const rest = { ...out };
      delete rest.cookie;
      return send(res, 200, { ok: true, ...rest }, { 'Set-Cookie': `mdl_session=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}` });
    }
    if (out && typeof out.stream === 'string' && out.name) {
      res.writeHead(200, { ...SECURITY, 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${out.name}"` });
      return createReadStream(out.stream).pipe(res);
    }
    if (out && Buffer.isBuffer(out.file)) return send(res, 200, out.file, { 'Content-Type': out.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(out.name)}` });
    return send(res, 200, out ?? { ok: true });
  } catch (err) {
    const status = err.status || (/^(.+?): (número|fecha|formato|opción)/.test(err.message) ? 400 : 500);
    if (status >= 500) console.error(`[${req.method} ${path}]`, err);
    return send(res, status, { error: status >= 500 ? 'Error interno. Revisa la terminal del servidor.' : err.message, ...(err.extra || {}) });
  }
});
server.listen(PORT, HOST, () => {
  console.log(`\nMANDALAY · Contabilidad${DEMO ? ' — MODO DEMO (datos ficticios)' : ''}`);
  console.log(`→ http://localhost:${PORT}`);
  console.log(`Base de datos: ${FILE}`);
  if (HOST !== '127.0.0.1') console.log(`ATENCIÓN: escuchando en ${HOST}. Úsalo solo en una red de confianza y detrás de HTTPS.`);
  if (INGEST_TOKEN) console.log('Recepción de órdenes del sitio web activa en POST /api/ingest/web-order');
});
const stop = () => {
  server.close();
  try {
    db.close();
  } catch {}
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
