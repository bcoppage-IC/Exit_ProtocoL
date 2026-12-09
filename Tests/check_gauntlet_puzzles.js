/* Level 7 Graduation Gauntlet: the six real room puzzles and their banks.
   Part A proves every bank entry (one valid finish order, unique barcode keys, hints that fit one
   label, exactly 3 harsh phrases with 1 right replacement each, one loop-free flowchart path).
   Part B plays each puzzle through Game: right and wrong answers, mistake counts, same seed same
   puzzles, save and load mid-puzzle (mid-flash in the Kitchen, mid-path in High Tea), views that
   never hold answers, and bots that finish rooms with the real puzzles.
   Fixed seeds throughout. Never uses Math.random.  Run from the repo folder:
   node Tests/check_gauntlet_puzzles.js */
const EP = require("../rules/index.js");
const { Bots, Game, Rng, Team, Player, GAUNTLET, GAUNTLET_BANKS: BK, GauntletPuzzles: GP } = EP;

let pass = 0, fail = 0;
function expect(label, ok, detail) {
  console.log((ok ? "PASS  " : "FAIL  ") + label + (detail !== undefined ? "  -> " + detail : ""));
  ok ? pass++ : fail++;
}
const KEYS = Player.KEYS;
const BOTHOOK = {
  onStart: (g, name) => { if (name === "graduation") Bots.graduation(g); else if (name === "gauntlet") Bots.gauntlet(g, g.now()); },
  onTickTo: (g, l, i) => Bots.gauntlet(g, l, i),
};
function mkGame(seed, humanIdx = [0]) {
  const ps = Array.from({ length: 16 }, (_, i) => Bots.makePlayer(600 + i, "GP" + i, ["coop", "indep", "contra"][i % 3]));
  for (const i of humanIdx) ps[i].isBot = false;
  const teams = [0, 1, 2, 3].map(i => new Team({ id: "gpT" + i, name: "GP Team " + i, members: ps.slice(i * 4, i * 4 + 4) }));
  const clock = { now: 1000000 };
  const g = new Game({ teams, rng: Rng.seeded(seed), clock: () => clock.now, hooks: BOTHOOK });
  g.jumpToLevel(7); g.advance();
  for (const p of g.players) if (p.earned > 0) g.autoPlacePoints(p, {});
  g.tick(clock.now);
  return { g, ps, clock, t: g.round.trial, me: ps[0] };
}
const stateOf = (t, p) => t.toJSON().players.find(([id]) => id === p.id)[1];
const pzOf = (t, p, idx) => { const st = stateOf(t, p); return GP.fromJSON(st.puzzles[idx == null ? st.cur : idx]); };
const roomOf = (t, p) => stateOf(t, p).rooms[stateOf(t, p).cur];
function hit(g, t, p) { for (let k = 0; k < 60; k++) { const r = g.gauntletAnswer(p, pzOf(t, p).botMove(false)); if (!r.ok || r.correct) return r; } return { ok: false }; }
/* Solve and settle rooms until the player stands in room `idx` (opened). */
function goTo(x, p, idx) {
  for (const k of KEYS) p.setAttrsForTest({ [k]: Math.min(5, p.max(k)) });
  while (stateOf(x.t, p).cur < idx) {
    x.g.gauntletOpenRoom(p, GAUNTLET.ROOMS[stateOf(x.t, p).cur].id);
    hit(x.g, x.t, p);
    const pay = KEYS.reduce((m, k) => (p.attr(k) > p.attr(m) ? k : m), KEYS[0]);
    const rew = KEYS.find(k => p.max(k) - p.attr(k) >= 3) || KEYS.find(k => p.max(k) > p.attr(k)) || KEYS[0];
    x.g.gauntletSettle(p, pay, rew);
  }
  x.g.gauntletOpenRoom(p, GAUNTLET.ROOMS[idx].id);
}
const view = (x, p) => x.g.gauntletView(p || x.me).puzzle;
const ROOM = { allskate: 1, reception: 2, kitchen: 3, breakout: 4, wellness: 5, hightea: 6 };

/* =====================================================================================
   Part A: bank proofs
   ===================================================================================== */
