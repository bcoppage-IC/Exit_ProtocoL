# Exit_ProtocoL rules classes

The rule classes in `rules/`. They hold no screen code. Each diagram shows the key fields and methods, not every helper.

Arrows:
- **Filled diamond** (owns): the owner creates it and it lives inside the owner.
- **Open diamond** (has): a link to an object that is made elsewhere and passed in.
- **Solid arrow** (links to): keeps a reference to it.
- **Triangle** (inherits): a subclass.
- **Dashed arrow** (uses): calls it, or reads its constants, without keeping it.

Numbers on the lines come from the rules (for example, a team has 3 to 5 members).

## 1. Core game

```mermaid
classDiagram
  direction TB

  class Game {
    +Team[] teams
    +Player[] players
    +int level  0 to 7
    +Round round
    +Attendance attendance
    +Economy economy
    -Timer _timer
    -ReadyCheck _ready
    +rng  function from Rng.seeded
    +bool host
    +hooks  onStart, onVoteStart, onTick, onTickTo, beforeClose, onGift, onFastForward, onReadyCheck
    +log, prompts, submissions
    +step  current step, read-only
    +over  results ran, read-only
    +timer, running  from Timer
    +start(), tick(now), closeTimer(), secondsLeft(), timerView(), nextWakeAt(now)
    tick(now) runs timers and the Level 5 and 6 clocks to now, capped at the trial deadline
    +startNextRound(), advance(), finishRound(), jumpToLevel(targetLevel)
    +activity(), checkAttendance(), pollAttendance()
    +sabotage(), gift(), answerGift(), switchTeam()
    +setSopBoard(), canSubmitSop(p), submitSop(), sopOrder(), closeSop(), splitBrief(), closeSplitBrief()
    +splitBriefPostNote(), splitBriefSetBoard(), splitBriefLockIn(), splitBriefView()
    +mirror(), closeMirrorLobby(), startMirrorShowtime(), closeMirror(), mirrorConnect(), mirrorMiss()
    +mirrorNextCable(), mirrorReturnCable(), mirrorCableHit()..mirrorWrapUp(), mirrorNextSoundSpike(), mirrorNextSoundJitter(), mirrorSoundAdjust(), mirrorDancePress(), mirrorDanceHit()..mirrorDanceStray()
    +mirrorPhase(), mirrorAttention(), mirrorScore(), mirrorLobbyTeam(), mirrorLobbyCursorStart(), mirrorCrew(), mirrorSetupSlots(), mirrorRole(), mirrorFailReason(), mirrorSetupTeam(), mirrorSetupView(), mirrorDanceTeam(), mirrorDanceView()
    +blindBuildSetSlider(), blindBuildSendHint(), blindBuildView() (+targets after close), closeBlindBuild()  Level 5
    +bugBashClick(), bugBashPickFix(), bugBashSkip(), bugBashView(), closeBugBash()  Level 6
    +shelterPlace(), shelterPickUp(), shelterView(), closeShelter()  Fallout Shelter (new Level 1, not wired in yet)
    +gauntlet(), gauntletOpenRoom(), gauntletAnswer(), gauntletSettle(), gauntletSkip(), gauntletPressBuzzer(), gauntletClosePopup(), gauntletApplyCoin(), gauntletGhostRoom(), gauntletView(), closeGauntlet()  Level 7 (starts on Graduation once everyone has locked in)
    +startWriting(), submit(), closeWriting(), startVote(), castVote(), judgedView(), runTrial(), trialRanking(), trialResultView(), teamTrialResults(), teamStandings(), statTieOrderLabel(), statTieOrderLabel()$
    +payTrialCosts(), accuse(), skipAccusation(), endGlitchReport(), closeGlitchReport(), closeGiftWindow()
    +computeEarnings(), draftPoint(), lockPoints(), autoPlacePoints(), cashOut()
    +playerById(id), playerLook(p), teamRoster(p), switchOptions(p), playerState(p, draft), roundSummary(p), sabotageOptions(p), giftOptions(p), answerGiftByIndex(p, index, accept)
    +recordAnomaly(p, id), anomaliesFor(p)
    +board() public view
    +results() endings
    +exitOutcome(p)  "win" or "lose": graduation checks before the Gauntlet; then the Gauntlet's outcome (null until decided); a completed secret path counts only at the buzzer, a timeout always loses
    +dealTeams(humans, rng, opts)$, checkEmail(email)$, checkJoinCode(code, expected)$
    +markReady(), readyView() ready check
    +toJSON(), fromJSON()$
  }

  class ReadyCheck {
    +key  step the check is for, or none
    +ids  players who clicked Ready
    +openFor(key), clear(), has(id), add(id)
    +toJSON(), fromJSON()$
  }

  class Timer {
    +clock, durations, getPhase, onStart, onClose
    +bool running
    +current  name, key, deadline
    +now()
    +start()
    +refresh()
    +secondsLeft(now)
    +tick(now) closed timers
    +close(now), closeAt(at)
    +toJSON(), restore(data)
  }

  class Economy {
    +POINTS$  win, lose, glitched, correctAccusation, final
    +payTrialCosts(players, round)
    +computeEarnings(teams, round)
    +placingWhy(...)
    +draftPoint(p, attr, delta)
    +lockPoints(p)
    +cashOut(p)
    +autoPlacePoints(p, partial, final)
    +placeAllRemaining(players, final)
    +allocate(p, n, final)$
  }

  class Team {
    +id, name
    +Player[] members
    +won, int trialWins, trialResults
    +int MIN = 3$, MAX = 5$, MIN_PLAYERS = 16$
    +DEFAULT_NAMES$, BOT_NAMES$
    +active(), mates(p), has(p), size()
    +add(p), remove(p), resetRound()
    +deal(humans, rng, opts)$
    +toJSON(), fromJSON(data, byId)$
  }

  class Player {
    +id, name, bool isBot, teamId, look
    +CharacterType type
    +Hearts hearts
    -Attributes #attributes
    -PlayerStatus #status
    -PathTracker #pathTracker
    -Wallet #wallet
    -string[] #anomalies
    +ANOMALIES$, LOOK_LIMITS$, DEFAULT_LOOK$
    +caughtBy  team ids
    +round flags, attendance times
    +normalizeLook(look)$, randomLook(rng)$
    +payTrial(), lose(), cover(), takeFromHighest(), giftTarget(), receiveGift()
    +lockIn(), lockAttendanceGlitch(), reboot()
    +placePoints(), gainPoints(k, n), canCashOut(), cashOut(), takeSkim()
    +creditPath(), gradChecks(), graduates(), lockEnding(decided), wins(), ending()
    +recordAnomaly(id), anomalies()
    +rollAbility(), abilityLines(draft), voteWeight(), flag(), boardStatus()
    +toJSON(), fromJSON(data)$
  }

  class Attributes {
    -Player #player
    -attrs  5 attributes
    +KEYS$, TIE_ORDER$, START_EACH$, SPEND$, BOOST$, ABILITY$
    +rate(), attr(), addAttr(), total(), lowest(), highestKey(), lowestKey()
    +abilityValue(), abilityChance(), voteWeight(), rollAbility(), abilityLines(draft)
    +lose(), cover(), payTrial(), takeFromHighest(), giftTarget(), receiveGift(), reboot()
    +toJSON(), fromJSON(player, data)$
  }

  class PlayerStatus {
    -Player #player
    -int glitches, bool idle, bool attendancePending
    +AT_RISK_COST$, STUCK_AT$
    +addGlitch(), isStuck(), isActive()
    +isGlitching(), isGlitchingAny(), isAtRisk()
    +flag(), boardStatus()
    +toJSON(), fromJSON(player, data)$
  }

  class PathTracker {
    -Player #player
    -int pathProgress, bool pathDone, locked
    +GRAD_TOTAL$, GRAD_MIN$
    +creditPath(event)
    +gradChecks(), graduates()
    +lockEnding(), wins(), ending()
    +toJSON(), fromJSON(player, data)$
  }

  class Wallet {
    -Player #player
    -int earned, draft, placedThisRound, skimUsed, cashOutUsed, bool cashedOutThisRound
    +SKIM_MAX$, CASHOUT_COST$
    +resetRound(), canCashOut(), cashOut(), takeSkim()
    +placePoints(), placeLeft(), canPlace(), canUnplace(), coversFromPoints(), roomLeft()
    +toJSON(), fromJSON(player, data)$
  }

  class Hearts {
    -int #n  private, start 3, cap 3
    +count  read-only
    +START$, CAP$
    +spend(n), refill(n), refund(n), lose(n), empty()
    +has(n), isFull()
  }

  class CharacterType {
    <<abstract>>
    +key, name, bonus, penalty
    +pathName, goal, pathEvent
    +MAX$, PEN_MAX$, PATH_EVENTS$
    +isBonus(attr), max(attr)
    +giftCost(pts), giftRefundPerPoint(), canAcceptGifts()
    +canSabotage(), hasEmpathy(), hasCashOut(), hasSkim(), pathCounts(event)
    +get(key)$, all()$
  }
  class Cooperative {
    Lifeline 1 rescue
    +hasEmpathy() true
  }
  class Independent {
    Auditor 1 correct accusation
    +giftCost(pts) 2 or 3
    +giftRefundPerPoint() 2
    +canAcceptGifts() false
    +hasCashOut() true
  }
  class Contrarian {
    Exploit 3 uncaught rounds
    +canSabotage() true
    +hasSkim() true
  }

  class Round {
    +int n  level 1 to 7
    +attr, int cost, bool isFinal, int stepIndex
    +completed, trial
    +sabotages[], accusations[], gifts[]
    +sopBoards, sopResults, mirrorResults, trialPayments, bool sopTimedOut, earnings, quietHearts, gritBonus
    +steps, step, LEVELS$, STEPS$
    +nextStep(), saboteurs(), drainOn(p), caughtOn(team, except)
    +sabotage(), gift(), answerGift(), declinePendingFor(player), accuse(), endGlitchReport(), closeGlitchReport(), closeGiftWindow()
    +toJSON(), fromJSON(data)$
  }

  class Attendance {
    +settings  idleMs 60000, popupMs 15000, maxPerRound 1
    +DEFAULTS$
    +set(settings), activity(p, now), pause(p, now), resume(p, now), check(p, now, opts), nextDeadline(p, now)
  }

  class Rng {
    +seeded(seed)$ returns an rng function
    +randomSeed()$
    +canSave(rng)$
  }
  note for Rng "The function seeded() returns has getState() and setState(), so a saved game continues the same sequence."

  class Bots {
    <<plain object, not a class>>
    +SETTINGS  rates from sim_v2.py
    +hooks  onStart, onVoteStart, onTick, onTickTo, beforeClose, onGift, onFastForward, onReadyCheck
    +soloGame(...), typicalSpend(type), devBuild(type, spend), makePlayer(id, name, type, look)
    +openFloor(), trial(), splitBrief(), mirror(), submit(), accusations(), gifts(), answer(), statsUpdate(), graduation(), vote()
    +allocate(p, n, final)
  }

  Game "1" *-- "1" Timer : _timer
  Game "1" *-- "1" ReadyCheck : _ready
  Game "1" *-- "1" Economy : economy
  Game "1" *-- "1" Attendance : attendance
  Game "1" *-- "0..1" Round : current round
  Game "1" o-- "1..*" Team : teams, passed in
  Game "1" o-- "*" Player : players, from the teams
  Game --> Rng : keeps the rng function
  Team "1" o-- "*" Player : members, 3 to 5 kept by switchTeam
  Team ..> CharacterType : bot fill work styles

  Player "1" *-- "1" Attributes : #attributes
  Player "1" *-- "1" PlayerStatus : #status
  Player "1" *-- "1" PathTracker : #pathTracker
  Player "1" *-- "1" Wallet : #wallet
  Player "1" *-- "1" Hearts : hearts
  Player "*" o-- "1" CharacterType : type, shared

  CharacterType <|-- Cooperative
  CharacterType <|-- Independent
  CharacterType <|-- Contrarian

  Economy ..> Player : reads and updates
  Attendance ..> Player : reads and sets times
  Bots ..> Game : connects only via hooks (onStart, onVoteStart, onTick, onTickTo, beforeClose, onGift, onFastForward, onReadyCheck)
  Bots ..> Economy : allocate
  Bots ..> Player : makePlayer
  Bots ..> Team : soloGame
  Bots ..> CharacterType : typicalSpend
```

