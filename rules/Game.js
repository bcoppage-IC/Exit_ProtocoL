/* Game: runs the rounds in step order and applies every rule.
   Game enforces the step order. A call in the wrong step is refused with a reason.
   Player actions (sabotage, accuse, gift, cashOut) return { ok: false, reason }.
   Engine calls (payTrialCosts, lockIn, ...) throw an Error with the reason.
   Order each level 1 to 6 (advance() moves to the next step):
     briefing:     no player actions (Attendance paused)             > advance
     openFloor:    sabotage*, gift*, answerGift*, switchTeam*           > advance (unanswered gifts expire)
     trial:        setSopScore (Level 1) / Levels 5-6: setPrompt (host only), startWriting, typeSubmission*, submit*,
                   closeWriting (or early close), startVote + cast; then runTrial, payTrialCosts  > advance
     glitchReport: accuse*, endGlitchReport (auto after 30 s)  > advance
     giftWindow:   gift*, answerGift*                         > advance (unanswered gifts expire)
     lockIn:       lockIn                                     > advance
     statsUpdate:  computeEarnings, cashOut*, place points (autoPlacePoints after 30 s), finishRound
   finishRound puts the game in intermission (no round running, Attendance paused) until startNextRound.
   The game also starts in intermission, before Level 1.
   startNextRound also gives the quiet heart buff (Part 6) to small teams.
   Level 7: startNextRound (briefing) > advance > graduation: place points (autoPlacePoints after 60 s) > results.
   Idle (Part 8): any missed Attendance check sets p.idle; any input (activity) clears it. Idle players take no
   optional actions (gifts, answering gifts, accusations, sabotage, votes); the rule classes refuse them.
   Trial costs are paid as normal. Their points are placed when the timer ends, like anyone else's. */
import { Attendance } from "./Attendance.js";
import { Economy } from "./Economy.js";
import { Gift } from "./Gift.js";
import { Player } from "./Player.js";
import { ReadyCheck } from "./ReadyCheck.js";
import { Rng } from "./Rng.js";
import { Round } from "./Round.js";
import { Team } from "./Team.js";
import { Timer } from "./Timer.js";
import { Trial } from "./Trial.js";

// Part 6: a team with this many active players or fewer gets the quiet heart buff at round start.
const QUIET_HEART_TEAM_MAX = 3;

const STEP_NAME = { openFloor: "Open Floor", trial: "Trial", glitchReport: "Glitch Report",
                    giftWindow: "Gift window", lockIn: "Lock-in", statsUpdate: "Stats Update",
                    graduation: "Graduation", briefing: "Briefing", intermission: "Intermission" };

// Steps where Attendance does not fire. Game pauses the Attendance timer for every player while in one,
// and resumes it (fresh 60 s clock) on entering any other step. Applies to every level.
// Briefing and intermission have no player input. Glitch Report and Stats Update end on their own (AUTO_ADVANCE).
const PAUSED_STEPS = ["briefing", "intermission", "glitchReport", "statsUpdate"];

// Steps that end on their own after this many seconds. The screen shows the countdown.
// Glitch Report: anyone who has not accused skips. Stats Update: unplaced points are placed by the bot rule.
const AUTO_ADVANCE_SECONDS = { glitchReport: 30, statsUpdate: 30 };

// Level 7 placement timer. Points not placed when it ends are placed by the bot placement rule (Round 7 way).
const GRADUATION_PLACE_SECONDS = 60;

// Other step timers the engine runs when there is no host. The screen shows the countdown.
// Gift window: 30 seconds. Level 3's Presentation Day trial: 75 seconds.
const STEP_SECONDS = { intermission: 90, openFloor: 90, sopTrial: 60, mirrorTrial: 75, giftWindow: 30 };

// What must happen before advance() may leave each step.
const REQUIRED = { trial: "payTrialCosts", glitchReport: "endGlitchReport", lockIn: "lockIn" };

