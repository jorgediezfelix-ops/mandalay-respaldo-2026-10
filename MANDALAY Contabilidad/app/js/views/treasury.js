// Tesorería: bancos y conciliación, flujo de efectivo, capital y crédito, tipos de cambio.
import { api } from '../api.js';
import { columnChart, lineChart } from '../charts.js';
import { crudPage, editEntity } from '../crud.js';
import { can, ctx } from '../ctx.js';
import { L, actionForm, badge, bankOptions, btn, card, compact, date, shortDate, dl, drawer, fileText, h, kpi, mill, money, month, num, pageHead, run, table, tabs, today } from '../ui.js';

const bankSel = (k, l, filter, req = true) => ({ k, l, t: 'select', req, options: bankOptions(filter).map(([v]) => String(v)), labels: Object.fromEntries(bankOptions(filter).map(([v, x]) => [String(v), x])) });

export async function banks(params) {
  const accounts = await api.get('/api/reports/cash');
  const reload = () => ctx.reload();
  const sel = params.id ? accounts.find((a) => String(a.id) === params.id) : null;
  const transferForm = async () =>
    (await actionForm({
      title: 'Traspaso entre cuentas',
      intro: 'Entre monedas distintas indica el importe recibido: la diferencia contra el tipo de cambio va a utilidad/pérdida cambiaria. La reserva fiscal solo la mueve Dirección y la post-evento requiere acta.',
      fields: [bankSel('from', 'De'), bankSel('to', 'A'), { k: 'amount', l: 'Importe enviado (moneda de origen)', t: 'money', req: true }, { k: 'to_amount', l: 'Importe recibido (si es otra moneda)', t: 'money' }, { k: 'fx_rate', l: 'Tipo de cambio pactado', t: 'rate' }, { k: 'date', l: 'Fecha', t: 'date', req: true, def: today() }, { k: 'board_ref', l: 'Acta del Consejo (reserva post-evento)' }, { k: 'description', l: 'Concepto', full: true }],
      submit: 'Registrar traspaso',
      onSubmit: (v) => run(() => api.action('treasury.transfer', { ...v, from: Number(v.from), to: Number(v.to) }), 'Traspaso contabilizado.'),
    })) && reload();
  const collectForm = async () =>
    (await actionForm({
      title: 'Cobro de cuenta por cobrar',
      intro: 'Liquidación de la boletera (1101), adeudos de operadores (1120) o deudores diversos (1130). Si la boletera retiene una comisión adicional, regístrala aparte.',
      fields: [{ k: 'account', l: 'Cuenta por cobrar', t: 'select', req: true, options: ['1101', '1120', '1130'], labels: { 1101: '1101 · Liquidaciones de boletera', 1120: '1120 · Operadores y concesiones', 1130: '1130 · Deudores diversos' } }, bankSel('bank_account', 'Cuenta receptora'), { k: 'amount', l: 'Importe (vacío = saldo total)', t: 'money' }, { k: 'fee', l: 'Comisión retenida', t: 'money' }, { k: 'date', l: 'Fecha', t: 'date', req: true, def: today() }, { k: 'description', l: 'Concepto', full: true }],
      submit: 'Registrar cobro',
      onSubmit: (v) => run(() => api.action('treasury.collect', { ...v, bank_account: Number(v.bank_account) }), 'Cobro contabilizado.'),
    })) && reload();
  const total = accounts.reduce((a, b) => a + b.balance, 0);
  const free = accounts.filter((a) => !a.restricted).reduce((a, b) => a + b.balance, 0);
  const head = pageHead({
    eyebrow: 'Tesorería',
    title: 'Bancos y conciliación',
    text: 'Estructura de cuentas del libro 03: operativa, liquidación de boletaje, patrocinios, USD de artistas, reserva fiscal y reserva post-evento. Se concilia contra el estado de cuenta.',
    actions: [can('tesoreria') ? btn('Traspaso', transferForm, { icon: 'fx' }) : null, can('tesoreria') ? btn('Cobro de boletera / CxC', collectForm, { icon: 'plus' }) : null, can('tesoreria') ? btn('Editar cuentas', async () => ctx.go('bancos?edit=1')) : null].filter(Boolean),
  });
  if (params.edit) return h('div', null, head, (await crudPage('bank_accounts')).el);
  const grid = h(
    'div',
    { class: 'grid g4 section' },
    accounts.map((a) =>
      h(
        'a',
        { class: 'card kpi', href: `#/bancos?id=${a.id}`, style: { textDecoration: 'none', color: 'inherit', outline: sel?.id === a.id ? '2px solid var(--accent)' : null } },
        h('div', { class: 'kpi__label' }, h('span', { class: 'mono' }, a.code), ` · ${a.name}`),
        h('div', { class: 'kpi__value' }, a.currency === 'MXN' ? money(a.balance) : money(a.balance_fc, { cur: a.currency })),
        h('div', { class: 'kpi__delta' }, a.currency !== 'MXN' ? `≈ ${money(a.balance)} · ` : '', a.statement !== null ? `Banco ${money(a.statement, { cur: a.currency })} (${date(a.statement_date)})` : 'Sin estado de cuenta'),
        h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, badge(a.status), a.restricted ? badge('restringida', 'gold') : null, a.unreconciled ? badge(`${a.unreconciled} sin conciliar`, 'warn') : null),
      ),
    ),
  );
  const parts = [head, h('div', { class: 'grid g4' }, kpi('Total en bancos y procesadores', mill(total)), kpi('Caja libre (sin restringidas)', mill(free)), kpi('Restringido', mill(total - free), 'reserva fiscal y post-evento'), kpi('Movimientos sin conciliar', num(accounts.reduce((a, b) => a + b.unreconciled, 0)))), grid];
  if (sel) parts.push(await reconcile(sel, reload));
  else parts.push(h('div', { class: 'banner banner--info section' }, 'Elige una cuenta para ver su auxiliar y conciliarla contra el estado de cuenta.'));
  return h('div', null, parts);
}

