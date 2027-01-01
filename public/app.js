import { bodyMap } from "./body.js";
const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null && k !== false)); return n; };
const KEY = "unheard";
const S = { story: "", brief: null, said: "", picked: [], result: null, tokens: [], visits: [], done: [], diary: [], created: null, ...read() };
let status = { ai: false, symptoms: {}, responses: {} };
function read() { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode: keep in memory */ } };

async function api(path, data) {
  if (window.unheardLocal) return window.unheardLocal(path, data); // the phone app answers on the device
  let r;
  try { r = await fetch(path, data === undefined ? {} : data instanceof Blob ? { method: "POST", body: data, headers: { "content-type": data.type } } : { method: "POST", body: JSON.stringify(data), headers: { "content-type": "application/json" } }); }
  catch { throw new Error("Can’t reach Swara. Check that the server is running."); }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out.error ?? "Something went wrong. Please try again.");
  return out;
}
async function busy(btn, label, work) {
  const was = btn.textContent; btn.disabled = true; btn.textContent = label;
  btn.parentElement.querySelector(".error")?.remove();
  try { return await work(); }
  catch (e) { btn.parentElement.append(el("span", { className: "error", role: "alert", textContent: e.message })); }
  finally { btn.disabled = false; btn.textContent = was; }
}

// ---------- navigation ----------
const PAGES = ["speak", "brief", "visit", "challenge", "diary", "record", "reveal"];
const open = (p) => ["speak", "reveal", "diary"].includes(p) || (p === "record" && S.diary.length > 0) || !!S.brief;
const calm = matchMedia("(prefers-reduced-motion:reduce)");
const go = () => (document.startViewTransition && !calm.matches && !document.hidden ? void document.startViewTransition(swap) : swap());
function swap() {
  let p = location.hash.slice(1); if (!PAGES.includes(p) || !open(p)) p = "speak";
  for (const id of PAGES) $("#" + id).hidden = id !== p;
  for (const a of document.querySelectorAll("nav a")) { const id = a.hash.slice(1); id === p ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); a.classList.toggle("off", !open(id)); a.classList.toggle("done", id === "brief" ? !!S.brief : id === "visit" ? S.visits.length > 0 : id === "challenge" ? !!S.result : id === "diary" ? S.diary.some((x) => x.d === iso(new Date())) : false); }
  $("#sheetmenu").close();
  $("#alerts").hidden = p === "reveal";
  if (p === "reveal") reveal();
  if (p === "record") renderRecord();
  if (p === "diary") renderDiary();
  if (p === "visit" && !viewing) startVisit();
  scrollTo(0, 0);
}
addEventListener("hashchange", go);
const show = (p) => { if (location.hash === "#" + p) go(); else location.hash = p; };

// ---------- look ----------
const dark = matchMedia("(prefers-color-scheme:dark)"); let theme = null; try { theme = localStorage.getItem("unheard-theme"); } catch { /* follow the system */ }
function paint() { const on = theme ? theme === "dark" : dark.matches; document.documentElement.dataset.theme = on ? "dark" : "light"; for (const b of [$("#theme"), $("#theme2")]) b.textContent = on ? "Light mode" : "Dark mode"; }
$("#theme").onclick = $("#theme2").onclick = () => { theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; try { localStorage.setItem("unheard-theme", theme); } catch { /* not saved */ } paint(); };
dark.onchange = paint; paint();
$("#menu").onclick = () => $("#sheetmenu").showModal(); $("#closemenu").onclick = () => $("#sheetmenu").close();
$("#sheetmenu").onclick = (e) => { if (e.target === e.currentTarget || e.target.closest("a")) e.currentTarget.close(); };
const phone = window.UnheardPhone;

// ---------- speak ----------
bodyMap($("#body"), (t) => { $("#story").value = [$("#story").value.trim(), t].filter(Boolean).join(" "); });
const LANGS = [["", "Detect"], ["en", "English"], ["hi", "हिन्दी"], ["te", "తెలుగు"], ["ta", "தமிழ்"], ["kn", "ಕನ್ನಡ"], ["ml", "മലയാളം"], ["mr", "मराठी"], ["bn", "বাংলা"], ["gu", "ગુજરાતી"], ["pa", "ਪੰਜਾਬੀ"], ["ur", "اردو"], ["es", "Español"], ["fr", "Français"], ["ar", "العربية"]];
const SAMPLES = {
  priya: ["en", "I've had terrible period pain since I was fourteen. The pain is so bad I miss work every month. It also hurts when I have sex, and sometimes when I use the toilet during my period. Painkillers don't help any more. I've seen four doctors in six years. I'm exhausted all the time."],
  hi: ["hi", "मुझे छह साल से पीरियड में बहुत तेज दर्द होता है। मैं हर महीने काम पर नहीं जा पाती। दवा से कोई असर नहीं होता। मुझे बहुत थकान रहती है।"],
  te: ["te", "నాకు ఆరు సంవత్సరాలుగా పీరియడ్స్ సమయంలో చాలా నొప్పి వస్తుంది. ప్రతి నెలా ఆఫీసుకు వెళ్లలేకపోతున్నాను. మాత్ర వేసుకున్నా నొప్పి తగ్గడం లేదు. చాలా నీరసంగా ఉంటుంది."],
  heart: ["en", "For two weeks I've had a tightness in my chest when I climb the stairs. I get short of breath and my left arm aches. I feel sick and very tired."],
};
$("#lang").append(...LANGS.map(([v, t]) => el("option", { value: v, textContent: t })));
$("#story").value = S.story;
for (const b of document.querySelectorAll("[data-sample]")) b.onclick = () => { const [l, t] = SAMPLES[b.dataset.sample]; $("#lang").value = l; $("#story").value = t; $("#story").focus(); };

