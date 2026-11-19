// Componentes de interfaz sin dependencias. Todo el texto de datos entra con textContent (nunca innerHTML).
import { api, download } from './api.js';

// ── DOM ──────────────────────────────────────────────────────────────────
export function h(tag, attrs, ...children) {
  const el = tag.includes(':') ? document.createElementNS('http://www.w3.org/2000/svg', tag.split(':')[1]) : document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.setAttribute('class', v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k === 'value' && 'value' in el && !tag.includes(':')) el.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'readOnly') el[k] = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}
export const clear = (el) => {
  while (el.firstChild) el.firstChild.remove();
  return el;
};
export const mount = (el, ...children) => {
  clear(el);
  append(el, children);
  return el;
};

// Íconos (trazo, 24×24).
const ICONS = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  ticket: 'M3 8a2 2 0 002-2h14a2 2 0 002 2v2a2 2 0 000 4v2a2 2 0 01-2 2H5a2 2 0 01-2-2v-2a2 2 0 000-4zM13 6v12',
  star: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z',
  glass: 'M8 3h8l-1 8a3 3 0 01-6 0zM12 14v6M8 21h8',
  bag: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2',
  car: 'M5 16h14M6 16l1.5-6h9L18 16M7 19a1 1 0 100-2 1 1 0 000 2zM17 19a1 1 0 100-2 1 1 0 000 2z',
  wave: 'M3 12c2-3 4-3 6 0s4 3 6 0 4-3 6 0M3 17c2-3 4-3 6 0s4 3 6 0 4-3 6 0',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  target: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 16a4 4 0 100-8 4 4 0 000 8z',
  cart: 'M3 4h2l2 11h11l2-8H6M9 20a1 1 0 100-2 1 1 0 000 2zM18 20a1 1 0 100-2 1 1 0 000 2z',
  doc: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  send: 'M4 12l16-8-6 16-2-6z',
  mic: 'M12 3a3 3 0 013 3v6a3 3 0 01-6 0V6a3 3 0 013-3zM5 11a7 7 0 0014 0M12 18v3',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  users: 'M16 20v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 10a4 4 0 100-8 4 4 0 000 8zM22 20v-2a4 4 0 00-3-3.9M16 2.1a4 4 0 010 7.8',
  bank: 'M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M3 21h18M12 3l9 5H3z',
  flow: 'M4 17l5-5 4 4 7-8M15 8h5v5',
  coins: 'M12 8c4.4 0 8-1.3 8-3s-3.6-3-8-3-8 1.3-8 3 3.6 3 8 3zM4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  fx: 'M7 7h10l-3-3M17 17H7l3 3',
  book: 'M4 4h11a3 3 0 013 3v13H7a3 3 0 01-3-3zM4 17a3 3 0 013-3h11',
  tree: 'M4 4h6v6H4zM14 14h6v6h-6zM7 10v4a3 3 0 003 3h4',
  scale: 'M12 3v18M5 7h14M5 7l-3 7a3 3 0 006 0zM19 7l-3 7a3 3 0 006 0z',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 018 0v4',
  receipt: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6',
  percent: 'M19 5L5 19M7 9a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  pie: 'M21 12A9 9 0 1112 3v9z',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  check: 'M5 12l5 5 9-10',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 3',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z',
  info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v6M12 7h.01',
  alert: 'M12 3l10 18H2zM12 10v5M12 18h.01',
  plus: 'M12 5v14M5 12h14',
  download: 'M12 4v12M6 10l6 6 6-6M4 20h16',
  upload: 'M12 20V8M6 14l6-6 6 6M4 4h16',
  x: 'M6 6l12 12M18 6L6 18',
  menu: 'M4 6h16M4 12h16M4 18h16',
  sun: 'M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  moon: 'M21 13A9 9 0 1111 3a7 7 0 0010 10z',
  logout: 'M15 4h4v16h-4M10 17l-5-5 5-5M5 12h11',
  print: 'M6 9V3h12v6M6 18H4v-6h16v6h-2M8 14h8v7H8z',
  refresh: 'M20 11a8 8 0 10-2.3 5.7M20 4v7h-7',
  key: 'M15 7a4 4 0 11-3.9 5H9v2H7v2H4v-3l6.1-6.1A4 4 0 0115 7z',
};
export const icon = (name, cls = 'ico') =>
  h('svg:svg', { class: cls, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, h('svg:path', { d: ICONS[name] || ICONS.info }));

// ── Formatos ─────────────────────────────────────────────────────────────
const nf2 = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });
export const money = (c, { cur = 'MXN', dec = 2 } = {}) => {
  if (c === null || c === undefined || c === '') return '—';
  const v = Number(c) / 100;
  const s = dec === 0 ? nf0.format(Math.abs(v)) : nf2.format(Math.abs(v));
  const sym = cur === 'USD' ? 'US$' : cur === 'EUR' ? '€' : '$';
  return `${v < 0 ? '−' : ''}${sym}${s}`;
};
export const mill = (c, d = 1) => (c === null || c === undefined ? '—' : `${c < 0 ? '−' : ''}$${(Math.abs(c) / 1e8).toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d })} M`);
export const compact = (c) => {
  if (c === null || c === undefined) return '—';
  const a = Math.abs(c) / 100;
  const s = a >= 1e6 ? `${(a / 1e6).toLocaleString('es-MX', { maximumFractionDigits: 1 })} M` : a >= 1e3 ? `${(a / 1e3).toLocaleString('es-MX', { maximumFractionDigits: 0 })} mil` : nf0.format(a);
  return `${c < 0 ? '−' : ''}$${s}`;
};
export const num = (n, d = 0) => (n === null || n === undefined || n === '' ? '—' : Number(n).toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d }));
export const pct = (x, d = 1) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? '—' : `${(Number(x) * 100).toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d })}%`);
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const date = (d) => {
  if (!d) return '—';
  const [y, m, dd] = String(d).slice(0, 10).split('-');
  return dd ? `${Number(dd)} ${MONTHS[Number(m) - 1]} ${y}` : `${MONTHS[Number(m) - 1]} ${y}`;
};
export const shortDate = (d) => {
  if (!d) return '';
  const [, m, dd] = String(d).slice(0, 10).split('-');
  return `${Number(dd)} ${MONTHS[Number(m) - 1]}`;
};
export const month = (m) => (m ? `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}` : '—');
export const ts = (s) => (s ? new Date(s).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const parseMoney = (s) => {
  if (s === null || s === undefined || String(s).trim() === '') return null;
  const n = Number(String(s).replace(/[$,\s]|US\$|€/g, '').replace('−', '-'));
  if (!Number.isFinite(n)) throw new Error(`Importe no válido: ${s}`);
  return Math.round(n * 100);
};

// ── Estados ──────────────────────────────────────────────────────────────
const TONE = {
  good: ['pagado', 'pagada', 'cobrada', 'cobrado', 'aprobado', 'aprobada', 'contabilizada', 'conciliado', 'firmado', 'contratado', 'fondeada', 'activa', 'vigente', 'completo', 'cerrada', 'recibida', 'emitida', 'Aprobado', 'cuadra', 'presentada', 'cumplidas', 'emitida'],
  info: ['solicitado', 'facturada', 'por aprobar', 'en curso', 'ingresado', 'term sheet', 'deal memo', 'propuesta', 'calificado', 'pago parcial', 'cobro parcial', 'reembolso parcial', 'En curso', 'hold', 'oferta', 'en revisión', 'abierto'],
  warn: ['borrador', 'pendiente', 'programado', 'programada', 'capturada', 'pipeline', 'planeacion', 'sin iniciar', 'Sin iniciar', 'no abierta', 'por contratar', 'por licitar', 'por cotizar', 'con observaciones', 'disponibilidad', 'requerida', 'sin OC'],
  bad: ['rechazado', 'rechazada', 'cancelado', 'cancelada', 'reembolsada', 'contracargo', 'perdido', 'excede OC', 'sin recepción', 'OC no aprobada', 'proveedor distinto', 'moneda distinta', 'no disponible', 'ignorado'],
  gold: ['cerrado', 'no aplica'],
};
export function badge(text, tone) {
  const t = tone || Object.keys(TONE).find((k) => TONE[k].includes(text)) || '';
  return h('span', { class: `badge${t ? ` badge--${t}` : ''}` }, text ?? '—');
}

// ── Avisos ───────────────────────────────────────────────────────────────
export function toast(msg, kind = 'ok') {
  const el = h('div', { class: `toast${kind === 'bad' ? ' toast--bad' : ''}` }, msg);
  document.getElementById('toasts').append(el);
  setTimeout(() => el.remove(), kind === 'bad' ? 9000 : 4200);
}
export const fail = (err) => toast(err?.message || String(err), 'bad');

// Ejecuta una operación con manejo de errores y aviso de éxito.
export async function run(fn, ok) {
  try {
    const r = await fn();
    if (ok) toast(typeof ok === 'function' ? ok(r) : ok);
    return r;
  } catch (err) {
    fail(err);
    if (err && typeof err === 'object') err.shown = true;
    throw err;
  }
}

// ── Panel lateral y modal ────────────────────────────────────────────────
let openLayers = 0;
const openClosers = new Set();
export const closeAllLayers = () => [...openClosers].forEach((c) => c());
export function drawer({ title, sub, body, actions = [], wide = false, modal = false, onClose }) {
  const overlay = h('div', { class: 'overlay' });
  const close = () => {
    if (!openClosers.has(close)) return;
    openClosers.delete(close);
    overlay.remove();
    panel.remove();
    document.removeEventListener('keydown', esc);
    openLayers--;
    if (onClose) onClose();
  };
  openClosers.add(close);
  const esc = (e) => {
    if (e.key === 'Escape' && panel === [...document.querySelectorAll('.drawer, .modal')].pop()) close();
  };
  const foot = h('div', { class: 'drawer__foot' });
  const panel = h(
    'div',
    { class: modal ? 'modal' : `drawer${wide ? ' drawer--wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'drawer__head' }, h('div', { style: { flex: '1', minWidth: '0' } }, sub ? h('div', { class: 'eyebrow' }, sub) : null, h('h2', null, title)), h('button', { class: 'btn btn--ghost btn--icon', 'aria-label': 'Cerrar', onclick: close }, icon('x'))),
    h('div', { class: 'drawer__body' }, body),
    foot,
  );
  const setActions = (list) => mount(foot, list.filter(Boolean).map((a) => (a instanceof Node ? a : h('button', { class: `btn${a.primary ? ' btn--primary' : ''}${a.danger ? ' btn--danger' : ''}`, onclick: () => a.onClick(close), disabled: a.disabled }, a.label))));
  setActions([...actions, ...(actions.length ? [] : [{ label: 'Cerrar', onClick: close }])]);
  if (!actions.length && foot.childNodes.length === 1) foot.style.display = '';
  overlay.addEventListener('click', close);
  document.addEventListener('keydown', esc);
  document.body.append(overlay, panel);
  openLayers++;
  setTimeout(() => panel.querySelector('input:not([type=hidden]):not([readonly]), select, textarea, button')?.focus(), 30);
  return { close, panel, setActions };
}
export const isLayerOpen = () => openLayers > 0;

export function confirmBox(title, text, { label = 'Confirmar', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const d = drawer({
      title,
      modal: true,
      body: h('p', { style: { margin: 0, whiteSpace: 'pre-line' } }, text),
      actions: [
        { label: 'Cancelar', onClick: (c) => c() },
        { label, primary: !danger, danger, onClick: (c) => ((done = true), c(), resolve(true)) },
      ],
      onClose: () => !done && resolve(false),
    });
    void d;
  });
}

// ── Campos de formulario ─────────────────────────────────────────────────
// spec: { k, l, t, options, labels, req, hint, ref, ro, def, cur, ph, full, filter }
export const L = { data: null }; // catálogos de apoyo (cuentas, proveedores…), se llenan al iniciar
export async function loadLookups() {
  L.data = await api.get('/api/lookups');
  return L.data;
}
const refOptions = (ref, filter) => {
  const d = L.data || {};
  const map = {
    vendors: (d.vendors || []).map((x) => [x.id, `${x.name}${x.code ? ` · ${x.code}` : ''}`]),
    sponsors: (d.sponsors || []).map((x) => [x.id, `${x.code} · ${x.name}`]),
    artists: (d.artists || []).map((x) => [x.id, `${x.code} · ${x.name}`]),
    products: (d.products || []).filter(filter || (() => true)).map((x) => [x.id, `${x.sku} · ${x.name}`]),
    bank_accounts: (d.banks || []).map((x) => [x.id, `${x.code} · ${x.name} (${x.currency})`]),
    operators: (d.operators || []).map((x) => [x.id, x.name]),
    permits: (d.permits || []).map((x) => [x.id, `${x.code} · ${x.name}`]),
    pos: (d.pos || []).map((x) => [x.id, `${x.folio} · ${x.description}`]),
  };
  return map[ref] || [];
};
export const accountOptions = (filter = (a) => a.postable && a.active) => (L.data?.accounts || []).filter(filter).map((a) => [a.code, `${a.code} · ${a.name}`]);
export const codeOptions = () => (L.data?.cost_codes || []).map((c) => [c.code, `${c.code} · ${c.description}`]);
export const ccOptions = () => (L.data?.cost_centers || []).map((c) => [c.code, `${c.code} · ${c.name}`]);
export const bankOptions = (filter = () => true) => (L.data?.banks || []).filter(filter).map((b) => [b.id, `${b.code} · ${b.name} (${b.currency})`]);
export const lookupName = (ref, id) => refOptions(ref).find(([v]) => String(v) === String(id))?.[1] || (id ? `#${id}` : '—');

function selectEl(options, value, { empty = '—', req } = {}) {
  const s = h('select', { class: 'select' });
  if (!req || value === null || value === undefined || value === '') s.append(h('option', { value: '' }, empty));
  for (const o of options) {
    const [v, label] = Array.isArray(o) ? o : [o, o];
    s.append(h('option', { value: v, selected: String(v) === String(value ?? '') }, label));
  }
  return s;
}

// Devuelve { el, get } para un campo.
export function fieldControl(f, value) {
  let input;
  let get;
  const id = `f_${f.k}_${Math.random().toString(36).slice(2, 7)}`;
  switch (f.t) {
    case 'textarea':
      input = h('textarea', { class: 'textarea', id, readOnly: f.ro }, value ?? '');
      get = () => input.value.trim() || null;
      break;
    case 'bool':
      input = h('input', { type: 'checkbox', id, checked: !!(value ?? f.def), disabled: f.ro });
      get = () => (input.checked ? 1 : 0);
      return {
        el: h('div', { class: `field${f.full ? ' full' : ''}` }, h('label', { class: 'check', for: id }, input, f.l), f.hint ? h('div', { class: 'hint' }, f.hint) : null),
        get,
        input,
      };
    case 'select':
      input = selectEl(f.options.map((o) => [o, f.labels?.[o] || o]), value ?? f.def, { req: f.req });
      get = () => input.value || null;
      break;
    case 'ref':
      input = selectEl(refOptions(f.ref, f.filter), value, { req: false, empty: '— Elige —' });
      get = () => (input.value ? Number(input.value) : null);
      break;
    case 'account':
      input = selectEl(accountOptions(f.filter), value, { empty: '— Cuenta —' });
      get = () => input.value || null;
      break;
    case 'cc':
      input = selectEl(ccOptions(), value, { empty: '— Centro —' });
      get = () => input.value || null;
      break;
    case 'code':
      input = selectEl(codeOptions(), value, { empty: '— Código de costo —' });
      get = () => input.value || null;
      break;
    case 'money':
    case 'fc': {
      const show = (c) => (c === null || c === undefined || c === '' ? '' : nf2.format(Number(c) / 100));
      input = h('input', { class: 'input num', id, inputmode: 'decimal', value: show(value ?? f.def), readOnly: f.ro, placeholder: f.ph || '0.00' });
      input.addEventListener('blur', () => {
        try {
          const c = parseMoney(input.value);
          input.value = show(c);
        } catch {}
      });
      get = () => parseMoney(input.value);
      break;
    }
    case 'pct':
      input = h('input', { class: 'input num', id, inputmode: 'decimal', value: value === null || value === undefined ? (f.def != null ? f.def * 100 : '') : +(Number(value) * 100).toFixed(4), readOnly: f.ro, placeholder: '%' });
      get = () => (input.value.trim() === '' ? null : Number(input.value.replace(',', '.')) / 100);
      break;
    case 'int':
    case 'num':
    case 'rate':
      input = h('input', { class: 'input num', id, inputmode: 'decimal', value: value ?? f.def ?? '', readOnly: f.ro, placeholder: f.ph || '' });
      get = () => (input.value.trim() === '' ? null : Number(input.value.replace(/,/g, '')));
      break;
    case 'date':
      input = h('input', { class: 'input', id, type: 'date', value: value ?? f.def ?? '', readOnly: f.ro });
      get = () => input.value || null;
      break;
    default:
      input = h('input', { class: `input${f.mono ? ' mono' : ''}`, id, value: value ?? f.def ?? '', readOnly: f.ro, placeholder: f.ph || '' });
      get = () => input.value.trim() || null;
  }
  const el = h(
    'div',
    { class: `field${f.full || f.t === 'textarea' ? ' full' : ''}` },
    h('label', { for: id }, f.l, f.req ? h('span', { class: 'muted' }, ' *') : null, f.t === 'pct' ? h('span', { class: 'muted' }, ' (%)') : null, f.t === 'fc' && f.cur ? h('span', { class: 'muted' }, ` (${f.cur})`) : null),
    input,
    f.hint ? h('div', { class: 'hint' }, f.hint) : null,
  );
  return { el, get, input };
}

// Formulario a partir de una lista de campos → { el, values() }
export function form(fields, values = {}) {
  const ctrls = fields.map((f) => [f, fieldControl(f, values[f.k])]);
  const el = h('div', { class: 'form' }, ctrls.map(([, c]) => c.el));
  return {
    el,
    ctrls: Object.fromEntries(ctrls.map(([f, c]) => [f.k, c])),
    values() {
      const out = {};
      const errors = [];
      for (const [f, c] of ctrls) {
        if (f.ro) continue;
        try {
          out[f.k] = c.get();
        } catch (e) {
          errors.push(e.message);
        }
        if (f.req && (out[f.k] === null || out[f.k] === undefined || out[f.k] === '')) errors.push(`${f.l} es obligatorio.`);
      }
      if (errors.length) throw new Error(errors.join('\n'));
      return out;
    },
  };
}

// Modal de acción: pide campos y ejecuta. Devuelve la respuesta del servidor o null.
export function actionForm({ title, sub, fields, values = {}, submit = 'Guardar', intro, onSubmit, wide }) {
  return new Promise((resolve) => {
    const f = form(fields, values);
    let busy = false;
    drawer({
      title,
      sub,
      modal: !wide,
      wide,
      body: h('div', null, intro ? h('div', { class: 'banner banner--info' }, icon('info', 'alert__icon'), h('div', null, intro)) : null, f.el),
      actions: [
        { label: 'Cancelar', onClick: (c) => (c(), resolve(null)) },
        {
          label: submit,
          primary: true,
          onClick: async (c) => {
            if (busy) return;
            busy = true;
            try {
              const r = await onSubmit(f.values());
              c();
              resolve(r ?? true);
            } catch (err) {
              if (!err?.shown) fail(err);
            } finally {
              busy = false;
            }
          },
        },
      ],
    });
  });
}

// ── Tabla de datos ───────────────────────────────────────────────────────
// columns: [{ k, l, t: money|fc|num|int|pct|date|text|badge|code|mill, fmt(row), value(row), sum, cls, w, nosort }]
export function table({ columns, rows, onRow, search = true, exportName, totals, pageSize = 150, empty = 'Sin registros.', toolbar = [], rowClass, title, sub, filters = [] }) {
  let sortKey = null;
  let sortDir = 1;
  let query = '';
  let limit = pageSize;
  const valueOf = (c, r) => (c.value ? c.value(r) : r[c.k]);
  const display = (c, r) => {
    if (c.fmt) return c.fmt(r);
    const v = c.value ? c.value(r) : r[c.k];
    switch (c.t) {
      case 'money':
        return money(v);
      case 'mill':
        return mill(v);
      case 'fc':
        return money(v, { cur: c.cur ? (typeof c.cur === 'function' ? c.cur(r) : c.cur) : r.currency });
      case 'num':
      case 'int':
        return num(v);
      case 'pct':
        return pct(v);
      case 'date':
        return date(v);
      case 'badge':
        return badge(v);
      case 'code':
        return h('span', { class: 'mono' }, v ?? '—');
      case 'bool':
        return v ? 'Sí' : 'No';
      default:
        return v ?? '—';
    }
  };
  const isNum = (c) => ['money', 'mill', 'fc', 'num', 'int', 'pct'].includes(c.t);
  const text = (c, r) => {
    const d = display(c, r);
    return d instanceof Node ? d.textContent : String(d);
  };
  const searchInput = h('input', { class: 'input search', type: 'search', placeholder: 'Buscar…', 'aria-label': 'Buscar en la tabla' });
  const count = h('span', { class: 't-meta' });
  const tbody = h('tbody');
  const tfoot = h('tfoot');
  const thead = h('thead');
  const filtered = () => {
    let list = rows;
    if (query) {
      const q = query.toLowerCase();
      list = list.filter((r) => columns.some((c) => text(c, r).toLowerCase().includes(q)));
    }
    if (sortKey) {
      const c = columns.find((x) => x.k === sortKey);
      list = [...list].sort((a, b) => {
        const va = valueOf(c, a);
        const vb = valueOf(c, b);
        if (va === vb) return 0;
        if (va === null || va === undefined) return 1;
        if (vb === null || vb === undefined) return -1;
        return (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'es')) * sortDir;
      });
    }
    return list;
  };
  const renderHead = () =>
    mount(
      thead,
      h(
        'tr',
        null,
        columns.map((c) =>
          h(
            'th',
            {
              class: `${isNum(c) ? 'n' : ''}${c.nosort ? '' : ' sortable'}`,
              'aria-sort': sortKey === c.k ? (sortDir > 0 ? 'ascending' : 'descending') : null,
              style: c.w ? { width: c.w } : null,
              onclick: c.nosort
                ? null
                : () => {
                    if (sortKey === c.k) sortDir = -sortDir;
                    else {
                      sortKey = c.k;
                      sortDir = isNum(c) ? -1 : 1;
                    }
                    render();
                  },
            },
            c.l,
            sortKey === c.k ? (sortDir > 0 ? ' ↑' : ' ↓') : '',
          ),
        ),
      ),
    );
  const render = () => {
    renderHead();
    const list = filtered();
    clear(tbody);
    if (!list.length) tbody.append(h('tr', null, h('td', { colspan: columns.length, class: 't-empty' }, empty)));
    for (const r of list.slice(0, limit)) {
      const tr = h(
        'tr',
        { class: `${onRow ? 'click' : ''} ${rowClass ? rowClass(r) || '' : ''}`, onclick: onRow ? (e) => !e.target.closest('button, a, input, select') && onRow(r) : null },
        columns.map((c) => {
          const v = valueOf(c, r);
          return h('td', { class: `${isNum(c) ? 'n' : ''} ${c.cls || ''} ${isNum(c) && typeof v === 'number' && v < 0 ? 'neg' : ''}` }, display(c, r));
        }),
      );
      tbody.append(tr);
    }
    if (list.length > limit) tbody.append(h('tr', null, h('td', { colspan: columns.length }, h('div', { class: 't-more' }, h('button', { class: 'btn btn--sm', onclick: () => ((limit += pageSize * 2), render()) }, `Ver más (${num(list.length - limit)} restantes)`)))));
    count.textContent = `${num(list.length)} ${list.length === 1 ? 'registro' : 'registros'}`;
    clear(tfoot);
    if (totals !== false && columns.some((c) => c.sum)) {
      tfoot.append(
        h(
          'tr',
          null,
          columns.map((c, i) => {
            if (!c.sum) return h('td', null, i === 0 ? 'Total' : '');
            const s = list.reduce((a, r) => a + (Number(valueOf(c, r)) || 0), 0);
            return h('td', { class: `n ${s < 0 ? 'neg' : ''}` }, c.t === 'mill' ? mill(s) : c.t === 'num' || c.t === 'int' ? num(s) : money(s, { cur: c.sumCur }));
          }),
        ),
      );
    }
  };
  searchInput.addEventListener('input', () => {
    query = searchInput.value.trim();
    limit = pageSize;
    render();
  });
  const doExport = async (kind) => {
    const list = filtered();
    if (kind === 'csv') {
      const esc = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
      const lines = [columns.map((c) => esc(c.l)).join(','), ...list.map((r) => columns.map((c) => esc(isNum(c) ? (['money', 'fc', 'mill'].includes(c.t) ? (Number(valueOf(c, r)) || 0) / 100 : valueOf(c, r)) : text(c, r))).join(','))];
      const blob = new Blob([`﻿${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' });
      const a = h('a', { href: URL.createObjectURL(blob), download: `${exportName}.csv` });
      document.body.append(a);
      a.click();
      a.remove();
    } else {
      await run(() =>
        download('POST', '/api/export/xlsx', {
          name: exportName,
          sheets: [{ name: exportName.slice(0, 31), title: exportName, columns: columns.map((c) => ({ l: c.l, t: ['money', 'fc', 'mill'].includes(c.t) ? 'money' : c.t === 'pct' ? 'pct' : ['num', 'int'].includes(c.t) ? 'num' : 'text' })), rows: list.map((r) => columns.map((c) => (isNum(c) ? valueOf(c, r) : text(c, r)))) }],
        }),
      );
    }
  };
  render();
  const bar =
    search || exportName || toolbar.length || filters.length
      ? h(
          'div',
          { class: 'toolbar' },
          search ? searchInput : null,
          filters,
          count,
          h('span', { class: 'grow' }),
          toolbar,
          exportName ? [h('button', { class: 'btn btn--sm btn--ghost', onclick: () => doExport('csv'), title: 'Exportar CSV' }, icon('download'), 'CSV'), h('button', { class: 'btn btn--sm btn--ghost', onclick: () => doExport('xlsx'), title: 'Exportar a Excel' }, icon('download'), 'Excel')] : null,
        )
      : null;
  const el = h('div', null, title ? h('div', { class: 'card__head' }, h('h3', null, title), sub ? h('span', { class: 'sub' }, sub) : null) : null, bar, h('div', { class: 'table-wrap' }, h('table', { class: 't' }, thead, tbody, tfoot)));
  return {
    el,
    update(newRows) {
      rows = newRows;
      render();
    },
  };
}

// ── Piezas de página ─────────────────────────────────────────────────────
export function pageHead({ eyebrow, title, text, actions = [] }) {
  return h('div', { class: 'page__head' }, h('div', null, eyebrow ? h('div', { class: 'eyebrow' }, eyebrow) : null, h('h1', null, title), text ? h('p', null, text) : null), actions.length ? h('div', { class: 'page__actions' }, actions) : null);
}
export const btn = (label, onClick, { primary, icon: ic, small, ghost, danger, disabled, title } = {}) =>
  h('button', { class: `btn${primary ? ' btn--primary' : ''}${small ? ' btn--sm' : ''}${ghost ? ' btn--ghost' : ''}${danger ? ' btn--danger' : ''}`, onclick: onClick, disabled, title }, ic ? icon(ic) : null, label);
export function kpi(label, value, delta, extra) {
  return h('div', { class: 'card kpi' }, h('div', { class: 'kpi__label' }, label), h('div', { class: 'kpi__value' }, value), delta ? h('div', { class: 'kpi__delta' }, delta) : null, extra || null);
}
export function meter(value, max, { mark, tone } = {}) {
  const p = max ? Math.max(0, Math.min(1, value / max)) : 0;
  const el = h('div', { class: `meter${tone ? ` meter--${tone}` : ''}`, role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': max, 'aria-valuenow': value }, h('span', { style: { width: `${p * 100}%` } }));
  if (mark && max) el.append(h('i', { class: 'meter__mark', style: { left: `${Math.min(1, mark / max) * 100}%` }, title: 'Meta' }));
  return el;
}
export function card(title, body, { sub, actions = [], flush, cls = '' } = {}) {
  return h('div', { class: `card${flush ? ' card--flush' : ''} ${cls}` }, title ? h('div', { class: 'card__head' }, h('h3', null, title), sub ? h('span', { class: 'sub' }, sub) : null, actions.length ? h('div', { class: 'actions' }, actions) : null) : null, body);
}
export function tabs(items, onChange, initial) {
  let cur = initial || items[0].k;
  const bar = h('div', { class: 'tabs', role: 'tablist' });
  const body = h('div');
  const render = () => {
    mount(
      bar,
      items.map((it) => h('button', { role: 'tab', 'aria-selected': it.k === cur ? 'true' : 'false', onclick: () => ((cur = it.k), render()) }, it.l, it.count != null ? h('span', { class: 'count' }, it.count) : null)),
    );
    onChange(cur, body);
  };
  render();
  return h('div', null, bar, body);
}
export const loading = () => h('div', { class: 'loading' }, h('span', { class: 'spin' }), 'Cargando…');
export const statRow = (label, value, cls) => h('div', { class: 'stat-row' }, h('span', { class: 'dim' }, label), h('b', { class: cls || '' }, value));
export const dl = (pairs) => h('dl', { class: 'dl' }, pairs.filter(Boolean).map(([k, v]) => [h('dt', null, k), h('dd', null, v ?? '—')]));
export function seg(options, value, onChange) {
  const el = h('div', { class: 'seg', role: 'group' });
  const render = () => mount(el, options.map(([v, l]) => h('button', { 'aria-pressed': v === value ? 'true' : 'false', onclick: () => ((value = v), render(), onChange(v)) }, l)));
  render();
  return el;
}
export function fileText(accept = '.csv,text/csv') {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, style: { display: 'none' } });
    input.addEventListener('change', async () => {
      const f = input.files[0];
      input.remove();
      resolve(f ? await f.text() : null);
    });
    document.body.append(input);
    input.click();
  });
}
