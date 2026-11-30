# Team Features Code Check

- **Branch:** `main`
- **Commit:** `2464ada` (confirmed before auditing)
- **Scope:** Read-only code audit for four planned team features (team count, team switching, team naming, team chat), Level 7 overlap in `game.js`, and test coverage.

## Verification Checks

| Command | Result | Notes |
|---|---|---|
| `npm run build` | PASS | Built `rules/rules.bundle.js` from 30 modules. Line endings only changed (CRLF/LF; `git diff --ignore-cr-at-eol --stat` is empty). Not committed. |
| `npm test` | **22 / 22 PASS** | All baseline and guard checks passed. |
| `npm run test:screens` | **269 / 269 PASS** | Zero console errors. |
| `node Tests/check_screen_rules.js` | **38 / 38 PASS** | All screen rules and proofs passed. |

---

## 1. Team Count at Game Start

### What exists today

- **Team creation (`rules/bots.js:75-87`, `Bots.soloGame`):**
  - Creates 1 human `Player` (`id: 0`) and 15 bot `Player`s (`id: 1..15`).
  - Uses `Bots.SOLO_MIX` (`{ coop: 8, indep: 5, contra: 3 }`) at `rules/bots.js:75`, removes the human's type once (`rules/bots.js:80`), and shuffles the remaining 15 type keys with `rng` (`rules/bots.js:81`).
  - Builds 4 teams of 4 in fixed caller order:
    - `team = new Team({ id: 0, name: myTeam.name, members: [you, ...myTeam.mates.map(mk)] })` (`rules/bots.js:84`).
    - `rest = others.map((o, i) => new Team({ id: i + 1, name: o.name, members: o.players.map(mk) }))` (`rules/bots.js:85`).
  - Passes `[team, ...rest]` into `new Game({ teams, rng, hooks })` (`rules/bots.js:86`).
- **Prototype caller (`game.js:38-39, 226-231`, `TEAM`, `OTHERS`, `newSession`):**
  - Hardcodes 3 teammates (`Juno`, `Dex`, `Mara`) on `"Team Kestrel"` and 3 other teams of 4 (`Team Wren`, `Team Finch`, `Team Heron`) for 16 players total.
- **Test-page caller (`pages/vote-test.js:12, 24-40`, `TEAM_NAMES`, `newGame`):**
  - Calls `Bots.soloGame` with `"Team Kestrel"` + `"Bot 1".."Bot 3"` and 3 other teams of 4 (`"Bot 4".."Bot 15"`).
- **Rules classes (`rules/Game.js:99-118`, `rules/Team.js:3-34`):**
  - `Game` constructor does not create teams or deal players. It takes a pre-built `teams` array (`this.teams = teams; this.players = teams.flatMap(t => t.members);`).
  - `Team` stores `Team.MIN = 3` and `Team.MAX = 5` (`rules/Team.js:33-34`), used only by `Game.switchTeam`.
- **Bot seat filling:**
  - Only `Bots.soloGame` (`rules/bots.js:75-87`) fills seats with bots, and only for the 1-human solo case (always 15 bots to reach 16).
  - No code in `rules/` handles multi-human lobbies, filling N < 16 humans up to 16 with bots, or dealing N >= 16 humans with zero bots.
- **Balance test helper (`Tests/check_teams.js:16-45`, `HEADCOUNTS`, `evenSizes`, `playGame`):**
  - Test-only code (not in `rules/`). Deals 16 -> 4 teams of 4, 20 -> 5 teams of 4, 24 -> 7 teams (three of 4, four of 3) by slicing a shuffled list.

### Comparison to the new rule

New rule: `teams = round(players / 4)` with halves rounding up (`Math.round(n / 4)` for positive integers: 16->4, 17->4, 18->5, 19->5, 20->5, 21->5, 22->6, 23->6, 24->6). Deal players at random, one per team. Under 16 humans, bots fill to 16 first.

Every place current code differs:

1. `rules/bots.js:75-87` (`Bots.soloGame`): Always assumes 1 human and 15 bots (fixed 16 players, fixed 4 teams of 4). Takes pre-grouped `myTeam.mates` and `others` instead of a flat list of human players.
2. `rules/bots.js:84-85`: Never shuffles players across teams or deals one per team. The human is always placed on `Team 0` with `myTeam.mates`. Only bot types are shuffled (`rules/bots.js:81`).
3. `rules/bots.js:75, 79-80` (`SOLO_MIX`): Hardcoded to 16 total players (8/5/3). Breaks if total players exceed 16 or if humans exceed any type slot.
4. `rules/Game.js:99-101` and `rules/Team.js:3-12`: No `rules/` helper computes `Math.round(players / 4)`, fills bots up to 16 when under 16 humans, or deals players round-robin one per team.
5. `game.js:38-39, 226-231` (`TEAM`, `OTHERS`, `newSession`): Hardcodes 4 teams and 15 fixed bot names and pins the human to Team Kestrel with Juno, Dex, and Mara.
6. `world-map.js:93, 109` (`worldSVG`, `minimapSVG`): Hardcodes 3 teammate sprites (`TEAM.map`) and 3 blue dots in All Skate, assuming every team has exactly 4 members (you + 3).
7. `mirror-view.js:178-185` (`rackMachines`): Maps the 4 ports in `EP.MirrorData.ports` to the first 4 teams; with 5+ teams (18+ players), extra teams do not appear on the 4-port rack.
8. `Tests/check_teams.js:19`: Sets 24 players to 7 teams instead of `Math.round(24 / 4) = 6` teams.

- **Files that will need changes:** `rules/bots.js`, `rules/Team.js` (or `rules/Game.js`), `rules/rules.bundle.js` (via build), `game.js`, `world-map.js`, `docs/class-diagram.md`, `Tests/check_steps.js`, `Tests/check_save.js`, `Tests/check_screens.js`.
- **Size:** Medium.
- **Least-work path:** Add one seeded team-builder function in `rules/` that pads under-16 humans with bots to 16, creates `Math.round(n / 4)` teams, shuffles players, and deals them one per team. Call it from `game.js` `newSession()`, and render teammates in `game.js` and `world-map.js` from `Game` instead of `TEAM`.

---

## 2. Team Switching

### What `Game.switchTeam` does (`rules/Game.js:704-718`)

Checks run in this order (`rules/Game.js:706-713`):

1. `this.wrongStep("openFloor")` (`rules/Game.js:706`): Must be in the Open Floor step.
2. `!this.teams.includes(to)` (`rules/Game.js:707`): Target team must belong to this game (`"No such team."`).
3. `from === to` (`rules/Game.js:708`): Cannot switch to your current team (`"You are already on that team."`).
4. `p.isStuck()` (`rules/Game.js:709`): Stuck players are spectators (`"You are Stuck."`).
5. `p.sabotagesThisRound > 0` (`rules/Game.js:710`): Blocked if the player sabotaged this round (`"You sabotaged this round. You cannot switch teams this round."`).
6. `from.size() - 1 < Team.MIN` (`rules/Game.js:711`, `Team.MIN = 3` at `rules/Team.js:33`): Source team cannot drop below 3 (`"<from> would drop below 3 members."`).
7. `to.size() + 1 > Team.MAX` (`rules/Game.js:712`, `Team.MAX = 5` at `rules/Team.js:34`): Target team cannot exceed 5 (`"<to> is full (5 members)."`).

Other details:
- Idle players are allowed to switch (`p.idle` is not checked, matching `CLAUDE.md:162`).
- Does not guard `!from`: if `p` is not on any team, `from.size()` at `rules/Game.js:711` throws `TypeError`.
- Does not cancel or expire pending Open Floor gifts involving `p`.
- On success (`rules/Game.js:714-717`): runs `from.remove(p); to.add(p);` (updates `p.teamId = to.id` at `rules/Team.js:13`), logs `{ level, event: "switchTeam", player: p.id, from: from.id, to: to.id }`, and returns `{ ok: true, from, to }`.

### Switch button or switch UI today

None. No screen file has a switch button, team picker, or any call to `G.switchTeam(...)`.

### A-04: Hardcoded bot-name and team-name lookups