/* Step timers (Part 13). Game stores each running timer's end time (a deadline), never seconds left.
   Only these phases are timed; every other step waits for an explicit call (decided: untimed for now).
     intermission  the first one only, before Level 1   ends: startNextRound
     openFloor                                            ends: advance (unanswered gifts expire)
     sop           Level 1 Trial, until the SOP is scored ends: closeSop (each board scored as it stands)
     mirror        Level 3 Trial, while the room is watching ends: closeMirror (the last score set stands)
     writing       Levels 5-6, while writing is open     ends: closeWriting
     glitchReport  until accusations close                ends: closeGlitchReport
     giftWindow                                           ends: closeGiftWindow (Lock-in, earnings)
     statsUpdate   after earnings                         ends: unplaced points by the bot rule, finishRound
     graduation    Level 7                                ends: unplaced points by the bot rule, results
   A timer that ends opens the next one from its own deadline (decided), so a game that slept
   catches up exactly as if it never stopped. */
const TIMER_SECONDS = {
  intermission: STEP_SECONDS.intermission, openFloor: STEP_SECONDS.openFloor, sop: STEP_SECONDS.sopTrial,
  mirror: STEP_SECONDS.mirrorTrial,
  writing: Trial.JudgedTrial.WRITING_SECONDS, glitchReport: AUTO_ADVANCE_SECONDS.glitchReport,
  giftWindow: STEP_SECONDS.giftWindow, statsUpdate: AUTO_ADVANCE_SECONDS.statsUpdate, graduation: GRADUATION_PLACE_SECONDS,
};

class Game {
  /* attendance: Attendance settings (host dials): { idleMs, popupMs, maxPerRound }.
     clock: returns the time in ms. Times Attendance and the step timers. Tests pass a fake one.
     rng: the game's random numbers. Use Rng.seeded(seed) if the game will be saved (toJSON).
     hooks (optional, not saved): { onStart(game, timerName), beforeClose(game, timerName) }.
       The prototype passes Bots.hooks so bots act at the same moments as before. Base44 passes none. */
  constructor({ teams, rng = Math.random, host = false, attendance = {}, clock = () => Date.now(), hooks = {} }) {
    this.teams = teams;
    this.players = teams.flatMap(t => t.members);
    this.rng = rng;
    this.host = host;          // host mode controls are parked; no-host is built first
    this.level = 0;
    this.round = null;
    this.log = [];
    this.prompts = [];         // game record: the prompt used at each judged level { level, index, text, custom }
    this.submissions = [];     // game record: Level 5-6 submissions once writing closes { level, name, text }
    this.attendance = new Attendance(attendance);
    this.economy = new Economy();
    this.hooks = hooks;
    this._timer = this._makeTimer(clock);
    this._ready = new ReadyCheck();
    this.syncAttendance();   // starts in intermission: paused
    this._syncReady();
  }

  _makeTimer(clock) {
    return new Timer({
      clock,
      durations: TIMER_SECONDS,
      getPhase: () => { const name = this.timerName(); return name ? { name, key: this.level + ":" + name } : null; },
      onStart: name => { if (this.hooks.onStart) this.hooks.onStart(this, name); },
      onClose: name => {
        if (this.hooks.beforeClose) this.hooks.beforeClose(this, name);
        this._closeTimerPhase(name);
      },
    });
  }

  /* ----- step timers (Part 13) ----- */
  get timer() { return this._timer.current ? { ...this._timer.current } : null; }
  get running() { return this._timer.running; }
  now() { return this._timer.now(); }
  start() { return this._timer.start(); }
  /* Which timed phase should be running right now, or null. */
  timerName() {
    const s = this.step;
    if (s === "intermission") return this.level === 0 ? "intermission" : null;
    if (s === "openFloor" || s === "giftWindow") return s;
    if (s === "trial") {
      const t = this.round.trial;
      if (t instanceof Trial.SopTrial && !this.didRun("runTrial")) return "sop";
      if (t instanceof Trial.MirrorTrial && !this.didRun("runTrial")) return "mirror";
      if (t instanceof Trial.JudgedTrial && t.writing === "open") return "writing";
      return null;
    }
    if (s === "glitchReport") return this.didRun("endGlitchReport") ? null : "glitchReport";
    if (s === "statsUpdate") return this.didRun("computeEarnings") ? "statsUpdate" : null;
    if (s === "graduation") return this.over ? null : "graduation";
    return null;
  }
  refreshTimer() { this._timer.refresh(); }
  secondsLeft(now) { return this._timer.secondsLeft(now); }
  tick(now) {
    const closed = this._timer.tick(now);
    this._recheckReady();
    return closed;
  }
  closeTimer(now) { return this._timer.close(now); }
  closeTimerAt(at) { this._timer.closeAt(at); }
  _closeTimerPhase(name) {
    switch (name) {
      case "intermission": this.startNextRound(); break;
      case "openFloor": this.advance(); break;
      case "sop": this.closeSop(); break;
      case "mirror": this.closeMirror(); break;
      case "writing": this.closeWriting(); break;
      case "glitchReport": this.closeGlitchReport(); break;
      case "giftWindow": this.closeGiftWindow(); break;
      case "statsUpdate": this.placeAllRemaining(); this.finishRound(); break;
      case "graduation": this.placeAllRemaining(); this.results(); break;
    }
  }
  /* Timer ran out at Stats Update or Graduation: everyone's unplaced points go in by the bot rule.
     Points a player already picked (their draft) stay. */
  placeAllRemaining() {
    this.economy.placeAllRemaining(this.players, this.step === "graduation");
  }

