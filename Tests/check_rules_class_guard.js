/* Standing guard check: block new instanceof checks and class-name checks in rules/*.js.
   Base44's actor bundler renames classes, which once broke instanceof checks (commit 52c7bcc).
   Run from the repo folder:  node Tests/check_rules_class_guard.js
   Pass/fail check (no snapshot file). Registered in tools/baseline.js.

   Scans every rules/*.js file (except the built rules.bundle.js) after stripping comments:
     - instanceof (auto-allows built-ins Set, Map, Array, Error, Date, RegExp, and
       the safe pattern "Trial.X && <expr> instanceof Trial.X" with matching X)
     - .constructor.name
     - .constructor followed by ===, !==, ==, or !=
     - Capitalized identifier followed by .name (example: C.name)
   Pre-existing exceptions live in ALLOWLIST below with expected counts (no line numbers). */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const RULES_DIR = path.join(ROOT, "rules");

const BUILTINS = new Set(["Set", "Map", "Array", "Error", "Date", "RegExp"]);
const SAFE_GUIDE =
  "Follow the 52c7bcc pattern in CLAUDE.md (explicit string name on register + guarded Trial.X && expr instanceof Trial.X), or get Ben's OK for an allowlist entry.";

/* Pre-existing RULES-CLASS lines and Trial.register fallback (61 entries covering 64 live lines).
   No line numbers; matched by file + trimmed code text + count. */
