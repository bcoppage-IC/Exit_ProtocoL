/* Unit tests for Level 5 BlindBuildTrial (rules only): seeded client pick and section deal,
   slider moves and clamps, hint words and cooldown, the 90 s twist (once per team, private),
   scoring curve, idle/Stuck rejection, bots on hooks, save/load mid-trial, timer close,
   blindBuildView privacy, and fast-forward through Level 5.
   Fixed seeds throughout (Rng.seeded). Never uses Math.random.
   Run from the repo folder:  node Tests/check_blind_build.js */
const EP = require("../rules/index.js");
const { Bots, Game, Rng, Team, Trial } = EP;
const { BlindBuildTrial, BLIND_BUILD } = EP;

let pass = 0, fail = 0;
function expect(label, ok, detail) {
  console.log((ok ? "PASS  " : "FAIL  ") + label + (detail !== undefined ? "  -> " + detail : ""));
  ok ? pass++ : fail++;
}

function mkGame(seed, humanIdx = [], perTeam = 4, teamCount = 4) {
  const ps = Array.from({ length: teamCount * perTeam }, (_, i) => Bots.makePlayer(100 + i, "BB" + i, ["coop", "indep", "contra"][i % 3]));
  for (const i of humanIdx) ps[i].isBot = false;
  const teams = Array.from({ length: teamCount }, (_, i) => new Team({ id: "bbT" + i, name: "BB Team " + i, members: ps.slice(i * perTeam, (i + 1) * perTeam) }));
  const clock = { now: 1000000 };
  const g = new Game({ teams, rng: Rng.seeded(seed), clock: () => clock.now, hooks: Bots.hooks });
  return { g, ps, teams, clock };
}

/* Jump to Level 5 and open the trial step. */
function openTrial(g) {
  g.jumpToLevel(5);
  if (g.step === "briefing") g.advance(); // briefing -> openFloor
  if (g.step === "openFloor") g.advance(); // openFloor -> trial (deals roles and starts the 150 s timer)
  return g.round.trial;
}

/* Advance the fake clock in 5 s steps, ticking the game each step (mutate the clock first:
   Game hooks read the game clock, not the tick argument). */
function runTicks(g, clock, seconds) {
  for (let s = 0; s < seconds; s += 5) { clock.now += 5000; g.tick(clock.now); }
}

/* Same as mkGame but with no hooks: bots never act, timers and the twist still run on Game's clock. */
function mkNoHooks(seed, perTeam = 4, teamCount = 4) {
  const ps = Array.from({ length: teamCount * perTeam }, (_, i) => Bots.makePlayer(300 + i, "NH" + i, ["coop", "indep", "contra"][i % 3]));
  const teams = Array.from({ length: teamCount }, (_, i) => new Team({ id: "nhT" + i, name: "NH Team " + i, members: ps.slice(i * perTeam, (i + 1) * perTeam) }));
  const clock = { now: 1000000 };
  const g = new Game({ teams, rng: Rng.seeded(seed), clock: () => clock.now });
  return { g, ps, teams, clock };
}

const clientOn = (t, team) => team.members.find(p => t.roleOf(p) === "client");
const buildersOn = (t, team) => team.members.filter(p => t.roleOf(p) === "builder");
const sectionIds = (t, team) => buildersOn(t, team).map(b => t.sectionOf(b).id).sort();

/* Which (section, setting) differs between two target maps, and how. */
function targetDiffs(before, after) {
  const diffs = [];
  for (const sec of Object.keys(after)) {
    for (const s of Object.keys(after[sec])) {
      if (before[sec][s] !== after[sec][s]) diffs.push({ sec, s, from: before[sec][s], to: after[sec][s] });
    }
  }
  return diffs;
}

console.log("-- 1. Roles, sections, seeded client pick, and target gaps");
{
  const { g, teams } = mkGame(31);
  const t = openTrial(g);
  expect("Level 5 trial is BlindBuildTrial", t instanceof BlindBuildTrial);
  expect("Every team has exactly one client", teams.every(tm => !!clientOn(t, tm) && buildersOn(t, tm).length === tm.members.length - 1));
  expect("The client owns no section", teams.every(tm => t.sectionOf(clientOn(t, tm)) === null));
  const ids = teams.map(tm => sectionIds(t, tm));
  expect("Team of 4: header and hero always, plus form or footer",
    ids.every(s => s.length === 3 && s.includes("header") && s.includes("hero") && (s.includes("form") || s.includes("footer"))), ids.map(s => s.join(",")).join(" | "));
  expect("Section ids are unique within a team", ids.every(s => new Set(s).size === s.length));

  const g3 = mkGame(33, [], 3), t3 = openTrial(g3.g);
  expect("Team of 3: one client, two builders with header and hero",
    g3.teams.every(tm => buildersOn(t3, tm).length === 2 && sectionIds(t3, tm).join(",") === "header,hero"));
  const g5 = mkGame(34, [], 5), t5 = openTrial(g5.g);
  expect("Team of 5: one client, four builders with all four sections",
    g5.teams.every(tm => buildersOn(t5, tm).length === 4 && sectionIds(t5, tm).join(",") === "footer,form,header,hero"));

  const clients = seed => { const x = mkGame(seed); const xt = openTrial(x.g); return x.teams.map(tm => clientOn(xt, tm).id).join(","); };
  expect("Same seed picks the same clients", clients(32) === clients(32));
  expect("Every builder owns exactly one section", teams.every(tm => buildersOn(t, tm).every(b => !!t.sectionOf(b))));

  let gapsOk = true, rangeOk = true, startOk = true;
  for (const tm of teams) {
    const targets = t.targetsFor(tm), values = t.valuesFor(tm);
    for (const sec of Object.keys(targets)) {
      for (const s of Object.keys(targets[sec])) {
        const tv = targets[sec][s];
        if (!Number.isInteger(tv) || tv < BLIND_BUILD.SLIDER_MIN || tv > BLIND_BUILD.SLIDER_MAX) rangeOk = false;
        if (Math.abs(tv - BLIND_BUILD.SLIDER_START) < BLIND_BUILD.MIN_TARGET_GAP) gapsOk = false;
        if (values[sec][s] !== BLIND_BUILD.SLIDER_START) startOk = false;
      }
    }
  }
  expect("Every target is a whole number from 0 to 250", rangeOk);
  expect("Every target starts at least MIN_TARGET_GAP (35) from the start value", gapsOk);
  expect("Every slider starts at 125", startOk);

  // Even draw across both allowed ranges (0 to 90 and 160 to 250 with the default constants)
  const lowEnd = BLIND_BUILD.SLIDER_START - BLIND_BUILD.MIN_TARGET_GAP;
  const highStart = BLIND_BUILD.SLIDER_START + BLIND_BUILD.MIN_TARGET_GAP;
  let lowSeen = 0, highSeen = 0, maxLow = -1, minHigh = BLIND_BUILD.SLIDER_MAX + 1, inRange = true;
  for (let seed = 100; seed < 180; seed++) {
    const x = mkGame(seed), xt = openTrial(x.g);
    for (const tm of x.teams) {
      const targets = xt.targetsFor(tm);
      for (const sec of Object.keys(targets)) {
        for (const s of Object.keys(targets[sec])) {
          const tv = targets[sec][s];
          if (tv >= BLIND_BUILD.SLIDER_MIN && tv <= lowEnd) { lowSeen++; if (tv > maxLow) maxLow = tv; }
          else if (tv >= highStart && tv <= BLIND_BUILD.SLIDER_MAX) { highSeen++; if (tv < minHigh) minHigh = tv; }
          else inRange = false;
        }
      }
    }
  }
  expect("Targets always land inside the two allowed ranges", inRange);
  expect("Both ranges appear across many seeds", lowSeen > 0 && highSeen > 0, lowSeen + " low, " + highSeen + " high");
  expect("Targets reach the inner edges (90 and 160) across many seeds",
    maxLow === lowEnd && minHigh === highStart, "max low " + maxLow + ", min high " + minHigh);

  // The pick reads the constants: a different gap value is respected (0 to 85 and 165 to 250)
  const savedGap = BLIND_BUILD.MIN_TARGET_GAP;
  try {
    BLIND_BUILD.MIN_TARGET_GAP = 40;
    const xg = mkGame(181), xgt = openTrial(xg.g);
    let gap40 = true; const sides = new Set();
    for (const tm of xg.teams) {
      const targets = xgt.targetsFor(tm);
      for (const sec of Object.keys(targets)) {
        for (const s of Object.keys(targets[sec])) {
          const tv = targets[sec][s];
          if (Math.abs(tv - BLIND_BUILD.SLIDER_START) < 40 || tv < BLIND_BUILD.SLIDER_MIN || tv > BLIND_BUILD.SLIDER_MAX) gap40 = false;
          sides.add(tv < BLIND_BUILD.SLIDER_START ? "low" : "high");
        }
      }
    }
    expect("A different MIN_TARGET_GAP is respected too", gap40);
    expect("Both sides appear with the different gap", sides.size === 2, [...sides].sort().join(","));
  } finally {
    BLIND_BUILD.MIN_TARGET_GAP = savedGap;
  }

  // Team size guard: more than one builder per section would overwrite a section
  const bigTeam = new Team({ id: "big", name: "Big", members: Array.from({ length: 6 }, (_, i) => Bots.makePlayer(400 + i, "BIG" + i, "coop")) });
  const direct = new BlindBuildTrial(Rng.seeded(61));
  let threw = null;
  try { direct.start([bigTeam], 0); } catch (e) { threw = e; }
  expect("A team of 6 throws a clear error", !!threw && /at most 5 members/.test(threw.message), threw ? threw.message : "no throw");
  expect("After the throw the trial still starts with a legal team",
    (() => { direct.start([mkGame(62).teams[0]], 0); return direct.started; })());
}

