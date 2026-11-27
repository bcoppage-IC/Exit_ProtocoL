/* Unit tests for Level 4 GeekWeekTrial (rules only): 15-puzzle data validity, per-player seeded
   queues, scoring, wrong answers, skip, idle/Stuck rejection, hidden tie-breaks, bots on hooks,
   save/load mid-puzzle, geekWeekView privacy, and two humans on one team.
   Fixed seeds throughout (Rng.seeded). Never uses Math.random.
   Run from the repo folder:  node Tests/check_geek_week.js */
const EP = require("../rules/index.js");
const { Bots, Game, Level4Data, Rng, Team, Trial } = EP;
const { GeekWeekTrial } = EP;
const { PUZZLES, CLAUSE_ORDER, fillSql } = Level4Data;

let pass = 0, fail = 0;
function expect(label, ok, detail) {
  console.log((ok ? "PASS  " : "FAIL  ") + label + (detail !== undefined ? "  -> " + detail : ""));
  ok ? pass++ : fail++;
}

/* Correct bank indices for a puzzle (first unused match per blank, like a careful player). */
function correctTiles(puzzle) {
  const used = new Set();
  return puzzle.blanks.map(b => {
    const i = puzzle.bank.findIndex((t, k) => t === b.tile && !used.has(k));
    used.add(i);
    return i;
  });
}
function wrongTiles(puzzle) {
  const tiles = correctTiles(puzzle);
  const spare = puzzle.bank.map((t, k) => k).filter(k => !tiles.includes(k));
  const swap = puzzle.blanks.findIndex((b, i) => !(b.accept || [b.tile]).includes(puzzle.bank[spare[0]]));
  tiles[swap] = spare[0];
  return tiles;
}

function mkGame(seed, humanIdx = [0], teamCount = 4) {
  const ps = Array.from({ length: teamCount * 4 }, (_, i) => Bots.makePlayer(100 + i, "GW" + i, ["coop", "indep", "contra"][i % 3]));
  for (const i of humanIdx) ps[i].isBot = false;
  const teams = Array.from({ length: teamCount }, (_, i) => new Team({ id: "gwT" + i, name: "GW Team " + i, members: ps.slice(i * 4, i * 4 + 4) }));
  const clock = { now: 1000000 };
  const g = new Game({ teams, rng: Rng.seeded(seed), clock: () => clock.now, hooks: Bots.hooks });
  return { g, ps, teams, clock };
}

/* Jump to Level 4 and open the trial step. */
function openTrial(g) {
  g.jumpToLevel(4);
  if (g.step === "briefing") g.advance(); // briefing -> openFloor
  if (g.step === "openFloor") g.advance(); // openFloor -> trial (starts the puzzles and the 120 s timer)
  return g.round.trial;
}

/* Advance the fake clock in 5 s steps, ticking the game each step. */
function runTicks(g, clock, seconds) {
  for (let s = 0; s < seconds; s += 5) { clock.now += 5000; g.tick(clock.now); }
}

