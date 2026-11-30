/* Unit tests for Level 6 BugBashTrial (rules only): seeded deal (2 easy, 2 medium, 1 hard),
   find and fix steps, wrong attempts, scoring (floor 25), player and team averages, idle and
   Stuck rejection, the trial deadline (no action after it, even after a long tick gap), bots on
   their seeded schedule through hooks only, save and load mid-puzzle, and view privacy.
   Fixed seeds throughout (Rng.seeded). Never uses Math.random.
   Run from the repo folder:  node Tests/check_bug_bash.js */
const EP = require("../rules/index.js");
const { Bots, Game, Rng, Team, Trial, Player } = EP;
const { BugBashTrial, BUG_BASH } = EP;

let pass = 0, fail = 0;
function expect(label, ok, detail) {
  console.log((ok ? "PASS  " : "FAIL  ") + label + (detail !== undefined ? "  -> " + detail : ""));
  ok ? pass++ : fail++;
}
const PZ = new Map(BUG_BASH.PUZZLES.map(p => [p.id, p]));
const isBlank = t => /^\s+$/.test(t);

function mkGame(seed, humanIdx = [], { hooks = true, perTeam = 4, teamCount = 4 } = {}) {
  const ps = Array.from({ length: teamCount * perTeam }, (_, i) => Bots.makePlayer(600 + i, "BG" + i, ["coop", "indep", "contra"][i % 3]));
  for (const i of humanIdx) ps[i].isBot = false;
  const teams = Array.from({ length: teamCount }, (_, i) => new Team({ id: "bgT" + i, name: "BG Team " + i, members: ps.slice(i * perTeam, (i + 1) * perTeam) }));
  const clock = { now: 1000000 };
  const g = new Game({ teams, rng: Rng.seeded(seed), clock: () => clock.now, hooks: hooks ? Bots.hooks : {} });
  return { g, ps, teams, clock };
}
/* Jump to Level 6 and open the trial step (deals the puzzles and starts the 150 s timer). */
function openTrial(g) {
  g.jumpToLevel(6);
  if (g.step === "briefing") g.advance();
  if (g.step === "openFloor") g.advance();
  return g.round.trial;
}
const seriesOf = (t, p) => (t.toJSON().players.find(([id]) => id === p.id) || [null, null])[1];
const current = (t, p) => { const s = seriesOf(t, p); const q = s.queue || s.series.map((x, k) => k); const f = q.find(k => s.series[k].step !== "fixed"); const i = f == null ? -1 : f; return { i, x: s.series[i], pz: s.series[i] ? PZ.get(s.series[i].id) : null }; };
const wrongToken = pz => pz.tokens.findIndex((tk, i) => i !== pz.bug && !isBlank(tk));
const blankToken = pz => pz.tokens.findIndex(tk => isBlank(tk));
const rightChoice = x => x.order.indexOf(PZ.get(x.id).correct);
const wrongChoice = x => x.order.findIndex(k => k !== PZ.get(x.id).correct);
/* Solve the player's current puzzle through Game with `wrong` wrong attempts: half wrong clicks
   (rounded up, during step find), then the bug, then the rest as wrong picks (during step fix). */
function solve(g, t, p, wrong = 0) {
  const { x, pz } = current(t, p);
  const clicks = Math.ceil(wrong / 2), picks = wrong - clicks;
  for (let k = 0; k < clicks; k++) g.bugBashClick(p, wrongToken(pz));
  g.bugBashClick(p, pz.bug);
  for (let k = 0; k < picks; k++) g.bugBashPickFix(p, wrongChoice(x));
  return g.bugBashPickFix(p, rightChoice(x));
}

