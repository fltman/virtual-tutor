// tk – Tutor Kit. Ett litet ramverk för interaktiva illustrationer.
// Claude skriver bara själva idén mot det här API:t. Tema, skalning, kontroller,
// dragning, animation, grafer, ikoner och flöden finns här, så att svaret blir
// kort och snabbt, och så att allt ser bra ut utan att skriptet behöver tänka på det.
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
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- färg ----------
  const isHex = (v) => typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);
  function rgbOf(h) {
    h = h.slice(1);
    if (h.length === 3) h = h.replace(/./g, (x) => x + x);
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const mix = (rgb, t, to) => rgb.map((v, i) => Math.round(v + (to[i] - v) * t));
  const rgba = (a, alpha = 1) => `rgba(${a.join(',')},${alpha})`;
  const WHITE = [255, 255, 255], BLACK = [0, 0, 0];
  // Genomskinlig variant av en färg, för ytor och spår.
  const tint = (col, alpha) => (isHex(col) ? rgba(rgbOf(col), alpha) : col);

  // Fyllda former får en mjuk toning (ljusare upptill) i stället för platt färg.
  const grads = new Map();
  function shade(col, round) {
    const key = col.toLowerCase() + (round ? 'r' : 'l');
    if (grads.has(key)) return grads.get(key);
    const id = 'tk-g' + grads.size;
    const base = rgbOf(col);
    const g = round
      ? make('radialGradient', { id, cx: '38%', cy: '32%', r: '75%' }, defs)
      : make('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    const stops = round
      ? [[0, mix(base, 0.4, WHITE)], [0.55, base], [1, mix(base, 0.3, BLACK)]]
      : [[0, mix(base, 0.22, WHITE)], [1, mix(base, 0.2, BLACK)]];
    for (const [o, s] of stops) make('stop', { offset: o, 'stop-color': rgba(s) }, g);
    grads.set(key, `url(#${id})`);
    return grads.get(key);
  }
  const SHADED = new Set(['rect', 'circle', 'ellipse', 'polygon', 'path']);

  // Vänliga namn -> SVG-attribut
  const ALIAS = { width: 'stroke-width', dash: 'stroke-dasharray', size: 'font-size', anchor: 'text-anchor', weight: 'font-weight', cap: 'stroke-linecap' };
  function apply(node, o = {}) {
    if ('flat' in o) node.__flat = !!o.flat;
    for (const [k, v] of Object.entries(o)) {
      if (v == null || k === 'parent' || k === 'flat') continue;
      if (k === 'glow') { node.__glow = !!v; node.setAttribute('filter', v ? 'url(#tk-glow)' : (node.__lift ? 'url(#tk-lift)' : '')); }
      else if (k === 'pulse') node.classList.toggle('tk-pulse', !!v);
      else if (k === 'text') node.textContent = v;
      else if (k === 'arrow') node.setAttribute('marker-end', v ? `url(#${arrowHead(v === true ? (o.stroke || c.cyan) : v)})` : '');
      else if (k === 'fill' && isHex(v) && !node.__flat && SHADED.has(node.tagName)) {
        node.setAttribute('fill', shade(v, node.tagName === 'circle'));
        // Lyft: en svag skugga under fyllda former, om inget annat filter är satt.
        node.__lift = true;
        if (!node.__glow) node.setAttribute('filter', 'url(#tk-lift)');
      } else if (k === 'fill') {
        node.setAttribute('fill', v);
        if (node.__lift && !node.__glow) node.removeAttribute('filter');
        node.__lift = false;
      } else node.setAttribute(ALIAS[k] || k, v);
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
  defs.innerHTML = `<filter id="tk-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
    + `<filter id="tk-lift" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#000" flood-opacity=".45"/></filter>`;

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
  const circle = (x, y, r, o = {}) => new Circle(make('circle', { cx: x, cy: y, r }, parentOf(o))).set({ fill: c.cyan, ...o });
  const rect = (x, y, w, h, o = {}) => new Rect(make('rect', { x, y, width: Math.max(0, w), height: Math.max(0, h), rx: o.rx ?? 6, fill: 'none', stroke: c.line }, parentOf(o))).set(o);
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
    // Den fyllda delen av spåret följer värdet.
    const fill = () => input.style.setProperty('--p', ((input.value - min) / (max - min || 1)) * 100 + '%');
    out.textContent = fmt(value);
    fill();
    input.addEventListener('input', () => { out.textContent = fmt(input.value); fill(); onChange(+input.value); });
    w.append(input, out);
    return { get value() { return +input.value; }, set(v) { input.value = v; out.textContent = fmt(v); fill(); onChange(+v); } };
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
  // Ett värde som glider mot sitt mål i stället för att hoppa (staplar, mätare).
  function glide(draw, from = null, k = 10) {
    let cur = from, target = null, raf = 0, last = 0;
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      cur += (target - cur) * (1 - Math.exp(-k * dt));
      if (Math.abs(target - cur) < 1e-3 * (Math.abs(target) + 1)) cur = target;
      draw(cur);
      raf = cur === target ? 0 : requestAnimationFrame(tick);
    };
    return (v) => {
      target = v;
      if (cur === null || REDUCED) { cur = v; draw(v); return; }
      if (cur === from && !raf) draw(cur);
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    };
  }

  // Siffror som ska läsas: heltal från 10 och uppåt, annars en decimal.
  const nice = (v) => (Math.abs(v) >= 10 ? Math.round(v) : +(+v).toFixed(1));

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
    if (xLabel) text(x + w, y + h + 36, xLabel, { parent: g, size: 15, fill: c.muted, anchor: 'end' });
    // Stående längs y-axeln, så att den inte krockar med en rubrik ovanför grafen.
    if (yLabel) text(x - 48, y + h / 2, yLabel, { parent: g, size: 15, fill: c.muted, anchor: 'middle', transform: `rotate(-90 ${x - 48} ${y + h / 2})` });
    const pts = (f, n) => {
      const out = [];
      for (let i = 0; i <= n; i++) {
        const xv = xRange[0] + ((xRange[1] - xRange[0]) * i) / n;
        const yv = f(xv);
        if (isFinite(yv)) out.push([px(xv), clamp(py(yv), y - 20, y + h + 20)]);
      }
      return out;
    };
    const toD = (p) => p.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ',' + q[1].toFixed(1)).join('');
    return {
      group: g, px, py,
      fn(f, o = {}) {
        const n = o.samples || 200;
        const col = o.stroke || c.cyan;
        let area = null;
        if (o.area) {
          const id = 'tk-area' + defs.children.length;
          const lg = make('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
          make('stop', { offset: 0, 'stop-color': tint(col, 0.32) }, lg);
          make('stop', { offset: 1, 'stop-color': tint(col, 0) }, lg);
          area = path('', { parent: g, stroke: 'none', fill: `url(#${id})` });
        }
        const p = path('', { parent: g, stroke: col, width: 2.5, glow: true, ...o, samples: null, area: null });
        p.update = (nf) => {
          const q = pts(nf, n);
          p.d(toD(q));
          if (area && q.length) area.d(toD(q) + `L${q[q.length - 1][0]},${y + h}L${q[0][0]},${y + h}Z`);
          return p;
        };
        return p.update(f);
      },
      dot(xv, yv, o = {}) {
        const d = circle(px(xv), py(yv), o.r || 6, { fill: c.amber, glow: true, ...o, parent: g });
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
      rect(cx - bw / 2, y, bw, h, { parent: g, fill: tint(color, 0.06), stroke: 'none' });
      const r = rect(cx - bw / 2, y + h, bw, 0, { parent: g, fill: color, stroke: 'none', glow: true });
      const v = text(cx, y + h - 14, '', { parent: g, size: 16, anchor: 'middle', fill: c.text, weight: 600 });
      text(cx, y + h + 20, label, { parent: g, size: 15, anchor: 'middle', fill: c.text });
      const to = glide((hh) => {
        r.set({ y: y + h - hh }).size(bw, hh);
        v.at(cx, y + h - hh - 14);
      }, 0);
      return { v, to };
    });
    line(x, y + h, x + w, y + h, { parent: g, stroke: c.muted, width: 1.5 });
    return {
      group: g,
      set(values, fmt = nice) {
        values.forEach((val, i) => {
          if (!items[i]) return;
          items[i].to((clamp(val, 0, max) / max) * h);
          items[i].v.text(fmt(val));
        });
      },
    };
  }

  // ---------- byggstenar ----------
  // Panel: en ruta med rubrik som grupperar en del av bilden.
  function panel(x, y, w, h, o = {}) {
    const p = rect(x, y, w, h, { rx: 14, fill: 'rgba(22,32,48,.78)', stroke: o.color ? tint(o.color, 0.5) : 'rgba(160,190,230,.18)', width: 1.2, filter: 'url(#tk-lift)', parent: o.parent });
    if (o.color) rect(x + 16, y, Math.min(56, w - 32), 3, { rx: 1.5, fill: o.color, stroke: 'none', flat: true, parent: o.parent });
    if (o.title) p.title = text(x + 16, y + 24, o.title, { size: 17, weight: 600, fill: o.color || c.muted, parent: o.parent });
    return p;
  }

  // Etikett i en rundad bricka, centrerad på (x, y).
  function tag(x, y, str, o = {}) {
    const col = o.color || c.cyan;
    const size = o.size || 17;
    const g = group({ parent: o.parent });
    const box = rect(0, 0, 0, size + 14, { rx: (size + 14) / 2, fill: tint(col, 0.16), stroke: tint(col, 0.55), width: 1.2, parent: g });
    const t = text(0, 1, '', { size, fill: o.textColor || c.text, anchor: 'middle', weight: 500, parent: g });
    const api = {
      group: g, node: g.node,
      text(s) {
        t.text(s);
        let tw = 0;
        try { tw = t.node.getComputedTextLength(); } catch {}
        if (!tw) tw = String(s).length * size * 0.56;
        box.set({ x: -tw / 2 - 12, y: -(size + 14) / 2 }).size(tw + 24, size + 14);
        return api;
      },
      at(nx, ny) { g.at(nx, ny); return api; },
      set(u = {}) { if (u.color) box.set({ fill: tint(u.color, 0.16), stroke: tint(u.color, 0.55) }); return api; },
      show(v = true) { g.show(v); return api; },
      hide() { g.hide(); return api; },
      on(ev, fn) { g.on(ev, fn); return api; },
      remove() { g.remove(); },
    };
    return api.text(str).at(x, y);
  }

  // Mätare: en nivå som glider mellan värden, liggande eller stående.
  function meter({ x = 100, y = 100, w = 300, h = 28, min = 0, max = 100, value = 0, color = c.cyan, label = '', unit = '', vertical, parent } = {}) {
    const vert = vertical ?? h > w;
    const g = group({ parent });
    const round = Math.min(w, h) / 2;
    rect(x, y, w, h, { rx: round, fill: 'rgba(160,190,230,.1)', stroke: 'rgba(160,190,230,.22)', width: 1, parent: g });
    const fill = rect(x, y, 0, 0, { rx: round, fill: typeof color === 'function' ? color(value) : color, stroke: 'none', glow: true, parent: g });
    for (let i = 1; i < 4; i++) {
      if (vert) line(x + w + 5, y + (h * i) / 4, x + w + 11, y + (h * i) / 4, { stroke: c.line, width: 1.5, parent: g });
      else line(x + (w * i) / 4, y + h + 5, x + (w * i) / 4, y + h + 11, { stroke: c.line, width: 1.5, parent: g });
    }
    const vt = vert
      ? text(x + w / 2, y - 18, '', { anchor: 'middle', weight: 600, size: 18, parent: g })
      : text(x + w + 16, y + h / 2, '', { weight: 600, size: 18, parent: g });
    if (label) {
      if (vert) text(x + w / 2, y + h + 22, label, { anchor: 'middle', size: 16, fill: c.muted, parent: g });
      else text(x, y - 16, label, { size: 16, fill: c.muted, parent: g });
    }
    const draw = glide((v) => {
      const f = clamp((v - min) / (max - min || 1), 0, 1);
      if (vert) fill.set({ x, y: y + h * (1 - f) }).size(w, h * f);
      else fill.set({ x, y }).size(w * f, h);
    }, min);
    let cur = value;
    const api = {
      group: g,
      get value() { return cur; },
      set(v) {
        cur = v;
        if (typeof color === 'function') fill.set({ fill: color(v) });
        vt.text(`${nice(v)}${unit}`);
        draw(v);
        return api;
      },
    };
    return api.set(value);
  }

  // Flöde: prickar som rinner längs en bana. För energi, pengar, vatten, ström …
  function smooth(pts) {
    if (pts.length < 3) return pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ',' + p[1]).join('');
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0]},${p2[1]}`;
    }
    return d;
  }
  function flow(route, o = {}) {
    let col = o.color || c.cyan;
    const toD = (r) => (typeof r === 'string' ? r : o.curve === false ? r.map((p, i) => (i ? 'L' : 'M') + p[0] + ',' + p[1]).join('') : smooth(r));
    const track = path(toD(route), { stroke: col, opacity: o.track === false ? 0 : 0.2, width: o.width || 3, parent: o.parent });
    let len = track.node.getTotalLength() || 1;
    const n = o.count || Math.max(3, Math.round(len / (o.gap || 36)));
    const dots = Array.from({ length: n }, () => circle(0, 0, o.size || 4.5, { fill: col, flat: true, glow: true, parent: o.parent }));
    let speed = o.speed ?? 80, amount = o.amount ?? 1, off = 0;
    const place = () => {
      dots.forEach((p, i) => {
        const on = Math.floor((i + 1) * amount) > Math.floor(i * amount);
        p.node.style.display = on ? '' : 'none';
        if (!on) return;
        const s = ((((i / n) * len + off) % len) + len) % len;
        const pt = track.node.getPointAtLength(s);
        p.at(pt.x, pt.y).set({ opacity: Math.min(1, s / 24, (len - s) / 24) });
      });
    };
    place();
    const lp = loop((t, dt) => { off += speed * dt; place(); });
    const api = {
      track, dots,
      set(u = {}) {
        if (u.speed != null) speed = u.speed;
        if (u.amount != null) amount = clamp(u.amount, 0, 1);
        if (u.color) { col = u.color; track.set({ stroke: col }); dots.forEach((d) => d.set({ fill: col })); }
        place();
        return api;
      },
      route(r) { track.d(toD(r)); len = track.node.getTotalLength() || 1; place(); return api; },
      show(v = true) { track.show(v); dots.forEach((d) => d.show(v)); if (v) place(); return api; },
      hide() { return api.show(false); },
      stop() { lp.stop(); return api; },
    };
    return api;
  }

  // ---------- ikoner ----------
  // Ritade i en ruta 0–100 och skalade till size. Fyllningar får toning automatiskt.
  const DARK = 'rgba(8,12,20,.55)', PALE = '#e8eef7', CLOUD = '#c9d6e8', BROWN = '#b07a45';
  const ring = (n, r1, r2, rot = 0) => Array.from({ length: n * 2 }, (_, i) => {
    const a = rot + (i * Math.PI) / n, r = i % 2 ? r2 : r1;
    return [50 + r * Math.cos(a), 50 + r * Math.sin(a)];
  });
  const ICONS = {
    sun: [c.amber, (d) => { for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; d.l(50 + 29 * Math.cos(a), 50 + 29 * Math.sin(a), 50 + 41 * Math.cos(a), 50 + 41 * Math.sin(a), { width: 7 }); } d.c(50, 50, 21); }],
    moon: ['#cfd8ff', (d) => d.p('M60 12 A38 38 0 1 0 88 64 A30 30 0 1 1 60 12 Z')],
    star: [c.amber, (d) => d.poly(ring(5, 42, 18, -Math.PI / 2))],
    leaf: [c.green, (d) => { d.p('M16 84 C16 42 44 16 86 14 C86 56 60 84 16 84 Z'); d.p('M22 78 C40 60 56 44 72 30', { fill: 'none', stroke: DARK, width: 4 }); }],
    sprout: [c.green, (d) => { d.l(50, 86, 50, 46, { width: 7 }); d.p('M50 58 C30 60 16 48 14 30 C34 30 48 40 50 58 Z'); d.p('M50 50 C52 28 66 14 88 14 C88 36 72 50 50 50 Z'); d.r(24, 82, 52, 12, 6, { fill: BROWN }); }],
    tree: [c.green, (d) => { d.r(43, 58, 14, 32, 3, { fill: BROWN }); d.c(30, 52, 18); d.c(70, 52, 18); d.c(50, 36, 26); }],
    drop: [c.cyan, (d) => { d.p('M50 8 C50 8 20 46 20 64 A30 30 0 0 0 80 64 C80 46 50 8 50 8 Z'); d.p('M34 62 A16 16 0 0 0 44 78', { fill: 'none', stroke: 'rgba(255,255,255,.6)', width: 5 }); }],
    wave: [c.cyan, (d) => { for (const y of [32, 52, 72]) d.p(`M10 ${y} C22 ${y - 12} 32 ${y - 12} 44 ${y} S66 ${y + 12} 78 ${y} S90 ${y - 8} 92 ${y - 4}`, { fill: 'none', width: 7 }); }],
    flame: [c.amber, (d) => { d.p('M50 6 C62 28 82 40 82 62 A32 32 0 0 1 18 62 C18 46 30 38 34 22 C40 34 46 38 50 40 C54 28 53 16 50 6 Z'); d.p('M50 50 C58 60 65 66 65 74 A15 15 0 0 1 35 74 C35 66 43 60 50 50 Z', { fill: '#ffe08a' }); }],
    bolt: [c.amber, (d) => d.poly([[58, 6], [20, 56], [46, 56], [38, 94], [80, 40], [54, 40], [64, 6]])],
    battery: [c.green, (d) => { d.r(10, 28, 70, 44, 9, { fill: 'none', stroke: c.steel, width: 6 }); d.r(82, 40, 9, 20, 3, { fill: c.steel }); d.r(19, 37, 36, 26, 4); }],
    bulb: [c.amber, (d) => { d.c(50, 40, 28); d.p('M41 46 L45 54 L50 44 L55 54 L59 46', { fill: 'none', stroke: DARK, width: 3.5 }); d.r(38, 64, 24, 9, 3, { fill: c.steel }); d.r(40, 75, 20, 13, 4, { fill: c.steel }); }],
    gear: [c.steel, (d) => {
      const pts = [];
      for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; pts.push(...[[a - 0.26, 32], [a - 0.16, 44], [a + 0.16, 44], [a + 0.26, 32]].map(([b, r]) => [50 + r * Math.cos(b), 50 + r * Math.sin(b)])); }
      d.poly(pts); d.c(50, 50, 12, { fill: c.bg, flat: true });
    }],
    magnet: [c.red, (d) => { d.p('M24 16 V52 A26 26 0 0 0 76 52 V16', { fill: 'none', width: 18, cap: 'butt' }); d.r(15, 10, 18, 16, 2, { fill: PALE }); d.r(67, 10, 18, 16, 2, { fill: PALE }); }],
    atom: [c.cyan, (d) => { for (const r of [0, 60, 120]) d.e(50, 50, 42, 15, r, { fill: 'none', width: 4 }); d.c(50, 50, 9, { fill: c.pink }); d.c(92, 50, 5); d.c(29, 86, 5); }],
    cell: [c.green, (d) => { d.c(50, 50, 42, { fill: tint(c.green, 0.22), stroke: c.green, width: 4 }); d.c(56, 44, 14, { fill: c.violet }); d.c(30, 62, 5); d.c(66, 72, 4); d.c(32, 36, 4); }],
    dna: [c.violet, (d) => {
      const a = [], b = [];
      for (let i = 0; i <= 20; i++) { const y = 8 + i * 4.2, s = Math.sin(i * 0.55) * 24; a.push([50 + s, y]); b.push([50 - s, y]); if (i % 3 === 1) d.l(50 + s, y, 50 - s, y, { stroke: c.cyan, width: 3 }); }
      d.pl(a, { width: 5 }); d.pl(b, { width: 5, stroke: c.pink });
    }],
    flask: [c.green, (d) => { d.p('M30 62 H70 L82 82 A6 6 0 0 1 76 90 H24 A6 6 0 0 1 18 82 Z'); d.p('M38 10 H62 M44 10 V40 L18 82 A6 6 0 0 0 24 90 H76 A6 6 0 0 0 82 82 L56 40 V10', { fill: 'none', stroke: PALE, width: 5 }); d.c(44, 76, 4, { fill: PALE }); d.c(56, 70, 3, { fill: PALE }); }],
    thermometer: [c.red, (d) => { d.r(38, 8, 24, 66, 12, { fill: 'rgba(160,190,230,.15)', stroke: PALE, width: 4 }); d.r(45, 34, 10, 42, 3); d.c(50, 78, 15); }],
    cloud: [CLOUD, (d) => d.p('M28 76 A18 18 0 0 1 24 40 A26 26 0 0 1 72 32 A22 22 0 0 1 74 76 Z')],
    rain: [CLOUD, (d) => { d.p('M28 58 A16 16 0 0 1 24 26 A24 24 0 0 1 70 20 A20 20 0 0 1 72 58 Z'); for (const x of [32, 50, 68]) d.l(x, 68, x - 6, 86, { stroke: c.cyan, width: 5 }); }],
    snow: [c.cyan, (d) => {
      for (const deg of [0, 60, 120]) {
        const r = (deg * Math.PI) / 180, cx = Math.cos(r), sy = Math.sin(r);
        d.l(50 - 40 * cx, 50 - 40 * sy, 50 + 40 * cx, 50 + 40 * sy, { width: 5 });
        for (const s of [-1, 1]) {
          const ex = 50 + s * 26 * cx, ey = 50 + s * 26 * sy, out = r + (s > 0 ? 0 : Math.PI);
          for (const q of [-1, 1]) d.l(ex, ey, ex + 12 * Math.cos(out + q * 0.8), ey + 12 * Math.sin(out + q * 0.8), { width: 4 });
        }
      }
    }],
    globe: [c.steel, (d) => { d.c(50, 50, 40); const s = { fill: 'none', stroke: 'rgba(255,255,255,.5)', width: 3 }; d.e(50, 50, 16, 40, 0, s); d.l(10, 50, 90, 50, s); d.p('M16 30 H84 M16 70 H84', s); }],
    person: [c.steel, (d) => { d.c(50, 30, 17); d.p('M18 90 C18 62 32 52 50 52 C68 52 82 62 82 90 Z'); }],
    people: [c.steel, (d) => { d.c(66, 30, 13, { fill: c.muted }); d.p('M44 80 C44 60 54 50 66 50 C78 50 90 60 90 80 Z', { fill: c.muted }); d.c(38, 36, 16); d.p('M8 92 C8 66 22 56 38 56 C54 56 68 66 68 92 Z'); }],
    crown: [c.amber, (d) => { d.p('M12 74 L18 28 L37 50 L50 18 L63 50 L82 28 L88 74 Z'); d.r(12, 74, 76, 12, 3); for (const [x, col] of [[30, c.red], [50, c.cyan], [70, c.red]]) d.c(x, 64, 5, { fill: col }); }],
    house: [c.steel, (d) => { d.r(22, 46, 56, 44, 3); d.poly([[8, 50], [50, 12], [92, 50]], { fill: c.red }); d.r(44, 62, 14, 28, 2, { fill: c.bg, flat: true }); d.r(28, 56, 11, 11, 2, { fill: c.amber }); }],
    castle: [c.steel, (d) => { d.r(20, 40, 60, 50, 2); d.r(8, 22, 22, 68, 2); d.r(70, 22, 22, 68, 2); for (const x of [8, 18, 70, 80]) d.r(x, 12, 6, 12, 1); d.p('M40 90 V72 A10 10 0 0 1 60 72 V90 Z', { fill: c.bg, flat: true }); }],
    factory: [c.steel, (d) => { d.p('M8 90 V48 L30 60 V48 L52 60 V48 L70 58 V16 H84 V90 Z'); for (const x of [16, 36, 56]) d.r(x, 70, 10, 9, 2, { fill: c.amber }); }],
    coin: [c.amber, (d) => { d.c(50, 50, 38); d.c(50, 50, 28, { fill: 'none', stroke: 'rgba(120,70,0,.5)', width: 3 }); d.t(50, 52, 'kr', { size: 26, weight: 700, fill: 'rgba(80,45,0,.8)' }); }],
    clock: [c.steel, (d) => { d.c(50, 50, 40, { fill: PALE }); d.c(50, 50, 40, { fill: 'none', stroke: c.steel, width: 6 }); d.l(50, 50, 50, 24, { stroke: c.bg, width: 6 }); d.l(50, 50, 68, 60, { stroke: c.bg, width: 5 }); d.c(50, 50, 4, { fill: c.red }); }],
    bell: [c.amber, (d) => { d.p('M50 12 C30 12 24 32 24 50 V64 L14 78 H86 L76 64 V50 C76 32 70 12 50 12 Z'); d.c(50, 86, 8); }],
    key: [c.amber, (d) => { const s = { fill: 'none', width: 9 }; d.c(28, 50, 17, { ...s, stroke: c.amber }); d.l(45, 50, 90, 50, s); d.l(80, 50, 80, 66, s); d.l(68, 50, 68, 62, s); }],
    lock: [c.amber, (d) => { d.p('M32 46 V32 A18 18 0 0 1 68 32 V46', { fill: 'none', stroke: c.steel, width: 9 }); d.r(20, 44, 60, 46, 9); d.c(50, 62, 7, { fill: c.bg, flat: true }); d.r(47, 64, 6, 14, 2, { fill: c.bg, flat: true }); }],
    book: [c.steel, (d) => { d.p('M50 24 C40 16 24 14 10 16 V80 C24 78 40 80 50 88 Z'); d.p('M50 24 C60 16 76 14 90 16 V80 C76 78 60 80 50 88 Z', { fill: CLOUD }); d.l(50, 24, 50, 88, { stroke: DARK, width: 3 }); }],
    eye: [c.cyan, (d) => { d.p('M6 50 C26 20 74 20 94 50 C74 80 26 80 6 50 Z', { fill: PALE }); d.c(50, 50, 18); d.c(50, 50, 8, { fill: c.bg, flat: true }); d.c(44, 44, 4, { fill: '#fff', flat: true }); }],
    heart: [c.pink, (d) => d.p('M50 88 C20 66 8 50 8 34 A21 21 0 0 1 50 26 A21 21 0 0 1 92 34 C92 50 80 66 50 88 Z')],
    car: [c.red, (d) => { d.p('M8 70 V54 L22 50 L36 30 H66 L80 50 L92 54 V70 Z'); d.poly([[40, 35], [52, 35], [52, 50], [28, 50]], { fill: CLOUD }); d.poly([[56, 35], [64, 35], [74, 50], [56, 50]], { fill: CLOUD }); for (const x of [28, 72]) d.c(x, 70, 11, { fill: '#1b2433', flat: true, stroke: c.muted, width: 3 }); }],
    ship: [BROWN, (d) => { d.l(50, 62, 50, 10, { stroke: PALE, width: 4 }); d.poly([[54, 14], [54, 56], [86, 56]], { fill: PALE }); d.poly([[46, 20], [46, 56], [18, 56]], { fill: CLOUD }); d.p('M8 62 H92 L78 86 H22 Z'); }],
    sword: [c.steel, (d) => { d.poly([[50, 6], [58, 18], [58, 64], [42, 64], [42, 18]], { fill: '#d7e0f5' }); d.r(28, 63, 44, 8, 3, { fill: c.amber }); d.r(45, 71, 10, 16, 2, { fill: BROWN }); d.c(50, 90, 5, { fill: c.amber }); }],
    scale: [c.steel, (d) => { const s = { width: 5 }, t = { width: 2.5 }; d.l(50, 18, 50, 84, s); d.l(30, 86, 70, 86, s); d.l(14, 26, 86, 26, s); d.l(18, 26, 8, 56, t); d.l(18, 26, 28, 56, t); d.l(82, 26, 72, 56, t); d.l(82, 26, 92, 56, t); d.p('M6 56 A12 9 0 0 0 30 56 Z', { fill: c.amber }); d.p('M70 56 A12 9 0 0 0 94 56 Z', { fill: c.amber }); d.c(50, 18, 6, { fill: c.amber }); }],
    check: [c.green, (d) => { d.c(50, 50, 42); d.p('M30 52 L44 66 L72 36', { fill: 'none', stroke: c.bg, width: 9 }); }],
    cross: [c.red, (d) => { d.c(50, 50, 42); d.p('M34 34 L66 66 M66 34 L34 66', { fill: 'none', stroke: c.bg, width: 9 }); }],
    question: [c.violet, (d) => { d.c(50, 50, 42); d.t(50, 54, '?', { size: 54, weight: 700, fill: c.bg }); }],
    signal: [c.cyan, (d) => { d.c(50, 80, 7); for (const r of [22, 40, 58]) d.p(`M${50 - r * 0.7} ${80 - r * 0.7} A${r} ${r} 0 0 1 ${50 + r * 0.7} ${80 - r * 0.7}`, { fill: 'none', width: 7 }); }],
  };
  const ALIASES = { sol: 'sun', måne: 'moon', stjärna: 'star', blad: 'leaf', planta: 'sprout', växt: 'sprout', plant: 'sprout', träd: 'tree', droppe: 'drop', vatten: 'wave', water: 'wave', eld: 'flame', fire: 'flame', flamma: 'flame', blixt: 'bolt', energi: 'bolt', energy: 'bolt', batteri: 'battery', lampa: 'bulb', lamp: 'bulb', kugghjul: 'gear', cog: 'gear', kolv: 'flask', termometer: 'thermometer', moln: 'cloud', regn: 'rain', snö: 'snow', snowflake: 'snow', jord: 'globe', earth: 'globe', world: 'globe', människa: 'person', folk: 'people', group: 'people', krona: 'crown', kung: 'crown', king: 'crown', hus: 'house', home: 'house', slott: 'castle', fabrik: 'factory', mynt: 'coin', money: 'coin', pengar: 'coin', klocka: 'clock', time: 'clock', larm: 'bell', alarm: 'bell', nyckel: 'key', lås: 'lock', bok: 'book', öga: 'eye', hjärta: 'heart', bil: 'car', skepp: 'ship', boat: 'ship', båt: 'ship', svärd: 'sword', våg: 'scale', balance: 'scale', ok: 'check', yes: 'check', no: 'cross', fråga: 'question', wifi: 'signal', radio: 'signal' };
  class Icon extends Group {
    // Centrerad på (x, y); vrids och skalas kring mitten.
    _t() { this.node.setAttribute('transform', `translate(${this.x} ${this.y}) rotate(${this.r}) scale(${this.s * this.k}) translate(-50 -50)`); return this; }
  }
  function icon(name, x, y, size = 56, o = {}) {
    const key = String(name).toLowerCase();
    const def = ICONS[key] || ICONS[ALIASES[key]];
    const g = new Icon(make('g', {}, parentOf(o)));
    g.k = size / 100;
    if (o.opacity != null) g.set({ opacity: o.opacity });
    if (!def) {
      console.warn('tk.icon: okänd ikon', name);
      circle(50, 50, 42, { fill: o.color || c.violet, parent: g });
      text(50, 53, String(name).slice(0, 1).toUpperCase(), { anchor: 'middle', size: 44, weight: 700, fill: c.bg, parent: g });
      return g.at(x, y);
    }
    const col = o.color || def[0];
    const base = (u) => ({ parent: g, ...u });
    const d = {
      c: (cx, cy, r, u = {}) => circle(cx, cy, r, base({ fill: col, stroke: 'none', ...u })),
      e: (cx, cy, rx, ry, rot, u = {}) => new Shape(make('ellipse', { cx, cy, rx, ry, transform: `rotate(${rot} ${cx} ${cy})` }, g.node)).set({ fill: col, stroke: col, ...u }),
      r: (rx0, ry0, w, h, rr, u = {}) => rect(rx0, ry0, w, h, base({ rx: rr, fill: col, stroke: 'none', ...u })),
      p: (pd, u = {}) => path(pd, base({ fill: col, stroke: u.fill === 'none' ? col : 'none', ...u })),
      poly: (pts, u = {}) => poly(pts, base({ fill: col, stroke: 'none', ...u })),
      pl: (pts, u = {}) => poly(pts, base({ closed: false, fill: 'none', stroke: col, cap: 'round', ...u })),
      l: (x1, y1, x2, y2, u = {}) => line(x1, y1, x2, y2, base({ stroke: col, width: 5, ...u })),
      t: (tx, ty, s, u = {}) => text(tx, ty, s, base({ anchor: 'middle', ...u })),
    };
    def[1](d);
    // En skugga för hela ikonen i stället för en per del.
    for (const n of g.node.querySelectorAll('[filter]')) n.removeAttribute('filter');
    g.set({ filter: o.glow ? 'url(#tk-glow)' : 'url(#tk-lift)' });
    return g.at(x, y);
  }
  icon.names = Object.keys(ICONS);

  // ---------- intro ----------
  // När skriptet har ritat färdigt tonar formerna in i tur och ordning, och linjer ritas fram.
  function intro() {
    if (REDUCED || !svg.animate) return;
    const kids = [...svg.children].filter((n) => n !== defs);
    const step = Math.min(45, 750 / Math.max(1, kids.length));
    kids.forEach((n, i) => {
      const delay = 60 + i * step;
      const tag = n.tagName;
      const stroked = (tag === 'line' || tag === 'path' || tag === 'polyline')
        && (n.getAttribute('fill') || 'none') === 'none'
        && !n.getAttribute('stroke-dasharray') && !n.getAttribute('marker-end');
      if (stroked) {
        let len = 0;
        try { len = n.getTotalLength(); } catch {}
        if (len > 0) {
          const da = `${len} ${len}`;
          n.animate([{ strokeDasharray: da, strokeDashoffset: len }, { strokeDasharray: da, strokeDashoffset: 0 }],
            { duration: 650, delay, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'backwards' });
          return;
        }
      }
      if (n.hasAttribute('transform') || n.style.transform) {
        n.animate([{ opacity: 0, offset: 0 }], { duration: 450, delay, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
        return;
      }
      n.style.transformBox = 'fill-box';
      n.style.transformOrigin = 'center';
      const a = n.animate([{ opacity: 0, transform: 'translateY(8px) scale(.96)', offset: 0 }],
        { duration: 480, delay, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
      a.onfinish = () => { n.style.transformBox = ''; n.style.transformOrigin = ''; };
    });
  }
  // Körs efter Claudes skript, som ligger i nästa script-tagg.
  document.addEventListener('DOMContentLoaded', intro);

  // ---------- matte ----------
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const map = (v, a, b, c2, d) => c2 + ((v - a) / (b - a)) * (d - c2);
  const rand = (a = 0, b = 1) => a + Math.random() * (b - a);

  window.tk = { W, H, c, svg, circle, rect, line, arrow, path, poly, text, group, slider, toggle, buttons, button, readout, drag, loop, animate, ease, plot, bars, clamp, lerp, map, rand, icon, flow, panel, meter, tag, tint };
})();
