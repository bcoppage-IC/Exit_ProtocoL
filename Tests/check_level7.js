/* Level 7 (in progress) rules checks: before the Graduation Gauntlet starts, Game.exitOutcome(p)
   gives "win" or "lose" from the graduation checks (Player.wins(): graduates and not idle, or a
   completed second path); once the Gauntlet runs, it gives the Gauntlet's outcome (buzzer in time
   plus the checks, or a secret path; tests in check_gauntlet.js). It never changes the game, is
   locked after results(), and the Host reference photo folder is ignored by git.
   Fixed seeds throughout. Run from the repo folder:  node Tests/check_level7.js */
const fs = require("fs");
const path = require("path");
const EP = require("../rules/index.js");
const { Bots, Game, Rng, Team, Player } = EP;

let pass = 0, fail = 0;
function expect(label, ok, detail) {
  console.log((ok ? "PASS  " : "FAIL  ") + label + (detail !== undefined ? "  -> " + detail : ""));
  ok ? pass++ : fail++;
}
function mkGame(seed, hooks = {}) {
  const ps = Array.from({ length: 12 }, (_, i) => Bots.makePlayer(800 + i, "L7_" + i, ["coop", "indep", "contra"][i % 3]));
  const teams = [0, 1, 2].map(i => new Team({ id: "l7T" + i, name: "L7 Team " + i, members: ps.slice(i * 4, i * 4 + 4) }));
  const clock = { now: 1000000 };
  const g = new Game({ teams, rng: Rng.seeded(seed), clock: () => clock.now, hooks });
  return { g, ps, clock };
}
/* Graduating stats: total 26, every attribute 2 or more, inside every type's maxes. */
const GRAD = { focus: 7, collab: 4, initiative: 4, grit: 7, composure: 4 };

console.log("-- 1. exitOutcome follows the graduation checks");
{
  const { g, ps } = mkGame(90);
  const [a, b, c, d, e, f] = ps;
  a.setAttrsForTest(GRAD);
  expect("total 26, every attribute 2 or more, not Stuck: win", a.graduates() && g.exitOutcome(a) === "win", a.total());
  b.setAttrsForTest({ focus: 7, collab: 4, initiative: 5, grit: 9, composure: 1 });
  expect("one attribute below 2 (total still 26): lose", b.total() >= Player.GRAD_TOTAL && !b.graduates() && g.exitOutcome(b) === "lose", "total " + b.total());
  c.setAttrsForTest({ focus: 6, collab: 4, initiative: 4, grit: 7, composure: 4 });
  expect("total 25 (under 26): lose", c.total() === 25 && g.exitOutcome(c) === "lose", c.total());
  d.setAttrsForTest(GRAD); d.glitches = Player.STUCK_AT;
  expect("graduating stats but Stuck: lose", g.exitOutcome(d) === "lose");
  e.setAttrsForTest(GRAD); e.idle = true;
  expect("graduating stats but idle: lose (same as the idle ending rule)", g.exitOutcome(e) === "lose");
  f.setAttrsForTest({ focus: 2, collab: 2, initiative: 2, grit: 2, composure: 2 }); f.pathDone = true;
  expect("a completed second path wins even without graduating stats", !f.graduates() && g.exitOutcome(f) === "win");
  expect("a player can be given by id", g.exitOutcome(a.id) === "win" && g.exitOutcome(c.id) === "lose");
  expect("an unknown player gives null", g.exitOutcome("nobody") === null && g.exitOutcome(Bots.makePlayer(999, "Outsider", "coop")) === null);
  expect("the answer is always exactly win or lose for every player", ps.every(p => ["win", "lose"].includes(g.exitOutcome(p))));
  d.glitches = 0; e.idle = false;
}

console.log("-- 2. exitOutcome only reads the game");
{
  const { g, ps } = mkGame(91);
  ps[0].setAttrsForTest(GRAD);
  const before = JSON.stringify(g.toJSON()), rng = JSON.stringify(g.rng.getState());
  for (let k = 0; k < 3; k++) ps.forEach(p => g.exitOutcome(p));
  expect("calling it never changes the saved game or the Rng", JSON.stringify(g.toJSON()) === before && JSON.stringify(g.rng.getState()) === rng);
  expect("same player, same answer every time", g.exitOutcome(ps[0]) === "win" && g.exitOutcome(ps[0]) === "win");
}

console.log("-- 3. After results() the locked ending decides");
{
  const { g, ps, clock } = mkGame(92, { onTickTo: (gg, l, i) => Bots.gauntlet(gg, l, i) });   // bots play the Gauntlet
  g.jumpToLevel(7);
  const me = ps[0];
  me.setAttrsForTest(GRAD);
  g.advance();                                     // briefing -> graduation
  g.results();                                     // runs the Gauntlet to its end: the bot presses the buzzer
  const locked = g.exitOutcome(me);
  me.setAttrsForTest({ focus: 1, collab: 1, initiative: 1, grit: 1, composure: 1 });   // a later change cannot alter it
  expect("after results(), a later stat change does not change the outcome", locked === "win" && g.exitOutcome(me) === "win", locked + " -> " + g.exitOutcome(me));
  const res = g.results().find(r => r.player === me);
  expect("exitOutcome matches the results() win flag for every player", ps.every(p => (g.exitOutcome(p) === "win") === g.results().find(r => r.player === p).wins) && res.wins === true);
}

console.log("-- 4. The Host reference photo is never committed");
{
  const ignoreLines = fs.readFileSync(path.join(__dirname, "..", ".gitignore"), "utf8")
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !l.startsWith("#"));
  const ignored = ignoreLines.some(l => l === "assets/ref/" || l === "assets/ref" || l === "/assets/ref/" || l === "/assets/ref");
  expect("git ignores assets/ref/host-photo.jpg", ignored, "check-ignore exit " + (ignored ? 0 : 1));
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