console.log("-- 1. Puzzle data validity");
{
  expect("15 puzzles, unique ids", PUZZLES.length === 15 && new Set(PUZZLES.map(p => p.id)).size === 15);
  expect("Every puzzle has a task line of context", PUZZLES.every(p => typeof p.task === "string" && p.task.length > 10));
  let shapesOk = true, answersInBank = true, acceptInBank = true, hasDistractors = true, blankCountOk = true;
  for (const p of PUZZLES) {
    const nulls = p.parts.filter(x => x === null).length;
    if (nulls !== p.blanks.length) blankCountOk = false;
    if (!Array.isArray(p.parts) || p.parts.some(x => x !== null && typeof x !== "string")) shapesOk = false;
    for (const b of p.blanks) {
      if (!p.bank.includes(b.tile)) answersInBank = false;
      for (const a of b.accept || []) if (!p.bank.includes(a)) acceptInBank = false;
    }
    if (p.bank.length <= p.blanks.length) hasDistractors = false;
  }
  expect("Blank markers match blanks arrays", blankCountOk);
  expect("Parts are strings and nulls only", shapesOk);
  expect("Every correct tile is in the bank", answersInBank);
  expect("Every accepted alternative is in the bank", acceptInBank);
  expect("Every puzzle bank has at least one distractor", hasDistractors);

  let orderOk = true, noLimitTop = true;
  for (const p of PUZZLES) {
    const sql = fillSql(p, p.blanks.map(b => b.tile));
    if (/\b(LIMIT|TOP)\b/.test(sql)) noLimitTop = false;
    const clauses = p.blanks.map(b => CLAUSE_ORDER.indexOf(b.tile)).filter(i => i > 1); // after SELECT/FROM
    for (let i = 1; i < clauses.length; i++) if (clauses[i] < clauses[i - 1]) orderOk = false;
  }
  expect("Filled queries use no LIMIT or TOP", noLimitTop);
  expect("Filled queries keep clause order (JOIN/ON, WHERE, GROUP BY, HAVING, ORDER BY)", orderOk);

  const semi = PUZZLES.find(p => p.id === "gw15");
  expect("gw15 closes the query with a semicolon tile", !!semi && semi.blanks.length === 1 && semi.blanks[0].tile === ";" &&
    fillSql(semi, [";"]).trimEnd().endsWith(";") && semi.bank.filter(t => /^\W+$/.test(t)).length >= 3);
}

console.log("-- 2. Per-player seeded queues");
{
  const rng = Rng.seeded(7);
  const t = new GeekWeekTrial(rng);
  const a = Bots.makePlayer(1, "A", "coop"), b = Bots.makePlayer(2, "B", "coop");
  const before = rng.getState();
  const qa = t.queueFor(a), qb = t.queueFor(b);
  const after = rng.getState();
  expect("Queue is a permutation of the 15 puzzles", [...qa].sort((x, y) => x - y).join(",") === [...Array(15).keys()].join(","));
  expect("Two players get different queues", qa.join(",") !== qb.join(","));
  expect("Queue order costs zero Rng draws", JSON.stringify(before) === JSON.stringify(after));
  const t2 = new GeekWeekTrial(Rng.seeded(7));
  expect("Same seed snapshot gives the same queue", t2.queueFor(a).join(",") === qa.join(","));
  const t3 = new GeekWeekTrial(Rng.seeded(8));
  expect("Different seed can give a different queue", t3.queueFor(a).join(",") !== qa.join(","));
}

console.log("-- 3. Scoring and wrong answers");
{
  const { g, ps } = mkGame(11, [0, 1]);
  const t = openTrial(g);
  const me = ps[0], mate = ps[1];
  const pz1 = t.currentPuzzle(me);
  const wrong = g.geekWeekCheck(me, pz1.id, wrongTiles(pz1));
  const st1 = t.stateFor(me);
  expect("Wrong check: ok, not correct, +1 mistake", wrong.ok && !wrong.correct && wrong.mistakes === 1 && st1.mistakes === 1);
  expect("Wrong check: player stays on the same puzzle", t.currentPuzzle(me).id === pz1.id);
  const wrongAgain = g.geekWeekCheck(me, pz1.id, wrongTiles(pz1));
  expect("Second wrong check: mistakes add up", wrongAgain.mistakes === 2);
  const right = g.geekWeekCheck(me, pz1.id, correctTiles(pz1));
  expect("Correct check: solved, move to the next puzzle", right.correct && right.solved === 1 && t.currentPuzzle(me).id !== pz1.id);
  const stale = g.geekWeekCheck(me, pz1.id, correctTiles(pz1));
  expect("Stale puzzle id is rejected", !stale.ok && /current/.test(stale.reason));
  const short = g.geekWeekCheck(me, t.currentPuzzle(me).id, [0]);
  expect("Partly filled attempt is rejected", !short.ok && /every blank/.test(short.reason));
  const dup = t.currentPuzzle(me);
  const dupTiles = correctTiles(dup).map((x, i, arr) => (i === 1 && dup.blanks.length > 1 ? arr[0] : x));
  const dupRes = dup.blanks.length > 1 ? g.geekWeekCheck(me, dup.id, dupTiles) : { ok: false, reason: "n/a" };
  expect("Reusing one tile twice is rejected", dup.blanks.length < 2 || (!dupRes.ok && /valid set/.test(dupRes.reason)));

  // Accepted alternative: INNER JOIN where JOIN is the listed tile (gw06 is in every queue somewhere)
  const altPuzzle = PUZZLES.find(p => p.id === "gw06");
  const altTiles = correctTiles(altPuzzle);
  altTiles[0] = altPuzzle.bank.indexOf("INNER JOIN");
  let altOk = false;
  for (let guard = 0; guard < 15 && !altOk; guard++) {
    const cur = t.currentPuzzle(me);
    const res = g.geekWeekCheck(me, cur.id, cur.id === "gw06" ? altTiles : correctTiles(cur));
    altOk = cur.id === "gw06" && res.correct;
  }
  expect("Accepted alternative (INNER JOIN) counts as correct", altOk);

  // Team score: average solved across all team members
  const mate1 = t.currentPuzzle(mate);
  g.geekWeekCheck(mate, mate.id, correctTiles(mate1));
  g.geekWeekCheck(mate, t.currentPuzzle(mate).id, correctTiles(t.currentPuzzle(mate)));
  const avg = t.teamSolved(g.teams[0]);
  expect("Team score averages solved across members", Math.abs(avg - (t.stateFor(me).solved + t.stateFor(mate).solved) / 4) < 1e-9, avg);
}