  /* True if this player's Attendance timer should be paused right now:
     - a briefing or intermission (no input), or
     - Graduation, once the player has no Round 7 points left to place (placed them all, or had 0 to place), or
     - the game is over (results() ran). */
  attendancePausedFor(p) {
    if (PAUSED_STEPS.includes(this.step)) return true;
    if (this.step === "graduation") return this.over || p.earned === 0;
    return false;
  }
  /* Called on every step change, and for each player before every Attendance check
     (that is how Graduation notices points were placed). Resume gives a fresh 60 s clock. */
  syncAttendance(now = this.now()) {
    for (const p of this.players) {
      const paused = this.attendancePausedFor(p);
      if (paused && !p.attendancePaused) this.attendance.pause(p, now);
      else if (!paused && p.attendancePaused) this.attendance.resume(p, now);
    }
  }

  /* ----- Attendance (any time) ----- */
  /* Any input by this player: key press, click, touch, mouse movement (at most once per second) or scrolling. */
  activity(p, now = this.now()) { this.attendance.activity(p, now); }   // no time given: the game's clock
  /* Run about once a second. Checks every human player (bots answer at once, so they are skipped).
     Returns [{ player, state, msLeft }] for players with the popup open, and for a miss
     [{ player, state: "missed", counted, pending, locked, stuck }] (see attendanceMiss). */
  checkAttendance(now) {
    const out = [];
    this.syncAttendance(now);
    for (const p of this.players) {
      if (p.isBot) continue;
      let r = this.attendance.check(p, now);
      if (r.state === "missed") {
        p.idle = true;   // Part 8: any miss, counted or not; the next input clears it
        r = { ...r, ...this.attendanceMiss(p, r.counted) };
        this.log.push({ level: this.level, event: "attendanceMiss", player: p.id, counted: r.counted, pending: r.pending, locked: r.locked, stuck: r.stuck });
      }
      if (r.state === "popup" || r.state === "missed") out.push({ player: p, ...r });
    }
    this._recheckReady();
    return out;
  }

  /* True while a missed check-in can still be saved: from Open Floor until the gift window closes
     (Lock-in locks it). Level 7 has no gift window. */
  attendanceCanWait() {
    if (!this.round || this.round.isFinal) return false;
    if (["openFloor", "trial", "glitchReport", "giftWindow"].includes(this.step)) return true;
    return this.step === "lockIn" && !this.didRun("lockIn");
  }
  /* A missed check-in follows the normal glitch path. Only counted misses (max 1 per round) do anything.
     Before the gift window closes: the player is Glitching (pending). A teammate's gift accepted in the
     gift window saves them; if not saved, it locks in at Lock-in.
     After the gift window closed: it locks in at once. Reboot: hearts to 0, no attribute refill,
     1 point that round, Empathy. An attribute glitch and an attendance glitch in one round count as one.
     Returns { counted, pending, locked, stuck }. */
  attendanceMiss(p, counted) {
    const out = { counted: !!counted, pending: false, locked: false };
    if (counted) {
      if (this.attendanceCanWait()) { p.attendancePending = true; out.pending = true; }
      else if (p.lockAttendanceGlitch()) { out.locked = true; this.empathy(p); }
    }
    out.stuck = p.isStuck();
    return out;
  }
  /* Empathy: each Cooperative teammate (not Stuck) loses 1 heart when this player's glitch locks in. */
  empathy(p) {
    const team = this.teamOf(p);
    for (const q of team.mates(p)) if (q.type.hasEmpathy() && !q.isStuck()) q.hearts.lose(1);
  }

