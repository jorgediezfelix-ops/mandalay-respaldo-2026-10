// Ingresos: boletaje, patrocinios, productos por categoría, A&B, cashless y registro de ventas.
import { api, download } from '../api.js';
import { columnChart, lineChart } from '../charts.js';
import { crudPage, editEntity } from '../crud.js';
import { can, ctx } from '../ctx.js';
import { L, actionForm, badge, bankOptions, btn, card, date, shortDate, drawer, fileText, h, kpi, loadLookups, meter, mill, money, num, pageHead, pct, run, statRow, table, tabs, today } from '../ui.js';

const CHANNELS = ['taquilla', 'boletera', 'web', 'tienda', 'barra', 'b2b', 'transferencia'];
const METHODS = ['tarjeta', 'efectivo', 'cashless', 'transferencia'];

// ── Venta y reembolso ────────────────────────────────────────────────────
export async function saleForm({ categories, defaults = {} } = {}) {
  const prods = (L.data.products || []).filter((p) => p.active && (!categories || categories.includes(p.category)));
  const tickets = categories?.includes('boleto');
  const phases = (L.data.phases || []).filter((ph) => prods.some((p) => p.id === ph.product_id));
  return actionForm({
    title: 'Registrar venta',
    sub: 'Genera la póliza de ingreso automáticamente',
    intro: 'El precio se toma de la fase o del producto si lo dejas vacío. El IVA se desglosa del precio. Antes del evento el ingreso queda diferido hasta su realización.',
    fields: [
      { k: 'product_id', l: 'Producto', t: 'select', req: true, options: prods.map((p) => String(p.id)), labels: Object.fromEntries(prods.map((p) => [String(p.id), `${p.sku} · ${p.name}${p.price ? ` · ${money(p.price)}` : ' · sin precio'}`])) },
      tickets ? { k: 'phase_id', l: 'Fase de venta', t: 'select', options: phases.map((x) => String(x.id)), labels: Object.fromEntries(phases.map((x) => [String(x.id), `${prods.find((p) => p.id === x.product_id)?.sku} · ${x.name} · ${money(x.price)}`])) } : null,
      { k: 'qty', l: 'Cantidad', t: 'int', req: true, def: 1 },
      { k: 'unit_price', l: 'Precio unitario con IVA (opcional)', t: 'money' },
      { k: 'date', l: 'Fecha', t: 'date', req: true, def: today() },
      { k: 'channel', l: 'Canal', t: 'select', options: CHANNELS, req: true, def: tickets ? 'boletera' : 'taquilla' },
      { k: 'payment_method', l: 'Forma de pago', t: 'select', options: METHODS, req: true, def: 'tarjeta' },
      { k: 'fee', l: 'Comisión retenida (opcional)', t: 'money', hint: 'Vacío = la configurada para el canal (Stripe / boletera).' },
      { k: 'customer', l: 'Cliente' },
      { k: 'email', l: 'Correo' },
      { k: 'rfc', l: 'RFC (para CFDI)' },
      { k: 'external_ref', l: 'Referencia externa (orden, ticket POS)' },
      { k: 'event_day', l: 'Día del evento', t: 'select', options: ['Día 1', 'Día 2', 'Día 3', 'Día 4'] },
      { k: 'zone', l: 'Zona / punto de venta' },
      { k: 'allow_over', l: 'Autorizar sobreventa (cupo o fase agotados)', t: 'bool', full: true },
    ].filter(Boolean),
    values: defaults,
    submit: 'Registrar venta',
    onSubmit: (v) => run(() => api.action('sale.create', { ...v, product_id: Number(v.product_id), phase_id: v.phase_id ? Number(v.phase_id) : null }), 'Venta registrada y contabilizada.'),
  });
}

export function refundForm(s) {
  return actionForm({
    title: `Reembolso · ${s.folio}`,
    intro: `${s.product} ×${s.qty} · cobrado ${money(s.gross)}${s.refunded ? ` · ya reembolsado ${money(s.refunded)}` : ''}. La comisión del procesador no se recupera.`,
    fields: [
      { k: 'amount', l: 'Importe a reembolsar (vacío = total)', t: 'money' },
      { k: 'date', l: 'Fecha', t: 'date', req: true, def: today() },
      { k: 'reason', l: 'Motivo', t: 'text', full: true },
      { k: 'chargeback', l: 'Es contracargo bancario', t: 'bool' },
      { k: 'chargeback_fee', l: 'Cargo por contracargo', t: 'money' },
      { k: 'restock', l: 'Regresar a inventario (solo reembolso total)', t: 'bool' },
    ],
    submit: 'Registrar reembolso',
    onSubmit: (v) => run(() => api.action('sale.refund', { id: s.id, ...v }), 'Reembolso contabilizado.'),
  });
}

