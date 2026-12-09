# Exit_ProtocoL

Exit_ProtocoL is a multiplayer browser game about the i.c.stars Cycle 60 journey across 7 levels, played by 16 to 33 Pixel Interns split into teams of 3 to 5 (hidden bots fill empty seats when fewer than 16 humans join). Each player picks a secret work style (Cooperative, Independent, or Contrarian), manages 5 attributes and 3 hearts across team trials, gifts, sabotage, and accusations, and works toward Graduation or a secret second path. Players who clear Level 7's Graduation Gauntlet exit the simulation; players who fall short or run out of time get "Contract renewed."

## Play it

You can play solo in your browser or online with a group on Base44:

- **Local / solo:** Open the game's plain site link with no `?room=` code, or download the repo and open `index.html` in Chrome or Edge (internet is needed to load fonts). Solo mode runs in your browser with hidden bots, no server, and no online lobby: the game starts as soon as you click Confirm Stats. Solo demo sign-in accepts any email ending in `@icstars.org` and join code `CYCLE60` (not case-sensitive).
- **Online / Base44:** Online play uses the game's site link with `?room=CODE` added to the end (sample: `?room=TEST1`). Players get the site link and room code from the game organizer. Then they sign in with Google (a Google account is required, and the room code is saved in `sessionStorage` across the redirect) and enter a display name (2 to 16 characters, letters, numbers, and spaces). Next, they create a character and wait in the 120-second lobby. There is no human host: the first player to join starts the lobby timer, and unfinished characters auto-finish when it ends. Hidden bots fill empty seats up to 16, players are shuffled into even teams of 3 to 5, and the game runs on a Base44 actor (a small server process that hosts one shared game room).
- **Player limit:** 16 to 33. With fewer than 16 humans, hidden bots fill the empty seats up to 16. The game makes one team for every 4 players (rounded, halves round up) and has 8 team names. At 34 or more players it needs a 9th team, so the game fails to start. The lobby does not turn away extra players yet. Live games so far have used 16 seats.

## How a round works

A new game starts in Intermission (90 s before Level 1; an untimed Ready Check after each completed level, where every active player clicks Ready). Each level opens with an untimed Briefing (Ready Check), then Levels 1 to 6 run these 6 steps in order:

1. **Open Floor (90 s):** Walk Floor 60, send gifts to teammates, switch teams (keeping teams between 3 and 5 members), or sabotage a teammate (Contrarians only).
2. **Trial (timed per level):** Play the level's trial; the top half of teams win (rounded up), and every non-Stuck player pays the level's attribute cost (hearts cover shortfalls below 0: 1 heart per point in a bonus stat, 2 hearts per point in any other).
3. **Glitch Report (30 s):** Accuse up to 1 teammate suspected of sabotaging this round, or skip (no answer by the end counts as Skip).
4. **Gift window (30 s):** Send 1 or 2 points to a teammate using hearts; an accepted gift cancels a teammate's pending glitch before lock-in.
5. **Lock-in:** Any player still below 0 in a stat, or with an unsaved missed Attendance check-in (60 s with no input plus a 15 s "Still there?" popup), locks in a glitch, reboots glitched stats to 1 with hearts emptied to 0, and triggers Cooperative Empathy; 2 locked glitches make a player Stuck (spectator).
6. **Stats Update (30 s):** Earn points (4 for a trial win, 2 for a loss, 1 if glitched, plus bonuses for a correct accusation, Skim, or Cash Out), place points into stats (unplaced points auto-place when the timer ends), and refill 1 heart (cap 3).

Level 7 goes straight from Briefing to Graduation (60 s to place 3 final points, then the 600 s Graduation Gauntlet).

## The 7 levels

