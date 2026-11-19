// Contabilidad general y fiscal.
import { requestPayment } from '../actions.js';
import { api } from '../api.js';
import { crudPage } from '../crud.js';
import { can, ctx, isAdmin } from '../ctx.js';
import { L, accountOptions, actionForm, badge, btn, ccOptions, codeOptions, confirmBox, date, dl, drawer, fail, h, icon, kpi, mill, money, month, num, pageHead, parseMoney, run, table, tabs, toast, today } from '../ui.js';

const TYPE = { I: 'Ingreso', E: 'Egreso', D: 'Diario' };
const SOURCE = { manual: 'Manual', sale: 'Venta', sale_refund: 'Reembolso', vendor_invoice: 'Factura de proveedor', payment: 'Pago', sponsor_invoice: 'Factura de patrocinio', sponsor_collection: 'Cobro de patrocinio', inkind: 'Patrocinio en especie', recognition: 'Reconocimiento de ingresos', artist_settlement: 'Liquidación de artista', cashless: 'Cashless', operator_settlement: 'Liquidación de operador', transfer: 'Traspaso', clearing: 'Cobro de CxC', equity_call: 'Capital', wc: 'Línea de crédito', revaluation: 'Revaluación', iva: 'Determinación de IVA', inventory: 'Inventario', bank: 'Movimiento bancario' };

// ── Pólizas ──────────────────────────────────────────────────────────────
export async function journal(params) {
  const q = { from: params.from || '', to: params.to || '', type: params.type || '', source: params.source || '', q: params.q || '', status: params.status || '' };
  const rows = await api.get('/api/journal', { ...q, limit: 5000 });
  if (params.id) setTimeout(() => journalDetail(Number(params.id)), 0);
  const from = h('input', { class: 'input', type: 'date', value: q.from, 'aria-label': 'Desde' });
  const to = h('input', { class: 'input', type: 'date', value: q.to, 'aria-label': 'Hasta' });
  const type = h('select', { class: 'select', 'aria-label': 'Tipo' }, h('option', { value: '' }, 'Todos los tipos'), Object.entries(TYPE).map(([k, v]) => h('option', { value: k, selected: q.type === k }, v)));
  const src = h('select', { class: 'select', 'aria-label': 'Origen' }, h('option', { value: '' }, 'Todos los orígenes'), Object.entries(SOURCE).map(([k, v]) => h('option', { value: k, selected: q.source === k }, v)));
  const text = h('input', { class: 'input', type: 'search', value: q.q, placeholder: 'Folio o concepto', 'aria-label': 'Buscar póliza' });
  const apply = () => ctx.go(`polizas?${new URLSearchParams(Object.entries({ from: from.value, to: to.value, type: type.value, source: src.value, q: text.value }).filter(([, v]) => v))}`);
  text.addEventListener('keydown', (e) => e.key === 'Enter' && apply());
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Contabilidad', title: 'Pólizas', text: 'Libro diario. Las operaciones del sistema generan su póliza automáticamente; aquí se capturan las manuales. Nada contabilizado se borra: se cancela con su contrapartida.', actions: [can('contabilidad') ? btn('Nueva póliza', () => journalEditor(), { primary: true, icon: 'plus' }) : null].filter(Boolean) }),
    h('div', { class: 'toolbar' }, from, to, type, src, text, btn('Filtrar', apply, { small: true }), btn('Limpiar', () => ctx.go('polizas'), { small: true, ghost: true })),
    table({
      search: false,
      columns: [
        { k: 'date', l: 'Fecha', t: 'date' },
        { k: 'folio', l: 'Folio', t: 'code' },
        { k: 'type', l: 'Tipo', fmt: (r) => TYPE[r.type] },
        { k: 'concept', l: 'Concepto' },
        { k: 'source_type', l: 'Origen', fmt: (r) => SOURCE[r.source_type] || r.source_type },
        { k: 'total', l: 'Importe', t: 'money', sum: true },
        { k: 'status', l: 'Estado', t: 'badge' },
        { k: 'created_by', l: 'Usuario' },
      ],
      rows,
      exportName: 'Pólizas',
      onRow: (r) => journalDetail(r.id),
    }).el,
  );
}