async function reconcile(acc, reload) {
  const d = await api.get(`/api/bank/${acc.id}/tx`);
  const pending = d.tx.filter((t) => t.status === 'pendiente');
  const fcField = acc.currency === 'MXN' ? null : true;
  const ledgerAmt = (l) => (fcField ? (l.debit > 0 ? l.amount_fc : -l.amount_fc) : l.debit - l.credit);
  const importCsv = async () => {
    const csv = await fileText();
    if (!csv) return;
    await run(() => api.post('/api/bank/import', { bank_account: acc.id, csv }), (r) => `${r.imported} movimientos importados · ${r.duplicates} duplicados omitidos · ${r.matched} conciliados automáticamente.`);
    reload();
  };
  const match = (t) => {
    const cands = d.unmatched.filter((l) => ledgerAmt(l) === t.amount);
    const others = d.unmatched.filter((l) => ledgerAmt(l) !== t.amount).slice(0, 200);
    let dd;
    dd = drawer({
      title: `Conciliar ${money(t.amount, { cur: acc.currency })}`,
      sub: `${date(t.date)} · ${t.description}`,
      wide: true,
      body: h(
        'div',
        null,
        h('p', { class: 'dim' }, cands.length ? 'Movimientos del libro con el mismo importe:' : 'No hay movimientos con el mismo importe. Puedes registrarlo en el libro (comisiones, intereses) o elegir otro.'),
        table({
          search: true,
          columns: [
            { k: 'date', l: 'Fecha', t: 'date' },
            { k: 'folio', l: 'Póliza', t: 'code' },
            { k: 'concept', l: 'Concepto' },
            { k: '_m', l: 'Importe', t: 'money', value: ledgerAmt, fmt: (l) => money(ledgerAmt(l), { cur: acc.currency }) },
            { k: '_a', l: '', nosort: true, fmt: (l) => btn('Conciliar', async () => (await run(() => api.post('/api/bank/match', { tx_id: t.id, line_id: l.id }), 'Conciliado.'), dd.close(), reload()), { small: true, primary: true }) },
          ],
          rows: [...cands, ...others],
        }).el,
      ),
      actions: [
        can('contabilidad') && acc.currency === 'MXN'
          ? {
              label: 'Registrar en el libro',
              onClick: async (c) => {
                const ok = await actionForm({
                  title: 'Registrar movimiento bancario',
                  intro: `${t.description} · ${money(t.amount)}. Se crea la póliza y queda conciliado.`,
                  fields: [
                    { k: 'account', l: 'Contrapartida', t: 'account', req: true },
                    { k: 'cost_code', l: 'Código de costo (si es gasto)', t: 'code' },
                    { k: 'concept', l: 'Concepto', full: true },
                  ],
                  values: { account: t.amount < 0 ? '5915' : '4900', cost_code: t.amount < 0 ? 'TEC-FEE-001' : null, concept: t.description },
                  onSubmit: (v) => run(() => api.post('/api/bank/post', { tx_id: t.id, ...v }), 'Movimiento registrado y conciliado.'),
                });
                if (ok) (c(), reload());
              },
            }
          : null,
        can('tesoreria') ? { label: 'Ignorar', onClick: async (c) => (await run(() => api.post('/api/bank/ignore', { tx_id: t.id }), 'Movimiento ignorado.'), c(), reload()) } : null,
        { label: 'Cerrar', primary: true, onClick: (c) => c() },
      ].filter(Boolean),
    });
  };
  const bookBal = acc.currency === 'MXN' ? acc.balance : acc.balance_fc;
  const lastStmt = d.tx.find((t) => t.balance !== null);
  return h(
    'div',
    { class: 'section' },
    card(
      `${acc.code} · ${acc.name}`,
      h(
        'div',
        null,
        h('div', { class: 'grid g4' }, kpi('Saldo en libros', money(bookBal, { cur: acc.currency })), kpi('Saldo del banco', lastStmt ? money(lastStmt.balance, { cur: acc.currency }) : '—', lastStmt ? date(lastStmt.date) : 'importa un estado de cuenta'), kpi('Diferencia', lastStmt ? money(bookBal - lastStmt.balance, { cur: acc.currency }) : '—', 'partidas en tránsito o sin registrar'), kpi('Del banco sin conciliar', num(pending.length), `${d.unmatched.length} movimientos del libro sin conciliar`)),
        h('div', { class: 'section' }, dl([['Uso permitido', acc.purpose], ['Firmantes', acc.signatories], ['Control', acc.control], ['Cuenta contable', acc.account]])),
        h(
          'div',
          { class: 'section' },
          tabs(
            [
              { k: 'banco', l: 'Estado de cuenta', count: d.tx.length },
              { k: 'libro', l: 'Auxiliar contable', count: d.ledger.lines.length },
            ],
            (k, body) => {
              if (k === 'banco')
                body.replaceChildren(
                  table({
                    columns: [
                      { k: 'date', l: 'Fecha', t: 'date' },
                      { k: 'description', l: 'Descripción' },
                      { k: 'reference', l: 'Referencia', t: 'code' },
                      { k: 'amount', l: 'Importe', t: 'fc', cur: acc.currency },
                      { k: 'balance', l: 'Saldo', t: 'fc', cur: acc.currency },
                      { k: 'status', l: 'Estado', t: 'badge' },
                      { k: 'folio', l: 'Póliza', t: 'code' },
                      { k: '_a', l: '', nosort: true, fmt: (t) => (t.status === 'pendiente' && can('tesoreria') ? btn('Conciliar', () => match(t), { small: true }) : t.status === 'conciliado' && can('tesoreria') ? btn('Deshacer', async () => (await run(() => api.post('/api/bank/match', { tx_id: t.id, line_id: null }), 'Conciliación deshecha.'), reload()), { small: true, ghost: true }) : '') },
                    ],
                    rows: d.tx,
                    exportName: `Estado de cuenta ${acc.code}`,
                    empty: 'Importa el estado de cuenta en CSV (fecha, descripción, referencia, cargo/abono o importe, saldo).',
                    toolbar: can('tesoreria') ? [btn('Importar CSV', importCsv, { small: true, icon: 'upload' }), btn('Conciliar automático', async () => (await run(() => api.post('/api/bank/automatch', { bank_account: acc.id }), (r) => `${r.matched} conciliados por importe y fecha.`), reload()), { small: true })] : [],
                  }).el,
                );
              else
                body.replaceChildren(
                  table({
                    columns: [
                      { k: 'date', l: 'Fecha', t: 'date' },
                      { k: 'folio', l: 'Póliza', t: 'code' },
                      { k: 'concept', l: 'Concepto' },
                      { k: 'debit', l: 'Cargo', t: 'money', sum: true },
                      { k: 'credit', l: 'Abono', t: 'money', sum: true },
                      { k: 'balance', l: 'Saldo', t: 'money' },
                    ],
                    rows: [...d.ledger.lines].reverse(),
                    exportName: `Auxiliar ${acc.code}`,
                    onRow: (l) => ctx.go(`polizas?id=${l.journal_id}`),
                  }).el,
                );
            },
          ),
        ),
      ),
    ),
  );
}

