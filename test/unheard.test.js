import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spoken } from "../lib/ai.js";
import { challenge, GUIDELINES } from "../lib/challenge.js";
import { redFlags } from "../lib/redflags.js";
import { syntheticRows } from "../lib/summary.js";
import { CODES, RESPONSES } from "../lib/symptoms.js";
import { tagResponse, tagStory } from "../lib/tagger.js";
import { fillGaps, locate, verifyItems } from "../lib/verify.js";
import { checkAnswer, checkVisit, readOffline, searchRecord, splitSentences } from "../lib/visit.js";
import { createApp } from "../server.js";

const item = (o) => ({ section: "symptom", code: null, clinical: "Pain", quote: "", quote_en: null, ...o });
const codesOf = (s) => tagStory(s).map((i) => i.code).filter(Boolean);
const levels = (s) => redFlags(s, tagStory(s)).map((f) => f.level);

test("verify: invented quotes and numbers are removed, real ones kept with positions", () => {
  const story = "I’ve had pain  for six years. छह साल से दर्द है।";
  const { kept, dropped } = verifyItems(story, [
    item({ quote: "i've had pain for six years", clinical: "Pain for 6 years" }),
    item({ quote: "I faint every day", clinical: "Syncope" }),
    item({ quote: "pain for six years", clinical: "Pain for 9 years" }),
    item({ quote: "छह साल से दर्द है", quote_en: "Pain for six years", clinical: "Pain, 6 years' duration" }),
  ]);
  assert.equal(kept.length, 2); assert.equal(dropped.length, 2);
  assert.equal(story.slice(kept[0].start, kept[0].end), "I’ve had pain  for six years");
  assert.equal(kept[1].quote, "छह साल से दर्द है");
  assert.equal(locate("abc", ""), null);
});
test("phrase list fills AI gaps without duplicating or overriding", () => {
  const s = "I have period pain for six years. I am exhausted.";
  const ai = verifyItems(s, [item({ code: "period_pain", clinical: "Dysmenorrhoea", quote: "period pain" }), item({ section: "timeline", clinical: "Six-year history", quote: "for six years" })]).kept;
  const all = fillGaps(ai, verifyItems(s, tagStory(s)).kept);
  assert.deepEqual(all.map((i) => i.clinical), ["Dysmenorrhoea", "Six-year history", "Fatigue"]); assert.deepEqual(all.map((i) => i.id), [1, 2, 3]);
});
test("tagger: English, Hindi and Telugu; negation respected", () => {
  for (const s of ["The period pain is so bad I miss work every month.", "पीरियड में बहुत दर्द होता है। मैं काम पर नहीं जा पाती।", "పీరియడ్స్ సమయంలో చాలా నొప్పి వస్తుంది. ఆఫీసుకు వెళ్లలేకపోతున్నాను."]) {
    assert.ok(codesOf(s).includes("period_pain"), s); assert.ok(codesOf(s).includes("daily_life"), s);
  }
  assert.ok(!codesOf("I have no chest pain.").includes("chest_pain"));
  assert.ok(!codesOf("I don't have acne.").includes("acne"));
});
test("every offline item passes its own verification", () => {
  const s = "Since I was 14 I have had severe cramps, 9 out of 10. I've seen four doctors in six years. Painkillers don't help.";
  const v = verifyItems(s, tagStory(s));
  assert.deepEqual(v.dropped, []); assert.ok(v.kept.some((k) => k.section === "severity"));
});
test("red flags", () => {
  assert.deepEqual(levels("Tightness in my chest and my left arm aches."), ["emergency"]);
  assert.deepEqual(levels("मेरे सीने में दर्द है और पसीना आता है।"), ["emergency"]);
  assert.deepEqual(levels("ఛాతీలో నొప్పి, చెమటలు పడుతున్నాయి."), ["emergency"]);
  assert.deepEqual(levels("I am short of breath and my jaw hurts."), ["emergency"]);
  assert.deepEqual(levels("It feels like someone is sitting on my chest and I can't catch my breath."), ["emergency"]);
  assert.deepEqual(levels("My chest hurts sometimes."), ["urgent"]);
  assert.deepEqual(levels("I soak through a pad every hour."), ["urgent"]);
  assert.deepEqual(levels("I soak a pad every hour and I fainted."), ["emergency"]);
  assert.deepEqual(levels("I am pregnant and have pelvic pain."), ["emergency"]);
  assert.deepEqual(levels("I can't get pregnant and have pelvic pain."), []);
  assert.deepEqual(levels("I want to die."), ["emergency"]);
  assert.deepEqual(levels("My period pain is bad."), []);
});
test("doctor responses", () => {
  assert.deepEqual(tagResponse("It's just stress."), ["stress"]);
  assert.ok(tagResponse("She said every woman has it, it will go after marriage").includes("life_stage"));
  assert.ok(tagResponse("My scan was normal").includes("tests_normal"));
  assert.ok(tagResponse("He referred me to a gynaecologist").includes("taken_seriously"));
  assert.ok(!tagResponse("He refused to refer me").includes("taken_seriously"));
});
test("challenge: right guidance, and no argument when care is happening", () => {
  const r = challenge(["period_pain", "daily_life"], ["normal"]);
  assert.equal(r.outcome, "challenge"); assert.ok(r.steps.some((s) => s.id === "eshre-consider")); assert.match(r.script, /period pain/);
  assert.equal(challenge(["period_pain"], ["tests_normal"]).steps[0].id, "eshre-negative");
  assert.equal(challenge(["irregular_periods"], ["weight"]).steps.some((s) => s.id === "pcos-weight"), true);
  assert.equal(challenge(["chest_pain", "period_pain"], ["stress"]).steps[0].topic, "heart");
  assert.equal(challenge(["period_pain"], ["taken_seriously"]).outcome, "followed_up");
  assert.equal(challenge(["bloating"], ["normal"]).outcome, "no_match");
});
test("data uses only known codes", () => {
  for (const g of GUIDELINES) { for (const c of [...g.any, ...(g.withAny ?? [])]) assert.ok(CODES.includes(c)); for (const r of g.responses) assert.ok(r in RESPONSES); assert.match(g.url, /^https:/); }
  const rows = syntheticRows(); assert.equal(rows.length, 600);
  for (const r of rows) { assert.ok(r.symptoms.every((c) => CODES.includes(c))); assert.ok(r.responses.every((c) => c in RESPONSES)); assert.ok(r.wait > 0); }
});