async function journalDetail(id) {
  let j;
  try {
    j = await api.get(`/api/journal/${id}`);
  } catch (err) {
    return fail(err);
  }
  const td = j.lines.reduce((a, l) => a + l.debit, 0);
  const tc = j.lines.reduce((a, l) => a + l.credit, 0);
  drawer({
    title: `${j.folio} · ${j.concept}`,
    sub: `Póliza de ${TYPE[j.type]}`,
    wide: true,
    body: h(
      'div',
      null,
      dl([
        ['Fecha', date(j.date)],
        ['Origen', SOURCE[j.source_type] || j.source_type],
        ['Estado', badge(j.status)],
        ['Capturó', `${j.created_by} · ${date(j.created_at)}`],
        j.reversal_of ? ['Cancela a', h('a', { href: `#/polizas?id=${j.reversal_of}` }, `póliza #${j.reversal_of}`)] : null,
        j.reversed_by ? ['Cancelada por', h('a', { href: `#/polizas?id=${j.reversed_by}` }, `póliza #${j.reversed_by}`)] : null,
      ]),
      h('div', { class: 'section' }),
      table({
        search: false,
        columns: [
          { k: 'line_no', l: '#', t: 'num' },
          { k: 'account', l: 'Cuenta', t: 'code' },
          { k: 'account_name', l: 'Nombre' },
          { k: 'cost_center', l: 'Centro', t: 'code' },
          { k: 'cost_code', l: 'Código', t: 'code' },
          { k: 'description', l: 'Descripción' },
          { k: 'debit', l: 'Cargo', t: 'money', sum: true },
          { k: 'credit', l: 'Abono', t: 'money', sum: true },
          { k: 'amount_fc', l: 'Moneda ext.', fmt: (l) => (l.currency !== 'MXN' && l.amount_fc != null ? `${money(l.amount_fc, { cur: l.currency })} @ ${Number(l.fx_rate).toFixed(4)}` : '') },
          { k: 'cfdi_uuid', l: 'CFDI', fmt: (l) => (l.cfdi_uuid ? h('span', { class: 'mono', title: l.cfdi_uuid }, `${l.cfdi_uuid.slice(0, 8)}…`) : '') },
        ],
        rows: j.lines,
      }).el,
      h('p', { class: td === tc ? 'good' : 'bad' }, td === tc ? `Cuadra: cargos = abonos = ${money(td)}` : `No cuadra: ${money(td)} ≠ ${money(tc)}`),
    ),
    actions: [
      j.status === 'borrador' && can('contabilidad') ? { label: 'Descartar borrador', danger: true, onClick: async (c) => (await confirmBox('Descartar', '¿Eliminar este borrador?', { danger: true, label: 'Descartar' })) && (await run(() => api.post(`/api/journal/${j.id}/reverse`, {}), 'Borrador descartado.'), c(), ctx.reload()) } : null,
      j.status === 'borrador' && can('contabilidad') ? { label: 'Contabilizar', primary: true, onClick: async (c) => (await run(() => api.post(`/api/journal/${j.id}/post`, {}), 'Póliza contabilizada.'), c(), ctx.reload()) } : null,
      j.status === 'contabilizada' && !j.reversal_of && can('contabilidad')
        ? {
            label: 'Cancelar con contrapartida',
            danger: true,
            onClick: async (c) => {
              const ok = await actionForm({ title: `Cancelar ${j.folio}`, intro: 'Se genera una póliza espejo. Si la póliza viene de un documento (venta, pago, factura), revisa también el documento.', fields: [{ k: 'date', l: 'Fecha de la cancelación', t: 'date', req: true, def: today() }, { k: 'reason', l: 'Motivo', t: 'textarea', req: true }], submit: 'Cancelar póliza', onSubmit: (v) => run(() => api.post(`/api/journal/${j.id}/reverse`, v), 'Póliza cancelada.') });
              if (ok) (c(), ctx.reload());
            },
          }
        : null,
      { label: 'Imprimir', onClick: () => window.print() },
      { label: 'Cerrar', onClick: (c) => c() },
    ].filter(Boolean),
  });
}

