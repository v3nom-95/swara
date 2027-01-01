// Creates data/synthetic.csv. NOT real patients. Every probability below is an assumption chosen for the demo,
// except that endometriosis waits are centred inside WHO's published 4 to 12 year average.
import { writeFileSync } from "node:fs";
let seed = 20270101;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (o) => { let r = rnd() * Object.values(o).reduce((a, b) => a + b); for (const [k, w] of Object.entries(o)) if ((r -= w) < 0) return k; };
const P = {
  endometriosis: { share: 4, wait: [7, 2.5], serious: 0.24, s: { period_pain: 0.9, pelvic_pain: 0.6, pain_sex: 0.4, pain_bowel: 0.25, pain_urine: 0.12, infertility: 0.2, fatigue: 0.45, bloating: 0.35 }, r: { normal: 46, stress: 12, life_stage: 18, tests_normal: 14, pills_only: 24 } },
  pcos: { share: 3, wait: [3, 1.6], serious: 0.36, s: { irregular_periods: 0.9, excess_hair: 0.5, acne: 0.5, hair_loss: 0.3, weight_gain: 0.5, low_mood: 0.3 }, r: { weight: 46, normal: 20, stress: 14, life_stage: 12, tests_normal: 12, pills_only: 20 } },
  bleeding: { share: 2, wait: [3.5, 1.8], serious: 0.38, s: { heavy_bleeding: 0.95, clots: 0.5, fatigue: 0.6, dizziness: 0.3 }, r: { normal: 50, life_stage: 18, stress: 8, pills_only: 24 } },
  heart: { share: 1.5, wait: [1.2, 1], serious: 0.42, s: { chest_pain: 0.7, breathless: 0.6, radiating_pain: 0.4, palpitations: 0.45, fatigue: 0.5, nausea: 0.3 }, r: { stress: 58, tests_normal: 24, weight: 12, normal: 12 } },
};
const rows = ["id,symptoms,responses,wait_years"];
while (rows.length <= 600) {
  const p = P[pick(Object.fromEntries(Object.entries(P).map(([k, v]) => [k, v.share])))];
  const s = Object.keys(p.s).filter((c) => rnd() < p.s[c]);
  if (!s.length) continue;
  const r = rnd() < p.serious ? ["taken_seriously"] : [...new Set([pick(p.r), ...(rnd() < 0.3 ? [pick(p.r)] : [])])];
  const z = Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  rows.push(`SYN-${String(rows.length).padStart(4, "0")},${s.join("|")},${r.join("|")},${Math.max(0.5, Math.round((p.wait[0] + z * p.wait[1]) * 2) / 2)}`);
}
writeFileSync(new URL("../data/synthetic.csv", import.meta.url), rows.join("\n") + "\n");
console.log(`${rows.length - 1} synthetic rows written`);
