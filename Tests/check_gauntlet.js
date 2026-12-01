/* Unit tests for the Level 7 Graduation Gauntlet (rules only): the flow on the Graduation step,
   rooms in order, settle math (reward never below the cost), paying only from a stat that stays at 0
   or more, skip after 5 mistakes, the keycard, the buzzer, exitOutcome and endings, the JV and B wild
   cards (once, at their times, never after the deadline), the trap, blocked actions, scatter, ghosts,
   idle and Stuck, bots (seeded, zero Rng draws, stop at the deadline), save and load mid-trial, and
   view privacy. Fixed seeds throughout. Never uses Math.random.
   Run from the repo folder:  node Tests/check_gauntlet.js */
const EP = require("../rules/index.js");
const { Bots, Game, Rng, Team, Player, GauntletTrial, GAUNTLET } = EP;

let pass = 0, fail = 0;
function expect(label, ok, detail) {
  console.log((ok ? "PASS  " : "FAIL  ") + label + (detail !== undefined ? "  -> " + detail : ""));
  ok ? pass++ : fail++;
}
const KEYS = Player.KEYS;
/* Bots place their final points when Graduation opens and play the Gauntlet on its clock. */
const BOTHOOK = {
  onStart: (g, name) => { if (name === "graduation") Bots.graduation(g); else if (name === "gauntlet") Bots.gauntlet(g, g.now()); },
  onTickTo: (g, l, i) => Bots.gauntlet(g, l, i),
};

function mkGame(seed, humanIdx = [0], { hooks = BOTHOOK, perTeam = 4, teamCount = 4 } = {}) {
  const ps = Array.from({ length: teamCount * perTeam }, (_, i) => Bots.makePlayer(500 + i, "GA" + i, ["coop", "indep", "contra"][i % 3]));
  for (const i of humanIdx) ps[i].isBot = false;
  const teams = Array.from({ length: teamCount }, (_, i) => new Team({ id: "gaT" + i, name: "GA Team " + i, members: ps.slice(i * perTeam, (i + 1) * perTeam) }));
  const clock = { now: 1000000 };
  const g = new Game({ teams, rng: Rng.seeded(seed), clock: () => clock.now, hooks });
  return { g, ps, teams, clock };
}
/* Level 7: briefing -> Graduation; humans place their final points; the Gauntlet starts. */
function openGauntlet(x) {
  x.g.jumpToLevel(7);
  x.g.advance();
  for (const p of x.g.players) if (p.earned > 0) x.g.autoPlacePoints(p, {});
  x.g.tick(x.clock.now);
  return x.g.round.trial;
}
const stateOf = (t, p) => t.toJSON().players.find(([id]) => id === p.id)[1];
/* The real room puzzles: a test plays the puzzle's own bot inputs (rebuilt from the saved state,
   never from a player view) through Game, like a player would. miss = one more mistake; hit = solve. */
const pzOf = (t, p) => { const st = stateOf(t, p); return EP.GauntletPuzzles.fromJSON(st.puzzles[st.cur]); };
function miss(g, t, p) {
  const before = stateOf(t, p).rooms[stateOf(t, p).cur].mistakes;
  for (let k = 0; k < 30; k++) { const r = g.gauntletAnswer(p, pzOf(t, p).botMove(true)); if (!r.ok || r.mistakes > before) return r; }
  return { ok: false, reason: "no mistake" };
}
function hit(g, t, p) {
  for (let k = 0; k < 60; k++) { const r = g.gauntletAnswer(p, pzOf(t, p).botMove(false)); if (!r.ok || r.correct) return r; }
  return { ok: false, reason: "not solved" };
}
const setAll = (p, v) => { for (const k of KEYS) p.setAttrsForTest({ [k]: Math.min(v, p.max(k)) }); };
/* Solve the current room with `wrong` mistakes, then settle (pay and reward as given). */
function solveRoom(g, t, p, wrong = 0, pay = null, reward = null) {
  const idx = stateOf(t, p).cur;
  g.gauntletOpenRoom(p, GAUNTLET.ROOMS[idx].id);
  for (let k = 0; k < wrong; k++) miss(g, t, p);
  hit(g, t, p);
  const payStat = pay || KEYS.reduce((m, k) => (p.attr(k) > p.attr(m) ? k : m), KEYS[0]);
  const rewardStat = reward || KEYS.find(k => p.max(k) - p.attr(k) >= 3) || KEYS[0];
  return g.gauntletSettle(p, payStat, rewardStat);
}

