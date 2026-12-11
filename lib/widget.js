// Sätter ihop en illustration: tema + tk.js + Claudes skript till ett HTML-dokument.
// Ramverket läggs in när illustrationen visas, inte när den sparas, så att
// rättningar i tk.js når även sparade illustrationer.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const tkSource = () => readFileSync(join(ROOT, 'public', 'tk.js'), 'utf8');

// Höj när API:t ändras på ett sätt som gör äldre skript fel: ger nya cachenycklar.
export const KIT_VERSION = 2;

const CSS = `
html,body{margin:0;height:100%;background:transparent;color:#e8eef7;font:14px/1.4 system-ui,-apple-system,sans-serif;overflow:hidden;-webkit-font-smoothing:antialiased}
body{display:flex;flex-direction:column}
#tk-svg{flex:1;min-height:0;width:100%;display:block;user-select:none;
  background:radial-gradient(ellipse 70% 60% at 50% 42%,rgba(94,230,255,.06),transparent 70%),radial-gradient(rgba(160,190,230,.11) 1px,transparent 1.6px) 0 0/22px 22px}
#tk-svg text:not([stroke]){paint-order:stroke;stroke:rgba(8,12,20,.4);stroke-width:2.5px;stroke-linejoin:round}
.tk-pulse{animation:tk-pulse 2.4s ease-in-out infinite}
@keyframes tk-pulse{50%{opacity:.55}}
@media (prefers-reduced-motion:reduce){.tk-pulse{animation:none}}
#tk-controls{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;padding:10px 14px 12px;border-top:1px solid rgba(160,190,230,.14);background:linear-gradient(rgba(160,190,230,.04),transparent)}
#tk-controls:empty{display:none}
.tk-ctl{display:inline-flex;align-items:center;gap:8px;color:#8a9bb3;font-size:13px}
.tk-slider{flex:1 1 220px;min-width:0}
.tk-slider span{white-space:nowrap}
.tk-slider input{flex:1;min-width:60px;width:0;height:18px;margin:0;background:transparent;-webkit-appearance:none;appearance:none;cursor:pointer}
.tk-slider input::-webkit-slider-runnable-track{height:4px;border-radius:4px;background:linear-gradient(90deg,#5ee6ff var(--p,50%),rgba(160,190,230,.2) var(--p,50%));box-shadow:0 0 8px rgba(94,230,255,.25)}
.tk-slider input::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:16px;margin-top:-6px;border-radius:50%;background:#fff;border:3px solid #5ee6ff;box-shadow:0 0 10px rgba(94,230,255,.7)}
.tk-slider input::-moz-range-track{height:4px;border-radius:4px;background:rgba(160,190,230,.2)}
.tk-slider input::-moz-range-progress{height:4px;border-radius:4px;background:#5ee6ff}
.tk-slider input::-moz-range-thumb{width:12px;height:12px;border-radius:50%;background:#fff;border:3px solid #5ee6ff;box-shadow:0 0 10px rgba(94,230,255,.7)}
.tk-ctl b{color:#e8eef7;font-weight:600;font-variant-numeric:tabular-nums;min-width:3.5em}
.tk-toggle input{accent-color:#5ee6ff;width:16px;height:16px}
.tk-toggle span{color:#e8eef7}
.tk-seg{border:1px solid rgba(160,190,230,.22);border-radius:9px;overflow:hidden;gap:0;background:rgba(160,190,230,.04)}
.tk-seg button,.tk-btn{font:inherit;color:#c9d6e8;background:transparent;border:0;padding:6px 12px;cursor:pointer;transition:background .15s,color .15s,box-shadow .15s}
.tk-seg button.on{background:rgba(94,230,255,.18);color:#fff;box-shadow:inset 0 -2px 0 #5ee6ff}
.tk-btn{border:1px solid rgba(94,230,255,.45);border-radius:9px;background:rgba(94,230,255,.08)}
.tk-btn:hover{box-shadow:0 0 12px rgba(94,230,255,.3)}
.tk-btn:hover,.tk-seg button:hover{background:rgba(94,230,255,.16)}
.tk-btn:active{transform:translateY(1px)}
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
const { W, H, c, circle, rect, line, arrow, path, poly, text, group, slider, toggle, buttons, button, readout, drag, loop, animate, ease, plot, bars, clamp, lerp, map, rand, icon, flow, panel, meter, tag, tint } = tk;
// Eget scope: skriptet får deklarera egna namn som W, H eller c utan att krocka.
(function () {
${safe}
})();
</script>
</body></html>`;
}

// API-beskrivningen som Claude får. Kort och exakt: varje rad här sparar rader i svaret.
export const TK_DOC = `Ramverket tk är redan laddat, och alla funktioner nedan finns som globala namn. Ritytan är en SVG, 800 × 500 (x åt höger, y nedåt), som skalas till ramen. Kontroller hamnar automatiskt i en rad under ritytan.

Färger: c.cyan c.amber c.violet c.green c.pink c.steel c.red c.text c.muted c.line c.bg   tint(färg, alfa) ger en genomskinlig variant.
Fyllda former får automatiskt mjuk toning och skugga (o.flat:true stänger av), och allt tonar in när illustrationen öppnas.

Former (o = valfria attribut: fill, stroke, width (linjebredd), opacity, glow:true, pulse:true (andas), dash:'4 4', size (textstorlek), anchor:'middle'|'end', weight, parent:group). Alla returnerar ett objekt med .set(o) .on('click', fn) .show(bool) .hide() .remove() .front():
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
  bars({x, y, w, h, labels:[…], max, colors:[…]})             -> {set([värden])}   staplarna glider till nya värden
  plot(…).fn(f, {area:true}) fyller ytan under kurvan.

Byggstenar (använd dem, de gör bilden levande):
  icon(namn, x, y, size=56, o)  centrerad ikon, o.color byter färg. -> grupp med .at(x,y) .scale(s) .rotate(g) .set({opacity})
    namn: sun moon star leaf sprout tree drop wave flame bolt battery bulb gear magnet atom cell dna flask thermometer cloud rain snow globe
          person people crown house castle factory coin clock bell key lock book eye heart car ship sword scale check cross question signal
  flow(punkter|d, {color, speed=80, amount=1, size, gap, curve=true, track=true}) prickar som rinner längs en bana (mjukt böjd genom punkterna).
    -> {set({speed, amount (0–1, andel prickar), color}), route(punkter), show(bool)}   speed 0 = stilla, negativ = baklänges
  panel(x, y, w, h, {title, color})  rundad ruta med rubrik som grupperar en del av bilden; rita innehållet ovanpå efteråt
  meter({x, y, w, h, min, max, value, color (färg eller v => färg), label, unit})  nivåmätare, stående om h > w -> {set(v)}
  tag(x, y, text, {color, size})  etikett i en rundad bricka -> {text(s), at(x,y), set({color}), show(bool)}

Matte: clamp(v,a,b) lerp(a,b,t) map(v,a,b,c,d) rand(a,b)`;