function journalEditor() {
  const accs = accountOptions();
  const codes = codeOptions();
  const ccs = ccOptions();
  const lines = [];
  const tbody = h('tbody');
  const totals = h('div', { class: 'toolbar', style: { marginTop: '10px' } });
  const head = {
    date: h('input', { class: 'input', type: 'date', value: today() }),
    type: h('select', { class: 'select' }, Object.entries(TYPE).map(([k, v]) => h('option', { value: k, selected: k === 'D' }, v))),
    concept: h('input', { class: 'input', placeholder: 'Concepto de la póliza' }),
  };
  const sel = (opts, empty) => h('select', { class: 'select' }, h('option', { value: '' }, empty), opts.map(([v, l]) => h('option', { value: v }, l)));
  const recalc = () => {
    let d = 0;
    let c = 0;
    for (const l of lines) {
      try {
        d += parseMoney(l.debit.value) || 0;
        c += parseMoney(l.credit.value) || 0;
      } catch {}
    }
    totals.replaceChildren(h('span', null, 'Cargos ', h('b', null, money(d))), h('span', null, ' · Abonos ', h('b', null, money(c))), h('span', { class: d === c && d > 0 ? 'good' : 'bad' }, d === c && d > 0 ? ' · Cuadra' : ` · Diferencia ${money(d - c)}`), h('span', { class: 'grow' }), btn('Agregar línea', addLine, { small: true, icon: 'plus' }));
  };
  function addLine() {
    const l = { account: sel(accs, 'Cuenta…'), cc: sel(ccs, 'Centro'), code: sel(codes, 'Código de costo'), desc: h('input', { class: 'input', placeholder: 'Descripción' }), debit: h('input', { class: 'input num', inputmode: 'decimal', placeholder: '0.00' }), credit: h('input', { class: 'input num', inputmode: 'decimal', placeholder: '0.00' }) };
    l.debit.addEventListener('input', recalc);
    l.credit.addEventListener('input', recalc);
    l.code.addEventListener('change', () => {
      const cc = (L.data.cost_codes || []).find((x) => x.code === l.code.value);
      if (cc) {
        l.cc.value = cc.cost_center;
        if (!l.account.value) l.account.value = cc.account;
      }
    });
    const tr = h('tr', null, h('td', { style: { minWidth: '220px' } }, l.account), h('td', null, l.code), h('td', null, l.cc), h('td', null, l.desc), h('td', { style: { width: '130px' } }, l.debit), h('td', { style: { width: '130px' } }, l.credit), h('td', null, h('button', { class: 'btn btn--ghost btn--icon', 'aria-label': 'Quitar línea', onclick: () => (tr.remove(), lines.splice(lines.indexOf(l), 1), recalc()) }, icon('x'))));
    lines.push(l);
    tbody.append(tr);
    recalc();
  }
  addLine();
  addLine();
  const save = (draft) => async (c) => {
    try {
      const body = {
        date: head.date.value,
        type: head.type.value,
        concept: head.concept.value,
        draft,
        lines: lines.map((l) => ({ account: l.account.value, cost_center: l.cc.value || null, cost_code: l.code.value || null, description: l.desc.value || null, debit: parseMoney(l.debit.value) || 0, credit: parseMoney(l.credit.value) || 0 })).filter((l) => l.account || l.debit || l.credit),
      };
      const r = await api.post('/api/journal', body);
      toast(draft ? 'Borrador guardado.' : 'Póliza contabilizada.');
      c();
      ctx.go(`polizas?id=${r.id}`);
    } catch (err) {
      fail(err);
    }
  };
  drawer({
    title: 'Nueva póliza',
    sub: 'Captura manual',
    wide: true,
    body: h(
      'div',
      null,
      h('div', { class: 'form' }, h('div', { class: 'field' }, h('label', null, 'Fecha'), head.date), h('div', { class: 'field' }, h('label', null, 'Tipo'), head.type), h('div', { class: 'field full' }, h('label', null, 'Concepto'), head.concept)),
      h('div', { class: 'section table-wrap lines-editor' }, h('table', { class: 't' }, h('thead', null, h('tr', null, ['Cuenta', 'Código de costo', 'Centro', 'Descripción', 'Cargo', 'Abono', ''].map((x) => h('th', null, x)))), tbody)),
      totals,
      h('p', { class: 'muted' }, 'Las cuentas de gasto piden centro de costo: al elegir el código de costo se llena solo. Las pólizas en borrador no afectan los reportes.'),
    ),
    actions: [
      { label: 'Cancelar', onClick: (c) => c() },
      { label: 'Guardar borrador', onClick: save(true) },
      { label: 'Contabilizar', primary: true, onClick: save(false) },
    ],
  });
}