console.log("-- 2. Builders move only their own section; values clamp");
{
  const { g, teams } = mkGame(41, [0, 1, 2, 3]);
  const t = openTrial(g);
  const team = teams[0];
  const c = clientOn(t, team), b = buildersOn(t, team)[0];
  const sec = t.sectionOf(b).id;
  const otherSec = sectionIds(t, team).find(id => id !== sec);

  const r1 = g.blindBuildSetSlider(b, "color", 75);
  expect("Builder sets a slider on their own section", r1.ok && r1.value === 75 && t.valuesFor(team)[sec].color === 75);
  expect("Other sections are untouched", t.valuesFor(team)[otherSec].color === BLIND_BUILD.SLIDER_START);
  const r2 = g.blindBuildSetSlider(b, "align", 500);
  expect("Values clamp to 250", r2.ok && r2.value === BLIND_BUILD.SLIDER_MAX && t.valuesFor(team)[sec].align === BLIND_BUILD.SLIDER_MAX);
  const r3 = g.blindBuildSetSlider(b, "size", -20);
  expect("Values clamp to 0", r3.ok && r3.value === 0 && t.valuesFor(team)[sec].size === 0);
  const r4 = g.blindBuildSetSlider(b, "nope", 10);
  expect("Unknown setting is rejected", !r4.ok && /No such setting/.test(r4.reason), r4.reason);
  const r5 = g.blindBuildSetSlider(c, "color", 60);
  expect("The client cannot move sliders", !r5.ok && /client/.test(r5.reason), r5.reason);
  const r6 = g.blindBuildSendHint(b, sec, "color");
  expect("A builder cannot send hints", !r6.ok && /client/.test(r6.reason), r6.reason);
  const r7 = g.blindBuildSendHint(c, "nope", "color");
  expect("Unknown section is rejected", !r7.ok && /No such section/.test(r7.reason), r7.reason);
  const r8 = g.blindBuildSendHint(c, sec, "nope");
  expect("Unknown hint setting is rejected", !r8.ok && /No such setting/.test(r8.reason), r8.reason);
}

console.log("-- 3. Hint words across the distance tiers, feed, and the 2 s cooldown");
{
  const { g, teams, clock } = mkGame(42, [0, 1, 2, 3]);
  const t = openTrial(g);
  const team = teams[0];
  const c = clientOn(t, team), b = buildersOn(t, team)[0];
  const sec = t.sectionOf(b).id;
  const target = t.targetsFor(team)[sec].color;
  /* Aim `d` below the target when that stays in range, else above; the clamp decides the real
     distance, and the expected word comes from wordFor so any target draw works. */
  const clampV = v => Math.max(BLIND_BUILD.SLIDER_MIN, Math.min(BLIND_BUILD.SLIDER_MAX, v));

  const cases = [3, 4, 40, 41, 65, 66, 95, 96, 135, 136];
  const words = [], want = [];
  for (const d of cases) {
    const v = clampV(target - d >= BLIND_BUILD.SLIDER_MIN ? target - d : target + d);
    g.blindBuildSetSlider(b, "color", v);
    want.push(BlindBuildTrial.wordFor(Math.abs(v - target)));
    const r = g.blindBuildSendHint(c, sec, "color");
    words.push(r.ok ? r.word : "REJECTED:" + r.reason);
    if (r.ok && words.length === 1) {
      const feed = t.feedFor(team);
      expect("Hints post to the team feed with section and setting",
        feed.length === 1 && feed[0].sectionId === sec && feed[0].setting === "color" && feed[0].word === "correct" && typeof feed[0].at === "number",
        JSON.stringify(feed[0]));
    }
    clock.now += BLIND_BUILD.COOLDOWN_SECONDS * 1000; g.tick(clock.now);   // let the cooldown pass
  }
  expect("Hint words at distances " + cases.join(", "), words.join(",") === want.join(","), words.join(","));

  const r1 = g.blindBuildSendHint(c, sec, "color");
  expect("Hint lands when the cooldown has passed", r1.ok, r1.reason || r1.word);
  const r2 = g.blindBuildSendHint(c, sec, "color");
  expect("A second hint inside 2 s is rejected", !r2.ok && /cooldown/.test(r2.reason), r2.reason);
  clock.now += 1000; g.tick(clock.now);
  const r3 = g.blindBuildSendHint(c, sec, "color");
  expect("Still rejected at 1 s", !r3.ok && /cooldown/.test(r3.reason), r3.reason);
  clock.now += 1000; g.tick(clock.now);
  const r4 = g.blindBuildSendHint(c, sec, "color");
  expect("Allowed again at exactly 2 s", r4.ok, r4.reason || r4.word);
}