  teamOf(p) { return this.teams.find(t => t.has(p)); }
  get over() { return this.level === 7 && this.round && this.round.done; }

  /* ----- step order ----- */
  /* No round yet, or the round is finished: intermission. */
  get step() {
    if (!this.round || this.round.completed.has("finishRound")) return "intermission";
    return this.round.step;
  }
  stepName() { return STEP_NAME[this.step] || "no round"; }
  didRun(action) { return !!this.round && this.round.completed.has(action); }

  /* null if this is the right step, else the reason. */
  wrongStep(step) {
    if (this.step === step) return null;
    return "Not allowed now. That happens in " + STEP_NAME[step] + "; the game is in " + this.stepName() + ".";
  }
  mustBe(step) { const why = this.wrongStep(step); if (why) throw new Error(why); }
  once(action) {
    if (this.didRun(action)) throw new Error(action + " already ran this round.");
    this.round.completed.add(action);
  }

  /* ----- Ready Check (untimed one-click steps) ----- */
  /* The current step's ready key, or null while no check is open. Only untimed one-click steps
     have a key: intermission (Start Level / Next Level), briefing (Open the floor), a Run Trial
     level before runTrial (trialRun), and any trial level after the run, before the All-hands
     pays the costs (trialPay). */
  _readyKey() {
    const s = this.step;
    if (s === "intermission") return this.level < 7 ? "intermission" : null;
    if (s === "briefing") return "briefing";
    if (s === "trial") {
      if (this.didRun("runTrial")) return this.didRun("payTrialCosts") ? null : "trialPay";
      return this.round.trial instanceof Trial.AutoTrial ? "trialRun" : null;
    }
    return null;
  }
  /* The click the ready check stands in for: the same call the screen used to make. */
  _readyAdvance(key) {
    if (key === "intermission") { if (this.timer) { this.closeTimer(); return null; } return this.startNextRound(); }
    if (key === "briefing") { this.advance(); return null; }
    if (key === "trialRun") return this.runTrial();
    if (key === "trialPay") return this.endTrial();
    return null;
  }
  /* Re-sync the check with the current step. Fires the bot hook only when a new check opens. */
  _syncReady() {
    const key = this._readyKey();
    if (this._ready.openFor(key) && key && this.hooks.onReadyCheck) this.hooks.onReadyCheck(this);
  }
  _readyActive() { return this.players.filter(p => p.isActive()); }
  /* Every active player ready (0 active: advance at once). Runs the step's normal advance. */
  _recheckReady() {
    const key = this._ready.key;
    if (!key) return null;
    if (this._readyActive().some(p => !this._ready.has(p.id))) return null;
    this._ready.clear();
    const result = this._readyAdvance(key);
    return { key, result };
  }
  /* A player clicks Ready. Refused when no check is open, or the player is Stuck, idle, or already ready. */
  markReady(p) {
    if (!this._ready.key) return { ok: false, reason: "No ready check is open." };
    if (!this.players.includes(p)) return { ok: false, reason: "Not a player in this game." };
    if (p.isStuck()) return { ok: false, reason: "Stuck players cannot ready up." };
    if (p.idle) return { ok: false, reason: "Idle players cannot ready up." };
    if (this._ready.has(p.id)) return { ok: false, reason: "Already ready." };
    this._ready.add(p.id);
    const done = this._recheckReady();
    return { ok: true, advanced: !!done, result: done ? done.result : null };
  }
  /* All the screen may see: the step, the counts, and whether this player is ready. No names or ids. */
  readyView(p) {
    if (!this._ready.key) return null;
    const active = this._readyActive();
    return {
      step: this._ready.key,
      readyCount: active.filter(q => this._ready.has(q.id)).length,
      total: active.length,
      iAmReady: !!p && this._ready.has(p.id),
    };
  }

  /* Move to the next step. Refused if the current step is not finished. */
  advance() {
    if (this.step === "intermission") throw new Error("Intermission. Call startNextRound.");
    if (this.step === "graduation") throw new Error("Graduation is the last step.");
    if (this.step === "statsUpdate") throw new Error("Stats Update is the last step. Call finishRound, then startNextRound.");
    const need = REQUIRED[this.step];
    if (need && !this.didRun(need)) throw new Error("Finish " + this.stepName() + " first (" + need + ").");
    if (this.step === "openFloor" || this.step === "giftWindow") Gift.expireAll(this.round);   // no answer = declined
    const step = this.round.nextStep();
    this.syncAttendance();
    this.refreshTimer();
    this._syncReady();
    return step;
  }