// ── Balanza y mayor ──────────────────────────────────────────────────────
export async function trial(params) {
  const from = params.from || `${today().slice(0, 4)}-01-01`;
  const to = params.to || today();
  const tb = await api.get('/api/reports/trial', { from, to });
  const fi = h('input', { class: 'input', type: 'date', value: from, 'aria-label': 'Desde' });
  const ti = h('input', { class: 'input', type: 'date', value: to, 'aria-label': 'Hasta' });
  const ok = tb.totals.debit === tb.totals.credit && tb.totals.closing === 0;
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Contabilidad', title: 'Balanza de comprobación', text: 'Saldo inicial, movimientos del período y saldo final por cuenta. Saldo positivo = deudor; negativo = acreedor.' }),
    h('div', { class: 'toolbar' }, fi, ti, btn('Aplicar', () => ctx.go(`balanza?from=${fi.value}&to=${ti.value}`), { small: true }), btn('Libro contable completo (Excel)', () => run(() => import('../api.js').then((m) => m.download('GET', '/api/export/libro.xlsx', null, 'libro.xlsx'))), { small: true, ghost: true, icon: 'download' })),
    h('div', { class: `banner ${ok ? 'banner--info' : 'banner--bad'}` }, icon(ok ? 'check' : 'alert', 'alert__icon'), h('div', null, ok ? `Cuadra: cargos ${money(tb.totals.debit)} = abonos ${money(tb.totals.credit)}.` : `No cuadra: cargos ${money(tb.totals.debit)} · abonos ${money(tb.totals.credit)}.`)),
    table({
      columns: [
        { k: 'code', l: 'Cuenta', t: 'code' },
        { k: 'name', l: 'Nombre' },
        { k: 'type', l: 'Tipo' },
        { k: 'opening', l: 'Saldo inicial', t: 'money' },
        { k: 'debit', l: 'Cargos', t: 'money' },
        { k: 'credit', l: 'Abonos', t: 'money' },
        { k: 'closing', l: 'Saldo final', t: 'money' },
      ],
      rows: tb.rows,
      exportName: `Balanza ${from} a ${to}`,
      rowClass: (r) => (r.postable ? (r.parent ? 'indent' : '') : 'sub'),
      onRow: (r) => ctx.go(`mayor?cuenta=${r.code}&from=${from}&to=${to}`),
      pageSize: 500,
    }).el,
  );
}

export async function ledgerView(params) {
  const accs = (L.data.accounts || []).filter((a) => a.active);
  const code = params.cuenta || '1010';
  const from = params.from || '';
  const to = params.to || '';
  const d = await api.get('/api/reports/ledger', { account: code, from: from || undefined, to: to || undefined });
  const sel = h('select', { class: 'select', 'aria-label': 'Cuenta' }, accs.map((a) => h('option', { value: a.code, selected: a.code === code }, `${a.code} · ${a.name}`)));
  const fi = h('input', { class: 'input', type: 'date', value: from, 'aria-label': 'Desde' });
  const ti = h('input', { class: 'input', type: 'date', value: to, 'aria-label': 'Hasta' });
  const go = () => ctx.go(`mayor?cuenta=${sel.value}${fi.value ? `&from=${fi.value}` : ''}${ti.value ? `&to=${ti.value}` : ''}`);
  sel.addEventListener('change', go);
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Contabilidad', title: 'Libro mayor', text: `${d.account.code} · ${d.account.name} · naturaleza ${d.account.nature === 'D' ? 'deudora' : 'acreedora'}${d.account.sat_code ? ` · agrupador SAT ${d.account.sat_code}` : ''}` }),
    h('div', { class: 'toolbar' }, sel, fi, ti, btn('Aplicar', go, { small: true })),
    h('div', { class: 'grid g4' }, kpi('Saldo inicial', money(d.opening)), kpi('Cargos', money(d.lines.reduce((a, l) => a + l.debit, 0))), kpi('Abonos', money(d.lines.reduce((a, l) => a + l.credit, 0))), kpi('Saldo final', money(d.closing))),
    h(
      'div',
      { class: 'section' },
      table({
        columns: [
          { k: 'date', l: 'Fecha', t: 'date' },
          { k: 'folio', l: 'Póliza', t: 'code' },
          { k: 'concept', l: 'Concepto' },
          { k: 'description', l: 'Descripción' },
          { k: 'cost_code', l: 'Código', t: 'code' },
          { k: 'debit', l: 'Cargo', t: 'money', sum: true },
          { k: 'credit', l: 'Abono', t: 'money', sum: true },
          { k: 'balance', l: 'Saldo', t: 'money' },
        ],
        rows: d.lines,
        exportName: `Mayor ${code}`,
        onRow: (l) => ctx.go(`polizas?id=${l.journal_id}`),
      }).el,
    ),
  );
}