console.log("-- 1. Level 7 flow: the Gauntlet starts on the Graduation step once everyone has locked in");
{
  const L = EP.Round.LEVELS[6];
  expect("Level 7 is Graduation Gauntlet: gauntlet, no attribute, not judged", L.trialName === "Graduation Gauntlet" && L.trialKind === "gauntlet" && L.attr === null && L.judged === false);
  const x = mkGame(1, [0]);
  x.g.jumpToLevel(7); x.g.advance();
  const t = x.g.round.trial;
  expect("Graduation opens with the 60 s placement timer; the Gauntlet waits for the human", x.g.step === "graduation" && x.g.timer.name === "graduation" && !t.started && x.ps[0].earned > 0);
  x.g.autoPlacePoints(x.ps[0], {});
  const closed = x.g.tick(x.clock.now);
  expect("once everyone has placed, the Gauntlet starts on the same step with the 510 s timer",
    t.started && x.g.step === "graduation" && x.g.timer.name === "gauntlet" && x.g.timer.deadline === t.endsAt && t.endsAt - x.clock.now === 510000, closed.join(","));
  const y = mkGame(2, [0]);
  y.g.jumpToLevel(7); y.g.advance();
  const dl = y.g.timer.deadline;
  y.clock.now = dl; y.g.tick(dl);
  expect("if a player never locks in, the 60 s placement timer places their points and starts the Gauntlet from its deadline",
    y.g.round.trial.started && y.ps[0].earned === 0 && y.g.round.trial.endsAt === dl + 510000);
  expect("Level 7 still has only the briefing and graduation steps (no Glitch Report, gift window or Stats Update)", EP.Round.LEVELS[6] && new EP.Round(7).steps.join(",") === "briefing,graduation");
}

console.log("-- 2. Rooms open only in order");
{
  const x = mkGame(3, [0]); const t = openGauntlet(x); const me = x.ps[0];
  const v0 = x.g.gauntletView(me);
  expect("the run starts at All Skate (after the Host intro)", v0.currentRoom === "allskate" && v0.rooms[0].status === "settled");
  const r1 = x.g.gauntletOpenRoom(me, "kitchen");
  expect("a room that is not current is refused", !r1.ok && /current room/.test(r1.reason), r1.reason);
  expect("an unknown room is refused", !x.g.gauntletOpenRoom(me, "basement").ok);
  expect("the current room opens", x.g.gauntletOpenRoom(me, "allskate").ok && x.g.gauntletView(me).roomOpen && !!x.g.gauntletView(me).puzzle);
  hit(x.g, t, me);
  const r2 = x.g.gauntletOpenRoom(me, "reception");
  expect("the next room stays shut until this one is settled", !r2.ok && /Settle/.test(r2.reason), r2.reason);
  x.g.gauntletSettle(me, "grit", "focus");
  expect("after settling, the next room opens", x.g.gauntletOpenRoom(me, "reception").ok && x.g.gauntletView(me).currentRoom === "reception");
}

