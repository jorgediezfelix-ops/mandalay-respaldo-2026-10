// Egresos: presupuesto, compras, facturas, pagos, artistas, permisos y proveedores.
import { approvePayment, approvePO, approveTransfer, rejectPayment, releasePayment, requestPayment } from '../actions.js';
import { api } from '../api.js';
import { budgetBars } from '../charts.js';
import { crudPage, editEntity, entityColumns } from '../crud.js';
import { can, ctx, isAdmin } from '../ctx.js';
import { actionForm, badge, btn, card, confirmBox, date, dl, drawer, fail, h, icon, kpi, meter, mill, money, num, pageHead, pct, run, seg, table, tabs, today, toast } from '../ui.js';

// ── Presupuesto vs real ──────────────────────────────────────────────────
export async function budget(params) {
  const scenario = params.scenario || ctx.meta.settings.scenario;
  const [b, raw] = await Promise.all([api.get('/api/reports/bva', { scenario }), api.get('/api/budget', { scenario })]);
  const reload = () => ctx.reload();
  const scen = Object.entries(ctx.meta.settings.scenarios).map(([k, v]) => [k, v.name]);
  const editLine = (r) => {
    const line = raw.lines.find((l) => l.name === r.name);
    drawer({
      title: r.name,
      sub: `Presupuesto · escenario ${ctx.meta.settings.scenarios[scenario]?.name}`,
      body: h(
        'div',
        null,
        dl([
          ['Centro de costo', r.cost_center || '—'],
          ['Responsable', r.owner || '—'],
          ['Presupuesto original', money(r.original)],
          ['Transferencias aprobadas', money(r.transfers)],
          ['Presupuesto vigente', money(r.budget)],
          ['Real', money(r.actual)],
          ['Comprometido (OCs y contratos)', money(r.committed)],
          ['Por ejercer', `${money(r.etc)}${r.etcOverride ? ' (capturado)' : ' (automático)'}`],
          ['Pronóstico al cierre', money(r.fac)],
          ['Variación', h('span', { class: r.variance < 0 ? 'bad' : 'good' }, `${money(r.variance)} (${pct(r.variancePct)})`)],
          ['Nota', r.etcNote || '—'],
        ]),
      ),
      actions: [
        can('presupuesto')
          ? {
              label: 'Ajustar "por ejercer"',
              onClick: async (c) => {
                const ok = await actionForm({
                  title: 'Estimado por ejercer (ETC)',
                  intro: 'Lo que falta gastar (o cobrar) después de lo real y lo comprometido. Déjalo vacío para volver al cálculo automático.',
                  fields: [
                    { k: 'etc', l: 'Por ejercer', t: 'money' },
                    { k: 'note', l: 'Justificación', t: 'textarea' },
                  ],
                  values: { etc: r.etcOverride ? r.etc : null, note: r.etcNote },
                  onSubmit: (v) => run(() => api.put('/api/budget/etc', { line_name: r.name, etc: v.etc, note: v.note }), 'Pronóstico actualizado.'),
                });
                if (ok) (c(), reload());
              },
            }
          : null,
        isAdmin() && line
          ? {
              label: 'Editar presupuesto original',
              onClick: async (c) => {
                const ok = await actionForm({ title: 'Presupuesto original', intro: 'Cambiar el presupuesto aprobado queda en la bitácora. Para mover recursos entre líneas usa una transferencia.', fields: [{ k: 'amount', l: 'Importe', t: 'money', req: true }], values: { amount: line.amount }, onSubmit: (v) => run(() => api.put(`/api/budget/line/${line.id}`, v), 'Presupuesto actualizado.') });
                if (ok) (c(), reload());
              },
            }
          : null,
        { label: 'Cerrar', primary: true, onClick: (c) => c() },
      ].filter(Boolean),
    });
  };
  const cols = (kind) => [
    { k: 'name', l: 'Línea' },
    { k: 'cost_center', l: 'Centro', t: 'code' },
    { k: 'budget', l: 'Presupuesto', t: 'money', sum: true },
    { k: 'actual', l: kind === 'ingreso' ? 'Real (incluye cobrado por anticipado)' : 'Real', t: 'money', sum: true },
    ...(kind === 'ingreso' ? [] : [{ k: 'committed', l: 'Comprometido', t: 'money', sum: true }]),
    { k: 'etc', l: 'Por ejercer', t: 'money', sum: true, fmt: (r) => h('span', { class: r.etcOverride ? 'gold' : '' }, money(r.etc)) },
    { k: 'fac', l: 'Pronóstico', t: 'money', sum: true },
    { k: 'variance', l: 'Variación', t: 'money', sum: true },
    { k: 'variancePct', l: 'Var %', t: 'pct', fmt: (r) => h('span', { class: r.variancePct < -0.05 ? 'bad' : r.variancePct > 0.05 ? 'good' : '' }, pct(r.variancePct)) },
  ];
  const rev = b.lines.filter((l) => l.kind === 'ingreso');
  const op = b.lines.filter((l) => l.kind === 'costo' && l.section === 'operativo');
  const fin = b.lines.filter((l) => l.section === 'financiero');
  const transfer = async () => {
    const names = b.lines.filter((l) => l.kind === 'costo').map((l) => l.name);
    const ok = await actionForm({
      title: 'Solicitar transferencia de presupuesto',
      intro: 'La aprueba Dirección. Usar más de 50% de la contingencia requiere el acta del Consejo (Master Plan).',
      fields: [
        { k: 'from_line', l: 'De la línea', t: 'select', options: names, req: true, def: 'Reserva de contingencia' },
        { k: 'to_line', l: 'A la línea', t: 'select', options: names, req: true },
        { k: 'amount', l: 'Importe', t: 'money', req: true },
        { k: 'reason', l: 'Motivo', t: 'textarea', req: true },
        { k: 'board_ref', l: 'Acta del Consejo (si aplica)' },
      ],
      onSubmit: (v) => run(() => api.post('/api/budget/transfer', v), 'Transferencia solicitada.'),
    });
    if (ok) (ctx.refreshNav(), reload());
  };
  return h(
    'div',
    null,
    pageHead({
      eyebrow: 'Egresos · control presupuestal',
      title: 'Presupuesto contra real',
      text: 'Pronóstico al cierre = real + comprometido + por ejercer. Una línea de costo arriba de 5% de su presupuesto requiere aprobación del Consejo.',
      actions: [seg(scen, scenario, (v) => ctx.go(`presupuesto?scenario=${v}`)), can('presupuesto') ? btn('Transferencia', transfer, { icon: 'fx' }) : null].filter(Boolean),
    }),
    h(
      'div',
      { class: 'grid g4' },
      kpi('Ingresos (pronóstico)', mill(b.revenue.fac), h('span', null, 'presupuesto ', mill(b.revenue.budget))),
      kpi('Costos operativos (pronóstico)', mill(b.opex.fac), h('span', null, 'presupuesto ', mill(b.opex.budget), ' · comprometido ', mill(b.opex.committed))),
      kpi('EBITDA (pronóstico)', mill(b.ebitda.fac), h('span', { class: b.ebitda.fac >= b.ebitda.budget ? 'good' : 'bad' }, `${b.ebitda.fac >= b.ebitda.budget ? '+' : ''}${mill(b.ebitda.fac - b.ebitda.budget)} vs presupuesto`)),
      kpi('Contingencia usada', pct(b.contingency.pct, 0), `${mill(b.contingency.used)} de ${mill(b.contingency.original)}`, meter(b.contingency.used, b.contingency.original || 1, { mark: (b.contingency.original || 0) * 0.5, tone: b.contingency.pct > 0.5 ? 'bad' : '' })),
    ),
    b.alerts.length ? h('div', { class: 'banner banner--bad section' }, icon('alert', 'alert__icon'), h('div', null, h('b', null, 'Líneas arriba de 5% del presupuesto: '), b.alerts.map((a) => `${a.line} (+${pct(a.pct)})`).join(' · '))) : null,
    h('div', { class: 'section' }, card('Ingresos', table({ search: false, columns: cols('ingreso'), rows: rev, onRow: editLine, exportName: 'Presupuesto ingresos' }).el, { flush: true })),
    h('div', { class: 'section' }, card('Costos operativos', table({ search: false, columns: cols('costo'), rows: op, onRow: editLine, exportName: 'Presupuesto costos' }).el, { flush: true })),
    h('div', { class: 'section' }, card('Debajo de EBITDA', table({ search: false, columns: cols('costo'), rows: fin, onRow: editLine }).el, { flush: true })),
    h('div', { class: 'grid g2 section' }, card('Costos: real y comprometido', budgetBars({ rows: op.filter((l) => l.budget > 0).map((l) => ({ label: l.name, actual: l.actual, committed: l.committed, budget: l.budget })) })), card(
      'Transferencias de presupuesto',
      table({
        search: false,
        columns: [
          { k: 'date', l: 'Fecha', t: 'date' },
          { k: 'from_line', l: 'De' },
          { k: 'to_line', l: 'A' },
          { k: 'amount', l: 'Importe', t: 'money', sum: true },
          { k: 'status', l: 'Estado', t: 'badge' },
          { k: 'approved_by', l: 'Aprobó' },
          { k: '_a', l: '', nosort: true, fmt: (r) => (r.status === 'solicitada' && isAdmin() && r.requested_by !== ctx.me.username ? btn('Aprobar', async () => (await approveTransfer(r)) && reload(), { small: true, primary: true }) : '') },
        ],
        rows: raw.transfers,
        empty: 'Sin transferencias.',
      }).el,
      { flush: true },
    )),
  );
}