export async function chart() {
  const p = await crudPage('accounts', { defaults: { nature: 'D', type: 'gasto', postable: 1, active: 1 } });
  return h('div', null, pageHead({ eyebrow: 'Contabilidad', title: 'Catálogo de cuentas', text: 'Basado en el COA del libro 03 y ampliado con las subcuentas fiscales mexicanas. El código agrupador del SAT está a nivel de grupo y debe validarlo el contador contra la contabilidad legal (Anexo 24).' }), p.el);
}

export async function costCenters() {
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Contabilidad', title: 'Centros y códigos de costo', text: 'Formato [Departamento]-[Categoría]-[Secuencia]: toda OC, factura y compromiso lleva su código. Cada código apunta a una cuenta y a un centro de costo.' }),
    tabs(
      [
        { k: 'codes', l: 'Códigos de costo' },
        { k: 'cc', l: 'Centros de costo' },
      ],
      async (k, body) => body.replaceChildren((await crudPage(k === 'cc' ? 'cost_centers' : 'cost_codes', { defaults: { active: 1 } })).el),
    ),
  );
}

export async function periods() {
  const rows = await api.get('/api/reports/periods');
  const reload = () => ctx.reload();
  const canClose = ['admin', 'contador'].includes(ctx.me.role);
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Contabilidad', title: 'Cierre de períodos', text: 'Un mes cerrado no acepta pólizas con esa fecha. Cierra después de conciliar bancos, determinar el IVA y revisar la balanza. Solo Dirección reabre, con motivo.' }),
    table({
      search: false,
      columns: [
        { k: 'm', l: 'Período', fmt: (r) => month(r.m) },
        { k: 'n', l: 'Pólizas', t: 'num' },
        { k: 'drafts', l: 'Borradores', t: 'num' },
        { k: 'status', l: 'Estado', t: 'badge' },
        { k: 'closed_by', l: 'Cerró' },
        {
          k: '_a',
          l: '',
          nosort: true,
          fmt: (r) =>
            r.status === 'abierto' && canClose
              ? btn('Cerrar período', async () => (await confirmBox(`Cerrar ${month(r.m)}`, 'Después no se podrán registrar pólizas con fecha de este mes.')) && (await run(() => api.action('period.close', { period: r.m }), 'Período cerrado.'), reload()), { small: true })
              : r.status === 'cerrado' && isAdmin()
                ? btn('Reabrir', async () => (await actionForm({ title: `Reabrir ${month(r.m)}`, fields: [{ k: 'reason', l: 'Motivo', t: 'textarea', req: true }], submit: 'Reabrir', onSubmit: (v) => run(() => api.action('period.reopen', { period: r.m, ...v }), 'Período reabierto.') })) && reload(), { small: true, ghost: true })
                : '',
        },
      ],
      rows,
      empty: 'Aún no hay pólizas.',
    }).el,
  );
}