console.log("-- 3. Settle: cost from the stat you pick, reward to the stat you pick, never below the cost");
{
  expect("reward 3 / 2 / 1 / 1 / 1 for 0 / 1 / 2 / 3 / 6 mistakes (floor = cost 1)",
    [0, 1, 2, 3, 6].map(GauntletTrial.reward).join(",") === "3,2,1,1,1", [0, 1, 2, 3, 6].map(GauntletTrial.reward).join(","));
  const x = mkGame(4, [0]); const t = openGauntlet(x); const me = x.ps[0];
  setAll(me, 3);
  const before = { ...me.attrs };
  const r = solveRoom(x.g, t, me, 1, "grit", "focus");
  expect("1 mistake: pay 1 from grit, 2 placed in focus", r.ok && r.paid === 1 && r.reward === 2 && me.attrs.grit === before.grit - 1 && me.attrs.focus === before.focus + 2, JSON.stringify(r));
  const r2 = solveRoom(x.g, t, me, 4, "grit", "collab");
  expect("4 mistakes: the reward floors at the cost (1)", r2.ok && r2.reward === 1 && r2.placed === 1, JSON.stringify(r2));
  expect("mistakes are counted per room", x.g.gauntletView(me).rooms[1].mistakes === 1 && x.g.gauntletView(me).rooms[2].mistakes === 4);
  /* Paying: only a stat that stays at 0 or more after hearts cover it. */
  const y = mkGame(5, [0]); const ty = openGauntlet(y); const p = y.ps[0];
  setAll(p, 3); p.setAttrsForTest({ composure: 0 }); while (p.heartCount() > 0) p.hearts.spend(1);
  y.g.gauntletOpenRoom(p, "allskate"); hit(y.g, ty, p);
  const bad = y.g.gauntletSettle(p, "composure", "focus");
  expect("a stat at 0 with no hearts cannot pay: refused", !bad.ok && /cannot pay/.test(bad.reason), bad.reason);
  const ok = y.g.gauntletSettle(p, "grit", "focus");
  expect("another stat pays", ok.ok);
  const z = mkGame(6, [0]); const tz = openGauntlet(z); const q = z.ps[0];
  setAll(q, 9);
  for (const k of KEYS) q.setAttrsForTest({ [k]: q.max(k) });
  z.g.gauntletOpenRoom(q, "allskate"); hit(z.g, tz, q);
  const full = z.g.gauntletSettle(q, "grit", "grit");
  expect("a full stat can take the reward once the cost is paid from it (room after paying)", full.ok && full.placed === 1, JSON.stringify(full));
}

console.log("-- 4. Skip only after 5 mistakes, no reward; High Tea still gives the keycard");
{
  const x = mkGame(7, [0]); const t = openGauntlet(x); const me = x.ps[0];
  setAll(me, 4);
  x.g.gauntletOpenRoom(me, "allskate");
  for (let k = 0; k < 4; k++) miss(x.g, t, me);
  const s4 = x.g.gauntletSkip(me, "grit");
  expect("4 mistakes: skip refused", !s4.ok && /5 mistakes/.test(s4.reason) && !x.g.gauntletView(me).canSkip, s4.reason);
  miss(x.g, t, me);
  const before = KEYS.reduce((s, k) => s + me.attr(k), 0);
  const s5 = x.g.gauntletSkip(me, "grit");
  const after = KEYS.reduce((s, k) => s + me.attr(k), 0);
  expect("5 mistakes: skip allowed, pays the cost, no reward, next room", s5.ok && s5.reward === 0 && after === before - 1 && x.g.gauntletView(me).currentRoom === "reception", JSON.stringify(s5));
  for (let i = 0; i < 4; i++) solveRoom(x.g, t, me, 0);           // reception .. wellness
  expect("now at High Tea, no keycard yet", x.g.gauntletView(me).currentRoom === "hightea" && !x.g.gauntletView(me).keycard);
  x.g.gauntletOpenRoom(me, "hightea");
  for (let k = 0; k < 5; k++) miss(x.g, t, me);
  x.g.gauntletSkip(me, "focus");
  expect("skipping High Tea still gives the keycard", x.g.gauntletView(me).keycard && x.g.gauntletView(me).currentRoom === "conf");
}