// ── Flujo de efectivo ────────────────────────────────────────────────────
export async function cashflow() {
  const [c13, cf] = await Promise.all([api.get('/api/reports/cash13'), api.get('/api/reports/cashflow')]);
  const reload = () => ctx.reload();
  const weeks = c13.weeks;
  const lineNames = Object.keys(c13.lines);
  const adjust = async () =>
    (await actionForm({
      title: 'Ajuste manual al flujo de 13 semanas',
      intro: 'Para cobros o pagos que todavía no tienen documento (p. ej. una disposición prevista o un pago extraordinario). Positivo = entrada; negativo = salida. Importe 0 borra el ajuste.',
      fields: [{ k: 'week', l: 'Semana que inicia', t: 'select', req: true, options: weeks.map((w) => w.start), labels: Object.fromEntries(weeks.map((w) => [w.start, `${date(w.start)} – ${date(w.end)}`])) }, { k: 'line', l: 'Concepto (línea)', req: true, def: 'Ajustes de tesorería' }, { k: 'amount', l: 'Importe (±)', t: 'money', req: true }, { k: 'note', l: 'Nota', full: true }],
      onSubmit: (v) => run(() => api.put('/api/cash13/adjust', v), 'Ajuste guardado.'),
    })) && reload();
  const detail = (name) => {
    const items = c13.lines[name].items;
    drawer({ title: name, sub: 'Detalle del flujo de 13 semanas', body: table({ columns: [{ k: 'week', l: 'Semana', fmt: (r) => `${date(weeks[r.week].start)}` }, { k: 'ref', l: 'Documento' }, { k: 'date', l: 'Fecha', t: 'date' }, { k: 'amount', l: 'Importe', t: 'money', sum: true }], rows: items, empty: 'Sin partidas: viene del plan mensual.' }).el });
  };
  const wkCols = [{ k: 'name', l: 'Concepto', fmt: (r) => (r.click ? h('a', { href: '#', onclick: (e) => (e.preventDefault(), detail(r.name)) }, r.name) : h('span', { class: r.strong ? '' : 'dim' }, r.name)) }, ...weeks.map((w, i) => ({ k: `w${i}`, l: date(w.start).replace(/ \d{4}$/, ''), t: 'money', nosort: true, fmt: (r) => (r[`w${i}`] === null ? '' : h('span', { class: r[`w${i}`] < 0 ? 'bad' : '' }, compact(r[`w${i}`]))) }))];
  const row = (name, vals, extra = {}) => ({ name, ...Object.fromEntries(vals.map((v, i) => [`w${i}`, v])), ...extra });
  const rows13 = [row('Caja libre inicial', weeks.map((w) => w.opening), { strong: true }), ...lineNames.map((n) => row(n, c13.lines[n].values, { click: true })), row('Entradas', weeks.map((w) => w.inflow), { strong: true }), row('Salidas', weeks.map((w) => w.outflow), { strong: true }), row('Caja libre final', weeks.map((w) => w.closing), { strong: true }), row('Liquidez mínima', weeks.map((w) => w.min)), row('Brecha de fondeo', weeks.map((w) => w.gap), { strong: true })];
  const months = cf.actual.months;
  const cats = Object.keys(cf.actual.categories);
  const net = months.map((m) => cats.reduce((a, c) => a + (cf.actual.categories[c][m] || 0), 0));
  const plan = cf.plan;
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Tesorería', title: 'Flujo de efectivo', text: 'El de 13 semanas se arma a nivel contrato: cobros de patrocinio firmados, facturas por pagar, hitos de OCs, pagos a artistas contratados, derechos e impuestos programados, más ajustes manuales.', actions: [can('tesoreria') ? btn('Ajuste manual', adjust, { icon: 'plus' }) : null].filter(Boolean) }),
    h('div', { class: 'grid g4' }, kpi('Caja libre hoy', mill(c13.opening)), kpi('Mínimo del Consejo', mill(c13.min)), kpi('Punto más bajo (13 semanas)', mill(Math.min(...weeks.map((w) => w.closing))), `semana del ${date(weeks.reduce((a, w) => (w.closing < a.closing ? w : a)).start)}`), kpi('Línea de crédito disponible', mill(c13.wcAvailable))),
    h(
      'div',
      { class: 'section' },
      tabs(
        [
          { k: 'w13', l: '13 semanas' },
          { k: 'real', l: 'Real por mes' },
          { k: 'plan', l: 'Plan del modelo' },
        ],
        (k, body) => {
          if (k === 'w13') body.replaceChildren(h('div', null, card('Caja libre al cierre de cada semana', lineChart({ labels: weeks.map((w) => w.start), series: [{ name: 'Caja libre final', values: weeks.map((w) => w.closing) }], refs: [{ value: c13.min, label: 'Liquidez mínima' }], labelFmt: date, axisFmt: shortDate })), h('div', { class: 'section' }, card(null, table({ search: false, columns: wkCols, rows: rows13, exportName: 'Flujo 13 semanas', rowClass: (r) => (r.strong ? 'sub' : '') }).el, { flush: true }))));
          else if (k === 'real')
            body.replaceChildren(
              h(
                'div',
                null,
                months.length ? card('Flujo neto por mes', columnChart({ labels: months, series: [{ name: 'Flujo neto', values: net }], labelFmt: month })) : null,
                h('div', { class: 'section' }, card(null, table({ search: false, columns: [{ k: 'name', l: 'Categoría' }, ...months.map((m) => ({ k: m, l: month(m), t: 'money', sum: true, nosort: true, fmt: (r) => compact(r[m] || 0) })), { k: 'total', l: 'Total', t: 'money', sum: true }], rows: cats.map((c) => ({ name: c, ...cf.actual.categories[c], total: months.reduce((a, m) => a + (cf.actual.categories[c][m] || 0), 0) })), exportName: 'Flujo real por mes' }).el, { flush: true })),
              ),
            );
          else
            body.replaceChildren(
              h(
                'div',
                null,
                plan.calendar ? null : h('div', { class: 'banner banner--info' }, 'Captura las fechas del evento en Configuración para ubicar el plan (M-10 … M+1) en meses de calendario y compararlo con lo real.'),
                card(
                  'Flujo mensual del modelo base (libro 03, sección 07)',
                  table({
                    search: false,
                    columns: [{ k: 'name', l: 'Concepto' }, ...plan.months.map((m) => ({ k: `m${m}`, l: `${m === 0 ? 'Evento' : m > 0 ? `M+${m}` : `M${m}`}${plan.calendar ? ` · ${month(plan.calendar[m])}` : ''}`, t: 'money', nosort: true, fmt: (r) => (r[`m${m}`] === undefined ? '' : compact(r[`m${m}`])) }))],
                    rows: [...Object.entries(plan.lines).map(([n, v]) => ({ name: n, ...Object.fromEntries(Object.entries(v).map(([m, a]) => [`m${m}`, a])) })), { name: 'Neto del plan', ...Object.fromEntries(plan.months.map((m) => [`m${m}`, Object.values(plan.lines).reduce((a, l) => a + (l[m] || 0), 0)])) }, ...(plan.actual ? [{ name: 'Real (bancos)', ...Object.fromEntries(plan.months.map((m) => [`m${m}`, plan.actual[m]])) }] : [])],
                    exportName: 'Plan de flujo mensual',
                  }).el,
                  { flush: true },
                ),
              ),
            );
        },
      ),
    ),
  );
}