  startNextRound() {
    if (this.level >= 7) throw new Error("The game is over.");
    if (this.round && !this.didRun("finishRound")) throw new Error("Finish this round first (finishRound).");
    this.level += 1;
    this.round = new Round(this.level);
    if (!this.round.isFinal) this.round.trial = Trial.forRound(this.round, this.rng);
    this.players.forEach(p => p.resetRoundFlags());
    this.teams.forEach(t => t.resetRound());
    if (this.round.isFinal) {
      for (const p of this.players) if (!p.isStuck()) p.earned = Math.min(Economy.POINTS.final, p.roomLeft());
    }
    this.quietHeartBuff();
    this.syncAttendance();   // briefing: paused
    this.refreshTimer();
    this._syncReady();
    return this.round;
  }

  /* Part 6, quiet heart buff. At the start of each round (called only by startNextRound, so once per round),
     every non-Stuck player on a team with 3 or fewer active players (Team.active(): not Stuck, not idle)
     gets +1 heart, capped at the normal max. Not shown on screen. Logged for the host only. */
  quietHeartBuff() {
    const got = [];
    for (const t of this.teams) {
      if (t.active().length > QUIET_HEART_TEAM_MAX) continue;
      for (const p of t.members) {
        if (p.isStuck()) continue;
        p.hearts.refill(1);
        got.push(p);
      }
    }
    this.round.quietHearts = got;
    if (got.length) this.log.push({ level: this.level, event: "quietHeart", hostOnly: true, players: got.map(p => p.id) });
    return got;
  }

  /* 1. Open Floor */
  sabotage(actor, target) {
    const why = this.wrongStep("openFloor");
    if (why) return { ok: false, reason: why };
    return this.round.sabotage(actor, target, this.teamOf(actor), this.rng);
  }

  /* Team switching (Open Floor only). Teams stay 3 to 5 members.
     A player who sabotaged this round cannot switch that round.
     Stuck players are spectators and cannot switch. */
  switchTeam(p, to) {
    const from = this.teamOf(p);
    const why = this.wrongStep("openFloor") ||
      (!this.teams.includes(to) ? "No such team." : null) ||
      (from === to ? "You are already on that team." : null) ||
      (p.isStuck() ? "You are Stuck." : null) ||
      (p.sabotagesThisRound > 0 ? "You sabotaged this round. You cannot switch teams this round." : null) ||
      (from.size() - 1 < Team.MIN ? from.name + " would drop below " + Team.MIN + " members." : null) ||
      (to.size() + 1 > Team.MAX ? to.name + " is full (" + Team.MAX + " members)." : null);
    if (why) return { ok: false, reason: why };
    from.remove(p);
    to.add(p);
    this.log.push({ level: this.level, event: "switchTeam", player: p.id, from: from.id, to: to.id });
    return { ok: true, from, to };
  }