function salesTable(rows, { reload, exportName = 'Ventas' } = {}) {
  return table({
    columns: [
      { k: 'date', l: 'Fecha', t: 'date' },
      { k: 'folio', l: 'Folio', t: 'code' },
      { k: 'product', l: 'Producto' },
      { k: 'channel', l: 'Canal' },
      { k: 'payment_method', l: 'Pago' },
      { k: 'qty', l: 'Cant.', t: 'num', sum: true },
      { k: 'gross', l: 'Cobrado', t: 'money', sum: true },
      { k: 'iva', l: 'IVA', t: 'money', sum: true },
      { k: 'fee', l: 'Comisión', t: 'money', sum: true },
      { k: 'refunded', l: 'Reembolsado', t: 'money', sum: true },
      { k: 'status', l: 'Estado', t: 'badge' },
      { k: 'event_day', l: 'Día' },
      { k: '_a', l: '', nosort: true, fmt: (r) => (can('ventas') && ['pagada', 'reembolso parcial'].includes(r.status) ? btn('Reembolso', async () => (await refundForm(r)) && reload?.(), { small: true, ghost: true }) : '') },
    ],
    rows,
    exportName,
    onRow: (r) => r.journal_id && ctx.go(`polizas?id=${r.journal_id}`),
  });
}

// ── Boletaje ─────────────────────────────────────────────────────────────
export async function tickets() {
  const [tiers, be, curve, sales] = await Promise.all([api.get('/api/reports/products', { cat: 'boleto' }), api.get('/api/reports/breakeven'), api.get('/api/reports/sales-curve', { category: 'boleto' }), api.get('/api/sales', { cat: 'boleto', limit: 3000 })]);
  const reload = () => ctx.reload();
  const sold = tiers.reduce((a, t) => a + t.sold, 0);
  const comps = tiers.reduce((a, t) => a + t.comps, 0);
  const cap = tiers.reduce((a, t) => a + (t.capacity || 0), 0);
  const gross = tiers.reduce((a, t) => a + t.gross, 0);
  const net = tiers.reduce((a, t) => a + t.net, 0);
  const fee = tiers.reduce((a, t) => a + t.fee, 0);
  const actions = [
    can('ventas') ? btn('Registrar venta', async () => (await saleForm({ categories: ['boleto'] })) && reload(), { primary: true, icon: 'plus' }) : null,
    can('ventas') ? btn('Importar CSV', () => importSalesCsv(reload), { icon: 'upload' }) : null,
    can('ventas') ? btn('Órdenes del sitio web', () => importWebOrders(reload), { icon: 'upload' }) : null,
    btn('Plantilla CSV', () => run(() => download('GET', '/api/import/sales-template.csv', null, 'plantilla-ventas.csv')), { ghost: true, icon: 'download' }),
  ].filter(Boolean);
  const realization = be.realization;
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Ingresos', title: 'Boletaje', text: 'Cinco accesos con cupo, fases de venta, cortesías, reembolsos y contracargos. El ingreso se difiere hasta el evento; el IVA se causa al cobrar.', actions }),
    h(
      'div',
      { class: 'grid g6' },
      kpi('Vendidos', num(sold), `de ${num(cap)} de cupo`, meter(sold + comps, cap || 1, { mark: be.model.breakevenCalc })),
      kpi('Cortesías', num(comps), pct(cap ? comps / cap : 0) + ' del cupo'),
      kpi('Disponibles', num(cap - sold - comps)),
      kpi('Cobrado (con IVA)', mill(gross), 'neto de reembolsos'),
      kpi('Ingreso neto', mill(net - fee), `sin IVA y sin comisiones (${mill(fee)})`),
      kpi('Realización de precio', realization ? pct(realization) : '—', `promedio ${be.realGrossPerPass ? money(be.realGrossPerPass, { dec: 0 }) : '—'} vs modelo ${money(be.grossPlanPerPass, { dec: 0 })}`),
    ),
    h(
      'div',
      { class: 'grid section' },
      card(
        'Accesos',
        table({
          search: false,
          columns: [
            { k: 'name', l: 'Acceso' },
            { k: 'price', l: 'Precio', t: 'money' },
            { k: 'plan_price', l: 'Modelo', t: 'money' },
            { k: 'capacity', l: 'Cupo', t: 'num', sum: true },
            { k: 'sold', l: 'Vendidos', t: 'num', sum: true },
            { k: 'comps', l: 'Cortesías', t: 'num', sum: true },
            { k: 'available', l: 'Disponibles', t: 'num', sum: true },
            { k: '_m', l: '% vendido', value: (r) => (r.capacity ? r.sold / r.capacity : 0), fmt: (r) => h('div', { style: { minWidth: '90px' } }, pct(r.capacity ? r.sold / r.capacity : 0, 0), meter(r.sold, r.capacity || 1)) },
            { k: 'gross', l: 'Cobrado', t: 'money', sum: true },
          ],
          rows: tiers,
          onRow: async (r) => (await editEntity('products', await api.get(`/api/e/products/${r.id}`))) && reload(),
        }).el,
        { flush: true },
      ),
      card('Venta acumulada', curve.length ? lineChart({ labels: curve.map((c) => c.date), series: [{ name: 'Boletos', values: curve.map((c) => c.cumQty) }], refs: [{ value: be.model.breakevenCalc, label: `Equilibrio ${num(be.model.breakevenCalc)}` }], fmt: (v) => num(v), labelFmt: date, axisFmt: shortDate }) : h('div', { class: 'empty' }, 'Sin ventas todavía.')),
    ),
    h(
      'div',
      { class: 'section' },
      tabs(
        [
          { k: 'ventas', l: 'Ventas', count: num(sales.length) },
          { k: 'fases', l: 'Fases y precios' },
          { k: 'cortesias', l: 'Cortesías' },
        ],
        async (k, body) => {
          if (k === 'ventas') body.replaceChildren(salesTable(sales, { reload, exportName: 'Ventas de boletos' }).el);
          if (k === 'fases') body.replaceChildren((await crudPage('ticket_phases')).el);
          if (k === 'cortesias') body.replaceChildren((await crudPage('comps', { defaults: { date: today() } })).el);
        },
      ),
    ),
  );
}