// ── Capital y crédito ────────────────────────────────────────────────────
export async function financing() {
  const [calls, moves, bal] = await Promise.all([api.get('/api/e/equity_calls'), api.get('/api/journal', { source: 'wc' }), api.get('/api/reports/balance')]);
  const reload = () => ctx.reload();
  const s = ctx.meta.settings;
  const find = (code) => [...bal.liabilities, ...bal.equity].find((x) => x.code === code)?.amount || 0;
  const drawn = find('2030');
  const interest = find('2040');
  const funded = find('3010');
  const wcForm = (type) => async () =>
    (await actionForm({
      title: `Línea de capital de trabajo · ${type}`,
      intro: 'Solo contra déficits aprobados. Se liquida antes de cualquier distribución a inversionistas.',
      fields: [{ k: 'amount', l: 'Importe', t: 'money', req: true }, ...(type === 'interes devengado' ? [] : [bankSel('bank_account', 'Cuenta')]), { k: 'date', l: 'Fecha', t: 'date', req: true, def: today() }, { k: 'note', l: 'Nota', full: true }],
      onSubmit: (v) => run(() => api.action('wc.move', { ...v, type, bank_account: v.bank_account ? Number(v.bank_account) : null }), 'Movimiento contabilizado.'),
    })) && reload();
  const accrue = async () => (await actionForm({ title: 'Devengar intereses del mes', intro: `Saldo promedio del mes × ${(s.wc.rate * 100).toFixed(2)}% anual ÷ 12 (método del libro 03; la tasa es ilustrativa hasta el term sheet).`, fields: [{ k: 'period', l: 'Mes (AAAA-MM)', req: true, def: today().slice(0, 7) }], onSubmit: (v) => run(() => api.action('wc.accrue', v), 'Intereses devengados.') })) && reload();
  const fund = (c) => async () =>
    (await actionForm({
      title: `Fondeo ${c.code}`,
      intro: 'Requiere condiciones precedentes cumplidas o dispensadas e instrucciones bancarias verificadas.',
      fields: [bankSel('bank_account', 'Cuenta receptora'), { k: 'amount', l: 'Importe recibido (vacío = la llamada)', t: 'money' }, { k: 'date', l: 'Fecha', t: 'date', req: true, def: today() }],
      values: { bank_account: c.bank_account ? String(c.bank_account) : String((L.data.banks.find((b) => b.code === 'BA-001') || {}).id || '') },
      onSubmit: (v) => run(() => api.action('equity.fund', { id: c.id, ...v, bank_account: Number(v.bank_account) }), 'Fondeo contabilizado.'),
    })) && reload();
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Tesorería', title: 'Capital y crédito', text: 'Capital preferente liberado por gates y una línea de capital de trabajo para financiar desfases de tiempo, no el festival completo.' }),
    h('div', { class: 'grid g4' }, kpi('Capital preferente fondeado', mill(funded), `compromiso ${mill(s.waterfall.preferred)}`), kpi('Línea dispuesta', mill(drawn), `límite ${mill(s.wc.limit)}`), kpi('Intereses por pagar', mill(interest), `tasa ilustrativa ${(s.wc.rate * 100).toFixed(1)}%`), kpi('Disponible en la línea', mill(s.wc.limit - drawn))),
    h(
      'div',
      { class: 'grid g2 section' },
      card(
        'Llamadas de capital',
        table({
          search: false,
          columns: [
            { k: 'code', l: 'Llamada', t: 'code' },
            { k: 'investor', l: 'Inversionista' },
            { k: 'gate', l: 'Propósito' },
            { k: 'amount', l: 'Importe', t: 'money', sum: true },
            { k: 'cp_status', l: 'CPs', t: 'badge' },
            { k: 'funding_date', l: 'Fondeo', t: 'date' },
            { k: 'status', l: 'Estado', t: 'badge' },
            { k: '_a', l: '', nosort: true, fmt: (c) => (!c.journal_id && can('tesoreria') ? btn('Registrar fondeo', fund(c), { small: true, primary: true }) : '') },
          ],
          rows: calls,
          onRow: async (c) => (await editEntity('equity_calls', await api.get(`/api/e/equity_calls/${c.id}`))) && reload(),
        }).el,
        { flush: true },
      ),
      card(
        'Línea de capital de trabajo',
        h(
          'div',
          null,
          can('tesoreria') ? h('div', { class: 'toolbar' }, btn('Disposición', wcForm('disposicion'), { small: true, primary: true }), btn('Pago de capital', wcForm('pago capital'), { small: true }), btn('Pago de intereses', wcForm('pago interes'), { small: true }), btn('Comisión', wcForm('comision'), { small: true }), btn('Devengar mes', accrue, { small: true, ghost: true })) : null,
          table({ search: false, columns: [{ k: 'date', l: 'Fecha', t: 'date' }, { k: 'folio', l: 'Póliza', t: 'code' }, { k: 'concept', l: 'Concepto' }, { k: 'total', l: 'Importe', t: 'money' }], rows: moves, empty: 'Sin movimientos.', onRow: (m) => ctx.go(`polizas?id=${m.id}`) }).el,
          h('div', { class: 'section' }, dl([['Límite', mill(s.wc.limit)], ['Tasa anual', `${(s.wc.rate * 100).toFixed(2)}% (ilustrativa)`], ['Prelación', 'Se paga antes de distribuciones de capital'], ['Covenant de liquidez mínima', mill(s.liquidity_min)], ['Nota', s.wc.note]])),
        ),
      ),
    ),
  );
}

