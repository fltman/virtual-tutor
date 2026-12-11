// Virtual Tutor – skrivbordet.

import { parsePartialJson } from '/partial-json.js';

const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// ---------- inställningar ----------

const PRESETS = [
  {
    name: 'Nyfiken 10-åring',
    who: 'Ett nyfiket barn på 10 år som läser bra men inte kan fackord.',
    how: 'Vardagliga liknelser och små berättelser. Korta meningar. Förklara varje svårt ord. Varm och lite lekfull. Vid uppgifter: ge ledtrådar steg för steg, inte svaret direkt.',
    language: 'svenska', length: 'kort',
  },
  {
    name: 'Gymnasieelev inför prov',
    who: 'En gymnasieelev som ska ha prov på det här och vill förstå, inte bara memorera.',
    how: 'Börja med kärnan, sedan varför det fungerar så, sedan ett typiskt provexempel. Korrekta fackord, förklarade första gången. Vid uppgifter: visa hur man tänker och ge hela lösningen sist.',
    language: 'svenska', length: 'medel',
  },
  {
    name: 'Vuxen nybörjare',
    who: 'En vuxen utan förkunskaper i ämnet.',
    how: 'Rakt och respektfullt, konkreta exempel ur vardagen och arbetslivet. Inga barnsliga liknelser.',
    language: 'svenska', length: 'medel',
  },
  {
    name: 'Expert, kort',
    who: 'En kunnig person som vill ha det exakt.',
    how: 'Kort och exakt, fackspråk och formler där det passar. Nämn vanliga missförstånd och var förenklingar brister.',
    language: 'svenska', length: 'kort',
  },
];

const uid = () => Math.random().toString(36).slice(2, 10);

function defaultSettings() {
  const profiles = PRESETS.map((p) => ({ id: uid(), ...p }));
  return {
    profiles,
    activeId: profiles[1].id,
    voice: { voiceId: '', speed: 1 },
    models: { analysis: 'sonnet', explain: 'sonnet', widget: 'opus' },
  };
}

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem('tutor.settings'));
    if (s?.profiles?.length) {
      const d = defaultSettings();
      return { ...d, ...s, voice: { ...d.voice, ...s.voice }, models: { ...d.models, ...s.models } };
    }
  } catch { /* nya inställningar */ }
  return defaultSettings();
}

let settings = loadSettings();
const saveSettings = () => localStorage.setItem('tutor.settings', JSON.stringify(settings));
const activeProfile = () => settings.profiles.find((p) => p.id === settings.activeId) || settings.profiles[0];
const profilePayload = () => { const p = activeProfile(); return { who: p.who, how: p.how, language: p.language, length: p.length }; };

// ---------- nät ----------

async function api(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

let toastTimer;
function toast(msg, info = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast' + (info ? ' info' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), info ? 3000 : 7000);
}

// Bilden förminskas så att Claude ser den i full upplösning utan egen omskalning
// (långsida ≤ 1568 px), vilket gör att koordinaterna gäller bilden vi sparar.
async function prepareImage(file, maxEdge = 1568) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  return { image: c.toDataURL('image/jpeg', 0.9), width: w, height: h };
}

// ---------- kortlistan ----------

let current = null; // aktuellt kort
let analysisSeq = 0;

async function loadRail() {
  const list = await api('/api/cards').catch(() => []);
  const rail = $('#rail');
  rail.replaceChildren(...list.map((c) => {
    const t = el('div', 'thumb' + (current?.id === c.id ? ' active' : ''));
    t.style.backgroundImage = `url(/cards/${c.id}/${c.file})`;
    t.title = c.title || '';
    t.dataset.id = c.id;
    t.onclick = () => openCard(c.id);
    return t;
  }));
}

async function openCard(id) {
  closeExplain();
  hideCallout();
  hideSpot();
  const card = await api(`/api/cards/${id}`);
  current = card;
  $('#empty').classList.add('hidden');
  $('#frame').classList.remove('hidden');
  $('#items').replaceChildren();
  $('#readout').replaceChildren();
  $('#cardTitle').textContent = card.analysis?.title || '';
  document.querySelectorAll('.thumb').forEach((t) => t.classList.toggle('active', t.dataset.id === id));
  resetZoom(false);
  const img = $('#photo');
  img.src = `/cards/${id}/${card.file}`;
  await img.decode().catch(() => {});
  analyze();
}

