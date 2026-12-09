/* Test B: Scrambled-bundle test.
   Proves the game runs identically when Base44's actor bundler renames classes.
   Run from the repo folder:  npm run test:bundle   (or: node Tests/check_bundle_scramble.js)
   Not part of npm test; required for commits changing rules/ or the actor build. */
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const SEED = 2026;
const HUMAN_IDS = [0, 4, 8, 12]; // 1 human per team across 4 teams of 4

let pass = 0, fail = 0;
function ok(name, cond, info) {
  console.log((cond ? "PASS  " : "FAIL  ") + name + (info !== undefined ? "  -> " + info : ""));
  cond ? pass++ : fail++;
  return cond;
}

/* Reused from Tests/check_save.js: first differing key path between two plain snapshots. */
function diffPath(a, b, p = "save") {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = diffPath(a[k], b[k], p + "." + k);
      if (d) return d;
    }
  }
  return p + ": " + JSON.stringify(a) + " vs " + JSON.stringify(b);
}

/* ---------- 1. Zero-dependency JS lexer & class-binding scrambler ---------- */

const REGEX_AFTER_KEYWORDS = new Set([
  "return", "throw", "typeof", "void", "delete", "in", "instanceof",
  "new", "case", "else", "do", "await", "yield", "of",
]);
const NO_REGEX_AFTER_PUNCT = new Set([")", "]", "++", "--"]);
const MULTI_PUNCT = [
  ">>>=", "===", "!==", ">>>", "<<=", ">>=", "**=", "&&=", "||=", "??=",
  "...", "=>", "?.", "++", "--", "**", "==", "!=", "<=", ">=", "<<", ">>",
  "&&", "||", "??", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=",
];

function isIdentStart(ch) {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_" || ch === "$";
}
function isIdentPart(ch) {
  return isIdentStart(ch) || (ch >= "0" && ch <= "9");
}

function tokenize(src) {
  const tokens = [];
  const n = src.length;
  let i = 0;
  let prevSig = null;
  const braceStack = []; // { kind: "normal" | "templateExpr" }
  const parenStack = []; // { afterControlKeyword: boolean }

  function canStartRegex() {
    if (!prevSig) return true;
    if (prevSig.type === "ident") {
      return REGEX_AFTER_KEYWORDS.has(prevSig.value);
    }
    if (prevSig.type === "number" || prevSig.type === "string" || prevSig.type === "regex" ||
        prevSig.type === "private" || prevSig.type === "templateEnd") {
      return false;
    }
    if (prevSig.type === "punct") {
      if (prevSig.value === ")") return !!prevSig.closesControl;
      return !NO_REGEX_AFTER_PUNCT.has(prevSig.value);
    }
    return true;
  }

  function scanTemplatePart(isHead) {
    const start = i;
    i += 1; // skip opening ` or closing }
    while (i < n) {
      const ch = src[i];
      if (ch === "\\") { i += 2; continue; }
      if (ch === "`") {
        i += 1;
        const tok = { type: isHead ? "string" : "templateEnd", value: src.slice(start, i), start, end: i };
        tokens.push(tok);
        prevSig = tok;
        return;
      }
      if (ch === "$" && src[i + 1] === "{") {
        i += 2;
        const tok = { type: isHead ? "templateHead" : "templateMid", value: src.slice(start, i), start, end: i };
        tokens.push(tok);
        prevSig = tok;
        braceStack.push({ kind: "templateExpr" });
        return;
      }
      i += 1;
    }
    throw new Error("Unterminated template literal at " + start);
  }

  while (i < n) {
    const ch = src[i];

    // Whitespace
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      const start = i;
      while (i < n && (src[i] === " " || src[i] === "\t" || src[i] === "\r" || src[i] === "\n")) i++;
      tokens.push({ type: "ws", value: src.slice(start, i), start, end: i });
      continue;
    }

    // Comments
    if (ch === "/" && src[i + 1] === "/") {
      const start = i;
      i += 2;
      while (i < n && src[i] !== "\n") i++;
      tokens.push({ type: "comment", value: src.slice(start, i), start, end: i });
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      const start = i;
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i = Math.min(n, i + 2);
      tokens.push({ type: "comment", value: src.slice(start, i), start, end: i });
      continue;
    }

    // Regex literal vs division
    if (ch === "/" && canStartRegex()) {
      const start = i;
      i += 1;
      let inClass = false;
      while (i < n) {
        const c = src[i];
        if (c === "\\") { i += 2; continue; }
        if (c === "[") { inClass = true; i++; continue; }
        if (c === "]" && inClass) { inClass = false; i++; continue; }
        if (c === "/" && !inClass) { i++; break; }
        i++;
      }
      while (i < n && isIdentPart(src[i])) i++;
      const tok = { type: "regex", value: src.slice(start, i), start, end: i };
      tokens.push(tok);
      prevSig = tok;
      continue;
    }

    // String literals
    if (ch === "'" || ch === '"') {
      const quote = ch;
      const start = i;
      i += 1;
      while (i < n) {
        const c = src[i];
        if (c === "\\") { i += 2; continue; }
        if (c === quote) { i++; break; }
        i++;
      }
      const tok = { type: "string", value: src.slice(start, i), start, end: i };
      tokens.push(tok);
      prevSig = tok;
      continue;
    }

    // Template literal head
    if (ch === "`") {
      scanTemplatePart(true);
      continue;
    }

    // Private identifiers (#field)
    if (ch === "#" && isIdentStart(src[i + 1] || "")) {
      const start = i;
      i += 2;
      while (i < n && isIdentPart(src[i])) i++;
      const tok = { type: "private", value: src.slice(start, i), start, end: i };
      tokens.push(tok);
      prevSig = tok;
      continue;
    }

    // Numbers
    if ((ch >= "0" && ch <= "9") || (ch === "." && src[i + 1] >= "0" && src[i + 1] <= "9")) {
      const start = i;
      if (ch === "0" && (src[i + 1] === "x" || src[i + 1] === "X" || src[i + 1] === "b" || src[i + 1] === "B" || src[i + 1] === "o" || src[i + 1] === "O")) {
        i += 2;
        while (i < n && (isIdentPart(src[i]) || src[i] === "_")) i++;
      } else {
        while (i < n && ((src[i] >= "0" && src[i] <= "9") || src[i] === "_" || src[i] === ".")) i++;
        if (src[i] === "e" || src[i] === "E") {
          i++;
          if (src[i] === "+" || src[i] === "-") i++;
          while (i < n && ((src[i] >= "0" && src[i] <= "9") || src[i] === "_")) i++;
        }
        if (src[i] === "n") i++;
      }
      const tok = { type: "number", value: src.slice(start, i), start, end: i };
      tokens.push(tok);
      prevSig = tok;
      continue;
    }

    // Identifiers
    if (isIdentStart(ch)) {
      const start = i;
      i += 1;
      while (i < n && isIdentPart(src[i])) i++;
      const tok = { type: "ident", value: src.slice(start, i), start, end: i };
      tokens.push(tok);
      prevSig = tok;
      continue;
    }

    // Template expression closing }
    if (ch === "}" && braceStack.length && braceStack[braceStack.length - 1].kind === "templateExpr") {
      braceStack.pop();
      scanTemplatePart(false);
      continue;
    }

    // Punctuation
    let matched = ch;
    for (const op of MULTI_PUNCT) {
      if (src.startsWith(op, i)) { matched = op; break; }
    }
    const start = i;
    i += matched.length;
    const tok = { type: "punct", value: matched, start, end: i };
    if (matched === "{") braceStack.push({ kind: "normal" });
    else if (matched === "}" && braceStack.length) braceStack.pop();
    else if (matched === "(") {
      const ctrl = prevSig && prevSig.type === "ident" && (prevSig.value === "if" || prevSig.value === "while" || prevSig.value === "for" || prevSig.value === "with");
      parenStack.push({ afterControlKeyword: !!ctrl });
    } else if (matched === ")" && parenStack.length) {
      tok.closesControl = parenStack.pop().afterControlKeyword;
    }
    tokens.push(tok);
    prevSig = tok;
  }
  return tokens;
}