console.log("-- A1. All Skate (Finish Line): exactly one order gives every team exactly one true statement");
{
  const P = BK.allskate.puzzles;
  const orders = [];
  const ok = P.every(e => {
    const sols = GP.FinishLinePuzzle.solutions(e);
    if (sols.length === 1) orders.push(sols[0].join(""));
    return ["A", "B", "C", "D"].every(t => e[t].length === 2) && sols.length === 1;
  });
  expect("at least 6 puzzles; each team says exactly 2 things", P.length >= 6, P.length + " puzzles");
  expect("all 24 orders tested: exactly one order works for every puzzle", ok, orders.join(" "));
  expect("the answers differ across the bank and none is A, B, C, D", new Set(orders).size === P.length && !orders.includes("ABCD"));
  const sample = P[0];
  const truths = GP.FinishLinePuzzle.solutions(sample)[0];
  expect("in the answer, each team has one true and one false statement",
    ["A", "B", "C", "D"].every(t => sample[t].map(s => GP.FinishLinePuzzle.truth(s, truths)).sort().join() === "false,true"));
}

console.log("-- A2. Reception (Badge Barcode): unique patterns per key, and the barcode decodes to the word");
{
  const W = BK.reception.words;
  expect("at least 6 words, 4 to 6 letters, all capitals", W.length >= 6 && W.every(w => /^[A-Z]{4,6}$/.test(w)), W.join(","));
  let ok = true, seen = new Set(), bad = "";
  for (let s = 1; s <= 300; s++) {
    const p = GP.BadgeBarcodePuzzle.create(Rng.seeded(s));
    const key = p.key, word = W[p.toJSON().word];
    seen.add(word);
    const letters = key.map(k => k[0]), bars = key.map(k => k[1]);
    const dec = new Map(key.map(([c, b]) => [b, c]));
    const decoded = p.barcode().map(b => dec.get(b)).join("");
    const good = key.length === BK.reception.keyLetters && new Set(letters).size === letters.length && new Set(bars).size === bars.length &&
      bars.every(b => b.length === BK.reception.bars && /^[01]+$/.test(b)) && decoded === word && word.split("").every(c => letters.includes(c));
    if (!good && ok) { ok = false; bad = "seed " + s; }
  }
  expect("300 seeded keys: 10 letters, every letter's pattern unique, the barcode decodes to the word", ok, bad || "ok");
  expect("every word in the bank comes up", seen.size === W.length, seen.size + " of " + W.length);
}

console.log("-- A3. Kitchen (Eavesdrop): at least 16 distinct beginner words; sets of 4 distinct words");
{
  const W = BK.kitchen.words;
  expect("at least 16 distinct single words", W.length >= 16 && new Set(W).size === W.length && W.every(w => /^[A-Z]+$/.test(w)), W.length + " words");
  let ok = true;
  for (let s = 0; s < 50; s++) for (let k = 0; k < 6; k++) { const set = GP.EavesdropPuzzle.wordsFor(s * 7919, k); if (set.length !== 4 || new Set(set).size !== 4 || !set.every(w => W.includes(w))) ok = false; }
  expect("every set has 4 distinct bank words (50 seeds x 6 sets)", ok);
  expect("FLASH_MS starts at 1500 ms; the Watcher (NULL) points to the Breakout Room",
    GAUNTLET.FLASH_MS === 1500 && BK.kitchen.note.from === "NULL" && BK.kitchen.note.text === "Someone keeps slipping in and out of the Breakout Room.");
}