// ---------- dimning ----------
// Ett hål i en tunn mörk hinna följer zonen man pekar på. Mellan zoner glider hålet i stället
// för att hinnan blinkar; den tonas bort först en stund efter att musen lämnat alla zoner.
let spotTimer = 0;
function showSpot(itemEl) {
  clearTimeout(spotTimer);
  const spot = $('#spot');
  const wasOn = spot.classList.contains('on');
  spot.classList.toggle('jump', !wasOn); // första gången: hoppa dit, glid inte från förra stället
  for (const k of ['left', 'top', 'width', 'height']) spot.style[k] = itemEl.style[k];
  spot.classList.add('on');
}
function hideSpot() { clearTimeout(spotTimer); $('#spot').classList.remove('on'); }
function hideSpotSoon() { clearTimeout(spotTimer); spotTimer = setTimeout(hideSpot, 110); }

// ---------- utfällning ----------
// En blå linje fälls ut från zonens hörn, via en knyck, till en ruta med texten. Rutan läggs
// på den sida om zonen där det finns plats och hålls inom scenen.
let calloutFor = null;
function showCallout(itemEl, it) {
  const stage = $('#stage').getBoundingClientRect();
  const r0 = itemEl.getBoundingClientRect();
  const r = { l: r0.left - stage.left, t: r0.top - stage.top, r: r0.right - stage.left, b: r0.bottom - stage.top };
  const box = $('#calloutBox');
  $('#calloutKind').textContent = KIND_LABEL[it.kind] || it.kind;
  $('#calloutLabel').textContent = it.label;
  $('#calloutHint').textContent = it.hint || '';
  const co = $('#callout');
  co.style.setProperty('--c', getComputedStyle(itemEl).getPropertyValue('--c'));
  const W = stage.width, H = stage.height, bw = box.offsetWidth || 290, bh = box.offsetHeight || 96;
  const reach = 30, run = 44, margin = 10;
  const roomR = W - r.r - margin, roomL = r.l - margin;
  const dir = roomR >= reach + run + bw || roomR >= roomL ? 1 : -1;
  const up = r.t > 80 ? -1 : 1;
  const A = { x: dir > 0 ? r.r : r.l, y: up < 0 ? r.t : r.b };
  let cy = A.y + up * reach;
  let bx = dir > 0 ? A.x + reach + run : A.x - reach - run - bw;
  bx = Math.max(margin, Math.min(W - bw - margin, bx));
  let by = Math.max(margin, Math.min(H - bh - margin, cy - 18));
  cy = by + 18;
  const C = { x: dir > 0 ? bx : bx + bw, y: cy };
  const B = { x: A.x + dir * Math.min(reach, Math.abs(C.x - A.x) / 2), y: cy };
  box.style.left = bx + 'px'; box.style.top = by + 'px';
  const path = $('#calloutPath');
  path.setAttribute('points', `${A.x},${A.y} ${B.x},${B.y} ${C.x},${C.y}`);
  const len = Math.hypot(B.x - A.x, B.y - A.y) + Math.hypot(C.x - B.x, C.y - B.y);
  path.style.transition = 'none';
  path.style.strokeDasharray = len; path.style.strokeDashoffset = len;
  $('#calloutDot').setAttribute('cx', A.x); $('#calloutDot').setAttribute('cy', A.y);
  path.getBoundingClientRect(); // starta animationen från noll
  path.style.transition = 'stroke-dashoffset .22s cubic-bezier(.2,.8,.2,1)';
  path.style.strokeDashoffset = 0;
  co.classList.add('on');
  calloutFor = itemEl;
}
function hideCallout() {
  calloutFor = null;
  $('#callout').classList.remove('on');
  const path = $('#calloutPath');
  path.style.transition = 'none';
  path.style.strokeDashoffset = path.style.strokeDasharray || 0;
}

