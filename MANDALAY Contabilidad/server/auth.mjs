// Usuarios, contraseñas (scrypt), sesiones y permisos por rol con segregación de funciones.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { audit } from './audit.mjs';
import { AppError, bad, nowIso } from './money.mjs';

export const ROLES = {
  admin: { name: 'Dirección / CFO', write: ['*'], approve: 5 },
  contador: { name: 'Contraloría', write: ['contabilidad', 'fiscal', 'presupuesto', 'ventas', 'ingresos', 'compras', 'tesoreria', 'catalogos'], approve: 4 },
  tesoreria: { name: 'Tesorería', write: ['tesoreria', 'ingresos'], approve: 1, release: true },
  cxp: { name: 'Compras / Cuentas por pagar', write: ['compras', 'catalogos'], approve: 0 },
  comercial: { name: 'Comercial / Ventas', write: ['ventas', 'ingresos'], approve: 0 },
  auditor: { name: 'Auditoría (solo lectura)', write: [], approve: 0 },
};

const SESSION_HOURS = 12;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}
function checkPassword(pw, stored) {
  const [, salt, key] = String(stored).split('$');
  if (!salt || !key) return false;
  const k = scryptSync(pw, Buffer.from(salt, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(k, Buffer.from(key, 'hex'));
}

export function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 10) throw bad('La contraseña debe tener al menos 10 caracteres.');
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw bad('La contraseña debe combinar letras y números.');
}

export function createUser(db, actor, { username, name, role, password }) {
  if (!/^[a-z0-9._-]{3,32}$/i.test(username || '')) throw bad('Usuario: 3 a 32 caracteres (letras, números, punto, guion).');
  if (!ROLES[role]) throw bad('Rol no válido.');
  if (!name || !String(name).trim()) throw bad('Escribe el nombre de la persona.');
  validatePassword(password);
  if (db.get('SELECT 1 FROM users WHERE username = ?', username)) throw bad('Ese usuario ya existe.');
  const id = db.insert('users', { username, name: String(name).trim(), role, pass: hashPassword(password), created_at: nowIso() });
  audit(db, actor, 'usuario.crear', 'users', id, `${username} (${ROLES[role].name})`);
  return id;
}

export function login(db, { username, password }, ip) {
  const u = db.get('SELECT * FROM users WHERE username = ?', String(username || ''));
  const fail = () => new AppError(401, 'Usuario o contraseña incorrectos.');
  if (!u || !u.active) {
    audit(db, null, 'sesion.fallida', 'users', null, String(username || '').slice(0, 40));
    throw fail();
  }
  if (u.locked_until && u.locked_until > nowIso()) throw new AppError(429, 'Cuenta bloqueada temporalmente por intentos fallidos. Intenta en unos minutos.');
  if (!checkPassword(String(password || ''), u.pass)) {
    const failed = u.failed + 1;
    const locked = failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() : null;
    db.run('UPDATE users SET failed = ?, locked_until = ? WHERE id = ?', locked ? 0 : failed, locked, u.id);
    audit(db, u, 'sesion.fallida', 'users', u.id, locked ? 'bloqueo temporal' : `intento ${failed}`);
    throw fail();
  }
  const token = randomBytes(32).toString('base64url');
  db.run('DELETE FROM sessions WHERE expires_at < ?', nowIso());
  db.insert('sessions', { token, user_id: u.id, created_at: nowIso(), expires_at: new Date(Date.now() + SESSION_HOURS * 3600000).toISOString(), ip });
  db.run('UPDATE users SET failed = 0, locked_until = NULL, last_login = ? WHERE id = ?', nowIso(), u.id);
  audit(db, u, 'sesion.inicio', 'users', u.id, ip);
  return { token, maxAge: SESSION_HOURS * 3600 };
}

export function sessionUser(db, token) {
  if (!token) return null;
  const s = db.get('SELECT * FROM sessions WHERE token = ?', token);
  if (!s || s.expires_at < nowIso()) return null;
  const u = db.get('SELECT id, username, name, role, active FROM users WHERE id = ?', s.user_id);
  if (!u || !u.active) return null;
  return { ...u, roleName: ROLES[u.role]?.name || u.role };
}

export function logout(db, token, user) {
  db.run('DELETE FROM sessions WHERE token = ?', token);
  if (user) audit(db, user, 'sesion.fin', 'users', user.id);
}

export function changePassword(db, user, { current, next }) {
  const u = db.get('SELECT * FROM users WHERE id = ?', user.id);
  if (!checkPassword(String(current || ''), u.pass)) throw bad('La contraseña actual no coincide.');
  validatePassword(next);
  db.run('UPDATE users SET pass = ? WHERE id = ?', hashPassword(next), u.id);
  db.run('DELETE FROM sessions WHERE user_id = ?', u.id);
  audit(db, user, 'usuario.contrasena', 'users', u.id);
}

export const canWrite = (user, group) => {
  const r = ROLES[user?.role];
  return !!r && (r.write.includes('*') || r.write.includes(group));
};
export function requireWrite(user, group) {
  if (!canWrite(user, group)) throw new AppError(403, 'Tu rol no tiene permiso para modificar esta sección.');
}
export function requireAdmin(user) {
  if (user?.role !== 'admin') throw new AppError(403, 'Solo Dirección / CFO puede hacer esto.');
}