console.log("-- A4. Breakout Room (Wiped Board): 1 or 2 letters per hint; exactly one placement of 6 of the 8 labels fits every hint");
{
  const F = BK.breakout.flows;
  expect("at least 4 flows, each 6 boxes, 8 distinct labels (2 decoys)", F.length >= 4 && F.every(f => f.boxes.length === 6 && f.decoys.length === 2 && new Set([...f.boxes.map(b => b.label), ...f.decoys]).size === 8), F.length + " flows");
  const fits = GP.WipedBoardPuzzle.fits;
  const report = [];
  let shapeOk = true, uniqueOk = true, lenOk = true, ambOk = true, wordsOk = true;
  for (const f of F) {
    const labels = [...f.boxes.map(b => b.label), ...f.decoys];
    /* each hint: same length as its label, 1 or 2 letters kept, the rest "_"; it fits its own label */
    if (!f.boxes.every(b => b.hint.length === b.label.length && /^[_A-Za-z]+$/.test(b.hint) && [1, 2].includes(b.hint.replace(/_/g, "").length) && fits(b.label, b.hint))) shapeOk = false;
    if (!labels.every(l => /^[A-Z][a-z]+$/.test(l))) wordsOk = false;
    /* every way of placing 6 of the 8 labels into the 6 boxes (8x7x6x5x4x3 = 20160) */
    let count = 0, tried = 0, found = null;
    const used = new Array(labels.length).fill(false), pick = [];
    const go = i => {
      if (i === f.boxes.length) { tried++; if (pick.every((li, k) => fits(labels[li], f.boxes[k].hint))) { count++; found = pick.map(li => labels[li]); } return; }
      for (let li = 0; li < labels.length; li++) if (!used[li]) { used[li] = true; pick.push(li); go(i + 1); pick.pop(); used[li] = false; }
    };
    go(0);
    if (count !== 1 || found.join() !== f.boxes.map(b => b.label).join()) uniqueOk = false;
    if (!f.decoys.every(d => f.boxes.some(b => b.label.length === d.length))) lenOk = false;
    const fitCounts = f.boxes.map(b => labels.filter(l => fits(l, b.hint)).length);
    if (fitCounts.filter(n => n > 1).length < 2 || fitCounts.some(n => n > 2)) ambOk = false;
    report.push(f.name + ": " + tried + " placements, " + count + " fit; hints fit " + fitCounts.join(""));
  }
  expect("every hint keeps 1 or 2 letters and shows the length; labels are single work words", shapeOk && wordsOk);
  expect("all placements tried: exactly one fits every hint, and it is the real flow", uniqueOk, report.join("  |  "));
  expect("each decoy is as long as some real label", lenOk);
  expect("at least 2 hints per flow fit 2 labels; none fits more than 2", ambOk);
  expect("every sharpened note names the Wellness Room", F.every(f => /Wellness Room/.test(f.note)));
}

console.log("-- A5. Wellness Room (Soften the Message): exactly 3 harsh phrases, each with exactly 1 right replacement");
{
  const M = BK.wellness.messages;
  const BAD = /\b(damn|hell|crap|stupid|idiot|dumb|hate|shut up|useless|lazy)\b/i;
  expect("at least 3 messages", M.length >= 3, M.length);
  const ok = M.every(m => {
    const h = m.phrases.filter(p => p.harsh);
    return h.length === 3 && h.every(p => p.harsh.length === 3 && new Set(p.harsh).size === 3 && !p.harsh.includes(p.text)) &&
      m.phrases.some(p => !p.harsh);
  });
  expect("each message: 3 harsh phrases, 3 distinct choices each, the bank's first is the one right choice, some calm phrases", ok);
  const allText = JSON.stringify(M);
  expect("no profanity or insults anywhere in the bank", !BAD.test(allText));
  expect("the sign-off is exactly 'See you at 4. The guest holds the key.'", BK.wellness.signOff === "See you at 4. The guest holds the key.");
}

