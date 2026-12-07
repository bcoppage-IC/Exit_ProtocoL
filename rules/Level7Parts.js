/* Level 7 Graduation Gauntlet (rules framework; the six room puzzles live in Level7Puzzles.js).
   Every player runs the rooms alone, in order, at their own pace: Host intro (no puzzle), All Skate,
   Reception, Kitchen, Breakout Room, Wellness Room, High Tea (gives the keycard), Conference Room
   (the buzzer). Only the current room can be opened. A solved room must be settled: pay ROOM_COST
   from a stat the player picks (only a stat that stays at 0 or more after hearts cover it) and
   place the reward (REWARD_BASE minus REWARD_PER_MISTAKE per mistake, never below ROOM_COST) in a
   stat the player picks. After SKIP_AFTER_MISTAKES mistakes the room can be skipped: pay the cost,
   no reward. Pressing the buzzer (after rooms 1 to 6, before the deadline) finishes the player and
   decides the outcome at that moment: "win" if they pass the graduation checks, else "lose".
   A completed secret path replaces the graduation checks only at the buzzer. Anyone not finished
   when the 10:00 timer runs out finishes with "lose", even with a completed secret path. Wild cards hit every active, unfinished player at fixed times: JV (5
   pop-ups, one a trap whose fake close spawns 2 more; nothing else works while one is open) and B
   (scatter to another room, any open puzzle closes but keeps its progress, then a +2 or -2 coin
   the player must place before anything else). Finished players are ghosts (crown or halo).
   All random draws happen at start() from the seeded Rng; bots pace themselves from a pure hash
   of the saved seed (zero Rng draws). Rule code only. No screen code. Browser and Node. */
import { GAUNTLET } from "./gauntletData.js";
import { GauntletPuzzles } from "./Level7Puzzles.js";
import { Player } from "./Player.js";
import { Rng } from "./Rng.js";
import { Trial } from "./Trial.js";