| Level | Name | Trial | Tested attribute | Cost | Description |
|---|---|---|---|---|---|
| 1 | Fallout Shelter | Fallout Shelter | Grit | 2 | Solo 120 s grid puzzle: pack 6 sleeping bags onto the shelter floor and leave out the 1 decoy bag; team score is the member average (0 to 7). |
| 2 | Sprint 1 | Split Brief | Collaboration | 3 | Team 180 s prioritization trial with a 90 s twist: share up to 3 short notes from private brief cards, pick and order 2 of 4 tasks on a shared board, and Lock In (0 to 5). |
| 3 | The Mirror | Presentation Day | Focus | 3 | 30 s signal-grab lobby, 1 s crew reveal, and 75 s showtime: Setup Crew runs 5 presentation steps in parallel while Dance Crew plays a colored arrow rhythm lane to keep Audience Attention up (0 to 7). |
| 4 | Geek Week | Testing challenge | Initiative | 4 | Solo 180 s SQL puzzle run: fill keyword blanks across up to 15 queries in clause order (Skip allowed); team score is the average solved (0 to 15). |
| 5 | Sprint 2 | Blind Build | Composure | 4 | Team 150 s communication trial with a client change of mind at 90 s: one Client sees target settings and sends distance hints every 2 s while Builders adjust their section sliders blind (0 to 100). |
| 6 | Sprint 3 | Bug Bash | Focus | 5 | Solo 150 s debugging trial: fix 5 short HTML, CSS, Python, or JavaScript bugs by clicking the broken token and picking 1 of 3 fixes; team score is the member average (0 to 100). |
| 7 | Graduation | Graduation Gauntlet | All 5 | 0 | Solo 600 s (10:00) floor-wide escape: solve or skip 6 room puzzles in order (paying 1 stat point per room to settle), survive JV and B wild cards, collect the keycard, and press the Conference Room buzzer. |

## Work styles

All 5 attributes (Focus, Collaboration, Initiative, Grit, Composure) start at 1. Each player spends 15 points and gets +2 in their work style's 2 bonus stats (starting total 24; max 10 per stat, penalty stat max 4). Players choose freely with no cap per style.

| Work style | Bonus and incentive | Drawback | Second path |
|---|---|---|---|
| Cooperative | +2 Collaboration, +2 Composure. Cheapest gifts (1 heart per point). | Initiative max 4. Empathy: lose 1 heart when a teammate's glitch locks in. | Lifeline: cancel 1 teammate glitch with a gift. |
| Independent | +2 Focus, +2 Grit. Cash Out: once per game at full hearts, spend 2 hearts for +1 point. | Collaboration max 4. Higher gift cost (2 hearts for 1 point, 3 for 2) and cannot accept gifts (refused and refunded). | Auditor: make 1 own correct accusation. |
| Contrarian | +2 Initiative, +2 Grit. Can sabotage teammates. Skim: +1 point per uncaught sabotage round (max 2 per game). | Composure max 4. Sabotage costs hearts (1 first, 2 each extra); getting caught blocks sabotage next round on any team and later on the catching team. | Exploit: complete 3 uncaught sabotage rounds. |

## Graduation

- **Final placement (60 s):** Level 7 opens with 60 s to place your final 3 points (unplaced points auto-place when the timer ends or everyone locks in).
- **Graduation Gauntlet (600 s):** Players run 6 Floor 60 rooms alone in order (All Skate, Reception, Kitchen, Breakout Room, Wellness Room, High Tea), settle each room (pay 1 from a stat you pick; earn 2 points for 0 mistakes or 1 point for 1 or more mistakes; Skip opens after 5 mistakes with no reward), collect the keycard in High Tea, and press the buzzer in the Conference Room.
- **Win rule:** Pressing the buzzer in time wins if you pass the graduation check (**total attributes at least 23**, **every attribute at least 2**, and **not Stuck**) OR have completed your work style's **second path** (Lifeline, Auditor, or Exploit).
- **Lose rule:** Timing out, going idle, or pressing the buzzer without meeting either win check results in **Contract renewed** (a completed second path counts only at the buzzer).
- **Final Results privacy:** Each player sees their own ending ("Graduated", "<path> complete", or "Contract renewed"), while other players show only "Exited" or "Contract renewed" so work styles stay secret.

## For teammates

See `CLAUDE.md` as the source of truth for all rules, file boundaries, and how to work in this repo. On Windows PowerShell 5.1, run commands one at a time (do not use `&&`). Docs-only commits (only `.md` files changed) skip the build and test runs.

