/* Unit tests for FalloutShelterTrial (new Level 1, rules only, not wired into Level 1 yet).
   Level 1 still uses SopTrial, so each test opens the Level 1 trial step and swaps in a
   FalloutShelterTrial with Game.setTrialForTest. Covers: registration and the 120 s timer,
   seeded shelter and tray picks with zero Rng draws, place, move and pick up, refusals, the
   four shelter 1 score cases, idle and Stuck players, the deadline (no change after it, even
   after a long sleep; never closes early), save and load mid-trial, and view privacy.
   Fixed seeds throughout (Rng.seeded). Never uses Math.random.
   Run from the repo folder:  node Tests/check_shelter.js
   Pass/fail check (no snapshot file). Registered in tools/baseline.js. */
const EP = require("../rules/index.js");
const { Bots, Game, Rng, Team, Trial, Player, Round } = EP;
const { FalloutShelterTrial, SHELTER } = EP;

let pass = 0, fail = 0;
function expect(label, ok, detail) {
  console.log((ok ? "PASS  " : "FAIL  ") + label + (detail !== undefined ? "  -> " + detail : ""));
  ok ? pass++ : fail++;
}

function mkGame(seed, { hooks = false, perTeam = 4, teamCount = 4, humans = [] } = {}) {
  const ps = Array.from({ length: teamCount * perTeam }, (_, i) => Bots.makePlayer(900 + i, "SH" + i, ["coop", "indep", "contra"][i % 3]));
  for (const i of humans) ps[i].isBot = false;
  const teams = Array.from({ length: teamCount }, (_, i) => new Team({ id: "shT" + i, name: "SH Team " + i, members: ps.slice(i * perTeam, (i + 1) * perTeam) }));
  const clock = { now: 2000000 };
  const g = new Game({ teams, rng: Rng.seeded(seed), clock: () => clock.now, hooks: hooks ? Bots.hooks : {} });
  return { g, ps, teams, clock };
}
/* Open the Level 1 trial step, then swap in a Fallout Shelter trial (Level 1 itself stays SOP). */
function openShelter(x) {
  const { g } = x;
  g.jumpToLevel(1);
  for (let k = 0; k < 5 && g.step !== "trial"; k++) g.advance();
  g.setTrialForTest(new FalloutShelterTrial(g.rng));
  return g.round.trial;
}
const runOf = (t, p) => (t.toJSON().players.find(([id]) => id === p.id) || [null, null])[1];
/* The turn, row and col that put `bag` on exactly `cells` (from a stored solution). */
function spotFor(bag, cells) {
  const minR = Math.min(...cells.map(c => c[0])), minC = Math.min(...cells.map(c => c[1]));
  const want = cells.map(([r, c]) => (r - minR) + "," + (c - minC)).sort().join(" ");
  for (let turn = 0; turn < 4; turn++) {
    const got = FalloutShelterTrial.turnCells(SHELTER.SHAPES[bag], turn).map(([r, c]) => r + "," + c).sort().join(" ");
    if (got === want) return { turn, row: minR, col: minC };
  }
  return null;
}
const sol = (shelterIdx, bag) => SHELTER.BANK[shelterIdx].solution.find(s => s.shape === bag).cells;
function placeFromSolution(g, p, shelterIdx, bag) {
  const s = spotFor(bag, sol(shelterIdx, bag));
  return g.shelterPlace(p, bag, s.turn, s.row, s.col);
}
/* Players on shelter 1 (bank index 0) in this game. */
const onShelter1 = (t, ps) => ps.filter(p => runOf(t, p).shelter === 0);

console.log("-- 1. Registration, Level 1 unchanged, 120 s timer");
{
  expect("Trial registry knows shelter", Trial.kinds.shelter === FalloutShelterTrial && Trial.FalloutShelterTrial === FalloutShelterTrial);
  expect("Level 1 still uses the SOP trial", Round.LEVELS[0].trialKind === "sop");
  const x = mkGame(11);
  const t = openShelter(x);
  expect("the trial step runs the shelter timer for 120 s",
    x.g.timerName() === "shelter" && x.g.timer.deadline - x.g.now() === 120000 && t.endsAt === x.g.now() + 120000, x.g.timer && (x.g.timer.deadline - x.g.now()));
  const wake = x.g.nextWakeAt();
  expect("Game.nextWakeAt includes the trial deadline", wake && wake.at === t.endsAt && wake.reason === "timer:shelter", JSON.stringify(wake));
  expect("max score is 7", FalloutShelterTrial.MAX_SCORE === 7);
}

