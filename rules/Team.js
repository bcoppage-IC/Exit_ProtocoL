/* Team: members, trial results, and game-start team deal with bot fill. */
import { CharacterType } from "./CharacterType.js";
import { Player } from "./Player.js";

const DEFAULT_NAMES = Object.freeze([
  "Kestrel", "Wren", "Finch", "Heron", "Osprey", "Raven", "Sparrow", "Plover",
]);
const BOT_NAMES = Object.freeze([
  "Juno", "Dex", "Mara", "Andre", "Priya", "Malik", "Tessa", "Omar",
  "Rosa", "Jalen", "Keiko", "Darius", "Nia", "Theo", "Lena", "Marcus",
  "Imani", "Rafael", "Zoe", "Kwame", "Elena", "Jordan", "Sami", "Tasha",
]);
const MIN_PLAYERS = 16;

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function botSpendFor(type) {
  const t = CharacterType.get(type);
  const others = Player.KEYS.filter(k => !t.bonus.includes(k) && k !== t.penalty);
  const order = [...t.bonus, ...others, t.penalty];
  const spend = {};
  order.forEach((k, i) => { spend[k] = [5, 4, 3, 2, 1][i]; });
  return spend;
}

class Team {
  constructor({ id, name, members = [] }) {
    this.id = id;
    this.name = name;
    this.members = [];
    this.won = null;   // trial result this round: true, false, or null (not set)
    this.trialWins = 0;   // trials won so far this game (Progress board)
    this.trialResults = {};   // level number -> boolean (trial won/lost per level)
    members.forEach(p => this.add(p));
  }
  add(p) { p.teamId = this.id; this.members.push(p); }
  remove(p) { this.members = this.members.filter(q => q !== p); }
  size() { return this.members.length; }
  active() { return this.members.filter(p => p.isActive()); }   // not Stuck, not idle
  mates(p) { return this.members.filter(q => q !== p); }
  has(p) { return this.members.includes(p); }
  resetRound() { this.won = null; }

  /* Deal humans (padded to 16 with hidden bots when under 16) into round(total / 4) teams (halves round up).
     Shuffles all players with the seeded rng and deals one per team in turn. */
  static deal(humans, rng, opts = {}) {
    if (!Array.isArray(humans)) throw new Error("Team.deal needs an array of human players.");
    if (typeof rng !== "function") throw new Error("Team.deal needs a seeded rng.");

    let nextId = 0;
    const humanPlayers = humans.map(h => {
      if (h instanceof Player) {
        if (Number.isInteger(h.id) && h.id >= nextId) nextId = h.id + 1;
        return h;
      }
      const id = Number.isInteger(h.id) ? h.id : nextId++;
      if (id >= nextId) nextId = id + 1;
      return new Player({ id, name: h.name, type: h.type, spend: h.spend, isBot: false, look: h.look });
    });

    const botsNeeded = Math.max(0, MIN_PLAYERS - humanPlayers.length);
    const total = humanPlayers.length + botsNeeded;
    const teamCount = Math.round(total / 4);
    const names = Array.isArray(opts.teamNames)
      ? opts.teamNames.slice()
      : DEFAULT_NAMES.map(bird => "Team " + bird);
    if (teamCount > names.length) {
      throw new Error("Need " + teamCount + " teams, but only " + names.length + " team names exist.");
    }

    const bots = [];
    if (botsNeeded > 0) {
      const taken = new Set(humanPlayers.map(p => String(p.name || "").trim().toLowerCase()));
      const pool = shuffle(BOT_NAMES.filter(n => !taken.has(n.toLowerCase())), rng);
      if (botsNeeded > pool.length) {
        throw new Error("Need " + botsNeeded + " bot names, but only " + pool.length + " are available.");
      }
      const allTypes = CharacterType.all();
      for (let i = 0; i < botsNeeded; i++) {
        const type = allTypes[Math.floor(rng() * allTypes.length)];
        const look = Player.randomLook(rng);
        bots.push(new Player({ id: nextId++, name: pool[i], type, spend: botSpendFor(type), isBot: true, look }));
      }
    }

    const deck = shuffle([...humanPlayers, ...bots], rng);
    const buckets = Array.from({ length: teamCount }, () => []);
    for (let i = 0; i < deck.length; i++) buckets[i % teamCount].push(deck[i]);
    return buckets.map((members, id) => new Team({ id, name: names[id], members }));
  }

  /* Save (Part 13): members by player id. */
  toJSON() { return { id: this.id, name: this.name, members: this.members.map(p => p.id), won: this.won, trialWins: this.trialWins, trialResults: { ...this.trialResults } }; }
  /* Load. byId: player id -> Player. Members keep their saved order. */
  static fromJSON(data, byId) {
    const t = new Team({ id: data.id, name: data.name, members: data.members.map(id => byId.get(id)) });
    t.won = data.won;
    t.trialWins = data.trialWins;
    t.trialResults = data.trialResults ? { ...data.trialResults } : {};
    return t;
  }
}

Team.MIN = 3;   // team switching keeps every team at 3 to 5 members
Team.MAX = 5;
Team.MIN_PLAYERS = MIN_PLAYERS;
Team.DEFAULT_NAMES = DEFAULT_NAMES;
Team.BOT_NAMES = BOT_NAMES;

export { Team };