// ── Compras ──────────────────────────────────────────────────────────────
const SOURCING = { 1: '1 cotización si el mercado lo permite', 2: '≥ 2 cotizaciones comparables', 3: 'RFQ formal, meta ≥ 3 propuestas', 4: 'RFP / evaluación competitiva', 5: 'RFP formal o adjudicación estratégica con benchmark independiente · Consejo' };
const bandOf = (mxn) => {
  const bands = ctx.meta.doa.bands || [];
  let i = 0;
  while (i < bands.length && mxn > bands[i]) i++;
  return i + 1;
};

export async function purchasing(params) {
  const pos = await api.get('/api/pos');
  const reload = () => ctx.reload();
  if (params.id) setTimeout(() => poDetail(pos.find((p) => String(p.id) === params.id), reload), 0);
  const newPO = async () => {
    const saved = await editEntity('pos', null, { defaults: { date: today(), currency: 'MXN', fx_rate: 1, quotes: 0 } });
    if (saved) {
      toast('OC creada en borrador. Agrega sus hitos de pago y envíala a aprobación.');
      ctx.go(`compras?id=${saved.id}`);
    }
  };
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Egresos · procure-to-pay', title: 'Compras y órdenes de compra', text: 'Requisición → cotizaciones → aprobación por monto → OC → recepción → factura (cruce triple) → pago. Ninguna factura debe saltarse el compromiso salvo excepción autorizada.', actions: [can('compras') ? btn('Nueva OC', newPO, { primary: true, icon: 'plus' }) : null].filter(Boolean) }),
    tabs(
      [
        { k: 'oc', l: 'Órdenes de compra', count: pos.length },
        { k: 'paquetes', l: 'Paquetes por contratar' },
      ],
      async (k, body) => {
        if (k === 'oc')
          body.replaceChildren(
            table({
              columns: [
                { k: 'folio', l: 'OC', t: 'code' },
                { k: 'date', l: 'Fecha', t: 'date' },
                { k: 'vendor', l: 'Proveedor' },
                { k: 'description', l: 'Descripción' },
                { k: 'cost_code', l: 'Código', t: 'code' },
                { k: 'currency', l: 'Moneda' },
                { k: 'total', l: 'Total', t: 'fc' },
                { k: 'invoiced', l: 'Facturado', t: 'fc' },
                { k: 'open', l: 'Por facturar', t: 'fc' },
                { k: 'band', l: 'Banda', t: 'num' },
                { k: 'status', l: 'Estado', t: 'badge' },
              ],
              rows: pos,
              exportName: 'Órdenes de compra',
              onRow: (r) => poDetail(r, reload),
            }).el,
          );
        else {
          const pk = await crudPage('packages', {
            columns: [
              ...entityColumns('packages', ['name', 'budget', 'cost_code']),
              { k: '_b', l: 'Política de compra', value: (r) => (r.budget ? bandOf(r.budget) : 0), fmt: (r) => (r.budget ? SOURCING[bandOf(r.budget)] : 'Por definir') },
              ...entityColumns('packages', ['window', 'status']),
            ],
          });
          body.replaceChildren(pk.el);
        }
      },
    ),
  );
}

