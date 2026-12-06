/* Level 4 Geek Week: timed fill-in-the-keyword SQL puzzles (replaces the Level 4 AutoTrial placeholder).
   Each player gets their own puzzle queue. The queue order comes from a pure hash of a saved seed
   snapshot (a pure hash of the saved seed), so it costs zero Rng draws and Levels 1 to 3 stay identical.
   Player score = puzzles solved. Team score = average solved across team members. Top half win.
   Ties break hidden: fewer team mistakes first, then a seeded draw.
   Rule code only. No screen code. Works in the browser and in Node. */
import { Level4Data } from "./level4Data.js";
import { Rng } from "./Rng.js";
import { Trial } from "./Trial.js";

/* Pure 32-bit FNV-1a + Murmur3 mix for queue order and bot pacing (no Math.random, no Rng draws). */
function gwHash(str) {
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

class GeekWeekTrial extends Trial {
  #seed;
  #started = false;
  #state = new Map();   // Player -> { idx, solved, mistakes, acts, nextAt }

  constructor(rng, { seed = null } = {}) {
    super(rng);
    this.#seed = Number.isInteger(seed) ? (seed >>> 0) : (Rng.canSave(rng) ? (rng.getState() >>> 0) : 0);
  }

  get kind() { return "geekWeek"; }
  get seed() { return this.#seed; }
  get started() { return this.#started; }
  static get TRIAL_SECONDS() { return 180; }
  static get MAX_SCORE() { return Level4Data.PUZZLES.length; }

  static get puzzles() { return Level4Data.PUZZLES; }
  static puzzleById(id) { return Level4Data.PUZZLES.find(p => p.id === id) || null; }

  /* This player's deterministic queue (a permutation of puzzle indices), from the saved seed. */
  queueFor(player) {
    const out = Level4Data.PUZZLES.map((p, i) => i);
    for (let i = out.length - 1; i > 0; i--) {
      const j = gwHash(this.#seed + "|" + player.id + "|" + i) % (i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /* Called by Game when the trial step opens: every player starts at the first puzzle in their queue.
     Bots get a seeded first action time anchored to now (the game clock); humans act through
     geekWeekCheck only. */
  start(teams, now = 0) {
    if (this.#started) throw new Error("Geek Week already started.");
    this.#started = true;
    for (const team of teams) {
      for (const p of team.members) {
        this.#state.set(p, {
          idx: 0,
          solved: 0,
          mistakes: 0,
          skips: 0,
          acts: 0,
          nextAt: p.isBot ? now + GeekWeekTrial.botStartAt(this.#seed, p.id) : null,
        });
      }
    }
  }

  #mustHave(player) {
    const st = this.#state.get(player);
    if (!st) throw new Error("Player is not in this trial (start it first).");
    return st;
  }

  /* The player's current puzzle, or null when they solved the whole queue. */
  currentPuzzle(player) {
    const st = this.#mustHave(player);
    if (st.idx >= Level4Data.PUZZLES.length) return null;
    return Level4Data.PUZZLES[this.queueFor(player)[st.idx]];
  }

  stateFor(player) {
    const st = this.#mustHave(player);
    return { solved: st.solved, mistakes: st.mistakes, skips: st.skips, finished: st.idx >= Level4Data.PUZZLES.length, puzzleNumber: Math.min(st.idx + 1, Level4Data.PUZZLES.length) };
  }

  /* Live team score: average solved across team members (unrounded; views round it). */
  teamSolved(team) {
    if (!team.members.length) return 0;
    return team.members.reduce((n, p) => n + (this.#state.has(p) ? this.#state.get(p).solved : 0), 0) / team.members.length;
  }

  teamMistakes(team) {
    return team.members.reduce((n, p) => n + (this.#state.has(p) ? this.#state.get(p).mistakes : 0), 0);
  }

  #activeWhy(player) {
    if (!player) return "Unknown player.";
    if (player.isStuck()) return "Stuck players cannot answer.";
    if (player.idle) return "Idle players cannot answer.";
    if (!player.isActive()) return "Only active players can answer.";
    return null;
  }

  /* Submit one full attempt at the player's current puzzle. tiles: bank indices in blank order.
     Correct: puzzle solved, move to the next one. Wrong: +1 mistake, stay on this puzzle. */
  check(player, puzzleId, tiles) {
    const st = this.#mustHave(player);
    const puzzle = this.currentPuzzle(player);
    const why = (this.ranking ? "The trial is closed." : null) ||
      this.#activeWhy(player) ||
      (!puzzle ? "You solved every puzzle." : null) ||
      (puzzle && puzzleId !== puzzle.id ? "Not your current puzzle." : null) ||
      (puzzle && (!Array.isArray(tiles) || tiles.length !== puzzle.blanks.length) ? "Fill every blank first." : null) ||
      (puzzle && Array.isArray(tiles) && tiles.length === puzzle.blanks.length &&
        (tiles.some(t => !Number.isInteger(t) || t < 0 || t >= puzzle.bank.length) || new Set(tiles).size !== tiles.length)
        ? "Not a valid set of tiles." : null);
    if (why) return { ok: false, reason: why };
    const correct = puzzle.blanks.every((b, i) => (b.accept || [b.tile]).includes(puzzle.bank[tiles[i]]));
    if (correct) {
      st.solved += 1;
      st.idx += 1;
    } else {
      st.mistakes += 1;
    }
    return { ok: true, correct, solved: st.solved, mistakes: st.mistakes, finished: st.idx >= Level4Data.PUZZLES.length };
  }

  /* Give up on the current puzzle and move on: no solve, no mistake. */
  skip(player) {
    const st = this.#mustHave(player);
    const puzzle = this.currentPuzzle(player);
    const why = (this.ranking ? "The trial is closed." : null) ||
      this.#activeWhy(player) ||
      (!puzzle ? "No puzzle left to skip." : null);
    if (why) return { ok: false, reason: why };
    st.skips += 1;
    st.idx += 1;
    return { ok: true, skipped: true, finished: st.idx >= Level4Data.PUZZLES.length };
  }

  /* ----- bots (called from Bots.hooks only) ----- */

  static botStartAt(seed, playerId) { return 8000 + gwHash(seed + "|bot0|" + playerId) % 6000; }
  static botPace(seed, playerId, acts) { return 12000 + gwHash(seed + "|pace|" + playerId + "|" + acts) % 9000; }
  static botMistakes(seed, playerId, acts) { return gwHash(seed + "|miss|" + playerId + "|" + acts) % 100 < 25; }

  /* When this bot's next action happens (ms on the game clock), or Infinity for humans and finished bots. */
  botDueAt(player) {
    const st = this.#state.get(player);
    if (!st || st.nextAt == null) return Infinity;
    if (st.idx >= Level4Data.PUZZLES.length) return Infinity;
    return st.nextAt;
  }

  /* One bot action: attempt the current puzzle (with a seeded chance of one wrong tile), then schedule
     the next action. Always advances the schedule, even if the attempt was rejected (idle, closed). */
  botAct(player) {
    const st = this.#mustHave(player);
    const puzzle = this.currentPuzzle(player);
    const at = st.nextAt;
    st.acts += 1;
    st.nextAt = at + GeekWeekTrial.botPace(this.#seed, player.id, st.acts);
    if (!puzzle) return { ok: false, reason: "No puzzle left." };
    // Map each correct answer to a bank index (first unused match keeps duplicate tiles distinct).
    const used = new Set();
    const pick = text => {
      const i = puzzle.bank.findIndex((t, k) => t === text && !used.has(k));
      used.add(i);
      return i;
    };
    const tiles = puzzle.blanks.map(b => pick(b.tile));
    if (GeekWeekTrial.botMistakes(this.#seed, player.id, st.acts)) {
      const distractors = puzzle.bank.map((t, k) => k).filter(k => !used.has(k));
      if (distractors.length) {
        const blank = gwHash(this.#seed + "|missat|" + player.id + "|" + st.acts) % puzzle.blanks.length;
        used.delete(tiles[blank]);
        tiles[blank] = distractors[gwHash(this.#seed + "|which|" + player.id + "|" + st.acts) % distractors.length];
      }
    }
    return this.check(player, puzzle.id, tiles);
  }

  /* Rank: average solved per team + light Initiative influence; ties on fewer team mistakes, then seeded draw. */
  rank(round, teams) {
    return this.rankWithInfluence(round, teams, t => this.teamSolved(t), [e => -this.teamMistakes(e.team)]);
  }

  /* Timer ran out: rank the teams as the puzzles stand. The trial never closes early. */
  close(round, teams) {
    return this.runTrial(round, teams);
  }

  toJSON() {
    return {
      ...super.toJSON(),
      seed: this.#seed,
      started: this.#started,
      players: [...this.#state].map(([p, st]) => [p.id, { ...st }]),
    };
  }

  static fromJSON(data, { rng, byId }) {
    const t = new GeekWeekTrial(rng, { seed: Number.isInteger(data.seed) ? (data.seed >>> 0) : 0 });
    t.#started = !!data.started;
    for (const [id, st] of data.players || []) {
      const p = byId.get(id);
      if (p) t.#state.set(p, { idx: st.idx, solved: st.solved, mistakes: st.mistakes, skips: st.skips || 0, acts: st.acts, nextAt: st.nextAt == null ? null : st.nextAt });
    }
    return t;
  }
}

Trial.register("geekWeek", GeekWeekTrial, "GeekWeekTrial");

export { GeekWeekTrial };