const TALK = ["Could this be endometriosis?", "It's just period pain.", "Take these tablets for three days.", "Let's book an ultrasound for next Tuesday."];
test("visit: claims must point at the doctor's own sentences", () => {
  const who = ["patient", "doctor", "doctor", "doctor"].map((w, i) => ({ n: i + 1, who: w }));
  const v = checkVisit(TALK, { speakers: who,
    findings: [{ type: "medicine", summary: "Tablets for 3 days", n: 3 }, { type: "medicine", summary: "Tablets for 10 days", n: 3 }, { type: "test", summary: "Ultrasound", n: 9 }, { type: "explanation", summary: "Endometriosis", n: 1 }],
    responses: [{ label: "normal", n: 2 }, { label: "stress", n: 1 }], answers: [{ q: 1, answered: true, n: 1 }] }, ["Could it be endometriosis?"]);
  assert.deepEqual(v.findings, [{ type: "medicine", summary: "Tablets for 3 days", n: 3 }]); assert.equal(v.dropped, 3);
  assert.deepEqual(v.responses, [{ label: "normal", n: 2 }]); assert.equal(v.answers[0].n, null);
});
test("visit: offline reading, splitting, record search and answer checks", () => {
  assert.deepEqual(splitSentences(TALK.join(" ")), TALK); assert.ok(splitSentences("word ".repeat(200)).every((s) => s.length <= 260));
  const o = readOffline(TALK, []); assert.ok(o.findings.some((f) => f.type === "test" && f.n === 4)); assert.ok(o.responses.some((r) => r.label === "taken_seriously"));
  const lines = TALK.map((text) => ({ label: "Visit 1", text }));
  assert.deepEqual(searchRecord("When is my ultrasound?", lines), [4]);
  assert.ok(checkAnswer({ found: true, answer: "Next Tuesday.", cites: [4] }, lines));
  assert.equal(checkAnswer({ found: true, answer: "On 14 June.", cites: [4] }, lines), null);
  assert.equal(checkAnswer({ found: true, answer: "Next Tuesday.", cites: [99] }, lines), null);
});