  /* 2. Trial. The round's Trial ranks the teams; the top half win.
     Level 1: the screen sets a team's SOP score (teams with none get a random score).
     Level 3: the screen sets a team's Presentation Day score from audience attention.
     Levels 5-6: players cast votes on startVote(), then runTrial. */
  sop() {
    this.mustBe("trial");
    if (!(this.round.trial instanceof Trial.SopTrial)) throw new Error("This level has no SOP.");
    return this.round.trial;
  }
  setSopScore(team, score) {
    this.sop().setSopScore(team, score);
  }
  /* Level 1 in one call: score the team's SOP board, then rank every team.
     built = the steps in board order. Returns { right, endlessOut, score, rank }. */
  scoreSop(team, built, steps, endless) {
    const out = this.sop().scoreSop(team, built, steps, endless, this.round, this.teams);
    this.refreshTimer();
    return out;
  }
  /* The team's shared SOP board (Level 1): the steps in board order. Any active teammate can edit it. */
  sopBoard(team) {
    return this.round && this.round.trial instanceof Trial.SopTrial
      ? this.round.trial.sopBoard(this.round, team)
      : Trial.SopTrial.sopBoard(this.round, team);
  }
  setSopBoard(p, built) {
    const why = this.wrongStep("trial") || (!(this.round.trial instanceof Trial.SopTrial) ? "This level has no SOP." : null);
    if (why) return { ok: false, reason: why };
    return this.round.trial.setSopBoard(this.round, p, this.teamOf(p), built);
  }
  /* The SOP timer ended (or the team submitted): every team with a player on it scores its board as it
     stands (placing nothing scores 0); bot-only teams get a random score. Then the trial ranks the teams.
     Results per team id: { right, endlessOut, score } in round.sopResults. */
  closeSop() {
    const ranking = this.sop().closeSop(this.round, this.teams);
    this.refreshTimer();
    this._syncReady();
    return ranking;
  }
  /* Level 3, Presentation Day: the screen reports the team's audience attention (0 to 100)
     as it changes; the last score set before closeMirror stands. */
  mirror() {
    this.mustBe("trial");
    if (!(this.round.trial instanceof Trial.MirrorTrial)) throw new Error("This level has no presentation.");
    return this.round.trial;
  }
  setMirrorScore(team, attention) {
    const why = this.wrongStep("trial") || (!(this.round.trial instanceof Trial.MirrorTrial) ? "This level has no presentation." : null);
    if (why) return { ok: false, reason: why };
    this.mirror().setMirrorScore(team, attention);
    return { ok: true };
  }
  /* The mirror timer ended (or the team wrapped up): score the room as it stands, then rank every team. */
  closeMirror() {
    const ranking = this.mirror().closeMirror(this.round, this.teams);
    this.refreshTimer();
    this._syncReady();
    return ranking;
  }
  judged() {
    this.mustBe("trial");
    if (!(this.round.trial instanceof Trial.JudgedTrial)) throw new Error("This level is not judged.");
    return this.round.trial;
  }
  /* Levels 5-6, host only: a list number (0 to 9) or custom text. A custom prompt is saved on this game's
     record (game.prompts), not added to the list. */
  setPrompt(choice) {
    return this.judged().setPrompt(choice, this.host);
  }
  /* Opens writing. No host: the engine picks a prompt at random. */
  startWriting() {
    const prompt = this.judged().startWriting({ host: this.host, prompts: this.prompts });
    this.refreshTimer();
    return prompt;
  }
  /* Called on every keystroke in the writing box. Typing counts as activity (Attendance check). */
  typeSubmission(p, text, now) {
    this.activity(p, now);
    return this.round && this.round.trial instanceof Trial.JudgedTrial
      ? this.round.trial.typeSubmission(text)
      : Trial.JudgedTrial.typeSubmission(text);
  }
  /* Writing closes early when every active player has submitted. */
  submit(p, text, now) {
    const jt = this.judged();
    this.activity(p, now);
    const r = jt.submit(p, text, { players: this.players, submissions: this.submissions });
    if (r.closed) this.refreshTimer();
    return r;
  }
  /* The 3-minute timer ran out (or the host closes it). Submissions go on the game record. */
  closeWriting() {
    if (this.judged().closeWriting(this.submissions)) this.refreshTimer();
  }
  startVote() {
    return this.judged().startVote(this.teams);
  }
  /* Returns the ranked list: [{ team, place, won, ... }] best first. */
  runTrial() {
    this.mustBe("trial");
    const ranking = this.round.trial.runTrial(this.round, this.teams);
    this.refreshTimer();
    this._syncReady();
    return ranking;
  }
  payTrialCosts() {
    this.mustBe("trial");
    if (!this.didRun("runTrial")) throw new Error("Run the trial first (runTrial).");
    this.once("payTrialCosts");
    const out = this.economy.payTrialCosts(this.players, this.round);
    this._syncReady();
    return out;
  }
  /* Trial over: pay the cost (the trial must have run), then move to the Glitch Report. Returns the payments. */
  endTrial() {
    const out = this.payTrialCosts();
    this.lastTrialPay = out;   // transient, for the All-hands screen; not saved
    this.advance();
    return out;
  }

  /* 3. Glitch Report */
  accuse(accuser, target) {
    const why = this.wrongStep("glitchReport") || (this.didRun("endGlitchReport") ? "The Glitch Report is closed." : null);
    if (why) return { ok: false, reason: why };
    return this.round.accuse(accuser, target, this.teamOf(accuser), this.rng);
  }
  endGlitchReport() {
    this.mustBe("glitchReport");
    this.once("endGlitchReport");
    this.round.endGlitchReport();
    this.refreshTimer();
  }
  /* Glitch Report over (accusations done or 30 s up): credit Exploit, then open the gift window. */
  closeGlitchReport() {
    this.mustBe("glitchReport");
    this.once("endGlitchReport");
    this.round.closeGlitchReport({ advance: () => this.advance(), refreshTimer: () => this.refreshTimer() });
  }

