// Reportes financieros y de dirección.
import { api } from '../api.js';
import { divergingCell, waterfallChart } from '../charts.js';
import { crudPage } from '../crud.js';
import { ctx } from '../ctx.js';
import { badge, btn, card, compact, date, h, icon, kpi, mill, money, month, num, pageHead, pct, statRow, table, tabs, today } from '../ui.js';

// ── Estado de resultados ─────────────────────────────────────────────────
export async function income(params) {
  const from = params.from || '';
  const to = params.to || '';
  const [r, monthly] = await Promise.all([api.get('/api/reports/income', { from: from || undefined, to: to || undefined }), api.get('/api/reports/income-monthly', { from: from || undefined, to: to || undefined })]);
  const fi = h('input', { class: 'input', type: 'date', value: from, 'aria-label': 'Desde' });
  const ti = h('input', { class: 'input', type: 'date', value: to, 'aria-label': 'Hasta' });
  const rev = r.revenue.actual || 1;
  const row = (name, budget, actual, cls = '') => ({ name, budget, actual, var: actual - budget, share: actual / rev, cls });
  const rows = [
    { name: 'Ingresos', cls: 'group' },
    ...r.lines.filter((l) => l.kind === 'ingreso').map((l) => row(l.name, l.budget, l.actual, 'indent')),
    row('Total de ingresos', r.revenue.budget, r.revenue.actual, 'sub'),
    { name: 'Costos operativos del evento', cls: 'group' },
    ...r.lines.filter((l) => l.kind === 'costo' && l.section === 'operativo').map((l) => ({ ...row(l.name, l.budget, l.actual, 'indent'), var: l.budget - l.actual })),
    { ...row('Total de costos operativos', r.opex.budget, r.opex.actual, 'sub'), var: r.opex.budget - r.opex.actual },
    row('EBITDA / resultado del evento', r.ebitda.budget, r.ebitda.actual, 'total'),
    { name: 'Debajo de EBITDA', cls: 'group' },
    ...r.lines.filter((l) => l.section === 'financiero').map((l) => ({ ...row(l.name, l.budget, l.actual, 'indent'), var: l.budget - l.actual })),
    row('Resultado antes de impuestos', r.result.budget, r.result.actual, 'total'),
  ];
  const accts = monthly.accounts;
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Reportes', title: 'Estado de resultados', text: 'Ingresos y gastos devengados en el período, con la estructura del presupuesto. Antes del evento, lo cobrado por boletos y patrocinios está en ingresos diferidos (pasivo) y se reconoce al realizarse el evento.', actions: [btn('Imprimir', () => window.print(), { icon: 'print' })] }),
    h('div', { class: 'toolbar' }, fi, ti, btn('Aplicar', () => ctx.go(`resultados?${new URLSearchParams(Object.entries({ from: fi.value, to: ti.value }).filter(([, v]) => v))}`), { small: true }), h('span', { class: 'muted' }, `Escenario de presupuesto: ${ctx.meta.settings.scenarios[r.scenario]?.name}`)),
    h('div', { class: 'grid g4' }, kpi('Ingresos', mill(r.revenue.actual), `presupuesto ${mill(r.revenue.budget)}`), kpi('Costos operativos', mill(r.opex.actual), `presupuesto ${mill(r.opex.budget)}`), kpi('EBITDA', mill(r.ebitda.actual), `margen ${pct(r.revenue.actual ? r.ebitda.actual / r.revenue.actual : 0)}`), kpi('Resultado antes de impuestos', mill(r.result.actual))),
    h(
      'div',
      { class: 'section' },
      tabs(
        [
          { k: 'pl', l: 'Por línea de presupuesto' },
          { k: 'mes', l: 'Por cuenta y mes' },
        ],
        (k, body) => {
          if (k === 'pl')
            body.replaceChildren(
              table({
                search: false,
                columns: [
                  { k: 'name', l: 'Concepto', nosort: true },
                  { k: 'budget', l: 'Presupuesto', t: 'money', nosort: true, fmt: (x) => (x.cls === 'group' ? '' : money(x.budget)) },
                  { k: 'actual', l: 'Real', t: 'money', nosort: true, fmt: (x) => (x.cls === 'group' ? '' : money(x.actual)) },
                  { k: 'var', l: 'Variación', t: 'money', nosort: true, fmt: (x) => (x.cls === 'group' ? '' : h('span', { class: x.var < 0 ? 'bad' : '' }, money(x.var))) },
                  { k: 'share', l: '% del ingreso', t: 'pct', nosort: true, fmt: (x) => (x.cls === 'group' ? '' : pct(x.share)) },
                ],
                rows,
                rowClass: (x) => x.cls,
                exportName: 'Estado de resultados',
                pageSize: 500,
              }).el,
            );
          else
            body.replaceChildren(
              table({
                columns: [{ k: 'code', l: 'Cuenta', t: 'code' }, { k: 'name', l: 'Nombre' }, ...monthly.months.map((m) => ({ k: m, l: month(m), t: 'money', value: (a) => a.values[m] || 0, fmt: (a) => compact(a.values[m] || 0) })), { k: 'total', l: 'Total', t: 'money', sum: true, value: (a) => Object.values(a.values).reduce((x, y) => x + y, 0) }],
                rows: accts,
                exportName: 'Resultados por mes',
                pageSize: 500,
              }).el,
            );
        },
      ),
    ),
  );
}

