/* Step 2a checks: team count at game start, bot fill, player look save/load, and default bird names.
   Run from the repo folder:  node Tests/check_team_count.js
   Pass/fail check (no snapshot file). Registered in tools/baseline.js. */
const EP = require("../rules/index.js");
const { Game, Team, Player, CharacterType, Bots, Rng } = EP;

let pass = 0, fail = 0;
function ok(name, cond, info) {
  console.log((cond ? "PASS  " : "FAIL  ") + name + (info !== undefined ? "  -> " + info : ""));
  cond ? pass++ : fail++;
}

const EXPECTED_BIRDS = ["Kestrel", "Wren", "Finch", "Heron", "Osprey", "Raven", "Sparrow", "Plover"];
const EXPECTED_POOL = [
  "Juno", "Dex", "Mara", "Andre", "Priya", "Malik", "Tessa", "Omar",
  "Rosa", "Jalen", "Keiko", "Darius", "Nia", "Theo", "Lena", "Marcus",
  "Imani", "Rafael", "Zoe", "Kwame", "Elena", "Jordan", "Sami", "Tasha",
];

function mkHumans(n, nameFn = i => "Human " + (i + 1)) {
  const types = CharacterType.all();
  return Array.from({ length: n }, (_, i) => {
    const t = types[i % types.length];
    return new Player({
      id: i,
      name: nameFn(i),
      type: t,
      spend: Bots.typicalSpend(t.key),
      isBot: false,
      look: { body: i % 2, skin: i % 10, hair: i % 12, hairC: i % 10, top: i % 10, topS: i % 5, bot: i % 6, botS: i % 3, hat: i % 7, extra: i % 6, acc: i % 10, tool: i % 6 },
    });
  });
}

function validLook(look) {
  if (!look || typeof look !== "object") return false;
  return Object.entries(Player.LOOK_LIMITS).every(([k, max]) => Number.isInteger(look[k]) && look[k] >= 0 && look[k] < max);
}

/* ---------- 1. Bird names and bot pool constants ---------- */
ok("Team.DEFAULT_NAMES holds the 8 bird names", JSON.stringify(Team.DEFAULT_NAMES) === JSON.stringify(EXPECTED_BIRDS));
ok("Team.BOT_NAMES holds the 24 bot names", JSON.stringify(Team.BOT_NAMES) === JSON.stringify(EXPECTED_POOL));

/* ---------- 2. Team count and team sizes at 1, 16, 17, 18, 20, 22, 24 humans ---------- */
const CASES = [
  { humans: 1,  total: 16, bots: 15, teams: 4, sizes: [4, 4, 4, 4] },
  { humans: 16, total: 16, bots: 0,  teams: 4, sizes: [4, 4, 4, 4] },
  { humans: 17, total: 17, bots: 0,  teams: 4, sizes: [5, 4, 4, 4] },
  { humans: 18, total: 18, bots: 0,  teams: 5, sizes: [4, 4, 4, 3, 3] },
  { humans: 20, total: 20, bots: 0,  teams: 5, sizes: [4, 4, 4, 4, 4] },
  { humans: 22, total: 22, bots: 0,  teams: 6, sizes: [4, 4, 4, 4, 3, 3] },
  { humans: 24, total: 24, bots: 0,  teams: 6, sizes: [4, 4, 4, 4, 4, 4] },
];

for (const c of CASES) {
  const teams = Game.dealTeams(mkHumans(c.humans), Rng.seeded(100 + c.humans));
  const members = teams.flatMap(t => t.members);
  const sizes = teams.map(t => t.size());
  const botCount = members.filter(p => p.isBot).length;
  const humanCount = members.filter(p => !p.isBot).length;
  const namesMatch = teams.every((t, i) => t.name === "Team " + EXPECTED_BIRDS[i]);
  const idsUnique = new Set(members.map(p => p.id)).size === c.total;
  const looksValid = members.every(p => validLook(p.look));
  ok(
    `${c.humans} human(s) -> ${c.teams} teams (${c.sizes.join(",")}), ${c.bots} bots`,
    teams.length === c.teams &&
      members.length === c.total &&
      humanCount === c.humans &&
      botCount === c.bots &&
      JSON.stringify(sizes) === JSON.stringify(c.sizes) &&
      namesMatch && idsUnique && looksValid,
    `teams=${teams.length} sizes=[${sizes.join(",")}] bots=${botCount}`
  );
}

/* ---------- 3. Exceeding 8 bird names throws without inventing names ---------- */
{
  let threw = false;
  try { Game.dealTeams(mkHumans(34), Rng.seeded(42)); } catch (e) { threw = /8/.test(e.message); }
  ok("34 humans (9 teams > 8 bird names) stops and throws", threw);
}

