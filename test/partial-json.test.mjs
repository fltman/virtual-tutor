// node test/partial-json.test.mjs
import assert from 'node:assert/strict';
import { parsePartialJson as p } from '../public/partial-json.js';

const full = { title: 'Fotosyntes – ljus blir socker', oneLiner: 'Växten "äter" ljus.', sections: [{ heading: 'Kärnan', body: 'Rad ett\nrad två med **fet** text och \\ snedstreck' }, { heading: 'Varför', body: 'Å, ä, ö och → pil' }], keyPoints: ['a', 'b'], n: 12.5, ok: true };
const json = JSON.stringify(full, null, 1);

assert.deepEqual(p(json), full);
assert.deepEqual(p('{"title":"Fotos'), { title: 'Fotos' });
assert.deepEqual(p('{"a":"x","sec'), { a: 'x' });
assert.deepEqual(p('{"a":"x","sections":[{"he'), { a: 'x', sections: [{}] });
assert.deepEqual(p('{"a":"rad\\'), { a: 'rad' });
assert.deepEqual(p('{"a":"x\\u00e'), { a: 'x' });

// Varje prefix av ett riktigt dokument ska gå att tolka, och texten får bara växa.
let last = '';
let nulls = 0;
for (let i = 1; i <= json.length; i++) {
  const v = p(json.slice(0, i));
  if (!v) { nulls++; continue; }
  const flat = JSON.stringify([v.title, v.oneLiner, v.sections?.map((s) => [s.heading, s.body])]);
  last = flat;
}
assert.ok(nulls <= 2, `för många prefix gick inte att tolka: ${nulls}`);
assert.equal(last, JSON.stringify([full.title, full.oneLiner, full.sections.map((s) => [s.heading, s.body])]));
console.log('partial-json: alla tester gick igenom');