| File and line | Function / scope | Code | Can throw? |
|---|---|---|---|
| `game.js:38` | Top-level `const TEAM` | Hardcodes `Juno`, `Dex`, `Mara` with avatar objects. | No (source of downstream errors) |
| `game.js:39` | Top-level `const OTHERS` | Hardcodes `"Team Wren"`, `"Team Finch"`, `"Team Heron"` and 12 bot names (`Rook`, `Ivy`, `Sol`, `Kai`, `Tess`, `Omar`, `Bea`, `Lin`, `Nia`, `Theo`, `Ruth`, `Ash`). | No |
| `game.js:119` | `LEVEL_HINTS[1].ghosts["NULL"]` | `"Someone on Team Wren keeps slipping into the Breakout Room."` | No (stale flavor) |
| `game.js:225` | `MATE(n)` | `G&&G.players.find(p=>p.name===n)` | Returns `undefined` if missing; callers that dereference it throw |
| `game.js:228` | `newSession()` | `myTeam:{name:"Team Kestrel",mates:TEAM.map(p=>p.n)}` and `others:OTHERS.map(...)` | No |
| `game.js:469` | `badgeCard()` | Hardcoded `<span class="v">Kestrel</span>` | No (wrong team shown) |
| `game.js:533` | `V[4]` (Lobby) | Hardcoded `"Team Kestrel"` and `TEAM.map(p=>personRow({...p,st:MATE(p.n).boardStatus()}))` | **YES (`TypeError`)** if Juno, Dex, or Mara is not in `G.players` |
| `game.js:626` | `trialMirrorScreen()` | `avatarFor:p=>p===ME?S.av:(TEAM.find(x=>x.n===p.name)||{}).av\|\|null` | No (guarded with `\|\|{}`; returns `null` for non-Kestrel mates) |
| `game.js:692` | `giftRoster()` | `avatarSVG(TEAM.find(x=>x.n===q.name).av,{head:true,label:q.name})` | **YES (`TypeError`)** for any teammate not named Juno, Dex, or Mara (crashes right after `switchTeam` or random deal) |
| `game.js:700, 924, 928` | `bindGifts`, `bind` step 6/8 | `MATE(b.dataset.gift)`, `MATE(b.dataset.sab)`, `MATE(v)` | No (`Gift`/`Sabotage`/`Accusation.check` reject `undefined` cleanly), but breaks on duplicate names |
| `world-map.js:93` | `worldSVG()` | `TEAM.map(...)` draws Juno, Dex, Mara at 3 fixed All Skate spots | No (wrong NPCs after switch/random deal) |
| `world-map.js:95, 99` | `worldSVG()`, `PRESETS_ROOK` | Hardcoded hallway NPC `"Rook · Wren"` | No |
| `world-map.js:126` | `roomPanel()` (Breakout) | `avatarSVG(TEAM.find(x=>x.n===p.name).av,{head:true,label:p.name})` | **YES (`TypeError`)** for any teammate not named Juno, Dex, or Mara (crashes right after `switchTeam` or random deal) |
| `world-map.js:131` | `roomPanel()` (All Skate) | `TEAM.map(p=>personRow({...p,st:MATE(p.n).boardStatus()}))` | **YES (`TypeError`)** if Juno, Dex, or Mara is not in `G.players` |
| `world-map.js:134-135, 190` | `ROOK`, `rookPanel()`, `useAction()` | Hardcoded `"Rook · Team Wren"` hallway NPC | No |
| `pages/vote-test.js:12, 29-33` | `TEAM_NAMES`, `newGame()` | Hardcodes `["Team Kestrel", "Team Wren", "Team Heron", "Team Finch"]` and `"Bot 1".."Bot 15"` | No |
| `rules/*.js` | All rules files | Zero hardcoded bot names or bird team names found. | No |

### A-17: Cached `MYTEAM` never refreshed after a switch

`MYTEAM` is declared at `game.js:224`, assigned once in `newSession()` (`game.js:227`), cleared in `endSession()` (`game.js:238`), and refreshed only inside `devJump()` (`game.js:1014`). Every live read below stays stale after `G.switchTeam()`:

- `game.js:556, 566, 957` (`trialSopScreen`, `sopPile`): `G.sopBoard(MYTEAM)` and `G.trialResultView(MYTEAM)` read the old team's SOP board and results.
- `game.js:575` (`trialSplitBriefScreen`): Passes stale `team: MYTEAM` into `SplitBriefView.screen()` (`splitbrief-view.js:35, 50, 95` use `MYTEAM.won` and `MYTEAM.name`).
- `game.js:583` (`trialAutoScreen`): `G.trialResultView(MYTEAM)` reads the old team.
- `game.js:622` (`trialMirrorScreen`): Passes stale `team: MYTEAM` into `MirrorView.screen()` (`mirror-view.js:128-1141`, 45 references) and `MirrorDanceView.screen()` (`mirror-dance-view.js:79-418`, 10 references). All lobby, crew, setup, dance, attention, and result reads use the old team.
- `game.js:633` (`trialJudgedScreen`): Passes stale `team: MYTEAM` into `JudgedView.screen()` (`judged-view.js:23, 33`).
- `game.js:659, 671` (`V[8]` Glitch Report): `MYTEAM.name` shows the old team name; `MYTEAM.mates(ME)` lists the old team's members in `#accSel` (all invalid targets).
- `game.js:734` (`finalResultsScreen`): `s.team === MYTEAM` marks the old team as `(you)`.
- `game.js:739, 741, 757, 758` (`milestoneCompleteScreen`): `G.teamTrialResults(MYTEAM)`, `MYTEAM.won`, `MYTEAM.name`, `MYTEAM.trialWins`, and `s.team === MYTEAM` all show the old team.

Already dynamic (do not cache `MYTEAM`): `game.js:540` (`V[5]` checks `G.teamOf(ME)` first), `geekweek-view.js`, `blindbuild-view.js`, `bugbash-view.js` (read `G.*View(ME)`), and `pages/vote-test.js:89` (`G.teamOf(ME)`).

### Player look (`S.av`) save status

- **Not saved in `Game.toJSON()`.** `Player` (`rules/Player.js:38-64, 147-180`) has no avatar/look field, and `Game.toJSON()` (`rules/Game.js:1844-1862`) saves no look data.
- **Where it lives:** `S.av` in `game.js:212` (`fresh()`), edited in `game.js:909` and `game.js:911`, preserved on `#replay` (`game.js:937`), and wiped on `signOut()` (`game.js:250`). Read by `game.js:466, 487, 501-503, 533, 626, 835`, `pixel-art.js:156`, and `world-map.js:97, 167`.
- Bot looks live only in `TEAM` (`game.js:38`, 3 bots) and `PRESETS_ROOK` (`world-map.js:99`, 1 bot). The other 11 bots have no saved look; `mirror-dance-view.js:18-42` has a local `fallbackAvatar(seedKey)` helper.

- **Files that will need changes:** `rules/Player.js` (optional `avatar` field + `toJSON`/`fromJSON`), `rules/Game.js` (`switchOptions(p)` / `teamRoster(p)` view + guard `!from` in `switchTeam`), `rules/bots.js` (bot looks), `rules/rules.bundle.js` (via build), `game.js` (replace `MYTEAM` with `myTeam() => G && ME ? G.teamOf(ME) : null`, remove `TEAM.find(...).av` crashes, add switch UI), `world-map.js` (remove `TEAM.find` / `MATE` crashes, add switch UI if in a room), `docs/class-diagram.md`, `Tests/check_steps.js`, `Tests/check_save.js`, `Tests/check_screens.js`.
- **Size:** Large (UI + A-04 avatar fixes + A-17 `MYTEAM` cleanup + `Player` avatar save).
- **Least-work path:** Replace `MYTEAM` with a live `myTeam()` helper calling `G.teamOf(ME)`, add a safe `avatarForPlayer(p)` fallback (or save `avatar` on `Player` in `toJSON`/`fromJSON`) to fix the four A-04 crashes, and add a small Open Floor switch panel backed by a read-only `Game.switchOptions(p)` view and `G.switchTeam(ME, team)`.

---

## 3. Team Naming

### Where team names come from and where they live

- **Source of bird names:** Hardcoded in screen files only (not in `rules/`):
  - `game.js:228`: `"Team Kestrel"`
  - `game.js:39` (`OTHERS`): `"Team Wren"`, `"Team Finch"`, `"Team Heron"`
  - `game.js:469` (`badgeCard`): `"Kestrel"`
  - `game.js:533` (`V[4]`): `"Team Kestrel"`
  - `game.js:119` (`LEVEL_HINTS[1]`): `"Team Wren"`
  - `world-map.js:95, 135`: `"Wren"` / `"Team Wren"`
  - `pages/vote-test.js:12`: `["Team Kestrel", "Team Wren", "Team Heron", "Team Finch"]`