function poDetail(po, reload) {
  if (!po) return;
  const approvals = JSON.parse(po.approvals || '[]');
  const rule = ctx.meta.doa.rules[po.band];
  const me = ctx.me.username;
  const act = (name, body, ok) => async (c) => {
    try {
      await run(() => api.action(name, { id: po.id, ...body }), ok);
      c();
      ctx.refreshNav();
      reload();
    } catch {}
  };
  drawer({
    title: `${po.folio} · ${po.description}`,
    sub: po.vendor,
    wide: true,
    body: h(
      'div',
      null,
      h('div', { class: 'grid g4' }, kpi('Total', money(po.total, { cur: po.currency })), kpi('Facturado', money(po.invoiced, { cur: po.currency })), kpi('Por facturar (comprometido)', money(po.open, { cur: po.currency })), kpi('Estado', badge(po.status))),
      h('div', { class: 'section' }, dl([['Código de costo', po.cost_code], ['Moneda / TC', `${po.currency} · ${po.fx_rate}`], ['Cotizaciones', `${po.quotes || 0} · ${SOURCING[po.band]}`], ['Justificación', po.sourcing], ['Regla de aprobación', rule?.text], ['Firmas', approvals.map((a) => `${a.name || a.user} (${date(a.at)})`).join(', ') || '—'], ['Acta del Consejo', po.board_ref], ['Contrato', po.contract_ref], ['Solicitó', po.requested_by]])),
      h('div', { class: 'section' }, h('div', { class: 'toolbar' }, h('h3', { style: { margin: 0 } }, 'Hitos de pago y recepción'), h('span', { class: 'grow' }), ['borrador', 'rechazada'].includes(po.status) && can('compras') ? btn('Agregar hito', async () => (await editEntity('po_milestones', null, { defaults: { po_id: po.id } })) && reload(), { small: true }) : null)),
      table({
        search: false,
        columns: [
          { k: 'name', l: 'Hito' },
          { k: 'pct', l: '%', t: 'pct' },
          { k: 'amount', l: 'Importe', t: 'fc', cur: po.currency, sum: true },
          { k: 'due_date', l: 'Fecha', t: 'date' },
          { k: 'received', l: 'Recibido', fmt: (r) => (r.received ? badge(`Recibido ${date(r.received_at)} · ${r.received_by}`, 'good') : badge('Pendiente', 'warn')) },
          { k: '_a', l: '', nosort: true, fmt: (r) => (!r.received && ['aprobada', 'emitida', 'recibida'].includes(po.status) && (can('compras') || can('contabilidad')) ? btn('Confirmar recepción', async () => (await confirmBox('Confirmar recepción', `¿El hito "${r.name}" se entregó a satisfacción? Habilita su facturación en el cruce triple.`)) && (await run(() => api.action('po.receive', { id: r.id }), 'Recepción registrada.'), reload()), { small: true }) : '') },
        ],
        rows: po.milestones,
        empty: 'Sin hitos. Agrega anticipo, avance y finiquito.',
      }).el,
    ),
    actions: [
      ['borrador', 'rechazada'].includes(po.status) && can('compras') ? { label: 'Editar', onClick: async (c) => (await editEntity('pos', await api.get(`/api/e/pos/${po.id}`))) && (c(), reload()) } : null,
      ['borrador', 'rechazada'].includes(po.status) && can('compras') ? { label: 'Enviar a aprobación', primary: true, onClick: act('po.submit', {}, 'OC enviada a aprobación.') } : null,
      po.status === 'por aprobar' && po.requested_by !== me ? { label: 'Aprobar', primary: true, onClick: async (c) => (await approvePO(po)) && (c(), reload()) } : null,
      po.status === 'por aprobar' && po.requested_by !== me ? { label: 'Rechazar', danger: true, onClick: act('po.status', { status: 'rechazada' }, 'OC rechazada.') } : null,
      po.status === 'aprobada' && can('compras') ? { label: 'Emitir al proveedor', primary: true, onClick: act('po.status', { status: 'emitida' }, 'OC emitida.') } : null,
      ['aprobada', 'emitida', 'recibida'].includes(po.status) && can('compras') ? { label: 'Cerrar OC', onClick: act('po.status', { status: 'cerrada' }, 'OC cerrada.') } : null,
      ['borrador', 'por aprobar', 'aprobada', 'emitida'].includes(po.status) && can('compras') ? { label: 'Cancelar OC', danger: true, onClick: act('po.status', { status: 'cancelada' }, 'OC cancelada.') } : null,
      { label: 'Cerrar', onClick: (c) => c() },
    ].filter(Boolean),
  });
}