const OBJ_LIT_PREV_KEYWORDS = new Set(["return", "throw", "yield", "await", "case", "else", "in", "of"]);
const OBJ_LIT_PREV_PUNCT = new Set(["=", "(", "[", ",", ":", "?", "&&", "||", "??", "!", "=>", "...", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^="]);

/* Renames every `class <Name>` binding and every lexical reference to that binding by adding `suffix`.
   Never alters property accesses (`.Foo`, `?.Foo`), object literal keys (`{ Foo: ... }`), class member
   names, strings, templates, regexes, or comments. Shorthand object properties (`{ Foo }`) become
   `{ Foo: Foo_x }` so exported property names stay unchanged. */
function scrambleClassBindings(src, suffix = "_x") {
  const tokens = tokenize(src);
  const sigIndices = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type !== "ws" && t.type !== "comment") sigIndices.push(i);
  }
  const sig = k => (k >= 0 && k < sigIndices.length ? tokens[sigIndices[k]] : null);

  // Pass 1: annotate brace contexts (block | classBody | object | destructure) and lexical scopes.
  const rootScope = { classes: new Set(), locals: new Set(), parent: null };
  const scopeStack = [rootScope];
  const braceInfo = new Map(); // sigPos of '{' -> { kind, scope, propStartPositions }
  const tokenScope = new Map(); // sigPos -> active scope

  let pendingClassBody = false;
  let classBraceParenDepth = 0;
  let pendingDestructure = false;
  let declKeywordActive = false;

  const parenKindStack = []; // track paren depth to distinguish destructuring in params vs expressions

  for (let k = 0; k < sigIndices.length; k++) {
    const t = sig(k);
    const prev = sig(k - 1);
    const next = sig(k + 1);
    const curScope = scopeStack[scopeStack.length - 1];
    tokenScope.set(k, curScope);

    const afterDot = prev && prev.type === "punct" && (prev.value === "." || prev.value === "?.");

    // Detect `class <Name>` declaration (not `.class`, not `{ class: ... }`)
    if (!afterDot && t.type === "ident" && t.value === "class" && !(next && next.type === "punct" && next.value === ":")) {
      if (next && next.type === "ident" && next.value !== "extends") {
        curScope.classes.add(next.value);
      }
      pendingClassBody = true;
      classBraceParenDepth = 0;
      continue;
    }

    if (t.type === "ident" && (t.value === "const" || t.value === "let" || t.value === "var") && !afterDot) {
      declKeywordActive = true;
      continue;
    }

    if (t.type === "punct" && t.value === "(") {
      parenKindStack.push({ isParamList: false });
      if (pendingClassBody) classBraceParenDepth++;
      continue;
    }
    if (t.type === "punct" && t.value === ")") {
      if (parenKindStack.length) parenKindStack.pop();
      if (pendingClassBody && classBraceParenDepth > 0) classBraceParenDepth--;
      continue;
    }

    if (t.type === "punct" && t.value === "{") {
      let kind = "block";
      if (pendingClassBody && classBraceParenDepth === 0) {
        kind = "classBody";
        pendingClassBody = false;
      } else if (declKeywordActive && prev && prev.type === "ident" && (prev.value === "const" || prev.value === "let" || prev.value === "var")) {
        kind = "destructure";
      } else if (prev) {
        const isObjPrev =
          (prev.type === "punct" && OBJ_LIT_PREV_PUNCT.has(prev.value)) ||
          (prev.type === "ident" && OBJ_LIT_PREV_KEYWORDS.has(prev.value));
        if (isObjPrev) kind = "object";
      }
      const newScope = {
        classes: new Set(),
        locals: new Set(),
        parent: curScope,
        kind,
      };
      scopeStack.push(newScope);
      braceInfo.set(k, { kind, scope: newScope, parenDepth: 0 });
      continue;
    }

    if (t.type === "punct" && t.value === "}") {
      if (scopeStack.length > 1) scopeStack.pop();
      continue;
    }

    if (t.type === "punct" && (t.value === ";" || t.value === "=")) {
      if (t.value === ";") declKeywordActive = false;
      if (t.value === "=") declKeywordActive = false;
    }

    // Track local non-class declarations that could shadow an outer class binding
    if (declKeywordActive && t.type === "ident" && !afterDot) {
      if (!prev || (prev.type === "ident" && (prev.value === "const" || prev.value === "let" || prev.value === "var")) ||
          (prev.type === "punct" && prev.value === ",")) {
        if (!curScope.classes.has(t.value)) curScope.locals.add(t.value);
      }
    }
    if (!afterDot && t.type === "ident" && t.value === "function" && next && next.type === "ident") {
      if (!curScope.classes.has(next.value)) curScope.locals.add(next.value);
    }
  }

  function resolveClassBinding(scope, name) {
    for (let s = scope; s; s = s.parent) {
      if (s.classes.has(name)) return true;
      if (s.locals.has(name)) return false;
    }
    return false;
  }

  // Pass 2: rewrite class declarations and references while preserving property names.
  const braceStack = []; // { kind, parenDepth, atPropStart }
  const out = new Array(tokens.length);
  for (let i = 0; i < tokens.length; i++) out[i] = tokens[i].value;

  const renamedClasses = [];
  for (let k = 0; k < sigIndices.length; k++) {
    const tokIdx = sigIndices[k];
    const t = tokens[tokIdx];
    const prev = sig(k - 1);
    const next = sig(k + 1);
    const topBrace = braceStack.length ? braceStack[braceStack.length - 1] : null;

    if (t.type === "punct" && t.value === "{") {
      const info = braceInfo.get(k);
      braceStack.push({ kind: info ? info.kind : "block", parenDepth: 0, bracketDepth: 0, atPropStart: true });
      continue;
    }
    if (t.type === "punct" && t.value === "}") {
      if (braceStack.length) braceStack.pop();
      continue;
    }
    if (topBrace) {
      if (t.type === "punct" && t.value === "(") topBrace.parenDepth++;
      else if (t.type === "punct" && t.value === ")" && topBrace.parenDepth > 0) topBrace.parenDepth--;
      else if (t.type === "punct" && t.value === "[") topBrace.bracketDepth++;
      else if (t.type === "punct" && t.value === "]" && topBrace.bracketDepth > 0) topBrace.bracketDepth--;
    }

    if (t.type === "ident") {
      const afterDot = prev && prev.type === "punct" && (prev.value === "." || prev.value === "?.");
      const scope = tokenScope.get(k);
      const isClassRef = !afterDot && resolveClassBinding(scope, t.value);

      if (isClassRef) {
        const isObjPropStart = topBrace && topBrace.kind === "object" && topBrace.parenDepth === 0 && topBrace.bracketDepth === 0 && topBrace.atPropStart;
        const isClassMemberStart = topBrace && topBrace.kind === "classBody" && topBrace.parenDepth === 0 && topBrace.bracketDepth === 0 && topBrace.atPropStart;
        const isDestructureKey = topBrace && topBrace.kind === "destructure" && topBrace.parenDepth === 0 && topBrace.bracketDepth === 0 && topBrace.atPropStart && next && next.type === "punct" && next.value === ":";

        if (isClassMemberStart) {
          // Do not rename a class method/field named the same as a class
        } else if (isObjPropStart) {
          if (next && next.type === "punct" && (next.value === "," || next.value === "}")) {
            // Shorthand property: `{ MirrorLobby }` -> `{ MirrorLobby: MirrorLobby_x }`
            out[tokIdx] = t.value + ": " + t.value + suffix;
          } else if (next && next.type === "punct" && (next.value === ":" || next.value === "(")) {
            // Explicit property key `{ Foo: ... }` or method `{ Foo() {} }` -> keep key name unchanged
          } else {
            out[tokIdx] = t.value + suffix;
          }
        } else if (!isDestructureKey) {
          out[tokIdx] = t.value + suffix;
          if (prev && prev.type === "ident" && prev.value === "class" && !(sig(k - 2) && sig(k - 2).type === "punct" && sig(k - 2).value === ".")) {
            renamedClasses.push(t.value);
          }
        }
      }
    }

    if (topBrace && topBrace.parenDepth === 0 && topBrace.bracketDepth === 0) {
      if (topBrace.kind === "object") {
        if (t.type === "punct" && t.value === ",") topBrace.atPropStart = true;
        else if (t.type !== "punct" || t.value !== "{") topBrace.atPropStart = false;
      } else if (topBrace.kind === "classBody") {
        if (t.type === "punct" && (t.value === ";" || t.value === "}")) topBrace.atPropStart = true;
        else if (t.type !== "punct" || t.value !== "{") topBrace.atPropStart = false;
      }
    }
  }

  return { code: out.join(""), renamedClasses };
}

