// Everything Swara does with her words. The website's server and the phone app both run this same file.
import { AiError, aiReady, askRecord, classifyResponse, extractStory, readVisit, translate } from "./ai.js";
import { challenge } from "./challenge.js";
import { redFlags } from "./redflags.js";
import { RESPONSES, SYMPTOMS } from "./symptoms.js";
import { tagResponse, tagStory } from "./tagger.js";
import { fillGaps, verifyItems } from "./verify.js";
import { checkAnswer, checkVisit, readOffline, searchRecord, splitSentences } from "./visit.js";

const MAX_STORY = 6000, MAX_VISIT = 12000;
export class Bad extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const text = (v, name, max = MAX_STORY) => {
  if (typeof v !== "string" || v.trim().length < 3) throw new Bad(`Please add ${name}.`);
  if (v.length > max) throw new Bad(`Please keep ${name} under ${max} characters.`, 413);
  return v.trim();
};
const mine = (list, allowed) => [...new Set(Array.isArray(list) ? list : [])].filter((c) => typeof c === "string" && Object.hasOwn(allowed, c));

export const core = {
  status: () => ({ ai: aiReady(), symptoms: Object.fromEntries(Object.entries(SYMPTOMS).map(([k, v]) => [k, { label: v.label, topic: v.topic }])), responses: Object.fromEntries(Object.entries(RESPONSES).map(([k, v]) => [k, v.label])) }),

  async brief(b) {
    const story = text(b.story, "what you have been feeling");
    let mode = "phrases", note = null, language = null, raw = tagStory(story);
    if (aiReady()) {
      try { const out = await extractStory(story); raw = out.items.map((i) => (i.section === "symptom" && Object.hasOwn(SYMPTOMS, i.code ?? "") && SYMPTOMS[i.code].topic !== "context" ? { ...i, clinical: SYMPTOMS[i.code].label } : i)); language = out.language; mode = "ai"; }
      catch (e) { if (!(e instanceof AiError)) throw e; note = e.message; }
    }
    let { kept, dropped } = verifyItems(story, raw);
    if (mode === "ai") kept = fillGaps(kept.map((k) => ({ ...k, quote_en: k.quote_en?.trim() && k.quote_en.trim().toLowerCase() !== k.quote.toLowerCase() ? k.quote_en : null })), verifyItems(story, tagStory(story)).kept);
    return { mode, note, language, items: kept, dropped, flags: redFlags(story, kept) };
  },

  async challenge(b) {
    const said = b.said ? text(b.said, "what the doctor said", 2000) : "";
    const codes = mine(b.codes, SYMPTOMS);
    let found = mine(b.responses, RESPONSES), mode = "chosen", note = null;
    if (said) {
      mode = "phrases"; let auto = tagResponse(said);
      if (aiReady()) try { auto = await classifyResponse(said); mode = "ai"; } catch (e) { if (!(e instanceof AiError)) throw e; note = e.message; }
      found = [...new Set([...found, ...auto])];
    }
    if (!found.length && !said) throw new Bad("Please say what the doctor told you, or pick an option.");
    const story = typeof b.story === "string" ? b.story.slice(0, MAX_STORY) : "";
    return { mode, note, responses: found, ...challenge(codes, found), flags: redFlags(story, codes.map((code) => ({ code }))) };
  },

  async visit(b) {
    if (b.consent !== true) throw new Bad("Please confirm the doctor agreed to be recorded.");
    const transcript = text(b.transcript, "the conversation", MAX_VISIT);
    const questions = (Array.isArray(b.questions) ? b.questions : []).filter((q) => typeof q === "string").slice(0, 6).map((q) => q.slice(0, 200));
    const sentences = splitSentences(transcript);
    if (!sentences.length) throw new Bad("We couldn't find any words in that recording.");
    let out = null, mode = "phrases", note = null;
    if (aiReady()) try { out = checkVisit(sentences, await readVisit(sentences, questions), questions); mode = "ai"; } catch (e) { if (!(e instanceof AiError)) throw e; note = e.message; }
    out ??= readOffline(sentences, questions);
    return { mode, note, sentences, ...out };
  },

  async ask(b) {
    const question = text(b.question, "a question", 300);
    const lines = (Array.isArray(b.lines) ? b.lines : []).filter((l) => typeof l?.text === "string" && typeof l?.label === "string").map((l) => ({ label: l.label.slice(0, 80), text: l.text.slice(0, 600) }));
    let size = 0; const use = lines.filter((l) => (size += l.text.length + l.label.length) <= 14_000);
    if (!use.length) throw new Bad("Your record is empty. Add your story or a visit first.");
    let note = null;
    if (aiReady()) try { const a = checkAnswer(await askRecord(question, use), use); if (a) return { mode: "ai", ...a }; } catch (e) { if (!(e instanceof AiError)) throw e; note = e.message; }
    return { mode: "search", note, answer: null, cites: searchRecord(question, use) };
  },

  async translate(b) {
    if (!aiReady()) throw new Bad("Translation needs an AI key.", 503);
    const names = { hi: "Hindi", te: "Telugu", ta: "Tamil", kn: "Kannada", ml: "Malayalam", mr: "Marathi", bn: "Bengali", gu: "Gujarati", pa: "Punjabi", ur: "Urdu", es: "Spanish", fr: "French", ar: "Arabic" };
    if (!Object.hasOwn(names, b.lang)) throw new Bad("Pick a language.");
    return { text: await translate(text(b.text, "text", 1500), names[b.lang]) };
  },
};
