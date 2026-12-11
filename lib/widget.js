// Sätter ihop en illustration: tema + tk.js + Claudes skript till ett HTML-dokument.
// Ramverket läggs in när illustrationen visas, inte när den sparas, så att
// rättningar i tk.js når även sparade illustrationer.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const tkSource = () => readFileSync(join(ROOT, 'public', 'tk.js'), 'utf8');

// Höj när API:t ändras på ett sätt som gör äldre skript fel: ger nya cachenycklar.
export const KIT_VERSION = 1;

const CSS = `
html,body{margin:0;height:100%;background:transparent;color:#e8eef7;font:14px/1.4 system-ui,-apple-system,sans-serif;overflow:hidden;-webkit-font-smoothing:antialiased}
body{display:flex;flex-direction:column}
#tk-svg{flex:1;min-height:0;width:100%;display:block;user-select:none}
#tk-controls{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;padding:10px 14px 12px;border-top:1px solid rgba(160,190,230,.14)}
#tk-controls:empty{display:none}
.tk-ctl{display:inline-flex;align-items:center;gap:8px;color:#8a9bb3;font-size:13px}
.tk-slider{flex:1;min-width:200px}
.tk-slider input{flex:1;accent-color:#5ee6ff}
.tk-ctl b{color:#e8eef7;font-weight:600;font-variant-numeric:tabular-nums;min-width:3.5em}
.tk-toggle input{accent-color:#5ee6ff;width:16px;height:16px}
.tk-toggle span{color:#e8eef7}
.tk-seg{border:1px solid rgba(160,190,230,.22);border-radius:8px;overflow:hidden;gap:0}
.tk-seg button,.tk-btn{font:inherit;color:#c9d6e8;background:transparent;border:0;padding:6px 12px;cursor:pointer}
.tk-seg button.on{background:rgba(94,230,255,.16);color:#fff}
.tk-btn{border:1px solid rgba(94,230,255,.45);border-radius:8px;background:rgba(94,230,255,.08)}
.tk-btn:hover,.tk-seg button:hover{background:rgba(94,230,255,.16)}
.tk-readout b{color:#5ee6ff}
#tk-error{position:absolute;inset:auto 12px 12px 12px;color:#ff9a9a;font:12px/1.4 ui-monospace,monospace;background:rgba(40,10,14,.9);border:1px solid rgba(255,107,107,.4);border-radius:8px;padding:8px 10px;display:none;white-space:pre-wrap}
`;

export function composeWidget(script) {
  const safe = String(script).replace(/<\/script/gi, '<\\/script');
  return `<!doctype html>
<html lang="sv"><head><meta charset="utf-8"><style>${CSS}</style></head>
<body>
<svg id="tk-svg" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid meet"></svg>
<div id="tk-controls"></div>
<div id="tk-error"></div>
<script>
window.addEventListener('error', (e) => {
  const box = document.getElementById('tk-error');
  box.style.display = 'block';
  box.textContent = 'Fel i illustrationen: ' + e.message;
  parent.postMessage({ tkError: e.message + (e.lineno ? ' (rad ' + e.lineno + ')' : '') }, '*');
});
</script>
<script>${tkSource()}</script>
<script>
const { W, H, c, circle, rect, line, arrow, path, poly, text, group, slider, toggle, buttons, button, readout, drag, loop, animate, ease, plot, bars, clamp, lerp, map, rand } = tk;
// Eget scope: skriptet får deklarera egna namn som W, H eller c utan att krocka.
(function () {
${safe}
})();
</script>
</body></html>`;
}

// API-beskrivningen som Claude får. Kort och exakt: varje rad här sparar rader i svaret.
export const TK_DOC = `Ramverket tk är redan laddat, och alla funktioner nedan finns som globala namn. Ritytan är en SVG, 800 × 500 (x åt höger, y nedåt), som skalas till ramen. Kontroller hamnar automatiskt i en rad under ritytan.

Färger: c.cyan c.amber c.violet c.green c.pink c.steel c.red c.text c.muted c.line

Former (o = valfria attribut: fill, stroke, width (linjebredd), opacity, glow:true, dash:'4 4', size (textstorlek), anchor:'middle'|'end', weight, parent:group). Alla returnerar ett objekt med .set(o) .on('click', fn) .show(bool) .hide() .remove() .front():
  circle(x, y, r, o)            .at(x, y) .radius(r)          standard: fylld cyan
  rect(x, y, w, h, o)           .at(x, y) .size(w, h)         standard: ingen fyllning, tunn kant, o.rx hörnradie. Ändra storlek med .size, inte set({width}) (width = linjebredd)
  line(x1, y1, x2, y2, o)       .to(x1, y1, x2, y2)
  arrow(x1, y1, x2, y2, o)      .to(x1, y1, x2, y2)           linje med pilspets
  path(d, o)                    .d(d)
  poly([[x,y],…], o)            .points(pts)                  o.closed:false för öppen linje
  text(x, y, str, o)            .at(x, y) .text(str)          vertikalt centrerad, standardstorlek 18
  group(o)                      .at(x, y) .rotate(grader) .scale(s); lägg former i den med o.parent

Kontroller (anropar onChange direkt när användaren ändrar; rita själv första gången):
  slider({label, min, max, value, step, unit, onChange(v)})   -> {value, set(v)}
  toggle({label, value, onChange(bool)})                      -> {value, set(b)}
  buttons({options:['A','B'], value:0, onChange(i, namn)})    -> {value, set(i)}   segmenterade steg/flikar
  button(label, onClick)
  readout(label)                                              -> {set(text)}       visar ett värde i kontrollraden

Interaktion och tid:
  drag(shape, {onDrag(x, y), bounds:[x0,y0,x1,y1], onEnd})    utan onDrag flyttas formen själv med .at
  loop((t, dt) => …)                                          -> {stop()}   t och dt i sekunder
  animate(ms, p => …)                                         -> Promise    p går 0→1 med mjuk start och stopp

Diagram:
  plot({x, y, w, h, xRange:[a,b], yRange:[a,b], xLabel, yLabel}) -> {px(v), py(v), fn(f, o) -> kurva med .update(f), dot(x, y, o) -> punkt med .place(x, y)}
  bars({x, y, w, h, labels:[…], max, colors:[…]})             -> {set([värden])}

Matte: clamp(v,a,b) lerp(a,b,t) map(v,a,b,c,d) rand(a,b)`;