/* Pure 32-bit FNV-1a + Murmur3 mix for bot pacing (no Math.random, no Rng draws). */
function gHash(str) {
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

const ROOMS = GAUNTLET.ROOMS;
const LAST = ROOMS.length - 1;                       // the Conference Room (buzzer)
const ROOM_INDEX = new Map(ROOMS.map((r, i) => [r.id, i]));
const MAP_ROOMS = ROOMS.filter(r => !r.intro).map(r => r.id);   // rooms on the floor map
const KEYS = Player.KEYS;

/* ----- the puzzle interface -----
   A room puzzle is a small class registered by kind. Each one:
     static create(rng, { roomId })  draws everything it needs from the seeded Rng (at trial start)
     open(now)                       optional: the room was opened (the Kitchen starts its flash)
     view(now)                       player-scoped view: never the answer
     answer(input, now)              -> { ok, correct, mistake } (ok false = refused, costs nothing;
                                     mistake false = a step forward that is not a mistake)
     botMove(wrong)                  internal rules path for bots: the next wrong or right input
     note()                          optional: the clue shown once solved
     botSolve()                      marks it solved (the placeholder's bot path)
     nextDeadline()                  its own next deadline on Game's clock, or null (optional)
     tick(now)                       reacts to its deadlines (optional)
     get solved
     toJSON(), static fromJSON(data)
   ROOM_PUZZLES maps each puzzle room to its kind. The placeholder stays registered for older saves. */
class PlaceholderPuzzle {
  #correct = 0;
  #solved = false;
  static get kind() { return "placeholder"; }
  static create(rng, { roomId } = {}) {
    const p = new PlaceholderPuzzle();
    p.roomId = roomId || null;
    p.#correct = Math.floor(rng() * GAUNTLET.PLACEHOLDER_OPTIONS.length);
    return p;
  }
  get solved() { return this.#solved; }
  view() {
    return { kind: "placeholder", prompt: "Placeholder puzzle: pick the right symbol.", options: GAUNTLET.PLACEHOLDER_OPTIONS.slice(), solved: this.#solved };
  }
  answer(input) {
    if (this.#solved) return { ok: false, reason: "Already solved." };
    if (!Number.isInteger(input) || input < 0 || input >= GAUNTLET.PLACEHOLDER_OPTIONS.length) return { ok: false, reason: "Pick one of the options." };
    const correct = input === this.#correct;
    if (correct) this.#solved = true;
    return { ok: true, correct };
  }
  botSolve() { this.#solved = true; }
  nextDeadline() { return null; }
  tick() { return []; }
  toJSON() { return { kind: "placeholder", roomId: this.roomId, correct: this.#correct, solved: this.#solved }; }
  static fromJSON(d) {
    const p = new PlaceholderPuzzle();
    p.roomId = d.roomId || null;
    p.#correct = Number.isInteger(d.correct) ? d.correct : 0;
    p.#solved = !!d.solved;
    return p;
  }
}
const PUZZLE_KINDS = { placeholder: PlaceholderPuzzle, ...GauntletPuzzles.KINDS };
const ROOM_PUZZLES = { ...GauntletPuzzles.ROOMS };
const puzzleFromJSON = d => (PUZZLE_KINDS[d && d.kind] || PlaceholderPuzzle).fromJSON(d || {});

class GauntletTrial extends Trial {
  #seed;
  #started = false;
  #closed = false;
  #startNow = 0;
  #jvFired = false;
  #bFired = false;
  #profile = null;            // bot profile override (balance reports); null = GAUNTLET.BOT_PROFILE
  #state = new Map();         // Player -> per-player state (see #fresh)

  constructor(rng, { seed = null } = {}) {
    super(rng);
    this.#seed = Number.isInteger(seed) ? (seed >>> 0) : (Rng.canSave(rng) ? (rng.getState() >>> 0) : 0);
  }

  get kind() { return "gauntlet"; }
  get seed() { return this.#seed; }
  get started() { return this.#started; }
  get closed() { return this.#closed; }
  get endsAt() { return this.#started ? this.#startNow + GAUNTLET.LEVEL_SECONDS * 1000 : null; }
  get jvAt() { return this.#started ? this.#startNow + GAUNTLET.JV_AT_SECONDS * 1000 : null; }
  get bAt() { return this.#started ? this.#startNow + GAUNTLET.B_AT_SECONDS * 1000 : null; }
  static get LEVEL_SECONDS() { return GAUNTLET.LEVEL_SECONDS; }
  static get ROOMS() { return ROOMS.map(r => ({ ...r })); }
  static get PUZZLE_KINDS() { return PUZZLE_KINDS; }
  static get ROOM_PUZZLES() { return ROOM_PUZZLES; }
  static registerPuzzle(kind, C) { PUZZLE_KINDS[kind] = C; }
  /* Reward for a solved room: REWARD_BASE minus REWARD_PER_MISTAKE per mistake, never below ROOM_COST. */
  static reward(mistakes) {
    return Math.max(GAUNTLET.ROOM_COST, GAUNTLET.REWARD_BASE - GAUNTLET.REWARD_PER_MISTAKE * mistakes);
  }
  /* The next wild card still to fire, or null (for Game's catch-up order). */
  get wildPendingAt() {
    if (!this.#started || this.#closed) return null;
    if (!this.#jvFired) return this.jvAt;
    if (!this.#bFired) return this.bAt;
    return null;
  }
  /* Pure read: earliest pending puzzle deadline among active, unfinished human players, or null. */
  nextPuzzleDeadline(now = null) {
    if (!this.#started || this.#closed) return null;
    let best = null;
    for (const [p, st] of this.#state) {
      if (p.isBot || st.finished || st.pending != null || p.isStuck() || !p.isActive()) continue;
      const pz = st.puzzles[st.cur];
      if (!pz || typeof pz.nextDeadline !== "function") continue;
      const at = pz.nextDeadline(now);
      if (typeof at !== "number" || !Number.isFinite(at)) continue;
      if (!best || at < best.at) {
        const reason = pz.constructor && pz.constructor.kind === "eavesdrop" ? "kitchenFlash" : "gauntletPuzzle";
        best = { at, reason };
      }
    }
    return best;
  }
  setBotProfile(name) { this.#profile = GAUNTLET.BOT_PROFILES[name] ? name : null; }

  /* Called by Game when the Gauntlet opens (everyone has locked their final points). For every
     player: the six room puzzles, which JV pop-up is the trap and which of its buttons is fake,
     the B scatter pick, and the coin side, all from the seeded Rng, in team then member order. */
  start(teams, now = 0) {
    if (this.#started) throw new Error("The Gauntlet already started.");
    this.#started = true;
    this.#startNow = now;
    for (const team of teams) {
      for (const p of team.members) {
        const puzzles = {};
        for (let i = 1; i < LAST; i++) {
          const kind = ROOM_PUZZLES[ROOMS[i].id] || "placeholder";
          puzzles[i] = (PUZZLE_KINDS[kind] || PlaceholderPuzzle).create(this.rng, { roomId: ROOMS[i].id });
        }
        const trapIndex = Math.floor(this.rng() * GAUNTLET.POPUPS.length);
        const fakeTarget = GAUNTLET.POPUP_TARGETS[Math.floor(this.rng() * GAUNTLET.POPUP_TARGETS.length)];
        const scatterPick = this.rng();
        const coin = this.rng() < 0.5 ? GAUNTLET.COIN_POINTS : -GAUNTLET.COIN_POINTS;
        const st = this.#fresh(puzzles, { trapIndex, fakeTarget, scatterPick, coin });
        if (p.isBot) st.bot = { at: now + this.#roomMs(p, 1), popupAt: null, coinAt: null };
        this.#state.set(p, st);
      }
    }
  }
  #fresh(puzzles, wild) {
    return {
      cur: 1,
      rooms: ROOMS.map((r, i) => ({ status: i === 0 ? "settled" : i === 1 ? "available" : "locked", mistakes: 0, opened: false })),
      puzzles, pending: null, keycard: false,
      finished: false, finishedAt: null, outcome: null, ghostRoom: null, byBuzzer: false,
      popups: [], trapId: null, popupSeq: 0, jv: false, b: false, scatter: null, coin: null,
      wild, bot: null,
    };
  }

  #st(player) {
    const st = this.#state.get(player);
    if (!this.#started || !st) throw new Error("Player is not in the Gauntlet (start it first).");
    return st;
  }
  /* Why this player cannot act right now (null = they can). blockers: also pop-ups and the coin. */
  #whyNot(player, st, now, blockers = true) {
    if (this.#closed) return "The Gauntlet is over.";
    if (now != null && now > this.endsAt) return "Time is up.";
    if (st.finished) return "You already finished.";
    if (player.isStuck()) return "Stuck players cannot act.";
    if (player.idle || !player.isActive()) return "Idle players cannot act.";
    if (blockers && st.popups.length) return "Close the pop-ups first.";
    if (blockers && st.coin != null) return "Place the coin flip first.";
    return null;
  }
  #advance(st) {
    st.rooms[st.cur].opened = false;
    st.cur = Math.min(LAST, st.cur + 1);
    if (st.rooms[st.cur].status === "locked") st.rooms[st.cur].status = "available";
    st.pending = null;
  }
  /* Can this stat pay n points (hearts cover a shortfall at the usual rate) and stay at 0 or more? */
  static #canPay(p, k, n) { return p.attr(k) + Math.floor(p.heartCount() / p.rate(k)) >= n; }
  static #room(p, k) { return Math.max(0, p.max(k) - p.attr(k)); }
  /* Pay n points from stat k (hearts cover the shortfall). If no stat can pay n, the cost is waived. */
  static #pay(p, k, n) {
    if (!KEYS.some(x => GauntletTrial.#canPay(p, x, n))) return { ok: true, paid: 0, waived: true };
    if (!GauntletTrial.#canPay(p, k, n)) return { ok: false, reason: "That stat cannot pay " + n + " (even with hearts). Pick another." };
    p.lose(k, n);
    return { ok: true, paid: n, waived: false };
  }
  /* Place n points in stat k, within its max. If some stat has room for all n, k must too. */
  static #placeWhy(p, k, n) {
    const room = GauntletTrial.#room(p, k);
    if (room >= n) return null;
    if (KEYS.some(x => GauntletTrial.#room(p, x) >= n)) return "Not enough room there for " + n + ". Pick another stat.";
    if (room === 0 && KEYS.some(x => GauntletTrial.#room(p, x) > 0)) return "That stat is full. Pick another.";
    return null;
  }

  /* ----- player actions (Game passes the tick-safe time) ----- */
  openRoom(player, roomId, now = null) {
    const st = this.#st(player);
    const why = this.#whyNot(player, st, now);
    if (why) return { ok: false, reason: why };
    const idx = ROOM_INDEX.get(roomId);
    if (idx == null) return { ok: false, reason: "No such room." };
    if (st.pending != null) return { ok: false, reason: "Settle " + ROOMS[st.pending].name + " first." };
    if (idx !== st.cur) return { ok: false, reason: "Only your current room can be opened: " + ROOMS[st.cur].name + "." };
    st.rooms[idx].opened = true;
    if (st.rooms[idx].status === "available") st.rooms[idx].status = "open";
    const pz = st.puzzles[idx];
    if (pz && pz.open && st.pending == null) pz.open(now);
    return { ok: true, roomId, buzzer: !!ROOMS[idx].buzzer };
  }
  answer(player, input, now = null) {
    const st = this.#st(player);
    const why = this.#whyNot(player, st, now);
    if (why) return { ok: false, reason: why };
    const room = st.rooms[st.cur], puzzle = st.puzzles[st.cur];
    if (!puzzle) return { ok: false, reason: "This room has no puzzle." };
    if (!room.opened) return { ok: false, reason: "Open the room first." };
    if (st.pending != null) return { ok: false, reason: "Settle this room first." };
    const r = puzzle.answer(input, now);
    if (!r.ok) return r;
    const mistake = !r.correct && r.mistake !== false;
    if (r.correct) { room.status = "solved"; st.pending = st.cur; }
    else if (mistake) room.mistakes += 1;
    const { ok, correct, mistake: _m, ...more } = r;
    return { ...more, ok: true, correct: r.correct, mistake, mistakes: room.mistakes, canSkip: !r.correct && room.mistakes >= GAUNTLET.SKIP_AFTER_MISTAKES };
  }
  settle(player, payStat, rewardStat, now = null) {
    const st = this.#st(player);
    const why = this.#whyNot(player, st, now);
    if (why) return { ok: false, reason: why };
    if (st.pending == null) return { ok: false, reason: "Solve the room first." };
    if (!KEYS.includes(payStat) || !KEYS.includes(rewardStat)) return { ok: false, reason: "Pick a stat to pay from and a stat for the reward." };
    const idx = st.pending, room = st.rooms[idx];
    const reward = GauntletTrial.reward(room.mistakes);
    const cost = GAUNTLET.ROOM_COST;
    const canAny = KEYS.some(x => GauntletTrial.#canPay(player, x, cost));
    if (canAny && !GauntletTrial.#canPay(player, payStat, cost)) return { ok: false, reason: "That stat cannot pay " + cost + " (even with hearts). Pick another." };
    /* The reward lands after the cost is paid: check each stat's room as it will be then. */
    const attrAfter = k => (canAny && k === payStat ? Math.max(0, player.attr(k) - cost) : player.attr(k));
    const roomAfter = k => Math.max(0, player.max(k) - attrAfter(k));
    if (roomAfter(rewardStat) < reward) {
      if (KEYS.some(k => roomAfter(k) >= reward)) return { ok: false, reason: "Not enough room there for " + reward + ". Pick another stat." };
      if (roomAfter(rewardStat) === 0 && KEYS.some(k => roomAfter(k) > 0)) return { ok: false, reason: "That stat is full. Pick another." };
    }
    const pay = GauntletTrial.#pay(player, payStat, GAUNTLET.ROOM_COST);
    if (!pay.ok) return pay;
    const placed = Math.min(reward, GauntletTrial.#room(player, rewardStat));
    if (placed > 0) player.gainPoints(rewardStat, placed);
    room.status = "settled";
    if (ROOMS[idx].keycard) st.keycard = true;
    this.#advance(st);
    return { ok: true, roomId: ROOMS[idx].id, paid: pay.paid, waived: pay.waived, reward, placed, keycard: st.keycard, next: ROOMS[st.cur].id };
  }
  skip(player, payStat, now = null) {
    const st = this.#st(player);
    const why = this.#whyNot(player, st, now);
    if (why) return { ok: false, reason: why };
    const idx = st.cur, room = st.rooms[idx];
    if (!st.puzzles[idx]) return { ok: false, reason: "This room cannot be skipped." };
    if (st.pending != null) return { ok: false, reason: "This room is solved: settle it." };
    if (room.mistakes < GAUNTLET.SKIP_AFTER_MISTAKES) return { ok: false, reason: "Skip opens after " + GAUNTLET.SKIP_AFTER_MISTAKES + " mistakes in this room." };
    if (!KEYS.includes(payStat)) return { ok: false, reason: "Pick a stat to pay from." };
    const pay = GauntletTrial.#pay(player, payStat, GAUNTLET.ROOM_COST);
    if (!pay.ok) return pay;
    room.status = "skipped";
    if (ROOMS[idx].keycard) st.keycard = true;
    this.#advance(st);
    return { ok: true, roomId: ROOMS[idx].id, paid: pay.paid, waived: pay.waived, reward: 0, keycard: st.keycard, next: ROOMS[st.cur].id };
  }
  /* The buzzer: Conference Room, opened, rooms 1 to 6 done, before the deadline. Decides the outcome now. */
  pressBuzzer(player, now = null) {
    const st = this.#st(player);
    const why = this.#whyNot(player, st, now);
    if (why) return { ok: false, reason: why };
    if (st.cur !== LAST) return { ok: false, reason: "The buzzer is in the Conference Room, after the other rooms." };
    if (!st.rooms[LAST].opened) return { ok: false, reason: "Open the Conference Room first." };
    if (!st.rooms.slice(1, LAST).every(r => r.status === "settled" || r.status === "skipped")) return { ok: false, reason: "Finish the other rooms first." };
    this.#finish(player, st, now, player.pathDone || player.graduates() ? "win" : "lose", "conf");
    return { ok: true, outcome: st.outcome };
  }
  #finish(player, st, now, outcome, room) {
    st.finished = true;
    st.finishedAt = now;
    st.byBuzzer = room === "conf";
    st.outcome = outcome;   // a completed secret path counts only at the buzzer (pressBuzzer); a timeout always loses
    if (room === "conf") st.rooms[LAST].status = "settled";
    st.ghostRoom = room || ROOMS[st.cur].id;
    st.popups = []; st.trapId = null; st.coin = null;
  }
  closePopup(player, popupId, targetId, now = null) {
    const st = this.#st(player);
    const why = this.#whyNot(player, st, now, false);
    if (why) return { ok: false, reason: why };
    const i = st.popups.findIndex(x => x.id === popupId);
    if (i < 0) return { ok: false, reason: "No such pop-up." };
    if (!GAUNTLET.POPUP_TARGETS.includes(targetId)) return { ok: false, reason: "No such button." };
    if (popupId === st.trapId && targetId === st.wild.fakeTarget) {
      for (let k = 0; k < GAUNTLET.TRAP_SPAWNS; k++) this.#spawnPopup(st, (st.popupSeq + k) % GAUNTLET.POPUPS.length);
      return { ok: true, closed: false, spawned: GAUNTLET.TRAP_SPAWNS, open: st.popups.length };
    }
    st.popups.splice(i, 1);
    if (popupId === st.trapId) st.trapId = null;
    return { ok: true, closed: true, spawned: 0, open: st.popups.length };
  }
  #spawnPopup(st, kindIndex) {
    st.popupSeq += 1;
    const p = GAUNTLET.POPUPS[kindIndex];
    const pop = { id: "pop" + st.popupSeq, kind: p.kind, title: p.title };
    st.popups.push(pop);
    return pop;
  }
  /* The coin flip: +2 lands in the stat (within its max), -2 is paid from it (hearts cover; it must stay at 0 or more). */
  applyCoin(player, stat, now = null) {
    const st = this.#st(player);
    const why = this.#whyNot(player, st, now, false);
    if (why) return { ok: false, reason: why };
    if (st.popups.length) return { ok: false, reason: "Close the pop-ups first." };
    if (st.coin == null) return { ok: false, reason: "No coin flip to place." };
    if (!KEYS.includes(stat)) return { ok: false, reason: "Pick a stat." };
    const n = Math.abs(st.coin);
    let applied;
    if (st.coin > 0) {
      const w = GauntletTrial.#placeWhy(player, stat, n);
      if (w) return { ok: false, reason: w };
      applied = Math.min(n, GauntletTrial.#room(player, stat));
      if (applied > 0) player.gainPoints(stat, applied);
    } else {
      if (KEYS.some(x => GauntletTrial.#canPay(player, x, n))) {
        if (!GauntletTrial.#canPay(player, stat, n)) return { ok: false, reason: "That stat cannot lose " + n + " (even with hearts). Pick another." };
        player.lose(stat, n);
        applied = -n;
      } else {
        const take = Math.min(n, GauntletTrial.#maxPayable(player, stat));   // nobody can pay it all: take what this stat can
        if (take > 0) player.lose(stat, take);
        applied = -take;
      }
    }
    st.coin = null;
    return { ok: true, stat, applied };
  }
  static #maxPayable(p, k) { return Math.max(0, p.attr(k) + Math.floor(p.heartCount() / p.rate(k))); }
  /* Ghosts: a finished player reports the room they drift into (shown in the public ghost list). */
  ghostRoom(player, roomId) {
    const st = this.#st(player);
    if (!st.finished) return { ok: false, reason: "Only finished players are ghosts." };
    if (!MAP_ROOMS.includes(roomId)) return { ok: false, reason: "No such room." };
    st.ghostRoom = roomId;
    return { ok: true, roomId };
  }

  /* ----- wild cards (Game fires them in time order from its tick path) ----- */
  fireWild(at) {
    if (!this.#started || this.#closed) return null;
    if (!this.#jvFired && at >= this.jvAt) { this.#jvFired = true; this.#each(at, (p, st) => this.#jv(p, st, at)); return "jv"; }
    if (!this.#bFired && at >= this.bAt) { this.#bFired = true; this.#each(at, (p, st) => this.#b(p, st, at)); return "b"; }
    return null;
  }
  #each(at, fn) {
    for (const [p, st] of this.#state) {
      if (st.finished || p.isStuck() || p.idle || !p.isActive()) continue;
      fn(p, st);
    }
  }
  #jv(p, st, at) {
    st.jv = true;
    for (let k = 0; k < GAUNTLET.POPUPS.length; k++) {
      const pop = this.#spawnPopup(st, k);
      if (k === st.wild.trapIndex) st.trapId = pop.id;
    }
    if (st.bot) st.bot.popupAt = at + this.#botMs(p, "popup", st.popupSeq);
  }
  #b(p, st, at) {
    st.b = true;
    const here = ROOMS[st.cur].id;
    const others = MAP_ROOMS.filter(r => r !== here);
    st.scatter = others[Math.min(others.length - 1, Math.floor(st.wild.scatterPick * others.length))];
    st.rooms[st.cur].opened = false;                      // an open puzzle closes, progress and mistakes kept
    if (st.rooms[st.cur].status === "open") st.rooms[st.cur].status = "available";
    st.coin = st.wild.coin;
    if (st.bot) st.bot.coinAt = at + this.#botMs(p, "coin", 0);
  }

  /* Timer ran out: anyone not finished finishes with "lose" (a completed secret path does not save them). */
  close(now) {
    if (this.#closed) return;
    for (const [p, st] of this.#state) if (!st.finished) this.#finish(p, st, now, "lose", null);
    this.#closed = true;
  }
  outcomeFor(player) { const st = this.#state.get(player); return st ? st.outcome : null; }
  finished(player) { const st = this.#state.get(player); return !!(st && st.finished); }
  byBuzzer(player) { const st = this.#state.get(player); return !!(st && st.byBuzzer); }
  ghosts() {
    const out = [];
    for (const [p, st] of this.#state) if (st.finished) out.push({ name: p.name, room: st.ghostRoom, mark: st.outcome === "win" ? "crown" : "halo" });
    return out;
  }

  /* Player-scoped view: only this player's own progress. Never answers, the trap, or bot flags.
     now: Game's clock (the Kitchen shows only the word flashing right now). notes: the clues of
     solved rooms (the Watcher's message, the sharpened board note). */
  viewFor(player, now = null) {
    const st = this.#state.get(player);
    if (!st) return null;
    const idx = st.cur, room = st.rooms[idx];
    const puzzle = st.puzzles[idx];
    const pendingRoom = st.pending != null ? st.rooms[st.pending] : null;
    return {
      currentRoom: ROOMS[idx].id,
      currentRoomName: ROOMS[idx].name,
      rooms: ROOMS.map((r, i) => ({ id: r.id, name: r.name, status: st.rooms[i].status, mistakes: st.rooms[i].mistakes })),
      roomOpen: room.opened,
      puzzle: room.opened && puzzle && st.pending == null && !st.finished ? puzzle.view(now) : null,
      notes: ROOMS.map((r, i) => (st.puzzles[i] && st.puzzles[i].solved && st.puzzles[i].note ? { roomId: r.id, ...st.puzzles[i].note() } : null)).filter(Boolean),
      mistakes: room.mistakes,
      canSkip: !!puzzle && st.pending == null && room.mistakes >= GAUNTLET.SKIP_AFTER_MISTAKES,
      pendingSettle: pendingRoom ? { roomId: ROOMS[st.pending].id, cost: GAUNTLET.ROOM_COST, reward: GauntletTrial.reward(pendingRoom.mistakes) } : null,
      buzzerReady: idx === LAST && room.opened && !st.finished,
      popups: st.popups.map(x => ({ id: x.id, kind: x.kind, title: x.title, targets: GAUNTLET.POPUP_TARGETS.slice() })),
      scatter: st.scatter,
      coin: st.coin,
      keycard: st.keycard,
      finished: st.finished,
      outcome: st.finished ? st.outcome : null,
      ghostRoom: st.finished ? st.ghostRoom : null,
    };
  }

  /* ----- bots (called from Bots.hooks only) ----- */
  #prof() { return GAUNTLET.BOT_PROFILES[this.#profile || GAUNTLET.BOT_PROFILE] || GAUNTLET.BOT_PROFILES.typical; }
  #span(range, h) { return range[0] * 1000 + h % ((range[1] - range[0]) * 1000 + 1); }
  #roomMs(p, idx) { return this.#span(this.#prof().roomSeconds, gHash(this.#seed + "|room|" + p.id + "|" + idx)); }
  #botMs(p, what, n) {
    const pr = this.#prof();
    return this.#span(what === "coin" ? pr.coinSeconds : pr.popupSeconds, gHash(this.#seed + "|" + what + "|" + p.id + "|" + n));
  }
  #pct(p, what, n) { return gHash(this.#seed + "|" + what + "|" + p.id + "|" + n) % 100; }
  /* When this bot acts next (ms on Game's clock), or Infinity. Pop-ups first, then the coin, then rooms. */
  botDueAt(player) {
    if (!player.isBot || this.#closed) return Infinity;
    const st = this.#state.get(player);
    if (!st || !st.bot || st.finished) return Infinity;
    if (st.popups.length) return st.bot.popupAt == null ? Infinity : st.bot.popupAt;
    if (st.coin != null) return st.bot.coinAt == null ? Infinity : st.bot.coinAt;
    return st.bot.at;
  }
  /* Pay from the largest surplus over 2 that can pay; reward the largest gap below 2, else the
     lowest stat with room (ties: the usual stat order). */
  #botPayStat(p) {
    const ok = KEYS.filter(k => GauntletTrial.#canPay(p, k, GAUNTLET.ROOM_COST));
    const pool = ok.length ? ok : KEYS;
    return pool.reduce((m, k) => (p.attr(k) - Player.GRAD_MIN > p.attr(m) - Player.GRAD_MIN ? k : m), pool[0]);
  }
  #botRewardStat(p, n) {
    const open = KEYS.filter(k => GauntletTrial.#room(p, k) >= n);
    const pool = open.length ? open : KEYS.filter(k => GauntletTrial.#room(p, k) > 0);
    if (!pool.length) return KEYS[0];
    return pool.reduce((m, k) => (p.attr(k) < p.attr(m) ? k : m), pool[0]);
  }
  botAct(player, at = 0) {
    const st = this.#st(player);
    if (st.popups.length) {
      const pop = st.popups[0];
      const n = st.popupSeq + st.popups.length;
      const fake = pop.id === st.trapId && this.#pct(player, "trap", n) < this.#prof().trapPercent;
      const target = fake ? st.wild.fakeTarget : GAUNTLET.POPUP_TARGETS.find(t => t !== st.wild.fakeTarget);
      const r = this.closePopup(player, pop.id, target, at);
      st.bot.popupAt = st.popups.length ? at + this.#botMs(player, "popup", n) : null;
      if (!st.popups.length && st.bot.at < at) st.bot.at = at;
      return r;
    }
    if (st.coin != null) {
      const stat = st.coin > 0 ? this.#botRewardStat(player, st.coin) : this.#botPayStat(player);
      const r = this.applyCoin(player, stat, at);
      if (!r.ok) {   // that stat could not take it: try every stat in order
        for (const k of KEYS) { if (this.applyCoin(player, k, at).ok) break; }
      }
      st.bot.coinAt = null;
      if (st.bot.at < at) st.bot.at = at;
      return r;
    }
    const idx = st.cur;
    this.openRoom(player, ROOMS[idx].id, at);
    if (idx === LAST) {
      const r = this.pressBuzzer(player, at);
      st.bot.at = Infinity;
      return r;
    }
    const pr = this.#prof();
    let m = 0;
    while (m < GAUNTLET.BOT_MAX_MISTAKES && this.#pct(player, "miss|" + idx, m) < pr.mistakePercent) m += 1;
    const room = st.rooms[idx];
    let r;
    if (m >= GAUNTLET.SKIP_AFTER_MISTAKES && this.#pct(player, "skip", idx) < pr.skipPercent) {
      while (room.mistakes < GAUNTLET.SKIP_AFTER_MISTAKES && this.#botTry(player, st, idx, true, at)) { /* wrong attempts */ }
      r = this.skip(player, this.#botPayStat(player), at);
    } else {
      while (room.mistakes < m && this.#botTry(player, st, idx, true, at)) { /* wrong attempts */ }
      for (let g = 0; g < 60 && st.pending == null; g++) if (!this.#botTry(player, st, idx, false, at)) break;
      r = this.settle(player, this.#botPayStat(player), this.#botRewardStat(player, GauntletTrial.reward(m)), at);
      if (!r.ok) {   // the picks did not fit: try every pay and reward stat in order
        outer: for (const a of KEYS) for (const b of KEYS) { r = this.settle(player, a, b, at); if (r.ok) break outer; }
      }
    }
    st.bot.at = at + this.#roomMs(player, st.cur);
    return r;
  }

  /* One bot attempt through the same answer path players use. A wrong attempt plays inputs until
     the room counts one more mistake (High Tea: down a wrong branch until it loops); a right one
     plays the next correct input. The input comes from the puzzle's internal rules path (botMove),
     never from a player view. Returns false if the puzzle refused (stop). */
  #botTry(player, st, idx, wrong, at) {
    const pz = st.puzzles[idx], room = st.rooms[idx];
    if (!pz.botMove) { if (!wrong) { pz.botSolve(); room.status = "solved"; st.pending = idx; } else room.mistakes += 1; return true; }
    const before = room.mistakes;
    for (let g = 0; g < 30; g++) {
      const r = this.answer(player, pz.botMove(wrong), at);
      if (!r.ok) return false;
      if (wrong ? room.mistakes > before : true) return true;
    }
    return false;
  }

  /* No team ranking: the Gauntlet decides each player's outcome. */
  rank() { return []; }

  toJSON() {
    return {
      ...super.toJSON(),
      seed: this.#seed, started: this.#started, closed: this.#closed, startNow: this.#startNow,
      jvFired: this.#jvFired, bFired: this.#bFired, profile: this.#profile,
      players: [...this.#state].map(([p, st]) => [p.id, {
        cur: st.cur,
        rooms: st.rooms.map(r => ({ ...r })),
        puzzles: Object.fromEntries(Object.entries(st.puzzles).map(([k, z]) => [k, z.toJSON()])),
        pending: st.pending, keycard: st.keycard,
        finished: st.finished, finishedAt: st.finishedAt, outcome: st.outcome, ghostRoom: st.ghostRoom, byBuzzer: st.byBuzzer,
        popups: st.popups.map(x => ({ ...x })), trapId: st.trapId, popupSeq: st.popupSeq,
        jv: st.jv, b: st.b, scatter: st.scatter, coin: st.coin,
        wild: { ...st.wild },
        bot: st.bot ? { at: st.bot.at === Infinity ? null : st.bot.at, popupAt: st.bot.popupAt, coinAt: st.bot.coinAt } : null,
      }]),
    };
  }
  static fromJSON(data, { rng, byId }) {
    const t = new GauntletTrial(rng, { seed: Number.isInteger(data.seed) ? (data.seed >>> 0) : 0 });
    t.#started = !!data.started;
    t.#closed = !!data.closed;
    t.#startNow = data.startNow || 0;
    t.#jvFired = !!data.jvFired;
    t.#bFired = !!data.bFired;
    t.#profile = data.profile || null;
    for (const [pid, d] of data.players || []) {
      const p = byId.get(pid);
      if (!p) continue;
      const puzzles = {};
      for (const [k, z] of Object.entries(d.puzzles || {})) puzzles[k] = puzzleFromJSON(z);
      const st = t.#fresh(puzzles, { ...(d.wild || { trapIndex: 0, fakeTarget: GAUNTLET.POPUP_TARGETS[0], scatterPick: 0, coin: GAUNTLET.COIN_POINTS }) });
      Object.assign(st, {
        cur: d.cur || 1,
        rooms: Array.isArray(d.rooms) && d.rooms.length === ROOMS.length ? d.rooms.map(r => ({ ...r })) : st.rooms,
        pending: d.pending == null ? null : d.pending, keycard: !!d.keycard,
        finished: !!d.finished, finishedAt: d.finishedAt == null ? null : d.finishedAt, outcome: d.outcome || null, ghostRoom: d.ghostRoom || null, byBuzzer: !!d.byBuzzer,
        popups: (d.popups || []).map(x => ({ ...x })), trapId: d.trapId || null, popupSeq: d.popupSeq || 0,
        jv: !!d.jv, b: !!d.b, scatter: d.scatter || null, coin: d.coin == null ? null : d.coin,
        bot: d.bot ? { at: d.bot.at == null ? Infinity : d.bot.at, popupAt: d.bot.popupAt == null ? null : d.bot.popupAt, coinAt: d.bot.coinAt == null ? null : d.bot.coinAt } : null,
      });
      t.#state.set(p, st);
    }
    return t;
  }
}

Trial.register("gauntlet", GauntletTrial, "GauntletTrial");

export { GauntletTrial };
