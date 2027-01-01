// Reading a recorded appointment. AI may only point at numbered sentences; it never supplies the words people said.
import { RESPONSES } from "./symptoms.js";
import { tagResponse } from "./tagger.js";
import { numbersIn } from "./verify.js";

export const TYPES = ["explanation", "test", "referral", "medicine", "follow_up", "advice"];

/** Split a transcript into sentences. Speech in some languages comes back without full stops, so long runs are cut too. */
export function splitSentences(text) {
  const out = [];
  for (const s of text.match(/[^.!?।\n]+[.!?।]*/g) ?? []) {
    let rest = s.trim();
    while (rest.length > 260) {
      const at = Math.max(rest.lastIndexOf(",", 220), rest.lastIndexOf(" ", 220));
      if (at < 40) break;
      out.push(rest.slice(0, at + 1).trim()); rest = rest.slice(at + 1).trim();
    }
    if (/[\p{L}\p{N}]/u.test(rest)) out.push(rest);
  }
  return out;
}

const supported = (line, source) => { const have = numbersIn(source); return [...numbersIn(line)].every((n) => have.has(n)); };

/** Keep only claims that point at a real sentence spoken by the doctor, with no numbers of their own. */
export function checkVisit(sentences, out, questions) {
  const speakers = sentences.map(() => "unknown");
  for (const s of out.speakers ?? []) if (sentences[s.n - 1]) speakers[s.n - 1] = s.who;
  const doctor = (n) => Number.isInteger(n) && speakers[n - 1] === "doctor";
  const seen = new Set();
  const once = (k) => !seen.has(k) && seen.add(k);
  let dropped = 0;
  const findings = (out.findings ?? []).filter((f) => {
    const ok = TYPES.includes(f.type) && doctor(f.n) && f.summary.trim() && supported(f.summary, sentences[f.n - 1]);
    if (!ok) dropped++;
    return ok && once(`${f.type}${f.n}`);
  }).map((f) => ({ type: f.type, summary: f.summary.trim(), n: f.n }));
  const responses = (out.responses ?? []).filter((r) => Object.hasOwn(RESPONSES, r.label) && doctor(r.n) && once(`r${r.label}`)).map((r) => ({ label: r.label, n: r.n }));
  // An answer counts only if it points at something the doctor said.
  const answers = questions.map((question, i) => { const a = (out.answers ?? []).find((x) => x.q === i + 1); const n = a?.answered && doctor(a.n) ? a.n : null; return { question, n }; });
  return { speakers, findings, responses, answers, dropped };
}

const OFFLINE = [["test", /ultrasound|\bscan\b|\bmri\b|blood test|\becg\b|\bekg\b|స్కాన్|जांच|जाँच/i], ["referral", /\brefer\b|referr|gyna?ecologist|cardiologist|specialist/i], ["medicine", /tablet|painkiller|prescri|ibuprofen|paracetamol|\bpills?\b|మాత్ర|गोली|दवा/i], ["follow_up", /come back|follow[- ]?up|see you (in|next)|next (week|month)|return (in|if)/i]];

/** Without AI we can't tell voices apart, so she marks who spoke. Phrases are still found in doctor or unmarked lines. */
export function readOffline(sentences, questions) {
  const findings = [], responses = [], found = new Set();
  sentences.forEach((s, i) => {
    if (/\?$/.test(s) || /^(doctor\b|i('m|'ve| have| am| miss| feel| can't)|my )/i.test(s)) return;
    for (const label of tagResponse(s)) if (!found.has(label)) { found.add(label); responses.push({ label, n: i + 1 }); }
    for (const [type, re] of OFFLINE) if (re.test(s) && !/\b(no|not|don'?t|didn'?t|won'?t)\b/i.test(s)) findings.push({ type, summary: s, n: i + 1 });
  });
  return { speakers: sentences.map(() => "unknown"), findings, responses, answers: questions.map((question) => ({ question, n: null, unknown: true })), dropped: 0 };
}

const STOP = new Set("the and for was did does what when where who how why are you she her his has have had with that this from about say said tell told doctor my me is it to in on of a an i do".split(" "));
const words = (s) => (s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => w.length > 2 && !STOP.has(w));
/** Plain word search over her record, used when AI is off or its answer can't be traced. */
export function searchRecord(question, lines) {
  const q = new Set(words(question));
  return lines.map((l, i) => ({ n: i + 1, hits: new Set(words(l.text).filter((w) => q.has(w))).size })).filter((x) => x.hits).sort((a, b) => b.hits - a.hits).slice(0, 3).map((x) => x.n);
}
export function checkAnswer(out, lines) {
  const cites = [...new Set(out.cites ?? [])].filter((n) => Number.isInteger(n) && lines[n - 1]).slice(0, 4);
  if (!out.found || !cites.length || !out.answer.trim()) return null;
  return supported(out.answer, cites.map((n) => `${lines[n - 1].label} ${lines[n - 1].text}`).join(" ")) ? { answer: out.answer.trim(), cites } : null;
}
