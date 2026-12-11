// Tolkar början av ett JSON-dokument som fortfarande skrivs, t.ex.
//   {"title":"Fotos           -> { title: "Fotos" }
//   {"a":"x","sections":[{"he -> { a: "x", sections: [{}] }
// Den öppna strängen stängs och öppna listor/objekt stängs. Går det ändå inte att
// tolka (halv nyckel, halv escape, halvt tal) kortas texten ett tecken i taget.

function close(text) {
  const stack = [];
  let inStr = false;
  let esc = false;
  for (const ch of text) {
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === '{') stack.push('}');
    else if (ch === '[') stack.push(']');
    else if (ch === '}' || ch === ']') stack.pop();
  }
  let out = text;
  if (inStr) out += '"';
  out = out.replace(/[\s,:]+$/, '');
  return out + stack.reverse().join('');
}

export function parsePartialJson(text) {
  for (let cut = text.length; cut > 0 && text.length - cut < 64; cut--) {
    try { return JSON.parse(close(text.slice(0, cut))); } catch { /* korta och försök igen */ }
  }
  return null;
}
