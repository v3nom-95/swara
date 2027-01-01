import { GUIDELINES } from "./data.js";
import { SYMPTOMS } from "./symptoms.js";

export { GUIDELINES };
const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** Fixed rules: which published guidance speaks to these symptoms and this response. */
export function challenge(codes, responses) {
  const have = new Set(codes);
  const dismissals = responses.filter((r) => r !== "taken_seriously");
  const seriously = responses.includes("taken_seriously");
  // A test or referral on offer is a good outcome. Don't send her back to argue.
  if (seriously) return { outcome: "followed_up", steps: [], script: null };
  if (!dismissals.length) return { outcome: "unclear", steps: [], script: null };

  const steps = GUIDELINES.filter((g) =>
    g.any.some((c) => have.has(c)) && (!g.withAny || g.withAny.some((c) => have.has(c))) &&
    (g.responses.some((r) => dismissals.includes(r)) || (g.orCode && have.has(g.orCode))))
    .map((g) => ({ ...g, score: g.any.filter((c) => have.has(c)).length + (g.responses.some((r) => dismissals.includes(r)) ? 2 : 0) + (g.topic === "heart" ? 10 : 0) + (g.responses.length === 1 && dismissals.includes(g.responses[0]) ? 2 : 0) }))
    .sort((a, b) => b.score - a.score).slice(0, 4)
    .map(({ score, any, withAny, responses: _r, orCode, ...g }) => g);
  if (!steps.length) return { outcome: "no_match", steps, script: null };

  const symptoms = codes.filter((c) => SYMPTOMS[c] && SYMPTOMS[c].topic !== "context").slice(0, 4).map((c) => SYMPTOMS[c].plain);
  const extra = [have.has("daily_life") && "It stops me doing daily things.", have.has("painkillers_fail") && "Painkillers do not help."].filter(Boolean).join(" ");
  const script = `I have ${list(symptoms)}. ${extra ? extra + " " : ""}${steps[0].next} If we are not going to look into it, please write the reason in my notes.`;
  return { outcome: "challenge", steps, script };
}