  /* Gifts: Open Floor or the gift window. */
  gift(giver, receiver, pts) {
    const why = (this.step === "openFloor" || this.step === "giftWindow") ? null :
      "Not allowed now. Gifts happen in Open Floor or the Gift window; the game is in " + this.stepName() + ".";
    if (why) return { ok: false, reason: why };
    return this.round.gift(giver, receiver, this.teamOf(giver), pts, this.rng);
  }
  /* The receiver answers a pending gift: accept (true) or decline (false). */
  answerGift(gift, accept) {
    const why = (this.step === "openFloor" || this.step === "giftWindow") ? null :
      "Not allowed now. Gifts are answered in Open Floor or the Gift window; the game is in " + this.stepName() + ".";
    if (why) return { ok: false, reason: why };
    return this.round.answerGift(gift, accept);
  }

  /* 5. Lock-in: glitches count (attribute below 0, or a missed check-in nobody saved), reboot, Empathy. */
  lockIn() {
    this.mustBe("lockIn");
    this.once("lockIn");
    const locked = [];
    for (const team of this.teams) {
      for (const p of team.members) {
        if (!p.lockIn()) continue;
        locked.push(p);
        this.empathy(p);
      }
    }
    return locked;
  }
  /* Gift window over: lock in glitches, move to Stats Update and work out earnings. Returns the earnings lines. */
  closeGiftWindow() {
    this.mustBe("giftWindow");
    return this.round.closeGiftWindow({
      advance: () => this.advance(),
      lockIn: () => this.lockIn(),
      computeEarnings: () => this.computeEarnings(),
    });
  }

  /* 6. Stats Update */
  computeEarnings() {
    this.mustBe("statsUpdate");
    this.once("computeEarnings");
    const out = this.economy.computeEarnings(this.teams, this.round);
    this.refreshTimer();
    return out;
  }
  /* Stats Update (after earnings) or Graduation: one point picked (+1) or taken back (-1) in the
     player's draft. Picked points stay if the timer runs out. */
  placingWhy() {
    return this.economy.placingWhy({
      step: this.step,
      over: this.over,
      stepWhy: this.wrongStep("statsUpdate"),
      earningsReady: this.didRun("computeEarnings"),
    });
  }
  draftPoint(p, k, delta) {
    const why = this.placingWhy();
    if (why) return { ok: false, reason: why };
    return this.economy.draftPoint(p, k, delta);
  }
  /* Lock in the draft. It must use all the player's points. */
  lockPoints(p) {
    const why = this.placingWhy();
    if (why) return { ok: false, reason: why };
    return this.economy.lockPoints(p);
  }
  /* Cash Out adds 1 to p.earned. Only after earnings, before the round ends. */
  cashOut(p) {
    const why = this.wrongStep("statsUpdate") ||
                (!this.didRun("computeEarnings") ? "Earnings come first." : null) ||
                (this.didRun("finishRound") ? "The round is over." : null);
    if (why) return { ok: false, reason: why };
    return this.economy.cashOut(p);
  }
  /* Stats Update (30 s) or Graduation (60 s) ran out of time: keep the points this player already placed
     (partial), and place the rest by the bot placement rule (at Graduation, the Round 7 way: attributes below
     2 first). Idle players are placed this way too. Returns the full placement used. */
  autoPlacePoints(p, partial = p.draft) {
    const final = this.step === "graduation";
    if (!final) this.mustBe("statsUpdate");
    if (final && this.over) throw new Error("Results are locked.");
    if (!final && !this.didRun("computeEarnings")) throw new Error("Compute earnings first.");
    return this.economy.autoPlacePoints(p, partial, final);
  }
  finishRound() {
    this.mustBe("statsUpdate");
    if (!this.didRun("computeEarnings")) throw new Error("Compute earnings first.");
    const unplaced = this.players.find(p => !p.isStuck() && p.earned > 0);
    if (unplaced) throw new Error(unplaced.name + " has not placed their points.");
    this.once("finishRound");
    this.syncAttendance();   // intermission: paused
    const gritBonus = [];
    for (const p of this.players) {
      if (p.isStuck()) continue;
      p.hearts.refill();
      // Grit: after the normal refill, Grit x 5% chance of +1 heart, capped (Part 4b).
      if (p.rollAbility("grit", this.rng)) { p.hearts.refill(); gritBonus.push(p); }
    }
    this.round.gritBonus = gritBonus;
    this.refreshTimer();
    this._syncReady();
    return gritBonus;
  }

