// Control: análisis del evento, bitácora, usuarios y configuración.
import { api, download } from '../api.js';
import { ctx, isAdmin } from '../ctx.js';
import { actionForm, badge, btn, card, confirmBox, form, h, icon, loadLookups, money, pageHead, pct, run, table, tabs, toast, ts } from '../ui.js';

// ── Markdown mínimo y seguro (sin innerHTML) ─────────────────────────────
function inline(text) {
  const out = [];
  const re = /(\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|_([^_]+)_)/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[2]) out.push(h('b', null, m[2]));
    else if (m[3]) out.push(h('code', null, m[3]));
    else if (m[4]) out.push(/^(https?:|#)/.test(m[5]) ? h('a', { href: m[5], target: m[5].startsWith('#') ? null : '_blank', rel: 'noopener noreferrer' }, m[4]) : m[4]);
    else if (m[6]) out.push(h('em', null, m[6]));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
export function markdown(src) {
  const lines = src.replace(/\r/g, '').split('\n');
  const root = h('div', { class: 'doc' });
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) {
      i++;
      continue;
    }
    const hm = l.match(/^(#{1,4})\s+(.*)$/);
    if (hm) {
      root.append(h(`h${hm[1].length}`, null, inline(hm[2])));
      i++;
      continue;
    }
    if (/^\|/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r) => r.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(rows[0]);
      const body = rows.slice(2).map(cells);
      root.append(h('div', { class: 'table-wrap', style: { maxHeight: 'none', margin: '12px 0' } }, h('table', { class: 't' }, h('thead', null, h('tr', null, head.map((c) => h('th', null, inline(c))))), h('tbody', null, body.map((r) => h('tr', null, r.map((c) => h('td', null, inline(c)))))))));
      continue;
    }
    if (/^>\s?/.test(l)) {
      const q = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ''));
      root.append(h('blockquote', null, inline(q.join(' '))));
      continue;
    }
    if (/^(\s*[-*]|\s*\d+\.)\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l);
      const items = [];
      while (i < lines.length && /^(\s*[-*]|\s*\d+\.)\s+/.test(lines[i])) items.push(lines[i++].replace(/^(\s*[-*]|\s*\d+\.)\s+/, ''));
      root.append(h(ordered ? 'ol' : 'ul', null, items.map((x) => h('li', null, inline(x)))));
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\||>|\s*[-*]\s|\s*\d+\.\s)/.test(lines[i])) para.push(lines[i++]);
    root.append(h('p', null, inline(para.join(' '))));
  }
  return root;
}

export async function analysis() {
  const d = await api.get('/api/docs/analisis');
  return h('div', null, h('div', { class: 'page__actions no-print', style: { justifyContent: 'flex-end', marginBottom: '8px' } }, btn('Imprimir / PDF', () => window.print(), { icon: 'print' })), markdown(d.text));
}

// ── Bitácora ─────────────────────────────────────────────────────────────
export async function audit(params) {
  const rows = await api.get('/api/audit', { q: params.q || undefined, limit: 3000 });
  const q = h('input', { class: 'input search', type: 'search', value: params.q || '', placeholder: 'Acción, usuario, folio…', 'aria-label': 'Buscar en la bitácora' });
  q.addEventListener('keydown', (e) => e.key === 'Enter' && ctx.go(`bitacora?q=${encodeURIComponent(q.value)}`));
  const verify = async () => {
    const r = await run(() => api.get('/api/audit/verify'));
    if (r.ok) toast(`Cadena íntegra: ${r.rows.toLocaleString('es-MX')} registros verificados.`);
    else toast(`¡Alerta! La cadena se rompe en el registro #${r.brokenAt}: alguien modificó la base de datos fuera del sistema.`, 'bad');
  };
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Control', title: 'Bitácora de auditoría', text: 'Cada acción queda firmada con el hash SHA-256 del registro anterior. Si alguien edita o borra una fila directamente en la base de datos, la verificación lo detecta.', actions: [btn('Verificar integridad', verify, { primary: true, icon: 'shield' })] }),
    h('div', { class: 'toolbar' }, q, btn('Buscar', () => ctx.go(`bitacora?q=${encodeURIComponent(q.value)}`), { small: true })),
    table({
      search: false,
      columns: [
        { k: 'id', l: '#', t: 'num' },
        { k: 'ts', l: 'Fecha y hora', fmt: (r) => ts(r.ts) },
        { k: 'username', l: 'Usuario' },
        { k: 'action', l: 'Acción', t: 'code' },
        { k: 'entity', l: 'Entidad' },
        { k: 'entity_id', l: 'ID' },
        { k: 'summary', l: 'Resumen' },
      ],
      rows,
      exportName: 'Bitácora',
      onRow: (r) => r.detail && actionForm({ title: `${r.action} · #${r.id}`, fields: [{ k: 'd', l: 'Detalle', t: 'textarea', ro: true, full: true }], values: { d: JSON.stringify(JSON.parse(r.detail), null, 2) }, submit: 'Cerrar', onSubmit: async () => true }),
    }).el,
  );
}