- `npm install`: installs dev dependencies (`jsdom`, a browser simulator for Node); run once after cloning before running screen tests.
- `npm run build`: bundles the `rules/` ES modules (standard JavaScript module files) into `rules/rules.bundle.js` (browser global `EP`); run after any edit in `rules/`.
- `npm test`: runs all 32 baseline and guard checks listed in `TESTS` in `tools/baseline.js`; run after every code step.
- `npm run test:screens`: runs `Tests/check_screens.js` in jsdom; run when a step touches screen files.
- `npm run test:bundle`: runs `Tests/check_bundle_scramble.js` (compares normal vs scrambled class names across a full 7-level game and mid-trial saves); run after any `rules/` or actor build change, before every actor redeploy, and before every PR into `main`.
- `npm run test:balance`: runs the 3 balance checks (`check_balance`, `check_cheese`, `check_teams`); run at balance checkpoints (before a PR into `main` or after major level changes; results are information only).
- `npm run build:site`: runs `npm run build` and copies static site files into `dist/`; run before deploying the web site.
- `npm run build:actor`: runs `npm run build` and copies `rules/rules.bundle.js` into `base44/actors/game/rules.bundle.js`; run before testing or deploying the Base44 actor.
- `base44 link`: links a fresh clone to the `Exit_ProtocoL` Base44 app (writes local gitignored `base44/.app.jsonc`); run once before deploying.
- `base44 actors deploy`: deploys the multiplayer actor from `base44/actors/game/` to Base44; run after `npm run build:actor`, passing tests (including `npm run test:bundle`), and a commit, then test online on a new `?room=` code.
- `base44 site deploy --yes`: deploys `dist/` to the Base44 site; run after `npm run build:site`.

## Project structure

| Path | What it is |
|---|---|
| `rules/` | Pure ES module rules engine (`index.js`, `Game.js`, `Round.js`, `Trial.js`, `Player.js`, `Attributes.js`, `PlayerStatus.js`, `PathTracker.js`, `Wallet.js`, `Hearts.js`, `Team.js`, `Economy.js`, `Timer.js`, `Attendance.js`, `ReadyCheck.js`, `CharacterType.js`, `Sabotage.js`, `Accusation.js`, `Gift.js`, `Vote.js`, `Rng.js`, `bots.js`, `scenarios.js`, `level1Data.js`, `Level1Parts.js`, `mirrorData.js`, `MirrorParts.js`, `level4Data.js`, `Level4Parts.js`, `blindBuildData.js`, `Level5Parts.js`, `bugBashData.js`, `Level6Parts.js`, `gauntletData.js`, `gauntletBanks.js`, `Level7Parts.js`, `Level7Puzzles.js`, `package.json`, and generated `rules.bundle.js`). |
| `index.html`, `styles.css` | Main browser entry page and shared styles. |
| `game.js`, `game-content.js`, `trial-registry.js`, `online-state-sig.js` | Core screen flow (`V[0]` to `V[8]`), static text tables, trial mount and end-screen registry, and online redraw signature. |
| `pixel-art.js`, `world-map.js`, `effects.js`, `sound.js` | Pixel Intern sprites and SVG art, walkable Floor 60 map and minimap, cosmetic code rain and menu glitch effects, and audio playback. |
| `board.js`, `hud-view.js`, `stats-view.js`, `gift-view.js`, `sabotage-view.js`, `switch-view.js`, `attendance-view.js`, `fullscreen-view.js` | Shared screen components: Progress Board, bottom HUD strip, Stats Update and Graduation screen, gift UI, Breakout Room sabotage UI, team switch UI, Attendance check-in popup, and fullscreen toggle. |
| `shelter-view.js`, `splitbrief-view.js`, `mirror-view.js`, `mirror-dance-view.js`, `geekweek-view.js`, `blindbuild-view.js`, `bugbash-view.js`, `gauntlet-view.js`, `gauntlet-puzzles-view.js`, `exit-cutscenes.js`, `judged-view.js` | Trial views for Levels 1 to 7, Level 7 ending cutscenes, and the retired judged-trial view. |
| `net-config.js`, `net-client.js` | Base44 app ID config and multiplayer client proxy for `?room=` games. |
| `base44/actors/game/`, `base44/config.jsonc` | Base44 multiplayer actor (`entry.ts`, `server.js`, copied `rules.bundle.js`) and Base44 project config. |
| `Tests/` | Automated checks for rules, trials, save/load, screens, Screen State guards, bundle class scrambling, actor behavior, and balance (`Tests/baseline/` holds snapshots). |
| `tools/` | Build and test scripts: `build-rules.js`, `build-actor.js`, `build-site.js`, `baseline.js`, `gauntlet-tuning.js`. |
| `docs/` | Architecture and reference docs: `class-diagram.md`, `net-protocol.md`, `Game_Index.md`, audit/progress/merge reports, `docs/design/`, `docs/research/`, and `docs/archive/`. |
| `audio/`, `pages/` | Music OSTs, sound effects, and `audio/CREDITS.md`; standalone `character-system.html`, `character-concepts.html`, and retired `vote-test.html` / `vote-test.js`. |
| `package.json`, `package-lock.json`, `CLAUDE.md`, `AGENTS.md`, `README.md`, `.gitignore`, `.gitattributes` | npm scripts and dev dependency (`jsdom`), source-of-truth rules and agent startup instructions, this README, git ignore patterns, and LF line-ending rules. |