async function importSalesCsv(reload) {
  const csv = await fileText();
  if (!csv) return;
  const r = await actionForm({
    title: 'Importar ventas (CSV)',
    intro: `Archivo con ${csv.split(/\r?\n/).filter(Boolean).length - 1} filas. Si una sola fila tiene error, no se importa nada. Columnas: fecha, canal, sku, cantidad, precio_unitario, metodo_pago, referencia…`,
    fields: [{ k: 'allow_over', l: 'Autorizar sobreventa', t: 'bool' }],
    submit: 'Importar',
    onSubmit: (v) => run(() => api.action('sales.import', { csv, ...v }), (x) => `${num(x.imported)} ventas importadas y contabilizadas.`),
  });
  if (r) reload();
}
async function importWebOrders(reload) {
  const r = await actionForm({
    title: 'Órdenes pagadas del sitio web',
    intro: h('div', null, 'Pega una orden o una lista de órdenes en el formato que envía el sitio (lib/stripe.mjs → ORDER_WEBHOOK_URL). Las sesiones ya registradas se omiten. Para recibirlas en automático, arranca el sistema con ', h('code', null, 'INGEST_TOKEN'), ' (ver Configuración).'),
    fields: [{ k: 'json', l: 'JSON de órdenes', t: 'textarea', req: true, full: true, ph: '[{"type":"order.paid","session":"cs_test_…","total":2180000,"currency":"mxn","items":"ticket-gax2","created":1790000000}]' }],
    submit: 'Registrar',
    onSubmit: (v) => {
      let orders;
      try {
        orders = JSON.parse(v.json);
      } catch {
        throw new Error('El texto no es JSON válido.');
      }
      return run(() => api.action('web.import', { orders }), (x) => `${x.created} órdenes registradas · ${x.duplicates} duplicadas omitidas.`);
    },
  });
  if (r) reload();
}

// ── Patrocinios ──────────────────────────────────────────────────────────
const STAGES = ['pipeline', 'calificado', 'propuesta', 'term sheet', 'firmado', 'cobrado', 'perdido'];
export async function sponsors() {
  const [rows, ar] = await Promise.all([api.get('/api/sponsors'), api.get('/api/reports/aging', { kind: 'cxc' })]);
  const reload = () => ctx.reload();
  const active = rows.filter((r) => r.status !== 'perdido');
  const signed = rows.filter((r) => ['firmado', 'cobrado'].includes(r.status));
  const sum = (list, k) => list.reduce((a, r) => a + (r[k] || 0), 0);
  const budget = (ctx.meta.settings.model[ctx.meta.settings.scenario] || {}).sponsorship * 1e8;
  return h(
    'div',
    null,
    pageHead({
      eyebrow: 'Ingresos',
      title: 'Patrocinios',
      text: 'El pipeline no es efectivo: solo se factura a contratos firmados. Cada exhibición genera su CFDI y su cuenta por cobrar; el ingreso se reconoce al realizarse el evento.',
      actions: [can('ingresos') ? btn('Nuevo patrocinador', async () => (await editEntity('sponsors', null, { defaults: { status: 'pipeline', currency: 'MXN' } })) && reload(), { primary: true, icon: 'plus' }) : null].filter(Boolean),
    }),
    h(
      'div',
      { class: 'grid g6' },
      kpi('Pipeline activo', mill(sum(active, 'cash_value')), `${active.length} marcas`),
      kpi('Firmado (efectivo)', mill(sum(signed, 'cash_value')), `presupuesto ${mill(budget)}`, meter(sum(signed, 'cash_value'), budget || 1, { mark: 75e8 })),
      kpi('Facturado', mill(sum(rows, 'invoiced')), 'con IVA'),
      kpi('Cobrado', mill(sum(rows, 'collected'))),
      kpi('Por cobrar', mill(sum(rows, 'receivable')), `${ar.rows.length} facturas abiertas`),
      kpi('En especie recibido', mill(sum(rows, 'inkind_received')), `comprometido ${mill(sum(signed, 'inkind_value'))}`),
    ),
    h(
      'div',
      { class: 'grid g3 section' },
      card(
        'Embudo comercial',
        h(
          'div',
          null,
          STAGES.map((s) => {
            const list = rows.filter((r) => r.status === s);
            return h('div', { style: { margin: '8px 0' } }, h('div', { class: 'stat-row', style: { border: 0, padding: '0 0 4px' } }, h('span', null, badge(s)), h('b', null, `${list.length} · ${mill(sum(list, 'cash_value'))}`)), meter(sum(list, 'cash_value'), Math.max(1, ...STAGES.map((x) => sum(rows.filter((r) => r.status === x), 'cash_value')))));
          }),
        ),
        { sub: 'valor en efectivo' },
      ),
      h(
        'div',
        { class: 'span2' },
        card(
          'Patrocinadores',
          table({
            search: false,
            columns: [
              { k: 'code', l: 'Clave', t: 'code' },
              { k: 'name', l: 'Marca' },
              { k: 'category', l: 'Propiedad' },
              { k: 'status', l: 'Estado', t: 'badge' },
              { k: 'cash_value', l: 'Efectivo', t: 'money', sum: true },
              { k: 'inkind_value', l: 'Especie', t: 'money', sum: true },
              { k: 'invoiced', l: 'Facturado', t: 'money', sum: true },
              { k: 'collected', l: 'Cobrado', t: 'money', sum: true },
              { k: 'receivable', l: 'Por cobrar', t: 'money', sum: true },
            ],
            rows,
            exportName: 'Patrocinadores',
            onRow: (r) => sponsorDetail(r, reload),
          }).el,
          { flush: true },
        ),
      ),
    ),
    h(
      'div',
      { class: 'section' },
      card(
        'Antigüedad de cuentas por cobrar',
        table({
          search: false,
          columns: [
            { k: 'party', l: 'Patrocinador' },
            { k: 'doc', l: 'Factura', t: 'code' },
            { k: 'date', l: 'Emitida', t: 'date' },
            { k: 'due', l: 'Vence', t: 'date' },
            { k: 'bucket', l: 'Antigüedad', fmt: (r) => badge(r.bucket, r.bucket === 'Corriente' ? 'good' : r.bucket === '1–30' ? 'warn' : 'bad') },
            { k: 'mxn', l: 'Saldo', t: 'money', sum: true },
          ],
          rows: ar.rows,
          exportName: 'CxC patrocinios',
          empty: 'Sin saldos por cobrar.',
        }).el,
        { flush: true },
      ),
    ),
  );
}

