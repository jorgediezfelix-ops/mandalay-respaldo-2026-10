// Arranque: acceso, estructura (menú + barra superior) y enrutador por hash.
import { api, setUnauthorized } from './api.js';
import { ctx, setting } from './ctx.js';
import { closeAllLayers, drawer, fail, form, h, icon, loadLookups, loading, mount, toast } from './ui.js';
import * as home from './views/home.js';
import * as income from './views/income.js';
import * as costs from './views/costs.js';
import * as treasury from './views/treasury.js';
import * as ledger from './views/ledger.js';
import * as reports from './views/reports.js';
import * as admin from './views/admin.js';

const NAV = [
  ['Inicio', [
    ['', 'Panel ejecutivo', 'home', home.dashboard],
    ['aprobaciones', 'Aprobaciones', 'check', home.approvals, 'inbox'],
  ]],
  ['Ingresos', [
    ['boletaje', 'Boletaje', 'ticket', income.tickets],
    ['patrocinios', 'Patrocinios', 'star', income.sponsors],
    ['hospitalidad', 'VIP, mesas y paquetes', 'layers', income.hospitality],
    ['ayb', 'Alimentos y bebidas', 'glass', income.fnb],
    ['merch', 'Merch y souvenirs', 'bag', income.merch],
    ['movilidad', 'Estacionamiento y movilidad', 'car', income.mobility],
    ['cashless', 'Cashless', 'wave', income.cashless],
    ['ventas', 'Registro de ventas', 'list', income.salesLog],
  ]],
  ['Egresos', [
    ['presupuesto', 'Presupuesto y costos', 'target', costs.budget],
    ['compras', 'Compras y OCs', 'cart', costs.purchasing],
    ['facturas', 'Facturas de proveedores', 'doc', costs.invoices],
    ['pagos', 'Pagos', 'send', costs.payments],
    ['artistas', 'Artistas', 'mic', costs.artists],
    ['permisos', 'Permisos y seguros', 'shield', costs.permits],
    ['proveedores', 'Proveedores', 'users', costs.vendors],
  ]],
  ['Tesorería', [
    ['bancos', 'Bancos y conciliación', 'bank', treasury.banks],
    ['flujo', 'Flujo de efectivo', 'flow', treasury.cashflow],
    ['financiamiento', 'Capital y crédito', 'coins', treasury.financing],
    ['tipos-de-cambio', 'Tipos de cambio', 'fx', treasury.fx],
  ]],
  ['Contabilidad', [
    ['polizas', 'Pólizas', 'book', ledger.journal],
    ['balanza', 'Balanza de comprobación', 'scale', ledger.trial],
    ['mayor', 'Libro mayor', 'list', ledger.ledgerView],
    ['catalogo', 'Catálogo de cuentas', 'tree', ledger.chart],
    ['centros', 'Centros y códigos de costo', 'layers', ledger.costCenters],
    ['periodos', 'Cierre de períodos', 'lock', ledger.periods],
  ]],
  ['Fiscal', [
    ['iva', 'IVA y declaraciones', 'percent', ledger.iva],
    ['cfdi', 'CFDI', 'receipt', ledger.cfdi],
  ]],
  ['Reportes', [
    ['resultados', 'Estado de resultados', 'chart', reports.income],
    ['balance', 'Balance general', 'scale', reports.balance],
    ['equilibrio', 'Equilibrio y sensibilidad', 'target', reports.breakeven],
    ['inversionistas', 'Inversionistas (waterfall)', 'pie', reports.waterfall],
    ['liquidacion', 'Liquidación post-evento', 'check', reports.settlement],
    ['consejo', 'Paquete del Consejo', 'print', reports.board],
  ]],
  ['Control', [
    ['analisis', 'Análisis del evento', 'info', admin.analysis],
    ['bitacora', 'Bitácora de auditoría', 'clock', admin.audit],
    ['usuarios', 'Usuarios y roles', 'key', admin.users, null, 'admin'],
    ['configuracion', 'Configuración', 'gear', admin.settings],
  ]],
];
const ROUTES = Object.fromEntries(NAV.flatMap(([group, items]) => items.map(([path, label, ic, view, badge, role]) => [path, { path, label, ic, view, group, badge, role }])));