/* ---------- 2. Load a bundle in an isolated Node vm context ---------- */
function loadBundleInVm(bundlePath) {
  const src = fs.readFileSync(bundlePath, "utf8");
  const sandbox = { console };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: bundlePath });
  return sandbox.EP;
}

/* ---------- 3. Deterministic full-game driver across all EP.Round.LEVELS ---------- */

function createGame(EP, seed, T) {
  const pick = EP.Rng.seeded(seed * 7919);
  const types = ["coop", "indep", "contra"];
  const players = Array.from({ length: 16 }, (_, i) => {
    const type = HUMAN_IDS.includes(i) ? types[HUMAN_IDS.indexOf(i) % 3] : types[Math.floor(pick() * 3)];
    const p = EP.Bots.makePlayer(i, "P" + i, type);
    if (HUMAN_IDS.includes(i)) p.isBot = false;
    return p;
  });
  const teams = [0, 1, 2, 3].map(i => new EP.Team({ id: i, name: "Team " + i, members: players.slice(i * 4, i * 4 + 4) }));
  const g = new EP.Game({ teams, rng: EP.Rng.seeded(seed), clock: () => T.now, hooks: EP.Bots.hooks });
  g.start();
  return g;
}

function reloadGame(EP, snap, T) {
  return EP.Game.fromJSON(JSON.parse(JSON.stringify(snap)), {
    clock: () => T.now,
    hooks: EP.Bots.hooks,
  });
}

/* First spot where a tray bag fits on this player's floor, read from the player's own view. */
function shelterFit(EP, v) {
  const used = new Set(v.blocked.map(([r, c]) => r + "," + c));
  v.placed.forEach(pl => pl.cells.forEach(([r, c]) => used.add(r + "," + c)));
  const onFloor = new Set(v.placed.map(pl => pl.bag));
  for (const b of v.tray) {
    if (onFloor.has(b.id)) continue;
    for (let turn = 0; turn < 4; turn++) {
      const cells = EP.FalloutShelterTrial.turnCells(b.cells, turn);
      for (let row = 0; row < v.rows; row++) for (let col = 0; col < v.cols; col++) {
        if (cells.every(([r, c]) => r + row < v.rows && c + col < v.cols && !used.has((r + row) + "," + (c + col)))) return { bag: b.id, turn, row, col };
      }
    }
  }
  return null;
}

function activeHumans(g) {
  return g.players.filter(p => !p.isBot && !p.isStuck());
}

function keepHumansActiveAndReady(g, now) {
  for (const h of activeHumans(g)) {
    g.activity(h, now);
    const rv = g.readyView(h);
    if (rv && !rv.iAmReady) g.markReady(h);
  }
}