// ── Usuarios ─────────────────────────────────────────────────────────────
export async function users() {
  if (!isAdmin()) return h('div', { class: 'banner' }, 'Solo Dirección administra usuarios.');
  const rows = await api.get('/api/users');
  const roles = ctx.meta.roles;
  const reload = () => ctx.reload();
  const roleSel = { k: 'role', l: 'Rol', t: 'select', req: true, options: Object.keys(roles), labels: Object.fromEntries(Object.entries(roles).map(([k, v]) => [k, v.name])) };
  const create = async () => {
    const ok = await actionForm({
      title: 'Nuevo usuario',
      intro: 'Comparte la contraseña inicial por un canal seguro y pide que la cambie al entrar (ícono de llave).',
      fields: [{ k: 'name', l: 'Nombre', req: true, full: true }, { k: 'username', l: 'Usuario', req: true }, roleSel, { k: 'password', l: 'Contraseña inicial', req: true, full: true, hint: 'Mínimo 10 caracteres, con letras y números.' }],
      onSubmit: (v) => run(() => api.post('/api/users', v), 'Usuario creado.'),
    });
    if (ok) reload();
  };
  const edit = async (u) => {
    const ok = await actionForm({
      title: u.username,
      fields: [{ k: 'name', l: 'Nombre', full: true }, roleSel, { k: 'active', l: 'Activo', t: 'bool' }, { k: 'password', l: 'Nueva contraseña (opcional)', full: true }],
      values: u,
      onSubmit: (v) => run(() => api.put(`/api/users/${u.id}`, { ...v, password: v.password || undefined }), 'Usuario actualizado.'),
    });
    if (ok) reload();
  };
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Control', title: 'Usuarios y roles', text: 'Segregación de funciones: Compras solicita, Contraloría/Dirección aprueban según el monto y Tesorería libera. Nadie aprueba ni libera lo que solicitó.', actions: [btn('Nuevo usuario', create, { primary: true, icon: 'plus' })] }),
    table({ columns: [{ k: 'username', l: 'Usuario', t: 'code' }, { k: 'name', l: 'Nombre' }, { k: 'role', l: 'Rol', fmt: (r) => roles[r.role]?.name || r.role }, { k: 'active', l: 'Estado', fmt: (r) => badge(r.active ? 'activo' : 'inactivo', r.active ? 'good' : 'bad') }, { k: 'last_login', l: 'Último acceso', fmt: (r) => ts(r.last_login) }, { k: 'locked_until', l: 'Bloqueo', fmt: (r) => (r.locked_until && r.locked_until > new Date().toISOString() ? badge('bloqueado', 'bad') : '—') }], rows, onRow: edit }).el,
    h(
      'div',
      { class: 'section' },
      card(
        'Permisos por rol',
        table({
          search: false,
          columns: [
            { k: 'name', l: 'Rol' },
            { k: 'write', l: 'Puede modificar', fmt: (r) => (r.write.includes('*') ? 'Todo' : r.write.join(', ') || 'Solo lectura') },
            { k: 'approve', l: 'Aprueba hasta', fmt: (r) => (r.approve >= 4 ? 'Todas las bandas (las altas con Dirección)' : r.approve ? 'Banda 1 (≤ 250 mil)' : 'No aprueba') },
            { k: 'release', l: 'Libera pagos', fmt: (r) => (r.release || r.key === 'admin' ? 'Sí' : 'No') },
          ],
          rows: Object.entries(roles).map(([key, v]) => ({ key, ...v })),
        }).el,
        { flush: true },
      ),
    ),
  );
}

