// The phone's stand-in for the server: same rules, running on the device. Only AI calls leave the phone.
import { AiError, aiReady, transcribe } from "../lib/ai.js";
import { Bad, core } from "../lib/core.js";
import { summarise, syntheticRows } from "../lib/summary.js";

const N = window.UnheardNative;
window.unheardEnv = { GROQ_API_KEY: N.getKey() };
window.UnheardPhone = { setKey: (k) => N.setKey(k), forget: () => N.setKey(""), print: () => N.print(), keepOn: (on) => N.keepOn(on) };
window.unheardLocal = async (path, data) => {
  const url = new URL(path, location.origin), name = url.pathname.replace("/api/", "");
  try {
    if (name === "transcribe") {
      if (!aiReady()) throw new Bad("Recording needs an AI key.");
      if (data.size < 500) throw new Bad("That recording was empty. Please try again.");
      if (data.size > 24 * 1024 * 1024) throw new Bad("That recording is too long.");
      return { text: await transcribe(data, data.type, url.searchParams.get("lang") || null) };
    }
    if (name === "reveal") return { source: "synthetic", ...summarise(syntheticRows(), url.searchParams.get("topic")) };
    if (Object.hasOwn(core, name)) return await core[name](data ?? {});
    throw new Bad("That isn’t available in the phone app.");
  } catch (e) { if (e instanceof Bad || e instanceof AiError) throw e; console.error(e.name); throw new Error("Something went wrong. Please try again."); }
};