// ── Balance general ──────────────────────────────────────────────────────
export async function balance(params) {
  const to = params.to || today();
  const b = await api.get('/api/reports/balance', { to });
  const ti = h('input', { class: 'input', type: 'date', value: to, 'aria-label': 'Al' });
  const section = (title, rows, total, extra = []) =>
    card(
      title,
      h('div', null, rows.map((r) => h('div', { class: 'stat-row' }, h('a', { href: `#/mayor?cuenta=${r.code}&to=${to}` }, h('span', { class: 'mono muted' }, r.code), ` ${r.name}`), h('b', { class: r.amount < 0 ? 'bad' : '' }, money(r.amount)))), extra, h('div', { class: 'stat-row', style: { borderTop: '1px solid var(--line2)', marginTop: '6px' } }, h('b', null, `Total ${title.toLowerCase()}`), h('b', null, money(total)))),
    );
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Reportes', title: 'Balance general', text: `Posición financiera del SPV al ${date(to)}.`, actions: [btn('Imprimir', () => window.print(), { icon: 'print' })] }),
    h('div', { class: 'toolbar' }, ti, btn('Aplicar', () => ctx.go(`balance?to=${ti.value}`), { small: true })),
    h('div', { class: `banner ${b.totals.check === 0 ? 'banner--info' : 'banner--bad'}` }, icon(b.totals.check === 0 ? 'check' : 'alert', 'alert__icon'), h('div', null, b.totals.check === 0 ? `Cuadra: activo ${money(b.totals.assets)} = pasivo ${money(b.totals.liabilities)} + capital ${money(b.totals.equity)}.` : `Diferencia de ${money(b.totals.check)}: revisa la balanza.`)),
    h('div', { class: 'grid g2' }, section('Activo', b.assets, b.totals.assets), h('div', { class: 'grid', style: { alignContent: 'start' } }, section('Pasivo', b.liabilities, b.totals.liabilities), section('Capital', b.equity, b.totals.equity, [h('div', { class: 'stat-row' }, h('span', null, 'Resultado del proyecto (acumulado)'), h('b', { class: b.result < 0 ? 'bad' : 'good' }, money(b.result)))]))),
  );
}