const root = document.getElementById('root');
let status;
let inbox = 0;

// ── Tema claro/oscuro ────────────────────────────────────────────────────
const getTheme = () => {
  try {
    return localStorage.getItem('mdl_theme');
  } catch {
    return null;
  }
};
const applyTheme = (t) => {
  if (t) document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
};
applyTheme(getTheme());
const toggleTheme = () => {
  const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  const next = cur === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try {
    localStorage.setItem('mdl_theme', next);
  } catch {}
};

// ── Acceso ───────────────────────────────────────────────────────────────
function authShell(box) {
  return h(
    'div',
    { class: 'auth' },
    h(
      'div',
      { class: 'auth__art' },
      h('div', { class: 'mark', role: 'img', 'aria-label': 'Isotipo MANDALAY' }),
      h('div', null, h('div', { class: 'eyebrow', style: { color: '#8fa4a6' } }, 'Riviera Maya · sistema financiero'), h('h1', null, 'MANDALAY'), h('p', null, 'Contabilidad, tesorería y control presupuestal del festival: boletaje, patrocinios, artistas, producción, permisos, cashless y liquidación en un solo libro.')),
      h('div', { style: { fontSize: '12px', color: '#7d9294' } }, 'Uso interno · confidencial. Toda acción queda en la bitácora.'),
    ),
    h('div', { class: 'auth__form' }, h('div', { class: 'auth__box' }, box)),
  );
}

function loginScreen() {
  const f = form([
    { k: 'username', l: 'Usuario', t: 'text', req: true, full: true },
    { k: 'password', l: 'Contraseña', t: 'text', req: true, full: true },
  ]);
  const pw = f.ctrls.password.input;
  pw.type = 'password';
  pw.autocomplete = 'current-password';
  f.ctrls.username.input.autocomplete = 'username';
  const submit = async (e) => {
    e?.preventDefault();
    try {
      await api.post('/api/login', f.values());
      start();
    } catch (err) {
      fail(err);
    }
  };
  const box = [
    h('div', { class: 'eyebrow' }, status.demo ? 'Modo demostración' : 'Acceso'),
    h('h2', null, 'Entrar'),
  ];
  if (status.demo) {
    const roles = [
      ['admin', 'Dirección / CFO', 'Todo, incluida la aprobación final'],
      ['contador', 'Contraloría', 'Pólizas, impuestos, aprobaciones'],
      ['tesoreria', 'Tesorería', 'Bancos, liberación de pagos'],
      ['cxp', 'Compras / CxP', 'OCs, facturas, solicitudes'],
      ['comercial', 'Comercial', 'Ventas y patrocinios'],
      ['auditor', 'Auditoría', 'Solo lectura'],
    ];
    box.push(
      h('div', { class: 'banner' }, icon('info', 'alert__icon'), h('div', null, 'Base de demostración con datos 100% ficticios. Elige un rol para ver cómo cambian los permisos y la segregación de funciones.')),
      h(
        'div',
        { class: 'roles' },
        roles.map(([role, name, desc]) =>
          h(
            'button',
            {
              class: 'btn',
              onclick: async () => {
                try {
                  await api.post('/api/demo-login', { role });
                  start();
                } catch (err) {
                  fail(err);
                }
              },
            },
            h('span', null, h('b', null, name), h('br'), h('span', { class: 'muted', style: { fontSize: '12px' } }, desc)),
          ),
        ),
      ),
    );
  } else {
    box.push(h('form', { onsubmit: submit, style: { display: 'flex', flexDirection: 'column', gap: '14px' } }, f.el, h('button', { class: 'btn btn--primary', type: 'submit' }, 'Entrar')));
  }
  mount(root, authShell(box));
}

