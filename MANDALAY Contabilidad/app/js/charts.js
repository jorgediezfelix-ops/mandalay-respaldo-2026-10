// Gráficas SVG. Marcas delgadas, rejilla tenue, un solo eje Y, leyenda con 2+ series y tooltip al pasar el cursor.
// Colores por rol (--s1…--s6, validados para daltonismo en modo oscuro y claro).
import { compact, h, mount } from './ui.js';

const S = (tag, attrs = {}, style) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) el.setAttribute(k, v);
  if (style) Object.assign(el.style, style);
  return el;
};
const color = (i) => `var(--s${(i % 6) + 1})`;

let tipEl;
function tip(show, x, y, title, rows) {
  if (!tipEl) {
    tipEl = h('div', { class: 'tip', role: 'tooltip' });
    document.body.append(tipEl);
  }
  if (!show) {
    tipEl.style.display = 'none';
    return;
  }
  mount(tipEl, h('div', { class: 'tip__title' }, title), rows.map((r) => h('div', { class: 'tip__row' }, h('i', { style: { background: r.color } }), h('b', null, r.value), h('span', null, r.label))));
  tipEl.style.display = 'block';
  const w = tipEl.offsetWidth;
  const hh = tipEl.offsetHeight;
  tipEl.style.left = `${Math.min(x + 14, window.innerWidth - w - 8)}px`;
  tipEl.style.top = `${Math.max(8, y - hh - 10)}px`;
}

export function legend(items) {
  return h('div', { class: 'legend' }, items.map((it) => h('span', null, h('i', { class: it.line ? 'line' : '', style: { background: it.color } }), it.label)));
}

function niceScale(min, max, ticks = 5) {
  if (min === max) {
    max = min + 1;
    min = Math.min(0, min);
  }
  const span = max - min;
  const step0 = span / ticks;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= ticks) || 10 * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(10));
  return { lo, hi, ticks: out };
}

// Contenedor que se redibuja al cambiar de ancho.
function responsive(draw, height) {
  const box = h('div', { class: 'chart' });
  let last = 0;
  const redraw = () => {
    const w = Math.max(280, Math.round(box.clientWidth || 640));
    if (w === last) return;
    last = w;
    mount(box, draw(w, height));
  };
  const ro = new ResizeObserver(redraw);
  ro.observe(box);
  requestAnimationFrame(redraw);
  return box;
}