// ── Punto de equilibrio y sensibilidad ──────────────────────────────────
export async function breakeven() {
  const d = await api.get('/api/reports/breakeven');
  const all = d.grid.flatMap((g) => g.values);
  const maxAbs = Math.max(...all.map(Math.abs));
  const p = d.params;
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Reportes', title: 'Punto de equilibrio y sensibilidad', text: 'Supuestos de la tabla de sensibilidad del Investment Case: el boletaje neto escala con los pases; patrocinio y otros ingresos fijos; costo variable de servicio por pase; el resto del costo fijo (incluida la contingencia).' }),
    h('div', { class: 'grid g4' }, kpi('Equilibrio calculado', `${num(d.model.breakevenCalc)} pases`, 'a 100% de realización de precio'), kpi('Equilibrio del modelo', `${num(d.model.breakevenStated)} pases`, d.model.breakevenStated !== d.model.breakevenCalc ? `diferencia ${num(d.model.breakevenStated - d.model.breakevenCalc)}: revisar con el CFO` : 'coincide'), kpi('Vendidos', num(d.sold), d.sold ? `${pct(d.sold / d.model.breakevenCalc, 0)} del equilibrio` : 'sin ventas'), kpi('Realización de precio real', d.realization ? pct(d.realization) : '—', `${d.realGrossPerPass ? money(d.realGrossPerPass, { dec: 0 }) : '—'} vs ${money(d.grossPlanPerPass, { dec: 0 })} del modelo (con IVA)`)),
    h(
      'div',
      { class: 'section' },
      card(
        'EBITDA por pases vendidos y realización de precio',
        h(
          'div',
          { class: 'table-wrap' },
          h(
            'table',
            { class: 't heat' },
            h('thead', null, h('tr', null, h('th', null, 'Realización'), d.passes.map((x) => h('th', { class: 'n' }, num(x))), h('th', { class: 'n' }, 'Equilibrio'))),
            h('tbody', null, d.grid.map((g) => h('tr', null, h('td', null, h('b', null, pct(g.realization, 0))), g.values.map((v) => h('td', { class: 'cell', style: { background: divergingCell(v, maxAbs) } }, mill(v, 0))), h('td', { class: 'n' }, num(g.breakeven))))),
          ),
        ),
        { sub: 'rojo = pérdida, azul = utilidad (MXN)', flush: false },
      ),
    ),
    h(
      'div',
      { class: 'grid g2 section' },
      card('Supuestos', h('div', null, statRow('Ingreso neto por pase (sin IVA ni comisiones)', money(p.netPerPass, { dec: 0 })), statRow('Costo variable por pase', money(p.variable, { dec: 0 })), statRow('Patrocinio en efectivo (fijo)', mill(p.sponsorship)), statRow('Otros ingresos (fijos)', mill(p.other)), statRow('Costos fijos (incluye contingencia y compensación en especie)', mill(p.fixed)))),
      card(
        'Mezcla de accesos: modelo contra real',
        table({
          search: false,
          columns: [
            { k: 'name', l: 'Acceso' },
            { k: 'plan_price', l: 'Precio modelo', t: 'money' },
            { k: 'avg_price', l: 'Precio real promedio', t: 'money' },
            { k: 'plan_mix', l: 'Mezcla modelo', t: 'pct' },
            { k: '_mix', l: 'Mezcla real', t: 'pct', value: (r) => (d.sold ? r.sold / d.sold : null) },
            { k: 'sold', l: 'Vendidos', t: 'num', sum: true },
          ],
          rows: d.mix,
        }).el,
        { flush: true },
      ),
    ),
  );
}

// ── Inversionistas ───────────────────────────────────────────────────────
export async function waterfall(params) {
  const q = Object.fromEntries(Object.entries(params).filter(([k]) => ['reserve', 'pref_rate', 'investor_split'].includes(k)));
  const w = await api.get('/api/reports/waterfall', q);
  const f = w.scenarios.find((s) => s.forecast);
  const reserveIn = h('input', { class: 'input num', inputmode: 'decimal', value: (w.terms.reserve || 0) / 100, 'aria-label': 'Reserva post-evento' });
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Reportes · Investment Case', title: 'Distribución a inversionistas', text: 'Waterfall propuesto (no vinculante): liquidar la línea de crédito → devolver capital preferente → retorno preferente simple → remanente 70/30. Retornos no garantizados.' }),
    h('div', { class: 'toolbar' }, h('label', { class: 'muted' }, 'Reserva post-evento (MXN)'), reserveIn, btn('Recalcular', () => ctx.go(`inversionistas?reserve=${Math.round(Number(reserveIn.value.replace(/,/g, '')) * 100) || 0}`), { small: true })),
    h('div', { class: 'grid g4' }, kpi('Capital preferente', mill(w.terms.preferred), `retorno ${pct(w.terms.pref_rate, 0)} simple`), kpi('Distribuible (pronóstico)', mill(f.distributable), `EBITDA ${mill(f.ebitda)} − financiamiento ${mill(f.financing)}`), kpi('Al inversionista (pronóstico)', mill(f.investorTotal), `MOIC ${f.moic.toFixed(2)}x · TIR simplificada ${pct(f.irr, 0)}`), kpi('A Mandalay (promotor)', mill(f.mandalay), `${pct(1 - w.terms.investor_split, 0)} del remanente`)),
    h('div', { class: 'grid g2 section' }, card('Cascada del pronóstico actual', waterfallChart({ steps: [{ label: 'EBITDA pronosticado', value: f.ebitda, total: true }, { label: 'Costo financiero', value: -f.financing }, { label: 'Reserva post-evento', value: -(w.terms.reserve || 0) }, { label: 'Distribuible', value: f.distributable, total: true }, { label: 'Devolución de capital', value: -f.returnCapital }, { label: 'Retorno preferente', value: -f.prefReturn }, { label: 'Remanente inversionista', value: -f.investorResidual }, { label: 'Remanente Mandalay', value: -f.mandalay }] })), card('Política de distribución', h('ol', { style: { margin: 0, paddingLeft: '20px', lineHeight: 1.9 } }, w.distributionPolicy.map((x) => h('li', null, x))), { sub: 'Libro 02, sección 13' })),
    h(
      'div',
      { class: 'section' },
      card(
        'Escenarios',
        table({
          search: false,
          columns: [
            { k: 'name', l: 'Escenario' },
            { k: 'ebitda', l: 'EBITDA', t: 'money' },
            { k: 'financing', l: 'Financiamiento', t: 'money' },
            { k: 'distributable', l: 'Distribuible', t: 'money' },
            { k: 'returnCapital', l: 'Devolución de capital', t: 'money' },
            { k: 'prefReturn', l: 'Retorno preferente', t: 'money' },
            { k: 'investorTotal', l: 'Total inversionista', t: 'money' },
            { k: 'mandalay', l: 'Mandalay', t: 'money' },
            { k: 'moic', l: 'MOIC', fmt: (r) => `${r.moic.toFixed(2)}x`, value: (r) => r.moic },
            { k: 'irr', l: 'TIR simpl.', t: 'pct' },
          ],
          rows: w.scenarios,
          rowClass: (r) => (r.forecast ? 'sub' : ''),
          exportName: 'Waterfall inversionistas',
        }).el,
        { flush: true },
      ),
    ),
  );
}

