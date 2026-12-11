// Promptar och svarsscheman. Det mesta av "intelligensen" i appen bor här.

export const KINDS = ['begrepp', 'uppgift', 'formel', 'ord', 'person', 'plats', 'händelse', 'figur'];

const LENGTH = {
  kort: { sections: '2', words: 'cirka 120 ord' },
  medel: { sections: '3', words: 'cirka 250 ord' },
  lång: { sections: '4–5', words: 'cirka 450 ord' },
};

function audience(profile) {
  return [
    `Mottagare: ${profile.who || 'en nyfiken vuxen'}`,
    `Så ska du förklara: ${profile.how || 'tydligt, konkret och vänligt'}`,
    `Språk: ${profile.language || 'svenska'}`,
  ].join('\n');
}

// ---------- Analys av kortet ----------

export const analysisSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    title: { type: 'string', description: 'Kort rubrik för vad bilden visar, t.ex. "Biologi: fotosyntes".' },
    subject: { type: 'string' },
    summary: { type: 'string', description: '2–4 meningar om vad bilden innehåller och handlar om, inklusive viktig text ordagrant.' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          label: { type: 'string', description: 'Begreppet, ordet eller uppgiftens nummer + kort lydelse.' },
          kind: { type: 'string', enum: KINDS },
          hint: { type: 'string', description: 'En kort rad (max 8 ord) som väcker nyfikenhet.' },
          context: { type: 'string', description: 'Den omgivande texten ordagrant, så att förklaringen kan utgå från den.' },
          x1: { type: 'number' }, y1: { type: 'number' }, x2: { type: 'number' }, y2: { type: 'number' },
        },
        required: ['label', 'kind', 'hint', 'context', 'x1', 'y1', 'x2', 'y2'],
      },
    },
  },
  required: ['title', 'subject', 'summary', 'items'],
};

export function analysisPrompt({ width, height, profile }) {
  return {
    system: `Du är synsinnet i en studiehjälp. Du får ett foto av något användaren vill förstå: en sida i en lärobok, en whiteboard, ett arbetsblad, en skylt, en ritning, ett föremål. Du hittar det som går att förklara och markerar exakt var i bilden det finns.`,
    prompt: `Bilden är ${width}×${height} pixlar.

Hitta det i bilden som är värt att förklara för den här personen:
${audience(profile)}

Ta med:
- begrepp och fackord som bär innehållet (oftast fetstilta, kursiva eller definierade)
- uppgifter och frågor (markera hela uppgiften som en ruta)
- formler, ekvationer och reaktioner
- personer, platser, händelser och figurer/diagram om de finns
Hoppa över utfyllnadsord och sådant mottagaren uppenbart redan kan. Hellre 4–12 välvalda än allt.

Koordinater: ange x1,y1 (övre vänstra hörnet) och x2,y2 (nedre högra) i absoluta pixlar i bilden, tätt runt just den texten eller det objektet. Inte normaliserade värden.
Skriv label, hint och summary på ${profile.language || 'svenska'}, men låt citat ur bilden stå som de står.`,
  };
}

// ---------- Förklaring ----------

export const explanationSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    title: { type: 'string' },
    oneLiner: { type: 'string', description: 'Kärnan i en mening.' },
    sections: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: { heading: { type: 'string' }, body: { type: 'string', description: 'Löptext. **fetstil** och radbrytningar är tillåtna, annars ingen markdown.' } },
        required: ['heading', 'body'],
      },
    },
    keyPoints: { type: 'array', items: { type: 'string' } },
    check: {
      type: 'object',
      additionalProperties: false,
      properties: { question: { type: 'string' }, answer: { type: 'string' } },
      required: ['question', 'answer'],
    },
    followups: { type: 'array', items: { type: 'string' }, description: '3 närliggande saker att utforska härnäst, korta (max 5 ord).' },
    speech: {
      type: 'array',
      items: { type: 'string' },
      description: 'Ett talmanus per avsnitt, i samma ordning som sections, ungefär lika långt som avsnittet. Det ska låta som en människa som pratar, inte som uppläst text. Ingen markdown, inga listor, inga formler i symboler: säg dem i ord.',
    },
  },
  required: ['title', 'oneLiner', 'sections', 'keyPoints', 'check', 'followups', 'speech'],
};