// ── Líneas (tiempo) ─────────────────────────────────────────────────────
// { labels: [...], series: [{ name, values, color? }], refs: [{ value, label }], fmt, labelFmt, height, area }
export function lineChart({ labels, series, refs = [], fmt = compact, labelFmt = (x) => x, axisFmt, height = 240, area = true, zero = true }) {
  const axisLabel = axisFmt || labelFmt;
  const draw = (W, H) => {
    const pad = { l: 64, r: 16, t: 14, b: 26 };
    const all = series.flatMap((s) => s.values.filter((v) => v !== null && v !== undefined)).concat(refs.map((r) => r.value));
    const sc = niceScale(zero ? Math.min(0, ...all) : Math.min(...all), Math.max(...all, 1));
    const x = (i) => pad.l + (labels.length <= 1 ? 0 : (i * (W - pad.l - pad.r)) / (labels.length - 1));
    const y = (v) => pad.t + (1 - (v - sc.lo) / (sc.hi - sc.lo)) * (H - pad.t - pad.b);
    const svg = S('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': series.map((s) => s.name).join(', ') });
    for (const t of sc.ticks) {
      svg.append(S('line', { x1: pad.l, x2: W - pad.r, y1: y(t), y2: y(t), class: t === 0 ? 'axis' : 'gridline' }));
      const tx = S('text', { x: pad.l - 8, y: y(t) + 4, 'text-anchor': 'end' });
      tx.textContent = fmt(t);
      svg.append(tx);
    }
    const every = Math.max(1, Math.ceil(labels.length / Math.max(1, Math.floor((W - pad.l) / 90))));
    const last = labels.length - 1;
    labels.forEach((l, i) => {
      if (i !== last && (i % every || last - i < every * 0.8)) return; // sin encimar la última etiqueta
      const tx = S('text', { x: x(i), y: H - 8, 'text-anchor': i === 0 ? 'start' : i === last ? 'end' : 'middle' });
      tx.textContent = axisLabel(l);
      svg.append(tx);
    });
    for (const r of refs) {
      svg.append(S('line', { x1: pad.l, x2: W - pad.r, y1: y(r.value), y2: y(r.value), class: 'ref' }));
      const tx = S('text', { x: W - pad.r, y: y(r.value) - 6, 'text-anchor': 'end', class: 'ref-label' });
      tx.textContent = r.label;
      svg.append(tx);
    }
    series.forEach((s, si) => {
      const c = s.color || color(si);
      const pts = s.values.map((v, i) => (v === null || v === undefined ? null : [x(i), y(v)]));
      const d = pts.reduce((acc, p, i) => (p ? `${acc}${acc && pts[i - 1] ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}` : acc), '');
      if (area && si === 0 && series.length === 1) {
        const first = pts.findIndex(Boolean);
        const lastI = pts.length - 1 - [...pts].reverse().findIndex(Boolean);
        if (first >= 0) svg.append(S('path', { d: `${d}L${x(lastI)},${y(Math.max(sc.lo, 0))}L${x(first)},${y(Math.max(sc.lo, 0))}Z` }, { fill: c, opacity: '0.1' }));
      }
      svg.append(S('path', { d, fill: 'none', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': s.dash ? '5 4' : null }, { stroke: c }));
      const lastIdx = s.values.length - 1 - [...s.values].reverse().findIndex((v) => v !== null && v !== undefined);
      if (lastIdx >= 0 && lastIdx < s.values.length) svg.append(S('circle', { cx: x(lastIdx), cy: y(s.values[lastIdx]), r: 4, 'stroke-width': 2 }, { fill: c, stroke: 'var(--bg2)' }));
    });
    const cross = S('line', { y1: pad.t, y2: H - pad.b, class: 'crosshair', visibility: 'hidden' });
    svg.append(cross);
    const hit = S('rect', { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b, class: 'hit' });
    hit.addEventListener('pointermove', (e) => {
      const r = svg.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(labels.length - 1, Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (labels.length - 1))));
      cross.setAttribute('x1', x(i));
      cross.setAttribute('x2', x(i));
      cross.setAttribute('visibility', 'visible');
      tip(true, e.clientX, e.clientY, labelFmt(labels[i]), series.map((s, si) => ({ color: s.color || color(si), label: s.name, value: s.values[i] === null || s.values[i] === undefined ? '—' : fmt(s.values[i]) })));
    });
    hit.addEventListener('pointerleave', () => {
      cross.setAttribute('visibility', 'hidden');
      tip(false);
    });
    svg.append(hit);
    return svg;
  };
  const wrap = h('div', null, series.length > 1 || refs.length ? legend([...series.map((s, i) => ({ label: s.name, color: s.color || color(i), line: true })), ...refs.map((r) => ({ label: r.label, color: 'var(--fg2)', line: true }))]) : null, responsive(draw, height));
  return wrap;
}

// ── Columnas (agrupadas o apiladas, admite negativos) ───────────────────
export function columnChart({ labels, series, stacked = false, fmt = compact, labelFmt = (x) => x, axisFmt, height = 240 }) {
  const axisLabel = axisFmt || labelFmt;
  const draw = (W, H) => {
    const pad = { l: 64, r: 12, t: 12, b: 26 };
    let vals;
    if (stacked) {
      vals = labels.flatMap((_, i) => {
        const pos = series.reduce((a, s) => a + Math.max(s.values[i] || 0, 0), 0);
        const neg = series.reduce((a, s) => a + Math.min(s.values[i] || 0, 0), 0);
        return [pos, neg];
      });
    } else vals = series.flatMap((s) => s.values.map((v) => v || 0));
    const sc = niceScale(Math.min(0, ...vals), Math.max(0, ...vals));
    const y = (v) => pad.t + (1 - (v - sc.lo) / (sc.hi - sc.lo)) * (H - pad.t - pad.b);
    const band = (W - pad.l - pad.r) / labels.length;
    const svg = S('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' });
    for (const t of sc.ticks) {
      svg.append(S('line', { x1: pad.l, x2: W - pad.r, y1: y(t), y2: y(t), class: t === 0 ? 'axis' : 'gridline' }));
      const tx = S('text', { x: pad.l - 8, y: y(t) + 4, 'text-anchor': 'end' });
      tx.textContent = fmt(t);
      svg.append(tx);
    }
    const every = Math.max(1, Math.ceil(labels.length / Math.floor((W - pad.l) / 64)));
    labels.forEach((l, i) => {
      const cx = pad.l + band * i + band / 2;
      if (!(i % every)) {
        const tx = S('text', { x: cx, y: H - 8, 'text-anchor': 'middle' });
        tx.textContent = axisLabel(l);
        svg.append(tx);
      }
      const groupW = Math.min(band * 0.72, stacked ? 24 : 24 * series.length + 2 * (series.length - 1));
      const barW = stacked ? groupW : Math.min(24, (groupW - 2 * (series.length - 1)) / series.length);
      let posBase = 0;
      let negBase = 0;
      series.forEach((s, si) => {
        const v = s.values[i] || 0;
        if (!v) return;
        let y0;
        let y1;
        if (stacked) {
          if (v >= 0) {
            y0 = y(posBase);
            y1 = y(posBase + v);
            posBase += v;
          } else {
            y0 = y(negBase);
            y1 = y(negBase + v);
            negBase += v;
          }
        } else {
          y0 = y(0);
          y1 = y(v);
        }
        const x0 = stacked ? cx - barW / 2 : cx - groupW / 2 + si * (barW + 2);
        const top = Math.min(y0, y1);
        const hgt = Math.max(1, Math.abs(y1 - y0) - (stacked ? 2 : 0));
        const r = S('rect', { x: x0, y: top + (stacked && v >= 0 ? 2 : 0), width: barW, height: hgt, rx: 3, class: 'mark' }, { fill: s.color || color(si) });
        r.addEventListener('pointermove', (e) => tip(true, e.clientX, e.clientY, labelFmt(l), series.map((ss, k) => ({ color: ss.color || color(k), label: ss.name, value: fmt(ss.values[i] || 0) }))));
        r.addEventListener('pointerleave', () => tip(false));
        svg.append(r);
      });
    });
    return svg;
  };
  return h('div', null, series.length > 1 ? legend(series.map((s, i) => ({ label: s.name, color: s.color || color(i) }))) : null, responsive(draw, height));
}