function runFullGame(EP, seed) {
  const T = { now: 1_000_000_000 };
  let g = createGame(EP, seed, T);

  const midTrialSaves = new Map();
  const reports = new Map();
  const ensureReport = (lv, kind) => {
    if (!reports.has(lv)) {
      reports.set(lv, {
        level: lv,
        kind,
        drivenBy: "",
        humanActions: 0,
        midTrialSaved: false,
        realTrialRan: false,
        notes: [],
      });
    }
    return reports.get(lv);
  };

  // Per-level scratch state for the driver (keyed by level, never stored in game)
  const splitDone = new Set();
  const mirrorRememberedMic = new Map(); // playerId -> last flashed sequence of that player's own mic check
  const mirrorDanceLastHit = new Map();  // playerId -> note key
  const geekWrongTried = new Set();      // playerId + "|" + puzzleId
  const geekSkipped = new Set();
  const bugTriedTokens = new Map();      // playerId + "|" + puzzleId -> Set(tokenIndex)
  const bugTriedFixes = new Map();       // playerId + "|" + puzzleId -> next choice index
  const bugSkipped = new Set();
  const shelterPicked = new Set();        // human ids that already picked a bag back up
  const gauntletTriedPopup = new Map();  // playerId + "|" + popupId -> index
  const gauntletGhostSent = new Set();
  const gauntletLastPhase = new Map();

  const saveMidTrial = (lv, kind) => {
    if (midTrialSaves.has(lv)) return g;
    const snap = g.toJSON();
    midTrialSaves.set(lv, { level: lv, kind, snap: JSON.parse(JSON.stringify(snap)) });
    g = reloadGame(EP, snap, T);
    ensureReport(lv, kind).midTrialSaved = true;
    return g;
  };

  const advanceClock = ms => {
    T.now += ms;
    keepHumansActiveAndReady(g, T.now);
    g.checkAttendance(T.now);
    g.tick(T.now);
    keepHumansActiveAndReady(g, T.now);
  };

  let guard = 0;
  while (!g.over && guard++ < 25000) {
    keepHumansActiveAndReady(g, T.now);
    if (g.over) break;

    const s = g.step;
    const tv = g.timerView(T.now);

    if (s === "intermission") {
      if (tv) {
        advanceClock(Math.max(1000, g.timer.deadline - T.now));
      } else {
        g.startNextRound();
      }
      continue;
    }

    if (s === "briefing") {
      const rv = g.readyView(activeHumans(g)[0]);
      if (rv) keepHumansActiveAndReady(g, T.now);
      else g.advance();
      continue;
    }

    if (s === "openFloor") {
      const hs = activeHumans(g);
      if (hs.length >= 1) {
        const h0 = hs[0];
        const team = g.teamOf(h0);
        const mate = team.mates(h0)[0];
        if (mate) {
          g.gift(h0, mate, 1);
          g.sabotage(h0, mate);
        }
        const go = g.giftOptions(h0);
        if (go && go.pending && go.pending.length) g.answerGiftByIndex(h0, 0, true);
      }
      advanceClock(Math.max(1000, g.timer.deadline - T.now));
      continue;
    }

    if (s === "trial") {
      const lv = g.level;
      const kind = g.round.trialKind;
      const rep = ensureReport(lv, kind);

      if (kind === "shelter") {
        rep.drivenBy = "4 human seats place and pick up bags via shelterPlace/shelterPickUp";
        if (!g.didRun("runTrial")) {
          if (g.timer && g.timer.deadline - T.now <= 70000 && !midTrialSaves.has(lv)) {
            g = saveMidTrial(lv, kind);
          }
          for (const h of activeHumans(g)) {
            const v = g.shelterView(h);
            if (!v || v.done || !v.canAct || !v.tray) continue;
            if (h.id === HUMAN_IDS[0] && !shelterPicked.has(h.id) && v.placed.length) {
              shelterPicked.add(h.id);
              if (g.shelterPickUp(h, v.placed[0].bag).ok) rep.humanActions += 1;
              continue;
            }
            const spot = shelterFit(EP, v);
            if (spot && g.shelterPlace(h, spot.bag, spot.turn, spot.row, spot.col).ok) rep.humanActions += 1;
          }
          if (!g.didRun("runTrial")) advanceClock(5000);
        }
        if (g.didRun("runTrial")) {
          rep.realTrialRan = rep.humanActions > 0 && activeHumans(g).some(h => {
            const v = g.shelterView(h);
            return v && v.done && v.placed.length > 0;
          });
        }
        continue;
      }

      if (kind === "splitBrief") {
        rep.drivenBy = "4 human seats post notes, set board, lock in (leaving 1 unlocked for 180s timer)";
        if (!g.didRun("runTrial")) {
          const hs = activeHumans(g);
          if (!splitDone.has("pre")) {
            splitDone.add("pre");
            advanceClock(20000);
            for (const h of hs) {
              const v = g.splitBriefView(h);
              if (v && v.tasks && v.tasks.length >= 2) {
                g.splitBriefPostNote(h, "Human note " + h.id);
                g.splitBriefSetBoard(h, [v.tasks[0].id, v.tasks[1].id]);
                rep.humanActions += 2;
              }
            }
          }
          // Advance past the 90s twist deadline (75s more -> 95s total), then save/reload mid-trial
          if (g.round.trial && !g.round.trial.twistFired) {
            advanceClock(75000);
          }
          g = saveMidTrial(lv, kind);
          if (!splitDone.has("post") && !g.didRun("runTrial")) {
            splitDone.add("post");
            // Lock in first 3 human teams after twist; leave 4th unlocked so 180s close fires naturally
            for (const h of activeHumans(g).slice(0, 3)) {
              const res = g.splitBriefLockIn(h);
              if (res.ok) rep.humanActions += 1;
            }
          }
          if (!g.didRun("runTrial") && g.timer) {
            advanceClock(Math.max(0, g.timer.deadline - T.now));
          }
        }
        if (g.didRun("runTrial")) {
          const r = g.trialRanking();
          rep.realTrialRan = r.length === g.teams.length && g.round.trial.twistFired &&
            r.some(x => x.postTwistLockOrder != null);
        }
        continue;
      }

      if (kind === "mirror") {
        rep.drivenBy = "4 human seats connect in lobby, play Setup (cables/sound/mic/deck/qa/wrapUp) and Dance";
        if (!g.didRun("runTrial")) {
          const phase = g.mirrorPhase();
          if (phase === "lobby") {
            advanceClock(2000);
            for (const h of activeHumans(g)) {
              const res = g.mirrorConnect(h.id);
              if (res.ok) rep.humanActions += 1;
            }
            if (g.mirrorPhase() === "lobby" && g.timer) {
              advanceClock(Math.max(250, g.timer.deadline - T.now));
            }
          } else if (phase === "reveal") {
            advanceClock(g.timer ? Math.max(250, g.timer.deadline - T.now) : 1000);
          } else if (phase === "showtime") {
            const elapsed = g.mirrorShowtimeElapsed(T.now) || 0;
            if (elapsed >= 20 && !midTrialSaves.has(lv)) {
              g = saveMidTrial(lv, kind);
            }
            for (const h of activeHumans(g)) {
              if (g.didRun("runTrial") || g.mirrorPhase() !== "showtime") break;
              const role = g.mirrorRole(h.id);
              if (role === "setup") {
                const sv = g.mirrorSetupView(h.id, T.now);
                if (sv && sv.mic && sv.mic.flashing && sv.mic.sequence) {
                  mirrorRememberedMic.set(h.id, sv.mic.sequence.slice());
                }
                if (sv && !sv.wrappedUp && sv.currentPlayerId === h.id) {
                  const step = sv.currentStep;
                  if (step === "cables") {
                    // Every Setup player has their own copy of the steps: read this player's own cables.
                    const rem = EP.MirrorData.ports.filter(p => !sv.cables.connected.includes(p));
                    if (rem.length && g.mirrorCableHit(h.id, rem[0]).ok) rep.humanActions += 1;
                  } else if (step === "sound") {
                    const lvl = sv.sound.level;
                    if (lvl < 74) {
                      if (g.mirrorSoundAdjust(h.id, lvl <= 68 ? 10 : 5).ok) rep.humanActions += 1;
                    } else if (lvl > 85) {
                      if (g.mirrorSoundAdjust(h.id, -10).ok) rep.humanActions += 1;
                    }
                  } else if (step === "mic") {
                    const seq = mirrorRememberedMic.get(h.id);
                    if (!sv.mic.flashing && seq && sv.mic.index < seq.length) {
                      if (g.mirrorMicTap(h.id, seq[sv.mic.index]).ok) rep.humanActions += 1;
                    }
                  } else if (step === "deck") {
                    const correct = EP.MirrorData.files.find(f => f.correct);
                    if (correct && g.mirrorPickFile(h.id, correct.name).ok) rep.humanActions += 1;
                  } else if (step === "qa") {
                    const item = sv.qa.itemIndex != null ? EP.MirrorData.qaItems[sv.qa.itemIndex] : null;
                    const ans = item ? item.correctIndex : 0;
                    if (g.mirrorAnswerQa(h.id, ans).ok) rep.humanActions += 1;
                  } else if (step === "wrapUp") {
                    if (g.mirrorWrapUp(h.id).ok) rep.humanActions += 1;
                  }
                }
              } else if (role === "dance") {
                const dv = g.mirrorDanceView(h.id, T.now);
                const hitNote = dv && dv.notes && dv.notes.find(n => n.zone === "perfect" || n.zone === "good");
                if (hitNote) {
                  const key = hitNote.id !== undefined ? hitNote.id : (hitNote.t0 + ":" + hitNote.dir);
                  if (mirrorDanceLastHit.get(h.id) !== key) {
                    mirrorDanceLastHit.set(h.id, key);
                    if (g.mirrorDancePress(h.id, hitNote.dir).ok) rep.humanActions += 1;
                  }
                }
              }
            }
            if (!g.didRun("runTrial")) advanceClock(EP.MirrorData.timers.tickMs);
          } else {
            advanceClock(500);
          }
        }
        if (g.didRun("runTrial")) {
          const mr = g.round.mirrorResults || {};
          const vals = Object.values(mr);
          rep.realTrialRan = vals.length === g.teams.length && vals.some(v => !v.botOnly) && rep.humanActions > 0;
        }
        continue;
      }

      if (kind === "geekWeek") {
        rep.drivenBy = "4 human seats solve/mistake/skip SQL puzzles via geekWeekCheck & geekWeekSkip";
        if (!g.didRun("runTrial")) {
          if (g.timer && g.timer.deadline - T.now <= 120000 && !midTrialSaves.has(lv)) {
            g = saveMidTrial(lv, kind);
          }
          for (const h of activeHumans(g)) {
            const v = g.geekWeekView(h);
            if (!v || !v.puzzle || !v.canAct) continue;
            if (!geekSkipped.has(h.id) && h.id === HUMAN_IDS[0]) {
              geekSkipped.add(h.id);
              if (g.geekWeekSkip(h).ok) rep.humanActions += 1;
              continue;
            }
            const full = EP.Level4Data.PUZZLES.find(p => p.id === v.puzzle.id);
            if (!full) continue;
            const wkKey = h.id + "|" + v.puzzle.id;
            if (!geekWrongTried.has(wkKey)) {
              geekWrongTried.add(wkKey);
              const wrongTiles = full.blanks.map(b => {
                const idx = full.bank.findIndex(x => x !== b.tile && !(b.accept && b.accept.includes(x)));
                return idx >= 0 ? idx : 0;
              });
              if (g.geekWeekCheck(h, v.puzzle.id, wrongTiles).ok) rep.humanActions += 1;
            } else {
              const used = new Set();
              const rightTiles = full.blanks.map(b => {
                const idx = full.bank.findIndex((x, k) => !used.has(k) && (x === b.tile || (b.accept && b.accept.includes(x))));
                if (idx >= 0) used.add(idx);
                return idx >= 0 ? idx : 0;
              });
              if (g.geekWeekCheck(h, v.puzzle.id, rightTiles).ok) rep.humanActions += 1;
            }
          }
          if (!g.didRun("runTrial")) advanceClock(10000);
        }
        if (g.didRun("runTrial")) {
          const hs = activeHumans(g);
          const anySolved = hs.some(h => {
            const v = g.geekWeekView(h);
            return v && v.solved > 0;
          });
          rep.realTrialRan = anySolved && rep.humanActions > 0;
        }
        continue;
      }

      if (kind === "blindBuild") {
        rep.drivenBy = "4 human seats act as assigned client (blindBuildSendHint) or builder (blindBuildSetSlider)";
        if (!g.didRun("runTrial")) {
          // Save mid-trial before the 90s twist so the reloaded game fires the twist
          if (g.timer && g.timer.deadline - T.now <= 95000 && !midTrialSaves.has(lv)) {
            g = saveMidTrial(lv, kind);
          }
          for (const h of activeHumans(g)) {
            const v = g.blindBuildView(h);
            if (!v || v.done) continue;
            if (v.role === "client" && v.cooldownLeft === 0) {
              const secs = Object.keys(v.values || {});
              if (secs.length) {
                const secId = secs[Math.floor((T.now / 3000) % secs.length)];
                const setting = EP.BLIND_BUILD.SETTINGS[Math.floor((T.now / 3000) % EP.BLIND_BUILD.SETTINGS.length)];
                if (g.blindBuildSendHint(h, secId, setting, true).ok) rep.humanActions += 1;
              }
            } else if (v.role === "builder" && v.section) {
              const setting = v.section.settings[0];
              const cur = (v.values[v.section.id] && v.values[v.section.id][setting]) ?? 125;
              const nextVal = cur === 125 ? 60 : Math.min(240, cur + 15);
              if (g.blindBuildSetSlider(h, setting, nextVal).ok) rep.humanActions += 1;
            }
          }
          if (!g.didRun("runTrial")) advanceClock(3000);
        }
        if (g.didRun("runTrial")) {
          const hs = activeHumans(g);
          const twistSeen = hs.some(h => {
            const v = g.blindBuildView(h);
            return v && v.twist;
          });
          rep.realTrialRan = twistSeen && rep.humanActions > 0 && g.trialRanking().length === g.teams.length;
        }
        continue;
      }

      if (kind === "bugBash") {
        rep.drivenBy = "4 human seats find/fix/skip puzzles via bugBashClick, bugBashPickFix, bugBashSkip";
        if (!g.didRun("runTrial")) {
          if (g.timer && g.timer.deadline - T.now <= 95000 && !midTrialSaves.has(lv)) {
            g = saveMidTrial(lv, kind);
          }
          for (const h of activeHumans(g)) {
            const v = g.bugBashView(h);
            if (!v || v.done || !v.canAct || v.finished || !v.puzzle) continue;
            if (!bugSkipped.has(h.id) && h.id === HUMAN_IDS[0] && v.canSkip) {
              bugSkipped.add(h.id);
              if (g.bugBashSkip(h).ok) rep.humanActions += 1;
              continue;
            }
            const key = h.id + "|" + v.puzzle.id;
            if (v.puzzle.step === "find") {
              if (!bugTriedTokens.has(key)) bugTriedTokens.set(key, new Set());
              const tried = bugTriedTokens.get(key);
              const idx = v.puzzle.tokens.findIndex((tok, k) => !/^\s+$/.test(tok) && !tried.has(k));
              if (idx >= 0) {
                tried.add(idx);
                if (g.bugBashClick(h, idx).ok) rep.humanActions += 1;
              }
            } else if (v.puzzle.step === "fix") {
              const choice = bugTriedFixes.get(key) || 0;
              bugTriedFixes.set(key, choice + 1);
              if (choice < (v.puzzle.choices ? v.puzzle.choices.length : 3)) {
                if (g.bugBashPickFix(h, choice).ok) rep.humanActions += 1;
              }
            }
          }
          if (!g.didRun("runTrial")) advanceClock(2000);
        }
        if (g.didRun("runTrial")) {
          const hs = activeHumans(g);
          const anyFixed = hs.some(h => {
            const v = g.bugBashView(h);
            return v && v.fixedCount > 0;
          });
          rep.realTrialRan = anyFixed && rep.humanActions > 0;
        }
        continue;
      }

      // Generic fallback for judged / auto / any future trialKind
      rep.drivenBy = "Fallback driver for trialKind=" + kind + " (saves mid-trial and advances)";
      if (!g.didRun("runTrial")) {
        if (kind === "judged") {
          const jt = g.round.trial;
          if (!jt.writing) { g.startWriting(); EP.Bots.submit(g); }
          if (jt.writing === "open") {
            for (const h of activeHumans(g)) {
              if (g.submit(h, "Submission from " + h.name, T.now).ok) rep.humanActions += 1;
            }
          }
          g = saveMidTrial(lv, kind);
          if (jt.writing === "open" && g.timer) advanceClock(Math.max(1000, g.timer.deadline - T.now));
          if (!jt.vote) g.startVote();
          for (const h of activeHumans(g)) {
            const choices = jt.vote.choicesFor(h);
            if (choices.length && g.castVote(h, choices.slice(0, jt.vote.slotsFor(h))).ok) rep.humanActions += 1;
          }
        } else {
          g = saveMidTrial(lv, kind);
          if (g.timer) advanceClock(Math.max(1000, g.timer.deadline - T.now));
        }
      }
      if (!g.didRun("runTrial")) g.runTrial();
      if (!g.didRun("payTrialCosts")) g.payTrialCosts();
      if (g.step === "trial" && !g.readyView(activeHumans(g)[0])) g.advance();
      rep.realTrialRan = g.didRun("runTrial");
      continue;
    }

    if (s === "glitchReport") {
      for (const h of activeHumans(g)) {
        if (h.id === HUMAN_IDS[0]) {
          const mate = g.teamOf(h).mates(h)[0];
          if (mate) g.accuse(h, mate);
        } else {
          g.skipAccusation(h);
        }
      }
      advanceClock(Math.max(1000, g.timer.deadline - T.now));
      continue;
    }

    if (s === "giftWindow") {
      for (const h of activeHumans(g)) {
        const go = g.giftOptions(h);
        if (go && go.pending && go.pending.length) g.answerGiftByIndex(h, 0, true);
        const target = g.teamOf(h).mates(h).find(m => m.isGlitchingAny && m.isGlitchingAny());
        if (target) g.gift(h, target, 1);
      }
      advanceClock(Math.max(1000, g.timer.deadline - T.now));
      continue;
    }

    if (s === "lockIn") {
      if (!g.didRun("lockIn")) g.lockIn();
      g.advance();
      continue;
    }

    if (s === "statsUpdate") {
      for (const h of activeHumans(g)) {
        if (h.canCashOut()) g.cashOut(h);
        for (const k of EP.Player.KEYS) {
          while (g.draftPoint(h, k, 1).ok) { /* place until full */ }
        }
        g.lockPoints(h);
      }
      advanceClock(Math.max(1000, g.timer.deadline - T.now));
      continue;
    }

    if (s === "graduation") {
      const lv = g.level;
      const kind = g.round.trialKind;
      const rep = ensureReport(lv, kind);
      rep.drivenBy = "4 human seats place final points, then open rooms, answer/settle/skip, handle JV/B, press buzzer";

      if (tv && tv.name === "graduation") {
        // Place final 3 points cleanly so Gauntlet starts
        for (const h of activeHumans(g)) {
          for (const k of EP.Player.KEYS) {
            while (g.draftPoint(h, k, 1).ok) { /* fill */ }
          }
          g.lockPoints(h);
        }
        advanceClock(500);
        continue;
      }

      // Gauntlet running
      if (g.timer && g.timer.name === "gauntlet") {
        // Save mid-trial after JV fires (180s elapsed => <= 330s left) and before B fires (360s elapsed)
        if (g.timer.deadline - T.now <= 325000 && !midTrialSaves.has(lv)) {
          g = saveMidTrial(lv, kind);
        }
        for (const h of activeHumans(g)) {
          const gv = g.gauntletView(h);
          if (!gv || !gv.started || gv.closed) continue;
          if (gv.finished) {
            if (!gauntletGhostSent.has(h.id)) {
              gauntletGhostSent.add(h.id);
              if (g.gauntletGhostRoom(h, "allskate").ok) rep.humanActions += 1;
            }
            continue;
          }
          if (gv.popups && gv.popups.length) {
            const pop = gv.popups[0];
            const pKey = h.id + "|" + pop.id;
            const idx = gauntletTriedPopup.get(pKey) || 0;
            const target = pop.targets[idx % pop.targets.length];
            gauntletTriedPopup.set(pKey, idx + 1);
            if (g.gauntletClosePopup(h, pop.id, target).ok) rep.humanActions += 1;
            continue;
          }
          if (gv.coin != null) {
            for (const k of EP.Player.KEYS) {
              if (g.gauntletApplyCoin(h, k).ok) { rep.humanActions += 1; break; }
            }
            continue;
          }
          if (!gv.roomOpen) {
            if (g.gauntletOpenRoom(h, gv.currentRoom).ok) rep.humanActions += 1;
            continue;
          }
          if (gv.buzzerReady) {
            if (g.gauntletPressBuzzer(h).ok) rep.humanActions += 1;
            continue;
          }
          if (gv.pendingSettle) {
            let settled = false;
            for (const payK of EP.Player.KEYS) {
              for (const rewK of EP.Player.KEYS) {
                if (g.gauntletSettle(h, payK, rewK).ok) {
                  rep.humanActions += 1;
                  settled = true;
                  break;
                }
              }
              if (settled) break;
            }
            continue;
          }
          if (gv.canSkip) {
            for (const payK of EP.Player.KEYS) {
              if (g.gauntletSkip(h, payK).ok) { rep.humanActions += 1; break; }
            }
            continue;
          }
          if (gv.puzzle && !gv.puzzle.solved) {
            const pz = gv.puzzle;
            let input;
            if (pz.kind === "badgeBarcode") {
              const map = new Map(pz.key.map(x => [x.bars, x.letter]));
              input = pz.barcode.map(b => map.get(b)).join("");
            } else if (pz.kind === "finishLine") {
              input = pz.teams.slice();
            } else if (pz.kind === "eavesdrop") {
              input = "a b c d";
            } else if (pz.kind === "wipedBoard") {
              input = [0, 1, 2, 3, 4, 5];
            } else if (pz.kind === "softenMessage") {
              if (pz.selected == null) {
                const ph = pz.phrases.find(x => !x.softened) || pz.phrases[0];
                input = { click: ph.phrase };
              } else {
                const n = (gauntletLastPhase.get(h.id) || 0);
                gauntletLastPhase.set(h.id, n + 1);
                input = { pick: n % 3 };
              }
            } else if (pz.kind === "escapeLoop") {
              const exits = Object.values(pz.exits || {});
              const n = (gauntletLastPhase.get(h.id) || 0);
              gauntletLastPhase.set(h.id, n + 1);
              input = { box: exits[n % exits.length] };
            }
            if (input !== undefined && g.gauntletAnswer(h, input).ok) rep.humanActions += 1;
          }
        }
        // Advance in 5s steps so wild cards, room answers/skips, and buzzer all run before 510s
        if (!g.over) advanceClock(5000);
        if (g.over) {
          rep.realTrialRan = rep.humanActions > 0 && g.results().length === g.players.length;
        }
        continue;
      }

      advanceClock(1000);
      continue;
    }

    throw new Error("Driver encountered unhandled step: " + s);
  }

  if (!g.over) {
    throw new Error("Game did not finish within step limit (stuck at level " + g.level + ", step " + g.step + ")");
  }

  const results = g.results();
  const endings = results.map(r => ({ id: r.player.id, name: r.player.name, isBot: r.player.isBot, ending: r.ending }));
  const finalState = g.toJSON();

  return {
    levelsInGame: EP.Round.LEVELS.map(l => ({ n: l.n, name: l.name, trialKind: l.trialKind })),
    midTrialSaves,
    finalState,
    endings,
    reports,
  };
}

