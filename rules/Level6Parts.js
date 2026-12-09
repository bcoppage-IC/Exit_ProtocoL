/* Level 6 Bug Bash: each player gets their own series of 5 code puzzles (2 easy, 2 medium,
   1 hard, in that order), drawn per player with the seeded Rng from the bank in
   rules/bugBashData.js. Step 1 (find): click the bug token. Step 2 (fix): pick 1 of 3 fixes
   (order shuffled per player by seed). A wrong click or a wrong pick is a wrong attempt. Skip
   moves the current puzzle to the back of the player's queue (it comes back after the others,
   keeping its step and wrong attempts). A fixed
   puzzle scores 100 minus 15 per wrong attempt, never below 25; an unfixed puzzle scores 0.
   Player score = average of their 5 puzzles. Team score = average of all its players (idle, bot
   and Stuck players included). Ranking adds light Focus influence; ties break random.
   The trial runs the full 150 s and never closes early. No action counts after the deadline.
   Bots act through Bots.hooks only; their pacing and mistakes come from a pure hash of the saved
   seed (zero Rng draws). Rule code only. No screen code. Works in the browser and in Node. */
import { BUG_BASH } from "./bugBashData.js";
import { Rng } from "./Rng.js";
import { Trial } from "./Trial.js";

/* Pure 32-bit FNV-1a + Murmur3 mix for bot pacing (no Math.random, no Rng draws). */
function bugHash(str) {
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

const PUZZLE_BY_ID = new Map(BUG_BASH.PUZZLES.map(p => [p.id, p]));
const isBlank = t => /^\s+$/.test(t);

class BugBashTrial extends Trial {
  #seed;
  #started = false;
  #startNow = 0;
  #teams = new Map();     // Player -> Team
  #state = new Map();     // Player -> { series: [{ id, order, step, wrong }], queue: play order of series indexes, botAt }

  constructor(rng, { seed = null } = {}) {
    super(rng);
    this.#seed = Number.isInteger(seed) ? (seed >>> 0) : (Rng.canSave(rng) ? (rng.getState() >>> 0) : 0);
  }

  get kind() { return "bugBash"; }
  get seed() { return this.#seed; }
  get started() { return this.#started; }
  /* The trial deadline on the game clock (start + 150 s), or null before start. */
  get endsAt() { return this.#started ? this.#startNow + BUG_BASH.TRIAL_SECONDS * 1000 : null; }
  static get TRIAL_SECONDS() { return BUG_BASH.TRIAL_SECONDS; }
  static get MAX_SCORE() { return BUG_BASH.SCORE_FIXED; }
  static get SERIES_LENGTH() { return BUG_BASH.SERIES.length; }
  static puzzle(id) { return PUZZLE_BY_ID.get(id) || null; }

  /* One puzzle's score: 100 minus 15 per wrong attempt, never below 25, if fixed; 0 if not. */
  static scorePuzzle(fixed, wrong) {
    if (!fixed) return BUG_BASH.SCORE_UNFIXED;
    return Math.max(BUG_BASH.SCORE_FLOOR, BUG_BASH.SCORE_FIXED - BUG_BASH.WRONG_PENALTY * wrong);
  }

  /* Called by Game when the trial step opens. For every player on every team (team order, then
     member order): draw 2 easy, 2 medium and 1 hard puzzle from the bank, and a shuffled order
     for each puzzle's 3 fixes. All draws use the seeded Rng. Bots get their first due time. */
  start(teams, now = 0) {
    if (this.#started) throw new Error("Bug Bash already started.");
    this.#started = true;
    this.#startNow = now;
    for (const team of teams) {
      for (const p of team.members) {
        const pools = {};
        const series = BUG_BASH.SERIES.map(diff => {
          if (!pools[diff]) pools[diff] = BUG_BASH.PUZZLES.filter(x => x.difficulty === diff).map(x => x.id);
          const pool = pools[diff];
          const id = pool.splice(Math.floor(this.rng() * pool.length), 1)[0];
          const order = [0, 1, 2];
          for (let k = order.length - 1; k > 0; k--) {
            const j = Math.floor(this.rng() * (k + 1));
            [order[k], order[j]] = [order[j], order[k]];
          }
          return { id, order, step: "find", wrong: 0 };
        });
        this.#teams.set(p, team);
        this.#state.set(p, { series, queue: series.map((x, i) => i), botAt: p.isBot ? now + this.#botDelayMs(p, 0, series[0].id) : null });
      }
    }
  }

  #mustState(player) {
    const st = this.#state.get(player);
    if (!this.#started || !st) throw new Error("Player is not in this trial (start it first).");
    return st;
  }
  /* The series index of the puzzle the player is on: the first unfixed one in their queue, or -1. */
  #currentIndex(st) { const i = st.queue.find(k => st.series[k].step !== "fixed"); return i == null ? -1 : i; }
  #unfixed(st) { return st.series.filter(x => x.step !== "fixed").length; }

  #whyNot(player, now) {
    if (this.ranking) return "The trial is closed.";
    if (now != null && this.endsAt != null && now > this.endsAt) return "The trial is closed.";
    if (player.isStuck()) return "Stuck players cannot act.";
    if (player.idle || !player.isActive()) return "Idle players cannot act.";
    return null;
  }

  /* Step 1, find: click one token of the current puzzle. The bug token moves the puzzle to
     step 2; any other clickable token is a wrong attempt. Blank tokens and bad indexes are
     refused and cost nothing. */
  click(player, tokenIndex, now = null) {
    const st = this.#mustState(player);
    const why = this.#whyNot(player, now);
    if (why) return { ok: false, reason: why };
    const i = this.#currentIndex(st);
    if (i < 0) return { ok: false, reason: "All 5 puzzles are fixed. Wait for the timer." };
    const cur = st.series[i], pz = PUZZLE_BY_ID.get(cur.id);
    if (cur.step !== "find") return { ok: false, reason: "Pick a fix." };
    if (!Number.isInteger(tokenIndex) || tokenIndex < 0 || tokenIndex >= pz.tokens.length || isBlank(pz.tokens[tokenIndex])) {
      return { ok: false, reason: "Click a piece of the code." };
    }
    if (tokenIndex === pz.bug) {
      cur.step = "fix";
      return { ok: true, found: true, wrong: cur.wrong };
    }
    cur.wrong += 1;
    return { ok: true, found: false, wrong: cur.wrong };
  }

  /* Step 2, fix: pick one of the 3 fixes, by its place in this player's shuffled order. The
     right one fixes the puzzle (the next one opens); a wrong one is a wrong attempt. */
  pickFix(player, choiceIndex, now = null) {
    const st = this.#mustState(player);
    const why = this.#whyNot(player, now);
    if (why) return { ok: false, reason: why };
    const i = this.#currentIndex(st);
    if (i < 0) return { ok: false, reason: "All 5 puzzles are fixed. Wait for the timer." };
    const cur = st.series[i], pz = PUZZLE_BY_ID.get(cur.id);
    if (cur.step !== "fix") return { ok: false, reason: "Find the bug first." };
    if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= cur.order.length) return { ok: false, reason: "No such fix." };
    if (cur.order[choiceIndex] === pz.correct) {
      cur.step = "fixed";
      return { ok: true, fixed: true, wrong: cur.wrong, why: pz.why };
    }
    cur.wrong += 1;
    return { ok: true, fixed: false, wrong: cur.wrong };
  }

  /* Skip: the current puzzle goes to the back of the queue and comes back after the others,
     keeping its step and wrong attempts. Costs nothing. Refused when it is the only unfixed one. */
  skip(player, now = null) {
    const st = this.#mustState(player);
    const why = this.#whyNot(player, now);
    if (why) return { ok: false, reason: why };
    const i = this.#currentIndex(st);
    if (i < 0) return { ok: false, reason: "All 5 puzzles are fixed. Wait for the timer." };
    if (this.#unfixed(st) < 2) return { ok: false, reason: "This is your last puzzle. Nothing to skip to." };
    st.queue = st.queue.filter(k => k !== i).concat([i]);
    return { ok: true, skipped: i + 1, next: this.#currentIndex(st) + 1 };
  }

  /* ----- scores ----- */
  playerScore(player) {
    const st = this.#state.get(player);
    if (!st) return 0;
    return st.series.reduce((s, x) => s + BugBashTrial.scorePuzzle(x.step === "fixed", x.wrong), 0) / st.series.length;
  }
  fixedCount(player) {
    const st = this.#state.get(player);
    return st ? st.series.filter(x => x.step === "fixed").length : 0;
  }
  /* Average of every team member's score (idle, bot and Stuck players included). */
  teamScore(team) {
    const ms = team.members;
    return ms.length ? ms.reduce((s, p) => s + this.playerScore(p), 0) / ms.length : 0;
  }
  teamFixed(team) { return team.members.reduce((s, p) => s + this.fixedCount(p), 0); }
  teamTotal(team) { return team.members.length * BUG_BASH.SERIES.length; }
  teamOf(player) { return this.#teams.get(player) || null; }

  /* The player's own puzzle, as the player may see it: no bug index, no correct choice. The 3
     fixes appear only in step 2, in this player's shuffled order. Why notes only for fixed ones. */
  viewFor(player) {
    const st = this.#state.get(player);
    if (!st) return null;
    const i = this.#currentIndex(st);
    const cur = i >= 0 ? st.series[i] : null;
    const pz = cur ? PUZZLE_BY_ID.get(cur.id) : null;
    return {
      puzzleNumber: i >= 0 ? i + 1 : st.series.length,
      canSkip: i >= 0 && this.#unfixed(st) > 1,
      totalPuzzles: st.series.length,
      finished: i < 0,
      puzzle: pz ? {
        language: pz.language,
        difficulty: pz.difficulty,
        tokens: pz.tokens.slice(),
        error: pz.error,
        step: cur.step,
        choices: cur.step === "fix" ? cur.order.map(k => pz.choices[k].label) : null,
        wrong: cur.wrong,
      } : null,
      fixedCount: this.fixedCount(player),
      notes: st.series.map((x, n) => (x.step === "fixed" ? { puzzleNumber: n + 1, language: PUZZLE_BY_ID.get(x.id).language, why: PUZZLE_BY_ID.get(x.id).why } : null)).filter(Boolean),
      score: Math.round(this.playerScore(player)),
    };
  }

  /* ----- bots (called from Bots.hooks only) ----- */

  /* Seeded time to solve puzzle n: easy 20 to 35 s, medium 30 to 50 s, hard 45 to 75 s (BUG_BASH.BOT_SECONDS). */
  #botDelayMs(player, n, id) {
    const [lo, hi] = BUG_BASH.BOT_SECONDS[PUZZLE_BY_ID.get(id).difficulty];
    return lo * 1000 + bugHash(this.#seed + "|delay|" + player.id + "|" + n) % ((hi - lo) * 1000 + 1);
  }
  /* Seeded wrong attempts on puzzle n: each of up to 2 happens with a 25 percent chance. */
  #botWrongs(player, n) {
    let w = 0;
    for (let k = 0; k < BUG_BASH.BOT_MAX_WRONG; k++) {
      if (bugHash(this.#seed + "|wrong|" + player.id + "|" + n + "|" + k) % 100 < BUG_BASH.BOT_WRONG_PERCENT) w += 1;
    }
    return w;
  }
  /* When this bot fixes its current puzzle (ms on the game clock), or Infinity. */
  botDueAt(player) {
    if (!player.isBot || this.ranking || player.isStuck() || player.idle) return Infinity;
    const st = this.#state.get(player);
    if (!st || st.botAt == null || this.#currentIndex(st) < 0) return Infinity;
    return st.botAt;
  }
  /* One bot action at time `at`: its seeded wrong attempts land, the puzzle is fixed, and the
     next puzzle gets its due time. */
  botAct(player, at = 0) {
    const st = this.#mustState(player);
    const i = this.#currentIndex(st);
    if (i < 0) return { ok: false, reason: "Nothing left to fix." };
    const cur = st.series[i];
    cur.wrong += this.#botWrongs(player, i);
    cur.step = "fixed";
    const next = this.#currentIndex(st);
    st.botAt = next >= 0 ? at + this.#botDelayMs(player, next, st.series[next].id) : null;
    return { ok: true, fixed: true, puzzleNumber: i + 1, wrong: cur.wrong };
  }

  /* Rank: team average score + light Focus influence; ties break random. */
  rank(round, teams) {
    return this.rankWithInfluence(round, teams, t => this.teamScore(t));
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
      startNow: this.#startNow,
      players: [...this.#state].map(([p, st]) => [p.id, {
        series: st.series.map(x => ({ id: x.id, order: x.order.slice(), step: x.step, wrong: x.wrong })),
        queue: st.queue.slice(),
        botAt: st.botAt,
      }]),
    };
  }

  static fromJSON(data, { rng, teams, byId }) {
    const t = new BugBashTrial(rng, { seed: Number.isInteger(data.seed) ? (data.seed >>> 0) : 0 });
    t.#started = !!data.started;
    t.#startNow = data.startNow || 0;
    for (const [pid, st] of data.players || []) {
      const p = byId.get(pid);
      if (!p) continue;
      const series = (st.series || []).map(x => ({ id: x.id, order: (x.order || [0, 1, 2]).slice(), step: x.step || "find", wrong: x.wrong || 0 }));
      t.#state.set(p, {
        series,
        queue: Array.isArray(st.queue) && st.queue.length === series.length ? st.queue.slice() : series.map((x, i) => i),   // saves before Skip: natural order
        botAt: st.botAt == null ? null : st.botAt,
      });
    }
    /* Player -> Team comes back from the teams themselves. */
    for (const team of teams) for (const p of team.members) if (t.#state.has(p)) t.#teams.set(p, team);
    return t;
  }
}

Trial.register("bugBash", BugBashTrial, "BugBashTrial");

export { BugBashTrial };
