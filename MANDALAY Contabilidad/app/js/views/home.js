// Panel ejecutivo y bandeja de aprobaciones.
import { approvePayment, approvePO, approveTransfer, rejectPayment, releasePayment } from '../actions.js';
import { api } from '../api.js';
import { budgetBars, lineChart } from '../charts.js';
import { ctx, isAdmin } from '../ctx.js';
import { badge, btn, card, compact, date, shortDate, h, icon, kpi, meter, mill, money, num, pct, statRow, table, tabs } from '../ui.js';

const ALERT_ICON = { critical: 'alert', serious: 'alert', warning: 'info' };

export async function dashboard() {
  const d = await api.get('/api/reports/dashboard');
  const scen = ctx.meta.settings.scenarios[d.scenario]?.name || d.scenario;
  const e = d.bva.ebitda;
  const diff = e.fac - e.budget;
  const margin = d.bva.revenue.fac ? e.fac / d.bva.revenue.fac : 0;
  const hero = h(
    'div',
    { class: 'hero' },
    h(
      'div',
      { class: 'card' },
      h('div', { class: 'eyebrow' }, `Resultado proyectado del evento · escenario ${scen}`),
      h('div', { class: 'hero__num' }, mill(e.fac)),
      h('div', { class: 'hero__sub' }, 'EBITDA al cierre (real + comprometido + por ejercer). Presupuesto ', h('b', null, mill(e.budget)), ' · ', h('b', { class: diff >= 0 ? 'good' : 'bad' }, `${diff >= 0 ? '+' : ''}${mill(diff)}`), ` (${pct(e.budget ? diff / e.budget : 0)})`),
      h('div', { style: { marginTop: '16px' } }, statRow('Ingresos pronosticados', `${mill(d.bva.revenue.fac)} de ${mill(d.bva.revenue.budget)}`), statRow('Costos pronosticados', `${mill(d.bva.opex.fac)} de ${mill(d.bva.opex.budget)}`), statRow('Margen EBITDA', pct(margin)), statRow('Contingencia usada', `${pct(d.bva.contingency.pct, 0)} de ${mill(d.bva.contingency.original)}`, d.bva.contingency.pct > 0.5 ? 'bad' : '')),
    ),
    card(
      'Alertas de control',
      d.alerts.length
        ? h('div', null, d.alerts.map((a) => h('div', { class: `alert alert--${a.level}` }, icon(ALERT_ICON[a.level] || 'info', 'alert__icon'), h('div', null, h('b', null, { critical: 'Crítica · ', serious: 'Seria · ', warning: 'Atención · ' }[a.level] || ''), a.text))))
        : h('div', { class: 'empty' }, icon('check'), ' Sin alertas: todo dentro de las reglas.'),
      { sub: `${d.alerts.length} activas` },
    ),
  );

  const t = d.tickets;
  const cap = t.mix.reduce((a, m) => a + (m.capacity || 0), 0);
  const kpis = h(
    'div',
    { class: 'grid g4 section' },
    kpi('Caja libre (sin cuentas restringidas)', mill(d.cash.unrestricted), h('span', null, 'Mínimo del Consejo ', h('b', null, mill(d.cash.min)), ' · total en bancos ', mill(d.cash.total)), meter(d.cash.unrestricted, Math.max(d.cash.unrestricted, d.cash.min * 4), { mark: d.cash.min, tone: d.cash.unrestricted < d.cash.min ? 'bad' : '' })),
    kpi('Boletos vendidos', num(t.sold), h('span', null, 'Equilibrio ', h('b', null, num(t.breakeven)), ' · modelo ', num(t.breakevenStated), ' · cupo ', num(cap)), meter(t.sold, cap || t.base, { mark: t.breakeven, tone: t.sold < t.breakeven ? 'warn' : '' })),
    kpi('Patrocinio en efectivo firmado', mill(d.sponsors.signedCash), h('span', null, 'Cobrado ', h('b', null, mill(d.sponsors.collected)), ' · Gate C exige ', mill(d.sponsors.gateC, 0)), meter(d.sponsors.signedCash, Math.max(d.sponsors.signedCash, 170e8), { mark: d.sponsors.gateC, tone: d.sponsors.signedCash < d.sponsors.gateC ? 'warn' : '' })),
    kpi(`IVA neto de ${d.iva.period}`, money(d.iva.neto), h('span', null, 'Trasladado ', h('b', null, compact(d.iva.trasladado)), ' − acreditable ', compact(d.iva.acreditable)), d.iva.determined ? badge(`Determinado ${d.iva.determined.folio}`, 'good') : badge('Por determinar', 'warn')),
  );

  const curve = d.curve;
  const charts = h(
    'div',
    { class: 'grid g2 section' },
    card(
      'Boletos vendidos acumulados',
      curve.length ? lineChart({ labels: curve.map((c) => c.date), series: [{ name: 'Boletos acumulados', values: curve.map((c) => c.cumQty) }], refs: [{ value: t.breakeven, label: `Equilibrio ${num(t.breakeven)}` }], fmt: (v) => num(v), labelFmt: date, axisFmt: shortDate }) : h('div', { class: 'empty' }, 'Aún no hay ventas de boletos.'),
      { sub: 'contra el punto de equilibrio' },
    ),
    card(
      'Caja libre — próximas 13 semanas',
      lineChart({ labels: d.cash13.map((w) => w.start), series: [{ name: 'Caja al cierre de la semana', values: d.cash13.map((w) => w.closing) }], refs: [{ value: d.cash.min, label: `Liquidez mínima ${mill(d.cash.min, 0)}` }], labelFmt: date, axisFmt: shortDate }),
      { sub: 'cobros y pagos programados', actions: [btn('Ver detalle', () => ctx.go('flujo'), { small: true, ghost: true })] },
    ),
  );

  const lines = d.bva.lines.filter((l) => l.kind === 'costo' && l.section === 'operativo' && l.budget > 0).sort((a, b) => b.budget - a.budget);
  const lower = h(
    'div',
    { class: 'grid g2 section' },
    card('Costos: real y comprometido contra presupuesto', budgetBars({ rows: lines.map((l) => ({ label: l.name, actual: l.actual, committed: l.committed, budget: l.budget, extra: [{ color: 'var(--fg3)', label: 'Pronóstico', value: compact(l.fac) }] })) }), { actions: [btn('Presupuesto', () => ctx.go('presupuesto'), { small: true, ghost: true })] }),
    h(
      'div',
      { class: 'grid', style: { alignContent: 'start' } },
      card(
        'Gates del proyecto',
        h('div', null, d.gates.map((g) => statRow(`${g.gate} · ${g.stage} (${g.target})`, badge(g.status)))),
        { sub: 'Control Maestro' },
      ),
      card('Permisos', h('div', null, statRow('Aprobados', `${d.permits.ok || 0} de ${d.permits.n}`), meter(d.permits.ok || 0, d.permits.n || 1), statRow('Críticos en la matriz', num(d.permits.crit))), { actions: [btn('Ver matriz', () => ctx.go('permisos'), { small: true, ghost: true })] }),
      card('Exposición al dólar', h('div', null, statRow('Compromisos firmes por pagar', money(d.fx.firm, { cur: 'USD' })), statRow('Roster en planeación (sin contrato)', money(d.fx.planning, { cur: 'USD' })), statRow('Saldo en USD', money(d.fx.usdCash, { cur: 'USD' })), statRow(`Posición neta a ${d.fx.rate}`, money(d.fx.mxnAtRisk))), { sub: 'artistas y proveedores extranjeros' }),
    ),
  );

  const pend = d.approvals.payments;
  const pending = card(
    'Pagos en trámite',
    pend.length
      ? table({
          search: false,
          columns: [
            { k: 'folio', l: 'Folio', t: 'code' },
            { k: 'description', l: 'Concepto' },
            { k: 'mxn', l: 'Importe MXN', t: 'money' },
            { k: 'rule', l: 'Regla de aprobación' },
            { k: 'status', l: 'Estado', t: 'badge' },
          ],
          rows: pend,
          onRow: () => ctx.go('aprobaciones'),
        }).el
      : h('div', { class: 'empty' }, 'No hay pagos en trámite.'),
    { flush: true, actions: [btn('Ir a aprobaciones', () => ctx.go('aprobaciones'), { small: true })] },
  );

  const ev = d.event;
  return h(
    'div',
    null,
    h(
      'div',
      { class: 'page__head' },
      h('div', null, h('div', { class: 'eyebrow' }, ev.edition ? `Edición ${ev.edition}` : 'Edición inaugural'), h('h1', null, ev.name || 'MANDALAY Riviera Maya'), h('p', null, ev.start ? `Evento del ${date(ev.start)} al ${date(ev.end)}${ev.venue ? ` · ${ev.venue}` : ''}.` : 'Fechas y sede por definir. Los montos de presupuesto son los del modelo financiero del 29-Sep-2026.')),
      h('div', { class: 'page__actions' }, btn('Paquete del Consejo', () => ctx.go('consejo'), { icon: 'print' })),
    ),
    hero,
    kpis,
    charts,
    lower,
    h('div', { class: 'section' }, pending),
  );
}

