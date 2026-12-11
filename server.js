// Virtual Tutor – webbskal på Claude Code.
//
// Skrivbordet (localhost) visar kortet, HUD-lagret och förklaringarna.
// Mobilen (samma nätverk) öppnar /m/<token> via QR-koden och skickar ett foto.
// Allt som kör Claude Code går bara att nå från localhost; mobilen når bara
// sin uppladdningssida och bara med en giltig token.

import express from 'express';
import QRCode from 'qrcode';
import { randomBytes, createHash } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, createWriteStream, renameSync, rmSync } from 'node:fs';
import { Readable } from 'node:stream';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runClaude } from './lib/claude.js';
import { composeWidget, KIT_VERSION } from './lib/widget.js';
import {
  analysisSchema, analysisPrompt,
  explanationSchema, explanationPrompt,
  widgetSchema, widgetPrompt, widgetRepairPrompt,
} from './lib/prompts.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8480);
const DATA = process.env.TUTOR_DATA || join(ROOT, 'data');
const CARDS = join(DATA, 'cards');
const WORK = join(DATA, 'work'); // tom arbetskatalog för Claude Code-sessionerna
mkdirSync(CARDS, { recursive: true });
mkdirSync(WORK, { recursive: true });

const app = express();
app.use(express.json({ limit: '25mb' }));

// ---------- hjälpare ----------

const isLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
const localOnly = (req, res, next) => (isLocal(req) ? next() : res.status(403).json({ error: 'Bara från den här datorn.' }));

function lanAddress() {
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254')) return a.address;
  }
  return 'localhost';
}

const newId = () => new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + '-' + randomBytes(3).toString('hex');
const validId = (id) => /^[0-9]{14}-[0-9a-f]{6}$/.test(id);
const hash = (v) => createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 16);

function parseDataUrl(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dataUrl || '');
  if (!m) throw new Error('Förväntade en bild som data-URL (jpeg, png eller webp).');
  return { mediaType: m[1], data: m[2] };
}

const cardDir = (id) => join(CARDS, id);
const readCard = (id) => JSON.parse(readFileSync(join(cardDir(id), 'card.json'), 'utf8'));
const writeCard = (card) => writeFileSync(join(cardDir(card.id), 'card.json'), JSON.stringify(card, null, 2));
function cardImage(card) {
  return { mediaType: card.mediaType, data: readFileSync(join(cardDir(card.id), card.file)).toString('base64') };
}

function saveCard({ dataUrl, width, height, source }) {
  const img = parseDataUrl(dataUrl);
  const id = newId();
  const ext = img.mediaType.split('/')[1].replace('jpeg', 'jpg');
  mkdirSync(cardDir(id), { recursive: true });
  writeFileSync(join(cardDir(id), `image.${ext}`), Buffer.from(img.data, 'base64'));
  const card = { id, file: `image.${ext}`, mediaType: img.mediaType, width, height, source, created: new Date().toISOString(), analysis: null };
  writeCard(card);
  return card;
}

// Svar som redan räknats fram sparas per kort, så att samma klick är direkt nästa gång.
// En likadan begäran som redan pågår väntar på den i stället för att starta en till.
const inflight = new Map();
function cached(card, key, compute, force = false) {
  const file = join(cardDir(card.id), `cache-${key}.json`);
  if (!force && existsSync(file)) return Promise.resolve({ ...JSON.parse(readFileSync(file, 'utf8')), cached: true });
  const id = `${card.id}/${key}`;
  if (inflight.has(id)) return inflight.get(id);
  const p = compute()
    .then((value) => { writeFileSync(file, JSON.stringify(value)); return value; })
    .finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}

const profileOf = (body) => ({
  who: String(body.profile?.who || '').slice(0, 1500),
  how: String(body.profile?.how || '').slice(0, 1500),
  language: String(body.profile?.language || 'svenska').slice(0, 40),
  length: ['kort', 'medel', 'lång'].includes(body.profile?.length) ? body.profile.length : 'medel',
});
const MODELS = ['sonnet', 'opus', 'haiku'];
const modelOf = (v, fallback) => (MODELS.includes(v) ? v : fallback);

// ---------- mobil uppladdning ----------

// token -> { created, listeners:Set<res> }
const captures = new Map();
const TOKEN_TTL = 1000 * 60 * 60 * 12;