// ---------- zoom i bilden ----------
// Bild och HUD zoomas tillsammans inom kortets ram; etiketterna skalas tillbaka i CSS (--z).
const zoom = { z: 1, x: 0, y: 0 };
const ZMAX = 6;
function applyZoom(smooth) {
  if (calloutFor) hideCallout();
  const box = $('#frame').getBoundingClientRect();
  const w = box.width, h = box.height;
  zoom.z = Math.min(ZMAX, Math.max(1, zoom.z));
  zoom.x = Math.min(0, Math.max(w - w * zoom.z, zoom.x));
  zoom.y = Math.min(0, Math.max(h - h * zoom.z, zoom.y));
  const zl = $('#zoom');
  zl.classList.toggle('smooth', !!smooth);
  zl.style.transform = zoom.z === 1 ? '' : `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.z})`;
  zl.style.setProperty('--z', zoom.z);
  $('#frame').classList.toggle('zoomed', zoom.z > 1.001);
  $('#zoomVal').textContent = Math.round(zoom.z * 100) + ' %';
}
// Zooma till z med punkten (px, py) i ramen stilla.
function zoomAt(z, px, py, smooth) {
  const nz = Math.min(ZMAX, Math.max(1, z));
  zoom.x = px - (px - zoom.x) * (nz / zoom.z);
  zoom.y = py - (py - zoom.y) * (nz / zoom.z);
  zoom.z = nz;
  applyZoom(smooth);
}
function resetZoom(smooth = true) { zoom.z = 1; zoom.x = 0; zoom.y = 0; applyZoom(smooth); }
function zoomStep(f) {
  const r = $('#frame').getBoundingClientRect();
  zoomAt(zoom.z * f, r.width / 2, r.height / 2, true);
}
const canZoom = () => current && !$('#frame').classList.contains('hidden') && !$('#stage').classList.contains('focused') && !document.querySelector('dialog[open]');

$('#frame').addEventListener('wheel', (e) => {
  if (!canZoom()) return;
  e.preventDefault();
  const r = $('#frame').getBoundingClientRect();
  // Nyp på styrplattan kommer som ctrl+hjul med små steg; mushjulet ger stora.
  const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
  zoomAt(zoom.z * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX - r.left, e.clientY - r.top, false);
}, { passive: false });

let pan = null, panned = false;
$('#frame').addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || zoom.z <= 1 || e.target.closest('.zoom-ctl, .readout') || !canZoom()) return;
  pan = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: zoom.x, y: zoom.y };
  panned = false;
});
window.addEventListener('pointermove', (e) => {
  if (!pan || e.pointerId !== pan.id) return;
  const dx = e.clientX - pan.sx, dy = e.clientY - pan.sy;
  if (!panned && Math.hypot(dx, dy) < 4) return;
  if (!panned) { panned = true; $('#frame').classList.add('panning'); }
  zoom.x = pan.x + dx; zoom.y = pan.y + dy;
  applyZoom(false);
});
window.addEventListener('pointerup', () => { if (pan) { pan = null; $('#frame').classList.remove('panning'); } });
// Ett drag är inget klick på ett begrepp.
$('#frame').addEventListener('click', (e) => { if (panned) { e.stopPropagation(); e.preventDefault(); panned = false; } }, true);
$('#frame').addEventListener('dblclick', (e) => {
  if (!canZoom() || e.target.closest('.item, .zoom-ctl, .readout')) return;
  const r = $('#frame').getBoundingClientRect();
  if (zoom.z > 1.001) resetZoom(); else zoomAt(2.5, e.clientX - r.left, e.clientY - r.top, true);
});
$('#zoomCtl').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.zoom === 'in') zoomStep(1.5);
  else if (b.dataset.zoom === 'out') zoomStep(1 / 1.5);
  else resetZoom();
});
window.addEventListener('resize', () => applyZoom(false));

async function analyze() {
  if (!current) return;
  const seq = ++analysisSeq;
  const hud = $('#hud');
  const readout = $('#readout');
  const started = performance.now();
  const status = el('span', 'chip status');
  status.style.setProperty('--c', 'var(--cyan)');
  const tick = () => { status.innerHTML = `<i></i>Claude Code letar begrepp · ${((performance.now() - started) / 1000).toFixed(1)} s`; };
  const scanDelay = setTimeout(() => { hud.classList.add('scanning'); tick(); readout.replaceChildren(status); }, 250);
  const timer = setInterval(tick, 100);
  try {
    const a = await api(`/api/cards/${current.id}/analyze`, { profile: profilePayload(), models: settings.models });
    if (seq !== analysisSeq) return;
    current.analysis = a;
    $('#cardTitle').textContent = a.title;
    renderHud(a);
    loadRail();
  } catch (e) {
    if (seq === analysisSeq) { readout.replaceChildren(); toast('Kunde inte analysera bilden: ' + e.message); }
  } finally {
    clearTimeout(scanDelay); clearInterval(timer);
    if (seq === analysisSeq) hud.classList.remove('scanning');
  }
}

const KIND_LABEL = { begrepp: 'Begrepp', uppgift: 'Uppgift', formel: 'Formel', ord: 'Ord', person: 'Person', plats: 'Plats', händelse: 'Händelse', figur: 'Figur' };