// ── Facturas de proveedores ──────────────────────────────────────────────
export async function invoices() {
  const [rows, ap] = await Promise.all([api.get('/api/invoices'), api.get('/api/reports/aging', { kind: 'cxp' })]);
  const reload = () => ctx.reload();
  const postInv = async (r) => {
    try {
      await api.action('invoice.post', { id: r.id });
      toast('Factura contabilizada: provisión en CxP con IVA pendiente de acreditar.');
      reload();
    } catch (err) {
      if (err.status === 409 && ['admin', 'contador'].includes(ctx.me.role)) {
        const ok = await actionForm({
          title: 'Excepción al cruce triple',
          intro: h('div', null, h('b', null, err.message), h('p', null, 'Solo Contraloría o Dirección pueden autorizar la excepción. Queda registrada en la factura y en la bitácora.')),
          fields: [{ k: 'reason', l: 'Motivo de la excepción', t: 'textarea', req: true }],
          submit: 'Autorizar y contabilizar',
          onSubmit: (v) => run(() => api.action('invoice.post', { id: r.id, override: true, reason: v.reason }), 'Factura contabilizada con excepción.'),
        });
        if (ok) reload();
      } else fail(err);
    }
  };
  const requestPay = async (r) => {
    const ok = await actionForm({
      title: `Solicitar pago · ${r.vendor}`,
      intro: `Saldo ${money(r.balance, { cur: r.currency })} · en trámite ${money(r.pending, { cur: r.currency })}.`,
      fields: [
        { k: 'amount', l: `Importe (${r.currency}) — vacío = saldo`, t: 'money' },
        { k: 'date', l: 'Fecha programada', t: 'date', def: r.due_date || today() },
        { k: 'description', l: 'Concepto', full: true },
      ],
      values: { description: r.description },
      submit: 'Solicitar',
      onSubmit: (v) => run(() => api.action('payment.request', { payee_type: 'proveedor', invoice_id: r.id, ...v }), 'Pago solicitado.'),
    });
    if (ok) (ctx.refreshNav(), reload());
  };
  const newInvoice = async () => {
    const saved = await editEntity('vendor_invoices', null, { defaults: { date: today(), currency: 'MXN', fx_rate: 1 }, title: 'Capturar factura de proveedor' });
    if (saved) reload();
  };
  const cols = [
    { k: 'date', l: 'Fecha', t: 'date' },
    { k: 'vendor', l: 'Proveedor' },
    { k: 'folio', l: 'Folio', t: 'code' },
    { k: 'po_folio', l: 'OC', t: 'code' },
    { k: 'description', l: 'Concepto' },
    { k: 'cost_code', l: 'Código', t: 'code' },
    { k: 'total', l: 'Total', t: 'fc' },
    { k: 'balance', l: 'Saldo', t: 'fc' },
    { k: 'due_date', l: 'Vence', t: 'date' },
    { k: 'match', l: 'Cruce triple', value: (r) => r.match.status, fmt: (r) => (r.journal_id ? (r.notes || '').includes('EXCEPCIÓN') ? badge('excepción autorizada', 'serious') : badge('cuadra', 'good') : badge(r.match.status)) },
    { k: 'status', l: 'Estado', t: 'badge' },
    {
      k: '_a',
      l: '',
      nosort: true,
      fmt: (r) =>
        !r.journal_id && (can('compras') || can('contabilidad'))
          ? btn('Contabilizar', () => postInv(r), { small: true, primary: true })
          : r.journal_id && r.balance - r.pending > 0 && can('compras')
            ? btn('Solicitar pago', () => requestPay(r), { small: true })
            : '',
    },
  ];
  const open = async (r) => {
    const full = await api.get(`/api/e/vendor_invoices/${r.id}`);
    await editEntity('vendor_invoices', full, { onSaved: reload, extra: h('div', { class: 'section' }, dl([['Cruce triple', `${r.match.status} — ${r.match.text}`], ['Pagado', money(r.paid, { cur: r.currency })], ['En trámite', money(r.pending, { cur: r.currency })], r.journal_id ? ['Póliza', h('a', { href: `#/polizas?id=${r.journal_id}` }, 'Ver póliza')] : null])) });
  };
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Egresos · cuentas por pagar', title: 'Facturas de proveedores', text: 'Cada factura se contabiliza contra su OC y su recepción (cruce triple). Sin UUID de CFDI no se acredita el IVA. Las retenciones de personas físicas y extranjeros se registran al provisionar.', actions: [can('compras') ? btn('Capturar factura', newInvoice, { primary: true, icon: 'plus' }) : null].filter(Boolean) }),
    h('div', { class: 'grid g4' }, kpi('Por pagar (MXN)', mill(ap.total), `${ap.rows.length} facturas abiertas`), ...['Corriente', '1–30', '31–60'].map((bk) => kpi(`Vencido ${bk === 'Corriente' ? '(al corriente)' : `${bk} días`}`, mill(ap.totals[bk] || 0)))),
    h(
      'div',
      { class: 'section' },
      tabs(
        [
          { k: 'pend', l: 'Por contabilizar', count: rows.filter((r) => !r.journal_id).length },
          { k: 'open', l: 'Por pagar', count: rows.filter((r) => r.journal_id && r.balance > 0).length },
          { k: 'all', l: 'Todas', count: rows.length },
          { k: 'aging', l: 'Antigüedad de saldos' },
        ],
        (k, body) => {
          if (k === 'aging')
            body.replaceChildren(
              table({
                columns: [
                  { k: 'party', l: 'Proveedor' },
                  { k: 'doc', l: 'Factura', t: 'code' },
                  { k: 'date', l: 'Fecha', t: 'date' },
                  { k: 'due', l: 'Vence', t: 'date' },
                  { k: 'bucket', l: 'Antigüedad', fmt: (r) => badge(r.bucket, r.bucket === 'Corriente' ? 'good' : r.bucket === '1–30' ? 'warn' : 'bad') },
                  { k: 'amount', l: 'Saldo', t: 'fc' },
                  { k: 'mxn', l: 'Saldo MXN', t: 'money', sum: true },
                ],
                rows: ap.rows,
                exportName: 'Antigüedad CxP',
              }).el,
            );
          else body.replaceChildren(table({ columns: cols, rows: k === 'pend' ? rows.filter((r) => !r.journal_id) : k === 'open' ? rows.filter((r) => r.journal_id && r.balance > 0) : rows, exportName: 'Facturas de proveedores', onRow: open }).el);
        },
        rows.some((r) => !r.journal_id) ? 'pend' : 'open',
      ),
    ),
  );
}