  /* ----- save and load (Part 13) ----- */
  /* The whole rules state as plain JSON data: no functions, no object links (players and teams by id).
     Hooks and the clock are not saved; fromJSON takes them again. */
  toJSON() {
    if (!Rng.canSave(this.rng)) throw new Error("This game's random numbers cannot be saved. Create it with rng: Rng.seeded(seed).");
    const clone = x => JSON.parse(JSON.stringify(x));
    return {
      version: Game.SAVE_VERSION,
      players: this.players.map(p => p.toJSON()),
      teams: this.teams.map(t => t.toJSON()),
      host: this.host,
      level: this.level,
      round: this.round ? this.round.toJSON() : null,
      log: clone(this.log),
      prompts: clone(this.prompts),
      submissions: clone(this.submissions),
      attendance: { ...this.attendance.settings },
      rng: this.rng.getState(),
      ready: this._ready.toJSON(),
      ...this._timer.toJSON(),
    };
  }
  /* Rebuild a working Game from toJSON() data. Then any timer whose deadline has passed closes at once,
     running its normal end rules (pass tick: false to skip that). */
  static fromJSON(data, { clock = () => Date.now(), hooks = {}, tick = true } = {}) {
    if (data.version !== Game.SAVE_VERSION) throw new Error("Unknown save version " + data.version + ".");
    const players = data.players.map(d => Player.fromJSON(d));
    const byId = new Map(players.map(p => [p.id, p]));
    const teams = data.teams.map(d => Team.fromJSON(d, byId));
    const rng = Rng.seeded(0);
    rng.setState(data.rng);
    const g = Object.create(Game.prototype);
    Object.assign(g, {
      teams, players, rng, host: data.host, level: data.level, round: null,
      log: data.log.map(x => ({ ...x })), prompts: data.prompts.map(x => ({ ...x })), submissions: data.submissions.map(x => ({ ...x })),
      attendance: new Attendance(data.attendance), economy: new Economy(), hooks,
    });
    g._ready = ReadyCheck.fromJSON(data.ready);
    g._timer = g._makeTimer(clock);
    g._timer.restore({ running: data.running, timer: data.timer });
    if (data.round) g.round = Round.fromJSON(data.round, { byId, trialFromJSON: d => Trial.fromJSON(d, { rng, teams, byId }) });
    g._syncReady();
    if (tick) g.tick();
    return g;
  }

  /* Progress board: read-only, open to every player at any time. Returns new plain objects with only
     these fields, so screen code never reaches type, attributes, hearts, gifts, Skim or Cash Out. */
  board() {
    return {
      players: this.players.map(p => ({ name: p.name, team: this.teamOf(p).name, status: p.boardStatus() })),
      teams: this.teams.map(t => ({ name: t.name, wins: t.trialWins })),
      submissions: this.submissions.map(s => ({ level: s.level, name: s.name, text: s.text })),
    };
  }

  /* Level 7. The first call locks every player's ending; no later change can alter it.
     Later calls return the same locked endings. Attendance is paused for everyone after this. */
  results() {
    this.mustBe("graduation");
    if (!this.round.done) {
      for (const p of this.players) p.lockEnding();
      this.round.done = true;
      this.syncAttendance();
      this.refreshTimer();
    }
    return this.players.map(p => ({ player: p, ending: p.ending(), wins: p.wins() }));
  }

  static get POINTS() { return Economy.POINTS; }
}

Game.QUIET_HEART_TEAM_MAX = QUIET_HEART_TEAM_MAX;
Game.STEP_NAME = STEP_NAME;
Game.PAUSED_STEPS = PAUSED_STEPS;
Game.AUTO_ADVANCE_SECONDS = AUTO_ADVANCE_SECONDS;
Game.GRADUATION_PLACE_SECONDS = GRADUATION_PLACE_SECONDS;
Game.STEP_SECONDS = STEP_SECONDS;
Game.TIMER_SECONDS = TIMER_SECONDS;
Game.SAVE_VERSION = 1;

export { Game };