app.post('/api/capture', localOnly, async (req, res) => {
  const token = randomBytes(12).toString('hex');
  captures.set(token, { created: Date.now(), listeners: new Set() });
  const url = `http://${lanAddress()}:${PORT}/m/${token}`;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#e8eef7', light: '#00000000' } });
  res.json({ token, url, qr });
});

app.get('/api/capture/:token/events', localOnly, (req, res) => {
  const cap = captures.get(req.params.token);
  if (!cap) return res.status(404).end();
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.write(': ok\n\n');
  cap.listeners.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 20000);
  req.on('close', () => { clearInterval(ping); cap.listeners.delete(res); });
});

function captureFor(token) {
  const cap = captures.get(token);
  if (!cap || Date.now() - cap.created > TOKEN_TTL) return null;
  return cap;
}

app.get('/m/:token', (req, res) => {
  if (!captureFor(req.params.token)) return res.status(404).send('Länken har gått ut. Klicka på Importera på datorn igen.');
  res.sendFile(join(ROOT, 'public', 'mobile.html'));
});

app.post('/api/upload/:token', (req, res) => {
  const cap = captureFor(req.params.token);
  if (!cap) return res.status(404).json({ error: 'Länken har gått ut.' });
  try {
    const card = saveCard({ dataUrl: req.body.image, width: Number(req.body.width), height: Number(req.body.height), source: 'mobil' });
    for (const l of cap.listeners) l.write(`event: card\ndata: ${JSON.stringify({ id: card.id })}\n\n`);
    res.json({ ok: true, id: card.id });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ---------- kort ----------

app.post('/api/cards', localOnly, (req, res) => {
  try {
    const card = saveCard({ dataUrl: req.body.image, width: Number(req.body.width), height: Number(req.body.height), source: 'fil' });
    res.json(card);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get('/api/cards', localOnly, (req, res) => {
  const ids = readdirSync(CARDS).filter(validId).sort().reverse().slice(0, 60);
  const list = [];
  for (const id of ids) {
    try {
      const c = readCard(id);
      list.push({ id, title: c.analysis?.title || null, created: c.created, file: c.file });
    } catch { /* trasigt kort hoppas över */ }
  }
  res.json(list);
});

app.get('/api/cards/:id', localOnly, (req, res) => {
  if (!validId(req.params.id) || !existsSync(cardDir(req.params.id))) return res.status(404).end();
  res.json(readCard(req.params.id));
});

app.get('/cards/:id/:file', localOnly, (req, res) => {
  if (!validId(req.params.id) || !/^image\.(jpg|png|webp)$/.test(req.params.file)) return res.status(404).end();
  res.sendFile(join(cardDir(req.params.id), req.params.file));
});

// ---------- Claude Code ----------

function withCard(handler) {
  return async (req, res) => {
    const id = req.params.id;
    if (!validId(id) || !existsSync(cardDir(id))) return res.status(404).json({ error: 'Okänt kort.' });
    try {
      res.json(await handler(readCard(id), req.body || {}));
    } catch (e) {
      console.error(`[${req.path}]`, e.message);
      res.status(502).json({ error: e.message });
    }
  };
}

app.post('/api/cards/:id/analyze', localOnly, withCard(async (card, body) => {
  const profile = profileOf(body);
  const model = modelOf(body.models?.analysis, 'sonnet');
  const key = 'analysis-' + hash({ profile, model });
  if (card.analysis && card.analysisKey === key && !body.force) return { ...card.analysis, cached: true };
  const { system, prompt } = analysisPrompt({ width: card.width, height: card.height, profile });
  const r = await runClaude({ system, prompt, image: cardImage(card), schema: analysisSchema, model, effort: 'low', cwd: WORK });
  // Pixlar -> andelar av bilden, klämda inom bilden.
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const items = r.data.items.map((it, i) => ({
    id: i,
    label: it.label, kind: it.kind, hint: it.hint, context: it.context,
    box: {
      x: clamp(Math.min(it.x1, it.x2) / card.width),
      y: clamp(Math.min(it.y1, it.y2) / card.height),
      w: clamp(Math.abs(it.x2 - it.x1) / card.width),
      h: clamp(Math.abs(it.y2 - it.y1) / card.height),
    },
  }));
  card.analysis = { title: r.data.title, subject: r.data.subject, summary: r.data.summary, items, ms: r.ms };
  card.analysisKey = key;
  writeCard(card);
  console.log(`analys ${card.id}: ${items.length} saker på ${(r.ms / 1000).toFixed(1)} s`);
  return card.analysis;
}));

function itemOf(card, body) {
  const it = body.item || {};
  return {
    label: String(it.label || '').slice(0, 400),
    kind: String(it.kind || 'begrepp').slice(0, 30),
    context: String(it.context || '').slice(0, 1500),
    from: it.from ? String(it.from).slice(0, 200) : undefined,
  };
}

// Förklaringen strömmas som NDJSON: {d} är nästa bit av svarets JSON, {done} hela
// svaret, {error} ett fel. Ett sparat svar skickas direkt som {done}.
app.post('/api/cards/:id/explain', localOnly, async (req, res) => {
  const id = req.params.id;
  if (!validId(id) || !existsSync(cardDir(id))) return res.status(404).json({ error: 'Okänt kort.' });
  const card = readCard(id);
  if (!card.analysis) return res.status(409).json({ error: 'Kortet är inte analyserat än.' });
  const profile = profileOf(req.body);
  const item = itemOf(card, req.body);
  const model = modelOf(req.body.models?.explain, 'sonnet');
  const file = join(cardDir(id), `cache-explain-${hash({ item, profile, model })}.json`);
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
  const send = (o) => res.write(JSON.stringify(o) + '\n');
  if (existsSync(file)) { send({ done: JSON.parse(readFileSync(file, 'utf8')), cached: true }); return res.end(); }
  try {
    const { system, prompt } = explanationPrompt({ item, card: card.analysis, profile });
    const r = await runClaude({
      system, prompt, image: cardImage(card), schema: explanationSchema, model, effort: 'low', cwd: WORK,
      onDelta: (d) => send({ d }),
    });
    writeFileSync(file, JSON.stringify(r.data));
    console.log(`förklaring "${item.label}": ${(r.ms / 1000).toFixed(1)} s`);
    send({ done: r.data });
  } catch (e) {
    console.error('[förklaring]', e.message);
    send({ error: e.message });
  }
  res.end();
});

app.post('/api/cards/:id/widget', localOnly, withCard(async (card, body) => {
  if (!card.analysis) throw new Error('Kortet är inte analyserat än.');
  const profile = profileOf(body);
  const item = itemOf(card, body);
  const model = modelOf(body.models?.widget, 'sonnet');
  const key = 'widget-' + hash({ item, profile, model, kit: KIT_VERSION });

  // Självläkning: illustrationen kraschade i webbläsaren. Claude får felet och skriptet
  // och rättar det, och det rättade skriptet ersätter det sparade.
  if (body.repairError) {
    const file = join(cardDir(card.id), `cache-${key}.json`);
    if (!existsSync(file)) throw new Error('Det finns ingen illustration att rätta.');
    const old = JSON.parse(readFileSync(file, 'utf8'));
    const { system } = widgetPrompt({ item, card: card.analysis, profile });
    const { prompt } = widgetRepairPrompt({ script: old.script, error: String(body.repairError).slice(0, 500) });
    const r = await runClaude({ system, prompt, schema: widgetSchema, model, effort: 'low', cwd: WORK, timeoutMs: 300_000 });
    writeFileSync(file, JSON.stringify(r.data));
    console.log(`illustration "${item.label}" rättad (${String(body.repairError).slice(0, 80)}): ${(r.ms / 1000).toFixed(1)} s`);
    return { caption: r.data.caption, html: composeWidget(r.data.script), repaired: true };
  }

  const w = await cached(card, key, async () => {
    const { system, prompt } = widgetPrompt({ item, card: card.analysis, profile });
    const r = await runClaude({ system, prompt, schema: widgetSchema, model, effort: 'low', cwd: WORK, timeoutMs: 300_000 });
    console.log(`illustration "${item.label}": ${(r.ms / 1000).toFixed(1)} s, ${r.data.script.split('\n').length} rader`);
    return r.data;
  }, body.force);
  return { caption: w.caption, html: composeWidget(w.script), cached: w.cached };
}));

// ---------- tal (ElevenLabs, eleven_v4_turbo) ----------
//
// Varje uppläsning kostar krediter. Ljudet sparas därför i kortets mapp under
// en hash av text + röst + tempo, och samma förklaring debiteras bara en gång.
// Klienten får en URL direkt; första GET strömmar från ElevenLabs medan filen skrivs.

const XI = 'https://api.elevenlabs.io';
const TTS_MODEL = 'eleven_v4_turbo';
const xiKey = () => process.env.ELEVENLABS_API_KEY;
const pendingTts = new Map(); // `${cardId}/${hash}` -> { text, voiceId, speed }
let voiceCache = null;

app.get('/api/voices', localOnly, async (req, res) => {
  if (!xiKey()) return res.status(503).json({ error: 'ELEVENLABS_API_KEY saknas i serverns miljö.' });
  try {
    if (!voiceCache) {
      const r = await fetch(`${XI}/v2/voices?page_size=100`, { headers: { 'xi-api-key': xiKey() } });
      if (!r.ok) throw new Error(`ElevenLabs ${r.status}`);
      const j = await r.json();
      voiceCache = j.voices.map((v) => ({ id: v.voice_id, name: v.name, language: v.labels?.language || '', category: v.category }))
        .sort((a, b) => a.name.localeCompare(b.name, 'sv'));
    }
    res.json(voiceCache);
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

app.post('/api/cards/:id/speech', localOnly, (req, res) => {
  const id = req.params.id;
  if (!validId(id) || !existsSync(cardDir(id))) return res.status(404).json({ error: 'Okänt kort.' });
  if (!xiKey()) return res.status(503).json({ error: 'ELEVENLABS_API_KEY saknas i serverns miljö.' });
  const text = String(req.body.text || '').slice(0, 5000);
  const voiceId = String(req.body.voiceId || '');
  const speed = Math.min(1.2, Math.max(0.7, Number(req.body.speed) || 1));
  if (!text || !/^[A-Za-z0-9]{10,40}$/.test(voiceId)) return res.status(400).json({ error: 'Text och röst behövs.' });
  const h = hash({ text, voiceId, speed, model: TTS_MODEL });
  pendingTts.set(`${id}/${h}`, { text, voiceId, speed });
  res.json({ url: `/cards/${id}/tts/${h}.mp3` });
});

app.get('/cards/:id/tts/:file', localOnly, async (req, res) => {
  const { id, file } = req.params;
  const m = /^([0-9a-f]{16})\.mp3$/.exec(file);
  if (!validId(id) || !m) return res.status(404).end();
  const path = join(cardDir(id), `tts-${m[1]}.mp3`);
  if (existsSync(path)) return res.sendFile(path);
  const job = pendingTts.get(`${id}/${m[1]}`);
  if (!job) return res.status(404).end();
  pendingTts.delete(`${id}/${m[1]}`); // en debitering per text, även om webbläsaren frågar igen
  try {
    const r = await fetch(`${XI}/v1/text-to-speech/${job.voiceId}/stream?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': xiKey(), 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text: job.text, model_id: TTS_MODEL, voice_settings: { speed: job.speed } }),
    });
    if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 200)}`);
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' });
    const tmp = path + '.part';
    const out = createWriteStream(tmp);
    const stream = Readable.fromWeb(r.body);
    stream.on('data', (chunk) => { out.write(chunk); res.write(chunk); });
    stream.on('end', () => { out.end(() => renameSync(tmp, path)); res.end(); console.log(`tal: ${job.text.length} tecken`); });
    stream.on('error', (e) => { out.destroy(); rmSync(tmp, { force: true }); res.destroy(e); });
  } catch (e) {
    console.error('[tal]', e.message);
    pendingTts.set(`${id}/${m[1]}`, job); // gick inte att skapa: får försökas igen
    if (!res.headersSent) res.status(502).json({ error: e.message }); else res.end();
  }
});

// ---------- statiskt ----------

app.get('/', localOnly, (req, res) => res.sendFile(join(ROOT, 'public', 'index.html')));
app.get('/mobile.js', (req, res) => res.sendFile(join(ROOT, 'public', 'mobile.js')));
app.use(localOnly, express.static(join(ROOT, 'public'), { index: false }));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Virtual Tutor: http://localhost:${PORT}  (mobilen når http://${lanAddress()}:${PORT})`);
});