function renderHud(a) {
  const items = $('#items');
  const pad = 0.004;
  items.replaceChildren(...a.items.map((it, i) => {
    const d = el('div', `item k-${it.kind}`);
    const b = it.box;
    d.style.left = `${(b.x - pad) * 100}%`;
    d.style.top = `${(b.y - pad) * 100}%`;
    d.style.width = `${(b.w + pad * 2) * 100}%`;
    d.style.height = `${(b.h + pad * 2) * 100}%`;
    d.style.setProperty('--d', `${120 + i * 70}ms`);
    if (b.y < 0.06) d.classList.add('below');
    d.dataset.kind = it.kind;
    d.append(el('span', 'tag', it.label.length > 42 ? it.label.slice(0, 40) + '…' : it.label), el('span', 'hint', it.hint));
    d.onclick = () => { hideCallout(); hideSpot(); openExplain(it, { fresh: true }); };
    d.addEventListener('pointerenter', () => { if (!pan) { showCallout(d, it); showSpot(d); } });
    d.addEventListener('pointerleave', () => { hideCallout(); hideSpotSoon(); });
    return d;
  }));

  // Läsrad: antal per sort, klick döljer/visar den sorten.
  const counts = {};
  for (const it of a.items) counts[it.kind] = (counts[it.kind] || 0) + 1;
  const readout = $('#readout');
  readout.replaceChildren(...Object.entries(counts).map(([k, n]) => {
    const c = el('span', `chip k-${k}`);
    c.innerHTML = `<i></i>${n} ${KIND_LABEL[k] || k}`;
    c.onclick = () => {
      c.classList.toggle('off');
      document.querySelectorAll(`.item[data-kind="${k}"]`).forEach((x) => x.classList.toggle('hidden-kind', c.classList.contains('off')));
    };
    return c;
  }));
  if (!a.items.length) readout.replaceChildren(Object.assign(el('span', 'chip status'), { textContent: 'Hittade inget att förklara' }));
}

// ---------- förklaringen ----------

let trail = [];
let explainSeq = 0;
const audio = new Audio();
// Uppläsning per stycke: spoken[i] är talmanuset för stycke i, urls[i] dess ljud
// när det väl skapats. Inget skapas förrän man klickar på stycket Lyssna-knapp.
let spoken = [];
let urls = [];
let playingIndex = -1;

function fmt(text) {
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return esc(text).split(/\n{2,}/).map((p) => `<p>${p.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>')}</p>`).join('');
}

function setKind(tagEl, kind) {
  tagEl.className = `kind-tag k-${kind}`;
  tagEl.textContent = KIND_LABEL[kind] || kind;
}

function renderTrail() {
  const t = $('#exTrail');
  const parts = [];
  trail.forEach((it, i) => {
    if (i) parts.push(el('span', null, '›'));
    const b = el('button', null, it.label.length > 30 ? it.label.slice(0, 28) + '…' : it.label);
    b.onclick = () => { trail = trail.slice(0, i + 1); showExplain(it); };
    parts.push(b);
  });
  t.replaceChildren(...(trail.length > 1 ? parts : []));
}

function openExplain(item, { fresh }) {
  if (fresh) trail = [item]; else trail.push(item);
  showExplain(item);
}