## 2. Round actions and trials

```mermaid
classDiagram
  direction TB

  class Round {
    +trial
    +sabotages[]  actor, target, drain, cost
    +accusations[]  accuser, target, correct, safe
    +gifts[]  giver, receiver, pts, cost, status
    +sabotage(), gift(), answerGift(), declinePendingFor(player), accuse()
    +endGlitchReport(), closeGlitchReport(), closeGiftWindow()
  }

  class Sabotage {
    <<rules, no state>>
    +cost(actor)$ 1 first, 2 each extra
    +drain(target, rng)$ 2, or 1 by Composure
    +check(actor, target, team)$
    +apply(round, actor, target, team, rng)$
  }

  class Accusation {
    <<rules, no state>>
    +check(accuser, target, team)$
    +apply(round, accuser, target, team, rng)$ one per round
  }

  class Gift {
    <<rules, no state>>
    +int MIN_COST = 1$
    +cost(giver, pts)$ 1 or 2 points
    +refundPerPoint(giver)$
    +check(giver, receiver, team, pts)$
    +apply(round, giver, receiver, team, pts, rng)$
    +accept(round, gift)$, decline(round, gift)$
    +pending(round)$, expireAll(round)$
  }

  class Trial {
    <<abstract>>
    +rng, ranking  best first
    +kind  sop, splitBrief, mirror, geekWeek, blindBuild, bugBash, shelter, auto, judged
    +run(round, teams), runTrial(round, teams)
    +rank(round, teams)*
    +influence(round, teams)$ Levels 1 to 6
    +winners(nTeams)$, forRound(round, rng)$, register(kind, C, name)$
    +toJSON(), fromJSON(data)$
  }
  class SopTrial {
    Level 1
    -int #pileSeed
    -Set #submitted, #timedOut
    -bool #timedOutRecorded
    +pileSeed, timedOutRecorded  read-only
    +scores  per team, 0 to 7
    +int MAX_SCORE = 7$, STEPS$, ENDLESS$
    +score(built, steps, endless)$, canSubmit(built)$
    +pileOrder(roundN), isSubmitted(team), markSubmitted(team), isTimedOut(team)
    +setScore(team, score), scoreSop(...)
    +sopBoard(round, team), setSopBoard(...), closeSop(round, teams)
    +rank(round, teams) board score plus influence
  }
  class AutoTrial {
    fallback, placeholder for levels without a mini-game
    +rank(round, teams) random 0 to 7 plus influence
  }
  class GeekWeekTrial {
    Level 4
    -int #seed
    -Map #state  per player idx, solved, mistakes, nextAt
    +int TRIAL_SECONDS = 180$, MAX_SCORE = 15$
    +start(teams, now), queueFor(player), currentPuzzle(player)
    +check(player, puzzleId, tiles), skip(player)  ok and reason
    +teamSolved(team) average, teamMistakes(team)
    +botDueAt(player), botAct(player)
    +rank(round, teams) solved plus influence, mistakes tie-break
    +toJSON(), fromJSON(data, opts)$
  }
  class BlindBuildTrial {
    Level 5
    -int #seed
    -Map #state  per team: clientId, sections, feed, twist flag
    -Map #moves  bot builder schedules
    +int TRIAL_SECONDS = 150$, MAX_SCORE = 100$
    +start(teams, now) picks active client (fallback members), deals sections (cap 5 members), sets targets
    +setSlider(player, setting, value)  builders, own section only
    +sendHint(player, sectionId, setting, now)  client, distance word + optional closer/further trend, 2 s cooldown
    +tick(now)  the 90 s twist, fired by Game, once per team
    +endsAt  trial deadline, start + 150 s (Game caps its clock here)
    +teamScore(team)  average slider score
    +roleOf(player), sectionOf(player), valuesFor(team), targetsFor(team)
    +feedFor(team), twistFlag(team), cooldownLeft(team, now)
    +botDueAt(player), botAct(player, at)
    +rank(round, teams) slider score plus influence
    +toJSON(), fromJSON(data, opts)$  maps old "font" saves to "align"
  }
  class BlindBuildData {
    <<data, blindBuildData.js>>
    +BLIND_BUILD  all constants: seconds, twist, sliders, hint words,
    cooldown, scoring, sections, settings, bot pacing
    +SETTINGS  color, align, size
    +HINT_WORDS  correct within 3; scoring full within 3, zero at 50
  }
  class FalloutShelterTrial {
    New Level 1, not wired in yet (Level1Parts.js)
    -int #seed
    -Map #state  per player: shelter (bank index), tray order, placed bags (turn, row, col)
    +int TRIAL_SECONDS = 120$, MAX_SCORE = 7$
    +pickFor(seed, playerId)$  shelter and tray from a pure hash (zero Rng draws)
    +turnCells(cells, turn)$  quarter turns, never a flip
    +start(teams, now), endsAt
    +place(player, bag, turn, row, col, now)  place or move, refused if off grid, blocked or covered
    +pickUp(player, bag, now)
    +playerScore(player)  floor((real + 0.5 x decoy cells) / free x 6) + 1 if no decoy and 1+ bag, max 7
    +teamScore(team)  average of all members
    +viewFor(player, opts)  own floor only; decoy, solution and score only after close
    +rank(round, teams) team score plus Grit influence
    +botProfileFor(seed, playerId)$  good, gaps or decoy from a pure hash (zero Rng draws)
    +botProfile(player), botDueAt(player), botNextMove(player)  fixed plan from SHELTER.BOT_PLANS, seeded order and times
    +toJSON(), fromJSON(data, opts)$
  }
  class BugBashTrial {
    Level 6
    -int #seed
    -Map #state  per player: 5-puzzle series (id, fix order, step, wrong), play queue, bot due time
    +int TRIAL_SECONDS = 150$, MAX_SCORE = 100$
    +start(teams, now) deals 2 easy, 2 medium, 1 hard per player and fix orders (seeded Rng)
    +click(player, tokenIndex, now)  find step, wrong click counts
    +pickFix(player, choiceIndex, now)  fix step, wrong pick counts
    +skip(player, now)  current puzzle to the back of the queue, comes back later
    +scorePuzzle(fixed, wrong)$  100 - 15 per wrong, floor 25, unfixed 0
    +playerScore(player), teamScore(team), teamFixed(team), endsAt
    +viewFor(player)  own puzzle only, no bug index, no correct fix
    +botDueAt(player), botAct(player, at)
    +rank(round, teams) team score plus influence
    +toJSON(), fromJSON(data, opts)$
  }
  class GauntletTrial {
    Level 7 Graduation Gauntlet (Level7Parts.js)
    -int #seed
    -Map #state  per player: current room, room statuses and mistakes, 6 puzzles, keycard, pop-ups, scatter, coin, outcome, ghost room, bot due times
    +int LEVEL_SECONDS = 510$
    +reward(mistakes)$  REWARD_BASE - REWARD_PER_MISTAKE per mistake, never below ROOM_COST
    +registerPuzzle(kind, Class)$  puzzle plug-in: create(rng, opts)$, view(), answer(input, now), botSolve(), tick(now), solved, toJSON(), fromJSON(d)$
    +start(teams, now)  draws every player's puzzles and wild-card picks once (seeded Rng)
    +openRoom(), answer(), settle(payStat, rewardStat), skip(payStat) after 5 mistakes, pressBuzzer()
    +fireWild(at)  JV pop-ups at 180 s, B scatter and coin at 360 s, once each
    +nextPuzzleDeadline(now)
    +closePopup(), applyCoin(), ghostRoom(), close(now)
    +outcomeFor(), finished(), byBuzzer(), ghosts()  crown or halo
    +viewFor(player, now)  own run only, no answers, no trap; notes of solved rooms
    +setBotProfile(name), botDueAt(player), botAct(player, at)
    +rank() returns []  (no team ranking)
    +toJSON(), fromJSON(data, opts)$
  }
  class PlaceholderPuzzle {
    Level7Parts.js, kept so older saves load
    -int #correct
    -bool #solved
  }
  class GauntletPuzzles {
    <<Level7Puzzles.js>>
    +KINDS, ROOMS  room -> puzzle kind
    +fromJSON(d)
    each puzzle: create(rng)$, open(now), view(now), answer(input, now) -> ok, correct, mistake, botMove(wrong), note(), toJSON(), fromJSON(d)$
  }
  class FinishLinePuzzle {
    All Skate
    -int #bank
    +solutions(entry)$, truth(s, order)$
  }
  class BadgeBarcodePuzzle {
    Reception
    -int #word
    -array #key  seeded letter -> bars
  }
  class EavesdropPuzzle {
    Kitchen
    -int #setSeed, #setIndex
    -int #flashStart  Game clock, saved
    +wordsFor(seed, k)$, nextDeadline(now)
  }
  class WipedBoardPuzzle {
    Breakout Room
    -int #flow
    -array #labels  seeded order
    +fits(label, hint)$
  }
  class SoftenMessagePuzzle {
    Wellness Room
    -int #msg
    -map #orders, #fixed, #selected
  }
  class EscapeLoopPuzzle {
    High Tea
    -int #chart
    -array #path
    +exits(box)$
  }
  class GauntletBanks {
    <<data, gauntletBanks.js>>
    +GAUNTLET_BANKS  allskate, reception, kitchen, breakout, wellness, hightea
  }
  class GauntletData {
    <<data, gauntletData.js>>
    +GAUNTLET  LEVEL_SECONDS, FLASH_MS, ROOM_COST, REWARD_BASE, REWARD_PER_MISTAKE, SKIP_AFTER_MISTAKES, JV_AT_SECONDS, B_AT_SECONDS, COIN_POINTS, POPUPS, ROOMS, BOT_PROFILES
  }
  class ShelterData {
    <<data, level1Data.js>>
    +SHELTER  grid, timer, scoring, 9 shapes, 3 shelters with bags, decoy and solution, BOT timing, BOT_PLANS per shelter and profile
  }
  class BugBashData {
    <<data, bugBashData.js>>
    +BUG_BASH  seconds, series, scoring, bot pacing
    +BUG_BASH.PUZZLES  14 puzzles (5 easy, 5 medium, 4 hard) in HTML, CSS, Python, JavaScript
  }
  class Level4Data {
    <<data, level4Data.js>>
    +PUZZLES  15 SQL fill-in puzzles with task lines, gw01 to gw15
    +CLAUSE_ORDER, fillSql(puzzle, fill)
  }
  class SplitBriefTrial {
    Level 2
    +scenario, bool dealt, letterMap, cardOrder
    +tasks, preTwistAnswer, postTwistAnswer
    +bool twistFired, twistDeadline, onAllLocked
    +int MAX_NOTE_CHARS = 80$, MAX_NOTES = 3$, MAX_BOARD_TASKS = 2$, MAX_SCORE = 5$
    +int TRIAL_SECONDS = 180$, TWIST_SECONDS = 90$
    +deal(teams), cardsFor(player)
    +postNote(player, text), notesLeft(player), notesFor(team)
    +boardFor(team), setBoard(player, taskIds)
    +lockIn(player), isLocked(team), lockOrderOf(team), postTwistLockOrderOf(team), allLocked(teams)
    +fireTwist(teams), twistFor(player), closeSplitBrief(round, teams)
    +score(board, answer)$, rank(round, teams)
    +toJSON(), fromJSON(data, opts)$
  }
  class Scenarios {
    <<data, scenarios.js>>
    +MEDLINE_SPRINT_1  tasks, cards, twist, answer keys
  }
  class MirrorTrial {
    Level 3
    -rng #seedRng
    -MirrorLobby #lobby
    -SetupCrew #setup
    -DanceCrew #dance
    +phase  idle, lobby, reveal, showtime, failed
    +showtimeStartAt
    +int MAX_SCORE = 7$, LOBBY_SECONDS = 30$, REVEAL_SECONDS = 1$, SHOWTIME_SECONDS = 75$
    +score(attention)$, setupCrewSize(n)$
    +startLobby(teams), connect(id), miss(id), lobbyCursorStart(id), closeDoors(), startShowtime(opts)
    +nextCable(), returnCable(), cableHit(), cableMiss(), nextSoundSpike(), nextSoundJitter(), soundAdjust(), soundHeld(), soundFeedback(), micTap(), pickFile(), reshuffleDeck(), answerQa(), timeoutQa(), wrapUp()
    +nextSetupDeadline(), peekSetupDeadline(), tickSetup(), nextShowtimeEventAt(), setupViewFor()
    +dancePress(), nextDanceDeadline(), tickDance(), danceViewFor(), danceHit(), danceMiss(), danceStray(), advanceBotSetup(), advanceBotDance()
    +attentionFor(), scoreFor(), checkAttention(), finishTeam(), closeMirror(round, teams)
    +crewFor(), roleOf(), lobbyTeamState(), setupTeamState(), danceTeamState(), failReasonOf()
    +rank(round, teams) score plus Focus influence, attention tie-break
    +toJSON(), fromJSON(data, opts)$
  }
  class MirrorLobby {
    <<MirrorParts.js>>
    -rng, -seedRng, bool #started, bool #closed, #teams, #playerIndex
    +start(teams), connect(id), miss(id), cursorStartOf(id), closeDoors()
    +botConnectTimes(), allConnected(), isTeamFailed(), teamState(), playerState()
    +toJSON(), fromJSON(data, opts)$
  }
  class SetupCrew {
    <<MirrorParts.js>>
    -rng, -seedRng, bool #started, #showtimeStartAt, #teams, #playerIndex
    +crewSize(n)$, splitSteps(slots)$, botStepDuration(step)$
    +beginShowtime(now), start(entries), nextCable(), returnCable(), cableHit(), cableMiss(), nextSoundSpike(), nextSoundJitter(), soundAdjust(), soundHeld(), soundFeedback()
    +micTap(), pickFile(), reshuffleDeck(), answerQa(), timeoutQa(), wrapUp()
    +nextDeadline(), peekDeadline(), tickDeadlines(), setupViewFor()
    +completeBotStep(), advanceBotSetup(), botStepDueAt()
    +currentStep(), currentPlayerId(), penaltiesFor(), teamState()
    +toJSON(), fromJSON(data, opts)$
  }
  class DanceCrew {
    <<MirrorParts.js>>
    -rng, -seedRng, bool #started, #showtimeStartAt, #teams, #playerIndex
    +beginShowtime(now), start(setupCrew, opts), press(id, dir, opts), noteHit(), noteMiss(), strayPress()
    +nextDeadline(), tickDeadlines(), danceViewFor()
    +applyBotBoost(), advanceBotDance(), avgBoostFor(), avgPenaltiesFor()
    +dancersFor(), dancerState(), teamState()
    +toJSON(), fromJSON(data, opts)$
  }
  class MirrorData {
    <<data, mirrorData.js>>
    +ports, files, qaItems, setupSteps, setupSplits
    +timers, scoring, lobby, cables, sound, mic, deck, qa, dance, bots, flavor
  }
  class JudgedTrial {
    no level now (kept for later and old saves)
    +level, prompt, writing, submissions
    +Vote vote
    +int WRITING_SECONDS = 180$
    +prompts(level)$, choosePrompt(), customPrompt(), randomPrompt()
    +setPrompt(), startWriting(), submit(), closeWriting()
    +startVote(teams), rank(round, teams) by vote tally
  }

  class Vote {
    +teams, canBeRanked, ballots
    +choicesFor(voter), slotsFor(voter)
    +check(voter, ranking), cast(voter, ranking)
    +tally() 3/2/1 x Initiative weight
  }

  class Game
  class Bots
  class Player
  class Team
  class CharacterType

  Round "1" o-- "0..1" Trial : levels 1 to 6, set by Game
  Trial <|-- SopTrial
  Trial <|-- AutoTrial
  Trial <|-- GeekWeekTrial
  Trial <|-- BlindBuildTrial
  Trial <|-- BugBashTrial
  Trial <|-- FalloutShelterTrial
  Trial <|-- GauntletTrial
  Trial <|-- SplitBriefTrial
  Trial <|-- MirrorTrial
  Trial <|-- JudgedTrial
  GeekWeekTrial ..> Level4Data : reads puzzle data
  BlindBuildTrial ..> BlindBuildData : reads constants
  BugBashTrial ..> BugBashData : reads constants and puzzles
  FalloutShelterTrial ..> ShelterData : reads constants and shelters
  GauntletTrial ..> GauntletData : reads constants and rooms
  GauntletTrial *-- PlaceholderPuzzle : older saves
  GauntletTrial ..> GauntletPuzzles : one real puzzle per room (plug-in)
  GauntletPuzzles *-- FinishLinePuzzle
  GauntletPuzzles *-- BadgeBarcodePuzzle
  GauntletPuzzles *-- EavesdropPuzzle
  GauntletPuzzles *-- WipedBoardPuzzle
  GauntletPuzzles *-- SoftenMessagePuzzle
  GauntletPuzzles *-- EscapeLoopPuzzle
  GauntletPuzzles ..> GauntletBanks : reads banks
  SplitBriefTrial ..> Scenarios : reads scenario data
  MirrorTrial "1" *-- "1" MirrorLobby : #lobby
  MirrorTrial "1" *-- "1" SetupCrew : #setup
  MirrorTrial "1" *-- "1" DanceCrew : #dance
  MirrorTrial ..> Rng : owns private #seedRng
  MirrorTrial ..> MirrorData : reads constants
  MirrorLobby ..> MirrorData : lobby rules
  SetupCrew ..> MirrorData : steps, items, penalties
  DanceCrew ..> MirrorData : boost, penalties, bot timing
  DanceCrew ..> SetupCrew : reads danceIdsFor on start
  JudgedTrial "1" *-- "0..1" Vote : vote
  Vote "1" o-- "*" Team : ranks teams, sets won
  Vote "1" --> "*" Player : ballots, up to 3 ranked each
  Trial ..> Team : sets won, trialWins, trialResults
  Round --> Player : records link players

  Game ..> Trial : forRound, delegates trial calls
  Game ..> Round : delegates round actions
  Game ..> Attributes : reads TIE_ORDER and ABILITY
  Bots ..> Sabotage : cost
  Bots ..> Gift : cost, pending
  Bots ..> Trial : SplitBriefTrial, MirrorTrial, GeekWeekTrial, BlindBuildTrial, BugBashTrial, FalloutShelterTrial, GauntletTrial, JudgedTrial
  Bots ..> MirrorData : boostCap

  Round ..> Sabotage : apply
  Round ..> Accusation : apply
  Round ..> Gift : apply, accept, decline
  Sabotage ..> Player : drains target
  Sabotage ..> Team : teammates only
  Accusation ..> Player : penalty or catch
  Accusation ..> Team : catch by team id
  Accusation ..> CharacterType : Auditor credit
  Gift ..> Player : hearts, points
  Gift ..> Team : teammates only
  Gift ..> CharacterType : cost, refusal, Lifeline
```

Made from the rules code on branch `sop-online-fix` (updated from commit `cc0910b`).
Update this diagram whenever a class in `rules/` changes.