console.log("-- 2. Shelter and tray picks: seeded, every bag once, zero Rng draws");
{
  const teams = mkGame(12).teams;
  const rng = Rng.seeded(12345);
  const before = JSON.stringify(rng.getState());
  const t = new FalloutShelterTrial(rng);
  t.start(teams, 0);
  expect("constructing and starting draws nothing from the Rng", JSON.stringify(rng.getState()) === before);
  const all = teams.flatMap(tm => tm.members);
  const trayOk = all.every(p => {
    const r = runOf(t, p), sh = SHELTER.BANK[r.shelter];
    return r.tray.length === 7 && r.tray.slice().sort().join() === [...sh.bags, sh.decoy].sort().join();
  });
  expect("every tray holds the shelter's 6 bags and its decoy, once each", trayOk);
  const t2 = new FalloutShelterTrial(Rng.seeded(12345));
  t2.start(teams, 0);
  const pick = tr => all.map(p => { const r = runOf(tr, p); return r.shelter + ":" + r.tray.join(""); }).join("|");
  expect("same seed, same shelters and trays", pick(t) === pick(t2));
  const t3 = new FalloutShelterTrial(Rng.seeded(999));
  t3.start(teams, 0);
  expect("a different seed picks differently", pick(t) !== pick(t3));
  expect("all 3 shelters are used across 16 players", new Set(all.map(p => runOf(t, p).shelter)).size === 3);
  const x = mkGame(13);
  openShelter(x);
  const g0 = JSON.stringify(x.g.rng.getState());
  x.g.shelterView(x.ps[0]);
  expect("views draw nothing from the Rng", JSON.stringify(x.g.rng.getState()) === g0);
}

console.log("-- 3. Place, move, pick up, and refusals");
{
  const x = mkGame(14);
  const t = openShelter(x);
  const me = onShelter1(t, x.ps)[0];
  expect("found a player on shelter 1", !!me);
  const g = x.g;
  const r1 = g.shelterPlace(me, "I3", 0, 4, 0);
  expect("valid place", r1.ok && !r1.moved && g.shelterView(me).coveredCount === 3, JSON.stringify(r1));
  const r2 = g.shelterPlace(me, "I3", 1, 0, 1);
  expect("placing a placed bag moves it", r2.ok && r2.moved && g.shelterView(me).placed.length === 1 && g.shelterView(me).placed[0].row === 0);
  const r3 = g.shelterPlace(me, "I3", 1, 1, 1);
  expect("a move may overlap the bag's own old cells", r3.ok && r3.moved);
  const r4 = g.shelterPlace(me, "O4", 0, 1, 0);
  expect("an overlap with another bag is refused", !r4.ok && /Another bag/.test(r4.reason), r4.reason);
  const r5 = g.shelterPlace(me, "O4", 0, 0, 3);
  expect("a blocked cell is refused ([0,4])", !r5.ok && /blocked/.test(r5.reason), r5.reason);
  const r6 = g.shelterPlace(me, "R6", 0, 4, 0);
  expect("an off-grid spot is refused", !r6.ok && /inside/.test(r6.reason), r6.reason);
  const r6b = g.shelterPlace(me, "I4", 0, 0, 0);
  expect("an unknown bag is refused", !r6b.ok && /No such bag/.test(r6b.reason), r6b.reason);
  const r6c = g.shelterPlace(me, "O4", 4, 3, 0);
  expect("a turn outside 0 to 3 is refused", !r6c.ok, r6c.reason);
  const vr = g.shelterView(me).placed;
  expect("refusals change nothing", vr.length === 1 && vr[0].bag === "I3" && vr[0].turn === 1 && vr[0].row === 1 && vr[0].col === 1);
  const r7 = g.shelterPickUp(me, "I3");
  expect("pick up removes the bag", r7.ok && g.shelterView(me).placed.length === 0 && g.shelterView(me).coveredCount === 0);
  const r8 = g.shelterPickUp(me, "I3");
  expect("picking up a bag not on the floor is refused", !r8.ok, r8.reason);
}

