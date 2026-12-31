// Cinese, giapponese e coreano: lettere gemelle, a capo senza spazi, modifica dei PDF con lettere che il file non ha.
import test from "node:test";
import assert from "node:assert/strict";
import { gemelli, oneLine } from "../ui/testo.js";
import { apri } from "../ui/modifica-pdf.js";
import { apri as leggi, costruisci } from "./pdf.mjs";

test("i segni dei dizionari diventano lettere, uno per uno", () => {
  assert.equal(gemelli("四⼗⼈に⾏った⻑い⻘"), "四十人に行った長い青");
  for (let c = 0x2f00; c <= 0x2fd5; c++) { const g = gemelli(String.fromCharCode(c)); assert.ok(g.length === 1 && g >= "\u3400" && g <= "\u9fff", c.toString(16)); }
  assert.equal(oneLine("人们为什么会\n回到市场"), "人们为什么会回到市场");
});

const riga = "This paragraph is long enough to fill the whole width of the column on the page, word after word.";
const pdf = () => costruisci([s => { s(riga, 72, 100); s(riga, 72, 113); s(riga, 72, 126); s("Another paragraph, far below, that must stay where it is.", 72, 300); }]);
const LUNGO = { zh: "我们在三个广场采访了四十个人，两位研究人员分别阅读了全部回答。".repeat(3), ja: "三つの広場で四十人に聞き取りを行った。二人の研究者が回答を別々に読んだ。".repeat(2), ko: "세 곳의 광장에서 마흔 명을 면담했다. 두 연구자가 응답을 따로 읽었다. ".repeat(3).trim() };
for (const [l, t] of Object.entries(LUNGO)) test(`PDF: si scrive e si riscrive in ${l}`, async () => {
  let m = await apri(await pdf()); assert.ok(m.riscrivi(1, 0, t)); let b = await m.salva();
  m = await apri(b); const p = m.blocchi(1)[0]; assert.equal(p.testo, t); assert.ok(p.modificabile); assert.ok(p.righe.length > 1, "va a capo"); assert.ok(p.x2 < 560, "resta nel margine");
  for (const r of p.righe) assert.doesNotMatch(r.g[0].u, /[，。、]/); // la punteggiatura non apre una riga
  const nuovo = t.slice(0, 5) + { zh: "六十", ja: "六十", ko: "예순" }[l] + t.slice(5); assert.ok(m.riscrivi(1, 0, nuovo)); b = await m.salva();
  m = await apri(b); assert.equal(m.blocchi(1)[0].testo, nuovo); assert.match(m.blocchi(1)[1].testo, /^Another paragraph/);
  const d = await leggi(b), v = (await (await d.pdf.getPage(1)).getTextContent()).items.map(i => i.str).join(""); await d.chiudi(); assert.ok(v.includes("Another paragraph"));
});
test("PDF: una lettera cinese dentro una frase latina non cambia le altre", async () => {
  const m = await apri(await pdf()); m.riscrivi(1, 1, "Another paragraph 四十, far below, that must stay where it is."); const q = (await apri(await m.salva())).blocchi(1)[1];
  assert.equal(q.testo, "Another paragraph 四十, far below, that must stay where it is.");
});