function sponsorDetail(s, reload) {
  const iva = ctx.meta.settings.tax.iva ?? 0.16;
  const d = drawer({
    title: s.name,
    sub: `${s.code} · ${s.category || ''}`,
    wide: true,
    body: h(
      'div',
      null,
      h('div', { class: 'grid g4' }, kpi('Efectivo', mill(s.cash_value)), kpi('Facturado', mill(s.invoiced)), kpi('Cobrado', mill(s.collected)), kpi('Especie recibida', mill(s.inkind_received))),
      h('div', { class: 'section' }, h('h3', null, 'Exhibiciones')),
      table({
        search: false,
        columns: [
          { k: 'n', l: '#', t: 'num' },
          { k: 'pct', l: '%', t: 'pct' },
          { k: 'amount', l: 'Base', t: 'money', sum: true },
          { k: '_t', l: 'Total con IVA', t: 'money', value: (r) => r.amount + Math.round(r.amount * iva), sum: true },
          { k: 'due_date', l: 'Vence', t: 'date' },
          { k: 'invoice_folio', l: 'Factura', t: 'code' },
          { k: 'collected', l: 'Cobrado', t: 'money', sum: true },
          { k: 'status', l: 'Estado', t: 'badge' },
          {
            k: '_a',
            l: '',
            nosort: true,
            fmt: (r) =>
              h(
                'span',
                { style: { display: 'flex', gap: '6px' } },
                !r.invoice_journal && can('ingresos') ? btn('Facturar', () => invoiceInstallment(r, s, d), { small: true, primary: true }) : null,
                r.invoice_journal && r.status !== 'cobrada' && (can('ingresos') || can('tesoreria')) ? btn('Registrar cobro', () => collectInstallment(r, d), { small: true, primary: true }) : null,
                !r.invoice_journal && can('ingresos') ? btn('Editar', async () => (await editEntity('sponsor_installments', await api.get(`/api/e/sponsor_installments/${r.id}`))) && (d.close(), reload()), { small: true, ghost: true }) : null,
              ),
          },
        ],
        rows: s.installments,
      }).el,
      h('div', { class: 'section' }, h('div', { class: 'toolbar' }, h('h3', { style: { margin: 0 } }, 'Derechos y notas'), h('span', { class: 'grow' }))),
      h('p', { class: 'dim' }, s.rights || 'Sin derechos capturados.'),
    ),
    actions: [
      can('ingresos') ? { label: 'Agregar exhibición', onClick: async (c) => (await editEntity('sponsor_installments', null, { defaults: { sponsor_id: s.id, n: s.installments.length + 1 } })) && (c(), reload()) } : null,
      can('ingresos') ? { label: 'Registrar especie', onClick: () => inkind(s, d) } : null,
      { label: 'Editar patrocinador', onClick: async (c) => (await editEntity('sponsors', await api.get(`/api/e/sponsors/${s.id}`))) && (c(), reload()) },
      { label: 'Cerrar', primary: true, onClick: (c) => c() },
    ].filter(Boolean),
  });
  async function invoiceInstallment(r, sp, dd) {
    const ok = await actionForm({
      title: `Facturar exhibición ${r.n} · ${sp.name}`,
      intro: `Base ${money(r.amount)} + IVA = ${money(r.amount + Math.round(r.amount * iva))}. Antes del evento se registra como ingreso diferido; el IVA queda "no cobrado" hasta el cobro.`,
      fields: [
        { k: 'date', l: 'Fecha', t: 'date', req: true, def: today() },
        { k: 'folio', l: 'Serie y folio' },
        { k: 'cfdi_uuid', l: 'UUID del CFDI', full: true },
      ],
      submit: 'Facturar',
      onSubmit: (v) => run(() => api.action('sponsor.invoice', { id: r.id, ...v }), 'Factura contabilizada.'),
    });
    if (ok) (dd.close(), reload());
  }
  async function collectInstallment(r, dd) {
    const total = r.amount + Math.round(r.amount * iva);
    const ok = await actionForm({
      title: `Cobro · exhibición ${r.n}`,
      intro: `Pendiente ${money(total - r.collected)}.`,
      fields: [
        { k: 'bank_account', l: 'Cuenta receptora', t: 'select', req: true, options: bankOptions().map(([v]) => String(v)), labels: Object.fromEntries(bankOptions().map(([v, l]) => [String(v), l])) },
        { k: 'amount', l: 'Importe cobrado (vacío = total pendiente)', t: 'money' },
        { k: 'date', l: 'Fecha', t: 'date', req: true, def: today() },
      ],
      values: { bank_account: String((L.data.banks.find((b) => b.code === 'BA-003') || {}).id || '') },
      submit: 'Registrar cobro',
      onSubmit: (v) => run(() => api.action('sponsor.collect', { id: r.id, ...v, bank_account: Number(v.bank_account) }), 'Cobro registrado.'),
    });
    if (ok) (dd.close(), reload());
  }
  async function inkind(sp, dd) {
    const ok = await actionForm({
      title: `Patrocinio en especie · ${sp.name}`,
      intro: 'Registra el bien o servicio recibido como costo en su código y lo compensa en "Compensación por patrocinio en especie" (igual que el modelo).',
      fields: [
        { k: 'description', l: 'Qué se recibió', req: true, full: true },
        { k: 'value', l: 'Valor', t: 'money', req: true },
        { k: 'cost_code', l: 'Código de costo que sustituye', t: 'code', req: true },
        { k: 'date', l: 'Fecha', t: 'date', req: true, def: today() },
      ],
      submit: 'Registrar',
      onSubmit: (v) => run(() => api.action('sponsor.inkind', { sponsor_id: sp.id, ...v }), 'Especie registrada.'),
    });
    if (ok) (dd.close(), reload());
  }
}