// ── Barras horizontales: real + comprometido contra presupuesto ─────────
// rows: [{ label, actual, committed, budget, extra }]
export function budgetBars({ rows, fmt = compact, height }) {
  const rowH = 30;
  const H = height || rows.length * rowH + 30;
  const draw = (W) => {
    const labelW = Math.min(250, W * 0.36);
    const pad = { l: labelW, r: 70, t: 8, b: 22 };
    const max = Math.max(1, ...rows.map((r) => Math.max(r.budget || 0, (r.actual || 0) + (r.committed || 0))));
    const sc = niceScale(0, max, 4);
    const x = (v) => pad.l + (Math.max(0, v) / sc.hi) * (W - pad.l - pad.r);
    const svg = S('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' });
    for (const t of sc.ticks) {
      svg.append(S('line', { x1: x(t), x2: x(t), y1: pad.t, y2: H - pad.b, class: t === 0 ? 'axis' : 'gridline' }));
      const tx = S('text', { x: x(t), y: H - 6, 'text-anchor': 'middle' });
      tx.textContent = fmt(t);
      svg.append(tx);
    }
    rows.forEach((r, i) => {
      const cy = pad.t + i * rowH + rowH / 2;
      const lab = S('text', { x: pad.l - 10, y: cy + 4, 'text-anchor': 'end' }, { fill: 'var(--fg2)' });
      lab.textContent = r.label.length > 34 ? `${r.label.slice(0, 33)}…` : r.label;
      svg.append(lab);
      const bh = 12;
      const a = Math.max(0, r.actual || 0);
      const c = Math.max(0, r.committed || 0);
      const show = (e) => tip(true, e.clientX, e.clientY, r.label, [
        { color: 'var(--s1)', label: 'Real', value: fmt(r.actual || 0) },
        { color: 'var(--s2)', label: 'Comprometido', value: fmt(r.committed || 0) },
        { color: 'var(--fg)', label: 'Presupuesto', value: fmt(r.budget || 0) },
        ...(r.extra || []),
      ]);
      if (a) {
        const b1 = S('rect', { x: x(0), y: cy - bh / 2, width: Math.max(1, x(a) - x(0)), height: bh, rx: 3, class: 'mark' }, { fill: 'var(--s1)' });
        b1.addEventListener('pointermove', show);
        b1.addEventListener('pointerleave', () => tip(false));
        svg.append(b1);
      }
      if (c) {
        const b2 = S('rect', { x: x(a) + (a ? 2 : 0), y: cy - bh / 2, width: Math.max(1, x(a + c) - x(a) - (a ? 2 : 0)), height: bh, rx: 3, class: 'mark' }, { fill: 'var(--s2)' });
        b2.addEventListener('pointermove', show);
        b2.addEventListener('pointerleave', () => tip(false));
        svg.append(b2);
      }
      if (r.budget > 0) svg.append(S('line', { x1: x(r.budget), x2: x(r.budget), y1: cy - 10, y2: cy + 10, 'stroke-width': 2 }, { stroke: 'var(--fg)' }));
      const over = r.budget > 0 && a + c > r.budget * 1.05;
      const val = S('text', { x: W - pad.r + 8, y: cy + 4 }, { fill: over ? 'var(--critical-text)' : 'var(--fg2)', fontWeight: '600' });
      val.textContent = r.budget > 0 ? `${Math.round(((a + c) / r.budget) * 100)}%` : fmt(a + c);
      svg.append(val);
      const hit = S('rect', { x: 0, y: cy - rowH / 2, width: W, height: rowH, class: 'hit' });
      hit.addEventListener('pointermove', show);
      hit.addEventListener('pointerleave', () => tip(false));
      svg.insertBefore(hit, svg.firstChild);
    });
    return svg;
  };
  return h('div', null, legend([{ label: 'Real', color: 'var(--s1)' }, { label: 'Comprometido', color: 'var(--s2)' }, { label: 'Presupuesto (marca)', color: 'var(--fg)', line: true }]), responsive(draw, H));
}

