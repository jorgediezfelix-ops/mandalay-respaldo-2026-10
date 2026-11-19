// Catálogos genéricos: tabla + alta/edición en panel lateral, con los campos que define el servidor (/api/meta).
import { api } from './api.js';
import { can, ctx } from './ctx.js';
import { badge, btn, confirmBox, drawer, fail, form, h, icon, loadLookups, lookupName, table, toast } from './ui.js';

const colFromField = (f) => {
  const base = { k: f.k, l: f.l };
  switch (f.t) {
    case 'money':
      return { ...base, t: 'money', sum: true };
    case 'fc':
      return { ...base, t: 'fc', cur: f.cur };
    case 'pct':
      return { ...base, t: 'pct' };
    case 'int':
    case 'num':
      return { ...base, t: 'num' };
    case 'rate':
      return { ...base, t: 'num', fmt: (r) => (r[f.k] == null ? '—' : Number(r[f.k]).toFixed(4)) };
    case 'date':
      return { ...base, t: 'date' };
    case 'bool':
      return { ...base, fmt: (r) => (r[f.k] ? 'Sí' : 'No') };
    case 'ref':
      return { ...base, fmt: (r) => lookupName(f.ref, r[f.k]), value: (r) => lookupName(f.ref, r[f.k]) };
    case 'select':
      return f.k === 'status' || f.k === 'kyb' ? { ...base, t: 'badge' } : { ...base, fmt: (r) => f.labels?.[r[f.k]] || r[f.k] || '—' };
    case 'account':
    case 'code':
    case 'cc':
      return { ...base, t: 'code' };
    default:
      return f.k === 'code' || f.k === 'folio' || f.k === 'sku' ? { ...base, t: 'code' } : base;
  }
};

export function entityColumns(name, keys) {
  const e = ctx.meta.entities[name];
  return (keys || e.list).map((k) => {
    if (typeof k === 'object') return k;
    const f = e.fields.find((x) => x.k === k);
    return f ? colFromField(f) : { k, l: k === 'status' ? 'Estado' : k, t: k === 'status' ? 'badge' : undefined };
  });
}

// Abre el formulario de alta/edición. Resuelve con el registro guardado o null.
export function editEntity(name, row, { defaults = {}, title, hide = [], readonlyAll, extra, onSaved } = {}) {
  const e = ctx.meta.entities[name];
  const key = e.key || 'id';
  const isNew = !row || row[key] === undefined || row[key] === null;
  const locked = row?._locked;
  const writable = can(e.group) && !readonlyAll;
  const fields = e.fields
    .filter((f) => !hide.includes(f.k))
    .map((f) => ({ ...f, ro: f.ro || !writable || (!isNew && f.keyField) || (locked && f.k !== 'notes') }));
  const f = form(fields, { ...defaults, ...(row || {}) });
  return new Promise((resolve) => {
    const actions = [];
    if (!isNew && writable && !locked)
      actions.push({
        label: 'Eliminar',
        danger: true,
        onClick: async (close) => {
          if (!(await confirmBox('Eliminar registro', '¿Eliminar este registro? Solo se permite si no tiene efectos contables.', { label: 'Eliminar', danger: true }))) return;
          try {
            await api.del(`/api/e/${name}/${encodeURIComponent(row[key])}`);
            toast('Registro eliminado.');
            close();
            await loadLookups();
            resolve(null);
            onSaved?.(null);
          } catch (err) {
            fail(err);
          }
        },
      });
    actions.push({ label: writable ? 'Cancelar' : 'Cerrar', onClick: (close) => (close(), resolve(null)) });
    if (writable)
      actions.push({
        label: isNew ? 'Crear' : 'Guardar cambios',
        primary: true,
        onClick: async (close) => {
          try {
            const v = f.values();
            const saved = isNew ? await api.post(`/api/e/${name}`, v) : await api.put(`/api/e/${name}/${encodeURIComponent(row[key])}`, v);
            toast(isNew ? 'Registro creado.' : 'Cambios guardados.');
            close();
            await loadLookups();
            resolve(saved);
            onSaved?.(saved);
          } catch (err) {
            fail(err);
          }
        },
      });
    drawer({
      title: title || (isNew ? `Nuevo · ${e.label}` : row.name || row.folio || row.code || row.description || e.label),
      sub: e.label,
      body: h(
        'div',
        null,
        locked ? h('div', { class: 'banner' }, icon('lock', 'alert__icon'), h('div', null, 'Este registro ya tiene efectos contables: solo se editan las notas. Para corregirlo, cancélalo con su contrapartida.')) : null,
        !can(e.group) ? h('div', { class: 'banner banner--info' }, icon('info', 'alert__icon'), h('div', null, 'Tu rol solo puede consultar esta sección.')) : null,
        f.el,
        extra || null,
      ),
      actions,
    });
  });
}

// Página de catálogo completa.
export async function crudPage(name, { columns, query = {}, defaults, toolbar = [], exportName, hide, onRow, rowsFilter, title, sub } = {}) {
  const e = ctx.meta.entities[name];
  let rows = await api.get(`/api/e/${name}`, query);
  if (rowsFilter) rows = rows.filter(rowsFilter);
  const reload = async () => {
    let r = await api.get(`/api/e/${name}`, query);
    if (rowsFilter) r = r.filter(rowsFilter);
    t.update(r);
  };
  const open = async (r) => {
    const full = r ? await api.get(`/api/e/${name}/${encodeURIComponent(r[e.key || 'id'])}`) : null;
    await editEntity(name, full, { defaults, hide, onSaved: reload });
  };
  const t = table({
    columns: columns || entityColumns(name),
    rows,
    onRow: onRow ? (r) => onRow(r, reload) : open,
    exportName: exportName || e.label,
    title,
    sub,
    toolbar: [...toolbar, can(e.group) ? btn('Nuevo', () => open(null), { primary: true, small: true, icon: 'plus' }) : null],
  });
  return { el: t.el, reload, open };
}

export { badge };