async function showExplain(item, { forceWidget = false } = {}) {
  const seq = ++explainSeq;
  stopSpeech();
  spoken = [];
  urls = [];
  $('#stage').classList.add('focused');
  $('#explain').classList.remove('hidden');
  renderTrail();
  setKind($('#exKind'), item.kind);
  $('#exTitle').textContent = item.label.length > 90 ? item.label.slice(0, 88) + '…' : item.label;
  $('#exOne').textContent = '';

  const text = $('#exText');
  const started = performance.now();
  const thinking = el('div', 'thinking');
  text.replaceChildren(thinking, ...Array.from({ length: 7 }, (_, i) => { const s = el('div', 'skeleton'); s.style.width = `${60 + ((i * 37) % 40)}%`; return s; }));
  const tick = () => { thinking.textContent = `Claude Code förklarar · ${((performance.now() - started) / 1000).toFixed(0)} s`; };
  tick();
  const t1 = setInterval(tick, 500);

  const payload = { item, profile: profilePayload(), models: settings.models };

  // Text (strömmas fram) och tal
  const writer = new Typewriter((partial) => {
    if (seq !== explainSeq) return;
    if (partial.title || partial.oneLiner || partial.sections?.length) clearInterval(t1);
    renderPartial(partial);
    renderExtras(partial, item);
  });
  streamExplain(`/api/cards/${current.id}/explain`, payload, (chunk) => writer.push(chunk)).then(async (ex) => {
    if (seq !== explainSeq) return;
    await writer.finish(ex);
    if (seq !== explainSeq) return;
    renderPartial(ex, { final: true });
    renderExtras(ex, item, { final: true });
    // Äldre sparade svar har ett enda talmanus; då läses styckets egen text upp.
    spoken = ex.sections.map((sec, i) => (Array.isArray(ex.speech) && ex.speech[i]) || sec.body.replace(/\*\*/g, ''));
    document.querySelectorAll('#exText .say').forEach((b, i) => b.classList.toggle('ready', !!spoken[i]));
  }).catch((e) => {
    writer.stop();
    if (seq !== explainSeq) return;
    text.replaceChildren(el('p', 'muted', 'Förklaringen gick inte att ta fram: ' + e.message), retryButton(item));
  }).finally(() => clearInterval(t1));

  // Interaktiv illustration
  const frame = $('#widgetFrame');
  const wait = $('#widgetWait');
  const waitText = $('#widgetWaitText');
  frame.querySelector('iframe')?.remove();
  wait.classList.remove('hidden', 'error');
  wait.querySelector('.orbit').classList.remove('hidden');
  $('#widgetCaption').replaceChildren();
  const t2 = setInterval(() => { waitText.textContent = `Bygger en interaktiv illustration · ${((performance.now() - started) / 1000).toFixed(0)} s`; }, 500);
  waitText.textContent = 'Bygger en interaktiv illustration';
  const showWidget = (w) => {
    frame.querySelector('iframe')?.remove();
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts');
    f.srcdoc = w.html;
    wait.classList.add('hidden');
    frame.append(f);
    widget = { frame: f, seq, item, payload, repaired: !!w.repaired };
    const redo = el('button', 'btn ghost small', 'Rita om');
    redo.onclick = () => showExplain(item, { forceWidget: true });
    $('#widgetCaption').replaceChildren(el('span', null, w.caption), redo);
  };
  const failWidget = (e) => {
    wait.classList.remove('hidden');
    wait.classList.add('error');
    wait.querySelector('.orbit').classList.add('hidden');
    waitText.textContent = 'Illustrationen gick inte att bygga: ' + (e.message === 'Failed to fetch' ? 'kontakten med servern bröts.' : e.message);
    $('#widgetCaption').replaceChildren(el('span'), retryButton(item));
  };
  repairWidget = async (error) => {
    wait.classList.remove('hidden', 'error');
    wait.querySelector('.orbit').classList.remove('hidden');
    waitText.textContent = 'Illustrationen kraschade – Claude rättar den';
    try {
      const w = await api(`/api/cards/${current.id}/widget`, { ...payload, repairError: error });
      if (seq === explainSeq) showWidget(w);
    } catch (e) {
      if (seq === explainSeq) failWidget(e);
    }
  };
  api(`/api/cards/${current.id}/widget`, { ...payload, force: forceWidget }).then((w) => {
    if (seq === explainSeq) showWidget(w);
  }).catch((e) => {
    if (seq === explainSeq) failWidget(e);
  }).finally(() => clearInterval(t2));
}

// Illustrationen rapporterar fel från sin sandlåda. Ett försök till självläkning per illustration.
let widget = null;
let repairWidget = null;
window.addEventListener('message', (e) => {
  if (!widget || e.source !== widget.frame.contentWindow || !e.data?.tkError) return;
  if (widget.seq !== explainSeq || widget.repaired) return;
  widget.repaired = true;
  repairWidget(e.data.tkError);
});

// ---------- strömning ----------

// Läser NDJSON från servern: {d} är nästa bit JSON, {done} hela svaret, {error} ett fel.
async function streamExplain(url, body, onChunk) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines) {
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.error) throw new Error(msg.error);
      if (msg.done) return msg.done;
      if (msg.d) onChunk(msg.d);
    }
  }
  throw new Error('Svaret tog slut i förtid.');
}

