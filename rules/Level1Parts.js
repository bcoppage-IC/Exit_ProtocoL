/* Level 1 Fallout Shelter (new Level 1, not wired in yet): each player packs their own shelter
   floor with bags, solo, in 120 s. Data in rules/level1Data.js (SHELTER).
   Each player's shelter (1 of 3) and tray order (the 6 real bags and the decoy, shuffled) come
   from a pure hash of the saved seed and the player id (zero Rng draws, like Geek Week).
   Place a bag: bag id, turn (0 to 3, 90 degree turns, never a flip), row and col of the turned
   shape's top-left corner. Valid only if every cell is inside the grid, not blocked, and not
   covered by another bag. Placing a bag already on the grid moves it. Pick up removes it.
   Score at close, per player: floor((real bag cells + 0.5 x decoy cells) / free cells x 6), plus
   1 if the decoy is not on the grid and at least 1 bag is placed (max 7; empty grid 0).
   Team score = average of all its players (idle, Stuck and bots included). Ranking adds light
   Grit influence; ties break random. The trial runs the full 120 s and never closes early. No
   action counts after the deadline. Bots follow a fixed plan per profile (SHELTER.BOT_PLANS) on
   a seeded schedule (SHELTER.BOT), through Bots.hooks and Game.shelterPlace. Rule code only. No screen code. Works in the browser and in Node. */
import { SHELTER } from "./level1Data.js";
import { Rng } from "./Rng.js";
import { Trial } from "./Trial.js";