function setupScreen() {
  const f = form([
    { k: 'name', l: 'Nombre completo', t: 'text', req: true, full: true },
    { k: 'username', l: 'Usuario', t: 'text', req: true, full: true, hint: '3 a 32 caracteres: letras, números, punto o guion.' },
    { k: 'password', l: 'Contraseña', t: 'text', req: true, full: true, hint: 'Mínimo 10 caracteres, con letras y números.' },
    { k: 'password2', l: 'Repite la contraseña', t: 'text', req: true, full: true },
  ]);
  for (const k of ['password', 'password2']) {
    f.ctrls[k].input.type = 'password';
    f.ctrls[k].input.autocomplete = 'new-password';
  }
  const submit = async (e) => {
    e.preventDefault();
    try {
      const v = f.values();
      if (v.password !== v.password2) throw new Error('Las contraseñas no coinciden.');
      await api.post('/api/setup', { name: v.name, username: v.username, password: v.password });
      toast('Cuenta de Dirección creada.');
      start();
    } catch (err) {
      fail(err);
    }
  };
  mount(root, authShell([h('div', { class: 'eyebrow' }, 'Primer uso'), h('h2', null, 'Crea la cuenta de Dirección / CFO'), h('p', { class: 'dim', style: { margin: 0 } }, 'Esta cuenta administra usuarios, roles y la configuración. Después crea las cuentas de Contraloría, Tesorería, Compras y Comercial.'), h('form', { onsubmit: submit, style: { display: 'flex', flexDirection: 'column', gap: '14px' } }, f.el, h('button', { class: 'btn btn--primary', type: 'submit' }, 'Crear y entrar'))]));
}

// ── Estructura ───────────────────────────────────────────────────────────
let shell;
let navEl;
let pageEl;
let titleEl;
let crumbEl;
function layout() {
  const ev = setting('event') || {};
  navEl = h('nav', { class: 'nav', 'aria-label': 'Secciones' });
  pageEl = h('main', { class: 'page', id: 'page', tabindex: '-1' });
  titleEl = h('div', { class: 'top__title' });
  crumbEl = h('div', { class: 'top__crumb' });
  const scen = (setting('scenarios') || {})[setting('scenario')]?.name || 'Base';
  shell = h(
    'div',
    { class: 'shell' },
    h(
      'aside',
      { class: 'side' },
      h('div', { class: 'brand' }, h('div', { class: 'brand__mark', role: 'img', 'aria-label': 'Isotipo MANDALAY' }), h('div', null, h('div', { class: 'brand__name' }, 'MANDALAY'), h('div', { class: 'brand__sub' }, 'Contabilidad · Riviera Maya'))),
      navEl,
      h('div', { class: 'side__foot' }, h('div', null, ev.name || 'MANDALAY Riviera Maya'), h('div', null, ev.start ? `Evento: ${ev.start} → ${ev.end}` : 'Fechas por definir'), h('div', null, `Escenario de presupuesto: ${scen}`)),
    ),
    h(
      'div',
      { class: 'main' },
      h(
        'header',
        { class: 'top' },
        h('button', { class: 'btn btn--ghost btn--icon top__menu', 'aria-label': 'Menú', onclick: () => shell.classList.toggle('nav-open') }, icon('menu')),
        h('div', null, crumbEl, titleEl),
        h('span', { class: 'top__spacer' }),
        ctx.meta.demo ? h('span', { class: 'chip chip--demo', title: 'Base de demostración con datos ficticios' }, 'DEMO', h('span', { class: 'chip-extra' }, ' · datos ficticios')) : null,
        h('span', { class: 'chip chip--hide-sm' }, h('span', { class: 'dot' }), `${ctx.me.name} · ${ctx.me.roleName}`),
        h('button', { class: 'btn btn--ghost btn--icon', title: 'Tema claro / oscuro', 'aria-label': 'Cambiar tema', onclick: toggleTheme }, icon('sun')),
        h('button', { class: 'btn btn--ghost btn--icon', title: 'Cambiar contraseña', 'aria-label': 'Cambiar contraseña', onclick: changePassword }, icon('key')),
        h('button', { class: 'btn btn--ghost btn--icon', title: 'Salir', 'aria-label': 'Salir', onclick: logout }, icon('logout')),
      ),
      pageEl,
    ),
  );
  mount(root, shell);
  renderNav();
}

