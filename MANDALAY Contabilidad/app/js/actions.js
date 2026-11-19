// Acciones de flujo de trabajo compartidas entre pantallas (pagos, OCs, presupuesto).
import { api } from './api.js';
import { ctx } from './ctx.js';
import { actionForm, bankOptions, confirmBox, dl, h, money, run, today } from './ui.js';

const after = () => ctx.refreshNav();

export async function approvePayment(p) {
  const needBoard = p.band === 5 && !p.board_ref;
  const ok = needBoard
    ? await actionForm({
        title: `Aprobar ${p.folio}`,
        intro: 'Banda > 15 M: el Master Plan exige el acta del Consejo.',
        fields: [{ k: 'board_ref', l: 'Referencia del acta del Consejo', t: 'text', req: true, full: true }],
        submit: 'Aprobar',
        onSubmit: (v) => api.action('payment.approve', { id: p.id, ...v }),
      })
    : (await confirmBox(`Aprobar ${p.folio}`, `${p.payee || ''}\n${money(p.amount, { cur: p.currency })} (${money(p.mxn)} MXN)\nRegla: ${p.rule}`, { label: 'Aprobar' })) && (await run(() => api.action('payment.approve', { id: p.id }), (r) => (r.done ? 'Pago aprobado: listo para liberar.' : 'Aprobación registrada: falta otra firma.')));
  after();
  return ok;
}
export async function rejectPayment(p) {
  const r = await actionForm({ title: `Rechazar ${p.folio}`, fields: [{ k: 'reason', l: 'Motivo', t: 'textarea', req: true }], submit: 'Rechazar', onSubmit: (v) => api.action('payment.reject', { id: p.id, ...v }) });
  after();
  return r;
}
export async function releasePayment(p) {
  const r = await actionForm({
    title: `Liberar pago ${p.folio}`,
    sub: 'Tesorería',
    intro: h('div', null, dl([['Beneficiario', p.payee], ['Importe', money(p.amount, { cur: p.currency })], ['Aprobado por', JSON.parse(p.approvals || '[]').map((a) => a.name || a.user).join(', ') || '—']])),
    fields: [
      { k: 'bank_account', l: 'Cuenta de salida', t: 'select', options: bankOptions((b) => b.status === 'activa').map(([v]) => String(v)), labels: Object.fromEntries(bankOptions((b) => b.status === 'activa').map(([v, l]) => [String(v), l])), req: true },
      { k: 'date', l: 'Fecha de pago', t: 'date', req: true, def: today() },
      ...(p.currency !== 'MXN' ? [{ k: 'fx_rate', l: `Tipo de cambio ${p.currency} del pago`, t: 'rate', hint: 'Vacío = el registrado para la fecha.' }] : []),
      { k: 'reference', l: 'Referencia (SPEI / transferencia)', t: 'text', full: true },
    ],
    values: { bank_account: p.bank_account ? String(p.bank_account) : '', date: today() },
    submit: 'Liberar y contabilizar',
    onSubmit: (v) => run(() => api.action('payment.release', { id: p.id, ...v, bank_account: Number(v.bank_account) }), 'Pago liberado y contabilizado.'),
  });
  after();
  return r;
}

export async function approvePO(po) {
  const needBoard = po.band === 5 && !po.board_ref;
  const r = needBoard
    ? await actionForm({ title: `Aprobar ${po.folio}`, intro: 'Banda > 15 M: requiere acta del Consejo.', fields: [{ k: 'board_ref', l: 'Acta del Consejo', t: 'text', req: true, full: true }], submit: 'Aprobar', onSubmit: (v) => api.action('po.approve', { id: po.id, ...v }) })
    : (await confirmBox(`Aprobar ${po.folio}`, `${po.vendor || ''} · ${po.description}\n${money(po.total, { cur: po.currency })}`, { label: 'Aprobar' })) && (await run(() => api.action('po.approve', { id: po.id }), (x) => (x.done ? 'OC aprobada.' : 'Aprobación registrada: falta otra firma.')));
  after();
  return r;
}

export async function approveTransfer(t) {
  const r = await actionForm({
    title: 'Aprobar transferencia de presupuesto',
    intro: `${t.from_line} → ${t.to_line} · ${money(t.amount)}`,
    fields: [{ k: 'board_ref', l: 'Acta del Consejo (si usa > 50% de la contingencia)', t: 'text', full: true }],
    submit: 'Aprobar',
    onSubmit: (v) => run(() => api.action('budget.approveTransfer', { id: t.id, ...v }), 'Transferencia aprobada.'),
  });
  after();
  return r;
}

// Solicitud de pago genérica (permiso, impuesto, otro).
export async function requestPayment(defaults = {}) {
  const r = await actionForm({
    title: 'Solicitar pago',
    sub: 'Pago sin factura de proveedor',
    intro: 'Impuestos, derechos o gastos menores. Pasa por la misma matriz de aprobaciones. Los pagos "otro" son excepción a la política de compras.',
    fields: [
      { k: 'payee_type', l: 'Tipo', t: 'select', options: ['impuesto', 'otro'], req: true },
      { k: 'account', l: 'Cuenta de cargo', t: 'account', req: true },
      { k: 'cost_code', l: 'Código de costo (si es gasto)', t: 'code' },
      { k: 'amount', l: 'Importe (MXN)', t: 'money', req: true },
      { k: 'date', l: 'Fecha programada', t: 'date', def: today() },
      { k: 'description', l: 'Concepto', t: 'text', req: true, full: true },
    ],
    values: defaults,
    submit: 'Solicitar',
    onSubmit: (v) => run(() => api.action('payment.request', v), 'Pago solicitado: pasa a aprobación.'),
  });
  after();
  return r;
}