console.log("-- 4. Scores on shelter 1");
{
  const x = mkGame(15);
  const t = openShelter(x);
  const [a, b, c, d] = onShelter1(t, x.ps);
  expect("found 4 players on shelter 1", !!d, onShelter1(t, x.ps).length);
  const g = x.g;
  const REAL = SHELTER.BANK[0].bags;
  for (const bag of REAL) placeFromSolution(g, a, 0, bag);
  expect("all 6 real bags, no decoy = 7", t.playerScore(a) === 7, t.playerScore(a));
  g.shelterPlace(b, "O4", 0, 0, 0);
  expect("the decoy (O4) alone = 0", t.playerScore(b) === 0, t.playerScore(b));
  placeFromSolution(g, c, 0, "I3");
  expect("one real bag alone gets the +1 (I3: floor(3/28 x 6) + 1 = 1)", t.playerScore(c) === 1, t.playerScore(c));
  /* O4 and the other 5 real bags cannot all fit on shelter 1 at once (O4 cannot fill L4's gap,
     and no other layout holds all 6), so this case is checked on saved data: the 5 real bags
     on their solution spots and O4 at [0,0]. Loading does not re-check spots. */
  for (const bag of REAL.filter(n => n !== "L4")) placeFromSolution(g, d, 0, bag);
  let anySpot = false;
  for (let turn = 0; turn < 4; turn++) for (let row = 0; row < 5; row++) for (let col = 0; col < 6; col++) if (g.shelterPlace(d, "O4", turn, row, col).ok) anySpot = true;
  expect("with 5 real bags (no L4) the decoy has no valid spot anywhere", !anySpot);
  const data = JSON.parse(JSON.stringify(t.toJSON()));
  const entry = data.players.find(([id]) => id === d.id)[1];
  entry.placed.push(["O4", { turn: 0, row: 0, col: 0 }]);
  const byId = new Map(x.g.players.map(p => [p.id, p]));
  const tLoaded = FalloutShelterTrial.fromJSON(data, { rng: Rng.seeded(1), teams: x.g.teams, byId });
  expect("decoy + 5 real bags, no L4: floor((24 + 2) / 28 x 6) = 5, no bonus", tLoaded.playerScore(d) === 5, tLoaded.playerScore(d));
  expect("5 real bags without the decoy: floor(24 / 28 x 6) + 1 = 6", t.playerScore(d) === 6, t.playerScore(d));
  expect("an empty grid scores 0", t.playerScore(x.ps.find(p => runOf(t, p).placed.length === 0)) === 0);
}

console.log("-- 5. Idle and Stuck players are refused; their grids still score");
{
  const x = mkGame(16);
  const t = openShelter(x);
  const [idle, stuck] = onShelter1(t, x.ps);
  const g = x.g;
  for (const bag of SHELTER.BANK[0].bags) { placeFromSolution(g, idle, 0, bag); placeFromSolution(g, stuck, 0, bag); }
  idle.idle = true;
  stuck.glitches = Player.STUCK_AT;
  const r1 = g.shelterPickUp(idle, "I3"), r2 = g.shelterPlace(idle, "I3", 0, 0, 0);
  expect("an idle player cannot pick up or place", !r1.ok && !r2.ok && /Idle/.test(r1.reason), r1.reason);
  const r3 = g.shelterPickUp(stuck, "I3");
  expect("a Stuck player cannot pick up", !r3.ok && /Stuck/.test(r3.reason), r3.reason);
  expect("their views say they cannot act", g.shelterView(idle).canAct === false && g.shelterView(stuck).canAct === false);
  x.clock.now = t.endsAt + 1; g.tick(x.clock.now);
  expect("after close their full grids still score 7", g.didRun("runTrial") && t.playerScore(idle) === 7 && t.playerScore(stuck) === 7);
  const team = g.teamOf(idle);
  const avg = team.members.reduce((s, p) => s + t.playerScore(p), 0) / team.members.length;
  expect("team score is the average of every member (idle, Stuck and bots included)", Math.abs(t.teamScore(team) - avg) < 1e-9, t.teamScore(team));
  idle.idle = false; stuck.glitches = 0;
}