console.log("-- 1. Level table and registration");
{
  const L = EP.Round.LEVELS;
  expect("Level 6 is Bug Bash: bugBash, focus, cost 5, not judged",
    L[5].trialName === "Bug Bash" && L[5].trialKind === "bugBash" && L[5].attr === "focus" && L[5].cost === 5 && L[5].judged === false);
  expect("Level 5 tests composure", L[4].attr === "composure" && L[4].trialKind === "blindBuild");
  expect("Trial registry knows bugBash", Trial.kinds.bugBash === BugBashTrial);
  const { g } = mkGame(60, [0]);
  const t = openTrial(g);
  expect("Trial.forRound gives a BugBashTrial at Level 6 and the timer is bugBash 150 s",
    t instanceof BugBashTrial && g.timerName() === "bugBash" && g.timer.deadline - g.now() === 150000, g.timer && (g.timer.deadline - g.now()));
  expect("JudgedTrial still exists for tests and old saves", typeof Trial.JudgedTrial === "function" && Trial.JudgedTrial.prompts(6).length === 10);
}

console.log("-- 2. Each player gets 2 easy, 2 medium, 1 hard, the same for the same seed");
{
  const a = mkGame(61, [0]), ta = openTrial(a.g);
  const b = mkGame(61, [0]), tb = openTrial(b.g);
  const c = mkGame(62, [0]), tc = openTrial(c.g);
  const dealOf = (t, ps) => ps.map(p => seriesOf(t, p).series.map(x => x.id + ":" + x.order.join("")).join(",")).join("|");
  const orderOk = a.ps.every(p => seriesOf(ta, p).series.map(x => PZ.get(x.id).difficulty).join(",") === BUG_BASH.SERIES.join(","));
  expect("every player's series runs easy, easy, medium, medium, hard", orderOk);
  expect("no player gets the same puzzle twice", a.ps.every(p => new Set(seriesOf(ta, p).series.map(x => x.id)).size === 5));
  expect("every fix order is a shuffle of the 3 choices", a.ps.every(p => seriesOf(ta, p).series.every(x => x.order.slice().sort().join("") === "012")));
  expect("same seed, same deal and fix orders", dealOf(ta, a.ps) === dealOf(tb, b.ps));
  expect("a different seed deals differently", dealOf(ta, a.ps) !== dealOf(tc, c.ps));
  const used = new Set(a.ps.flatMap(p => seriesOf(ta, p).series.map(x => x.id)));
  expect("the deal uses the whole bank across 16 players", used.size === BUG_BASH.PUZZLES.length, used.size + " of " + BUG_BASH.PUZZLES.length);
}

console.log("-- 3. Find and fix: wrong clicks and wrong picks each count");
{
  const { g, ps } = mkGame(63, [0], { hooks: false });
  const t = openTrial(g);
  const me = ps[0];
  let { x, pz } = current(t, me);
  const v0 = g.bugBashView(me);
  expect("the view starts on puzzle 1, step find, no fix choices yet", v0.puzzleNumber === 1 && v0.puzzle.step === "find" && v0.puzzle.choices === null && v0.puzzle.tokens.join("") === pz.tokens.join(""));
  const blank = blankToken(pz);
  if (blank >= 0) {
    const rb = g.bugBashClick(me, blank);
    expect("clicking a blank (whitespace) token is refused and costs nothing", !rb.ok && current(t, me).x.wrong === 0, rb.reason);
  } else expect("clicking a blank (whitespace) token is refused and costs nothing", true, "this puzzle has no blank token");
  const rOut = g.bugBashClick(me, 999);
  expect("an index outside the code is refused and costs nothing", !rOut.ok && current(t, me).x.wrong === 0, rOut.reason);
  const rw = g.bugBashClick(me, wrongToken(pz));
  expect("a wrong click is a wrong attempt", rw.ok && rw.found === false && current(t, me).x.wrong === 1, JSON.stringify(rw));
  const rp0 = g.bugBashPickFix(me, 0);
  expect("picking a fix before finding the bug is refused", !rp0.ok, rp0.reason);
  const rf = g.bugBashClick(me, pz.bug);
  expect("clicking the bug moves the puzzle to step fix", rf.ok && rf.found === true && current(t, me).x.step === "fix");
  const v1 = g.bugBashView(me);
  expect("step fix shows the 3 fixes in this player's order", v1.puzzle.step === "fix" && v1.puzzle.choices.join("|") === current(t, me).x.order.map(k => pz.choices[k].label).join("|"));
  const rc = g.bugBashClick(me, pz.bug);
  expect("clicking again during step fix is refused", !rc.ok, rc.reason);
  x = current(t, me).x;
  const rwp = g.bugBashPickFix(me, wrongChoice(x));
  expect("a wrong pick is a wrong attempt and the player picks again", rwp.ok && rwp.fixed === false && current(t, me).x.wrong === 2 && current(t, me).x.step === "fix");
  const rr = g.bugBashPickFix(me, rightChoice(x));
  expect("the right pick fixes the puzzle and gives the why note", rr.ok && rr.fixed === true && rr.why === pz.why);
  const v2 = g.bugBashView(me);
  expect("after a fix: puzzle 2 opens, 1 fixed, the why note is in the view", v2.puzzleNumber === 2 && v2.fixedCount === 1 && v2.notes.length === 1 && v2.notes[0].why === pz.why && v2.puzzle.step === "find");
  for (let k = 0; k < 4; k++) solve(g, t, me, 0);
  const v3 = g.bugBashView(me);
  expect("a player who fixes all 5 waits: no puzzle, finished, 5 notes", v3.finished && v3.puzzle === null && v3.fixedCount === 5 && v3.notes.length === 5);
  const rDone = g.bugBashClick(me, 0);
  expect("a finished player cannot click", !rDone.ok, rDone.reason);
}