// ---------- HTTP, with a stand-in for Groq ----------
let app, groq, url, reply, seen;
const listen = (s) => new Promise((r) => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${s.address().port}`)));
const post = async (p, b, h = {}) => { const r = await fetch(url + p, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(b) }); return { status: r.status, ...(await r.json()) }; };
before(async () => {
  groq = createServer(async (req, res) => { const c = []; for await (const x of req) c.push(x); seen = { url: req.url, auth: req.headers.authorization, body: Buffer.concat(c).toString("latin1") }; const [s, b, h] = reply(req); res.writeHead(s, { ...h, "content-type": "application/json" }); res.end(JSON.stringify(b)); });
  process.env.GROQ_BASE_URL = await listen(groq);
  app = createApp({ dbPath: ":memory:", perMinute: 1000 }); url = await listen(app);
});
after(() => { app.close(); groq.close(); });
const chat = (o) => () => [200, { choices: [{ message: { content: JSON.stringify(o) } }] }];

test("http: offline brief works and bad input is refused", async () => {
  delete process.env.GROQ_API_KEY;
  const b = await post("/api/brief", { story: "My period pain is terrible and I miss work." });
  assert.equal(b.status, 200); assert.equal(b.mode, "phrases"); assert.ok(b.items.length);
  assert.equal((await post("/api/brief", { story: "" })).status, 400);
  assert.equal((await post("/api/brief", { story: "x".repeat(6001) })).status, 413);
  assert.equal((await post("/api/brief", { story: "period pain" }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await post("/api/challenge", { codes: ["period_pain"] })).status, 400);
  for (const p of ["/server.js", "/..%2f.env", "/.env", "/api/nope"]) assert.equal((await fetch(url + p)).status, 404);
});
test("http: AI output is verified, and failures fall back", async () => {
  process.env.GROQ_API_KEY = "test-key";
  reply = chat({ language: "English", items: [item({ code: "period_pain", clinical: "Painful periods", quote: "period pain" }), item({ clinical: "Syncope", quote: "I faint" })] });
  const b = await post("/api/brief", { story: "I have period pain." });
  assert.equal(b.mode, "ai"); assert.equal(b.items.length, 1); assert.equal(b.items[0].clinical, "Painful periods (dysmenorrhoea)"); assert.equal(b.dropped.length, 1);
  assert.equal(seen.auth, "Bearer test-key"); assert.equal(JSON.parse(seen.body).response_format.json_schema.strict, true);
  // AI misses an emergency: fixed rules still catch it.
  reply = chat({ language: "English", items: [] });
  assert.equal((await post("/api/brief", { story: "Chest pain and sweating." })).flags[0].level, "emergency");
  reply = () => [429, {}];
  const f = await post("/api/brief", { story: "I have period pain." });
  assert.equal(f.mode, "phrases"); assert.match(f.note, /usage limit/); assert.ok(f.items.length);
  let tries = 0; reply = () => (++tries === 1 ? [429, {}, { "retry-after": "0" }] : chat({ language: "English", items: [] })());
  assert.equal((await post("/api/brief", { story: "I have period pain." })).mode, "ai"); assert.equal(tries, 2);
  reply = chat({ responses: ["stress"] });
  const c = await post("/api/challenge", { said: "chill out", codes: ["period_pain", "bogus"] });
  assert.equal(c.outcome, "challenge"); assert.deepEqual(c.responses, ["stress"]);
  reply = () => [200, { text: " hello " }];
  const t = await fetch(url + "/api/transcribe?lang=te", { method: "POST", headers: { "content-type": "audio/webm" }, body: new Uint8Array(900) });
  assert.equal((await t.json()).text, "hello"); assert.match(seen.body, /whisper-large-v3[\s\S]*te/);
  delete process.env.GROQ_API_KEY;
});
test("http: visits need consent, and asking falls back to search", async () => {
  const b = { transcript: TALK.join(" "), questions: ["Could it be endometriosis?"] };
  assert.equal((await post("/api/visit", b)).status, 400);
  assert.equal((await post("/api/visit", { ...b, consent: true })).mode, "phrases");
  assert.equal((await post("/api/visit", { transcript: "x. ".repeat(5000), consent: true })).status, 413);
  process.env.GROQ_API_KEY = "test-key";
  reply = chat({ speakers: [{ n: 4, who: "doctor" }], findings: [{ type: "test", summary: "Ultrasound next Tuesday", n: 4 }], responses: [], answers: [] });
  const v = await post("/api/visit", { ...b, consent: true }); assert.equal(v.mode, "ai"); assert.equal(v.findings.length, 1); assert.equal(v.sentences.length, 4);
  const lines = TALK.map((text) => ({ label: "Visit 1", text }));
  reply = chat({ found: true, answer: "It is on 3 March.", cites: [4] });
  const a = await post("/api/ask", { question: "When is my ultrasound?", lines }); assert.equal(a.mode, "search"); assert.deepEqual(a.cites, [4]);
  reply = chat({ found: true, answer: "Next Tuesday.", cites: [4] });
  assert.equal((await post("/api/ask", { question: "When is my ultrasound?", lines })).answer, "Next Tuesday.");
  assert.equal((await post("/api/ask", { question: "When?", lines: [] })).status, 400);
  delete process.env.GROQ_API_KEY;
});
test("http: sharing needs consent, hides small groups and can be undone", async () => {
  const row = { symptoms: ["period_pain", "daily_life", "x"], responses: ["normal"], wait: "4-6", story: "secret" };
  assert.equal((await post("/api/contribute", row)).status, 400);
  const tokens = []; for (let i = 0; i < 5; i++) { assert.equal((await (await fetch(url + "/api/reveal?source=real")).json()).enough, false); tokens.push((await post("/api/contribute", { ...row, consent: true })).token); }
  const r = await (await fetch(url + "/api/reveal?source=real")).json();
  assert.equal(r.n, 5); assert.equal(r.dismissed, 100); assert.equal(r.bySymptom.length, 1);
  assert.equal((await post("/api/withdraw", { token: "wrong" })).removed, false);
  assert.equal((await post("/api/withdraw", { token: tokens[0] })).removed, true);
  assert.equal((await (await fetch(url + "/api/reveal?source=real")).json()).enough, false);
  assert.equal((await (await fetch(url + "/api/reveal")).json()).n, 600);
});

test("words the speech model invents for silence are dropped, real speech is kept", () => {
  const s = (text, no_speech_prob, avg_logprob) => ({ text, no_speech_prob, avg_logprob });
  assert.equal(spoken([s(" you", 0.701, -0.71)]), "");
  assert.equal(spoken([s(" It hurts.", 0, -0.19), s(" Thank you.", 0.8, -0.7), s(" Every month.", 0.001, -0.1)]), "It hurts. Every month.");
});