console.log("-- 3b. The optional trend tracks the distance since that slider's last hint");
{
  const { g, teams, clock } = mkGame(46, [0, 1, 2, 3]);
  const t = openTrial(g);
  const team = teams[0];
  const c = clientOn(t, team), b = buildersOn(t, team)[0];
  const sec = t.sectionOf(b).id;
  const target = t.targetsFor(team)[sec].color;
  const cd = () => { clock.now += BLIND_BUILD.COOLDOWN_SECONDS * 1000; g.tick(clock.now); };
  const toDistance = d => g.blindBuildSetSlider(b, "color", target - d >= BLIND_BUILD.SLIDER_MIN ? target - d : target + d);

  toDistance(60);
  const tr1 = g.blindBuildSendHint(c, sec, "color", true);
  expect("First hint on a slider has no trend to compare with", tr1.ok && tr1.trend === null, JSON.stringify(tr1));
  cd();
  toDistance(40);
  const tr2 = g.blindBuildSendHint(c, sec, "color", true);
  expect("Trend says closer after a move toward the target", tr2.ok && tr2.trend === "closer", JSON.stringify(tr2));
  expect("The trend never changes the distance word", tr2.word === BlindBuildTrial.wordFor(40), tr2.word);
  cd();
  toDistance(70);
  const tr3 = g.blindBuildSendHint(c, sec, "color", true);
  expect("Trend says further after a move away from the target", tr3.ok && tr3.trend === "further", JSON.stringify(tr3));
  cd();
  const tr4 = g.blindBuildSendHint(c, sec, "color", true);
  expect("Trend says steady when nothing moved", tr4.ok && tr4.trend === "steady", JSON.stringify(tr4));
  cd();
  const tr5 = g.blindBuildSendHint(c, sec, "color");
  expect("No flag, no trend, even after earlier trend hints", tr5.ok && tr5.trend === null, JSON.stringify(tr5));
  const feed = t.feedFor(team);
  expect("The feed carries the trend with each hint",
    feed.length === 5 && feed[1].trend === "closer" && feed[2].trend === "further" && feed[3].trend === "steady" && feed[4].trend === null,
    JSON.stringify(feed.map(f => f.trend)));
  cd();
  const tr6 = g.blindBuildSendHint(c, sec, "align", true);
  expect("The trend is tracked per slider (a new setting starts fresh)", tr6.ok && tr6.trend === null, JSON.stringify(tr6));
}

console.log("-- 4. The twist fires once at 90 s, survives a long tick gap, and stays private");
{
  const { g, teams, clock } = mkGame(43, [0, 1, 2, 3]);
  const t = openTrial(g);
  const before = teams.map(tm => t.targetsFor(tm));

  clock.now += 89000; g.tick(clock.now);
  expect("At 89 s the twist has not fired", teams.every(tm => t.twistFlag(tm) === false));
  expect("Targets are unchanged before 90 s", teams.every((tm, i) => targetDiffs(before[i], t.targetsFor(tm)).length === 0));

  clock.now += 2000; g.tick(clock.now);   // 91 s
  expect("At 90 s the twist fires for every team", teams.every(tm => t.twistFlag(tm) === true));
  const moves = teams.map((tm, i) => targetDiffs(before[i], t.targetsFor(tm)));
  expect("The twist moves exactly one target per team", moves.every(m => m.length === 1), moves.map(m => m.length).join(","));
  expect("The move is at least 60 and stays inside 0 to 250",
    moves.every(m => m.length === 1 && Math.abs(m[0].to - m[0].from) >= BLIND_BUILD.TWIST_MIN_MOVE && m[0].to >= BLIND_BUILD.SLIDER_MIN && m[0].to <= BLIND_BUILD.SLIDER_MAX),
    moves.map(m => m.length ? m[0].from + ">" + m[0].to : "-").join(","));

  const after = teams.map(tm => t.targetsFor(tm));
  const feedLen = t.feedFor(teams[0]).length;
  clock.now += 20000; g.tick(clock.now);
  expect("The twist fires exactly once (no second move on later ticks)", teams.every((tm, i) => targetDiffs(after[i], t.targetsFor(tm)).length === 0));
  expect("The twist posts nothing to the team feed", t.feedFor(teams[0]).length === feedLen);

  // Long tick gap: sleep past the whole trial in one tick; the close path must still fire the twist once
  const g2 = mkGame(44, []);
  const t2 = openTrial(g2.g);
  const before2 = g2.teams.map(tm => t2.targetsFor(tm));
  g2.clock.now += 200000; g2.g.tick(g2.clock.now);
  expect("After one 200 s tick the twist still fired exactly once per team",
    g2.teams.every((tm, i) => t2.twistFlag(tm) === true && targetDiffs(before2[i], t2.targetsFor(tm)).length === 1));
  expect("The long tick also closed the trial", g2.g.didRun("runTrial") && !!t2.ranking);

  // No bot hooks: the twist is a rule, so Game fires it on its own clock
  const nh = mkNoHooks(55);
  const tnh = openTrial(nh.g);
  const beforeNh = nh.teams.map(tm => tnh.targetsFor(tm));
  nh.clock.now += 89000; nh.g.tick(nh.clock.now);
  expect("No hooks: at 89 s the twist has not fired", nh.teams.every(tm => tnh.twistFlag(tm) === false));
  nh.clock.now += 2000; nh.g.tick(nh.clock.now);   // 91 s
  const movesNh = nh.teams.map((tm, i) => targetDiffs(beforeNh[i], tnh.targetsFor(tm)));
  expect("No hooks: the twist still fires once at 90 s for every team",
    nh.teams.every(tm => tnh.twistFlag(tm) === true) && movesNh.every(m => m.length === 1), movesNh.map(m => m.length).join(","));
  expect("No hooks: the move is at least 60 and stays inside 0 to 250",
    movesNh.every(m => Math.abs(m[0].to - m[0].from) >= BLIND_BUILD.TWIST_MIN_MOVE && m[0].to >= BLIND_BUILD.SLIDER_MIN && m[0].to <= BLIND_BUILD.SLIDER_MAX),
    movesNh.map(m => m[0].from + ">" + m[0].to).join(","));

  const nh2 = mkNoHooks(56);
  const tnh2 = openTrial(nh2.g);
  const beforeNh2 = nh2.teams.map(tm => tnh2.targetsFor(tm));
  nh2.clock.now += 200000; nh2.g.tick(nh2.clock.now);
  expect("No hooks: after one 200 s tick the twist fired exactly once per team",
    nh2.teams.every((tm, i) => tnh2.twistFlag(tm) === true && targetDiffs(beforeNh2[i], tnh2.targetsFor(tm)).length === 1));
  expect("No hooks: the long tick also closed the trial", nh2.g.didRun("runTrial") && !!tnh2.ranking);

  // With hooks, a game that slept ends exactly like a game ticked through (catch-up order kept)
  const fa = mkGame(57, []), ta = openTrial(fa.g);
  runTicks(fa.g, fa.clock, 160);
  const fb = mkGame(57, []), tb = openTrial(fb.g);
  fb.clock.now += 200000; fb.g.tick(fb.clock.now);
  const full = (t, tms) => tms.map(tm => JSON.stringify({ v: t.valuesFor(tm), g: t.targetsFor(tm) })).join("|");
  const rankOf = t => t.ranking.map(r => r.team.id + ":" + r.place + ":" + r.won + ":" + r.score.toFixed(4)).join("|");
  expect("Hooks: a slept game matches a ticked game exactly (values and targets)", full(ta, fa.teams) === full(tb, fb.teams));
  expect("Hooks: a slept game matches a ticked game exactly (ranking)", rankOf(ta) === rankOf(tb));
}