// Skriver fram texten i jämn takt, ord för ord, oavsett hur ryckigt bitarna kommer.
// Takten följer efter: ju mer som väntar, desto fortare skrivs det.
class Typewriter {
  constructor(render) {
    this.render = render;
    this.received = '';
    this.shown = 0;
    this.raf = 0;
    this.onCaughtUp = null;
  }
  push(chunk) {
    this.received += chunk;
    if (!this.raf) this.raf = requestAnimationFrame(() => this.tick());
  }
  tick() {
    this.raf = 0;
    const r = this.received;
    if (this.shown < r.length) {
      const backlog = r.length - this.shown;
      let to = this.shown + Math.max(2, Math.ceil(backlog / 24));
      const space = r.indexOf(' ', to);
      if (space !== -1 && space - to < 16) to = space + 1; // hela ord
      this.shown = Math.min(r.length, to);
      const v = parsePartialJson(r.slice(0, this.shown));
      if (v) this.render(v);
    }
    if (this.shown < r.length) this.raf = requestAnimationFrame(() => this.tick());
    else if (this.onCaughtUp) { this.onCaughtUp(); this.onCaughtUp = null; }
  }
  // Väntar tills allt som kommit är framskrivet. Ett sparat svar kommer utan bitar
  // och skrivs då fram ur det färdiga svaret.
  finish(full) {
    if (!this.received) {
      this.received = JSON.stringify({ title: full.title, oneLiner: full.oneLiner, sections: full.sections });
      this.shown = 0;
    }
    return new Promise((resolve) => {
      this.onCaughtUp = resolve;
      if (!this.raf) this.tick();
    });
  }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
}

// Ett ofullständigt **fet** visas inte som stjärnor medan det skrivs.
const openBold = (t) => ((t.match(/\*\*/g) || []).length % 2 ? t.slice(0, t.lastIndexOf('**')) : t);

function renderPartial(ex, { final = false } = {}) {
  const text = $('#exText');
  let sections = text.querySelector('.sections');
  if (!sections && (ex.title || ex.sections)) {
    sections = el('div', 'sections');
    text.replaceChildren(sections);
  }
  document.querySelectorAll('.writing').forEach((n) => n.classList.remove('writing'));
  let last = null;
  if (ex.title) { $('#exTitle').textContent = ex.title; last = $('#exTitle'); }
  if (ex.oneLiner) { $('#exOne').textContent = ex.oneLiner; last = $('#exOne'); }
  (ex.sections || []).forEach((s, i) => {
    let sec = sections.children[i];
    if (!sec) {
      sec = el('div', 'section');
      const head = el('div', 'sec-head');
      const say = el('button', 'say');
      say.title = 'Lyssna på det här stycket';
      say.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" class="play-icon"><path d="M8 5v14l11-7z"/></svg><svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" class="stop-icon"><rect x="6" y="6" width="12" height="12" rx="1"/></svg><span>Lyssna</span>';
      say.onclick = () => toggleSection(i);
      head.append(el('h4'), say);
      sec.append(head, el('div', 'body'));
      sections.append(sec);
    }
    const h4 = sec.querySelector('h4');
    const body = sec.querySelector('.body');
    if (s.heading != null && h4.textContent !== s.heading) { h4.textContent = s.heading; last = h4; }
    if (s.body) {
      const html = fmt(final ? s.body : openBold(s.body));
      if (body.innerHTML !== html) body.innerHTML = html;
      last = body;
    }
  });
  if (last && !final) last.classList.add('writing');
}

// Ett fält i ett ofullständigt svar är klart när ett senare fält har börjat.
const complete = (ex, key) => { const k = Object.keys(ex); const i = k.indexOf(key); return i >= 0 && i < k.length - 1; };

// Nyckelpunkter, kontrollfråga och följdfrågor byggs upp löpande, i den ordning de kommer.
function renderExtras(ex, item, { final = false } = {}) {
  const text = $('#exText');
  if (!text.querySelector('.sections')) return;
  let box = text.querySelector('.extras');
  if (!box) { box = el('div', 'extras'); text.append(box); }

  if (ex.keyPoints?.length) {
    let ul = box.querySelector('.keypoints');
    if (!ul) {
      const sec = el('div', 'section kp');
      sec.append(el('h4', null, 'Det viktigaste'), (ul = el('ul', 'keypoints')));
      box.prepend(sec);
    }
    ex.keyPoints.forEach((k, i) => {
      const li = ul.children[i] || ul.appendChild(el('li'));
      if (li.textContent !== k) li.textContent = k;
    });
  }

  if (ex.check?.question) {
    let check = box.querySelector('.check');
    if (!check) {
      check = el('div', 'check section');
      const reveal = el('button', 'btn ghost small', 'Visa svaret');
      reveal.onclick = () => { check.classList.toggle('open'); reveal.textContent = check.classList.contains('open') ? 'Dölj svaret' : 'Visa svaret'; };
      check.append(el('div', 'q'), el('div', 'a'), reveal);
      box.insertBefore(check, box.querySelector('.fu') || null);
    }
    check.querySelector('.q').textContent = ex.check.question;
    check.querySelector('.a').textContent = ex.check.answer || '';
  }

  // Följdfrågorna blir klickbara först när de är hela.
  if (ex.followups?.length && (final || complete(ex, 'followups')) && !box.querySelector('.fu')) {
    const sec = el('div', 'section fu');
    sec.append(el('h4', null, 'Utforska vidare'));
    const f = el('div', 'followups');
    f.append(...ex.followups.map((label) => {
      const b = el('button', null, label);
      b.onclick = () => openExplain({ label, kind: 'begrepp', context: '', from: item.label }, { fresh: false });
      return b;
    }));
    sec.append(f);
    box.append(sec);
  }
}