console.log("-- 3b. Skip: the puzzle goes to the back of the queue and comes back later");
{
  const { g, ps } = mkGame(74, [0], { hooks: false });
  const t = openTrial(g);
  const me = ps[0];
  const v0 = g.bugBashView(me);
  expect("the view offers Skip while more than one puzzle is unfixed", v0.canSkip === true);
  const first = current(t, me);
  g.bugBashClick(me, wrongToken(first.pz));        // 1 wrong attempt
  g.bugBashClick(me, first.pz.bug);                // found: step fix
  const r = g.bugBashSkip(me);
  expect("Skip moves on to the next puzzle", r.ok && r.skipped === 1 && r.next === 2 && current(t, me).i === 1 && g.bugBashView(me).puzzleNumber === 2, JSON.stringify(r));
  expect("Skip costs nothing", seriesOf(t, me).series[0].wrong === 1 && t.playerScore(me) === 0);
  expect("the queue now runs 2, 3, 4, 5, then the skipped 1", seriesOf(t, me).queue.join("") === "12340", seriesOf(t, me).queue.join(","));
  const r2 = g.bugBashSkip(me);
  expect("a second skip moves puzzle 2 behind puzzle 1", r2.ok && current(t, me).i === 2 && seriesOf(t, me).queue.join("") === "23401");
  for (let k = 0; k < 3; k++) solve(g, t, me, 0);  // fix puzzles 3, 4, 5
  const back = current(t, me);
  expect("after the others, the skipped puzzle 1 comes back", back.i === 0 && g.bugBashView(me).puzzleNumber === 1, back.i + 1);
  expect("it comes back with its step (fix) and wrong attempts kept", back.x.step === "fix" && back.x.wrong === 1 && g.bugBashView(me).puzzle.choices.length === 3);
  const rr = g.bugBashPickFix(me, rightChoice(back.x));
  expect("fixing it scores with the kept wrong attempt (85)", rr.ok && rr.fixed && BugBashTrial.scorePuzzle(true, 1) === 85);
  const last = current(t, me);
  expect("then puzzle 2 comes back", last.i === 1);
  const r3 = g.bugBashSkip(me);
  expect("Skip is refused on the last unfixed puzzle", !r3.ok && /last puzzle/.test(r3.reason) && g.bugBashView(me).canSkip === false, r3.reason);
  solve(g, t, me, 0);
  expect("all 5 fixed after skipping: score is the average (100 x 4 + 85) / 5 = 97", t.playerScore(me) === 97 && g.bugBashView(me).finished, t.playerScore(me));
  const r4 = g.bugBashSkip(me);
  expect("a finished player cannot skip", !r4.ok, r4.reason);
  const g2 = mkGame(75, [0, 1], { hooks: false }), t2 = openTrial(g2.g);
  g2.ps[0].idle = true; g2.ps[1].glitches = Player.STUCK_AT;
  expect("idle and Stuck players cannot skip", !g2.g.bugBashSkip(g2.ps[0]).ok && !g2.g.bugBashSkip(g2.ps[1]).ok && current(t2, g2.ps[0]).i === 0);
  g2.ps[0].idle = false; g2.ps[1].glitches = 0;
  g2.clock.now = t2.endsAt + 1;
  expect("Skip is refused after the deadline", !g2.g.bugBashSkip(g2.ps[0]).ok && current(t2, g2.ps[0]).i === 0);
}

