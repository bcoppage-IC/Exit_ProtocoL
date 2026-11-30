/* Puzzle proof for the Level 6 Bug Bash bank (rules/bugBashData.js).
   1. Shape: 14 puzzles (5 easy, 5 medium, 4 hard), 3 or 4 per language, every difficulty in every language;
      a valid, clickable bug token; exactly 1 correct choice out of 3; one-line why note.
   2. Beginner concepts only: no class, async, await, =>, import, this, or [... for ...].
   3. JavaScript: the broken code throws the stated error in node; the correct fix runs clean;
      each wrong fix still throws.
   4. Python: the same with python (if python is not on PATH, says so and runs nothing).
   5. HTML and CSS: simple rules. HTML: every tag well formed, known tag names, open and close
      tags balance, attributes are allowed on their tag. CSS: braces balance, every declaration is "known-property: value;", the
      selector matches the puzzle's markup. Broken and wrong versions must fail; the fix must pass.
   Run from the repo folder:  node Tests/check_bug_bash_bank.js */
const { spawnSync } = require("child_process");
const EP = require("../rules/index.js");
const { BUG_BASH } = EP;
const PUZZLES = BUG_BASH.PUZZLES;

let pass = 0, fail = 0;
function expect(label, ok, detail) {
  console.log((ok ? "PASS  " : "FAIL  ") + label + (detail !== undefined ? "  -> " + detail : ""));
  ok ? pass++ : fail++;
}
const isSpace = t => /^\s+$/.test(t);
const codeOf = p => p.tokens.join("");
const withFix = (p, code) => p.tokens.map((t, i) => (i === p.bug ? code : t)).join("");
const errorLine = p => p.error.split("\n").pop();               // the last line: "Type: message"
const errorType = p => errorLine(p).split(":")[0].trim();

/* ----- 1. Shape ----- */
console.log("-- 1. Bank shape");
expect("14 puzzles", PUZZLES.length === 14, PUZZLES.length);
const langs = ["html", "css", "python", "javascript"], diffs = ["easy", "medium", "hard"];
const countOf = (key, val) => PUZZLES.filter(p => p[key] === val).length;
expect("3 or 4 puzzles per language", langs.every(l => countOf("language", l) >= 3 && countOf("language", l) <= 4), langs.map(l => l + " " + countOf("language", l)).join(", "));
expect("5 easy, 5 medium and 4 hard", countOf("difficulty", "easy") === 5 && countOf("difficulty", "medium") === 5 && countOf("difficulty", "hard") === 4, diffs.map(d => d + " " + countOf("difficulty", d)).join(", "));
expect("each language has at least one easy, one medium and one hard", langs.every(l => diffs.every(d => PUZZLES.some(p => p.language === l && p.difficulty === d))));
expect("enough puzzles for every series slot (2 easy, 2 medium, 1 hard)", BUG_BASH.SERIES.every(d => countOf("difficulty", d) >= BUG_BASH.SERIES.filter(x => x === d).length));
expect("ids are unique", new Set(PUZZLES.map(p => p.id)).size === PUZZLES.length);
expect("every bug index points at a clickable (not blank) token",
  PUZZLES.every(p => Number.isInteger(p.bug) && p.bug >= 0 && p.bug < p.tokens.length && !isSpace(p.tokens[p.bug])),
  PUZZLES.filter(p => !(p.bug >= 0 && p.bug < p.tokens.length) || isSpace(p.tokens[p.bug] || " ")).map(p => p.id).join(",") || "all ok");
expect("1 or 2 lines of code each", PUZZLES.every(p => codeOf(p).split("\n").length <= 2));
expect("exactly 3 choices with exactly 1 marked correct and no duplicates",
  PUZZLES.every(p => p.choices.length === BUG_BASH.CHOICES && Number.isInteger(p.correct) && p.correct >= 0 && p.correct < p.choices.length &&
    new Set(p.choices.map(c => c.code)).size === 3 && p.choices.every(c => c.code !== p.tokens[p.bug])));
