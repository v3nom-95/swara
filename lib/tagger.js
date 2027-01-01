import { RESPONSES, SYMPTOMS } from "./symptoms.js";

const sentences = (text) => text.match(/[^.!?।\n]+[.!?।]*/g)?.map((s) => s.trim()).filter((s) => s.length > 2) ?? [];
const NEG = /\b(no|not|never|without|don'?t have|do not have|didn'?t have|haven'?t had|isn'?t|deny|denies)\s+(\w+\s+){0,2}$/i;

function matches(def, sentence) {
  for (const re of def.re) {
    const m = re.exec(sentence);
    if (m && !NEG.test(sentence.slice(0, m.index))) return true;
  }
  return false;
}

/** Offline extraction: fixed phrases in, standard clinical labels out. */
export function tagStory(story) {
  const items = [];
  const add = (section, code, clinical, quote) => items.push({ section, code, clinical, quote, quote_en: null });
  for (const s of sentences(story)) {
    for (const [code, def] of Object.entries(SYMPTOMS)) if (matches(def, s)) add(def.context ?? "symptom", code, def.label, s);
    const since = /\b(?:for|since|past|last|over)\s+(?:the\s+)?(?:past\s+|last\s+|about\s+|almost\s+|over\s+|more than\s+)?((?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|many|several)\s+(?:years?|months?|weeks?))\b/i.exec(s);
    if (since) add("timeline", null, `Duration reported: ${since[1].toLowerCase()}`, s);
    const age = /\bsince (?:i was|the age of|age)\s+(\d+|[a-z]+teen|ten|eleven|twelve|twenty)\b/i.exec(s);
    if (age) add("timeline", null, `Onset reported at age ${age[1].toLowerCase()}`, s);
    const docs = /\b(\d+|two|three|four|five|six|seven|eight|nine|ten|several|many)\s+(?:different\s+)?(?:doctors?|gyna?ecologists?|hospitals?|clinics?)\b/i.exec(s);
    if (docs) add("timeline", null, `Previous consultations reported: ${docs[1].toLowerCase()}`, s);
    const nat = /(\S+)\s*(साल|महीने|హफ్తే)\s*से/.exec(s) ?? /(\S+)\s*(సంవత్సరాలు|సంవత్సరాల|ఏళ్లు|ఏళ్ల|నెలలు|నెలల)\s*(గా|నుంచి|నుండి)/.exec(s);
    if (nat) add("timeline", null, "Duration reported (see quote)", s);
    const score = /\b(\d{1,2})\s*(?:\/|out of)\s*(?:10|ten)\b/i.exec(s);
    if (score && +score[1] <= 10) add("severity", null, `Self-rated severity: ${score[1]} out of 10`, `${s}`);
    else if (/unbearable|excruciat|worst pain|so bad|severe|agony|terrible/i.test(s) || /बहुत (तेज|ज़्यादा|ज्यादा)?\s*दर्द|असहनीय/.test(s) || /భరించలే|తీవ్ర|చాలా నొప్పి/.test(s)) add("severity", null, "Describes symptoms as severe", s);
  }
  // "out of ten" puts a 10 in the clinical line that her quote may spell differently; verify handles both forms.
  return items;
}

export function tagResponse(text) {
  const found = [];
  for (const s of sentences(text)) {
    for (const [code, def] of Object.entries(RESPONSES)) {
      // For "taken seriously", a negation matters: "she did not refer me".
      if (found.includes(code)) continue;
      if (code === "taken_seriously" && /\b(no|not|never|didn'?t|refus\w*|won'?t|wouldn'?t|without|don'?t)\b/i.test(s)) continue;
      if (def.re.some((re) => re.test(s))) found.push(code);
    }
  }
  return found;
}