// ── Productos por categoría (VIP, A&B, merch, movilidad) ─────────────────
async function productPage({ eyebrow = 'Ingresos', title, text, categories, extra }) {
  const [prods, sales, inv] = await Promise.all([api.get('/api/reports/products', { cat: categories.join(',') }), api.get('/api/sales', { cat: categories.join(','), limit: 3000 }), api.get('/api/inventory')]);
  const reload = () => ctx.reload();
  const tracked = inv.filter((p) => categories.includes(p.category));
  const gross = prods.reduce((a, p) => a + p.gross, 0);
  const net = prods.reduce((a, p) => a + p.net, 0);
  const cogs = prods.reduce((a, p) => a + p.cogs, 0);
  const stockValue = tracked.reduce((a, p) => a + p.stock * p.avg_cost, 0);
  const actions = [
    can('ventas') ? btn('Registrar venta', async () => (await saleForm({ categories })) && reload(), { primary: true, icon: 'plus' }) : null,
    tracked.length && (can('ventas') || can('compras')) ? btn('Ajuste de inventario', () => inventoryForm(tracked, reload)) : null,
    can('ventas') ? btn('Nuevo producto', async () => (await editEntity('products', null, { defaults: { category: categories[0], iva_rate: 0.16, active: 1, deferred: ['merch', 'bebida', 'alimento'].includes(categories[0]) ? 0 : 1 } })) && (await loadLookups(), reload()), { icon: 'plus' }) : null,
  ].filter(Boolean);
  return h(
    'div',
    null,
    pageHead({ eyebrow, title, text, actions }),
    h('div', { class: 'grid g4' }, kpi('Cobrado (con IVA)', mill(gross), 'neto de reembolsos'), kpi('Ingreso sin IVA', mill(net)), kpi('Costo de ventas', mill(cogs), `margen bruto ${pct(net ? (net - cogs) / net : 0)}`), tracked.length ? kpi('Inventario valuado', mill(stockValue), `${tracked.length} productos con control`) : kpi('Productos', num(prods.length))),
    extra || null,
    h(
      'div',
      { class: 'section' },
      card(
        'Productos',
        table({
          columns: [
            { k: 'sku', l: 'SKU', t: 'code' },
            { k: 'name', l: 'Producto' },
            { k: 'category', l: 'Categoría' },
            { k: 'price', l: 'Precio', t: 'money' },
            { k: 'capacity', l: 'Cupo', t: 'num' },
            { k: 'sold', l: 'Vendidos', t: 'num', sum: true },
            { k: 'available', l: 'Disponibles', t: 'num' },
            { k: 'stock', l: 'Existencia', t: 'num' },
            { k: 'gross', l: 'Cobrado', t: 'money', sum: true },
            { k: 'net', l: 'Sin IVA', t: 'money', sum: true },
            { k: 'cogs', l: 'Costo', t: 'money', sum: true },
            { k: 'active', l: 'Activo', fmt: (r) => (r.active ? 'Sí' : 'No') },
          ],
          rows: prods,
          exportName: title,
          onRow: async (r) => (await editEntity('products', await api.get(`/api/e/products/${r.id}`))) && reload(),
        }).el,
        { flush: true },
      ),
    ),
    h('div', { class: 'section' }, card('Ventas', salesTable(sales, { reload, exportName: `Ventas ${title}` }).el, { flush: true })),
  );
}