console.log("-- A6. High Tea (Escape the Loop): one loop-free path to Done; every wrong branch loops back");
{
  const C = BK.hightea.charts;
  expect("at least 3 flowcharts; the sponsor's opening is exact",
    C.length >= 3 && BK.hightea.opening === "In the shelter, one bag never fit, no matter how you turned it. A procedure works the same way. If a step sends you in circles, it doesn't belong. Leave it out.");
  const rep = [];
  const ok = C.every(c => {
    const box = id => c.boxes.find(b => b.id === id);
    const decisions = c.boxes.filter(b => b.kind === "decision");
    const shape = c.boxes.length >= 8 && c.boxes.length <= 10 && decisions.length === 3 &&
      c.boxes.filter(b => b.kind === "start").length === 1 && c.boxes.filter(b => b.kind === "done").length === 1 &&
      c.boxes.every(b => b.kind === "done" || (b.kind === "decision" ? box(b.yes) && box(b.no) : box(b.next))) &&
      decisions.every(d => d.answer === "yes" || d.answer === "no");
    const sentences = c.story.split(/(?<=\.)\s+/).length;
    /* walk with a choice per decision: "done" or "loop" (a box repeats) */
    const walk = choose => {
      const path = [c.start];
      for (let k = 0; k < 40; k++) {
        const b = box(path[path.length - 1]);
        if (b.kind === "done") return { end: "done", path };
        const nx = b.kind === "decision" ? (choose(b) === "yes" ? b.yes : b.no) : b.next;
        if (path.includes(nx)) return { end: "loop", path, to: nx };
        path.push(nx);
      }
      return { end: "stuck", path };
    };
    /* all 8 combinations of the 3 decisions: only the story's facts reach Done */
    let reachDone = 0;
    for (let m = 0; m < 8; m++) {
      const pick = d => (((m >> decisions.indexOf(d)) & 1) ? "yes" : "no");
      if (walk(pick).end === "done") reachDone += 1;
    }
    const right = walk(d => d.answer);
    /* each wrong branch: from its decision, follow the wrong arrow; it must come back to a box already on the path */
    let twoStep = false, wrongOk = true;
    for (const d of decisions) {
      const prefix = right.path.slice(0, right.path.indexOf(d.id) + 1);
      let at = d.answer === "yes" ? d.no : d.yes, steps = 0;
      const seen = prefix.slice();
      while (!seen.includes(at)) { const b = box(at); if (b.kind !== "step") { wrongOk = false; break; } seen.push(at); steps += 1; at = b.next; }
      if (!prefix.includes(at) || steps < 1) wrongOk = false;
      if (steps >= 2) twoStep = true;
    }
    rep.push(right.path.join(">"));
    return shape && sentences >= 2 && sentences <= 3 && right.end === "done" && reachDone === 1 && wrongOk && twoStep &&
      !/\b(yes|no)\b/i.test(c.story);
  });
  expect("8 to 10 boxes, 3 decisions, a 2 or 3 sentence story; only the facts reach Done (all 8 choices tried); every wrong branch loops to an earlier box, one after 2 steps",
    ok, rep.join("  |  "));
}

/* =====================================================================================
   Part B: the puzzles in play (through Game)
   ===================================================================================== */
console.log("-- B1. Every room has its real puzzle; the same seed gives the same puzzles");
{
  const a = mkGame(31), b = mkGame(31), c = mkGame(32);
  const kinds = Object.values(stateOf(a.t, a.me).puzzles).map(z => z.kind).join(",");
  expect("rooms 1 to 6: finishLine, badgeBarcode, eavesdrop, wipedBoard, softenMessage, escapeLoop", kinds === "finishLine,badgeBarcode,eavesdrop,wipedBoard,softenMessage,escapeLoop", kinds);
  const pz = x => JSON.stringify(x.t.toJSON().players.map(([id, st]) => st.puzzles));
  expect("same seed, same puzzles for every player", pz(a) === pz(b));
  expect("another seed, different puzzles", pz(a) !== pz(c));
  const mine = JSON.stringify(stateOf(a.t, a.me).puzzles), theirs = JSON.stringify(stateOf(a.t, a.ps[1]).puzzles);
  expect("each player gets their own draw", mine !== theirs);
}