console.log("-- 4b. The tick time drives the clock; nothing happens after the deadline");
{
  /* Record the time of every bot action (Bots.blindBuild calls t.botAct(player, at)). */
  const spy = t => { const ats = []; const real = t.botAct.bind(t); t.botAct = (p, at) => { ats.push(at); return real(p, at); }; return ats; };
  const full = (t, tms) => tms.map(tm => JSON.stringify({ v: t.valuesFor(tm), g: t.targetsFor(tm), f: t.feedFor(tm) })).join("|");
  const rankOf = t => t.ranking.map(r => r.team.id + ":" + r.place + ":" + r.won + ":" + r.score.toFixed(4)).join("|");

  // The game clock stays put; only the tick time moves.
  const a = mkGame(58, []), ta = openTrial(a.g), start = a.clock.now;
  const beforeA = a.teams.map(tm => ta.targetsFor(tm));
  a.g.tick(start + 89000);
  expect("tick(start + 89 s) with the clock not moved: no twist yet", a.teams.every(tm => ta.twistFlag(tm) === false));
  a.g.tick(start + 95000);
  const movesA = a.teams.map((tm, i) => targetDiffs(beforeA[i], ta.targetsFor(tm)));
  expect("tick(start + 95 s) fires the twist once per team", a.teams.every(tm => ta.twistFlag(tm) === true) && movesA.every(m => m.length === 1), movesA.map(m => m.length).join(","));
  const afterA = a.teams.map(tm => ta.targetsFor(tm));
  a.g.tick(start + 120000);
  expect("A later tick does not fire it again", a.teams.every((tm, i) => targetDiffs(afterA[i], ta.targetsFor(tm)).length === 0));

  // Three games, same seed: ticked by tick time, slept in one tick, and closed late by hand.
  const ticked = mkGame(59, []), tt = openTrial(ticked.g), atsT = spy(tt), end = ticked.g.timer.deadline;
  for (let s = 5; s <= 160; s += 5) ticked.g.tick(ticked.clock.now + s * 1000);
  const slept = mkGame(59, []), ts = openTrial(slept.g), atsS = spy(ts);
  slept.clock.now += 200000; slept.g.tick(slept.clock.now);
  const late = mkGame(59, []), tl = openTrial(late.g), atsL = spy(tl);
  late.clock.now += 200000; late.g.closeTimer(late.clock.now);
  expect("The trial deadline (endsAt) is the timer deadline, start + 150 s", end === tt.endsAt && end === ticked.clock.now + BLIND_BUILD.TRIAL_SECONDS * 1000, end);
  expect("Ticked by tick time: no bot action after the deadline", atsT.length > 0 && atsT.every(x => x <= end), atsT.length + " actions, last at +" + (Math.max(...atsT) - (end - 150000)) / 1000 + " s");
  expect("Slept past the deadline: no bot action after the deadline", atsS.length > 0 && atsS.every(x => x <= end), atsS.length + " actions, last at +" + (Math.max(...atsS) - (end - 150000)) / 1000 + " s");
  expect("Closed by hand after the deadline: no bot action after the deadline", atsL.length > 0 && atsL.every(x => x <= end), atsL.length + " actions, last at +" + (Math.max(...atsL) - (end - 150000)) / 1000 + " s");
  expect("No hint in any feed after the deadline", [[ts, slept], [tt, ticked], [tl, late]].every(([t, x]) => x.teams.every(tm => t.feedFor(tm).every(f => f.at <= end))));
  expect("Ticked and slept games end with identical values, targets and feed", full(tt, ticked.teams) === full(ts, slept.teams));
  expect("Ticked and slept games end with an identical ranking", rankOf(tt) === rankOf(ts));
  expect("A late hand close ends the same as the slept game", full(tl, late.teams) === full(ts, slept.teams) && rankOf(tl) === rankOf(ts));
}

