// Builds Swara.apk: npm run build (release) or npm run debug. Needs JDK 17 and the SDK in .sdk (see README).
import { build } from "esbuild";
import { execFileSync as run } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
process.chdir(import.meta.dirname);
const debug = process.argv.includes("--debug"), B = "build", T = ".sdk/build-tools/34.0.0", JAR = ".sdk/platforms/android-34/android.jar";
const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin") : "", J = (t) => (java ? join(java, t) : t), exe = (t) => join(T, process.platform === "win32" ? `${t}.exe` : t);
const sh = (c, a) => run(c, a, { stdio: ["ignore", "inherit", "inherit"] });
rmSync(B, { recursive: true, force: true }); mkdirSync(`${B}/assets`, { recursive: true }); mkdirSync(`${B}/classes`); mkdirSync(`${B}/gen`);

const data = { name: "data", setup: (b) => b.onLoad({ filter: /lib[\\/]data\.js$/ }, () => ({ loader: "js", contents: `export const GUIDELINES=${readFileSync("../data/guidelines.json", "utf8")};export const SYNTHETIC_CSV=${JSON.stringify(readFileSync("../data/synthetic.csv", "utf8"))};` })) };
await build({ stdin: { contents: 'import "./local.js"; import "../public/app.js";', resolveDir: process.cwd() }, absWorkingDir: process.cwd(), bundle: true, format: "esm", target: "chrome100", minify: !debug, charset: "utf8", outfile: `${B}/assets/app.js`, plugins: [data], logLevel: "warning" });
const csp = "default-src 'self'; connect-src https://api.groq.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'";
writeFileSync(`${B}/assets/index.html`, readFileSync("../public/index.html", "utf8").replace('<meta charset="utf-8">', `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">`));
for (const f of ["style.css", "favicon.svg"]) cpSync(`../public/${f}`, `${B}/assets/${f}`);
if (!existsSync(`${B}/assets/app.js`)) throw new Error("The app script is missing from the build.");
const bundle = readdirSync(`${B}/assets`).map((f) => readFileSync(`${B}/assets/${f}`, "utf8")).join("");
if (/gsk_[A-Za-z0-9]{20,}/.test(bundle)) throw new Error("An AI key is in the app bundle. Stopping.");

sh(exe("aapt2"), ["compile", "--dir", "android/res", "-o", `${B}/res.zip`]);
sh(exe("aapt2"), ["link", "-o", `${B}/base.apk`, "-I", JAR, "--manifest", "android/AndroidManifest.xml", "-A", `${B}/assets`, "--java", `${B}/gen`, "--min-sdk-version", "26", "--target-sdk-version", "34", "--version-code", "2", "--version-name", "1.1", ...(debug ? ["--debug-mode"] : []), `${B}/res.zip`]);
sh(J("javac"), ["-nowarn", "-source", "11", "-target", "11", "-Xlint:-options", "-classpath", JAR, "-d", `${B}/classes`, "android/src/app/unheard/MainActivity.java"]);
const classes = readdirSync(`${B}/classes/app/unheard`).map((f) => `${B}/classes/app/unheard/${f}`);
sh(J("java"), ["-cp", `${T}/lib/d8.jar`, "com.android.tools.r8.D8", "--release", "--min-api", "26", "--lib", JAR, "--output", B, ...classes]);
sh(J("jar"), ["uf", `${B}/base.apk`, "-C", B, "classes.dex"]);
sh(exe("zipalign"), ["-f", "-p", "4", `${B}/base.apk`, `${B}/aligned.apk`]);
// Keep this folder: updates only install over the old app if they are signed with the same key.
if (!existsSync("keystore/unheard.jks")) {
  mkdirSync("keystore", { recursive: true }); const pass = randomBytes(18).toString("base64url"); writeFileSync("keystore/password.txt", pass);
  sh(J("keytool"), ["-genkeypair", "-keystore", "keystore/unheard.jks", "-alias", "unheard", "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000", "-storepass", pass, "-keypass", pass, "-dname", "CN=Swara"]);
}
const out = debug ? `${B}/Swara-debug.apk` : "Swara.apk";
sh(J("java"), ["-jar", `${T}/lib/apksigner.jar`, "sign", "--ks", "keystore/unheard.jks", "--ks-pass", "file:keystore/password.txt", "--out", out, `${B}/aligned.apk`]);
sh(J("java"), ["-jar", `${T}/lib/apksigner.jar`, "verify", out]);
console.log(`Built mobile/${out}`);
