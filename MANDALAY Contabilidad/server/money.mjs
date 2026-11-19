// Dinero en centavos (enteros). 1 MXN = 100. Nunca se suman flotantes.

export const M = 100 * 1_000_000; // un millón de pesos en centavos

export class AppError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
export const bad = (message, extra) => new AppError(400, message, extra);

export function cents(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Math.round(v);
  const n = Number(String(v).replace(/[$,\s]/g, ''));
  if (!Number.isFinite(n)) throw bad(`Importe no válido: ${v}`);
  return Math.round(n);
}

// Pesos (texto o número, p. ej. "1,250.50") → centavos.
export function fromPesos(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[$,\s]/g, ''));
  if (!Number.isFinite(n)) throw bad(`Importe no válido: ${v}`);
  return Math.round(n * 100);
}

// Desglosa un precio con IVA incluido: base + IVA = total exacto al centavo.
export function splitTax(gross, rate) {
  const base = Math.round(gross / (1 + (rate || 0)));
  return { base, tax: gross - base };
}

export const pct = (amount, rate) => Math.round(amount * (rate || 0));
export const toMxn = (amountFc, fx) => Math.round(amountFc * (fx || 1));

// Reparte un total entre partes proporcionales sin perder centavos (el residuo va a la parte mayor).
export function allocate(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map((_, i) => (i === 0 ? total : 0));
  const out = weights.map((w) => Math.floor((total * w) / sum));
  let rest = total - out.reduce((a, b) => a + b, 0);
  const order = weights.map((w, i) => [w, i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; rest > 0; k = (k + 1) % order.length, rest--) out[order[k][1]]++;
  return out;
}

export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const nowIso = () => new Date().toISOString();
export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
export const periodOf = (date) => date.slice(0, 7);

export function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function addMonths(date, n) {
  const d = new Date(`${date.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}

export const fmtMxn = (c) => (c / 100).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
