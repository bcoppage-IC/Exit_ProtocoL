/* Level 5 Blind Build: one teammate is the client and sees the target page settings; the other
   teammates are builders and each own one page section (header, hero, form, footer). Every section
   has a color, alignment, and size slider (0 to 250, starting at 125). The client never touches sliders;
   they send distance-word hints ("correct", "very close", "close", "off", "far", "way off"), one
   per 2 s, that say how far a slider is from its target but never the direction or the target.
   The client may also ask for a trend on a hinted slider ("closer", "further", "steady"), which
   the trial computes against that slider's distance at its last hint; it still never says which
   way to move. At 90 s the client changes their mind: one target jumps at least 60, once per team.
   Team score = average slider score (full within 3, zero at 50, even drop between) across the
   team's sections and settings, plus light influence; ties break random. The trial runs the full
   150 s and never closes early. Bots act through Bots.hooks only; bot pacing and mistakes come
   from a pure hash of the saved seed, so they cost zero Rng draws (the twist draw excepted).
   Rule code only. No screen code. Works in the browser and in Node. */
import { BLIND_BUILD } from "./blindBuildData.js";
import { Rng } from "./Rng.js";
import { Trial } from "./Trial.js";

/* Pure 32-bit FNV-1a + Murmur3 mix for bot pacing (no Math.random, no Rng draws). */
function bbHash(str) {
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

class BlindBuildTrial extends Trial {
  #seed;
  #started = false;
  #startNow = 0;
  #twistDeadline = null;
  #teams = new Map();   // Player -> Team
  #state = new Map();   // Team -> { clientId, sections: Map(id -> section), feed, lastHintAt, lastDist, twistFired, twistPick }
  #moves = new Map();   // bot builder Player -> { at, setting, count }

  constructor(rng, { seed = null } = {}) {
    super(rng);
    this.#seed = Number.isInteger(seed) ? (seed >>> 0) : (Rng.canSave(rng) ? (rng.getState() >>> 0) : 0);
  }

  get kind() { return "blindBuild"; }
  get seed() { return this.#seed; }
  get started() { return this.#started; }
  get twistDeadline() { return this.#twistDeadline; }
  /* The trial deadline on the game clock (start + 150 s), or null before start. */
  get endsAt() { return this.#started ? this.#startNow + BLIND_BUILD.TRIAL_SECONDS * 1000 : null; }
  /* The twist deadline while any team has not fired yet, else null (for bot catch-up order). */
  get twistPendingAt() {
    if (!this.#started || this.#twistDeadline == null || this.ranking) return null;
    for (const [, st] of this.#state) if (!st.twistFired) return this.#twistDeadline;
    return null;
  }
  static get TRIAL_SECONDS() { return BLIND_BUILD.TRIAL_SECONDS; }
  static get MAX_SCORE() { return 100; }

  /* The hint word for a distance: never the direction and never the target value. */
  static wordFor(d) {
    for (const [max, word] of BLIND_BUILD.HINT_WORDS) if (d <= max) return word;
    return "way off";
  }

  /* One slider's score: 100 within SCORE_FULL_WITHIN, 0 at SCORE_ZERO_AT or more, even drop between. */
  static scoreSlider(value, target) {
    const d = Math.abs(value - target);
    if (d <= BLIND_BUILD.SCORE_FULL_WITHIN) return 100;
    if (d >= BLIND_BUILD.SCORE_ZERO_AT) return 0;
    return Math.round(100 * (BLIND_BUILD.SCORE_ZERO_AT - d) / (BLIND_BUILD.SCORE_ZERO_AT - BLIND_BUILD.SCORE_FULL_WITHIN));
  }

  /* Called by Game when the trial step opens. Picks one client per team from active teammates when
     any exist (else all members) by seeded Rng, deals the sections to the builders (header and hero
     always; a team of 4 adds form or footer by seeded Rng; a team of 5 gets all four), and draws
     every target evenly across the allowed ranges (at least MIN_TARGET_GAP from the start value). */
  start(teams, now = 0) {
    if (this.#started) throw new Error("Blind Build already started.");
    /* One client plus one builder per section: a bigger team would overwrite a builder's section. */
    const maxMembers = BLIND_BUILD.SECTIONS.length + 1;
    for (const team of teams) {
      if (team.members.length > maxMembers) {
        throw new Error("Blind Build: a team can have at most " + maxMembers + " members (" + team.name + " has " + team.members.length + ").");
      }
    }
    this.#started = true;
    this.#startNow = now;
    this.#twistDeadline = now + BLIND_BUILD.TWIST_AFTER_SECONDS * 1000;
    const picks = BLIND_BUILD.SECTIONS;
    for (const team of teams) {
      const members = team.members;
      const active = team.active();
      const pool = active.length ? active : members;
      const client = pool[Math.floor(this.rng() * pool.length)];
      const builders = members.filter(p => p !== client);
      const sections = new Map();
      let third = null;
      builders.forEach((p, i) => {
        let id;
        if (i < 2) id = picks[i];
        else if (i === 2) { third = this.rng() < 0.5 ? picks[2] : picks[3]; id = third; }
        else if (i === 3) id = third === picks[2] ? picks[3] : picks[2];
        else id = picks[i % picks.length];
        const values = {}, targets = {};
        for (const s of BLIND_BUILD.SETTINGS) {
          values[s] = BLIND_BUILD.SLIDER_START;
          targets[s] = this.#pickTarget();
        }
        sections.set(id, { id, builderId: p.id, values, targets });
        this.#teams.set(p, team);
        if (p.isBot) this.#moves.set(p, { at: Infinity, setting: null, count: 0 });
      });
      this.#teams.set(client, team);
      this.#state.set(team, {
        clientId: client.id,
        sections,
        feed: [],
        lastHintAt: null,
        lastDist: new Map(),   // "section|setting" -> distance at that slider's last hint (for the trend)
        twistFired: false,
        twistPick: null,
      });
    }
  }

  /* One target, one Rng draw, even across both allowed ranges: SLIDER_MIN to
     SLIDER_START - MIN_TARGET_GAP, and SLIDER_START + MIN_TARGET_GAP to SLIDER_MAX. */
  #pickTarget() {
    const lowEnd = BLIND_BUILD.SLIDER_START - BLIND_BUILD.MIN_TARGET_GAP;
    const highStart = BLIND_BUILD.SLIDER_START + BLIND_BUILD.MIN_TARGET_GAP;
    const lowCount = lowEnd - BLIND_BUILD.SLIDER_MIN + 1;
    const highCount = BLIND_BUILD.SLIDER_MAX - highStart + 1;
    const k = Math.floor(this.rng() * (lowCount + highCount));
    return k < lowCount ? BLIND_BUILD.SLIDER_MIN + k : highStart + (k - lowCount);
  }

  #mustTeam(player) {
    const team = this.#teams.get(player);
    const st = team ? this.#state.get(team) : null;
    if (!this.#started || !st) throw new Error("Player is not in this trial (start it first).");
    return { team, st };
  }

  #sectionOf(st, playerId) {
    for (const s of st.sections.values()) if (s.builderId === playerId) return s;
    return null;
  }

  #activeWhy(player) {
    if (this.ranking) return "The trial is closed.";
    if (player.isStuck()) return "Stuck players cannot act.";
    if (player.idle || !player.isActive()) return "Idle players cannot act.";
    return null;
  }

  /* A builder moves one slider of their own section. Values clamp to SLIDER_MIN..SLIDER_MAX. */
  setSlider(player, setting, value) {
    const { st } = this.#mustTeam(player);
    const section = this.#sectionOf(st, player.id);
    const why = this.#activeWhy(player) ||
      (st.clientId === player.id ? "The client does not move sliders." : null) ||
      (!section ? "You have no section to build." : null) ||
      (!BLIND_BUILD.SETTINGS.includes(setting) ? "No such setting." : null);
    if (why) return { ok: false, reason: why };
    const v = Math.max(BLIND_BUILD.SLIDER_MIN, Math.min(BLIND_BUILD.SLIDER_MAX, Math.round(Number(value) || 0)));
    section.values[setting] = v;
    return { ok: true, sectionId: section.id, setting, value: v };
  }

  /* The client posts a distance word for one slider to the team feed (2 s cooldown on the game
     clock). Bot builders on that section get a seeded answer time. When the client asks for the
     trend, the trial compares the slider's distance with the distance at its last hint and adds
     "closer", "further", or "steady" (nothing on a slider's first hint). The trend never says
     which way to move. */
  sendHint(player, sectionId, setting, now = 0, withTrend = false) {
    const { team, st } = this.#mustTeam(player);
    const why = this.#activeWhy(player) ||
      (st.clientId !== player.id ? "Only the client sends hints." : null) ||
      (!st.sections.has(sectionId) ? "No such section." : null) ||
      (!BLIND_BUILD.SETTINGS.includes(setting) ? "No such setting." : null) ||
      (st.lastHintAt != null && now - st.lastHintAt < BLIND_BUILD.COOLDOWN_SECONDS * 1000
        ? "Hint cooldown: wait " + BLIND_BUILD.COOLDOWN_SECONDS + " s." : null);
    if (why) return { ok: false, reason: why };
    const section = st.sections.get(sectionId);
    const d = Math.abs(section.values[setting] - section.targets[setting]);
    const word = BlindBuildTrial.wordFor(d);
    let trend = null;
    if (withTrend) {
      const prev = st.lastDist.get(sectionId + "|" + setting);
      trend = prev == null ? null : d < prev ? "closer" : d > prev ? "further" : "steady";
    }
    st.lastDist.set(sectionId + "|" + setting, d);
    st.lastHintAt = now;
    st.feed.push({ at: now, sectionId, setting, word, trend });
    this.#scheduleBuilders(team, st, sectionId, setting, now);
    return { ok: true, sectionId, setting, word, trend };
  }

  /* Every bot builder who owns this section answers the hint after a seeded 2 to 5 s. A repeated
     hint on the same slider does not postpone a move that is already scheduled (the 2 s cooldown
     would otherwise starve the builders: every new hint would push their answer back). */
  #scheduleBuilders(team, st, sectionId, setting, now) {
    const span = BLIND_BUILD.BOT_DELAY_MAX_MS - BLIND_BUILD.BOT_DELAY_MIN_MS;
    for (const p of team.members) {
      const mv = this.#moves.get(p);
      if (!mv) continue;   // humans and the client have no move entry
      const section = this.#sectionOf(st, p.id);
      if (!section || section.id !== sectionId) continue;
      const when = now + BLIND_BUILD.BOT_DELAY_MIN_MS + bbHash(this.#seed + "|delay|" + p.id + "|" + st.feed.length) % (span + 1);
      if (mv.setting === setting && mv.at !== Infinity && mv.at <= when) continue;   // already answering this hint's slider
      mv.at = when;
      mv.setting = setting;
    }
  }

  /* Game clock tick (from Game's Blind Build clock): at the twist deadline the client changes
     their mind, once per team even after a long tick gap. One target moves at least
     TWIST_MIN_MOVE, stays inside the slider range. The team only sees a "client changed their mind"
     flag, never which setting. */
  tick(now) {
    if (!this.#started || this.ranking) return;
    if (this.#twistDeadline == null || now < this.#twistDeadline) return;
    for (const [team, st] of this.#state) {
      if (st.twistFired) continue;
      st.twistFired = true;
      const ids = [...st.sections.keys()];
      const sectionId = ids[Math.floor(this.rng() * ids.length)];
      const setting = BLIND_BUILD.SETTINGS[Math.floor(this.rng() * BLIND_BUILD.SETTINGS.length)];
      const section = st.sections.get(sectionId);
      const target = section.targets[setting];
      let dir = this.rng() < 0.5 ? -1 : 1;
      let room = dir > 0 ? BLIND_BUILD.SLIDER_MAX - target : target - BLIND_BUILD.SLIDER_MIN;
      if (room < BLIND_BUILD.TWIST_MIN_MOVE) {
        dir = -dir;
        room = dir > 0 ? BLIND_BUILD.SLIDER_MAX - target : target - BLIND_BUILD.SLIDER_MIN;
      }
      const mag = BLIND_BUILD.TWIST_MIN_MOVE + Math.floor(this.rng() * (room - BLIND_BUILD.TWIST_MIN_MOVE + 1));
      section.targets[setting] = target + dir * mag;
      st.twistPick = { sectionId, setting };
    }
  }

  /* Live team score: average slider score (0 to 100) across the team's sections and settings. */
  teamScore(team) {
    const st = this.#state.get(team);
    if (!st) return 0;
    let sum = 0, n = 0;
    for (const section of st.sections.values()) {
      for (const s of BLIND_BUILD.SETTINGS) {
        sum += BlindBuildTrial.scoreSlider(section.values[s], section.targets[s]);
        n += 1;
      }
    }
    return n ? sum / n : 0;
  }

  roleOf(player) {
    const team = this.#teams.get(player);
    if (!team) return null;
    return this.#state.get(team).clientId === player.id ? "client" : "builder";
  }
  teamOf(player) { return this.#teams.get(player) || null; }
  /* The builder's own section as { id, settings } (ids only, never values or targets). */
  sectionOf(player) {
    const team = this.#teams.get(player);
    const st = team ? this.#state.get(team) : null;
    if (!st) return null;
    const s = this.#sectionOf(st, player.id);
    return s ? { id: s.id, settings: BLIND_BUILD.SETTINGS.slice() } : null;
  }
  valuesFor(team) {
    const st = this.#state.get(team);
    if (!st) return {};
    const out = {};
    for (const s of st.sections.values()) out[s.id] = { ...s.values };
    return out;
  }
  targetsFor(team) {
    const st = this.#state.get(team);
    if (!st) return {};
    const out = {};
    for (const s of st.sections.values()) out[s.id] = { ...s.targets };
    return out;
  }
  feedFor(team) {
    const st = this.#state.get(team);
    return st ? st.feed.map(f => ({ ...f })) : [];
  }
  /* The whole team sees "the client changed their mind". Never which section or setting. */
  twistFlag(team) {
    const st = this.#state.get(team);
    return st ? !!st.twistFired : false;
  }
  /* When the client changed their mind (the twist deadline, game-clock ms) once it has fired for
     this team, else null. Never which section or setting. */
  twistAtFor(team) {
    const st = this.#state.get(team);
    return st && st.twistFired ? this.#twistDeadline : null;
  }
  /* Seconds until the client may hint again (0 when a hint is allowed). */
  cooldownLeft(team, now) {
    const st = this.#state.get(team);
    if (!st || st.lastHintAt == null) return 0;
    return Math.max(0, Math.ceil((st.lastHintAt + BLIND_BUILD.COOLDOWN_SECONDS * 1000 - now) / 1000));
  }

  /* ----- bots (called from Bots.hooks only) ----- */

  /* The slider the bot client hints next: { sectionId, setting }. The client takes turns: it
     hints the slider not yet correct (within 5) whose last hint in the feed is oldest (never
     hinted counts as oldest), so no slider gets a second hint until every other eligible slider
     has had one, and never the same slider twice in a row unless it is the only one left.
     Correct sliders are skipped unless every slider is correct. Ties (never hinted) follow a
     seeded order from a pure hash of the saved seed and team id. Everything comes from the
     feed and the seed: zero Rng draws, no extra saved state, so a reload keeps the turn order. */
  nextBotHint(team) {
    const st = this.#state.get(team);
    if (!st) return null;
    const lastIdx = new Map();
    st.feed.forEach((f, i) => lastIdx.set(f.sectionId + "|" + f.setting, i));
    const all = [];
    for (const section of st.sections.values()) {
      for (const setting of BLIND_BUILD.SETTINGS) {
        const key = section.id + "|" + setting;
        const d = Math.abs(section.values[setting] - section.targets[setting]);
        all.push({
          sectionId: section.id, setting, key,
          correct: BlindBuildTrial.wordFor(d) === "correct",
          last: lastIdx.has(key) ? lastIdx.get(key) : -1,
          order: bbHash(this.#seed + "|turn|" + team.id + "|" + key),
        });
      }
    }
    const open = all.filter(x => !x.correct);
    const pool = open.length ? open : all;
    let best = null;
    for (const x of pool) {
      if (!best || x.last < best.last ||
        (x.last === best.last && (x.order < best.order || (x.order === best.order && x.key < best.key)))) best = x;
    }
    return best ? { sectionId: best.sectionId, setting: best.setting } : null;
  }

  /* When this bot's next action happens (ms on the game clock), or Infinity for humans and for
     builders with no hint to answer. The bot client hints as soon as the cooldown allows. */
  botDueAt(player) {
    if (!player.isBot || this.ranking) return Infinity;
    const team = this.#teams.get(player);
    const st = team ? this.#state.get(team) : null;
    if (!st) return Infinity;
    if (st.clientId === player.id) {
      return st.lastHintAt == null ? this.#startNow : st.lastHintAt + BLIND_BUILD.COOLDOWN_SECONDS * 1000;
    }
    const mv = this.#moves.get(player);
    return mv ? mv.at : Infinity;
  }

  /* One bot action at time `at`. The client hints the next slider in turn (nextBotHint). A builder
     closes a seeded 40% to 80% of the gap on the hinted setting, with a seeded 20% chance of going
     the wrong way, then waits for the next hint. */
  botAct(player, at = 0) {
    const { team, st } = this.#mustTeam(player);
    if (st.clientId === player.id) {
      const f = this.nextBotHint(team);
      return f ? this.sendHint(player, f.sectionId, f.setting, at) : { ok: false, reason: "Nothing to hint." };
    }
    const mv = this.#moves.get(player);
    if (!mv || mv.setting == null) return { ok: false, reason: "No move scheduled." };
    const section = this.#sectionOf(st, player.id);
    const setting = mv.setting;
    const cur = section.values[setting], target = section.targets[setting];
    const dist = target - cur;
    const span = BLIND_BUILD.BOT_MOVE_MAX_FRAC - BLIND_BUILD.BOT_MOVE_MIN_FRAC;
    const frac = BLIND_BUILD.BOT_MOVE_MIN_FRAC + (bbHash(this.#seed + "|frac|" + player.id + "|" + mv.count) % 1000) / 1000 * span;
    const wrong = bbHash(this.#seed + "|wrong|" + player.id + "|" + mv.count) % 100 < BLIND_BUILD.BOT_ERROR_PERCENT;
    const step = Math.max(1, Math.round(Math.abs(dist) * frac));
    const delta = dist === 0 ? 0 : (dist > 0 ? step : -step) * (wrong ? -1 : 1);
    const value = Math.max(BLIND_BUILD.SLIDER_MIN, Math.min(BLIND_BUILD.SLIDER_MAX, cur + delta));
    mv.at = Infinity;
    mv.count += 1;
    return this.setSlider(player, setting, value);
  }

  /* Rank: average slider score per team + light influence; ties break random. */
  rank(round, teams) {
    return this.rankWithInfluence(round, teams, t => this.teamScore(t));
  }

  /* Timer ran out: rank the teams as the sliders stand. The trial never closes early. */
  close(round, teams) {
    return this.runTrial(round, teams);
  }

  toJSON() {
    return {
      ...super.toJSON(),
      seed: this.#seed,
      started: this.#started,
      startNow: this.#startNow,
      twistDeadline: this.#twistDeadline,
      teams: [...this.#state].map(([team, st]) => [team.id, {
        clientId: st.clientId,
        sections: [...st.sections.values()].map(s => ({ id: s.id, builderId: s.builderId, values: { ...s.values }, targets: { ...s.targets } })),
        feed: st.feed.map(f => ({ ...f })),
        lastHintAt: st.lastHintAt,
        lastDist: [...st.lastDist],
        twistFired: st.twistFired,
        twistPick: st.twistPick ? { ...st.twistPick } : null,
      }]),
      moves: [...this.#moves].map(([p, mv]) => [p.id, { at: mv.at === Infinity ? null : mv.at, setting: mv.setting, count: mv.count }]),
    };
  }

  static fromJSON(data, { rng, teams, byId }) {
    data = BlindBuildTrial.#upgradeSave(data);
    const t = new BlindBuildTrial(rng, { seed: Number.isInteger(data.seed) ? (data.seed >>> 0) : 0 });
    t.#started = !!data.started;
    t.#startNow = data.startNow || 0;
    t.#twistDeadline = data.twistDeadline == null ? null : data.twistDeadline;
    const teamById = new Map(teams.map(x => [x.id, x]));
    for (const [tid, st] of data.teams || []) {
      const team = teamById.get(tid);
      if (!team) continue;
      const sections = new Map();
      for (const s of st.sections || []) {
        sections.set(s.id, { id: s.id, builderId: s.builderId, values: { ...s.values }, targets: { ...s.targets } });
      }
      t.#state.set(team, {
        clientId: st.clientId,
        sections,
        feed: (st.feed || []).map(f => ({ ...f })),
        lastHintAt: st.lastHintAt == null ? null : st.lastHintAt,
        lastDist: new Map(st.lastDist || []),
        twistFired: !!st.twistFired,
        twistPick: st.twistPick ? { ...st.twistPick } : null,
      });
    }
    /* Player -> Team comes back from the teams themselves (covers any saved team shape). */
    for (const [team] of t.#state) for (const p of team.members) t.#teams.set(p, team);
    for (const [pid, mv] of data.moves || []) {
      const p = byId.get(pid);
      if (p) t.#moves.set(p, { at: mv.at == null ? Infinity : mv.at, setting: mv.setting == null ? null : mv.setting, count: mv.count || 0 });
    }
    return t;
  }

  /* Saves made before the Alignment change store the setting as "font". Rename it to "align"
     everywhere a setting name appears (values, targets, feed, trend keys, bot moves, twist pick).
     Returns a new object; the saved data is not changed. */
  static #upgradeSave(data) {
    const ren = s => (s === "font" ? "align" : s);
    const renKeys = o => {
      if (!o) return o;
      const out = {};
      for (const k of Object.keys(o)) out[ren(k)] = o[k];
      return out;
    };
    return {
      ...data,
      teams: (data.teams || []).map(([tid, st]) => [tid, {
        ...st,
        sections: (st.sections || []).map(s => ({ ...s, values: renKeys(s.values), targets: renKeys(s.targets) })),
        feed: (st.feed || []).map(f => ({ ...f, setting: ren(f.setting) })),
        lastDist: (st.lastDist || []).map(([key, d]) => {
          const [sec, set] = String(key).split("|");
          return [sec + "|" + ren(set), d];
        }),
        twistPick: st.twistPick ? { ...st.twistPick, setting: ren(st.twistPick.setting) } : null,
      }]),
      moves: (data.moves || []).map(([pid, mv]) => [pid, { ...mv, setting: mv.setting == null ? mv.setting : ren(mv.setting) }]),
    };
  }
}

Trial.register("blindBuild", BlindBuildTrial, "BlindBuildTrial");

export { BlindBuildTrial };