console.log("-- 4. Scoring");
{
  const s = BugBashTrial.scorePuzzle;
  expect("fixed with 0 wrong scores 100", s(true, 0) === 100);
  expect("fixed with 1 wrong scores 85", s(true, 1) === 85);
  expect("fixed with 5 wrong scores 25", s(true, 5) === 25);
  expect("fixed with 6 wrong scores 25 (floor)", s(true, 6) === 25, s(true, 6));
  expect("unfixed scores 0, whatever the wrong attempts", s(false, 0) === 0 && s(false, 3) === 0);
  const { g, ps, teams } = mkGame(64, [0, 1, 2, 3], { hooks: false });
  const t = openTrial(g);
  solve(g, t, ps[0], 0);            // 100
  solve(g, t, ps[0], 1);            // 85
  solve(g, t, ps[1], 6);            // 25
  expect("player score is the average of 5 puzzles (unfixed = 0)", t.playerScore(ps[0]) === 37 && t.playerScore(ps[1]) === 5, t.playerScore(ps[0]) + ", " + t.playerScore(ps[1]));
  expect("team score is the average of all players (idle and bots included)", t.teamScore(teams[0]) === (37 + 5 + 0 + 0) / 4, t.teamScore(teams[0]));
  expect("the view shows the player's rounded score and the team's fixed count",
    g.bugBashView(ps[0]).score === 37 && g.bugBashView(ps[0]).teamFixed === 3 && g.bugBashView(ps[0]).teamTotal === 20);
}

console.log("-- 5. Idle and Stuck players cannot act; their unfinished puzzles score 0");
{
  const { g, ps } = mkGame(65, [0, 1], { hooks: false });
  const t = openTrial(g);
  const idle = ps[0], stuck = ps[1];
  idle.idle = true;
  const { pz } = current(t, idle);
  const r1 = g.bugBashClick(idle, pz.bug);
  expect("an idle player cannot click", !r1.ok && /Idle/.test(r1.reason) && current(t, idle).x.step === "find", r1.reason);
  stuck.glitches = Player.STUCK_AT;
  const r2 = g.bugBashClick(stuck, current(t, stuck).pz.bug);
  expect("a Stuck player cannot click", !r2.ok && /Stuck/.test(r2.reason), r2.reason);
  const r3 = g.bugBashPickFix(stuck, 0);
  expect("a Stuck player cannot pick", !r3.ok, r3.reason);
  expect("their unfinished puzzles score 0", t.playerScore(idle) === 0 && t.playerScore(stuck) === 0);
  stuck.glitches = 0; idle.idle = false;
}