// ── Pagos ────────────────────────────────────────────────────────────────
export async function payments() {
  const rows = await api.get('/api/payments');
  const reload = () => ctx.reload();
  const me = ctx.me.username;
  const cols = [
    { k: 'folio', l: 'Folio', t: 'code' },
    { k: 'payee_type', l: 'Tipo' },
    { k: 'payee', l: 'Beneficiario' },
    { k: 'description', l: 'Concepto' },
    { k: 'amount', l: 'Importe', t: 'fc' },
    { k: 'mxn', l: 'MXN', t: 'money', sum: true },
    { k: 'withholding', l: 'Retención', t: 'fc' },
    { k: 'bank', l: 'Cuenta', t: 'code' },
    { k: 'date', l: 'Fecha', t: 'date' },
    { k: 'status', l: 'Estado', t: 'badge' },
    {
      k: '_a',
      l: '',
      nosort: true,
      fmt: (r) =>
        r.requested_by === me && ['solicitado', 'aprobado'].includes(r.status)
          ? h('span', { class: 'muted' }, 'Solicitado por ti')
          : r.status === 'solicitado' && ctx.meta.roles[ctx.me.role].approve
            ? h('span', { style: { display: 'flex', gap: '6px' } }, btn('Aprobar', async () => (await approvePayment(r)) && reload(), { small: true, primary: true }), btn('Rechazar', async () => (await rejectPayment(r)) && reload(), { small: true, ghost: true }))
            : r.status === 'aprobado' && (ctx.meta.roles[ctx.me.role].release || ctx.me.role === 'admin')
              ? btn('Liberar', async () => (await releasePayment(r)) && reload(), { small: true, primary: true })
              : '',
    },
  ];
  const by = (s) => rows.filter((r) => r.status === s);
  const open = (r) =>
    drawer({
      title: `${r.folio} · ${r.payee || ''}`,
      sub: 'Pago',
      body: dl([
        ['Concepto', r.description],
        ['Importe', money(r.amount, { cur: r.currency })],
        ['Equivalente MXN', money(r.mxn)],
        ['Retención ISR', r.withholding ? money(r.withholding, { cur: r.currency }) : '—'],
        ['Regla', `Banda ${r.band}: ${r.rule}`],
        ['Solicitó', `${r.requested_by} · ${date(r.requested_at)}`],
        ['Firmas', JSON.parse(r.approvals || '[]').map((a) => `${a.name || a.user} (${date(a.at)})`).join(', ') || '—'],
        ['Liberó', r.released_by ? `${r.released_by} · ${date(r.released_at)}` : '—'],
        ['Cuenta', r.bank],
        ['Referencia', r.reference],
        ['Acta del Consejo', r.board_ref],
        r.journal_id ? ['Póliza', h('a', { href: `#/polizas?id=${r.journal_id}` }, 'Ver póliza')] : null,
      ]),
    });
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Egresos · tesorería', title: 'Pagos', text: 'Solicitud → aprobación según la banda de monto → liberación por Tesorería. No se paga a proveedores sin datos bancarios verificados ni a artistas sin clasificación fiscal.', actions: [can('compras') || can('contabilidad') || can('fiscal') ? btn('Pago de impuesto / otro', async () => (await requestPayment()) && reload(), { icon: 'plus' }) : null].filter(Boolean) }),
    tabs(
      [
        { k: 'solicitado', l: 'Por aprobar', count: by('solicitado').length },
        { k: 'aprobado', l: 'Por liberar', count: by('aprobado').length },
        { k: 'pagado', l: 'Pagados', count: by('pagado').length },
        { k: 'rechazado', l: 'Rechazados', count: by('rechazado').length },
        { k: 'todos', l: 'Todos', count: rows.length },
      ],
      (k, body) => body.replaceChildren(table({ columns: cols, rows: k === 'todos' ? rows : by(k), exportName: 'Pagos', onRow: open, empty: 'Sin pagos en este estado.' }).el),
      by('solicitado').length ? 'solicitado' : by('aprobado').length ? 'aprobado' : 'pagado',
    ),
  );
}

