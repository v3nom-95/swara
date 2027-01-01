import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { AiError, aiReady, transcribe } from "./lib/ai.js";
import { Bad, core } from "./lib/core.js";
import { openStore } from "./lib/reveal.js";
import { summarise, syntheticRows } from "./lib/summary.js";

const MAX_AUDIO = 20 * 1024 * 1024;
const LANGS = new Set(["en", "hi", "te", "ta", "kn", "ml", "mr", "bn", "gu", "pa", "ur", "es", "fr", "ar"]);
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml" };
const HEADERS = {
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-store",
  "content-security-policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};

async function body(req, limit) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > limit) throw new Bad("That is too large.", 413); chunks.push(c); }
  return Buffer.concat(chunks);
}
async function json(req) {
  if (!req.headers["content-type"]?.startsWith("application/json")) throw new Bad("Send JSON.", 415);
  let out; try { out = JSON.parse((await body(req, 100_000)).toString("utf8")); } catch (e) { throw e instanceof Bad ? e : new Bad("That request could not be read."); }
  if (!out || typeof out !== "object") throw new Bad("That request could not be read.");
  return out;
}
export function createApp({ dbPath, perMinute = 60 } = {}) {
  const store = openStore(dbPath);
  const hits = new Map();
  setInterval(() => hits.clear(), 60_000).unref();

  const routes = {
    "GET /api/status": () => core.status(),
    ...Object.fromEntries(["brief", "visit", "challenge", "ask", "translate"].map((name) => [`POST /api/${name}`, async (req) => core[name](await json(req))])),

    "POST /api/transcribe": async (req, url) => {
      if (!aiReady()) throw new Bad("Recording needs an AI key.", 503);
      const lang = url.searchParams.get("lang");
      const type = (req.headers["content-type"] ?? "").split(";")[0];
      if (!/^(audio|video)\/(webm|mp4|ogg|wav)$/.test(type)) throw new Bad("That audio type is not supported.", 415);
      const bytes = await body(req, MAX_AUDIO);
      if (bytes.length < 500) throw new Bad("That recording was empty. Please try again.");
      return { text: await transcribe(bytes, type, LANGS.has(lang) ? lang : null) };
    },

    "POST /api/contribute": async (req) => {
      const b = await json(req);
      if (b.consent !== true) throw new Bad("Nothing was shared, because consent was not given.");
      const token = store.add(b);
      if (!token) throw new Bad("Please choose how long you have been waiting.");
      return { token };
    },
    "POST /api/withdraw": async (req) => ({ removed: store.remove((await json(req)).token ?? "") }),

    "GET /api/reveal": (_req, url) => {
      const real = url.searchParams.get("source") === "real";
      return { source: real ? "real" : "synthetic", ...summarise(real ? store.rows() : syntheticRows(), url.searchParams.get("topic")) };
    },
  };

  const server = createServer(async (req, res) => {
    const send = (status, data, type = "application/json") => { res.writeHead(status, { ...HEADERS, "content-type": `${type}; charset=utf-8` }); res.end(type === "application/json" && !Buffer.isBuffer(data) ? JSON.stringify(data) : data); };
    try {
      const url = new URL(req.url, "http://localhost");
      const route = routes[`${req.method} ${url.pathname}`];
      if (route) {
        if (req.method === "POST") {
          const origin = req.headers.origin;
          if (origin && URL.parse(origin)?.host !== req.headers.host) throw new Bad("Not allowed.", 403);
          const ip = req.socket.remoteAddress, n = (hits.get(ip) ?? 0) + 1; hits.set(ip, n);
          if (n > perMinute) throw new Bad("Too many requests. Please wait a minute.", 429);
        }
        return send(200, await route(req, url));
      }
      if (req.method !== "GET" || url.pathname.startsWith("/api/")) return send(404, { error: "Not found" });
      const name = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      if (!/^[a-z0-9-]+\.[a-z]+$/.test(name)) return send(404, { error: "Not found" });
      const file = await readFile(new URL(`./public/${name}`, import.meta.url)).catch(() => null);
      return file ? send(200, file, TYPES[extname(name)] ?? "application/octet-stream") : send(404, { error: "Not found" });
    } catch (e) {
      const known = e instanceof Bad || e instanceof AiError;
      if (!known) console.error("[swara]", e.name, e.message.slice(0, 200)); // never log her words
      if (!res.headersSent) send(e.status ?? (known ? 502 : 500), { error: known ? e.message : "Something went wrong. Please try again." });
    }
  });
  server.on("close", () => store.close());
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = fileURLToPath(new URL(".env", import.meta.url));
  if (existsSync(env)) process.loadEnvFile(env);
  const port = Number(process.env.PORT) || 4300;
  createApp({ dbPath: fileURLToPath(new URL("data/unheard.db", import.meta.url)) })
    .on("error", (e) => { console.error(e.code === "EADDRINUSE" ? `Port ${port} is already in use. Swara may already be running: stop it with Ctrl+C in its terminal, then start again.` : e.message); process.exit(1); })
    .listen(port, "127.0.0.1", () => console.log(`Swara is running at http://localhost:${port}  (AI ${aiReady() ? "on" : "off: add GROQ_API_KEY to .env"})`));
}