/* ---------- 4. Compare normal vs candidate bundle on identical seed ---------- */
function compareRuns(normalPath, candidatePath, seed) {
  let normalRun, candRun;
  try {
    const normalEP = loadBundleInVm(normalPath);
    normalRun = runFullGame(normalEP, seed);
  } catch (err) {
    return { ok: false, stage: "normal-run", error: err && err.stack ? err.stack : String(err) };
  }

  try {
    const candEP = loadBundleInVm(candidatePath);
    candRun = runFullGame(candEP, seed);
  } catch (err) {
    return { ok: false, stage: "scrambled-run", error: err && err.message ? err.message : String(err), normalRun };
  }

  for (const lv of normalRun.levelsInGame) {
    const a = normalRun.midTrialSaves.get(lv.n);
    const b = candRun.midTrialSaves.get(lv.n);
    if (!a || !b) {
      return {
        ok: false,
        stage: "mid-trial-save",
        level: lv.n,
        error: `Level ${lv.n} (${lv.trialKind}) missing mid-trial save (normal=${!!a}, scrambled=${!!b})`,
        normalRun,
        candRun,
      };
    }
    const diff = diffPath(a.snap, b.snap, `level${lv.n}.save`);
    if (diff) {
      return {
        ok: false,
        stage: "mid-trial-save",
        level: lv.n,
        error: `Level ${lv.n} (${lv.trialKind}) mid-trial save mismatch at ${diff}`,
        normalRun,
        candRun,
      };
    }
  }

  const endDiff = diffPath(normalRun.finalState, candRun.finalState, "final.save");
  if (endDiff) {
    return {
      ok: false,
      stage: "final-save",
      level: normalRun.levelsInGame[normalRun.levelsInGame.length - 1].n,
      error: `End-of-game save mismatch at ${endDiff}`,
      normalRun,
      candRun,
    };
  }

  const endListDiff = diffPath(normalRun.endings, candRun.endings, "endings");
  if (endListDiff) {
    return {
      ok: false,
      stage: "endings",
      error: `Endings mismatch at ${endListDiff}`,
      normalRun,
      candRun,
    };
  }

  return { ok: true, normalRun, candRun };
}