function inventoryForm(tracked, reload) {
  return actionForm({
    title: 'Ajuste de inventario',
    intro: 'Merma o faltante: cantidad negativa (se carga a mermas al costo promedio). Sobrante: positiva. Entrada sin factura (consignación, especie): elige "entrada" e indica el costo.',
    fields: [
      { k: 'product_id', l: 'Producto', t: 'select', req: true, options: tracked.map((p) => String(p.id)), labels: Object.fromEntries(tracked.map((p) => [String(p.id), `${p.sku} · ${p.name} (existencia ${p.stock})`])) },
      { k: 'type', l: 'Tipo', t: 'select', options: ['merma', 'ajuste', 'entrada'], req: true, def: 'merma' },
      { k: 'qty', l: 'Cantidad (±)', t: 'int', req: true },
      { k: 'unit_cost', l: 'Costo unitario (solo entrada)', t: 'money' },
      { k: 'date', l: 'Fecha', t: 'date', req: true, def: today() },
      { k: 'location', l: 'Almacén / punto' },
      { k: 'notes', l: 'Notas', t: 'textarea' },
    ],
    submit: 'Registrar',
    onSubmit: (v) => run(() => api.action('inventory.adjust', { ...v, product_id: Number(v.product_id) }), 'Inventario actualizado.').then(() => reload()),
  });
}

export const hospitality = () => productPage({ title: 'VIP, mesas y paquetes', text: 'Mesas, decks, servicio de botella, entrada rápida, paquetes oficiales, kits y rentas. Los que tienen cupo no se sobrevenden sin autorización.', categories: ['vip', 'paquete', 'kit', 'renta'] });
export const merch = () => productPage({ title: 'Merch y souvenirs', text: 'Inventario a costo promedio, venta en preventa y en tienda oficial, mermas y merch de artistas en consignación.', categories: ['merch'] });
export const mobility = () => productPage({ title: 'Estacionamiento y movilidad', text: 'Estacionamiento general, premium y privado; park & ride, shuttles y traslados. Cupos por producto.', categories: ['estacionamiento', 'movilidad'] });

export async function fnb() {
  const [ops, cl, permits] = await Promise.all([api.get('/api/e/operators'), api.get('/api/reports/cashless'), api.get('/api/permits')]);
  const alc = permits.find((p) => p.code === 'MP-ALC-001');
  const reload = () => ctx.reload();
  const extra = h(
    'div',
    { class: 'grid g3 section' },
    card(
      'Permiso de venta de alcohol',
      alc ? h('div', null, statRow('Trámite', alc.route || '—'), statRow('Autoridad', alc.authority), statRow('Estado', badge(alc.status)), statRow('Derecho', alc.fee_quoted ? `${money(alc.fee_quoted)} · pagado ${money(alc.fee_paid)}` : 'Sin determinar')) : 'No está en la matriz.',
      { actions: [btn('Matriz de permisos', () => ctx.go('permisos'), { small: true, ghost: true })] },
    ),
    h(
      'div',
      { class: 'span2' },
      card(
        'Operadores y concesiones',
        table({
          search: false,
          columns: [
            { k: 'name', l: 'Operador' },
            { k: 'alcohol', l: 'Alcohol', fmt: (r) => (r.alcohol ? 'Sí' : 'No') },
            { k: 'share_pct', l: 'Participación', t: 'pct' },
            { k: 'min_guarantee', l: 'Mínimo garantizado', t: 'money' },
            { k: '_s', l: 'Liquidado (participación + IVA)', t: 'money', value: (r) => cl.settlements.filter((s) => s.operator_id === r.id).reduce((a, s) => a + s.share + s.share_iva, 0) },
          ],
          rows: ops,
          onRow: async (r) => (await editEntity('operators', await api.get(`/api/e/operators/${r.id}`))) && reload(),
        }).el,
        {
          flush: true,
          actions: [
            can('ingresos') ? btn('Nuevo operador', async () => (await editEntity('operators', null, { defaults: { type: 'ayb', active: 1 } })) && (await loadLookups(), reload()), { small: true }) : null,
            can('ingresos') ? btn('Liquidar operador', () => settleOperatorForm(reload), { small: true, primary: true }) : null,
          ].filter(Boolean),
        },
      ),
    ),
    h(
      'div',
      { class: 'span2', style: { gridColumn: '1 / -1' } },
      card(
        'Liquidaciones con operadores',
        table({
          search: false,
          columns: [
            { k: 'date', l: 'Fecha', t: 'date' },
            { k: 'operator', l: 'Operador' },
            { k: 'event_day', l: 'Día' },
            { k: 'gross_sales', l: 'Ventas del operador', t: 'money', sum: true },
            { k: 'cashless_sales', l: 'De ellas cashless', t: 'money', sum: true },
            { k: 'share', l: 'Participación', t: 'money', sum: true },
            { k: 'share_iva', l: 'IVA', t: 'money', sum: true },
            { k: 'payout', l: 'Pago al operador', t: 'money', sum: true },
          ],
          rows: cl.settlements,
          empty: 'Sin liquidaciones.',
          onRow: (r) => r.journal_id && ctx.go(`polizas?id=${r.journal_id}`),
        }).el,
        { flush: true },
      ),
    ),
  );
  return productPage({ title: 'Alimentos y bebidas', text: 'Modelo base: operador con participación del promotor sobre ventas sin IVA. Si el SPV opera barras propias, sus ventas e inventario de bebidas se llevan aquí.', categories: ['bebida', 'alimento'], extra });
}