console.log("-- 6. The trial deadline: no action after it, even after a long tick gap");
{
  const { g, ps, clock } = mkGame(66, [0], { hooks: false });
  const t = openTrial(g);
  const end = t.endsAt;
  expect("endsAt is the timer deadline, start + 150 s", end === g.timer.deadline && end === clock.now + 150000);
  clock.now = end + 1;               // the clock passed the deadline, no tick yet
  const r = g.bugBashClick(ps[0], current(t, ps[0]).pz.bug);
  expect("a click after the deadline is refused (before any tick)", !r.ok && /closed/.test(r.reason) && current(t, ps[0]).x.step === "find", r.reason);
  const closed = g.tick(clock.now);
  expect("the next tick closes the trial at its deadline", closed.includes("bugBash") && g.didRun("runTrial") && !!t.ranking, closed.join(","));
  const r2 = g.bugBashPickFix(ps[0], 0);
  expect("after close every action is refused", !r2.ok, r2.reason);
}

console.log("-- 7. Bots follow their schedule and stop at the deadline");
{
  const spy = t => { const log = []; const real = t.botAct.bind(t); t.botAct = (p, at) => { const n = current(t, p).i; const r = real(p, at); log.push({ p, at, n, wrong: r.wrong }); return r; }; return log; };
  const { g, ps, clock } = mkGame(67, [0]);
  const t = openTrial(g);
  const start = clock.now, end = t.endsAt;
  const log = spy(t);
  const rngBefore = JSON.stringify(g.rng.getState());
  for (let s = 5; s <= 145; s += 5) g.tick(start + s * 1000);
  const rngMid = JSON.stringify(g.rng.getState());    // before the close (ranking uses the Rng for ties)
  for (let s = 150; s <= 200; s += 5) g.tick(start + s * 1000);
  const bounds = { easy: BUG_BASH.BOT_SECONDS.easy, medium: BUG_BASH.BOT_SECONDS.medium, hard: BUG_BASH.BOT_SECONDS.hard };
  let timingOk = true, detail = "";
  for (const p of ps.filter(x => x.isBot)) {
    const mine = log.filter(e => e.p === p);
    let prev = start;
    for (const e of mine) {
      const diff = PZ.get(seriesOf(t, p).series[e.n].id).difficulty, [lo, hi] = bounds[diff];
      const took = (e.at - prev) / 1000;
      if (took < lo || took > hi) { timingOk = false; detail = p.name + " puzzle " + (e.n + 1) + " " + diff + " took " + took + " s"; }
      prev = e.at;
    }
  }
  expect("every bot fix lands inside its difficulty's time window", timingOk && log.length > 0, detail || log.length + " bot fixes");
  expect("bots make at most 2 wrong attempts per puzzle", log.every(e => e.wrong >= 0 && e.wrong <= BUG_BASH.BOT_MAX_WRONG));
  expect("some bot puzzles carry wrong attempts (the 25 percent chance happens)", log.some(e => e.wrong > 0), log.filter(e => e.wrong > 0).length + " of " + log.length);
  expect("no bot fix after the deadline", log.every(e => e.at <= end), "last at +" + (Math.max(...log.map(e => e.at)) - start) / 1000 + " s");
  expect("bot play costs zero Rng draws (checked before the close)", rngMid === rngBefore);
  const leftOver = ps.filter(p => p.isBot && t.fixedCount(p) < 5);
  expect("bots stop at the deadline with puzzles left (they run out of time)", leftOver.length > 0, leftOver.length + " of " + ps.filter(p => p.isBot).length + " bots unfinished");
  expect("the human is never auto-played", seriesOf(t, ps[0]).series.every(x => x.step === "find" && x.wrong === 0));
  expect("the trial closed at the deadline", g.didRun("runTrial") && !!t.ranking);

  // Ticked by tick time, slept in one tick, and closed by hand late: identical results.
  const runs = [
    ["ticked", g2 => { for (let s = 5; s <= 200; s += 5) g2.g.tick(g2.start + s * 1000); }],
    ["slept", g2 => { g2.clock.now += 400000; g2.g.tick(g2.clock.now); }],
    ["late close", g2 => { g2.clock.now += 400000; g2.g.closeTimer(g2.clock.now); }],
  ].map(([name, drive]) => {
    const x = mkGame(68, [0]); const tt = openTrial(x.g); const lg = spy(tt);
    drive({ g: x.g, clock: x.clock, start: x.clock.now });
    return { name, end: tt.endsAt, log: lg, state: JSON.stringify(tt.toJSON().players), rank: tt.ranking.map(r => r.team.id + ":" + r.place + ":" + r.won + ":" + r.score.toFixed(4)).join("|") };
  });
  expect("no bot action after the deadline in any of the three runs", runs.every(r => r.log.every(e => e.at <= r.end)), runs.map(r => r.name + " " + r.log.length).join(", "));
  expect("ticked, slept and late-closed games end with identical puzzles", runs.every(r => r.state === runs[0].state));
  expect("ticked, slept and late-closed games end with an identical ranking", runs.every(r => r.rank === runs[0].rank));
  /* Bots usually still have puzzles left at the deadline; the cap is also checked directly:
     Game never hands the bot hook a time past the trial deadline, even after a 400 s sleep. */
  {
    const limits = [];
    const hooks = Object.assign({}, Bots.hooks, { onTickTo(game, limit, inclusive) { limits.push(limit); Bots.hooks.onTickTo(game, limit, inclusive); } });
    const ps = Array.from({ length: 16 }, (_, i) => Bots.makePlayer(700 + i, "CP" + i, ["coop", "indep", "contra"][i % 3]));
    const tms = [0, 1, 2, 3].map(i => new Team({ id: "cpT" + i, name: "CP Team " + i, members: ps.slice(i * 4, i * 4 + 4) }));
    const clk = { now: 1000000 };
    const gg = new Game({ teams: tms, rng: Rng.seeded(73), clock: () => clk.now, hooks });
    const tt = openTrial(gg);
    limits.length = 0;   // only calls made while Level 6 runs (the Level 5 fast-forward uses its own times)
    clk.now += 400000; gg.tick(clk.now);
    expect("after a 400 s sleep, the bot hook never gets a time past the deadline", limits.length > 0 && limits.every(l => l <= tt.endsAt), limits.length + " calls, max +" + (Math.max(...limits) - (tt.endsAt - 150000)) / 1000 + " s");
  }
  const winners = runs[0].rank.split("|").filter(x => x.split(":")[2] === "true").length;
  expect("top half of 4 teams win", winners === 2, winners);
}

