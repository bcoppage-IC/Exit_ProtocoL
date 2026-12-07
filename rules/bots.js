/* Bot brains for the prototype and the test script. Not a rule class.
   Same assumptions as Tests/sim_v2.py. */
import { CharacterType } from "./CharacterType.js";
import { Economy } from "./Economy.js";
import { Game } from "./Game.js";
import { Gift } from "./Gift.js";
import { MirrorData } from "./mirrorData.js";
import { Player } from "./Player.js";
import { Sabotage } from "./Sabotage.js";
import { Team } from "./Team.js";
import { Trial } from "./Trial.js";

const KEYS = () => Player.KEYS;
const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];
const SPLIT_CARD_WINDOW_MS = 30000;
const SPLIT_TWIST_WINDOW_MS = 10000;

/* Deterministic 32-bit FNV-1a + Murmur3 mix for bot note timing (no Math.random, no Rng draws). */
function hashInt(str) {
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

function splitDealSignature(game, trial) {
  return game.teams
    .map(t => t.members.map(m => m.id + ":" + trial.cardsFor(m).map(c => c.id).join(",")).join(";"))
    .join("|");
}

function splitTrialStart(game, trial) {
  if (game.timer && game.timer.name === "splitBrief") {
    return game.timer.deadline - Trial.SplitBriefTrial.TRIAL_SECONDS * 1000;
  }
  if (trial.twistDeadline != null) {
    return trial.twistDeadline - Trial.SplitBriefTrial.TWIST_SECONDS * 1000;
  }
  return null;
}

const Bots = {
  SETTINGS: { sabotageRate: 0.5, victimAccuses: 0.9, otherAccuses: 0.25, idleAccuses: 0.05,
              pickSaboteur: 1 / 3, giftRate: { coop: 1, indep: 0.25, contra: 0.25 }, acceptGifts: 0.8 },

  /* Typical build: 5/4/3/2/1, bonus attributes first, penalty last. */
  typicalSpend(type) {
    const t = CharacterType.get(type);
    const others = KEYS().filter(k => !t.bonus.includes(k) && k !== t.penalty);
    const order = [...t.bonus, ...others, t.penalty];
    const spend = {};
    order.forEach((k, i) => { spend[k] = [5, 4, 3, 2, 1][i]; });
    return spend;
  },
  /* Pure helper for dev jump: default type "coop", fill typicalSpend if points are unspent. */
  devBuild(type, spend) {
    const t = type || "coop";
    const s = spend && typeof spend === "object" && Player.spendLeft(spend) === 0 ? spend : Bots.typicalSpend(t);
    return { type: t, spend: s };
  },
  makePlayer(id, name, type, look = null) {
    return new Player({ id, name, type, spend: Bots.typicalSpend(type), isBot: true, look });
  },

  /* Solo prototype lobby: 1 human + 15 hidden bots via Team.deal (random work styles, looks, pool names).
     me = { name, type, spend, look }. Optional myTeam/others keep custom team names for tests.
     Returns { game, me, team }. */
  SOLO_MIX: { coop: 8, indep: 5, contra: 3 },
  soloGame({ me, myTeam, others, rng = Math.random, hooks = {} }) {
    const you = new Player({ id: 0, name: me.name, type: me.type, spend: me.spend, look: me.look });
    const teamNames = myTeam && others ? [myTeam.name, ...others.map(o => o.name)] : undefined;
    const teams = Team.deal([you], rng, teamNames ? { teamNames } : {});
    const team = teams.find(t => t.has(you));
    return { game: new Game({ teams, rng, hooks }), me: you, team };
  },

  /* Open Floor: Contrarian bots sabotage 50% of rounds, once, At risk teammates first. */
  openFloor(game, rng) {
    for (const team of game.teams) {
      for (const p of team.members) {
        if (!p.isBot || !p.type.canSabotage() || p.isStuck() || p.sabotageBlockedThisRound || p.sabotagesThisRound > 0 || p.wasCaughtBy(team.id)) continue;
        if (!p.hearts.has(Sabotage.cost(p))) continue;
        if (rng() >= Bots.SETTINGS.sabotageRate) continue;
        const targets = team.mates(p).filter(q => !q.isStuck());
        if (!targets.length) continue;
        const risky = targets.filter(q => q.isAtRisk());
        game.sabotage(p, pick(risky.length ? risky : targets, rng));
      }
    }
  },

  /* Trial: on judged levels bots submit "Bot answer" and vote, then the trial ranks the teams (top half win).
     Trials with no mini-game (AutoTrial) rank teams in random order. */
  trial(game, rng) {
    if (game.round.trial instanceof Trial.JudgedTrial) {
      game.startWriting();
      Bots.submit(game);
      game.closeWriting();
      if (!game.didRun("runTrial")) Bots.vote(game, game.startVote(), rng);
    }
    return game.didRun("runTrial") ? game.trialRanking() : game.runTrial();
  },

  /* Level 6: every active bot submits the text "Bot answer" so tests still run the vote. */
  submit(game) {
    const jt = game.round.trial;
    for (const p of game.players) {
      if (!p.isBot || p.isStuck() || jt.submissions.has(p) || jt.writing !== "open") continue;
      game.submit(p, Trial.JudgedTrial.BOT_ANSWER);
    }
  },

  /* Glitch Report: victim accuses 90%, other teammates 25%, no sabotage 5%. */
  accusations(game, rng) {
    const S = Bots.SETTINGS;
    for (const team of game.teams) {
      const actors = game.round.saboteurs().filter(a => team.has(a));
      for (const p of team.members) {
        if (!p.isBot || p.isStuck()) continue;
        const chance = actors.length ? (p.wasSabotagedThisRound ? S.victimAccuses : S.otherAccuses) : S.idleAccuses;
        if (rng() >= chance) continue;
        const mates = team.mates(p);
        const guilty = mates.filter(q => actors.includes(q));
        const innocent = mates.filter(q => !actors.includes(q));
        let target;
        if (guilty.length && rng() < S.pickSaboteur) target = pick(guilty, rng);
        else target = innocent.length ? pick(innocent, rng) : pick(guilty, rng);
        game.accuse(p, target);
      }
    }
  },

  /* Gift window: Cooperative bots always gift if they can; others 25%. 2 if affordable, else 1.
     Bots do not gift to Independents (it would be refused), or to a teammate who already has a
     gift waiting for an answer. A bot receiver answers at once. */
  gifts(game, rng) {
    for (const team of game.teams) {
      for (const r of team.members) {
        if (r.isStuck() || !r.isGlitchingAny() || !r.type.canAcceptGifts()) continue;
        for (const g of team.mates(r)) {
          if (!g.isBot || g.isStuck() || !r.isGlitchingAny()) continue;
          if (Gift.pending(game.round).some(x => x.receiver === r)) continue;
          const rate = Bots.SETTINGS.giftRate[g.type.key];   // Cooperative always, others 25%
          if (rate < 1 && rng() >= rate) continue;
          const pts = g.hearts.has(Gift.cost(g, 2)) ? 2 : g.hearts.has(Gift.cost(g, 1)) ? 1 : 0;
          if (!pts) continue;
          const res = game.gift(g, r, pts);
          if (res.ok && r.isBot) Bots.answer(game, res.gift, rng);
        }
      }
    }
  },

  /* Bots accept 80% of gifts. Pass a seeded rng in tests so results repeat. */
  answer(game, gift, rng) {
    if (gift.status !== "pending" || !gift.receiver.isBot) return null;
    return game.answerGift(gift, rng() < Bots.SETTINGS.acceptGifts);
  },
  answerAll(game, rng) {
    for (const g of Gift.pending(game.round)) Bots.answer(game, g, rng);
  },

  /* Stats Update: Independents Cash Out at the first chance, then place points. */
  statsUpdate(game) {
    for (const p of game.players) {
      if (!p.isBot || p.isStuck()) continue;
      if (p.canCashOut()) game.cashOut(p);
      p.earned = Math.min(p.earned, p.roomLeft());
      p.placePoints(Bots.allocate(p, p.earned, false));
    }
  },

  /* Round 7: raise any attribute below 2 first, then the usual way. */
  graduation(game) {
    for (const p of game.players) {
      if (!p.isBot || p.isStuck()) continue;
      p.placePoints(Bots.allocate(p, p.earned, true));
    }
  },

  /* Typical placement: every other point to the lowest bonus attribute, else the lowest open one. */
  allocate(p, n, final) { return Economy.allocate(p, n, final); },

  /* Level 2 (Split Brief): bots post accurate card notes in 0-30s and twist note within 10s of twist,
     keeping 1 note in reserve until the twist fires. After the twist fires, any bot (ghosted or not)
     may use its reserved note, still capped at MAX_NOTES (3) per player. Bots never edit the board or lock in. */
  splitBrief(game, now = game.now()) {
    if (game.step !== "trial" || game.didRun("runTrial")) return;
    const trial = game.round && game.round.trial;
    if (!(trial instanceof Trial.SplitBriefTrial) || !trial.dealt || trial.ranking) return;
    const startAt = splitTrialStart(game, trial);
    if (startAt == null) return;
    const sig = splitDealSignature(game, trial);
    const twistAt = trial.twistDeadline != null ? trial.twistDeadline : startAt + Trial.SplitBriefTrial.TWIST_SECONDS * 1000;
    const reserveCount = Trial.SplitBriefTrial.MAX_NOTES - 1;

    for (const team of game.teams) {
      const posted = new Set(trial.notesFor(team).map(n => n.posterId + "\n" + n.text));
      const events = [];

      team.members.forEach((p, memberIndex) => {
        if (!p.isBot || !p.isActive()) return;
        const twist = trial.twistFor(p);
        const twistAtNote = trial.twistFired && twist
          ? twistAt + (hashInt(sig + "|" + game.level + "|" + p.id + "|twist") % (SPLIT_TWIST_WINDOW_MS + 1))
          : null;

        if (twistAtNote != null && !posted.has(p.id + "\n" + twist.botNote)) {
          events.push({ p, memberIndex, at: twistAtNote, kindOrder: 0, cardIndex: -1, text: twist.botNote, isTwist: true });
        }

        const cards = trial.cardsFor(p).map((c, cardIndex) => ({
          card: c,
          cardIndex,
          at: startAt + (hashInt(sig + "|" + game.level + "|" + p.id + "|" + c.id) % (SPLIT_CARD_WINDOW_MS + 1)),
        })).sort((a, b) => a.at - b.at || a.cardIndex - b.cardIndex);

        cards.forEach((item, rank) => {
          if (posted.has(p.id + "\n" + item.card.botNote)) return;
          let postAt = item.at;
          if (rank >= reserveCount) {
            if (!trial.twistFired) return;
            postAt = Math.max(postAt, twistAtNote != null ? twistAtNote : twistAt);
          }
          events.push({ p, memberIndex, at: postAt, kindOrder: 1, cardIndex: item.cardIndex, text: item.card.botNote, isTwist: false });
        });
      });

      events.sort((a, b) => a.at - b.at || a.kindOrder - b.kindOrder || a.memberIndex - b.memberIndex || a.cardIndex - b.cardIndex);

      for (const ev of events) {
        if (now < ev.at) continue;
        if (posted.has(ev.p.id + "\n" + ev.text)) continue;
        if (trial.notesLeft(ev.p) <= 0) continue;
        if (!ev.isTwist) {
          const twist = trial.twistFor(ev.p);
          const needsTwistSlot = !trial.twistFired || (twist && !posted.has(ev.p.id + "\n" + twist.botNote));
          if (needsTwistSlot && trial.notesLeft(ev.p) <= 1) continue;
        }
        const res = trial.postNote(ev.p, ev.text);
        if (res.ok) posted.add(ev.p.id + "\n" + ev.text);
      }
    }
  },

  /* Level 3 (The Mirror: Presentation Day): bots connect at 3-15s in lobby, bot setup steps run
     on schedule with 30% hiccups (-3 attention) and auto wrap-up, bot dancers boost +1 every
     1.5-2.5s up to 45 with no misses, bot-only teams keep their seeded random 0-100 attention,
     and idle humans follow the same bot behavior as auto-pilot. Calls MirrorTrial and Game only. */
  mirror(game, now = game.now()) {
    if (game.step !== "trial" || game.didRun("runTrial")) return;
    const trial = game.round && game.round.trial;
    if (!(trial instanceof Trial.MirrorTrial) || trial.ranking) return;

    if (trial.phase === "lobby") {
      const elapsed = game.mirrorLobbyElapsed(now);
      if (elapsed === null) return;
      const dueBots = trial.botConnectTimes()
        .filter(e => e.seconds <= elapsed)
        .sort((a, b) => a.seconds - b.seconds || a.playerId - b.playerId);
      for (const entry of dueBots) {
        if (trial.phase !== "lobby" || game.didRun("runTrial")) return;
        const st = trial.lobbyPlayerState(entry.playerId);
        if (!st || st.connected) continue;
        game.mirrorConnect(entry.playerId);
      }
      for (const team of game.teams) {
        for (const p of team.members) {
          if (trial.phase !== "lobby" || game.didRun("runTrial")) return;
          if (p.isBot || p.isStuck() || !p.idle) continue;
          const st = trial.lobbyPlayerState(p.id);
          if (!st || st.connected) continue;
          game.mirrorConnect(p.id);
        }
      }
      return;
    }

    if (trial.phase !== "showtime") return;
    const elapsed = game.mirrorShowtimeElapsed(now);
    if (elapsed === null) return;

    const maxSec = Trial.MirrorTrial.SHOWTIME_SECONDS;
    const boostCap = MirrorData.dance.boostCap;
    const activeTeams = () => game.teams.filter(
      team => !trial.isBotOnlyTeam(team) && !trial.isTeamFailed(team) && trial.lockedAttentionFor(team) === null
    );
    const autoIdsFor = team => new Set(
      team.members.filter(p => !p.isBot && !p.isStuck() && p.idle).map(p => p.id)
    );

    // Prime newly idle human dancers so DanceCrew assigns their nextBotBoostAt via seeded Rng.
    for (const team of activeTeams()) {
      const autoIds = autoIdsFor(team);
      if (!autoIds.size) continue;
      const needsPrime = trial.dancersFor(team).some(
        d => !d.isBot && autoIds.has(d.playerId) && d.boost < boostCap && d.nextBotBoostAt === null
      );
      if (needsPrime) trial.advanceBotDance(team, 0, { autoPilotIds: autoIds });
    }

    // Advance all active teams in strict chronological order so Rng draws match regardless of tick size.
    const maxIter = Math.max(1000, game.players.length * 100);
    let guard = 0;
    while (trial.phase === "showtime" && !trial.ranking && !game.didRun("runTrial")) {
      if (++guard > maxIter) throw new Error("Mirror bot loop.");
      let nextAt = Infinity;
      const teams = activeTeams();
      const autoByTeam = new Map();

      for (const team of teams) {
        const autoIds = autoIdsFor(team);
        autoByTeam.set(team.id, autoIds);
        for (const d of trial.dancersFor(team)) {
          if ((!d.isBot && !autoIds.has(d.playerId)) || d.boost >= boostCap || d.nextBotBoostAt === null) continue;
          if (d.nextBotBoostAt <= elapsed && d.nextBotBoostAt < nextAt) nextAt = d.nextBotBoostAt;
        }
        const curPid = trial.setupCurrentPlayerId(team);
        const setupDue = trial.botSetupDueAt(team, { autoPilot: curPid !== null && autoIds.has(curPid) });
        if (setupDue !== null && setupDue <= elapsed && setupDue < nextAt) nextAt = setupDue;
      }

      if (!Number.isFinite(nextAt)) break;

      const secLeftAt = Math.max(0, maxSec - nextAt);
      for (const team of teams) {
        if (trial.isTeamFailed(team) || trial.lockedAttentionFor(team) !== null) continue;
        const autoIds = autoByTeam.get(team.id);
        const preAtt = trial.checkAttention(team, secLeftAt);
        if (preAtt.failed) continue;

        const hasDanceDue = trial.dancersFor(team).some(
          d => (d.isBot || autoIds.has(d.playerId)) && d.boost < boostCap && d.nextBotBoostAt !== null && d.nextBotBoostAt <= nextAt
        );
        if (hasDanceDue) trial.advanceBotDance(team, nextAt, { autoPilotIds: autoIds });

        const curPid = trial.setupCurrentPlayerId(team);
        const setupDue = trial.botSetupDueAt(team, { autoPilot: curPid !== null && autoIds.has(curPid) });
        if (setupDue !== null && setupDue <= nextAt) {
          trial.advanceBotSetup(team, nextAt, { autoPilotIds: autoIds });
          if (trial.lockedAttentionFor(team) === null && !trial.isTeamFailed(team)) {
            trial.checkAttention(team, secLeftAt);
          }
        }
      }
    }
  },

  /* Game hooks for the prototype (Part 13): bots act at the same moments the screen code used to call them.
     beforeClose: bot Contrarians sabotage as Open Floor ends; bots accuse as the Glitch Report ends;
       Split Brief bots post any due notes before the trial closes; Mirror bots finish any due connect/setup/dance.
     onStart: Split Brief and Mirror initialize/process bot actions; bots submit "Bot answer" when writing opens;
       bots gift when the gift window opens; place points when Stats Update or Graduation opens.
     onVoteStart: bots cast their ballots when Level 6 voting opens.
     onTick: Split Brief and Mirror bots advance scheduled actions as time passes.
     onTickTo: Blind Build (Level 5), Bug Bash (Level 6), Fallout Shelter (Level 1) and Gauntlet (Level 7) bots act up to a time Game gives (never past the deadline).
     onGift: bot receiver answers an incoming gift immediately using game.rng.
     onReadyCheck: bots ready at once when a Ready Check opens (zero Rng draws).
     Pass as new Game({ ..., hooks: Bots.hooks }) or Game.fromJSON(data, { hooks: Bots.hooks }). */
  hooks: {
    beforeClose(game, name) {
      if (name === "openFloor") Bots.openFloor(game, game.rng);
      else if (name === "glitchReport") Bots.accusations(game, game.rng);
      else if (name === "splitBrief") Bots.splitBrief(game, game.now());
      else if (name === "geekWeek") Bots.geekWeek(game, game.now());
      else if (name === "mirrorLobby" || name === "mirrorShowtime") Bots.mirror(game, game.now());
    },
    onStart(game, name) {
      if (name === "splitBrief") Bots.splitBrief(game, game.now());
      else if (name === "geekWeek") Bots.geekWeek(game, game.now());
      else if (name === "blindBuild") Bots.blindBuild(game, game.now());
      else if (name === "bugBash") Bots.bugBash(game, game.now());
      else if (name === "gauntlet") Bots.gauntlet(game, game.now());
      else if (name === "mirrorLobby" || name === "mirrorShowtime") Bots.mirror(game, game.now());
      else if (name === "writing") Bots.submit(game);
      else if (name === "giftWindow") Bots.gifts(game, game.rng);
      else if (name === "statsUpdate") Bots.statsUpdate(game);
      else if (name === "graduation") Bots.graduation(game);
    },
    onVoteStart(game, vote) {
      Bots.vote(game, vote, game.rng);
    },
    onTick(game, now) {
      Bots.splitBrief(game, now);
      Bots.geekWeek(game, now);
      Bots.mirror(game, now);
    },
    /* Game's Blind Build clock (Level 5) asks the hooks to run the bots due by `limit` (inclusive:
       whether an action exactly at the limit counts). Game calls this with the twist deadline
       (exclusive) before it fires the twist, and with the tick time (inclusive) after, never past
       the trial deadline. */
    onTickTo(game, limit, inclusive) {
      Bots.blindBuild(game, limit, inclusive);
      Bots.bugBash(game, limit, inclusive);
      Bots.shelter(game, limit, inclusive);
      Bots.gauntlet(game, limit, inclusive);
    },
    onGift(game, gift) {
      Bots.answer(game, gift, game.rng);
    },
    onFastForward(game, phase) {
      if (phase === "writing") Bots.submit(game);
      else if (phase === "vote") Bots.vote(game, game.round.trial.vote, game.rng);
      else if (phase === "openFloor" || phase === "giftWindow") Bots.answerAll(game, game.rng);
    },
    /* A Ready Check opened: every bot clicks Ready at once. No random draws.
       Skip pure bot-only games (0 humans) so bot-only test harnesses stay in intermission until driven. */
    onReadyCheck(game) {
      if (!game.players.some(p => !p.isBot)) return;
      for (const p of game.players) if (p.isBot) game.markReady(p);
    },
  },

  /* Level 4 Geek Week bots: solve their own puzzle queue on a seeded pace (all times and mistakes
     come from GeekWeekTrial hashes, zero Rng draws). Applies every action due by `now` (the timer
     deadline while the trial closes), so a slept game catches up exactly. */
  geekWeek(game, now) {
    const t = game.round && game.round.trial;
    if (!(Trial.GeekWeekTrial && t instanceof Trial.GeekWeekTrial) || !t.started || t.ranking) return;
    for (const p of game.players) {
      if (!p.isBot || p.isStuck() || p.idle) continue;
      let guard = 0;
      while (t.botDueAt(p) <= now) {
        if (++guard > 40) throw new Error("Geek Week bot loop.");
        t.botAct(p);
      }
    }
  },

  /* Level 5 Blind Build bots: the bot client hints the next slider in turn (every slider not yet
     correct gets one hint before any gets a second) each time the 2 s cooldown ends; a bot builder answers a hint on their own section after a seeded
     2 to 5 s, closing a seeded 40% to 80% of the gap (20% wrong way). All pacing comes from
     BlindBuildTrial hashes, zero Rng draws. Applies every action due by `limit`, oldest first
     across all players (client hints schedule builder moves, so the interleaving matters).
     inclusive: actions exactly at the limit count. The twist is Game's job (Game fires it
     between the before-twist and after-twist calls), so a slept game catches up exactly. */
  blindBuild(game, limit, inclusive = true) {
    const t = game.round && game.round.trial;
    if (!(Trial.BlindBuildTrial && t instanceof Trial.BlindBuildTrial) || !t.started || t.ranking) return;
    const maxIter = Math.max(500, game.players.length * 100);
    let guard = 0;
    for (;;) {
      if (++guard > maxIter) throw new Error("Blind Build bot loop.");
      let best = null, bestAt = Infinity;
      for (const p of game.players) {
        if (!p.isBot || p.isStuck() || p.idle) continue;
        const at = t.botDueAt(p);
        if (at < bestAt) { bestAt = at; best = p; }
      }
      if (!best || (inclusive ? bestAt > limit : bestAt >= limit)) break;
      t.botAct(best, bestAt);
    }
  },

  /* Level 6 Bug Bash bots: each bot fixes its own series on a seeded schedule (easy 20 to 35 s,
     medium 30 to 50 s, hard 45 to 75 s per puzzle, each of up to 2 wrong attempts at 25 percent).
     All pacing comes from BugBashTrial hashes, zero Rng draws. Applies every fix due by `limit`,
     oldest first; Game never passes a limit past the trial deadline. */
  bugBash(game, limit, inclusive = true) {
    const t = game.round && game.round.trial;
    if (!(Trial.BugBashTrial && t instanceof Trial.BugBashTrial) || !t.started || t.ranking) return;
    const maxIter = Math.max(1000, game.players.length * 100);
    let guard = 0;
    for (;;) {
      if (++guard > maxIter) throw new Error("Bug Bash bot loop.");
      let best = null, bestAt = Infinity;
      for (const p of game.players) {
        if (!p.isBot || p.isStuck() || p.idle) continue;
        const at = t.botDueAt(p);
        if (at < bestAt) { bestAt = at; best = p; }
      }
      if (!best || (inclusive ? bestAt > limit : bestAt >= limit)) break;
      t.botAct(best, bestAt);
    }
  },

  /* Fallout Shelter bots (Level 1): each bot places the bags of its fixed
     plan (good, gaps or decoy profile) one at a time on a seeded schedule, through
     Game.shelterPlace like a player. All pacing comes from FalloutShelterTrial hashes, zero Rng
     draws. Applies every placement due by `limit`, oldest first; Game never passes a limit past
     the trial deadline. A refused placement stops that bot for this call (no retry loop). */
  shelter(game, limit, inclusive = true) {
    const t = game.round && game.round.trial;
    if (!(Trial.FalloutShelterTrial && t instanceof Trial.FalloutShelterTrial) || !t.started || t.ranking) return;
    const stalled = new Set();
    let guard = 0;
    for (;;) {
      if (++guard > Math.max(500, game.players.length * 20)) throw new Error("Fallout Shelter bot loop.");
      let best = null, bestAt = Infinity;
      for (const p of game.players) {
        if (!p.isBot || p.isStuck() || p.idle || stalled.has(p)) continue;
        const at = t.botDueAt(p);
        if (at < bestAt) { bestAt = at; best = p; }
      }
      if (!best || (inclusive ? bestAt > limit : bestAt >= limit)) break;
      const m = t.botNextMove(best);
      const r = m ? game.shelterPlace(best, m.bag, m.turn, m.row, m.col) : { ok: false };
      if (!r.ok) stalled.add(best);
    }
  },

  /* Level 7 Gauntlet bots: each bot runs its rooms on a seeded schedule (per-room times, mistakes
     and a skip chance from the bot profile in rules/gauntletData.js), settles by paying from its
     largest surplus stat and rewarding its largest gap, closes pop-ups and places the coin on
     seeded delays, and presses the buzzer when it reaches it. All pacing comes from GauntletTrial
     hashes, zero Rng draws. Applies every action due by `limit`, oldest first; Game never passes a
     limit past the deadline. */
  gauntlet(game, limit, inclusive = true) {
    const t = game.round && game.round.trial;
    if (!(Trial.GauntletTrial && t instanceof Trial.GauntletTrial) || !t.started || t.closed) return;
    let guard = 0;
    for (;;) {
      if (++guard > 4000) throw new Error("Gauntlet bot loop.");
      let best = null, bestAt = Infinity;
      for (const p of game.players) {
        if (!p.isBot || p.isStuck() || p.idle) continue;
        const at = t.botDueAt(p);
        if (at < bestAt) { bestAt = at; best = p; }
      }
      if (!best || (inclusive ? bestAt > limit : bestAt >= limit)) break;
      t.botAct(best, bestAt);
    }
  },

  /* Bot votes: rank 3 players from other teams at random. */
  vote(game, vote, rng) {
    for (const p of game.players) {
      if (!p.isBot || p.isStuck() || vote.ballots.has(p)) continue;
      const pool = vote.choicesFor(p).slice();
      const ranking = [];
      while (ranking.length < 3 && pool.length) ranking.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
      vote.cast(p, ranking);
    }
  }
};

export { Bots };