// ── Artistas ─────────────────────────────────────────────────────────────
export async function artists() {
  const rows = await api.get('/api/artists');
  const reload = () => ctx.reload();
  const contracted = rows.filter((r) => ['contratado', 'deal memo'].includes(r.status));
  const planning = rows.filter((r) => !['contratado', 'deal memo', 'cancelado'].includes(r.status));
  const s = (list, k) => list.reduce((a, r) => a + (r[k] || 0), 0);
  const fx = rows[0]?.fx || ctx.meta.settings.fx_plan;
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Egresos · talento', title: 'Artistas', text: 'Garantías en USD con calendario 20/30/50, retención ISR según memo fiscal y opción de gross-up. Los anticipos se registran como activo y pasan a gasto al liquidar al artista.', actions: [can('compras') ? btn('Nuevo artista', async () => (await editEntity('artists', null, { defaults: { status: 'planeacion', fx_plan: fx } })) && reload(), { icon: 'plus' }) : null].filter(Boolean) }),
    h('div', { class: 'banner' }, icon('lock', 'alert__icon'), h('div', null, h('b', null, 'Confidencial. '), 'El roster de planeación y sus honorarios son supuestos del modelo, no ofertas ni contratos. No se publican (el build del sitio los bloquea) y no se paga ningún anticipo sobre planeación.')),
    h('div', { class: 'grid g6' }, kpi('Contratados', num(contracted.length), `de ${rows.length} en el roster`), kpi('Garantías contratadas', money(s(contracted, 'fee_total_usd'), { cur: 'USD', dec: 0 }), `≈ ${mill(s(contracted, 'fee_mxn'))}`), kpi('Roster en planeación', money(s(planning, 'fee_usd'), { cur: 'USD', dec: 0 }), `${planning.length} actos sin contrato`), kpi('Pagado', money(s(rows, 'paid_usd'), { cur: 'USD', dec: 0 })), kpi('ISR retenido', money(s(rows, 'withheld_usd'), { cur: 'USD', dec: 0 })), kpi('Saldo por pagar', money(s(contracted, 'balance_usd'), { cur: 'USD', dec: 0 }), `TC ${fx}`)),
    h(
      'div',
      { class: 'section' },
      card(
        'Roster',
        table({
          columns: [
            { k: 'code', l: 'Clave', t: 'code' },
            { k: 'name', l: 'Artista' },
            { k: 'day', l: 'Día' },
            { k: 'tier', l: 'Nivel' },
            { k: 'status', l: 'Estado', t: 'badge' },
            { k: 'fee_usd', l: 'Planeación USD', t: 'fc', cur: 'USD', sum: true, sumCur: 'USD' },
            { k: 'contract_fee_usd', l: 'Contrato USD', t: 'fc', cur: 'USD', sum: true, sumCur: 'USD' },
            { k: 'withholding_pct', l: 'Retención', fmt: (r) => (r.withholding_pct === null ? badge('sin memo', 'warn') : pct(r.withholding_pct)) },
            { k: 'gross_up', l: 'Gross-up', fmt: (r) => (r.gross_up ? 'Sí' : 'No') },
            { k: 'paid_usd', l: 'Pagado USD', t: 'fc', cur: 'USD', sum: true, sumCur: 'USD' },
            { k: 'balance_usd', l: 'Saldo USD', t: 'fc', cur: 'USD', value: (r) => (['contratado', 'deal memo'].includes(r.status) ? r.balance_usd : 0), sum: true, sumCur: 'USD' },
            { k: 'settled', l: 'Liquidado', fmt: (r) => (r.settled ? badge('liquidado', 'good') : '—') },
          ],
          rows,
          exportName: 'Artistas',
          onRow: (r) => artistDetail(r, reload),
        }).el,
        { flush: true },
      ),
    ),
  );
}
function artistDetail(a, reload) {
  const contracted = ['contratado', 'deal memo'].includes(a.status);
  const d = drawer({
    title: a.name,
    sub: `${a.code} · ${a.day || ''} · ${a.world || ''}`,
    wide: true,
    body: h(
      'div',
      null,
      h('div', { class: 'grid g4' }, kpi('Garantía', money(a.fee_total_usd, { cur: 'USD' }), `≈ ${money(a.fee_mxn)}`), kpi('Pagado', money(a.paid_usd, { cur: 'USD' })), kpi('Retenido', money(a.withheld_usd, { cur: 'USD' })), kpi('Saldo', money(a.balance_usd, { cur: 'USD' }))),
      h('div', { class: 'section' }, dl([['Agencia / entidad', a.agency], ['Beneficiario del pago', a.vendor || h('span', { class: 'bad' }, 'Sin proveedor vinculado')], ['Residencia fiscal', a.tax_residence], ['Constancia de residencia', a.residency_cert ? 'Sí' : 'No'], ['Revisión de tratado', a.treaty_review], ['Retención ISR', a.withholding_pct === null ? h('span', { class: 'bad' }, 'Sin memo fiscal: no se puede pagar') : pct(a.withholding_pct)], ['Gross-up', a.gross_up ? 'Sí: el SPV absorbe la retención' : 'No'], ['Viaje y hospitalidad (presupuesto)', money(a.travel_budget)], ['Notas', a.notes]])),
      h('div', { class: 'section' }, h('h3', null, 'Calendario de pagos')),
      table({
        search: false,
        columns: [
          { k: 'kind', l: 'Concepto' },
          { k: 'pct', l: '%', t: 'pct' },
          { k: 'amount_usd', l: 'Importe USD', t: 'fc', cur: 'USD', sum: true, sumCur: 'USD' },
          { k: 'due_date', l: 'Vence', t: 'date' },
          { k: 'folio', l: 'Pago', t: 'code' },
          { k: 'withholding', l: 'Retenido', t: 'fc', cur: 'USD' },
          { k: 'pay_status', l: 'Estado', fmt: (r) => badge(r.pay_status || r.status) },
          {
            k: '_a',
            l: '',
            nosort: true,
            fmt: (r) =>
              h(
                'span',
                { style: { display: 'flex', gap: '6px' } },
                !r.payment_id && contracted && can('compras') ? btn('Solicitar pago', async () => (await run(() => api.action('payment.request', { payee_type: 'artista', artist_payment_id: r.id }), 'Pago solicitado.')) && (ctx.refreshNav(), d.close(), reload()), { small: true, primary: true }) : null,
                !r.payment_id && can('compras') ? btn('Editar', async () => (await editEntity('artist_payments', await api.get(`/api/e/artist_payments/${r.id}`))) && (d.close(), reload()), { small: true, ghost: true }) : null,
              ),
          },
        ],
        rows: a.payments,
      }).el,
    ),
    actions: [
      can('compras') ? { label: 'Agregar pago', onClick: async (c) => (await editEntity('artist_payments', null, { defaults: { artist_id: a.id, kind: 'Bono / backend' } })) && (c(), reload()) } : null,
      contracted && !a.settled && can('contabilidad') ? { label: 'Liquidar (anticipos → gasto)', onClick: async (c) => (await confirmBox('Liquidar artista', 'Después de la presentación, los anticipos pagados pasan de activo a gasto (garantías de artistas).')) && (await run(() => api.action('artist.settle', { id: a.id, date: today() }), 'Artista liquidado.'), c(), reload()) } : null,
      { label: 'Editar artista', onClick: async (c) => (await editEntity('artists', await api.get(`/api/e/artists/${a.id}`))) && (c(), reload()) },
      { label: 'Cerrar', primary: true, onClick: (c) => c() },
    ].filter(Boolean),
  });
}