console.log("-- 5. Scoring curve and live team score");
{
  const s = BlindBuildTrial.scoreSlider;
  expect("Scoring constants are 3 and 50", BLIND_BUILD.SCORE_FULL_WITHIN === 3 && BLIND_BUILD.SCORE_ZERO_AT === 50);
  expect("Distance 0 scores 100", s(50, 50) === 100);
  expect("Distance 3 scores 100", s(47, 50) === 100);
  expect("Distance 4 scores 98", s(46, 50) === 98, s(46, 50));
  expect("Distance 25 scores 53", s(25, 50) === 53, s(25, 50));
  expect("Distance 50 scores 0", s(100, 50) === 0);
  expect("Distance 200 scores 0", s(250, 50) === 0);
  expect("wordFor boundaries (5 is correct, 6 is very close)", BlindBuildTrial.wordFor(0) === "correct" && BlindBuildTrial.wordFor(5) === "correct" && BlindBuildTrial.wordFor(6) === "very close" &&
    BlindBuildTrial.wordFor(25) === "very close" && BlindBuildTrial.wordFor(26) === "very close" &&
    BlindBuildTrial.wordFor(50) === "very close" && BlindBuildTrial.wordFor(51) === "close" &&
    BlindBuildTrial.wordFor(81) === "close" && BlindBuildTrial.wordFor(82) === "off" &&
    BlindBuildTrial.wordFor(119) === "off" && BlindBuildTrial.wordFor(120) === "far" &&
    BlindBuildTrial.wordFor(169) === "far" && BlindBuildTrial.wordFor(170) === "way off");

  const { g, teams } = mkGame(45, [0, 1, 2, 3]);
  const t = openTrial(g);
  const targets = t.targetsFor(teams[0]);
  let sum = 0, n = 0;
  for (const sec of Object.keys(targets)) for (const st of Object.keys(targets[sec])) { sum += s(BLIND_BUILD.SLIDER_START, targets[sec][st]); n += 1; }
  expect("Team score is the average slider score as a percent", Math.abs(t.teamScore(teams[0]) - sum / n) < 1e-9, t.teamScore(teams[0]).toFixed(2));

  /* Page-level checks with symmetric teams (zero Composure influence difference):
     all settings within 3 scores 100; one setting 25 units off scores below 100. */
  const mkSymPage = seed => {
    const types = ["coop", "indep", "contra", "coop"];
    const ps = Array.from({ length: 16 }, (_, i) => Bots.makePlayer(600 + i, "SP" + i, types[i % 4]));
    for (let i = 0; i < 4; i++) ps[i].isBot = false;
    const tms = Array.from({ length: 4 }, (_, i) => new Team({ id: "spT" + i, name: "SP Team " + i, members: ps.slice(i * 4, (i + 1) * 4) }));
    const clk = { now: 1000000 };
    const gm = new Game({ teams: tms, rng: Rng.seeded(seed), clock: () => clk.now, hooks: Bots.hooks });
    const tr = openTrial(gm);
    return { gm, tms, tr };
  };
  const shiftFrom = (tv, d) => (tv - d >= BLIND_BUILD.SLIDER_MIN ? tv - d : tv + d);

  const p100 = mkSymPage(64);
  const tg100 = p100.tr.targetsFor(p100.tms[0]);
  for (const b of buildersOn(p100.tr, p100.tms[0])) {
    const sec = p100.tr.sectionOf(b).id;
    for (const st of BLIND_BUILD.SETTINGS) p100.gm.blindBuildSetSlider(b, st, shiftFrom(tg100[sec][st], 3));
  }
  const raw100 = p100.tr.teamScore(p100.tms[0]);
  p100.gm.closeBlindBuild();
  const shown100 = p100.gm.blindBuildView(clientOn(p100.tr, p100.tms[0])).mine.shownScore;
  expect("Page with all settings within 3 scores 100", raw100 === 100 && shown100 === 100, "teamScore=" + raw100 + " shown=" + shown100);

  const p25 = mkSymPage(65);
  const tg25 = p25.tr.targetsFor(p25.tms[0]);
  const b25 = buildersOn(p25.tr, p25.tms[0]);
  b25.forEach((b, idx) => {
    const sec = p25.tr.sectionOf(b).id;
    for (const st of BLIND_BUILD.SETTINGS) {
      const d = idx === 0 && st === "color" ? 25 : 0;
      p25.gm.blindBuildSetSlider(b, st, shiftFrom(tg25[sec][st], d));
    }
  });
  const raw25 = p25.tr.teamScore(p25.tms[0]);
  p25.gm.closeBlindBuild();
  const shown25 = p25.gm.blindBuildView(clientOn(p25.tr, p25.tms[0])).mine.shownScore;
  expect("Page with one setting 25 units off scores below 100", raw25 < 100 && shown25 < 100, "teamScore=" + raw25.toFixed(2) + " shown=" + shown25);
}

console.log("-- 6. Idle and Stuck players cannot act");
{
  const { g, teams } = mkGame(46, [0, 1, 2, 3]);
  const t = openTrial(g);
  const team = teams[0];
  const c = clientOn(t, team), b = buildersOn(t, team)[0];
  const sec = t.sectionOf(b).id;

  c.idle = true;
  const r1 = g.blindBuildSendHint(c, sec, "color");
  expect("Idle client cannot hint", !r1.ok && /Idle/.test(r1.reason), r1.reason);
  expect("An idle client posts nothing", t.feedFor(team).length === 0);
  c.idle = false;
  b.idle = true;
  const r2 = g.blindBuildSetSlider(b, "color", 75);
  expect("Idle builder cannot move a slider", !r2.ok && /Idle/.test(r2.reason), r2.reason);
  expect("An idle builder changes nothing", t.valuesFor(team)[sec].color === BLIND_BUILD.SLIDER_START);
  b.idle = false;

  c.glitches = 2;   // Stuck
  const r3 = g.blindBuildSendHint(c, sec, "color");
  expect("Stuck client cannot hint", !r3.ok && /Stuck/.test(r3.reason), r3.reason);
  c.glitches = 0;
  b.glitches = 2;
  const r4 = g.blindBuildSetSlider(b, "color", 75);
  expect("Stuck builder cannot move a slider", !r4.ok && /Stuck/.test(r4.reason), r4.reason);
  b.glitches = 0;
}

console.log("-- 7. Bots play through hooks only, on seeded pacing");
{
  const { g, ps, teams, clock } = mkGame(47, [0]);
  const t = openTrial(g);

  expect("Bot clients hint as soon as the trial opens", teams.slice(1).every(tm => t.feedFor(tm).length >= 1),
    teams.map(tm => t.feedFor(tm).length).join(","));
  const firstHints = (tr, tms) => tms.map(tm => { const f = tr.feedFor(tm)[0]; return f ? f.sectionId + "|" + f.setting + "|" + f.word : "none"; }).join(",");
  let firstOk = true;
  for (const tm of teams.slice(1)) {
    const targets = t.targetsFor(tm);
    const f = t.feedFor(tm)[0];
    if (!f || !targets[f.sectionId] || !(f.setting in targets[f.sectionId]) ||
      f.word !== BlindBuildTrial.wordFor(Math.abs(BLIND_BUILD.SLIDER_START - targets[f.sectionId][f.setting]))) firstOk = false;
  }
  expect("The first hint names one of the team's sliders with its true distance word", firstOk);
  const again = mkGame(47, [0]), tAgain = openTrial(again.g);
  expect("Same seed gives the same first hints", firstHints(tAgain, again.teams.slice(1)) === firstHints(t, teams.slice(1)), firstHints(t, teams.slice(1)));

  const rngBefore = g.rng.getState();
  runTicks(g, clock, 30);
  const rngAfter = g.rng.getState();
  expect("Bot play costs zero Rng draws", JSON.stringify(rngBefore) === JSON.stringify(rngAfter));
  const moved = teams.slice(1).some(tm => Object.values(t.valuesFor(tm)).some(vs => Object.values(vs).some(v => v !== BLIND_BUILD.SLIDER_START)));
  expect("Bot builders move after a hint", moved);

  const human = ps[0];
  if (t.roleOf(human) === "client") {
    expect("Human client is never auto-played (no hints)", t.feedFor(teams[0]).length === 0);
  } else {
    const sec = t.sectionOf(human).id;
    expect("Human builder is never auto-played (sliders stay 100)", Object.values(t.valuesFor(teams[0])[sec]).every(v => v === BLIND_BUILD.SLIDER_START));
  }

  runTicks(g, clock, 130);   // past the 150 s deadline
  expect("The trial closes on the timer with bots playing", g.didRun("runTrial") && !!t.ranking);
  const scores = teams.slice(1).map(tm => t.teamScore(tm));
  expect("All-bot teams land above 50", scores.every(x => x > 50), scores.map(x => x.toFixed(1)).join(","));

  // No hooks: bots never act, but the twist is a rule and Game fires it on its own clock
  const nh7 = mkNoHooks(48);
  const t2 = openTrial(nh7.g);
  nh7.clock.now += 60000; nh7.g.tick(nh7.clock.now);
  expect("Without hooks: no hints and no moves at 60 s (bots never act)",
    nh7.teams.every(tm => t2.feedFor(tm).length === 0 &&
      Object.values(t2.valuesFor(tm)).every(vs => Object.values(vs).every(v => v === BLIND_BUILD.SLIDER_START))));
  expect("Without hooks: the twist has not fired yet at 60 s", nh7.teams.every(tm => t2.twistFlag(tm) === false));
  nh7.clock.now += 100000; nh7.g.tick(nh7.clock.now);
  expect("Without hooks: the twist fired anyway (rule, not bots)", nh7.teams.every(tm => t2.twistFlag(tm) === true));
  expect("Without hooks, the timer still closes and ranks the trial", nh7.g.didRun("runTrial") && !!t2.ranking);
}