function settleOperatorForm(reload) {
  const ops = L.data.operators || [];
  return actionForm({
    title: 'Liquidación con operador',
    intro: 'Participación = ventas sin IVA × %. Se descuenta (con su IVA) de lo cobrado por cashless en sus puntos; el resto se le paga. Si el saldo es negativo, el operador le debe al SPV.',
    fields: [
      { k: 'operator_id', l: 'Operador', t: 'select', req: true, options: ops.map((o) => String(o.id)), labels: Object.fromEntries(ops.map((o) => [String(o.id), `${o.name}${o.share_pct ? ` · ${pct(o.share_pct)}` : ''}`])) },
      { k: 'date', l: 'Fecha', t: 'date', req: true, def: today() },
      { k: 'event_day', l: 'Día del evento', t: 'select', options: ['Día 1', 'Día 2', 'Día 3', 'Día 4', 'Evento completo'] },
      { k: 'gross_sales', l: 'Ventas totales del operador (con IVA)', t: 'money', req: true },
      { k: 'cashless_sales', l: 'Ventas cobradas por cashless', t: 'money', req: true },
      { k: 'share', l: 'Participación (vacío = calcular con el %)', t: 'money' },
      { k: 'bank_account', l: 'Cuenta de pago', t: 'select', options: bankOptions((b) => b.status === 'activa').map(([v]) => String(v)), labels: Object.fromEntries(bankOptions().map(([v, l]) => [String(v), l])) },
      { k: 'notes', l: 'Notas', t: 'textarea' },
    ],
    submit: 'Liquidar y contabilizar',
    onSubmit: (v) => run(() => api.action('operator.settle', { ...v, operator_id: Number(v.operator_id), bank_account: v.bank_account ? Number(v.bank_account) : null }), 'Liquidación contabilizada.').then(() => reload()),
  });
}

// ── Cashless ─────────────────────────────────────────────────────────────
export async function cashless() {
  const d = await api.get('/api/reports/cashless');
  const s = d.summary;
  const reload = () => ctx.reload();
  const byDay = {};
  for (const t of d.tx) if (t.event_day) (byDay[t.event_day] ||= {})[t.type] = ((byDay[t.event_day] ||= {})[t.type] || 0) + t.amount;
  const daysL = Object.keys(byDay).sort();
  return h(
    'div',
    null,
    pageHead({
      eyebrow: 'Ingresos',
      title: 'Cashless',
      text: 'Las recargas son dinero de los asistentes (pasivo) hasta que se consumen, se reembolsan o vencen según los términos. Los consumos en concesiones se deben al operador hasta su liquidación.',
      actions: [can('tesoreria') || can('ingresos') ? btn('Registrar movimiento', () => cashlessForm(reload), { primary: true, icon: 'plus' }) : null].filter(Boolean),
    }),
    h('div', { class: 'grid g6' }, kpi('Recargas', mill(s.topups)), kpi('Consumo en concesiones', mill(s.operatorSpend)), kpi('Consumo en ventas propias', mill(s.ownSpend)), kpi('Reembolsos de saldo', mill(s.refunds)), kpi('Saldo de asistentes (pasivo)', mill(s.liability), s.breakage ? `no reclamado reconocido ${mill(s.breakage)}` : 'aún no hay saldo no reclamado'), kpi('Saldo en el proveedor', mill(s.providerBalance), `liquidado al SPV ${mill(s.settled)}`)),
    h(
      'div',
      { class: 'grid g2 section' },
      card(
        'Cuadre del saldo de asistentes',
        h('div', null, statRow('Recargas', money(s.topups)), statRow('− Consumo en concesiones', money(-s.operatorSpend)), statRow('− Consumo en ventas propias', money(-s.ownSpend)), statRow('− Reembolsos', money(-s.refunds)), statRow('− No reclamado reconocido', money(-s.breakage)), statRow('= Saldo esperado', money(s.topups - s.operatorSpend - s.ownSpend - s.refunds - s.breakage)), statRow('Saldo en contabilidad (2150)', money(s.liability), Math.abs(s.topups - s.operatorSpend - s.ownSpend - s.refunds - s.breakage - s.liability) > 100 ? 'bad' : 'good')),
        { sub: 'debe coincidir con el reporte del proveedor' },
      ),
      card('Movimientos por día del evento', daysL.length ? columnChart({ labels: daysL, series: [{ name: 'Recargas', values: daysL.map((x) => byDay[x].recarga || 0) }, { name: 'Consumo en concesiones', values: daysL.map((x) => byDay[x]['consumo operador'] || 0) }] }) : h('div', { class: 'empty' }, 'Sin movimientos por día.')),
    ),
    h(
      'div',
      { class: 'section' },
      card(
        'Movimientos',
        table({
          columns: [
            { k: 'date', l: 'Fecha', t: 'date' },
            { k: 'type', l: 'Tipo', t: 'badge' },
            { k: 'event_day', l: 'Día' },
            { k: 'operator', l: 'Operador' },
            { k: 'amount', l: 'Importe', t: 'money', sum: true },
            { k: 'ref', l: 'Referencia' },
          ],
          rows: d.tx,
          exportName: 'Movimientos cashless',
          onRow: (r) => r.journal_id && ctx.go(`polizas?id=${r.journal_id}`),
        }).el,
        { flush: true },
      ),
    ),
  );
}
function cashlessForm(reload) {
  const ops = L.data.operators || [];
  return actionForm({
    title: 'Movimiento cashless',
    intro: 'Recarga: entra al saldo del proveedor y crea el pasivo. Consumo en concesión: pasa del pasivo de asistentes a "por pagar al operador". Liquidación: el proveedor deposita al SPV.',
    fields: [
      { k: 'type', l: 'Tipo', t: 'select', req: true, options: ['recarga', 'consumo operador', 'reembolso', 'no reclamado', 'comision', 'liquidacion'], labels: { comision: 'comisión del proveedor', liquidacion: 'liquidación del proveedor al SPV' } },
      { k: 'amount', l: 'Importe', t: 'money', req: true },
      { k: 'date', l: 'Fecha', t: 'date', req: true, def: today() },
      { k: 'operator_id', l: 'Operador (consumo)', t: 'select', options: ops.map((o) => String(o.id)), labels: Object.fromEntries(ops.map((o) => [String(o.id), o.name])) },
      { k: 'bank_account', l: 'Cuenta receptora (liquidación)', t: 'select', options: bankOptions().map(([v]) => String(v)), labels: Object.fromEntries(bankOptions().map(([v, l]) => [String(v), l])) },
      { k: 'event_day', l: 'Día del evento', t: 'select', options: ['Día 1', 'Día 2', 'Día 3', 'Día 4'] },
      { k: 'ref', l: 'Referencia / reporte del proveedor', full: true },
    ],
    submit: 'Registrar',
    onSubmit: (v) => run(() => api.action('cashless.tx', { ...v, operator_id: v.operator_id ? Number(v.operator_id) : null, bank_account: v.bank_account ? Number(v.bank_account) : null }), 'Movimiento contabilizado.').then(() => reload()),
  });
}