// ── Fiscal ───────────────────────────────────────────────────────────────
const TAX_ACCOUNT = { IVA: '2028', 'ISR retenciones': '2023', 'IVA retenido': '2024', 'ISR residentes extranjero': '2025', ISN: '2027', 'Espectáculos públicos': '2026' };
export async function iva() {
  const d = await api.get('/api/reports/iva');
  const reload = () => ctx.reload();
  const cur = d.periods[0];
  const pendingFilings = d.filings.filter((f) => f.status === 'pendiente');
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Fiscal', title: 'IVA y declaraciones', text: 'IVA en flujo de efectivo: el trasladado se causa al cobrar y el acreditable al pagar (con CFDI). La determinación mensual cancela ambos contra el IVA por pagar o a favor y genera las declaraciones de retenciones del mes. Vencen el día 17 del mes siguiente.' }),
    h('div', { class: 'banner banner--info' }, icon('info', 'alert__icon'), h('div', null, h('b', null, 'Tasas de planeación. '), ctx.meta.settings.tax.note)),
    cur ? h('div', { class: 'grid g4' }, kpi(`IVA trasladado ${month(cur.period)}`, money(cur.trasladado)), kpi('IVA acreditable', money(cur.acreditable)), kpi('Neto', money(cur.neto), cur.neto > 0 ? 'a pagar' : 'a favor'), kpi('Declaraciones pendientes', num(pendingFilings.length), mill(pendingFilings.reduce((a, f) => a + f.amount, 0)))) : null,
    h(
      'div',
      { class: 'section' },
      tabs(
        [
          { k: 'iva', l: 'IVA por mes' },
          { k: 'decl', l: 'Declaraciones y pagos', count: d.filings.length },
        ],
        async (k, body) => {
          if (k === 'iva')
            body.replaceChildren(
              table({
                search: false,
                columns: [
                  { k: 'period', l: 'Mes', fmt: (r) => month(r.period) },
                  { k: 'trasladado', l: 'Trasladado cobrado', t: 'money', sum: true },
                  { k: 'acreditable', l: 'Acreditable pagado', t: 'money', sum: true },
                  { k: 'neto', l: 'Neto', t: 'money', sum: true },
                  { k: 'retenido', l: 'IVA retenido', t: 'money', sum: true },
                  { k: 'noCobrado', l: 'Trasladado no cobrado (mov.)', t: 'money' },
                  { k: 'pendiente', l: 'Acreditable pendiente (mov.)', t: 'money' },
                  { k: 'determined', l: 'Determinación', fmt: (r) => (r.determined ? h('a', { href: `#/polizas?id=${r.determined.id}` }, r.determined.folio) : badge('pendiente', 'warn')) },
                  { k: '_a', l: '', nosort: true, fmt: (r) => (!r.determined && can('fiscal') ? btn('Determinar', async () => (await confirmBox(`Determinar IVA ${month(r.period)}`, `Trasladado ${money(r.trasladado)} − acreditable ${money(r.acreditable)} = ${money(r.neto)} ${r.neto >= 0 ? 'por pagar' : 'a favor'}.\nTambién se generan las declaraciones de retenciones del mes.`)) && (await run(() => api.action('iva.determine', { period: r.period }), 'IVA determinado.'), reload()), { small: true, primary: true }) : '') },
                ],
                rows: d.periods,
                exportName: 'IVA mensual',
              }).el,
            );
          else {
            const p = await crudPage('tax_filings', {
              columns: [
                { k: 'period', l: 'Período', fmt: (r) => month(r.period) },
                { k: 'tax', l: 'Impuesto' },
                { k: 'amount', l: 'Importe', t: 'money', sum: true },
                { k: 'due_date', l: 'Vence', t: 'date' },
                { k: 'filed_date', l: 'Presentada', t: 'date' },
                { k: 'status', l: 'Estado', t: 'badge' },
                { k: '_a', l: '', nosort: true, fmt: (r) => (r.status === 'pendiente' && r.amount > 0 && (can('fiscal') || can('compras')) ? btn('Solicitar pago', async (e) => (e.stopPropagation(), (await requestPayment({ payee_type: 'impuesto', account: TAX_ACCOUNT[r.tax] || '2028', amount: r.amount, description: `${r.tax} ${r.period}`, date: r.due_date })) && reload()), { small: true }) : '') },
              ],
            });
            body.replaceChildren(p.el);
          }
        },
      ),
    ),
  );
}

export async function cfdi() {
  const p = await crudPage('cfdi', { defaults: { direction: 'recibido', status: 'vigente' } });
  return h('div', null, pageHead({ eyebrow: 'Fiscal', title: 'CFDI', text: 'Registro de comprobantes emitidos (patrocinios, ventas facturadas) y recibidos (proveedores). Se llena solo al capturar UUIDs en facturas; el timbrado lo hace tu PAC o el portal del SAT.' }), p.el);
}