console.log("-- 8. Save and load mid-puzzle matches an uninterrupted run");
{
  /* A scripted run: the human plays at set times while bots play on their schedule. */
  const script = [
    [3000, (g, me) => g.bugBashClick(me, wrongToken(current(g.round.trial, me).pz))],          // wrong click (step find)
    [6000, (g, me) => g.bugBashClick(me, current(g.round.trial, me).pz.bug)],                  // found (step fix)
    [9000, (g, me) => g.bugBashPickFix(me, wrongChoice(current(g.round.trial, me).x))],        // wrong pick
    [12000, (g, me) => g.bugBashPickFix(me, rightChoice(current(g.round.trial, me).x))],       // fixed
    [20000, (g, me) => g.bugBashSkip(me)],                                                     // skip puzzle 2 (puzzle 3 opens)
    [40000, (g, me) => g.bugBashClick(me, current(g.round.trial, me).pz.bug)],                 // puzzle 3 found
    [70000, (g, me) => g.bugBashPickFix(me, rightChoice(current(g.round.trial, me).x))],       // puzzle 3 fixed
  ];
  function run(saveAfter) {
    const x = mkGame(69, [0]);
    let g = x.g; const start = x.clock.now;
    openTrial(g);
    const meId = x.ps[0].id;
    script.forEach(([at, act], k) => {
      x.clock.now = start + at;
      g.tick(x.clock.now);
      act(g, g.players.find(p => p.id === meId));
      if (k === saveAfter) g = Game.fromJSON(JSON.parse(JSON.stringify(g.toJSON())), { clock: () => x.clock.now, hooks: Bots.hooks });
    });
    x.clock.now = start + 200000; g.tick(x.clock.now);
    return JSON.stringify(g.toJSON());
  }
  const plain = run(-1);
  const points = [0, 1, 2, 3, 4, 5];
  const same = points.map(k => run(k) === plain);
  expect("saved and loaded after a wrong click, a find, a wrong pick, a fix, a skip, and on puzzle 3: same finish", same.every(Boolean), same.map((s, i) => points[i] + ":" + s).join(" "));
  const x = mkGame(69, [0]); openTrial(x.g);
  x.clock.now += 20000; x.g.tick(x.clock.now);
  const saved = JSON.parse(JSON.stringify(x.g.toJSON()));
  const g2 = Game.fromJSON(saved, { clock: () => x.clock.now, hooks: Bots.hooks });
  expect("a reload keeps the seed, the deal, steps and bot schedules", JSON.stringify(g2.toJSON()) === JSON.stringify(saved) && g2.round.trial.seed === x.g.round.trial.seed);
  /* An older save, from when Level 6 was judged, still loads. */
  const o = mkGame(70, [0]);
  o.g.jumpToLevel(6); o.g.advance();                         // Level 6 open floor
  o.g.setTrialForTest(new Trial.JudgedTrial(o.g.rng, 6));
  o.g.advance();                                              // trial: writing opens
  const old = JSON.parse(JSON.stringify(o.g.toJSON()));
  let loaded = null, err = "";
  try { loaded = Game.fromJSON(old, { clock: () => o.clock.now, hooks: Bots.hooks }); } catch (e) { err = e.message; }
  expect("an older save with a judged Level 6 still loads", !!loaded && loaded.round.trial instanceof Trial.JudgedTrial && loaded.level === 6, err || "loaded");
}