console.log("-- 5. The buzzer and the outcome");
{
  const x = mkGame(8, [0, 1]); const t = openGauntlet(x); const me = x.ps[0], low = x.ps[1];
  setAll(me, 5); setAll(low, 2);
  const early = x.g.gauntletPressBuzzer(me);
  expect("the buzzer is refused before the Conference Room", !early.ok, early.reason);
  expect("exitOutcome is null while the run is undecided", x.g.exitOutcome(me) === null);
  for (let i = 0; i < 6; i++) solveRoom(x.g, t, me, 0, null, null);
  const shut = x.g.gauntletPressBuzzer(me);
  expect("the buzzer needs the Conference Room open", !shut.ok && /Open the Conference Room/.test(shut.reason), shut.reason);
  x.g.gauntletOpenRoom(me, "conf");
  expect("the view shows the buzzer is ready", x.g.gauntletView(me).buzzerReady);
  const r = x.g.gauntletPressBuzzer(me);
  expect("graduating stats when pressed: win, finished, crown", r.ok && r.outcome === "win" && x.g.exitOutcome(me) === "win" && x.g.gauntletView(me).finished);
  expect("a finished player cannot press again", !x.g.gauntletPressBuzzer(me).ok);
  /* low: run all rooms paying from... keep the total under 24 and press: lose. */
  for (let i = 0; i < 6; i++) {
    x.g.gauntletOpenRoom(low, GAUNTLET.ROOMS[stateOf(t, low).cur].id);
    for (let k = 0; k < 5; k++) miss(x.g, t, low);
    x.g.gauntletSkip(low, KEYS.reduce((m, k) => (low.attr(k) > low.attr(m) ? k : m), KEYS[0]));
  }
  x.g.gauntletOpenRoom(low, "conf");
  const rl = x.g.gauntletPressBuzzer(low);
  expect("not passing the checks when pressed: lose", rl.ok && rl.outcome === "lose" && x.g.exitOutcome(low) === "lose" && !low.graduates());
  /* timeout and the secret path */
  const y = mkGame(9, [0, 1, 2]); const ty = openGauntlet(y); const [a, b, c] = y.ps;
  setAll(a, 6); b.pathDone = true; setAll(c, 6);
  for (let i = 0; i < 6; i++) solveRoom(y.g, ty, c, 0);
  y.g.gauntletOpenRoom(c, "conf");
  y.clock.now = ty.endsAt + 1;
  const late = y.g.gauntletPressBuzzer(c);
  expect("after the deadline the buzzer is refused", !late.ok, late.reason);
  y.g.tick(y.clock.now);
  expect("timer ran out: unfinished players lose, even with graduating stats", a.graduates() && y.g.exitOutcome(a) === "lose" && y.g.exitOutcome(c) === "lose");
  expect("a completed secret path does not save an unfinished run: lose at the timeout", y.g.exitOutcome(b) === "lose");
  const res = y.g.results();
  const end = p => res.find(r2 => r2.player === p);
  expect("endings: Contract renewed for every timeout, even with a completed secret path", end(a).ending === "Contract renewed" && !end(a).wins && end(b).ending === "Contract renewed" && !end(b).wins);
  /* the path counts at the buzzer: failing stats, completed path, buzzer in time -> win, "<path> complete" */
  const z = mkGame(19, [0]); const tz = openGauntlet(z); const pz = z.ps[0];
  setAll(pz, 6);
  for (let i = 0; i < 6; i++) solveRoom(z.g, tz, pz, 0);
  setAll(pz, 1); pz.pathDone = true;
  z.g.gauntletOpenRoom(pz, "conf");
  const rz = z.g.gauntletPressBuzzer(pz);
  const endZ = z.g.results().find(r2 => r2.player === pz);
  expect("a completed secret path replaces the checks at the buzzer: win, ending <path> complete", rz.ok && rz.outcome === "win" && !pz.graduates() && z.g.exitOutcome(pz) === "win" && endZ.ending === pz.type.pathName + " complete" && endZ.wins, endZ.ending);
  const resX = x.g.results();
  expect("ending Graduated for a buzzer win", resX.find(r2 => r2.player === me).ending === "Graduated" && resX.find(r2 => r2.player === low).ending === "Contract renewed");
}

