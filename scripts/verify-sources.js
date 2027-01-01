// Checks that every guideline quote still appears word for word in its published source. Needs internet.
import { GUIDELINES } from "../lib/challenge.js";
const norm = (s) => s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&#8217;|&rsquo;|’/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").toLowerCase();
// Journal pages block scripts, so PMC articles are read through Europe PMC's open API.
const fetchable = (u) => { const m = /PMC\d+/.exec(u); return m ? `https://www.ebi.ac.uk/europepmc/webservices/rest/${m[0]}/fullTextXML` : u; };
const pages = new Map(await Promise.all([...new Set(GUIDELINES.map((g) => g.url))].map(async (u) => {
  try { const r = await fetch(fetchable(u), { signal: AbortSignal.timeout(45_000) }); return [u, r.ok ? norm(await r.text()) : null]; } catch { return [u, null]; }
})));
let bad = 0;
for (const g of GUIDELINES) { const p = pages.get(g.url), ok = p?.includes(norm(g.quote)); if (!ok) bad++; console.log(ok ? "ok      " : p ? "MISSING " : "NO PAGE ", g.id); }
process.exitCode = bad ? 1 : 0;