// ── Liquidación post-evento ──────────────────────────────────────────────
export async function settlement() {
  const s = await api.get('/api/reports/settlement');
  const audit = await crudPage('checklist', { query: { list: 'auditoria' }, columns: [{ k: 'item', l: 'Área' }, { k: 'procedure', l: 'Procedimiento / evidencia' }, { k: 'owner', l: 'Responsable' }, { k: 'status', l: 'Estado', t: 'badge' }, { k: 'output', l: 'Entregable' }], defaults: { list: 'auditoria' } });
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Reportes · cierre', title: 'Liquidación post-evento', text: 'Concilia cada flujo de efectivo, ingreso y costo antes de cualquier distribución (libro 03, secciones 35 y 36). Lo pendiente de cobro y de pago define cuánto efectivo es realmente distribuible.', actions: [btn('Imprimir', () => window.print(), { icon: 'print' })] }),
    h('div', { class: 'grid g4' }, kpi('Efectivo en bancos', mill(s.cash)), kpi('Por cobrar', mill(s.receivables)), kpi('Obligaciones pendientes', mill(s.liabilities), 'artistas, proveedores, impuestos, línea, cashless'), kpi('Efectivo neto distribuible', mill(s.distributable), s.reserve ? `después de reserva ${mill(s.reserve)}` : 'antes de reserva del Consejo')),
    h(
      'div',
      { class: 'section' },
      card(
        'Estado de liquidación',
        table({
          search: false,
          columns: [
            { k: 'item', l: 'Concepto' },
            { k: 'accrued', l: 'Devengado / contratado', t: 'money' },
            { k: 'cash', l: 'Cobrado / pagado', t: 'money' },
            { k: 'outstanding', l: 'Pendiente', t: 'money' },
            { k: 'liability', l: 'Sentido', fmt: (r) => (r.liability ? badge('por pagar', 'warn') : badge('por cobrar', 'info')) },
            { k: 'owner', l: 'Responsable' },
          ],
          rows: s.rows,
          exportName: 'Liquidación post-evento',
        }).el,
        { flush: true },
      ),
    ),
    h('div', { class: 'section' }, card('Auditoría / procedimientos acordados (AUP)', audit.el, { sub: 'preservar evidencia desde el día uno' })),
  );
}

