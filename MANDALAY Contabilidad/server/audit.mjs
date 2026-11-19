// Bitácora inalterable: cada registro guarda el hash del anterior (cadena SHA-256).
// Si alguien edita o borra una fila directamente en la base de datos, la verificación lo detecta.
import { createHash } from 'node:crypto';
import { nowIso } from './money.mjs';

const digest = (prev, row) =>
  createHash('sha256')
    .update(`${prev || ''}|${row.ts}|${row.user_id ?? ''}|${row.username ?? ''}|${row.action}|${row.entity ?? ''}|${row.entity_id ?? ''}|${row.summary ?? ''}|${row.detail ?? ''}`)
    .digest('hex');

export function audit(db, user, action, entity, entityId, summary, detail) {
  const prev = db.val('SELECT hash FROM audit ORDER BY id DESC LIMIT 1') || '';
  const row = {
    ts: nowIso(),
    user_id: user?.id ?? null,
    username: user?.username ?? 'sistema',
    action,
    entity: entity ?? null,
    entity_id: entityId == null ? null : String(entityId),
    summary: summary ?? null,
    detail: detail == null ? null : JSON.stringify(detail).slice(0, 20000),
  };
  db.insert('audit', { ...row, prev_hash: prev, hash: digest(prev, row) });
}

export function verifyChain(db) {
  let prev = '';
  let n = 0;
  for (const r of db.all('SELECT * FROM audit ORDER BY id')) {
    if (r.prev_hash !== prev || r.hash !== digest(prev, r)) return { ok: false, rows: n, brokenAt: r.id };
    prev = r.hash;
    n++;
  }
  return { ok: true, rows: n };
}
