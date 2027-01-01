import { SYNTHETIC_CSV } from "./data.js";
import { RESPONSES, SYMPTOMS } from "./symptoms.js";

export const MIN_GROUP = 5; // smaller groups are never shown
export const symptomCodes = Object.keys(SYMPTOMS).filter((c) => SYMPTOMS[c].topic !== "context");

let synthetic;
export function syntheticRows() {
  synthetic ??= SYNTHETIC_CSV.trim().split("\n").slice(1).map((l) => {
    const [, symptoms, responses, wait] = l.trim().split(",");
    return { symptoms: symptoms.split("|"), responses: responses.split("|"), wait: +wait };
  });
  return synthetic;
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function summarise(rows, topic) {
  if (!["endometriosis", "pcos", "bleeding", "heart"].includes(topic)) topic = null;
  const use = topic ? rows.filter((r) => r.symptoms.some((s) => SYMPTOMS[s]?.topic === topic)) : rows;
  if (use.length < MIN_GROUP) return { n: null, enough: false };
  const dismissed = (r) => !r.responses.includes("taken_seriously");
  const pct = (a, b) => Math.round((100 * a) / b);
  const group = (codes, field) => codes.map((code) => ({ code, rows: use.filter((r) => r[field].includes(code)) })).filter((g) => g.rows.length >= MIN_GROUP);
  const bySymptom = group(symptomCodes.filter((c) => !topic || SYMPTOMS[c].topic === topic), "symptoms")
    .map(({ code, rows: g }) => ({ label: SYMPTOMS[code].plain.replace(/^an? /, "").replace(/\bmy /, "").replace(/^./, (c) => c.toUpperCase()), n: g.length, dismissed: pct(g.filter(dismissed).length, g.length), wait: median(g.map((r) => r.wait)) }))
    .sort((a, b) => b.dismissed - a.dismissed);
  const byResponse = group(Object.keys(RESPONSES).filter((r) => r !== "taken_seriously"), "responses")
    .map(({ code, rows: g }) => ({ label: RESPONSES[code].label, n: g.length, share: pct(g.length, use.length) })).sort((a, b) => b.share - a.share);
  return { enough: true, n: use.length, dismissed: pct(use.filter(dismissed).length, use.length), wait: median(use.map((r) => r.wait)), bySymptom, byResponse };
}