// ── Configuración ────────────────────────────────────────────────────────
export async function settings() {
  const s = ctx.meta.settings;
  const admin = isAdmin();
  const save = (key, transform = (v) => v) => async (f, extra = {}) => {
    try {
      const value = transform({ ...(s[key] || {}), ...f.values(), ...extra });
      await api.put(`/api/settings/${key}`, { value });
      toast('Configuración guardada.');
      ctx.meta = await api.get('/api/meta');
    } catch (err) {
      toast(err.message, 'bad');
    }
  };
  const section = (title, sub, fields, values, onSave) => {
    const f = form(fields.map((x) => ({ ...x, ro: !admin || x.ro })), values);
    return card(title, h('div', null, f.el, admin ? h('div', { class: 'toolbar', style: { marginTop: '14px', marginBottom: 0 } }, h('span', { class: 'grow' }), btn('Guardar', () => onSave(f), { primary: true, small: true })) : null), { sub });
  };
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Control', title: 'Configuración', text: admin ? 'Datos del evento y del SPV, tasas, comisiones, matriz de facultades y términos de financiamiento. Cada cambio queda en la bitácora.' : 'Solo Dirección modifica la configuración.' }),
    tabs(
      [
        { k: 'evento', l: 'Evento y SPV' },
        { k: 'fiscal', l: 'Impuestos y comisiones' },
        { k: 'control', l: 'Facultades y liquidez' },
        { k: 'financiamiento', l: 'Financiamiento' },
        { k: 'gates', l: 'Gates' },
        { k: 'integraciones', l: 'Integraciones y respaldos' },
      ],
      (k, body) => {
        let el;
        if (k === 'evento')
          el = h(
            'div',
            { class: 'grid g2' },
            section('Evento', 'Las fechas ubican el plan mensual y definen cuándo se reconocen los ingresos', [{ k: 'name', l: 'Nombre', full: true }, { k: 'edition', l: 'Edición' }, { k: 'days', l: 'Días', t: 'int' }, { k: 'start', l: 'Inicio', t: 'date' }, { k: 'end', l: 'Fin', t: 'date' }, { k: 'venue', l: 'Sede' }, { k: 'municipality', l: 'Municipio' }, { k: 'state', l: 'Estado' }], s.event, save('event')),
            h(
              'div',
              { class: 'grid', style: { alignContent: 'start' } },
              section('SPV (responsable fiscal)', 'Los mismos datos que pide el sitio web en content/config.mjs → company', [{ k: 'legal_name', l: 'Razón social', full: true }, { k: 'rfc', l: 'RFC' }, { k: 'regime', l: 'Régimen fiscal' }, { k: 'address', l: 'Domicilio fiscal', full: true }], s.company, save('company')),
              section('Escenario de presupuesto activo', 'Conservador 40k · Base 60k · Upside 80k pases', [{ k: 'scenario', l: 'Escenario', t: 'select', options: Object.keys(s.scenarios), labels: Object.fromEntries(Object.entries(s.scenarios).map(([a, b]) => [a, b.name])), req: true }], { scenario: s.scenario }, async (f) => {
                try {
                  await api.put('/api/settings/scenario', { value: f.values().scenario });
                  toast('Escenario actualizado.');
                  location.reload();
                } catch (err) {
                  toast(err.message, 'bad');
                }
              }),
            ),
          );
        else if (k === 'fiscal')
          el = h(
            'div',
            { class: 'grid g2' },
            section('Tasas de impuestos', 'Planeación: confirmar con el asesor fiscal', [{ k: 'iva', l: 'IVA general', t: 'pct' }, { k: 'ret_isr_honorarios', l: 'Retención ISR honorarios/arrendamiento PF', t: 'pct' }, { k: 'ret_iva_pf', l: 'Retención IVA a personas físicas', t: 'pct' }, { k: 'ret_iva_fletes', l: 'Retención IVA fletes', t: 'pct' }, { k: 'ret_isr_resico', l: 'Retención ISR RESICO', t: 'pct' }, { k: 'isn', l: 'Impuesto sobre nóminas (estatal)', t: 'pct' }, { k: 'espectaculos', l: 'Impuesto municipal sobre espectáculos', t: 'pct', hint: 'No está en el modelo: confirmar tasa y base con el municipio.' }, { k: 'foreign_artist', l: 'Retención ISR artistas extranjeros (referencia)', t: 'pct', hint: 'Cada artista lleva la suya según su memo; esta es solo de referencia.' }, { k: 'note', l: 'Nota', t: 'textarea' }], s.tax, save('tax')),
            section('Comisiones de cobro', 'Se aplican cuando una venta no trae su comisión', [{ k: 'stripe_pct', l: 'Stripe: porcentaje', t: 'pct' }, { k: 'stripe_fixed', l: 'Stripe: cargo fijo por cobro', t: 'money' }, { k: 'ticketing_pct', l: 'Boletera: porcentaje', t: 'pct' }, { k: 'cashless_pct', l: 'Proveedor cashless: porcentaje', t: 'pct' }, { k: 'note', l: 'Nota', t: 'textarea' }], s.fees, save('fees')),
          );
        else if (k === 'control') {
          const bands = ctx.meta.doa.bands || [];
          el = h(
            'div',
            { class: 'grid g2' },
            section('Matriz de facultades (DOA)', 'Umbrales del libro 03, sección 22', [{ k: 'b0', l: 'Banda 1 hasta', t: 'money' }, { k: 'b1', l: 'Banda 2 hasta', t: 'money' }, { k: 'b2', l: 'Banda 3 hasta', t: 'money' }, { k: 'b3', l: 'Banda 4 hasta (arriba: Consejo)', t: 'money' }], { b0: bands[0], b1: bands[1], b2: bands[2], b3: bands[3] }, async (f) => {
              const v = f.values();
              try {
                await api.put('/api/settings/doa', { value: { bands: [v.b0, v.b1, v.b2, v.b3], note: 'Ajustado en Configuración' } });
                toast('Matriz actualizada.');
                ctx.meta = await api.get('/api/meta');
              } catch (err) {
                toast(err.message, 'bad');
              }
            }),
            section('Liquidez mínima', 'Covenant del Consejo (planeación: 25 M)', [{ k: 'liquidity_min', l: 'Liquidez mínima libre', t: 'money' }], { liquidity_min: s.liquidity_min }, async (f) => {
              try {
                await api.put('/api/settings/liquidity_min', { value: f.values().liquidity_min });
                toast('Guardado.');
                ctx.meta = await api.get('/api/meta');
              } catch (err) {
                toast(err.message, 'bad');
              }
            }),
          );
        } else if (k === 'financiamiento')
          el = h(
            'div',
            { class: 'grid g2' },
            section('Capital preferente y waterfall', 'Términos propuestos del Investment Case', [{ k: 'preferred', l: 'Capital preferente', t: 'money' }, { k: 'pref_rate', l: 'Retorno preferente simple', t: 'pct' }, { k: 'investor_split', l: 'Remanente al inversionista', t: 'pct' }, { k: 'financing_cost', l: 'Costo financiero base', t: 'money' }, { k: 'hold_months', l: 'Plazo (meses)', t: 'int' }, { k: 'reserve', l: 'Reserva post-evento', t: 'money' }], s.waterfall, save('waterfall')),
            section('Línea de capital de trabajo', 'Tasa ilustrativa hasta el term sheet', [{ k: 'limit', l: 'Límite', t: 'money' }, { k: 'rate', l: 'Tasa anual', t: 'pct' }, { k: 'commitment_fee', l: 'Comisión por compromiso', t: 'pct' }, { k: 'arrangement_fee', l: 'Comisión de apertura', t: 'pct' }, { k: 'note', l: 'Nota', t: 'textarea' }], s.wc, save('wc')),
          );
        else if (k === 'gates') {
          const gates = s.gates || [];
          const fields = gates.map((g, i) => ({ k: `g${i}`, l: `${g.gate} · ${g.stage} (${g.target})`, t: 'select', options: ['Sin iniciar', 'En curso', 'Aprobado', 'No aprobado'], hint: g.condition, full: true }));
          el = section('Gates del proyecto', 'Control Maestro, sección 18', fields, Object.fromEntries(gates.map((g, i) => [`g${i}`, g.status])), async (f) => {
            const v = f.values();
            try {
              await api.put('/api/settings/gates', { value: gates.map((g, i) => ({ ...g, status: v[`g${i}`] })) });
              toast('Gates actualizados.');
              ctx.meta = await api.get('/api/meta');
            } catch (err) {
              toast(err.message, 'bad');
            }
          });
        } else el = integrations(admin);
        body.replaceChildren(el);
      },
    ),
  );
}