console.log("-- 6. Deadline: never closes early, no change after it, even after a long sleep");
{
  const x = mkGame(17);
  const t = openShelter(x);
  const g = x.g;
  const me = onShelter1(t, x.ps)[0];
  for (const bag of SHELTER.BANK[0].bags) placeFromSolution(g, me, 0, bag);
  x.clock.now = t.endsAt - 1; g.tick(x.clock.now);
  expect("a full floor does not close the trial early", !g.didRun("runTrial") && g.timerName() === "shelter" && !t.ranking);
  x.clock.now = t.endsAt; g.tick(x.clock.now);
  expect("the trial closes at the deadline", g.didRun("runTrial") && !!t.ranking);
  const r = g.shelterPickUp(me, "I3");
  expect("actions after the close are refused", !r.ok && /closed/.test(r.reason), r.reason);

  const y = mkGame(18);
  const ty = openShelter(y);
  const you = onShelter1(ty, y.ps)[0];
  placeFromSolution(y.g, you, 0, "I3");
  const before = JSON.stringify(runOf(ty, you).placed);
  y.clock.now = ty.endsAt + 3600000;   // a long sleep: no tick until an hour after the deadline
  const r2 = y.g.shelterPlace(you, "O4", 0, 0, 0);
  expect("an action after the deadline is refused even before the next tick", !r2.ok && /closed/.test(r2.reason), r2.reason);
  y.g.tick(y.clock.now);
  expect("after the long sleep the trial closes with the floor as it stood", y.g.didRun("runTrial") && JSON.stringify(runOf(ty, you).placed) === before && ty.playerScore(you) === 1);
}

console.log("-- 7. Save and load mid-trial keeps every bag");
{
  const x = mkGame(19);
  const t = openShelter(x);
  const g = x.g;
  const [a, b] = onShelter1(t, x.ps);
  for (const bag of SHELTER.BANK[0].bags.slice(0, 4)) placeFromSolution(g, a, 0, bag);
  g.shelterPlace(b, "O4", 0, 0, 0);
  x.clock.now += 30000; g.tick(x.clock.now);
  const saved = JSON.parse(JSON.stringify(g.toJSON()));
  const g2 = Game.fromJSON(saved, { clock: () => x.clock.now, hooks: {} });
  const t2 = g2.round.trial;
  const a2 = g2.players.find(p => p.id === a.id), b2 = g2.players.find(p => p.id === b.id);
  expect("the loaded trial is a Fallout Shelter trial with the same deadline", t2.kind === "shelter" && t2.endsAt === t.endsAt && g2.timerName() === "shelter");
  expect("every player's run is identical after load", JSON.stringify(t2.toJSON()) === JSON.stringify(t.toJSON()));
  expect("views match after load", JSON.stringify(g2.shelterView(a2)) === JSON.stringify(g.shelterView(a)) && JSON.stringify(g2.shelterView(b2)) === JSON.stringify(g.shelterView(b)));
  const r = g2.shelterPlace(a2, "T5", spotFor("T5", sol(0, "T5")).turn, spotFor("T5", sol(0, "T5")).row, spotFor("T5", sol(0, "T5")).col);
  expect("play continues after load", r.ok && g2.shelterView(a2).placed.length === 5);
  x.clock.now = t.endsAt; g2.tick(x.clock.now);
  expect("the loaded game closes at the original deadline", g2.didRun("runTrial"));
}