export async function approvals() {
  const [pays, pos, budget] = await Promise.all([api.get('/api/payments'), api.get('/api/pos'), api.get('/api/budget')]);
  const me = ctx.me.username;
  const toApprove = pays.filter((p) => p.status === 'solicitado');
  const toRelease = pays.filter((p) => p.status === 'aprobado');
  const posPending = pos.filter((p) => p.status === 'por aprobar');
  const transfers = budget.transfers.filter((t) => t.status === 'solicitada');
  const reload = () => ctx.reload();
  const payCols = (extra) => [
    { k: 'folio', l: 'Folio', t: 'code' },
    { k: 'payee', l: 'Beneficiario' },
    { k: 'description', l: 'Concepto' },
    { k: 'amount', l: 'Importe', t: 'fc' },
    { k: 'mxn', l: 'MXN', t: 'money', sum: true },
    { k: 'band', l: 'Banda', fmt: (r) => `${r.band}` },
    { k: 'rule', l: 'Regla' },
    { k: 'approvals', l: 'Firmas', fmt: (r) => JSON.parse(r.approvals || '[]').map((a) => a.name || a.user).join(', ') || '—' },
    { k: 'requested_by', l: 'Solicitó' },
    extra,
  ];
  return h(
    'div',
    null,
    h('div', { class: 'page__head' }, h('div', null, h('div', { class: 'eyebrow' }, 'Matriz de facultades'), h('h1', null, 'Aprobaciones'), h('p', null, 'Quien solicita no aprueba ni libera. Las bandas por monto vienen del libro 03 (sección 22): hasta 250 mil, 1 M, 5 M, 15 M y más de 15 M con acta del Consejo.'))),
    tabs(
      [
        { k: 'aprobar', l: 'Pagos por aprobar', count: toApprove.length },
        { k: 'liberar', l: 'Pagos por liberar', count: toRelease.length },
        { k: 'oc', l: 'Órdenes de compra', count: posPending.length },
        { k: 'ppto', l: 'Transferencias de presupuesto', count: transfers.length },
      ],
      (k, body) => {
        const el =
          k === 'aprobar'
            ? table({ columns: payCols({ k: '_a', l: '', nosort: true, fmt: (r) => (r.requested_by === me ? h('span', { class: 'muted' }, 'Tú lo solicitaste') : h('span', { style: { display: 'flex', gap: '6px' } }, btn('Aprobar', async () => (await approvePayment(r)) && reload(), { small: true, primary: true }), btn('Rechazar', async () => (await rejectPayment(r)) && reload(), { small: true, ghost: true }))) }), rows: toApprove, exportName: 'Pagos por aprobar', empty: 'Nada por aprobar.' }).el
            : k === 'liberar'
              ? table({ columns: payCols({ k: '_a', l: '', nosort: true, fmt: (r) => (r.requested_by === me ? h('span', { class: 'muted' }, 'Tú lo solicitaste') : btn('Liberar', async () => (await releasePayment(r)) && reload(), { small: true, primary: true })) }), rows: toRelease, exportName: 'Pagos por liberar', empty: 'Nada por liberar.' }).el
              : k === 'oc'
                ? table({
                    columns: [
                      { k: 'folio', l: 'OC', t: 'code' },
                      { k: 'vendor', l: 'Proveedor' },
                      { k: 'description', l: 'Descripción' },
                      { k: 'cost_code', l: 'Código', t: 'code' },
                      { k: 'total', l: 'Total', t: 'fc' },
                      { k: 'band', l: 'Banda', fmt: (r) => ctx.meta.doa.rules[r.band]?.text || r.band },
                      { k: 'quotes', l: 'Cotizaciones', t: 'num' },
                      { k: 'requested_by', l: 'Solicitó' },
                      { k: '_a', l: '', nosort: true, fmt: (r) => (r.requested_by === me ? h('span', { class: 'muted' }, 'Tú la solicitaste') : btn('Aprobar', async () => (await approvePO(r)) && reload(), { small: true, primary: true })) },
                    ],
                    rows: posPending,
                    empty: 'No hay OCs en aprobación.',
                  }).el
                : table({
                    columns: [
                      { k: 'date', l: 'Fecha', t: 'date' },
                      { k: 'from_line', l: 'De' },
                      { k: 'to_line', l: 'A' },
                      { k: 'amount', l: 'Importe', t: 'money' },
                      { k: 'reason', l: 'Motivo' },
                      { k: 'requested_by', l: 'Solicitó' },
                      { k: '_a', l: '', nosort: true, fmt: (r) => (isAdmin() && r.requested_by !== me ? btn('Aprobar', async () => (await approveTransfer(r)) && reload(), { small: true, primary: true }) : h('span', { class: 'muted' }, 'Aprueba Dirección')) },
                    ],
                    rows: transfers,
                    empty: 'No hay transferencias pendientes.',
                  }).el;
        body.replaceChildren(el);
      },
    ),
  );
}