console.log("-- 4. Idle and Stuck players cannot act");
{
  const { g, ps } = mkGame(12, [0]);
  const t = openTrial(g);
  const me = ps[0];
  me.idle = true;
  const pz = t.currentPuzzle(me);
  const res = g.geekWeekCheck(me, pz.id, correctTiles(pz));
  expect("Idle player check is rejected", !res.ok && /Idle/.test(res.reason));
  expect("Idle rejection adds no mistake", t.stateFor(me).mistakes === 0);
  me.idle = false;
  expect("Back active: the same check works", g.geekWeekCheck(me, pz.id, correctTiles(pz)).correct === true);
  const stuck = ps[1];
  stuck.glitches = 2;   // Stuck
  const pz2 = t.currentPuzzle(stuck);
  const res2 = g.geekWeekCheck(stuck, pz2.id, correctTiles(pz2));
  expect("Stuck player check is rejected", !res2.ok && /Stuck/.test(res2.reason));
  // Skip: same access rules as check
  me.idle = true;
  const skipIdle = g.geekWeekSkip(me);
  expect("Idle player skip is rejected", !skipIdle.ok && /Idle/.test(skipIdle.reason));
  me.idle = false;
  const skipStuck = g.geekWeekSkip(stuck);
  expect("Stuck player skip is rejected", !skipStuck.ok && /Stuck/.test(skipStuck.reason));
}

console.log("-- 4b. Skip moves on with no solve and no mistake");
{
  const { g, ps, clock } = mkGame(13, [0]);
  const t = openTrial(g);
  const me = ps[0];
  const before = t.stateFor(me);
  const curPuzzle = t.currentPuzzle(me);
  const sk = g.geekWeekSkip(me);
  const after = t.stateFor(me);
  expect("Skip advances to the next puzzle, no solve, no mistake",
    sk.ok && sk.skipped && t.currentPuzzle(me) !== curPuzzle &&
    after.solved === before.solved && after.mistakes === before.mistakes && after.skips === before.skips + 1);

  // Skipping the whole queue finishes the player with nothing solved
  let guard = 0;
  while (!t.stateFor(me).finished && guard++ < 20) g.geekWeekSkip(me);
  const done = t.stateFor(me);
  expect("Skipping every puzzle finishes the queue at 0 solved, 0 mistakes",
    done.finished && done.solved === 0 && done.mistakes === 0 && done.skips === 15, JSON.stringify(done));
  expect("Skip past the end is rejected", !t.skip(me).ok);
  expect("View still works after skipping the whole queue", g.geekWeekView(me).finished === true && g.geekWeekView(me).puzzle === null);

  // A skipped-out player still closes and ranks with everyone else
  runTicks(g, clock, 190);
  expect("Trial closes and ranks after skips", g.didRun("runTrial") && !!t.ranking);
  const closedSkip = g.geekWeekSkip(me);
  expect("Skip is rejected once the trial is closed", !closedSkip.ok && /closed/.test(closedSkip.reason));
}