/* Pure 32-bit FNV-1a + Murmur3 mix (no Math.random, no Rng draws). */
function shelterHash(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

const cellKey = (r, c) => r + "," + c;
/* A shape's cells after `turn` quarter turns (never a flip), moved so the top-left is [0, 0]. */
function turnCells(cells, turn) {
  let cur = cells.map(([r, c]) => [r, c]);
  for (let k = 0; k < turn; k++) cur = cur.map(([r, c]) => [c, -r]);
  const minR = Math.min(...cur.map(x => x[0]));
  const minC = Math.min(...cur.map(x => x[1]));
  return cur.map(([r, c]) => [r - minR, c - minC]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

class FalloutShelterTrial extends Trial {
  #seed;
  #started = false;
  #startNow = 0;
  #teams = new Map();     // Player -> Team
  #state = new Map();     // Player -> { shelter: bank index, tray: [bag ids], placed: Map bagId -> { turn, row, col } }

  constructor(rng, { seed = null } = {}) {
    super(rng);
    this.#seed = Number.isInteger(seed) ? (seed >>> 0) : (Rng.canSave(rng) ? (rng.getState() >>> 0) : 0);
  }

  get kind() { return "shelter"; }
  get seed() { return this.#seed; }
  get started() { return this.#started; }
  /* The trial deadline on the game clock (start + 120 s), or null before start. */
  get endsAt() { return this.#started ? this.#startNow + SHELTER.TIMER_MS : null; }
  static get TRIAL_SECONDS() { return SHELTER.TIMER_MS / 1000; }
  static get MAX_SCORE() { return SHELTER.FLOOR_POINTS + SHELTER.DECOY_BONUS; }
  static turnCells(cells, turn) { return turnCells(cells, turn); }

  /* This player's shelter (bank index) and tray order, from the saved seed. Zero Rng draws. */
  static pickFor(seed, playerId) {
    const shelter = shelterHash(seed + "|shelter|" + playerId) % SHELTER.BANK.length;
    const sh = SHELTER.BANK[shelter];
    const tray = [...sh.bags, sh.decoy];
    for (let i = tray.length - 1; i > 0; i--) {
      const j = shelterHash(seed + "|tray|" + playerId + "|" + i) % (i + 1);
      [tray[i], tray[j]] = [tray[j], tray[i]];
    }
    return { shelter, tray };
  }

  /* Called by Game when the trial step opens: every player on every team gets a shelter and tray. */
  start(teams, now = 0) {
    if (this.#started) throw new Error("Fallout Shelter already started.");
    this.#started = true;
    this.#startNow = now;
    for (const team of teams) {
      for (const p of team.members) {
        const { shelter, tray } = FalloutShelterTrial.pickFor(this.#seed, p.id);
        this.#teams.set(p, team);
        this.#state.set(p, { shelter, tray, placed: new Map() });
      }
    }
  }

  #mustState(player) {
    const st = this.#state.get(player);
    if (!this.#started || !st) throw new Error("Player is not in this trial (start it first).");
    return st;
  }
  #whyNot(player, now) {
    if (this.ranking) return "The trial is closed.";
    if (now != null && this.endsAt != null && now > this.endsAt) return "The trial is closed.";
    if (player.isStuck()) return "Stuck players cannot act.";
    if (player.idle || !player.isActive()) return "Idle players cannot act.";
    return null;
  }
  #bank(st) { return SHELTER.BANK[st.shelter]; }
  #cellsOf(bag, spot) {
    return turnCells(SHELTER.SHAPES[bag], spot.turn).map(([r, c]) => [r + spot.row, c + spot.col]);
  }
  #freeCount(st) { return SHELTER.ROWS * SHELTER.COLS - this.#bank(st).blocked.length; }

  /* Place a bag (or move it, if it is already on the grid). */
  place(player, bag, turn, row, col, now = null) {
    const st = this.#mustState(player);
    const why = this.#whyNot(player, now);
    if (why) return { ok: false, reason: why };
    if (typeof bag !== "string" || !st.tray.includes(bag)) return { ok: false, reason: "No such bag." };
    if (!Number.isInteger(turn) || turn < 0 || turn > 3) return { ok: false, reason: "Turn must be 0 to 3." };
    if (!Number.isInteger(row) || !Number.isInteger(col)) return { ok: false, reason: "Pick a spot on the floor." };
    const cells = this.#cellsOf(bag, { turn, row, col });
    if (cells.some(([r, c]) => r < 0 || r >= SHELTER.ROWS || c < 0 || c >= SHELTER.COLS)) return { ok: false, reason: "That bag does not fit inside the floor there." };
    const blocked = new Set(this.#bank(st).blocked.map(([r, c]) => cellKey(r, c)));
    if (cells.some(([r, c]) => blocked.has(cellKey(r, c)))) return { ok: false, reason: "That spot is blocked." };
    const covered = new Set();
    for (const [other, spot] of st.placed) {
      if (other === bag) continue;   // a move: the bag's old cells are free for the check
      for (const [r, c] of this.#cellsOf(other, spot)) covered.add(cellKey(r, c));
    }
    if (cells.some(([r, c]) => covered.has(cellKey(r, c)))) return { ok: false, reason: "Another bag is already there." };
    const moved = st.placed.has(bag);
    st.placed.set(bag, { turn, row, col });
    return { ok: true, moved, cells };
  }

  /* Pick up a placed bag: it leaves the grid and goes back to the tray. */
  pickUp(player, bag, now = null) {
    const st = this.#mustState(player);
    const why = this.#whyNot(player, now);
    if (why) return { ok: false, reason: why };
    if (typeof bag !== "string" || !st.tray.includes(bag)) return { ok: false, reason: "No such bag." };
    if (!st.placed.has(bag)) return { ok: false, reason: "That bag is not on the floor." };
    st.placed.delete(bag);
    return { ok: true };
  }

  /* ----- scores ----- */
  playerScore(player) {
    const st = this.#state.get(player);
    if (!st || !st.placed.size) return 0;
    const decoy = this.#bank(st).decoy;
    let real = 0, decoyCells = 0;
    for (const bag of st.placed.keys()) {
      if (bag === decoy) decoyCells += SHELTER.SHAPES[bag].length;
      else real += SHELTER.SHAPES[bag].length;
    }
    const floorPts = Math.floor(((real + SHELTER.DECOY_CELL_WEIGHT * decoyCells) * SHELTER.FLOOR_POINTS) / this.#freeCount(st));
    const bonus = st.placed.has(decoy) ? 0 : SHELTER.DECOY_BONUS;
    return Math.min(FalloutShelterTrial.MAX_SCORE, floorPts + bonus);
  }
  /* Average of every team member's score (idle, bot and Stuck players included). */
  teamScore(team) {
    const ms = team.members;
    return ms.length ? ms.reduce((s, p) => s + this.playerScore(p), 0) / ms.length : 0;
  }
  teamOf(player) { return this.#teams.get(player) || null; }

  /* The player's own run. Before close: no decoy and no solution. After close (done): the
     player's score, the decoy id and the solution layout. */
  viewFor(player, { done = false } = {}) {
    const st = this.#state.get(player);
    if (!st) return null;
    const sh = this.#bank(st);
    const placed = [...st.placed].map(([bag, spot]) => ({ bag, turn: spot.turn, row: spot.row, col: spot.col, cells: this.#cellsOf(bag, spot) }));
    const covered = placed.reduce((n, x) => n + x.cells.length, 0);
    return {
      rows: SHELTER.ROWS,
      cols: SHELTER.COLS,
      blocked: sh.blocked.map(([r, c]) => [r, c]),
      tray: st.tray.map(id => ({ id, cells: SHELTER.SHAPES[id].map(([r, c]) => [r, c]), size: SHELTER.SHAPES[id].length })),
      placed,
      freeCount: this.#freeCount(st),
      coveredCount: covered,
      ...(done ? {
        score: this.playerScore(player),
        decoy: sh.decoy,
        solution: sh.solution.map(x => ({ bag: x.shape, cells: x.cells.map(([r, c]) => [r, c]) })),
      } : {}),
    };
  }

  /* ----- bots (called from Bots.hooks only) -----
     A bot's profile, plan order and times come from a pure hash of the saved seed and its id
     (zero Rng draws). Its progress is the number of plan bags on its floor (bots never pick up),
     so a save holds nothing extra and a loaded game continues with no repeated or skipped moves. */

  /* good, gaps or decoy (SHELTER.BOT.PROFILES), about a third each. */
  static botProfileFor(seed, playerId) {
    const ps = SHELTER.BOT.PROFILES;
    return ps[shelterHash((seed >>> 0) + "|botProfile|" + playerId) % ps.length];
  }
  botProfile(player) { return FalloutShelterTrial.botProfileFor(this.#seed, player.id); }
  #span([lo, hi], h) { return lo + h % (hi - lo + 1); }
  /* This bot's fixed plan for its shelter and profile, in its seeded order. */
  #botPlan(player, st) {
    const plan = SHELTER.BOT_PLANS[this.#bank(st).id][this.botProfile(player)].map(x => x.slice());
    for (let i = plan.length - 1; i > 0; i--) {
      const j = shelterHash(this.#seed + "|botOrder|" + player.id + "|" + i) % (i + 1);
      [plan[i], plan[j]] = [plan[j], plan[i]];
    }
    return plan;
  }
  /* When placement k (0-based) is due: first 8 to 20 s after start, then every 10 to 18 s. */
  #botAt(player, k) {
    let at = this.#startNow + this.#span(SHELTER.BOT.FIRST_MS, shelterHash(this.#seed + "|botFirst|" + player.id));
    for (let i = 1; i <= k; i++) at += this.#span(SHELTER.BOT.GAP_MS, shelterHash(this.#seed + "|botGap|" + player.id + "|" + i));
    return at;
  }
  #botNext(player, st) {
    const plan = this.#botPlan(player, st);
    const k = plan.findIndex(x => !st.placed.has(x[0]));
    return k < 0 ? null : { k, move: plan[k] };
  }
  /* When this bot places its next bag (ms on the game clock), or Infinity. */
  botDueAt(player) {
    if (!player.isBot || !this.#started || this.ranking || player.isStuck() || player.idle) return Infinity;
    const st = this.#state.get(player);
    const next = st ? this.#botNext(player, st) : null;
    return next ? this.#botAt(player, next.k) : Infinity;
  }
  /* The bot's next placement { bag, turn, row, col } from its plan, or null when it is done.
     Bots.hooks passes it to Game.shelterPlace, the same method players use. */
  botNextMove(player) {
    const st = this.#state.get(player);
    const next = st && player.isBot ? this.#botNext(player, st) : null;
    if (!next) return null;
    const [bag, turn, row, col] = next.move;
    return { bag, turn, row, col };
  }

  /* Rank: team average score + light Grit influence; ties break random. */
  rank(round, teams) {
    return this.rankWithInfluence(round, teams, t => this.teamScore(t));
  }
  /* Timer ran out: rank the teams as the floors stand. The trial never closes early. */
  close(round, teams) {
    return this.runTrial(round, teams);
  }

  toJSON() {
    return {
      ...super.toJSON(),
      seed: this.#seed,
      started: this.#started,
      startNow: this.#startNow,
      players: [...this.#state].map(([p, st]) => [p.id, {
        shelter: st.shelter,
        tray: st.tray.slice(),
        placed: [...st.placed].map(([bag, s]) => [bag, { turn: s.turn, row: s.row, col: s.col }]),
      }]),
    };
  }

  static fromJSON(data, { rng, teams, byId }) {
    const t = new FalloutShelterTrial(rng, { seed: Number.isInteger(data.seed) ? (data.seed >>> 0) : 0 });
    t.#started = !!data.started;
    t.#startNow = data.startNow || 0;
    for (const [pid, st] of data.players || []) {
      const p = byId.get(pid);
      if (!p) continue;
      const pick = FalloutShelterTrial.pickFor(t.#seed, pid);
      t.#state.set(p, {
        shelter: Number.isInteger(st.shelter) ? st.shelter : pick.shelter,
        tray: Array.isArray(st.tray) ? st.tray.slice() : pick.tray,
        placed: new Map((st.placed || []).map(([bag, s]) => [bag, { turn: s.turn, row: s.row, col: s.col }])),
      });
    }
    /* Player -> Team comes back from the teams themselves. */
    for (const team of teams) for (const p of team.members) if (t.#state.has(p)) t.#teams.set(p, team);
    return t;
  }
}

Trial.register("shelter", FalloutShelterTrial, "FalloutShelterTrial");

export { FalloutShelterTrial };
