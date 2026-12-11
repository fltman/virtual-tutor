// Mobilen: ta ett kort, förminska det och skicka till datorn.
// <input capture> fungerar även över vanlig http, till skillnad från getUserMedia.
const token = location.pathname.split('/').pop();
const status = document.getElementById('status');
const preview = document.getElementById('preview');

function say(text, cls = '') { status.textContent = text; status.className = 'status ' + cls; }

async function prepare(file, maxEdge = 1568) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  return { image: c.toDataURL('image/jpeg', 0.88), width: w, height: h };
}

async function send(file) {
  if (!file) return;
  try {
    say('Skickar …');
    const img = await prepare(file);
    preview.style.backgroundImage = `url(${img.image})`;
    preview.style.aspectRatio = `${img.width} / ${img.height}`;
    preview.classList.add('sending');
    const r = await fetch(`/api/upload/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(img) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    say('Skickat till datorn ✓ Ta ett till om du vill.', 'ok');
  } catch (e) {
    say('Gick inte att skicka: ' + e.message, 'err');
  } finally {
    preview.classList.remove('sending');
  }
}

for (const id of ['cam', 'pick']) {
  document.getElementById(id).addEventListener('change', (e) => { send(e.target.files[0]); e.target.value = ''; });
}