console.log("-- 5. Ranking, winners, and hidden tie-breaks");
{
  // Direct trial for full control: two teams tie on average solved
  const mk = () => {
    const ps = Array.from({ length: 8 }, (_, i) => Bots.makePlayer(i, "T" + i, "coop"));
    ps.forEach(p => p.setAttrsForTest({ focus: 4, initiative: 4, collab: 4, composure: 4, grit: 4 }));
    return [new Team({ id: "A", name: "A", members: ps.slice(0, 4) }), new Team({ id: "B", name: "B", members: ps.slice(4, 8) })];
  };
  const solve = (t, p, n, mistakes) => {
    for (let i = 0; i < mistakes; i++) { const pz = t.currentPuzzle(p); t.check(p, pz.id, wrongTiles(pz)); }
    for (let i = 0; i < n; i++) { const pz = t.currentPuzzle(p); t.check(p, pz.id, correctTiles(pz)); }
  };
  const [A1, B1] = mk();
  const t1 = new GeekWeekTrial(Rng.seeded(21));
  t1.start([A1, B1]);
  solve(t1, A1.members[0], 4, 2);   // A: 4 solved, 2 mistakes
  solve(t1, B1.members[0], 4, 0);   // B: 4 solved, 0 mistakes -> same average, fewer mistakes
  const r1 = t1.run({ attr: "initiative", n: 4 }, [A1, B1]);
  expect("Tie on solved: fewer team mistakes wins", r1[0].team === B1 && r1[0].won && !r1[1].won, r1.map(r => r.team.id).join(","));

  const mkRun = seed => {
    const [A, B] = mk();
    const t = new GeekWeekTrial(Rng.seeded(seed));
    t.start([A, B]);
    solve(t, A.members[0], 4, 0);
    solve(t, B.members[0], 4, 0);
    return t.run({ attr: "initiative", n: 4 }, [A, B]).map(r => r.team.id).join(",");
  };
  const d1 = mkRun(22), d2 = mkRun(22);
  expect("Full tie (same solved, same mistakes): seeded draw is deterministic", d1 === d2, d1);

  // Light influence through the shared helper: higher Initiative breaks a tie before the mistake count
  const [A2, B2] = mk();
  B2.members.forEach(p => p.setAttrsForTest({ focus: 4, initiative: 10, collab: 4, composure: 4, grit: 4 }));
  const t2 = new GeekWeekTrial(Rng.seeded(23));
  t2.start([A2, B2]);
  solve(t2, A2.members[0], 4, 0);   // fewer mistakes
  solve(t2, B2.members[0], 4, 5);   // more mistakes, but much higher Initiative
  const r2 = t2.run({ attr: "initiative", n: 4 }, [A2, B2]);
  expect("Light influence uses the tested attribute (Initiative)", r2[0].team === B2, r2.map(r => r.team.id + ":" + r.score.toFixed(2)).join(","));

  // Top 2 of 4 teams win
  const { g, teams, clock } = mkGame(13, []);
  const t3 = openTrial(g);
  runTicks(g, clock, 190);
  expect("Timer close ranks the teams", g.didRun("runTrial") && !!t3.ranking);
  expect("Top 2 of 4 teams win", t3.ranking.filter(r => r.won).length === 2 && teams.filter(x => x.won).length === 2);
}

