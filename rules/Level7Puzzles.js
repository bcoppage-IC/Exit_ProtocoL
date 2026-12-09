/* Level 7 Graduation Gauntlet: the six real room puzzles. Each one plugs into the puzzle interface in
   Level7Parts.js and draws its content from its bank in gauntletBanks.js with the seeded Rng at trial
   start (no later Rng draws). Rule code only. No screen code. Browser and Node.

   Every puzzle:
     static create(rng, { roomId })   picks its bank entry and any seeded order or key
     open(now)                        optional: the room was opened (the Kitchen starts its flash)
     view(now)                        player view: never the answer
     answer(input, now)               -> { ok, correct, mistake }  ok false = refused (costs nothing);
                                         correct = solved; mistake false = a step forward (no mistake)
     botMove(wrong)                   internal rules path for bots: the next input (wrong or right)
     note()                           optional: the clue shown once solved
     get solved, toJSON(), static fromJSON(d)

   Inputs (the answer input, extended where a puzzle needs it):
     finishLine     ["C","A","D","B"]        the 4 teams, 1st to 4th
     badgeBarcode   "kettle"                 the word (capitals and spaces ignored)
     eavesdrop      "code bug pixel data"    the 4 words, or an array (order, capitals, spaces ignored)
     wipedBoard     [3, 0, 5, 1, 7, 2]        a label index (from the view) for each of the 6 boxes
     softenMessage  { click: i } then { pick: j }   click a phrase, then pick a replacement
     escapeLoop     { box: "d2" }             click the next connected box */
import { GAUNTLET } from "./gauntletData.js";
import { GAUNTLET_BANKS } from "./gauntletBanks.js";