// ── Paquete del Consejo ──────────────────────────────────────────────────
export async function board() {
  const [d, bva, ap, ar, iva, settle] = await Promise.all([api.get('/api/reports/dashboard'), api.get('/api/reports/bva'), api.get('/api/reports/aging', { kind: 'cxp' }), api.get('/api/reports/aging', { kind: 'cxc' }), api.get('/api/reports/iva'), api.get('/api/reports/settlement')]);
  const s = ctx.meta.settings;
  const pendingTax = iva.filings.filter((f) => f.status === 'pendiente');
  const lineRow = (l) => [l.name, money(l.budget), money(l.actual), money(l.committed || 0), money(l.fac), h('span', { class: l.variance < 0 ? 'bad' : '' }, money(l.variance))];
  const simple = (headers, rows) => h('div', { class: 'table-wrap' }, h('table', { class: 't' }, h('thead', null, h('tr', null, headers.map((x, i) => h('th', { class: i ? 'n' : '' }, x)))), h('tbody', null, rows.map((r) => h('tr', null, r.map((c, i) => h('td', { class: i ? 'n' : '' }, c)))))));
  return h(
    'div',
    null,
    pageHead({ eyebrow: `Paquete mensual · ${date(today())}`, title: 'Reporte al Consejo', text: `${s.company.legal_name || 'SPV del festival (razón social por definir)'} · ${s.event.name}. Resumen financiero, liquidez, compromisos, impuestos y alertas (libro 03, sección 31).`, actions: [btn('Imprimir / PDF', () => window.print(), { primary: true, icon: 'print' })] }),
    h('div', { class: 'grid g4' }, kpi('EBITDA pronosticado', mill(bva.ebitda.fac), `presupuesto ${mill(bva.ebitda.budget)}`), kpi('Caja libre', mill(d.cash.unrestricted), `mínimo ${mill(d.cash.min)}`), kpi('Boletos vendidos', num(d.tickets.sold), `equilibrio ${num(d.tickets.breakeven)}`), kpi('Patrocinio firmado', mill(d.sponsors.signedCash), `cobrado ${mill(d.sponsors.collected)}`)),
    h('div', { class: 'section' }, card('1. Alertas y decisiones requeridas', d.alerts.length ? h('ul', { style: { margin: 0, paddingLeft: '18px', lineHeight: 1.8 } }, d.alerts.map((a) => h('li', null, h('b', null, { critical: 'Crítica: ', serious: 'Seria: ', warning: 'Atención: ' }[a.level]), a.text))) : 'Sin alertas.')),
    h('div', { class: 'section' }, card('2. Presupuesto contra pronóstico', simple(['Línea', 'Presupuesto', 'Real', 'Comprometido', 'Pronóstico', 'Variación'], [...bva.lines.filter((l) => l.kind === 'ingreso').map(lineRow), ['Total ingresos', money(bva.revenue.budget), money(bva.revenue.actual), '', money(bva.revenue.fac), money(bva.revenue.fac - bva.revenue.budget)], ...bva.lines.filter((l) => l.kind === 'costo' && l.section === 'operativo').map(lineRow), ['Total costos operativos', money(bva.opex.budget), money(bva.opex.actual), money(bva.opex.committed), money(bva.opex.fac), money(bva.opex.budget - bva.opex.fac)], ['EBITDA', money(bva.ebitda.budget), money(bva.ebitda.actual), '', money(bva.ebitda.fac), money(bva.ebitda.fac - bva.ebitda.budget)]]))),
    h(
      'div',
      { class: 'grid g2 section' },
      card('3. Liquidez', h('div', null, d.cash.accounts.map((a) => statRow(`${a.code} · ${a.name}${a.restricted ? ' (restringida)' : ''}`, a.currency === 'MXN' ? money(a.balance) : `${money(a.balance_fc, { cur: a.currency })} ≈ ${money(a.balance)}`)), statRow('Punto más bajo en 13 semanas', mill(Math.min(...d.cash13.map((w) => w.closing)))))),
      card('4. Cuentas por cobrar y por pagar', h('div', null, statRow('Por cobrar a patrocinadores', money(ar.total)), ...Object.entries(ar.totals).filter(([, v]) => v).map(([k, v]) => statRow(`· ${k}`, money(v))), statRow('Por pagar a proveedores', money(ap.total)), ...Object.entries(ap.totals).filter(([, v]) => v).map(([k, v]) => statRow(`· ${k}`, money(v))))),
      card('5. Impuestos', h('div', null, pendingTax.length ? pendingTax.map((f) => statRow(`${f.tax} ${f.period} (vence ${date(f.due_date)})`, money(f.amount))) : statRow('Declaraciones pendientes', 'Ninguna'), iva.periods[0] ? statRow(`IVA neto ${month(iva.periods[0].period)}`, money(iva.periods[0].neto)) : null)),
      card('6. Deuda, divisas y contingencia', h('div', null, statRow('Línea de capital de trabajo dispuesta', money(settle.rows.find((r) => r.item.startsWith('Línea'))?.outstanding || 0)), statRow('Compromisos firmes en USD', money(d.fx.firm + d.fx.usdPayables, { cur: 'USD' })), statRow('Saldo en USD', money(d.fx.usdCash, { cur: 'USD' })), statRow('Contingencia usada', `${pct(bva.contingency.pct, 0)} (${mill(bva.contingency.used)})`))),
    ),
    h('div', { class: 'section' }, card('7. Gates', simple(['Gate', 'Etapa', 'Meta', 'Estado'], d.gates.map((g) => [g.gate, g.stage, g.target, g.status])))),
    h('p', { class: 'muted section' }, 'Cifras del sistema contable a la fecha de emisión. Los supuestos de planeación (artistas, patrocinios, tasas de retención) se sustituyen conforme se firman contratos y memos fiscales.'),
  );
}