function renderNav() {
  const cur = location.hash.replace(/^#\/?/, '').split('?')[0];
  mount(
    navEl,
    NAV.map(([group, items]) =>
      h(
        'div',
        { class: 'nav__group' },
        h('div', { class: 'nav__label' }, group),
        items
          .filter(([, , , , , role]) => !role || ctx.me.role === role)
          .map(([path, label, ic, , badge]) => h('a', { href: `#/${path}`, 'aria-current': cur === path ? 'page' : null, onclick: () => shell.classList.remove('nav-open') }, icon(ic), label, badge === 'inbox' && inbox ? h('span', { class: 'count', title: 'Pendientes' }, inbox) : null)),
      ),
    ),
  );
}
ctx.refreshNav = async () => {
  try {
    const r = await api.get('/api/inbox');
    inbox = r.total;
  } catch {}
  renderNav();
};

async function route() {
  if (!pageEl) return;
  closeAllLayers();
  const [path, qs] = location.hash.replace(/^#\/?/, '').split('?');
  const r = ROUTES[path] || ROUTES[''];
  const params = Object.fromEntries(new URLSearchParams(qs || ''));
  titleEl.textContent = r.label;
  crumbEl.textContent = r.group;
  document.title = `${r.label} · MANDALAY Contabilidad`;
  renderNav();
  mount(pageEl, loading());
  const token = Symbol('route');
  route.current = token;
  try {
    const el = await r.view(params);
    if (route.current !== token) return;
    mount(pageEl, el);
  } catch (err) {
    if (route.current !== token) return;
    mount(pageEl, h('div', { class: 'banner banner--bad' }, icon('alert', 'alert__icon'), h('div', null, h('b', null, 'No se pudo cargar esta sección. '), err.message)));
  }
  pageEl.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
ctx.reload = route;

function changePassword() {
  const f = form([
    { k: 'current', l: 'Contraseña actual', t: 'text', req: true, full: true },
    { k: 'next', l: 'Nueva contraseña', t: 'text', req: true, full: true, hint: 'Mínimo 10 caracteres, con letras y números.' },
  ]);
  for (const k of ['current', 'next']) f.ctrls[k].input.type = 'password';
  drawer({
    title: 'Cambiar contraseña',
    modal: true,
    body: f.el,
    actions: [
      { label: 'Cancelar', onClick: (c) => c() },
      {
        label: 'Cambiar',
        primary: true,
        onClick: async (c) => {
          try {
            await api.post('/api/me/password', f.values());
            c();
            toast('Contraseña cambiada. Vuelve a entrar.');
            start();
          } catch (err) {
            fail(err);
          }
        },
      },
    ],
  });
}
async function logout() {
  try {
    await api.post('/api/logout', {});
  } catch {}
  start();
}

async function start() {
  try {
    status = await api.get('/api/status');
    if (status.setup) return setupScreen();
    try {
      ctx.me = await api.get('/api/me');
    } catch {
      return loginScreen();
    }
    ctx.meta = await api.get('/api/meta');
    await loadLookups();
    layout();
    ctx.refreshNav();
    route();
  } catch (err) {
    mount(root, h('div', { class: 'page' }, h('div', { class: 'banner banner--bad' }, icon('alert', 'alert__icon'), h('div', null, 'No hay conexión con el servidor. ¿Está corriendo `npm start`? ', err.message))));
  }
}

let expired = false;
setUnauthorized(() => {
  if (!pageEl || expired) return; // solo con una sesión abierta, y una sola vez
  expired = true;
  toast('Tu sesión terminó. Vuelve a entrar.', 'bad');
  pageEl = null;
  start().finally(() => (expired = false));
});
window.addEventListener('hashchange', route);
start();
