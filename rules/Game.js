/* Game: runs the rounds in step order and applies every rule.
   Game enforces the step order. A call in the wrong step is refused with a reason.
   Player actions (sabotage, accuse, gift, cashOut) return { ok: false, reason }.
   Engine calls (payTrialCosts, lockIn, ...) throw an Error with the reason.
   Order each level 1 to 6 (advance() moves to the next step):
     briefing:     no player actions (Attendance paused)             > advance
     openFloor:    sabotage*, gift*, answerGift*, switchTeam*           > advance (unanswered gifts expire)
     trial:        setSopScore (Level 1) / Level 6: setPrompt (host only), startWriting, typeSubmission*, submit*,
                   closeWriting (or early close), startVote + cast; then runTrial, payTrialCosts  > advance
     glitchReport: accuse*, endGlitchReport (auto after 30 s)  > advance
     giftWindow:   gift*, answerGift*                         > advance (unanswered gifts expire)
     lockIn:       lockIn                                     > advance
     statsUpdate:  computeEarnings, cashOut*, place points (autoPlacePoints after 30 s), finishRound
   finishRound puts the game in intermission (no round running, Attendance paused) until startNextRound.
   The game also starts in intermission, before Level 1.
   startNextRound also gives the quiet heart buff (Part 6) to small teams.
   Level 7: startNextRound (briefing) > advance > graduation: place the 3 final points (autoPlacePoints after 60 s);
   when everyone has locked in, the Graduation Gauntlet runs on the same step (8:30, rooms, buzzer) > results.
   Idle (Part 8): any missed Attendance check sets p.idle; any input (activity) clears it. Idle players take no
   optional actions (gifts, answering gifts, accusations, sabotage, votes); the rule classes refuse them.
   Trial costs are paid as normal. Their points are placed when the timer ends, like anyone else's. */
import { Attendance } from "./Attendance.js";
import { Attributes } from "./Attributes.js";
import { Economy } from "./Economy.js";
import { Gift } from "./Gift.js";
import { Player } from "./Player.js";
import { ReadyCheck } from "./ReadyCheck.js";
import { Rng } from "./Rng.js";
import { Round } from "./Round.js";
import { Sabotage } from "./Sabotage.js";
import { Team } from "./Team.js";
import { Timer } from "./Timer.js";
import { Trial } from "./Trial.js";

// Part 6: a team with this many active players or fewer gets the quiet heart buff at round start.
const QUIET_HEART_TEAM_MAX = 3;
const roundDisplayScore = (x, max) => Math.min(max, Math.max(0, Math.round(x)));

const STEP_NAME = { openFloor: "Open Floor", trial: "Trial", glitchReport: "Glitch Report",
                    giftWindow: "Gift window", lockIn: "Lock-in", statsUpdate: "Stats Update",
                    graduation: "Graduation", briefing: "Briefing", intermission: "Intermission" };

// Steps where Attendance does not fire for any player. Game pauses Attendance for every player while in one,
// and resumes it (fresh 60 s clock) when the paused state ends. Applies to every level.
// Glitch Report and Stats Update end on their own (AUTO_ADVANCE). Briefing and Intermission run attendance
// (idle-only misses) for unready players once the game is running, and pause per player on Ready.
const PAUSED_STEPS = ["glitchReport", "statsUpdate"];

// Steps that end on their own after this many seconds. The screen shows the countdown.
// Glitch Report: anyone who has not accused skips. Stats Update: unplaced points are placed by the bot rule.
const AUTO_ADVANCE_SECONDS = { glitchReport: 30, statsUpdate: 30 };

// Level 7 placement timer. Points not placed when it ends are placed by the bot placement rule (Round 7 way).
const GRADUATION_PLACE_SECONDS = 60;

// Other step timers the engine runs when there is no host. The screen shows the countdown.
// Gift window: 30 seconds.
const STEP_SECONDS = { intermission: 90, openFloor: 90, sopTrial: 60, giftWindow: 30 };

// What must happen before advance() may leave each step.
const REQUIRED = { trial: "payTrialCosts", glitchReport: "endGlitchReport", lockIn: "lockIn" };

/* Step timers (Part 13). Game stores each running timer's end time (a deadline), never seconds left.
   Only these phases are timed; every other step waits for an explicit call (decided: untimed for now).
     intermission    the first one only, before Level 1     ends: startNextRound
     openFloor                                              ends: advance (unanswered gifts expire)
     sop             Level 1 Trial, until the SOP is scored ends: closeSop (each board scored as it stands)
     splitBrief      Level 2 Trial, until locked or 180 s   ends: closeSplitBrief (fires twist first if needed)
     mirrorLobby     Level 3 Trial, 30 s connect lobby      ends: closeMirrorLobby
     mirrorReveal    Level 3 Trial, 1 s crew reveal         ends: startMirrorShowtime
     mirrorShowtime  Level 3 Trial, 75 s presentation       ends: closeMirror
     geekWeek        Level 4 Trial, 180 s SQL puzzles       ends: closeGeekWeek (never closes early)
     blindBuild      Level 5 Trial, 150 s client hints      ends: closeBlindBuild (never closes early)
     bugBash         Level 6 Trial, 150 s code puzzles      ends: closeBugBash (never closes early)
     shelter         new Level 1 (not wired in), 120 s      ends: closeShelter (never closes early)
     writing         judged trials (no level uses one now)  ends: closeWriting
     glitchReport    until accusations close                ends: closeGlitchReport
     giftWindow                                             ends: closeGiftWindow (Lock-in, earnings)
     statsUpdate     after earnings                         ends: unplaced points by the bot rule, finishRound
     graduation      Level 7, placing the 3 final points    ends: unplaced points by the bot rule, the Gauntlet starts
     gauntlet        Level 7, 510 s Graduation Gauntlet     ends: closeGauntlet (never closes early), results
   A timer that ends opens the next one from its own deadline (decided), so a game that slept
   catches up exactly as if it never stopped. */
const TIMER_SECONDS = {
  intermission: STEP_SECONDS.intermission, openFloor: STEP_SECONDS.openFloor, sop: STEP_SECONDS.sopTrial,
  splitBrief: Trial.SplitBriefTrial.TRIAL_SECONDS,
  mirrorLobby: Trial.MirrorTrial.LOBBY_SECONDS,
  mirrorReveal: Trial.MirrorTrial.REVEAL_SECONDS,
  mirrorShowtime: Trial.MirrorTrial.SHOWTIME_SECONDS,
  geekWeek: Trial.GeekWeekTrial ? Trial.GeekWeekTrial.TRIAL_SECONDS : 120,
  blindBuild: Trial.BlindBuildTrial ? Trial.BlindBuildTrial.TRIAL_SECONDS : 150,
  bugBash: Trial.BugBashTrial ? Trial.BugBashTrial.TRIAL_SECONDS : 150,
  shelter: Trial.FalloutShelterTrial ? Trial.FalloutShelterTrial.TRIAL_SECONDS : 120,
  gauntlet: Trial.GauntletTrial ? Trial.GauntletTrial.LEVEL_SECONDS : 510,
  writing: Trial.JudgedTrial.WRITING_SECONDS, glitchReport: AUTO_ADVANCE_SECONDS.glitchReport,
  giftWindow: STEP_SECONDS.giftWindow, statsUpdate: AUTO_ADVANCE_SECONDS.statsUpdate, graduation: GRADUATION_PLACE_SECONDS,
};