console.log("-- 6. Wild cards: JV at 180 s and B at 360 s, once, never after the deadline");
{
  const spyHook = log => ({ onStart: BOTHOOK.onStart, onTickTo: (g, l, i) => { log.push(l); Bots.gauntlet(g, l, i); } });
  const x = mkGame(10, [0]); const t = openGauntlet(x); const me = x.ps[0];
  const start = t.endsAt - 510000;
  x.g.tick(start + 179000);
  expect("at 179 s no pop-ups yet", x.g.gauntletView(me).popups.length === 0);
  x.g.tick(start + 180000);
  const pops = x.g.gauntletView(me).popups;
  expect("at 180 s the JV storm: 5 pop-ups, each with the same two buttons", pops.length === 5 && pops.every(p => p.targets.join(",") === GAUNTLET.POPUP_TARGETS.join(",")), pops.map(p => p.kind).join(","));
  expect("while a pop-up is open, other actions are refused", !x.g.gauntletOpenRoom(me, "allskate").ok && /pop-ups/.test(x.g.gauntletOpenRoom(me, "allskate").reason));
  /* find the trap from the saved state (the view never says) and press its fake button */
  const st = stateOf(t, me);
  const trap = x.g.gauntletClosePopup(me, st.trapId, st.wild.fakeTarget);
  expect("the trap's fake close spawns 2 more pop-ups (the trap stays)", trap.ok && !trap.closed && trap.spawned === 2 && x.g.gauntletView(me).popups.length === 7, JSON.stringify(trap));
  const real = GAUNTLET.POPUP_TARGETS.find(k => k !== st.wild.fakeTarget);
  for (const p of x.g.gauntletView(me).popups.slice()) {
    const tgt = p.id === st.trapId ? real : st.wild.fakeTarget;   // non-trap pop-ups close on either button
    x.g.gauntletClosePopup(me, p.id, tgt);
  }
  expect("every pop-up closes; actions work again", x.g.gauntletView(me).popups.length === 0 && x.g.gauntletOpenRoom(me, "allskate").ok);
  x.g.tick(start + 300000);
  expect("JV fires only once", x.g.gauntletView(me).popups.length === 0);
  x.g.tick(start + 360000);
  const v = x.g.gauntletView(me);
  expect("at 360 s B: scattered to another room, the open puzzle closes (progress kept), a coin to place", v.scatter && v.scatter !== v.currentRoom && !v.roomOpen && Math.abs(v.coin) === GAUNTLET.COIN_POINTS, v.scatter + " / " + v.coin);
  expect("while the coin is pending, other actions are refused", !x.g.gauntletOpenRoom(me, v.currentRoom).ok && /coin/.test(x.g.gauntletOpenRoom(me, v.currentRoom).reason));
  const before = me.attrs.focus;
  const c = x.g.gauntletApplyCoin(me, "focus");
  expect("placing the coin applies it to the stat you pick", c.ok && me.attrs.focus === before + c.applied && x.g.gauntletView(me).coin === null, JSON.stringify(c));
  /* a long tick gap: both fire once each, in order, capped at the deadline */
  const log = [];
  const y = mkGame(11, [0], { hooks: spyHook(log) }); const ty = openGauntlet(y);
  log.length = 0;
  y.clock.now = ty.endsAt + 400000; y.g.tick(y.clock.now);
  const sy = stateOf(ty, y.ps[0]);
  expect("one long sleep: JV and B each fired once for the idle-handed human (5 pop-ups spawned, coin drawn)", sy.jv && sy.b && sy.popupSeq === 5 && sy.finished && sy.outcome === "lose", JSON.stringify({ jv: sy.jv, b: sy.b, seq: sy.popupSeq }));
  expect("the bot hook never got a time past the deadline", log.length > 0 && log.every(l => l <= ty.endsAt), Math.max(...log) - ty.endsAt);
  expect("the trial closed at the deadline", ty.closed && y.g.over);
  /* B never scatters a player to their current room, across many players and seeds */
  let okScatter = true;
  for (let s = 20; s < 40; s++) {
    const z = mkGame(s, [], {}); const tz = openGauntlet(z);
    z.g.tick(tz.endsAt - 510000 + 360000);
    for (const p of z.g.players) { const w = z.g.gauntletView(p); if (w.scatter === w.currentRoom) okScatter = false; }
  }
  expect("B never scatters anyone to their current room (20 seeds, 16 players)", okScatter);
}