function retryButton(item) {
  const b = el('button', 'btn ghost small', 'Försök igen');
  b.onclick = () => showExplain(item);
  return b;
}

function closeExplain() {
  explainSeq++;
  stopSpeech();
  $('#stage').classList.remove('focused');
  $('#explain').classList.add('hidden');
  $('#widgetFrame').querySelector('iframe')?.remove();
}

// ---------- tal (ElevenLabs via servern) ----------

let voices = null;
async function ensureVoice() {
  if (settings.voice.voiceId) return settings.voice.voiceId;
  voices ||= await api('/api/voices');
  // Hellre en designad svensk röst än en klonad röst av en verklig person.
  const designed = (x) => x.category === 'generated' || x.category === 'premade';
  const v = voices.find((x) => x.language === 'sv' && designed(x)) || voices.find(designed) || voices[0];
  if (!v) throw new Error('Inga röster i ElevenLabs-kontot.');
  settings.voice.voiceId = v.id;
  saveSettings();
  return v.id;
}

const sayButtons = () => document.querySelectorAll('#exText .say');

async function toggleSection(i) {
  if (playingIndex === i) return stopSpeech();
  stopSpeech();
  if (!spoken[i] || !current) return;
  const btn = sayButtons()[i];
  const seq = explainSeq;
  playingIndex = i;
  btn.classList.add('loading');
  try {
    if (!urls[i]) {
      const voiceId = await ensureVoice();
      const r = await api(`/api/cards/${current.id}/speech`, { text: spoken[i], voiceId, speed: settings.voice.speed });
      if (seq !== explainSeq || playingIndex !== i) return;
      urls[i] = r.url;
    }
    audio.src = urls[i];
    await audio.play();
    btn.classList.add('playing');
    btn.closest('.section').classList.add('reading');
  } catch (e) {
    if (e.name !== 'AbortError' && seq === explainSeq) toast('Uppläsningen gick inte: ' + e.message);
    if (playingIndex === i) playingIndex = -1;
  } finally {
    btn.classList.remove('loading');
  }
}

function stopSpeech() {
  audio.pause();
  playingIndex = -1;
  sayButtons().forEach((b) => b.classList.remove('playing', 'loading'));
  document.querySelectorAll('.section.reading').forEach((x) => x.classList.remove('reading'));
}
audio.addEventListener('ended', stopSpeech);
audio.addEventListener('error', () => { if (playingIndex >= 0) urls[playingIndex] = null; stopSpeech(); });

$('#closeExplain').onclick = closeExplain;

// ---------- importera ----------

let capture = null;

async function openImport() {
  $('#importModal').showModal();
  if (capture) return;
  try {
    capture = await api('/api/capture', {});
    $('#qr').innerHTML = capture.qr;
    $('#qrUrl').textContent = capture.url;
    const es = new EventSource(`/api/capture/${capture.token}/events`);
    es.addEventListener('card', async (ev) => {
      const { id } = JSON.parse(ev.data);
      $('#importModal').close();
      await loadRail();
      openCard(id);
    });
  } catch (e) {
    capture = null;
    toast('Kunde inte skapa QR-koden: ' + e.message);
  }
}

async function uploadFile(file) {
  if (!file || !file.type.startsWith('image/')) return toast('Det där var ingen bild.');
  try {
    const img = await prepareImage(file);
    const card = await api('/api/cards', img);
    $('#importModal').close();
    await loadRail();
    openCard(card.id);
  } catch (e) {
    toast('Bilden gick inte att läsa in: ' + e.message);
  }
}

$('#importBtn').onclick = openImport;
$('#emptyImport').onclick = openImport;
$('#fileInput').onchange = (e) => uploadFile(e.target.files[0]);

let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; document.body.classList.add('dragging'); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging');
  const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
  if (f) uploadFile(f);
});
window.addEventListener('paste', (e) => {
  const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
  if (f) uploadFile(f);
});

// ---------- inställningsdialogen ----------

