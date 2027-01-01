import { randomBytes, createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { symptomCodes } from "./summary.js";
import { RESPONSES } from "./symptoms.js";

const WAITS = { "under1": 0.5, "1-3": 2, "4-6": 5, "7-10": 8.5, "over10": 12 };
const hash = (t) => createHash("sha256").update(t).digest("hex");

export function openStore(path) {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS contributions (token_hash TEXT PRIMARY KEY, symptoms TEXT NOT NULL, responses TEXT NOT NULL, wait TEXT NOT NULL)");
  return {
    add({ symptoms, responses, wait }) {
      const s = [...new Set(Array.isArray(symptoms) ? symptoms : [])].filter((c) => symptomCodes.includes(c)).sort();
      const r = [...new Set(Array.isArray(responses) ? responses : [])].filter((c) => c in RESPONSES).sort();
      if (!s.length || !r.length || !Object.hasOwn(WAITS, wait)) return null;
      const token = randomBytes(24).toString("base64url");
      db.prepare("INSERT INTO contributions VALUES (?,?,?,?)").run(hash(token), JSON.stringify(s), JSON.stringify(r), wait);
      return token;
    },
    remove: (token) => db.prepare("DELETE FROM contributions WHERE token_hash=?").run(hash(String(token))).changes > 0,
    rows: () => db.prepare("SELECT symptoms,responses,wait FROM contributions").all().map((x) => ({ symptoms: JSON.parse(x.symptoms), responses: JSON.parse(x.responses), wait: WAITS[x.wait] })),
    close: () => db.close(),
  };
}
