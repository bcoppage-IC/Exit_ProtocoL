/* M2 step 3 checks: Game.nextWakeAt(now) earliest rule deadline, readyCheckMet, and pure-read guarantee.
   Run from the repo folder:  node Tests/check_next_wake.js
   Pass/fail check (no snapshot file). Registered in tools/baseline.js. */
const EP = require("../rules/index.js");
const { Game, Team, Player, Bots, Rng } = EP;

let pass = 0, fail = 0;
function ok(name, cond, info) {
  console.log((cond ? "PASS  " : "FAIL  ") + name + (info !== undefined ? "  -> " + info : ""));
  cond ? pass++ : fail++;
}

function makeSolo(seed = 42, initialNow = 10000) {
  let now = initialNow;
  const clock = () => now;
  const me = new Player({ id: 0, name: "Tester", type: "coop", spend: Bots.typicalSpend("coop") });
  const teams = Game.dealTeams([me], Rng.seeded(seed));
  const game = new Game({ teams, rng: Rng.seeded(seed), clock, hooks: Bots.hooks });
  return {
    game,
    me,
    getNow: () => now,
    setNow: v => { now = v; },
  };
}

function eqWake(w, at, reason) {
  return !!w && w.at === at && w.reason === reason;
}

/* ---------- 1. Earliest deadline wins when several are pending ---------- */
{
  const s = makeSolo(42, 10000);
  const { game: g, me } = s;

  const beforeStart = g.nextWakeAt(s.getNow());
  g.start();
  const w1a = g.nextWakeAt(s.getNow());
  const w1b = g.nextWakeAt(s.getNow());

  s.setNow(70000);
  g.checkAttendance(70000);
  const wPopup = g.nextWakeAt(70000);

  s.setNow(75000);
  g.activity(me, 75000);
  const wInter = g.nextWakeAt(75000);

  // Level 2 Split Brief: twist (290000) beats attendanceCheck (310000) and timer:splitBrief (380000)
  const s2 = makeSolo(43, 200000);
  s2.game.jumpToLevel(2);
  s2.game.advance(); // openFloor
  s2.game.advance(); // splitBrief
  s2.setNow(250000);
  s2.game.activity(s2.me, 250000);
  const wSplitTwist = s2.game.nextWakeAt(250000);

  // Level 5 Blind Build: twist (590000) beats attendanceCheck (600000) and timer:blindBuild (650000)
  const s5 = makeSolo(44, 500000);
  s5.game.jumpToLevel(5);
  s5.game.advance(); // openFloor
  s5.game.advance(); // trial (blindBuild)
  s5.setNow(540000);
  s5.game.activity(s5.me, 540000);
  const wBlindTwist = s5.game.nextWakeAt(540000);

  // Level 7 Gauntlet Kitchen flash: kitchenFlash (811000) beats attendanceCheck (865000), wildJv (980000), timer:gauntlet (1310000)
  const s7 = makeSolo(45, 800000);
  s7.game.jumpToLevel(7);
  s7.game.advance(); // graduation (placement)
  s7.game.closeTimer(800000); // places points & starts gauntlet at 800000
  const payStat = () => Player.KEYS.find(k => s7.me.attr(k) + Math.floor(s7.me.heartCount() / s7.me.rate(k)) >= 1) || "focus";
  // Room 1: All Skate (5 mistakes then skip)
  s7.game.gauntletOpenRoom(s7.me, "allskate");
  for (let i = 0; i < 5; i++) s7.game.gauntletAnswer(s7.me, ["D", "C", "B", "A"]);
  if (s7.game.gauntletView(s7.me).pendingSettle) {
    s7.game.gauntletSettle(s7.me, payStat(), "focus");
  } else {
    s7.game.gauntletSkip(s7.me, payStat());
  }
  // Room 2: Reception (5 mistakes then skip)
  s7.game.gauntletOpenRoom(s7.me, "reception");
  for (let i = 0; i < 5; i++) s7.game.gauntletAnswer(s7.me, "ZZZZZZ");
  if (s7.game.gauntletView(s7.me).pendingSettle) {
    s7.game.gauntletSettle(s7.me, payStat(), "focus");
  } else {
    s7.game.gauntletSkip(s7.me, payStat());
  }
  // Room 3: Kitchen open at 805000
  s7.setNow(805000);
  s7.game.gauntletOpenRoom(s7.me, "kitchen");
  const wKitchen = s7.game.nextWakeAt(805000);
  const wAfterFlash = s7.game.nextWakeAt(811000);

  ok(
    "earliest deadline wins when several are pending",
    beforeStart === null &&
      eqWake(w1a, 70000, "attendanceCheck") &&
      eqWake(w1b, 70000, "attendanceCheck") &&
      eqWake(wPopup, 85000, "attendancePopup") &&
      eqWake(wInter, 100000, "timer:intermission") &&
      eqWake(wSplitTwist, 290000, "splitBriefTwist") &&
      eqWake(wBlindTwist, 590000, "blindBuildTwist") &&
      eqWake(wKitchen, 811000, "kitchenFlash") &&
      eqWake(wAfterFlash, 865000, "attendanceCheck"),
    `w1=${JSON.stringify(w1a)}, popup=${JSON.stringify(wPopup)}, inter=${JSON.stringify(wInter)}, split=${JSON.stringify(wSplitTwist)}, blind=${JSON.stringify(wBlindTwist)}, kitchen=${JSON.stringify(wKitchen)}, afterFlash=${JSON.stringify(wAfterFlash)}`
  );
}