console.log("-- B2. All Skate: wrong order is one mistake; incomplete is refused; right order solves");
{
  const x = mkGame(40); goTo(x, x.me, ROOM.allskate);
  const v = view(x);
  expect("view: 4 teams with 2 statements each in plain words", v.kind === "finishLine" && v.statements.every(s => s.lines.length === 2 && s.lines.every(l => /finished/.test(l))), v.statements[0].lines.join(" / "));
  const right = pzOf(x.t, x.me).botMove(false);
  const s = JSON.stringify(v);
  expect("view never holds the order, raw statements or true/false flags", !s.includes(right.join("")) && !s.includes('"' + right.join('","') + '"') && !/"t":|"truth"|true,|false,"/.test(s.replace(/"solved":false/, "")));
  expect("three teams: refused, no mistake", !x.g.gauntletAnswer(x.me, ["A", "B", "C"]).ok && roomOf(x.t, x.me).mistakes === 0);
  const w = x.g.gauntletAnswer(x.me, pzOf(x.t, x.me).botMove(true));
  expect("wrong order: one mistake", w.ok && !w.correct && w.mistakes === 1);
  const r = x.g.gauntletAnswer(x.me, right);
  expect("right order: solved", r.ok && r.correct && roomOf(x.t, x.me).status === "solved");
}

console.log("-- B3. Reception: capitals and spaces do not matter; a wrong word is one mistake");
{
  const x = mkGame(41); goTo(x, x.me, ROOM.reception);
  const v = view(x), word = BK.reception.words[stateOf(x.t, x.me).puzzles[2].word];
  expect("view: a 10-letter key card and the badge barcode", v.kind === "badgeBarcode" && v.key.length === 10 && v.barcode.length === word.length);
  expect("view never holds the word", !JSON.stringify(v).toUpperCase().includes(word));
  expect("empty: refused, no mistake", !x.g.gauntletAnswer(x.me, "   ").ok && roomOf(x.t, x.me).mistakes === 0);
  const w = x.g.gauntletAnswer(x.me, "TEA");
  expect("wrong word: one mistake", w.ok && !w.correct && w.mistakes === 1);
  const spaced = " " + word.toLowerCase().split("").join(" ") + " ";
  const r = x.g.gauntletAnswer(x.me, spaced);
  expect("the word in small letters with spaces: solved", r.ok && r.correct, JSON.stringify(spaced));
}

console.log("-- B4. Kitchen: one word at a time on Game's clock; a wrong try is a mistake and a new set flashes");
{
  const x = mkGame(42); goTo(x, x.me, ROOM.kitchen);
  const F = GAUNTLET.FLASH_MS, t0 = stateOf(x.t, x.me).puzzles[3].flashStart, words = pzOf(x.t, x.me).words;
  const seenWords = [];
  let onlyOne = true;
  for (let i = 0; i < 4; i++) {
    x.clock.now = t0 + i * F + 10;
    const v = view(x), s = JSON.stringify(v);
    seenWords.push(v.word);
    if (!v.flashing || words.filter(w => s.includes('"' + w + '"')).length !== 1) onlyOne = false;
  }
  expect("the flash starts when the room opens; each word shows for FLASH_MS, only the current one in the view", t0 === 1000000 && onlyOne && seenWords.join() === words.join(), seenWords.join(","));
  x.clock.now = t0 + 4 * F;
  const after = view(x);
  expect("after the flash: no words in the view, type now", !after.flashing && after.word === null && after.typeNow && words.every(w => !JSON.stringify(after).includes(w)));
  /* reload mid-flash continues the same schedule (no free replay) */
  const y = mkGame(42); goTo(y, y.me, ROOM.kitchen);
  y.clock.now = t0 + F + 500;
  const before = view(y).word;
  const re = Game.fromJSON(JSON.parse(JSON.stringify(y.g.toJSON())), { clock: () => y.clock.now, hooks: BOTHOOK });
  const vRe = re.gauntletView(re.players.find(p => p.id === y.me.id)).puzzle;
  expect("reload mid-flash: the same word at the same time, same start", vRe.word === before && vRe.shown === 2 && re.round.trial.toJSON().players.find(([id]) => id === y.me.id)[1].puzzles[3].flashStart === t0, before);
  re.gauntletOpenRoom(re.players.find(p => p.id === y.me.id), "kitchen");
  expect("reopening never restarts the flash", re.round.trial.toJSON().players.find(([id]) => id === y.me.id)[1].puzzles[3].flashStart === t0);
  /* answers */
  x.clock.now = t0 + 4 * F + 2000;
  expect("empty: refused, no mistake", !x.g.gauntletAnswer(x.me, "").ok && roomOf(x.t, x.me).mistakes === 0);
  const w = x.g.gauntletAnswer(x.me, words.slice(0, 3).join(" "));
  const st = stateOf(x.t, x.me).puzzles[3];
  expect("three of the four words: one mistake, and a new seeded set flashes from now", w.ok && !w.correct && w.mistakes === 1 && w.reflash && st.setIndex === 1 && st.flashStart === x.clock.now);
  const words2 = pzOf(x.t, x.me).words;
  expect("the new set differs from the first", words2.join() !== words.join(), words2.join(","));
  x.clock.now += 4 * F;
  const r = x.g.gauntletAnswer(x.me, "  " + words2.slice().reverse().map(w2 => w2.toLowerCase()).join("   ") + " ");
  expect("all four in any order, any capitals, extra spaces: solved", r.ok && r.correct);
  const notes = x.g.gauntletView(x.me).notes;
  expect("once solved, the Watcher (NULL) says: Someone keeps slipping in and out of the Breakout Room.",
    notes.some(n => n.roomId === "kitchen" && n.from === "NULL" && n.text === "Someone keeps slipping in and out of the Breakout Room."));
}

console.log("-- B5. Breakout Room: every box needs a label; a wrong check is one mistake; the note sharpens");
{
  const x = mkGame(43); goTo(x, x.me, ROOM.breakout);
  const v = view(x);
  const flow = BK.breakout.flows[stateOf(x.t, x.me).puzzles[4].flow];
  expect("view: 6 boxes with hints, 8 labels, a faded note", v.kind === "wipedBoard" && v.boxes.length === 6 && v.labels.length === 8 && v.noteFaded && v.note === null);
  expect("view never says which label goes where or which are decoys",
    v.boxes.every(b => Object.keys(b).sort().join() === "box,hint,next") && !/decoy|"label"/.test(JSON.stringify(v)) && !JSON.stringify(v).includes(flow.note));
  expect("five labels: refused, no mistake", !x.g.gauntletAnswer(x.me, [0, 1, 2, 3, 4]).ok && roomOf(x.t, x.me).mistakes === 0);
  expect("the same label twice: refused", !x.g.gauntletAnswer(x.me, [0, 0, 1, 2, 3, 4]).ok);
  const w = x.g.gauntletAnswer(x.me, pzOf(x.t, x.me).botMove(true));
  expect("a wrong board: one mistake", w.ok && !w.correct && w.mistakes === 1);
  const r = x.g.gauntletAnswer(x.me, pzOf(x.t, x.me).botMove(false));
  expect("the right board: solved, and the note sharpens toward the Wellness Room",
    r.ok && r.correct && x.g.gauntletView(x.me).notes.some(n => n.roomId === "breakout" && /Wellness Room/.test(n.text)));
}

console.log("-- B6. Wellness Room: click a harsh phrase, then pick; a wrong click and a wrong pick are one mistake each");
{
  const x = mkGame(44); goTo(x, x.me, ROOM.wellness);
  const msg = BK.wellness.messages[stateOf(x.t, x.me).puzzles[5].msg];
  const harsh = msg.phrases.map((p, i) => (p.harsh ? i : -1)).filter(i => i >= 0), calm = msg.phrases.findIndex(p => !p.harsh);
  const v0 = view(x), s0 = JSON.stringify(v0);
  expect("view: the message in phrases, the fixed sign-off, no choices yet", v0.kind === "softenMessage" && v0.phrases.length === msg.phrases.length && v0.signOff === "See you at 4. The guest holds the key." && v0.choices === null);
  expect("view never marks the harsh phrases or holds the right replacements", !/harsh/.test(s0.replace(v0.prompt, "")) && harsh.every(i => !s0.includes(msg.phrases[i].harsh[0])));
  expect("pick before a click: refused", !x.g.gauntletAnswer(x.me, { pick: 0 }).ok);
  const wc = x.g.gauntletAnswer(x.me, { click: calm });
  expect("clicking a calm phrase: one mistake", wc.ok && !wc.correct && wc.mistakes === 1);
  const c1 = x.g.gauntletAnswer(x.me, { click: harsh[0] });
  const v1 = view(x);
  expect("clicking a harsh phrase: no mistake, 3 choices appear (never marked)", c1.ok && c1.mistake === false && roomOf(x.t, x.me).mistakes === 1 && v1.choices.length === 3 && Object.keys(v1).every(k => !/right|correct|answer/.test(k)));
  const rightIdx = pzOf(x.t, x.me).botMove(false).pick;
  const wp = x.g.gauntletAnswer(x.me, { pick: (rightIdx + 1) % 3 });
  expect("a wrong pick: one mistake, the phrase stays selected", wp.ok && wp.mistakes === 2 && view(x).selected === harsh[0]);
  const rp = x.g.gauntletAnswer(x.me, { pick: rightIdx });
  expect("the right pick softens the phrase", rp.ok && !rp.correct && rp.mistake === false && view(x).phrases[harsh[0]].text === msg.phrases[harsh[0]].harsh[0]);
  expect("clicking a softened phrase: refused", !x.g.gauntletAnswer(x.me, { click: harsh[0] }).ok && roomOf(x.t, x.me).mistakes === 2);
  const r = hit(x.g, x.t, x.me);
  expect("all three softened: solved with 2 mistakes", r.ok && r.correct && roomOf(x.t, x.me).mistakes === 2);
}

console.log("-- B7. High Tea: one connected box at a time; a wrong branch looks like progress, then loops back");
{
  const x = mkGame(45); goTo(x, x.me, ROOM.hightea);
  const chart = BK.hightea.charts[stateOf(x.t, x.me).puzzles[6].chart];
  const v0 = view(x), s0 = JSON.stringify(v0);
  expect("view: the sponsor's opening, the story, every box, only the current box's exits",
    v0.kind === "escapeLoop" && v0.opening === BK.hightea.opening && v0.story === chart.story && v0.boxes.length === chart.boxes.length &&
    v0.boxes.every(b => Object.keys(b).sort().join() === "id,kind,text") && v0.current === chart.start);
  expect("view never holds the decision answers or the other boxes' arrows", !/"answer"|"yes":"\w+","no"/.test(s0.replace(JSON.stringify(v0.exits), "")));
  expect("a box that is not connected: refused, no mistake", !x.g.gauntletAnswer(x.me, { box: "done" }).ok && roomOf(x.t, x.me).mistakes === 0);
  /* find the 2-step wrong branch and walk it */
  const box = id => chart.boxes.find(b => b.id === id);
  const decisions = chart.boxes.filter(b => b.kind === "decision");
  const two = decisions.find(d => { const w = box(d.answer === "yes" ? d.no : d.yes); return w.kind === "step" && box(w.next).kind === "step"; });
  let steps = 0;
  while (view(x).current !== two.id) { x.g.gauntletAnswer(x.me, pzOf(x.t, x.me).botMove(false)); steps++; }
  const w1 = x.g.gauntletAnswer(x.me, { box: two.answer === "yes" ? two.no : two.yes });
  const w2 = x.g.gauntletAnswer(x.me, { box: view(x).exits.next });
  expect("the wrong branch's first 2 boxes count as progress (no mistake)", w1.ok && w1.mistake === false && w2.ok && w2.mistake === false && roomOf(x.t, x.me).mistakes === 0);
  /* mid-path save and load */
  const re = Game.fromJSON(JSON.parse(JSON.stringify(x.g.toJSON())), { clock: () => x.clock.now, hooks: BOTHOOK });
  const meRe = re.players.find(p => p.id === x.me.id);
  expect("save and load mid-path keeps the path", JSON.stringify(re.gauntletView(meRe).puzzle.path) === JSON.stringify(view(x).path));
  const loop = x.g.gauntletAnswer(x.me, { box: view(x).exits.next });
  expect("then it loops: one mistake, back to the last decision box", loop.ok && loop.looped && loop.mistakes === 1 && view(x).current === two.id, loop.back);
  const r = hit(x.g, x.t, x.me);
  expect("following the story's facts reaches Done: solved", r.ok && r.correct && pzOf(x.t, x.me).path.slice(-1)[0] === "done");
  x.g.gauntletSettle(x.me, KEYS.reduce((m, k) => (x.me.attr(k) > x.me.attr(m) ? k : m), KEYS[0]), KEYS.find(k => x.me.max(k) > x.me.attr(k)));
  expect("reaching Done gives the keycard", x.g.gauntletView(x.me).keycard);
}

console.log("-- B8. Save and load mid-puzzle for all six: the reloaded game ends the same as the uninterrupted one");
{
  /* Mid-puzzle states: All Skate after a mistake; Reception after a mistake; Kitchen mid-flash;
     Breakout after a mistake; Wellness with a phrase softened and another selected; High Tea mid-path. */
  const mid = {
    allskate: (x) => x.g.gauntletAnswer(x.me, pzOf(x.t, x.me).botMove(true)),
    reception: (x) => x.g.gauntletAnswer(x.me, "WRONG"),
    kitchen: (x) => { x.clock.now += GAUNTLET.FLASH_MS + 300; },
    breakout: (x) => x.g.gauntletAnswer(x.me, pzOf(x.t, x.me).botMove(true)),
    wellness: (x) => { for (let k = 0; k < 3; k++) x.g.gauntletAnswer(x.me, pzOf(x.t, x.me).botMove(false)); },
    hightea: (x) => { for (let k = 0; k < 2; k++) x.g.gauntletAnswer(x.me, pzOf(x.t, x.me).botMove(false)); },
  };
  const finish = (x) => {
    x.clock.now += 4 * GAUNTLET.FLASH_MS; x.g.tick(x.clock.now);
    const r = hit(x.g, x.t, x.me);
    x.clock.now = x.t.endsAt + 1000; x.g.tick(x.clock.now);
    return r.correct + "|" + JSON.stringify(x.g.toJSON());
  };
  const res = [];
  for (const [room, act] of Object.entries(mid)) {
    const run = reload => {
      const x = mkGame(50 + ROOM[room]); goTo(x, x.me, ROOM[room]);
      act(x);
      if (reload) {
        const vBefore = JSON.stringify(x.g.gauntletView(x.me).puzzle);
        const g2 = Game.fromJSON(JSON.parse(JSON.stringify(x.g.toJSON())), { clock: () => x.clock.now, hooks: BOTHOOK });
        x.g = g2; x.t = g2.round.trial; x.me = g2.players.find(p => p.id === x.me.id);
        if (JSON.stringify(x.g.gauntletView(x.me).puzzle) !== vBefore) return "view changed on reload";
      }
      return finish(x);
    };
    const a = run(false), b = run(true);
    res.push(room + ":" + (a === b && a.startsWith("true")));
  }
  expect("All Skate, Reception, Kitchen (mid-flash), Breakout, Wellness (mid-message), High Tea (mid-path): same view after reload, same finish", res.every(s => s.endsWith("true")), res.join(" "));
}

console.log("-- B9. Bots finish rooms with the real puzzles (through the answer path), and only before the deadline");
{
  const x = mkGame(60, []);
  const rng0 = JSON.stringify(x.g.rng.getState());
  x.clock.now = x.t.endsAt + 60000; x.g.tick(x.clock.now);
  const all = x.t.toJSON().players.map(([, st]) => st);
  let solvedOk = true, skippedOk = true, mistakesOk = true, solvedRooms = 0, skippedRooms = 0;
  for (const st of all) {
    for (let i = 1; i <= 6; i++) {
      const room = st.rooms[i], pz = st.puzzles[i];
      if (room.status === "settled") { solvedRooms++; if (!pz.solved) solvedOk = false; }
      if (room.status === "skipped") { skippedRooms++; if (pz.solved || room.mistakes < GAUNTLET.SKIP_AFTER_MISTAKES) skippedOk = false; }
      if (pz.kind === "eavesdrop" && pz.setIndex !== room.mistakes) mistakesOk = false;           // each wrong try flashed a new set
      if (pz.kind === "escapeLoop" && pz.solved && pz.path[pz.path.length - 1] !== "done") mistakesOk = false;
    }
  }
  expect("every settled room's real puzzle is solved; every skipped one is not (5+ mistakes)", solvedOk && skippedOk && solvedRooms > 50, solvedRooms + " settled, " + skippedRooms + " skipped");
  expect("bot mistakes went through the real puzzles (Kitchen: one new set per mistake; High Tea ends at Done)", mistakesOk);
  expect("bots draw nothing from the Rng after the start", JSON.stringify(x.g.rng.getState()) === rng0);
  expect("every bot finished by the buzzer before the deadline", all.every(st => !st.finished || st.finishedAt <= x.t.endsAt), all.filter(st => st.byBuzzer).length + " of " + all.length + " by buzzer");
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
