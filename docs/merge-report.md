# Branch and Merge Report

This is a read-only analysis after `git fetch --all`. No branches, files, or commits were changed.

## Important note about remotes

Your repo has two remotes: `origin` (`myiamack/exit-protocol`) and `backup` (`bcoppage-IC/Exit_ProtocoL`).
Your local `main` (`b3bf137`) and `origin/main` (`6aaad58`) are old. Local `levels-4-6` (`a0b0908`) and `origin/levels-4-6` (`a0b0908`) are also old.
The active branches with PR #2 (Ready Check) and Level 4 live on `backup`:

- `backup/main` (`86fc297`): PR #2 (Ready Check) merged into main.
- `backup/levels-4-6` (`78dd25d`): refactor Steps 1 to 14 plus Level 4 Geek Week.
- `backup/screen-state-cleanup` (`a6ca477`): same on local and `origin`.
- `backup/level3-mirror` (`c22d73a`): same on local and `origin`.
- `backup/ready-check` (`d2104be`): only on `backup`.
- `backup/Level3` (`cdf3eff`, tag `hz-level3`): only on `backup`.

All comparisons below use the up-to-date `backup/*` branches.
(Side note: `origin/myia-level1-tasks` at `d4a4752` also exists on `origin`. It has 4 commits on top of `screen-state-cleanup` for Level 1 sound, starter looks, ID card, and Brandies rename.)

---

## 1. Branch map

### What is inside `backup/main` (`86fc297`)