/* ---------- 4. Seeded repeatability and random dealing across teams ---------- */
{
  const dealSig = seed => {
    const teams = Game.dealTeams(mkHumans(1), Rng.seeded(seed));
    return teams.map(t => t.name + ":" + t.members.map(m => `${m.name}/${m.type.key}/${JSON.stringify(m.look)}`).join(",")).join("|");
  };
  const a = dealSig(77), b = dealSig(77);
  const humanTeamIds = new Set();
  const botTypesSeen = new Set();
  const botLooksSeen = new Set();
  for (let seed = 1; seed <= 25; seed++) {
    const teams = Game.dealTeams(mkHumans(1), Rng.seeded(seed));
    for (const t of teams) {
      for (const m of t.members) {
        if (!m.isBot) humanTeamIds.add(t.id);
        else { botTypesSeen.add(m.type.key); botLooksSeen.add(JSON.stringify(m.look)); }
      }
    }
  }
  ok("same seed produces the exact same team deal, bot styles, and bot looks", a === b);
  ok("seeded shuffle deals the human across multiple teams", humanTeamIds.size >= 3, `teams seen: ${[...humanTeamIds].sort().join(",")}`);
  ok("bots receive random work styles across all 3 types and varied looks", botTypesSeen.size === 3 && botLooksSeen.size > 20, `types=${botTypesSeen.size} looks=${botLooksSeen.size}`);
}

/* ---------- 5. No repeated bot names & human pool name skipped (case-insensitive) ---------- */
{
  let allNoRepeats = true;
  let allInPool = true;
  for (let seed = 1; seed <= 20; seed++) {
    const teams = Game.dealTeams(mkHumans(1, () => "Alex"), Rng.seeded(seed));
    const bots = teams.flatMap(t => t.members).filter(p => p.isBot);
    const names = bots.map(b => b.name);
    if (new Set(names).size !== names.length) allNoRepeats = false;
    if (!names.every(n => EXPECTED_POOL.includes(n))) allInPool = false;
  }
  ok("no repeated bot names across 20 games and every bot name is from the pool", allNoRepeats && allInPool);

  let skippedOk = true;
  for (let seed = 1; seed <= 20; seed++) {
    const humans = mkHumans(3, i => ["juno", "DEX", "  Mara  "][i]);
    const teams = Game.dealTeams(humans, Rng.seeded(seed));
    const botNamesLower = teams.flatMap(t => t.members).filter(p => p.isBot).map(b => b.name.toLowerCase());
    if (botNamesLower.includes("juno") || botNamesLower.includes("dex") || botNamesLower.includes("mara")) skippedOk = false;
  }
  ok("human names in pool are skipped for bots (case-insensitive)", skippedOk);
}

/* ---------- 6. Player look survives save/load; old save with no look loads safely ---------- */
{
  const customLook = { body: 1, skin: 9, hair: 11, hairC: 7, top: 8, topS: 4, bot: 5, botS: 2, hat: 6, extra: 5, acc: 9, tool: 5 };
  const solo = Bots.soloGame({
    me: { name: "LookTester", type: "coop", spend: Bots.typicalSpend("coop"), look: customLook },
    rng: Rng.seeded(512),
    hooks: Bots.hooks,
  });
  const g = solo.game;
  const saved = JSON.parse(JSON.stringify(g.toJSON()));
  const g2 = Game.fromJSON(saved, { hooks: Bots.hooks, tick: false });
  const me2 = g2.players.find(p => p.id === solo.me.id);
  const allLooksKept = g.players.every(p => {
    const q = g2.players.find(x => x.id === p.id);
    return q && JSON.stringify(q.look) === JSON.stringify(p.look) && validLook(q.look);
  });
  ok(
    "look survives Game toJSON / fromJSON for human and all bots",
    JSON.stringify(me2.look) === JSON.stringify(customLook) && allLooksKept && JSON.stringify(g2.toJSON()) === JSON.stringify(saved)
  );

  // Old save with no look field on players
  const oldSave = JSON.parse(JSON.stringify(saved));
  for (const p of oldSave.players) delete p.look;
  const gOld = Game.fromJSON(oldSave, { hooks: Bots.hooks, tick: false });
  const allDefault = gOld.players.every(p => validLook(p.look) && JSON.stringify(p.look) === JSON.stringify(Player.DEFAULT_LOOK));
  ok("old save with no look loads with safe Player.DEFAULT_LOOK", allDefault);
}

/* ---------- 7. Bots stay hidden on Game views ---------- */
{
  const solo = Bots.soloGame({
    me: { name: "PrivacyCheck", type: "contra", spend: Bots.typicalSpend("contra") },
    rng: Rng.seeded(333),
    hooks: Bots.hooks,
  });
  const g = solo.game;
  g.startNextRound();
  g.advance(); // openFloor
  const views = [
    g.board(),
    g.teamRoster(solo.me),
    g.playerState(solo.me),
    g.giftOptions(solo.me),
    g.sabotageOptions(solo.me),
  ];
  const blob = JSON.stringify(views);
  ok("Game player views and board never expose isBot", !/isBot/i.test(blob));
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