console.log("-- 7. Ghosts, idle and Stuck");
{
  const x = mkGame(12, [0, 1, 2]); const t = openGauntlet(x); const [me, idle, stuck] = x.ps;
  setAll(me, 6);
  for (let i = 0; i < 6; i++) solveRoom(x.g, t, me, 0);
  x.g.gauntletOpenRoom(me, "conf"); x.g.gauntletPressBuzzer(me);
  expect("a finished player can drift to another room", x.g.gauntletGhostRoom(me, "kitchen").ok);
  const gh = x.g.gauntletView(idle).ghosts.find(gg => gg.name === me.name);
  expect("the public ghost list shows name, room and a crown for a win", gh && gh.room === "kitchen" && gh.mark === "crown" && Object.keys(gh).sort().join(",") === "mark,name,room", JSON.stringify(gh));
  expect("an unfinished player is not a ghost", !x.g.gauntletGhostRoom(idle, "kitchen").ok);
  idle.idle = true;
  const ri = x.g.gauntletOpenRoom(idle, "allskate");
  expect("idle players cannot act", !ri.ok && /Idle/.test(ri.reason), ri.reason);
  stuck.glitches = Player.STUCK_AT;
  const rs = x.g.gauntletOpenRoom(stuck, "allskate");
  expect("Stuck players cannot act", !rs.ok && /Stuck/.test(rs.reason), rs.reason);
  x.clock.now = t.endsAt; x.g.tick(x.clock.now);
  const halo = x.g.gauntletView(me).ghosts.find(gg => gg.name === idle.name);
  expect("at the timeout the idle player becomes a ghost with a halo", halo && halo.mark === "halo");
  idle.idle = false; stuck.glitches = 0;
}

console.log("-- 8. Bots: seeded, zero Rng draws, every action before the deadline");
{
  const x = mkGame(13, [0]); const t = openGauntlet(x);
  const times = [];
  const real = t.botAct.bind(t); t.botAct = (p, at) => { times.push(at); return real(p, at); };
  const start = t.endsAt - 510000;
  const rng0 = JSON.stringify(x.g.rng.getState());
  for (let s = 5; s <= 505; s += 5) x.g.tick(start + s * 1000);
  expect("bot play costs zero Rng draws", JSON.stringify(x.g.rng.getState()) === rng0);
  for (let s = 510; s <= 600; s += 5) x.g.tick(start + s * 1000);
  expect("no bot action after the deadline", times.length > 0 && times.every(a => a <= t.endsAt), times.length + " actions");
  const bots = x.g.players.filter(p => p.isBot);
  expect("typical bots reach the buzzer in time", bots.filter(p => x.g.gauntletView(p).finished && stateOf(t, p).byBuzzer).length >= bots.length * 0.8, bots.filter(p => stateOf(t, p).byBuzzer).length + " of " + bots.length);
  /* ticked, slept and closed-late games end the same */
  const run = drive => { const y = mkGame(14, []); const ty = openGauntlet(y); drive(y, ty); return JSON.stringify(ty.toJSON().players) + "|" + y.g.players.map(p => p.ending()).join(","); };
  const ticked = run((y, ty) => { const s0 = ty.endsAt - 510000; for (let s = 5; s <= 520; s += 5) y.g.tick(s0 + s * 1000); });
  const slept = run((y, ty) => { y.clock.now = ty.endsAt + 100000; y.g.tick(y.clock.now); });
  const viaResults = run((y) => { y.g.results(); });
  expect("ticked, slept, and results() fast-forward give identical runs and endings", ticked === slept && slept === viaResults);
}