// One recorder for both the story and the appointment. Draws the real microphone level.
function drawWave(stream, canvas, color, orb) {
  const ctx = new AudioContext(), an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an);
  const data = new Float32Array(an.fftSize), g = canvas.getContext("2d"), past = []; let on = true, last = 0, peak = 0, sure = true;
  (function frame(t) {
    if (!on) return; requestAnimationFrame(frame); if (t - last < 45) return; last = t;
    if (past.length > 10 && ctx.state !== "running") sure = false; // it takes a moment to start
    an.getFloatTimeDomainData(data); past.push(Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length));
    peak = Math.max(peak, past.at(-1)); orb?.style.setProperty("--level", Math.min(1, past.at(-1) * 6).toFixed(2));
    const r = devicePixelRatio, w = canvas.clientWidth, h = canvas.clientHeight; if (canvas.width !== w * r) { canvas.width = w * r; canvas.height = h * r; } g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); g.fillStyle = color;
    const n = Math.floor(w / 7); if (past.length > n) past.splice(0, past.length - n);
    past.forEach((v, i) => { const k = Math.max(3, Math.min(h, v * h * 5)); g.beginPath(); g.roundRect(w - (past.length - i) * 7, (h - k) / 2, 4, k, 2); g.fill(); });
  })(0);
  document.addEventListener("visibilitychange", () => { sure = false; }, { once: true });
  return () => { on = false; ctx.close(); return sure && peak < 0.004; }; // true only when we watched throughout and the microphone stayed flat
}
let stop = null, asking = false;
async function record({ lang, canvas, color, orb, limit, say, live, got, fail }) {
  if (status.ai && navigator.mediaDevices && window.MediaRecorder) {
    if (asking) return; asking = true;
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { fail("Microphone access is blocked. You can type instead."); return; } finally { asking = false; }
    const type = ["audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
    const mr = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 48000 }), parts = [];
    live(true); const end = drawWave(stream, canvas, color, orb); phone?.keepOn(true);
    mr.ondataavailable = (e) => parts.push(e.data);
    mr.onstop = async () => {
      clearTimeout(timer); const silent = end(), nothing = () => { fail("We didn’t hear anything. Please try again."); live(false); }; phone?.keepOn(false); stream.getTracks().forEach((t) => t.stop()); stop = null; if (silent) return nothing();
      say("Writing down what was said…");
      try { const { text } = await api("/api/transcribe?lang=" + lang, new Blob(parts, { type: (mr.mimeType || "audio/webm").split(";")[0] })); if (!text) return nothing(); await got(text); } catch (e) { fail(e.message); } finally { live(false); }
    };
    const timer = setTimeout(() => mr.state === "recording" && mr.stop(), limit * 60_000);
    mr.start(1000); stop = () => mr.state === "recording" && mr.stop();
  } else {
    if (phone) { fail("Voice needs an AI key. Add one in the menu, or type instead."); return; }
    const SR = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!SR) { fail("This browser can’t record here. Please type instead."); return; }
    const r = new SR(); let text = "", bad = false; r.continuous = true; r.lang = ({ "": navigator.language, en: "en-IN", es: "es-ES", fr: "fr-FR", ar: "ar-SA", ur: "ur-PK" })[lang] ?? `${lang}-IN`;
    r.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) text += e.results[i][0].transcript.trim() + ". "; };
    r.onerror = (e) => { bad = true; fail(e.error === "not-allowed" ? "Microphone access is blocked. You can type instead." : "Voice didn’t work here. You can type instead."); };
    r.onend = async () => { stop = null; try { if (text) await got(text); else if (!bad) fail("We didn’t hear anything. Please try again."); } catch (e) { fail(e.message); } finally { live(false); } };
    r.start(); stop = () => r.stop(); live(true); say("Listening through your browser’s speech service.");
  }
}
$("#rec").onclick = () => {
  if (stop) return stop();
  const note = $("#recnote"), say = (t) => { note.textContent = t; }; say("Starting the microphone…");
  record({ lang: $("#lang").value, canvas: $("#wave"), orb: $("#rec"), color: getComputedStyle(document.documentElement).getPropertyValue("--bar"), limit: 5, say, fail: say,
    live: (on) => { if (on) say("Listening. Take your time."); $("#rec").classList.toggle("live", on); $("#rec").setAttribute("aria-label", on ? "Stop" : "Record"); $(".micside").classList.toggle("live", on); },
    got: (t) => { $("#story").value = [$("#story").value.trim(), t.trim()].filter(Boolean).join(" "); say("Check the words, then create your brief."); } });
};
async function make() {
  const story = $("#story").value.trim();
  const brief = await api("/api/brief", { story });
  Object.assign(S, { story, brief, said: "", picked: [], result: null, created: S.visits.length ? S.created : Date.now() }); save();
  $("#said").value = ""; renderBrief(); renderChips(); $("#result").replaceChildren(); alerts(brief.flags); show("brief");
}
$("#make").onclick = (e) => busy(e.target, "Reading your words…", make);

function alerts(flags = []) {
  $("#alerts").replaceChildren(...flags.map((f) => el("div", { className: "alert" }, el("h2", { textContent: f.title }), el("p", { textContent: f.action }))));
}

