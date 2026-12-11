// tk – Tutor Kit. Ett litet ramverk för interaktiva illustrationer.
// Claude skriver bara själva idén mot det här API:t. Tema, skalning, kontroller,
// dragning, animation och grafer finns här, så att svaret blir kort och snabbt.
//
// Ritytan är en SVG med koordinaterna 0–800 × 0–500 (origo uppe till vänster).
// Den skalas automatiskt till ramen, så ingen resize-hantering behövs.
// Kontrollerna hamnar i en rad under ritytan.

(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const W = 800, H = 500;
  const svg = document.getElementById('tk-svg');
  const bar = document.getElementById('tk-controls');

  const c = {
    cyan: '#5ee6ff', amber: '#ffb454', violet: '#b18cff', green: '#7dffb0', pink: '#ff7eb6',
    steel: '#9fb4ff', red: '#ff6b6b', text: '#e8eef7', muted: '#8a9bb3', line: 'rgba(160,190,230,.28)', bg: '#0b1018',
  };

  // Vänliga namn -> SVG-attribut
  const ALIAS = { width: 'stroke-width', dash: 'stroke-dasharray', size: 'font-size', anchor: 'text-anchor', weight: 'font-weight', cap: 'stroke-linecap' };
  function apply(node, o = {}) {
    for (const [k, v] of Object.entries(o)) {
      if (v == null || k === 'parent') continue;
      if (k === 'glow') node.setAttribute('filter', v ? 'url(#tk-glow)' : '');
      else if (k === 'text') node.textContent = v;
      else if (k === 'arrow') node.setAttribute('marker-end', v ? `url(#${arrowHead(v === true ? (o.stroke || c.cyan) : v)})` : '');
      else node.setAttribute(ALIAS[k] || k, v);
    }
  }

  const heads = new Map();
  function arrowHead(color) {
    if (heads.has(color)) return heads.get(color);
    const id = 'tk-ah' + heads.size;
    const m = make('marker', { id, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
    make('path', { d: 'M0,0 L10,5 L0,10 z', fill: color }, m);
    heads.set(color, id);
    return id;
  }

  function make(tag, attrs, parent = svg) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    parent.appendChild(n);
    return n;
  }

  const defs = make('defs', {});
  defs.innerHTML = `<filter id="tk-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;

  class Shape {
    constructor(node) { this.node = node; }
    set(o) { apply(this.node, o); return this; }
    on(ev, fn) { this.node.addEventListener(ev, fn); if (ev === 'click') this.node.style.cursor = 'pointer'; return this; }
    show(v = true) { this.node.style.display = v ? '' : 'none'; return this; }
    hide() { return this.show(false); }
    remove() { this.node.remove(); }
    front() { this.node.parentNode.appendChild(this.node); return this; }
  }
  class Circle extends Shape { at(x, y) { return this.set({ cx: x, cy: y }); } radius(r) { return this.set({ r }); } }
  class Rect extends Shape {
    at(x, y) { return this.set({ x, y }); }
    // Inte via set(): där betyder width linjebredd.
    size(w, h) { this.node.setAttribute('width', Math.max(0, w)); this.node.setAttribute('height', Math.max(0, h)); return this; }
  }
  class Line extends Shape { to(x1, y1, x2, y2) { return this.set({ x1, y1, x2, y2 }); } }
  class Path extends Shape { d(d) { return this.set({ d }); } }
  class Poly extends Shape { points(pts) { return this.set({ points: pts.map((p) => p.join(',')).join(' ') }); } }
  class Text extends Shape { at(x, y) { return this.set({ x, y }); } text(t) { this.node.textContent = t; return this; } }
  class Group extends Shape {
    constructor(node) { super(node); this.x = 0; this.y = 0; this.r = 0; this.s = 1; }
    _t() { this.node.setAttribute('transform', `translate(${this.x} ${this.y}) rotate(${this.r}) scale(${this.s})`); return this; }
    at(x, y) { this.x = x; this.y = y; return this._t(); }
    rotate(deg) { this.r = deg; return this._t(); }
    scale(s) { this.s = s; return this._t(); }
  }
  const parentOf = (o) => (o && o.parent ? o.parent.node : svg);

  // ---------- former ----------
  const circle = (x, y, r, o = {}) => new Circle(make('circle', { cx: x, cy: y, r, fill: c.cyan }, parentOf(o))).set(o);
  const rect = (x, y, w, h, o = {}) => new Rect(make('rect', { x, y, width: w, height: h, rx: o.rx ?? 4, fill: 'none', stroke: c.line }, parentOf(o))).set(o);
  const line = (x1, y1, x2, y2, o = {}) => new Line(make('line', { x1, y1, x2, y2, stroke: c.line, 'stroke-width': 2, 'stroke-linecap': 'round' }, parentOf(o))).set(o);
  const arrow = (x1, y1, x2, y2, o = {}) => line(x1, y1, x2, y2, { stroke: c.cyan, ...o, arrow: o.arrow ?? true });
  const path = (d, o = {}) => new Path(make('path', { d, fill: 'none', stroke: c.cyan, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, parentOf(o))).set(o);
  const poly = (pts, o = {}) => new Poly(make(o.closed === false ? 'polyline' : 'polygon', { fill: 'none', stroke: c.cyan, 'stroke-width': 2, 'stroke-linejoin': 'round' }, parentOf(o))).points(pts).set({ ...o, closed: null });
  const text = (x, y, t, o = {}) => new Text(make('text', { x, y, fill: c.text, 'font-size': 18, 'font-family': 'system-ui, -apple-system, sans-serif', 'dominant-baseline': 'middle' }, parentOf(o))).text(t).set(o);
  const group = (o = {}) => new Group(make('g', {}, parentOf(o))).set(o);

  // ---------- kontroller ----------
  function wrap(cls, label) {
    const w = document.createElement('label');
    w.className = 'tk-ctl ' + cls;
    if (label) { const s = document.createElement('span'); s.textContent = label; w.append(s); }
    bar.append(w);
    return w;
  }
  function slider({ label = '', min = 0, max = 100, value = min, step = 1, unit = '', onChange = () => {} }) {
    const w = wrap('tk-slider', label);
    const input = Object.assign(document.createElement('input'), { type: 'range', min, max, step, value });
    const out = document.createElement('b');
    const fmt = (v) => `${+(+v).toFixed(4)}${unit}`;
    out.textContent = fmt(value);
    input.addEventListener('input', () => { out.textContent = fmt(input.value); onChange(+input.value); });
    w.append(input, out);
    return { get value() { return +input.value; }, set(v) { input.value = v; out.textContent = fmt(v); onChange(+v); } };
  }
  function toggle({ label = '', value = false, onChange = () => {} }) {
    const w = wrap('tk-toggle', '');
    const input = Object.assign(document.createElement('input'), { type: 'checkbox', checked: value });
    const s = document.createElement('span'); s.textContent = label;
    input.addEventListener('change', () => onChange(input.checked));
    w.append(input, s);
    return { get value() { return input.checked; }, set(v) { input.checked = v; onChange(v); } };
  }
  function buttons({ options = [], value = 0, onChange = () => {} }) {
    const w = document.createElement('div');
    w.className = 'tk-ctl tk-seg';
    const bs = options.map((label, i) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.onclick = () => api.set(i);
      w.append(b);
      return b;
    });
    bar.append(w);
    let cur = value;
    const api = { get value() { return cur; }, set(i) { cur = i; bs.forEach((b, j) => b.classList.toggle('on', j === i)); onChange(i, options[i]); } };
    bs.forEach((b, j) => b.classList.toggle('on', j === cur));
    return api;
  }
  function button(label, onClick) {
    const b = document.createElement('button');
    b.className = 'tk-ctl tk-btn';
    b.textContent = label;
    b.onclick = onClick;
    bar.append(b);
    return { set label(t) { b.textContent = t; }, el: b };
  }
  function readout(label = '') {
    const w = document.createElement('div');
    w.className = 'tk-ctl tk-readout';
    w.innerHTML = `<span></span><b></b>`;
    w.firstChild.textContent = label;
    bar.append(w);
    return { set(v) { w.lastChild.textContent = v; return this; } };
  }

  // ---------- dragning ----------
  function point(ev) {
    const p = svg.createSVGPoint();
    p.x = ev.clientX; p.y = ev.clientY;
    return p.matrixTransform(svg.getScreenCTM().inverse());
  }
  function drag(shape, { onDrag, bounds = [0, 0, W, H], onEnd } = {}) {
    const n = shape.node;
    n.style.cursor = 'grab';
    n.style.touchAction = 'none';
    n.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      n.setPointerCapture(e.pointerId);
      n.style.cursor = 'grabbing';
      const move = (ev) => {
        const p = point(ev);
        const x = clamp(p.x, bounds[0], bounds[2]), y = clamp(p.y, bounds[1], bounds[3]);
        if (onDrag) onDrag(x, y); else if (shape.at) shape.at(x, y);
      };
      const up = () => { n.style.cursor = 'grab'; n.removeEventListener('pointermove', move); n.removeEventListener('pointerup', up); onEnd && onEnd(); };
      n.addEventListener('pointermove', move);
      n.addEventListener('pointerup', up);
    });
    return shape;
  }

  // ---------- tid ----------
  function loop(fn) {
    let raf, last = performance.now(), t = 0, running = true;
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now; t += dt;
      fn(t, dt);
      if (running) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return { stop() { running = false; cancelAnimationFrame(raf); } };
  }
  const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  function animate(ms, fn) {
    return new Promise((done) => {
      const t0 = performance.now();
      const tick = (now) => {
        const p = Math.min(1, (now - t0) / ms);
        fn(ease(p), p);
        if (p < 1) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
  }

  // ---------- grafer ----------
  function plot({ x = 80, y = 40, w = 640, h = 380, xRange = [0, 10], yRange = [0, 10], xLabel = '', yLabel = '', grid = true, ticks = 5 } = {}) {
    const g = group();
    const px = (v) => x + ((v - xRange[0]) / (xRange[1] - xRange[0])) * w;
    const py = (v) => y + h - ((v - yRange[0]) / (yRange[1] - yRange[0])) * h;
    if (grid) for (let i = 0; i <= ticks; i++) {
      const gx = x + (w * i) / ticks, gy = y + (h * i) / ticks;
      line(gx, y, gx, y + h, { parent: g, stroke: 'rgba(160,190,230,.08)', width: 1 });
      line(x, gy, x + w, gy, { parent: g, stroke: 'rgba(160,190,230,.08)', width: 1 });
      const xv = xRange[0] + ((xRange[1] - xRange[0]) * i) / ticks;
      const yv = yRange[1] - ((yRange[1] - yRange[0]) * i) / ticks;
      text(gx, y + h + 16, +xv.toFixed(2), { parent: g, size: 14, fill: c.muted, anchor: 'middle' });
      text(x - 8, gy, +yv.toFixed(2), { parent: g, size: 14, fill: c.muted, anchor: 'end' });
    }
    line(x, y + h, x + w, y + h, { parent: g, stroke: c.muted, width: 1.5 });
    line(x, y, x, y + h, { parent: g, stroke: c.muted, width: 1.5 });
    if (xLabel) text(x + w, y + h + 34, xLabel, { parent: g, size: 15, fill: c.muted, anchor: 'end' });
    if (yLabel) text(x, y - 16, yLabel, { parent: g, size: 15, fill: c.muted, anchor: 'start' });
    const curveD = (f, n) => {
      let d = '';
      for (let i = 0; i <= n; i++) {
        const xv = xRange[0] + ((xRange[1] - xRange[0]) * i) / n;
        const yv = f(xv);
        if (!isFinite(yv)) continue;
        d += (d ? 'L' : 'M') + px(xv).toFixed(1) + ',' + clamp(py(yv), y - 20, y + h + 20).toFixed(1);
      }
      return d;
    };
    return {
      group: g, px, py,
      fn(f, o = {}) {
        const n = o.samples || 200;
        const p = path(curveD(f, n), { parent: g, stroke: c.cyan, width: 2.5, glow: true, ...o, samples: null });
        p.update = (nf) => p.d(curveD(nf, n));
        return p;
      },
      dot(xv, yv, o = {}) {
        const d = circle(px(xv), py(yv), o.r || 6, { parent: g, fill: c.amber, glow: true, ...o });
        d.place = (a, b) => d.at(px(a), py(b));
        return d;
      },
    };
  }

  function bars({ x = 80, y = 40, w = 640, h = 380, labels = [], max = 10, colors } = {}) {
    const g = group();
    const n = labels.length || 1;
    const bw = (w / n) * 0.6;
    const items = labels.map((label, i) => {
      const cx = x + (w / n) * (i + 0.5);
      const color = (colors && colors[i]) || Object.values(c)[i % 6];
      const r = rect(cx - bw / 2, y + h, bw, 0, { parent: g, fill: color, stroke: 'none', opacity: 0.85, glow: true });
      const v = text(cx, y + h - 14, '', { parent: g, size: 16, anchor: 'middle', fill: c.text });
      text(cx, y + h + 20, label, { parent: g, size: 15, anchor: 'middle', fill: c.text });
      return { r, v };
    });
    line(x, y + h, x + w, y + h, { parent: g, stroke: c.muted, width: 1.5 });
    return {
      group: g,
      set(values, fmt = (v) => +v.toFixed(2)) {
        values.forEach((val, i) => {
          const hh = (clamp(val, 0, max) / max) * h;
          items[i].r.set({ y: y + h - hh }).size(bw, hh);
          items[i].v.at(x + (w / n) * (i + 0.5), y + h - hh - 14).text(fmt(val));
        });
      },
    };
  }

  // ---------- matte ----------
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const map = (v, a, b, c2, d) => c2 + ((v - a) / (b - a)) * (d - c2);
  const rand = (a = 0, b = 1) => a + Math.random() * (b - a);

  window.tk = { W, H, c, svg, circle, rect, line, arrow, path, poly, text, group, slider, toggle, buttons, button, readout, drag, loop, animate, ease, plot, bars, clamp, lerp, map, rand };
})();