const B = GAUNTLET_BANKS;
const TEAMS = ["A", "B", "C", "D"];
const ORD = ["1st", "2nd", "3rd", "4th"];
const refuse = reason => ({ ok: false, reason });
const pick = (rng, n) => Math.min(n - 1, Math.floor(rng() * n));
function shuffled(rng, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = pick(rng, i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/* Pure 32-bit hash (FNV-1a + Murmur3 mix) for the Kitchen's later word sets: no Rng draws after start. */
function pHash(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16;
  return h >>> 0;
}
function permutations(a) {
  if (a.length < 2) return [a.slice()];
  return a.flatMap((x, i) => permutations([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]));
}
const intIn = (x, n) => Number.isInteger(x) && x >= 0 && x < n;

/* ---------- 1. All Skate: Finish Line ---------- */
class FinishLinePuzzle {
  #bank = 0;
  #solved = false;
  static get kind() { return "finishLine"; }
  /* Is statement s true for finish order o (array of teams, 1st first)? */
  static truth(s, o) { return s.t === "pos" ? o[s.n - 1] === s.team : o.indexOf(s.a) < o.indexOf(s.b); }
  /* Every order where each team has exactly one true statement (the proof wants exactly one). */
  static solutions(entry) {
    return permutations(TEAMS).filter(o => TEAMS.every(t => entry[t].filter(s => FinishLinePuzzle.truth(s, o)).length === 1));
  }
  static text(s, speaker) {
    const name = t => (t === speaker ? "we" : "Team " + t);
    const cap = x => x.charAt(0).toUpperCase() + x.slice(1);
    if (s.t === "pos") return cap(name(s.team)) + " finished " + ORD[s.n - 1] + ".";
    return cap(name(s.a)) + " finished ahead of " + (s.b === speaker ? "us" : "Team " + s.b) + ".";
  }
  static create(rng) { const p = new FinishLinePuzzle(); p.#bank = pick(rng, B.allskate.puzzles.length); return p; }
  get #entry() { return B.allskate.puzzles[this.#bank]; }
  get #answer() { return FinishLinePuzzle.solutions(this.#entry)[0]; }
  get solved() { return this.#solved; }
  view() {
    return {
      kind: "finishLine", title: B.allskate.title, prompt: B.allskate.prompt, teams: TEAMS.slice(),
      statements: TEAMS.map(t => ({ team: t, lines: this.#entry[t].map(s => FinishLinePuzzle.text(s, t)) })),
      solved: this.#solved,
    };
  }
  answer(input) {
    if (this.#solved) return refuse("Already solved.");
    if (!Array.isArray(input) || input.length !== 4 || new Set(input).size !== 4 || !input.every(t => TEAMS.includes(t))) return refuse("Put all four teams in order.");
    const correct = input.join("") === this.#answer.join("");
    if (correct) this.#solved = true;
    return { ok: true, correct, mistake: !correct };
  }
  botMove(wrong) { const a = this.#answer.slice(); if (wrong) [a[0], a[1]] = [a[1], a[0]]; return a; }
  botSolve() { this.#solved = true; }
  toJSON() { return { kind: "finishLine", bank: this.#bank, solved: this.#solved }; }
  static fromJSON(d) { const p = new FinishLinePuzzle(); p.#bank = intIn(d.bank, B.allskate.puzzles.length) ? d.bank : 0; p.#solved = !!d.solved; return p; }
}

/* ---------- 2. Reception: Badge Barcode ---------- */
class BadgeBarcodePuzzle {
  #word = 0;
  #key = [];          // [[letter, bars], ...] sorted by letter
  #solved = false;
  static get kind() { return "badgeBarcode"; }
  static create(rng) {
    const R = B.reception, p = new BadgeBarcodePuzzle();
    p.#word = pick(rng, R.words.length);
    const word = R.words[p.#word];
    const own = [...new Set(word.split(""))];
    const others = shuffled(rng, "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").filter(c => !own.includes(c)));
    const letters = [...own, ...others.slice(0, Math.max(0, R.keyLetters - own.length))].sort();
    const all = Array.from({ length: 1 << R.bars }, (_, i) => i.toString(2).padStart(R.bars, "0"));
    const bars = shuffled(rng, all);
    p.#key = letters.map((c, i) => [c, bars[i]]);
    return p;
  }
  get #text() { return B.reception.words[this.#word]; }
  get key() { return this.#key.map(([c, b]) => [c, b]); }
  get solved() { return this.#solved; }
  barcode() { const m = new Map(this.#key); return this.#text.split("").map(c => m.get(c)); }
  view() {
    return {
      kind: "badgeBarcode", title: B.reception.title, prompt: B.reception.prompt,
      key: this.#key.map(([letter, bars]) => ({ letter, bars })), barcode: this.barcode(), solved: this.#solved,
    };
  }
  static norm(x) { return String(x == null ? "" : x).toUpperCase().replace(/\s+/g, ""); }
  answer(input) {
    if (this.#solved) return refuse("Already solved.");
    const w = BadgeBarcodePuzzle.norm(input);
    if (!w) return refuse("Type the word first.");
    const correct = w === this.#text;
    if (correct) this.#solved = true;
    return { ok: true, correct, mistake: !correct };
  }
  botMove(wrong) { return wrong ? this.#text.split("").reverse().join("") : this.#text.toLowerCase(); }
  botSolve() { this.#solved = true; }
  toJSON() { return { kind: "badgeBarcode", word: this.#word, key: this.key, solved: this.#solved }; }
  static fromJSON(d) {
    const p = new BadgeBarcodePuzzle();
    p.#word = intIn(d.word, B.reception.words.length) ? d.word : 0;
    p.#key = Array.isArray(d.key) ? d.key.map(([c, b]) => [c, b]) : [];
    p.#solved = !!d.solved;
    return p;
  }
}

/* ---------- 3. Kitchen: Eavesdrop ---------- */
class EavesdropPuzzle {
  #setSeed = 0;       // drawn once at start; each later set is a pure hash of it (no Rng draws)
  #setIndex = 0;      // which set is flashing now (a wrong answer moves to the next set)
  #flashStart = null; // when the current set began flashing (Game's clock); saved, never replayed
  #solved = false;
  static get kind() { return "eavesdrop"; }
  static create(rng) { const p = new EavesdropPuzzle(); p.#setSeed = Math.floor(rng() * 4294967296) >>> 0; return p; }
  /* Set k: perSet distinct words from the bank, a pure seeded shuffle. */
  static wordsFor(setSeed, k) {
    const a = B.kitchen.words.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = pHash(setSeed + "|" + k + "|" + i) % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a.slice(0, B.kitchen.perSet);
  }
  get words() { return EavesdropPuzzle.wordsFor(this.#setSeed, this.#setIndex); }
  get flashStart() { return this.#flashStart; }
  get flashEndsAt() { return this.#flashStart == null ? null : this.#flashStart + B.kitchen.perSet * GAUNTLET.FLASH_MS; }
  get solved() { return this.#solved; }
  /* The first open starts the flash. Reopening (after B, or a reload) never restarts it. */
  open(now) { if (this.#flashStart == null && !this.#solved) this.#flashStart = now == null ? 0 : now; }
  /* Pure read: when the current word flash finishes (null once solved, not started, or already past). */
  nextDeadline(now = null) {
    if (this.#solved || this.#flashStart == null) return null;
    const end = this.flashEndsAt;
    if (now != null && now >= end) return null;
    return end;
  }
  view(now = null) {
    const F = GAUNTLET.FLASH_MS, n = B.kitchen.perSet;
    const started = this.#flashStart != null;
    const flashing = !this.#solved && started && now != null && now >= this.#flashStart && now < this.flashEndsAt;
    const i = flashing ? Math.floor((now - this.#flashStart) / F) : null;
    return {
      kind: "eavesdrop", title: B.kitchen.title, prompt: B.kitchen.prompt, count: n, flashMs: F,
      flashing, word: flashing ? this.words[i] : null, shown: flashing ? i + 1 : null,
      wordMsLeft: flashing ? this.#flashStart + (i + 1) * F - now : null,
      typeNow: !this.#solved && started && !flashing, attempt: this.#setIndex + 1,
      solved: this.#solved, note: this.#solved ? this.note() : null,
    };
  }
  static tokens(x) { return (Array.isArray(x) ? x.join(" ") : String(x == null ? "" : x)).toUpperCase().split(/[\s,]+/).filter(Boolean); }
  answer(input, now = null) {
    if (this.#solved) return refuse("Already solved.");
    if (this.#flashStart == null) return refuse("Open the room first.");
    const got = EavesdropPuzzle.tokens(input);
    if (!got.length) return refuse("Type the words first.");
    const want = this.words;
    const correct = got.length === want.length && got.slice().sort().join("|") === want.slice().sort().join("|");
    if (correct) { this.#solved = true; return { ok: true, correct: true, mistake: false }; }
    this.#setIndex += 1;                                       // a new seeded set flashes from now
    this.#flashStart = now == null ? this.#flashStart : now;
    return { ok: true, correct: false, mistake: true, reflash: true };
  }
  note() { return { ...B.kitchen.note }; }
  botMove(wrong) { const w = this.words; return (wrong ? w.slice(0, w.length - 1) : w).join(" "); }
  botSolve() { this.#solved = true; }
  toJSON() { return { kind: "eavesdrop", setSeed: this.#setSeed, setIndex: this.#setIndex, flashStart: this.#flashStart, solved: this.#solved }; }
  static fromJSON(d) {
    const p = new EavesdropPuzzle();
    p.#setSeed = Number.isInteger(d.setSeed) ? d.setSeed >>> 0 : 0;
    p.#setIndex = Number.isInteger(d.setIndex) ? d.setIndex : 0;
    p.#flashStart = d.flashStart == null ? null : d.flashStart;
    p.#solved = !!d.solved;
    return p;
  }
}

/* ---------- 4. Breakout Room: Wiped Board ---------- */
class WipedBoardPuzzle {
  #flow = 0;
  #labels = [];       // the 6 labels and 2 decoys in a seeded order (shown as is)
  #solved = false;
  static get kind() { return "wipedBoard"; }
  /* Does label fit hint? Same length; every unwiped letter matches (capitals ignored). */
  static fits(label, hint) {
    if (label.length !== hint.length) return false;
    for (let i = 0; i < hint.length; i++) if (hint[i] !== "_" && hint[i].toLowerCase() !== label[i].toLowerCase()) return false;
    return true;
  }
  static create(rng) {
    const p = new WipedBoardPuzzle();
    p.#flow = pick(rng, B.breakout.flows.length);
    const f = B.breakout.flows[p.#flow];
    p.#labels = shuffled(rng, [...f.boxes.map(b => b.label), ...f.decoys]);
    return p;
  }
  get #f() { return B.breakout.flows[this.#flow]; }
  get solved() { return this.#solved; }
  view() {
    return {
      kind: "wipedBoard", title: B.breakout.title, prompt: B.breakout.prompt, name: this.#f.name,
      boxes: this.#f.boxes.map((b, i) => ({ box: i, hint: b.hint, next: i + 1 < this.#f.boxes.length ? i + 1 : null })),
      labels: this.#labels.slice(), noteFaded: !this.#solved, solved: this.#solved, note: this.#solved ? this.note() : null,
    };
  }
  answer(input) {
    if (this.#solved) return refuse("Already solved.");
    const n = this.#f.boxes.length;
    if (!Array.isArray(input) || input.length !== n || !input.every(x => intIn(x, this.#labels.length))) return refuse("Put a label in every box.");
    if (new Set(input).size !== n) return refuse("Each label fits one box only.");
    const correct = input.every((x, i) => this.#labels[x] === this.#f.boxes[i].label);
    if (correct) this.#solved = true;
    return { ok: true, correct, mistake: !correct };
  }
  note() { return { from: "board", text: this.#f.note }; }
  botMove(wrong) {
    const a = this.#f.boxes.map(b => this.#labels.indexOf(b.label));
    if (wrong) [a[0], a[1]] = [a[1], a[0]];
    return a;
  }
  botSolve() { this.#solved = true; }
  toJSON() { return { kind: "wipedBoard", flow: this.#flow, labels: this.#labels.slice(), solved: this.#solved }; }
  static fromJSON(d) {
    const p = new WipedBoardPuzzle();
    p.#flow = intIn(d.flow, B.breakout.flows.length) ? d.flow : 0;
    const f = B.breakout.flows[p.#flow];
    p.#labels = Array.isArray(d.labels) ? d.labels.slice() : [...f.boxes.map(b => b.label), ...f.decoys];
    p.#solved = !!d.solved;
    return p;
  }
}

/* ---------- 5. Wellness Room: Soften the Message ---------- */
class SoftenMessagePuzzle {
  #msg = 0;
  #orders = {};       // phrase index -> seeded order of its 3 replacements (index 0 in the bank is right)
  #fixed = [];        // softened phrase indexes, in the order fixed
  #selected = null;   // the clicked harsh phrase waiting for a replacement
  #solved = false;
  static get kind() { return "softenMessage"; }
  static create(rng) {
    const p = new SoftenMessagePuzzle();
    p.#msg = pick(rng, B.wellness.messages.length);
    B.wellness.messages[p.#msg].phrases.forEach((ph, i) => { if (ph.harsh) p.#orders[i] = shuffled(rng, [0, 1, 2]); });
    return p;
  }
  get #m() { return B.wellness.messages[this.#msg]; }
  get #harsh() { return this.#m.phrases.map((ph, i) => (ph.harsh ? i : -1)).filter(i => i >= 0); }
  get solved() { return this.#solved; }
  view() {
    const sel = this.#selected;
    return {
      kind: "softenMessage", title: B.wellness.title, prompt: B.wellness.prompt, to: this.#m.to,
      phrases: this.#m.phrases.map((ph, i) => ({ phrase: i, text: this.#fixed.includes(i) ? ph.harsh[0] : ph.text, softened: this.#fixed.includes(i) })),
      selected: sel, choices: sel == null ? null : this.#orders[sel].map(j => this.#m.phrases[sel].harsh[j]),
      softened: this.#fixed.length, needed: this.#harsh.length, signOff: B.wellness.signOff, solved: this.#solved,
    };
  }
  answer(input) {
    if (this.#solved) return refuse("Already solved.");
    const ph = this.#m.phrases;
    if (input && input.click != null) {
      const i = input.click;
      if (!intIn(i, ph.length)) return refuse("Click a phrase in the message.");
      if (this.#fixed.includes(i)) return refuse("That phrase is already softened.");
      if (!ph[i].harsh) { this.#selected = null; return { ok: true, correct: false, mistake: true }; }
      this.#selected = i;
      return { ok: true, correct: false, mistake: false, selected: i };
    }
    if (input && input.pick != null) {
      const sel = this.#selected;
      if (sel == null) return refuse("Click a harsh phrase first.");
      if (!intIn(input.pick, 3)) return refuse("Pick one of the three choices.");
      if (this.#orders[sel][input.pick] !== 0) return { ok: true, correct: false, mistake: true };
      this.#fixed.push(sel);
      this.#selected = null;
      if (this.#fixed.length === this.#harsh.length) { this.#solved = true; return { ok: true, correct: true, mistake: false }; }
      return { ok: true, correct: false, mistake: false, softened: this.#fixed.length };
    }
    return refuse("Click a phrase or pick a choice.");
  }
  botMove(wrong) {
    if (wrong) return { click: this.#m.phrases.findIndex(ph => !ph.harsh) };
    if (this.#selected != null) return { pick: this.#orders[this.#selected].indexOf(0) };
    return { click: this.#harsh.find(i => !this.#fixed.includes(i)) };
  }
  botSolve() { this.#solved = true; }
  toJSON() {
    return { kind: "softenMessage", msg: this.#msg, orders: Object.fromEntries(Object.entries(this.#orders).map(([k, v]) => [k, v.slice()])),
      fixed: this.#fixed.slice(), selected: this.#selected, solved: this.#solved };
  }
  static fromJSON(d) {
    const p = new SoftenMessagePuzzle();
    p.#msg = intIn(d.msg, B.wellness.messages.length) ? d.msg : 0;
    p.#orders = {};
    for (const [k, v] of Object.entries(d.orders || {})) p.#orders[k] = v.slice();
    p.#fixed = Array.isArray(d.fixed) ? d.fixed.slice() : [];
    p.#selected = d.selected == null ? null : d.selected;
    p.#solved = !!d.solved;
    return p;
  }
}

/* ---------- 6. High Tea: Escape the Loop ---------- */
class EscapeLoopPuzzle {
  #chart = 0;
  #path = [];         // boxes clicked so far from Start (a loop cuts it back to the last decision box)
  #solved = false;
  static get kind() { return "escapeLoop"; }
  static exits(box) { return box.kind === "decision" ? [box.yes, box.no] : box.next ? [box.next] : []; }
  static create(rng) { const p = new EscapeLoopPuzzle(); p.#chart = pick(rng, B.hightea.charts.length); p.#path = [B.hightea.charts[p.#chart].start]; return p; }
  get #c() { return B.hightea.charts[this.#chart]; }
  #box(id) { return this.#c.boxes.find(b => b.id === id); }
  get solved() { return this.#solved; }
  get path() { return this.#path.slice(); }
  /* Only the current box's exits are shown, so a wrong branch looks like progress until it loops. */
  view() {
    const cur = this.#box(this.#path[this.#path.length - 1]);
    const exits = cur.kind === "decision" ? { yes: cur.yes, no: cur.no } : cur.next ? { next: cur.next } : {};
    return {
      kind: "escapeLoop", title: B.hightea.title, opening: B.hightea.opening, story: this.#c.story, prompt: B.hightea.prompt,
      boxes: this.#c.boxes.map(b => ({ id: b.id, kind: b.kind, text: b.text })),
      path: this.#path.slice(), current: cur.id, exits, solved: this.#solved,
    };
  }
  answer(input) {
    if (this.#solved) return refuse("Already solved.");
    const id = input && input.box;
    const cur = this.#box(this.#path[this.#path.length - 1]);
    if (!EscapeLoopPuzzle.exits(cur).includes(id)) return refuse("Click a box connected to where you are.");
    if (this.#path.includes(id)) {                            // it loops: back to the last decision box
      let k = this.#path.length - 1;
      while (k > 0 && this.#box(this.#path[k]).kind !== "decision") k -= 1;
      this.#path = this.#path.slice(0, k + 1);
      return { ok: true, correct: false, mistake: true, looped: true, back: this.#path[k] };
    }
    this.#path.push(id);
    if (this.#box(id).kind === "done") { this.#solved = true; return { ok: true, correct: true, mistake: false }; }
    return { ok: true, correct: false, mistake: false, at: id };
  }
  botMove(wrong) {
    const cur = this.#box(this.#path[this.#path.length - 1]);
    if (cur.kind !== "decision") return { box: cur.next };
    const right = cur.answer === "yes" ? cur.yes : cur.no;
    return { box: wrong ? (right === cur.yes ? cur.no : cur.yes) : right };
  }
  botSolve() { this.#solved = true; }
  toJSON() { return { kind: "escapeLoop", chart: this.#chart, path: this.#path.slice(), solved: this.#solved }; }
  static fromJSON(d) {
    const p = new EscapeLoopPuzzle();
    p.#chart = intIn(d.chart, B.hightea.charts.length) ? d.chart : 0;
    p.#path = Array.isArray(d.path) && d.path.length ? d.path.slice() : [B.hightea.charts[p.#chart].start];
    p.#solved = !!d.solved;
    return p;
  }
}

const KINDS = {
  finishLine: FinishLinePuzzle, badgeBarcode: BadgeBarcodePuzzle, eavesdrop: EavesdropPuzzle,
  wipedBoard: WipedBoardPuzzle, softenMessage: SoftenMessagePuzzle, escapeLoop: EscapeLoopPuzzle,
};
const GauntletPuzzles = {
  KINDS,
  ROOMS: { allskate: "finishLine", reception: "badgeBarcode", kitchen: "eavesdrop", breakout: "wipedBoard", wellness: "softenMessage", hightea: "escapeLoop" },
  FinishLinePuzzle, BadgeBarcodePuzzle, EavesdropPuzzle, WipedBoardPuzzle, SoftenMessagePuzzle, EscapeLoopPuzzle,
  fromJSON(d) { const C = d && KINDS[d.kind]; return C ? C.fromJSON(d) : null; },
};

export { GauntletPuzzles };