// ── Registro de ventas y corte diario ───────────────────────────────────
export async function salesLog(params) {
  const q = { from: params.from || '', to: params.to || '', channel: params.channel || '', q: params.q || '' };
  const [rows, daily] = await Promise.all([api.get('/api/sales', { ...q, limit: 5000 }), api.get('/api/reports/sales-daily', { from: q.from || undefined, to: q.to || undefined })]);
  const reload = () => ctx.reload();
  const from = h('input', { class: 'input', type: 'date', value: q.from, 'aria-label': 'Desde' });
  const to = h('input', { class: 'input', type: 'date', value: q.to, 'aria-label': 'Hasta' });
  const ch = h('select', { class: 'select', 'aria-label': 'Canal' }, h('option', { value: '' }, 'Todos los canales'), CHANNELS.map((c) => h('option', { value: c, selected: c === q.channel }, c)));
  const apply = () => ctx.go(`ventas?${new URLSearchParams(Object.entries({ from: from.value, to: to.value, channel: ch.value }).filter(([, v]) => v))}`);
  const dayGroups = {};
  for (const r of daily) {
    const k = r.date;
    (dayGroups[k] ||= { date: k, orders: 0, qty: 0, gross: 0, iva: 0, fees: 0, efectivo: 0, tarjeta: 0, cashless: 0, transferencia: 0 });
    const g = dayGroups[k];
    g.orders += r.orders;
    g.qty += r.qty;
    g.gross += r.gross;
    g.iva += r.iva;
    g.fees += r.fees;
    g[r.payment_method] = (g[r.payment_method] || 0) + r.gross;
  }
  return h(
    'div',
    null,
    pageHead({ eyebrow: 'Ingresos', title: 'Registro de ventas', text: 'Todas las ventas con su póliza. El corte diario cuadra por forma de pago: efectivo contra arqueo, tarjeta contra terminal y cashless contra el proveedor.', actions: [can('ventas') ? btn('Registrar venta', async () => (await saleForm()) && reload(), { primary: true, icon: 'plus' }) : null].filter(Boolean) }),
    h('div', { class: 'toolbar' }, from, to, ch, btn('Filtrar', apply, { small: true }), btn('Limpiar', () => ctx.go('ventas'), { small: true, ghost: true })),
    tabs(
      [
        { k: 'ventas', l: 'Ventas', count: num(rows.length) },
        { k: 'corte', l: 'Corte diario' },
      ],
      (k, body) => {
        if (k === 'ventas') body.replaceChildren(salesTable(rows, { reload, exportName: 'Registro de ventas' }).el);
        else
          body.replaceChildren(
            table({
              columns: [
                { k: 'date', l: 'Fecha', t: 'date' },
                { k: 'orders', l: 'Operaciones', t: 'num', sum: true },
                { k: 'qty', l: 'Unidades', t: 'num', sum: true },
                { k: 'efectivo', l: 'Efectivo', t: 'money', sum: true },
                { k: 'tarjeta', l: 'Tarjeta', t: 'money', sum: true },
                { k: 'cashless', l: 'Cashless', t: 'money', sum: true },
                { k: 'transferencia', l: 'Transferencia', t: 'money', sum: true },
                { k: 'gross', l: 'Total cobrado', t: 'money', sum: true },
                { k: 'iva', l: 'IVA', t: 'money', sum: true },
                { k: 'fees', l: 'Comisiones', t: 'money', sum: true },
              ],
              rows: Object.values(dayGroups).sort((a, b) => (a.date < b.date ? 1 : -1)),
              exportName: 'Corte diario de ventas',
            }).el,
          );
      },
    ),
  );
}