// ---------- brief ----------
const SECTIONS = [["symptom", "Symptoms"], ["severity", "Severity"], ["timeline", "Timeline"], ["impact", "Effect on daily life"], ["tried", "Already tried"]];
const QUESTIONS = { endometriosis: "Could endometriosis be causing this, and would a scan help?", pcos: "Could this be PCOS, and have other causes been ruled out?", bleeding: "Should I be tested for anaemia or a bleeding disorder?", heart: "How can we check whether this is my heart?" };
const GAPS = { timeline: ["How long has this been happening?", "For three years"], severity: ["How bad is it at its worst, out of 10?", "8 out of 10"], impact: ["What does it stop you from doing?", "I can’t sleep"], tried: ["What have you tried, and did it help?", "Painkillers don’t help"] };
const topicsOf = (items) => [...new Set(items.map((i) => status.symptoms[i.code]?.topic))].filter((t) => QUESTIONS[t]);
function renderBrief() {
  const { items, mode, note, dropped, flags, language } = S.brief;
  // transcript, split wherever a quote starts or ends
  const cuts = [...new Set([0, S.story.length, ...items.flatMap((i) => [i.start, i.end])])].sort((a, b) => a - b);
  $("#transcript").replaceChildren(...cuts.slice(0, -1).map((a, k) => {
    const b = cuts[k + 1], ids = items.filter((i) => i.start <= a && i.end >= b).map((i) => i.id);
    const t = S.story.slice(a, b); if (!ids.length) return t;
    const m = el("mark", { textContent: t }); m.dataset.ids = ids.join(" "); m.onmouseenter = () => light(ids); m.onmouseleave = () => light([]); return m;
  }));
  const topics = topicsOf(items);
  const line = (i) => {
    const li = el("li", { tabIndex: 0 }, el("b", { textContent: i.clinical }), el("q", { textContent: i.quote }), i.quote_en && el("span", { className: "en", textContent: `In English: ${i.quote_en}` }));
    li.dataset.id = i.id; li.onmouseenter = li.onfocus = () => light([i.id]); li.onmouseleave = li.onblur = () => light([]); return li;
  };
  $("#sheet").replaceChildren(
    el("h2", { textContent: "Patient-reported symptom brief" }),
    el("p", { className: "meta", textContent: `Prepared by the patient on ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}${language && language !== "English" ? `. Spoken in ${language}` : ""}. Her own words are in quotation marks.` }),
    ...flags.map((f) => el("div", { className: "warn" }, el("b", { textContent: `Red flag: ${f.title}` }))),
    ...SECTIONS.flatMap(([key, title]) => { const xs = items.filter((i) => i.section === key); return xs.length ? [el("h3", { textContent: title }), el("ul", {}, ...xs.map(line))] : []; }),
    ...diaryBrief(),
    ...(items.length ? [el("h3", { textContent: "Questions I would like answered" }), el("ul", {}, ...[...topics.map((t) => QUESTIONS[t]), "When should I come back if this doesn’t improve?"].map((q) => el("li", { textContent: q })))] : [el("p", { textContent: "We couldn’t match anything in your words yet. Add more detail, such as where it hurts and when." })]),
    el("p", { className: "foot", textContent: "Patient-reported information, organised by Swara. This is not a diagnosis." }));
  $("#briefnote").textContent = [note && `${note} We used our built-in phrase list instead.`, !note && mode === "phrases" && "AI is off, so this uses a built-in phrase list and may miss things you said.", dropped.length && `${dropped.length} line${dropped.length > 1 ? "s were" : " was"} removed because we couldn’t trace ${dropped.length > 1 ? "them" : "it"} to your words.`].filter(Boolean).join(" ");
  const missing = Object.keys(GAPS).filter((g) => !items.some((i) => i.section === g));
  $("#gaps").hidden = !missing.length;
  $("#gaps").replaceChildren(el("h2", { textContent: "Your doctor may also ask" }), ...missing.map((g) => {
    const input = el("input", { type: "text", id: "gap-" + g, placeholder: GAPS[g][1], maxLength: 300 }), btn = el("button", { className: "secondary", type: "submit", textContent: "Add" });
    const f = el("form", { className: "gap" }, el("label", { htmlFor: input.id, textContent: GAPS[g][0] }), input, btn);
    f.onsubmit = (e) => { e.preventDefault(); if (input.value.trim()) busy(btn, "Adding…", async () => { $("#story").value = `${S.story}\n${input.value.trim().replace(/[.!?।]*$/, ".")}`; await make(); }); };
    return f;
  }));
}
function light(ids) {
  for (const m of document.querySelectorAll("mark")) m.classList.toggle("on", m.dataset.ids.split(" ").some((i) => ids.includes(+i)));
  for (const l of document.querySelectorAll("#sheet li[data-id]")) l.classList.toggle("on", ids.includes(+l.dataset.id));
}
$("#print").onclick = () => (phone ? phone.print() : print());