const ALLOWLIST = [
  // bots.js (3 entries, 3 lines)
  { file: "bots.js", count: 1, line: "if (game.round.trial instanceof Trial.JudgedTrial) {", reason: "Pre-existing unguarded instanceof check." },
  { file: "bots.js", count: 1, line: "if (!(trial instanceof Trial.SplitBriefTrial) || !trial.dealt || trial.ranking) return;", reason: "Pre-existing unguarded instanceof check." },
  { file: "bots.js", count: 1, line: "if (!(trial instanceof Trial.MirrorTrial) || trial.ranking) return;", reason: "Pre-existing unguarded instanceof check." },

  // CharacterType.js (1 entry, 1 line)
  { file: "CharacterType.js", count: 1, line: "if (key instanceof CharacterType) return key;", reason: "Pre-existing unguarded instanceof check." },

  // Game.js (54 entries, 57 lines)
  { file: "Game.js", count: 1, line: "if (t instanceof Trial.SopTrial && !this.didRun(\"runTrial\")) return \"sop\";", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (t instanceof Trial.SplitBriefTrial && !this.didRun(\"runTrial\")) return \"splitBrief\";", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (t instanceof Trial.MirrorTrial && !this.didRun(\"runTrial\")) {", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (t instanceof Trial.JudgedTrial && t.writing === \"open\") return \"writing\";", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (t instanceof Trial.SplitBriefTrial && !t.twistFired && t.twistDeadline != null) {", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 2, line: "if (!(t instanceof Trial.SplitBriefTrial)) return;", reason: "Pre-existing unguarded instanceof check (2 occurrences)." },
  { file: "Game.js", count: 1, line: "if (!(t instanceof Trial.SplitBriefTrial)) return false;", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "return this.round.trial instanceof Trial.AutoTrial ? \"trialRun\" : null;", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (step === \"trial\" && this.round.trial instanceof Trial.SplitBriefTrial) {", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (step === \"trial\" && this.round.trial instanceof Trial.MirrorTrial) {", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (step === \"trial\" && this.round.trial instanceof Trial.JudgedTrial && !this.host) {", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (this.step === \"trial\" && trial instanceof Trial.SplitBriefTrial) {", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (this.step === \"trial\" && trial instanceof Trial.MirrorTrial) {", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (t instanceof Trial.MirrorTrial) {", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "} else if (t instanceof Trial.SopTrial) {", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "} else if (t instanceof Trial.SplitBriefTrial) {", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "} else if (t instanceof Trial.JudgedTrial) {", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (!(this.round.trial instanceof Trial.SopTrial)) throw new Error(\"This level has no SOP.\");", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "return this.round && this.round.trial instanceof Trial.SopTrial", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "sopOrder() { return this.round && this.round.trial instanceof Trial.SopTrial ? this.round.trial.pileOrder(this.round.n) : []; }", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (t instanceof Trial.SopTrial && t.isSubmitted(team)) return true;", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (t instanceof Trial.SopTrial && t.timedOutRecorded) return t.isTimedOut(team);", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 2, line: "(!(this.round.trial instanceof Trial.SopTrial) ? \"This level has no SOP.\" : null) ||", reason: "Pre-existing unguarded instanceof check (2 occurrences)." },
  { file: "Game.js", count: 1, line: "if (!(this.round && this.round.trial instanceof Trial.SopTrial)) return false;", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (!(this.round.trial instanceof Trial.SplitBriefTrial)) throw new Error(\"This level has no Split Brief.\");", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "return this.wrongStep(\"trial\") || (!(this.round.trial instanceof Trial.SplitBriefTrial) ? \"This level has no Split Brief.\" : null);", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (!(t instanceof Trial.SplitBriefTrial)) return null;", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "return this.wrongStep(\"trial\") || (!(this.round.trial instanceof Trial.MirrorTrial) ? \"This level has no Mirror trial.\" : null);", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (!(t instanceof Trial.MirrorTrial) || t.phase !== \"lobby\") return null;", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 2, line: "if (!(t instanceof Trial.MirrorTrial)) return null;", reason: "Pre-existing unguarded instanceof check (2 occurrences)." },
  { file: "Game.js", count: 1, line: "this.round.trial instanceof Trial.MirrorTrial &&", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (!(t instanceof Trial.MirrorTrial) || t.phase !== \"showtime\" || !this._allHumanMirrorTeamsDone(t)) return false;", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (!(t instanceof Trial.MirrorTrial)) return res;", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (!(this.round.trial instanceof Trial.MirrorTrial)) throw new Error(\"This level has no Mirror trial.\");", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "return t instanceof Trial.MirrorTrial ? t.attentionFor(teamOrId, this.mirrorShowtimeSecondsLeft(now)) : null;", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "return t instanceof Trial.MirrorTrial ? t.scoreFor(teamOrId, this.mirrorShowtimeSecondsLeft(now)) : null;", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "mirrorPhase() { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.phase : null; }", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "mirrorLobbyTeam(teamOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.lobbyTeamState(teamOrId) : null; }", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "mirrorLobbyCursorStart(playerOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.lobbyCursorStart(playerOrId) : null; }", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "mirrorCrew(teamOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.crewFor(teamOrId) : null; }", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "mirrorSetupSlots(teamOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.setupSlots(teamOrId) : []; }", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "mirrorRole(playerOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.roleOf(playerOrId) : null; }", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "mirrorFailReason(teamOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.failReasonOf(teamOrId) : null; }", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "mirrorSetupTeam(teamOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.setupTeamState(teamOrId) : null; }", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "mirrorDanceTeam(teamOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.danceTeamState(teamOrId) : null; }", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "mirrorDanceView(playerOrId, now = this.now()) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.danceViewFor(playerOrId, now) : null; }", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "const isSop = trial instanceof Trial.SopTrial;", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "const isSplit = trial instanceof Trial.SplitBriefTrial;", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (!(this.round.trial instanceof Trial.JudgedTrial)) throw new Error(\"This level is not judged.\");", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "return this.round && this.round.trial instanceof Trial.JudgedTrial", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (!(jt instanceof Trial.JudgedTrial) || !jt.vote || jt.ranking) return false;", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "(!(this.round.trial instanceof Trial.JudgedTrial) ? \"This level is not judged.\" : null);", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (!(jt instanceof Trial.JudgedTrial)) return null;", reason: "Pre-existing unguarded instanceof check." },
  { file: "Game.js", count: 1, line: "if (g.round.trial instanceof Trial.SplitBriefTrial) g._wireSplitBrief(g.round.trial);", reason: "Pre-existing unguarded instanceof check." },

  // MirrorParts.js (1 entry, 1 line)
  { file: "MirrorParts.js", count: 1, line: "if (source instanceof SetupCrew) {", reason: "Pre-existing unguarded instanceof check." },

  // Team.js (1 entry, 1 line)
  { file: "Team.js", count: 1, line: "if (h instanceof Player) {", reason: "Pre-existing unguarded instanceof check." },

  // Trial.js (1 entry, 1 line)
  { file: "Trial.js", count: 1, line: "static register(kind, C, name = C.name) {", reason: "Fallback C.name default on Trial.register from commit 52c7bcc; callers pass explicit name." },
];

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

function findLineViolations(trimmed) {
  const reasons = [];

  for (const m of trimmed.matchAll(/\binstanceof\b/g)) {
    const after = trimmed.slice(m.index + m[0].length);
    const rhsMatch = after.match(/^\s+([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)/);
    const rhs = rhsMatch ? rhsMatch[1] : null;
    if (rhs && BUILTINS.has(rhs)) continue;

    const trialMatch = rhs && rhs.match(/^Trial\.([A-Za-z_$][\w$]*)$/);
    if (trialMatch) {
      const cls = trialMatch[1];
      const before = trimmed.slice(0, m.index);
      const guardMatch = before.match(/\bTrial\.([A-Za-z_$][\w$]*)\s*&&\s*[A-Za-z_$][\w$.\[\]]*\s+$/);
      if (guardMatch) {
        if (guardMatch[1] === cls) continue;
        reasons.push(`mismatched instanceof guard (Trial.${guardMatch[1]} vs ${rhs})`);
        continue;
      }
    }
    reasons.push(`unguarded instanceof (${rhs || "expression"})`);
  }

  if (/\.constructor\s*\.\s*name\b/.test(trimmed)) {
    reasons.push(".constructor.name check");
  }
  if (/\.constructor\s*(?:===|!==|==|!=)/.test(trimmed)) {
    reasons.push(".constructor equality check");
  }
  for (const m of trimmed.matchAll(/\b([A-Z][A-Za-z0-9_$]*)\s*\.\s*name\b/g)) {
    reasons.push(`class-name check (${m[1]}.name)`);
  }

  return reasons;
}

function formatFailure(file, lineNum, reason, trimmed) {
  return `rules/${file} L${lineNum}: ${reason} | ${trimmed} | ${SAFE_GUIDE}`;
}

function scanRulesSource(file, src, allowlist = ALLOWLIST) {
  const byLine = new Map();
  for (const entry of allowlist) {
    if (entry.file !== file) continue;
    byLine.set(entry.line, { entry, seen: 0 });
  }

  const hits = [];
  const lines = maskComments(src);
  lines.forEach((raw, i) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const reasons = findLineViolations(trimmed);
    if (reasons.length === 0) return;

    const tracked = byLine.get(trimmed);
    if (tracked) {
      tracked.seen++;
      if (tracked.seen <= tracked.entry.count) return;
      hits.push({
        line: i + 1,
        code: trimmed,
        reason: `exceeds allowlist count ${tracked.entry.count}`,
        message: formatFailure(file, i + 1, `exceeds allowlist count ${tracked.entry.count}`, trimmed),
      });
      return;
    }

    for (const reason of reasons) {
      hits.push({
        line: i + 1,
        code: trimmed,
        reason,
        message: formatFailure(file, i + 1, reason, trimmed),
      });
    }
  });

  return { hits, tracked: byLine };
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

const seenByEntry = new Map();
for (const file of files) {
  const src = fs.readFileSync(path.join(RULES_DIR, file), "utf8");
  const { hits, tracked } = scanRulesSource(file, src);
  for (const rec of tracked.values()) {
    seenByEntry.set(rec.entry, rec.seen);
  }
  const summary = hits.length ? hits.map(h => h.message).join("; ") : "clean";
  ok(`rules class guard clean: rules/${file}`, hits.length === 0, summary);
}

/* ---------- 2. Allowlist entries must match exact expected counts (no stale or excess entries) ---------- */
for (const a of ALLOWLIST) {
  const seen = seenByEntry.has(a) ? seenByEntry.get(a) : 0;
  let info = `${seen}/${a.count}`;
  if (seen < a.count) {
    info = `stale entry (expected ${a.count}, found ${seen}); remove entry or lower count and get Ben's OK | ${a.line}`;
  } else if (seen > a.count) {
    info = `excess matches (expected ${a.count}, found ${seen}) | ${a.line}`;
  }
  ok(`allowlist count exact: ${a.file} (${a.line.slice(0, 45)})`, seen === a.count, info);
}

/* ---------- 3. In-memory self-checks: planted bad lines fail, safe/allowed lines pass ---------- */
const PROOF_SAMPLES = [
  { name: "proof bad: unguarded instanceof", expected: 1, code: `if (t instanceof Trial.FooTrial) return 1;` },
  { name: "proof bad: mismatched Trial guard", expected: 1, code: `if (Trial.A && t instanceof Trial.B) return 1;` },
  { name: "proof bad: .constructor.name", expected: 1, code: `if (x.constructor.name === 'Foo') return 1;` },
  { name: "proof bad: .constructor ===", expected: 1, code: `if (x.constructor === Foo) return 1;` },
  { name: "proof bad: capitalized .name", expected: 1, code: `const n = Foo.name;` },
  { name: "proof good: guarded Trial.FooTrial", expected: 0, code: `if (Trial.FooTrial && t instanceof Trial.FooTrial) return 1;` },
  { name: "proof good: built-in Set", expected: 0, code: `if (s instanceof Set) return 1;` },
  { name: "proof good: lowercase player.name", expected: 0, code: `const n = player.name;` },
];

for (const sample of PROOF_SAMPLES) {
  const { hits } = scanRulesSource("proof.js", sample.code, []);
  ok(sample.name, hits.length === sample.expected, hits.length + " hits");
}

const msgCheck = scanRulesSource("proof.js", `if (t instanceof Trial.FooTrial) return 1;`, []).hits;
ok(
  "proof message names file, line, code, and 52c7bcc",
  msgCheck.length === 1 &&
    msgCheck[0].message.includes("rules/proof.js") &&
    msgCheck[0].message.includes("L1") &&
    msgCheck[0].message.includes("t instanceof Trial.FooTrial") &&
    msgCheck[0].message.includes("52c7bcc"),
  msgCheck[0] ? msgCheck[0].message : "no hit"
);

const dupAllow = [{ file: "proof.js", count: 1, line: "if (t instanceof Trial.FooTrial) return 1;", reason: "test" }];
const dupCheck = scanRulesSource("proof.js", "if (t instanceof Trial.FooTrial) return 1;\nif (t instanceof Trial.FooTrial) return 1;", dupAllow);
ok("proof count bad: duplicate copy exceeds count 1", dupCheck.hits.length === 1, dupCheck.hits.length + " hits");

const staleCheck = scanRulesSource("proof.js", "const ok = true;", dupAllow);
const staleRec = Array.from(staleCheck.tracked.values())[0];
ok("proof count bad: stale allowlist entry detected", !!staleRec && staleRec.seen < dupAllow[0].count, `seen=${staleRec ? staleRec.seen : -1}`);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
