// Motor de partida doble. Toda póliza pasa por aquí: valida cuadre, cuentas, centros de costo y período abierto.
import { audit } from './audit.mjs';
import { bad, isDate, nowIso, periodOf } from './money.mjs';

const TYPE_NAME = { I: 'Ingreso', E: 'Egreso', D: 'Diario' };

export function periodOpen(db, period) {
  const p = db.get('SELECT status FROM periods WHERE id = ?', period);
  if (!p) {
    db.run("INSERT INTO periods (id, status) VALUES (?, 'abierto')", period);
    return true;
  }
  return p.status === 'abierto';
}

// lines: [{ account, debit, credit, cost_center, cost_code, description, currency, fx_rate, amount_fc, party_type, party_id, cfdi_uuid }]
export function post(db, user, { date, type = 'D', concept, source = {}, lines, draft = false }) {
  if (!isDate(date)) throw bad('Fecha de póliza no válida.');
  if (!TYPE_NAME[type]) throw bad('Tipo de póliza no válido (I, E o D).');
  if (!concept || !String(concept).trim()) throw bad('La póliza necesita un concepto.');
  const period = periodOf(date);
  if (!periodOpen(db, period)) throw bad(`El período ${period} está cerrado. Reábrelo o usa una fecha de un período abierto.`);

  const clean = [];
  for (const l of lines || []) {
    let debit = Math.round(Number(l.debit) || 0);
    let credit = Math.round(Number(l.credit) || 0);
    if (debit < 0) [debit, credit] = [0, credit - debit];
    if (credit < 0) [debit, credit] = [debit - credit, 0];
    if (debit && credit) {
      const net = debit - credit;
      debit = Math.max(net, 0);
      credit = Math.max(-net, 0);
    }
    if (!debit && !credit) continue;
    const acc = db.get('SELECT * FROM accounts WHERE code = ?', l.account);
    if (!acc) throw bad(`La cuenta ${l.account} no existe en el catálogo.`);
    if (!acc.postable) throw bad(`La cuenta ${acc.code} · ${acc.name} es de mayor (agrupadora): usa una subcuenta.`);
    if (!acc.active) throw bad(`La cuenta ${acc.code} está inactiva.`);
    let cc = l.cost_center || null;
    if (l.cost_code) {
      const code = db.get('SELECT * FROM cost_codes WHERE code = ?', l.cost_code);
      if (!code) throw bad(`El código de costo ${l.cost_code} no existe.`);
      cc = cc || code.cost_center;
    }
    if (cc && !db.get('SELECT 1 FROM cost_centers WHERE code = ?', cc)) throw bad(`El centro de costo ${cc} no existe.`);
    if (acc.cc_required && !cc) throw bad(`La cuenta ${acc.code} · ${acc.name} requiere centro de costo (o código de costo).`);
    clean.push({
      account: acc.code,
      cost_center: cc,
      cost_code: l.cost_code || null,
      debit,
      credit,
      currency: l.currency || 'MXN',
      fx_rate: Number(l.fx_rate) || 1,
      amount_fc: l.amount_fc == null ? null : Math.round(l.amount_fc),
      description: l.description || null,
      party_type: l.party_type || null,
      party_id: l.party_id ?? null,
      cfdi_uuid: l.cfdi_uuid || null,
    });
  }
  if (clean.length < 2) throw bad('La póliza necesita al menos dos movimientos con importe.');
  const td = clean.reduce((a, l) => a + l.debit, 0);
  const tc = clean.reduce((a, l) => a + l.credit, 0);
  if (td !== tc) throw bad(`La póliza no cuadra: cargos ${(td / 100).toFixed(2)} ≠ abonos ${(tc / 100).toFixed(2)}.`, { debit: td, credit: tc });

  return db.tx(() => {
    const seq = db.next(`journal:${type}:${period}`);
    const folio = `${type}-${period.replace('-', '')}-${String(seq).padStart(4, '0')}`;
    const id = db.insert('journal', {
      folio,
      type,
      date,
      period,
      concept: String(concept).slice(0, 300),
      source_type: source.type || 'manual',
      source_id: source.id ?? null,
      status: draft ? 'borrador' : 'contabilizada',
      created_by: user?.username || 'sistema',
      created_at: nowIso(),
      total: td,
    });
    clean.forEach((l, i) => db.insert('journal_lines', { ...l, journal_id: id, line_no: i + 1 }));
    audit(db, user, draft ? 'poliza.borrador' : 'poliza.contabilizar', 'journal', id, `${folio} · ${concept}`, { total: td, source });
    return id;
  });
}

export function postDraft(db, user, id) {
  const j = db.get('SELECT * FROM journal WHERE id = ?', id);
  if (!j) throw bad('Póliza no encontrada.');
  if (j.status !== 'borrador') throw bad('Solo se contabilizan pólizas en borrador.');
  if (!periodOpen(db, j.period)) throw bad(`El período ${j.period} está cerrado.`);
  db.run("UPDATE journal SET status = 'contabilizada' WHERE id = ?", id);
  audit(db, user, 'poliza.contabilizar', 'journal', id, j.folio);
}

// Cancela una póliza con su contrapartida (nunca se borra nada contabilizado).
export function reverse(db, user, id, { date, reason } = {}) {
  const j = db.get('SELECT * FROM journal WHERE id = ?', id);
  if (!j) throw bad('Póliza no encontrada.');
  if (j.status === 'borrador') {
    db.tx(() => {
      db.run('DELETE FROM journal_lines WHERE journal_id = ?', id);
      db.run('DELETE FROM journal WHERE id = ?', id);
      audit(db, user, 'poliza.descartar', 'journal', id, j.folio);
    });
    return null;
  }
  if (j.reversed_by) throw bad(`La póliza ${j.folio} ya fue cancelada.`);
  if (j.reversal_of) throw bad('No se puede cancelar una póliza de cancelación.');
  const lines = db.all('SELECT * FROM journal_lines WHERE journal_id = ? ORDER BY line_no', id);
  return db.tx(() => {
    const rid = post(db, user, {
      date: date || j.date,
      type: j.type,
      concept: `CANCELACIÓN ${j.folio} · ${reason || j.concept}`.slice(0, 300),
      source: { type: j.source_type, id: j.source_id },
      lines: lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit })),
    });
    db.run("UPDATE journal SET reversed_by = ?, status = 'cancelada' WHERE id = ?", rid, id);
    db.run('UPDATE journal SET reversal_of = ? WHERE id = ?', id, rid);
    return rid;
  });
}

// Saldo de una cuenta (deudora positiva) en un rango de fechas.
export function balance(db, account, { from = '0000-00-00', to = '9999-12-31', prefix = false } = {}) {
  const r = db.get(
    `SELECT COALESCE(SUM(l.debit),0) d, COALESCE(SUM(l.credit),0) c FROM journal_lines l JOIN journal j ON j.id = l.journal_id
     WHERE j.status != 'borrador' AND j.date BETWEEN ? AND ? AND ${prefix ? 'l.account LIKE ?' : 'l.account = ?'}`,
    from,
    to,
    prefix ? `${account}%` : account,
  );
  return r.d - r.c;
}

export const journalWithLines = (db, id) => {
  const j = db.get('SELECT * FROM journal WHERE id = ?', id);
  if (!j) return null;
  j.lines = db.all(
    `SELECT l.*, a.name account_name FROM journal_lines l JOIN accounts a ON a.code = l.account WHERE journal_id = ? ORDER BY line_no`,
    id,
  );
  return j;
};