// ── Tipos de cambio ──────────────────────────────────────────────────────
export async function fx() {
  const [rates, exp] = await Promise.all([api.get('/api/fx'), api.get('/api/reports/fx')]);
  const reload = () => ctx.reload();
  const usd = rates.filter((r) => r.currency === 'USD').reverse();
  const add = async () => (await actionForm({ title: 'Registrar tipo de cambio', intro: 'Usa el FIX publicado por Banxico en el DOF o el pactado con el banco. Queda en la bitácora.', fields: [{ k: 'date', l: 'Fecha', t: 'date', req: true, def: today() }, { k: 'currency', l: 'Moneda', t: 'select', options: ['USD', 'EUR'], req: true, def: 'USD' }, { k: 'rate', l: 'Pesos por unidad', t: 'rate', req: true }, { k: 'source', l: 'Fuente', def: 'FIX Banxico' }], onSubmit: (v) => run(() => api.put('/api/fx', v), 'Tipo de cambio registrado.') })) && reload();
  const revalue = async () => (await actionForm({ title: 'Revaluación cambiaria', intro: 'Ajusta el saldo en pesos de las cuentas en moneda extranjera al tipo de cambio de cierre. La diferencia va a utilidad/pérdida cambiaria (6100).', fields: [{ k: 'date', l: 'Fecha de cierre', t: 'date', req: true, def: today() }, { k: 'rate', l: 'Tipo de cambio (vacío = el registrado)', t: 'rate' }], onSubmit: (v) => run(() => api.action('fx.revalue', v), (r) => r.results.map((x) => `${x.code}: ajuste ${money(x.diff)}`).join('\n') || 'Sin ajustes.') })) && reload();
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Tesorería', title: 'Tipos de cambio y exposición', text: 'Las garantías de artistas son la mayor exposición en dólares. La política del libro 03: cubrir progresivamente conforme los contratos se vuelven firmes (50–80% de la exposición firme a 6 meses).', actions: [can('tesoreria') ? btn('Registrar TC', add, { primary: true, icon: 'plus' }) : null, can('contabilidad') ? btn('Revaluar', revalue, { icon: 'refresh' }) : null].filter(Boolean) }),
    h('div', { class: 'grid g4' }, kpi('Tipo de cambio vigente', `$${exp.rate}`, 'MXN por USD'), kpi('Compromisos firmes en USD', money(exp.firm + exp.usdPayables, { cur: 'USD', dec: 0 }), 'artistas contratados + proveedores'), kpi('Saldo en USD', money(exp.usdCash, { cur: 'USD', dec: 0 }), 'cobertura natural'), kpi('Posición neta', money(exp.mxnAtRisk, { dec: 0 }), exp.mxnAtRisk > 0 ? 'corta en dólares: riesgo si sube el dólar' : 'larga en dólares')),
    h('div', { class: 'grid g2 section' }, card('USD/MXN registrado', usd.length > 1 ? lineChart({ labels: usd.map((r) => r.date), series: [{ name: 'USD/MXN', values: usd.map((r) => r.rate * 100) }], fmt: (v) => (v / 100).toFixed(2), labelFmt: date, axisFmt: shortDate, area: false, zero: false }) : h('div', { class: 'empty' }, 'Registra al menos dos tipos de cambio.')), card(null, table({ columns: [{ k: 'date', l: 'Fecha', t: 'date' }, { k: 'currency', l: 'Moneda' }, { k: 'rate', l: 'TC', fmt: (r) => Number(r.rate).toFixed(4), value: (r) => r.rate }, { k: 'source', l: 'Fuente' }], rows: rates, exportName: 'Tipos de cambio' }).el, { flush: true })),
  );
}