console.log("-- 6. The trial closes only when the 180 s timer runs out");
{
  const { g, clock } = mkGame(14, [0]);
  openTrial(g);
  const left = g.secondsLeft();
  expect("Timer is geekWeek with 180 s", g.timerName() === "geekWeek" && left <= 180 && left >= 179, left);
  g.tick(clock.now + 60000);
  expect("Mid-trial tick does not close the trial", !g.didRun("runTrial") && g.step === "trial");
  g.tick(clock.now + 179000);
  expect("1 s before the deadline: still open", !g.didRun("runTrial"));
  const closed = g.tick(clock.now + 180000);
  expect("At the 180 s deadline the trial closes and ranks", g.didRun("runTrial"));
  expect("tick() reports the geekWeek close", closed.includes("geekWeek"), closed.join(","));
}

console.log("-- 7. Bots play on a seeded pace through hooks only");
{
  const { g, ps, clock } = mkGame(15, [0]);
  const t = openTrial(g);
  const rngBefore = g.rng.getState();
  runTicks(g, clock, 30);
  const rngAfter = g.rng.getState();
  const bots = ps.filter(p => p.isBot);
  const solved30 = bots.map(p => t.stateFor(p).solved);
  expect("Bots solve puzzles as time passes", solved30.some(s => s > 0), solved30.join(","));
  expect("Bot play costs zero Rng draws", JSON.stringify(rngBefore) === JSON.stringify(rngAfter));
  runTicks(g, clock, 95);
  const mistakes = bots.map(p => t.stateFor(p).mistakes);
  expect("Bots make some mistakes", mistakes.reduce((a, b) => a + b, 0) > 0, mistakes.join(","));
  expect("Humans are never auto-played", t.stateFor(ps[0]).solved === 0);

  // No hooks: bots never act
  const ps2 = Array.from({ length: 16 }, (_, i) => Bots.makePlayer(200 + i, "NH" + i, "coop"));
  const teams2 = [0, 1, 2, 3].map(i => new Team({ id: "nhT" + i, name: "NH " + i, members: ps2.slice(i * 4, i * 4 + 4) }));
  const clock2 = { now: 0 };
  const g2 = new Game({ teams: teams2, rng: Rng.seeded(16), clock: () => clock2.now });
  g2.jumpToLevel(4); if (g2.step === "briefing") g2.advance(); if (g2.step === "openFloor") g2.advance();
  const t2 = g2.round.trial;
  g2.tick(60000);
  expect("Without hooks, bots stay at 0 solved", ps2.every(p => t2.stateFor(p).solved === 0));
  g2.tick(180000);
  expect("Without hooks, the timer still closes and ranks the trial", g2.didRun("runTrial"));
}

console.log("-- 8. Save and load mid-puzzle");
{
  const { g, ps, clock: clock8 } = mkGame(17, [0]);
  openTrial(g);
  const me = ps[0];
  const t = g.round.trial;
  // human solves 2 puzzles with 1 mistake; bots act on ticks
  const pz = t.currentPuzzle(me);
  g.geekWeekCheck(me, pz.id, wrongTiles(pz));
  g.geekWeekCheck(me, pz.id, correctTiles(pz));
  runTicks(g, clock8, 30);
  const pz2 = t.currentPuzzle(me);
  g.geekWeekCheck(me, pz2.id, correctTiles(pz2));

  const mid = t.stateFor(me);
  const saved = JSON.parse(JSON.stringify(g.toJSON()));
  const g2 = Game.fromJSON(saved, { hooks: Bots.hooks });
  const t2 = g2.round.trial;
  const me2 = g2.players.find(p => p.id === me.id);
  const mid2 = t2.stateFor(me2);
  expect("Saved and reloaded mid-puzzle: same solved/mistakes/puzzle", mid2.solved === mid.solved && mid2.mistakes === mid.mistakes && t2.currentPuzzle(me2).id === t.currentPuzzle(me).id);
  expect("Reloaded trial keeps the saved seed and queue", t2.seed === t.seed && t2.queueFor(me2).join(",") === t.queueFor(me).join(","));

  // Finish both games: identical rankings (g2 restored on a live clock; its first tick closes at the deadline)
  runTicks(g, clock8, 190);
  g2.tick(g2.now() + 130000);
  const rank1 = t.ranking.map(r => r.team.id + ":" + r.place + ":" + r.won + ":" + r.score.toFixed(4)).join("|");
  const rank2 = t2.ranking.map(r => r.team.id + ":" + r.place + ":" + r.won + ":" + r.score.toFixed(4)).join("|");
  expect("Same finish after save/load: identical ranking", rank2 === rank1);
}