// ---------- pain diary ----------
function iso(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
const LEVEL = ["No pain", "Barely there", "Mild", "Mild", "Noticeable", "Hard to ignore", "Distracting", "Hard to function", "Severe", "Very severe", "Worst imaginable"];
const lastDays = (n) => Array.from({ length: n }, (_, i) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (n - 1 - i)); return iso(d); });
const short = (d) => new Date(d + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
function diaryStats() {
  const days = lastDays(30), xs = S.diary.filter((x) => days.includes(x.d)); if (!xs.length) return null;
  const on = xs.filter((x) => x.period), avg = (l) => Math.round((10 * l.reduce((s, x) => s + x.pain, 0)) / l.length) / 10, count = (k) => xs.filter((x) => x[k]).length;
  return { n: xs.length, avg: avg(xs), worst: Math.max(...xs.map((x) => x.pain)), bad: xs.filter((x) => x.pain >= 7).length, onAvg: on.length ? avg(on) : null, offAvg: on.length && on.length < xs.length ? avg(xs.filter((x) => !x.period)) : null, missed: count("missed"), meds: count("meds"), example: xs.some((x) => x.example) };
}
function diaryBrief() {
  const s = diaryStats(); if (!s) return [];
  const rows = [[`Logged ${s.n} of the last 30 days${s.example ? " (includes example data)" : ""}`, `Average pain ${s.avg} out of 10, worst ${s.worst}. ${s.bad} ${s.bad === 1 ? "day" : "days"} at 7 or more.`], s.offAvg !== null && ["Pattern with periods", `Average ${s.onAvg} on period days and ${s.offAvg} on other days.`], (s.missed || s.meds) && ["Effect", `Missed work or study on ${s.missed} days. Took pain relief on ${s.meds} days.`]].filter(Boolean);
  return [el("h3", { textContent: "Pain diary" }), el("ul", {}, ...rows.map(([a, b]) => el("li", {}, el("b", { textContent: a }), b)))];
}
const painNow = () => { const v = +$("#pain").value; $("#painout").textContent = v; $("#painword").textContent = LEVEL[v]; $("#day").style.setProperty("--p", v / 10); };
$("#pain").oninput = painNow;
for (const b of document.querySelectorAll("[data-tag]")) b.onclick = () => b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true");
$("#day").onsubmit = (e) => {
  e.preventDefault(); const entry = { d: iso(new Date()), pain: +$("#pain").value, note: $("#daynote").value.trim() };
  for (const b of document.querySelectorAll("[data-tag]")) entry[b.dataset.tag] = b.getAttribute("aria-pressed") === "true";
  S.diary = [...S.diary.filter((x) => x.d !== entry.d), entry].sort((a, b) => a.d.localeCompare(b.d)); save(); if (S.brief) renderBrief(); swap();
};
$("#exdiary").onclick = () => {
  if (S.diary.some((x) => x.example)) S.diary = S.diary.filter((x) => !x.example);
  else { const P = [1, 0, 2, 1, 0, 1, 2, 3, 6, 9, 8, 7, 5, 2, 1, 0, 1, null, 0, 2, 4, 3, 1, 0, null, 1, 2, 1, 3]; const have = new Set(S.diary.map((x) => x.d)); lastDays(30).slice(0, 29).forEach((d, i) => { if (P[i] !== null && !have.has(d)) S.diary.push({ d, pain: P[i], period: i >= 8 && i <= 12, missed: i === 9 || i === 10, meds: i >= 8 && i <= 11, note: "", example: true }); }); S.diary.sort((a, b) => a.d.localeCompare(b.d)); }
  save(); if (S.brief) renderBrief(); swap();
};
function renderDiary() {
  const today = S.diary.find((x) => x.d === iso(new Date()));
  if (today) { $("#pain").value = today.pain; $("#daynote").value = today.note ?? ""; for (const b of document.querySelectorAll("[data-tag]")) b.setAttribute("aria-pressed", !!today[b.dataset.tag]); }
  painNow(); $("#day .primary").textContent = today ? "Update today" : "Save today";
  $("#exdiary").textContent = S.diary.some((x) => x.example) ? "Remove example days" : "Fill with example days";
  const s = diaryStats(); if (!s) { $("#diaryview").replaceChildren(el("p", { className: "note", textContent: "Your last 30 days will appear here, and in your brief." })); return; }
  const days = lastDays(30), by = new Map(S.diary.map((x) => [x.d, x]));
  const say = (x) => `${short(x.d)}: ${x.pain} out of 10${[x.period && "on period", x.missed && "missed work or study", x.meds && "took pain relief"].filter(Boolean).map((t) => ", " + t).join("")}`;
  const cols = days.map((d, i) => { const x = by.get(d), c = el("div", { className: "col" + (x ? "" : " none") }, el("span", { className: "plot" }, x ? (() => { const b = el("i"); b.style.height = `${Math.max(1.5, x.pain * 10)}%`; return b; })() : null), el("u", { className: x?.period ? "on" : "" }), el("small", { textContent: i % 7 === 1 || i === 29 ? (i === 29 ? "Today" : short(d)) : "" }));
    if (x) { c.tabIndex = 0; c.setAttribute("aria-label", say(x)); const t = (e) => { const b = c.getBoundingClientRect(); tip.hidden = false; tip.textContent = say(x) + (x.note ? `. ${x.note}` : ""); tip.style.left = Math.max(8, Math.min(b.left - 60, innerWidth - 290)) + "px"; tip.style.top = Math.max(8, b.top - 42) + "px"; }; c.onmouseenter = c.onfocus = t; c.onmouseleave = c.onblur = () => { tip.hidden = true; }; } return c; });
  const head = s.offAvg !== null && s.onAvg > s.offAvg ? `Your pain averages ${s.onAvg} on your period and ${s.offAvg} on other days.` : `Your pain averages ${s.avg} out of 10.`;
  $("#diaryview").replaceChildren(...[s.example && el("p", { className: "banner", textContent: "Includes example days for the demo. They are not real entries." }), el("figure", { className: "chart diarychart" }, el("figcaption", {}, head, el("small", { textContent: "Pain each day, last 30 days. Gaps are days you didn’t log." })), el("div", { className: "days" }, el("div", { className: "yax" }, el("span", { textContent: "10" }), el("span", { textContent: "5" }), el("span", { textContent: "0" })), ...cols), el("p", { className: "key" }, el("u", { className: "on" }), "On period")),
    el("div", { className: "stats" }, ...[[s.bad, "days at 7 or more"], [s.missed, "days missed work or study"], [s.meds, "days of pain relief"]].map(([n, t]) => el("div", { className: "small" }, el("b", { textContent: n }), el("span", { textContent: t })))),
    el("details", {}, el("summary", { textContent: "View as list" }), el("ul", {}, ...[...S.diary].reverse().slice(0, 30).map((x) => el("li", { textContent: say(x) }))))].filter(Boolean));
}

// ---------- appointment ----------
const TYPE = { explanation: "Explained", test: "Test", referral: "Referral", medicine: "Medicine", follow_up: "Come back", advice: "Advice" };
const WHO = { doctor: "Doctor", patient: "You", other: "Someone else", unknown: "Who said this?" };
const day = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
let viewing = null;
const startVisit = () => { viewing = null; $("#visitstart").hidden = false; $("#visitview").hidden = true; $("#agreed").checked = false; $("#agreed").onchange(); $("#vform").hidden = true; $("#vtext").value = ""; $("#vnote").textContent = ""; };
$("#agreed").onchange = () => { $("#vrec").disabled = $("#vtype").disabled = !$("#agreed").checked; if (!$("#agreed").checked) $("#vform").hidden = true; };
$("#vtype").onclick = () => { $("#vform").hidden = false; $("#vtext").focus(); };
async function readVisit(transcript) {
  const questions = [...topicsOf(S.brief.items).map((t) => QUESTIONS[t]), "When should I come back if this doesn’t improve?"];
  const v = await api("/api/visit", { transcript, questions, consent: $("#agreed").checked });
  Object.assign(v, { id: crypto.randomUUID(), date: Date.now() }); await judge(v); S.visits.push(v); save(); openVisit(v, true);
}
// What counts: only lines still marked as the doctor's (or unmarked), so fixing a speaker fixes the result.
const counts = (v, n) => n && ["doctor", "unknown"].includes(v.speakers[n - 1]);
const live = (v) => ({ findings: v.findings.filter((f) => counts(v, f.n)), responses: v.responses.filter((r) => counts(v, r.n)), open: v.answers.filter((a) => !a.unknown && !counts(v, a.n)) });
async function judge(v) {
  const responses = live(v).responses.map((r) => r.label);
  v.check = responses.length ? await api("/api/challenge", { said: "", responses, codes: codes(), story: S.story }) : { outcome: "unclear", steps: [], script: null, responses: [], flags: [] };
}
$("#vform").onsubmit = (e) => { e.preventDefault(); busy($("#vread"), "Reading…", () => readVisit($("#vtext").value.trim())); };
$("#vrec").onclick = () => {
  const room = $("#room"), say = (t) => { $("#roomnote").textContent = t; }; let tick;
  say("You can put the phone down.");
  record({ lang: $("#lang").value, canvas: $("#roomwave"), color: "#ffb5c8", limit: 40, say,
    live: (on) => { room.hidden = !on; $("#roomstop").disabled = false; clearInterval(tick); if (on) { const from = Date.now(), c = () => { const s = Math.floor((Date.now() - from) / 1000); $("#clock").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }; c(); tick = setInterval(c, 250); $("#roomstop").focus(); } },
    fail: (t) => { $("#vform").hidden = false; $("#vnote").textContent = t; },
    got: async (t) => { $("#vtext").value = t; say("Working out who said what…"); await readVisit(t); } });
  $("#roomstop").onclick = () => { clearInterval(tick); $("#roomstop").disabled = true; stop?.(); };
};
function openVisit(v, fresh) {
  viewing = v; const box = $("#visitview"), { findings, responses, open: unanswered } = live(v), o = v.check.outcome;
  const light = (n) => box.querySelectorAll("[data-n]").forEach((x) => x.classList.toggle("on", n !== 0 && +x.dataset.n === n));
  const cited = new Set([...findings, ...responses].map((f) => f.n)), turns = [];
  v.sentences.forEach((text, i) => { const who = v.speakers[i]; if (turns.at(-1)?.who === who && who !== "unknown") turns.at(-1).lines.push([text, i + 1]); else turns.push({ who, lines: [[text, i + 1]] }); });
  const talk = turns.map((t, i) => {
    const who = el("button", { className: "who", type: "button", textContent: WHO[t.who], title: "Wrong person? Tap to switch" });
    who.onclick = async () => { const next = t.who === "doctor" ? "patient" : "doctor"; for (const [, n] of t.lines) v.speakers[n - 1] = next; try { await judge(v); } catch (e) { alert(e.message); } save(); openVisit(v); };
    const d = el("div", { className: `turn ${t.who}${fresh ? " rise" : ""}` }, who, el("div", { className: "bubble" }, ...t.lines.flatMap(([text, n]) => { const x = el("span", { textContent: text, className: cited.has(n) ? "cited" : "" }); x.dataset.n = n; x.onmouseenter = () => light(n); x.onmouseleave = () => light(0); return [x, " "]; })));
    if (fresh) d.style.animationDelay = `${i * 0.18}s`; return d;
  });
  const row = (k, text, n, i) => { const li = el("li", { tabIndex: 0, className: fresh ? "rise" : "" }, el("span", { className: "k", textContent: k }), el("b", { textContent: text })); li.dataset.n = n; li.onmouseenter = li.onfocus = () => light(n); li.onmouseleave = li.onblur = () => light(0); if (fresh) li.style.animationDelay = `${0.5 + i * 0.15}s`; return li; };
  const next = el("button", { className: "primary", type: "button", textContent: o === "challenge" ? "See what to say next" : "See what to ask next" });
  next.onclick = () => { S.said = ""; S.picked = responses.map((r) => r.label); S.result = { ...v.check }; $("#said").value = ""; save(); renderChips(); renderResult(); show("challenge"); $("#result").scrollIntoView(); };
  const again = el("button", { className: "secondary", type: "button", textContent: "Record another appointment" }); again.onclick = () => { startVisit(); scrollTo(0, 0); };
  const verdict = o === "followed_up" ? ["This is being followed up.", "A test, referral or return visit was offered."] : o === "challenge" ? ["Your concern may have been brushed aside.", `We heard: ${responses.map((r) => status.responses[r.label]).join(", ")}.`] : o === "no_match" ? ["We don’t have guidance that fits this yet.", "That doesn’t mean nothing is wrong."] : ["We couldn’t tell how the doctor responded.", "Check who said what, or pick the closest option on the next page."];
  $("#visitstart").hidden = true; box.hidden = false;
  box.replaceChildren(el("div", { className: "head" }, el("div", {}, el("h1", { textContent: "What was said" }), el("p", { className: "lead", textContent: `${day(v.date)}. Tap a name if we got the speaker wrong.` })), again),
    ...(v.mode === "phrases" ? [el("p", { className: "note", textContent: `${v.note ?? "AI is off."} We used our built-in phrase list, which can’t tell voices apart. Tap each name to mark who spoke.` })] : []),
    el("div", { className: "talkcols" }, el("div", {}, ...talk), el("div", {},
      el("div", { className: "verdict" + (o === "followed_up" ? " good" : "") }, el("h2", { textContent: verdict[0] }), el("p", { textContent: verdict[1] }), next),
      findings.length ? el("h2", { textContent: "What the doctor told you" }) : null, el("ul", { className: "found" }, ...findings.map((f, i) => row(TYPE[f.type], f.summary, f.n, i))),
      unanswered.length ? el("h2", { textContent: "Still not answered" }) : null, el("ul", { className: "found" }, ...unanswered.map((a) => el("li", {}, el("span", { className: "k", textContent: "Ask again" }), el("b", { textContent: a.question })))))));
}

// ---------- my record ----------
function recordLines() {
  const began = `Your story, ${day(S.created ?? Date.now())}`;
  return [...(S.brief?.items ?? []).map((i) => ({ label: began, text: `${i.clinical}: ${i.quote}` })),
    ...[...S.visits].reverse().flatMap((v) => { const k = S.visits.indexOf(v); return v.sentences.map((t, i) => ({ label: `Visit ${k + 1}, ${day(v.date)}, ${({ doctor: "doctor", patient: "patient" })[v.speakers[i]] ?? "speaker not marked"}`, text: t })); }),
    ...[...S.diary].reverse().slice(0, 30).map((x) => ({ label: `Diary, ${short(x.d)}`, text: `Pain ${x.pain} out of 10.${x.period ? " On period." : ""}${x.missed ? " Missed work or study." : ""}${x.meds ? " Took pain relief." : ""}${x.note ? ` ${x.note}` : ""}` }))];
}
function renderRecord() {
  const ev = (cls, date, title, text, ...acts) => el("li", { className: "ev " + cls }, el("time", { textContent: date }), el("h3", { textContent: title }), el("p", { textContent: text }), ...acts);
  const btn = (t, f) => { const b = el("button", { className: "link", type: "button", textContent: t }); b.onclick = f; return b; };
  $("#timeline").replaceChildren(
    S.brief ? ev("", day(S.created ?? Date.now()), "You told your story", `${S.brief.items.length} facts, each in your own words.`, btn("Open brief", () => show("brief"))) : ev("", "", "Nothing here yet", "Tell your story to start your record.", btn("Start", () => show("speak"))),
    ...S.visits.map((v, k) => { const o = v.check.outcome, l = live(v); return ev(o === "followed_up" ? "good" : o === "challenge" ? "bad" : "", day(v.date), `Appointment ${k + 1}`, o === "followed_up" ? l.findings.filter((f) => ["test", "referral", "follow_up"].includes(f.type)).map((f) => f.summary).join(". ") || "Being followed up." : o === "challenge" ? `You were told: ${l.responses.map((r) => status.responses[r.label]).join(", ")}` : "No clear response recorded.",
      btn("Open conversation", () => { viewing = v; openVisit(v); show("visit"); }), btn("Delete", () => { if (confirm("Delete this appointment from your record?")) { S.visits = S.visits.filter((x) => x !== v); if (viewing === v) viewing = null; save(); renderRecord(); } })); }));
  const todo = S.visits.flatMap((v, k) => live(v).findings.filter((f) => ["test", "referral", "follow_up"].includes(f.type)).map((f) => ({ key: `${v.id}:${f.type}${f.n}`, text: f.summary, from: `${TYPE[f.type]}, appointment ${k + 1}` })));
  const lastV = S.visits.at(-1), still = lastV ? live(lastV).open : [];
  $("#open").replaceChildren(...[todo.length && el("div", { className: "todo" }, el("h2", { textContent: "Promised to you" }), ...todo.map((t) => { const c = el("input", { type: "checkbox", checked: S.done.includes(t.key) }); c.onchange = () => { S.done = c.checked ? [...S.done, t.key] : S.done.filter((x) => x !== t.key); save(); }; return el("label", {}, c, el("span", {}, t.text, el("small", { textContent: t.from }))); })),
    still.length && el("div", { className: "todo" }, el("h2", { textContent: "Ask next time" }), el("ul", {}, ...still.map((a) => el("li", { textContent: a.question }))))].filter(Boolean));
}
$("#ask").onsubmit = (e) => {
  e.preventDefault(); const question = $("#q").value.trim(); if (!question) return;
  busy($("#ask button"), "Looking…", async () => {
    const lines = recordLines(), r = await api("/api/ask", { question, lines });
    $("#answer").replaceChildren(el("div", { className: "ans rise" }, el("p", { className: "a", textContent: r.answer ?? (r.cites.length ? "No clear answer, but these lines may help." : "That isn’t in your record.") }), ...r.cites.map((n) => el("blockquote", {}, `“${lines[n - 1].text}”`, el("small", { textContent: lines[n - 1].label }))), r.note ? el("p", { className: "note", textContent: r.note }) : null));
  });
};

// ---------- challenge ----------
function renderChips() {
  $("#chips").replaceChildren(...Object.entries(status.responses).map(([code, label]) => {
    const b = el("button", { type: "button", textContent: label }); b.setAttribute("aria-pressed", S.picked.includes(code));
    b.onclick = () => { S.picked = S.picked.includes(code) ? S.picked.filter((c) => c !== code) : [...S.picked, code]; b.setAttribute("aria-pressed", S.picked.includes(code)); save(); };
    return b;
  }));
}
const codes = () => [...new Set((S.brief?.items ?? []).map((i) => i.code).filter(Boolean))];
$("#check").onclick = (e) => busy(e.target, "Checking…", async () => {
  S.said = $("#said").value.trim();
  S.result = await api("/api/challenge", { said: S.said, responses: S.picked, codes: codes(), story: S.story }); save();
  alerts(S.result.flags); renderResult(); $("#result").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
});
const STEP = { question: "Ask", test: "Discuss a test", second_opinion: "Get a second opinion" };
function renderResult() {
  const r = S.result; if (!r) return;
  const out = [];
  if (r.note) out.push(el("p", { className: "note", textContent: `${r.note} We used our built-in phrase list instead.` }));
  if (r.responses.length) out.push(el("p", { className: "note", textContent: `We understood: ${r.responses.map((c) => status.responses[c]).join(", ")}` }));
  if (r.outcome === "followed_up") out.push(el("h2", { textContent: "Your doctor is following this up." }), el("p", { textContent: "Before you leave, ask when the results are due, who will call you, and what happens if the test is clear. If it is clear and you still feel unwell, come back here." }));
  if (r.outcome === "unclear") out.push(el("h2", { textContent: "We’re not sure what they meant." }), el("p", { textContent: "Pick the closest option above and check again." }));
  if (r.outcome === "no_match") out.push(el("h2", { textContent: "We don’t have guidance that fits this yet." }), el("p", { textContent: "That doesn’t mean nothing is wrong. You can ask what else could cause this, when to come back, and for a second opinion." }));
  if (r.outcome === "challenge") {
    const words = el("p", { textContent: r.script }), copy = el("button", { className: "primary", textContent: "Copy" });
    copy.onclick = async () => { try { await navigator.clipboard.writeText(words.textContent); copy.textContent = "Copied"; } catch { getSelection().selectAllChildren(words); } };
    const row = el("div", { className: "row" }, copy);
    if (status.ai) {
      const pick = el("select", { ariaLabel: "Translate into" }, el("option", { value: "", textContent: "English" }), ...LANGS.filter(([v]) => v && v !== "en").map(([v, t]) => el("option", { value: v, textContent: t })));
      pick.onchange = async () => { copy.textContent = "Copy"; if (!pick.value) { words.textContent = r.script; return; } pick.disabled = true; try { words.textContent = (await api("/api/translate", { text: r.script, lang: pick.value })).text; } catch (e) { row.append(el("span", { className: "error", textContent: e.message })); pick.value = ""; } pick.disabled = false; };
      row.append(pick);
    }
    out.push(el("div", { className: "say" }, el("h2", { textContent: "You could say" }), words, row), el("h2", { textContent: "What published guidance says" }),
      ...r.steps.map((s) => el("div", { className: "step" }, el("div", {}, el("span", { className: "kind", textContent: STEP[s.step] }), el("div", { className: "ask", textContent: s.next }), el("p", { textContent: s.means })),
        el("blockquote", {}, /^[A-Z]/.test(s.quote) ? `“${s.quote}${s.quote.endsWith(".") ? "" : "…"}”` : `“…${s.quote}…”`, el("cite", {}, el("a", { href: s.url, target: "_blank", rel: "noopener", textContent: s.source }), ` ${s.kind}`)))),
      el("p", { className: "note", textContent: "This helps you ask better questions. Your doctor may have good reasons for a different plan, and can explain them." }));
  }
  if (r.responses.length && codes().some((c) => status.symptoms[c]?.topic !== "context") && !window.unheardLocal) out.push(shareBox());
  $("#result").replaceChildren(...out);
}
function shareBox() {
  const box = el("div", { className: "share" }, el("h2", { textContent: "Help show the pattern" }), el("p", { textContent: "If you agree, we store three things: your symptom types, the kind of response, and how long you’ve waited. Never your words, name, location or the date." }));
  if (S.result.shared) { box.append(el("p", { textContent: "Shared. Thank you. “Delete my data” removes it at any time." })); return box; }
  const wait = el("select", { ariaLabel: "How long have you been looking for answers?" }, ...[["", "How long have you waited?"], ["under1", "Under a year"], ["1-3", "1 to 3 years"], ["4-6", "4 to 6 years"], ["7-10", "7 to 10 years"], ["over10", "Over 10 years"]].map(([v, t]) => el("option", { value: v, textContent: t })));
  const b = el("button", { className: "secondary", textContent: "I agree, share anonymously" });
  b.onclick = () => busy(b, "Sharing…", async () => { const { token } = await api("/api/contribute", { consent: true, symptoms: codes(), responses: S.result.responses, wait: wait.value }); S.tokens.push(token); S.result.shared = true; save(); box.replaceWith(shareBox()); });
  box.append(el("div", { className: "row" }, wait, b)); return box;
}

// ---------- reveal ----------
const tip = $("#tip");
function bars(title, sub, rows, value, unit, max, hint, wide) {
  return el("figure", { className: "chart" + (wide ? " wide" : "") }, el("figcaption", {}, title, el("small", { textContent: sub })), ...rows.map((r) => {
    const fill = el("i"); fill.style.width = `${(100 * r[value]) / max}%`;
    const b = el("div", { className: "bar" }, el("span", { textContent: r.label }), el("span", { className: "track" }, fill, el("em", { textContent: `${r[value]}${unit}` })));
    b.onmousemove = (e) => { tip.hidden = false; tip.textContent = hint(r); tip.style.left = Math.min(e.clientX + 14, innerWidth - 290) + "px"; tip.style.top = e.clientY + 16 + "px"; }; b.onmouseleave = () => { tip.hidden = true; }; return b;
  }));
}
let turn = 0;
async function reveal() {
  const mine = ++turn, dash = $("#dash"), src = $("#src").value;
  let d; try { d = await api(`/api/reveal?source=${src}&topic=${$("#topic").value}`); } catch (e) { dash.replaceChildren(el("p", { className: "error", textContent: e.message })); return; }
  if (mine !== turn) return;
  const banner = src === "synthetic" && el("p", { className: "banner", textContent: "Synthetic demo data. We generated these 600 records to show how this page works. They are not real patients, and the percentages are not findings." });
  if (!d.enough) { dash.replaceChildren(el("p", { className: "banner", textContent: "Not enough people have shared yet. We show results only for groups of five or more, so nobody can be picked out." })); return; }
  const table = el("table", {}, el("tr", {}, ...["Symptom", "Records", "Dismissed", "Median wait (years)"].map((t) => el("th", { textContent: t }))), ...d.bySymptom.map((r) => el("tr", {}, ...[r.label, r.n, `${r.dismissed}%`, r.wait].map((t) => el("td", { textContent: t })))));
  const waits = [...d.bySymptom].sort((a, b) => b.wait - a.wait);
  const top = waits.length > 8 ? ", eight highest" : "";
  dash.replaceChildren(...[banner, el("div", { className: "stats" }, el("div", {}, el("b", { textContent: `${d.dismissed}%` }), el("span", { textContent: "left without a test or referral" })), el("div", { className: "small" }, el("b", { textContent: `${d.wait} years` }), el("span", { textContent: "median wait for answers" })), el("div", { className: "small" }, el("b", { textContent: d.n }), el("span", { textContent: src === "synthetic" ? "synthetic records" : "people" }))),
    el("div", { className: "charts" },
      bars("Which symptoms are dismissed most", `Share with no test or referral${top}`, d.bySymptom.slice(0, 8), "dismissed", "%", 100, (r) => `${r.label}: ${r.dismissed}% dismissed, ${r.n} records`),
      bars("How long women wait", `Median years looking for answers${top}`, waits.slice(0, 8), "wait", " yrs", Math.max(...waits.map((r) => r.wait), 1), (r) => `${r.label}: ${r.wait} years median, ${r.n} records`),
      bars("What they were told", "Share of all records; some heard more than one", d.byResponse, "share", "%", 100, (r) => `${r.label}: ${r.share}%, ${r.n} records`, true)),
    el("details", {}, el("summary", { textContent: "View as table" }), table)].filter(Boolean));
}
if (window.unheardLocal) $("#src").closest("label").hidden = true; // no shared server on the phone
$("#src").onchange = $("#topic").onchange = reveal;

// ---------- delete ----------
$("#wipe").onclick = $("#wipe2").onclick = async () => {
  if (!confirm("Delete your story, your brief and anything you shared?")) return;
  const left = [];
  for (const token of S.tokens) try { await api("/api/withdraw", { token }); } catch { left.push(token); }
  if (left.length) { S.tokens = left; save(); alert("We couldn’t reach the server to remove what you shared, so nothing else was deleted. Please try again."); return; }
  try { localStorage.removeItem(KEY); } catch { /* nothing stored */ }
  await phone?.forget?.();
  history.replaceState(null, "", "#speak"); location.reload();
};

try { status = await api("/api/status"); } catch (e) { $("#recnote").textContent = e.message; }
$("#privacy").textContent = phone ? (status.ai ? "Your story, visits and diary stay on this phone. To use AI, your words and recordings are sent to Groq." : "AI is off. Everything stays on this phone. Add a Groq key in the menu to use voice and other languages.") : status.ai
  ? "Your story stays in this browser. To write your brief, your words or recording are sent to our AI provider, Groq. We don’t keep them on our server. The same goes for appointments and questions to your record."
  : "AI is off. Your story stays in this browser and our server, which doesn’t keep it. If you record, your browser’s speech service may process the audio.";
if (phone) {
  $("#keyform").hidden = false; $("#keynote").textContent = status.ai ? "AI is on." : "AI is off. Swara is using its built-in phrase list.";
  $("#keyform").onsubmit = async (e) => { e.preventDefault(); const k = $("#key").value.trim(); if (k && !/^gsk_\w{20,}$/.test(k)) { $("#keynote").textContent = "That doesn’t look like a Groq key. It starts with gsk_."; return; } await phone.setKey(k); location.reload(); };
}
$("#aistate").textContent = status.ai ? "AI is on" : "AI is off";
renderChips();
if (S.brief) { renderBrief(); $("#said").value = S.said; renderResult(); alerts((S.result ?? S.brief).flags); }
go();