expect("every puzzle has an error message and a one-sentence why note",
  PUZZLES.every(p => typeof p.error === "string" && p.error.length > 0 && typeof p.why === "string" && p.why.length > 0 && p.why.length <= 140 && !p.why.includes("\n")));
/* The message names the problem, never the fix: the fix text may appear only inside the broken token itself. */
const statesFix = p => p.error.includes(p.choices[p.correct].code) && !p.tokens[p.bug].includes(p.choices[p.correct].code);
expect("the error message never states the correct fix", !PUZZLES.some(statesFix), PUZZLES.filter(statesFix).map(p => p.id).join(",") || "none");

/* ----- 2. Beginner concepts only ----- */
console.log("-- 2. Beginner concepts only");
const banned = [/\bclass\b/, /\basync\b/, /\bawait\b/, /=>/, /\bimport\b/, /\bthis\b/, /\[[^\]]*\bfor\b[^\]]*\]/];
const offenders = PUZZLES.filter(p => [codeOf(p), ...p.choices.map(c => withFix(p, c.code))].some(src => banned.some(re => re.test(src))));
expect("no class, async, await, =>, import, this or list comprehension in any version", offenders.length === 0, offenders.map(p => p.id).join(",") || "none");

/* ----- 3. JavaScript: run it ----- */
console.log("-- 3. JavaScript runs in node");
function runNode(src) {
  const r = spawnSync(process.execPath, ["-e", src], { encoding: "utf8" });
  return { ok: r.status === 0, err: (r.stderr || "").split("\n").find(l => /^\w*Error:/.test(l)) || "" };
}
for (const p of PUZZLES.filter(x => x.language === "javascript")) {
  const broken = runNode(codeOf(p));
  expect(p.id + ": broken code throws the stated error", !broken.ok && broken.err.trim() === errorLine(p), broken.err.trim());
  const fixed = runNode(withFix(p, p.choices[p.correct].code));
  expect(p.id + ": the correct fix runs clean", fixed.ok, fixed.err || "no error");
  const wrong = p.choices.filter((c, i) => i !== p.correct).map(c => runNode(withFix(p, c.code)));
  expect(p.id + ": both wrong fixes still throw", wrong.every(w => !w.ok), wrong.map(w => w.err.split(":")[0]).join(", "));
}

/* ----- 4. Python: run it if python is here ----- */
console.log("-- 4. Python runs in python");
const pyCmd = ["python", "python3", "py"].find(c => { const r = spawnSync(c, ["-c", "print(1)"], { encoding: "utf8" }); return r.status === 0 && (r.stdout || "").trim() === "1"; });
if (!pyCmd) {
  console.log("NOTE  python is not on PATH: the Python puzzles were not run here (check them by review)");
} else {
  function runPy(src) {
    const r = spawnSync(pyCmd, ["-c", src], { encoding: "utf8" });
    const lines = (r.stderr || "").trim().split("\n");
    return { ok: r.status === 0, err: lines[lines.length - 1] || "", lineNo: ((r.stderr || "").match(/line (\d+)/g) || []).pop() || "" };
  }
  for (const p of PUZZLES.filter(x => x.language === "python")) {
    const broken = runPy(codeOf(p));
    /* Newer Python adds a "Did you mean" hint after the message; the game never shows it (it states the fix). */
    const shown = errorLine(p), stated = p.error.match(/line (\d+)/)[0];
    expect(p.id + ": broken code throws the stated error on the stated line",
      !broken.ok && broken.err.split(". Did you mean")[0].trim() === shown && broken.lineNo === stated, broken.err.split(". Did you mean")[0].trim() + " (" + broken.lineNo + ")");
    const fixed = runPy(withFix(p, p.choices[p.correct].code));
    expect(p.id + ": the correct fix runs clean", fixed.ok, fixed.err || "no error");
    const wrong = p.choices.filter((c, i) => i !== p.correct).map(c => runPy(withFix(p, c.code)));
    expect(p.id + ": both wrong fixes still throw", wrong.every(w => !w.ok), wrong.map(w => w.err.split(":")[0]).join(", "));
  }
}

