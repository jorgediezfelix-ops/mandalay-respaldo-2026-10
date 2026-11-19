// Prueba integral: crea una base temporal, carga el plan y simula una edición completa con la demo.
// Verifica que la balanza cuadre, que el balance general cuadre y que la bitácora esté íntegra.
// `npm test`
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyChain } from '../server/audit.mjs';
import { Db } from '../server/db.mjs';
import { buildDemo } from '../server/demo.mjs';
import { balanceSheet, budgetVsActual, cash13, trialBalance } from '../server/reports.mjs';
import { seed } from '../server/seed.mjs';

const dir = mkdtempSync(join(tmpdir(), 'mandalay-test-'));
const db = new Db(join(dir, 'test.db'));
const fails = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) fails.push(name);
};
try {
  check('carga del plan', seed(db));
  check('presupuesto base = modelo', budgetVsActual(db).ebitda.budget === 25132260000, `${budgetVsActual(db).ebitda.budget / 1e8} M`);
  const t0 = Date.now();
  buildDemo(db);
  check('demo generada', true, `${Date.now() - t0} ms`);
  const tb = trialBalance(db, {});
  check('balanza cuadra', tb.totals.debit === tb.totals.credit && tb.totals.closing === 0, `${tb.totals.debit / 100} = ${tb.totals.credit / 100}`);
  const bs = balanceSheet(db, { to: '2026-12-31' });
  check('balance general cuadra', bs.totals.check === 0, `activo ${bs.totals.assets / 100}`);
  check('bitácora íntegra', verifyChain(db).ok);
  check('flujo 13 semanas calcula', cash13(db, { start: '2026-10-01' }).weeks.length === 13);
  const neg = db.all("SELECT b.code FROM bank_accounts b WHERE (SELECT COALESCE(SUM(debit - credit),0) FROM journal_lines WHERE account = b.account) < 0");
  check('ninguna cuenta bancaria en negativo', !neg.length, neg.map((x) => x.code).join(', '));
} catch (err) {
  check('sin errores', false, err.message);
} finally {
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
if (fails.length) {
  console.error(`\n${fails.length} prueba(s) fallaron.`);
  process.exit(1);
}
console.log('\nTodo en orden.');