- **Storage on `Team`:** `rules/Team.js:4-6` stores `this.name = name` as a plain string property on each `Team`.

### Rename code today

None. Neither `rules/Team.js`, `rules/Game.js`, nor any screen file has team rename code or UI.

### Every place a team name is shown on screen

1. `game.js:469` (`badgeCard`, My Badge on Main Menu): hardcoded `"Kestrel"`.
2. `game.js:533` (`V[4]` Lobby): hardcoded `"Team Kestrel"`.
3. `game.js:540-541` (`V[5]` Briefing memo): `To: <name>, <tm.name>`.
4. `game.js:552` (`trialResultHTML`, Level 1 SOP & AutoTrial results): `x.teamName`.
5. `game.js:659` (`V[8]` Glitch Report): `MYTEAM.name`.
6. `game.js:734` (`finalResultsScreen`, Level 7 standings): `s.team.name`.
7. `game.js:735` (`finalResultsScreen`, Level 7 cohort endings): `G.teamOf(r.player).name`.
8. `game.js:757` (`milestoneCompleteScreen`, Levels 2/3/4 Your team): `MYTEAM.name`.
9. `game.js:758` (`milestoneCompleteScreen`, Levels 2/3/4 standings): `s.team.name`.
10. `game.js:119` (`LEVEL_HINTS[1].ghosts["NULL"]`): hardcoded `"Team Wren"`.
11. `world-map.js:95, 135` (`worldSVG`, `rookPanel`): hardcoded `"Rook · Wren"` and `"Rook · Team Wren"`.
12. `board.js:13, 15` (`BoardView.html`, Progress Board): `t.name` and `p.team` (from `Game.board()` at `rules/Game.js:2074-2075`).
13. `splitbrief-view.js:57, 95` (Level 2 result table and Team notes header): `r.teamName` and `MYTEAM.name`.
14. `mirror-view.js:178-185, 608, 898-899` (`rackMachines`, Level 3 Cables): `live[i].name` on rack labels and cable status messages.
15. `mirror-view.js:244, 277` (Level 3 result ranking table and summary): `r.team.name` and `MYTEAM.name`.
16. `geekweek-view.js:28` (Level 4 result ranking): `r.teamName`.
17. `blindbuild-view.js:110` (Level 5 result ranking): `r.teamName`.
18. `bugbash-view.js:36` (Level 6 result ranking): `r.teamName`.
19. `judged-view.js:36, 87, 90, 91` (retired judged trial results, vote choices, submissions): `r.teamName`, `p.teamName`, `s.teamName`.
20. `rules/Game.js:711-712` (`switchTeam` refusal reasons): `from.name` and `to.name`.

### Save and load (`Game.toJSON` / `fromJSON`)

**Yes.** `Team.toJSON()` (`rules/Team.js:22`) saves `name: this.name`. `Team.fromJSON(data, byId)` (`rules/Team.js:24-25`) restores it. `Game.toJSON()` (`rules/Game.js:1850`) and `Game.fromJSON()` (`rules/Game.js:1869`) round-trip all teams by `id`. Trials and logs store team IDs rather than names, so a renamed `Team.name` stays consistent across saves and all views that read `Game`.

- **Files that will need changes:** `rules/Team.js` (default bird-name list), `rules/Game.js` (`renameTeam(p, name)` with validation), `rules/rules.bundle.js` (via build), `game.js` (replace hardcoded `"Team Kestrel"` / `"Kestrel"`, add rename control), `world-map.js` (replace hardcoded `"Wren"` / `"Team Wren"`), `docs/class-diagram.md`, `Tests/check_steps.js`, `Tests/check_save.js`, `Tests/check_screens.js`.
- **Size:** Small.
- **Least-work path:** Add a default bird-name list in `rules/Team.js` and a `Game.renameTeam(p, name)` method that validates and sets `team.name`. Replace hardcoded `"Team Kestrel"` / `"Kestrel"` strings in `game.js` with live `G.teamOf(ME).name` and add one small rename input in the chosen screen.

---

## 4. Team Chat

### How Split Brief team notes work today

