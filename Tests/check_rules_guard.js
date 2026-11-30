/* Standing guard check: rules/*.js must stay pure (Step 14 code analysis, must-fix 2).
   Run from the repo folder:  node Tests/check_rules_guard.js
   Pass/fail check (no snapshot file). Registered in tools/baseline.js.

   Scans every rules/*.js file (except the built rules.bundle.js) for:
     R1: forbidden tokens (Math.random, Date.now, new Date, document., window., setTimeout, setInterval)
     R2: import/export lines that break tools/build-rules.js (must be single-line:
         import { A, B } from "./x.js";   or   export { Name };)
   Known pre-existing exceptions live in the exact-line ALLOWLIST below with a one-line reason.
   New rule code must not add Math.random, Date.now, timers, or DOM (see CLAUDE.md Screen State Rule). */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const RULES_DIR = path.join(ROOT, "rules");

/* Exact-line allowlist (trimmed line content), each with a one-line reason.
   Pre-existing seeded-default and clock-injector lines documented in docs/code-analysis.md Area 5. */
const ALLOWLIST = [
  { file: "Game.js", line: "constructor({ teams, rng = Math.random, host = false, attendance = {}, clock = () => Date.now(), hooks = {} }) {", reason: "Default rng/clock injectors; Game callers pass a seeded Rng and controlled clock." },
  { file: "Game.js", line: "static fromJSON(data, { clock = () => Date.now(), hooks = {}, tick = true } = {}) {", reason: "Default live wall-clock injector on fromJSON; tests and the actor override it." },
  { file: "Player.js", line: "markActive(now = Date.now()) { this.lastActivity = now; }", reason: "Pre-existing default timestamp (Area 5 finding; Game forwards its own clock)." },
  { file: "Rng.js", line: "static randomSeed() { return (Date.now() ^ Math.floor(Math.random() * 4294967296)) | 0; }", reason: "One-time initial seed generator; all gameplay draws use the saved seeded Rng." },
  { file: "Timer.js", line: "constructor({ clock = () => Date.now(), durations = {}, getPhase, onStart = null, onClose }) {", reason: "Default live wall-clock injector on Timer; Game always forwards its own clock." },
  { file: "Trial.js", line: "constructor(rng = Math.random) {", reason: "Pre-existing default rng on the Trial base class (Area 5 finding)." },
  { file: "Vote.js", line: "constructor(teams, rng = Math.random, canBeRanked = null) {", reason: "Pre-existing default rng on Vote (Area 5 finding); Game passes a seeded Rng." },
  { file: "bots.js", line: "soloGame({ me, myTeam, others, rng = Math.random, hooks = {} }) {", reason: "Pre-existing default rng on the solo bootstrap (Area 5 finding)." },
];

const FORBIDDEN = [
  { rule: "R1", token: "Math.random", re: /Math\.random/ },
  { rule: "R1", token: "Date.now", re: /Date\.now/ },
  { rule: "R1", token: "new Date", re: /new\s+Date\b/ },
  { rule: "R1", token: "document.", re: /\bdocument\s*\./ },
  { rule: "R1", token: "window.", re: /\bwindow\s*\./ },
  { rule: "R1", token: "setTimeout", re: /\bsetTimeout\b/ },
  { rule: "R1", token: "setInterval", re: /\bsetInterval\b/ },
];

const IMPORT_LINE = /^import \{ [\w, ]+ \} from "\.\/\w+\.js";$/;
const EXPORT_LINE = /^export \{ \w+ \};$/;
const REEXPORT_LINE = /^export \{ \w+ \} from "\.\/\w+\.js";$/;

/* Masks block comments (content -> spaces, newlines kept) and strips // line comments.
   rules/ strings contain no "//" sequences, so line stripping is safe here. */
function maskComments(src) {
  return src
    .replace(/\r\n/g, "\n")
    .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, " "))
    .split("\n")
    .map(line => {
      const at = line.indexOf("//");
      return at === -1 ? line : line.slice(0, at);
    });
}

function scanRulesSource(file, src) {
  const allow = new Set(ALLOWLIST.filter(a => a.file === file).map(a => a.line));
  const hits = [];
  const lines = maskComments(src);
  lines.forEach((raw, i) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (/^(import|export)\b/.test(trimmed)) {
      if (!IMPORT_LINE.test(raw) && !EXPORT_LINE.test(raw) && !REEXPORT_LINE.test(raw)) {
        hits.push({ rule: "R2", line: i + 1, detail: "import/export must be a single line in build-rules.js form" });
      }
      return;
    }
    for (const f of FORBIDDEN) {
      if (f.re.test(raw) && !allow.has(trimmed)) {
        hits.push({ rule: f.rule, line: i + 1, detail: f.token + " in rules/ (no Math.random, Date.now, timers, or DOM in rules)" });
      }
    }
  });
  return hits;
}

let pass = 0;
let fail = 0;
function ok(name, cond, info) {
  console.log((cond ? "PASS  " : "FAIL  ") + name + (info !== undefined ? "  -> " + info : ""));
  if (cond) pass++;
  else fail++;
}

/* ---------- 1. Scan every rules/*.js file except the built bundle ---------- */
const files = fs.readdirSync(RULES_DIR, { withFileTypes: true })
  .filter(d => d.isFile() && d.name.endsWith(".js") && d.name !== "rules.bundle.js")
  .map(d => d.name)
  .sort();

ok("rules/*.js files discovered", files.length > 0, files.length + " files");

for (const file of files) {
  const src = fs.readFileSync(path.join(RULES_DIR, file), "utf8");
  const hits = scanRulesSource(file, src);
  const summary = hits.length ? hits.map(h => `${h.rule} L${h.line}: ${h.detail}`).join("; ") : "clean";
  ok(`rules guard clean: rules/${file}`, hits.length === 0, summary);
}

/* ---------- 2. Allowlist entries must still match a live line (no stale entries) ---------- */
for (const a of ALLOWLIST) {
  const full = path.join(RULES_DIR, a.file);
  const live = fs.existsSync(full) && fs.readFileSync(full, "utf8").split("\n").some(l => l.trim() === a.line);
  ok(`allowlist live: ${a.file} (${a.reason.slice(0, 40)}...)`, live);
}

/* ---------- 3. In-memory proof: bad samples fail, good samples pass ---------- */
const PROOF_SAMPLES = [
  { name: "proof R1 bad (Math.random in a rule)", expected: 1, code: `function draw() { return Math.random(); }` },
  { name: "proof R1 bad (setTimeout in a rule)", expected: 1, code: `setTimeout(() => close(), 1000);` },
  { name: "proof R1 bad (DOM in a rule)", expected: 2, code: `const el = document.querySelector("#x"); window.scrollTo(0, 0);` },
  { name: "proof R2 bad (multi-line import)", expected: 1, code: `import {\n  Rng\n} from "./Rng.js";` },
  { name: "proof R2 bad (leading-space import)", expected: 1, code: `  import { Rng } from "./Rng.js";` },
  { name: "proof good (comment mention of Math.random)", expected: 0, code: `/* deterministic mix, no Math.random draws */` },
  { name: "proof good (gift window copy in a string)", expected: 0, code: `const msg = "A gift can save you before the gift window closes.";` },
  { name: "proof good (single-line import and export)", expected: 0, code: `import { Rng } from "./Rng.js";\nexport { Thing };` },
];

for (const sample of PROOF_SAMPLES) {
  const hits = scanRulesSource("proof.js", sample.code);
  ok(sample.name, hits.length === sample.expected, hits.length + " hits");
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
