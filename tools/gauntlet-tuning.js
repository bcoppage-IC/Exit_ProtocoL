/* Level 7 Graduation Gauntlet tuning report (information only; never part of npm test).
   Plays the same bot games as Tests/check_rules.js (16 players, 4 teams, Levels 1-6, then the
   final points), then runs the Gauntlet with each bot profile (careful, typical, sloppy) and three
   settings of ROOM_COST / REWARD_BASE: the starting numbers kept in rules/gauntletData.js and two
   alternatives. The settings are changed in memory for this run only; the file is never edited.
   Run from the repo folder:  node tools/gauntlet-tuning.js [games]   (default 300 per row) */
const EP = require("../rules/index.js");
const { GAUNTLET } = EP;

const GAMES = Number(process.argv[2]) || 300;
const SEED = 1;
const START = { ROOM_COST: GAUNTLET.ROOM_COST, REWARD_BASE: GAUNTLET.REWARD_BASE };
const SETTINGS = [
  { name: "start (cost " + START.ROOM_COST + ", base " + START.REWARD_BASE + ")", ROOM_COST: START.ROOM_COST, REWARD_BASE: START.REWARD_BASE },
  { name: "alt A (cost 1, base 2)", ROOM_COST: 1, REWARD_BASE: 2 },
  { name: "alt B (cost 2, base 3)", ROOM_COST: 2, REWARD_BASE: 3 },
];
const PROFILES = ["careful", "typical", "sloppy"];

function play(seed, profile) {
  const rng = EP.Rng.seeded(seed);
  const types = [...Array(8).fill("coop"), ...Array(5).fill("indep"), ...Array(3).fill("contra")];
  for (let i = types.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [types[i], types[j]] = [types[j], types[i]]; }
  const players = types.map((t, i) => EP.Bots.makePlayer(i, "Bot " + i, t));
  const teams = [0, 1, 2, 3].map(i => new EP.Team({ id: i, name: "Team " + i, members: players.slice(i * 4, i * 4 + 4) }));
  const game = new EP.Game({ teams, rng, hooks: { onTickTo: (g, l, i) => EP.Bots.gauntlet(g, l, i) } });
  for (let level = 1; level <= 6; level++) {
    game.startNextRound(); game.advance();
    EP.Bots.openFloor(game, rng); game.advance();
    EP.Bots.trial(game, rng); game.payTrialCosts(); game.advance();
    EP.Bots.accusations(game, rng); game.endGlitchReport(); game.advance();
    EP.Bots.gifts(game, rng); game.advance();
    game.lockIn(); game.advance();
    game.computeEarnings(); EP.Bots.statsUpdate(game); game.finishRound();
  }
  game.startNextRound(); game.advance();
  EP.Bots.graduation(game);
  const before = new Map(game.players.map(p => [p, p.graduates()]));
  game.round.trial.setBotProfile(profile);
  const res = game.results();
  const t = game.round.trial;
  return res.map(r => ({ type: r.player.type.key, before: before.get(r.player), buzzer: t.byBuzzer(r.player), wins: r.wins, path: r.player.pathDone, stuck: r.player.isStuck() }));
}

const pct = (a, b) => (b ? (100 * a / b).toFixed(1) : "0.0") + "%";
console.log("Graduation Gauntlet tuning: " + GAMES + " games per row, seed " + SEED + ", 16 bots per game\n");
console.log("Setting                  Profile   Grad before  Buzzer in time  Win    Coop   Indep  Contra  Gap");
const t0 = Date.now();
for (const s of SETTINGS) {
  GAUNTLET.ROOM_COST = s.ROOM_COST; GAUNTLET.REWARD_BASE = s.REWARD_BASE;
  for (const prof of PROFILES) {
    const all = [];
    for (let g = 0; g < GAMES; g++) all.push(...play(SEED * 100000 + g, prof));
    const by = k => all.filter(r => r.type === k);
    const winPct = rs => 100 * rs.filter(r => r.wins).length / rs.length;
    const w = ["coop", "indep", "contra"].map(k => winPct(by(k)));
    console.log(s.name.padEnd(25) + prof.padEnd(10) + pct(all.filter(r => r.before).length, all.length).padEnd(13) +
      pct(all.filter(r => r.buzzer).length, all.length).padEnd(16) + pct(all.filter(r => r.wins).length, all.length).padEnd(7) +
      w.map(x => x.toFixed(1) + "%").map(x => x.padEnd(7)).join("") + (Math.max(...w) - Math.min(...w)).toFixed(1));
  }
}
GAUNTLET.ROOM_COST = START.ROOM_COST; GAUNTLET.REWARD_BASE = START.REWARD_BASE;
console.log("\nGrad before = passes the graduation checks after the final points, before the Gauntlet.");
console.log("Win = Graduated (buzzer in time and the checks) or a completed secret path.");
console.log("Done in " + ((Date.now() - t0) / 1000).toFixed(0) + " s.");