function renderPill() {
  $('#profilePill').innerHTML = '';
  $('#profilePill').append('För ', el('b', null, activeProfile().name || 'namnlös'));
}

function renderProfiles() {
  const list = $('#profileList');
  list.replaceChildren(...settings.profiles.map((p) => {
    const b = el('button', 'profile-item' + (p.id === settings.activeId ? ' active' : ''), p.name || 'namnlös');
    b.onclick = () => { settings.activeId = p.id; saveSettings(); renderProfiles(); renderPill(); };
    return b;
  }));
  const p = activeProfile();
  $('#pName').value = p.name;
  $('#pWho').value = p.who;
  $('#pHow').value = p.how;
  $('#pLang').value = p.language;
  document.querySelectorAll('#pLength button').forEach((b) => b.classList.toggle('on', b.dataset.v === p.length));
  $('#deleteProfile').disabled = settings.profiles.length < 2;
}

const bindProfile = (sel, key) => {
  $(sel).addEventListener('input', (e) => {
    activeProfile()[key] = e.target.value;
    saveSettings();
    if (key === 'name') { renderPill(); document.querySelector('.profile-item.active').textContent = e.target.value || 'namnlös'; }
  });
};
bindProfile('#pName', 'name');
bindProfile('#pWho', 'who');
bindProfile('#pHow', 'how');
bindProfile('#pLang', 'language');
document.querySelectorAll('#pLength button').forEach((b) => {
  b.onclick = () => { activeProfile().length = b.dataset.v; saveSettings(); renderProfiles(); };
});
$('#addProfile').onclick = () => {
  const p = { id: uid(), name: 'Ny profil', who: '', how: '', language: 'svenska', length: 'medel' };
  settings.profiles.push(p);
  settings.activeId = p.id;
  saveSettings(); renderProfiles(); renderPill();
  $('#pName').select();
};
$('#deleteProfile').onclick = () => {
  if (settings.profiles.length < 2) return;
  settings.profiles = settings.profiles.filter((p) => p.id !== settings.activeId);
  settings.activeId = settings.profiles[0].id;
  saveSettings(); renderProfiles(); renderPill();
};

async function renderVoiceSettings() {
  $('#sRate').value = settings.voice.speed;
  $('#sRateVal').textContent = Number(settings.voice.speed).toFixed(2) + '×';
  const sel = $('#sVoice');
  try {
    voices ||= await api('/api/voices');
    sel.replaceChildren(...voices.map((v) => {
      const o = el('option', null, v.name + (v.language ? ` · ${v.language}` : ''));
      o.value = v.id;
      return o;
    }));
    if (!settings.voice.voiceId) await ensureVoice();
    sel.value = settings.voice.voiceId;
  } catch (e) {
    sel.replaceChildren(el('option', null, e.message));
  }
}
$('#sRate').oninput = (e) => { settings.voice.speed = Number(e.target.value); $('#sRateVal').textContent = settings.voice.speed.toFixed(2) + '×'; saveSettings(); };
$('#sVoice').onchange = (e) => { settings.voice.voiceId = e.target.value; saveSettings(); };

for (const [sel, key] of [['#mAnalysis', 'analysis'], ['#mExplain', 'explain'], ['#mWidget', 'widget']]) {
  $(sel).onchange = (e) => { settings.models[key] = e.target.value; saveSettings(); };
}

let settingsSnapshot = '';
function openSettings() {
  renderProfiles();
  renderVoiceSettings();
  $('#mAnalysis').value = settings.models.analysis;
  $('#mExplain').value = settings.models.explain;
  $('#mWidget').value = settings.models.widget;
  settingsSnapshot = JSON.stringify([profilePayload(), settings.models.analysis]);
  $('#settingsModal').showModal();
}
$('#settingsModal').addEventListener('close', () => {
  // Ny mottagare kan betyda andra saker värda att förklara: hitta begreppen igen.
  if (current && JSON.stringify([profilePayload(), settings.models.analysis]) !== settingsSnapshot) {
    closeExplain();
    analyze();
  }
});
$('#settingsBtn').onclick = openSettings;
$('#profilePill').onclick = openSettings;

document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !document.querySelector('dialog[open]') && !$('#explain').classList.contains('hidden')) closeExplain();
  if (canZoom() && !e.metaKey && !e.ctrlKey && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) {
    if (e.key === '+' || e.key === '=') zoomStep(1.5);
    else if (e.key === '-') zoomStep(1 / 1.5);
    else if (e.key === '0') resetZoom();
  }
});

// ---------- start ----------

renderPill();
loadRail();