// ── Cascada (waterfall) ─────────────────────────────────────────────────
// steps: [{ label, value, total?: true }]
export function waterfallChart({ steps, fmt = compact, height = 260 }) {
  const draw = (W, H) => {
    const pad = { l: 64, r: 12, t: 14, b: 40 };
    let run = 0;
    const bars = steps.map((s) => {
      if (s.total) {
        const b = { ...s, from: 0, to: s.value };
        run = s.value;
        return b;
      }
      const b = { ...s, from: run, to: run + s.value };
      run += s.value;
      return b;
    });
    const sc = niceScale(Math.min(0, ...bars.map((b) => Math.min(b.from, b.to))), Math.max(...bars.map((b) => Math.max(b.from, b.to)), 1));
    const y = (v) => pad.t + (1 - (v - sc.lo) / (sc.hi - sc.lo)) * (H - pad.t - pad.b);
    const band = (W - pad.l - pad.r) / bars.length;
    const svg = S('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' });
    for (const t of sc.ticks) {
      svg.append(S('line', { x1: pad.l, x2: W - pad.r, y1: y(t), y2: y(t), class: t === 0 ? 'axis' : 'gridline' }));
      const tx = S('text', { x: pad.l - 8, y: y(t) + 4, 'text-anchor': 'end' });
      tx.textContent = fmt(t);
      svg.append(tx);
    }
    bars.forEach((b, i) => {
      const cx = pad.l + band * i + band / 2;
      const bw = Math.min(40, band * 0.6);
      const top = y(Math.max(b.from, b.to));
      const c = b.total ? 'var(--s1)' : b.value >= 0 ? 'var(--s5)' : 'var(--s2)';
      const r = S('rect', { x: cx - bw / 2, y: top, width: bw, height: Math.max(1, Math.abs(y(b.from) - y(b.to))), rx: 3, class: 'mark' }, { fill: c });
      r.addEventListener('pointermove', (e) => tip(true, e.clientX, e.clientY, b.label, [{ color: c, label: b.total ? 'Total' : b.value >= 0 ? 'Suma' : 'Resta', value: fmt(b.value) }]));
      r.addEventListener('pointerleave', () => tip(false));
      svg.append(r);
      const words = b.label.split(' ');
      const l1 = words.slice(0, Math.ceil(words.length / 2)).join(' ');
      const l2 = words.slice(Math.ceil(words.length / 2)).join(' ');
      [l1, l2].forEach((t, k) => {
        if (!t) return;
        const tx = S('text', { x: cx, y: H - 22 + k * 12, 'text-anchor': 'middle' });
        tx.textContent = t;
        svg.append(tx);
      });
    });
    return svg;
  };
  return h('div', null, legend([{ label: 'Total', color: 'var(--s1)' }, { label: 'Suma', color: 'var(--s5)' }, { label: 'Resta', color: 'var(--s2)' }]), responsive(draw, height));
}

// Color de celda para mapas de calor divergentes (rojo ↔ gris ↔ azul).
export function divergingCell(v, maxAbs) {
  const t = maxAbs ? Math.max(-1, Math.min(1, v / maxAbs)) : 0;
  const c = t < 0 ? 'var(--div-neg)' : 'var(--div-pos)';
  return `color-mix(in srgb, ${c} ${Math.round(Math.abs(t) * 70)}%, var(--div-mid))`;
}