function integrations(admin) {
  const syncBox = h('div');
  const preview = async (apply) => {
    const r = await run(() => api.action('catalog.sync', { apply }));
    syncBox.replaceChildren(
      r.changes.length
        ? table({ search: false, columns: [{ k: 'action', l: 'Cambio', t: 'badge' }, { k: 'web_id', l: 'ID web', t: 'code' }, { k: 'name', l: 'Producto' }, { k: 'from', l: 'Precio actual', t: 'money' }, { k: 'price', l: 'Precio en el sitio', t: 'money' }], rows: r.changes }).el
        : h('p', { class: 'good' }, `El catálogo contable coincide con el sitio (${r.items} productos).`),
    );
    if (apply) (toast(`${r.changes.length} cambios aplicados.`), await loadLookups());
  };
  return h(
    'div',
    { class: 'grid g2' },
    card(
      'Catálogo del sitio web',
      h('div', null, h('p', { class: 'dim' }, 'Lee los precios de content/catalog.mjs (la única fuente de precios del cobro con tarjeta) y los compara con el catálogo contable.'), h('div', { class: 'toolbar' }, btn('Comparar', () => preview(false), { small: true }), admin || ctx.meta.can.ventas ? btn('Aplicar cambios', async () => (await confirmBox('Sincronizar catálogo', 'Se actualizan precios y máximos por orden, y se crean los productos nuevos.')) && preview(true), { small: true, primary: true }) : null), syncBox),
    ),
    card(
      'Órdenes pagadas del sitio (Stripe)',
      h(
        'div',
        { class: 'doc', style: { fontSize: '13.5px' } },
        h('p', null, 'El sitio reenvía cada orden pagada a ', h('code', null, 'ORDER_WEBHOOK_URL'), '. Para registrarlas solas como ventas:'),
        h('ol', null, h('li', null, 'Arranca este sistema con una clave larga en la variable ', h('code', null, 'INGEST_TOKEN'), ' (nunca en un archivo).'), h('li', null, 'Publícalo detrás de HTTPS (por ejemplo, un túnel o un servidor privado) y pon en Cloudflare ', h('code', null, 'ORDER_WEBHOOK_URL = https://…/api/ingest/web-order'), '.'), h('li', null, 'Agrega el encabezado ', h('code', null, 'Authorization: Bearer <INGEST_TOKEN>'), ' en el reenvío (ajuste de una línea en lib/stripe.mjs).')),
        h('p', { class: 'muted' }, 'Mientras tanto, las órdenes se pueden pegar en Boletaje → "Órdenes del sitio web". Las sesiones repetidas se ignoran.'),
      ),
    ),
    card(
      'Exportación',
      h('div', null, h('p', { class: 'dim' }, 'Libro contable completo en Excel: balanza, diario, presupuesto contra real y balance.'), btn('Descargar libro contable (.xlsx)', () => run(() => download('GET', '/api/export/libro.xlsx', null, 'libro.xlsx')), { icon: 'download' })),
    ),
    card(
      'Respaldos',
      h(
        'div',
        null,
        h('p', { class: 'dim' }, 'Se hace un respaldo al iniciar y cada 6 horas en contabilidad/data/respaldos (se conservan 30). Guarda copias fuera de esta computadora.'),
        admin ? h('div', { class: 'toolbar' }, btn('Respaldar ahora', () => run(() => api.post('/api/backup', {}), (r) => `Respaldo creado: ${r.backup}`), { small: true }), btn('Descargar respaldo', () => run(() => download('GET', '/api/backup/download', null, 'respaldo.db')), { small: true, icon: 'download' })) : h('p', { class: 'muted' }, 'Solo Dirección crea y descarga respaldos.'),
      ),
    ),
  );
}