console.log("-- 7b. The bot client takes turns across the sliders");
{
  const keyOf = f => f.sectionId + "|" + f.setting;
  /* Before every bot client hint, note which sliders are not yet correct (within 5) and the feed
     so far; after it, check the slider the client picked against the turn rules. */
  const watchTurns = t => {
    const rec = { hints: 0, withCorrect: 0, repeat: [], wait: [], correct: [] };
    const real = t.botAct.bind(t);
    t.botAct = (p, at) => {
      if (t.roleOf(p) !== "client") return real(p, at);
      const tm = t.teamOf(p);
      const values = t.valuesFor(tm), targets = t.targetsFor(tm);
      const all = [], open = new Set();
      for (const sec of Object.keys(targets)) {
        for (const s of Object.keys(targets[sec])) {
          const k = sec + "|" + s;
          all.push(k);
          if (BlindBuildTrial.wordFor(Math.abs(values[sec][s] - targets[sec][s])) !== "correct") open.add(k);
        }
      }
      const pool = open.size ? [...open] : all;
      const feed = t.feedFor(tm);
      const last = new Map();
      feed.forEach((f, i) => last.set(keyOf(f), i));
      const lastOf = k => (last.has(k) ? last.get(k) : -1);
      const r = real(p, at);
      if (!r.ok) return r;
      rec.hints++;
      if (open.size < all.length) rec.withCorrect++;
      const k = r.sectionId + "|" + r.setting;
      const prev = feed.length ? keyOf(feed[feed.length - 1]) : null;
      if (k === prev && pool.some(x => x !== k)) rec.repeat.push(tm.id + " " + k + " @" + feed.length);
      if (pool.some(x => x !== k && lastOf(x) < lastOf(k))) rec.wait.push(tm.id + " " + k + " @" + feed.length);
      if (open.size && !open.has(k)) rec.correct.push(tm.id + " " + k + " @" + feed.length);
      return r;
    };
    return rec;
  };

  // Full trials with hooks: 3 team sizes, several seeds, through the twist to the close.
  const recs = [];
  for (const [seed, per] of [[81, 3], [82, 4], [83, 5], [84, 4], [85, 5]]) {
    const x = mkGame(seed, [], per), tx = openTrial(x.g);
    const rec = watchTurns(tx);
    runTicks(x.g, x.clock, 160);
    recs.push(rec);
  }
  const sum = f => recs.reduce((a, r) => a + f(r), 0);
  expect("Full trials: bot clients sent hints", sum(r => r.hints) > 100, sum(r => r.hints) + " hints");
  expect("Never the same slider twice in a row while another slider is not yet correct", sum(r => r.repeat.length) === 0, recs.flatMap(r => r.repeat).slice(0, 3).join("; "));
  expect("Every eligible slider gets a hint before any slider gets a second", sum(r => r.wait.length) === 0, recs.flatMap(r => r.wait).slice(0, 3).join("; "));
  expect("Correct sliders are skipped while any slider is not yet correct", sum(r => r.correct.length) === 0, recs.flatMap(r => r.correct).slice(0, 3).join("; "));
  expect("Some hints were picked while a slider was already correct (the skip rule was exercised)", sum(r => r.withCorrect) > 0, sum(r => r.withCorrect) + " hints");

  // Forced cases: no hooks, so only the bot client acts (called directly), sliders set by hand.
  const nh = mkNoHooks(86), tn = openTrial(nh.g), tm = nh.teams[0];
  const c = clientOn(tn, tm), bs = buildersOn(tn, tm);
  const rngBefore = JSON.stringify(nh.g.rng.getState());
  let at = nh.clock.now;
  const hint = () => { const r = tn.botAct(c, at); at += BLIND_BUILD.COOLDOWN_SECONDS * 1000; return r.ok ? r.sectionId + "|" + r.setting : "fail: " + r.reason; };
  const keys = bs.flatMap(b => BLIND_BUILD.SETTINGS.map(s => tn.sectionOf(b).id + "|" + s));
  /* Every slider correct except the keys in `keep` (those go back to the start value). */
  const setAllBut = keep => {
    const targets = tn.targetsFor(tm);
    for (const b of bs) {
      const sec = tn.sectionOf(b).id;
      for (const s of BLIND_BUILD.SETTINGS) tn.setSlider(b, s, keep.includes(sec + "|" + s) ? BLIND_BUILD.SLIDER_START : targets[sec][s]);
    }
  };
  const noRepeat = list => list.every((k, i) => i === 0 || k !== list[i - 1]);
  const round1 = Array.from({ length: keys.length }, hint);
  expect("Nothing correct: the first " + keys.length + " hints cover every slider once", new Set(round1).size === keys.length && round1.every(k => keys.includes(k)), round1.join(","));
  const round2 = Array.from({ length: keys.length }, hint);
  expect("The next " + keys.length + " hints cover every slider once again, in the same turn order", round2.join(",") === round1.join(","), round2.join(","));
  const two = [round1[3], round1[6]];
  setAllBut(two);
  const r2 = Array.from({ length: 6 }, hint);
  expect("Two sliders not yet correct: hints alternate between those two only", r2.every(k => two.includes(k)) && noRepeat(r2), r2.join(","));
  setAllBut([round1[5]]);
  const r1 = Array.from({ length: 3 }, hint);
  expect("Only one slider not yet correct: it may be hinted again and again", r1.every(k => k === round1[5]), r1.join(","));
  setAllBut([]);
  const rAll = Array.from({ length: keys.length }, hint);
  expect("Every slider correct: the client turns through all of them, never twice in a row", new Set(rAll).size === keys.length && noRepeat([r1[r1.length - 1], ...rAll]), rAll.join(","));
  expect("Turn-taking hints cost zero Rng draws", JSON.stringify(nh.g.rng.getState()) === rngBefore);

  const z = mkGame(87, []), tz = openTrial(z.g);
  const zBefore = JSON.stringify(z.g.rng.getState());
  runTicks(z.g, z.clock, 85);   // every bot hint and move up to just before the 90 s twist
  expect("85 s of bot play with turn-taking costs zero Rng draws", JSON.stringify(z.g.rng.getState()) === zBefore && z.teams.every(t2 => tz.feedFor(t2).length > 20));

  // Save and load mid-trial: the reloaded game takes the same turns as the one that kept going.
  const A = mkGame(88, []), tA = openTrial(A.g);
  runTicks(A.g, A.clock, 40);
  const saved = JSON.parse(JSON.stringify(A.g.toJSON()));
  const clockB = { now: A.clock.now };
  const B = Game.fromJSON(saved, { hooks: Bots.hooks, tick: false, clock: () => clockB.now });
  const tB = B.round.trial;
  const nextOf = (tr, tms) => tms.map(t2 => JSON.stringify(tr.nextBotHint(t2))).join(",");
  expect("After a load, the next slider in turn is the same", nextOf(tB, B.teams) === nextOf(tA, A.teams), nextOf(tA, A.teams));
  const recB = watchTurns(tB);
  runTicks(A.g, A.clock, 120);
  runTicks(B, clockB, 120);
  const feeds = (tr, tms) => tms.map(t2 => JSON.stringify(tr.feedFor(t2))).join("|");
  expect("Saved at 40 s: the reloaded game sends exactly the same hints as the one that kept going", feeds(tB, B.teams) === feeds(tA, A.teams));
  expect("After the load: no repeats and no skipped turns", recB.hints > 0 && recB.repeat.length === 0 && recB.wait.length === 0 && recB.correct.length === 0,
    recB.hints + " hints; " + [...recB.repeat, ...recB.wait, ...recB.correct].slice(0, 2).join("; "));
  expect("The save holds no new turn-order field (the feed and seed are enough)", !JSON.stringify(saved).includes("turn"));

  // twistAt in the builder view: null before the change of mind, the change time after.
  const v = mkGame(89, [0, 1, 2, 3]), tv = openTrial(v.g), start = v.clock.now;
  const b = buildersOn(tv, v.teams[0])[0];
  const bv0 = v.g.blindBuildView(b);
  expect("Builder view: twistAt is null before the change of mind", "twistAt" in bv0 && bv0.twistAt === null);
  v.clock.now += 95000; v.g.tick(v.clock.now);
  const bv1 = v.g.blindBuildView(b), bjson1 = JSON.stringify(bv1);
  expect("Builder view: twistAt is the change time (start + 90 s) after it fires",
    bv1.twist === true && bv1.twistAt === start + BLIND_BUILD.TWIST_AFTER_SECONDS * 1000 && bv1.twistAt === tv.twistDeadline, bv1.twistAt - start);
  expect("Builder view after the change: still no targets and nothing about what moved",
    !bjson1.includes("targets") && !bjson1.includes("twistPick") && !/moved|pick/i.test(bjson1) &&
    Object.keys(bv1).sort().join(",") === Object.keys(bv0).sort().join(","), Object.keys(bv1).join(","));
}