console.log("-- 9. Save and load mid-trial match an uninterrupted run");
{
  const script = [
    [5000, (g, me, t) => g.gauntletOpenRoom(me, "allskate")],
    [9000, (g, me, t) => miss(g, t, me)],
    [12000, (g, me, t) => hit(g, t, me)],
    [20000, (g, me, t) => g.gauntletSettle(me, "grit", "focus")],
    [182000, (g, me, t) => { const st = stateOf(t, me); return g.gauntletClosePopup(me, st.trapId, st.wild.fakeTarget); }],
    [200000, (g, me, t) => { const st = stateOf(t, me); for (const p of g.gauntletView(me).popups) g.gauntletClosePopup(me, p.id, p.id === st.trapId ? GAUNTLET.POPUP_TARGETS.find(k => k !== st.wild.fakeTarget) : "x"); return true; }],
    [365000, (g, me, t) => g.gauntletApplyCoin(me, "focus")],
  ];
  function run(saveAfter) {
    const x = mkGame(15, [0]);
    let g = x.g;
    let t = openGauntlet(x);
    const start = t.endsAt - 510000, meId = x.ps[0].id;
    script.forEach(([at, act], k) => {
      x.clock.now = start + at; g.tick(x.clock.now);
      act(g, g.players.find(p => p.id === meId), g.round.trial);
      if (k === saveAfter) { g = Game.fromJSON(JSON.parse(JSON.stringify(g.toJSON())), { clock: () => x.clock.now, hooks: BOTHOOK }); }
    });
    x.clock.now = start + 600000; g.tick(x.clock.now);
    return JSON.stringify(g.toJSON());
  }
  const plain = run(-1);
  const pts = [0, 1, 2, 3, 4, 5, 6];
  const same = pts.map(k => run(k) === plain);
  expect("saved and loaded after: open, mistake, solve, settle, trap, pop-ups closed, coin: same finish", same.every(Boolean), same.map((s, i) => pts[i] + ":" + s).join(" "));
  /* an older Level 7 save (no Gauntlet) still loads and ends the old way */
  const o = mkGame(16, [0]); o.g.jumpToLevel(7); o.g.advance();
  const old = JSON.parse(JSON.stringify(o.g.toJSON()));
  delete old.round.trialState;
  let loaded = null, err = "";
  try { loaded = Game.fromJSON(old, { clock: () => o.clock.now, hooks: BOTHOOK, tick: false }); } catch (e) { err = e.message; }
  expect("an older Level 7 save without the Gauntlet still loads", !!loaded && loaded.level === 7 && loaded.step === "graduation" && !loaded.round.trial, err || "loaded");
  const endedOld = loaded ? loaded.results().length === 16 : false;
  expect("and its results() ends the old way (no Gauntlet)", endedOld);
}

console.log("-- 10. Views never show answers, the trap, other players' stats or bot flags");
{
  const x = mkGame(17, [0, 1]); const t = openGauntlet(x); const me = x.ps[0];
  x.g.gauntletOpenRoom(me, "allskate");
  x.g.tick(t.endsAt - 510000 + 180000);
  const v = JSON.stringify(x.g.gauntletView(me));
  expect("no answer, trap id, fake button, wild-card draws or bot flags in the view", !/"correct"|trapId|fakeTarget|"wild"|scatterPick|isBot|"bot"/.test(v));
  expect("no stats in the view (own or others)", !/"attrs"|"focus"|"grit"|"composure"|"collab"|"initiative"/.test(v));
  const other = x.ps[1];
  expect("no other player's rooms or progress in the view", !v.includes(other.id) && !v.includes('"' + other.name + '"') || x.g.gauntletView(me).ghosts.some(gg => gg.name === other.name));
  const pv = x.g.gauntletView(me).puzzle || {};
  const order = pzOf(t, me).botMove(false).join("");
  expect("the All Skate puzzle shows its statements, never the finish order (more in check_gauntlet_puzzles.js)", pv.kind === "finishLine" && pv.statements.length === 4 && !JSON.stringify(pv).includes(order) && !/"answer"|"t":|"truth"/.test(JSON.stringify(pv)));
  expect("the view is null for someone not in the game", x.g.gauntletView(Bots.makePlayer(999, "Outsider", "coop")) === null);
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
