// Emergency warnings never depend on AI. They run on her raw words plus any tags, and lean towards over-warning.
// These thresholds were written conservatively by the team and need sign-off from a clinician before real use.
import { SYMPTOMS } from "./symptoms.js";

const HELP = "Call 112 in India, or your local emergency number.";

export function redFlags(text, items = []) {
  const codes = new Set(items.map((i) => i.code).filter(Boolean));
  for (const [c, d] of Object.entries(SYMPTOMS)) if (["heart", "general", "bleeding", "endometriosis"].includes(d.topic) && !codes.has(c)) {
    for (const re of d.re) {
      const m = re.exec(text);
      if (m && !/\b(no|not|never|without|don'?t have)\s+(\w+\s+){0,2}$/i.test(text.slice(0, m.index))) codes.add(c);
    }
  }
  const has = (...cs) => cs.some((c) => codes.has(c));
  const t = `${text} ${items.map((i) => i.quote_en ?? "").join(" ")}`;
  const flags = [];
  const add = (id, level, title, action, source) => flags.push({ id, level, title, action, ...(source && { source }) });
  const nhlbi = "https://www.nhlbi.nih.gov/health/heart-attack/women";

  if (has("chest_pain") && has("breathless", "radiating_pain", "sweating", "nausea", "dizziness"))
    add("heart", "emergency", "These can be signs of a heart attack", `If you have these symptoms now, or they come back: ${HELP} Don't wait for an appointment and don't drive yourself.`, nhlbi);
  else if (has("breathless") && has("radiating_pain", "sweating"))
    add("heart-no-chest", "emergency", "A heart attack can happen without chest pain", `If you have these symptoms now, or they come back: ${HELP}`, nhlbi);
  else if (has("chest_pain"))
    add("chest", "urgent", "Chest pain needs checking today", `If it is happening now, is new, or spreads to your arm, back or jaw: ${HELP}`, nhlbi);

  const pregnant = /\b(pregnan(t|cy)|missed (my |a )?period|positive test)\b|गर्भवती|प्रेगनेंट|గర్భవతి|ప్రెగ్నెంట్/i.test(t)
    && !/\b(not|n'?t|never|trying|get(ting)?|become|becoming|trouble)\s+(\w+\s+){0,2}pregnan/i.test(t);
  if (pregnant && (has("pelvic_pain", "heavy_bleeding", "dizziness") || /\bbleed|shoulder[^.]{0,15}pain/i.test(t)))
    add("pregnancy", "emergency", "Pain or bleeding when you may be pregnant needs urgent care", `Go to an emergency department now. ${HELP}`);

  const soaking = /(soak|chang|bleed|fill)\w*[^.]{0,40}\b(pad|tampon)s?\b[^.]{0,30}(every|each|an|in an|per)\s*(one |two |single |1 |2 |half )?(or two )?(hour|hr)/i.test(t);
  if ((soaking || has("heavy_bleeding")) && /faint|pass(ed)? out|black(ed)? out|बेहोश|స్పృహ/i.test(t))
    add("bleed-faint", "emergency", "Heavy bleeding with fainting needs urgent care", `Go to an emergency department now. ${HELP}`);
  else if (soaking)
    add("soaking", "urgent", "Bleeding through pads this fast needs medical help today", "Contact a doctor today. If you feel faint, breathless or have chest pain, go to an emergency department.", "https://www.womenshealth.gov/menstrual-cycle/period-problems");

  if (/suicid|kill myself|end (my life|it all)|want to die|don'?t want to (live|be alive)|hurt(ing)? myself|self[- ]harm|आत्महत्या|मर जाना|जीना नहीं|ఆత్మహత్య|చనిపోవాలని|చచ్చిపోవాలని/i.test(t))
    add("crisis", "emergency", "You deserve support right now", "In India, call Tele-MANAS on 14416, free and open 24 hours. If you are in danger, call 112 or your local emergency number.");
  return flags;
}