/* ----- 5. HTML and CSS: simple rules ----- */
console.log("-- 5. HTML and CSS rule checks");
const HTML_TAGS = new Set(["p", "h1", "h2", "h3", "div", "span", "b", "a", "img", "ul", "li", "button"]);
const VOID = new Set(["img"]);
/* Attributes each tag may carry (plus class and id on any tag). */
const ATTRS = { img: new Set(["src", "alt"]), a: new Set(["href"]) };
const attrProblem = (name, attrText) => {
  for (const m of attrText.matchAll(/([a-z-]+)="/g)) {
    const a = m[1];
    if (a === "class" || a === "id") continue;
    if (!(ATTRS[name] && ATTRS[name].has(a))) return "attribute " + a + " not allowed on " + name;
  }
  if (name === "img" && !/\bsrc="/.test(attrText)) return "img has no src";
  return null;
};
function htmlProblem(src) {
  const stack = [];
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf("<", i);
    if (lt < 0) break;
    const gt = src.indexOf(">", lt);
    const nextLt = src.indexOf("<", lt + 1);
    if (gt < 0 || (nextLt >= 0 && nextLt < gt)) return "tag not closed with >";
    const m = src.slice(lt + 1, gt).match(/^(\/?)([a-z][a-z0-9]*)((?:\s+[a-z-]+="[^"]*")*)\s*$/);
    if (!m) return "badly formed tag <" + src.slice(lt + 1, gt) + ">";
    const [, close, name, attrs] = m;
    if (!HTML_TAGS.has(name)) return "unknown tag " + name;
    const bad = attrProblem(name, attrs || "");
    if (bad) return bad;
    if (close) { if (stack.pop() !== name) return "end tag " + name + " does not match"; }
    else if (!VOID.has(name)) stack.push(name);
    i = gt + 1;
  }
  return stack.length ? "open elements left: " + stack.join(",") : null;
}
const CSS_PROPS = new Set(["color", "background-color", "font-size", "font-weight", "margin", "padding", "text-align", "border", "width", "height"]);
function cssProblem(src, markup) {
  const open = src.split("{").length - 1, close = src.split("}").length - 1;
  if (open !== 1 || close !== 1) return "braces do not balance";
  const [sel, rest] = src.split("{");
  const body = rest.split("}")[0];
  const selector = sel.trim();
  const tagMatch = /^[a-z][a-z0-9]*$/.test(selector) && new RegExp("<" + selector + "[\\s>]").test(markup);
  const classMatch = /^\.[a-z-]+$/.test(selector) && new RegExp("class=\"[^\"]*\\b" + selector.slice(1) + "\\b").test(markup);
  if (!tagMatch && !classMatch) return "selector " + selector + " matches nothing in the markup";
  const parts = body.split(";");
  if (parts[parts.length - 1].trim() !== "") return "last declaration has no semicolon";
  for (const d of parts.slice(0, -1)) {
    const m = d.trim().match(/^([a-z-]+):\s*([^:;{}]+)$/);
    if (!m) return "bad declaration \"" + d.trim().replace(/\s+/g, " ") + "\"";
    if (!CSS_PROPS.has(m[1])) return "unknown property " + m[1];
    if (/\s[a-z-]+\s*:/.test(m[2]) || m[2].includes(",")) return "value runs into another declaration";
  }
  return null;
}
for (const p of PUZZLES.filter(x => x.language === "html" || x.language === "css")) {
  const check = src => (p.language === "html" ? htmlProblem(src) : cssProblem(src, p.markup));
  const broken = check(codeOf(p));
  expect(p.id + ": the broken version breaks a rule", !!broken, broken || "no problem found");
  const fixed = check(withFix(p, p.choices[p.correct].code));
  expect(p.id + ": the correct fix passes every rule", !fixed, fixed || "clean");
  const wrong = p.choices.filter((c, i) => i !== p.correct).map(c => check(withFix(p, c.code)));
  expect(p.id + ": both wrong fixes still break a rule", wrong.every(Boolean), wrong.join(" | "));
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