console.log("-- 9. Views never show the bug, the correct fix, other players' puzzles or bot flags");
{
  const { g, ps } = mkGame(71, [0, 1]);
  const t = openTrial(g);
  const me = ps[0];
  const bad = v => { const s = JSON.stringify(v); return /"bug"|"correct"|"order"|isBot|"series"|"botAt"|"code"/.test(s); };
  const v0 = g.bugBashView(me);
  g.bugBashClick(me, current(t, me).pz.bug);
  const v1 = g.bugBashView(me);
  const keys = Object.keys(v1.puzzle).sort().join(",");
  expect("view in step find has no bug, correct, order, code or bot fields", !bad(v0), Object.keys(v0).length + " keys");
  expect("view in step fix shows choice labels only, nothing marks the right one", !bad(v1) && v1.puzzle.choices.every(c => typeof c === "string"), keys);
  expect("the puzzle part has only the allowed fields", keys === "choices,difficulty,error,language,step,tokens,wrong", keys);
  const mate = ps[1];
  expect("a view never includes another player's puzzle", JSON.stringify(g.bugBashView(me)).indexOf(JSON.stringify(current(t, mate).pz.error)) < 0 || current(t, mate).pz.id === current(t, me).pz.id);
  const outsider = g.bugBashView(Bots.makePlayer(999, "Outsider", "coop"));
  expect("the view is null for players not in the game", outsider === null);
  g.tick(g.now() + 200000);
  const vEnd = g.bugBashView(me);
  expect("after close: rounded ranking only, no exact scores, no puzzle shown",
    vEnd.done && vEnd.puzzle === null && vEnd.ranking.every(r => Number.isInteger(r.shownScore) && r.shownScore >= 0 && r.shownScore <= 100) && !JSON.stringify(vEnd.ranking).includes('"score"'));
  expect("the trial result view uses a max score of 100", g.trialResultView(g.teamOf(me)).maxScore === 100);
}

console.log("-- 10. Fast-forward through Level 6");
{
  const { g, teams } = mkGame(72, []);
  g.jumpToLevel(7);
  expect("jumpToLevel(7) fast-forwards through Level 6 with bots", g.level === 7 && teams.every(tm => typeof tm.trialResults[6] === "boolean"), teams.map(tm => String(tm.trialResults[6])).join(","));
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
