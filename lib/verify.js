// "Nothing invented" is enforced here, in code, not by asking the AI nicely.
const PUNCT = { "’": "'", "‘": "'", "“": '"', "”": '"', "–": "-", "—": "-" };

function normalise(s) {
  let out = ""; const map = [];
  for (let i = 0; i < s.length; i++) {
    let c = PUNCT[s[i]] ?? s[i];
    if (/\s/.test(c)) { if (out === "" || out.endsWith(" ")) continue; c = " "; }
    const low = c.toLowerCase();
    out += low.length === 1 ? low : c;
    map.push(i);
  }
  return { out, map };
}

/** Position of a quote in the story, ignoring case, spacing and curly quotes. Null if it isn't there. */
export function locate(story, quote) {
  const q = normalise(quote ?? "").out.trim().replace(/^["']+|["']+$/g, "");
  if (q.length < 3) return null;
  const s = normalise(story);
  const at = s.out.indexOf(q);
  return at < 0 ? null : { start: s.map[at], end: s.map[at + q.length - 1] + 1 };
}

const WORDS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
export function numbersIn(s) {
  const t = (s ?? "").toLowerCase()
    .replace(/[०-९]/g, (c) => c.charCodeAt(0) - 0x966).replace(/[౦-౯]/g, (c) => c.charCodeAt(0) - 0xc66)
    .replace(/[a-z]+/g, (w) => (WORDS.includes(w) ? WORDS.indexOf(w) : w));
  return new Set((t.match(/\d+(\.\d+)?/g) ?? []).map(Number));
}

/** The phrase list fills gaps the AI leaves. It never overrides an AI line about the same thing. */
export function fillGaps(items, extra) {
  const codes = new Set(items.map((i) => i.code).filter(Boolean));
  const add = extra.filter((e) => (e.code ? !codes.has(e.code) : !items.some((i) => (i.section === e.section || !i.code) && i.start < e.end && e.start < i.end)));
  return [...items, ...add].map((k, i) => ({ ...k, id: i + 1 }));
}

/** Keeps only items whose quote is really in her story and whose numbers come from that quote. */
export function verifyItems(story, items) {
  const kept = [], dropped = [], seen = new Set();
  for (const it of items) {
    const pos = locate(story, it.quote);
    if (!pos) { dropped.push({ clinical: it.clinical, reason: "quote is not in her words" }); continue; }
    const source = numbersIn(`${it.quote} ${it.quote_en ?? ""}`);
    if ([...numbersIn(it.clinical)].some((n) => !source.has(n))) { dropped.push({ clinical: it.clinical, reason: "number is not in her words" }); continue; }
    const key = `${it.section}|${it.code ?? it.clinical}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push({ ...it, quote: story.slice(pos.start, pos.end), ...pos });
  }
  return { kept: kept.map((k, i) => ({ id: i + 1, ...k })), dropped };
}