- **Rules class (`rules/Trial.js:264-561`, `SplitBriefTrial`):**
  - Constants (`rules/Trial.js:1432-1433`): `MAX_NOTE_CHARS = 80`, `MAX_NOTES = 3` per player.
  - Per-team storage (`rules/Trial.js:271-272`): private `#notes = new Map()` (`Team -> [{ posterId, posterName, text, order }]`) and `#notesUsed = new Map()` (`Player -> number`), initialized per team in `deal(teams)` (`rules/Trial.js:355, 358`).
  - `postNote(player, text)` (`rules/Trial.js:378-396`): trims `text`, rejects closed trial, missing team, Stuck/idle player, 0 notes left, empty text, or length > 80. Stores `{ posterId: player.id, posterName: player.name, text: t, order: list.length + 1 }` in that team's list only. Allowed after team Lock In.
  - Read methods (`rules/Trial.js:398-404`): `notesLeft(player)` and `notesFor(team)` (copies only that team's notes).
  - Save/load (`rules/Trial.js:529-530, 549-550`): `toJSON()` saves `notes` as `[team.id, list]` and `notesUsed` as `[player.id, count]`; `fromJSON()` rebuilds both Maps using `teamById` and `byId`.
  - Bot notes (`rules/bots.js:199-256`, `Bots.splitBrief`): posts pre-written card/twist `botNote` strings via `trial.postNote`.
- **Game methods (`rules/Game.js:797-853`):**
  - `splitBriefPostNote(p, text)` (`rules/Game.js:800-803`): checks `_splitBriefWhy()` (`step === "trial"` and `SplitBriefTrial`), then delegates to `this.round.trial.postNote(p, text)`.
  - `splitBriefView(p)` (`rules/Game.js:812-853`): returns team-scoped `notes: t.notesFor(team)` and `notesLeft: t.notesLeft(pl)`.
- **Screen file (`splitbrief-view.js`):**
  - `renderNotesHTML(notes)` (`splitbrief-view.js:17-20`): prints `posterName: text` per note.
  - UI (`splitbrief-view.js:95`, `styles.css:353-355`): scrolling `#splitNotesFeed` (`.sb-feed`, `height: 220px; overflow-y: auto`), `#splitNoteIn` (`maxlength="80"`), `#splitPostNote`, and `#splitNotesLeft`.
  - Submit and draft (`splitbrief-view.js:157-182`): calls `G.activity(ME)` and `G.splitBriefPostNote(ME, noteIn.value)` on button click or Enter; keeps typed draft in `state.noteDraft`.
  - Live updates (`splitbrief-view.js:265-275`): 250ms `tick` polls `G.splitBriefView(ME)` and refreshes `#splitNotesFeed` + scroll when note count changes.

### How the Progress Board popup opens from the HUD (pattern to copy)

- **Button in HTML (`index.html:18`):** `<button class="btn soft sm" id="boardBtn" hidden>Board</button>` inside `#topbar` (`.topbar > .row`).
- **Visibility (`game.js:426`, `chrome()`):** `$("#boardBtn").hidden = !(G && S.step >= 5);` (visible from Level 1 Briefing onward).
- **Wiring (`game.js:984-985, 875, 1006`):**
  - `const BOARD = BoardView.mount(() => G ? G.board() : null);`
  - `$("#boardBtn").onclick = () => BOARD.open();`
  - `render()` calls `BOARD.refresh()` (`game.js:875`); `devJump()` calls `BOARD.close()` (`game.js:1006`).
  - `world-map.js:203` ignores movement/use keys while `BOARD.isOpen()`.
- **Popup module (`board.js:20-47`, `styles.css:340-347`):**
  - Appends one `<div class="board-ov" hidden>` to `document.body` containing `.board-box` (`role="dialog" aria-modal="true"`).
  - Saves/restores `document.activeElement`, focuses `#boardClose` on open, closes on `#boardClose`, backdrop click (`e.target === el`), or capture-phase `Escape` (`e.stopImmediatePropagation()`).

### Anything else that sends messages between players

No other free-text chat exists. Only structured trial/action signals exist:
- **Level 5 Blind Build hint feed** (`rules/Level5Parts.js:178-200`, `rules/Game.js:987-996`, `blindbuild-view.js:76-85, 289-294`): client sends preset distance words (`correct` to `way off` + optional trend) to a per-team feed. No free text.
- **Gifts** (`rules/Gift.js:32-81`, `rules/Game.js:1734-1748`, `game.js:694-707`): fixed system strings (`"Gift from [name]: ..."`).
- **Sabotage alert** (`rules/Sabotage.js:36`, `game.js:549`): anonymous fixed text.
- **Retired Level 6 Judged Trial submissions** (`rules/Trial.js:1372-1410`, `judged-view.js:52-84`): 300-char text broadcast to all players after writing closes (retired; no level uses it).
- **Ghosts / Rook whispers** (`world-map.js:135-136, 207`): NPC flavor text only.

- **Files that will need changes:** `rules/Game.js` (per-team chat list, `sendChat`, `chatView`, `toJSON`/`fromJSON`), `rules/rules.bundle.js` (via build), new `chat-view.js`, `index.html` (`#chatBtn` + script tag), `game.js` (visibility, mount, refresh, close), `world-map.js` (ignore map keys when chat is open), `styles.css`, `docs/class-diagram.md`, `Tests/check_screen_rules.js` (register `chat-view.js`), `Tests/check_steps.js`, `Tests/check_save.js`, `Tests/check_screens.js`.
- **Size:** Medium.
- **Least-work path:** Store per-team messages on `Game` keyed by `team.id` (saved in `Game.toJSON`/`fromJSON`) with `Game.sendChat(p, text)` and `Game.chatView(p)` following `SplitBriefTrial.postNote` rules. Build `chat-view.js` copying `BoardView.mount` (`board.js`) and wire `#chatBtn` in `index.html` and `game.js` right beside `#boardBtn`.

---

## 5. Overlap with Level 7 (`game.js`)

Hannah is finishing Level 7 today and will edit `game.js`. Below are the `game.js` line ranges these four features touch and how they overlap with Level 7:

| `game.js` lines | What lives there | Features touching it | Overlap with Level 7 |
|---|---|---|---|
| `38-39` | `TEAM`, `OTHERS` hardcoded rosters | 1, 2, 3 | None |
| `119` | `LEVEL_HINTS[1]` `"Team Wren"` text | 3 | None (`LEVEL_HINTS[7]` is `163-170`) |
| `211-218` | `fresh()` screen state (`S.av`, UI flags) | 2, 3, 4 | Low (Level 7 may add UI state to `fresh()`) |
| `224-238` | `G`, `ME`, `MYTEAM`, `MATE`, `newSession`, `endSession` | 1, 2, 3, 4 | Low (`endSession` cleanup only) |
| `299-308, 336` | `drawTimer()`, 250ms `setInterval` | 4 | Low (shared timer loop if L7 adds a trial tick) |
| `420-441` | `chrome()` (`#boardBtn` at `426`, step labels at `431-432`) | 4 | Medium (Level 7 touches step labels/HUD in `chrome()`) |
| `465-471` | `badgeCard()` (`"Kestrel"` at `469`) | 2, 3 | None |
| `530-536` | `V[4]` Lobby (`"Team Kestrel"` and `TEAM.map` at `533`) | 1, 2, 3 | Low (line `535` checks `G.level===7`) |
| `540-547` | `V[5]` Briefing (`540-541`), `V[6]` Open Floor (`546-547`) | 2, 3 | Low (Level 7 briefing uses `V[5]` at `543`) |
| `554-590, 620-639` | Trial screen wrappers passing `MYTEAM` and `avatarFor` | 2 | Medium (Level 7 adds any L7 trial screen near `640-655`) |
| `657-677` | `V[8]` Glitch Report (`MYTEAM` at `659, 671`) | 2, 3 | None |
| `692-700` | `giftRoster()` (`TEAM.find` crash at `692`), `bindGifts()` | 2 | None |
| `725-760` | `finalResultsScreen()` (`734`) and `milestoneCompleteScreen()` (`739-758`) | 2, 3 | **High** (Level 7 directly edits `finalResultsScreen()` and `END_SCREENS[7]` at `768`) |
| `871-884` | `render()` (`BOARD.refresh()` at `875`) | 4 | Low |
| `920-931` | `bind()` steps 4, 6, 8 (`MATE()` at `924, 928`, switch/rename events) | 2, 3 | Adjacent to `bind()` step 9 (`932-939`) |
| `957` | `sopPile()` (`MYTEAM`) | 2 | None |
| `983-1018` | `BOARD` mount (`984-985`), `devJump()` (`1006, 1014`) | 2, 4 | Medium (Level 7 may adjust `devJump(7)`) |

**Merge planning note:** The biggest conflict hotspot is `game.js:725-760` (`finalResultsScreen` / `END_SCREENS`) and `game.js:420-441` (`chrome`). Doing rules work first and keeping `game.js` edits small (or rebasing after Hannah merges Level 7) will keep merges clean.

---

## 6. Tests

| Feature | Existing tests | Main gaps |
|---|---|---|
| **1. Team count at game start** | `Tests/check_rules.js:19-24` (fixed 16 players, 4x4); `Tests/check_teams.js:16-45` (balance check only, 16/20/24 players as 4/5/7 teams); `Tests/check_screens.js:2521, 3272, 3353, 3834, 4134, 4341, 4450` (solo `Bots.soloGame` smoke tests). | No unit tests for `Bots.soloGame` in `npm test`. Zero tests for `Math.round(players / 4)` team counts (1 to 15 humans padding to 16, 17->4, 18->5, 22->6, 24->6), random one-per-team dealing, or seeded repeatability. |
| **2. Team switching** | `Tests/check_steps.js:253-290` (`Game.switchTeam`: own team, max 5, min 3, saboteur block, wrong step, Stuck block, caught Contrarian reset); `Tests/check_steps.js:1018-1024` (idle allowed); `Tests/check_save.js:62` (save/load during Open Floor switches); `Tests/check_cheese.js:43-44` (balance sim only). | Zero screen tests in `Tests/check_screens.js` for team switching. No test verifying Gift, Sabotage, All Skate, Glitch Report, SOP, Split Brief, Mirror, or End Screens after a live switch (A-04 crashes and stale `MYTEAM` A-17 are untested). No test for `switchTeam` with unknown player or pending gifts. Zero tests for saving/loading player look (`S.av`). |
| **3. Team naming** | `Tests/check_save.js:32` (implicit `Team.name` save/load); `Tests/check_steps.js:465-510` (`Game.board()` team names); `Tests/check_mirror_*.js` (`check_mirror_data.js:156`, `check_mirror_setup.js:54`, `check_mirror_dance.js:74`, `check_mirror_score.js:82`, `check_mirror_timing.js:105`, `check_mirror_bots.js:106`) and `Tests/check_screens.js:1094, 1458, 2070, 2706, 3328` (no hardcoded bird names in Mirror/L4-6). | Zero tests for team renaming (validation, step/role rules, save/load, duplicate names, or live UI update across Badge, Lobby, Briefing, Board, Trials, and Standings). |
| **4. Team chat** | Split Brief notes: `Tests/check_split_brief.js:105-148, 417-418, 471` (empty/81-char/Stuck/idle/3-note cap/team isolation/post-Lock-In/save); `Tests/check_split_bots.js:37-120` (bot notes); `Tests/check_save.js:88` (save/load); `Tests/check_screens.js:240-264, 307-328, 4783-4865, 5376-5428` (notes DOM, counter, reload, privacy). | Zero tests for general team chat (rules, team isolation across rounds, post-switch visibility, save/load, popup DOM, Esc/map-key blocking). Also zero jsdom tests in `Tests/check_screens.js` for `BoardView` (`#boardBtn`, open/close/Esc/refresh), which Chat will copy. |

---

## Open Questions for Ben

1. **Bot fill mix:** When humans are under 16 and bots fill empty seats to 16, how should bot work styles be picked (keep 8/5/3 overall, random 1/3 each, or fill around human types), and what bot names and looks should be used?
2. **Bird names for 5+ teams:** With 18+ players (5 or more teams), what extra default team names should be added beyond Kestrel, Wren, Finch, and Heron?
3. **Team switch UI and pending gifts:** Where in Open Floor should the team-switch button live (All Skate, Reception, top bar, or Board), and what should happen to pending Open Floor gifts if a player switches teams?
4. **Floor 60 NPCs after shuffle/switch:** Should the All Skate teammate sprites and the hallway NPC (`Rook · Team Wren`) update from live `Game` teams or stay fixed flavor?
5. **Team rename rules:** Who can rename a team, when (Lobby/Intermission only or Open Floor too), how many times, and what are the allowed characters, length, and duplicate-name rules?
6. **Team chat rules:** What are the exact rules for team chat (char limit, message cap or history limit, Stuck/idle posting, which steps allow it, and whether a player who switches teams sees the new team's prior messages)?