/* ---------- 2. readyCheckMet returns now, including the all-idle case ---------- */
{
  const s = makeSolo(77, 10000);
  s.game.start();
  s.game.closeTimer(10000); // moves to Level 1 Briefing (bots auto-ready via onReadyCheck)
  const whileWaiting = s.game.nextWakeAt(10000);

  // All humans idle (me is the only human)
  s.me.idle = true;
  const idleNow1 = s.game.nextWakeAt(10000);
  const idleNow2 = s.game.nextWakeAt(15000);

  // Human-only game with all humans idle on Briefing
  const mkH = (id, name) => new Player({ id, name, type: "coop", spend: Bots.typicalSpend("coop") });
  const h1 = mkH(1, "H1"), h2 = mkH(2, "H2"), h3 = mkH(3, "H3");
  const tOnly = new Team({ id: 1, name: "Team Kestrel", members: [h1, h2, h3] });
  const gHuman = new Game({ teams: [tOnly], rng: Rng.seeded(78), clock: () => 20000 });
  gHuman.startNextRound(); // briefing
  h1.idle = true;
  h2.idle = true;
  h3.idle = true;
  const allHumansIdle = gHuman.nextWakeAt(20000);

  // Saved game loaded with tick: false where all active players already readied
  const gSaved = new Game({ teams: [new Team({ id: 1, name: "Team Kestrel", members: [mkH(1, "A"), mkH(2, "B"), mkH(3, "C")] })], rng: Rng.seeded(79), clock: () => 30000 });
  gSaved.startNextRound(); // briefing
  const data = JSON.parse(JSON.stringify(gSaved.toJSON()));
  data.ready = { key: "briefing", ids: [1, 2, 3] };
  const gRestored = Game.fromJSON(data, { clock: () => 30000, tick: false });
  const restoredMet = gRestored.nextWakeAt(30000);

  ok(
    "readyCheckMet returns now, including the all-idle case",
    (!whileWaiting || whileWaiting.reason !== "readyCheckMet") &&
      eqWake(idleNow1, 10000, "readyCheckMet") &&
      eqWake(idleNow2, 15000, "readyCheckMet") &&
      eqWake(allHumansIdle, 20000, "readyCheckMet") &&
      eqWake(restoredMet, 30000, "readyCheckMet"),
    `waiting=${JSON.stringify(whileWaiting)}, idle1=${JSON.stringify(idleNow1)}, allIdle=${JSON.stringify(allHumansIdle)}, restored=${JSON.stringify(restoredMet)}`
  );
}

/* ---------- 3. Calling nextWakeAt changes nothing (compare toJSON before and after) ---------- */
{
  const pureStates = [];
  const assertPure = (label, g, at) => {
    const before = JSON.stringify(g.toJSON());
    const a = g.nextWakeAt(at);
    const b = g.nextWakeAt(at);
    const after = JSON.stringify(g.toJSON());
    const sameJson = before === after;
    const sameWake = JSON.stringify(a) === JSON.stringify(b);
    pureStates.push({ label, ok: sameJson && sameWake });
  };

  // Intermission running
  const s1 = makeSolo(91, 10000);
  s1.game.start();
  assertPure("intermission", s1.game, 10000);

  // Level 2 Split Brief
  const s2 = makeSolo(92, 200000);
  s2.game.jumpToLevel(2);
  s2.game.advance();
  s2.game.advance();
  assertPure("splitBrief", s2.game, 250000);

  // Level 3 Mirror Showtime (after lobby & reveal)
  const s3 = makeSolo(93, 300000);
  s3.game.jumpToLevel(3);
  s3.game.advance(); // openFloor
  s3.game.advance(); // trial (mirror lobby)
  s3.setNow(315000);
  s3.game.tick(315000); // bots connect in lobby
  s3.game.mirrorConnect(s3.me); // enters reveal
  if (s3.game.mirrorPhase() === "reveal") {
    s3.setNow(316000);
    s3.game.tick(316000); // enters showtime
  }
  assertPure("mirrorShowtime", s3.game, 316500);

  // Level 5 Blind Build
  const s5 = makeSolo(94, 500000);
  s5.game.jumpToLevel(5);
  s5.game.advance();
  s5.game.advance();
  assertPure("blindBuild", s5.game, 540000);

  // Level 7 Gauntlet + Ready Check met + post-results
  const s7 = makeSolo(95, 700000);
  s7.game.jumpToLevel(7);
  s7.me.idle = true;
  assertPure("readyCheckMet", s7.game, 700000);
  s7.me.idle = false;
  s7.game.advance();
  s7.game.closeTimer(700000);
  assertPure("gauntlet", s7.game, 710000);
  s7.game.results();
  const afterOver = s7.game.nextWakeAt(999999);
  assertPure("over", s7.game, 999999);

  ok(
    "calling nextWakeAt changes nothing (toJSON identical before and after)",
    pureStates.every(x => x.ok) && afterOver === null,
    pureStates.map(x => `${x.label}:${x.ok}`).join(", ") + `, over=${afterOver}`
  );
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