## How it was built

Exit_ProtocoL separates an object-oriented rules engine in `rules/` (pure JavaScript ES modules with no browser DOM code) from a thin browser screen layer and separate level data files. It enforces the Screen State Rule: screens only display read-only views and pass player actions to `Game`, never changing game state directly (verified by automated guard checks). For online multiplayer, a Base44 actor runs the same `rules/` engine over WebSockets (persistent two-way connections between the browser and the server) and broadcasts full `Game.toJSON()` snapshots through `net-client.js`, using a seeded RNG (repeatable random number generator) and deadline timers so games survive actor sleep cleanly. The project was built with AI coding agents (Claude Code and Antigravity) under human direction, one step per session, with baseline tests run on every code commit.

## How the game changed

- Started as a single-player browser prototype (Nov 8, 2026) with sample teammates and Levels 1 to 3 (`Boot Up` coffee SOP mini-game, early Level 2, and a Level 3 prototype).
- Moved all game rules into an object-oriented `rules/` engine with seeded RNG, deadline timers, save/load, and automated baseline tests, then enforced the Screen State Rule and split views out of `game.js`.
- Rebuilt Level 3 (*The Mirror: Presentation Day*) into the rules and view layer, and later updated Setup Crew to run all 5 steps in parallel and Dance Crew to use colored arrow notes.
- Added Levels 4 to 7: *Geek Week* (SQL puzzles), *Sprint 2: Blind Build* (client hints and blind builders), *Sprint 3: Bug Bash* (debugging puzzles), and *Graduation Gauntlet* (6 floor-wide room puzzles, Host Marc, wild cards, buzzer, and ending cutscenes).
- Replaced Level 1 (*Boot Up* SOP) with *Fallout Shelter* (grid packing with a decoy bag) and removed the `LOOP` anomaly (2 anomalies remain: `ERROR` and `WATCHER`).
- Retired judged writing and player-vote trials from active levels (kept `JudgedTrial` and `pages/vote-test.html` for reference and old saves) and removed the human host role in favor of automatic timers and Ready Checks.
- Added Base44 multiplayer with Google sign-in, `?room=` links, a 120-second lobby, hidden bots filling seats to 16, and WebSocket snapshot sync.
- Replaced backup points with Hearts, updated the graduation total to 23 (every attribute at least 2), and hid other players' work styles and secret paths on Final Results.

## Credits

- **Ben Coppage:** original title (*Performance_Review: Exit_ProtocoL*), first brainstorm, core game rules, points economy and balance testing, OOAD rules engine (`rules/`), Level 2 (*Split Brief*), OOAD rebuild of Level 3 (*The Mirror*), Screen State cleanup, Ready Check, team dealing and switching, Base44 multiplayer actor and network client, test suites and baselines, and code splits out of `game.js`.
- **Hannah Ziegler:** Level 1 (*Fallout Shelter*), Level 3 (*The Mirror: Presentation Day* design and original prototype), Level 4 (*Geek Week*), Level 5 (*Blind Build*), Level 6 (*Bug Bash*), and Level 7 (*Graduation Gauntlet*, Host Marc, room puzzles, and ending cutscenes).
  - Commits authored as `Kimi <kimi@moonshot.ai>` in the git history are Hannah Ziegler's work, made through her Kimi coding agent.
- **Myia Mack:** original game concept, UI and art direction, the Pixel Intern character system, instructors, Floor 60 map, and the first playable prototype (`index.html`, `styles.css`, `game.js`, `pages/character-system.html`, `pages/character-concepts.html`).
- **Kamouyon Vinson (KVeeIC):** original music tracks (OSTs), sound effects, mute button, and `sound.js` audio playback hooks.
- **The Cycle 60 board game team:** design reviews and playtesting.
- **Tools:** Claude Code; Antigravity; Base44; Kimi (Moonshot AI), AI coding model used by Hannah Ziegler.

All art is original. Story elements are inspired by *Death Parade* and *Severance*, with nothing copied from them.
