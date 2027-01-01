// The body map. Each region adds a plain sentence to her story, so it goes through the same checks as her own words.
const R = {
  front: [["head", "head", "M100 8c18 0 27 13 27 31s-11 34-27 34-27-16-27-34S82 8 100 8z"], ["neck or jaw", "neck", "M88 75q12 6 24 0l3 17H85z"],
    ["chest", "chest", "M84 95h32q16 2 20 12l-5 47H69l-5-47q4-10 20-12z"], ["left arm", "left arm", "M140 109q12 5 15 24l9 66q3 14-5 16-7 1-10-11l-15-60z"], ["right arm", "right arm", "M60 109q-12 5-15 24l-9 66q-3 14 5 16 7 1 10-11l15-60z"],
    ["upper stomach", "upper", "M70 157h60l-3 32H73z"], ["lower abdomen", "lower", "M73 192h54l7 31H66z"], ["pelvis", "pelvis", "M65 226h70l4 21q-22 6-36 22h-6q-14-16-36-22z"],
    ["left leg", "left leg", "M139 251l-6 74-5 73q-1 11-10 11-8 0-8-11l-6-126q14-16 35-21z"], ["right leg", "right leg", "M61 251l6 74 5 73q1 11 10 11 8 0 8-11l6-126q-14-16-35-21z"]],
  back: [["head", "head", "M100 8c18 0 27 13 27 31s-11 34-27 34-27-16-27-34S82 8 100 8z"], ["neck or jaw", "neck", "M88 75q12 6 24 0l3 17H85z"],
    ["shoulders", "shoulders", "M84 95h32q16 2 20 12l-2 20H66l-2-20q4-10 20-12z"], ["upper back", "upper back", "M67 130h66l-4 38H71z"], ["lower back", "lower back", "M71 171h58l4 40H67z"], ["hips", "hips", "M66 214h68l6 33q-22 4-37 20h-6q-15-16-37-20z"],
    ["right arm", "arm1", "M140 109q12 5 15 24l9 66q3 14-5 16-7 1-10-11l-15-60z"], ["left arm", "arm2", "M60 109q-12 5-15 24l-9 66q-3 14 5 16 7 1 10-11l15-60z"],
    ["right leg", "leg1", "M139 251l-6 74-5 73q-1 11-10 11-8 0-8-11l-6-126q14-16 35-21z"], ["left leg", "leg2", "M61 251l6 74 5 73q1 11 10 11 8 0 8-11l6-126q-14-16-35-21z"]],
};
export function bodyMap(root, add) {
  root.innerHTML = `<div class="bodyhead"><h2>Where does it hurt?</h2><div class="seg" role="group" aria-label="View"><button type="button" data-v="front" aria-pressed="true">Front</button><button type="button" data-v="back" aria-pressed="false">Back</button></div></div><div class="bodyrow"><svg viewBox="25 0 150 418" role="group" aria-label="Body map"></svg><form class="howbad"><p class="where">Tap the spot</p><div class="level" hidden><label for="bodylevel">At its worst</label><output>5</output><input id="bodylevel" type="range" min="1" max="10" value="5"><div class="ends"><span>Mild</span><span>Worst</span></div><button class="secondary" type="submit">Add to my story</button></div></form></div>`;
  const svg = root.querySelector("svg"), range = root.querySelector("input"), out = root.querySelector("output"), where = root.querySelector(".where"), level = root.querySelector(".level"); let picked = null;
  const heat = () => { out.textContent = range.value; root.style.setProperty("--heat", `${25 + range.value * 7.5}%`); };
  const pick = (p, name) => { svg.querySelectorAll("path").forEach((x) => x.setAttribute("aria-pressed", x === p)); picked = name; where.textContent = name ? name[0].toUpperCase() + name.slice(1) : "Tap the spot"; level.hidden = !name; heat(); };
  const draw = (v) => {
    svg.replaceChildren(...R[v].map(([name, , d]) => { const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); p.setAttribute("tabindex", "0"); p.setAttribute("role", "button"); p.setAttribute("aria-label", name); p.setAttribute("aria-pressed", "false"); p.onclick = () => pick(p, name); p.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(p, name); } }; return p; }));
    root.querySelectorAll(".seg button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === v)); pick(null, null);
  };
  root.querySelectorAll(".seg button").forEach((b) => { b.onclick = () => draw(b.dataset.v); });
  range.oninput = heat;
  root.querySelector("form").onsubmit = (e) => { e.preventDefault(); if (!picked) return; const many = /s$/.test(picked); add(`My ${picked} hurt${many ? "" : "s"}, ${range.value} out of 10 at its worst.`); where.textContent = "Added. Tap another spot."; level.hidden = true; svg.querySelectorAll("path").forEach((x) => x.setAttribute("aria-pressed", "false")); picked = null; };
  draw("front");
}