class Game {
  /* attendance: Attendance settings (host dials): { idleMs, popupMs, maxPerRound }.
     clock: returns the time in ms. Times Attendance and the step timers. Tests pass a fake one.
     rng: the game's random numbers. Use Rng.seeded(seed) if the game will be saved (toJSON).
     hooks (optional, not saved): { onStart(game, timerName), onVoteStart(game, vote), beforeClose(game, timerName), onTick(game, now), onGift(game, gift), onReadyCheck(game) }.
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
    this._closingPhase = null;
    this._fastForwarding = false;
    this._timer = this._makeTimer(clock);
    this._ready = new ReadyCheck();
    this._syncReady();
    this.syncAttendance();   // starts in intermission before start(): paused
  }

  _makeTimer(clock) {
    return new Timer({
      clock,
      durations: TIMER_SECONDS,
      getPhase: () => { const name = this.timerName(); return name ? { name, key: this.level + ":" + name } : null; },
      onStart: name => {
        if (name === "splitBrief") this._startSplitBrief();
        if (this.hooks.onStart) this.hooks.onStart(this, name);
      },
      onClose: name => {
        if (name === "splitBrief") this._checkTwist(this.now());
        this._closingPhase = name;
        try {
          if (name === "mirrorShowtime") this._advanceMirrorShowtime(this.now());
          if (this.hooks.beforeClose) this.hooks.beforeClose(this, name);
          this._closeTimerPhase(name);
        } finally {
          this._closingPhase = null;
        }
      },
    });
  }

  /* ----- step timers (Part 13) ----- */
  get timer() { return this._timer.current ? { ...this._timer.current } : null; }
  get running() { return this._timer.running; }
  now() { return this._timer.now(); }
  start() { const t = this._timer.start(); this.syncAttendance(); return t; }
  /* Which timed phase should be running right now, or null. */
  timerName() {
    const s = this.step;
    if (s === "intermission") return this.level === 0 ? "intermission" : null;
    if (s === "openFloor" || s === "giftWindow") return s;
    if (s === "trial") {
      const t = this.round.trial;
      if (t instanceof Trial.SopTrial && !this.didRun("runTrial")) return "sop";
      if (t instanceof Trial.SplitBriefTrial && !this.didRun("runTrial")) return "splitBrief";
      if (t instanceof Trial.MirrorTrial && !this.didRun("runTrial")) {
        if (t.phase === "lobby") return "mirrorLobby";
        if (t.phase === "reveal") return "mirrorReveal";
        if (t.phase === "showtime") return "mirrorShowtime";
        return null;
      }
      if (Trial.GeekWeekTrial && t instanceof Trial.GeekWeekTrial && !this.didRun("runTrial")) return "geekWeek";
      if (Trial.BlindBuildTrial && t instanceof Trial.BlindBuildTrial && !this.didRun("runTrial")) return "blindBuild";
      if (Trial.BugBashTrial && t instanceof Trial.BugBashTrial && !this.didRun("runTrial")) return "bugBash";
      if (Trial.FalloutShelterTrial && t instanceof Trial.FalloutShelterTrial && !this.didRun("runTrial")) return "shelter";
      if (t instanceof Trial.JudgedTrial && t.writing === "open") return "writing";
      return null;
    }
    if (s === "glitchReport") return this.didRun("endGlitchReport") ? null : "glitchReport";
    if (s === "statsUpdate") return this.didRun("computeEarnings") ? "statsUpdate" : null;
    if (s === "graduation") {
      if (this.over) return null;
      const g = this._gauntletTrial();
      if (g && g.started) return g.closed ? null : "gauntlet";
      return "graduation";
    }
    return null;
  }
  refreshTimer() { this._timer.refresh(); }
  secondsLeft(now) { return this._timer.secondsLeft(now); }
  timerView(now) {
    const cur = this._timer.current;
    return cur ? { name: cur.name, secondsLeft: this._timer.secondsLeft(now) } : null;
  }
  /* Pure read: earliest pending rule deadline { at, reason } when rules must act with no player
     input, or null if nothing is pending. Rule deadlines only (never bot schedules; bots catch up
     via onTickTo). Never mutates game state, save data, or Rng. Stable tie-break order. */
  nextWakeAt(now = this.now()) {
    if (this._ready.key && !this._readyActive().some(p => !this._ready.has(p.id))) {
      return { at: now, reason: "readyCheckMet" };
    }
    let best = null;
    const consider = (at, reason) => {
      if (typeof at !== "number" || !Number.isFinite(at)) return;
      if (!best || at < best.at) best = { at, reason };
    };
    const cur = this._timer.current;
    if (cur && typeof cur.deadline === "number") {
      consider(cur.deadline, "timer:" + cur.name);
    }
    if (this.step === "trial" && !this.didRun("runTrial")) {
      const t = this.round && this.round.trial;
      if (t instanceof Trial.SplitBriefTrial && !t.twistFired && t.twistDeadline != null) {
        consider(t.twistDeadline, "splitBriefTwist");
      }
      if (this._isMirrorShowtimeActive()) {
        const activeHumanIds = this._activeMirrorHumanIds();
        for (const team of this.teams) {
          if (t.isBotOnlyTeam(team) || t.isTeamFailed(team) || t.lockedAttentionFor(team) !== null) continue;
          const setup = t.peekSetupDeadline(team, { activeHumanIds, now });
          if (setup) consider(setup.at, setup.reason);
          const danceAt = t.nextDanceDeadline(team, { activeHumanIds, includeSpawns: false });
          if (danceAt != null) consider(danceAt, "mirrorDanceMiss");
        }
      }
      if (Trial.BlindBuildTrial && t instanceof Trial.BlindBuildTrial && t.started && !t.ranking && t.twistPendingAt != null) {
        consider(t.twistPendingAt, "blindBuildTwist");
      }
    }
    if (this.step === "graduation" && !this.over) {
      const g = this._gauntletTrial();
      if (g && g.started && !g.closed) {
        const wildAt = g.wildPendingAt;
        if (wildAt != null) {
          consider(wildAt, wildAt === g.jvAt ? "gauntletWildJv" : "gauntletWildB");
        }
        const puzzleWake = g.nextPuzzleDeadline(now);
        if (puzzleWake) consider(puzzleWake.at, puzzleWake.reason);
      }
    }
    for (const p of this.players) {
      if (p.isBot || p.isStuck() || this.attendancePausedFor(p)) continue;
      const att = this.attendance.nextDeadline(p, now);
      if (att) consider(att.at, att.reason);
    }
    return best;
  }
  _startSplitBrief() {
    const t = this.round && this.round.trial;
    if (!(t instanceof Trial.SplitBriefTrial)) return;
    if (t.twistDeadline == null && !t.twistFired) {
      t.setTwistDeadline(this.now() + Trial.SplitBriefTrial.TWIST_SECONDS * 1000);
    }
  }
  _wireSplitBrief(t) {
    if (!(t instanceof Trial.SplitBriefTrial)) return;
    t.onAllLocked = () => {
      if (this.running) this.closeTimer(this.now());
      else this.closeSplitBrief();
    };
  }
  _checkTwist(now) {
    if (this.step !== "trial" || this.didRun("runTrial")) return false;
    const t = this.round && this.round.trial;
    if (!(t instanceof Trial.SplitBriefTrial)) return false;
    if (t.twistFired || t.twistDeadline == null || now < t.twistDeadline) return false;
    return t.fireTwist(this.teams);
  }
  tick(now = this.now()) {
    this._checkTwist(now);
    const closed = [];
    if (this._isMirrorShowtimeActive()) {
      const cur = this._timer.current;
      const cap = this.running && cur && cur.name === "mirrorShowtime" ? Math.min(now, cur.deadline) : now;
      const hadShowtimeTimer = this.running && cur && cur.name === "mirrorShowtime";
      if (this._advanceMirrorShowtime(cap) && hadShowtimeTimer) closed.push("mirrorShowtime");
    }
    closed.push(...this._timer.tick(now));
    this._blindBuildClock(now);   // Level 5: runs to the tick time, capped at the trial deadline
    this._bugBashClock(now);      // Level 6: the same, for Bug Bash bots
    this._shelterClock(now);      // Fallout Shelter: the same, capped at its deadline
    this._gauntletClock(now);     // Level 7: wild cards and Gauntlet bots, in time order, capped at the deadline
    this._checkTwist(now);
    if (this._isMirrorShowtimeActive()) {
      const cur = this._timer.current;
      const cap = this.running && cur && cur.name === "mirrorShowtime" ? Math.min(now, cur.deadline) : now;
      const hadShowtimeTimer = this.running && cur && cur.name === "mirrorShowtime";
      if (this._advanceMirrorShowtime(cap) && hadShowtimeTimer) closed.push("mirrorShowtime");
    }
    if (this.hooks.onTick) this.hooks.onTick(this, now);
    if (this._isMirrorShowtimeActive()) {
      const cur = this._timer.current;
      const hadShowtimeTimer = this.running && cur && cur.name === "mirrorShowtime";
      if (this._advanceMirrorShowtime(now) && hadShowtimeTimer) closed.push("mirrorShowtime");
    }
    if (this._maybeCloseVote()) closed.push("vote");
    if (this._maybeStartGauntlet(now)) closed.push("graduation");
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
      case "splitBrief": this.closeSplitBrief(); break;
      case "mirrorLobby": this.closeMirrorLobby(); break;
      case "mirrorReveal": this.startMirrorShowtime(); break;
      case "mirrorShowtime": this.closeMirror(); break;
      case "geekWeek": this.closeGeekWeek(); break;
      case "blindBuild": {   // catch up to the close time, never past the trial deadline
        const end = this._timer.current ? this._timer.current.deadline : this.now();
        this._blindBuildClock(Math.min(this.now(), end));
        this.closeBlindBuild();
        break;
      }
      case "bugBash": {      // catch up to the close time, never past the trial deadline
        const end = this._timer.current ? this._timer.current.deadline : this.now();
        this._bugBashClock(Math.min(this.now(), end));
        this.closeBugBash();
        break;
      }
      case "shelter": {      // catch up to the close time, never past the trial deadline
        const end = this._timer.current ? this._timer.current.deadline : this.now();
        this._shelterClock(Math.min(this.now(), end));
        this.closeShelter();
        break;
      }
      case "writing": this.closeWriting(); break;
      case "glitchReport": this.closeGlitchReport(); break;
      case "giftWindow": this.closeGiftWindow(); break;
      case "statsUpdate": this.placeAllRemaining(); this.finishRound(); break;
      case "graduation": this.placeAllRemaining(); if (this._gauntletTrial()) this._startGauntlet(); else this.results(); break;
      case "gauntlet": {    // catch up to the close time, never past the deadline, then the end
        const end = this._timer.current ? this._timer.current.deadline : this.now();
        this._gauntletClock(Math.min(this.now(), end));
        this.closeGauntlet(Math.min(this.now(), end));
        this.results();
        break;
      }
    }
  }
  /* Timer ran out at Stats Update or Graduation: everyone's unplaced points go in by the bot rule.
     Points a player already picked (their draft) stay. */
  placeAllRemaining() {
    this.economy.placeAllRemaining(this.players, this.step === "graduation");
  }

  /* True if this player's Attendance timer should be paused right now:
     - the game is over (results() ran),
     - Glitch Report or Stats Update (auto-advance steps),
     - Level 0 Intermission before the game starts (intro), or Intermission after Level 7,
     - this player already clicked Ready on the current Ready Check, or
     - Graduation, once the player has no Round 7 points left to place (placed them all, or had 0 to place). */
  attendancePausedFor(p) {
    if (this.over) return true;
    if (PAUSED_STEPS.includes(this.step)) return true;
    if (this.step === "intermission" && ((this.level === 0 && !this.running) || this.level >= 7)) return true;
    if (this._ready.key && this._ready.has(p.id)) return true;
    if (this.step === "graduation") {
      const g = this._gauntletTrial();
      if (g && g.started) return g.finished(p);   // the Gauntlet: input counts until you finish
      return p.earned === 0;
    }
    return false;
  }
  /* True when missed check-ins only set idle with no glitch (Briefing and Intermission). */
  _attendanceIdleOnly() {
    return this.step === "briefing" || this.step === "intermission";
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
  checkAttendance(now = this.now()) {
    const out = [];
    this.syncAttendance(now);
    const idleOnly = this._attendanceIdleOnly();
    for (const p of this.players) {
      if (p.isBot) continue;
      let r = this.attendance.check(p, now, { countMiss: !idleOnly });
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
  /* Server-ready attendance check on Game's own clock (this.now()). Checks every human player so
     a closed browser tab never skips a player's check. */
  pollAttendance() {
    return this.checkAttendance(this.now());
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
     have a key: intermission (Start Level / Next Level), briefing (Open the floor / Graduation),
     a Run Trial level before runTrial (trialRun), and any trial level after the run, before
     All-hands pays the costs (trialPay). */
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
    if (key === "intermission") {
      if (this.timer) { this.closeTimer(); return null; }
      const round = this.startNextRound();
      if (!this.running) this.start();
      return round;
    }
    if (key === "briefing") { this.advance(); return null; }
    if (key === "trialRun") return this.runTrial();
    if (key === "trialPay") return this.endTrial();
    return null;
  }
  /* Re-sync the check with the current step. Fires the bot hook only when a new check opens. */
  _syncReady() {
    if (this._fastForwarding) { this._ready.clear(); return; }
    const key = this._readyKey();
    if (this._ready.openFor(key)) {
      if (key && this.hooks.onReadyCheck) this.hooks.onReadyCheck(this);
      this.syncAttendance();
    }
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
    this.syncAttendance();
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
    if (step === "trial" && this.round.trial instanceof Trial.SplitBriefTrial) {
      if (!this.round.trial.dealt) this.round.trial.deal(this.teams);
      this._wireSplitBrief(this.round.trial);
    }
    if (step === "trial" && this.round.trial instanceof Trial.MirrorTrial) {
      if (!this.round.trial.lobbyStarted) this.round.trial.startLobby(this.teams);
    }
    if (step === "trial" && this.round.trial instanceof Trial.JudgedTrial && !this.host) {
      if (!this.round.trial.writing) this.round.trial.startWriting({ host: this.host, prompts: this.prompts });
    }
    if (step === "trial" && Trial.GeekWeekTrial && this.round.trial instanceof Trial.GeekWeekTrial) {
      if (!this.round.trial.started) this.round.trial.start(this.teams, this.now());
    }
    if (step === "trial" && Trial.BlindBuildTrial && this.round.trial instanceof Trial.BlindBuildTrial) {
      if (!this.round.trial.started) this.round.trial.start(this.teams, this.now());
    }
    if (step === "trial" && Trial.BugBashTrial && this.round.trial instanceof Trial.BugBashTrial) {
      if (!this.round.trial.started) this.round.trial.start(this.teams, this.now());
    }
    if (step === "trial" && Trial.FalloutShelterTrial && this.round.trial instanceof Trial.FalloutShelterTrial) {
      if (!this.round.trial.started) this.round.trial.start(this.teams, this.now());
    }
    this._syncReady();
    this.syncAttendance();
    this.refreshTimer();
    if (step === "graduation") this._maybeStartGauntlet();
    return step;
  }
  setTrialForTest(trial) {
    if (!this.round || this.round.isFinal) throw new Error("No active trial round.");
    this.round.trial = trial;
    if (this.step === "trial" && trial instanceof Trial.SplitBriefTrial) {
      if (!trial.dealt) trial.deal(this.teams);
      this._wireSplitBrief(trial);
      this.refreshTimer();
    }
    if (this.step === "trial" && trial instanceof Trial.MirrorTrial) {
      if (!trial.lobbyStarted) trial.startLobby(this.teams);
      this.refreshTimer();
    }
    if (this.step === "trial" && Trial.GeekWeekTrial && trial instanceof Trial.GeekWeekTrial) {
      if (!trial.started) trial.start(this.teams, this.now());
      this.refreshTimer();
    }
    if (this.step === "trial" && Trial.BlindBuildTrial && trial instanceof Trial.BlindBuildTrial) {
      if (!trial.started) trial.start(this.teams, this.now());
      this.refreshTimer();
    }
    if (this.step === "trial" && Trial.BugBashTrial && trial instanceof Trial.BugBashTrial) {
      if (!trial.started) trial.start(this.teams, this.now());
      this.refreshTimer();
    }
    if (this.step === "trial" && Trial.FalloutShelterTrial && trial instanceof Trial.FalloutShelterTrial) {
      if (!trial.started) trial.start(this.teams, this.now());
      this.refreshTimer();
    }
    this._syncReady();
  }

  startNextRound() {
    if (this.level >= 7) throw new Error("The game is over.");
    if (this.round && !this.didRun("finishRound")) throw new Error("Finish this round first (finishRound).");
    this.level += 1;
    this.round = new Round(this.level);
    if (!this.round.isFinal || this.round.trialKind === "gauntlet") this.round.trial = Trial.forRound(this.round, this.rng);
    this.players.forEach(p => p.resetRoundFlags());
    this.teams.forEach(t => t.resetRound());
    if (this.round.isFinal) {
      for (const p of this.players) if (!p.isStuck()) p.earned = Math.min(Economy.POINTS.final, p.roomLeft());
    }
    this.quietHeartBuff();
    this._syncReady();
    this.syncAttendance();
    this.refreshTimer();
    return this.round;
  }

  /* Dev jump (remove or gate before Base44): fast-forward this game to targetLevel's briefing.
     During fast-forward, human players act via the existing bot rules (hooks / auto-pilot). */
  jumpToLevel(targetLevel) {
    if (!Number.isInteger(targetLevel) || targetLevel < 1 || targetLevel > Round.LEVELS.length) {
      throw new Error("No level " + targetLevel);
    }
    if (this.level === targetLevel && this.step === "briefing") {
      if (!this.running) this.start();
      return this.round;
    }
    if (this.level > targetLevel || (this.level === targetLevel && this.step !== "briefing")) {
      throw new Error("Cannot jump backward on an active game.");
    }
    if (!this.running) this.start();

    const humans = this.players.filter(p => !p.isBot);
    const setBotPilot = on => {
      for (const p of humans) {
        p.isBot = on;
        if (!p.isStuck()) p.idle = false;
      }
    };
    const setMirrorAutoPilot = () => {
      for (const p of humans) {
        p.isBot = false;
        if (!p.isStuck()) p.idle = true;
      }
    };
    const timerIs = name => !!(this._timer.current && this._timer.current.name === name);

    try {
      this._fastForwarding = true;
      this._ready.clear();
      setBotPilot(true);
      let guard = 0;
      while (!(this.level === targetLevel && this.step === "briefing")) {
        if (++guard > 200) throw new Error("Jump loop.");
        const s = this.step;
        if (s === "intermission") {
          if (timerIs("intermission")) this._timer.closeAt(this._timer.current.deadline);
          else this.startNextRound();
        } else if (s === "briefing") {
          this.advance();
        } else if (s === "openFloor") {
          if (this.hooks.onFastForward) this.hooks.onFastForward(this, "openFloor");
          if (timerIs("openFloor")) this._timer.closeAt(this._timer.current.deadline);
          else {
            if (this.hooks.beforeClose) this.hooks.beforeClose(this, "openFloor");
            this.advance();
          }
        } else if (s === "trial") {
          const t = this.round.trial;
          if (!this.didRun("runTrial")) {
            if (t instanceof Trial.MirrorTrial) {
              const hasMixed = this.teams.some(team => !t.isBotOnlyTeam(team));
              if (hasMixed) setMirrorAutoPilot();
              if (timerIs("mirrorLobby") || timerIs("mirrorReveal") || timerIs("mirrorShowtime")) {
                this._timer.closeAt(this._timer.current.deadline);
              } else if (t.phase === "lobby") {
                if (this.hooks.beforeClose) this.hooks.beforeClose(this, "mirrorLobby");
                this.closeMirrorLobby();
              } else if (t.phase === "reveal") {
                this.startMirrorShowtime();
              } else {
                if (this.hooks.beforeClose) this.hooks.beforeClose(this, "mirrorShowtime");
                this.closeMirror({ showtimeSecondsLeft: 0 });
              }
              if (hasMixed && this.didRun("runTrial")) setBotPilot(true);
            } else if (t instanceof Trial.SopTrial) {
              if (timerIs("sop")) this._timer.closeAt(this._timer.current.deadline);
              else this.closeSop();
            } else if (t instanceof Trial.SplitBriefTrial) {
              if (timerIs("splitBrief")) this._timer.closeAt(this._timer.current.deadline);
              else {
                if (!t.twistFired) t.fireTwist(this.teams);
                if (this.hooks.beforeClose) this.hooks.beforeClose(this, "splitBrief");
                this.closeSplitBrief();
              }
            } else if (Trial.GeekWeekTrial && t instanceof Trial.GeekWeekTrial) {
              if (timerIs("geekWeek")) this._timer.closeAt(this._timer.current.deadline);
              else {
                if (this.hooks.beforeClose) this.hooks.beforeClose(this, "geekWeek");
                this.closeGeekWeek();
              }
            } else if (Trial.BlindBuildTrial && t instanceof Trial.BlindBuildTrial) {
              if (timerIs("blindBuild")) this._timer.closeAt(this._timer.current.deadline);
              else {
                this._blindBuildClock(this.now());
                this.closeBlindBuild();
              }
            } else if (Trial.BugBashTrial && t instanceof Trial.BugBashTrial) {
              if (timerIs("bugBash")) this._timer.closeAt(this._timer.current.deadline);
              else {
                this._bugBashClock(this.now());
                this.closeBugBash();
              }
            } else if (Trial.FalloutShelterTrial && t instanceof Trial.FalloutShelterTrial) {
              if (timerIs("shelter")) this._timer.closeAt(this._timer.current.deadline);
              else {
                this._shelterClock(this.now());
                this.closeShelter();
              }
            } else if (t instanceof Trial.JudgedTrial) {
              if (!t.writing) {
                if (this.host && !t.prompt) {
                  this.setPrompt(Math.floor(this.rng() * Trial.JudgedTrial.prompts(this.level).length));
                }
                this.startWriting();
              } else if (t.writing === "open") {
                if (this.hooks.onFastForward) this.hooks.onFastForward(this, "writing");
                if (t.writing === "open") {
                  if (timerIs("writing")) this._timer.closeAt(this._timer.current.deadline);
                  else this.closeWriting();
                }
              } else if (!t.vote) {
                this.startVote();
              } else {
                if (this.hooks.onFastForward) this.hooks.onFastForward(this, "vote");
                if (!this.didRun("runTrial")) this.runTrial();
              }
            } else {
              this.runTrial();
            }
          } else {
            if (!this.didRun("payTrialCosts")) this.endTrial();
            else this.advance();
          }
        } else if (s === "glitchReport") {
          if (!this.didRun("endGlitchReport")) {
            if (timerIs("glitchReport")) this._timer.closeAt(this._timer.current.deadline);
            else {
              if (this.hooks.beforeClose) this.hooks.beforeClose(this, "glitchReport");
              this.closeGlitchReport();
            }
          } else {
            this.advance();
          }
        } else if (s === "giftWindow") {
          if (this.hooks.onFastForward) this.hooks.onFastForward(this, "giftWindow");
          if (timerIs("giftWindow")) this._timer.closeAt(this._timer.current.deadline);
          else this.closeGiftWindow();
        } else if (s === "lockIn") {
          if (!this.didRun("lockIn")) this.lockIn();
          this.advance();
        } else if (s === "statsUpdate") {
          if (!this.didRun("computeEarnings")) this.computeEarnings();
          else if (timerIs("statsUpdate")) this._timer.closeAt(this._timer.current.deadline);
          else {
            this.placeAllRemaining();
            this.finishRound();
          }
        } else {
          throw new Error("Cannot fast-forward from step " + s + ".");
        }
      }
    } finally {
      const now = this.now();
      for (const p of humans) {
        p.isBot = false;
        if (!p.isStuck()) p.idle = false;
        if (p.lastActivity != null && p.lastActivity > now) p.lastActivity = now;
        if (p.attendanceResumeAt != null && p.attendanceResumeAt > now) p.attendanceResumeAt = now;
        if (p.attendanceMissAt != null && p.attendanceMissAt > now) p.attendanceMissAt = now;
      }
      this._fastForwarding = false;
      this._syncReady();
      this.syncAttendance(now);
      this.refreshTimer();
    }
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
    const pl = this._resolvePlayer(p);
    const target = (to && typeof to === "object") ? to : this.teams.find(t => t.id === to);
    const from = pl ? this.teamOf(pl) : null;
    const why = this.wrongStep("openFloor") ||
      (!pl ? "Unknown player." : null) ||
      (!from ? "No team for player." : null) ||
      (!this.teams.includes(target) ? "No such team." : null) ||
      (from === target ? "You are already on that team." : null) ||
      (pl.isStuck() ? "You are Stuck." : null) ||
      (pl.sabotagesThisRound > 0 ? "You sabotaged this round. You cannot switch teams this round." : null) ||
      (from.size() - 1 < Team.MIN ? from.name + " would drop below " + Team.MIN + " members." : null) ||
      (target.size() + 1 > Team.MAX ? target.name + " is full (" + Team.MAX + " members)." : null);
    if (why) return { ok: false, reason: why };
    if (this.round) this.round.declinePendingFor(pl);
    from.remove(pl);
    target.add(pl);
    this.log.push({ level: this.level, event: "switchTeam", player: pl.id, from: from.id, to: target.id });
    return { ok: true, from, to: target };
  }

  /* 2. Trial. The round's Trial ranks the teams; the top half win.
     Level 1: the screen sets a team's SOP score (teams with none get a random score).
     Level 6: players cast votes on startVote(), then runTrial. */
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
    this._syncReady();
    return out;
  }
  /* The team's shared SOP board (Level 1): the steps in board order. Any active teammate can edit it. */
  sopBoard(team) {
    return this.round && this.round.trial instanceof Trial.SopTrial
      ? this.round.trial.sopBoard(this.round, team)
      : Trial.SopTrial.sopBoard(this.round, team);
  }
  sopOrder() { return this.round && this.round.trial instanceof Trial.SopTrial ? this.round.trial.pileOrder(this.round.n) : []; }
  _isSopSubmitted(team) {
    if (!this.round || !team) return false;
    const t = this.round.trial;
    if (t instanceof Trial.SopTrial && t.isSubmitted(team)) return true;
    return this.round.completed.has("submitSop");
  }
  _isSopTimedOut(team) {
    if (!this.round || !team) return false;
    const t = this.round.trial;
    if (t instanceof Trial.SopTrial && t.timedOutRecorded) return t.isTimedOut(team);
    return !!this.round.sopTimedOut && !this._isSopSubmitted(team);
  }
  setSopBoard(p, built) {
    const pl = this._resolvePlayer(p);
    const team = pl ? this.teamOf(pl) : null;
    const why = this.wrongStep("trial") ||
      (!(this.round.trial instanceof Trial.SopTrial) ? "This level has no SOP." : null) ||
      (!pl ? "Unknown player." : null) ||
      (!team ? "No team for player." : null);
    if (why) return { ok: false, reason: why };
    return this.round.trial.setSopBoard(this.round, pl, team, built);
  }
  canSubmitSop(p) {
    if (this.step !== "trial" || this.didRun("runTrial")) return false;
    if (!(this.round && this.round.trial instanceof Trial.SopTrial)) return false;
    const pl = this._resolvePlayer(p);
    const team = pl ? this.teamOf(pl) : null;
    if (!pl || !team || !pl.isActive() || this._isSopSubmitted(team)) return false;
    return Trial.SopTrial.canSubmit(this.sopBoard(team));
  }
  /* Player clicks Submit SOP: locks only their team's SOP board (blank allowed); never closes the SOP timer early. */
  submitSop(p, built) {
    const pl = this._resolvePlayer(p);
    const team = pl ? this.teamOf(pl) : null;
    const why = this.wrongStep("trial") ||
      (!(this.round.trial instanceof Trial.SopTrial) ? "This level has no SOP." : null) ||
      (!pl ? "Unknown player." : null) ||
      (!team ? "No team for player." : null) ||
      (pl.isStuck() ? "You are Stuck." : null) ||
      (pl.idle ? "You are idle." : null) ||
      (this._isSopSubmitted(team) ? "Your team already submitted the SOP." : null);
    if (why) return { ok: false, reason: why };
    const board = built === undefined ? this.sopBoard(team) : built;
    const res = this.round.trial.setSopBoard(this.round, pl, team, board);
    if (!res.ok) return res;
    this.round.trial.markSubmitted(team);
    return { ok: true, board: this.sopBoard(team).slice() };
  }
  /* The SOP timer ended: every team with a player on it scores its board as it stands
     (placing nothing scores 0); bot-only teams get a random score. Then the trial ranks the teams.
     Results per team id: { right, endlessOut, score } in round.sopResults. */
  closeSop() {
    const trial = this.sop();
    const ranking = trial.closeSop(this.round, this.teams);
    this.round.sopTimedOut = this.teams.some(t => trial.isTimedOut(t));
    for (const t of this.teams) {
      if (this.round.sopResults[t.id] && this.round.sopResults[t.id].endlessOut) {
        for (const p of t.members) this.recordAnomaly(p, "loop");
      }
    }
    this.refreshTimer();
    this._syncReady();
    return ranking;
  }
  splitBrief() {
    this.mustBe("trial");
    if (!(this.round.trial instanceof Trial.SplitBriefTrial)) throw new Error("This level has no Split Brief.");
    return this.round.trial;
  }
  closeSplitBrief() {
    const ranking = this.splitBrief().closeSplitBrief(this.round, this.teams);
    this.refreshTimer();
    this._syncReady();
    return ranking;
  }
  _splitBriefWhy() {
    return this.wrongStep("trial") || (!(this.round.trial instanceof Trial.SplitBriefTrial) ? "This level has no Split Brief." : null);
  }
  splitBriefPostNote(p, text) {
    const why = this._splitBriefWhy();
    return why ? { ok: false, reason: why } : this.round.trial.postNote(p, text);
  }
  splitBriefSetBoard(p, taskIds) {
    const why = this._splitBriefWhy();
    return why ? { ok: false, reason: why } : this.round.trial.setBoard(p, taskIds);
  }
  splitBriefLockIn(p) {
    const why = this._splitBriefWhy();
    return why ? { ok: false, reason: why } : this.round.trial.lockIn(p);
  }
  splitBriefView(p) {
    const t = this.round && this.round.trial;
    if (!(t instanceof Trial.SplitBriefTrial)) return null;
    const pl = this._resolvePlayer(p);
    const team = pl ? this.teamOf(pl) : null;
    if (!pl || !team) return null;
    const closed = this.didRun("runTrial") || !!t.ranking;
    const board = t.boardFor(team);
    const tc = t.twistFor(pl);
    const maxScore = Trial.SplitBriefTrial.MAX_SCORE;
    const ranking = closed
      ? (t.ranking || []).map(r => ({
          place: r.place,
          teamId: r.team.id,
          teamName: r.team.name,
          isMine: r.team === team,
          base: r.base,
          score: r.score,
          shownScore: roundDisplayScore(r.score, maxScore),
          won: r.won,
        }))
      : null;
    const mine = ranking ? ranking.find(r => r.isMine) : null;
    return {
      done: closed,
      scenarioTitle: t.scenario.title,
      tasks: t.tasks,
      cards: t.cardsFor(pl).map(({ id, title, text }) => ({ id, title, text })),
      twistFired: t.twistFired,
      twistCard: tc ? { id: tc.id, title: tc.title, text: tc.text } : null,
      notes: t.notesFor(team),
      notesLeft: t.notesLeft(pl),
      board,
      locked: t.isLocked(team),
      maxScore,
      postTwistAnswer: closed ? t.postTwistAnswer : null,
      boardScore: closed ? Trial.SplitBriefTrial.score(board, t.postTwistAnswer) : null,
      shownScore: mine ? mine.shownScore : null,
      winnersCount: ranking ? Trial.winners(ranking.length) : 0,
      ranking,
    };
  }
  /* ----- Level 4 Geek Week (SQL keyword puzzles) ----- */
  geekWeek() {
    this.mustBe("trial");
    if (!(Trial.GeekWeekTrial && this.round.trial instanceof Trial.GeekWeekTrial)) throw new Error("This level has no Geek Week trial.");
    return this.round.trial;
  }
  /* The 180 s timer ran out: rank the teams as the puzzles stand. The trial never closes early. */
  closeGeekWeek() {
    const ranking = this.geekWeek().close(this.round, this.teams);
    this.refreshTimer();
    this._syncReady();
    return ranking;
  }
  _geekWeekWhy() {
    return this.wrongStep("trial") ||
      (!(Trial.GeekWeekTrial && this.round.trial instanceof Trial.GeekWeekTrial) ? "This level has no Geek Week trial." : null) ||
      (this.didRun("runTrial") ? "The trial is closed." : null);
  }
  /* Submit one full attempt: tiles = bank indices in blank order for the player's current puzzle. */
  geekWeekCheck(p, puzzleId, tiles) {
    const why = this._geekWeekWhy();
    if (why) return { ok: false, reason: why };
    const pl = this._resolvePlayer(p);
    if (!pl) return { ok: false, reason: "Unknown player." };
    if (pl.isStuck()) return { ok: false, reason: "Stuck players cannot answer." };
    if (pl.idle || !pl.isActive()) return { ok: false, reason: "Idle players cannot answer." };
    this.activity(pl);
    return this.round.trial.check(pl, puzzleId, tiles);
  }
  geekWeekSkip(p) {
    const why = this._geekWeekWhy();
    if (why) return { ok: false, reason: why };
    const pl = this._resolvePlayer(p);
    if (!pl) return { ok: false, reason: "Unknown player." };
    if (pl.isStuck()) return { ok: false, reason: "Stuck players cannot act." };
    if (pl.idle || !pl.isActive()) return { ok: false, reason: "Idle players cannot act." };
    this.activity(pl);
    return this.round.trial.skip(pl);
  }
  /* Player-scoped read-only view: own puzzle and tile bank, own solved/mistakes, rounded team score,
     and (once closed) the final ranking with rounded scores only. Never answers, exact scores,
     the tie-break, bot flags, or other players' puzzles. */
  geekWeekView(p) {
    const t = this.round && this.round.trial;
    if (!(Trial.GeekWeekTrial && t instanceof Trial.GeekWeekTrial)) return null;
    const pl = this._resolvePlayer(p);
    const team = pl ? this.teamOf(pl) : null;
    if (!pl || !team) return null;
    const done = this.didRun("runTrial") || !!t.ranking;
    const st = t.started ? t.stateFor(pl) : { solved: 0, mistakes: 0, finished: false, puzzleNumber: 1 };
    const puzzle = t.started && !done ? t.currentPuzzle(pl) : null;
    const maxScore = Trial.GeekWeekTrial.MAX_SCORE;
    const ranking = done
      ? (t.ranking || []).map(r => ({
          place: r.place,
          teamId: r.team.id,
          teamName: r.team.name,
          isMine: r.team === team,
          shownScore: roundDisplayScore(r.score, maxScore),
          won: r.won,
        }))
      : null;
    const mine = ranking ? ranking.find(r => r.isMine) : null;
    return {
      done,
      kind: "geekWeek",
      level: this.level,
      secondsLeft: this.running ? Math.max(0, Math.ceil(this.secondsLeft() || 0)) : null,
      timeSeconds: Trial.GeekWeekTrial.TRIAL_SECONDS,
      puzzle: puzzle ? { id: puzzle.id, task: puzzle.task, parts: puzzle.parts.slice(), blankCount: puzzle.blanks.length, bank: puzzle.bank.slice() } : null,
      puzzleNumber: st.puzzleNumber,
      totalPuzzles: maxScore,
      solved: st.solved,
      mistakes: st.mistakes,
      skips: st.skips,
      finished: st.finished,
      teamScore: t.started ? Math.round(t.teamSolved(team)) : 0,
      maxScore,
      canAct: !done && pl.isActive(),
      isIdle: !!pl.idle,
      isStuck: pl.isStuck(),
      teamWon: mine ? mine.won : !!team.won,
      winnersCount: ranking ? Trial.winners(ranking.length) : 0,
      ranking,
    };
  }
  /* ----- Level 5 Blind Build (client hints, builders move blind) ----- */
  blindBuild() {
    this.mustBe("trial");
    if (!(Trial.BlindBuildTrial && this.round.trial instanceof Trial.BlindBuildTrial)) throw new Error("This level has no Blind Build trial.");
    return this.round.trial;
  }
  /* Level 5 clock: the twist is a rule, so Game fires it on its own clock, with or without bot
     hooks. Bot actions due before the twist deadline act first (through the onTickTo hook), the
     twist fires at its deadline, then bot actions due by `now` act against the moved target.
     With no hooks the bots never act and the twist still fires. `now` is capped at the trial
     deadline: no bot action or twist happens after the 150 s run out. */
  _blindBuildClock(now) {
    const t = this.round && this.round.trial;
    if (!(Trial.BlindBuildTrial && t instanceof Trial.BlindBuildTrial) || !t.started || t.ranking) return;
    now = Math.min(now, t.endsAt);
    const twistAt = t.twistPendingAt;
    if (twistAt != null && twistAt <= now) {
      if (this.hooks.onTickTo) this.hooks.onTickTo(this, twistAt, false);
      t.tick(twistAt);
    }
    if (this.hooks.onTickTo) this.hooks.onTickTo(this, now, true);
  }
  /* The 150 s timer ran out: rank the teams as the sliders stand. The trial never closes early. */
  closeBlindBuild() {
    const ranking = this.blindBuild().close(this.round, this.teams);
    this.refreshTimer();
    this._syncReady();
    return ranking;
  }
  _blindBuildWhy() {
    return this.wrongStep("trial") ||
      (!(Trial.BlindBuildTrial && this.round.trial instanceof Trial.BlindBuildTrial) ? "This level has no Blind Build trial." : null) ||
      (this.didRun("runTrial") ? "The trial is closed." : null);
  }
  /* A builder moves one slider of their own section. Values clamp to 0 to 250. */
  blindBuildSetSlider(p, setting, value) {
    const why = this._blindBuildWhy();
    if (why) return { ok: false, reason: why };
    const pl = this._resolvePlayer(p);
    if (!pl) return { ok: false, reason: "Unknown player." };
    if (pl.isStuck()) return { ok: false, reason: "Stuck players cannot act." };
    if (pl.idle || !pl.isActive()) return { ok: false, reason: "Idle players cannot act." };
    this.activity(pl);
    return this.round.trial.setSlider(pl, setting, value);
  }
  /* The client posts a distance word for one slider to the team feed (2 s cooldown), with an
     optional closer/further/steady trend the trial computes against that slider's last hint. */
  blindBuildSendHint(p, sectionId, setting, withTrend) {
    const why = this._blindBuildWhy();
    if (why) return { ok: false, reason: why };
    const pl = this._resolvePlayer(p);
    if (!pl) return { ok: false, reason: "Unknown player." };
    if (pl.isStuck()) return { ok: false, reason: "Stuck players cannot act." };
    if (pl.idle || !pl.isActive()) return { ok: false, reason: "Idle players cannot act." };
    this.activity(pl);
    return this.round.trial.sendHint(pl, sectionId, setting, this.now(), !!withTrend);
  }
  /* Player-scoped read-only view. The client sees the targets, all team values, the feed, the
     cooldown, a meter rounded to steps of 10, and the twist flag. A builder sees their own
     section and setting ids, all team values, the feed, and the twist flag, never the targets,
     the meter, or any hint math while the trial runs. Once it closes, everyone sees the
     targets (the design they built against). Never bot flags, exact scores, or other teams. */
  blindBuildView(p) {
    const t = this.round && this.round.trial;
    if (!(Trial.BlindBuildTrial && t instanceof Trial.BlindBuildTrial)) return null;
    const pl = this._resolvePlayer(p);
    const team = pl ? this.teamOf(pl) : null;
    if (!pl || !team) return null;
    const done = this.didRun("runTrial") || !!t.ranking;
    const maxScore = Trial.BlindBuildTrial.MAX_SCORE;
    const ranking = done
      ? (t.ranking || []).map(r => ({
          place: r.place,
          teamId: r.team.id,
          teamName: r.team.name,
          isMine: r.team === team,
          shownScore: roundDisplayScore(r.score, maxScore),
          won: r.won,
        }))
      : null;
    const mine = ranking ? ranking.find(r => r.isMine) : null;
    const role = t.started ? t.roleOf(pl) : null;
    const base = {
      done,
      kind: "blindBuild",
      level: this.level,
      role,
      secondsLeft: this.running ? Math.max(0, Math.ceil(this.secondsLeft() || 0)) : null,
      timeSeconds: Trial.BlindBuildTrial.TRIAL_SECONDS,
      maxScore,
      teamWon: mine ? mine.won : !!team.won,
      winnersCount: ranking ? Trial.winners(ranking.length) : 0,
      ranking,
      mine,
    };
    if (!t.started) return base;
    if (role === "client") {
      return {
        ...base,
        targets: t.targetsFor(team),
        values: t.valuesFor(team),
        feed: t.feedFor(team),
        cooldownLeft: t.cooldownLeft(team, this.now()),
        meter: Math.max(0, Math.min(maxScore, Math.round(t.teamScore(team) / 10) * 10)),
        twist: t.twistFlag(team),
      };
    }
    return {
      ...base,
      section: t.sectionOf(pl),
      values: t.valuesFor(team),
      feed: t.feedFor(team),
      twist: t.twistFlag(team),
      /* After close the design is revealed to everyone (a copy, like the client's). */
      ...(done ? { targets: t.targetsFor(team) } : {}),
    };
  }
  /* ----- Level 6 Bug Bash (find the bug, pick the fix) ----- */
  bugBash() {
    this.mustBe("trial");
    if (!(Trial.BugBashTrial && this.round.trial instanceof Trial.BugBashTrial)) throw new Error("This level has no Bug Bash trial.");
    return this.round.trial;
  }
  /* Level 6 clock: bot fixes due by `now` act through the onTickTo hook (no twist). `now` is
     capped at the trial deadline: no bot action happens after the 150 s run out. With no hooks
     the bots never act. */
  _bugBashClock(now) {
    const t = this.round && this.round.trial;
    if (!(Trial.BugBashTrial && t instanceof Trial.BugBashTrial) || !t.started || t.ranking) return;
    if (this.hooks.onTickTo) this.hooks.onTickTo(this, Math.min(now, t.endsAt), true);
  }
  /* The 150 s timer ran out: rank the teams as the puzzles stand. The trial never closes early. */
  closeBugBash() {
    const ranking = this.bugBash().close(this.round, this.teams);
    this.refreshTimer();
    this._syncReady();
    return ranking;
  }
  _bugBashWhy() {
    return this.wrongStep("trial") ||
      (!(Trial.BugBashTrial && this.round.trial instanceof Trial.BugBashTrial) ? "This level has no Bug Bash trial." : null) ||
      (this.didRun("runTrial") ? "The trial is closed." : null);
  }
  _bugBashPlayer(p) {
    const why = this._bugBashWhy();
    if (why) return { why };
    const pl = this._resolvePlayer(p);
    if (!pl) return { why: "Unknown player." };
    if (pl.isStuck()) return { why: "Stuck players cannot act." };
    if (pl.idle || !pl.isActive()) return { why: "Idle players cannot act." };
    return { pl };
  }
  /* Step 1, find: click a token of your current puzzle. Refused after the trial deadline. */
  bugBashClick(p, tokenIndex) {
    const { pl, why } = this._bugBashPlayer(p);
    if (why) return { ok: false, reason: why };
    this.activity(pl);
    return this.round.trial.click(pl, tokenIndex, this.now());
  }
  /* Step 2, fix: pick one of the 3 fixes by its place on your screen. Refused after the deadline. */
  bugBashPickFix(p, choiceIndex) {
    const { pl, why } = this._bugBashPlayer(p);
    if (why) return { ok: false, reason: why };
    this.activity(pl);
    return this.round.trial.pickFix(pl, choiceIndex, this.now());
  }
  /* Skip your current puzzle: it goes to the back of your queue and comes back after the others. */
  bugBashSkip(p) {
    const { pl, why } = this._bugBashPlayer(p);
    if (why) return { ok: false, reason: why };
    this.activity(pl);
    return this.round.trial.skip(pl, this.now());
  }
  /* Player-scoped read-only view: only your own current puzzle (language, tokens, error, step,
     the 3 fixes only in step 2, wrong attempts), your fixed count, why notes for puzzles you
     fixed, your rounded score, and your team's fixed count ("7 of 20"). Never the bug index,
     the correct fix, another player's puzzles, exact scores, or bot flags. After close: the
     ranking with rounded scores only. */
  bugBashView(p) {
    const t = this.round && this.round.trial;
    if (!(Trial.BugBashTrial && t instanceof Trial.BugBashTrial)) return null;
    const pl = this._resolvePlayer(p);
    const team = pl ? this.teamOf(pl) : null;
    if (!pl || !team) return null;
    const done = this.didRun("runTrial") || !!t.ranking;
    const maxScore = Trial.BugBashTrial.MAX_SCORE;
    const ranking = done
      ? (t.ranking || []).map(r => ({
          place: r.place,
          teamId: r.team.id,
          teamName: r.team.name,
          isMine: r.team === team,
          shownScore: roundDisplayScore(r.score, maxScore),
          won: r.won,
        }))
      : null;
    const mine = ranking ? ranking.find(r => r.isMine) : null;
    const own = t.started ? t.viewFor(pl) : null;
    return {
      done,
      kind: "bugBash",
      level: this.level,
      secondsLeft: this.running ? Math.max(0, Math.ceil(this.secondsLeft() || 0)) : null,
      timeSeconds: Trial.BugBashTrial.TRIAL_SECONDS,
      maxScore,
      puzzleNumber: own ? own.puzzleNumber : 1,
      canSkip: own && !done ? own.canSkip : false,
      totalPuzzles: Trial.BugBashTrial.SERIES_LENGTH,
      finished: own ? own.finished : false,
      puzzle: own && !done ? own.puzzle : null,
      fixedCount: own ? own.fixedCount : 0,
      notes: own ? own.notes : [],
      score: own ? own.score : 0,
      teamFixed: t.started ? t.teamFixed(team) : 0,
      teamTotal: t.started ? t.teamTotal(team) : team.members.length * Trial.BugBashTrial.SERIES_LENGTH,
      canAct: !done && pl.isActive(),
      isIdle: !!pl.idle,
      isStuck: pl.isStuck(),
      teamWon: mine ? mine.won : !!team.won,
      winnersCount: ranking ? Trial.winners(ranking.length) : 0,
      ranking,
      mine,
    };
  }
  /* ----- Fallout Shelter (new Level 1, not wired in yet): pack the shelter floor with bags ----- */
  shelter() {
    this.mustBe("trial");
    if (!(Trial.FalloutShelterTrial && this.round.trial instanceof Trial.FalloutShelterTrial)) throw new Error("This level has no Fallout Shelter trial.");
    return this.round.trial;
  }
  /* Fallout Shelter clock: runs to `now`, capped at the trial deadline (start + 120 s). The
     trial has no twist; bots will act here through the onTickTo hook. With no hooks nothing acts. */
  _shelterClock(now) {
    const t = this.round && this.round.trial;
    if (!(Trial.FalloutShelterTrial && t instanceof Trial.FalloutShelterTrial) || !t.started || t.ranking) return;
    if (this.hooks.onTickTo) this.hooks.onTickTo(this, Math.min(now, t.endsAt), true);
  }
  /* The 120 s timer ran out: rank the teams as the floors stand. The trial never closes early. */
  closeShelter() {
    const ranking = this.shelter().close(this.round, this.teams);
    this.refreshTimer();
    this._syncReady();
    return ranking;
  }
  _shelterPlayer(p) {
    const why = this.wrongStep("trial") ||
      (!(Trial.FalloutShelterTrial && this.round.trial instanceof Trial.FalloutShelterTrial) ? "This level has no Fallout Shelter trial." : null) ||
      (this.didRun("runTrial") ? "The trial is closed." : null);
    if (why) return { why };
    const pl = this._resolvePlayer(p);
    if (!pl) return { why: "Unknown player." };
    if (pl.isStuck()) return { why: "Stuck players cannot act." };
    if (pl.idle || !pl.isActive()) return { why: "Idle players cannot act." };
    return { pl };
  }
  /* Place a bag (bag id, turn 0 to 3, row, col of the turned shape's top-left), or move it if it
     is already on the floor. Refused after the trial deadline. */
  shelterPlace(p, bag, turn, row, col) {
    const { pl, why } = this._shelterPlayer(p);
    if (why) return { ok: false, reason: why };
    this.activity(pl);
    return this.round.trial.place(pl, bag, turn, row, col, this.now());
  }
  /* Pick up a placed bag. Refused after the trial deadline. */
  shelterPickUp(p, bag) {
    const { pl, why } = this._shelterPlayer(p);
    if (why) return { ok: false, reason: why };
    this.activity(pl);
    return this.round.trial.pickUp(pl, bag, this.now());
  }
  /* Player-scoped read-only view of your own floor: grid size, blocked cells, tray (id, shape
     cells, size per bag), placed bags, free and covered cell counts, time left, and whether you
     can act. Before close it never names the decoy or holds the solution. After close it adds
     your score, the decoy id, the solution layout, and the ranking with rounded scores. Never
     another player's floor or bot flags. */
  shelterView(p) {
    const t = this.round && this.round.trial;
    if (!(Trial.FalloutShelterTrial && t instanceof Trial.FalloutShelterTrial)) return null;
    const pl = this._resolvePlayer(p);
    const team = pl ? this.teamOf(pl) : null;
    if (!pl || !team) return null;
    const done = this.didRun("runTrial") || !!t.ranking;
    const maxScore = Trial.FalloutShelterTrial.MAX_SCORE;
    const ranking = done
      ? (t.ranking || []).map(r => ({
          place: r.place,
          teamId: r.team.id,
          teamName: r.team.name,
          isMine: r.team === team,
          shownScore: roundDisplayScore(r.score, maxScore),
          won: r.won,
        }))
      : null;
    const mine = ranking ? ranking.find(r => r.isMine) : null;
    const own = t.started ? t.viewFor(pl, { done }) : null;
    return {
      done,
      kind: "shelter",
      level: this.level,
      secondsLeft: this.running && !done ? Math.max(0, Math.ceil(this.secondsLeft() || 0)) : null,
      timeSeconds: Trial.FalloutShelterTrial.TRIAL_SECONDS,
      maxScore,
      ...(own || {}),
      canAct: !done && pl.isActive() && !(t.endsAt != null && this.now() > t.endsAt),
      isIdle: !!pl.idle,
      isStuck: pl.isStuck(),
      teamWon: mine ? mine.won : !!team.won,
      winnersCount: ranking ? Trial.winners(ranking.length) : 0,
      ranking,
      mine,
    };
  }  /* ----- Level 7 Graduation Gauntlet (rooms in order, settle, skip, buzzer, wild cards) ----- */
  _gauntletTrial() {
    const t = this.round && this.round.isFinal ? this.round.trial : null;
    return Trial.GauntletTrial && t instanceof Trial.GauntletTrial ? t : null;
  }
  gauntlet() {
    this.mustBe("graduation");
    const g = this._gauntletTrial();
    if (!g) throw new Error("This level has no Gauntlet.");
    return g;
  }
  /* The Gauntlet starts on the Graduation step once every player has locked their final points
     (or the 60 s placement timer ran out and placed the rest). No screen switch. */
  _startGauntlet() {
    const g = this._gauntletTrial();
    if (!g || g.started) return false;
    g.start(this.teams, this.now());
    this.syncAttendance();
    this.refreshTimer();
    return true;
  }
  /* Everyone has placed (Stuck players have nothing to place): end the placement step now. */
  _maybeStartGauntlet(now = this.now()) {
    const g = this._gauntletTrial();
    if (!g || g.started || this.step !== "graduation" || this.over) return false;
    if (!this.players.every(p => p.isStuck() || p.earned === 0)) return false;
    if (this._timer.current && this._timer.current.name === "graduation") this.closeTimer(now);
    else this._startGauntlet();
    return true;
  }
  /* Level 7 clock: the wild cards are rules, so Game fires them on its own clock; bot actions due
     before each wild card act first (onTickTo), then it fires, then the rest act. `now` is capped
     at the deadline: nothing happens after the 8:30 runs out. */
  _gauntletClock(now) {
    const g = this._gauntletTrial();
    if (!g || !g.started || g.closed) return;
    now = Math.min(now, g.endsAt);
    for (let guard = 0; guard < 4; guard++) {
      const w = g.wildPendingAt;
      if (w == null || w > now) break;
      if (this.hooks.onTickTo) this.hooks.onTickTo(this, w, false);
      g.fireWild(w);
    }
    if (this.hooks.onTickTo) this.hooks.onTickTo(this, now, true);
  }
  /* The timer ran out: everyone still running finishes with "lose" (a completed secret path still wins). */
  closeGauntlet(at = this.now()) {
    const g = this.gauntlet();
    g.close(at);
    this.syncAttendance();
    return g;
  }
  /* Level 7 ending from the Gauntlet: "Graduated" (buzzer in time and the checks passed),
     "<path> complete" (a completed secret path), else "Contract renewed". */
  _gauntletEnding(p) {
    const g = this._gauntletTrial();
    if (g.byBuzzer(p) && g.outcomeFor(p) === "win" && (!p.pathDone || p.graduates())) return { ending: "Graduated", wins: true };
    if (g.byBuzzer(p) && g.outcomeFor(p) === "win" && p.pathDone) return { ending: p.type.pathName + " complete", wins: true };   // the path counts only at the buzzer
    return { ending: "Contract renewed", wins: false };
  }
  _gauntletPlayer(p) {
    const why = this.wrongStep("graduation") || (this.over ? "The game is over." : null);
    if (why) return { why };
    const g = this._gauntletTrial();
    if (!g) return { why: "This level has no Gauntlet." };
    if (!g.started) return { why: "The Gauntlet starts when everyone has locked their final points." };
    const pl = this._resolvePlayer(p);
    if (!pl) return { why: "Unknown player." };
    return { pl, g };
  }
  _gauntletDo(p, fn) {
    const { pl, g, why } = this._gauntletPlayer(p);
    if (why) return { ok: false, reason: why };
    if (pl.isStuck()) return { ok: false, reason: "Stuck players cannot act." };
    if (pl.idle || !pl.isActive()) return { ok: false, reason: "Idle players cannot act." };
    this.activity(pl);
    return fn(g, pl, this.now());
  }
  /* Open your current room (only that one). Your position on the floor stays a screen matter. */
  gauntletOpenRoom(p, roomId) { return this._gauntletDo(p, (g, pl, now) => g.openRoom(pl, roomId, now)); }
  /* Answer the open room's puzzle: { correct } or a mistake (counted per room). */
  gauntletAnswer(p, input) { return this._gauntletDo(p, (g, pl, now) => g.answer(pl, input, now)); }
  /* Settle a solved room: pay ROOM_COST from payStat, the reward goes to rewardStat. */
  gauntletSettle(p, payStat, rewardStat) { return this._gauntletDo(p, (g, pl, now) => g.settle(pl, payStat, rewardStat, now)); }
  /* Skip after SKIP_AFTER_MISTAKES mistakes: pay the cost, no reward, the next room unlocks. */
  gauntletSkip(p, payStat) { return this._gauntletDo(p, (g, pl, now) => g.skip(pl, payStat, now)); }
  /* The buzzer in the Conference Room: finishes you and decides your outcome now. */
  gauntletPressBuzzer(p) { return this._gauntletDo(p, (g, pl, now) => g.pressBuzzer(pl, now)); }
  /* JV pop-ups: press one of a pop-up's buttons. */
  gauntletClosePopup(p, popupId, targetId) { return this._gauntletDo(p, (g, pl, now) => g.closePopup(pl, popupId, targetId, now)); }
  /* B coin flip: place +2 in, or pay -2 from, a stat you pick. */
  gauntletApplyCoin(p, stat) { return this._gauntletDo(p, (g, pl, now) => g.applyCoin(pl, stat, now)); }
  /* Finished players (ghosts) report which room they drift into. */
  gauntletGhostRoom(p, roomId) {
    const { pl, g, why } = this._gauntletPlayer(p);
    if (why) return { ok: false, reason: why };
    return g.ghostRoom(pl, roomId);
  }
  /* Player-scoped view: your own rooms, puzzle (no answers), mistakes, skip, pending settle, pop-ups
     (ids and buttons only, never which is fake), scatter room, coin, keycard, finished, your outcome
     once decided, and the public ghost list (name, room, crown or halo). Never other players' stats
     or progress, exact times of other players, or bot flags. */
  gauntletView(p) {
    const g = this._gauntletTrial();
    const pl = this._resolvePlayer(p);
    if (!g || !pl || !this.teamOf(pl)) return null;
    const base = {
      kind: "gauntlet",
      started: g.started,
      closed: g.closed,
      secondsLeft: this.running && g.started && !g.closed ? Math.max(0, Math.ceil(this.secondsLeft() || 0)) : null,
      timeSeconds: Trial.GauntletTrial.LEVEL_SECONDS,
      canAct: g.started && !g.closed && !this.over && pl.isActive(),
      isIdle: !!pl.idle,
      isStuck: pl.isStuck(),
    };
    if (!g.started) return { ...base, ghosts: [] };
    return { ...base, ...g.viewFor(pl, this.now()), ghosts: g.ghosts() };
  }
  _mirrorWhy() {
    return this.wrongStep("trial") || (!(this.round.trial instanceof Trial.MirrorTrial) ? "This level has no Mirror trial." : null);
  }
  mirrorLobbyElapsed(now = this.now()) {
    const t = this.round && this.round.trial;
    if (!(t instanceof Trial.MirrorTrial) || t.phase !== "lobby") return null;
    const cur = this._timer.current;
    if (cur && cur.name === "mirrorLobby") {
      const left = Math.max(0, Math.min(Trial.MirrorTrial.LOBBY_SECONDS, (cur.deadline - now) / 1000));
      return Trial.MirrorTrial.LOBBY_SECONDS - left;
    }
    return 0;
  }
  mirrorShowtimeSecondsLeft(now = this.now()) {
    const t = this.round && this.round.trial;
    if (!(t instanceof Trial.MirrorTrial)) return null;
    if (t.phase === "lobby" || t.phase === "reveal") return Trial.MirrorTrial.SHOWTIME_SECONDS;
    if (t.phase !== "showtime") return 0;
    const cur = this._timer.current;
    if (cur && cur.name === "mirrorShowtime") {
      return Math.max(0, Math.min(Trial.MirrorTrial.SHOWTIME_SECONDS, (cur.deadline - now) / 1000));
    }
    return Trial.MirrorTrial.SHOWTIME_SECONDS;
  }
  mirrorShowtimeElapsed(now = this.now()) {
    const left = this.mirrorShowtimeSecondsLeft(now);
    return left === null ? null : Trial.MirrorTrial.SHOWTIME_SECONDS - left;
  }
  _mirrorElapsedOpts(opts = {}) {
    const out = { ...opts };
    if (typeof out.now !== "number" || !Number.isFinite(out.now)) {
      out.now = this.now();
    }
    if (typeof out.elapsedSeconds !== "number" || !Number.isFinite(out.elapsedSeconds)) {
      const elapsed = this.mirrorShowtimeElapsed(out.now);
      if (elapsed !== null) out.elapsedSeconds = elapsed;
    }
    return out;
  }
  _mirrorLeftOpts(opts = {}) {
    if (typeof opts.showtimeSecondsLeft === "number" && Number.isFinite(opts.showtimeSecondsLeft)) return opts;
    if (typeof opts.elapsedSeconds === "number" && Number.isFinite(opts.elapsedSeconds)) return opts;
    const left = this.mirrorShowtimeSecondsLeft(this.now());
    return left === null ? opts : { ...opts, showtimeSecondsLeft: left };
  }
  _isMirrorShowtimeActive() {
    return this.step === "trial" &&
      !this.didRun("runTrial") &&
      this.round &&
      this.round.trial instanceof Trial.MirrorTrial &&
      this.round.trial.phase === "showtime";
  }
  _resolvePlayer(playerOrId) {
    if (this.players.includes(playerOrId)) return playerOrId;
    return this.players.find(p => p.id === playerOrId) || null;
  }
  _mirrorDanceOpts(playerOrId, opts = {}) {
    const out = this._mirrorElapsedOpts(opts);
    const pl = this._resolvePlayer(playerOrId);
    out.isIdle = !!(pl && pl.idle);
    return out;
  }
  _mirrorSetupOpts(playerOrId, opts = {}) {
    const out = this._mirrorElapsedOpts(opts);
    const pl = this._resolvePlayer(playerOrId);
    if (pl && !pl.isBot) {
      out.isStuck = pl.isStuck();
      out.isIdle = !!pl.idle;
      out.isInactive = !pl.isActive();
    }
    return out;
  }
  _activeMirrorHumanIds() {
    return new Set(this.players.filter(p => !p.isBot && !p.isStuck() && !p.idle).map(p => p.id));
  }
  _mirrorShowtimeStartAt(t, fallbackNow) {
    if (t.showtimeStartAt !== null) return t.showtimeStartAt;
    const cur = this._timer.current;
    if (cur && cur.name === "mirrorShowtime") {
      return cur.deadline - Trial.MirrorTrial.SHOWTIME_SECONDS * 1000;
    }
    return fallbackNow;
  }
  _allHumanMirrorTeamsDone(t) {
    const humanTeams = this.teams.filter(team => !t.isBotOnlyTeam(team));
    if (!humanTeams.length) return false;
    return humanTeams.every(team => t.isTeamFailed(team) || t.lockedAttentionFor(team) !== null);
  }
  _maybeCloseMirrorShowtime(now = this.now()) {
    if (this.step !== "trial" || this.didRun("runTrial") || this._closingPhase === "mirrorShowtime") return false;
    const t = this.round && this.round.trial;
    if (!(t instanceof Trial.MirrorTrial) || t.phase !== "showtime" || !this._allHumanMirrorTeamsDone(t)) return false;
    if (this.running && this._timer.current && this._timer.current.name === "mirrorShowtime") {
      this.closeTimer(now);
    } else {
      this.closeMirror({ showtimeSecondsLeft: this.mirrorShowtimeSecondsLeft(now) });
    }
    return true;
  }
  _advanceMirrorShowtime(targetNow = this.now()) {
    if (!this._isMirrorShowtimeActive()) return false;
    const t = this.round.trial;
    const showStart = this._mirrorShowtimeStartAt(t, targetNow);
    const hasHooks = !!(this.hooks && this.hooks.onTick);
    const maxIter = Math.max(5000, this.players.length * 400);
    let guard = 0;

    const runChrono = () => {
      while (this._isMirrorShowtimeActive()) {
        if (++guard > maxIter) throw new Error("Mirror showtime loop.");
        const activeHumanIds = this._activeMirrorHumanIds();
        let nextAt = Infinity;
        for (const team of this.teams) {
          if (t.isBotOnlyTeam(team) || t.isTeamFailed(team) || t.lockedAttentionFor(team) !== null) continue;
          const autoPilotIds = new Set(team.members.filter(p => !p.isBot && !p.isStuck() && p.idle).map(p => p.id));
          const evAt = t.nextShowtimeEventAt(team, {
            showStart,
            activeHumanIds,
            autoPilotIds,
            now: targetNow,
            includeBots: hasHooks,
          });
          if (evAt !== null && evAt <= targetNow && evAt < nextAt) nextAt = evAt;
        }
        if (!Number.isFinite(nextAt)) break;

        const secLeftAt = this.mirrorShowtimeSecondsLeft(nextAt);
        for (const team of this.teams) {
          if (!t.isBotOnlyTeam(team)) t.checkAttention(team, secLeftAt);
        }
        if (this._maybeCloseMirrorShowtime(nextAt)) return true;

        for (const team of this.teams) {
          if (t.isBotOnlyTeam(team) || t.isTeamFailed(team) || t.lockedAttentionFor(team) !== null) continue;
          t.tickSetup(team, nextAt, { activeHumanIds });
          t.tickDance(team, nextAt, { activeHumanIds });
        }
        for (const team of this.teams) {
          if (!t.isBotOnlyTeam(team)) t.checkAttention(team, secLeftAt);
        }
        if (this._maybeCloseMirrorShowtime(nextAt)) return true;

        if (hasHooks) {
          this.hooks.onTick(this, nextAt);
          if (!this._isMirrorShowtimeActive()) return true;
          for (const team of this.teams) {
            if (!t.isBotOnlyTeam(team)) t.checkAttention(team, secLeftAt);
          }
          if (this._maybeCloseMirrorShowtime(nextAt)) return true;
        }
      }
      return false;
    };

    if (runChrono()) return true;
    if (hasHooks && this._isMirrorShowtimeActive()) {
      this.hooks.onTick(this, targetNow);
      if (!this._isMirrorShowtimeActive()) return true;
      if (runChrono()) return true;
    }
    if (!this._isMirrorShowtimeActive()) return true;
    const left = this.mirrorShowtimeSecondsLeft(targetNow);
    for (const team of this.teams) {
      if (!t.isBotOnlyTeam(team)) t.checkAttention(team, left);
    }
    if (this._maybeCloseMirrorShowtime(targetNow)) return true;
    const activeHumanIdsEnd = this._activeMirrorHumanIds();
    for (const team of this.teams) {
      if (t.isBotOnlyTeam(team) || t.isTeamFailed(team) || t.lockedAttentionFor(team) !== null) continue;
      t.tickDance(team, targetNow, { activeHumanIds: activeHumanIdsEnd });
    }
    for (const team of this.teams) {
      if (!t.isBotOnlyTeam(team)) t.checkAttention(team, left);
    }
    return this._maybeCloseMirrorShowtime(targetNow);
  }
  _afterMirrorAction(res, { checkAttention = false, checkClose = false } = {}) {
    if (!res || !res.ok) return res;
    const t = this.round && this.round.trial;
    if (!(t instanceof Trial.MirrorTrial)) return res;
    const now = this.now();
    if (checkAttention && res.teamId !== undefined) {
      const att = t.checkAttention(res.teamId, this.mirrorShowtimeSecondsLeft(now));
      if (att.failed) {
        const closed = this._maybeCloseMirrorShowtime(now);
        return {
          ...res,
          attention: att.attention,
          score: att.score,
          failed: true,
          failReason: att.failReason,
          ...(closed ? { closed: true } : {}),
        };
      }
    }
    if (checkClose) {
      const closed = this._maybeCloseMirrorShowtime(now);
      if (closed) return { ...res, closed: true };
    }
    return res;
  }
  _mirrorCall(fn, afterOpts = null) {
    const why = this._mirrorWhy();
    if (why) return { ok: false, reason: why };
    if (afterOpts && afterOpts.setupActor !== undefined) {
      const pl = this._resolvePlayer(afterOpts.setupActor);
      if (pl && !pl.isBot) {
        if (pl.isStuck()) return { ok: false, reason: "Stuck players cannot act." };
        if (pl.idle) return { ok: false, reason: "Idle players cannot act." };
        if (!pl.isActive()) return { ok: false, reason: "Inactive players cannot act." };
      }
    }
    const res = fn(this.round.trial);
    return afterOpts ? this._afterMirrorAction(res, afterOpts) : res;
  }
  mirror() {
    this.mustBe("trial");
    if (!(this.round.trial instanceof Trial.MirrorTrial)) throw new Error("This level has no Mirror trial.");
    return this.round.trial;
  }
  closeMirrorLobby() {
    const t = this.mirror();
    const res = t.closeDoors();
    if (!this.didRun("runTrial") && (t.phase === "failed" || this._allHumanMirrorTeamsDone(t))) {
      this.closeMirror({ showtimeSecondsLeft: 0 });
      return { ...res, closed: true };
    }
    this.refreshTimer();
    return res;
  }
  startMirrorShowtime() {
    const res = this.mirror().startShowtime({ now: this.now() });
    this.refreshTimer();
    return res;
  }
  closeMirror(opts = {}) {
    const t = this.mirror();
    const sec = typeof opts.showtimeSecondsLeft === "number" && Number.isFinite(opts.showtimeSecondsLeft)
      ? opts.showtimeSecondsLeft
      : this.mirrorShowtimeSecondsLeft(this.now());
    const ranking = t.closeMirror(this.round, this.teams, { showtimeSecondsLeft: sec });
    this.refreshTimer();
    this._syncReady();
    return ranking;
  }
  mirrorConnect(playerOrId) {
    return this._mirrorCall(t => {
      const res = t.connect(playerOrId);
      if (res.ok && res.allConnected && this._closingPhase !== "mirrorLobby") {
        if (this.running && this._timer.current && this._timer.current.name === "mirrorLobby") {
          this.closeTimer(this.now());
        } else {
          this.closeMirrorLobby();
        }
        return { ...res, closed: true, phase: t.phase };
      }
      return res;
    });
  }
  mirrorMiss(playerOrId) { return this._mirrorCall(t => t.miss(playerOrId)); }
  mirrorNextCable(teamOrId) { return this._mirrorCall(t => t.nextCable(teamOrId)); }
  mirrorReturnCable(teamOrId, port) { return this._mirrorCall(t => t.returnCable(teamOrId, port)); }
  mirrorCableHit(playerOrId, port, opts) { return this._mirrorCall(t => t.cableHit(playerOrId, port, this._mirrorSetupOpts(playerOrId, opts)), { setupActor: playerOrId }); }
  mirrorCableMiss(playerOrId, port, opts) { return this._mirrorCall(t => t.cableMiss(playerOrId, port, this._mirrorSetupOpts(playerOrId, opts)), { setupActor: playerOrId, checkAttention: true }); }
  mirrorNextSoundSpike(teamOrId) { return this._mirrorCall(t => t.nextSoundSpike(teamOrId)); }
  mirrorNextSoundJitter(teamOrId) { return this._mirrorCall(t => t.nextSoundJitter(teamOrId)); }
  mirrorSoundAdjust(playerOrId, delta, opts) { return this._mirrorCall(t => t.soundAdjust(playerOrId, delta, this._mirrorSetupOpts(playerOrId, opts)), { setupActor: playerOrId, checkAttention: true }); }
  mirrorSoundHeld(playerOrId, opts) { return this._mirrorCall(t => t.soundHeld(playerOrId, this._mirrorSetupOpts(playerOrId, opts)), { setupActor: playerOrId }); }
  mirrorSoundFeedback(playerOrId, opts) { return this._mirrorCall(t => t.soundFeedback(playerOrId, this._mirrorSetupOpts(playerOrId, opts)), { setupActor: playerOrId, checkAttention: true }); }
  mirrorMicTap(playerOrId, micNumber, opts) { return this._mirrorCall(t => t.micTap(playerOrId, micNumber, this._mirrorSetupOpts(playerOrId, opts)), { setupActor: playerOrId, checkAttention: true }); }
  mirrorPickFile(playerOrId, fileIndexOrName, opts) { return this._mirrorCall(t => t.pickFile(playerOrId, fileIndexOrName, this._mirrorSetupOpts(playerOrId, opts)), { setupActor: playerOrId, checkAttention: true }); }
  mirrorReshuffleDeck(teamOrId, opts) { return this._mirrorCall(t => t.reshuffleDeck(teamOrId, this._mirrorElapsedOpts(opts))); }
  mirrorAnswerQa(playerOrId, answerIndex, opts) { return this._mirrorCall(t => t.answerQa(playerOrId, answerIndex, this._mirrorSetupOpts(playerOrId, opts)), { setupActor: playerOrId, checkAttention: true }); }
  mirrorTimeoutQa(playerOrId, opts) { return this._mirrorCall(t => t.timeoutQa(playerOrId, this._mirrorSetupOpts(playerOrId, opts)), { setupActor: playerOrId, checkAttention: true }); }
  mirrorWrapUp(playerOrId, opts = {}) { return this._mirrorCall(t => t.wrapUp(playerOrId, { ...this._mirrorSetupOpts(playerOrId, opts), ...this._mirrorLeftOpts(opts) }), { setupActor: playerOrId, checkClose: true }); }
  mirrorDancePress(playerOrId, dir, opts) { return this._mirrorCall(t => t.dancePress(playerOrId, dir, this._mirrorDanceOpts(playerOrId, opts)), { checkAttention: true }); }
  mirrorDanceHit(playerOrId, quality, opts) { return this._mirrorCall(t => t.danceHit(playerOrId, quality, this._mirrorDanceOpts(playerOrId, opts))); }
  mirrorDanceMiss(playerOrId, opts) { return this._mirrorCall(t => t.danceMiss(playerOrId, this._mirrorDanceOpts(playerOrId, opts)), { checkAttention: true }); }
  mirrorDanceStray(playerOrId, opts) { return this._mirrorCall(t => t.danceStray(playerOrId, this._mirrorDanceOpts(playerOrId, opts)), { checkAttention: true }); }
  mirrorAttention(teamOrId, now = this.now()) {
    const t = this.round && this.round.trial;
    return t instanceof Trial.MirrorTrial ? t.attentionFor(teamOrId, this.mirrorShowtimeSecondsLeft(now)) : null;
  }
  mirrorScore(teamOrId, now = this.now()) {
    const t = this.round && this.round.trial;
    return t instanceof Trial.MirrorTrial ? t.scoreFor(teamOrId, this.mirrorShowtimeSecondsLeft(now)) : null;
  }
  mirrorPhase() { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.phase : null; }
  mirrorLobbyTeam(teamOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.lobbyTeamState(teamOrId) : null; }
  mirrorLobbyCursorStart(playerOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.lobbyCursorStart(playerOrId) : null; }
  mirrorCrew(teamOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.crewFor(teamOrId) : null; }
  mirrorSetupSlots(teamOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.setupSlots(teamOrId) : []; }
  mirrorRole(playerOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.roleOf(playerOrId) : null; }
  mirrorFailReason(teamOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.failReasonOf(teamOrId) : null; }
  mirrorSetupTeam(teamOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.setupTeamState(teamOrId) : null; }
  mirrorSetupView(playerOrId, now = this.now()) {
    const t = this.round && this.round.trial;
    if (!(t instanceof Trial.MirrorTrial)) return null;
    let team = null;
    if (this.teams.includes(playerOrId)) team = playerOrId;
    else if (this.players.includes(playerOrId)) team = this.teamOf(playerOrId);
    else {
      const pl = this.players.find(p => p.id === playerOrId);
      team = pl ? this.teamOf(pl) : this.teams.find(tm => tm.id === playerOrId) || null;
    }
    return team ? t.setupViewFor(team, now) : null;
  }
  mirrorDanceTeam(teamOrId) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.danceTeamState(teamOrId) : null; }
  mirrorDanceView(playerOrId, now = this.now()) { const t = this.round && this.round.trial; return t instanceof Trial.MirrorTrial ? t.danceViewFor(playerOrId, now) : null; }
  trialRanking() { return (this.round && this.round.trial && this.round.trial.ranking) || []; }
  trialResultView(teamOrId) {
    const team = this.teams.includes(teamOrId)
      ? teamOrId
      : this.teams.find(x => x.id === (teamOrId && typeof teamOrId === "object" ? teamOrId.id : teamOrId)) || null;
    const trial = this.round && this.round.trial;
    if (!trial || !team) return null;
    const done = this.didRun("runTrial") || !!trial.ranking;
    const isSop = trial instanceof Trial.SopTrial;
    const isSplit = trial instanceof Trial.SplitBriefTrial;
    const isGeekWeek = Trial.GeekWeekTrial && trial instanceof Trial.GeekWeekTrial;
    const isBlindBuild = Trial.BlindBuildTrial && trial instanceof Trial.BlindBuildTrial;
    const isBugBash = Trial.BugBashTrial && trial instanceof Trial.BugBashTrial;
    const isShelter = Trial.FalloutShelterTrial && trial instanceof Trial.FalloutShelterTrial;
    const maxScore = isSop ? Trial.SopTrial.MAX_SCORE : isSplit ? Trial.SplitBriefTrial.MAX_SCORE : isGeekWeek ? Trial.GeekWeekTrial.MAX_SCORE : isBlindBuild ? Trial.BlindBuildTrial.MAX_SCORE : isBugBash ? Trial.BugBashTrial.MAX_SCORE : isShelter ? Trial.FalloutShelterTrial.MAX_SCORE : Trial.MAX_BASE;
    const ranking = done
      ? (trial.ranking || []).map(r => ({
          place: r.place,
          teamId: r.team.id,
          teamName: r.team.name,
          isMine: r.team === team,
          shownScore: roundDisplayScore(r.score, maxScore),
          won: r.won,
        }))
      : [];
    const mine = ranking.find(x => x.isMine) || null;
    const sopStepCorrect = isSop && done ? this.sopBoard(team).map((step, i) => Trial.SopTrial.STEPS[i] === step) : [];
    return {
      done,
      kind: trial.kind,
      maxScore,
      teamWon: mine ? mine.won : !!team.won,
      shownScore: mine ? mine.shownScore : 0,
      winnersCount: Trial.winners(ranking.length),
      ranking,
      sopStepCorrect,
    };
  }
  teamTrialResults(teamOrId) { const t = typeof teamOrId === "object" && teamOrId ? teamOrId : this.teams.find(x => x.id === teamOrId); return t ? { ...t.trialResults } : {}; }
  teamStandings() {
    const sorted = [...this.teams].sort((a, b) => b.trialWins - a.trialWins);
    let place = 1;
    return sorted.map((team, i) => {
      if (i > 0 && team.trialWins < sorted[i - 1].trialWins) place = i + 1;
      return { place, team, wins: team.trialWins };
    });
  }
  statTieOrderLabel() { return Game.statTieOrderLabel(); }
  mirrorCheckAttention(teamOrId, now = this.now()) {
    return this._mirrorCall(t => {
      const res = t.checkAttention(teamOrId, this.mirrorShowtimeSecondsLeft(now));
      if (res.failed) this._maybeCloseMirrorShowtime(now);
      return { ok: true, ...res, closed: this.didRun("runTrial") };
    });
  }
  mirrorFinishTeam(teamOrId, opts = {}) {
    return this._mirrorCall(t => {
      const sec = typeof opts.showtimeSecondsLeft === "number" && Number.isFinite(opts.showtimeSecondsLeft)
        ? opts.showtimeSecondsLeft
        : this.mirrorShowtimeSecondsLeft(this.now());
      return t.finishTeam(teamOrId, sec);
    }, { checkClose: true });
  }
  judged() {
    this.mustBe("trial");
    if (!(this.round.trial instanceof Trial.JudgedTrial)) throw new Error("This level is not judged.");
    return this.round.trial;
  }
  /* Level 6, host only: a list number (0 to 9) or custom text. A custom prompt is saved on this game's
     record (game.prompts), not added to the list. */
  setPrompt(choice) {
    return this.judged().setPrompt(choice, this.host);
  }
  /* Opens writing. No host: the engine picks a prompt at random. */
  startWriting() {
    const jt = this.judged();
    if (jt.writing === "open") return jt.prompt;
    const prompt = jt.startWriting({ host: this.host, prompts: this.prompts });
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
    if (r.closed) {
      this.refreshTimer();
      this.startVote();
    }
    return r;
  }
  /* The 3-minute timer ran out (or the host closes it). Submissions go on the game record, and voting opens. */
  closeWriting() {
    if (!this.judged().closeWriting(this.submissions)) return false;
    this.refreshTimer();
    this.startVote();
    return true;
  }
  startVote() {
    const jt = this.judged();
    const hadVote = !!jt.vote;
    const vote = jt.startVote(this.teams);
    if (!hadVote) {
      if (this.hooks.onVoteStart) this.hooks.onVoteStart(this, vote);
      this._maybeCloseVote();
    }
    return vote;
  }
  _maybeCloseVote() {
    if (this.step !== "trial" || this.didRun("runTrial")) return false;
    const jt = this.round && this.round.trial;
    if (!(jt instanceof Trial.JudgedTrial) || !jt.vote || jt.ranking) return false;
    const activeVoters = this.players.filter(p => p.isActive());
    if (!activeVoters.every(p => jt.vote.ballots.has(p))) return false;
    this.runTrial();
    return true;
  }
  /* Cast a Level 6 ballot by player (or id) and target player ids. Closes and ranks when all active voters vote. */
  castVote(voter, targetIds) {
    const why = this.wrongStep("trial") ||
      (!(this.round.trial instanceof Trial.JudgedTrial) ? "This level is not judged." : null);
    if (why) return { ok: false, reason: why };
    const jt = this.round.trial;
    if (this.didRun("runTrial") || jt.ranking) return { ok: false, reason: "The vote is closed." };
    if (jt.writing !== "closed" || !jt.vote) return { ok: false, reason: "Voting is not open." };
    const v = this._resolvePlayer(voter);
    if (!v) return { ok: false, reason: "Unknown player." };
    if (v.isStuck()) return { ok: false, reason: "Stuck players do not vote." };
    if (v.idle || !v.isActive()) return { ok: false, reason: "You are idle." };
    if (jt.vote.ballots.has(v)) return { ok: false, reason: "You already voted." };
    if (!Array.isArray(targetIds)) return { ok: false, reason: "Choose a player for every place." };
    if (targetIds.some(x => x === "" || x === null || x === undefined)) {
      return { ok: false, reason: "Choose a player for every place." };
    }
    const targets = targetIds.map(x => this._resolvePlayer(x) || this.players.find(p => String(p.id) === String(x)) || null);
    if (targets.some(t => !t)) return { ok: false, reason: "Unknown player." };
    this.activity(v);
    const res = jt.vote.cast(v, targets);
    if (!res.ok) return res;
    const closed = this._maybeCloseVote();
    return { ok: true, closed };
  }
  /* Player-scoped read-only view for Level 6 judged trials. Hides other ballots, Initiative weights, stats, and types. */
  judgedView(p) {
    const jt = this.round && this.round.trial;
    if (!(jt instanceof Trial.JudgedTrial)) return null;
    const pl = this._resolvePlayer(p);
    const team = pl ? this.teamOf(pl) : null;
    if (!pl || !team) return null;
    const done = this.didRun("runTrial") || !!jt.ranking;
    const active = this.players.filter(x => x.isActive());
    const vote = jt.vote;
    const myBallot = vote && vote.ballots.has(pl) ? vote.ballots.get(pl).map(q => q.id) : null;
    return {
      done,
      phase: done ? "result" : jt.writing === "open" ? "writing" : vote ? "vote" : "prompt",
      writing: jt.writing,
      prompt: jt.prompt ? { level: jt.prompt.level, index: jt.prompt.index, text: jt.prompt.text, custom: jt.prompt.custom } : null,
      maxChars: Trial.JudgedTrial.MAX_CHARS,
      mySubmission: jt.submissions.has(pl) ? jt.submissions.get(pl) : null,
      activeCount: active.length,
      submittedCount: active.filter(x => jt.submissions.has(x)).length,
      hasMissingSubmissions: this.players.some(x => !x.isStuck() && !jt.submissions.has(x)),
      submissions: jt.writing === "closed"
        ? this.teams.flatMap(t => t.members
            .filter(q => jt.submissions.has(q))
            .map(q => ({
              playerId: q.id,
              name: q.name,
              teamId: t.id,
              teamName: t.name,
              isMine: t === team,
              text: jt.submissions.get(q),
            })))
        : [],
      voteOpen: !!vote && !done,
      canVote: !!vote && !done && pl.isActive(),
      isStuck: pl.isStuck(),
      isIdle: !!pl.idle,
      choices: vote && !done
        ? vote.choicesFor(pl).map(q => ({ id: q.id, name: q.name, teamName: this.teamOf(q).name }))
        : [],
      slots: vote && !done ? vote.slotsFor(pl) : 0,
      myBallot,
      hasVoted: myBallot !== null,
      votersDone: vote ? active.filter(x => vote.ballots.has(x)).length : 0,
      votersTotal: active.length,
      ranking: done
        ? (jt.ranking || []).map(r => ({
            place: r.place,
            teamId: r.team.id,
            teamName: r.team.name,
            isMine: r.team === team,
            shownScore: roundDisplayScore(r.score, Trial.MAX_BASE),
            won: r.won,
          }))
        : null,
    };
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
    this.advance();
    return out;
  }

  /* 3. Glitch Report */
  accuse(accuser, target) {
    const why = this.wrongStep("glitchReport") || (this.didRun("endGlitchReport") ? "The Glitch Report is closed." : null);
    if (why) return { ok: false, reason: why };
    return this.round.accuse(accuser, target, this.teamOf(accuser), this.rng);
  }
  /* Player clicks Skip on Glitch Report: validates step/eligibility only; never closes the Glitch Report timer early. */
  skipAccusation(p) {
    const pl = this._resolvePlayer(p);
    const why = this.wrongStep("glitchReport") ||
      (this.didRun("endGlitchReport") ? "The Glitch Report is closed." : null) ||
      (!pl ? "Unknown player." : null) ||
      (pl.accusedThisRound ? "You already accused this round." : null) ||
      (pl.idle ? "You are idle." : null);
    if (why) return { ok: false, reason: why };
    this.round.completed.add("skipAccusation:" + pl.id);
    return { ok: true, skipped: true };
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
    const res = this.round.gift(giver, receiver, this.teamOf(giver), pts, this.rng);
    if (res.ok && this.hooks.onGift) this.hooks.onGift(this, res.gift);
    return res;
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
    const r = this.economy.lockPoints(p);
    if (r.ok) this._maybeStartGauntlet();
    return r;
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
    this.syncAttendance();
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
      attendance: new Attendance(data.attendance), economy: new Economy(), hooks, _closingPhase: null, _fastForwarding: false,
    });
    g._ready = ReadyCheck.fromJSON(data.ready);
    g._timer = g._makeTimer(clock);
    g._timer.restore({ running: data.running, timer: data.timer });
    if (data.round) {
      g.round = Round.fromJSON(data.round, { byId, trialFromJSON: d => Trial.fromJSON(d, { rng, teams, byId }) });
      if (g.round.trial instanceof Trial.SplitBriefTrial) g._wireSplitBrief(g.round.trial);
    }
    g._syncReady();
    if (tick) g.tick();
    return g;
  }

  /* Player-scoped read/action pass-throughs (Step 8): screens read only p's own data plus public board fields. */
  playerById(id) {
    return this.players.find(p => p.id === id) || null;
  }
  playerLook(p) {
    const pl = this._resolvePlayer(p);
    return pl ? { ...pl.look } : null;
  }
  teamRoster(p) {
    const pl = this._resolvePlayer(p);
    const team = pl ? this.teamOf(pl) : null;
    if (!pl || !team) return null;
    return {
      teamId: team.id,
      teamName: team.name,
      members: team.members.map(m => ({
        id: m.id,
        name: m.name,
        look: { ...m.look },
        status: m.boardStatus(),
        isMe: m === pl,
      })),
    };
  }
  switchOptions(p) {
    const pl = this._resolvePlayer(p);
    const from = pl ? this.teamOf(pl) : null;
    if (!pl || !from) return null;
    return {
      open: this.step === "openFloor",
      minSize: Team.MIN,
      maxSize: Team.MAX,
      currentTeamId: from.id,
      teams: this.teams.map(t => ({
        id: t.id,
        name: t.name,
        size: t.size(),
        isMine: t === from,
      })),
    };
  }
  playerState(p, draft = undefined) {
    const pl = this._resolvePlayer(p);
    if (!pl) return null;
    const team = this.teamOf(pl);
    const levelsDone = this.over ? this.level : this.didRun("finishRound") ? this.level : Math.max(0, this.level - 1);
    const useDraft = draft === undefined ? pl.draft : draft;
    return {
      id: pl.id,
      name: pl.name,
      look: { ...pl.look },
      teamId: team ? team.id : null,
      teamName: team ? team.name : null,
      level: this.level,
      levelsDone,
      attrs: pl.attrs,
      draft: { ...pl.draft },
      hearts: pl.hearts.count,
      glitches: pl.glitches,
      status: pl.boardStatus(),
      isStuck: pl.isStuck(),
      idle: !!pl.idle,
      earned: pl.earned,
      placedThisRound: pl.placedThisRound,
      placeLeft: pl.placeLeft(pl.draft),
      canCashOut: pl.canCashOut(),
      cashedOutThisRound: !!pl.cashedOutThisRound,
      pathProgress: pl.pathProgress,
      pathDone: !!pl.pathDone,
      gradChecks: pl.gradChecks(),
      graduates: pl.graduates(),
      abilityLines: pl.abilityLines(useDraft),
    };
  }
  roundSummary(p) {
    const pl = this._resolvePlayer(p);
    const team = pl ? this.teamOf(pl) : null;
    const r = this.round;
    if (!pl || !r || !team) return null;
    const accClosed = this.didRun("endGlitchReport");
    const acc = r.accusations.find(a => a.accuser === pl);
    const skipped = !acc && (r.completed.has("skipAccusation:" + pl.id) || accClosed);
    return {
      n: r.n,
      name: r.name,
      trialName: r.trialName,
      attr: r.attr,
      cost: r.cost,
      isFinal: r.isFinal,
      trialKind: r.trialKind,
      teamWon: !!team.won,
      trialPayment: r.trialPayments && r.trialPayments[pl.id] ? { ...r.trialPayments[pl.id] } : null,
      sopTimedOut: this._isSopTimedOut(team),
      sopSubmitted: this._isSopSubmitted(team),
      sopResult: r.sopResults && r.sopResults[team.id] ? { ...r.sopResults[team.id] } : null,
      ranking: (r.trial && r.trial.ranking ? r.trial.ranking : []).map(x => ({
        place: x.place,
        teamId: x.team.id,
        teamName: x.team.name,
        isMine: x.team === team,
        base: x.base,
        score: x.score,
        won: x.won,
      })),
      drainOn: r.drainOn(pl),
      caughtOn: accClosed ? r.caughtOn(team, pl).map(q => ({ id: q.id, name: q.name })) : [],
      accusation: acc
        ? { target: acc.target.name, result: !!acc.correct, safe: !!acc.safe, done: true, skipped: false }
        : { target: "", result: null, safe: false, done: skipped, skipped },
      earnings: r.earnings && r.earnings[pl.id] ? r.earnings[pl.id].slice() : [],
    };
  }
  sabotageOptions(p) {
    const pl = this._resolvePlayer(p);
    const team = pl ? this.teamOf(pl) : null;
    if (!pl || !team) return null;
    const stepWhy = this.wrongStep("openFloor");
    const cost = Sabotage.cost(pl);
    const targets = team.mates(pl).map(q => {
      const why = stepWhy || Sabotage.check(pl, q, team);
      return {
        id: q.id,
        name: q.name,
        look: { ...q.look },
        status: q.boardStatus(),
        isStuck: q.isStuck(),
        canSabotage: !why,
        reason: why,
      };
    });
    return {
      canRole: pl.type.canSabotage(),
      open: !stepWhy,
      cost,
      attr: this.round ? this.round.attr : null,
      blockedThisRound: !!pl.sabotageBlockedThisRound,
      caughtByTeam: pl.wasCaughtBy(team.id),
      canAny: targets.some(t => t.canSabotage),
      targets,
    };
  }
  giftOptions(p) {
    const pl = this._resolvePlayer(p);
    const team = pl ? this.teamOf(pl) : null;
    if (!pl || !team) return null;
    const stepWhy = (this.step === "openFloor" || this.step === "giftWindow") ? null :
      "Not allowed now. Gifts happen in Open Floor or the Gift window; the game is in " + this.stepName() + ".";
    const targets = team.mates(pl).map(q => ({
      id: q.id,
      name: q.name,
      look: { ...q.look },
      status: q.boardStatus(),
      isStuck: q.isStuck(),
      amounts: q.isStuck()
        ? []
        : [1, 2].map(pts => {
            const cost = Gift.cost(pl, pts);
            const why = stepWhy || Gift.check(pl, q, team, pts);
            return { pts, cost, canGift: !why, reason: why };
          }),
    }));
    const gifts = this.round ? this.round.gifts : [];
    const sent = [];
    const incoming = [];
    gifts.forEach((g, index) => {
      if (g.giver === pl) {
        sent.push({
          index,
          toId: g.receiver.id,
          toName: g.receiver.name,
          pts: g.pts,
          cost: g.cost,
          status: g.status === "refused" ? "declined" : g.status,
          discount: !!g.discount,
          cancelled: !!g.cancelled,
          overflow: g.overflow || 0,
        });
      }
      if (g.receiver === pl && g.status !== "refused") {
        incoming.push({
          index,
          fromId: g.giver.id,
          fromName: g.giver.name,
          pts: g.pts,
          status: g.status,
          target: g.target || null,
        });
      }
    });
    return {
      open: !stepWhy,
      canAcceptGifts: pl.type.canAcceptGifts(),
      costs: { 1: Gift.cost(pl, 1), 2: Gift.cost(pl, 2) },
      targets,
      sent,
      incoming,
    };
  }
  answerGiftByIndex(p, index, accept) {
    const pl = this._resolvePlayer(p);
    if (!pl) return { ok: false, reason: "Unknown player." };
    const why = (this.step === "openFloor" || this.step === "giftWindow") ? null :
      "Not allowed now. Gifts are answered in Open Floor or the Gift window; the game is in " + this.stepName() + ".";
    if (why) return { ok: false, reason: why };
    if (!this.round) return { ok: false, reason: "No active round." };
    if (!Number.isInteger(index) || index < 0 || index >= this.round.gifts.length) {
      return { ok: false, reason: "No such gift." };
    }
    const g = this.round.gifts[index];
    if (g.receiver !== pl) return { ok: false, reason: "That gift is not for you." };
    return this.round.answerGift(g, accept);
  }

  /* Anomalies (Step 9): per-player found anomaly ids ("L", "id", "loop"), never exposed on Game.board(). */
  recordAnomaly(p, id) {
    const pl = this._resolvePlayer(p);
    return pl ? pl.recordAnomaly(id) : false;
  }
  anomaliesFor(p) {
    const pl = this._resolvePlayer(p);
    return pl ? pl.anomalies() : [];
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
      /* The Gauntlet decides Level 7: if it has not run yet, place what is left, run it to its
         deadline (bots play through their hooks) and close it, then lock each ending from it. */
      const g = this._gauntletTrial();
      if (g) {
        if (!g.started) { this.placeAllRemaining(); this._startGauntlet(); }
        if (!g.closed) { this._gauntletClock(g.endsAt); this.closeGauntlet(g.endsAt); }
      }
      for (const p of this.players) p.lockEnding(g ? this._gauntletEnding(p) : null);
      this.round.done = true;
      this.syncAttendance();
      this.refreshTimer();
    }
    return this.players.map(p => ({ player: p, ending: p.ending(), wins: p.wins() }));
  }

  /* Level 7 exit (in progress): "win" or "lose" for one player, for the ending cutscenes. The one
     place the exit decision lives, so the win condition can change later. Today it uses the
     existing graduation checks through Player.wins(): graduates (not Stuck, total 26 or more,
     every attribute 2 or more) and not idle, or a completed second path. Once results() has run,
     the locked ending decides. Pure rules: reads only, no screen code, no time, no randomness.
     An unknown player gives null. */
  exitOutcome(p) {
    const pl = this._resolvePlayer(p);
    if (!pl) return null;
    const g = this._gauntletTrial();
    if (g && g.started) {
      return g.outcomeFor(pl);                        // stored when decided (buzzer or timeout); null until then
    }
    return pl.wins() ? "win" : "lose";
  }

  static get POINTS() { return Economy.POINTS; }
  static dealTeams(humans, rng, opts) { return Team.deal(humans, rng, opts); }
  static statTieOrderLabel() {
    return Attributes.TIE_ORDER.map(k => Attributes.ABILITY[k].name).join(", ");
  }
  static checkEmail(email) {
    const value = String(email == null ? "" : email).trim();
    if (!/^[^@\s]+@icstars\.org$/i.test(value)) {
      return {
        ok: false,
        value,
        reason: "Use your i.c.stars email (ends in @icstars.org). This game is for the i.c.stars community only.",
      };
    }
    return { ok: true, value };
  }
  static checkJoinCode(code, expected = "CYCLE60") {
    const value = String(code == null ? "" : code).trim().toUpperCase();
    const target = String(expected == null ? "" : expected).trim().toUpperCase();
    if (!target || value !== target) {
      return {
        ok: false,
        value,
        reason: "That join code doesn't match an open game. Check with your host.",
      };
    }
    return { ok: true, value };
  }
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