console.log("-- 8. Save and load mid-trial");
{
  const { g, teams, clock } = mkGame(49, []);
  const t = openTrial(g);

  const snap = () => teams.map(tm => JSON.stringify({
    values: t.valuesFor(tm), feed: t.feedFor(tm), twist: t.twistFlag(tm), score: t.teamScore(tm),
  }));

  runTicks(g, clock, 30);
  const snapA = snap(), savedA = JSON.parse(JSON.stringify(g.toJSON()));
  runTicks(g, clock, 65);   // 95 s: past the twist
  const snapB = snap(), savedB = JSON.parse(JSON.stringify(g.toJSON()));
  runTicks(g, clock, 65);   // 160 s: closed
  const rank1 = t.ranking.map(r => r.team.id + ":" + r.place + ":" + r.won + ":" + r.score.toFixed(4)).join("|");

  const finish = saved => {
    const g2 = Game.fromJSON(saved, { hooks: Bots.hooks, tick: false });
    const t2 = g2.round.trial;
    const mid = g2.teams.map(tm => JSON.stringify({
      values: t2.valuesFor(tm), feed: t2.feedFor(tm), twist: t2.twistFlag(tm), score: t2.teamScore(tm),
    }));
    g2.tick(g2.now() + 1000);   // restored on a live clock: the trial closes at its deadline
    return { t2, mid, rank: t2.ranking.map(r => r.team.id + ":" + r.place + ":" + r.won + ":" + r.score.toFixed(4)).join("|") };
  };

  const a = finish(savedA);
  expect("Saved at 30 s: reloaded mid-trial state matches", a.mid.join("|") === snapA.join("|"));
  expect("Saved at 30 s: same finish after load (identical ranking)", a.rank === rank1);
  expect("Reloaded trial keeps the saved seed", a.t2.seed === t.seed);
  const b = finish(savedB);
  expect("Saved at 95 s (after the twist): reloaded state matches", b.mid.join("|") === snapB.join("|"));
  expect("Saved at 95 s: same finish after load (identical ranking)", b.rank === rank1);

  /* A save made before the Alignment change stores the setting as "font" (values, targets, feed,
     trend keys, bot moves, twist pick). Fake one from savedB and load it. */
  const oldText = JSON.stringify(savedB).replace(/"align"/g, '"font"').replace(/\|align"/g, '|font"');
  expect("The fake old save names font and never align", oldText.includes('"font"') && !oldText.includes("align"));
  const o = finish(JSON.parse(oldText));
  expect("Old save with font loads: font becomes align, state matches", o.mid.join("|") === snapB.join("|"));
  expect("Old save with font: same finish after load (identical ranking)", o.rank === rank1);
  expect("Old save with font: a reload saves align only", !JSON.stringify(o.t2.toJSON()).includes("font"));
}

console.log("-- 9. The trial closes only when the 150 s timer runs out");
{
  const { g, teams, clock } = mkGame(50, [0]);
  const t = openTrial(g);
  const left = g.secondsLeft();
  expect("Timer is blindBuild with 150 s", g.timerName() === "blindBuild" && left <= 150 && left >= 149, left);
  g.tick(clock.now + 60000);
  expect("Mid-trial tick does not close the trial", !g.didRun("runTrial") && g.step === "trial");
  g.tick(clock.now + 149000);
  expect("1 s before the deadline: still open", !g.didRun("runTrial"));
  const closed = g.tick(clock.now + 150000);
  expect("At the 150 s deadline the trial closes and ranks", g.didRun("runTrial") && !!t.ranking);
  expect("tick() reports the blindBuild close", closed.includes("blindBuild"), closed.join(","));
  expect("Top 2 of 4 teams win", t.ranking.filter(r => r.won).length === 2 && teams.filter(x => x.won).length === 2);
}

console.log("-- 10. blindBuildView privacy and shape");
{
  const { g, teams, clock } = mkGame(51, [0, 1, 2, 3]);
  const t = openTrial(g);
  const c = clientOn(t, teams[0]), b = buildersOn(t, teams[0])[0];

  const cv = g.blindBuildView(c);
  expect("Client view has targets, values, feed, cooldown, meter, twist",
    cv && cv.targets && cv.values && Array.isArray(cv.feed) && typeof cv.cooldownLeft === "number" && typeof cv.meter === "number" && typeof cv.twist === "boolean");
  expect("The meter is rounded to steps of 10", cv.meter % 10 === 0 && cv.meter >= 0 && cv.meter <= 100, cv.meter);
  expect("Client view never exposes bot flags", !JSON.stringify(cv).includes("isBot"));
  expect("Client view has no hint math (words only in the feed)", !JSON.stringify(cv).includes('"distance"') && cv.feed.every(f => ["at", "sectionId", "setting", "word"].every(k => k in f) && Object.keys(f).length === 4));

  const bv = g.blindBuildView(b);
  const bjson = JSON.stringify(bv);
  expect("Builder view has own section and setting ids, values, feed, twist",
    bv && bv.section && typeof bv.section.id === "string" && bv.section.settings.join(",") === "color,align,size" && bv.values && Array.isArray(bv.feed) && typeof bv.twist === "boolean");
  expect("Builder view never contains targets", !bjson.includes("targets"));
  expect("Builder view never contains the meter or exact scores", !bjson.includes("meter") && !bjson.includes('"score"') && !bjson.includes('"base"') && !bjson.includes('"influence"'));
  expect("Builder view never exposes the cooldown or bot flags", !bjson.includes("cooldownLeft") && !bjson.includes("isBot"));
  expect("Builder twist flag is a plain boolean", typeof bv.twist === "boolean");
  expect("Client twist flag is a plain boolean", typeof cv.twist === "boolean");
  expect("Ranking is hidden before the trial closes", cv.ranking === null && bv.ranking === null);
  const outsider = g.blindBuildView(Bots.makePlayer(999, "Outsider", "coop"));
  expect("View is null for players not in the game", outsider === null);

  runTicks(g, clock, 160);
  const cv2 = g.blindBuildView(c);
  expect("After close: ranking with rounded shownScore only (0 to 100)",
    cv2.done && cv2.ranking.every(r => Number.isInteger(r.shownScore) && r.shownScore >= 0 && r.shownScore <= 100) && !JSON.stringify(cv2.ranking).includes('"score"'));
  const bv2 = g.blindBuildView(b);
  expect("After close: builder view shows the design (targets)",
    JSON.stringify(bv2.targets) === JSON.stringify(t.targetsFor(teams[0])));
  bv2.targets.header.color = -1;
  expect("After close: view targets are a copy (mutating them changes nothing)",
    g.blindBuildView(b).targets.header.color !== -1);
}

console.log("-- 11. Registration, round data, and fast-forward");
{
  const { g } = mkGame(52, [0]);
  openTrial(g);
  expect("Trial.forRound returns BlindBuildTrial for Level 5", g.round.trial instanceof BlindBuildTrial);
  expect("Round.LEVELS[4] is Blind Build with composure cost 4, not judged",
    g.round.trialKind === "blindBuild" && g.round.trialName === "Blind Build" && g.round.attr === "composure" && g.round.cost === 4 && g.round.judged === false);
  expect("Level 6 is Bug Bash (focus, cost 5)",
    EP.Round.LEVELS[5].trialKind === "bugBash" && EP.Round.LEVELS[5].attr === "focus" && EP.Round.LEVELS[5].cost === 5);

  const { g: g6, teams: teams6 } = mkGame(53, []);
  g6.jumpToLevel(6);
  expect("jumpToLevel(6) fast-forwards through Level 5 with bots", g6.level === 6 && g6.round.n === 6);
  expect("Level 5 ran to a close on the way (wins recorded)",
    teams6.every(tm => tm.trialResults && typeof tm.trialResults[5] === "boolean"),
    teams6.map(tm => String(tm.trialResults && tm.trialResults[5])).join(","));
}

console.log("-- 12. Stuck players are not picked as client when an active teammate exists");
{
  let alwaysActive = true;
  for (let seed = 200; seed < 220; seed++) {
    const ps = Array.from({ length: 4 }, (_, i) => Bots.makePlayer(500 + i, "SC" + i, ["coop", "indep", "contra"][i % 3]));
    ps[0].glitches = 2; ps[1].glitches = 2; ps[2].glitches = 2;   // 3 Stuck, only ps[3] active
    const team = new Team({ id: "scT", name: "SC Team", members: ps });
    const tr = new BlindBuildTrial(Rng.seeded(seed));
    tr.start([team], 0);
    if (clientOn(tr, team) !== ps[3]) alwaysActive = false;
  }
  expect("Stuck players are never picked as client when an active teammate exists (20 seeds)", alwaysActive);

  const allStuck = Array.from({ length: 3 }, (_, i) => {
    const p = Bots.makePlayer(520 + i, "AS" + i, "coop");
    p.glitches = 2;
    return p;
  });
  const stuckTeam = new Team({ id: "asT", name: "All Stuck", members: allStuck });
  const trStuck = new BlindBuildTrial(Rng.seeded(221));
  trStuck.start([stuckTeam], 0);
  const fallbackClient = clientOn(trStuck, stuckTeam);
  expect("When no active teammate exists, client pick falls back to team.members",
    !!fallbackClient && allStuck.includes(fallbackClient));
}

console.log("-- 13. Large lobby (8 teams of 3) sleeps through full 160 s without throwing");
{
  const { g, teams, clock } = mkGame(63, [], 3, 8);
  const t = openTrial(g);
  let threw = null;
  try {
    clock.now += 160000;
    g.tick(clock.now);
  } catch (e) {
    threw = e;
  }
  expect("8 teams of 3 sleep 160 s through Blind Build without throwing", !threw, threw ? threw.message : "ok");
  expect("Trial closed and ranked all 8 teams", g.didRun("runTrial") && !!t.ranking && t.ranking.length === 8);
  expect("Every team fired the twist and got hints", teams.every(tm => t.twistFlag(tm) && t.feedFor(tm).length > 0));
}

console.log("-- 14. All-bot 4-team score spread across 20 seeds");
{
  let topTies = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const { g, ps, clock } = mkGame(seed, [], 4, 4);
    openTrial(g);
    clock.now += 160000;
    g.tick(clock.now);
    const scores = g.blindBuildView(ps[0]).ranking.map(r => r.shownScore);
    const top = Math.max(...scores);
    if (scores.filter(x => x === top).length >= 2) topTies++;
  }
  console.log("Top shown score ties over 20 seeds: " + topTies + " / 20");
  expect("20 seeds all-bot 4-team: top shown score ties stay low", topTies <= 5, topTies + " / 20 seeds tied on top shown score");
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