`backup/main` starts at `9912e34` (PR #1, the OOAD refactor, same code as `862d9fa`).
PR #2 (`86fc297`) merged `backup/ready-check` into `backup/main`. That brought in **two** commits:

1. `aa9ebec`: a full copy of Hannah's old `Level3` prototype (`cdf3eff`, build `060-10`), with 63 files converted from LF to Windows CRLF line endings.
2. `d2104be`: the Ready Check feature (`rules/ReadyCheck.js` plus edits in 13 files).

`backup/main` does **not** have Level 2 Split Brief, the rebuilt OOAD Level 3 (`level3-mirror`), the screen-state refactor (Steps 1 to 14), or Level 4 Geek Week.

### What each branch has that `backup/main` does not

| Branch | Commit | Commits ahead of `backup/main` | What it has that `backup/main` does not |
|---|---|---|---|
| `main` (`backup/main`) | `86fc297` | 0 | Baseline for comparison. Has PR #1 (`9912e34`), old Level 3 copy (`aa9ebec`), and Ready Check (`d2104be`). Local `main` (`b3bf137`) and `origin/main` (`6aaad58`) are behind it. |
| `ready-check` (`backup/ready-check`) | `d2104be` | 0 | Nothing. Every commit on `ready-check` is already merged into `backup/main` via PR #2. |
| `Level3` (`backup/Level3`) | `cdf3eff` | 1 (same code as `aa9ebec`) | No unique code. Its single commit has the exact same file contents as `aa9ebec` on `backup/main`, just with LF line endings instead of CRLF. |
| `level3-mirror` (`backup/level3-mirror`) | `c22d73a` | 51 | Level 2 Split Brief (rules, data, screen, bots, tests), shared `judged-view.js`, rebuilt OOAD Level 3 (`MirrorTrial`, `MirrorLobby`, `SetupCrew`, `DanceCrew`, `mirrorData.js`, `mirror-view.js`, `mirror-dance-view.js`), dev jump (`Ctrl+Shift+1` to `7`), and updated docs and tests. |
| `screen-state-cleanup` (`backup/screen-state-cleanup`) | `a6ca477` | 78 | Everything in `level3-mirror`, plus Screen State Cleanup Steps 0 to 14 (rules own clocks, Level 3 seeds and deadlines, Dance Crew chart, `Game` pass-through reads, saved anomalies, `Tests/check_screen_rules.js`, and Step 14 code analysis). |
| `levels-4-6` (`backup/levels-4-6`) | `78dd25d` | 85 | Everything in `screen-state-cleanup`, plus Step 14 prep (`Tests/check_rules_guard.js`, privacy cleanup in `judgedView`) and Level 4 Geek Week (`rules/level4Data.js`, `rules/Level4Parts.js`, `geekweek-view.js`, 15 SQL keyword puzzles, Skip, 180 s timer, bots, and `Tests/check_geek_week.js`). Local/origin `levels-4-6` (`a0b0908`) is stuck back before Step 1. |

### Which branches contain which

A branch "contains" another branch when all of that other branch's commits are already in its history.

- `backup/levels-4-6` contains: `backup/screen-state-cleanup`, `backup/level3-mirror`, local/origin `levels-4-6`, local `main`.
- `backup/screen-state-cleanup` contains: `backup/level3-mirror`, local/origin `levels-4-6`, local `main`.
- `backup/level3-mirror` contains: local `main`.
- `backup/main` contains: `backup/ready-check`, local `main`.
- `backup/ready-check` contains: local `main`.
- `backup/Level3` contains: local `main` (and its code was copied into `backup/main` as `aa9ebec`, though under a different commit hash).

The two active lines split at the common ancestor ("merge base": the last commit both lines share) **`862d9fa`**:

- **Line A (`backup/main`):** `862d9fa` -> `9912e34` -> `aa9ebec` (old Level 3 + CRLF flip) -> `d2104be` (Ready Check) -> `86fc297`.
- **Line B (`backup/levels-4-6`):** `862d9fa` -> Level 2 -> `level3-mirror` (`c22d73a`) -> `screen-state-cleanup` (`a6ca477`) -> `levels-4-6` (`78dd25d`).

---

## 2. Test merge of `main` into `levels-4-6`

### How the test merge was run

Your repo is currently checked out on `screen-state-cleanup` (with one untracked doc file), and local `main` and `levels-4-6` are out of date. To keep the repo completely untouched as requested, we ran Git's exact 3-way merge engine in memory:

`git merge-tree --write-tree --name-only --messages backup/levels-4-6 backup/main`

This uses the same merge algorithm (`merge-ort`) as checking out `backup/levels-4-6`, running `git merge --no-commit --no-ff backup/main`, and running `git merge --abort`. No branch, index, or working file was changed.

### Result: 31 conflicted files

A direct merge of `backup/main` into `backup/levels-4-6` produces **31 conflicted files** (plus 1 new non-conflicted file, `rules/ReadyCheck.js`):

1. `.gitignore`
2. `CLAUDE.md`
3. `README.md`
4. `Tests/baseline/check_save.txt`
5. `Tests/baseline/check_steps.txt`
6. `Tests/baseline/check_teams.txt`
7. `Tests/check_save.js`
8. `Tests/check_screens.js`
9. `Tests/check_steps.js`
10. `attendance-view.js`
11. `docs/Game_Index.md`
12. `docs/class-diagram.md`
13. `game.js`
14. `index.html`
15. `package.json`
16. `pages/vote-test.html`
17. `pages/vote-test.js`
18. `pixel-art.js`
19. `rules/Attributes.js`
20. `rules/Economy.js`
21. `rules/Game.js`
22. `rules/Player.js`
23. `rules/Round.js`
24. `rules/Team.js`
25. `rules/Trial.js`
26. `rules/bots.js`
27. `rules/index.js`
28. `rules/rules.bundle.js`
29. `styles.css`
30. `tools/baseline.js`
31. `world-map.js`

### Why so many files conflicted

Only **13** of the 31 conflicted files actually contain Ready Check changes (`d2104be`).
The other **18** conflicts come from commit `aa9ebec`:
- **14 files** have zero code changes on `backup/main`. Commit `aa9ebec` simply flipped their line endings from Unix LF to Windows CRLF ("line endings": the invisible newline characters at the end of every line).
- **4 files** conflict only because `aa9ebec` brought in Hannah's old `Level3` prototype (`cdf3eff`), which clashes with the rebuilt Level 2, Level 3, and Level 4 on `backup/levels-4-6`.

Warning: a direct merge would also silently overwrite about 37 other untouched files with CRLF line endings from `aa9ebec`.

A second in-memory check simulating a cherry-pick ("cherry-pick": applying just one commit's changes onto another branch) of Ready Check (`d2104be`) alone onto `backup/levels-4-6` drops the conflicts from **31 files down to 13 files** (the 13 files in groups A and B below).

---

## 3. Conflicted files breakdown (all 31)

### Group A: Both Old Level 3 (`aa9ebec`) and Ready Check (`d2104be`) changed these 6 files

1. **`rules/Game.js`**
   - **`main` changed:** `aa9ebec` added the old single-timer `mirror` trial (`setMirrorScore`, `closeMirror`, 75 s timer) and CRLF line endings. `d2104be` added `_ready = new ReadyCheck()`, `_readyKey()`, `_readyAdvance()`, `_syncReady()`, `_readyActive()`, `_recheckReady()`, `markReady(p)`, `readyView(p)`, `lastTrialPay`, `_syncReady()` calls after state transitions, `_recheckReady()` in `tick()` and `checkAttendance()`, and `ready` in `toJSON`/`fromJSON`.
   - **`levels-4-6` changed:** Added Level 2 (`SplitBriefTrial`), rebuilt Level 3 (`MirrorTrial` with 3 timers, seeds, and setup/dance deadlines), Level 4 (`GeekWeekTrial`), Steps 1 to 12 player-scoped views (`playerState`, `roundSummary`, `timerView`, `judgedView`, `geekWeekView`, etc.), `pollAttendance()`, `jumpToLevel()`, and saved anomalies.
   - **How to combine:** Keep `levels-4-6` as the base. Drop all `aa9ebec` old Level 3 code and `lastTrialPay`. Port only the Ready Check methods from `d2104be`, add `this._syncReady()` to `closeSplitBrief()` and `closeGeekWeek()`, ensure `start()` runs on Level 1 intermission, and wire `_recheckReady()` into the new `tick()` and `checkAttendance()`.

2. **`game.js`**
   - **`main` changed:** `aa9ebec` put an inline Level 3 mini-game (`S.mirror`, `mirrorView`, `BUILT_LEVELS`, `canStartNext`, `devJump`) inside `game.js` and flipped to CRLF. `d2104be` added the Ready Check popup (`readyFor`, `readyPop`, `readyUp`, `drawReadyPop`, `readyNav`), called `drawReadyPop()` in `setInterval`, and routed `goForward()` cases 4, 5, 7, 9 and `#runTrial` through `readyUp()`.
   - **`levels-4-6` changed:** Split trials into view files (`splitbrief-view.js`, `mirror-view.js`, `mirror-dance-view.js`, `geekweek-view.js`, `judged-view.js`), removed `S.pay`/`S.prog`/`S.acc`/`S.gw`/`S.found`, renamed `resetRoundScreen` to `resetRoundUI`, replaced `BUILT_LEVELS` with `END_SCREENS` and `#nextLevel`, renamed `#runTrial` to `#runAuto`, locked `Back` on live steps, and moved `G.start()` into `startLevel()`.
   - **How to combine:** Keep `levels-4-6` as the base. Drop all `aa9ebec` inline Level 3 code. Port the Ready Check popup (`readyPop`, `readyUp`, `drawReadyPop`, `readyNav`) and fix its links to use `resetRoundUI()`, `G.roundSummary(ME)`, `#nextLevel`, `#runAuto`, Level 7 `isFinal ? 9 : 6`, and popup cleanup in `endSession()` and `devJump()`.

3. **`styles.css`**
   - **`main` changed:** `aa9ebec` appended old Level 3 CSS and flipped to CRLF. `d2104be` added 4 lines of `.ready-box` popup styles.
   - **`levels-4-6` changed:** Added CSS for Split Brief (`.sb-*`), rebuilt Mirror (`mirror-view.js`, `mirror-dance-view.js`), and Geek Week (`geekweek-view.js`).
   - **How to combine:** Keep `levels-4-6` completely, and add only the 4 `.ready-box` CSS lines from `d2104be`.

4. **`Tests/check_screens.js`**
   - **`main` changed:** `aa9ebec` added old `level2()`, `level3()`, and `danceCrew()` tests and flipped to CRLF. `d2104be` added a `ready()` helper (`#readyGo.click()`) and clicked Ready after untimed `next()` / `#runTrial` clicks.
   - **`levels-4-6` changed:** Grew by ~5,400 lines to test Levels 1 to 7, Split Brief, rebuilt Mirror, Geek Week, fake-clock `finishTimedStep()`, Steps 1 to 14, and all screen views.
   - **How to combine:** Keep `levels-4-6` completely. Add the `ready()` helper, add Ready Check popup checks, and update every untimed step click (`Start Level`, `Open the floor`, `All-hands`, `#nextLevel`) to click `#readyGo`.

5. **`Tests/baseline/check_save.txt`**
   - **`main` changed:** `aa9ebec` added the old `"mirror"` timer. `d2104be` changed save counts (`5492 -> 5491`) and added Section 4 (Ready Check save tests).
   - **`levels-4-6` changed:** Updated for all 13 timers (Split Brief, 3 Mirror timers, Geek Week) and Mirror reload tests.
   - **How to combine:** Do not hand-merge. After combining the rules and tests, run `npm test`, inspect the diff, and regenerate with `npm run baseline` once approved.

6. **`rules/rules.bundle.js`**
   - **`main` changed:** Rebuilt bundle with old Level 3 and Ready Check.
   - **`levels-4-6` changed:** Rebuilt bundle with 25 modules (Levels 1 to 4 and Steps 1 to 14).
   - **How to combine:** Never edit by hand. Regenerate with `npm run build` after combining `rules/*.js`.

---

### Group B: Ready Check (`d2104be`) and CRLF flip changed these 7 files

7. **`CLAUDE.md`**
   - **`main` changed:** Flipped to CRLF and added one paragraph: `**Ready Check (decided):** ...` under round step order.
   - **`levels-4-6` changed:** Heavily reorganized and slimmed `CLAUDE.md`, added Screen State Rule, Hannah's track, Levels 2 to 4 rules, and updated test commands.
   - **How to combine:** Keep `levels-4-6`'s `CLAUDE.md` and copy in the single `**Ready Check (decided):**` paragraph from `d2104be` (also note that Open Question Q11 in `docs/screen-state-plan.md` is now answered).

8. **`docs/class-diagram.md`**
   - **`main` changed:** Flipped to CRLF and added `ReadyCheck` class, `Game._ready`, `markReady()`, `readyView()`, and `Bots.hooks.onReadyCheck`.
   - **`levels-4-6` changed:** Added `SplitBriefTrial`, `MirrorTrial`, `MirrorLobby`, `SetupCrew`, `DanceCrew`, `GeekWeekTrial`, `Level4Data`, and all Step 1 to 14 `Game` pass-throughs.
   - **How to combine:** Keep `levels-4-6`'s diagram and add `ReadyCheck`, `Game._ready`, `markReady()`, `readyView()`, and `onReadyCheck` (updating the commit hash note).

9. **`rules/bots.js`**
   - **`main` changed:** Flipped to CRLF and added `onReadyCheck(game)` (4 lines) inside `Bots.hooks`.
   - **`levels-4-6` changed:** Added Split Brief, Mirror, and Geek Week bot hooks (`onTick`, `onGift`, `onVoteStart`, `onFastForward`) and `Bots.devBuild`.
   - **How to combine:** Keep `levels-4-6`'s `rules/bots.js` and add the 4-line `onReadyCheck(game)` hook inside `Bots.hooks`.

10. **`rules/index.js`**
    - **`main` changed:** Flipped to CRLF and added `export { ReadyCheck } from "./ReadyCheck.js";`.
    - **`levels-4-6` changed:** Added exports for `Scenarios`, `MirrorData`, `MirrorParts`, `Level4Data`, and `GeekWeekTrial`.
    - **How to combine:** Keep `levels-4-6`'s `rules/index.js` and add the single line `export { ReadyCheck } from "./ReadyCheck.js";` right before `export { Game }`.

11. **`Tests/check_steps.js`**
    - **`main` changed:** Flipped to CRLF and appended 84 lines of Ready Check tests at the bottom.
    - **`levels-4-6` changed:** Added Step 5 and Step 7 assertions (including `submitSop`, `skipAccusation`, `castVote`, and updated step checks).
    - **How to combine:** Keep `levels-4-6`'s tests and append the Ready Check test block at the bottom, updating the `g6` test so it does not expect Level 2 to be `AutoTrial` (use `setTrialForTest` for `AutoTrial`, and also test `trialPay` on real trials).

12. **`Tests/check_save.js`**
    - **`main` changed:** Flipped to CRLF and appended a `-- 4. Ready Check survives a save mid-check` test block (25 lines).
    - **`levels-4-6` changed:** Added all Level 2, Level 3, and Level 4 timer checks, anomaly save checks, and its own `-- 4.` section (fixed-seed full game with Mirror reload).
    - **How to combine:** Keep `levels-4-6`'s `Tests/check_save.js` and append the Ready Check save block as `-- 5. Ready Check survives a save mid-check`.

13. **`Tests/baseline/check_steps.txt`**
    - **`main` changed:** Added 26 Ready Check `PASS` lines (`303 -> 329`).
    - **`levels-4-6` changed:** Updated for Step 5, Step 7, and Level 4 (`check_steps` baseline).
    - **How to combine:** Do not hand-merge. Regenerate with `npm run baseline` after the merged tests pass and diffs are checked.

---

### Group C: Old Level 3 (`aa9ebec`) only, zero Ready Check changes (4 files)

14. **`rules/Round.js`**
    - **`main` changed:** `aa9ebec` set Level 3 to `"mirror"`, added `"mirrorResults"` to save fields, and flipped to CRLF.
    - **`levels-4-6` changed:** Set Level 2 (`"splitBrief"`), Level 3 (`"mirror"`), and Level 4 (`"geekWeek"`), plus `trialPayments`, `sopTimedOut`, and `accusations[].safe`.
    - **How to combine:** Keep `levels-4-6` completely.

15. **`rules/Trial.js`**
    - **`main` changed:** `aa9ebec` added the old thin `MirrorTrial` class and flipped to CRLF.
    - **`levels-4-6` changed:** Added `SplitBriefTrial`, full OOAD `MirrorTrial`, `Trial.register()` registry (for `GeekWeekTrial`), `SopTrial.pileOrder` / `canSubmit`, and `JudgedTrial` updates.
    - **How to combine:** Keep `levels-4-6` completely.

16. **`README.md`**
    - **`main` changed:** `aa9ebec` added old Level 3 and dev jump notes and flipped to CRLF.
    - **`levels-4-6` changed:** Updated for Level 2, rebuilt Level 3, Level 4, and new test commands.
    - **How to combine:** Keep `levels-4-6` completely (optionally add one sentence mentioning Ready Check later).

17. **`Tests/baseline/check_teams.txt`**
    - **`main` changed:** `aa9ebec` changed only the run-time line (`1.3 s -> 1.8 s`).
    - **`levels-4-6` changed:** Updated team balance output for Levels 2, 3, and 4.
    - **How to combine:** Keep `levels-4-6` completely.

---

### Group D: Line-ending flips only (CRLF vs LF), zero code changes on `main` (14 files)

In all 14 files below, `backup/main` made **no real edits** at all. Commit `aa9ebec` only changed LF newlines to CRLF, while `backup/levels-4-6` made real edits for Levels 2 to 4 and refactor Steps 1 to 14.

**How to combine all 14 files:** Keep `levels-4-6` completely (with LF line endings).

18. **`.gitignore`** (`levels-4-6` ignored `.docx`, `.zip`, archive patterns)
19. **`attendance-view.js`** (`levels-4-6` Step 1: removed `Date.now()` clock calls, uses `G.pollAttendance()`)
20. **`docs/Game_Index.md`** (`levels-4-6` synced docs for Levels 2 and 3)
21. **`index.html`** (`levels-4-6` added `<script>` tags for `splitbrief-view.js`, `judged-view.js`, `mirror-view.js`, `mirror-dance-view.js`, `geekweek-view.js`)
22. **`package.json`** (`levels-4-6` added `test:balance` script)
23. **`pages/vote-test.html`** (`levels-4-6` loaded `judged-view.js`)
24. **`pages/vote-test.js`** (`levels-4-6` Steps 1 and 7: uses `G.jumpToLevel(5)`, `G.pollAttendance()`, `G.judgedView()`, `G.castVote()`)
25. **`pixel-art.js`** (`levels-4-6` minor sprite/view updates)
26. **`rules/Attributes.js`** (`levels-4-6` Step 8: draft-aware `abilityLines(draft)`)
27. **`rules/Economy.js`** (`levels-4-6` Step 8: records `round.trialPayments`)
28. **`rules/Player.js`** (`levels-4-6` Steps 8 and 9: `abilityLines(draft)` and saved `#anomalies`)
29. **`rules/Team.js`** (`levels-4-6` Level 3 Step 6e: saved `trialResults`)
30. **`tools/baseline.js`** (`levels-4-6` registered Level 2, Level 3, Level 4, `check_screen_rules`, and `check_rules_guard`; split `test:balance`)
31. **`world-map.js`** (`levels-4-6` Steps 8, 9, 12: uses `Game` reads, `// cosmetic-ok`, removed `S.found` and dead `ghostHop` interval)

---

## 4. Does Ready Check depend on code that the refactor moved or renamed?

**Yes.** Ready Check was built on top of the old `9912e34` + `aa9ebec` codebase. It breaks or misses wiring in **12 places** against `backup/levels-4-6`:

1. **`S.prog` was deleted (Step 8).**
   - In `game.js`, `readyNav("intermission")` runs `S.prog.level = Math.max(S.prog.level, G.level)`.
   - `S.prog` no longer exists. This throws a crash (`TypeError`) on Start Level.
   - Fix: remove that line (`Game.playerState(ME)` tracks progress now).

2. **`S.pay` was deleted and `G.lastTrialPay` is obsolete (Step 8).**
   - Ready Check stores `this.lastTrialPay = out` on `Game` (unsaved) and reads/writes `S.pay` in `game.js` (`readyNav("trialPay")`, `goForward()` case 7, and `V[8]`).
   - Step 8 replaced this with saved `round.trialPayments` read through `G.roundSummary(ME).trialPayment`.
   - Fix: delete `this.lastTrialPay` and all `S.pay` lines; `V[8]` already reads `sm.trialPayment`.

3. **`resetRoundScreen()` was renamed to `resetRoundUI()` (Level 2 / Step 8).**
   - `readyNav("intermission")` calls `resetRoundScreen()` when leaving step 9.
   - Calling it throws a `ReferenceError`.
   - Fix: call `resetRoundUI()`.

4. **`canStartNext()` and `BUILT_LEVELS` were removed (Levels 2 to 4).**
   - `goForward()` case 9 checks `if (canStartNext()) readyUp("intermission")`.
   - Neither `canStartNext` nor `BUILT_LEVELS` exists on `levels-4-6`.
   - Fix: match `levels-4-6`'s guard (`if (G && G.over) return; if (!R().isFinal && roundDone()) readyUp("intermission");`).

5. **Milestone `#nextLevel` button is not wired to Ready Check.**
   - Levels 2, 3, and 4 end on milestone screens (`Sprint 1 Complete`, `Presentation Day Complete`, `Geek Week Complete`) with a `#nextLevel` button wired straight to `startNextLevel` in `bind()`.
   - Ready Check only wired `goForward()` case 9, so clicking `#nextLevel` would bypass Ready Check.
   - Fix: wire `#nextLevel` to `readyUp("intermission")` instead of `startNextLevel`.

6. **`#runTrial` button was renamed to `#runAuto` (and no level uses `AutoTrial`).**
   - Ready Check's `bind()` attaches to `#runTrial`, but `TRIAL_SCREENS.auto` in `levels-4-6` uses `#runAuto`.
   - Also, on `levels-4-6`, Levels 1 to 6 all have real trials (`sop`, `splitBrief`, `mirror`, `geekWeek`, `judged`, `judged`), so no level in `Round.LEVELS` uses `AutoTrial` anymore.
   - Fix: wire `#runAuto` (in case a test uses `AutoTrial`), and keep `trialRun` for `AutoTrial` only.

7. **Level 7 Briefing navigation goes to the wrong step.**
   - `readyNav("briefing")` hardcodes `go(6)` (Open Floor).
   - On `levels-4-6`, Level 7 has no Open Floor and goes straight from Briefing to Graduation (`go(R().isFinal ? 9 : 6)`).
   - Fix: change `readyNav("briefing")` to `go(R().isFinal ? 9 : 6)`.

8. **Level 1 game clock is not started inside `_readyAdvance("intermission")` (Step 2).**
   - Step 2 stopped the elevator cutscene from starting the game clock, so `startLevel()` now calls `if (!G.running) G.start()` after `G.startNextRound()`.
   - Ready Check's `_readyAdvance("intermission")` calls `this.startNextRound()` without starting the timer clock.
   - Fix: inside `_readyAdvance("intermission")`, call `if (!this.running) this.start()` after `this.startNextRound()`.

9. **New trial close methods (`closeSplitBrief` and `closeGeekWeek`) do not call `_syncReady()`.**
   - Ready Check added `this._syncReady()` to `closeSop()`, `closeMirror()`, and `runTrial()`.
   - `Game.closeSplitBrief()` (Level 2) and `Game.closeGeekWeek()` (Level 4) call `trial.runTrial()` directly instead of `Game.runTrial()`.
   - Without `this._syncReady()` in both methods, the `trialPay` Ready Check will never open after Level 2 or Level 4.
   - Fix: add `this._syncReady()` to `closeSplitBrief()` and `closeGeekWeek()` in `rules/Game.js`.

10. **`Game.tick()` and `Game.checkAttendance()` grew in Steps 1 to 7.**
    - `checkAttendance(now = this.now())` now defaults to `this.now()` and is called via `pollAttendance()`.
    - `Game.tick()` now runs Split Brief twist, Mirror showtime deadlines, `hooks.onTick`, `_maybeCloseVote()`, and `_timer.tick(now)`.
    - Fix: place `this._recheckReady()` at the end of `Game.tick()` and `Game.checkAttendance()`.

11. **`Tests/check_steps.js` assumes Level 2 is `AutoTrial`.**
    - Ready Check's test asserts `g6.round.trial instanceof EP.Trial.AutoTrial` on Level 2.
    - On `levels-4-6`, Level 2 is `SplitBriefTrial` and Level 4 is `GeekWeekTrial`, so that test fails.
    - Fix: use `g.setTrialForTest(new EP.Trial.AutoTrial(g.rng))` to test `trialRun`, and also test `trialPay` after `closeSplitBrief()`, `closeMirror()`, and `closeGeekWeek()`.

12. **`Tests/check_save.js` section collision and `Tests/check_screens.js` click flow.**
    - `Tests/check_save.js` on `levels-4-6` already has a Part 4 (Mirror full game + reload). Ready Check also added a Part 4. Move Ready Check to Part 5.
    - `Tests/check_screens.js` on `levels-4-6` has 234 checks with fake clocks and no old `level2()`/`level3()`/`danceCrew()` functions. Every untimed step click in `check_screens.js` must also click `#readyGo`.

### Guard test check (good news)

- `rules/ReadyCheck.js` has single-line exports and no banned calls. It passes `Tests/check_rules_guard.js` as-is.
- Adding `drawReadyPop()` to `game.js`'s top-level `setInterval` passes `Tests/check_screen_rules.js` (once `S.pay` and `S.prog` are removed).
- One small extra fix to include when porting: clear `readyFor = null` and hide `#readyPop` inside `endSession()` and `devJump()` so the popup can never stay stuck open after Sign Out, Replay, or Dev Jump.

---

## 5. Does branch `Level3` have anything that `main` does not already have in another form?

**No.**

- Comparing `backup/Level3` (`cdf3eff`) to `aa9ebec` (on `backup/main`) while ignoring line endings shows **zero differences**. Every single file and line of code in `backup/Level3` is already inside `backup/main` via commit `aa9ebec`.
- Comparing `backup/Level3` (`cdf3eff`) to `backup/main` (`86fc297`) while ignoring line endings shows only the 14 Ready Check files from `d2104be`.
- Also, `level3-mirror`, `screen-state-cleanup`, and `levels-4-6` already have the clean, rebuilt version of Hannah's Level 3 design (`MirrorTrial`, `MirrorLobby`, `SetupCrew`, `DanceCrew`, `mirrorData.js`, `mirror-view.js`, `mirror-dance-view.js`) that follows `CLAUDE.md` and the Screen State Rule.

Branch `Level3` (`cdf3eff`) has nothing unique left to merge. Keep tag `hz-level3` as a read-only archive and never merge `Level3`.

---

## 6. Recommended merge order and risk level

### Risk level

- **Direct `git merge main` into `levels-4-6`: HIGH risk.**
  - Triggers 31 conflicted files (14 pure CRLF noise, 4 old Level 3 clashes, 13 Ready Check clashes).
  - Pulls in `aa9ebec` (Hannah's old `Level3` prototype, which `CLAUDE.md` says never to merge) and flips ~37 untouched files to CRLF.
  - Breaks 12 Ready Check dependencies in `game.js`, `rules/Game.js`, and tests.
- **Recommended clean port plan below: MEDIUM risk.**
  - Avoids `aa9ebec` and all CRLF noise.
  - Ready Check is small and clean in rules (`ReadyCheck.js` is 25 lines; `bots.js` is 4 lines; `Game.js` is ~85 lines).
  - Risk is Medium (not Low) because wiring Ready Check touches `game.js` navigation across Levels 1 to 7 and requires updating `Tests/check_screens.js` (234 checks) and baselines.

### Recommended merge order

1. **Sync local and `origin` branches first (no code changes).**
   - Update local `main` and `levels-4-6` (and `origin/main` / `origin/levels-4-6` when the team is ready) so everyone looks at the same commits as `backup/*`.

2. **Do not merge `level3-mirror` or `screen-state-cleanup` separately.**
   - `backup/levels-4-6` (`78dd25d`) **already contains** 100% of `level3-mirror` (`c22d73a`) and 100% of `screen-state-cleanup` (`a6ca477`).
   - Merging `screen-state-cleanup` into `levels-4-6` does nothing (0 commits needed).

3. **Port Ready Check (`d2104be`) cleanly onto a branch from `backup/levels-4-6` (for example `ready-check-port`).**
   - Copy `rules/ReadyCheck.js` with LF line endings.
   - Apply only the Ready Check edits from `d2104be` to `rules/Game.js`, `rules/bots.js`, `rules/index.js`, `game.js`, `styles.css`, `CLAUDE.md`, and `docs/class-diagram.md`.
   - Apply all 12 fixes from Section 4 (including `closeSplitBrief`/`closeGeekWeek`, Level 7 `isFinal ? 9 : 6`, `G.start()`, `#nextLevel`, `#runAuto`, `resetRoundUI`, no `S.pay`/`S.prog`/`lastTrialPay`, and popup cleanup in `endSession`/`devJump`).
   - Update `Tests/check_steps.js`, `Tests/check_save.js` (as Part 5), and `Tests/check_screens.js`.
   - Run in order: `npm run build`, `npm test`, `npm run test:screens`, `npm run test:balance`. Explain and save any expected baseline diffs (`check_steps.txt`, `check_save.txt`).

4. **Bring `main` into history cleanly without taking `aa9ebec` code or CRLF flips.**
   - Once the ported branch passes all tests, merge `backup/main` into it using `-s ours` ("ours": records `backup/main` as merged in Git history while keeping 100% of the clean, tested LF files from your branch), then open a PR to merge into `main`.
   - This drops `aa9ebec`'s old Level 3 prototype and CRLF flips cleanly while keeping Ready Check's real functionality and full Git history.

5. **Merge `origin/myia-level1-tasks` separately after `main` is updated.**
   - Rebase or merge `origin/myia-level1-tasks` (4 Level 1 UI/sound commits) onto the new `main` as its own PR so Level 1 changes stay isolated and easy to test.

6. **Archive old branches after `main` is updated.**
   - `level3-mirror`, `screen-state-cleanup`, `ready-check`, and `Level3` can be retired once `main` has everything. Tag `hz-level3` already keeps `cdf3eff` safe as read-only history.