/* ---------- 5. Main execution & self-check ---------- */
function main() {
  const t0 = Date.now();

  // 1. Build actor bundle without altering real bundles afterward
  const buildRes = spawnSync(process.execPath, [path.join(ROOT, "tools", "build-actor.js")], {
    cwd: ROOT,
    encoding: "utf8",
  });
  ok(
    "actor bundle builds cleanly via tools/build-actor.js",
    buildRes.status === 0,
    buildRes.status === 0 ? "exit 0" : (buildRes.stderr || buildRes.stdout)
  );
  if (buildRes.status !== 0) process.exit(1);

  const actorBundlePath = path.join(ROOT, "base44", "actors", "game", "rules.bundle.js");
  const actorSrc = fs.readFileSync(actorBundlePath, "utf8");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ep-bundle-scramble-"));
  try {
    const normalPath = path.join(tmpDir, "rules.normal.bundle.js");
    const scrambledPath = path.join(tmpDir, "rules.scrambled.bundle.js");
    const buggyPath = path.join(tmpDir, "rules.buggy.bundle.js");

    fs.writeFileSync(normalPath, actorSrc, "utf8");

    // 2. Scramble class bindings in a temp copy
    const { code: scrambledSrc, renamedClasses } = scrambleClassBindings(actorSrc, "_x");
    fs.writeFileSync(scrambledPath, scrambledSrc, "utf8");

    const scrambledEP = loadBundleInVm(scrambledPath);
    const classNamesToVerify = [
      ["EP.Rng", scrambledEP && scrambledEP.Rng],
      ["EP.Hearts", scrambledEP && scrambledEP.Hearts],
      ["EP.CharacterType", scrambledEP && scrambledEP.CharacterType],
      ["EP.CharacterType.Cooperative", scrambledEP && scrambledEP.CharacterType && scrambledEP.CharacterType.Cooperative],
      ["EP.CharacterType.Independent", scrambledEP && scrambledEP.CharacterType && scrambledEP.CharacterType.Independent],
      ["EP.CharacterType.Contrarian", scrambledEP && scrambledEP.CharacterType && scrambledEP.CharacterType.Contrarian],
      ["EP.Wallet", scrambledEP && scrambledEP.Wallet],
      ["EP.PlayerStatus", scrambledEP && scrambledEP.PlayerStatus],
      ["EP.Attributes", scrambledEP && scrambledEP.Attributes],
      ["EP.PathTracker", scrambledEP && scrambledEP.PathTracker],
      ["EP.Player", scrambledEP && scrambledEP.Player],
      ["EP.Team", scrambledEP && scrambledEP.Team],
      ["EP.Sabotage", scrambledEP && scrambledEP.Sabotage],
      ["EP.Accusation", scrambledEP && scrambledEP.Accusation],
      ["EP.Gift", scrambledEP && scrambledEP.Gift],
      ["EP.Round", scrambledEP && scrambledEP.Round],
      ["EP.Vote", scrambledEP && scrambledEP.Vote],
      ["EP.MirrorParts.MirrorLobby", scrambledEP && scrambledEP.MirrorParts && scrambledEP.MirrorParts.MirrorLobby],
      ["EP.MirrorParts.SetupCrew", scrambledEP && scrambledEP.MirrorParts && scrambledEP.MirrorParts.SetupCrew],
      ["EP.MirrorParts.DanceCrew", scrambledEP && scrambledEP.MirrorParts && scrambledEP.MirrorParts.DanceCrew],
      ["EP.Trial", scrambledEP && scrambledEP.Trial],
      ["EP.Trial.FalloutShelterTrial", scrambledEP && scrambledEP.Trial && scrambledEP.Trial.FalloutShelterTrial],
      ["EP.Trial.AutoTrial", scrambledEP && scrambledEP.Trial && scrambledEP.Trial.AutoTrial],
      ["EP.Trial.SplitBriefTrial", scrambledEP && scrambledEP.Trial && scrambledEP.Trial.SplitBriefTrial],
      ["EP.Trial.MirrorTrial", scrambledEP && scrambledEP.Trial && scrambledEP.Trial.MirrorTrial],
      ["EP.Trial.JudgedTrial", scrambledEP && scrambledEP.Trial && scrambledEP.Trial.JudgedTrial],
      ["EP.Trial.GeekWeekTrial", scrambledEP && scrambledEP.Trial && scrambledEP.Trial.GeekWeekTrial],
      ["EP.Trial.BlindBuildTrial", scrambledEP && scrambledEP.Trial && scrambledEP.Trial.BlindBuildTrial],
      ["EP.Trial.BugBashTrial", scrambledEP && scrambledEP.Trial && scrambledEP.Trial.BugBashTrial],
      ["EP.Trial.GauntletTrial", scrambledEP && scrambledEP.Trial && scrambledEP.Trial.GauntletTrial],
      ["EP.GauntletPuzzles.FinishLinePuzzle", scrambledEP && scrambledEP.GauntletPuzzles && scrambledEP.GauntletPuzzles.FinishLinePuzzle],
      ["EP.GauntletPuzzles.BadgeBarcodePuzzle", scrambledEP && scrambledEP.GauntletPuzzles && scrambledEP.GauntletPuzzles.BadgeBarcodePuzzle],
      ["EP.GauntletPuzzles.EavesdropPuzzle", scrambledEP && scrambledEP.GauntletPuzzles && scrambledEP.GauntletPuzzles.EavesdropPuzzle],
      ["EP.GauntletPuzzles.WipedBoardPuzzle", scrambledEP && scrambledEP.GauntletPuzzles && scrambledEP.GauntletPuzzles.WipedBoardPuzzle],
      ["EP.GauntletPuzzles.SoftenMessagePuzzle", scrambledEP && scrambledEP.GauntletPuzzles && scrambledEP.GauntletPuzzles.SoftenMessagePuzzle],
      ["EP.GauntletPuzzles.EscapeLoopPuzzle", scrambledEP && scrambledEP.GauntletPuzzles && scrambledEP.GauntletPuzzles.EscapeLoopPuzzle],
      ["EP.Attendance", scrambledEP && scrambledEP.Attendance],
      ["EP.Timer", scrambledEP && scrambledEP.Timer],
      ["EP.Economy", scrambledEP && scrambledEP.Economy],
      ["EP.ReadyCheck", scrambledEP && scrambledEP.ReadyCheck],
      ["EP.Game", scrambledEP && scrambledEP.Game],
    ];
    const allEndedX = classNamesToVerify.every(([, fn]) => typeof fn === "function" && fn.name.endsWith("_x"));
    const propsKept = scrambledEP && scrambledEP.Trial && scrambledEP.Trial.FalloutShelterTrial && !scrambledEP.Trial.FalloutShelterTrial_x;
    ok(
      "scrambler renames class bindings with _x while keeping property names intact",
      renamedClasses.length > 0 && allEndedX && !!propsKept,
      `${renamedClasses.length} classes renamed (e.g. Game->${scrambledEP.Game.name}, GeekWeekTrial->${scrambledEP.Trial.GeekWeekTrial.name})`
    );

    // 3-7. Run normal vs scrambled with same seed across all levels + mid-trial save/load
    const cmp = compareRuns(normalPath, scrambledPath, SEED);
    ok(
      "normal and scrambled runs finish without crash",
      cmp.ok || (cmp.stage !== "normal-run" && cmp.stage !== "scrambled-run"),
      cmp.stage === "normal-run" || cmp.stage === "scrambled-run" ? cmp.error : "no crashes"
    );

    if (cmp.normalRun && cmp.candRun) {
      const levels = cmp.normalRun.levelsInGame;
      const allVisited = levels.every(lv => cmp.normalRun.midTrialSaves.has(lv.n) && cmp.candRun.midTrialSaves.has(lv.n));
      ok(
        "every level in EP.Round.LEVELS reached and saved/loaded mid-trial",
        allVisited,
        levels.map(l => `L${l.n}:${l.trialKind}`).join(", ")
      );

      const allRealTrialsRan = levels.every(lv => {
        const rN = cmp.normalRun.reports.get(lv.n);
        const rS = cmp.candRun.reports.get(lv.n);
        return rN && rN.realTrialRan && rS && rS.realTrialRan;
      });
      ok(
        "every level ran its real trial code (no bot-only random skips)",
        allRealTrialsRan,
        levels.map(l => {
          const r = cmp.normalRun.reports.get(l.n);
          return `L${l.n}(${l.trialKind}):${r ? r.humanActions + " acts" : "none"}`;
        }).join(", ")
      );

      for (const lv of levels) {
        const rep = cmp.normalRun.reports.get(lv.n);
        console.log(`  L${lv.n} [${lv.trialKind}]: ${rep.drivenBy} -> realTrialRan=${rep.realTrialRan}, midTrialSaved=${rep.midTrialSaved}, humanActions=${rep.humanActions}`);
      }

      const everyPlayerHasEnding =
        cmp.normalRun.endings.length === 16 &&
        cmp.normalRun.endings.every(e => typeof e.ending === "string" && e.ending.length > 0) &&
        cmp.candRun.endings.length === 16 &&
        cmp.candRun.endings.every(e => typeof e.ending === "string" && e.ending.length > 0);
      ok(
        "every player gets an ending in both runs",
        everyPlayerHasEnding,
        `16/16 endings (sample: ${cmp.normalRun.endings[0].ending})`
      );
    }

    ok(
      "normal and scrambled states match at every mid-trial save and at the end",
      cmp.ok,
      cmp.ok ? `all ${cmp.normalRun.levelsInGame.length} mid-trial saves and final state identical` : cmp.error
    );

    // 8. Self-check: break one Trial.register call in a separate temp scrambled copy to fall back to C.name (52c7bcc bug)
    const regPattern = /Trial\.register\(\s*"geekWeek"\s*,\s*(GeekWeekTrial_x)\s*,\s*"GeekWeekTrial"\s*\)/;
    if (!regPattern.test(scrambledSrc)) {
      throw new Error("Self-check setup error: could not find Trial.register(\"geekWeek\", ...) in scrambled bundle.");
    }
    const buggySrc = scrambledSrc.replace(regPattern, 'Trial.register("geekWeek", $1)');
    fs.writeFileSync(buggyPath, buggySrc, "utf8");

    const bugCmp = compareRuns(normalPath, buggyPath, SEED);
    ok(
      "self-check: catches 52c7bcc Trial.register C.name fallback bug on scrambled bundle",
      bugCmp.ok === false,
      bugCmp.ok ? "BUG WAS NOT CAUGHT" : `caught at ${bugCmp.stage}: ${bugCmp.error.split("\n")[0]}`
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(`\n${pass} passed, ${fail} failed  (${elapsed} s)`);
  process.exit(fail ? 1 : 0);
}

main();