// ── Permisos y seguros ───────────────────────────────────────────────────
export async function permits() {
  const rows = await api.get('/api/permits');
  const reload = () => ctx.reload();
  const active = rows.filter((r) => r.status !== 'no aplica');
  const crit = active.filter((r) => r.criticality === 'Crítico');
  const payFee = async (r) => {
    const ok = await actionForm({
      title: `Pago de derechos · ${r.name}`,
      intro: `Determinado ${money(r.fee_quoted)} · pagado ${money(r.fee_paid)}. Va a la cuenta 5905 (sin IVA).`,
      fields: [
        { k: 'amount', l: 'Importe (vacío = pendiente)', t: 'money' },
        { k: 'date', l: 'Fecha programada', t: 'date', def: r.due_date || today() },
      ],
      submit: 'Solicitar pago',
      onSubmit: (v) => run(() => api.action('payment.request', { payee_type: 'permiso', permit_id: r.id, ...v }), 'Pago solicitado.'),
    });
    if (ok) (ctx.refreshNav(), reload());
  };
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Egresos · cumplimiento', title: 'Permisos y seguros', text: 'Matriz de permisos del libro 05 con sus derechos. No se estima un derecho como pagado hasta tener la determinación y el recibo oficial.' }),
    h('div', { class: 'grid g4' }, kpi('Permisos aplicables', num(active.length)), kpi('Aprobados', `${active.filter((r) => r.status === 'aprobado').length} de ${active.length}`, null, meter(active.filter((r) => r.status === 'aprobado').length, active.length || 1)), kpi('Críticos pendientes', num(crit.filter((r) => r.status !== 'aprobado').length)), kpi('Derechos pagados', mill(rows.reduce((a, r) => a + r.fee_paid, 0)), `determinados ${mill(rows.reduce((a, r) => a + (r.fee_quoted || 0), 0))}`)),
    h(
      'div',
      { class: 'section' },
      tabs(
        [
          { k: 'permisos', l: 'Permisos', count: rows.length },
          { k: 'seguros', l: 'Seguros' },
        ],
        async (k, body) => {
          if (k === 'seguros') return body.replaceChildren((await crudPage('insurance')).el);
          body.replaceChildren(
            table({
              columns: [
                { k: 'code', l: 'Clave', t: 'code' },
                { k: 'name', l: 'Permiso' },
                { k: 'authority', l: 'Autoridad' },
                { k: 'criticality', l: 'Criticidad', fmt: (r) => badge(r.criticality, r.criticality === 'Crítico' ? 'bad' : r.criticality === 'Alto' ? 'serious' : 'warn') },
                { k: 'gate', l: 'Gate' },
                { k: 'status', l: 'Estado', t: 'badge' },
                { k: 'fee_quoted', l: 'Derecho', t: 'money', sum: true },
                { k: 'fee_paid', l: 'Pagado', t: 'money', sum: true },
                { k: 'due_date', l: 'Límite', t: 'date' },
                { k: '_a', l: '', nosort: true, fmt: (r) => (r.fee_quoted > r.fee_paid && can('compras') ? btn('Pagar derechos', () => payFee(r), { small: true }) : '') },
              ],
              rows,
              exportName: 'Matriz de permisos',
              onRow: async (r) => (await editEntity('permits', await api.get(`/api/e/permits/${r.id}`))) && reload(),
              toolbar: [can('compras') ? btn('Nuevo permiso', async () => (await editEntity('permits', null)) && reload(), { small: true, primary: true, icon: 'plus' }) : null],
            }).el,
          );
        },
      ),
    ),
  );
}

export async function vendors() {
  const p = await crudPage('vendors', { defaults: { residence: 'MX', currency: 'MXN', person_type: 'moral', active: 1 } });
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Egresos', title: 'Proveedores', text: 'Padrón con RFC, residencia fiscal, KYB y datos bancarios. Cualquier cambio de cuenta bancaria quita la verificación: hay que confirmarla por llamada antes de pagar (prevención de fraude).' }),
    p.el,
  );
}