export function explanationPrompt({ item, card, profile }) {
  const len = LENGTH[profile.length] || LENGTH.medel;
  return {
    system: `Du är en lysande lärare som förklarar en sak i taget för en bestämd person. Du anpassar ord, exempel, tempo och ton helt efter mottagaren. Du är korrekt i sak; förenklingar är tillåtna, felaktigheter inte.`,
    prompt: `Bilden är det användaren fotograferade. Sammanhang: ${card.summary}

Förklara: "${item.label}" (${item.kind})
Där det står i bilden: "${item.context || item.label}"
${item.from ? `Användaren kom hit från förklaringen av "${item.from}".` : ''}

${audience(profile)}

Omfång: ${len.sections} avsnitt, ${len.words} totalt. Varje avsnitt kan läsas upp för sig, så skriv ett talmanus per avsnitt.
Fyll i fälten i schemats ordning: title, oneLiner, sections, keyPoints, check, followups och sist speech. Det som syns ska komma först.
Utgå från hur det används i just den här bilden. Om det är en uppgift: förklara vad den frågar efter och vilka begrepp som behövs, och led fram mot lösningen på det sätt mottagarinställningen säger.
Kontrollfrågan ska gå att svara på efter förklaringen och visa om personen förstått kärnan.`,
  };
}

// ---------- Interaktiv illustration ----------
//
// Claude skriver bara ett kort skript mot ramverket tk (public/tk.js, beskrivet i
// lib/widget.js). Det håller svaret kort, och därmed snabbt.

import { TK_DOC } from './widget.js';

export const widgetSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    caption: { type: 'string', description: 'En mening om vad man ska göra, t.ex. "Dra i reglaget och se vad som händer med …". Max 20 ord.' },
    script: { type: 'string', description: 'JavaScript som använder tk. Ingen HTML, inga script-taggar.' },
  },
  required: ['caption', 'script'],
};

export function widgetPrompt({ item, card, profile }) {
  return {
    system: `Du bygger små interaktiva illustrationer som får en idé att klicka. Du skriver bara JavaScript mot ramverket tk nedan, kort och tydligt.

${TK_DOC}`,
    prompt: `Bygg en interaktiv illustration som visar "${item.label}" (${item.kind}) i sammanhanget: ${card.summary}
Där det står i bilden: "${item.context || item.label}"

${audience(profile)}

Krav:
- Verkligt interaktiv: minst en kontroll eller ett dragbart/klickbart objekt som ändrar något synligt och visar kärnan i idén. Inte bara en animation att titta på.
- Illustrationen visar, texten bredvid förklarar. Inga textstycken i ritytan: högst cirka 8 etiketter, högst 6 ord var. Textstorlek minst 17 (standard 18, rubriker 20–24); ritytan skalas ner något i ramen. Etiketter i c.text, sekundärt i c.muted. Använd färg för betydelse, inte för dekoration.
- Luft: håll allt innanför 30 px från kanterna, låt inget överlappa.
- Bildspråk: bygg kring en tydlig huvudbild i mitten, inte en rad rutor med text. Visa verkliga saker med icon() i stället för att rita dem med cirklar och streck, men bara ikoner som betyder något i bilden, aldrig som pynt. Det som rör sig eller förs över (ljus, energi, vatten, pengar, ström, signaler, människor, varor) visas med flow(), och kontrollerna ändrar flödets fart eller mängd. Flöden och linjer går mellan saker, aldrig genom text eller ikoner. Nivåer visas med meter(), grupper med panel(). En accentfärg för det viktigaste, dämpade färger för resten.
- Rita utgångsläget direkt och uppdatera det när användaren ändrar något.
- All text på ${profile.language || 'svenska'}, anpassad för mottagaren. Korrekt i sak.
- Bara tk och vanlig JavaScript: ingen DOM-hantering, inget nät. Sikta på 40–100 rader.`,
  };
}

export function widgetRepairPrompt({ script, error }) {
  return {
    prompt: `Skriptet nedan kraschade i webbläsaren med felet:
${error}

Rätta felet och svara med hela det rättade skriptet (och samma caption som passar). Ändra inget annat än det som behövs.

\`\`\`js
${script}
\`\`\``,
  };
}