console.log("-- 8. View privacy: no decoy or solution before close; both after");
{
  const x = mkGame(20);
  const t = openShelter(x);
  const g = x.g;
  const me = onShelter1(t, x.ps)[0];
  placeFromSolution(g, me, 0, "I3");
  const v = g.shelterView(me);
  const text = JSON.stringify(v);
  expect("the view has the grid, tray, placed bags and counts",
    v.rows === 5 && v.cols === 6 && v.blocked.length === 2 && v.tray.length === 7 && v.tray.every(b => b.id && b.cells && b.size === b.cells.length) &&
    v.placed.length === 1 && v.freeCount === 28 && v.coveredCount === 3 && v.secondsLeft === 120 && v.canAct === true);
  expect("before close: no decoy, no solution, no score", !("decoy" in v) && !("solution" in v) && !("score" in v) && !/decoy|solution/i.test(text));
  expect("no other player's floor and no bot flags", !/isBot|SH1"|"players"/.test(text) && !("teamPlaced" in v));
  x.clock.now = t.endsAt; g.tick(x.clock.now);
  const after = g.shelterView(me);
  expect("after close: the score, the decoy id and the solution",
    after.done && after.score === 1 && after.decoy === "O4" && Array.isArray(after.solution) && after.solution.length === 6 && after.canAct === false);
  expect("after close: the ranking with rounded scores", Array.isArray(after.ranking) && after.ranking.length === 4 && after.ranking.every(r => Number.isInteger(r.shownScore)));
}

console.log("-- 9. Bots hooks: bots play their plans; idle humans get no autopilot");
{
  const x = mkGame(21, { hooks: true, humans: [0, 1] });
  const t = openShelter(x);
  const [h0, h1] = x.ps;
  h1.idle = true;
  const start = t.endsAt - 120000;
  for (let s = 10; s <= 130; s += 10) { x.clock.now = start + s * 1000; x.g.tick(x.clock.now); }
  expect("with Bots.hooks the trial closes at 120 s", x.g.didRun("runTrial"));
  expect("the active human and the idle human have no bags placed for them", runOf(t, h0).placed.length === 0 && runOf(t, h1).placed.length === 0);
  const bots = x.ps.filter(p => p.isBot);
  const done = bots.every(p => runOf(t, p).placed.length === SHELTER.BOT_PLANS[SHELTER.BANK[runOf(t, p).shelter].id][t.botProfile(p)].length);
  expect("every bot finished its whole plan before the deadline", done);
  expect("bots never pick a bag up (each bot's floor is exactly its plan)", bots.every(p => {
    const plan = SHELTER.BOT_PLANS[SHELTER.BANK[runOf(t, p).shelter].id][t.botProfile(p)];
    const got = runOf(t, p).placed.map(([bag, s]) => [bag, s.turn, s.row, s.col].join()).sort().join("|");
    return got === plan.map(m => m.join()).sort().join("|");
  }));
  h1.idle = false;
}

console.log("-- 10. Every bot plan on every shelter is valid and scores in its profile's range");
{
  const RANGE = { good: [6, 7], gaps: [4, 5], decoy: [2, 4] };
  const x = mkGame(22, { perTeam: 5 });
  const t = openShelter(x);
  const g = x.g;
  const table = [];
  SHELTER.BANK.forEach((sh, si) => {
    for (const prof of SHELTER.BOT.PROFILES) {
      const plan = SHELTER.BOT_PLANS[sh.id][prof];
      const p = x.ps.find(q => runOf(t, q).shelter === si && runOf(t, q).placed.length === 0);
      const results = plan.map(([bag, turn, row, col]) => g.shelterPlace(p, bag, turn, row, col));
      const sc = t.playerScore(p);
      const decoyOn = plan.some(m => m[0] === sh.decoy);
      const ruleOk = prof === "decoy" ? decoyOn : !decoyOn;
      table.push(sh.id + " " + prof + " = " + sc);
      expect(sh.id + " " + prof + ": every placement accepted, score " + sc + " in " + RANGE[prof].join(" to "),
        !!p && results.every(r => r.ok) && sc >= RANGE[prof][0] && sc <= RANGE[prof][1] && ruleOk,
        results.filter(r => !r.ok).map(r => r.reason).join("; ") || sc);
    }
  });
  console.log("   plan scores: " + table.join(", "));
}

console.log("-- 11. Profile split across 300+ bots, and zero Rng draws");
{
  const count = { good: 0, gaps: 0, decoy: 0 };
  let n = 0;
  for (let seed = 1; seed <= 20; seed++) {
    for (let i = 0; i < 16; i++) { count[FalloutShelterTrial.botProfileFor(seed * 7919, 900 + seed * 16 + i)]++; n++; }
  }
  const pct = k => (100 * count[k] / n);
  console.log("   " + n + " bots: " + SHELTER.BOT.PROFILES.map(k => k + " " + count[k] + " (" + pct(k).toFixed(1) + "%)").join(", "));
  expect("each profile is between 25 and 42 percent of " + n + " bots", SHELTER.BOT.PROFILES.every(k => pct(k) >= 25 && pct(k) <= 42));

  const x = mkGame(23, { hooks: true });
  const t = openShelter(x);
  const before = JSON.stringify(x.g.rng.getState());
  for (const p of x.ps) { t.botProfile(p); t.botDueAt(p); t.botNextMove(p); }
  const start = t.endsAt - 120000;
  for (let s = 5; s < 120; s += 5) { x.clock.now = start + s * 1000; x.g.tick(x.clock.now); }
  expect("bot profiles, plans and schedules draw nothing from the Rng", JSON.stringify(x.g.rng.getState()) === before);
  expect("bots placed bags during that run", x.ps.some(p => runOf(t, p).placed.length > 0));

  const y = mkGame(23);
  const ty = openShelter(y);
  const firsts = y.ps.map(p => ty.botDueAt(p) - (ty.endsAt - 120000));
  expect("first placements land 8 to 20 s after the start", firsts.every(ms => ms >= 8000 && ms <= 20000), firsts.join(","));
}

console.log("-- 12. No bot move after the deadline, even after a long sleep");
{
  const x = mkGame(24, { hooks: true });
  const t = openShelter(x);
  const start = t.endsAt - 120000;
  x.clock.now = start + 30000; x.g.tick(x.clock.now);
  const mid = JSON.stringify(t.toJSON().players);
  x.clock.now = t.endsAt + 3600000;   // sleep an hour past the deadline, then one tick
  x.g.tick(x.clock.now);
  expect("the trial closed after the long sleep", x.g.didRun("runTrial") && !!t.ranking);
  expect("the catch-up placed the bags due before the deadline", JSON.stringify(t.toJSON().players) !== mid &&
    x.ps.every(p => runOf(t, p).placed.length === SHELTER.BOT_PLANS[SHELTER.BANK[runOf(t, p).shelter].id][t.botProfile(p)].length));

  /* Every placement time stays inside the trial: a run ticked every 100 ms matches the one-tick catch-up. */
  const y = mkGame(24, { hooks: true });
  const ty = openShelter(y);
  const log = [];
  const realPlace = y.g.shelterPlace.bind(y.g);
  y.g.shelterPlace = (p, ...a) => { const r = realPlace(p, ...a); if (r.ok) log.push(y.g.now()); return r; };
  for (let ms = 100; ms <= 125000; ms += 100) { y.clock.now = start + ms; y.g.tick(y.clock.now); }
  expect("every bot placement happens at or before the deadline", log.length > 0 && log.every(at => at <= ty.endsAt), Math.max(...log) - ty.endsAt);
  expect("ticking every 100 ms ends on the same floors as one long-sleep tick", JSON.stringify(ty.toJSON().players) === JSON.stringify(t.toJSON().players));
  const after = JSON.stringify(ty.toJSON().players);
  y.clock.now += 60000; y.g.tick(y.clock.now);
  expect("nothing moves after the close", JSON.stringify(ty.toJSON().players) === after);
}

console.log("-- 13. Save and load mid-trial: bots continue with no repeated or skipped moves");
{
  const ref = mkGame(25, { hooks: true });
  const tr = openShelter(ref);
  const start = tr.endsAt - 120000;
  for (let s = 1; s <= 121; s++) { ref.clock.now = start + s * 1000; ref.g.tick(ref.clock.now); }

  const x = mkGame(25, { hooks: true });
  const t = openShelter(x);
  for (let s = 1; s <= 45; s++) { x.clock.now = start + s * 1000; x.g.tick(x.clock.now); }
  const midCount = x.ps.reduce((n, p) => n + runOf(t, p).placed.length, 0);
  const saved = JSON.parse(JSON.stringify(x.g.toJSON()));
  const g2 = Game.fromJSON(saved, { clock: () => x.clock.now, hooks: Bots.hooks });
  const t2 = g2.round.trial;
  expect("the save holds a mid-trial state (some bags placed, some not)", midCount > 0 && g2.players.some(p => t2.botNextMove(p)));
  const placements = [];
  const realPlace = g2.shelterPlace.bind(g2);
  g2.shelterPlace = (p, bag, ...a) => { const r = realPlace(p, bag, ...a); placements.push(p.id + ":" + bag + ":" + r.ok); return r; };
  for (let s = 46; s <= 121; s++) { x.clock.now = start + s * 1000; g2.tick(x.clock.now); }
  expect("no placement after load was refused or repeated", placements.every(s => s.endsWith(":true")) && new Set(placements).size === placements.length, placements.filter(s => !s.endsWith(":true")).join(","));
  expect("the loaded game ends on exactly the floors of an unbroken run", g2.didRun("runTrial") && JSON.stringify(t2.toJSON().players) === JSON.stringify(tr.toJSON().players));
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