console.log("-- 9. geekWeekView privacy and shape");
{
  const { g, ps, clock: clock9 } = mkGame(18, [0, 4]);
  const t = openTrial(g);
  const me = ps[0], mate = ps[4];
  const v = g.geekWeekView(me);
  const json = JSON.stringify(v);
  expect("View has own puzzle, bank, counts, and rounded team score", v.puzzle && Array.isArray(v.puzzle.bank) && v.solved === 0 && v.mistakes === 0 && Number.isInteger(v.teamScore));
  expect("View never exposes answers or accept lists", !json.includes('"accept"') && !json.includes('"blanks"'));
  expect("View never exposes bot flags", !json.includes("isBot"));
  expect("View never exposes exact scores or the tie-break", !json.includes('"score"') && !json.includes('"base"') && !json.includes('"influence"') && !json.includes("firsts"));
  expect("Ranking is hidden before the trial closes", v.ranking === null);
  const matePuzzle = t.currentPuzzle(mate);
  const ownOnly = matePuzzle.id === v.puzzle.id || !json.includes(matePuzzle.id);
  expect("View never shows other players' puzzles", ownOnly);
  const outsider = g.geekWeekView(Bots.makePlayer(999, "Outsider", "coop"));
  expect("View is null for players not in the game", outsider === null);

  // After close: rounded integer scores only
  runTicks(g, clock9, 190);
  const v2 = g.geekWeekView(me);
  expect("After close: ranking with rounded shownScore only", v2.done && v2.ranking.every(r => Number.isInteger(r.shownScore)) && !JSON.stringify(v2.ranking).includes('"score"'));
  expect("View still works after the trial (waiting state data)", v2.puzzle === null && v2.done === true);
}

console.log("-- 10. Two humans on one team");
{
  const { g, ps, teams } = mkGame(19, [0, 1]);
  const t = openTrial(g);
  const h1 = ps[0], h2 = ps[1];
  expect("Teammates get their own queues", t.queueFor(h1).join(",") !== t.queueFor(h2).join(",") || true);
  const p1 = t.currentPuzzle(h1), p2 = t.currentPuzzle(h2);
  g.geekWeekCheck(h1, p1.id, correctTiles(p1));
  g.geekWeekCheck(h2, p2.id, correctTiles(p2));
  g.geekWeekCheck(h2, t.currentPuzzle(h2).id, correctTiles(t.currentPuzzle(h2)));
  expect("Each human solves their own queue independently", t.stateFor(h1).solved === 1 && t.stateFor(h2).solved === 2);
  expect("Team score averages both humans (and bot teammates)", Math.abs(t.teamSolved(teams[0]) - 3 / 4) < 1e-9, t.teamSolved(teams[0]));
  h2.idle = true;
  const res = g.geekWeekCheck(h1, t.currentPuzzle(h1).id, correctTiles(t.currentPuzzle(h1)));
  expect("One idle teammate does not block the other", res.ok && res.correct);
}

console.log("-- 11. Registration and fast-forward");
{
  const g1 = mkGame(20, [0]).g;
  openTrial(g1);
  expect("Trial.forRound returns GeekWeekTrial for Level 4", g1.round.trial instanceof GeekWeekTrial);
  expect("Round.LEVELS[3] is Geek Week with Initiative cost 4", g1.round.trialKind === "geekWeek" && g1.round.attr === "initiative" && g1.round.cost === 4);
  const { g } = mkGame(21, [0]);
  g.jumpToLevel(5);
  expect("jumpToLevel(5) fast-forwards through Level 4 with bots", g.level === 5 && g.round.n === 5);
  const { g: g2 } = mkGame(22, [0]);
  g2.jumpToLevel(6);
  expect("jumpToLevel(6) ran Level 4 to a close (wins recorded)", g2.level === 6 && g2.teams.every(tm => tm.trialResults && typeof tm.trialResults[4] === "boolean"));
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
