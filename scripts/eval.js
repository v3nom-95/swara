// Scores symptom tagging on data/eval-phrases.json. `npm run eval` scores the phrase list;
// `npm run eval -- --ai` scores the AI in stories of 10 phrases each (needs GROQ_API_KEY).
import { readFileSync, existsSync } from "node:fs";
import { extractStory } from "../lib/ai.js";
import { tagStory } from "../lib/tagger.js";
import { locate } from "../lib/verify.js";
const set = JSON.parse(readFileSync(new URL("../data/eval-phrases.json", import.meta.url), "utf8"));
const ai = process.argv.includes("--ai");
if (ai) { if (existsSync(".env")) process.loadEnvFile(".env"); if (!process.env.GROQ_API_KEY) { console.error("Set GROQ_API_KEY in .env first."); process.exit(1); } }
const got = set.map(() => new Set());
if (ai) for (let i = 0; i < set.length; i += 10) {
  const part = set.slice(i, i + 10), story = part.map((p) => p.text + ".").join("\n");
  let at = 0; const spans = part.map((p) => { const s = at; at += p.text.length + 2; return [s, at]; });
  let out;
  for (let tries = 0; !out; tries++) {
    try { out = await extractStory(story); }
    catch (e) { if (tries === 4 || !/usage limit/.test(e.message)) throw e; await new Promise((r) => setTimeout(r, 20_000)); } // stay inside the per-minute limit
  }
  for (const it of out.items) {
    const pos = it.code && locate(story, it.quote);
    if (pos) got[i + spans.findIndex(([a, b]) => pos.start >= a && pos.start < b)].add(it.code);
  }
}
const phrases = set.map((p) => new Set(tagStory(p.text).map((t) => t.code).filter(Boolean)));
function score(name, found, list) {
  let tp = 0, fp = 0, fn = 0;
  set.forEach((p, i) => {
    const miss = p.codes.filter((c) => !found[i].has(c)), extra = [...found[i]].filter((c) => !p.codes.includes(c));
    tp += p.codes.length - miss.length; fn += miss.length; fp += extra.length;
    if (list && (miss.length || extra.length)) console.log(`- "${p.text}"${miss.length ? ` missed ${miss}` : ""}${extra.length ? ` extra ${extra}` : ""}`);
  });
  console.log(`${name}: found ${tp} of ${tp + fn} labelled symptoms (recall ${Math.round(100 * tp / (tp + fn))}%), precision ${Math.round(100 * tp / (tp + fp))}%, ${set.length} phrases`);
}
score("Phrase list", phrases, !ai);
if (ai) { score("AI alone", got); score("AI plus phrase list (what the app uses)", got.map((g, i) => new Set([...g, ...phrases[i]])), true); }
