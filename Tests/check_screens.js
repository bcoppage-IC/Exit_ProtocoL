/* Screen check: plays Level 1 in a fake browser (jsdom), presses Replay Level 1, plays again,
   and confirms the gift window still closes on time with no console errors.
   The second run waits in the trial so the gift window overlaps the moment the
   first run's Stats Update timer (30 s) would have fired. Takes about 75 seconds.
   Needs "npm install" once first (installs jsdom).
   Run from the repo folder:  node Tests/check_screens.js */
const path = require("path");
const fs = require("fs");
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = require("jsdom")); }
catch (e) { console.log('jsdom is missing. Run "npm install" once in the repo folder, then try again.'); process.exit(1); }

const repo = path.join(__dirname, "..");
const errors = [];
const FS = { el: null, block: false };   // fake full screen state
const isFontError = msg => /fonts\.(googleapis|gstatic)\.com/.test(msg);
const vc = new VirtualConsole();
vc.on("jsdomError", e => { const msg = String(e.message || e).split("\n")[0]; if (!isFontError(msg)) errors.push(msg); });
vc.on("error", e => errors.push("console.error " + e));

const dom = new JSDOM(fs.readFileSync(path.join(repo, "index.html"), "utf8"), {
  url: "file:///" + repo.replace(/\\/g, "/") + "/index.html",
  runScripts: "dangerously", resources: "usable", pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) {
    // jsdom has no canvas, matchMedia or scrollTo. Stub them so the screens load.
    w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => ({}) });
    w.confirm = () => true;
    w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    w.HTMLElement.prototype.scrollTo = () => {};
    // jsdom has no Fullscreen API. Fake it: FS.block makes the browser refuse (promise rejects).
    Object.defineProperty(w.Document.prototype, "fullscreenElement", { configurable: true, get: () => FS.el });
    const fsChange = () => w.document.dispatchEvent(new w.Event("fullscreenchange"));
    w.Element.prototype.requestFullscreen = function () { if (FS.block) return Promise.reject(new w.TypeError("Permissions check failed")); FS.el = this; fsChange(); return Promise.resolve(); };
    w.Document.prototype.exitFullscreen = function () { FS.el = null; fsChange(); return Promise.resolve(); };
    if (!w.HTMLFormElement.prototype.requestSubmit) w.HTMLFormElement.prototype.requestSubmit = function () { this.dispatchEvent(new w.Event("submit", { cancelable: true })); };
  },
});
const w = dom.window, d = w.document;
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const next = () => $("#navNext").click();
/* Untimed one-click steps open the Ready Check popup: navNext/#nextLevel/#runAuto opens it, #readyGo clicks Ready.
   Bots ready at once, so one click finishes the step in the solo test game. */
const ready = () => { const b = $("#readyGo"); if (b && !b.disabled) b.click(); };
/* Level 1 Fallout Shelter: place one bag through the screen (tap a tray bag, Rotate, tap a cell).
   The spot comes from your own view (blocked and covered cells), like a player looking at the floor.
   row/col is the bag's top-left (what shelterPlace gets); tapRow/tapCol is the cell to tap, where the
   bag's handle (leftmost filled cell in its top row, in this turn) lands. */
const shelterHandleOf = cells => { const top = Math.min(...cells.map(x => x[0])); return [top, Math.min(...cells.filter(x => x[0] === top).map(x => x[1]))]; };
const shelterSpot = () => w.eval(`(() => {
  const v = G.shelterView(ME);
  if (!v || !v.tray || v.done || !v.canAct) return null;
  const used = new Set(v.blocked.map(([r, c]) => r + "," + c));
  v.placed.forEach(p => p.cells.forEach(([r, c]) => used.add(r + "," + c)));
  const onFloor = new Set(v.placed.map(p => p.bag));
  for (let i = 0; i < v.tray.length; i++) {
    const b = v.tray[i];
    if (onFloor.has(b.id)) continue;
    for (let turn = 0; turn < 4; turn++) {
      const cells = EP.FalloutShelterTrial.turnCells(b.cells, turn);
      const top = Math.min(...cells.map(x => x[0]));
      const hc = Math.min(...cells.filter(x => x[0] === top).map(x => x[1]));
      for (let row = 0; row < v.rows; row++) for (let col = 0; col < v.cols; col++) {
        if (cells.every(([r, c]) => r + row < v.rows && c + col < v.cols && !used.has((r + row) + "," + (c + col)))) return { i, bag: b.id, turn, row, col, tapRow: row + top, tapCol: col + hc };
      }
    }
  }
  return null;
})()`);
async function shelterPlaceOneByUI() {
  const s = shelterSpot();
  if (!s) return null;
  const bagBtn = $(`[data-sh-bag="${s.i}"]`); if (!bagBtn) return null;
  bagBtn.click(); await sleep(5);
  for (let k = 0; k < s.turn; k++) { $("#shRotate").click(); await sleep(5); }
  const cell = $(`[data-sh-cell="${s.tapRow},${s.tapCol}"]`); if (!cell) return null;
  cell.click(); await sleep(10);
  return s;
}
const finishTimedStep = expectedName => {
  w.eval(`(() => {
    if (!G || !G.timer) return;
    if (${JSON.stringify(expectedName || "")} && G.timer.name !== ${JSON.stringify(expectedName || "")}) return;
    G._testClockOffset = G.timer.deadline - Date.now();
    G._timer.clock = () => Date.now() + G._testClockOffset;
    G.activity(ME);
    const closed = G.tick();
    if (closed.length) afterClose(closed);
  })()`);
};
const t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1) + "s";
const log = (...a) => console.log(at(), ...a);
let passed = 0;
const check = (name, ok, got) => {
  log((ok ? "PASS " : "FAIL ") + name + (got !== undefined ? "  -> " + got : ""));
  if (ok) passed += 1; else errors.push("check failed: " + name);
};

/* Full screen button (Part 10): label shows the next action, clicks toggle, Esc updates it, a block shows no error. */
async function fullscreen() {
  const b = $("#fsBtn"), isEnter = () => /^⛶ Full screen$/.test(b.textContent), isExit = () => /Exit full screen/.test(b.textContent);
  check("full screen button shows on the game screen, label says Full screen", !b.hidden && isEnter(), b.textContent);
  b.click(); await sleep(20);
  check("click enters full screen, label says Exit", !!FS.el && isExit(), b.textContent);
  FS.el = null; d.dispatchEvent(new w.Event("fullscreenchange")); await sleep(20);   // what the browser does on Esc
  check("Esc exits, label goes back to Full screen", isEnter(), b.textContent);
  b.click(); await sleep(20); b.click(); await sleep(20);
  check("second click exits full screen", !FS.el && isEnter(), b.textContent);
  FS.block = true; const before = errors.length; b.click(); await sleep(50); FS.block = false;
  check("blocked by the browser: nothing happens, no error", !FS.el && isEnter() && errors.length === before, b.textContent);
}

const ATTR_ORDER = ["Focus", "Collaboration", "Initiative", "Grit", "Composure"];
const LEAK_RE = /Cooperative|Independent|Contrarian|Secret path|Lifeline|Auditor|Exploit/i;
const toggleHost = () => w.dispatchEvent(new w.KeyboardEvent("keydown", { key: "H", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
const noOkFlags = () => $$(".flag").every(el => el.textContent.trim() !== "OK");
async function creation(type = "coop") {
  $('[data-type="' + type + '"]').click(); await sleep(30);
  if (type === "coop") {
    const cAttrs = $$(".buy .brow .nm").map(el => ATTR_ORDER.find(a => el.textContent.startsWith(a)));
    check("character creation lists attributes in standard order", JSON.stringify(cAttrs) === JSON.stringify(ATTR_ORDER), cAttrs.join(", "));
  }
  while (true) { const b = $$("[data-inc]").find(b => !b.disabled); if (!b) break; b.click(); await sleep(2); }
  next(); await sleep(50);
  for (let i = 0; i < 40 && !/Start Level 1/.test($("#navNext").textContent); i++) { next(); await sleep(200); }
}
async function level1(trialWait) {
  next(); await sleep(30);   // Start Level 1: ready check opens
  check("ready check popup shows, bots already ready", !!$("#readyPop") && !$("#readyPop").hidden && /Waiting for players: 15\/16/.test($("#readyCt").textContent), $("#readyCt") ? $("#readyCt").textContent : "no popup");
  ready(); await sleep(50);   // > briefing
  next(); ready(); await sleep(50);   // > open floor (ready check)
  finishTimedStep("openFloor"); await sleep(50);   // > trial
  if (trialWait) { log("waiting " + trialWait / 1000 + " s in the trial"); await sleep(trialWait); }
  await shelterPlaceOneByUI(); await shelterPlaceOneByUI();
  finishTimedStep("shelter"); await sleep(50);
  next(); ready(); await sleep(50);   // All-hands (ready check) > glitch report
  $("#skipAcc").click(); await sleep(50);
  finishTimedStep("glitchReport"); await sleep(50);
  log("gift window open, timer " + ($("#tmr") ? $("#tmr").textContent : "?"));
  const start = Date.now();
  for (let i = 0; i < 40 && w.eval("S.step === 8"); i++) await sleep(1000);
  const secs = (Date.now() - start) / 1000;
  check("gift window auto-advanced on time (about 30 s)", w.eval('S.step === 9 && G.step === "statsUpdate"') && secs < 35, secs.toFixed(0) + " s");
  for (let i = 0; i < 20; i++) { const b = $$("[data-pinc]").find(b => !b.disabled); if (!b) break; b.click(); await sleep(5); }
  next(); await sleep(50);   // lock in
  finishTimedStep("statsUpdate"); await sleep(50);
  check("points locked, Level 2 unlocked", /Start Level 2/.test($("#navNext").textContent) && !$("#navNext").disabled, $("#navNext").textContent);
}

/* Full 7-level run: checks per-level briefings, Level 2 hints, trialKind screens (shelter, splitBrief, auto, judged),
   continuing past Level 1 through Level 7 Graduation, and reaching the Final Results screen with zero errors. */
async function fullSevenLevelGame() {
  w.eval('endSession(); S = fresh(); S.email = "tester@icstars.org"; S.code = "CYCLE60"; S.name = "Runner7"; S.step = 3; S.maxStep = 3; render();');
  await sleep(50);
  await creation("coop");
  check("full game starts at Lobby ready for Level 1", /Start Level 1/.test($("#navNext").textContent));
  const hudAttrs = $$("#hud .attr .top span:first-child").map(el => el.textContent.trim());
  check("HUD lists attributes in standard order", JSON.stringify(hudAttrs) === JSON.stringify(ATTR_ORDER), hudAttrs.join(", "));
  let anyOkFlag = !noOkFlags();
  next(); ready(); await sleep(30); // -> Level 1 Briefing (ready check)

  const seenBriefings = [];
  let level1HintsOk = false;
  let level2HintsOk = false;

  for (let lv = 1; lv <= 7; lv++) {
    const levelState = w.eval(`({ level: G.level, step: S.step, header: BRIEFINGS[${lv}].header, title: BRIEFINGS[${lv}].title })`);
    const stageText = $("#stage").textContent;
    const hasBriefing = levelState.level === lv && levelState.step === 5 &&
      stageText.includes(levelState.header) && stageText.includes(levelState.title);
    check("Level " + lv + " shows its own briefing", hasBriefing, levelState.title);
    if (hasBriefing) seenBriefings.push(levelState.title);

    if (lv === 1) {
      level1HintsOk = w.eval('ghostHint("ATTEMPT_01") === LEVEL_HINTS[1].ghosts["ATTEMPT_01"] && teaHint() === LEVEL_HINTS[1].tea');
      check("Level 1 shows its own ghost and tea hints", level1HintsOk);
    } else if (lv === 2) {
      check(
        "Level 2 briefing shows exact header and title",
        stageText.includes("System Briefing · Level 2") && stageText.includes("Sprint 1: Back-Plan the Demo")
      );
      level2HintsOk = w.eval(
        'ghostHint("ATTEMPT_01") === "We locked our plan in early. Then the client changed everything." && ' +
        'ghostHint("NULL") === "Not every note is true. Check who wrote it." && ' +
        'ghostHint("USER_???") === "The news comes halfway through. Only one of you hears it first." && ' +
        'teaHint().startsWith("On my first sprint, we committed to a plan on day one.")'
      );
      check("Level 2 switches to Level 2 ghost and tea hints", level2HintsOk);
    } else if (lv === 3) {
      const expectedMemo = "Today you present to Medline. The call opens in 30 seconds. Every active member must connect before the doors close, or the room empties and your team scores zero. Once you're in, crews are drawn at random. Setup Crew runs the steps in order: cables, sound, mic, deck, Q&A. Dance Crew keeps the audience awake. Attention drains from the moment showtime starts. Finish fast and finish clean.";
      const lv3Meta = w.eval('({ name: ME.name, team: myTeam().name, focus: ME.attrs.focus })');
      const panels = $$("#stage .cols .panel");
      const hasFocusCard = panels.some(p => p.textContent.includes("This trial tests") && p.textContent.includes("Focus"));
      const hasCostCard = panels.some(p => p.textContent.includes("Cost for every player") && p.textContent.includes("3 points"));
      const hasMyFocusCard = panels.some(p => p.textContent.includes("Your Focus") && p.textContent.includes(String(lv3Meta.focus)));
      check(
        "Level 3 briefing shows exact approved header, title, memo, and Focus cards without leaks",
        stageText.includes("System Briefing · Level 3") &&
          stageText.includes("The Mirror: Presentation Day") &&
          stageText.includes("To: " + lv3Meta.name + ", " + lv3Meta.team) &&
          stageText.includes(expectedMemo) &&
          hasFocusCard && hasCostCard && hasMyFocusCard &&
          !LEAK_RE.test(stageText)
      );
      const hostHiddenAtBrief = $("#facBtn").hidden && $("#fac").hidden;
      toggleHost(); await sleep(10);
      const hostShownAtBrief = !$("#facBtn").hidden && $("#fac").hidden;
      $("#facBtn").click(); await sleep(10);
      const briefHostOk = hostHiddenAtBrief && hostShownAtBrief && !$("#fac").hidden &&
        $("#fac").textContent.includes("Level 3. Presentation Day. Read the memo. You present to the Medline client today.");
      toggleHost(); await sleep(10);
      const hostRehiddenAtBrief = $("#facBtn").hidden && $("#fac").hidden;
      check("Level 3 Briefing host script is hidden from non-host players and shows exact approved line to host", briefHostOk && hostRehiddenAtBrief);
    }

    next(); ready(); await sleep(30); // -> Open Floor (1-6) or Graduation (7) (ready check)

    if (lv === 3) {
      const expUser = "The doors closed with one of us still outside. They don't wait for stragglers. Neither does the client.";
      const expAttempt = "I grabbed the first deck I saw. Draft. Wrong version. The client only trusts what they signed.";
      const expNull = "Seventy to eighty-five. Louder is not better. When the crowd roars, pull the sound down.";
      const expTea = "My first client demo, the projector cable didn't fit. We had tested everything except the room. Now I check the setup first, I keep the signed version of the deck in one place, and I know the client's problem cold before anyone asks me a question. A presentation fails in the setup long before it fails on stage.";
      const hintsTableOk = w.eval(
        `ghostHint("USER_???") === ${JSON.stringify(expUser)} && ` +
        `ghostHint("ATTEMPT_01") === ${JSON.stringify(expAttempt)} && ` +
        `ghostHint("NULL") === ${JSON.stringify(expNull)} && ` +
        `teaHint() === ${JSON.stringify(expTea)}`
      );
      w.eval('S.room = "hightea"; S.panel = "room"; render();'); await sleep(10);
      const teaPanelText = ($(".wpanel") || {}).textContent || "";
      const teaPanelOk = teaPanelText.includes(expTea) && !LEAK_RE.test(teaPanelText);
      const ghostTexts = [];
      for (let gi = 0; gi < 3; gi++) {
        w.eval(`S.panel = "ghost"; S.nearGhost = ${gi}; render();`); await sleep(10);
        ghostTexts.push(($(".wpanel") || {}).textContent || "");
      }
      w.eval('S.panel = false; S.room = "studio"; render();'); await sleep(10);
      const joinedGhosts = ghostTexts.join("\n");
      const ghostPanelsOk = joinedGhosts.includes(expUser) && joinedGhosts.includes(expAttempt) &&
        joinedGhosts.includes(expNull) && !LEAK_RE.test(joinedGhosts);
      check("Level 3 hint table has exact approved ghost hints and tea guest story", hintsTableOk && teaPanelOk && ghostPanelsOk);
    }

    if (lv === 7) {
      check("Level 7 reaches Graduation screen", w.eval('S.step === 9 && G.step === "graduation"') && $("#stage").textContent.includes("Graduation check"));
      for (let i = 0; i < 20; i++) { const b = $$("[data-pinc]").find(b => !b.disabled); if (!b) break; b.click(); await sleep(2); }
      next(); await sleep(30); // Lock in final points -> the Gauntlet starts on the same step
      check("Locking the final points starts the Graduation Gauntlet on the map", w.eval('G.step === "graduation" && G.timer.name === "gauntlet" && G.gauntletView(ME).started') && !!$("#world") && !!$("#gtClue") && $("#stage").textContent.includes("Graduation Gauntlet"));
      finishTimedStep("gauntlet"); await sleep(30); // the 10:00 runs out: your (lose) cutscene first
      check("Level 7 timeout: your ending cutscene (lose, or win with a completed secret path) plays before the end screen", !!$(".xcs") && $(".xcs").dataset.outcome === w.eval("G.exitOutcome(ME)") && !!$("#gtEndHold") && !/Game over/.test($("#stage").textContent), w.eval("G.exitOutcome(ME)"));
      $("#xcsSkip").click(); await sleep(30);                    // Skip -> Final Results
      const fin = w.eval('({ over: G.over, ending: ME.ending(), players: G.players.length, teams: G.teams.map(t => t.name) })');
      const finalText = $("#stage").textContent;
      check(
        "Final results screen renders endings and team standings",
        fin.over === true && fin.players === 16 &&
          finalText.includes(fin.ending) &&
          fin.teams.every(name => finalText.includes(name)) &&
          !!$("#replay") && !!$("#restart") && $("#navNext").disabled,
        fin.ending
      );
      break;
    }

    if (lv === 3) {
      w.eval('window._mirSimNow = G.timer.deadline; G._timer.clock = () => window._mirSimNow; G.activity(ME); afterClose(G.tick());');
      await sleep(30);
    } else {
      finishTimedStep("openFloor"); await sleep(30); // Open Floor -> Trial
    }
    const kind = w.eval("R().trialKind");
    if (kind === "shelter") {
      await shelterPlaceOneByUI();
      finishTimedStep("shelter"); await sleep(30);
    } else if (kind === "splitBrief") {
      const hasUI = !!$("#splitTmr") && !!$("#splitCards") && !!$("#splitNotesFeed") && !!$("#splitNoteIn") && !!$("#splitBoard") && !!$("#splitLockBtn");
      check("Level 2 renders Split Brief UI with timer, cards, notes, board, and Lock In", hasUI);
      check("Split Brief starts with notes left: 3/3", ($("#splitNotesLeft") || {}).textContent === "notes left: 3/3");

      // Post 3 notes, verify counter 3 -> 2 -> 1 -> 0, poster name, Post button disabled & outside scrolling feed
      check("Post button sits outside scrolling notes feed", !$("#splitNotesFeed").contains($("#splitPostNote")));
      const expectedCounters = ["notes left: 2/3", "notes left: 1/3", "notes left: 0/3"];
      let notesCapOk = true;
      for (let ni = 0; ni < 3; ni++) {
        $("#splitNoteIn").value = "Test note " + (ni + 1);
        $("#splitNoteIn").dispatchEvent(new w.Event("input", { bubbles: true }));
        $("#splitPostNote").click(); await sleep(10);
        if (($("#splitNotesLeft") || {}).textContent !== expectedCounters[ni]) notesCapOk = false;
      }
      const feedText = ($("#splitNotesFeed") || {}).textContent || "";
      const myName = w.eval("ME.name");
      const hasAllNotesAndNames = [1, 2, 3].every(i => feedText.includes("Test note " + i)) && feedText.includes(myName + ":");
      check("Split Brief notes counter goes 3, 2, 1, 0 and shows poster name", notesCapOk && hasAllNotesAndNames, ($("#splitNotesLeft") || {}).textContent);
      const countBefore4th = w.eval("G.round.trial.notesFor(myTeam()).length");
      $("#splitPostNote").click(); await sleep(10);
      const fourthBlocked = $("#splitPostNote").disabled && $("#splitNoteIn").disabled &&
        w.eval("G.round.trial.notesFor(myTeam()).length") === countBefore4th &&
        !w.eval('G.round.trial.postNote(ME, "Note 4").ok');
      check("After 3 notes, Post button is disabled and 4th note is not added", fourthBlocked);

      // Board add / up / down / remove
      $('[data-sb-add="C"]').click(); await sleep(5);
      $('[data-sb-add="D"]').click(); await sleep(5);
      check("Split Brief board Add places C then D", w.eval('JSON.stringify(G.round.trial.boardFor(myTeam()))') === '["C","D"]');
      $('[data-sb-up="1"]').click(); await sleep(5);
      check("Split Brief board Up moves D to slot 1", w.eval('JSON.stringify(G.round.trial.boardFor(myTeam()))') === '["D","C"]');
      $('[data-sb-down="0"]').click(); await sleep(5);
      check("Split Brief board Down moves D back to slot 2", w.eval('JSON.stringify(G.round.trial.boardFor(myTeam()))') === '["C","D"]');
      $('[data-sb-rem="0"]').click(); await sleep(5);
      check("Split Brief board Remove leaves D", w.eval('JSON.stringify(G.round.trial.boardFor(myTeam()))') === '["D"]');
      $('[data-sb-add="B"]').click(); await sleep(5);
      check("Split Brief board Add sets D then B", w.eval('JSON.stringify(G.round.trial.boardFor(myTeam()))') === '["D","B"]');

      // Pre-twist Lock In shows warning and cancel keeps board unlocked
      $("#splitLockBtn").click(); await sleep(10);
      check(
        "Pre-twist Lock In shows warning confirmation",
        !!$("#splitLockConfirm") && $("#splitLockConfirm").textContent.includes("We locked our plan in early")
      );
      $("#splitLockNo").click(); await sleep(10);
      check("Cancel pre-twist Lock In keeps board unlocked", !$("#splitLockConfirm") && !w.eval('G.round.trial.isLocked(myTeam())'));

      // Advance past 25s (bot notes) and 90s (twist)
      const twistInfo = w.eval(
        '(() => { const startMs = G.timer.deadline - 180000; ' +
        'G.tick(startMs + 25000); G.tick(startMs + 95000); drawTimer(); ' +
        'const ghost = myTeam().members.find(p => G.round.trial.twistFor(p)); ' +
        'const nonGhosts = myTeam().members.filter(p => p !== ghost); ' +
        'const ghostState = { noteDraft: "", msg: "", confirmLock: false, twistDismissed: false }; ' +
        'const gv = ghost ? SplitBriefView.screen({ game: G, me: ghost, team: myTeam(), state: ghostState, onRender: () => {} }) : null; ' +
        'const ngvs = nonGhosts.map(p => SplitBriefView.screen({ game: G, me: p, team: myTeam(), state: { noteDraft: "", msg: "", confirmLock: false, twistDismissed: false }, onRender: () => {} })); ' +
        'const refire1 = G.round.trial.fireTwist(); ' +
        'G.tick(startMs + 115000); drawTimer(); ' +
        'const ghostAfterTick = myTeam().members.find(p => G.round.trial.twistFor(p)); ' +
        'return { fired: G.round.trial.twistFired, notes: G.round.trial.notesFor(myTeam()).length, ' +
        'ghostId: ghost ? ghost.id : null, sameGhostAfterTick: ghostAfterTick === ghost, refire1, ' +
        'ghostPopup: !!(gv && gv.html.includes("splitTwistOv") && gv.html.includes("Breaking news. Only you got this.")), ' +
        'allNonGhostsQuiet: ngvs.length > 0 && ngvs.every(v => !v.html.includes("splitTwistOv") && !v.html.includes("Breaking news")) }; })()'
      );
      await sleep(10);
      check("Twist fires once at 90s: ghosted player only, not on later ticks", twistInfo.fired && twistInfo.ghostPopup && twistInfo.allNonGhostsQuiet && !twistInfo.refire1 && twistInfo.sameGhostAfterTick, "notes=" + twistInfo.notes);

      // Reload mid-trial restores cards, notes, board, and twist state from save; twist does not re-fire
      const restored = w.eval(
        '(() => { const saved = G.toJSON(); ' +
        'G = EP.Game.fromJSON(saved, { hooks: EP.Bots.hooks }); ' +
        'ME = G.players.find(p => p.id === ME.id); ' +
        'const refireAfterLoad = G.round.trial.fireTwist(); ' +
        'G.tick(G.timer.deadline - 50000); ' +
        'const ghostAfterLoad = myTeam().members.find(p => G.round.trial.twistFor(p)); ' +
        'resetRoundUI(); render(); ' +
        'return { cards: G.round.trial.cardsFor(ME).length, board: JSON.stringify(G.round.trial.boardFor(myTeam())), ' +
        'notes: G.round.trial.notesFor(myTeam()).length, twist: G.round.trial.twistFired, ' +
        'refireAfterLoad, sameGhostAfterLoad: !!(ghostAfterLoad && ghostAfterLoad.id === ' + JSON.stringify(twistInfo.ghostId) + ') }; })()'
      );
      await sleep(10);
      check(
        "Reload mid-trial restores cards, notes, board, and twist does not re-fire",
        restored.cards > 0 && restored.board === '["D","B"]' && restored.notes === twistInfo.notes && restored.twist &&
          !restored.refireAfterLoad && restored.sameGhostAfterLoad &&
          ($("#splitNotesLeft") || {}).textContent === "notes left: 0/3" &&
          ($("#splitNotesFeed") || {}).textContent.includes("Test note 1") &&
          ($("#splitBoard") || {}).textContent.includes("Build the dashboard")
      );

      // Post-twist Lock In freezes the board for the whole team
      if ($("#splitTwistOk")) { $("#splitTwistOk").click(); await sleep(5); }
      $("#splitLockBtn").click(); await sleep(10);
      const allBoardBtnsDisabled = $$("[data-sb-add], [data-sb-up], [data-sb-down], [data-sb-rem]").every(b => b.disabled);
      const mateBlocked = w.eval(
        '(() => { const mate = myTeam().members.find(p => p !== ME && p.isActive()); ' +
        'if (!mate) return false; ' +
        'const mv = SplitBriefView.screen({ game: G, me: mate, team: myTeam(), state: { noteDraft: "", msg: "", confirmLock: false, twistDismissed: false }, onRender: () => {} }); ' +
        'const setRes = G.round.trial.setBoard(mate, ["A"]); ' +
        'return !setRes.ok && mv.html.includes("splitLockedMsg") && mv.html.includes("disabled"); })()'
      );
      check(
        "Lock In freezes the board for the whole team",
        w.eval('G.round.trial.isLocked(myTeam())') && !!$("#splitLockedMsg") && allBoardBtnsDisabled && mateBlocked
      );

      // Close trial by timer and verify score/rank
      const doneState = w.eval('(() => { const closed = G.tick(G.timer.deadline); afterClose(closed); return { done: G.didRun("runTrial"), hasTable: !!document.querySelector("table.levels") }; })()');
      await sleep(20);
      check("Split Brief closes on timer and shows team score and rank", doneState.done && doneState.hasTable && !$("#navNext").disabled);
    } else if (kind === "mirror") {
      const lobbyText0 = $("#stage").textContent;
      check(
        "Level 3 Lobby shows Presentation Day banner, 30s countdown, signal-grab tile, and no leaks",
        lobbyText0.includes("PRESENTATION DAY") &&
          ($("#lobbyCd") || {}).textContent === "30s" &&
          !!$("#mirrorSignalBtn") &&
          !!$("#mirrorSigCursor") &&
          !/(^|[^a-z])bots?([^a-z]|$)/i.test(lobbyText0) &&
          !LEAK_RE.test(lobbyText0) &&
          noOkFlags(),
        JSON.stringify({ cd: ($("#lobbyCd") || {}).textContent, phase: w.eval("G.mirrorPhase()"), step: w.eval("G.step + ' ' + S.step"), btn: !!$("#mirrorSignalBtn"), cur: !!$("#mirrorSigCursor"), bot: (lobbyText0.match(/.{0,30}bot.{0,30}/i) || [""])[0], leak: (lobbyText0.match(LEAK_RE) || [""])[0], okFlags: noOkFlags() })
      );
      const hostHiddenAtTrial = $("#facBtn").hidden && $("#fac").hidden;
      toggleHost(); await sleep(10);
      $("#facBtn").click(); await sleep(10);
      const lobbyPhaseOk = w.eval('G.mirrorPhase() === "lobby"');
      const lobbyScriptOk = $("#fac").textContent.includes("Doors open. Connect to the call in the next 30 seconds. Anyone left outside, the whole team fails.");

      // Step cursor to an out-of-band position and verify a miss does not connect and speeds up the tile
      const missBefore = w.eval('(() => { for (let i = 0; i < 60; i++) { const c = document.querySelector("#mirrorSigCursor"); if (c && !c.classList.contains("hot")) break; drawTimer(); } const p = G.mirrorLobbyTeam(myTeam()).players.find(x => x.playerId === ME.id); return { misses: p.misses, speed: p.speed, hot: document.querySelector("#mirrorSigCursor").classList.contains("hot") }; })()');
      $("#mirrorSignalBtn").click(); await sleep(10);
      const missAfter = w.eval('(() => { const p = G.mirrorLobbyTeam(myTeam()).players.find(x => x.playerId === ME.id); return { connected: p.connected, misses: p.misses, speed: p.speed, phase: G.mirrorPhase() }; })()');
      const missMsg = ($("#mirrorMsg") || {}).textContent || "";
      check(
        "Signal-grab miss does not connect, speeds up tile by +2, and shows wobble message",
        !missBefore.hot && !missAfter.connected && missAfter.misses === missBefore.misses + 1 &&
          missAfter.speed === Math.min(16, missBefore.speed + 2) && missAfter.phase === "lobby" &&
          missMsg.includes("lost the signal"),
        "speed " + missBefore.speed + " -> " + missAfter.speed
      );

      // Advance 16s via rules clock so all bots connect (3-15s) and countdown updates from rules Timer
      w.eval('window._mirSimNow += 16000; const closed = G.tick(); if (closed.length) afterClose(closed); else drawTimer();');
      await sleep(10);
      const botMates = $$('[data-lobby-player]');
      const allBotMatesConnected = botMates.length === 3 && botMates.every(el => el.classList.contains("in") && el.textContent.includes("IN THE CALL"));
      check(
        "Lobby countdown reads from rules timer and bots show as connected",
        ($("#lobbyCd") || {}).textContent === "14s" && allBotMatesConnected && !/(^|[^a-z])bots?([^a-z]|$)/i.test($("#stage").textContent),
        ($("#lobbyCd") || {}).textContent + ", mates=" + botMates.length
      );

      // Step cursor into the green band and tap to connect, closing lobby into Crew Reveal
      const hitPrep = w.eval('(() => { for (let i = 0; i < 80; i++) { const c = document.querySelector("#mirrorSigCursor"); if (c && c.classList.contains("hot")) break; drawTimer(); } return document.querySelector("#mirrorSigCursor").classList.contains("hot"); })()');
      $("#mirrorSignalBtn").click(); await sleep(10);
      const revealState = w.eval('({ phase: G.mirrorPhase(), slots: G.mirrorSetupSlots(myTeam()), crew: G.mirrorCrew(myTeam()) })');
      const revealText = $("#stage").textContent;
      const revealSetupRows = $$('[data-setup-slot]');
      const revealDanceRows = $$('[data-dance-player]');
      const stepLabels = { cables: "Cables", sound: "Sound", mic: "Mic", deck: "Deck", qa: "Q&A" };
      const slotsMatch = revealState.slots.length === 2 &&
        revealSetupRows.length === 2 &&
        revealState.slots.every((sl, i) => revealSetupRows[i].textContent.includes(sl.name) && revealSetupRows[i].textContent.includes("All 5 steps"));
      const dancersMatch = revealState.crew && revealState.crew.danceIds.length === 2 && revealDanceRows.length === 2;
      check(
        "Signal-grab hit connects player and opens Crew Reveal with setup step owners and dance crew",
        hitPrep && revealState.phase === "reveal" && revealText.includes("CREW LOCKED") && slotsMatch && dancersMatch &&
          !LEAK_RE.test(revealText) && noOkFlags()
      );

      // Advance past 1s mirrorReveal deadline into showtime
      w.eval('window._mirSimNow = G.timer.deadline; afterClose(G.tick());');
      await sleep(10);
      const showtimePhaseOk = w.eval('G.mirrorPhase() === "showtime"');
      const showtimeScriptOk = $("#fac").textContent.includes("Crews are locked. Setup, work your steps in order. Dancers, keep the room awake. Attention is draining. Go.");
      toggleHost(); await sleep(10);
      const hostRehiddenAtTrial = $("#facBtn").hidden && $("#fac").hidden;
      const showtimeText = $("#stage").textContent;
      check(
        "Level 3 Trial host script is hidden from non-host players and updates from lobby to showtime",
        hostHiddenAtTrial && lobbyPhaseOk && lobbyScriptOk && showtimePhaseOk && showtimeScriptOk && hostRehiddenAtTrial
      );
      check(
        "Crew Reveal advances into Step 6c-1 showtime frame without leaks",
        !!$("#attnBar") && !!$("#attnPct") && !!$("#mirrorSetupFrame") &&
          !/(^|[^a-z])bots?([^a-z]|$)/i.test(showtimeText) && !LEAK_RE.test(showtimeText) && noOkFlags()
      );

      const lv3Role = w.eval("G.mirrorRole(ME)");
      if (lv3Role === "dance") {
        check(
          "Dance Crew player sees Step 6d rhythm lane during showtime",
          !!$("#mirrorDancePanel") && !!$("#lane") && !$("#mirrorDancePlaceholder")
        );
        for (let g = 0; g < 80 && !w.eval('G.didRun("runTrial")'); g++) {
          w.eval('window._mirSimNow += 1000; const cl = G.tick(); if (cl.length) afterClose(cl); else drawTimer();');
        }
        await sleep(10);
      } else {
        for (let g = 0; g < 500 && !w.eval('G.didRun("runTrial")'); g++) {
          const cur = w.eval('(() => { const v = G.mirrorSetupView(ME); return { step: v && v.isOwnRun ? v.currentStep : null }; })()');
          if (cur.step && cur.step !== "waiting") {
            if (cur.step === "cables") {
              w.eval(`(() => {
                for (let k = 0; k < 25; k++) {
                  const hitEl = document.querySelector('[data-cable-item][data-in-frame="1"]');
                  if (hitEl) {
                    const port = hitEl.dataset.cableItem;
                    const btn = document.querySelector('[data-cable-port="' + port + '"]');
                    if (btn && !btn.disabled) { btn.click(); return; }
                  }
                  drawTimer();
                }
              })()`);
            } else if (cur.step === "sound") {
              w.eval(`(() => {
                const lvl = Number((document.querySelector("#soundVal") || {}).textContent || 45);
                if (lvl < 74) {
                  const b = document.querySelector('[data-sound-gain="' + (lvl <= 68 ? "10" : "5") + '"]');
                  if (b) b.click();
                } else if (lvl > 85) {
                  const b = document.querySelector('[data-sound-gain="-10"]');
                  if (b) b.click();
                }
                window._mirSimNow += 250;
                const cl = G.tick();
                if (cl.length) afterClose(cl); else drawTimer();
              })()`);
            } else if (cur.step === "mic") {
              w.eval(`(() => {
                for (let k = 0; k < 25; k++) {
                  const disp = document.querySelector("#micSeqDisp");
                  if (disp && disp.dataset.flashing === "0") break;
                  window._mirSimNow += 250;
                  const cl = G.tick();
                  if (cl.length) afterClose(cl); else drawTimer();
                }
                const st = G.mirrorSetupTeam(myTeam()).runs.find(r => r.playerId === ME.id);
                if (st && G.mirrorSetupView(ME).currentStep === "mic" && st.mic.sequence) {
                  const micNum = st.mic.sequence[st.mic.index];
                  const b = document.querySelector('[data-mic="' + micNum + '"]');
                  if (b && !b.disabled) b.click();
                }
              })()`);
            } else if (cur.step === "deck") {
              w.eval(`(() => {
                const idx = EP.MirrorData.files.findIndex(f => f.correct);
                const b = document.querySelector('[data-file="' + idx + '"]');
                if (b && !b.disabled) b.click();
              })()`);
            } else if (cur.step === "qa") {
              w.eval(`(() => {
                const st = G.mirrorSetupView(ME);
                if (st && st.currentStep === "qa" && st.qa.order) {
                  const item = EP.MirrorData.qaItems[st.qa.order[st.qa.index]];
                  const b = document.querySelector('[data-qa="' + item.correctIndex + '"]');
                  if (b) b.click();
                }
              })()`);
            } else if (cur.step === "wrapUp" && $("#wrapUp")) {
              $("#wrapUp").click();
            }
          } else {
            w.eval('window._mirSimNow += 1000; const cl = G.tick(); if (cl.length) afterClose(cl); else drawTimer();');
          }
          await sleep(2);
        }
      }

      // Restore real clock before checking completion and advancing to Glitch Report
      w.eval('G._timer.clock = () => Date.now(); G.activity(ME);');
      await sleep(10);
      check("Level 3 Showtime finishes cleanly without leaks", w.eval('G.didRun("runTrial")') && !LEAK_RE.test($("#stage").textContent) && noOkFlags());
      const res3 = w.eval(`(() => {
        const rank = G.trialRanking();
        const rows = [...document.querySelectorAll("#mirrorRankTable tbody tr")];
        const rowsMatch = rows.length === rank.length && rank.every((r, i) => {
          const cells = [...rows[i].children].map(td => td.textContent);
          const attTxt = Math.abs(r.attention - Math.round(r.attention)) < 0.05
            ? String(Math.round(r.attention))
            : r.attention.toFixed(1);
          return cells[0] === String(r.place) &&
            cells[1].includes(r.team.name) &&
            cells[2].includes(attTxt + "%") &&
            cells[3].includes(r.base + " / 7") &&
            cells[4] === (r.won ? "Win" : "Loss");
        });
        const tieOk = !document.querySelector("#mirrorTieRule");
        const lt = G.mirrorLobbyTeam(myTeam());
        const st = G.mirrorSetupTeam(myTeam());
        const dc = G.mirrorDanceTeam(myTeam());
        const sumEl = document.querySelector("#mirrorTeamSummary");
        const sumLobby = (document.querySelector("#mirrorSumLobby") || {}).textContent || "";
        const sumSetup = (document.querySelector("#mirrorSumSetup") || {}).textContent || "";
        const sumDance = (document.querySelector("#mirrorSumDance") || {}).textContent || "";
        const hiccups = st ? st.runs.reduce((n, r) => n + r.botHiccups + r.cables.sparks + r.sound.feedbacks + r.mic.wrongs + r.deck.filesTried.length + r.qa.wrong + r.qa.timeouts, 0) : 0;
        const crewTxt = st ? st.crew.map(c => c.name + " " + c.done + " of 5").join(", ") : "";
        const summaryOk = !!sumEl &&
          sumLobby.includes(lt.players.filter(p => p.connected).length + " of " + lt.players.length) &&
          (!st || (sumSetup.includes(crewTxt) && sumSetup.includes(hiccups + " hiccup"))) &&
          (!dc || !dc.dancers.length || sumDance.includes(dc.dancers.length + " dancer"));
        const mine = rank.find(r => r.team === myTeam());
        const resTxt = (document.querySelector("#mirrorResult") || {}).textContent || "";
        const winLossOk = !!mine && resTxt.includes("Team " + (mine.won ? "WIN" : "LOSS") + ". Score " + mine.base + " of 7.");
        const stg = document.querySelector("#stage").textContent;
        return {
          rowsMatch,
          tieOk,
          summaryOk,
          winLossOk,
          costOk: resTxt.includes("Every player now pays 3 Focus"),
          clean: !/Cooperative|Independent|Contrarian|Secret path|Lifeline|Auditor|Exploit/i.test(stg) && !/(^|[^a-z])bots?([^a-z]|$)/i.test(stg),
        };
      })()`);
      check("Level 3 trial result screen shows rules score, attention, ranking, and team summary (no tie rule)", res3.rowsMatch && res3.tieOk && res3.summaryOk && res3.winLossOk && res3.costOk && res3.clean);
    } else if (kind === "geekWeek") {
      check("Level 4 renders Geek Week puzzle UI with task, query, tile bank, Check, and timer",
        !!$("#gwTask") && $("#gwTask").textContent.length > 10 && !!$("#gwQuery") && !!$("#gwBank") && !!$("#gwCheck") && !!$("#gwTmr"));
      // Wrong check first: blank 0 gets a tile outside its accept list, so the answer is always wrong.
      const gwWrong = w.eval(`(() => {
        const v = G.geekWeekView(ME);
        const pz = EP.Level4Data.PUZZLES.find(p => p.id === v.puzzle.id);
        const ok0 = pz.blanks[0].accept || [pz.blanks[0].tile];
        const usedT = new Set();
        const picks = pz.blanks.map((b, bi) => {
          const ok = bi === 0 ? ok0 : (b.accept || [b.tile]);
          let i = bi === 0 ? pz.bank.findIndex(t => !ok0.includes(t)) : pz.bank.findIndex((t, j) => !usedT.has(j) && ok.includes(t));
          if (i < 0) i = pz.bank.findIndex((t, j) => !usedT.has(j));
          usedT.add(i);
          return i;
        });
        picks.forEach(i => document.querySelector('[data-gw-tile="' + i + '"]').click());
        document.querySelector("#gwCheck").click();
        const v2 = G.geekWeekView(ME);
        return { mistakes: v2.mistakes, samePuzzle: !!v2.puzzle && v2.puzzle.id === pz.id,
                 mark: (document.querySelector("#gwMark") || {}).textContent || "",
                 focusSafe: (document.activeElement || {}).id !== "gwCheck" };
      })()`);
      check("Level 4 wrong Check adds one mistake, stays on the puzzle, and shows a brief mark", gwWrong.mistakes === 1 && gwWrong.samePuzzle && /mistake/i.test(gwWrong.mark), JSON.stringify(gwWrong));
      check("Level 4 focus never lands on Check after an action", gwWrong.focusSafe);
      // Tap a tile, then tap the filled blank to send it back; then Backspace clears a blank.
      const gwTapBack = w.eval(`(() => {
        [...document.querySelectorAll("[data-gw-blank].on")].forEach(b => b.click());
        const startEmpty = document.querySelectorAll("[data-gw-blank].on").length;
        [...document.querySelectorAll("[data-gw-tile]:not(:disabled)")][0].click();
        const afterFill = document.querySelectorAll("[data-gw-blank].on").length;
        document.querySelector("[data-gw-blank].on").click();
        const afterReturn = document.querySelectorAll("[data-gw-blank].on").length;
        [...document.querySelectorAll("[data-gw-tile]:not(:disabled)")][0].click();
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }));
        const afterBs = document.querySelectorAll("[data-gw-blank].on").length;
        return { startEmpty, afterFill, afterReturn, afterBs };
      })()`);
      check("Level 4 tap-to-fill, tap-filled-blank-to-return, and Backspace-to-clear all work",
        gwTapBack.startEmpty === 0 && gwTapBack.afterFill === 1 && gwTapBack.afterReturn === 0 && gwTapBack.afterBs === 0, JSON.stringify(gwTapBack));
      // Skip: moves on with no solve and no mistake, focus stays off Check
      const gwSkip = w.eval(`(() => {
        const v = G.geekWeekView(ME);
        const before = { id: v.puzzle.id, solved: v.solved, mistakes: v.mistakes, skips: v.skips };
        document.querySelector("#gwSkip").click();
        const v2 = G.geekWeekView(ME);
        return { moved: v2.puzzle && v2.puzzle.id !== before.id, solved: v2.solved === before.solved,
                 mistakes: v2.mistakes === before.mistakes, skips: v2.skips === before.skips + 1,
                 focusSafe: (document.activeElement || {}).id !== "gwCheck",
                 taskShown: (document.querySelector("#gwTask") || {}).textContent.length > 10 };
      })()`);
      check("Level 4 Skip moves on with no solve and no mistake",
        gwSkip.solved && gwSkip.mistakes && gwSkip.skips && gwSkip.focusSafe && gwSkip.taskShown, JSON.stringify(gwSkip));
      // Solve two puzzles correctly through the screen.
      let gwSolvedOk = true;
      for (let s = 0; s < 2; s++) {
        const r = w.eval(`(() => {
          [...document.querySelectorAll("[data-gw-blank].on")].forEach(b => b.click());
          const v = G.geekWeekView(ME);
          const pz = EP.Level4Data.PUZZLES.find(p => p.id === v.puzzle.id);
          const usedT = new Set();
          const picks = pz.blanks.map(b => {
            const ok = b.accept || [b.tile];
            const i = pz.bank.findIndex((t, j) => !usedT.has(j) && ok.includes(t));
            usedT.add(i);
            return i;
          });
          picks.forEach(i => document.querySelector('[data-gw-tile="' + i + '"]').click());
          document.querySelector("#gwCheck").click();
          return G.geekWeekView(ME).solved;
        })()`);
        if (r !== s + 1) gwSolvedOk = false;
      }
      check("Level 4 solving puzzles through the screen advances the solved count", gwSolvedOk);
      finishTimedStep("geekWeek"); await sleep(20);
    } else if (kind === "blindBuild") {
      check("Level 5 renders the Blind Build page and a role", !!$("#bbPageLive") && /client|builder/.test(w.eval("G.blindBuildView(ME).role")));
      finishTimedStep("blindBuild"); await sleep(20);   // the trial runs its full 150 s, then ranks
    } else if (kind === "bugBash") {
      check("Level 6 shows the Bug Bash screen: code, error message and timer", !!$("#bugCode") && !!$("#bugError") && /^\d+:\d\d$/.test(($("#bugTmr") || {}).textContent || ""));
      finishTimedStep("bugBash"); await sleep(20);   // the trial runs its full 150 s, then ranks
    } else if (kind === "judged") {
      if ($("#subDraft")) {
        $("#subDraft").value = "Level " + lv + " team submission.";
        $("#subDraft").dispatchEvent(new w.Event("input", { bubbles: true }));
        $("#subBtn").click(); await sleep(20);
      }
      const picks = [];
      for (const sel of $$("[data-vpick]")) {
        const opt = [...sel.options].find(o => o.value && !picks.includes(o.value));
        if (opt) { sel.value = opt.value; picks.push(opt.value); sel.dispatchEvent(new w.Event("change", { bubbles: true })); }
      }
      $("#castVote").click(); await sleep(20);
    }

    check("Level " + lv + " (" + kind + ") trial completes and enables All-hands", !$("#navNext").disabled);
    next(); ready(); await sleep(30); // -> Glitch Report (ready check)
    if (lv === 2) {
      const reportText = ($(".report") || {}).textContent || "";
      check("Level 2 All-Hands shows no Level 1 anomaly lines", $$(".report .clue").length === 0 && !/spelled wrong|badge flickered|SOP/i.test(reportText));
    }
    $("#skipAcc").click(); await sleep(20); // -> Glitch Report saved
    finishTimedStep("glitchReport"); await sleep(20); // -> Gift Window
    finishTimedStep("giftWindow");
    await sleep(20); // Gift Window closed, auto-advanced to Stats Update
    check("Level " + lv + " Gift Window auto-advances All-Hands to Stats Update", w.eval('S.step === 9 && G.step === "statsUpdate"'));
    // Place points like a planning player: the next level's tested attribute first, then the first stat with room
    const nextTested = { 2: "focus", 3: "initiative", 4: "composure", 5: "focus" }[lv];
    for (let i = 0; i < 20; i++) {
      const open = $$("[data-pinc]").filter(b => !b.disabled);
      const b = open.find(x => x.dataset.pinc === nextTested) || open[0];
      if (!b) break;
      b.click(); await sleep(2);
    }
    next(); await sleep(30); // Lock in points -> roundDone
    finishTimedStep("statsUpdate"); await sleep(30);
    if (lv === 2) {
      const s1 = w.eval('({ teams: G.teams.map(t => t.name), myTeam: myTeam().name, wins: myTeam().trialWins, lv2Win: !!myTeam().won, lv1Win: (myTeam().trialWins - (myTeam().won ? 1 : 0)) > 0, hearts: ME.hearts.count, glitches: ME.glitches, status: ME.boardStatus(), sortedWins: [...G.teams].sort((a, b) => b.trialWins - a.trialWins).map(t => t.trialWins) })');
      const s1Text = $("#stage").textContent;
      const statusOk = s1.status !== "OK" && s1Text.includes(s1.status) && !/\bOK\b/.test(s1Text);
      const attrPanel = $$("#stage .panel").find(p => p.textContent.includes("Your 5 attributes"));
      const attrText = attrPanel ? attrPanel.textContent : "";
      const attrIdx = ATTR_ORDER.map(n => attrText.indexOf(n));
      const attrOrderOk = attrIdx.every((p, i) => p >= 0 && (i === 0 || p > attrIdx[i - 1]));
      const resultsPanel = $$("#stage .panel").find(p => p.textContent.includes("Your trial results"));
      const resultsText = resultsPanel ? resultsPanel.textContent : "";
      const resultsOk = resultsText.includes(s1.lv1Win ? "WIN" : "LOSS") && resultsText.includes(s1.lv2Win ? "WIN" : "LOSS");
      const standingsWins = $$("#stage table.levels tbody tr").map(tr => parseInt(tr.children[2].textContent, 10));
      const rankedOk = standingsWins.length === s1.teams.length &&
        standingsWins.every((v, i) => i === 0 || v <= standingsWins[i - 1]) &&
        JSON.stringify(standingsWins) === JSON.stringify(s1.sortedWins);
      const hasSprint1 = s1Text.includes("Sprint 1 Complete") &&
        s1Text.includes("Level 1") && s1Text.includes("Level 2") && resultsOk &&
        s1Text.includes("Hearts: " + s1.hearts + "/3") &&
        s1Text.includes("Glitches: " + s1.glitches + "/2") &&
        statusOk && attrOrderOk &&
        s1Text.includes(s1.myTeam) && s1Text.includes(s1.wins + " / 2 trial wins") &&
        s1.teams.every(name => s1Text.includes(name)) && rankedOk &&
        !s1Text.includes("Level 3 locked") &&
        s1Text.includes("The Mirror") &&
        !!$("#nextLevel") && /Start Level 3/.test($("#nextLevel").textContent) &&
        !!$("#replay") && $("#replay").textContent.includes("Replay") &&
        !!$("#restart") && $("#restart").textContent.includes("Back to sign-in") &&
        !$("#navNext").disabled && /Start Level 3/.test($("#navNext").textContent);
      check("Sprint 1 Complete screen appears after Level 2 Stats Update with Start Level 3 unlocked", hasSprint1);
      const leaksTypeOrPath = LEAK_RE.test(s1Text);
      check("Sprint 1 Complete screen hides work style and secret path", !leaksTypeOrPath, leaksTypeOrPath ? "leaked" : "clean");
      const nextCardText = ($("#stage .locked") || {}).textContent || "";
      check("Sprint 1 Complete Level 3 card hides tested attribute before briefing", !/Focus/i.test(nextCardText));
      w.eval("ME.idle = true; render();");
      const idleText = $("#stage").textContent;
      check("Idle player shows Idle (not Active) on Sprint 1 Complete screen", idleText.includes("Idle") && !/\bActive\b/.test(idleText));
      w.eval("ME.idle = false; render();");
      if (!noOkFlags()) anyOkFlag = true;
      $("#nextLevel").click();
      check("Start Level 3 button opens Ready Check popup", !!$("#readyPop") && !$("#readyPop").hidden && /Waiting for players: 15\/16/.test($("#readyCt").textContent));
      ready(); await sleep(30); // -> Level 3 Briefing (ready check)
      check("Start Level 3 button moves into Level 3 Briefing", w.eval('G.level === 3 && G.step === "briefing" && S.step === 5'));
    } else if (lv === 3) {
      const p3 = w.eval('({ teams: G.teams.map(t => t.name), myTeam: myTeam().name, wins: myTeam().trialWins, trialResults: G.teamTrialResults(myTeam()), standings: G.teamStandings().map(s => ({ name: s.team.name, wins: s.wins })), hearts: ME.hearts.count, glitches: ME.glitches, status: ME.boardStatus(), attrs: ["focus","collab","initiative","grit","composure"].map(k => ME.attrs[k]), total: ME.total() })');
      const p3Text = $("#stage").textContent;
      const statusOk = p3.status !== "OK" && p3Text.includes(p3.status) && !/\bOK\b/.test(p3Text);
      const attrPanel = $$("#stage .panel").find(p => p.textContent.includes("Your 5 attributes"));
      const attrText = attrPanel ? attrPanel.textContent : "";
      const attrIdx = ATTR_ORDER.map(n => attrText.indexOf(n));
      const attrOrderOk = attrIdx.every((p, i) => p >= 0 && (i === 0 || p > attrIdx[i - 1])) &&
        ATTR_ORDER.every((n, i) => attrText.includes(n) && attrText.includes(String(p3.attrs[i]))) &&
        attrText.includes("Total: " + p3.total);
      const resultsPanel = $$("#stage .panel").find(p => p.textContent.includes("Your trial results"));
      const resultRows = resultsPanel ? [...resultsPanel.querySelectorAll(".row")] : [];
      const resultsOk = resultRows.length === 3 &&
        [1, 2, 3].every((n, i) => resultRows[i].textContent.includes("Level " + n) &&
          resultRows[i].textContent.includes(p3.trialResults[n] ? "WIN" : "LOSS"));
      const standingsRows = $$("#stage table.levels tbody tr");
      const rankedOk = standingsRows.length === p3.standings.length &&
        standingsRows.every((tr, i) => tr.children[1].textContent.includes(p3.standings[i].name) &&
          tr.children[2].textContent.trim() === p3.standings[i].wins + " / 3");
      const lockedCardText = ($("#stage .locked") || {}).textContent || "";
      const hasPresComplete = p3Text.includes("Presentation Day Complete") &&
        $("#navMid").textContent === "Presentation Day Complete" &&
        $("#steps").textContent.includes("Presentation Day Complete") &&
        resultsOk &&
        p3Text.includes("Hearts: " + p3.hearts + "/3") &&
        p3Text.includes("Glitches: " + p3.glitches + "/2") &&
        statusOk && attrOrderOk &&
        p3Text.includes(p3.myTeam) && p3Text.includes(p3.wins + " / 3 trial wins") &&
        rankedOk &&
        lockedCardText.includes("Geek Week") &&
        !/Initiative/i.test(lockedCardText) &&
        !!$("#nextLevel") &&
        !!$("#replay") && $("#replay").textContent.includes("Replay") &&
        !!$("#restart") && $("#restart").textContent.includes("Back to sign-in") &&
        !$("#navNext").disabled && /Start Level 4/.test($("#navNext").textContent);
      check("Presentation Day Complete screen appears after Level 3 Stats Update with Level 4 ready", hasPresComplete);
      const leaksTypeOrPath = LEAK_RE.test(p3Text);
      check("Presentation Day Complete screen hides work style and secret path", !leaksTypeOrPath, leaksTypeOrPath ? "leaked" : "clean");
      w.eval("ME.idle = true; render();");
      const idleText = $("#stage").textContent;
      check("Idle player shows Idle (not Active) on Presentation Day Complete screen", idleText.includes("Idle") && !/\bActive\b/.test(idleText));
      w.eval("ME.idle = false; render();");
      if (!noOkFlags()) anyOkFlag = true;
      $("#nextLevel").click(); ready(); await sleep(30); // -> Level 4 Briefing (ready check)
    } else {
      if (!noOkFlags()) anyOkFlag = true;
      check("Level " + lv + " unlocks Level " + (lv + 1), new RegExp("Start Level " + (lv + 1)).test($("#navNext").textContent) && !$("#navNext").disabled, $("#navNext").textContent + " | " + w.eval("G.step + \" L\" + G.level + \" \" + ME.boardStatus()"));
      next(); ready(); await sleep(30); // -> Level lv+1 Briefing (ready check)
    }
  }
  if (!noOkFlags()) anyOkFlag = true;
  check("no screen shows OK as a player status", !anyOkFlag);
  check("All 7 levels displayed unique briefings", new Set(seenBriefings).size === 7, seenBriefings.length + "/7");
}

/* Breakout Room USE label (map): it must say "Sabotage" only when a Sabotage button inside would work.
   A Contrarian walks to the Breakout Room in Open Floor, sabotages twice (1 + 2 hearts, so 0 hearts left).
   With every button blocked, the label must no longer say "Sabotage". The player walks by holding keys;
   the position is read from the map (#wme). */
const key = (type, k) => d.body.dispatchEvent(new w.KeyboardEvent(type, { key: k, bubbles: true }));
const pos = () => { const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec($("#wme").getAttribute("transform")); return { x: +m[1], y: +m[2] }; };
async function walk(k, until) {   // hold a key until the condition holds, or the player stops moving (a wall)
  key("keydown", k);
  let last = pos(), still = 0;
  for (let i = 0; i < 800; i++) {
    await sleep(10);
    const p = pos();
    if (until && until(p)) break;
    if (Math.abs(p.x - last.x) + Math.abs(p.y - last.y) < 0.5) { if ((still += 10) >= 300) break; } else still = 0;
    last = p;
  }
  key("keyup", k); await sleep(40);
}
async function breakoutLabel() {
  next(); ready(); await sleep(50);   // > briefing (ready check)
  next(); ready(); await sleep(100);  // > open floor (map, ready check)
  /* Stop random ghost hops so a ghost near the Breakout Room table cannot flip USE from "Sabotage" to "Listen". */
  w.eval("W.ghostT = Infinity; W.near = -1; W.ghostPos.forEach(p => { p.on = false; p.x = -9999; p.y = -9999; });");
  await walk("s");                       // down to the elevator wall
  await walk("d");                       // right to the reception wall
  await walk("w", p => p.y <= 712);      // up into the hallway
  await walk("d", p => p.x >= 1628);     // along the hallway to the Breakout Room door
  await walk("s");                       // into the room, stops at the table
  check("walked into the Breakout Room", $("#wroom").textContent === "Breakout Room", $("#wroom").textContent + " " + JSON.stringify(pos()));
  check("USE says Sabotage when a sabotage would work", $("#usebtn").textContent === "Sabotage", $("#usebtn").textContent);
  key("keydown", "e"); await sleep(50); key("keyup", "e");
  for (let i = 0; i < 3; i++) { const b = $$("[data-sab]").find(b => !b.disabled); if (!b) break; b.click(); await sleep(50); }
  const left = $$("[data-sab]").filter(b => !b.disabled).length;
  key("keydown", "Escape"); await sleep(100);
  check("all Sabotage buttons blocked (0 hearts)", left === 0, left + " enabled");
  check("USE no longer says Sabotage when every sabotage is blocked", $("#usebtn").textContent !== "Sabotage", $("#usebtn").textContent);
}

async function voteTestPage() {
  const vtDom = new JSDOM(fs.readFileSync(path.join(repo, "pages", "vote-test.html"), "utf8"), {
    url: "file:///" + repo.replace(/\\/g, "/") + "/pages/vote-test.html",
    runScripts: "dangerously", resources: "usable", pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      win.HTMLElement.prototype.scrollTo = () => {};
    },
  });
  const vw = vtDom.window, vd = vw.document;
  const v$ = s => vd.querySelector(s), v$$ = s => [...vd.querySelectorAll(s)];
  await new Promise(r => vw.addEventListener("load", r));
  await sleep(100);
  check("vote-test.html says it is retired while no level uses the vote (no crash)",
    !!v$("#retired") && /This test page is retired: no level uses the vote right now\./.test(v$("#retired").textContent) && !v$("#go"),
    (v$("#stage") || {}).textContent ? v$("#stage").textContent.trim().slice(0, 80) : "none");
  vtDom.window.close();
}

async function mirrorStep6bCases() {
  const res = w.eval(`(() => {
    const LEAK_RE = /Cooperative|Independent|Contrarian|Secret path|Lifeline|Auditor|Exploit/i;
    const STEP_LABELS = { cables: "Cables", sound: "Sound", mic: "Mic", deck: "Deck", qa: "Q&A" };
    const parseDoc = html => {
      const box = document.createElement("div");
      box.innerHTML = html;
      return {
        box,
        text: box.textContent || "",
        flags: [...box.querySelectorAll(".flag")].map(el => el.textContent.trim()),
        setupRows: [...box.querySelectorAll("[data-setup-slot]")],
        danceRows: [...box.querySelectorAll("[data-dance-player]")],
        lobbyMates: [...box.querySelectorAll("[data-lobby-player]")],
        signalBtn: box.querySelector("#mirrorSignalBtn"),
        inactiveNotice: box.querySelector("#mirrorInactiveNotice"),
        failedBox: box.querySelector("#mirrorLobbyFailed"),
      };
    };

    const advanceToLv3Trial = (game, onOpenFloor) => {
      for (let round = 1; round <= 2; round++) {
        game.startNextRound();
        game.advance(); // briefing -> openFloor
        game.advance(); // openFloor -> trial
        game.runTrial();
        game.endTrial(); // payTrialCosts -> glitchReport
        game.endGlitchReport();
        game.advance(); // glitchReport -> giftWindow
        game.advance(); // giftWindow -> lockIn
        game.lockIn();
        game.advance(); // lockIn -> statsUpdate
        game.computeEarnings();
        game.placeAllRemaining();
        game.finishRound();
      }
      game.startNextRound(); // level 3 briefing
      game.advance(); // openFloor
      if (onOpenFloor) onOpenFloor(game);
      game.advance(); // trial (starts MirrorLobby)
    };

    const makeTeam = (tid, size, { allHumans = false, startId = tid * 10 + 1 } = {}) => {
      const members = [];
      for (let i = 0; i < size; i++) {
        members.push(new EP.Player({
          id: startId + i,
          name: "T" + tid + "P" + (i + 1),
          type: "coop",
          spend: EP.Bots.typicalSpend("coop"),
          isBot: !allHumans && i > 0,
        }));
      }
      return new EP.Team({ id: tid, name: "Unit " + tid, members });
    };

    // 1a. Lobby deadline closes at 30s (2 human teams: Team 1 fails lobby, Team 2 passes) -> shown plainly on Reveal
    let tNow = 1000000;
    const t1 = makeTeam(1, 3, { allHumans: false });
    const t2 = makeTeam(2, 3, { allHumans: false });
    const t3 = new EP.Team({ id: 3, name: "Unit 3", members: [0, 1, 2].map(i => EP.Bots.makePlayer(31 + i, "Bot3_" + i, "indep")) });
    const t4 = new EP.Team({ id: 4, name: "Unit 4", members: [0, 1, 2].map(i => EP.Bots.makePlayer(41 + i, "Bot4_" + i, "contra")) });
    const gDeadline = new EP.Game({ teams: [t1, t2, t3, t4], rng: EP.Rng.seeded(101), clock: () => tNow, hooks: EP.Bots.hooks });
    advanceToLv3Trial(gDeadline);
    gDeadline.start();
    // Connect Team 2's human at 1s; leave Team 1's human unconnected; advance to 29s (still open), then 30s (closed)
    tNow += 1000;
    gDeadline.tick();
    gDeadline.mirrorConnect(t2.members[0]);
    tNow += 28000; // 29s elapsed
    gDeadline.tick();
    const stillOpenAt29 = gDeadline.mirrorPhase() === "lobby";
    tNow += 1000; // exact 30s deadline
    gDeadline.tick();
    const closedAt30 = gDeadline.mirrorPhase() === "reveal" && gDeadline.mirrorFailReason(t1) === "lobby" && gDeadline.mirrorFailReason(t2) === null;
    const failRevealDom = parseDoc(MirrorView.screen({
      game: gDeadline, me: t1.members[0], team: t1, state: {}, attrName: "Focus",
      sabotageAlert: "", costHint: () => "", onRender: () => {},
    }).html);
    const failRevealOk = !!failRevealDom.failedBox &&
      failRevealDom.text.includes("LOBBY FAILED") &&
      failRevealDom.text.includes("Score 0") &&
      failRevealDom.text.includes("doors closed with you still outside") &&
      !LEAK_RE.test(failRevealDom.text) &&
      failRevealDom.flags.every(f => f !== "OK");

    // 1b. Solo human team fails lobby at 30s deadline -> trial closes with score 0 and shows LOBBY FAILED plainly
    let sNow = 2000000;
    const st1 = makeTeam(1, 4, { allHumans: false });
    const st2 = new EP.Team({ id: 2, name: "Unit 2", members: [0, 1, 2, 3].map(i => EP.Bots.makePlayer(21 + i, "BotB_" + i, "coop")) });
    const st3 = new EP.Team({ id: 3, name: "Unit 3", members: [0, 1, 2, 3].map(i => EP.Bots.makePlayer(31 + i, "BotC_" + i, "indep")) });
    const st4 = new EP.Team({ id: 4, name: "Unit 4", members: [0, 1, 2, 3].map(i => EP.Bots.makePlayer(41 + i, "BotD_" + i, "contra")) });
    const gSoloFail = new EP.Game({ teams: [st1, st2, st3, st4], rng: EP.Rng.seeded(202), clock: () => sNow, hooks: EP.Bots.hooks });
    advanceToLv3Trial(gSoloFail);
    gSoloFail.start();
    sNow += 30000;
    gSoloFail.tick();
    const soloFailDom = parseDoc(MirrorView.screen({
      game: gSoloFail, me: st1.members[0], team: st1, state: {}, attrName: "Focus",
      sabotageAlert: "", costHint: () => "Cost hint", onRender: () => {},
    }).html);
    const soloFailOk = gSoloFail.didRun("runTrial") &&
      gSoloFail.mirrorFailReason(st1) === "lobby" &&
      !!soloFailDom.failedBox &&
      soloFailDom.text.includes("LOBBY FAILED") &&
      soloFailDom.text.includes("Score 0 of 7") &&
      !LEAK_RE.test(soloFailDom.text);

    // 2. Crew Reveal split and step owners for team sizes 3, 4, and 5
    const splitResults = {};
    for (const sz of [3, 4, 5]) {
      let cNow = 3000000;
      const teamA = makeTeam(1, sz, { allHumans: true });
      const teamB = new EP.Team({ id: 2, name: "Unit 2", members: [0, 1, 2].map(i => EP.Bots.makePlayer(21 + i, "BotX_" + i, "coop")) });
      const teamC = new EP.Team({ id: 3, name: "Unit 3", members: [0, 1, 2].map(i => EP.Bots.makePlayer(31 + i, "BotY_" + i, "indep")) });
      const gSz = new EP.Game({ teams: [teamA, teamB, teamC], rng: EP.Rng.seeded(300 + sz), clock: () => cNow, hooks: EP.Bots.hooks });
      advanceToLv3Trial(gSz);
      gSz.start();
      cNow += 16000;
      gSz.tick();
      for (const p of teamA.members) gSz.mirrorConnect(p);
      const view = MirrorView.screen({
        game: gSz, me: teamA.members[0], team: teamA, state: {}, attrName: "Focus",
        sabotageAlert: "", costHint: () => "", onRender: () => {},
      });
      const dom = parseDoc(view.html);
      const slots = gSz.mirrorSetupSlots(teamA);
      const crew = gSz.mirrorCrew(teamA);
      const setupNamesAndStepsOk = dom.setupRows.length === slots.length &&
        slots.every((sl, i) => {
          const rowText = dom.setupRows[i].textContent;
          return rowText.includes(sl.name) && rowText.includes("All 5 steps");
        });
      const danceNamesOk = dom.danceRows.length === crew.danceIds.length &&
        crew.danceIds.every((pid, i) => {
          const pl = teamA.members.find(m => m.id === pid);
          return pl && dom.danceRows[i].textContent.includes(pl.name);
        });
      splitResults[sz] = {
        phase: gSz.mirrorPhase(),
        setupCount: dom.setupRows.length,
        danceCount: dom.danceRows.length,
        slotSteps: slots.map(s => s.steps.join("+")),
        setupNamesAndStepsOk,
        danceNamesOk,
        clean: !LEAK_RE.test(dom.text) && !/(^|[^a-z])bots?([^a-z]|$)/i.test(dom.text) && dom.flags.every(f => f !== "OK"),
      };
    }

    // 3. Stuck and Idle teammates left out of lobby & reveal; boardStatus() shown (Active, At risk, Glitching)
    let fNow = 4000000;
    const fTeam = makeTeam(1, 5, { allHumans: true });
    const [pMe, pStuck, pIdle, pRisk, pGlitch] = fTeam.members;
    const fBotB = new EP.Team({ id: 2, name: "Unit 2", members: [0, 1, 2].map(i => EP.Bots.makePlayer(21 + i, "BotM_" + i, "coop")) });
    const fBotC = new EP.Team({ id: 3, name: "Unit 3", members: [0, 1, 2].map(i => EP.Bots.makePlayer(31 + i, "BotN_" + i, "contra")) });
    const gFilter = new EP.Game({ teams: [fTeam, fBotB, fBotC], rng: EP.Rng.seeded(404), clock: () => fNow, hooks: EP.Bots.hooks });
    advanceToLv3Trial(gFilter, () => {
      pStuck.glitches = 2;
      pIdle.idle = true;
      pRisk.setAttrsForTest({ focus: 1, collab: 5, initiative: 5, grit: 5, composure: 5 });
      pRisk.hearts.empty();
      pGlitch.setAttrsForTest({ focus: -1, collab: 5, initiative: 5, grit: 5, composure: 5 });
    });
    gFilter.start();
    const lobbyDom = parseDoc(MirrorView.screen({
      game: gFilter, me: pMe, team: fTeam, state: {}, attrName: "Focus",
      sabotageAlert: "", costHint: () => "", onRender: () => {},
    }).html);
    const lobbyExcludesInactive = !!lobbyDom.signalBtn &&
      lobbyDom.lobbyMates.length === 2 &&
      !lobbyDom.text.includes(pStuck.name) &&
      !lobbyDom.text.includes(pIdle.name) &&
      lobbyDom.text.includes(pRisk.name) &&
      lobbyDom.text.includes(pGlitch.name) &&
      lobbyDom.flags.includes("Active") &&
      lobbyDom.flags.includes("At risk") &&
      lobbyDom.flags.includes("Glitching") &&
      lobbyDom.flags.every(f => f !== "OK") &&
      !LEAK_RE.test(lobbyDom.text);

    fNow += 16000;
    gFilter.tick();
    gFilter.mirrorConnect(pMe);
    gFilter.mirrorConnect(pRisk);
    gFilter.mirrorConnect(pGlitch);
    const revealFilterDom = parseDoc(MirrorView.screen({
      game: gFilter, me: pMe, team: fTeam, state: {}, attrName: "Focus",
      sabotageAlert: "", costHint: () => "", onRender: () => {},
    }).html);
    const revealExcludesInactive = gFilter.mirrorPhase() === "reveal" &&
      revealFilterDom.setupRows.length === 2 &&
      revealFilterDom.danceRows.length === 1 &&
      !revealFilterDom.text.includes(pStuck.name) &&
      !revealFilterDom.text.includes(pIdle.name) &&
      revealFilterDom.flags.includes("Active") &&
      revealFilterDom.flags.includes("At risk") &&
      revealFilterDom.flags.includes("Glitching") &&
      revealFilterDom.flags.every(f => f !== "OK") &&
      !LEAK_RE.test(revealFilterDom.text);

    // 4. Stuck ME gets no signal-grab tile and is excluded from lobby & reveal
    let msNow = 5000000;
    const msTeam = makeTeam(1, 4, { allHumans: true });
    const msMe = msTeam.members[0];
    const msBotB = new EP.Team({ id: 2, name: "Unit 2", members: [0, 1, 2].map(i => EP.Bots.makePlayer(21 + i, "BotP_" + i, "coop")) });
    const msBotC = new EP.Team({ id: 3, name: "Unit 3", members: [0, 1, 2].map(i => EP.Bots.makePlayer(31 + i, "BotQ_" + i, "indep")) });
    const gMeStuck = new EP.Game({ teams: [msTeam, msBotB, msBotC], rng: EP.Rng.seeded(505), clock: () => msNow, hooks: EP.Bots.hooks });
    advanceToLv3Trial(gMeStuck, () => { msMe.glitches = 2; });
    gMeStuck.start();
    const meStuckLobbyDom = parseDoc(MirrorView.screen({
      game: gMeStuck, me: msMe, team: msTeam, state: {}, attrName: "Focus",
      sabotageAlert: "", costHint: () => "", onRender: () => {},
    }).html);
    const meStuckLobbyOk = !meStuckLobbyDom.signalBtn &&
      !!meStuckLobbyDom.inactiveNotice &&
      meStuckLobbyDom.flags.includes("Stuck") &&
      meStuckLobbyDom.lobbyMates.length === 3 &&
      !meStuckLobbyDom.lobbyMates.some(el => el.textContent.includes(msMe.name)) &&
      !LEAK_RE.test(meStuckLobbyDom.text);
    msNow += 16000;
    gMeStuck.tick();
    for (const p of msTeam.members.slice(1)) gMeStuck.mirrorConnect(p);
    const meStuckRevealDom = parseDoc(MirrorView.screen({
      game: gMeStuck, me: msMe, team: msTeam, state: {}, attrName: "Focus",
      sabotageAlert: "", costHint: () => "", onRender: () => {},
    }).html);
    const meStuckRevealOk = gMeStuck.mirrorPhase() === "reveal" &&
      meStuckRevealDom.setupRows.length === 2 &&
      meStuckRevealDom.danceRows.length === 1 &&
      !meStuckRevealDom.setupRows.some(el => el.textContent.includes(msMe.name)) &&
      !meStuckRevealDom.danceRows.some(el => el.textContent.includes(msMe.name)) &&
      meStuckRevealDom.text.includes("You are Stuck and not in the crews.") &&
      !LEAK_RE.test(meStuckRevealDom.text);

    return {
      stillOpenAt29,
      closedAt30,
      failRevealOk,
      soloFailOk,
      splitResults,
      lobbyExcludesInactive,
      revealExcludesInactive,
      meStuckLobbyOk,
      meStuckRevealOk,
    };
  })()`);

  check("Mirror lobby stays open before 30s and closes at 30s deadline", res.stillOpenAt29 && res.closedAt30);
  check("Lobby-failed team is shown plainly on Crew Reveal without leaks", res.failRevealOk);
  check("Solo team lobby fail at 30s deadline scores 0 and shows LOBBY FAILED plainly", res.soloFailOk);
  check(
    "Crew Reveal size 3 deals 2 Setup (each runs all 5 steps) and 1 Dance",
    res.splitResults[3].phase === "reveal" && res.splitResults[3].setupCount === 2 && res.splitResults[3].danceCount === 1 &&
      JSON.stringify(res.splitResults[3].slotSteps) === '["cables+sound+mic+deck+qa","cables+sound+mic+deck+qa"]' &&
      res.splitResults[3].setupNamesAndStepsOk && res.splitResults[3].danceNamesOk && res.splitResults[3].clean
  );
  check(
    "Crew Reveal size 4 deals 2 Setup (each runs all 5 steps) and 2 Dance",
    res.splitResults[4].phase === "reveal" && res.splitResults[4].setupCount === 2 && res.splitResults[4].danceCount === 2 &&
      JSON.stringify(res.splitResults[4].slotSteps) === '["cables+sound+mic+deck+qa","cables+sound+mic+deck+qa"]' &&
      res.splitResults[4].setupNamesAndStepsOk && res.splitResults[4].danceNamesOk && res.splitResults[4].clean
  );
  check(
    "Crew Reveal size 5 deals 3 Setup (each runs all 5 steps) and 2 Dance",
    res.splitResults[5].phase === "reveal" && res.splitResults[5].setupCount === 3 && res.splitResults[5].danceCount === 2 &&
      JSON.stringify(res.splitResults[5].slotSteps) === '["cables+sound+mic+deck+qa","cables+sound+mic+deck+qa","cables+sound+mic+deck+qa"]' &&
      res.splitResults[5].setupNamesAndStepsOk && res.splitResults[5].danceNamesOk && res.splitResults[5].clean
  );
  check("Stuck and Idle teammates are excluded from Mirror lobby and boardStatus() shows", res.lobbyExcludesInactive);
  check("Stuck and Idle teammates are excluded from Crew Reveal and boardStatus() shows", res.revealExcludesInactive);
  check("Stuck player sees no signal-grab tile and is excluded from lobby and Crew Reveal", res.meStuckLobbyOk && res.meStuckRevealOk);
}

async function mirrorStep6c1Cases() {
  const res = w.eval(`(() => {
    const LEAK_RE = /Cooperative|Independent|Contrarian|Secret path|Lifeline|Auditor|Exploit/i;
    const HARDCODED_TEAMS_RE = /Team Kestrel|Team Wren|Team Finch|Team Heron/i;

    const advanceToLv3Trial = (game, onOpenFloor) => {
      for (let round = 1; round <= 2; round++) {
        game.startNextRound();
        game.advance();
        game.advance();
        game.runTrial();
        game.endTrial();
        game.endGlitchReport();
        game.advance();
        game.advance();
        game.lockIn();
        game.advance();
        game.computeEarnings();
        game.placeAllRemaining();
        game.finishRound();
      }
      game.startNextRound();
      game.advance();
      if (onOpenFloor) onOpenFloor(game);
      game.advance();
    };

    const makeTeam = (tid, size, { allHumans = false, startId = tid * 10 + 1 } = {}) => {
      const members = [];
      for (let i = 0; i < size; i++) {
        members.push(new EP.Player({
          id: startId + i,
          name: "T" + tid + "P" + (i + 1),
          type: "coop",
          spend: EP.Bots.typicalSpend("coop"),
          isBot: !allHumans && i > 0,
        }));
      }
      return new EP.Team({ id: tid, name: "Unit " + tid, members });
    };

    const enterShowtime = (size, { allHumans = true, seed = 610 + size, onOpenFloor = null } = {}) => {
      let simNow = 7000000 + size * 10000;
      const t1 = makeTeam(1, size, { allHumans });
      const t2 = new EP.Team({ id: 2, name: "Unit 2", members: [0, 1, 2].map(i => EP.Bots.makePlayer(21 + i, "BotB_" + i, "coop")) });
      const t3 = new EP.Team({ id: 3, name: "Unit 3", members: [0, 1, 2].map(i => EP.Bots.makePlayer(31 + i, "BotC_" + i, "indep")) });
      const t4 = new EP.Team({ id: 4, name: "Unit 4", members: [0, 1, 2].map(i => EP.Bots.makePlayer(41 + i, "BotD_" + i, "contra")) });
      const game = new EP.Game({ teams: [t1, t2, t3, t4], rng: EP.Rng.seeded(seed), clock: () => simNow, hooks: EP.Bots.hooks });
      advanceToLv3Trial(game, onOpenFloor);
      game.start();
      simNow += 16000;
      game.tick();
      for (const p of t1.active()) game.mirrorConnect(p);
      simNow = game.timer.deadline;
      game.tick();
      return { game, team: t1, getNow: () => simNow, advanceMs: ms => { simNow += ms; game.tick(); } };
    };

    const mountView = (game, me, team, state = {}) => {
      const box = document.createElement("div");
      let curView = null;
      const renderMount = () => {
        if (curView && curView.cleanup) curView.cleanup();
        curView = MirrorView.screen({
          game, me, team, state, attrName: "Focus",
          sabotageAlert: "", costHint: () => "Cost hint", onRender: renderMount,
        });
        box.innerHTML = curView.html;
        if (curView.bind) curView.bind(box);
      };
      renderMount();
      return {
        box,
        state,
        render: renderMount,
        tick: () => { if (curView && curView.tick) curView.tick(); },
        cleanup: () => { if (curView && curView.cleanup) curView.cleanup(); },
        text: () => box.textContent || "",
        q: s => box.querySelector(s),
        qa: s => [...box.querySelectorAll(s)],
        flags: () => [...box.querySelectorAll(".flag")].map(el => el.textContent.trim()),
      };
    };

    // 1. Every Setup player sees their own first step at once; the checklist shows each player's progress
    const checkParallelStart = (size, expectedCount, onOpenFloor = null) => {
      const ctx = enterShowtime(size, { allHumans: true, onOpenFloor });
      const slots = ctx.game.mirrorSetupSlots(ctx.team);
      const views = slots.map(sl => mountView(ctx.game, ctx.team.members.find(p => p.id === sl.playerId), ctx.team));
      const allOwnFirstStep = views.every(v => !!v.q("#mirrorCablesStep") && !v.q("#mirrorWaitingView") && !v.q("#mirrorSoundStep"));
      const crewRowsOk = views.every(v => {
        const rows = v.qa("[data-crew-player]");
        return rows.length === slots.length && slots.every((sl, i) => rows[i].dataset.crewPlayer === String(sl.playerId) &&
          rows[i].textContent.includes(sl.name + " 0 of 5") && rows[i].dataset.crewState === "live");
      });
      const stepRowsOk = views.every(v => {
        const rows = v.qa("[data-setup-step]");
        return JSON.stringify(rows.map(r => r.dataset.setupStep)) === '["cables","sound","mic","deck","qa"]' &&
          rows[0].dataset.stepState === "live" && rows.slice(1).every(r => r.dataset.stepState === "waiting");
      });
      const text = views.map(v => v.text()).join(" ");
      return {
        ctx,
        views,
        slots,
        ok: slots.length === expectedCount &&
          allOwnFirstStep &&
          crewRowsOk &&
          stepRowsOk &&
          !HARDCODED_TEAMS_RE.test(text) &&
          !LEAK_RE.test(text) &&
          !/(^|[^a-z])bots?([^a-z]|$)/i.test(text) &&
          views.every(v => v.flags().every(f => f !== "OK")),
      };
    };

    const split1 = checkParallelStart(3, 1, g => {
      const m = g.teams[0].members;
      m[1].glitches = 2;
      m[2].glitches = 2;
    });
    const split1ZeroDancersOk = split1.views[0].text().includes("Dance Crew (0)");

    const split2 = checkParallelStart(4, 2);
    const split2DanceOk = split2.views[0].text().includes("Dance Crew (2)");

    const split3 = checkParallelStart(5, 3);
    const { game: g3, team: team3 } = split3.ctx;
    const slots3 = split3.slots;
    const s0 = team3.members.find(p => p.id === slots3[0].playerId);
    const s1 = team3.members.find(p => p.id === slots3[1].playerId);
    const s2 = team3.members.find(p => p.id === slots3[2].playerId);
    const d0 = team3.members.find(p => g3.mirrorRole(p) === "dance");
    const [v0, v1, v2] = split3.views;
    const runOf = p => g3.mirrorSetupTeam(team3).runs.find(r => r.playerId === p.id);
    const stepOf = p => g3.mirrorSetupView(p).currentStep;
    const crewRow = (v, p) => v.q('[data-crew-player="' + p.id + '"]');

    // 2. Cables: each Setup player gets their own rack at once (no waiting view)
    const cablesOwnGateOk = [v0, v1, v2].every(v => !!v.q("#mirrorCablesStep") && !v.q("#mirrorWaitingView")) &&
      v0.qa("[data-cable-port]").every(btn => !HARDCODED_TEAMS_RE.test(btn.textContent));

    // 3. Cables miss (spark) costs that player 3; the team penalty is the average across Setup players
    const attBeforeSpark = g3.mirrorAttention(team3);
    v0.q('[data-cable-port="HDMI"]').click();
    const attAfterSpark = g3.mirrorAttention(team3);
    const cablesMissOk = runOf(s0).cables.sparks === 1 &&
      runOf(s0).penalties === 3 &&
      runOf(s1).penalties === 0 &&
      g3.mirrorSetupTeam(team3).penalties === 1 &&
      attAfterSpark < attBeforeSpark &&
      v0.q("#mirrorMsg").textContent.includes("Spark") &&
      v0.q("#mirrorMsg").textContent.includes("3");

    // One action on a Setup player's own current step, through their own screen
    const signedIdx = EP.MirrorData.files.findIndex(f => f.correct);
    const actOnce = (p, v) => {
      const step = stepOf(p);
      if (step === "cables") {
        const inFrame = v.q('[data-cable-item][data-in-frame="1"]');
        const btn = inFrame ? v.q('[data-cable-port="' + inFrame.dataset.cableItem + '"]') : null;
        if (btn && !btn.disabled) btn.click();
        else v.tick();
      } else if (step === "sound") {
        const lvl = Number((v.q("#soundVal") || {}).textContent || 45);
        if (lvl < 74) v.q('[data-sound-gain="' + (lvl <= 68 ? "10" : "5") + '"]').click();
        else if (lvl > 85) v.q('[data-sound-gain="-10"]').click();
        split3.ctx.advanceMs(250);
        v.tick();
      } else if (step === "mic") {
        if (g3.mirrorSetupView(p).mic.flashing) {
          split3.ctx.advanceMs(250);
          v.tick();
        } else {
          v.render();
          const r = runOf(p);
          v.q('[data-mic="' + r.mic.sequence[r.mic.index] + '"]').click();
        }
      } else if (step === "deck") {
        v.render();
        v.q('[data-file="' + signedIdx + '"]').click();
      } else if (step === "qa") {
        v.render();
        const r = runOf(p);
        const item = EP.MirrorData.qaItems[r.qa.order[r.qa.index]];
        v.q('[data-qa="' + item.correctIndex + '"]').click();
      }
      return step;
    };
    const playUntilDone = (p, v, limit = 600) => {
      for (let k = 0; k < limit; k++) {
        const step = stepOf(p);
        if (!EP.MirrorData.setupSteps.includes(step)) break;
        actOnce(p, v);
      }
    };
    const playStep = (p, v, step) => {
      for (let k = 0; k < 600 && stepOf(p) === step; k++) actOnce(p, v);
    };

    // Cables hits: s0 moves on to Sound while s1 is still on their own Cables; s1's checklist shows "1 of 5" for s0
    playStep(s0, v0, "cables");
    v1.tick();
    const cablesDoneFrameOk = runOf(s0).completedSteps.includes("cables") &&
      stepOf(s0) === "sound" &&
      v0.q('[data-setup-step="cables"]').dataset.stepState === "done" &&
      v0.q('[data-setup-step="sound"]').dataset.stepState === "live" &&
      !v0.q("#mirrorCablesStep") &&
      !!v0.q("#mirrorSoundStep") &&
      stepOf(s1) === "cables" &&
      !!v1.q("#mirrorCablesStep") &&
      !v1.q("#mirrorWaitingView") &&
      v1.q('[data-setup-step="cables"]').dataset.stepState === "live" &&
      !!crewRow(v1, s0) && crewRow(v1, s0).textContent.includes(s0.name + " 1 of 5") &&
      crewRow(v1, s1).textContent.includes(s1.name + " 0 of 5");

    // 4. Sound feedback miss + 3s hold hit on s0's own copy
    for (let k = 0; k < 10; k++) {
      if (runOf(s0).sound.feedbacks >= 1) break;
      v0.q('[data-sound-gain="10"]').click();
    }
    const soundMissOk = runOf(s0).sound.feedbacks === 1 &&
      runOf(s0).penalties === 7 &&
      Math.abs(g3.mirrorSetupTeam(team3).penalties - 7 / 3) < 1e-9 &&
      v0.q("#soundVal").textContent === "45" &&
      v0.q("#holdN").textContent.includes("0.0s") &&
      v0.q("#mirrorMsg").textContent.includes("FEEDBACK") &&
      v0.q("#mirrorMsg").textContent.includes("4");

    playStep(s0, v0, "sound");
    v0.render();
    v1.render();
    const soundDoneOk = runOf(s0).sound.locked === true &&
      runOf(s0).completedSteps.includes("sound") &&
      stepOf(s0) === "mic" &&
      !v0.q("#mirrorSoundStep") &&
      !!v0.q("#mirrorMicStep") &&
      !v0.q("#mirrorWaitingView") &&
      v0.q('[data-setup-step="sound"]').dataset.stepState === "done" &&
      v0.q('[data-setup-step="mic"]').dataset.stepState === "live" &&
      crewRow(v1, s0).textContent.includes(s0.name + " 2 of 5") &&
      !!v1.q("#mirrorCablesStep");

    // Dance Crew sees Step 6d rhythm lane during showtime, plus the crew checklist
    const vDance = mountView(g3, d0, team3);
    const danceLaneMountedOk = !!vDance.q("#mirrorDancePanel") &&
      !!vDance.q("#lane") &&
      !vDance.q("#mirrorDancePlaceholder") &&
      !!vDance.q("#attnBar") &&
      !!vDance.q("#mirrorSetupFrame") &&
      vDance.qa("[data-crew-player]").length === 3 &&
      !vDance.q("#mirrorCablesStep") &&
      !vDance.q("#mirrorSoundStep") &&
      !vDance.q("#mirrorMicStep") &&
      !vDance.q("#mirrorDeckStep") &&
      !vDance.q("#mirrorQaStep") &&
      !vDance.q("#mirrorWrapUpStep") &&
      !LEAK_RE.test(vDance.text()) &&
      !/(^|[^a-z])bots?([^a-z]|$)/i.test(vDance.text()) &&
      vDance.flags().every(f => f !== "OK");
    vDance.cleanup();

    // 5. s0 finishes all 5 steps first and waits (no Wrap up yet); then s1 and s2 finish; Wrap up shows for all three
    playStep(s0, v0, "mic");
    const deckStepOk = stepOf(s0) === "deck" && (v0.render(), !!v0.q("#mirrorDeckStep"));
    playUntilDone(s0, v0);
    v0.render();
    const waitText = (v0.q("#mirrorWaitingView") || {}).textContent || "";
    const firstDoneWaitsOk = stepOf(s0) === "waiting" &&
      !!v0.q("#mirrorWaitingView") &&
      !v0.q("#wrapUp") &&
      waitText.includes(s1.name) &&
      waitText.includes(s2.name) &&
      crewRow(v0, s0).dataset.crewState === "done" &&
      crewRow(v0, s0).textContent.includes(s0.name + " 5 of 5") &&
      g3.mirrorSetupTeam(team3).allDone === false &&
      !v0.q('[data-setup-step="wrapUp"]');
    const refusedEarly = g3.mirrorWrapUp(s0);
    const earlyWrapRefusedOk = !refusedEarly.ok && !g3.didRun("runTrial");
    for (let k = 0; k < 1200; k++) {
      const a = EP.MirrorData.setupSteps.includes(stepOf(s1));
      const b = EP.MirrorData.setupSteps.includes(stepOf(s2));
      if (!a && !b) break;
      if (a) actOnce(s1, v1);
      if (b) actOnce(s2, v2);
    }
    [v0, v1, v2].forEach(v => v.render());
    const wrapForAllOk = [s0, s1, s2].every(p => stepOf(p) === "wrapUp") &&
      [v0, v1, v2].every(v => !!v.q("#mirrorWrapUpStep") && !!v.q("#wrapUp") &&
        v.q('[data-setup-step="wrapUp"]').dataset.stepState === "live" &&
        v.qa("[data-crew-player]").every(row => row.dataset.crewState === "done"));
    v1.q("#wrapUp").click(); // first press ends the trial
    const firstPressEndsOk = g3.didRun("runTrial") &&
      /Score [0-9]+ of 7/.test(v1.text()) &&
      !LEAK_RE.test(v1.text()) &&
      !/(^|[^a-z])bots?([^a-z]|$)/i.test(v1.text());

    // 6. A bot on the Setup Crew runs its own steps in parallel; the human is never blocked; a hiccup shows its cost
    let botCase = null;
    for (let seed = 1; seed <= 80; seed++) {
      const ctx = enterShowtime(4, { allHumans: false, seed });
      const st0 = ctx.game.mirrorSetupTeam(ctx.team);
      const human = ctx.team.members[0];
      const botSlot = st0 ? st0.slots.find(s => s.playerId !== human.id) : null;
      if (!st0 || st0.slots.length < 2 || !botSlot || !st0.slots.some(s => s.playerId === human.id)) continue;
      const probeGame = EP.Game.fromJSON(ctx.game.toJSON(), { clock: ctx.getNow, hooks: EP.Bots.hooks });
      ctx.advanceMs(4000);
      const stAt4 = ctx.game.mirrorSetupTeam(ctx.team);
      const botRunAt4 = stAt4.runs.find(r => r.playerId === botSlot.playerId);
      if (botRunAt4 && botRunAt4.completedSteps.includes("cables") && botRunAt4.botHiccups >= 1) {
        // Rewind to t=1s using probeGame so we can mount the screen before t=4s and observe live tick()
        let pNow = ctx.getNow() - 4000;
        const pTeam = probeGame.teams[0];
        const pHuman = pTeam.members[0];
        probeGame._timer.clock = () => pNow;
        pNow += 1000;
        probeGame.tick();
        const vBot = mountView(probeGame, pHuman, pTeam);
        const botRow = () => vBot.q('[data-crew-player="' + botSlot.playerId + '"]');
        const beforeOk = !!vBot.q("#mirrorCablesStep") &&
          !vBot.q("#mirrorWaitingView") &&
          !!botRow() && botRow().textContent.includes(botSlot.name + " 0 of 5") &&
          !vBot.q("#mirrorSetupHiccups") &&
          !/(^|[^a-z])bots?([^a-z]|$)/i.test(vBot.text());
        pNow += 3000;
        probeGame.tick();
        vBot.tick();
        const stAfterBot = probeGame.mirrorSetupTeam(pTeam);
        const botRun = stAfterBot.runs.find(r => r.playerId === botSlot.playerId);
        const botCrew = stAfterBot.crew.find(c => c.playerId === botSlot.playerId);
        const botText = vBot.text();
        const hiccupEl = vBot.q("#mirrorSetupHiccups");
        botCase = {
          beforeOk,
          stepAdvanced: botRun.completedSteps.includes("cables") && botCrew.currentStep === "sound",
          hiccupInRules: stAfterBot.botHiccups === 1 && botRun.penalties === 3 &&
            Math.abs(stAfterBot.penalties - 3 / stAfterBot.runs.length) < 1e-9,
          humanNotBlocked: !!vBot.q("#mirrorCablesStep") && !vBot.q("#mirrorWaitingView"),
          frameUpdated: !!botRow() && botRow().textContent.includes(botSlot.name + " 1 of 5"),
          hiccupCostShown: !!hiccupEl && hiccupEl.textContent.includes("3"),
          noBotWordOrLeaks: !/(^|[^a-z])bots?([^a-z]|$)/i.test(botText) && !LEAK_RE.test(botText) && vBot.flags().every(f => f !== "OK"),
        };
        break;
      }
    }

    return {
      split1Ok: split1.ok && split1ZeroDancersOk,
      split2Ok: split2.ok && split2DanceOk,
      split3Ok: split3.ok,
      cablesOwnGateOk,
      cablesMissOk,
      cablesDoneFrameOk,
      soundMissOk,
      soundDoneOk,
      danceLaneMountedOk,
      deckStepOk,
      firstDoneWaitsOk,
      earlyWrapRefusedOk,
      wrapForAllOk,
      firstPressEndsOk,
      botCase,
    };
  })()`);

  check("Every Setup player (1 Setup player) sees their own first step at once and the crew checklist, without leaks or hardcoded teams", res.split1Ok);
  check("Every Setup player (2 Setup players) sees their own first step at once and the crew checklist, without leaks or hardcoded teams", res.split2Ok);
  check("Every Setup player (3 Setup players) sees their own first step at once and the crew checklist, without leaks or hardcoded teams", res.split3Ok);
  check("Cables screen shows for every Setup player at once (no waiting view)", res.cablesOwnGateOk);
  check("Cables miss costs that player 3 and the team penalty is the average", res.cablesMissOk);
  check("Cables hits move that player to Sound while teammates stay on their own Cables; checklist shows each player's progress", res.cablesDoneFrameOk);
  check("Sound feedback miss reports penalty to rules and resets hold timer", res.soundMissOk);
  check("Sound 3s hold locks that player's sound and moves them to Mic; teammates' checklist shows 2 of 5", res.soundDoneOk);
  check("Dance Crew player sees Step 6d rhythm lane and the crew checklist during showtime without leaks", res.danceLaneMountedOk);
  check("A Setup player who finishes first waits with no Wrap up; Wrap up shows for every Setup player once all are done", res.deckStepOk && res.firstDoneWaitsOk && res.earlyWrapRefusedOk && res.wrapForAllOk);
  check("The first Wrap up press ends the presentation", res.firstPressEndsOk);
  check(
    "Bot on the Setup Crew runs its steps in parallel, never blocks the human, and its hiccup shows its cost without bot tag",
    !!res.botCase && res.botCase.beforeOk && res.botCase.stepAdvanced && res.botCase.hiccupInRules &&
      res.botCase.humanNotBlocked && res.botCase.frameUpdated && res.botCase.hiccupCostShown && res.botCase.noBotWordOrLeaks
  );
}

async function mirrorStep6c2Cases() {
  const res = w.eval(`(() => {
    const LEAK_RE = /Cooperative|Independent|Contrarian|Secret path|Lifeline|Auditor|Exploit/i;
    const HARDCODED_TEAMS_RE = /Team Kestrel|Team Wren|Team Finch|Team Heron/i;

    const advanceToLv3Trial = (game, onOpenFloor) => {
      for (let round = 1; round <= 2; round++) {
        game.startNextRound();
        game.advance();
        game.advance();
        game.runTrial();
        game.endTrial();
        game.endGlitchReport();
        game.advance();
        game.advance();
        game.lockIn();
        game.advance();
        game.computeEarnings();
        game.placeAllRemaining();
        game.finishRound();
      }
      game.startNextRound();
      game.advance();
      if (onOpenFloor) onOpenFloor(game);
      game.advance();
    };

    const finishLv3Round = game => {
      game.endTrial();
      game.endGlitchReport();
      game.advance();
      game.advance();
      game.lockIn();
      game.advance();
      game.computeEarnings();
      game.placeAllRemaining();
      game.finishRound();
    };

    const makeTeam = (tid, size, { allHumans = false, startId = tid * 10 + 1 } = {}) => {
      const members = [];
      for (let i = 0; i < size; i++) {
        members.push(new EP.Player({
          id: startId + i,
          name: "T" + tid + "P" + (i + 1),
          type: "coop",
          spend: EP.Bots.typicalSpend("coop"),
          isBot: !allHumans && i > 0,
        }));
      }
      return new EP.Team({ id: tid, name: "Unit " + tid, members });
    };

    const enterShowtime = (size, { allHumans = true, seed = 620 + size, onOpenFloor = null } = {}) => {
      let simNow = 8000000 + size * 10000;
      const t1 = makeTeam(1, size, { allHumans });
      const t2 = new EP.Team({ id: 2, name: "Unit 2", members: [0, 1, 2].map(i => EP.Bots.makePlayer(21 + i, "BotB_" + i, "coop")) });
      const t3 = new EP.Team({ id: 3, name: "Unit 3", members: [0, 1, 2].map(i => EP.Bots.makePlayer(31 + i, "BotC_" + i, "indep")) });
      const t4 = new EP.Team({ id: 4, name: "Unit 4", members: [0, 1, 2].map(i => EP.Bots.makePlayer(41 + i, "BotD_" + i, "contra")) });
      const game = new EP.Game({ teams: [t1, t2, t3, t4], rng: EP.Rng.seeded(seed), clock: () => simNow, hooks: EP.Bots.hooks });
      advanceToLv3Trial(game, onOpenFloor);
      game.start();
      simNow += 16000;
      game.tick();
      for (const p of t1.active()) game.mirrorConnect(p);
      simNow = game.timer.deadline;
      game.tick();
      return { game, team: t1, getNow: () => simNow, advanceMs: ms => { simNow += ms; game.tick(); } };
    };

    const mountView = (game, me, team, state = {}) => {
      const box = document.createElement("div");
      let curView = null;
      const renderMount = () => {
        if (curView && curView.cleanup) curView.cleanup();
        curView = MirrorView.screen({
          game, me, team, state, attrName: "Focus",
          sabotageAlert: "", costHint: () => "Cost hint", onRender: renderMount,
        });
        box.innerHTML = curView.html;
        if (curView.bind) curView.bind(box);
      };
      renderMount();
      return {
        box,
        state,
        render: renderMount,
        tick: () => { if (curView && curView.tick) curView.tick(); },
        cleanup: () => { if (curView && curView.cleanup) curView.cleanup(); },
        text: () => box.textContent || "",
        q: s => box.querySelector(s),
        qa: s => [...box.querySelectorAll(s)],
        flags: () => [...box.querySelectorAll(".flag")].map(el => el.textContent.trim()),
      };
    };

    // Every Setup player has their own copy of the 5 steps. These helpers read and play one player's own run.
    const runFor = (game, team, p) => game.mirrorSetupTeam(team).runs.find(r => r.playerId === p.id);
    const stepFor = (game, p) => game.mirrorSetupView(p).currentStep;
    const signedIdx = EP.MirrorData.files.findIndex(f => f.correct);

    const passCablesAndSoundViaRules = (game, p) => {
      for (const port of EP.MirrorData.ports) game.mirrorCableHit(p, port);
      game.mirrorSoundHeld(p);
    };

    const passMicDeckQaViaRules = (game, team, p, advance) => {
      for (let guard = 0; guard < 200 && stepFor(game, p) === "mic"; guard++) {
        if (game.mirrorSetupView(p).mic.flashing) { advance(250); continue; }
        const r = runFor(game, team, p);
        game.mirrorMicTap(p, r.mic.sequence[r.mic.index]);
      }
      if (stepFor(game, p) === "deck") game.mirrorPickFile(p, signedIdx);
      for (let guard = 0; guard < 5 && stepFor(game, p) === "qa"; guard++) {
        const r = runFor(game, team, p);
        game.mirrorAnswerQa(p, EP.MirrorData.qaItems[r.qa.order[r.qa.index]].correctIndex);
      }
    };

    const driveMicClean = (game, team, p, view, advanceMs) => {
      for (let guard = 0; guard < 120; guard++) {
        if (stepFor(game, p) !== "mic") break;
        for (let t = 0; t < 25; t++) {
          const disp = view.q("#micSeqDisp");
          if (disp && disp.dataset.flashing === "0") break;
          advanceMs(250);
          view.tick();
        }
        const cur = runFor(game, team, p);
        view.q('[data-mic="' + cur.mic.sequence[cur.mic.index] + '"]').click();
      }
    };

    // One action on a Setup player's own current step, through their own screen
    const actOnce = (game, team, advanceMs, p, v, ownClock = true) => {
      const advance = ms => { if (ownClock) advanceMs(ms); };
      const step = stepFor(game, p);
      if (step === "cables") {
        const inFrame = v.q('[data-cable-item][data-in-frame="1"]');
        const btn = inFrame ? v.q('[data-cable-port="' + inFrame.dataset.cableItem + '"]') : null;
        if (btn && !btn.disabled) btn.click();
        else v.tick();
      } else if (step === "sound") {
        const lvl = Number((v.q("#soundVal") || {}).textContent || 45);
        if (lvl < 74) v.q('[data-sound-gain="' + (lvl <= 68 ? "10" : "5") + '"]').click();
        else if (lvl > 85) v.q('[data-sound-gain="-10"]').click();
        advance(250);
        v.tick();
      } else if (step === "mic") {
        if (game.mirrorSetupView(p).mic.flashing) {
          advance(250);
          v.tick();
        } else {
          v.render();
          const r = runFor(game, team, p);
          v.q('[data-mic="' + r.mic.sequence[r.mic.index] + '"]').click();
        }
      } else if (step === "deck") {
        v.render();
        v.q('[data-file="' + signedIdx + '"]').click();
      } else if (step === "qa") {
        v.render();
        const r = runFor(game, team, p);
        v.q('[data-qa="' + EP.MirrorData.qaItems[r.qa.order[r.qa.index]].correctIndex + '"]').click();
      }
    };

    // 1. Seeded content determinism (same seed -> identical mic sequence, deck order & reshuffle, Q&A question & options)
    const ctxA = enterShowtime(4, { allHumans: true, seed: 777 });
    const ctxB = enterShowtime(4, { allHumans: true, seed: 777 });
    const slot0A = ctxA.team.members.find(p => p.id === ctxA.game.mirrorSetupSlots(ctxA.team)[0].playerId);
    const slot0B = ctxB.team.members.find(p => p.id === ctxB.game.mirrorSetupSlots(ctxB.team)[0].playerId);
    passCablesAndSoundViaRules(ctxA.game, slot0A);
    passCablesAndSoundViaRules(ctxB.game, slot0B);
    const vMicA = mountView(ctxA.game, slot0A, ctxA.team);
    const vMicB = mountView(ctxB.game, slot0B, ctxB.team);
    const stMicA = runFor(ctxA.game, ctxA.team, slot0A);
    const stMicB = runFor(ctxB.game, ctxB.team, slot0B);
    const seededMicMatchOk = vMicA.q("#micSeqDisp").textContent === vMicB.q("#micSeqDisp").textContent &&
      vMicA.q("#micSeqDisp").textContent === stMicA.mic.sequence.join(" · ") &&
      JSON.stringify(stMicA.mic.sequence) === JSON.stringify(stMicB.mic.sequence);

    driveMicClean(ctxA.game, ctxA.team, slot0A, vMicA, ctxA.advanceMs);
    driveMicClean(ctxB.game, ctxB.team, slot0B, vMicB, ctxB.advanceMs);

    const vDeckA = mountView(ctxA.game, slot0A, ctxA.team);
    const vDeckB = mountView(ctxB.game, slot0B, ctxB.team);
    const domOrderA0 = vDeckA.qa("[data-file]").map(b => Number(b.dataset.file));
    const domOrderB0 = vDeckB.qa("[data-file]").map(b => Number(b.dataset.file));
    const stDeckA0 = runFor(ctxA.game, ctxA.team, slot0A);
    const stDeckB0 = runFor(ctxB.game, ctxB.team, slot0B);
    const deckInitialMatchOk = domOrderA0.length === EP.MirrorData.files.length &&
      JSON.stringify(domOrderA0) === JSON.stringify(domOrderB0) &&
      JSON.stringify(domOrderA0) === JSON.stringify(stDeckA0.deck.fileOrder) &&
      JSON.stringify(stDeckA0.deck.fileOrder) === JSON.stringify(stDeckB0.deck.fileOrder) &&
      vDeckA.qa("[data-file]").every((b, idx) => b.textContent === EP.MirrorData.files[domOrderA0[idx]].name);

    for (let t = 0; t < EP.MirrorData.deck.reshuffleTicks; t++) {
      ctxA.advanceMs(250);
      vDeckA.tick();
      ctxB.advanceMs(250);
      vDeckB.tick();
    }
    const domOrderA1 = vDeckA.qa("[data-file]").map(b => Number(b.dataset.file));
    const domOrderB1 = vDeckB.qa("[data-file]").map(b => Number(b.dataset.file));
    const stDeckA1 = runFor(ctxA.game, ctxA.team, slot0A);
    const deckReshuffleMatchOk = stDeckA1.deck.reshuffles === 1 &&
      JSON.stringify(domOrderA1) === JSON.stringify(domOrderB1) &&
      JSON.stringify(domOrderA1) === JSON.stringify(stDeckA1.deck.fileOrder);

    vDeckA.q('[data-file="' + signedIdx + '"]').click();
    vDeckB.q('[data-file="' + signedIdx + '"]').click();
    const stQaA = runFor(ctxA.game, ctxA.team, slot0A);
    const stQaB = runFor(ctxB.game, ctxB.team, slot0B);
    const qaItem0 = EP.MirrorData.qaItems[stQaA.qa.order[0]];
    const qaMatchOk = JSON.stringify(stQaA.qa.order) === JSON.stringify(stQaB.qa.order) &&
      vDeckA.q("#qaQuestion").textContent === vDeckB.q("#qaQuestion").textContent &&
      vDeckA.q("#qaQuestion").textContent === qaItem0.question &&
      JSON.stringify(vDeckA.qa("[data-qa]").map(b => b.querySelector("span:last-child").textContent)) ===
        JSON.stringify(qaItem0.options);
    const seededContentOk = seededMicMatchOk && deckInitialMatchOk && deckReshuffleMatchOk && qaMatchOk;

    // 2. Detailed Mic, Deck, Q&A behavior on one Setup player of a 3-Setup team (own copy, averaged penalties, timers)
    const ctx3 = enterShowtime(5, { allHumans: true, seed: 825 });
    const g3 = ctx3.game, team3 = ctx3.team;
    g3.hooks = {};
    for (const p of team3.members) {
      if (g3.mirrorRole(p) === "dance") p.idle = true;
    }
    const slots3 = g3.mirrorSetupSlots(team3);
    const s0 = team3.members.find(p => p.id === slots3[0].playerId);
    const s1 = team3.members.find(p => p.id === slots3[1].playerId);
    const s2 = team3.members.find(p => p.id === slots3[2].playerId);
    const d0 = team3.members.find(p => g3.mirrorRole(p) === "dance");
    const run1 = () => runFor(g3, team3, s1);
    const crewRow = (v, p) => v.q('[data-crew-player="' + p.id + '"]');
    const nSetup = slots3.length;
    passCablesAndSoundViaRules(g3, s1);

    const v0 = mountView(g3, s0, team3);
    const v1 = mountView(g3, s1, team3);
    const v2 = mountView(g3, s2, team3);
    const vD = mountView(g3, d0, team3);

    // s1 is on their own Mic while s0 and s2 are still on their own Cables (nobody waits)
    const micOwnerGateOk = !!v1.q("#mirrorMicStep") && !v1.q("#mirrorWaitingView") &&
      !v0.q("#mirrorMicStep") && !!v0.q("#mirrorCablesStep") && !v0.q("#mirrorWaitingView") &&
      !v2.q("#mirrorMicStep") && !!v2.q("#mirrorCablesStep") && !v2.q("#mirrorWaitingView") &&
      crewRow(v0, s1).textContent.includes(s1.name + " 2 of 5") && crewRow(v0, s1).textContent.includes("Mic") &&
      !!vD.q("#mirrorDancePanel") && !!vD.q("#lane") && !vD.q("#mirrorMicStep");
    vD.cleanup();

    // Flash lasts 9 ticks on round 1, then hides behind ? and enables buttons
    const seqR0 = run1().mic.sequence;
    const micFlashInitialOk = v1.q("#micSeqDisp").dataset.flashing === "1" &&
      v1.q("#micSeqDisp").textContent === seqR0.join(" · ") &&
      v1.qa("[data-mic]").every(b => b.disabled);
    for (let t = 0; t < EP.MirrorData.mic.flashRound1Ticks - 1; t++) { ctx3.advanceMs(250); v1.tick(); }
    const stillFlashingAt8 = v1.q("#micSeqDisp").dataset.flashing === "1" && v1.qa("[data-mic]").every(b => b.disabled);
    ctx3.advanceMs(250);
    v1.tick();
    const micHiddenAt9Ok = v1.q("#micSeqDisp").dataset.flashing === "0" &&
      v1.q("#micSeqDisp").textContent.includes("?") &&
      v1.qa("[data-mic]").every(b => !b.disabled);

    // Deliberate wrong mic tap (-4 on s1's run, team penalty is the average, flashes new sequence for 6 + 3 = 9 ticks)
    const wrongMicNum = (seqR0[0] % EP.MirrorData.mic.count) + 1;
    const attBeforeMicMiss = g3.mirrorAttention(team3);
    v1.q('[data-mic="' + wrongMicNum + '"]').click();
    const attAfterMicMiss = g3.mirrorAttention(team3);
    const micWrongOk = run1().mic.wrongs === 1 &&
      run1().penalties === EP.MirrorData.mic.wrongPenalty &&
      Math.abs(g3.mirrorSetupTeam(team3).penalties - EP.MirrorData.mic.wrongPenalty / nSetup) < 1e-9 &&
      Math.abs(attAfterMicMiss - (attBeforeMicMiss - EP.MirrorData.mic.wrongPenalty / nSetup)) < 1e-9 &&
      v1.q("#attnPct").textContent === Math.round(attAfterMicMiss) + "%" &&
      v1.q("#micSeqDisp").dataset.flashing === "1" &&
      v1.qa("[data-mic]").every(b => b.disabled) &&
      v1.q("#mirrorMsg").textContent.includes("Feedback squeal") &&
      v1.q("#mirrorMsg").textContent.includes("4");

    // Retry flash duration is 6 + len (9 ticks)
    for (let t = 0; t < EP.MirrorData.mic.flashBaseTicks + 3 - 1; t++) { ctx3.advanceMs(250); v1.tick(); }
    const retryStillFlashing = v1.q("#micSeqDisp").dataset.flashing === "1";
    ctx3.advanceMs(250);
    v1.tick();
    const retryHiddenOk = v1.q("#micSeqDisp").dataset.flashing === "0";

    // Right first tap marks .done and updates s1's progress
    const seqRetry = run1().mic.sequence;
    v1.q('[data-mic="' + seqRetry[0] + '"]').click();
    const micHitAndWaitOk = run1().mic.index === 1 &&
      v1.q('[data-mic="' + seqRetry[0] + '"]').classList.contains("done") &&
      v1.q("#micProgress").textContent.includes("1 of 3");

    // Complete remaining mic rounds (lengths 3, 4, 5); s1 moves to Deck, teammates stay on their own Cables
    driveMicClean(g3, team3, s1, v1, ctx3.advanceMs);
    v0.render();
    v2.render();
    const micDoneFrameOk = run1().completedSteps.includes("mic") &&
      stepFor(g3, s1) === "deck" &&
      v1.q('[data-setup-step="mic"]').dataset.stepState === "done" &&
      v1.q('[data-setup-step="deck"]').dataset.stepState === "live" &&
      !!v1.q("#mirrorDeckStep") &&
      !v0.q("#mirrorDeckStep") && !!v0.q("#mirrorCablesStep") &&
      crewRow(v0, s1).textContent.includes(s1.name + " 3 of 5") &&
      !v2.q("#mirrorDeckStep") && !!v2.q("#mirrorCablesStep");

    // Deck auto-reshuffle after 8 ticks, wrong file (-6 on s1's run + 2-tick spite reshuffle), right file -> s1's Q&A
    for (let t = 0; t < EP.MirrorData.deck.reshuffleTicks - 1; t++) { ctx3.advanceMs(250); v1.tick(); }
    const noReshuffleAt7 = run1().deck.reshuffles === 0;
    ctx3.advanceMs(250);
    v1.tick();
    const deckAutoShuffleOk = noReshuffleAt7 && run1().deck.reshuffles === 1 &&
      JSON.stringify(v1.qa("[data-file]").map(b => Number(b.dataset.file))) === JSON.stringify(run1().deck.fileOrder);

    const wrongFileIdx = EP.MirrorData.files.findIndex(f => !f.correct);
    const attBeforeDeckMiss = g3.mirrorAttention(team3);
    v1.q('[data-file="' + wrongFileIdx + '"]').click();
    const stAfterDeckMiss = run1();
    const attAfterDeckMiss = g3.mirrorAttention(team3);
    const attTxtAfterDeckMiss = v1.q("#attnPct").textContent;
    const wrongBtn = v1.q('[data-file="' + wrongFileIdx + '"]');
    ctx3.advanceMs(250);
    v1.tick();
    const noSpiteShuffleAt1 = run1().deck.reshuffles === 1;
    ctx3.advanceMs(250);
    v1.tick();
    const stAfterSpite = run1();
    const deckWrongParts = [
      stAfterDeckMiss.deck.filesTried.includes(wrongFileIdx),
      Math.abs(attAfterDeckMiss - (attBeforeDeckMiss - EP.MirrorData.deck.wrongPenalty / nSetup)) < 1e-9,
      attTxtAfterDeckMiss === Math.round(attAfterDeckMiss) + "%",
      !!wrongBtn && wrongBtn.disabled && wrongBtn.classList.contains("bad"),
      v1.q("#mirrorMsg").textContent.includes(EP.MirrorData.files[wrongFileIdx].name),
      v1.q("#mirrorMsg").textContent.includes("6"),
      noSpiteShuffleAt1,
      stAfterSpite.deck.reshuffles === 2,
      JSON.stringify(v1.qa("[data-file]").map(b => Number(b.dataset.file))) === JSON.stringify(stAfterSpite.deck.fileOrder),
    ];
    const deckWrongOk = deckWrongParts.every(Boolean);

    v1.q('[data-file="' + signedIdx + '"]').click();
    const stAfterDeckDone = run1();
    v0.render();
    const deckDoneHandoffOk = stAfterDeckDone.deck.grabbed === true &&
      stAfterDeckDone.completedSteps.includes("deck") &&
      stepFor(g3, s1) === "qa" &&
      !!v1.q("#mirrorQaStep") && !v1.q("#mirrorWaitingView") &&
      v1.q('[data-setup-step="deck"]').dataset.stepState === "done" &&
      v1.q('[data-setup-step="qa"]').dataset.stepState === "live" &&
      !v0.q("#mirrorQaStep") && !!v0.q("#mirrorCablesStep") &&
      crewRow(v0, s1).textContent.includes(s1.name + " 4 of 5");

    // Q&A: wrong answer (-5), timeout (-5 with .low warning bar), right answer (+5 recovery), each on s1's run
    const qaOrder = stAfterDeckDone.qa.order;
    const q0 = EP.MirrorData.qaItems[qaOrder[0]];
    const attBeforeQaWrong = g3.mirrorAttention(team3);
    v1.q('[data-qa="' + ((q0.correctIndex + 1) % q0.options.length) + '"]').click();
    const attAfterQaWrong = g3.mirrorAttention(team3);
    const qaWrongOk = run1().qa.wrong === 1 &&
      Math.abs(attAfterQaWrong - (attBeforeQaWrong - EP.MirrorData.qa.wrongPenalty / nSetup)) < 1e-9 &&
      v1.q("#attnPct").textContent === Math.round(attAfterQaWrong) + "%" &&
      v1.q("#mirrorMsg").textContent.includes("The room cools.") &&
      v1.q("#mirrorMsg").textContent.includes(q0.why) &&
      v1.q("#qaCount").textContent === "Question 2 of 3";

    const barInitOk = v1.q("#qaCd").dataset.ticksLeft === String(EP.MirrorData.qa.countdownTicks) &&
      !v1.q("#qaCd i").classList.contains("low");
    const ticksToLow = EP.MirrorData.qa.countdownTicks - EP.MirrorData.qa.lowWarningTicks;
    for (let t = 0; t < ticksToLow; t++) { ctx3.advanceMs(250); v1.tick(); }
    const barLowOk = v1.q("#qaCd").dataset.ticksLeft === String(EP.MirrorData.qa.lowWarningTicks) &&
      v1.q("#qaCd i").classList.contains("low");
    const penBeforeQaTimeout = run1().penalties;
    const attBeforeQaTimeout = g3.mirrorAttention(team3);
    for (let t = 0; t < EP.MirrorData.qa.lowWarningTicks; t++) { ctx3.advanceMs(250); v1.tick(); }
    const stAfterQaTimeout = run1();
    const attAfterQaTimeout = g3.mirrorAttention(team3);
    const expectedQaDrain = (EP.MirrorData.qa.lowWarningTicks * EP.MirrorData.timers.tickMs / 1000) * (100 / EP.MirrorData.timers.showtimeSeconds);
    const qaTimeoutOk = barInitOk && barLowOk &&
      stAfterQaTimeout.qa.timeouts === 1 &&
      stAfterQaTimeout.penalties === penBeforeQaTimeout + EP.MirrorData.qa.wrongPenalty &&
      Math.abs((attBeforeQaTimeout - attAfterQaTimeout) - (EP.MirrorData.qa.wrongPenalty / nSetup + expectedQaDrain)) < 0.01 &&
      v1.q("#attnPct").textContent === Math.round(attAfterQaTimeout) + "%" &&
      v1.q("#mirrorMsg").textContent.includes("You hesitate") &&
      v1.q("#mirrorMsg").textContent.includes("5") &&
      v1.q("#qaCount").textContent === "Question 3 of 3";

    const q2 = EP.MirrorData.qaItems[qaOrder[2]];
    const penBeforeQaRight = stAfterQaTimeout.penalties;
    const attBeforeQaRight = g3.mirrorAttention(team3);
    v1.q('[data-qa="' + q2.correctIndex + '"]').click();
    const stAfterQaRight = run1();
    const attAfterQaRight = g3.mirrorAttention(team3);
    // s1 is done first, so s1 waits: no Wrap up while s0 and s2 still have steps left
    const qaRightAndWrapGateOk = stAfterQaRight.qa.right === 1 &&
      stAfterQaRight.qaRecovered === EP.MirrorData.qa.rightRecover &&
      stAfterQaRight.penalties === penBeforeQaRight - EP.MirrorData.qa.rightRecover &&
      Math.abs(attAfterQaRight - (attBeforeQaRight + EP.MirrorData.qa.rightRecover / nSetup)) < 1e-9 &&
      v1.q("#attnPct").textContent === Math.round(attAfterQaRight) + "%" &&
      v1.q("#mirrorMsg").textContent.includes("Land it.") &&
      v1.q("#mirrorMsg").textContent.includes(q2.why) &&
      stAfterQaRight.completedSteps.includes("qa") &&
      stepFor(g3, s1) === "waiting" &&
      v1.q('[data-setup-step="qa"]').dataset.stepState === "done" &&
      !v1.q('[data-setup-step="wrapUp"]') &&
      !v1.q("#wrapUp") && !!v1.q("#mirrorWaitingView") &&
      v1.q("#mirrorWaitingView").textContent.includes(s0.name) &&
      v1.q("#mirrorWaitingView").textContent.includes(s2.name);

    // s0 and s2 finish their own steps; Wrap up then shows for all three, and the first press ends the trial
    passCablesAndSoundViaRules(g3, s0);
    passCablesAndSoundViaRules(g3, s2);
    passMicDeckQaViaRules(g3, team3, s0, ctx3.advanceMs);
    passMicDeckQaViaRules(g3, team3, s2, ctx3.advanceMs);
    [v0, v1, v2].forEach(v => v.render());
    const wrapForAllOk = [s0, s1, s2].every(p => stepFor(g3, p) === "wrapUp") &&
      [v0, v1, v2].every(v => !!v.q("#mirrorWrapUpStep") && !!v.q("#wrapUp") && !v.q("#mirrorWaitingView") &&
        v.q('[data-setup-step="wrapUp"]').dataset.stepState === "live");
    v0.q("#wrapUp").click();
    const stAfterWrap = g3.mirrorSetupTeam(team3);
    const wrapText = v0.text();
    finishLv3Round(g3);
    const wrapAndEndLv3Ok = wrapForAllOk &&
      stAfterWrap.wrappedUp === true &&
      g3.didRun("runTrial") &&
      /Score [0-9]+ of 7/.test(wrapText) &&
      !LEAK_RE.test(wrapText) &&
      !HARDCODED_TEAMS_RE.test(wrapText) &&
      v0.flags().every(f => f !== "OK") &&
      g3.level === 3 && g3.step === "intermission";

    // 3. Full 5 steps + wrap up through the real UI for 1, 2, and 3 Setup players, all working at the same time
    const stepIds = {
      cables: "#mirrorCablesStep",
      sound: "#mirrorSoundStep",
      mic: "#mirrorMicStep",
      deck: "#mirrorDeckStep",
      qa: "#mirrorQaStep",
      wrapUp: "#mirrorWrapUpStep",
      waiting: "#mirrorWaitingView",
    };
    const playAllSetupSteps = setupCount => {
      const size = setupCount === 1 ? 3 : setupCount === 2 ? 4 : 5;
      const onOpenFloor = setupCount === 1
        ? g => { g.teams[0].members[1].glitches = 2; g.teams[0].members[2].glitches = 2; }
        : null;
      const ctx = enterShowtime(size, { allHumans: true, seed: 910 + setupCount, onOpenFloor });
      const g = ctx.game, team = ctx.team;
      const slots = g.mirrorSetupSlots(team);
      if (slots.length !== setupCount) return false;
      const players = slots.map(sl => team.members.find(p => p.id === sl.playerId));
      const views = {};
      const seen = {};
      for (const p of players) {
        views[p.id] = mountView(g, p, team);
        seen[p.id] = [];
      }
      let gatesOk = true;
      const checkGate = p => {
        const vw = views[p.id];
        vw.render();
        const step = stepFor(g, p);
        const text = vw.text();
        if (LEAK_RE.test(text) || HARDCODED_TEAMS_RE.test(text) || vw.flags().some(f => f === "OK")) gatesOk = false;
        if (!stepIds[step] || !vw.q(stepIds[step])) gatesOk = false;
        if (step !== "waiting" && vw.q("#mirrorWaitingView")) gatesOk = false;
        if (step === "waiting" && vw.q("#wrapUp")) gatesOk = false;
        if (seen[p.id][seen[p.id].length - 1] !== step) seen[p.id].push(step);
      };
      players.forEach(checkGate);
      const startedTogether = players.every(p => seen[p.id][0] === "cables");
      for (let k = 0; k < 3000; k++) {
        let anyActive = false;
        for (const p of players) {
          if (EP.MirrorData.setupSteps.includes(stepFor(g, p))) {
            anyActive = true;
            actOnce(g, team, ctx.advanceMs, p, views[p.id], false);
          }
          checkGate(p);
        }
        if (!anyActive || g.didRun("runTrial")) break;
        ctx.advanceMs(250); // one shared clock step per round, so working in parallel takes no longer than working alone
      }
      const allWrapOk = players.every(p => stepFor(g, p) === "wrapUp" && !!views[p.id].q("#wrapUp"));
      const lastView = views[players[players.length - 1].id];
      if (allWrapOk) lastView.q("#wrapUp").click();
      const endResultOk = g.didRun("runTrial") &&
        /Score [0-9]+ of 7/.test(lastView.text()) &&
        !LEAK_RE.test(lastView.text()) &&
        lastView.flags().every(f => f !== "OK");
      finishLv3Round(g);
      const expectedSteps = JSON.stringify(["cables", "sound", "mic", "deck", "qa", "wrapUp"]);
      const ok = startedTogether && gatesOk && allWrapOk &&
        players.every(p => JSON.stringify(seen[p.id].filter(s => s !== "waiting")) === expectedSteps) &&
        endResultOk && g.level === 3 && g.step === "intermission";
      return { ok, startedTogether, gatesOk, allWrapOk, endResultOk, seen: players.map(p => seen[p.id].join(">")), end: g.level + ":" + g.step };
    };

    const split1FullOk = playAllSetupSteps(1);
    const split2FullOk = playAllSetupSteps(2);
    const split3FullOk = playAllSetupSteps(3);

    // 4. Bots on the Setup Crew run mic, deck, and Q&A on their own schedule, in parallel, with hiccups shown (plus bot wrap up)
    const testBotHiccupOnStep = targetStep => {
      const doneAtMs = EP.MirrorData.bots.setupMilestones.find(m => m.step === targetStep).seconds * 1000;
      const idx = EP.MirrorData.setupSteps.indexOf(targetStep);
      for (let seed = 1; seed <= 120; seed++) {
        const ctx = enterShowtime(5, { allHumans: false, seed });
        const g = ctx.game, team = ctx.team;
        const human = team.members[0];
        const slots = g.mirrorSetupSlots(team);
        if (!slots || slots.length !== 3 || !slots.some(s => s.playerId === human.id)) continue;
        ctx.advanceMs(doneAtMs - 1000);
        const stBefore = g.mirrorSetupTeam(team);
        const snapBefore = g.toJSON();
        const savedNow = ctx.getNow();
        ctx.advanceMs(2000);
        const stProbe = g.mirrorSetupTeam(team);
        const botBefore = stBefore.runs.find(r => {
          if (r.playerId === human.id || r.completedSteps.includes(targetStep)) return false;
          const after = stProbe.runs.find(q => q.playerId === r.playerId);
          return after.completedSteps.includes(targetStep) && after.botHiccups === r.botHiccups + 1;
        });
        if (!botBefore) continue;
        const botSlot = slots.find(s => s.playerId === botBefore.playerId);

        let pNow = savedNow;
        const pGame = EP.Game.fromJSON(snapBefore, { clock: () => pNow, hooks: EP.Bots.hooks });
        const pTeam = pGame.teams[0];
        const pHuman = pTeam.members[0];
        const vHum = mountView(pGame, pHuman, pTeam);
        const botRow = () => vHum.q('[data-crew-player="' + botSlot.playerId + '"]');
        const beforeOk = !!vHum.q("#mirrorCablesStep") && !vHum.q("#mirrorWaitingView") &&
          !!botRow() && botRow().textContent.includes(botSlot.name + " " + idx + " of 5") &&
          !/(^|[^a-z])bots?([^a-z]|$)/i.test(vHum.text());

        pNow += 2000;
        pGame.tick();
        vHum.tick();
        const stAfter = pGame.mirrorSetupTeam(pTeam);
        const botAfter = stAfter.runs.find(r => r.playerId === botSlot.playerId);
        const afterText = vHum.text();
        const hiccupEl = vHum.q("#mirrorSetupHiccups");
        const afterOk = botAfter.completedSteps.includes(targetStep) &&
          botAfter.botHiccups === botBefore.botHiccups + 1 &&
          botAfter.penalties === botBefore.penalties + EP.MirrorData.bots.setupHiccupPenalty &&
          Math.abs(stAfter.penalties - stAfter.runs.reduce((s, r) => s + r.penalties, 0) / stAfter.runs.length) < 1e-9 &&
          !!botRow() && botRow().textContent.includes(botSlot.name + " " + (idx + 1) + " of 5") &&
          !!vHum.q("#mirrorCablesStep") && !vHum.q("#mirrorWaitingView") &&
          !!hiccupEl && hiccupEl.textContent.includes(String(stAfter.botHiccups * EP.MirrorData.bots.setupHiccupPenalty)) &&
          !/(^|[^a-z])bots?([^a-z]|$)/i.test(afterText) && !LEAK_RE.test(afterText) && vHum.flags().every(f => f !== "OK");

        let botWrapEndOk = true;
        if (targetStep === "qa") {
          // The human finishes their own 5 steps; a bot wraps up 6 s after every Setup player is done
          passCablesAndSoundViaRules(pGame, pHuman);
          passMicDeckQaViaRules(pGame, pTeam, pHuman, ms => { pNow += ms; pGame.tick(); });
          const allDoneNow = pGame.mirrorSetupTeam(pTeam).allDone === true;
          pNow += 5000;
          pGame.tick();
          const notWrappedYet = !pGame.didRun("runTrial");
          pNow += 1500;
          pGame.tick();
          vHum.tick();
          const endText = vHum.text();
          botWrapEndOk = allDoneNow && notWrappedYet && pGame.didRun("runTrial") &&
            /Score [0-9]+ of 7/.test(endText) &&
            !/(^|[^a-z])bots?([^a-z]|$)/i.test(endText) && !LEAK_RE.test(endText);
        }
        return { ok: beforeOk && afterOk && botWrapEndOk, seed };
      }
      return { ok: false, seed: null };
    };

    const botMicCase = testBotHiccupOnStep("mic");
    const botDeckCase = testBotHiccupOnStep("deck");
    const botQaCase = testBotHiccupOnStep("qa");

    return {
      seededContentOk,
      micOwnerGateOk,
      micFlashInitialOk,
      stillFlashingAt8,
      micHiddenAt9Ok,
      micWrongOk,
      retryStillFlashing,
      retryHiddenOk,
      micHitAndWaitOk,
      micDoneFrameOk,
      deckAutoShuffleOk,
      deckWrongOk,
      deckDoneHandoffOk,
      qaWrongOk,
      qaTimeoutOk,
      qaRightAndWrapGateOk,
      wrapAndEndLv3Ok,
      split1FullOk,
      split2FullOk,
      split3FullOk,
      botMicCase,
      botDeckCase,
      botQaCase,
    };
  })()`);

  check("Seeded mic sequence, deck file order/reshuffle, and Q&A content repeat deterministically for the same seed", res.seededContentOk);
  check("Mic screen shows for the player on Mic while teammates stay on their own steps; dancers see the lane", res.micOwnerGateOk);
  check("Mic check flashes sequence for round 1 ticks, hides behind ?, and re-enables buttons", res.micFlashInitialOk && res.stillFlashingAt8 && res.micHiddenAt9Ok);
  check("Mic wrong tap costs that player 4 (team averages it), re-flashes a new order, and right taps update the frame", res.micWrongOk && res.retryStillFlashing && res.retryHiddenOk && res.micHitAndWaitOk && res.micDoneFrameOk);
  check("Deck step auto-reshuffles on schedule, wrong file costs 6 with spite reshuffle, and the signed deck moves that player to Q&A", res.deckAutoShuffleOk && res.deckWrongOk && res.deckDoneHandoffOk);
  check("Q&A reports wrong (-5), countdown warning/timeout (-5), and right answer (+5 recovery); a player done first waits with no Wrap up", res.qaWrongOk && res.qaTimeoutOk && res.qaRightAndWrapGateOk);
  check("Wrap up shows for every Setup player once all are done; the first press finishes Level 3 cleanly without leaks", res.wrapAndEndLv3Ok);
  check("All 5 Setup steps and wrap up run at the same time for 1, 2, and 3 Setup players without leaks", res.split1FullOk.ok && res.split2FullOk.ok && res.split3FullOk.ok, JSON.stringify([res.split1FullOk, res.split2FullOk, res.split3FullOk].map(r => r.ok ? "ok" : r)));
  check("Bot on the Setup Crew finishes Mic on its own schedule with hiccup cost shown and no bot tag", res.botMicCase && res.botMicCase.ok);
  check("Bot on the Setup Crew finishes Deck on its own schedule with hiccup cost shown and no bot tag", res.botDeckCase && res.botDeckCase.ok);
  check("Bot on the Setup Crew finishes Q&A with hiccup cost shown, and a bot wraps up 6 s after everyone is done", res.botQaCase && res.botQaCase.ok);
}

async function mirrorStep6dCases() {
  const res = w.eval(`(() => {
    const LEAK_RE = /Cooperative|Independent|Contrarian|Secret path|Lifeline|Auditor|Exploit/i;
    const HARDCODED_TEAMS_RE = /Team Kestrel|Team Wren|Team Finch|Team Heron/i;
    const KEY_BY_DIR = { left: "ArrowLeft", up: "ArrowUp", right: "ArrowRight", down: "ArrowDown" };

    const advanceToLv3Trial = (game, onOpenFloor) => {
      for (let round = 1; round <= 2; round++) {
        game.startNextRound();
        game.advance();
        game.advance();
        game.runTrial();
        game.endTrial();
        game.endGlitchReport();
        game.advance();
        game.advance();
        game.lockIn();
        game.advance();
        game.computeEarnings();
        game.placeAllRemaining();
        game.finishRound();
      }
      game.startNextRound();
      game.advance();
      if (onOpenFloor) onOpenFloor(game);
      game.advance();
    };

    const finishLv3Round = game => {
      game.endTrial();
      game.endGlitchReport();
      game.advance();
      game.advance();
      game.lockIn();
      game.advance();
      game.computeEarnings();
      game.placeAllRemaining();
      game.finishRound();
    };

    const makeTeam = (tid, size, { allHumans = false, startId = tid * 10 + 1 } = {}) => {
      const members = [];
      for (let i = 0; i < size; i++) {
        members.push(new EP.Player({
          id: startId + i,
          name: "T" + tid + "P" + (i + 1),
          type: "coop",
          spend: EP.Bots.typicalSpend("coop"),
          isBot: !allHumans && i > 0,
        }));
      }
      return new EP.Team({ id: tid, name: "Unit " + tid, members });
    };

    const enterShowtime = (size, { allHumans = true, seed = 640 + size, onOpenFloor = null } = {}) => {
      let simNow = 9000000 + size * 10000;
      const t1 = makeTeam(1, size, { allHumans });
      const t2 = new EP.Team({ id: 2, name: "Unit 2", members: [0, 1, 2].map(i => EP.Bots.makePlayer(21 + i, "BotB_" + i, "coop")) });
      const t3 = new EP.Team({ id: 3, name: "Unit 3", members: [0, 1, 2].map(i => EP.Bots.makePlayer(31 + i, "BotC_" + i, "indep")) });
      const t4 = new EP.Team({ id: 4, name: "Unit 4", members: [0, 1, 2].map(i => EP.Bots.makePlayer(41 + i, "BotD_" + i, "contra")) });
      const game = new EP.Game({ teams: [t1, t2, t3, t4], rng: EP.Rng.seeded(seed), clock: () => simNow, hooks: EP.Bots.hooks });
      advanceToLv3Trial(game, onOpenFloor);
      game.start();
      simNow += 16000;
      game.tick();
      for (const p of t1.active()) game.mirrorConnect(p);
      simNow = game.timer.deadline;
      game.tick();
      return { game, team: t1, getNow: () => simNow, setNow: v => { simNow = v; }, advanceMs: ms => { simNow += ms; game.tick(); } };
    };

    const origRaf = window.requestAnimationFrame;
    const origCancel = window.cancelAnimationFrame;
    const prevRainOn = typeof rainOn === "boolean" ? rainOn : false;
    if (typeof rainOn === "boolean") rainOn = false;
    let nextRafId = 1;
    const rafQueue = new Map();
    let cancelCount = 0;

    window.requestAnimationFrame = cb => {
      if (cb && cb.name === "rainFrame") return 0;
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    };
    window.cancelAnimationFrame = id => {
      if (rafQueue.delete(id)) cancelCount += 1;
    };
    const flushRaf = ts => {
      const batch = [...rafQueue.entries()];
      rafQueue.clear();
      for (const [, cb] of batch) cb(ts);
    };

    const mountView = (game, me, team, state = {}) => {
      const box = document.createElement("div");
      let curView = null;
      const renderMount = () => {
        if (curView && curView.cleanup) curView.cleanup();
        curView = MirrorView.screen({
          game, me, team, state, attrName: "Focus",
          sabotageAlert: "", costHint: () => "Cost hint", onRender: renderMount,
        });
        box.innerHTML = curView.html;
        if (curView.bind) curView.bind(box);
      };
      renderMount();
      return {
        box,
        state,
        view: () => curView,
        render: renderMount,
        tick: () => { if (curView && curView.tick) curView.tick(); },
        cleanup: () => { if (curView && curView.cleanup) curView.cleanup(); },
        text: () => box.textContent || "",
        q: s => box.querySelector(s),
        qa: s => [...box.querySelectorAll(s)],
        flags: () => [...box.querySelectorAll(".flag")].map(el => el.textContent.trim()),
      };
    };

    const drivePerfectHits = (view, count, advanceMs = null) => {
      let hits = 0;
      for (let t = 0; t < 400 && hits < count; t++) {
        const pNote = view.q('[data-note-zone="perfect"]');
        if (pNote) {
          view.view().handleInput(pNote.dataset.noteDir);
          hits += 1;
        } else {
          if (advanceMs) advanceMs(250);
          view.tick();
        }
      }
      return hits;
    };

    try {
      // 1. Role gating: Dance Crew sees rhythm lane, Setup Crew does not
      const ctx1 = enterShowtime(4, { allHumans: true, seed: 640 });
      const g1 = ctx1.game, t1 = ctx1.team;
      const d0 = t1.members.find(p => g1.mirrorRole(p) === "dance");
      const s0 = t1.members.find(p => g1.mirrorRole(p) === "setup");
      const vSetup1 = mountView(g1, s0, t1);
      const setupNoLaneOk = !vSetup1.q("#lane") && !vSetup1.q("#mirrorDancePanel") && !vSetup1.q("#dancePad") &&
        !!vSetup1.q("#mirrorSetupFrame") && rafQueue.size === 0;
      vSetup1.cleanup();

      const vDance1 = mountView(g1, d0, t1);
      const danceSeesLaneOk = !!vDance1.q("#mirrorDancePanel") && !!vDance1.q("#lane") &&
        !!vDance1.q("#dancePad") && !!vDance1.q("#danceAvatars") &&
        !!vDance1.q("#mirrorDanceRoster") && !!vDance1.q("#mirrorSetupFrame") &&
        !vDance1.q("#mirrorCablesStep") && !vDance1.q("#mirrorSoundStep") &&
        !vDance1.q("#mirrorDancePlaceholder") &&
        vDance1.qa("[data-dancer]").length === 2 &&
        vDance1.qa("[data-dancer] svg").length === 2 &&
        rafQueue.size === 1 && vDance1.view().isLoopRunning();

      // 2. Hits (keyboard PERFECT +3, button good +2), stray (-1), and miss (-2) report to rules and update UI
      const d1Idle = t1.members.find(p => g1.mirrorRole(p) === "dance" && p.id !== d0.id);
      if (d1Idle) d1Idle.idle = true;
      g1.hooks = {};
      flushRaf(1000); // initialize rAF draw loop at elapsed = 0
      for (let i = 1; i <= 10; i++) { ctx1.advanceMs(250); flushRaf(1000 + i * 250); } // tick = 10 -> note 1 in perfect zone
      const n1 = vDance1.q('[data-note-zone="perfect"]');
      const dir1 = n1 ? n1.dataset.noteDir : null;

      // Colored keys: legend top right with keys and colors, colored circle notes, an empty target circle, colored touch buttons
      const DD = EP.MirrorData.dance;
      const legendItems = vDance1.qa("#danceLegend [data-legend-dir]");
      const legendOk = legendItems.length === 4 &&
        DD.arrows.every(a => { const el = vDance1.q('#danceLegend [data-legend-dir="' + a + '"]'); return !!el && el.dataset.legendColor === DD.noteColors[a] && el.textContent.includes(DD.keyLabels[a]) && !!el.querySelector(".ddot.c-" + DD.noteColors[a]); });
      const laneNotes = vDance1.qa("#lane [data-note-id]");
      const notesColoredOk = laneNotes.length > 0 && !!vDance1.q("#lane #danceTarget") && vDance1.q("#lane #danceTarget").children.length === 0 &&
        laneNotes.every(el => el.dataset.noteColor === DD.noteColors[el.dataset.noteDir] && el.classList.contains("c-" + el.dataset.noteColor) && el.classList.contains("dnote"));
      const padBtns = vDance1.qa("#dancePad button[data-dance]");
      const touchButtonsOk = padBtns.length === 4 &&
        padBtns.every(b => b.dataset.keyColor === DD.noteColors[b.dataset.dance] && b.classList.contains("c-" + b.dataset.keyColor));
      if (dir1) {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: KEY_BY_DIR[dir1], bubbles: true, cancelable: true }));
      }
      const rAfterPerf = g1.mirrorDanceTeam(t1);
      const dAfterPerf = rAfterPerf.dancers.find(d => d.playerId === d0.id);
      const attAfterPerf = Math.round(g1.mirrorAttention(t1));
      const perfectHitOk = !!dir1 && dAfterPerf.perfects === 1 && dAfterPerf.boost === 3 && dAfterPerf.combo === 1 &&
        vDance1.q("#danceHits").textContent === "1" &&
        vDance1.q("#myDanceBoost").textContent.includes("+3 / 45") &&
        vDance1.q("#comboN").textContent === "combo ×1" &&
        vDance1.q("#teamDanceBoost").textContent === "1.5" &&
        vDance1.q("#attnPct").textContent === attAfterPerf + "%";

      for (let i = 11; i <= 14; i++) { ctx1.advanceMs(250); flushRaf(1000 + i * 250); } // tick = 14 -> note 2 (t0=6) in good zone
      const n2 = vDance1.q('[data-note-zone="good"]');
      const dir2 = n2 ? n2.dataset.noteDir : null;
      if (dir2) vDance1.q('[data-dance="' + dir2 + '"]').click();
      const dAfterGood = g1.mirrorDanceTeam(t1).dancers.find(d => d.playerId === d0.id);
      const goodHitOk = !!dir2 && dAfterGood.goods === 1 && dAfterGood.boost === 5 && dAfterGood.combo === 2 &&
        vDance1.q("#danceHits").textContent === "2" &&
        vDance1.q("#myDanceBoost").textContent.includes("+5 / 45") &&
        vDance1.q("#comboN").textContent === "combo ×2" &&
        vDance1.q("#teamDanceBoost").textContent === "2.5";

      // Stray press when no unjudged note is in the hit frame (note 3 at t0=12 has diff=8 at tick=14)
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }));
      const dAfterStray = g1.mirrorDanceTeam(t1).dancers.find(d => d.playerId === d0.id);
      const attAfterStray = Math.round(g1.mirrorAttention(t1));
      const strayOk = dAfterStray.strays === 1 && dAfterStray.penalties === 1 && dAfterStray.combo === 0 &&
        vDance1.q("#danceStrays").textContent === "1" &&
        vDance1.q("#comboN").textContent === "combo ×0" &&
        vDance1.q("#teamDancePen").textContent === "0.5" &&
        vDance1.q("#attnPct").textContent === attAfterStray + "%";

      // Miss note 3 (t0=12 -> misses once tick >= 25)
      for (let i = 15; i <= 25; i++) { ctx1.advanceMs(250); flushRaf(1000 + i * 250); }
      const dAfterMiss = g1.mirrorDanceTeam(t1).dancers.find(d => d.playerId === d0.id);
      const attAfterMiss = Math.round(g1.mirrorAttention(t1));
      const missOk = dAfterMiss.misses === 1 && dAfterMiss.penalties === 3 && dAfterMiss.combo === 0 &&
        vDance1.q("#danceMisses").textContent === "1" &&
        vDance1.q("#teamDancePen").textContent === "1.5" &&
        vDance1.q("#attnPct").textContent === attAfterMiss + "%" &&
        vDance1.q("#danceCam").textContent.includes("missed note") &&
        vDance1.q('[data-dancer="' + d0.id + '"]').classList.contains("stumble");
      vDance1.cleanup();

      // Wrong color: tapping a button of another color while a note sits in the circle counts as a miss (-2), not off-beat
      const ctxWrong = enterShowtime(4, { allHumans: true, seed: 640 });
      const gW = ctxWrong.game, tW = ctxWrong.team;
      const dW = tW.members.find(p => gW.mirrorRole(p) === "dance");
      const dWOther = tW.members.find(p => gW.mirrorRole(p) === "dance" && p.id !== dW.id);
      if (dWOther) dWOther.idle = true;
      gW.hooks = {};
      const vW = mountView(gW, dW, tW);
      flushRaf(1000);
      for (let i = 1; i <= 10; i++) { ctxWrong.advanceMs(250); flushRaf(1000 + i * 250); }
      const nW = vW.q('[data-note-zone="perfect"]');
      const wrongDirW = nW ? DD.arrows.find(a => a !== nW.dataset.noteDir) : null;
      if (wrongDirW) vW.q('[data-dance="' + wrongDirW + '"]').click();
      const sW = gW.mirrorDanceTeam(tW).dancers.find(d => d.playerId === dW.id);
      const wrongKeyMissOk = !!wrongDirW && sW.misses === 1 && sW.strays === 0 && sW.penalties === 2 && sW.boost === 0 &&
        vW.q("#danceMisses").textContent === "1" && vW.q("#danceStrays").textContent === "0" &&
        vW.q("#danceCam").textContent.includes("wrong color");
      vW.cleanup();

      // 3. Tempo ramp (6 -> 5 after 20 notes -> 4 after 40 notes) and max 2 identical arrows in a row
      const ctxTempo = enterShowtime(4, { allHumans: true, seed: 641 });
      ctxTempo.game.hooks = {};
      const dTempo = ctxTempo.team.members.find(p => ctxTempo.game.mirrorRole(p) === "dance");
      const vTempo = mountView(ctxTempo.game, dTempo, ctxTempo.team);
      const seenNotes = new Map();
      const recordTempoNotes = () => {
        const dv = ctxTempo.game.mirrorDanceView(dTempo);
        if (dv) for (const n of dv.notes) seenNotes.set(n.id, { t0: n.t0, dir: n.dir });
      };
      recordTempoNotes();
      for (let t = 0; t < 260 && !ctxTempo.game.didRun("runTrial"); t++) {
        const pNote = vTempo.q('[data-note-zone="perfect"]');
        if (pNote) vTempo.view().handleInput(pNote.dataset.noteDir);
        ctxTempo.advanceMs(250);
        vTempo.tick();
        recordTempoNotes();
      }
      const spawned = [...seenNotes.values()];
      const gaps = [];
      for (let i = 1; i < spawned.length; i++) gaps.push(spawned[i].t0 - spawned[i - 1].t0);
      let noTripleSame = true;
      for (let i = 2; i < spawned.length; i++) {
        if (spawned[i].dir === spawned[i - 1].dir && spawned[i - 1].dir === spawned[i - 2].dir) noTripleSame = false;
      }
      const tempoRampOk = spawned.length > 42 &&
        gaps[0] === EP.MirrorData.dance.gapInitialTicks &&
        gaps[20] === EP.MirrorData.dance.gapMidTicks &&
        gaps[40] === EP.MirrorData.dance.gapFastTicks &&
        noTripleSame;
      vTempo.cleanup();

      // 4. Boost cap at 45 and 1-dancer average match
      const ctxCap = enterShowtime(3, { allHumans: true, seed: 642 });
      const gCap = ctxCap.game, tCap = ctxCap.team;
      gCap.hooks = {};
      const dCap = tCap.members.find(p => gCap.mirrorRole(p) === "dance");
      const vCap = mountView(gCap, dCap, tCap);
      const hitsDriven = drivePerfectHits(vCap, 17, ctxCap.advanceMs); // 17 * 3 = 51 raw -> caps at 45
      const dcCap = gCap.mirrorDanceTeam(tCap);
      const boostCapOk = hitsDriven === 17 &&
        dcCap.dancers.length === 1 &&
        dcCap.dancers[0].boost === 45 &&
        dcCap.avgBoost === 45 &&
        vCap.q("#myDanceBoost").textContent.includes("+45 / 45") &&
        vCap.q('[data-dance-boost="' + dCap.id + '"]').textContent.includes("+45 / 45") &&
        vCap.q("#teamDanceBoost").textContent === "45";
      vCap.cleanup();

      // Team averaging for 1, 2, and 3 dancers
      const ctxAvg1 = enterShowtime(3, { allHumans: true, seed: 643 });
      const gA1 = ctxAvg1.game, tA1 = ctxAvg1.team;
      gA1.hooks = {};
      const dA1 = tA1.members.find(p => gA1.mirrorRole(p) === "dance");
      const vA1 = mountView(gA1, dA1, tA1);
      drivePerfectHits(vA1, 2, ctxAvg1.advanceMs); // +6
      gA1.mirrorDanceMiss(dA1); // +2 pen
      vA1.tick();
      const dcA1 = gA1.mirrorDanceTeam(tA1);
      const avg1Ok = dcA1.dancers.length === 1 && dcA1.avgBoost === 6 && dcA1.avgPenalties === 2 &&
        vA1.q("#teamDanceBoost").textContent === "6" &&
        vA1.q("#teamDancePen").textContent === "2" &&
        vA1.q("#attnPct").textContent === Math.round(gA1.mirrorAttention(tA1)) + "%";
      vA1.cleanup();

      const ctxAvg2 = enterShowtime(4, { allHumans: true, seed: 644 });
      const gA2 = ctxAvg2.game, tA2 = ctxAvg2.team;
      gA2.hooks = {};
      const dList2 = tA2.members.filter(p => gA2.mirrorRole(p) === "dance");
      const vA2_0 = mountView(gA2, dList2[0], tA2);
      const vA2_1 = mountView(gA2, dList2[1], tA2);
      for (let t = 1; t <= 10; t++) { ctxAvg2.advanceMs(250); vA2_0.tick(); vA2_1.tick(); }
      const p2a1 = vA2_0.q('[data-note-zone="perfect"]'); if (p2a1) vA2_0.view().handleInput(p2a1.dataset.noteDir); // +3
      const p2b1 = vA2_1.q('[data-note-zone="perfect"]'); if (p2b1) vA2_1.view().handleInput(p2b1.dataset.noteDir); // +3
      for (let t = 11; t <= 16; t++) { ctxAvg2.advanceMs(250); vA2_0.tick(); vA2_1.tick(); }
      const p2a2 = vA2_0.q('[data-note-zone="perfect"]'); if (p2a2) vA2_0.view().handleInput(p2a2.dataset.noteDir); // +6
      gA2.mirrorDanceMiss(dList2[1]); // +2 pen
      vA2_0.tick();
      vA2_1.tick();
      const dcA2 = gA2.mirrorDanceTeam(tA2);
      const avg2Ok = dcA2.dancers.length === 2 && dcA2.avgBoost === 4.5 && dcA2.avgPenalties === 1 &&
        vA2_0.q("#teamDanceBoost").textContent === "4.5" &&
        vA2_1.q("#teamDanceBoost").textContent === "4.5" &&
        vA2_0.q("#teamDancePen").textContent === "1" &&
        vA2_1.q("#teamDancePen").textContent === "1" &&
        vA2_0.q('[data-dance-boost="' + dList2[0].id + '"]').textContent.includes("+6 / 45") &&
        vA2_0.q('[data-dance-boost="' + dList2[1].id + '"]').textContent.includes("+3 / 45") &&
        vA2_0.q("#attnPct").textContent === Math.round(gA2.mirrorAttention(tA2)) + "%";
      vA2_0.cleanup();
      vA2_1.cleanup();

      const ctxAvg3 = enterShowtime(6, { allHumans: true, seed: 645 });
      const gA3 = ctxAvg3.game, tA3 = ctxAvg3.team;
      gA3.hooks = {};
      const dList3 = tA3.members.filter(p => gA3.mirrorRole(p) === "dance");
      const vA3_0 = mountView(gA3, dList3[0], tA3);
      const vA3_1 = mountView(gA3, dList3[1], tA3);
      const vA3_2 = mountView(gA3, dList3[2], tA3);
      drivePerfectHits(vA3_0, 1, ctxAvg3.advanceMs); // +3 at 2.5s before any miss at 3.25s
      gA3.mirrorDanceHit(dList3[1], "good"); // +2
      gA3.mirrorDanceMiss(dList3[2]); // +2 pen
      vA3_0.tick(); vA3_1.tick(); vA3_2.tick();
      const dcA3 = gA3.mirrorDanceTeam(tA3);
      const expB3 = (5 / 3).toFixed(1), expP3 = (2 / 3).toFixed(1);
      const avg3Ok = dcA3.dancers.length === 3 &&
        Math.abs(dcA3.avgBoost - 5 / 3) < 1e-9 &&
        Math.abs(dcA3.avgPenalties - 2 / 3) < 1e-9 &&
        vA3_0.q("#teamDanceBoost").textContent === expB3 &&
        vA3_1.q("#teamDanceBoost").textContent === expB3 &&
        vA3_2.q("#teamDanceBoost").textContent === expB3 &&
        vA3_0.q("#teamDancePen").textContent === expP3 &&
        vA3_2.q("#attnPct").textContent === Math.round(gA3.mirrorAttention(tA3)) + "%";
      vA3_0.cleanup(); vA3_1.cleanup(); vA3_2.cleanup();

      // 5. Bot dancers' progress updates in roster with avatars, boardStatus, and no "bot" tag
      let botProgressOk = false;
      for (let seed = 1; seed <= 40; seed++) {
        const ctxBot = enterShowtime(5, { allHumans: false, seed });
        const dc0 = ctxBot.game.mirrorDanceTeam(ctxBot.team);
        const hDancer = ctxBot.team.members.find(p => !p.isBot && ctxBot.game.mirrorRole(p) === "dance");
        const bDancerRec = dc0 && dc0.dancers.find(d => d.isBot);
        if (!hDancer || !bDancerRec) continue;
        const vBot = mountView(ctxBot.game, hDancer, ctxBot.team);
        ctxBot.advanceMs(6000);
        vBot.tick();
        const dc1 = ctxBot.game.mirrorDanceTeam(ctxBot.team);
        const bAfter = dc1.dancers.find(d => d.playerId === bDancerRec.playerId);
        const bEl = vBot.q('[data-dance-boost="' + bDancerRec.playerId + '"]');
        const txt = vBot.text();
        botProgressOk = bAfter.boost > 0 &&
          !!bEl && bEl.textContent.includes("+" + bAfter.boost + " / 45") &&
          !!vBot.q('[data-dancer="' + bDancerRec.playerId + '"] svg') &&
          !/(^|[^a-z])bots?([^a-z]|$)/i.test(txt) && !LEAK_RE.test(txt) && vBot.flags().every(f => f !== "OK");
        vBot.cleanup();
        if (botProgressOk) break;
      }

      // 6. Team with 0 dancers shows no lane and Setup flow completes Level 3
      const ctxZero = enterShowtime(3, {
        allHumans: true,
        seed: 646,
        onOpenFloor: g => { g.teams[0].members[1].glitches = 2; g.teams[0].members[2].glitches = 2; },
      });
      const gZ = ctxZero.game, tZ = ctxZero.team;
      const pZ = tZ.active()[0];
      const vZ = mountView(gZ, pZ, tZ);
      const zeroNoLaneUI = gZ.mirrorDanceTeam(tZ).dancers.length === 0 &&
        !vZ.q("#lane") && !vZ.q("#mirrorDancePanel") &&
        vZ.text().includes("Dance Crew (0)") && rafQueue.size === 0;
      const directFallback = MirrorDanceView.screen({
        game: gZ, me: pZ, team: tZ, state: { msg: "" },
        headerHTML: "", attentionBarHTML: "", onRender: () => {},
      });
      const zeroDirectSafe = !directFallback.html.includes('id="lane"') && !directFallback.isLoopRunning();
      // Every Setup player runs their own 5 steps; this plays one player's own run through the rules.
      const finishOwnRun = (g, t, p, setNow) => {
        const own = () => g.mirrorSetupTeam(t).runs.find(r => r.playerId === p.id);
        const step = () => g.mirrorSetupView(p).currentStep;
        if (step() === "cables") for (const port of EP.MirrorData.ports) g.mirrorCableHit(p, port);
        if (step() === "sound") g.mirrorSoundHeld(p);
        for (let guard = 0; guard < 50 && step() === "mic"; guard++) {
          const r = own();
          if (r.mic.flashing && r.mic.hideAt !== null) {
            setNow(r.mic.hideAt);
            g.tick();
          }
          const r2 = own();
          g.mirrorMicTap(p, r2.mic.sequence[r2.mic.index]);
        }
        if (step() === "deck") g.mirrorPickFile(p, EP.MirrorData.files.findIndex(f => f.correct));
        for (let guard = 0; guard < 5 && step() === "qa"; guard++) {
          const r = own();
          g.mirrorAnswerQa(p, EP.MirrorData.qaItems[r.qa.order[r.qa.index]].correctIndex);
        }
      };
      finishOwnRun(gZ, tZ, pZ, ctxZero.setNow);
      gZ.mirrorWrapUp(pZ);
      const zeroTrialDone = gZ.didRun("runTrial");
      finishLv3Round(gZ);
      vZ.cleanup();
      const zeroDancersFlowOk = zeroNoLaneUI && zeroDirectSafe && zeroTrialDone && gZ.level === 3 && gZ.step === "intermission";

      // 7. Showtime end in rules stops the lane (wrap up, showtime timer expire, and attention 0)
      const ctxWrapEnd = enterShowtime(4, { allHumans: true, seed: 647 });
      const gWE = ctxWrapEnd.game, tWE = ctxWrapEnd.team;
      const dWE = tWE.members.find(p => gWE.mirrorRole(p) === "dance");
      const vWE = mountView(gWE, dWE, tWE);
      const slotsWE = gWE.mirrorSetupSlots(tWE);
      const own0 = tWE.members.find(p => p.id === slotsWE[0].playerId);
      const own1 = tWE.members.find(p => p.id === slotsWE[slotsWE.length - 1].playerId);
      finishOwnRun(gWE, tWE, own0, ctxWrapEnd.setNow);
      finishOwnRun(gWE, tWE, own1, ctxWrapEnd.setNow);
      const dViewWE = vWE.view();
      gWE.mirrorWrapUp(own1);
      vWE.tick();
      const wrapHitsBefore = gWE.mirrorDanceTeam(tWE).dancers.find(d => d.playerId === dWE.id).strays;
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
      const wrapHitsAfter = gWE.mirrorDanceTeam(tWE).dancers.find(d => d.playerId === dWE.id).strays;
      const wrapStopsLaneOk = !dViewWE.isLoopRunning() && rafQueue.size === 0 && !vWE.q("#lane") && wrapHitsBefore === wrapHitsAfter;
      vWE.cleanup();

      const ctxTimerEnd = enterShowtime(4, { allHumans: true, seed: 648 });
      const gTE = ctxTimerEnd.game, tTE = ctxTimerEnd.team;
      const dTE = tTE.members.find(p => gTE.mirrorRole(p) === "dance");
      const vTE = mountView(gTE, dTE, tTE);
      const dViewTE = vTE.view();
      ctxTimerEnd.setNow(gTE.timer.deadline);
      gTE.tick();
      vTE.tick();
      const timerStraysBefore = gTE.mirrorDanceTeam(tTE).dancers.find(d => d.playerId === dTE.id).strays;
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }));
      const timerStraysAfter = gTE.mirrorDanceTeam(tTE).dancers.find(d => d.playerId === dTE.id).strays;
      const timerStopsLaneOk = gTE.didRun("runTrial") && !dViewTE.isLoopRunning() && rafQueue.size === 0 && !vTE.q("#lane") && timerStraysBefore === timerStraysAfter;
      vTE.cleanup();

      const ctxAttEnd = enterShowtime(4, { allHumans: true, seed: 649 });
      const gAE = ctxAttEnd.game, tAE = ctxAttEnd.team;
      const dAE = tAE.members.find(p => gAE.mirrorRole(p) === "dance");
      const vAE = mountView(gAE, dAE, tAE);
      const dViewAE = vAE.view();
      ctxAttEnd.advanceMs(70000);
      for (let k = 0; k < 25 && !gAE.mirrorFailReason(tAE); k++) gAE.mirrorDanceMiss(dAE);
      vAE.tick();
      const attStraysBefore = gAE.mirrorDanceTeam(tAE).dancers.find(d => d.playerId === dAE.id).strays;
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }));
      const attStraysAfter = gAE.mirrorDanceTeam(tAE).dancers.find(d => d.playerId === dAE.id).strays;
      const attnZeroStopsLaneOk = gAE.mirrorFailReason(tAE) === "attention" &&
        !dViewAE.isLoopRunning() && rafQueue.size === 0 &&
        (!!vAE.q("#mirrorAttnFailed") || vAE.text().includes("Score 0 of 7")) &&
        !vAE.q("#lane") && attStraysBefore === attStraysAfter;
      vAE.cleanup();

      // 8. Leaving screen via game.js navigation stops rAF, removes keydown, blocks keys during Attendance popup,
      //    and finishes full Dance Crew flow to end of Level 3 without leaks
      let gameCtx = null;
      for (let seed = 1; seed <= 40; seed++) {
        let simNow = 9500000 + seed * 10000;
        const session = EP.Bots.soloGame({
          me: { name: "RunnerD", type: "coop", spend: EP.Bots.typicalSpend("coop") },
          rng: EP.Rng.seeded(seed),
          hooks: EP.Bots.hooks,
        });
        const g = session.game;
        g._timer.clock = () => simNow;
        advanceToLv3Trial(g);
        g.start();
        simNow += 16000;
        g.tick();
        for (const p of session.team.active()) g.mirrorConnect(p);
        simNow = g.timer.deadline;
        g.tick();
        if (g.mirrorRole(session.me) === "dance") {
          gameCtx = {
            game: g,
            me: session.me,
            team: session.team,
            getNow: () => simNow,
            setNow: v => { simNow = v; },
            advanceMs: ms => { simNow += ms; g.tick(); },
          };
          break;
        }
      }
      let navLeaveStopsLoopOk = false, attPopupBlockedKeyOk = false, fullDanceLv3EndOk = false;
      if (gameCtx) {
        const savedG = G, savedME = ME;
        const savedStep = S.step, savedMaxStep = S.maxStep, savedArrived = S.arrived, savedType = S.type, savedName = S.name;
        const savedTrialUI = S.trialUI;
        try {
          G = gameCtx.game;
          ME = gameCtx.me;
          S.type = "coop";
          S.name = ME.name;
          S.arrived = true;
          S.step = 7;
          S.maxStep = 7;
          resetRoundUI();
          render();

          const loopStartedOnStage = !!document.querySelector("#lane") && rafQueue.size === 1 &&
            typeof S.trialUI.mirror._danceCleanup === "function";
          const danceLaneText = (document.querySelector("#stage") || {}).textContent || "";
          const danceLaneClean = !LEAK_RE.test(danceLaneText) && !/(^|[^a-z])bots?([^a-z]|$)/i.test(danceLaneText) &&
            [...document.querySelectorAll("#stage .flag")].every(el => el.textContent.trim() !== "OK");

          // Attendance popup open: arrow key closes popup and never hits dance lane
          const attOv = [...document.querySelectorAll(".board-ov")].filter(el => el.id !== "readyPop").pop();
          const straysBeforePopup = G.mirrorDanceTeam(myTeam()).dancers.find(d => d.playerId === ME.id).strays;
          if (attOv) attOv.hidden = false;
          window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
          const straysAfterPopup = G.mirrorDanceTeam(myTeam()).dancers.find(d => d.playerId === ME.id).strays;
          attPopupBlockedKeyOk = !!attOv && attOv.hidden === true && straysBeforePopup === straysAfterPopup;

          // Navigate away from Trial screen -> cancels dance rAF and removes keydown listener
          const cancelsBeforeLeave = cancelCount;
          const danceRafId = [...rafQueue.keys()][0];
          go(6);
          const straysBeforeKeyAfterLeave = G.mirrorDanceTeam(myTeam()).dancers.find(d => d.playerId === ME.id).strays;
          window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }));
          const straysAfterKeyAfterLeave = G.mirrorDanceTeam(myTeam()).dancers.find(d => d.playerId === ME.id).strays;
          navLeaveStopsLoopOk = loopStartedOnStage &&
            cancelCount > cancelsBeforeLeave &&
            !rafQueue.has(danceRafId) &&
            !document.querySelector("#lane") &&
            S.trialUI.mirror._danceCleanup === null &&
            straysBeforeKeyAfterLeave === straysAfterKeyAfterLeave;

          // Return to Trial screen, land a hit, let bot Setup Crew finish showtime -> end of Level 3
          go(7);
          flushRaf(5000);
          for (let i = 1; i <= 10; i++) {
            gameCtx.advanceMs(250);
            flushRaf(5000 + i * 250);
          }
          const stageNote = document.querySelector('[data-note-zone="perfect"]');
          if (stageNote) {
            window.dispatchEvent(new KeyboardEvent("keydown", { key: KEY_BY_DIR[stageNote.dataset.noteDir], bubbles: true, cancelable: true }));
          }
          const stageHitCount = G.mirrorDanceTeam(myTeam()).dancers.find(d => d.playerId === ME.id).perfects;

          for (let sec = 0; sec < 50 && !G.didRun("runTrial"); sec++) {
            gameCtx.advanceMs(1000);
            drawTimer();
          }
          if (G.didRun("runTrial")) render();
          const trialEndText = (document.querySelector("#stage") || {}).textContent || "";
          const danceTrialEndedClean = G.didRun("runTrial") &&
            rafQueue.size === 0 &&
            !document.querySelector("#lane") &&
            /Score \\d+ of 7/.test(trialEndText) &&
            !LEAK_RE.test(trialEndText) &&
            !/(^|[^a-z])bots?([^a-z]|$)/i.test(trialEndText);

          // Complete Level 3 Glitch Report -> Gift Window -> Stats Update -> Intermission
          goForward(); document.querySelector("#readyGo").click(); // -> Glitch Report (step 8)
          const skipBtn = document.querySelector("#skipAcc");
          if (skipBtn) skipBtn.click();
          if (G.timer && G.timer.name === "glitchReport") {
            gameCtx.setNow(G.timer.deadline);
            afterClose(G.tick());
          }
          if (G.timer && G.timer.name === "giftWindow") {
            gameCtx.setNow(G.timer.deadline);
            afterClose(G.tick());
          }
          const gwAutoAdvancedOk = S.step === 9 && G.step === "statsUpdate";
          for (let i = 0; i < 10; i++) {
            const pInc = document.querySelector("[data-pinc]:not([disabled])");
            if (!pInc) break;
            pInc.click();
          }
          goForward(); // -> lockPoints
          if (G.timer && G.timer.name === "statsUpdate") {
            gameCtx.setNow(G.timer.deadline);
            afterClose(G.tick());
          }
          fullDanceLv3EndOk = gwAutoAdvancedOk &&
            stageHitCount >= 1 &&
            danceLaneClean &&
            danceTrialEndedClean &&
            G.level === 3 &&
            G.step === "intermission" &&
            roundDone();
        } finally {
          if (currentTrialView && currentTrialView.cleanup) currentTrialView.cleanup();
          G = savedG; ME = savedME;
          S.step = savedStep; S.maxStep = savedMaxStep; S.arrived = savedArrived; S.type = savedType; S.name = savedName;
          S.trialUI = savedTrialUI;
          render();
        }
      }

      return {
        setupNoLaneOk,
        danceSeesLaneOk,
        perfectHitOk,
        goodHitOk,
        strayOk,
        missOk,
        legendOk,
        notesColoredOk,
        touchButtonsOk,
        wrongKeyMissOk,
        tempoRampOk,
        boostCapOk,
        avg1Ok,
        avg2Ok,
        avg3Ok,
        botProgressOk,
        zeroDancersFlowOk,
        wrapStopsLaneOk,
        timerStopsLaneOk,
        attnZeroStopsLaneOk,
        attPopupBlockedKeyOk,
        navLeaveStopsLoopOk,
        fullDanceLv3EndOk,
      };
    } finally {
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCancel;
      if (typeof rainOn === "boolean") {
        rainOn = prevRainOn;
        if (prevRainOn && typeof origRaf === "function") origRaf(rainFrame);
      }
    }
  })()`);

  check("Dance Crew player sees rhythm lane and Setup Crew player does not", res.setupNoLaneOk && res.danceSeesLaneOk);
  check("Dance hit (keyboard PERFECT +3, pad good +2), stray (-1), and miss (-2) report to rules and update boost and attention", res.perfectHitOk && res.goodHitOk && res.strayOk && res.missOk);
  check("Dance legend shows each key and its color", res.legendOk);
  check("Dance notes are colored circles that match their key, with an empty target circle", res.notesColoredOk);
  check("Colored touch buttons under the lane match the legend", res.touchButtonsOk);
  check("A wrong color key in the circle counts as a miss (-2), not off-beat", res.wrongKeyMissOk);
  check("Rhythm lane ramps tempo at 20 and 40 notes and never spawns 3 identical arrows in a row", res.tempoRampOk);
  check("Dance boost stops at the rules cap of 45", res.boostCapOk);
  check("Team dance average and attention match the rules for 1, 2, and 3 dancers", res.avg1Ok && res.avg2Ok && res.avg3Ok);
  check("Bot dancers' progress updates live in the roster without any bot tag or leaks", res.botProgressOk);
  check("A team with 0 dancers shows no rhythm lane and completes Level 3 cleanly", res.zeroDancersFlowOk);
  check("Rhythm lane stops when showtime ends via wrap up, timer expiration, or attention 0", res.wrapStopsLaneOk && res.timerStopsLaneOk && res.attnZeroStopsLaneOk);
  check("Attendance popup swallows dance arrow keys before they reach the rhythm lane", res.attPopupBlockedKeyOk);
  check("Leaving the trial screen stops the animation loop and removes key listeners", res.navLeaveStopsLoopOk);
  check("Dance Crew flow reaches the end of Level 3 without work style or secret path leaks", res.fullDanceLv3EndOk);
}

async function mirrorStep6eCases() {
  const res = w.eval(`(() => {
    const LEAK_RE = /Cooperative|Independent|Contrarian|Secret path|Lifeline|Auditor|Exploit/i;
    const HARDCODED_TEAMS_RE = /Team Kestrel|Team Wren|Team Finch|Team Heron/i;
    const ATTR_ORDER = ["Focus", "Collaboration", "Initiative", "Grit", "Composure"];
    const ATTR_KEYS = ["focus", "collab", "initiative", "grit", "composure"];

    const formatAtt = val => {
      const n = Math.max(0, Math.min(100, typeof val === "number" && Number.isFinite(val) ? val : 0));
      if (Math.abs(n - Math.round(n)) < 0.05) return String(Math.round(n));
      return n.toFixed(1);
    };
    const formatBoost = val => (Number.isInteger(val) ? String(val) : val.toFixed(1));

    const makeTeam = (tid, size, { allHumans = false, startId = tid * 10 + 1 } = {}) => {
      const members = [];
      for (let i = 0; i < size; i++) {
        const tp = i % 3 === 0 ? "coop" : i % 3 === 1 ? "indep" : "contra";
        members.push(new EP.Player({
          id: startId + i,
          name: "U" + tid + "P" + (i + 1),
          type: tp,
          spend: EP.Bots.typicalSpend(tp),
          isBot: !allHumans && i > 0,
        }));
      }
      return new EP.Team({ id: tid, name: "Unit " + tid, members });
    };

    const advanceToLv3Trial = game => {
      for (let round = 1; round <= 2; round++) {
        game.startNextRound();
        game.advance();
        game.advance();
        game.runTrial();
        game.endTrial();
        game.endGlitchReport();
        game.advance();
        game.advance();
        game.lockIn();
        game.advance();
        game.computeEarnings();
        game.placeAllRemaining();
        game.finishRound();
      }
      game.startNextRound();
      game.advance();
      game.advance();
    };

    const driveSetupAndWrap = (game, team, { extraMiss = false, secLeft = 50, advanceTo = null } = {}) => {
      // Every Setup player has their own run: play whichever run still has a step left, then wrap up.
      const guardMax = 150;
      for (let i = 0; i < guardMax; i++) {
        const st = game.mirrorSetupTeam(team);
        if (!st || st.wrappedUp || game.didRun("runTrial")) break;
        const c = st.crew.find(x => EP.MirrorData.setupSteps.includes(x.currentStep)) || st.crew.find(x => x.currentStep === "wrapUp");
        if (!c) break;
        const pid = c.playerId;
        const step = c.currentStep;
        const run = st.runs.find(r => r.playerId === pid);
        if (step === "cables") {
          if (extraMiss && st.runs.every(r => r.cables.sparks === 0)) game.mirrorCableMiss(pid, EP.MirrorData.ports[0]);
          const rem = EP.MirrorData.ports.filter(p => !run.cables.connected.includes(p));
          if (rem.length) game.mirrorCableHit(pid, rem[0]);
        } else if (step === "sound") {
          game.mirrorSoundHeld(pid);
        } else if (step === "mic") {
          if (run.mic.flashing && advanceTo && run.mic.hideAt !== null) {
            advanceTo(run.mic.hideAt);
            game.tick();
          }
          game.mirrorMicTap(pid, run.mic.sequence[run.mic.index]);
        } else if (step === "deck") {
          game.mirrorPickFile(pid, EP.MirrorData.files.find(f => f.correct).name);
        } else if (step === "qa") {
          const qa = game.round.trial.currentQaFor(team, pid);
          game.mirrorAnswerQa(pid, qa.correctIndex);
        } else if (step === "wrapUp") {
          game.mirrorWrapUp(pid, { showtimeSecondsLeft: secLeft });
        }
      }
    };

    // A. Multi-team trial result screen: scores, attention, ranking, tie line, lobby-failed team, own team summary
    let simNow = 12000000;
    const tA1 = makeTeam(1, 4, { allHumans: true });
    const tA2 = makeTeam(2, 4, { allHumans: true });
    const tA3 = new EP.Team({ id: 3, name: "Unit 3", members: [0, 1, 2, 3].map(i => EP.Bots.makePlayer(31 + i, "Bot3_" + i, "coop")) });
    const tA4 = new EP.Team({ id: 4, name: "Unit 4", members: [0, 1, 2, 3].map(i => EP.Bots.makePlayer(41 + i, "Bot4_" + i, "indep")) });
    const gA = new EP.Game({ teams: [tA1, tA2, tA3, tA4], rng: EP.Rng.seeded(651), clock: () => simNow, hooks: EP.Bots.hooks });
    advanceToLv3Trial(gA);
    gA.start();
    // Connect tA1 fully; leave tA2 incomplete so tA2 fails lobby at 30s
    for (const p of tA1.active()) gA.mirrorConnect(p);
    gA.mirrorConnect(tA2.active()[0]);
    simNow += 30000;
    gA.tick(); // closes lobby at 30s -> reveal; tA2 fails lobby
    simNow += 1000;
    gA.tick(); // closes reveal -> showtime
    simNow += 15000;
    gA.tick(); // 60s left in showtime

    // Dance hits and misses/strays on tA1 before wrapping up
    const dIdsA1 = gA.mirrorDanceTeam(tA1).dancers.map(d => d.playerId);
    for (const did of dIdsA1) {
      gA.mirrorDanceHit(did, "perfect");
      gA.mirrorDanceHit(did, "good");
    }
    if (dIdsA1.length) {
      gA.mirrorDanceMiss(dIdsA1[0]);
      gA.mirrorDanceStray(dIdsA1[dIdsA1.length - 1]);
    }
    driveSetupAndWrap(gA, tA1, { extraMiss: true, secLeft: 55, advanceTo: v => { simNow = v; } });

    const rankA = gA.trialRanking();
    const resA1View = MirrorView.screen({
      game: gA, me: tA1.members[0], team: tA1, state: {}, attrName: "Focus",
      sabotageAlert: "", costHint: () => "Every player now pays 3 Focus.", onRender: () => {},
    });
    const boxA1 = document.createElement("div");
    boxA1.innerHTML = resA1View.html;
    const textA1 = boxA1.textContent || "";
    const rowsA1 = [...boxA1.querySelectorAll("#mirrorRankTable tbody tr")];
    const rankRowsMatch = rankA.length === 4 && rowsA1.length === 4 && rankA.every((r, i) => {
      const cells = [...rowsA1[i].children].map(td => td.textContent);
      return cells[0] === String(r.place) &&
        cells[1].includes(r.team.name) &&
        cells[2].includes(formatAtt(r.attention) + "%") &&
        cells[3] === r.base + " / 7" &&
        cells[4] === (r.won ? "Win" : "Loss");
    });
    const failedOtherRow = rowsA1.find(tr => Number(tr.dataset.teamId) === tA2.id);
    const failedOtherShownPlainly = !!failedOtherRow &&
      failedOtherRow.dataset.failReason === "lobby" &&
      failedOtherRow.textContent.includes("Failed lobby") &&
      failedOtherRow.textContent.includes("0%") &&
      failedOtherRow.textContent.includes("0 / 7");
    const tieLineOk = !boxA1.querySelector("#mirrorTieRule") && !/ties:|tie rule|bonus|influence|exact/i.test(textA1);
    const stA1 = gA.mirrorSetupTeam(tA1);
    const dcA1 = gA.mirrorDanceTeam(tA1);
    const ltA1 = gA.mirrorLobbyTeam(tA1);
    const sumA1Ok = !!boxA1.querySelector("#mirrorTeamSummary") &&
      boxA1.querySelector("#mirrorSumLobby").textContent.includes("Passed (" + ltA1.players.length + " of " + ltA1.players.length) &&
      boxA1.querySelector("#mirrorSumSetup").textContent.includes(stA1.crew.map(c => c.name + " 5 of 5").join(", ") + " (wrapped up)") &&
      boxA1.querySelector("#mirrorSumSetup").textContent.includes("1 hiccup") &&
      boxA1.querySelector("#mirrorSumDance").textContent.includes(dcA1.dancers.length + " dancer") &&
      boxA1.querySelector("#mirrorSumDance").textContent.includes("+" + formatBoost(dcA1.avgBoost)) &&
      boxA1.querySelector("#mirrorSumDance").textContent.includes(formatBoost(dcA1.avgPenalties) + " penalty avg");
    const mineA1 = rankA.find(r => r.team === tA1);
    const winLossA1Ok = !!mineA1 &&
      textA1.includes("Team " + (mineA1.won ? "WIN" : "LOSS") + ". Score " + mineA1.base + " of 7.") &&
      !boxA1.querySelector("#mirrorLobbyFailed");
    const cleanA1 = !LEAK_RE.test(textA1) && !HARDCODED_TEAMS_RE.test(textA1) && !/(^|[^a-z])bots?([^a-z]|$)/i.test(textA1) &&
      [...boxA1.querySelectorAll(".flag")].every(el => el.textContent.trim() !== "OK");

    // Own team failed lobby view
    const resA2View = MirrorView.screen({
      game: gA, me: tA2.members[0], team: tA2, state: {}, attrName: "Focus",
      sabotageAlert: "", costHint: () => "Cost hint", onRender: () => {},
    });
    const boxA2 = document.createElement("div");
    boxA2.innerHTML = resA2View.html;
    const textA2 = boxA2.textContent || "";
    const mineA2 = rankA.find(r => r.team === tA2);
    const ownLobbyFailOk = !!mineA2 && !mineA2.won && !!boxA2.querySelector("#mirrorLobbyFailed") &&
      textA2.includes("LOBBY FAILED") &&
      textA2.includes("Team LOSS. Score 0 of 7.") &&
      boxA2.querySelector("#mirrorSumLobby").textContent.includes("Failed (1 of 4 connected before doors closed)") &&
      boxA2.querySelector("#mirrorSumSetup").textContent.includes("lobby failed") &&
      boxA2.querySelector("#mirrorSumDance").textContent.includes("lobby failed") &&
      !boxA2.querySelector("#mirrorTieRule") &&
      !LEAK_RE.test(textA2) && !HARDCODED_TEAMS_RE.test(textA2) && !/(^|[^a-z])bots?([^a-z]|$)/i.test(textA2);

    // B. Attention-0 failure result screen and 0-dancer team summary
    let bNow = 13000000;
    const tB1 = makeTeam(1, 3, { allHumans: true });
    tB1.members[1].glitches = 2;
    tB1.members[2].glitches = 2; // only 1 active player -> 1 setup, 0 dancers
    const tB2 = makeTeam(2, 4, { allHumans: true });
    const tB3 = new EP.Team({ id: 3, name: "Unit 3", members: [0, 1, 2].map(i => EP.Bots.makePlayer(31 + i, "Bot3_" + i, "coop")) });
    const tB4 = new EP.Team({ id: 4, name: "Unit 4", members: [0, 1, 2].map(i => EP.Bots.makePlayer(41 + i, "Bot4_" + i, "indep")) });
    const gB = new EP.Game({ teams: [tB1, tB2, tB3, tB4], rng: EP.Rng.seeded(652), clock: () => bNow, hooks: EP.Bots.hooks });
    advanceToLv3Trial(gB);
    gB.start();
    bNow += 16000;
    gB.tick(); // bot teams connect
    for (const p of tB1.active()) gB.mirrorConnect(p);
    for (const p of tB2.active()) gB.mirrorConnect(p);
    bNow = gB.timer.deadline;
    gB.tick(); // reveal -> showtime
    // tB1 wraps up cleanly with 0 dancers
    driveSetupAndWrap(gB, tB1, { secLeft: 65, advanceTo: v => { bNow = v; } });
    // tB2 drains attention to 0
    bNow = gB.timer.deadline - 5000;
    gB.tick();
    const sB2 = gB.mirrorSetupTeam(tB2).currentPlayerId;
    for (let i = 0; i < 12 && gB.mirrorFailReason(tB2) !== "attention"; i++) gB.mirrorCableMiss(sB2, "HDMI");

    const vB1 = MirrorView.screen({
      game: gB, me: tB1.members[0], team: tB1, state: {}, attrName: "Focus",
      sabotageAlert: "", costHint: () => "Cost hint", onRender: () => {},
    });
    const boxB1 = document.createElement("div");
    boxB1.innerHTML = vB1.html;
    const zeroDancerSummaryOk = gB.didRun("runTrial") &&
      boxB1.querySelector("#mirrorSumDance b").textContent === "0 dancers · +0 boost avg · −0 penalty avg" &&
      !/NaN/.test(boxB1.textContent) &&
      !LEAK_RE.test(boxB1.textContent);

    const vB2 = MirrorView.screen({
      game: gB, me: tB2.members[0], team: tB2, state: {}, attrName: "Focus",
      sabotageAlert: "", costHint: () => "Cost hint", onRender: () => {},
    });
    const boxB2 = document.createElement("div");
    boxB2.innerHTML = vB2.html;
    const textB2 = boxB2.textContent || "";
    const attnZeroResultOk = !!boxB2.querySelector("#mirrorAttnFailed") &&
      textB2.includes("ROOM EMPTIED") &&
      textB2.includes("Score 0 of 7.") &&
      boxB2.querySelector('#mirrorRankTable tbody tr[data-team-id="' + tB2.id + '"]').textContent.includes("Attention 0%") &&
      !boxB2.querySelector("#mirrorTieRule") &&
      !LEAK_RE.test(textB2);

    // C & D. Presentation Day Complete (exact L1-L3 history after save/load, boardStatus(), attributes order,
    //        standings, Level 4 locked, Replay & Back to sign-in buttons)
    const savedG = G, savedME = ME, savedS = S;
    let pdcCoreOk = false, pdcSaveOk = false, legacyNoTrialResultsOk = false, pdcStatusesOk = false, pdcNoLeakOk = false;
    let replayWorksOk = false, signOutWorksOk = false;

    try {
      let cNow = 14000000;
      const cTeams = [1, 2, 3, 4].map(tid => makeTeam(tid, 4, { allHumans: tid === 1 }));
      let gC = new EP.Game({ teams: cTeams, rng: EP.Rng.seeded(653), clock: () => cNow, hooks: EP.Bots.hooks });

      // Play Levels 1, 2, 3 with distinct outcomes for cTeams[0]: L1 WIN, L2 LOSS, L3 WIN (trialWins === 2)
      // Level 1 Fallout Shelter: every cTeams[0] player packs the full solution (7), cTeams[1] packs 4 bags,
      // others place nothing (no clock tick, so bots never act) -> cTeams[0] WIN
      const fillShelter = (g, p, n) => {
        const v = g.shelterView(p);
        const sh = EP.SHELTER.BANK.find(b => JSON.stringify(b.blocked) === JSON.stringify(v.blocked));
        for (const s of sh.solution.slice(0, n)) {
          const minR = Math.min(...s.cells.map(c => c[0])), minC = Math.min(...s.cells.map(c => c[1]));
          const want = s.cells.map(c => (c[0] - minR) + "," + (c[1] - minC)).sort().join(" ");
          for (let turn = 0; turn < 4; turn++) {
            const got = EP.FalloutShelterTrial.turnCells(EP.SHELTER.SHAPES[s.shape], turn).map(c => c[0] + "," + c[1]).sort().join(" ");
            if (got === want) { g.shelterPlace(p, s.shape, turn, minR, minC); break; }
          }
        }
      };
      gC.startNextRound(); gC.advance(); gC.advance();
      for (const p of cTeams[0].members) fillShelter(gC, p, 99);
      for (const p of cTeams[1].members) fillShelter(gC, p, 4);
      gC.closeShelter();
      gC.endTrial(); gC.endGlitchReport(); gC.advance(); gC.advance(); gC.lockIn(); gC.advance();
      gC.computeEarnings(); gC.placeAllRemaining(); gC.finishRound();

      // Level 2: cTeams[0] empty board (0), cTeams[1..3] lock postTwistAnswer (5) -> cTeams[0] LOSS
      gC.startNextRound(); gC.advance(); gC.advance();
      const sb = gC.splitBrief();
      sb.fireTwist(cTeams);
      for (const tm of [cTeams[1], cTeams[2], cTeams[3]]) {
        sb.setBoard(tm.members[0], sb.postTwistAnswer);
        sb.lockIn(tm.members[0]);
      }
      gC.closeSplitBrief();
      gC.endTrial(); gC.endGlitchReport(); gC.advance(); gC.advance(); gC.lockIn(); gC.advance();
      gC.computeEarnings(); gC.placeAllRemaining(); gC.finishRound();

      // Level 3: cTeams[0] and cTeams[3] pass lobby while cTeams[1] and cTeams[2] fail lobby -> cTeams[0] WIN
      gC.startNextRound(); gC.advance(); gC.advance();
      gC.start();
      for (const p of cTeams[0].active()) gC.mirrorConnect(p);
      for (const p of cTeams[3].active()) gC.mirrorConnect(p);
      cNow += 30000;
      gC.tick(); // cTeams[1] fails lobby
      cNow += 1000;
      gC.tick(); // showtime
      driveSetupAndWrap(gC, cTeams[0], { secLeft: 65, advanceTo: v => { cNow = v; } });
      if (!gC.didRun("runTrial")) {
        cNow += 75000;
        gC.tick();
      }
      gC.endTrial(); gC.endGlitchReport(); gC.advance(); gC.advance(); gC.lockIn(); gC.advance();
      gC.computeEarnings(); gC.placeAllRemaining(); gC.finishRound();

      // Round-trip via toJSON/fromJSON and verify trialResults + teamStandings persist
      const expectedHistory = { 1: true, 2: false, 3: true };
      const gCReloaded = EP.Game.fromJSON(JSON.parse(JSON.stringify(gC.toJSON())), { clock: () => cNow, hooks: EP.Bots.hooks });
      const reloadedMe = gCReloaded.players.find(p => p.id === cTeams[0].members[0].id);
      const reloadedTeam = gCReloaded.teamOf(reloadedMe);
      const rHist = gCReloaded.teamTrialResults(reloadedTeam);
      pdcSaveOk = rHist[1] === true && rHist[2] === false && rHist[3] === true &&
        reloadedTeam.trialWins === 2 &&
        JSON.stringify(gCReloaded.teamStandings().map(s => [s.team.id, s.wins])) ===
          JSON.stringify(gC.teamStandings().map(s => [s.team.id, s.wins]));

      const legacyRaw = JSON.parse(JSON.stringify(gC.toJSON()));
      for (const t of legacyRaw.teams) delete t.trialResults;
      const legacyTeamDirect = EP.Team.fromJSON(legacyRaw.teams[0], new Map(gC.players.map(p => [p.id, p])));
      const legacyGame = EP.Game.fromJSON(legacyRaw, { clock: () => cNow, hooks: EP.Bots.hooks });
      legacyNoTrialResultsOk =
        !!legacyTeamDirect.trialResults &&
        typeof legacyTeamDirect.trialResults === "object" &&
        !Array.isArray(legacyTeamDirect.trialResults) &&
        Object.keys(legacyTeamDirect.trialResults).length === 0 &&
        legacyGame.teams.every(t => !!t.trialResults && typeof t.trialResults === "object" && !Array.isArray(t.trialResults) && Object.keys(t.trialResults).length === 0) &&
        Object.keys(legacyGame.teamTrialResults(legacyGame.teams[0])).length === 0 &&
        Object.keys(legacyTeamDirect.toJSON().trialResults).length === 0;

      const mountPdc = () => {
        G = gCReloaded;
        ME = reloadedMe;
        S = {
          ...savedS,
          email: "pdc@icstars.org",
          code: "CYCLE60",
          name: ME.name,
          type: ME.type.key,
          arrived: true,
          step: 9,
          maxStep: 9,
        };
        G.recordAnomaly(ME, "L");
        resetRoundUI();
        render();
      };
      mountPdc();

      const pdcText = document.querySelector("#stage").textContent;
      const resPanel = [...document.querySelectorAll("#stage .panel")].find(p => p.textContent.includes("Your trial results"));
      const resRows = resPanel ? [...resPanel.querySelectorAll(".row")] : [];
      const exactHistoryRendered = resRows.length === 3 &&
        resRows[0].textContent.includes("Level 1") && resRows[0].textContent.includes("WIN") &&
        resRows[1].textContent.includes("Level 2") && resRows[1].textContent.includes("LOSS") &&
        resRows[2].textContent.includes("Level 3") && resRows[2].textContent.includes("WIN");
      const attrPanel = [...document.querySelectorAll("#stage .panel")].find(p => p.textContent.includes("Your 5 attributes"));
      const attrTxt = attrPanel ? attrPanel.textContent : "";
      const attrIdx = ATTR_ORDER.map(n => attrTxt.indexOf(n));
      const attrsOrdered = attrIdx.every((p, i) => p >= 0 && (i === 0 || p > attrIdx[i - 1])) &&
        ATTR_KEYS.every((k, i) => attrTxt.includes(ATTR_ORDER[i]) && attrTxt.includes(String(ME.attrs[k])));
      const standings = gCReloaded.teamStandings();
      const sRows = [...document.querySelectorAll("#stage table.levels tbody tr")];
      const standingsOk = sRows.length === standings.length &&
        sRows.every((tr, i) => tr.children[0].textContent === String(standings[i].place) &&
          tr.children[1].textContent.includes(standings[i].team.name) &&
          tr.children[2].textContent.trim() === standings[i].wins + " / 3");
      const lockedBox = document.querySelector("#stage .locked");
      pdcCoreOk = pdcText.includes("Presentation Day Complete") &&
        exactHistoryRendered &&
        pdcText.includes("Hearts: " + ME.hearts.count + "/3") &&
        pdcText.includes("Glitches: " + ME.glitches + "/2") &&
        pdcText.includes(ME.boardStatus()) &&
        attrsOrdered &&
        pdcText.includes(myTeam().name) &&
        pdcText.includes("2 / 3 trial wins") &&
        standingsOk &&
        !!lockedBox && lockedBox.textContent.includes("Geek Week") && !/Initiative/i.test(lockedBox.textContent) &&
        !!document.querySelector("#replay") && !!document.querySelector("#restart") &&
        !!document.querySelector("#nextLevel") &&
        !document.querySelector("#navNext").disabled &&
        document.querySelector("#navNext").textContent.includes("Start Level 4");
      pdcNoLeakOk = !LEAK_RE.test(pdcText) && !HARDCODED_TEAMS_RE.test(pdcText) && !/(^|[^a-z])bots?([^a-z]|$)/i.test(pdcText);

      // Check every boardStatus() state renders cleanly (Active, At risk, Glitching, Idle, Stuck; never OK)
      const origGlitches = ME.glitches, origIdle = ME.idle, origAttrs = { ...ME.attrs }, origHearts = ME.hearts.count;
      const seenFlags = {};
      ME.glitches = 0; ME.idle = false; ME.setAttrsForTest({ focus: 4, collab: 4, initiative: 4, grit: 4, composure: 4 }); ME.hearts.refill(3); render();
      seenFlags.Active = document.querySelector("#stage .flag").textContent.trim();
      ME.setAttrsForTest({ focus: 1 }); ME.hearts.empty(); render();
      seenFlags.Risk = document.querySelector("#stage .flag").textContent.trim();
      ME.idle = true; render();
      seenFlags.Idle = document.querySelector("#stage .flag").textContent.trim();
      ME.setAttrsForTest({ focus: -1 }); ME.idle = false; render();
      seenFlags.Glitching = document.querySelector("#stage .flag").textContent.trim();
      ME.glitches = 2; render();
      seenFlags.Stuck = document.querySelector("#stage .flag").textContent.trim();
      ME.glitches = origGlitches; ME.idle = origIdle; ME.setAttrsForTest(origAttrs); ME.hearts.empty(); ME.hearts.refill(origHearts);
      pdcStatusesOk = seenFlags.Active === "Active" && seenFlags.Risk === "At risk" &&
        seenFlags.Idle === "Idle" && seenFlags.Glitching === "Glitching" && seenFlags.Stuck === "Stuck";

      // Test Replay button from Presentation Day Complete
      mountPdc();
      document.querySelector("#replay").click();
      replayWorksOk = G === null && S.step === 3 && S.name === reloadedMe.name && S.email === "pdc@icstars.org" &&
        !("found" in S) && anomaliesFound() === 0 && !!document.querySelector('[data-type="coop"]');

      // Test Back to sign-in button from Presentation Day Complete
      mountPdc();
      document.querySelector("#restart").click();
      signOutWorksOk = G === null && S.step === 0 && !!document.querySelector("#signForm") &&
        savedName("pdc@icstars.org") === reloadedMe.name;
    } finally {
      if (currentTrialView && currentTrialView.cleanup) currentTrialView.cleanup();
      G = savedG; ME = savedME;
      S = savedS;
      render();
    }

    return {
      rankRowsMatch,
      failedOtherShownPlainly,
      tieLineOk,
      sumA1Ok,
      winLossA1Ok,
      cleanA1,
      ownLobbyFailOk,
      zeroDancerSummaryOk,
      attnZeroResultOk,
      pdcSaveOk,
      legacyNoTrialResultsOk,
      pdcCoreOk,
      pdcNoLeakOk,
      pdcStatusesOk,
      replayWorksOk,
      signOutWorksOk,
    };
  })()`);

  check("Level 3 result screen matches rules scores, exact attention, and ranking", res.rankRowsMatch && res.winLossA1Ok && res.cleanA1);
  check("Level 3 result screen hides trial tie rule line", res.tieLineOk);
  check("Level 3 result screen plainly shows lobby-failed teams (other and own)", res.failedOtherShownPlainly && res.ownLobbyFailOk);
  check("Level 3 result screen team summary matches rules lobby, setup hiccups, and dance averages", res.sumA1Ok && res.zeroDancerSummaryOk);
  check("Level 3 result screen shows ROOM EMPTIED when attention hits 0%", res.attnZeroResultOk);
  check("Presentation Day Complete preserves exact L1-L3 history across save/load and renders all required sections", res.pdcSaveOk && res.pdcCoreOk && res.pdcNoLeakOk);
  check("Team.fromJSON loads an older save without trialResults as empty", res.legacyNoTrialResultsOk);
  check("Presentation Day Complete shows boardStatus() (Active, At risk, Idle, Glitching, Stuck) and never OK", res.pdcStatusesOk);
  check("Presentation Day Complete Replay and Back to sign-in buttons reset session properly", res.replayWorksOk && res.signOutWorksOk);
}

/* Step 7: Dev jump (Ctrl+Shift+1 to 7) via DEV_JUMP flag, Game.jumpToLevel, and rules fast-forward. */
async function devJumpCases() {
  const sendJump = (n, opts = {}) => w.eval(
    `(() => { const ev = new KeyboardEvent("keydown", { key: String(${n}), code: "Digit${n}", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true, ...${JSON.stringify(opts)} }); const notCancelled = window.dispatchEvent(ev); return { notCancelled, defaultPrevented: ev.defaultPrevented }; })()`
  );
  const noScreenLeak = (lv, stageTxt, hudTxt) => {
    if (LEAK_RE.test(hudTxt || "")) return false;
    if (lv === 7) return !/Cooperative|Independent|Contrarian|Lifeline|Auditor|Exploit|Progress\s*\d+\s*\/\s*\d+/i.test(stageTxt);
    return !LEAK_RE.test(stageTxt);
  };

  try {
    // 1. Flag on by default and jump from Sign-in screen (G === null)
    check("DEV_JUMP flag is enabled in prototype", w.eval("DEV_JUMP === true"));
    w.eval('endSession(); S = fresh(); render();');
    await sleep(20);
    sendJump(3);
    await sleep(20);
    const fromLogin = w.eval('({ hasGame: !!G, level: G && G.level, gStep: G && G.step, sStep: S.step, name: S.name, isBot: ME && ME.isBot, idle: ME && ME.idle, running: G && G.running, timer: G && G.timer, stage: document.querySelector("#stage").textContent, hud: document.querySelector("#hud").textContent })');
    check(
      "Ctrl+Shift+3 from Sign-in creates session and lands on Level 3 Briefing",
      fromLogin.hasGame && fromLogin.level === 3 && fromLogin.gStep === "briefing" &&
        fromLogin.sStep === 5 && fromLogin.name === "Dev" && !fromLogin.isBot && !fromLogin.idle &&
        fromLogin.running && fromLogin.timer === null &&
        fromLogin.stage.includes("The Mirror: Presentation Day") &&
        noScreenLeak(3, fromLogin.stage, fromLogin.hud)
    );

    // 2. Every Ctrl+Shift+1 to 7 lands on a working screen for that level without leaks
    let allSevenLanded = true;
    let allSevenWorked = true;
    let level3IsMirrorLobby = false;
    let level5BlindBuildOk = false;
    let level7ReachedOver = false;
    let sevenDetail = "";

    for (let lv = 1; lv <= 7; lv++) {
      sendJump(lv);
      await sleep(20);
      const st = w.eval(`({ level: G.level, gStep: G.step, sStep: S.step, where: (document.querySelector("#where") || {}).textContent || "", stage: (document.querySelector("#stage") || {}).textContent || "", hud: (document.querySelector("#hud") || {}).textContent || "", navDis: document.querySelector("#navNext").disabled, hdr: BRIEFINGS[${lv}].header, title: BRIEFINGS[${lv}].title })`);
      const landed = st.level === lv && st.gStep === "briefing" && st.sStep === 5 &&
        st.where.includes("Level " + lv) &&
        st.stage.includes(st.hdr) && st.stage.includes(st.title) &&
        !st.navDis && noOkFlags() && noScreenLeak(lv, st.stage, st.hud);
      if (!landed) {
        allSevenLanded = false;
        sevenDetail += ` land${lv}`;
      }

      if (lv < 7) {
        next(); ready(); await sleep(15); // -> Open Floor (ready check)
        const ofStep = w.eval('({ gStep: G.step, sStep: S.step, hasWorld: !!document.querySelector("#world") })');
        finishTimedStep("openFloor"); await sleep(15); // -> Trial
        const tr = w.eval('({ gStep: G.step, sStep: S.step, stage: (document.querySelector("#stage") || {}).textContent || "", hud: (document.querySelector("#hud") || {}).textContent || "", shelter: !!document.querySelector("#shGrid") && !!document.querySelector("#shRotate"), sb: !!document.querySelector("#splitBoard") && !!document.querySelector("#splitNotesFeed"), mirLobby: !!document.querySelector("#mirrorSignalBtn") && !!document.querySelector("#lobbyCd"), autoBtn: !!document.querySelector("#runAuto"), judged: !!(document.querySelector("#subDraft") || document.querySelector("#castVote")), bb: !!document.querySelector("#bbPageLive"), bug: !!document.querySelector("#bugCode"), sub5: G.board().submissions.some(s => s.level === 5) })');
        if (!ofStep.hasWorld || ofStep.gStep !== "openFloor" || tr.gStep !== "trial" || tr.sStep !== 7 || !noScreenLeak(lv, tr.stage, tr.hud)) {
          allSevenWorked = false;
          sevenDetail += ` step${lv}`;
        }
        if (lv === 1 && !tr.shelter) { allSevenWorked = false; sevenDetail += " shelter1"; }
        if (lv === 2 && !tr.sb) { allSevenWorked = false; sevenDetail += " sb2"; }
        if (lv === 3) {
          level3IsMirrorLobby = tr.mirLobby && tr.stage.includes("PRESENTATION DAY") &&
            !tr.autoBtn && !tr.stage.includes("coming in Step") &&
            w.eval('G.mirrorPhase() === "lobby"') && !/(^|[^a-z])bots?([^a-z]|$)/i.test(tr.stage);
          if (!level3IsMirrorLobby) { allSevenWorked = false; sevenDetail += " mir3"; }
        }
        if (lv === 4) {
          finishTimedStep("geekWeek"); await sleep(15);
          if (!w.eval('G.didRun("runTrial")') || $("#navNext").disabled) { allSevenWorked = false; sevenDetail += " gw4"; }
        }
        if (lv === 5) {   // Level 5 is Blind Build: the page shows, and the trial closes at its timer
          if (!tr.bb || tr.judged) { allSevenWorked = false; sevenDetail += " bb5"; }
          finishTimedStep("blindBuild"); await sleep(15);
          level5BlindBuildOk = tr.bb && !tr.judged && w.eval('G.didRun("runTrial")') && !$("#navNext").disabled;
          if (!level5BlindBuildOk) { allSevenWorked = false; sevenDetail += " bb5close"; }
        }
        if (lv === 6 && (!tr.bug || tr.judged || tr.sub5)) { allSevenWorked = false; sevenDetail += " bug6"; }
      } else {
        next(); ready(); await sleep(15); // -> Graduation (ready check)
        const gradOk = w.eval('G.step === "graduation" && S.step === 9 && document.querySelector("#stage").textContent.includes("Final Performance Review")');
        for (let i = 0; i < 20; i++) { const b = $$("[data-pinc]").find(x => !x.disabled); if (!b) break; b.click(); await sleep(2); }
        next(); await sleep(15);
        finishTimedStep("graduation"); await sleep(15);   // only if someone still had points to place
        finishTimedStep("gauntlet"); await sleep(15);
        if ($("#xcsSkip")) { $("#xcsSkip").click(); await sleep(15); }   // the timeout's lose cutscene, then the end
        level7ReachedOver = gradOk && w.eval('G.over === true') &&
          /You exited Floor 60|Contract renewed/.test($("#stage").textContent) &&
          !/Cooperative|Independent|Contrarian|Lifeline|Auditor|Exploit/i.test($("#stage").textContent.split(w.eval("G.results().find(r => r.player === ME).ending")).join("").replace(/Secret path[\s\S]*?(?=Team standings)/, ""));   // your own ending (for example "Lifeline complete") is yours to see; other interns show only Exited or Contract renewed
        if (!level7ReachedOver) {
          allSevenWorked = false; sevenDetail += " grad7";
        }
      }
    }
    check("Ctrl+Shift+1 to 7 all land on target Briefing without leaks", allSevenLanded, sevenDetail || "1..7 ok");
    check("Ctrl+Shift+1 to 7 all advance onto working trial/graduation screens", allSevenWorked && level5BlindBuildOk && level7ReachedOver, sevenDetail || "1..7 ok");
    check("Jump into Level 3 shows Mirror lobby (not placeholder)", level3IsMirrorLobby);

    // 3. Forward jump keeps the same Game instance and fast-forwards through rules (including mid-Level 3 Showtime)
    sendJump(1); await sleep(15);
    w.eval('window._djG1 = G; window._djMe1 = ME; G.recordAnomaly(ME, "L");');
    sendJump(3); await sleep(15);
    const fwd13 = w.eval('({ sameGame: G === window._djG1, sameMe: ME === window._djMe1, level: G.level, step: G.step, keptClue: G.anomaliesFor(ME).includes("L"), res1: typeof G.teamTrialResults(myTeam())[1] === "boolean", res2: typeof G.teamTrialResults(myTeam())[2] === "boolean" })');
    next(); ready(); await sleep(15); // Open Floor (ready check)
    finishTimedStep("openFloor"); await sleep(15); // Mirror Lobby
    // Connect bots + human cleanly into Mirror Showtime via rules clock, then forward-jump to Level 5
    w.eval('(() => { const t0 = G.timer.deadline - 30000; G.tick(t0 + 16000); G.mirrorConnect(ME.id); if (G.timer && G.timer.name === "mirrorReveal") afterClose(G.tick(G.timer.deadline)); else render(); })()');
    await sleep(15);
    const inShowtimeBeforeJump = w.eval('G.mirrorPhase() === "showtime" && !!currentTrialView');
    sendJump(5); await sleep(15);
    const fwd35 = w.eval('({ sameGame: G === window._djG1, level: G.level, gStep: G.step, sStep: S.step, noView: currentTrialView === null, isBot: ME.isBot, idle: ME.idle, res3: typeof G.teamTrialResults(myTeam())[3] === "boolean", res4: typeof G.teamTrialResults(myTeam())[4] === "boolean" })');
    check(
      "Forward jump keeps same Game and fast-forwards rounds (including from mid-Level 3 Showtime)",
      fwd13.sameGame && fwd13.sameMe && fwd13.level === 3 && fwd13.step === "briefing" &&
        fwd13.keptClue && fwd13.res1 && fwd13.res2 &&
        inShowtimeBeforeJump && fwd35.sameGame && fwd35.level === 5 && fwd35.gStep === "briefing" &&
        fwd35.sStep === 5 && fwd35.noView && !fwd35.isBot && !fwd35.idle && fwd35.res3 && fwd35.res4
    );

    // 4. Same-level and backward jumps start a new Game and fast-forward; partial V[3] creation jump works
    w.eval('window._djG5 = G; G.recordAnomaly(ME, "L");');
    sendJump(5); await sleep(15); // same-level jump 5 -> 5
    const sameLv = w.eval('({ newGame: G !== window._djG5, level: G.level, step: G.step, clearedClues: G.anomaliesFor(ME).length === 0, r1: typeof G.teamTrialResults(myTeam())[1] === "boolean", r4: typeof G.teamTrialResults(myTeam())[4] === "boolean", r5: G.teamTrialResults(myTeam())[5] === undefined })');
    w.eval('window._djG5b = G;');
    sendJump(2); await sleep(15); // backward jump 5 -> 2
    const backLv = w.eval('({ newGame: G !== window._djG5b, level: G.level, step: G.step, r1: typeof G.teamTrialResults(myTeam())[1] === "boolean", r2: G.teamTrialResults(myTeam())[2] === undefined })');
    w.eval('endSession(); S = fresh(); S.email = "dj@icstars.org"; S.code = "CYCLE60"; S.name = "DjTest"; S.step = 3; S.maxStep = 3; S.type = "contra"; render();');
    await sleep(15);
    sendJump(3); await sleep(15);
    const partialCreationOk = w.eval('G.level === 3 && G.step === "briefing" && S.step === 5 && ME.type.key === "contra" && spendLeft() === 0 && JSON.stringify(S.spend) === JSON.stringify(EP.Bots.typicalSpend("contra")) && typeof G.teamTrialResults(myTeam())[1] === "boolean" && typeof G.teamTrialResults(myTeam())[2] === "boolean"');
    check(
      "Same-level and backward jumps start a new Game and fast-forward cleanly",
      sameLv.newGame && sameLv.level === 5 && sameLv.step === "briefing" && sameLv.clearedClues &&
        sameLv.r1 && sameLv.r4 && sameLv.r5 &&
        backLv.newGame && backLv.level === 2 && backLv.step === "briefing" &&
        backLv.r1 && backLv.r2 && partialCreationOk,
      JSON.stringify({ sameLv, backLv, partialCreationOk })
    );

    // 5. Save and load right after a jump, continue normally, and verify seeded EP.Rng determinism
    sendJump(3); await sleep(15);
    const saveCheck = w.eval(`(() => {
      const snap = JSON.stringify(G.toJSON());
      G = EP.Game.fromJSON(JSON.parse(snap), { hooks: EP.Bots.hooks });
      ME = G.players.find(p => p.id === ME.id);
      const snapAfter = JSON.stringify(G.toJSON());
      const stateOk = snap === snapAfter && G.level === 3 && G.step === "briefing" && G.running === true && G.timer === null;
      resetRoundUI();
      render();
      return { stateOk };
    })()`);
    next(); ready(); await sleep(15); // Open Floor (ready check)
    const afterLoadOf = w.eval('G.step === "openFloor" && G.timer && G.timer.name === "openFloor"');
    finishTimedStep("openFloor"); await sleep(15); // Mirror Lobby
    const afterLoadMir = w.eval('G.step === "trial" && G.mirrorPhase() === "lobby" && !!document.querySelector("#mirrorSignalBtn") && !!document.querySelector("#lobbyCd")');
    const detCheck = w.eval(`(() => {
      const mk = () => {
        const g = EP.Bots.soloGame({
          me: { name: "Det", type: "coop", spend: EP.Bots.typicalSpend("coop") },
          myTeam: { name: "Alpha", mates: ["M1", "M2", "M3"] },
          others: [{ name: "Beta", players: ["B1", "B2", "B3", "B4"] }, { name: "Gamma", players: ["C1", "C2", "C3", "C4"] }, { name: "Delta", players: ["D1", "D2", "D3", "D4"] }],
          rng: EP.Rng.seeded(999),
          hooks: EP.Bots.hooks,
        }).game;
        g._timer.clock = () => 100000;
        g.jumpToLevel(7);
        return JSON.stringify(g.toJSON());
      };
      const a = mk(), b = mk();
      const reloaded = EP.Game.fromJSON(JSON.parse(a), { clock: () => 100000, hooks: EP.Bots.hooks });
      return a === b && JSON.stringify(reloaded.toJSON()) === a && reloaded.level === 7 && reloaded.step === "briefing";
    })()`);
    check(
      "Save/load right after dev jump matches identically, continues normally, and uses seeded EP.Rng",
      saveCheck.stateOk && afterLoadOf && afterLoadMir && detCheck
    );

    // 6. With DEV_JUMP flag off, keys and devJump() do nothing
    sendJump(2); await sleep(15);
    w.eval('window._djKeep = G; DEV_JUMP = false;');
    const rOff3 = sendJump(3);
    await sleep(10);
    const rOff1 = sendJump(1);
    await sleep(10);
    w.eval('devJump(5);');
    await sleep(10);
    const offOk = w.eval('G === window._djKeep && G.level === 2 && G.step === "briefing" && S.step === 5') &&
      !rOff3.defaultPrevented && rOff3.notCancelled && !rOff1.defaultPrevented && rOff1.notCancelled;
    w.eval('DEV_JUMP = true;');
    check("With DEV_JUMP flag off, Ctrl+Shift+1..7 keys do nothing", offOk);

    // 7. Attendance popup swallows Ctrl+Shift+N while open (no sleep before keydown so 1s ATT.tick cannot close it first)
    next(); ready(); await sleep(10); // -> Open Floor (unpaused step, ready check)
    w.eval('ATT.show("popup", "<h2>Still there?</h2><p>Test</p>");');
    const attBefore = w.eval('ATT.isOpen()');
    const attKey = sendJump(4);
    await sleep(15);
    const attSwallowed = w.eval('!ATT.isOpen() && G === window._djKeep && G.level === 2 && G.step === "openFloor"');
    check(
      "Attendance popup swallows Ctrl+Shift+N without jumping",
      attBefore && attKey.defaultPrevented && !attKey.notCancelled && attSwallowed,
      JSON.stringify({ attBefore, attKey, attSwallowed, lv: w.eval("G.level"), step: w.eval("G.step") })
    );
  } finally {
    w.eval('DEV_JUMP = true; ATT.close(); delete window._djG1; delete window._djMe1; delete window._djG5; delete window._djG5b; delete window._djKeep; endSession(); S = fresh(); render();');
  }
}

/* Step 8: Level 3 mid-trial save/reload (lobby, reveal, reveal catch-up, Setup, Dance, showtime catch-up),
   live-stage lobby doors-close fail, and dev jump cleanup from mid-Level 3 Dance Showtime. */
async function mirrorStep8Cases() {
  const res = w.eval(`(() => {
    const LEAK_RE = /Cooperative|Independent|Contrarian|Secret path|Lifeline|Auditor|Exploit/i;
    const HARDCODED_TEAMS_RE = /Team Kestrel|Team Wren|Team Finch|Team Heron/i;
    const KEY_BY_DIR = { left: "ArrowLeft", up: "ArrowUp", right: "ArrowRight", down: "ArrowDown" };
    const formatAtt = val => {
      const n = Math.max(0, Math.min(100, typeof val === "number" && Number.isFinite(val) ? val : 0));
      return Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1);
    };
    const noOk = () => [...document.querySelectorAll("#stage .flag")].every(el => el.textContent.trim() !== "OK");
    const stageClean = () => {
      const txt = (document.querySelector("#stage") || {}).textContent || "";
      return !LEAK_RE.test(txt) && !/(^|[^a-z])bots?([^a-z]|$)/i.test(txt) && noOk();
    };
    const rankTableMatches = game => {
      const rank = game.trialRanking();
      const rows = [...document.querySelectorAll("#mirrorRankTable tbody tr")];
      return rank.length > 0 && rows.length === rank.length && rank.every((r, i) => {
        const c = [...rows[i].children].map(td => td.textContent);
        return c[0] === String(r.place) &&
          c[1].includes(r.team.name) &&
          c[2].includes(formatAtt(r.attention) + "%") &&
          c[3] === r.base + " / 7" &&
          c[4] === (r.won ? "Win" : "Loss");
      });
    };

    const makeLv3Session = (seed, getNow) => {
      const sess = EP.Bots.soloGame({
        me: { name: "Step8Me", type: "coop", spend: EP.Bots.typicalSpend("coop") },
        myTeam: { name: "Unit Alpha", mates: [] },
        others: [
          { name: "Unit Beta", players: [] },
          { name: "Unit Gamma", players: [] },
          { name: "Unit Delta", players: [] },
        ],
        rng: EP.Rng.seeded(seed),
        hooks: EP.Bots.hooks,
      });
      const g = sess.game;
      g._timer.clock = getNow;
      for (let round = 1; round <= 2; round++) {
        g.startNextRound();
        g.advance();
        g.advance();
        g.runTrial();
        g.endTrial();
        g.endGlitchReport();
        g.advance();
        g.advance();
        g.lockIn();
        g.advance();
        g.computeEarnings();
        g.placeAllRemaining();
        g.finishRound();
      }
      g.startNextRound();
      g.advance();
      g.advance();
      g.start();
      return sess;
    };

    const mountStage = (game, me, team, step = 7) => {
      if (currentTrialView && currentTrialView.cleanup) currentTrialView.cleanup();
      currentTrialView = null;
      G = game;
      ME = me;
      S = {
        ...fresh(),
        email: "step8@icstars.org",
        code: "CYCLE60",
        name: ME.name,
        type: ME.type.key,
        spend: EP.Bots.typicalSpend(ME.type.key),
        arrived: true,
        step,
        maxStep: Math.max(5, step),
      };
      resetRoundUI();
      render();
    };

    const origRaf = window.requestAnimationFrame;
    const origCancel = window.cancelAnimationFrame;
    const prevRainOn = typeof rainOn === "boolean" ? rainOn : false;
    if (typeof rainOn === "boolean") rainOn = false;
    let nextRafId = 1;
    const rafQueue = new Map();
    window.requestAnimationFrame = cb => {
      if (cb && cb.name === "rainFrame") return 0;
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    };
    window.cancelAnimationFrame = id => { rafQueue.delete(id); };
    const flushRaf = ts => {
      const batch = [...rafQueue.entries()];
      rafQueue.clear();
      for (const [, cb] of batch) cb(ts);
    };

    const sendJump = n => window.dispatchEvent(new KeyboardEvent("keydown", {
      key: String(n), code: "Digit" + n, ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true,
    }));

    try {
      // 1. Mid-lobby save/reload restores countdown, miss speed, and connected bots on stage
      let simNow = 20000000;
      const lobbySess = makeLv3Session(801, () => simNow);
      mountStage(lobbySess.game, lobbySess.me, lobbySess.team, 7);
      for (let i = 0; i < 60; i++) {
        const cur = document.querySelector("#mirrorSigCursor");
        if (cur && !cur.classList.contains("hot")) break;
        drawTimer();
      }
      document.querySelector("#mirrorSignalBtn").click();
      const earliestBotSec = Math.min(...G.mirror().botConnectTimes(myTeam()).map(b => b.seconds));
      simNow += earliestBotSec * 1000;
      let cl = G.tick();
      if (cl.length) afterClose(cl); else drawTimer();
      const preLobbySnap = JSON.parse(JSON.stringify(G.toJSON()));
      const preBtn = document.querySelector("#mirrorSignalBtn");
      const preBotConnectedIds = G.mirrorLobbyTeam(myTeam()).players.filter(p => p.playerId !== ME.id && p.connected).map(p => p.playerId);
      const preSpeed = preBtn.dataset.speed;
      const preZone = preBtn.dataset.zone;
      const preSecsLeft = G.secondsLeft();

      const reloadedLobbyG = EP.Game.fromJSON(preLobbySnap, { clock: () => simNow, hooks: EP.Bots.hooks });
      const reloadedLobbyMe = reloadedLobbyG.players.find(p => p.id === lobbySess.me.id);
      const reloadedLobbyTeam = reloadedLobbyG.teamOf(reloadedLobbyMe);
      mountStage(reloadedLobbyG, reloadedLobbyMe, reloadedLobbyTeam, 7);
      const postBtn = document.querySelector("#mirrorSignalBtn");
      const postBotTilesOk = preBotConnectedIds.length >= 1 && preBotConnectedIds.every(id => {
        const el = document.querySelector('[data-lobby-player="' + id + '"]');
        return !!el && el.classList.contains("in");
      });
      const lobbyReloadRestoredOk = G.mirrorPhase() === "lobby" &&
        (document.querySelector("#lobbyCd") || {}).textContent === preSecsLeft + "s" &&
        !!postBtn && postBtn.dataset.misses === "1" &&
        postBtn.dataset.speed === preSpeed && postBtn.dataset.zone === preZone &&
        (document.querySelector("#mirrorLobbyCount") || {}).textContent === (preBotConnectedIds.length + " of " + myTeam().active().length + " connected") &&
        postBotTilesOk && stageClean();

      simNow += Math.max(0, 16 - earliestBotSec) * 1000;
      cl = G.tick();
      if (cl.length) afterClose(cl); else drawTimer();
      for (let i = 0; i < 80; i++) {
        const cur = document.querySelector("#mirrorSigCursor");
        if (cur && cur.classList.contains("hot")) break;
        drawTimer();
      }
      document.querySelector("#mirrorSignalBtn").click();
      const midLobbyOk = lobbyReloadRestoredOk && G.mirrorPhase() === "reveal";

      // 2. Mid-reveal save/reload restores Crew Reveal and catches up into Showtime past deadline
      const snapReveal = JSON.parse(JSON.stringify(G.toJSON()));
      const preSlots = JSON.stringify(G.mirrorSetupSlots(myTeam()));
      const preCrew = JSON.stringify(G.mirrorCrew(myTeam()));
      const revG = EP.Game.fromJSON(snapReveal, { clock: () => simNow, hooks: EP.Bots.hooks });
      const revMe = revG.players.find(p => p.id === reloadedLobbyMe.id);
      const revTeam = revG.teamOf(revMe);
      mountStage(revG, revMe, revTeam, 7);
      const revealRestoredOk = G.mirrorPhase() === "reveal" &&
        !!document.querySelector("#mirrorCrewReveal") &&
        document.querySelector("#stage").textContent.includes("CREW LOCKED") &&
        JSON.stringify(G.mirrorSetupSlots(myTeam())) === preSlots &&
        JSON.stringify(G.mirrorCrew(myTeam())) === preCrew &&
        document.querySelectorAll("[data-setup-slot]").length === JSON.parse(preSlots).length &&
        document.querySelectorAll("[data-dance-player]").length === JSON.parse(preCrew).danceIds.length &&
        stageClean();

      const lateRevNow = snapReveal.timer.deadline + 200;
      const lateRevG = EP.Game.fromJSON(snapReveal, { clock: () => lateRevNow, hooks: EP.Bots.hooks });
      const lateRevMe = lateRevG.players.find(p => p.id === reloadedLobbyMe.id);
      const lateRevTeam = lateRevG.teamOf(lateRevMe);
      mountStage(lateRevG, lateRevMe, lateRevTeam, 7);
      const revealCatchupOk = G.mirrorPhase() === "showtime" &&
        !document.querySelector("#mirrorCrewReveal") &&
        !!document.querySelector("#attnBar") &&
        !!document.querySelector("#mirrorSetupFrame") &&
        stageClean();
      if (currentTrialView && currentTrialView.cleanup) currentTrialView.cleanup();
      currentTrialView = null;
      rafQueue.clear();

      // 3. Mid-showtime Setup save/reload restores step, penalties, seeded deck state, and attention on stage
      let tNow = 21000000;
      let setupSess = null;
      for (let seed = 1; seed <= 40; seed++) {
        tNow = 21000000 + seed * 100000;
        const cand = makeLv3Session(seed, () => tNow);
        tNow += 16000;
        cand.game.tick();
        cand.game.mirrorConnect(cand.me);
        tNow = cand.game.timer.deadline;
        cand.game.tick();
        const slots = cand.game.mirrorSetupSlots(cand.team);
        if (slots.length === 2 && slots[1].playerId === cand.me.id) {
          setupSess = cand;
          break;
        }
      }
      mountStage(setupSess.game, setupSess.me, setupSess.team, 7);
      // The player runs their own 5 steps from showtime: pass their own Cables, Sound and Mic through Game to reach their own Deck
      const myRun = () => G.mirrorSetupTeam(myTeam()).runs.find(r => r.playerId === ME.id);
      const ownSetupStepOnStage = !!document.querySelector("#mirrorCablesStep") && !document.querySelector("#mirrorWaitingView");
      for (const port of EP.MirrorData.ports) G.mirrorCableHit(ME, port);
      G.mirrorSoundHeld(ME);
      for (let k = 0; k < 200 && G.mirrorSetupView(ME).currentStep === "mic"; k++) {
        if (G.mirrorSetupView(ME).mic.flashing) {
          tNow += 250;
          const c = G.tick();
          if (c.length) afterClose(c);
          continue;
        }
        const r = myRun();
        G.mirrorMicTap(ME, r.mic.sequence[r.mic.index]);
      }
      drawTimer();
      const wrongFileIdx = EP.MirrorData.files.findIndex(f => !f.correct);
      document.querySelector('[data-file="' + wrongFileIdx + '"]').click();
      const stBeforeDeck = myRun();
      const teamPenBeforeDeck = G.mirrorSetupTeam(myTeam()).penalties;
      const attBeforeDeck = Math.round(G.mirrorAttention(myTeam()));
      const snapSetup = JSON.parse(JSON.stringify(G.toJSON()));
      if (currentTrialView && currentTrialView.cleanup) currentTrialView.cleanup();
      currentTrialView = null;
      rafQueue.clear();

      const relSetupG = EP.Game.fromJSON(snapSetup, { clock: () => tNow, hooks: EP.Bots.hooks });
      const relSetupMe = relSetupG.players.find(p => p.id === setupSess.me.id);
      const relSetupTeam = relSetupG.teamOf(relSetupMe);
      mountStage(relSetupG, relSetupMe, relSetupTeam, 7);
      const stAfterDeck = myRun();
      const domOrderAfter = [...document.querySelectorAll("[data-file]")].map(b => Number(b.dataset.file));
      const wrongBtnAfter = document.querySelector('[data-file="' + wrongFileIdx + '"]');
      const midSetupReloadOk = ownSetupStepOnStage && G.mirrorPhase() === "showtime" &&
        G.mirrorSetupTeam(myTeam()).penalties === teamPenBeforeDeck &&
        JSON.stringify(stAfterDeck.completedSteps) === JSON.stringify(stBeforeDeck.completedSteps) &&
        !!document.querySelector("#mirrorDeckStep") &&
        JSON.stringify(domOrderAfter) === JSON.stringify(stBeforeDeck.deck.fileOrder) &&
        JSON.stringify(stAfterDeck.deck.fileOrder) === JSON.stringify(stBeforeDeck.deck.fileOrder) &&
        stAfterDeck.penalties === stBeforeDeck.penalties &&
        (document.querySelector("#attnPct") || {}).textContent === attBeforeDeck + "%" &&
        !!wrongBtnAfter && wrongBtnAfter.disabled && wrongBtnAfter.classList.contains("bad") &&
        ["cables", "sound", "mic"].every(k => document.querySelector('[data-setup-step="' + k + '"]').dataset.stepState === "done") &&
        document.querySelector('[data-setup-step="deck"]').dataset.stepState === "live" &&
        stageClean();

      // 4. Reloaded Setup flow completes deck, Q&A, wrap up, and reaches Presentation Day Complete without leaks
      const signedIdx = EP.MirrorData.files.findIndex(f => f.correct);
      document.querySelector('[data-file="' + signedIdx + '"]').click();
      for (let q = 0; q < EP.MirrorData.qaItems.length; q++) {
        const stQ = myRun();
        if (!stQ || G.mirrorSetupView(ME).currentStep !== "qa") break;
        const item = EP.MirrorData.qaItems[stQ.qa.order[stQ.qa.index]];
        document.querySelector('[data-qa="' + item.correctIndex + '"]').click();
      }
      // Done first: wait for the rest of the Setup Crew, then Wrap up shows for this player too
      const waitedForCrew = G.mirrorSetupView(ME).currentStep === "waiting" && !!document.querySelector("#mirrorWaitingView") && !document.querySelector("#wrapUp");
      for (let sec = 0; sec < 60 && G.mirrorSetupView(ME).currentStep !== "wrapUp"; sec++) {
        tNow += 1000;
        const c = G.tick();
        if (c.length) afterClose(c); else drawTimer();
      }
      document.querySelector("#wrapUp").click();
      const setupTrialResultOk = waitedForCrew && G.didRun("runTrial") &&
        !!document.querySelector("#mirrorResult") &&
        rankTableMatches(G) &&
        !document.querySelector("#navNext").disabled &&
        stageClean();

      goForward(); document.querySelector("#readyGo").click(); // -> Glitch Report (step 8)
      document.querySelector("#skipAcc").click();
      if (G.timer && G.timer.name === "glitchReport") {
        tNow = G.timer.deadline;
        afterClose(G.tick());
      }
      if (G.timer && G.timer.name === "giftWindow") {
        tNow = G.timer.deadline;
        afterClose(G.tick());
      }
      const gwAutoAdvancedOk = S.step === 9 && G.step === "statsUpdate";
      for (let i = 0; i < 15; i++) {
        const pInc = document.querySelector("[data-pinc]:not([disabled])");
        if (!pInc) break;
        pInc.click();
      }
      goForward(); // -> Presentation Day Complete
      if (G.timer && G.timer.name === "statsUpdate") {
        tNow = G.timer.deadline;
        afterClose(G.tick());
      }
      const pdcTxt = (document.querySelector("#stage") || {}).textContent || "";
      const resPanel = [...document.querySelectorAll("#stage .panel")].find(p => p.textContent.includes("Your trial results"));
      const resRows = resPanel ? [...resPanel.querySelectorAll(".row")] : [];
      const setupReachesPdcOk = setupTrialResultOk &&
        gwAutoAdvancedOk &&
        G.level === 3 && G.step === "intermission" && roundDone() &&
        pdcTxt.includes("Presentation Day Complete") &&
        resRows.length === 3 &&
        pdcTxt.includes("Geek Week") &&
        !!document.querySelector("#replay") &&
        !!document.querySelector("#restart") &&
        !HARDCODED_TEAMS_RE.test(pdcTxt) &&
        stageClean();

      // 5. Mid-showtime Dance Crew save/reload restores boost, penalties, and setup progress then finishes on bot wrap up
      if (currentTrialView && currentTrialView.cleanup) currentTrialView.cleanup();
      currentTrialView = null;
      rafQueue.clear();
      let dNow = 23000000;
      let danceSess = null;
      for (let seed = 1; seed <= 40; seed++) {
        dNow = 23000000 + seed * 100000;
        const cand = makeLv3Session(seed, () => dNow);
        dNow += 16000;
        cand.game.tick();
        cand.game.mirrorConnect(cand.me);
        dNow = cand.game.timer.deadline;
        cand.game.tick();
        if (cand.game.mirrorRole(cand.me) === "dance") {
          danceSess = cand;
          break;
        }
      }
      mountStage(danceSess.game, danceSess.me, danceSess.team, 7);
      flushRaf(1000);
      for (let i = 1; i <= 10; i++) {
        dNow += 250;
        G.tick();
        flushRaf(1000 + i * 250);
      }
      const perfNote = document.querySelector('[data-note-zone="perfect"]');
      if (perfNote) {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: KEY_BY_DIR[perfNote.dataset.noteDir], bubbles: true, cancelable: true }));
      }
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }));
      dNow += 5000;
      const clD5 = G.tick();
      if (clD5.length) afterClose(clD5); else drawTimer();
      const preDanceAtt = Math.round(G.mirrorAttention(myTeam()));
      const preDanceTeam = G.mirrorDanceTeam(myTeam());
      const preDanceBoostStr = (document.querySelector("#teamDanceBoost") || {}).textContent;
      const preDancePenStr = (document.querySelector("#teamDancePen") || {}).textContent;
      const snapDanceNow = dNow;
      const snapDance = JSON.parse(JSON.stringify(G.toJSON()));
      if (currentTrialView && currentTrialView.cleanup) currentTrialView.cleanup();
      currentTrialView = null;
      rafQueue.clear();

      let rNow = snapDanceNow;
      const relDanceG = EP.Game.fromJSON(snapDance, { clock: () => rNow, hooks: EP.Bots.hooks });
      const relDanceMe = relDanceG.players.find(p => p.id === danceSess.me.id);
      const relDanceTeam = relDanceG.teamOf(relDanceMe);
      mountStage(relDanceG, relDanceMe, relDanceTeam, 7);
      const danceReloadRestoredOk = !!document.querySelector("#mirrorDancePanel") &&
        !!document.querySelector("#lane") &&
        rafQueue.size === 1 &&
        (document.querySelector("#myDanceBoost") || {}).textContent.includes("+3 / 45") &&
        (document.querySelector("#danceHits") || {}).textContent === "1" &&
        (document.querySelector("#danceStrays") || {}).textContent === "1" &&
        (document.querySelector("#teamDanceBoost") || {}).textContent === preDanceBoostStr &&
        (document.querySelector("#teamDancePen") || {}).textContent === preDancePenStr &&
        (document.querySelector("#attnPct") || {}).textContent === preDanceAtt + "%" &&
        G.mirrorDanceTeam(myTeam()).dancers.find(d => d.playerId === ME.id).boost === 3 &&
        preDanceTeam.dancers.length === G.mirrorDanceTeam(myTeam()).dancers.length &&
        document.querySelector('[data-setup-step="cables"]').dataset.stepState === "done" &&
        stageClean();

      flushRaf(6000);
      for (let i = 1; i <= 10 && !document.querySelector('[data-note-zone="perfect"]'); i++) {
        rNow += 250;
        G.tick();
        flushRaf(6000 + i * 250);
      }
      const perfNote2 = document.querySelector('[data-note-zone="perfect"]');
      if (perfNote2) {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: KEY_BY_DIR[perfNote2.dataset.noteDir], bubbles: true, cancelable: true }));
      }
      const boostAfter2ndHit = G.mirrorDanceTeam(myTeam()).dancers.find(d => d.playerId === ME.id).boost;
      for (let s = 0; s < 45 && !G.didRun("runTrial"); s++) {
        rNow += 1000;
        const c = G.tick();
        if (c.length) afterClose(c); else drawTimer();
      }
      const danceFinishesOk = danceReloadRestoredOk &&
        boostAfter2ndHit === 6 &&
        G.didRun("runTrial") &&
        !document.querySelector("#lane") &&
        rafQueue.size === 0 &&
        !!document.querySelector("#mirrorResult") &&
        rankTableMatches(G) &&
        !document.querySelector("#navNext").disabled &&
        stageClean();

      // 6. Mid-showtime save/reload past deadline catches up to closed trial result on stage
      if (currentTrialView && currentTrialView.cleanup) currentTrialView.cleanup();
      currentTrialView = null;
      rafQueue.clear();
      const lateShowNow = snapDance.timer.deadline + 1000;
      const lateShowG = EP.Game.fromJSON(snapDance, { clock: () => lateShowNow, hooks: EP.Bots.hooks });
      const lateShowMe = lateShowG.players.find(p => p.id === danceSess.me.id);
      const lateShowTeam = lateShowG.teamOf(lateShowMe);
      mountStage(lateShowG, lateShowMe, lateShowTeam, 7);
      const showtimeCatchupOk = G.didRun("runTrial") &&
        !!document.querySelector("#mirrorResult") &&
        rankTableMatches(G) &&
        !document.querySelector("#navNext").disabled &&
        stageClean();

      // 7. Live-stage lobby doors-close fail scores 0, shows LOBBY FAILED, and unlocks All-hands
      if (currentTrialView && currentTrialView.cleanup) currentTrialView.cleanup();
      currentTrialView = null;
      rafQueue.clear();
      let failNow = 25000000;
      const failSess = makeLv3Session(809, () => failNow);
      mountStage(failSess.game, failSess.me, failSess.team, 7);
      failNow += 29000;
      const cl29 = G.tick();
      if (cl29.length) afterClose(cl29); else drawTimer();
      const openAt29Ok = G.mirrorPhase() === "lobby" &&
        (document.querySelector("#lobbyCd") || {}).textContent === "1s" &&
        document.querySelector("#navNext").disabled;
      failNow += 1000;
      const cl30 = G.tick();
      if (cl30.length) afterClose(cl30); else drawTimer();
      const failRank = G.trialRanking();
      const failMine = failRank.find(r => r.team === myTeam());
      const failRow = document.querySelector('#mirrorRankTable tbody tr[data-team-id="' + myTeam().id + '"]');
      const failResTxt = (document.querySelector("#mirrorResult") || {}).textContent || "";
      const lobbyFailStageOk = openAt29Ok &&
        G.didRun("runTrial") &&
        G.mirrorFailReason(myTeam()) === "lobby" &&
        !!failMine && failMine.base === 0 && failMine.attention === 0 && failMine.failReason === "lobby" &&
        !!document.querySelector("#mirrorLobbyFailed") &&
        document.querySelector("#mirrorLobbyFailed").textContent.includes("LOBBY FAILED") &&
        failResTxt.includes("Score 0 of 7.") &&
        rankTableMatches(G) &&
        !!failRow && failRow.dataset.failReason === "lobby" &&
        failRow.textContent.includes("Failed lobby") && failRow.textContent.includes("0%") && failRow.textContent.includes("0 / 7") &&
        !document.querySelector("#navNext").disabled &&
        /All-hands/.test(document.querySelector("#navNext").textContent) &&
        stageClean();
      goForward(); document.querySelector("#readyGo").click();
      const lobbyFailAdvancesOk = lobbyFailStageOk && G.step === "glitchReport" && S.step === 8;

      // 8. Backward and same-level dev jump from mid-Level 3 Dance Showtime cleans up loop and starts fresh Game
      if (currentTrialView && currentTrialView.cleanup) currentTrialView.cleanup();
      currentTrialView = null;
      rafQueue.clear();
      const djDanceG = EP.Game.fromJSON(snapDance, { clock: () => snapDanceNow, hooks: EP.Bots.hooks });
      const djDanceMe = djDanceG.players.find(p => p.id === danceSess.me.id);
      const djDanceTeam = djDanceG.teamOf(djDanceMe);
      mountStage(djDanceG, djDanceMe, djDanceTeam, 7);
      const mountedDanceOk = !!document.querySelector("#lane") && rafQueue.size === 1;
      const oldG = G, oldTeam = myTeam(), oldMe = ME;
      const oldStraysBefore = oldG.mirrorDanceTeam(oldTeam).dancers.find(d => d.playerId === oldMe.id).strays;

      sendJump(3); // same-level jump from mid-Level 3 Dance Showtime
      const jump3G = G;
      const sameLvCleanupOk = mountedDanceOk &&
        G !== oldG &&
        G.level === 3 && G.step === "briefing" && S.step === 5 &&
        currentTrialView === null &&
        rafQueue.size === 0 &&
        !document.querySelector("#lane") &&
        stageClean();
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
      const oldListenerRemovedOk = oldG.mirrorDanceTeam(oldTeam).dancers.find(d => d.playerId === oldMe.id).strays === oldStraysBefore;

      sendJump(1); // backward jump 3 -> 1
      const back1Ok = G !== oldG && G !== jump3G &&
        G.level === 1 && G.step === "briefing" && S.step === 5 &&
        document.querySelector("#stage").textContent.includes("Fallout Shelter: Team Week") &&
        stageClean();

      return {
        midLobbyOk,
        revealRestoredOk,
        revealCatchupOk,
        midSetupReloadOk,
        setupReachesPdcOk,
        danceFinishesOk,
        showtimeCatchupOk,
        lobbyFailAdvancesOk,
        devJumpCleanupOk: sameLvCleanupOk && oldListenerRemovedOk && back1Ok,
      };
    } finally {
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCancel;
      if (typeof rainOn === "boolean") {
        rainOn = prevRainOn;
        if (prevRainOn && typeof origRaf === "function") origRaf(rainFrame);
      }
      if (currentTrialView && currentTrialView.cleanup) currentTrialView.cleanup();
      endSession();
      S = fresh();
      render();
    }
  })()`);

  check("Level 3 mid-lobby save/reload restores countdown, miss speed, and connected bots on stage", res.midLobbyOk);
  check("Level 3 mid-reveal save/reload restores Crew Reveal and catches up into Showtime past deadline", res.revealRestoredOk && res.revealCatchupOk);
  check("Level 3 mid-showtime Setup save/reload restores step, penalties, seeded deck state, and attention on stage", res.midSetupReloadOk);
  check("Reloaded Level 3 Setup flow completes deck, Q&A, wrap up, and reaches Presentation Day Complete without leaks", res.setupReachesPdcOk);
  check("Level 3 mid-showtime Dance Crew save/reload restores boost, penalties, and setup progress then finishes on bot wrap up", res.danceFinishesOk);
  check("Level 3 mid-showtime save/reload past deadline catches up to closed trial result on stage", res.showtimeCatchupOk);
  check("Level 3 live-stage lobby doors-close fail scores 0, shows LOBBY FAILED, and unlocks All-hands", res.lobbyFailAdvancesOk);
  check("Backward and same-level dev jump from mid-Level 3 Dance Showtime cleans up loop and starts fresh Game", res.devJumpCleanupOk);
}

/* Step 1: Attendance injected clock and server-ready tick (V-18, V-19). */
async function attendanceClockAndTickCases() {
  const attSrc = fs.readFileSync(path.join(repo, "attendance-view.js"), "utf8");
  check("attendance-view.js has no Date.now()", !/\bDate\.now\b/.test(attSrc));
  check("attendance-view.js has no setInterval", !/\bsetInterval\b/.test(attSrc));
  check("attendance-view.js uses performance.now() for mouse-move throttle", /\bperformance\.now\s*\(\)/.test(attSrc));

  const res = w.eval(`(() => {
    const origPerfNow = window.performance.now.bind(window.performance);
    const origPerfDesc = Object.getOwnPropertyDescriptor(window.performance, "now");
    let fakePerf = origPerfNow() + 2000;
    Object.defineProperty(window.performance, "now", { configurable: true, writable: true, value: () => fakePerf });
    try {
      let simNow = 10000000;
      const sess = EP.Bots.soloGame({
        me: { name: "AttMe", type: "coop", spend: EP.Bots.typicalSpend("coop") },
        rng: EP.Rng.seeded(105),
        hooks: EP.Bots.hooks,
      });
      const g = sess.game;
      g._timer.clock = () => simNow;
      const human2 = sess.team.mates(sess.me)[0];
      human2.isBot = false;
      g.start();
      g.startNextRound();
      g.advance(); // -> openFloor (Attendance active for both humans)

      G = g;
      ME = sess.me;
      S = {
        ...fresh(),
        email: "att@icstars.org",
        code: "CYCLE60",
        name: ME.name,
        type: ME.type.key,
        spend: EP.Bots.typicalSpend(ME.type.key),
        arrived: true,
        step: 6,
        maxStep: 6,
      };
      resetRoundUI();
      render();

      simNow = 10059000;
      const before60 = G.checkAttendance();
      simNow = 10060000;
      const at60 = G.checkAttendance();
      const defaultClockPopupOk = before60.length === 0 &&
        at60.length === 2 &&
        at60.every(e => e.state === "popup" && e.msLeft === 15000);

      ATT.sync(at60);
      const syncShowOk = ATT.isOpen() &&
        ATT.kind() === "popup" &&
        (document.querySelector("#attSec") || {}).textContent === "15";

      simNow = 10065000;
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "a", code: "KeyA", bubbles: true, cancelable: true }));
      window.dispatchEvent(new KeyboardEvent("keyup", { key: "a", code: "KeyA", bubbles: true, cancelable: true }));
      const keyUsesGameClockOk = !ATT.isOpen() && ME.lastActivity === 10065000;

      simNow = 10075000;
      const poll75 = G.pollAttendance();
      const h2Miss = poll75.find(e => e.player === human2);
      const closedTabOtherHumanMissedOk = !!h2Miss &&
        h2Miss.state === "missed" &&
        human2.idle === true &&
        human2.attendancePending === true &&
        !ME.idle &&
        !ME.attendancePending;

      simNow = 10125000;
      drawTimer();
      const popupAt15Ok = ATT.isOpen() &&
        ATT.kind() === "popup" &&
        (document.querySelector("#attSec") || {}).textContent === "15";

      simNow = 10130000;
      drawTimer();
      const popupCountdownOk = ATT.isOpen() &&
        ATT.kind() === "popup" &&
        (document.querySelector("#attSec") || {}).textContent === "10";

      simNow = 10140000;
      drawTimer();
      const missShownOk = ME.idle === true &&
        ME.attendancePending === true &&
        ATT.isOpen() &&
        ATT.kind() === "missed" &&
        ((document.querySelector("#attT") || {}).parentElement || {}).textContent.includes("You missed the check-in. You are Glitching.");

      document.querySelector("#attOk").click();
      const okClickClearsOk = !ATT.isOpen() && !ME.idle && ME.lastActivity === 10140000;

      simNow = 10145000;
      window.dispatchEvent(new Event("pointermove"));
      const move1Ok = ME.lastActivity === 10145000;

      simNow = 10146000;
      fakePerf += 500;
      window.dispatchEvent(new Event("pointermove"));
      const moveThrottledOk = ME.lastActivity === 10145000;

      fakePerf += 500;
      window.dispatchEvent(new Event("pointermove"));
      const moveAfterThrottleOk = ME.lastActivity === 10146000;

      simNow = 10206000;
      drawTimer();
      const openBeforePause = ATT.isOpen() && ATT.kind() === "popup";
      G.advance();
      G.runTrial();
      G.endTrial(); // -> glitchReport (paused step)
      drawTimer();
      const pauseClosesPopupOk = openBeforePause && !ATT.isOpen() && ME.attendancePaused === true;

      return {
        defaultClockPopupOk,
        syncShowOk,
        keyUsesGameClockOk,
        closedTabOtherHumanMissedOk,
        popupAt15Ok,
        popupCountdownOk,
        missShownOk,
        okClickClearsOk,
        moveThrottleOk: move1Ok && moveThrottledOk && moveAfterThrottleOk,
        pauseClosesPopupOk,
      };
    } finally {
      if (origPerfDesc) Object.defineProperty(window.performance, "now", origPerfDesc);
      else delete window.performance.now;
      ATT.close();
      endSession();
      S = fresh();
      render();
    }
  })()`);

  check("Game.checkAttendance() defaults to Game clock and checks all human players", res.defaultClockPopupOk);
  check("AttendanceView.sync() displays popup from Game.pollAttendance() and key answer uses Game clock", res.syncShowOk && res.keyUsesGameClockOk);
  check("Game.pollAttendance() checks other human players even with no open tab", res.closedTabOtherHumanMissedOk);
  check("drawTimer() polls attendance, updates popup countdown, shows missed dialog, and OK clears idle", res.popupAt15Ok && res.popupCountdownOk && res.missShownOk && res.okClickClearsOk);
  check("attendance-view.js 1s mouse-move throttle uses performance.now() while Game.activity uses Game clock", res.moveThrottleOk);
  check("Entering a paused step closes open Attendance popup cleanly", res.pauseClosesPopupOk);
}

/* Step 2: Game clock sync, Gift Window auto-advance, and timer banner alignment (V-01, V-02, V-11). */
async function timerBannerAndSyncCases() {
  const res = w.eval(`(() => {
    try {
      endSession();
      S = fresh();
      S.email = "step2@icstars.org";
      S.code = "CYCLE60";
      S.name = "Step2Me";
      S.draft = "Step2Me";
      S.type = "coop";
      S.spend = EP.Bots.typicalSpend("coop");
      S.step = 3;
      S.maxStep = 3;
      render();

      // 1. Arrival cutscene does not start the game clock
      goForward(); // -> Step 4 arrival cutscene (elev)
      const elevNoClockOk = S.step === 4 && !S.arrived &&
        G.running === false &&
        G.timerView() === null &&
        document.querySelector("#banner").hidden === true;

      skipArrival(); // -> role briefing
      const roleLines = ROLE_BRIEF[S.type].lines.length;
      for (let i = 0; i < roleLines; i++) arrivalAdvance();
      if (!S.arrived) arrivalAdvance();
      const lobbyNoClockOk = S.step === 4 && S.arrived === true &&
        G.running === false &&
        G.timerView() === null &&
        document.querySelector("#banner").hidden === true;

      // Clicking Start Level 1 starts the game clock and enters Briefing (untimed)
      goForward();
      document.querySelector("#readyGo").click();
      const startLevelStartsClockOk = S.step === 5 && G.level === 1 && G.step === "briefing" &&
        G.running === true &&
        G.timerView() === null &&
        document.querySelector("#banner").hidden === true;

      let simNow = 20000000;
      G._timer.clock = () => simNow;

      goForward();
      document.querySelector("#readyGo").click(); // -> Open Floor (90s)
      const tvOpen = G.timerView();
      const openFloorBannerOk = S.step === 6 && G.step === "openFloor" &&
        !!tvOpen && tvOpen.name === "openFloor" && tvOpen.secondsLeft === 90 &&
        document.querySelector("#banner").hidden === false &&
        document.querySelector("#bannerT").textContent === "Open Floor" &&
        document.querySelector("#tmr").textContent === "1:30";

      simNow = G.timer.deadline;
      afterClose(G.tick());
      G.activity(ME); // -> Fallout Shelter Trial (120s, closes at its timer)
      render();
      simNow = G.timer.deadline;
      afterClose(G.tick());
      G.activity(ME);
      goForward();
      document.querySelector("#readyGo").click(); // -> Glitch Report (30s)

      const tvGlitch0 = G.timerView();
      const glitchStartBannerOk = S.step === 8 && G.step === "glitchReport" &&
        !!tvGlitch0 && tvGlitch0.name === "glitchReport" && tvGlitch0.secondsLeft === 30 &&
        document.querySelector("#banner").hidden === false &&
        document.querySelector("#bannerT").textContent === "Glitch Report" &&
        document.querySelector("#tmr").textContent === "0:30" &&
        !document.querySelector("#gwTmr");

      // Mutating returned timerView object does not mutate Game state
      tvGlitch0.secondsLeft = 999;
      tvGlitch0.name = "bogus";
      const timerViewReadOnlyOk = G.timerView().name === "glitchReport" && G.timerView().secondsLeft === 30;

      simNow += 12000;
      drawTimer();
      const tvGlitch18 = G.timerView();
      const glitchTickBannerOk = !!tvGlitch18 && tvGlitch18.name === "glitchReport" && tvGlitch18.secondsLeft === 18 &&
        document.querySelector("#bannerT").textContent === "Glitch Report" &&
        document.querySelector("#tmr").textContent === "0:18";

      // Banner reads strictly from G.timerView(), never guessing from S.step (even if S.step lags)
      S.step = 7;
      render();
      const bannerIgnoresStaleStepOk = document.querySelector("#banner").hidden === false &&
        document.querySelector("#bannerT").textContent === "Glitch Report" &&
        document.querySelector("#tmr").textContent === "0:18";

      // Closing Glitch Report timer syncs S.step to G.step (8) and updates banner to Gift Window
      simNow += 18000;
      afterClose(G.tick());
      const tvGift0 = G.timerView();
      const glitchCloseSyncsOk = S.step === 8 && G.step === "giftWindow" &&
        !!tvGift0 && tvGift0.name === "giftWindow" && tvGift0.secondsLeft === 30 &&
        document.querySelector("#banner").hidden === false &&
        document.querySelector("#bannerT").textContent === "Gift Window" &&
        document.querySelector("#tmr").textContent === "0:30" &&
        (document.querySelector("#gwTmr") || {}).textContent === "0:30";

      simNow += 10000;
      drawTimer();
      const giftTickOk = G.timerView().secondsLeft === 20 &&
        document.querySelector("#bannerT").textContent === "Gift Window" &&
        document.querySelector("#tmr").textContent === "0:20" &&
        (document.querySelector("#gwTmr") || {}).textContent === "0:20";

      // Gift Window auto-advances All-Hands to Stats Update when it closes; banner matches G.timerView()
      simNow += 20000;
      afterClose(G.tick());
      const tvStats0 = G.timerView();
      const giftAutoAdvanceOk = S.step === 9 && G.step === "statsUpdate" &&
        !!tvStats0 && tvStats0.name === "statsUpdate" && tvStats0.secondsLeft === 30 &&
        document.querySelector("#banner").hidden === false &&
        document.querySelector("#bannerT").textContent === "Stats Update" &&
        document.querySelector("#tmr").textContent === "0:30" &&
        !document.querySelector("#gwTmr");

      simNow += 11000;
      drawTimer();
      const tvStats19 = G.timerView();
      const statsTickBannerOk = !!tvStats19 && tvStats19.name === "statsUpdate" && tvStats19.secondsLeft === 19 &&
        document.querySelector("#bannerT").textContent === "Stats Update" &&
        document.querySelector("#tmr").textContent === "0:19";

      // Stats Update close ends round (intermission) and hides banner
      simNow += 19000;
      afterClose(G.tick());
      const statsCloseBannerOk = S.step === 9 && G.step === "intermission" && roundDone() &&
        G.timerView() === null &&
        document.querySelector("#banner").hidden === true;

      return {
        arrivalNoClockOk: elevNoClockOk && lobbyNoClockOk && startLevelStartsClockOk,
        openFloorBannerOk,
        glitchBannerOk: glitchStartBannerOk && timerViewReadOnlyOk && glitchTickBannerOk && bannerIgnoresStaleStepOk,
        giftBannerAndSyncOk: glitchCloseSyncsOk && giftTickOk,
        giftAutoAdvanceAndStatsOk: giftAutoAdvanceOk && statsTickBannerOk && statsCloseBannerOk,
      };
    } finally {
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      render();
    }
  })()`);

  check("Arrival cutscene does not start game clock until Start Level 1", res.arrivalNoClockOk);
  check("Open Floor banner reads label and countdown from Game.timerView()", res.openFloorBannerOk);
  check("Glitch Report banner label and seconds match Game.timerView() even if S.step lags", res.glitchBannerOk);
  check("Timer close syncs S.step to G.step and Gift Window banner matches Game.timerView()", res.giftBannerAndSyncOk);
  check("All-Hands auto-advances to Stats Update on Gift Window close and Stats Update banner matches Game.timerView()", res.giftAutoAdvanceAndStatsOk);
}

/* Step 3a: Level 3 seeds (Lobby cursor, Cables bag, Sound Check spikes and jitter) from MirrorTrial's seeded Rng (V-28, V-32, V-33). */
async function mirrorStep3aSeedCases() {
  const mvSrc = fs.readFileSync(path.join(repo, "mirror-view.js"), "utf8");
  check("mirror-view.js has no Math.random()", !/\bMath\.random\b/.test(mvSrc));
  check("mirror-view.js has no shuffleArr", !/\bshuffleArr\b/.test(mvSrc));

  const res = w.eval(`(() => {
    const startLv3 = (seed, getNow) => {
      const sess = EP.Bots.soloGame({
        me: { name: "Step3a", type: "coop", spend: EP.Bots.typicalSpend("coop") },
        rng: EP.Rng.seeded(seed),
        hooks: EP.Bots.hooks,
      });
      const g = sess.game;
      g._timer.clock = getNow;
      for (let round = 1; round <= 2; round++) {
        g.startNextRound();
        g.advance();
        g.advance();
        g.runTrial();
        g.endTrial();
        g.endGlitchReport();
        g.advance();
        g.advance();
        g.lockIn();
        g.advance();
        g.computeEarnings();
        g.placeAllRemaining();
        g.finishRound();
      }
      g.startNextRound();
      g.advance();
      g.advance();
      g.start();
      return sess;
    };

    const runTrace = seed => {
      let now = 30000000;
      const sess = startLv3(seed, () => now);
      const g = sess.game;
      let me = sess.me, team = sess.team;
      const rngBeforeLobby = g.rng.getState();

      const state = {};
      const box = document.createElement("div");
      let view = null;
      const remount = () => {
        if (view && view.cleanup) view.cleanup();
        view = MirrorView.screen({
          game: g, me, team, state, attrName: "Focus",
          sabotageAlert: "", costHint: () => "Cost", onRender: remount,
        });
        box.innerHTML = view.html;
        if (view.bind) view.bind(box);
      };
      remount();

      const cursorStart = g.mirrorLobbyCursorStart(me);
      const btn0 = box.querySelector("#mirrorSignalBtn");
      const pos0 = btn0 ? Number(btn0.dataset.pos) : null;
      view.tick();
      const pos1 = btn0 ? Number(btn0.dataset.pos) : null;
      const rngAfterLobby = g.rng.getState();

      // Reload lobby and verify cursorStart stays identical
      const lobbySnap = JSON.parse(JSON.stringify(g.toJSON()));
      const gLobRel = EP.Game.fromJSON(lobbySnap, { clock: () => now, hooks: EP.Bots.hooks });
      const meLobRel = gLobRel.players.find(p => p.id === me.id);
      const cursorReload = gLobRel.mirrorLobbyCursorStart(meLobRel);

      // Connect all teammates -> reveal -> showtime, pick a Setup player for cables/sound
      now += 16000;
      g.tick();
      g.mirrorConnect(me);
      now = g.timer.deadline;
      g.tick();
      const slots = g.mirrorSetupSlots(team);
      const setupOwner = team.members.find(p => p.id === slots[0].playerId);
      me = setupOwner;
      const showState = {};
      let showView = null;
      const mountShow = (gameObj, playerObj, teamObj) => {
        if (showView && showView.cleanup) showView.cleanup();
        showView = MirrorView.screen({
          game: gameObj, me: playerObj, team: teamObj, state: showState, attrName: "Focus",
          sabotageAlert: "", costHint: () => "Cost", onRender: () => mountShow(gameObj, playerObj, teamObj),
        });
        box.innerHTML = showView.html;
        if (showView.bind) showView.bind(box);
      };
      mountShow(g, setupOwner, team);

      const rngBeforeCables = g.rng.getState();
      const spawnedPorts = [];
      for (let t = 0; t < 30; t++) {
        showView.tick();
        const latest = showState.mirror && showState.mirror.cables.belt[showState.mirror.cables.belt.length - 1];
        if (latest && !spawnedPorts.some(x => x.id === latest.id)) {
          spawnedPorts.push({ id: latest.id, port: latest.port });
        }
      }
      const rngAfterCables = g.rng.getState();
      for (const port of EP.MirrorData.ports) g.mirrorCableHit(setupOwner, port);
      mountShow(g, setupOwner, team);

      const rngBeforeSound = g.rng.getState();
      const prevHooks = g.hooks;
      g.hooks = {};
      const soundLevels = [];
      const spikeMsgs = [];
      for (let t = 0; t < 25; t++) {
        now += 250;
        g.tick();
        showView.tick();
        soundLevels.push(Number((box.querySelector("#soundVal") || {}).textContent));
        const msgTxt = (box.querySelector("#mirrorMsg") || {}).textContent || "";
        if (msgTxt.includes("whoops")) spikeMsgs.push(t);
      }
      g.hooks = prevHooks;
      const rngAfterSound = g.rng.getState();
      if (showView && showView.cleanup) showView.cleanup();
      if (view && view.cleanup) view.cleanup();

      return {
        cursorStart,
        pos0,
        pos1,
        cursorReload,
        spawnedPorts: spawnedPorts.map(x => x.port),
        soundLevels,
        spikeMsgs,
        rngIsolated: rngBeforeLobby === rngAfterLobby &&
          rngBeforeCables === rngAfterCables &&
          rngBeforeSound === rngAfterSound,
      };
    };

    try {
      const a = runTrace(3103);   // seeds where the human holds the first Setup slot (moved when Level 1 became Fallout Shelter)
      const b = runTrace(3103);
      const c = runTrace(3107);

      // Verify mid-showtime Game save/reload continues exact nextCable and nextSoundSpike/Jitter via Game
      let nowS = 31000000;
      const sessS = startLv3(3105, () => nowS);
      const gS = sessS.game;
      nowS += 16000;
      gS.tick();
      gS.mirrorConnect(sessS.me);
      nowS = gS.timer.deadline;
      gS.tick();
      const tS = sessS.team;
      const ownerS = tS.members.find(p => p.id === gS.mirrorSetupSlots(tS)[0].playerId);
      gS.mirrorNextCable(tS);
      gS.mirrorReturnCable(tS, "VGA");
      const snapMidCab = JSON.parse(JSON.stringify(gS.toJSON()));
      const gCabLoad = EP.Game.fromJSON(snapMidCab, { clock: () => nowS, hooks: EP.Bots.hooks });
      const tCabLoad = gCabLoad.teamOf(gCabLoad.players.find(p => p.id === ownerS.id));
      const cabContA = [gS.mirrorNextCable(tS).port, gS.mirrorNextCable(tS).port, gS.mirrorNextCable(tS).port];
      const cabContB = [gCabLoad.mirrorNextCable(tCabLoad).port, gCabLoad.mirrorNextCable(tCabLoad).port, gCabLoad.mirrorNextCable(tCabLoad).port];

      for (const port of EP.MirrorData.ports) {
        gS.mirrorCableHit(ownerS, port);
        gCabLoad.mirrorCableHit(gCabLoad.players.find(p => p.id === ownerS.id), port);
      }
      gS.mirrorNextSoundSpike(tS);
      gCabLoad.mirrorNextSoundSpike(tCabLoad);
      const sndContA = [gS.mirrorNextSoundJitter(tS).jitter, gS.mirrorNextSoundSpike(tS), gS.mirrorNextSoundJitter(tS).jitter];
      const sndContB = [gCabLoad.mirrorNextSoundJitter(tCabLoad).jitter, gCabLoad.mirrorNextSoundSpike(tCabLoad), gCabLoad.mirrorNextSoundJitter(tCabLoad).jitter];

      return {
        cursorMatchOk: !!a.cursorStart &&
          a.pos0 === a.cursorStart.pos &&
          JSON.stringify(a.cursorStart) === JSON.stringify(a.cursorReload) &&
          JSON.stringify(a.cursorStart) === JSON.stringify(b.cursorStart) &&
          a.pos1 === b.pos1 &&
          (a.pos0 !== c.pos0 || a.cursorStart.dir !== c.cursorStart.dir),
        cablesMatchOk: a.spawnedPorts.length >= 4 &&
          JSON.stringify(a.spawnedPorts) === JSON.stringify(b.spawnedPorts),
        soundMatchOk: a.soundLevels.length === 25 &&
          JSON.stringify(a.soundLevels) === JSON.stringify(b.soundLevels) &&
          JSON.stringify(a.spikeMsgs) === JSON.stringify(b.spikeMsgs) &&
          a.spikeMsgs.length >= 1,
        rngIsolatedOk: a.rngIsolated && b.rngIsolated,
        saveContinueOk: JSON.stringify(cabContA) === JSON.stringify(cabContB) &&
          JSON.stringify(sndContA) === JSON.stringify(sndContB),
      };
    } finally {
      endSession();
      S = fresh();
      render();
    }
  })()`);

  check("Same seed repeats Mirror lobby cursor start/motion via Game pass-through and preserves on reload", res.cursorMatchOk);
  check("Same seed repeats Mirror Cables spawn sequence via Game pass-through", res.cablesMatchOk);
  check("Same seed repeats Mirror Sound Check spikes and jitter via Game pass-through", res.soundMatchOk);
  check("Mirror lobby cursor, Cables bag, and Sound Check draws never advance Game.rng", res.rngIsolatedOk);
  check("Mid-trial save/reload continues identical Cables bag and Sound Check spike/jitter sequences", res.saveContinueOk);
}

/* Step 3b: Level 3 Setup deadlines owned by SetupCrew and checked in Game.tick() (V-27, V-29, V-30, V-31). */
async function mirrorStep3bDeadlineCases() {
  const mvSrc = fs.readFileSync(path.join(repo, "mirror-view.js"), "utf8");
  const mutCalls = /\bmirrorTimeoutQa\b|\bmirrorReshuffleDeck\b|\bmirrorSoundHeld\b|\bmirrorSoundFeedback\b/;
  const screenTickFields = /\bms\.qa\b|\bms\.deck\b|\bms\.mic\b|\bms\.sound\b/;
  check("mirror-view.js has no calls to mirrorTimeoutQa, mirrorReshuffleDeck, mirrorSoundHeld, or mirrorSoundFeedback", !mutCalls.test(mvSrc));
  check("mirror-view.js has no ms.qa, ms.deck, ms.mic, or ms.sound tick state", !screenTickFields.test(mvSrc));

  const res = w.eval(`(() => {
    try {
      let simNow = 35000000;
      const sess = EP.Bots.soloGame({
        me: { name: "Step3b", type: "coop", spend: EP.Bots.typicalSpend("coop") },
        rng: EP.Rng.seeded(3207),   // the human holds the first Setup slot (moved when Level 1 became Fallout Shelter)
        hooks: EP.Bots.hooks,
      });
      const g = sess.game;
      g._timer.clock = () => simNow;
      for (let round = 1; round <= 2; round++) {
        g.startNextRound();
        g.advance();
        g.advance();
        g.runTrial();
        g.endTrial();
        g.endGlitchReport();
        g.advance();
        g.advance();
        g.lockIn();
        g.advance();
        g.computeEarnings();
        g.placeAllRemaining();
        g.finishRound();
      }
      g.startNextRound();
      g.advance();
      g.advance();
      g.start();
      simNow += 16000;
      g.tick();
      g.mirrorConnect(sess.me);
      simNow = g.timer.deadline;
      g.tick();

      const team = sess.team;
      const slots = g.mirrorSetupSlots(team);
      const owner = team.members.find(p => p.id === slots[0].playerId);
      const box = document.createElement("div");
      const state = {};
      let view = null;
      const remount = () => {
        if (view && view.cleanup) view.cleanup();
        view = MirrorView.screen({
          game: g, me: owner, team, state, attrName: "Focus",
          sabotageAlert: "", costHint: () => "Cost", onRender: remount,
        });
        box.innerHTML = view.html;
        if (view.bind) view.bind(box);
      };
      remount();

      for (const port of EP.MirrorData.ports) g.mirrorCableHit(owner, port);
      remount();

      // Screen view.tick() alone without G.tick() does not advance Sound level or fire deadlines
      const lvl0 = Number((box.querySelector("#soundVal") || {}).textContent);
      for (let i = 0; i < 15; i++) view.tick();
      const viewTickOnlyNoChangeOk = Number((box.querySelector("#soundVal") || {}).textContent) === lvl0 &&
        g.mirrorSetupView(owner).currentStep === "sound";

      // G.tick() drives Sound hold -> Mic -> Deck -> Q&A cleanly
      for (let i = 0; i < 80 && g.mirrorSetupView(owner).currentStep === "sound"; i++) {
        const curLvl = Number((box.querySelector("#soundVal") || {}).textContent);
        if (curLvl < 74) box.querySelector('[data-sound-gain="' + (curLvl <= 68 ? "10" : "5") + '"]').click();
        else if (curLvl > 85) box.querySelector('[data-sound-gain="-10"]').click();
        simNow += 250;
        g.tick();
        view.tick();
      }
      const soundHeldByGameTickOk = g.mirrorSetupView(owner).currentStep === "mic";

      // View.tick() alone does not hide Mic flash; G.tick() hides it
      for (let i = 0; i < 15; i++) view.tick();
      const micStillFlashingNoGameTick = box.querySelector("#micSeqDisp").dataset.flashing === "1";
      const micHideAt = g.mirrorSetupView(owner).mic.hideAt;
      simNow = micHideAt;
      g.tick();
      view.tick();
      const micHiddenByGameTickOk = box.querySelector("#micSeqDisp").dataset.flashing === "0";

      if (view && view.cleanup) view.cleanup();
      return {
        viewTickOnlyNoChangeOk,
        soundHeldByGameTickOk,
        micStillFlashingNoGameTick,
        micHiddenByGameTickOk,
      };
    } finally {
      endSession();
      S = fresh();
      render();
    }
  })()`);

  check("MirrorView tick() alone never mutates Sound level or hides Mic flash without Game.tick()", res.viewTickOnlyNoChangeOk && res.micStillFlashingNoGameTick);
  check("Game.tick() drives Sound hold and Mic flash hide into MirrorView via Game.mirrorSetupView()", res.soundHeldByGameTickOk && res.micHiddenByGameTickOk);
}

/* Step 4: Level 3 Dance Crew note chart, tempo seed, and miss/idle gating into DanceCrew / MirrorTrial (V-35, V-36, V-37). */
async function mirrorStep4DanceCases() {
  const mdSrc = fs.readFileSync(path.join(repo, "mirror-dance-view.js"), "utf8");
  const forbidden = /\bMath\.random\b|\bDate\.now\b|\bnew Date\b/;
  const screenJudges = /\bmirrorDanceHit\b|\bmirrorDanceMiss\b|\bmirrorDanceStray\b|\bstepMotion\b|\binitDanceState\b/;
  check("mirror-dance-view.js has no Math.random, Date.now, or new Date", !forbidden.test(mdSrc));
  check("mirror-dance-view.js has no mirrorDanceHit/Miss/Stray or screen note-chart helpers", !screenJudges.test(mdSrc));

  const res = w.eval(`(() => {
    try {
      const startShow = (seed, getNow) => {
        const sess = EP.Bots.soloGame({
          me: { name: "Step4D", type: "coop", spend: EP.Bots.typicalSpend("coop") },
          rng: EP.Rng.seeded(seed),
          hooks: EP.Bots.hooks,
        });
        const g = sess.game;
        g._timer.clock = getNow;
        for (let round = 1; round <= 2; round++) {
          g.startNextRound();
          g.advance();
          g.advance();
          g.runTrial();
          g.endTrial();
          g.endGlitchReport();
          g.advance();
          g.advance();
          g.lockIn();
          g.advance();
          g.computeEarnings();
          g.placeAllRemaining();
          g.finishRound();
        }
        g.startNextRound();
        g.advance();
        g.advance();
        g.start();
        return sess;
      };

      const findDanceSeed = start => {
        for (let s = start; s < start + 50; s++) {
          let n = 40000000;
          const sess = startShow(s, () => n);
          n += 16000; sess.game.tick();
          sess.game.mirrorConnect(sess.me);
          n = sess.game.timer.deadline; sess.game.tick();
          if (sess.game.mirrorRole(sess.me) === "dance") return s;
        }
        throw new Error("No dance seed");
      };

      const s1 = findDanceSeed(3300);
      const runSample = seed => {
        let now = 41000000;
        const sess = startShow(seed, () => now);
        const g = sess.game;
        now += 16000; g.tick();
        g.mirrorConnect(sess.me);
        now = g.timer.deadline; g.tick();
        const seq = [];
        for (let t = 0; t <= 40; t++) {
          const dv = g.mirrorDanceView(sess.me);
          if (dv) for (const note of dv.notes) if (!seq.some(x => x.id === note.id)) seq.push({ id: note.id, dir: note.dir, t0: note.t0 });
          now += 250; g.tick();
          const cur = g.mirrorDanceView(sess.me);
          const p = cur && cur.notes.find(x => x.zone === "perfect");
          if (p) g.mirrorDancePress(sess.me, p.dir);
        }
        return { seq, view: g.mirrorDanceView(sess.me) };
      };
      const rA = runSample(s1);
      const rB = runSample(s1);
      const sameSeedChartOk = rA.seq.length >= 6 && JSON.stringify(rA.seq) === JSON.stringify(rB.seq);

      // Mid-dance save/reload restores chart, spawnedCount, and tempo gapTicks identically
      let nowS = 42000000;
      const sessS = startShow(s1, () => nowS);
      const gS = sessS.game;
      nowS += 16000; gS.tick();
      gS.mirrorConnect(sessS.me);
      nowS = gS.timer.deadline; gS.tick();
      for (let t = 0; t < 30; t++) {
        nowS += 250; gS.tick();
        const p = gS.mirrorDanceView(sessS.me).notes.find(x => x.zone === "perfect");
        if (p) gS.mirrorDancePress(sessS.me, p.dir);
      }
      const viewPre = gS.mirrorDanceView(sessS.me);
      const snap = JSON.parse(JSON.stringify(gS.toJSON()));
      const gR = EP.Game.fromJSON(snap, { clock: () => nowS, hooks: EP.Bots.hooks });
      const viewPost = gR.mirrorDanceView(sessS.me.id);
      const saveRestoreOk = viewPre.spawnedCount === viewPost.spawnedCount &&
        viewPre.gapTicks === viewPost.gapTicks &&
        JSON.stringify(viewPre.notes) === JSON.stringify(viewPost.notes);

      // Idle dancer gets 0 misses and presses are rejected
      let nowI = 43000000;
      const sessI = startShow(s1, () => nowI);
      const gI = sessI.game;
      nowI += 16000; gI.tick();
      gI.mirrorConnect(sessI.me);
      nowI = gI.timer.deadline; gI.tick();
      sessI.me.idle = true;
      nowI += 10000;
      gI.tick();
      const idleView = gI.mirrorDanceView(sessI.me);
      const idleRej = gI.mirrorDancePress(sessI.me, "left");
      const idleGateOk = idleView.misses === 0 && idleView.penalties === 0 && !idleRej.ok;

      return { sameSeedChartOk, saveRestoreOk, idleGateOk };
    } finally {
      endSession();
      S = fresh();
      render();
    }
  })()`);

  check("Same seed produces identical Mirror Dance chart via Game.mirrorDanceView()", res.sameSeedChartOk);
  check("Mid-dance save/reload restores chart, spawnedCount, and tempo via Game.mirrorDanceView()", res.saveRestoreOk);
  check("Idle human dancer gets 0 misses on Game.tick() and mirrorDancePress rejects idle players", res.idleGateOk);
}

/* Step 5: Back button locked on S.step >= 5 (V-04), human-to-bot gifts answered via Bots.hooks.onGift (V-05),
   and clicks never close timed steps early (V-03). */
async function step5CleanupCases() {
  const gameSrc = fs.readFileSync(path.join(repo, "game.js"), "utf8");
  const noDirectBotAnswer = !/\bBots\.answer\b/.test(gameSrc);
  const closeTimerLines = gameSrc.split(/\r?\n/).filter(l => /\bcloseTimer\b/.test(l));
  const noCloseTimerInGame = closeTimerLines.length === 0;
  check("game.js has no EP.Bots.answer or closeTimer calls", noDirectBotAnswer && noCloseTimerInGame);

  const res = w.eval(`(() => {
    try {
      endSession();
      S = fresh();
      S.email = "step5@icstars.org";
      S.code = "CYCLE60";
      S.name = "StepFive";
      S.draft = "StepFive";

      // 1. Pre-game Back works on steps 1..4 before entering live game
      S.step = 1; S.maxStep = 1; render();
      const back1Ok = canBack() && !document.querySelector("#navBack").disabled;
      S.step = 2; S.maxStep = 2; render();
      const back2Ok = canBack() && !document.querySelector("#navBack").disabled;
      S.step = 3; S.maxStep = 3; render();
      const back3Ok = canBack() && !document.querySelector("#navBack").disabled;
      S.type = "coop";
      S.spend = EP.Bots.typicalSpend("coop");
      goForward(); // -> step 4 arrival
      skipArrival();
      while (!S.arrived) arrivalAdvance();
      const back4Ok = canBack() && !document.querySelector("#navBack").disabled;

      // Start Level 1 (starts game clock) -> Briefing (step 5)
      goForward();
      document.querySelector("#readyGo").click();
      let simNow = 60000000;
      G._timer.clock = () => simNow;
      G.activity(ME);

      const checkBackBlocked = expectedStep => {
        const beforeStep = S.step;
        const can = canBack();
        const dis = document.querySelector("#navBack").disabled;
        document.querySelector("#navBack").click();
        return beforeStep === expectedStep && !can && dis && S.step === expectedStep && S.step === stepForGame();
      };

      const back5Ok = checkBackBlocked(5);

      // 2. Open Floor (timed 90s): Back off, Forward disabled and does not close step until timer runs out
      goForward();
      document.querySelector("#readyGo").click(); // -> Open Floor (step 6)
      const back6Ok = checkBackBlocked(6);
      const ofWaitBtn = document.querySelector("#navNext");
      const ofClicksBlocked = G.step === "openFloor" && ofWaitBtn.disabled && !fwd().ok;
      goForward();
      const ofStillOpen = G.step === "openFloor" && S.step === 6 && G.timerView().name === "openFloor";
      simNow = G.timer.deadline;
      afterClose(G.tick());
      G.activity(ME);

      // 3. Fallout Shelter Trial (timed 120s): Back off, placing a bag on the screen saves it without closing the timer
      const back7Ok = checkBackBlocked(7);
      const shv = G.shelterView(ME);
      const shUsed = new Set(shv.blocked.map(c => c[0] + "," + c[1]));
      let shSpot = null;
      for (let i = 0; i < shv.tray.length && !shSpot; i++) {
        const cells = EP.FalloutShelterTrial.turnCells(shv.tray[i].cells, 0);
        const hc = Math.min(...cells.filter(c => c[0] === 0).map(c => c[1])); // handle: leftmost cell in the top row
        for (let row = 0; row < shv.rows && !shSpot; row++) for (let col = 0; col < shv.cols && !shSpot; col++) {
          if (cells.every(c => c[0] + row < shv.rows && c[1] + col < shv.cols && !shUsed.has((c[0] + row) + "," + (c[1] + col)))) shSpot = { i, row, col: col + hc };
        }
      }
      if (shSpot) {
        document.querySelector('[data-sh-bag="' + shSpot.i + '"]').click();
        document.querySelector('[data-sh-cell="' + shSpot.row + "," + shSpot.col + '"]').click();
      }
      const shelterWaitOk = !!shSpot && G.step === "trial" && !G.didRun("runTrial") &&
        G.timerView() && G.timerView().name === "shelter" &&
        !document.querySelector("#banner").hidden &&
        G.shelterView(ME).placed.length === 1;
      simNow = G.timer.deadline;
      afterClose(G.tick());
      G.activity(ME);
      const shelterClosedOnTimer = G.didRun("runTrial");

      // Advance untimed trial result -> Glitch Report (timed 30s)
      goForward();
      document.querySelector("#readyGo").click(); // -> step 8
      const back8Ok = checkBackBlocked(8);

      // 4. Glitch Report: Skip saves choice + shows waiting state without closing timer
      document.querySelector("#skipAcc").click();
      const grWaitOk = G.step === "glitchReport" && !G.didRun("endGlitchReport") &&
        G.timerView() && G.timerView().name === "glitchReport" &&
        !document.querySelector("#banner").hidden &&
        !!document.querySelector("#accWait") &&
        G.roundSummary(ME).accusation.done === true;
      simNow = G.timer.deadline;
      afterClose(G.tick());
      G.activity(ME);
      render();

      // 5. Gift Window: UI human-to-bot gift is answered via Bots.hooks.onGift
      const botTarget = myTeam().mates(ME).find(m => m.isBot && !m.isStuck() && m.type.canAcceptGifts()) ||
        myTeam().mates(ME).find(m => m.isBot && !m.isStuck());
      const giftBtn = botTarget ? document.querySelector('[data-gift="' + botTarget.name + '"][data-pts="1"]') : null;
      let giftHookOk = false;
      if (giftBtn && !giftBtn.disabled) {
        giftBtn.click();
        const sentGift = G.round.gifts.find(x => x.giver === ME && x.receiver === botTarget);
        giftHookOk = !!sentGift && sentGift.status !== "pending";
      } else {
        const resG = G.gift(ME, botTarget, 1);
        giftHookOk = resG.ok && resG.gift.status !== "pending";
      }
      simNow = G.timer.deadline;
      afterClose(G.tick());
      G.activity(ME);

      // 6. Stats Update (timed 30s): Back off, Lock In saves picks + shows waiting state without closing timer
      const back9Ok = checkBackBlocked(9);
      for (let i = 0; i < 20; i++) {
        const b = document.querySelector("[data-pinc]:not([disabled])");
        if (!b) break;
        b.click();
      }
      goForward(); // Lock in points
      const statsWaitOk = G.step === "statsUpdate" && !G.didRun("finishRound") &&
        ME.earned === 0 && ME.placedThisRound > 0 &&
        G.timerView() && G.timerView().name === "statsUpdate" &&
        !document.querySelector("#banner").hidden &&
        !!document.querySelector("#statsWait");
      simNow = G.timer.deadline;
      afterClose(G.tick());
      const statsClosedOnTimer = G.step === "intermission" && roundDone();

      // 7. Accuse path in Glitch Report also waits for timer
      devJump(1);
      G._timer.clock = () => simNow;
      G.activity(ME);
      goForward();
      document.querySelector("#readyGo").click(); // -> openFloor
      simNow = G.timer.deadline; afterClose(G.tick()); G.activity(ME); // -> trial
      simNow = G.timer.deadline; afterClose(G.tick()); G.activity(ME); // close shelter
      goForward();
      document.querySelector("#readyGo").click(); // -> glitchReport
      G.activity(ME);
      render();
      const mateOpt = document.querySelector("#accSel option[value]:not([value=''])") || [...document.querySelectorAll("#accSel option")].find(o => o.textContent && !o.textContent.includes("Choose"));
      if (mateOpt) document.querySelector("#accSel").value = mateOpt.textContent;
      document.querySelector("#accuse").click();
      const accWaitOk = G.step === "glitchReport" && !G.didRun("endGlitchReport") &&
        G.timerView() && G.timerView().name === "glitchReport" &&
        !!document.querySelector("#accWait") && G.roundSummary(ME).accusation.done === true;

      // 8. Graduation (timed 60s): Lock in final points saves picks + waits for timer
      const origRandomSeed = EP.Rng.randomSeed;
      for (let trySeed = 2026; trySeed < 2040; trySeed++) {
        EP.Rng.randomSeed = () => trySeed;
        devJump(7);
        if (!ME.isStuck()) break;
      }
      EP.Rng.randomSeed = origRandomSeed;
      G._timer.clock = () => simNow;
      G.activity(ME);
      goForward();
      document.querySelector("#readyGo").click(); // -> graduation
      G.activity(ME);
      const backGradOk = checkBackBlocked(9);
      for (let i = 0; i < 20; i++) {
        const b = document.querySelector("[data-pinc]:not([disabled])");
        if (!b) break;
        b.click();
      }
      goForward(); // Lock in final points
      render();
      const gradWaitOk = G.step === "graduation" && !G.over &&
        ME.earned === 0 && ME.placedThisRound > 0 &&
        G.timerView() && G.timerView().name === "gauntlet" &&
        !!document.querySelector("#gtClue");
      simNow = G.timer.deadline;
      afterClose(G.tick());
      const gradClosedOnTimer = G.over === true && G.step === "graduation";

      return {
        preGameBackOk: back1Ok && back2Ok && back3Ok && back4Ok,
        liveBackOffOk: back5Ok && back6Ok && back7Ok && back8Ok && back9Ok && backGradOk,
        openFloorWaitOk: ofClicksBlocked && ofStillOpen,
        shelterWaitOk: shelterWaitOk && shelterClosedOnTimer,
        glitchReportWaitOk: grWaitOk && accWaitOk,
        giftHookOk,
        statsWaitOk: statsWaitOk && statsClosedOnTimer,
        gradWaitOk: gradWaitOk && gradClosedOnTimer,
      };
    } finally {
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      render();
    }
  })()`);

  check("Back button allowed on pre-game steps 1..4", res.preGameBackOk);
  check("Back button disabled and does not change S.step on live round steps 5..9", res.liveBackOffOk);
  check("Open Floor click does not close Open Floor before timer", res.openFloorWaitOk);
  check("Placing a Fallout Shelter bag saves it and waits for the shelter timer", res.shelterWaitOk);
  check("Glitch Report Accuse and Skip save choice and wait for timer", res.glitchReportWaitOk);
  check("Human-to-bot gift is answered via Bots.hooks.onGift", res.giftHookOk);
  check("Stats Update Lock In saves points and waits for timer", res.statsWaitOk);
  check("Graduation Lock In saves final points; with everyone locked, the Gauntlet starts and closes at its timer", res.gradWaitOk);
}

/* Step 6: Split Brief pass-throughs, player-scoped view privacy, and no G.round.trial in splitbrief-view.js. */
async function step6SplitBriefCleanupCases() {
  const res = w.eval(`(() => {
    const { Bots, Game, Rng, Team } = EP;
    const mkPlayers = () => Array.from({ length: 8 }, (_, i) => {
      const p = Bots.makePlayer(950 + i, "SB" + i, "coop");
      p.isBot = false;
      return p;
    });
    const ps = mkPlayers();
    const teams = [0, 1].map(i => new Team({ id: "sbT" + i, name: "SB Team " + i, members: ps.slice(i * 4, i * 4 + 4) }));
    const clock = { now: 1000000 };
    const g = new Game({ teams, rng: Rng.seeded(606), clock: () => clock.now });
    const [p0, p1] = teams[0].members;
    const q0 = teams[1].members[0];

    const rejectedOutside = expectNullView => {
      const r1 = g.splitBriefPostNote(p0, "Note");
      const r2 = g.splitBriefSetBoard(p0, ["A"]);
      const r3 = g.splitBriefLockIn(p0);
      const v = g.splitBriefView(p0);
      return r1.ok === false && !!r1.reason &&
        r2.ok === false && !!r2.reason &&
        r3.ok === false && !!r3.reason &&
        (!expectNullView || v === null);
    };

    const rejectIntermission = rejectedOutside(true);
    g.startNextRound(); // Level 1 briefing
    g.advance();        // Level 1 openFloor
    g.advance();        // Level 1 trial (Fallout Shelter)
    const rejectLevel1Shelter = rejectedOutside(true);
    g.closeShelter();
    g.endTrial();       // glitchReport
    g.endGlitchReport(); g.advance(); g.advance(); g.lockIn(); g.advance();
    g.computeEarnings(); g.placeAllRemaining(); g.finishRound();

    g.startNextRound(); // Level 2 briefing
    const rejectBriefing = rejectedOutside(false);
    g.advance();        // Level 2 openFloor
    const rejectOpenFloor = rejectedOutside(false);
    g.advance();        // Level 2 trial (SplitBrief)
    g.start();

    const noteOk = g.splitBriefPostNote(p0, "Team0 secret");
    const noteOtherOk = g.splitBriefPostNote(q0, "Team1 secret");
    const board0Ok = g.splitBriefSetBoard(p0, ["D", "B"]);
    const board1Ok = g.splitBriefSetBoard(q0, ["A", "C"]);
    const lock1Ok = g.splitBriefLockIn(q0);

    clock.now += 95000;
    g.tick(clock.now);

    const v0 = g.splitBriefView(p0);
    const v1 = g.splitBriefView(p1);
    const v0Ids = new Set(v0.cards.map(c => c.id));
    const v1Ids = new Set(v1.cards.map(c => c.id));
    const cardsDisjoint = v0.cards.length > 0 && v1.cards.length > 0 &&
      v0.cards.every(c => !v1Ids.has(c.id)) &&
      v1.cards.every(c => !v0Ids.has(c.id)) &&
      v0.cards.every(c => !("botNote" in c));

    const t0Views = teams[0].members.map(m => g.splitBriefView(m));
    const twistHoldersT0 = t0Views.filter(v => v && v.twistCard !== null);
    const v0Json = JSON.stringify(v0);
    const hidesOtherTeam = JSON.stringify(v0.board) === '["D","B"]' &&
      v0.locked === false &&
      v0.notes.some(n => n.text === "Team0 secret") &&
      !v0Json.includes("Team1 secret") &&
      !v0Json.includes('["A","C"]');
    const preCloseHidden = v0.done === false &&
      v0.postTwistAnswer === null &&
      v0.boardScore === null &&
      v0.ranking === null &&
      twistHoldersT0.length === 1;

    g.closeSplitBrief();
    const vClosed = g.splitBriefView(p0);
    const postCloseShown = vClosed.done === true &&
      Array.isArray(vClosed.postTwistAnswer) && vClosed.postTwistAnswer.length === 2 &&
      typeof vClosed.boardScore === "number" &&
      Array.isArray(vClosed.ranking) &&
      vClosed.ranking.length === 2 &&
      vClosed.ranking.every(r => typeof r.place === "number" && typeof r.teamName === "string" && typeof r.isMine === "boolean" && typeof r.score === "number" && typeof r.won === "boolean" && !("team" in r));

    g.endTrial(); // -> Level 2 glitchReport
    const rejectAfterClose = rejectedOutside(false);

    return {
      rejectOutsideOk: rejectIntermission && rejectLevel1Shelter && rejectBriefing && rejectOpenFloor && rejectAfterClose,
      actionsOk: noteOk.ok && noteOk.notesLeft === 2 && noteOtherOk.ok && board0Ok.ok && board1Ok.ok && lock1Ok.ok && lock1Ok.lockOrder === 1,
      privacyOk: cardsDisjoint && hidesOtherTeam && preCloseHidden && postCloseShown,
    };
  })()`);

  const sbSrc = fs.readFileSync(path.join(repo, "splitbrief-view.js"), "utf8");
  const noDirectTrial = !sbSrc.includes("G.round.trial") && !/\btrial\.(postNote|setBoard|lockIn)\b/.test(sbSrc);

  check("Game Split Brief pass-throughs reject calls outside Split Brief trial step", res.rejectOutsideOk && res.actionsOk);
  check("Game.splitBriefView(p) hides other players' cards, other teams' notes/boards, and pre-close answers", res.privacyOk);
  check("splitbrief-view.js contains no G.round.trial or direct trial calls", noDirectTrial);
}

/* Level 5 Blind Build (merged onto main): dev jump to Level 5, play your live role (client or
   builder, set by the seed), check the other role on a stub view, the change-of-mind popup from
   G.tick(time), and the result screen with the design next to the team page. */
async function level5BlindBuildCases() {
  w.eval('devJump(5);'); await sleep(30);
  check("Level 5 briefing is Blind Build", /Sprint 2: Blind Build/.test($("#stage").textContent) && /Signal needs its landing page today/.test($("#stage").textContent), $("#stage").textContent.slice(0, 80));
  next(); ready(); await sleep(20);             // -> Open Floor (ready check)
  finishTimedStep("openFloor"); await sleep(30); // -> Blind Build trial
  const role = w.eval("G.blindBuildView(ME) && G.blindBuildView(ME).role");
  check("Blind Build deals you a role", role === "client" || role === "builder", role);
  check("the Blind Build timer runs and shows", w.eval('!!G.timer && G.timer.name === "blindBuild"') && !!$("#bbTmr") && /^\d+:\d\d$/.test($("#bbTmr").textContent), $("#bbTmr") ? $("#bbTmr").textContent : "none");
  const secs = $$("#bbPageLive .bb-sec");
  check("live page: every section has a text block, an alignment and a height, no text-size style",
    secs.length >= 2 && secs.every(x => !!x.querySelector(".bb-secbody") && x.style.getPropertyValue("--bb-align") !== "" && x.style.minHeight !== "" && x.style.fontSize === ""),
    secs.map(x => x.getAttribute("style")).join(" | ").slice(0, 120));
  if (role === "client") {
    check("client screen: both page previews, meter and hint bank, no sliders",
      !!$("#bbPageTarget") && !!$("#bbMatchFill") && /^\d+%$/.test($("#bbMatchPct").textContent) && !!$("#bbSend") && $$("[data-bb-set]").length === 3 && $$("[data-bb-slider]").length === 0);
    check("client screen: the setting picks read Color, Alignment, Size", $$("[data-bb-set]").map(b => b.textContent).join(",") === "Color,Alignment,Size", $$("[data-bb-set]").map(b => b.textContent).join(","));
    $$("[data-bb-set]")[1].click(); await sleep(20);
    $("[data-bb-trend]").click(); await sleep(20);
    const before = w.eval("G.blindBuildView(ME).feed.length");
    $("#bbSend").click(); await sleep(40);
    check("a sent hint reaches Game and lands in the feed", w.eval("G.blindBuildView(ME).feed.length") === before + 1);
    check("the feed row reads like 'Header · Alignment: close'", /\w+ · Alignment: (correct|very close|close|off|far|way off)/.test($("#bbFeed").textContent), $("#bbFeed").textContent.trim().slice(0, 50));
    check("Send is disabled during the cooldown", $("#bbSend").disabled && /Send again in \d+s/.test($("#bbSend").textContent), $("#bbSend").textContent);
  } else {
    const own = w.eval("G.blindBuildView(ME).section.id"), ownLabel = own[0].toUpperCase() + own.slice(1);
    check("builder screen: three step-1 sliders for your own section, never targets or a meter",
      $$("[data-bb-slider]").length === 3 && !$("#bbPageTarget") && !$("#bbMatchFill") && $$("[data-bb-slider]").every(x => x.getAttribute("step") === "1"));
    const al = $("[data-bb-slider=align]");
    check("builder screen: Alignment slider labeled like 'Header Alignment slider'", !!al && al.getAttribute("aria-label") === ownLabel + " Alignment slider", al ? al.getAttribute("aria-label") : "none");
    const alignAt = async v => { al.value = v; al.dispatchEvent(new w.Event("input", { bubbles: true })); await sleep(10); al.dispatchEvent(new w.Event("change", { bubbles: true })); await sleep(30); return $(".bb-sec.bb-own").style.getPropertyValue("--bb-align").trim(); };
    const l0 = await alignAt(0), l1 = await alignAt(125), l2 = await alignAt(250);
    check("Alignment: 0 is flush left, 125 centered, 250 flush right", l0 === "0.00" && l1 === "50.00" && l2 === "100.00", [l0, l1, l2].join(" / "));
    const gameVal = () => w.eval("G.blindBuildView(ME).values." + own + ".align");
    al.value = 101; al.dispatchEvent(new w.Event("input", { bubbles: true })); await sleep(10);
    al.value = 102; al.dispatchEvent(new w.Event("input", { bubbles: true }));
    al.dispatchEvent(new w.KeyboardEvent("keyup", { key: "ArrowRight", code: "ArrowRight", bubbles: true })); await sleep(20);
    check("a key release sends the final value at once (not lost to the throttle)", gameVal() === 102, gameVal());
    al.value = 110; al.dispatchEvent(new w.Event("input", { bubbles: true })); await sleep(10);
    al.value = 117; al.dispatchEvent(new w.Event("input", { bubbles: true })); await sleep(350);
    check("a throttled drag still sends its last value", gameVal() === 117, gameVal());
    al.dispatchEvent(new w.Event("change", { bubbles: true })); await sleep(20);
  }
  /* The other role, on a stub view. */
  const want = role === "client" ? "builder" : "client";
  const stubOk = w.eval("(" + function (want) {
    const values = { header: { color: 50, align: 50, size: 50 } };
    const base = { done: false, kind: "blindBuild", level: 5, secondsLeft: 120, timeSeconds: 150, maxScore: 100, teamWon: false, winnersCount: 0, ranking: null, mine: null, values, feed: [], twist: false };
    const view = want === "client"
      ? Object.assign({}, base, { role: "client", targets: { header: { color: 20, align: 80, size: 35 } }, cooldownLeft: 0, meter: 50 })
      : Object.assign({}, base, { role: "builder", section: { id: "header", settings: ["color", "align", "size"] } });
    const G2 = { level: 5, blindBuildView: () => view, blindBuildSetSlider: () => ({ ok: true }), blindBuildSendHint: () => ({ ok: true }) };
    const scr = BlindBuildView.screen({ game: G2, me: {}, state: {}, onRender: () => {}, header: () => "", costHint: () => "" });
    const box = document.createElement("div"); box.innerHTML = scr.html; document.body.appendChild(box);
    const found = want === "client"
      ? !!(box.querySelector("#bbSend") && box.querySelector("#bbMatchFill") && !box.querySelector("[data-bb-slider]"))
      : box.querySelectorAll("[data-bb-slider]").length === 3 && !box.querySelector("#bbMatchFill") && !box.querySelector("#bbPageTarget");
    document.body.removeChild(box);
    return found;
  } + ")(" + JSON.stringify(want) + ")");
  check("other role screen shape on a stub view (" + want + ")", stubOk);
  /* Pinned hints on stub builder views: each pin is { text, old } per setting. */
  const pinsOn = feed => JSON.parse(w.eval("(" + function (feed, twistAt) {
    const values = { header: { color: 50, align: 50, size: 50 }, hero: { color: 60, align: 60, size: 60 } };
    const view = { done: false, kind: "blindBuild", level: 5, role: "builder", secondsLeft: 100, timeSeconds: 150, maxScore: 100, teamWon: false, winnersCount: 0, ranking: null, mine: null,
      section: { id: "header", settings: ["color", "align", "size"] }, values, feed, twist: twistAt != null, twistAt };
    const G2 = { level: 5, blindBuildView: () => view, blindBuildSetSlider: () => ({ ok: true }), blindBuildSendHint: () => ({ ok: true }) };
    const scr = BlindBuildView.screen({ game: G2, me: {}, state: {}, onRender: () => {}, header: () => "", costHint: () => "" });
    const box = document.createElement("div"); box.innerHTML = scr.html; document.body.appendChild(box);
    const out = {};
    box.querySelectorAll("[data-bb-pin]").forEach(el => {
      const pin = el.querySelector(".bb-pin");
      out[el.dataset.bbPin] = { text: el.textContent.replace(/\s+/g, " ").trim(), old: !!(pin && pin.classList.contains("bb-pinold")), html: el.innerHTML };
    });
    out._tools = box.querySelector(".bb-tools").textContent;
    document.body.removeChild(box);
    return JSON.stringify(out);
  } + ")(" + JSON.stringify(feed.list) + "," + JSON.stringify(feed.twistAt == null ? null : feed.twistAt) + ")"));
  const h = (at, sectionId, setting, word, trend) => ({ at, sectionId, setting, word, trend: trend || null });
  const p0 = pinsOn({ list: [] });
  check("pins: before any hint every slider shows 'No hint yet'", ["color", "align", "size"].every(s => p0[s] && p0[s].text === "No hint yet" && !p0[s].old), JSON.stringify([p0.color, p0.align, p0.size].map(x => x && x.text)));
  const feedA = [h(1000, "header", "color", "close"), h(2000, "header", "align", "far"), h(2500, "hero", "size", "correct"), h(3000, "header", "color", "very close", "closer")];
  const p1 = pinsOn({ list: feedA });
  check("pins: each slider shows its latest word and trend; a newer hint replaces the pin",
    p1.color.text === "very close · closer" && p1.align.text === "far" && !p1.color.old && !p1.align.old, p1.color.text + " / " + p1.align.text);
  check("pins: another builder's hints never pin on your sliders", p1.size.text === "No hint yet", p1.size.text);
  const p2 = pinsOn({ list: feedA, twistAt: 2500 });
  check("pins: a hint from before the change is gray with a 'before the change' tag",
    p2.align.old && p2.align.text === "far before the change", p2.align.text);
  check("pins: a hint after the change shows normally", !p2.color.old && p2.color.text === "very close · closer", p2.color.text);
  const p3 = pinsOn({ list: feedA.concat([h(4000, "header", "align", "close", "closer")]), twistAt: 2500 });
  check("pins: a newer hint after the change replaces the gray pin", !p3.align.old && p3.align.text === "close · closer", p3.align.text);
  const p4 = pinsOn({ list: feedA, twistAt: 5000 });
  check("pins: the gray mark depends only on time, never singling out what moved",
    p4.color.old && p4.align.old && !p4.size.old && p4.color.text === "very close · closer before the change", JSON.stringify([p4.color.text, p4.align.text]));
  check("pins: no section or setting name and no 'moved' in any pin",
    [p1, p2, p3, p4].every(p => ["color", "align", "size"].every(s => !/header|hero|form|footer|color|align|size|moved/i.test(p[s].text))) && !/moved/i.test(p4._tools));
  const p2again = pinsOn({ list: feedA, twistAt: 2500 });
  check("pins: the same view gives the same pins (a reload shows the same)", ["color", "align", "size"].every(s => p2again[s].html === p2[s].html));
  let livePinsOk = null;
  if (role === "builder") {
    const own2 = w.eval("G.blindBuildView(ME).section.id");
    livePinsOk = () => {
      const v = w.eval("JSON.stringify(G.blindBuildView(ME))"), view = JSON.parse(v);
      const latest = {};
      for (const f of view.feed) if (f.sectionId === own2) latest[f.setting] = f;
      return ["color", "align", "size"].every(s => {
        const el = $("[data-bb-pin=" + s + "]");
        if (!el) return false;
        const pin = el.querySelector(".bb-pin"), f = latest[s];
        if (!f) return el.textContent.trim() === "No hint yet";
        const old = view.twistAt != null && f.at < view.twistAt;
        return el.textContent.includes(f.word) && pin.classList.contains("bb-pinold") === old;
      });
    };
    check("live builder: three pins match the latest feed hint per own slider", livePinsOk());
  }
  /* Change of mind: tick at start + 95 s (the game clock is not patched). */
  w.eval("G.tick(G.round.trial.endsAt - 55000)");
  let popup = false;
  for (let i = 0; i < 20 && !popup; i++) { await sleep(150); popup = !!$(".bb-twist"); }
  check("the change-of-mind popup shows after G.tick(start + 95 s)", popup);
  if (role === "builder") {
    await sleep(300);
    check("live builder after the change: pins gray out exactly for hints sent before it", w.eval("G.blindBuildView(ME).twistAt") != null && livePinsOk());
    check("live builder after the change: the page never says what moved", !/moved/i.test($("#stage").textContent));
  }
  if (popup) {
    const txt = $(".bb-twist").textContent;
    check("the popup names no section or setting", /Client changed their mind/.test(txt) && !/header|hero|form|footer|color|align|font|size/i.test(txt), txt.trim().slice(0, 60));
    $("#bbTwistOk").click(); await sleep(50);
    check("the popup closes on its button", $$(".bb-twist").length === 0);
  }
  finishTimedStep("blindBuild"); await sleep(40);
  const res = $("#stage").innerHTML;
  check("Blind Build result shows a rounded score, the ranking, and the design next to the team page",
    /Team (WIN|LOSS)\. Score \d+ of 100/.test(res) && /Client's design/.test(res) && /Your team's page/.test(res) && $$("#stage .bb-resultpages .bb-page").length === 2);
  check("Blind Build trial result does not show the standings tie line", !res.includes("Tied teams share a place."));
  check("Level 5 trial cost is Composure 4", w.eval('R().attr === "composure" && R().cost === 4'));
}

/* Level 6 Bug Bash screen: find the bug, pick the fix, Skip, why notes, team count, and the
   result. The test reads the answer from the bank (EP.BUG_BASH.PUZZLES); the screen never has it. */
async function level6BugBashCases() {
  w.eval('devJump(6);'); await sleep(30);
  next(); ready(); await sleep(20);              // -> Open Floor (ready check)
  finishTimedStep("openFloor"); await sleep(30); // -> Bug Bash trial
  const puzzleNow = () => w.eval("(() => { const v = G.bugBashView(ME); if (!v.puzzle) return null; const code = v.puzzle.tokens.join(''); const p = EP.BUG_BASH.PUZZLES.find(x => x.tokens.join('') === code); return { bug: p.bug, label: p.choices[p.correct].label, why: p.why, step: v.puzzle.step, n: v.puzzleNumber }; })()");
  check("Bug Bash screen: code pieces, error, status, Skip; no fixes before the bug is found",
    !!$("#bugCode") && $$("[data-bug-tok]").length > 0 && !!$("#bugError") && !!$("#bugSkip") && !$("#bugFixes") && /Puzzle 1 of 5/.test($("#stage").textContent) && /Team fixed \d+ of \d+/.test($("#bugTeam").textContent));
  check("the page never carries the answer (no bug index, no correct fix, no bot flags)",
    !/data-bug-correct|data-correct|"correct"|isBot/.test($("#stage").innerHTML));
  let pz = puzzleNow();
  const wrongTok = $$("[data-bug-tok]").find(b => +b.dataset.bugTok !== pz.bug);
  wrongTok.click(); await sleep(30);
  check("a wrong piece counts one wrong try and says so", /One wrong try/.test(($("#bugMark") || {}).textContent || "") && w.eval("G.bugBashView(ME).puzzle.wrong") === 1);
  $('[data-bug-tok="' + pz.bug + '"]').click(); await sleep(30);
  check("the right piece opens step 2 with 3 fixes and highlights the piece", !!$("#bugFixes") && $$("[data-bug-fix]").length === 3 && !!$(".bug-tok.picked") && /Found it/.test($("#bugMark").textContent));
  check("fix choice buttons have descriptive aria-labels", $$("[data-bug-fix]").every((b, i) => b.getAttribute("aria-label") === "Fix option " + (i + 1) + ": " + b.textContent.trim()));
  const wrongFix = $$("[data-bug-fix]").find(b => b.textContent.trim() !== pz.label);
  wrongFix.click(); await sleep(30);
  check("a wrong fix counts a wrong try and keeps step 2", /does not work/.test($("#bugMark").textContent) && w.eval("G.bugBashView(ME).puzzle.wrong") === 2 && $$("[data-bug-fix]").length === 3);
  $$("[data-bug-fix]").find(b => b.textContent.trim() === pz.label).click(); await sleep(30);
  check("the right fix moves to puzzle 2 and shows the why note", /Puzzle 2 of 5/.test($("#stage").textContent) && !!$("#bugNotes") && $("#bugNotes").textContent.includes(pz.why) && /Fixed 1 of 5 · Your score: 14 of 100 \(average of your 5 puzzles\)/.test($("#bugMine").textContent), $("#bugMine").textContent);
  pz = puzzleNow();
  $("#bugSkip").click(); await sleep(30);
  check("Skip moves on and says the puzzle comes back", /Puzzle 3 of 5/.test($("#stage").textContent) && /comes back after the others/.test($("#bugMark").textContent));
  for (let k = 0; k < 3; k++) {         // fix puzzles 3, 4, 5 cleanly
    const p = puzzleNow();
    $('[data-bug-tok="' + p.bug + '"]').click(); await sleep(20);
    $$("[data-bug-fix]").find(b => b.textContent.trim() === p.label).click(); await sleep(20);
  }
  const back = puzzleNow();
  check("the skipped puzzle 2 comes back last", back && back.n === 2 && /Puzzle 2 of 5/.test($("#stage").textContent));
  check("Skip is off on the last unfixed puzzle", $("#bugSkip").disabled);
  $('[data-bug-tok="' + back.bug + '"]').click(); await sleep(20);
  $$("[data-bug-fix]").find(b => b.textContent.trim() === back.label).click(); await sleep(30);
  check("all 5 fixed: the wait message and 5 why notes", !!$("#bugWait") && /fixed all 5/.test($("#bugWait").textContent) && $$(".bug-note").length === 5);
  finishTimedStep("bugBash"); await sleep(40);
  const res = $("#stage").innerHTML;
  check("Bug Bash result: rounded score, ranking, team count, why notes, All-hands enabled",
    /Team (WIN|LOSS)\. Score \d+ of 100/.test(res) && $$("#stage table.levels tbody tr").length === 4 && /Your team fixed \d+ of 20/.test(res) && $$(".bug-note").length === 5 && !$("#navNext").disabled);
  check("Bug Bash trial result does not show the standings tie line", !res.includes("Tied teams share a place."));
}

/* Level 1 Fallout Shelter screen. The test reaches it through a normal Level 1 (dev jump, Open Floor,
   trial step). The test reads the decoy and one fitting layout from the trial itself; the screen
   only gets them from shelterView after close. */
async function level1ShelterCases() {
  w.eval('devJump(1);'); await sleep(30);
  next(); ready(); await sleep(20);              // -> Open Floor (ready check)
  finishTimedStep("openFloor"); await sleep(30); // -> trial step (Fallout Shelter)
  check("Level 1 trial step is Fallout Shelter with its 120 s timer, reached with no test swap",
    w.eval('G.level === 1 && G.step === "trial" && G.round.trialKind === "shelter" && G.timerView().name === "shelter" && G.timerView().secondsLeft === 120'));
  const view = () => w.eval("JSON.parse(JSON.stringify(G.shelterView(ME)))");
  const ui = () => w.eval("({ sel: S.trialUI.shSel, turn: S.trialUI.shTurn })");
  let sv = view();
  const cell = (r, c) => $('[data-sh-cell="' + r + "," + c + '"]');
  check("Fallout Shelter screen mounts from trial-registry.js: a 5 by 6 grid of buttons",
    !!$("#shGrid") && sv.rows === 5 && sv.cols === 6 && $$("#shGrid [data-sh-cell]").length === 30 && $$("#shGrid .sh-cell").every(b => b.tagName === "BUTTON"));
  check("blocked cells are drawn as disabled crates",
    sv.blocked.length > 0 && $$("#shGrid .sh-blocked").length === sv.blocked.length && sv.blocked.every(([r, c]) => cell(r, c) && cell(r, c).disabled && !!cell(r, c).querySelector(".sh-crate")));
  const trayBtns = () => $$("#shTray [data-sh-bag]");
  check("the tray shows 7 bag buttons in the view's order, each with its size",
    trayBtns().length === 7 && sv.tray.length === 7 && sv.tray.every((b, i) => trayBtns()[i].textContent.includes(b.size + " cells") && trayBtns()[i].textContent.includes("Bag " + (i + 1))));
  check("free floor, live floor line and timer show",
    $("#stage").textContent.includes("Free floor: " + sv.freeCount + " cells") && $("#shFloor").textContent === "Floor: 0 of " + sv.freeCount + " cells" && /^\d+:\d\d$/.test($("#shTmr").textContent.trim()));
  const secret = w.eval("(() => { const v = G.round.trial.viewFor(ME, { done: true }); return { decoy: v.decoy, solution: v.solution }; })()");
  const live = $("#stage").innerHTML;
  check("before close the page holds no decoy name, no solution and no live score",
    !/decoy|never fit|shSolution|shDecoy|Your score/i.test(live) && !live.includes(secret.decoy) && !sv.decoy && !sv.solution && sv.score === undefined);

  /* Pick one bag of the fitting layout and work out its turn, top-left corner, and the cell to tap
     (its handle: the leftmost filled cell in its top row). */
  const target = w.eval("(() => { const s = " + JSON.stringify(secret.solution[0]) + "; const minR = Math.min(...s.cells.map(x => x[0])), minC = Math.min(...s.cells.map(x => x[1])); const want = JSON.stringify(s.cells.map(([r, c]) => [r - minR, c - minC]).sort((a, b) => a[0] - b[0] || a[1] - b[1])); let turn = -1; for (let t = 0; t < 4 && turn < 0; t++) if (JSON.stringify(EP.FalloutShelterTrial.turnCells(EP.SHELTER.SHAPES[s.bag], t)) === want) turn = t; return { bag: s.bag, turn, row: minR, col: minC, size: s.cells.length }; })()");
  const tH = shelterHandleOf(w.eval("EP.FalloutShelterTrial.turnCells(EP.SHELTER.SHAPES[" + JSON.stringify(target.bag) + "], " + target.turn + ")"));
  const tapR = target.row + tH[0], tapC = target.col + tH[1];
  const bi = sv.tray.findIndex(b => b.id === target.bag);
  w.eval("window.__shCalls = []; (() => { const p = G.shelterPlace.bind(G), u = G.shelterPickUp.bind(G); G.shelterPlace = (...a) => { __shCalls.push(['place', a[1], a[2], a[3], a[4]]); return p(...a); }; G.shelterPickUp = (...a) => { __shCalls.push(['pickUp', a[1]]); return u(...a); }; })()");
  const calls = () => w.eval("JSON.parse(JSON.stringify(__shCalls))");
  trayBtns()[bi].click(); await sleep(20);
  check("tapping a tray bag selects it (turn 0)", ui().sel === bi && ui().turn === 0 && trayBtns()[bi].classList.contains("sel") && !$("#shRotate").disabled);
  $("#shRotate").click(); await sleep(20);
  const afterRotate = ui().turn;
  d.dispatchEvent(new w.KeyboardEvent("keydown", { key: "r", bubbles: true, cancelable: true })); await sleep(20);
  check("Rotate and the R key each turn the selected bag 90 degrees (screen only)", afterRotate === 1 && ui().turn === 2 && calls().length === 0);
  while (ui().turn !== target.turn) { $("#shRotate").click(); await sleep(15); }
  /* Hover preview: see-through bag on the floor, red where it would not fit. */
  cell(tapR, tapC).dispatchEvent(new w.MouseEvent("mouseenter")); await sleep(10);
  const goodPrev = $$("#shGrid .sh-prev").length === target.size && !$("#shGrid .sh-prev-bad");
  cell(4, 5).dispatchEvent(new w.MouseEvent("mouseenter")); await sleep(10);
  const badPrev = !!$("#shGrid .sh-prev-bad");
  $("#shGrid").dispatchEvent(new w.MouseEvent("mouseleave")); await sleep(10);
  check("hover shows a see-through preview that turns red where the bag would not fit", goodPrev && badPrev && !$("#shGrid .sh-prev"));
  cell(tapR, tapC).click(); await sleep(30);
  sv = view();
  const c1 = calls();
  check("tapping a cell sends one shelterPlace with the bag, turn, row and col",
    c1.length === 1 && JSON.stringify(c1[0]) === JSON.stringify(["place", target.bag, target.turn, target.row, target.col]) && sv.placed.some(p => p.bag === target.bag));
  check("the placed bag shows on the grid and as placed in the tray; the floor line updates",
    $$("#shGrid .sh-bag").length === target.size && trayBtns()[bi].classList.contains("placed") && /Placed/.test(trayBtns()[bi].textContent) && $("#shFloor").textContent === "Floor: " + target.size + " of " + sv.freeCount + " cells");
  const placedCell = sv.placed.find(p => p.bag === target.bag).cells[0];
  cell(placedCell[0], placedCell[1]).click(); await sleep(30);
  const c2 = calls();
  check("tapping a placed bag sends one shelterPickUp and keeps the bag selected",
    c2.length === 2 && JSON.stringify(c2[1]) === JSON.stringify(["pickUp", target.bag]) && view().placed.length === 0 && ui().sel === bi && ui().turn === target.turn);
  /* A spot the rules refuse: the bag sticks out past the bottom right corner. */
  cell(4, 5).click(); await sleep(30);
  check("a refused move shows the rules' reason in one short line",
    calls().length === 3 && !!$("#shMsg") && $("#shMsg").textContent === "That bag does not fit inside the floor there." && view().placed.length === 0);
  check("refusal message sits above the shelter grid inside the floor panel",
    !!$("#shMsg") && !!$("#shGrid") && $("#shMsg").parentElement === $("#shGrid").parentElement &&
    !!($("#shMsg").compareDocumentPosition($("#shGrid")) & w.Node.DOCUMENT_POSITION_FOLLOWING));
  cell(tapR, tapC).click(); await sleep(30);   // put it back for the result screen
  w.eval("ME.idle = true; render();"); await sleep(20);
  check("idle: \"You can't act right now.\" and the grid, tray and Rotate are locked",
    $("#shLocked") && $("#shLocked").textContent.includes("You can't act right now.") && $$("#shGrid [data-sh-cell]").every(b => b.disabled) && trayBtns().every(b => b.disabled) && $("#shRotate").disabled);
  w.eval("ME.idle = false; G.activity(ME); delete G.shelterPlace; delete G.shelterPickUp; render();"); await sleep(20);
  finishTimedStep("shelter"); await sleep(40);
  sv = view();
  const res = $("#stage").innerHTML;
  const di = sv.tray.findIndex(b => b.id === sv.decoy);
  check("result: your score out of 7, your final grid and the team ranking",
    sv.done && new RegExp("Your score: " + sv.score + " of 7").test($("#shScore").textContent) && !!$("#shFinal") && $$("#shFinal .sh-bag").length === target.size && /Team (WIN|LOSS)\. Score \d+ of 7/.test(res) && $$("#stage table.levels tbody tr").length === sv.ranking.length && !$("#navNext").disabled);
  check("result: the decoy (\"This bag never fit\") and one correct layout as a second grid",
    !!$("#shDecoy") && /This bag never fit/.test($("#shDecoy").textContent) && $("#shDecoy").textContent.includes("Bag " + (di + 1)) && !!$("#shSolution") && $$("#shSolution .sh-cell").length === 30 && $$("#shSolution .sh-bag").length === sv.freeCount);
}

/* Level 1 Fallout Shelter tap handle (screen only). Each bag's handle is the leftmost filled cell in its
   top row, in its current turn; tapping a floor cell puts the handle there, so the tapped cell is always
   part of the bag. Checked for an L bag (L4, in every shelter) and a T bag (T4 or T5), in all 4 turns:
   the shelterPlace call, the hover preview, and the handle dot in the tray and in the preview. */
async function level1ShelterHandleCases() {
  w.eval('devJump(1);'); await sleep(30);
  next(); ready(); await sleep(20);              // -> Open Floor (ready check)
  finishTimedStep("openFloor"); await sleep(30); // -> trial step (Fallout Shelter)
  const view = () => w.eval("JSON.parse(JSON.stringify(G.shelterView(ME)))");
  const ui = () => w.eval("({ sel: S.trialUI.shSel, turn: S.trialUI.shTurn })");
  const sv = view();
  const cell = (r, c) => $('[data-sh-cell="' + r + "," + c + '"]');
  const trayBtns = () => $$("#shTray [data-sh-bag]");
  const turnCellsOf = (bag, t) => w.eval("EP.FalloutShelterTrial.turnCells(EP.SHELTER.SHAPES[" + JSON.stringify(bag) + "], " + t + ")");
  const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  const onShelter = !!sv && !!sv.tray && sv.canAct && w.eval('G.step === "trial" && G.round.trialKind === "shelter"');
  const lBag = onShelter ? sv.tray.find(b => b.id === "L4") : null;
  const tBag = onShelter ? sv.tray.find(b => b.id === "T4" || b.id === "T5") : null;
  w.eval("window.__shCalls = []; (() => { const p = G.shelterPlace.bind(G); G.shelterPlace = (...a) => { __shCalls.push([a[1], a[2], a[3], a[4]]); return p(...a); }; })()");
  const calls = () => w.eval("JSON.parse(JSON.stringify(__shCalls))");
  const rows = [];
  for (const bag of [lBag, tBag]) {
    if (!bag) continue;
    const bi = sv.tray.findIndex(b => b.id === bag.id);
    trayBtns()[bi].click(); await sleep(15);     // select the bag (turn 0)
    for (let turn = 0; turn < 4; turn++) {
      while (ui().turn !== turn) { $("#shRotate").click(); await sleep(10); }
      const cells = turnCellsOf(bag.id, turn);
      const h = shelterHandleOf(cells);
      /* Tray dot: only on the selected bag, at its handle cell in this turn. */
      const dots = $$("#shTray .sh-handle");
      const trayDotOk = dots.length === 1 && trayBtns()[bi].contains(dots[0]) &&
        +dots[0].getAttribute("cx") === h[1] * 10 + 5 && +dots[0].getAttribute("cy") === h[0] * 10 + 5;
      /* Hover each floor cell until the preview is the whole bag and not red. */
      let spot = null;
      for (let r = 0; r < sv.rows && !spot; r++) for (let c = 0; c < sv.cols && !spot; c++) {
        const b = cell(r, c);
        if (!b || b.disabled) continue;
        b.dispatchEvent(new w.MouseEvent("mouseenter"));
        const prev = $$("#shGrid .sh-prev").map(x => x.dataset.shCell);
        if (prev.length === cells.length && !$("#shGrid .sh-prev-bad")) spot = { r, c, prev, dots: $$("#shGrid .sh-prev-handle").map(x => x.dataset.shCell) };
      }
      if (!spot) { rows.push({ bag: bag.id, turn, noSpot: true }); continue; }
      const before = calls().length;
      cell(spot.r, spot.c).click(); await sleep(20);
      const call = calls()[before];
      const covers = call ? cells.map(([r, c]) => (r + call[2]) + "," + (c + call[3])) : [];
      const placed = view().placed.find(p => p.bag === bag.id);
      const placedCells = placed ? placed.cells.map(([r, c]) => r + "," + c) : [];
      const tap = spot.r + "," + spot.c;
      rows.push({
        bag: bag.id, turn, handle: h, tap,
        callOk: !!call && calls().length === before + 1 && call[0] === bag.id && call[1] === turn,
        tapInBag: covers.includes(tap) && placedCells.includes(tap),
        previewOk: same(spot.prev, covers) && same(placedCells, covers),
        prevDotOk: spot.dots.length === 1 && spot.dots[0] === tap,
        trayDotOk,
      });
      cell(spot.r, spot.c).click(); await sleep(20); // pick it back up; it stays selected in this turn
    }
    if (ui().sel === bi) { trayBtns()[bi].click(); await sleep(10); } // put the bag down
  }
  w.eval("delete G.shelterPlace; render();"); await sleep(20);
  const done = rows.filter(x => !x.noSpot);
  const detail = JSON.stringify(rows);
  check("Shelter handle: the tray holds an L bag (L4) and a T bag (T4 or T5)", onShelter && !!lBag && !!tBag);
  check("Shelter handle: for an L and a T bag in each of the 4 turns, tapping a cell sends shelterPlace so the tapped cell is one of the bag's cells",
    rows.length === 8 && done.length === 8 && done.every(x => x.callOk && x.tapInBag), detail);
  check("Shelter handle: the hover preview covers exactly the cells the placement covers",
    done.length === 8 && done.every(x => x.previewOk), detail);
  check("Shelter handle: the handle dot shows on the selected tray bag and on the tapped cell in the preview, and leaves the tray when no bag is selected",
    done.length === 8 && done.every(x => x.trayDotOk && x.prevDotOk) && $$("#shTray .sh-handle").length === 0 && view().placed.length === 0, detail);
  check("Shelter handle: some turns put the handle away from the bag's left column (the old top-left rule is gone)",
    done.some(x => x.handle[1] > 0));
}

/* Level 7 previews (in progress, dev only): the Host's riddle on the map, and the win and lose
   cutscenes. They open from the dev keys, never change the game, and Skip ends each cutscene. */
async function level7PreviewCases() {
  const key = n => w.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: '" + n + "', code: 'Digit" + n + "', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }))");
  w.eval("devJump(7);"); await sleep(30);
  /* The save, minus input times: key presses and clicks count as activity for the Attendance check. */
  const saved = () => w.eval("JSON.stringify(G.toJSON(), (k, v) => ['lastActivity', 'attendanceMissAt', 'attendancePopupAt', 'attendanceResumeAt'].includes(k) ? undefined : v)");
  const before = saved();
  key(8); await sleep(40);
  const hp = $("#hostPrev");
  check("Ctrl+Shift+8 opens the Host on the map with his speech box",
    !!hp && !!hp.querySelector('svg[aria-label="Marc, the Host"]') && /Marc/.test(hp.querySelector(".vnh").textContent) && /Welcome, intern! Rules in a riddle/.test(hp.querySelector(".vnl").textContent));
  $("#hostNext").click(); await sleep(30);
  check("Continue shows the second rules line (skip, the 10:00 clock)", /10:00/.test($("#hostPrev .vnl").textContent) && !/Done/.test($("#hostNext").textContent));
  $("#hostNext").click(); await sleep(30);
  check("Continue shows the riddle that points to All Skate", /skates with no wheels/.test($("#hostPrev .vnl").textContent) && /Done/.test($("#hostNext").textContent));
  $("#hostNext").click(); await sleep(30);
  check("Done closes the Host preview", !$("#hostPrev"));
  key(9); await sleep(60);
  check("Ctrl+Shift+9 plays the win cutscene (the Conference Room and its emergency button first)", !!$(".xcs") && $(".xcs").dataset.outcome === "win" && !!$(".xcs svg") && /Conference Room/.test($("#xcsCap").textContent) && /emergency button/.test($("#xcsCap").textContent));
  $("#xcsSkip").click(); await sleep(30);
  check("Skip ends the win cutscene", !$(".xcs"));
  key(0); await sleep(60);
  check("Ctrl+Shift+0 plays the lose cutscene", !!$(".xcs") && $(".xcs").dataset.outcome === "lose");
  $("#xcsSkip").click(); await sleep(30);
  check("Skip ends the lose cutscene", !$(".xcs"));
  w.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'L', code: 'KeyL', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }))"); await sleep(60);
  check("Ctrl+Shift+L also plays the lose cutscene (Windows often takes Ctrl+Shift+0)", !!$(".xcs") && $(".xcs").dataset.outcome === "lose");
  $("#xcsSkip").click(); await sleep(30);
  /* Real outcome (no dev override): the cutscene picks what Game.exitOutcome(ME) says. */
  const real = w.eval("G.exitOutcome(ME)");
  w.eval("window._xcs = ExitCutscenes.play({ game: G, me: ME, avatar: () => avatarSVG(S.av, {}), elevator: elevatorPreviewHTML })"); await sleep(40);
  check("without a dev override the cutscene follows Game.exitOutcome(ME)", $(".xcs") && $(".xcs").dataset.outcome === real, real);
  w.eval("window._xcs.skip()"); await sleep(20);
  check("the previews never change the game", saved() === before);
}

/* Level 7 Graduation Gauntlet on the map (gauntlet-view.js, gauntlet-puzzles-view.js): reached by the dev
   jump. The avatar is placed in rooms with the test-only GauntletView.devPlaceInRoom, then the real
   Investigate handler (doUse) runs. The clock moves with G.tick(time). Answers for the test come from
   the rules' saved state (never from the page). */
async function level7GauntletCases() {
  w.eval("devJump(7);"); await sleep(30);
  next(); ready(); await sleep(30);                               // Briefing -> Graduation (ready check)
  for (let i = 0; i < 20; i++) { const b = $$("[data-pinc]").find(x => !x.disabled); if (!b) break; b.click(); await sleep(2); }
  next(); await sleep(40);                                        // lock in: everyone has placed -> the Gauntlet starts
  w.eval("window.__t = G.now(); G._timer.clock = () => window.__t; window.__t0 = window.__t;");
  /* move the clock; the tester counts as active (a real player clicks and types the whole time) */
  const at = s => w.eval(`window.__t = window.__t0 + ${s * 1000}; G.activity(ME); const c = G.tick(window.__t); if (c.length) afterClose(c); else GauntletView.pulse();`);
  const st = () => w.eval("JSON.stringify(G.round.trial.toJSON().players.find(([id]) => id === ME.id)[1])");
  const me = () => JSON.parse(st());
  const pz = () => { const s = me(); return s.puzzles[s.cur]; };
  const gv = () => w.eval("G.gauntletView(ME)");
  const place = id => w.eval(`GauntletView.devPlaceInRoom(${JSON.stringify(id)}); doUse();`);
  const settle = async () => {
    const pay = $$("[data-gt-pay]").find(b => +b.textContent.replace(/\D/g, "") >= 2) || $$("[data-gt-pay]")[0];
    pay.click(); await sleep(15);
    const k = w.eval("(() => { const n = G.gauntletView(ME).pendingSettle.reward; const ks = A.map(a => a.k).filter(k => ME.max(k) - ME.attrs[k] >= n); return ks.sort((a, b) => ME.attrs[a] - ME.attrs[b])[0] || 'focus'; })()");
    $(`[data-gt-rew="${k}"]`).click(); await sleep(15);
    $("#gtSettle").click(); await sleep(25);
  };
  check("Level 7: no trial window; the Gauntlet runs on the map at Graduation with its 10:00 timer",
    w.eval('S.step === 9 && G.step === "graduation" && G.timer.name === "gauntlet"') && !!$("#world") && !!$("#gtClue") && !$("#gauntletPlaceholder"));
  check("the glitch plays and the Host's intro shows in the NPC dialog style", !!$(".gt-glitch") && !!$(".gt-host .vn") && /Welcome, intern! Rules in a riddle/.test($(".gt-host .vnl").textContent) && !!$('.gt-host svg[aria-label="Marc, the Host"]') && /Marc/.test($(".gt-host .vnh").textContent));
  check("movement and Investigate wait while the Host talks", w.eval("GauntletView.freeze() && !useAction().ok"));
  for (let i = 0; i < 3; i++) { $("#gtHostNext").click(); await sleep(20); }
  check("closing the Host shows the first clue on the Clue panel (clue, mistakes, time left)",
    !$(".gt-host") && /skates with no wheels/.test($("#gtClueText").textContent) && /Mistakes here/.test($("#gtClue").textContent) && /10:00|9:5\d/.test($("#gtTime").textContent), $("#gtTime").textContent);

  /* rooms: Investigate only in the current room */
  w.eval('GauntletView.devPlaceInRoom("kitchen")');
  const ua = w.eval("useAction()");
  place("kitchen"); await sleep(20);
  check("a room that is not next: no prompt, and using it says Nothing here yet", ua.quiet && ua.label === "USE" && /Nothing here yet/.test(($(".gt-toast") || {}).textContent || "") && !$(".gt-ov"));
  w.eval('GauntletView.devPlaceInRoom("allskate")');
  check("in the current room the prompt reads Investigate", w.eval("useAction().label") === "Investigate");

  /* 1. All Skate */
  place("allskate"); await sleep(25);
  check("All Skate: Investigate opens the Finish Line pop-up over the map (4 team cards, 4 slots, Check) and pauses walking",
    !!$(".gt-p-finishLine") && $$("[data-gt-team]").length === 4 && $$("[data-gt-slot]").length === 4 && !!$("#gtCheck") && w.eval("GauntletView.freeze()") && /truth and one fib/.test($(".gt-instr").textContent));
  const order = w.eval(`EP.GauntletPuzzles.fromJSON(${st()}.puzzles[1]).botMove(false)`);
  const wrong = [order[1], order[0], order[2], order[3]];
  for (const t of wrong) { $(`[data-gt-team="${t}"]`).click(); await sleep(8); }
  $("#gtCheck").click(); await sleep(25);
  check("a wrong order raises the mistake count", me().rooms[1].mistakes === 1 && /Mistakes here: 1/.test($(".gt-modal").textContent) && /1 mistake/.test($("#gtMsg").textContent));
  $("#gtClose").click(); await sleep(15);
  check("Esc or the close button hides the pop-up; progress stays in the rules", !$(".gt-ov") && me().rooms[1].mistakes === 1 && !w.eval("GauntletView.freeze()"));
  place("allskate"); await sleep(20);
  for (const t of order) { $(`[data-gt-team="${t}"]`).click(); await sleep(8); }
  $("#gtCheck").click(); await sleep(25);
  check("solved: the settle chooser shows pay and reward per stat, current stats and the gaps to graduate",
    !!$(".gt-settle") && $$("[data-gt-pay]").length === 5 && $$("[data-gt-rew]").length === 5 && !!$(".gt-stats") && /To graduate/.test($(".gt-stats").textContent) && /Total \d+ of 23/.test($(".gt-total").textContent) && /Pay 1 from/.test($(".gt-settle").textContent) && /Add 1 to/.test($(".gt-settle").textContent));
  await settle();
  check("Confirm calls Game: All Skate settled, the next room is Reception", me().rooms[1].status === "settled" && gv().currentRoom === "reception" && !$(".gt-settle"), ($("#gtMsg") || {}).textContent || me().rooms[1].status);
  check("ATTEMPT_01 fades in near All Skate with its line, and the clue moves on",
    !!$(".gt-attempt") && $(".gt-attempt").textContent.includes("Attempt 1 is logged and fades away. Pursue Attempt 2.") && !!$(".gt-attemptghost") && /Pursue Attempt 2/.test($("#gtClueText").textContent));

  /* 2. Reception */
  place("reception"); await sleep(25);
  check("Reception: the badge (ATTEMPT 02) with an SVG barcode, the key card, a text box and Submit; WATCHER logged",
    !!$(".gt-p-badgeBarcode") && /ATTEMPT 02/.test($(".gt-badge").textContent) && $$(".gt-badge .gt-bars rect").length > 8 && $$(".gt-key").length === 10 && !!$("#gtWord") && !!$("#gtSubmit") && w.eval('G.anomaliesFor(ME).includes("id")'));
  const word = w.eval(`EP.GAUNTLET_BANKS.reception.words[${st()}.puzzles[2].word]`);
  check("the page never holds the badge word", !$(".gt-modal").innerHTML.toUpperCase().includes(word));
  const typeIn = (el, v) => { el.value = v; el.dispatchEvent(new w.Event("input", { bubbles: true })); };
  typeIn($("#gtWord"), "nope"); $("#gtSubmit").click(); await sleep(25);
  check("a wrong word raises the mistake count", me().rooms[2].mistakes === 1);
  typeIn($("#gtWord"), word.toLowerCase()); $("#gtSubmit").click(); await sleep(25);
  await settle();
  check("Reception settled", me().rooms[2].status === "settled");

  /* 3. Kitchen */
  at(30);
  place("kitchen"); await sleep(25);
  const kset = () => w.eval(`(() => { const p = ${st()}.puzzles[3]; return EP.GauntletPuzzles.EavesdropPuzzle.wordsFor(p.setSeed, p.setIndex); })()`);
  let ws = kset();
  at(30.1); await sleep(10);
  const fw = () => $("#gtFlashWord").textContent;
  const onlyOne = () => ws.filter(x => $(".gt-modal").textContent.includes(x)).length;
  check("Kitchen: NULL in the room, the current word large, 4 boxes and Submit", !!$(".gt-null svg") && fw() === ws[0] && $$("[data-gt-kw]").length === 4 && !!$("#gtSubmit") && onlyOne() === 1, fw());
  at(31.6); await sleep(10);
  check("the flash follows the view's clock: word 2 now, and only that word on the page", fw() === ws[1] && onlyOne() === 1 && /Word 2 of 4/.test($("#gtFlashInfo").textContent), fw());
  const kw = $$("[data-gt-kw]");
  ws.slice(0, 3).forEach((x, i) => typeIn(kw[i], x)); $("#gtSubmit").click(); await sleep(25);
  check("three words during the flash: one mistake, and a new set flashes", me().rooms[3].mistakes === 1 && me().puzzles[3].setIndex === 1);
  ws = kset();
  at(32); await sleep(10);
  check("the new set's first word shows", fw() === ws[0], fw());
  $$("[data-gt-kw]").forEach((el, i) => typeIn(el, ws[3 - i].toLowerCase()));
  $("#gtSubmit").click(); await sleep(25);
  check("the boxes work during the flash: all four (any order) solve it, and NULL says the Watcher's message",
    !!$(".gt-settle") && !!$(".gt-nullsay") && $(".gt-nullsay").textContent.includes("Someone keeps slipping in and out of the Breakout Room."));
  await settle();

  /* 4. Breakout Room */
  place("breakout"); await sleep(25);
  const right = w.eval(`EP.GauntletPuzzles.fromJSON(${st()}.puzzles[4]).botMove(false)`);
  check("Breakout: a whiteboard with 6 boxes, arrows, faint hints and 8 label chips; Check",
    !!$(".gt-p-wipedBoard") && $$("[data-gt-box]").length === 6 && $$(".gt-arrow").length === 5 && $$(".gt-hint").length === 6 && $$("[data-gt-label]").length === 8 && !!$("#gtCheck"));
  const fill = async arr => { for (let i = 0; i < 6; i++) { const b = $(`[data-gt-box="${i}"]`); if (b.classList.contains("on")) { b.click(); await sleep(5); } }   // tap a filled box to clear it
    for (let i = 0; i < arr.length; i++) { $(`[data-gt-box="${i}"]`).click(); await sleep(5); $(`[data-gt-label="${arr[i]}"]`).click(); await sleep(5); } };
  await fill([right[1], right[0], ...right.slice(2)]);
  $("#gtCheck").click(); await sleep(25);
  check("a wrong board raises the mistake count", me().rooms[4].mistakes === 1);
  await fill(right);
  $("#gtCheck").click(); await sleep(25);
  check("the right board: the faded note sharpens and points to the Wellness Room", !!$(".gt-sharpnote") && /Wellness Room/.test($(".gt-sharpnote").textContent));
  await settle();

  /* 5. Wellness Room: wrong clicks, then the skip chooser */
  place("wellness"); await sleep(25);
  check("Wellness: the message as clickable phrases with the sign-off at the bottom",
    !!$(".gt-p-softenMessage") && $$("[data-gt-phrase]").length >= 6 && $(".gt-signoff").textContent === "See you at 4. The guest holds the key.");
  const msg = w.eval(`EP.GAUNTLET_BANKS.wellness.messages[${st()}.puzzles[5].msg]`);
  const harshIdx = msg.phrases.findIndex(p => p.harsh), calmIdx = msg.phrases.findIndex(p => !p.harsh);
  $(`[data-gt-phrase="${harshIdx}"]`).click(); await sleep(20);
  check("finding a harsh phrase shows 3 replacement choices (no mistake)", $$("[data-gt-pick]").length === 3 && me().rooms[5].mistakes === 0);
  for (let k = 0; k < 5; k++) { $(`[data-gt-phrase="${calmIdx}"]`).click(); await sleep(15); }
  check("each wrong click is a mistake; after 5 the skip button shows", me().rooms[5].mistakes === 5 && /Skip \(pay 1, no reward\)/.test(($("#gtSkip") || {}).textContent || ""));
  $("#gtSkip").click(); await sleep(15);
  check("the skip chooser asks which stat pays", $$("[data-gt-skippay]").length === 5);
  $$("[data-gt-skippay]").find(b => +b.textContent.replace(/\D/g, "") >= 2).click(); await sleep(25);
  check("the skip chooser calls Game: Wellness skipped, High Tea is next", me().rooms[5].status === "skipped" && gv().currentRoom === "hightea" && !$(".gt-ov"));

  /* JV at 270 s */
  place("hightea"); await sleep(20);
  check("High Tea: the sponsor, the opening story, the fact story and the flowchart; only connected boxes are clickable",
    !!$(".gt-p-escapeLoop") && !!$(".gt-sponsor svg") && /In the shelter, one bag never fit/.test($(".gt-quote").textContent) && !!$(".gt-story") && $$("[data-gt-fbox]").length >= 8 && $$("[data-gt-fbox]:not([disabled])").length === 1);
  at(270); await sleep(30);
  const wins = () => $$(".gt-win").length;
  check("JV pops on screen with 5 fake windows that block everything else", !!$(".gt-jvsprite") && /JV/.test($(".gt-jvsprite").textContent) && wins() === 5 && w.eval("GauntletView.freeze() && !useAction().ok") && !$(".gt-p-escapeLoop"));
  const trap = me();
  $(`[data-gt-pop="${trap.trapId}"][data-gt-tgt="${trap.wild.fakeTarget}"]`).click(); await sleep(25);
  check("the trap's fake close adds two more windows", wins() === 7);
  for (let k = 0; k < 20 && wins(); k++) {
    const s = me(), first = $(".gt-win"), id = first.dataset.gtWin;
    const tgt = id === s.trapId ? ["x", "close"].find(t => t !== s.wild.fakeTarget) : "close";
    $(`[data-gt-pop="${id}"][data-gt-tgt="${tgt}"]`).click(); await sleep(15);
  }
  check("every window closed: the map works again", wins() === 0 && !w.eval("GauntletView.freeze()"));

  /* B at 450 s: open a puzzle first so the scatter closes it */
  place("hightea"); await sleep(20);
  at(450); await sleep(30);
  const v450 = gv();
  check("B pops on screen with the line, the avatar moves to the scatter room, and the puzzle closes",
    !!$(".gt-b") && $(".gt-b").textContent.includes("Are you having a meeting while I'm in a meeting?") && w.eval("roomAt(S.pos.x, S.pos.y)") === v450.scatter && !$(".gt-p-escapeLoop") && !w.eval("S.trialUI.gt.open"), v450.scatter);
  check("the coin result shows with a stat chooser, and other actions wait", !!$(".gt-coin") && /[+−]2/.test($(".gt-coinface").textContent) && $$("[data-gt-coin]").length === 5 && w.eval("GauntletView.freeze()"));
  const ck = w.eval("(() => { const c = G.gauntletView(ME).coin; return A.map(a => a.k).find(k => c > 0 ? ME.max(k) - ME.attrs[k] >= c : ME.attrs[k] >= 3) || 'focus'; })()");
  $(`[data-gt-coin="${ck}"]`).click(); await sleep(25);
  check("choosing a stat calls Game: the coin is placed", gv().coin === null && !$(".gt-coin"));

  /* 6. High Tea: a loop, then the path to Done */
  place("hightea"); await sleep(25);
  const chart = w.eval(`EP.GAUNTLET_BANKS.hightea.charts[${st()}.puzzles[6].chart]`);
  const box = id => chart.boxes.find(b => b.id === id);
  const ord = () => $$("[data-gt-fbox]").map(b => b.dataset.gtFbox).join(",");
  const o1 = ord(); w.eval("render()"); await sleep(15);
  const o2 = ord(); w.eval("GauntletView.pulse(); render()"); await sleep(15);
  check("High Tea boxes use a fixed shuffled layout: Start first, not the bank order, the same on every redraw",
    o1.split(",")[0] === chart.start && o1 !== chart.boxes.map(b => b.id).join(",") && o2 === o1 && ord() === o1 && o1.split(",").length === chart.boxes.length, o1);
  const click = async id => { $(`[data-gt-fbox="${id}"]`).click(); await sleep(15); };
  await click(box(chart.start).next);                               // Start -> first question
  const d1 = box(chart.start).next, wrongTo = box(d1).answer === "yes" ? box(d1).no : box(d1).yes;
  await click(wrongTo);
  let guard = 0;
  while (me().rooms[6].mistakes === 0 && guard++ < 5) { const nx = $$("[data-gt-fbox]:not([disabled])")[0]; nx.click(); await sleep(15); }
  check("a wrong branch loops back: one mistake, a spin, and the last question again", me().rooms[6].mistakes === 1 && !!$(".gt-flow.gt-spin") && gv().puzzle.current === d1);
  for (let k = 0; k < 10 && !$(".gt-settle"); k++) { const p = gv().puzzle, b = box(p.current); await click(b.kind === "decision" ? (b.answer === "yes" ? b.yes : b.no) : b.next); }
  check("Done: the keycard hand-over plays", !!$(".gt-settle") && !!$(".gt-keyhand"));
  await settle();
  check("High Tea settled with the keycard", gv().keycard && gv().currentRoom === "conf");

  /* Conference Room: the buzzer */
  place("conf"); await sleep(25);
  check("Conference Room: Investigate shows a big red buzzer", !!$("#gtBuzzer") && /emergency button/i.test($(".gt-buzz").textContent));
  $("#gtBuzzer").click(); await sleep(30);
  const out = gv();
  check("the buzzer calls Game and your ending cutscene plays (the outcome the rules decided)", out.finished && !!$(".xcs") && $(".xcs").dataset.outcome === out.outcome, out.outcome);
  $("#xcsSkip").click(); await sleep(25);
  check("finished: your avatar is a translucent ghost with a crown or halo, and cannot interact",
    !!$("#wme .gt-me-ghost") && !!$(out.outcome === "win" ? "#wme .gt-crown" : "#wme .gt-halo") && !w.eval("useAction().ok") && !w.eval("GauntletView.freeze()"));
  w.eval('GauntletView.devPlaceInRoom("kitchen")'); await sleep(60);
  /* the map loop reports the new room (or call it the way the loop does) */
  w.eval('GauntletView.onRoom("kitchen")');
  check("walking into a new room as a ghost calls the ghost-room method", gv().ghostRoom === "kitchen");

  /* other ghosts */
  at(510); await sleep(40);
  const others = w.eval("G.gauntletView(ME).ghosts.filter(g => g.name !== ME.name)");
  const drawn = $$("#gtGhosts .gt-ghost");
  const inRooms = drawn.every(el => { const m = /translate\(([\d.]+) ([\d.]+)\)/.exec(el.getAttribute("transform")); const g = others.find(o => o.name === el.dataset.gtGhost); return m && g && w.eval(`inPoly(${m[1]}, ${m[2]}, WROOMS.find(r => r.id === ${JSON.stringify(g.room)}).pts)`); });
  check("other finished players draw as translucent ghosts with crown or halo inside their rooms, never like players",
    others.length > 0 && drawn.length === others.length && inRooms && drawn.every(el => el.getAttribute("opacity") === ".55" && (el.querySelector(".gt-crown") || el.querySelector(".gt-halo")) && /· ghost/.test(el.textContent)), drawn.length + " of " + others.length);
  check("the screen never wrote game state: answers and choices all went through Game.gauntlet* (rules saved them)", me().finished && me().rooms.slice(1, 7).every(r => ["settled", "skipped"].includes(r.status)));
  w.eval("G._timer.clock = () => Date.now() + (G._testClockOffset || 0);");
  finishTimedStep("gauntlet"); await sleep(40);
  check("the trial closes after your cutscene already played: straight to the end screen", !$(".xcs") && /Game over/.test($("#stage").textContent));
}

/* Level 7 endings: Level 6 unlocks Level 7; the buzzer plays the win or lose cutscene (Skip works, the
   lose one runs to the elevator scene), the player comes back as a crowned or haloed ghost, a timeout
   plays the lose cutscene before the end screen, and a cutscene still playing when the timer ends
   finishes (or is skipped) before the end screen. The clock moves with G.tick(time); each jump also
   counts as input so the attendance check never marks the tester idle. */
async function level7EndingCases() {
  /* Level 6 ending unlocks Level 7 */
  w.eval("devJump(6);"); await sleep(30);
  next(); ready(); await sleep(20);                         // -> Open Floor
  finishTimedStep("openFloor"); await sleep(20);            // -> Bug Bash
  finishTimedStep("bugBash"); await sleep(20);
  next(); ready(); await sleep(20);                         // All-hands -> Glitch Report
  if ($("#skipAcc")) { $("#skipAcc").click(); await sleep(15); }
  finishTimedStep("glitchReport"); await sleep(20);
  finishTimedStep("giftWindow"); await sleep(20);           // -> Stats Update
  for (let i = 0; i < 20; i++) { const b = $$("[data-pinc]").find(x => !x.disabled); if (!b) break; b.click(); await sleep(2); }
  next(); await sleep(20);
  finishTimedStep("statsUpdate"); await sleep(30);
  check("Level 6 ending unlocks Level 7: Start Level 7 is ready", /Start Level 7/.test($("#navNext").textContent) && !$("#navNext").disabled, $("#navNext").textContent);
  next(); ready(); await sleep(30);
  check("Start Level 7 opens the Level 7 briefing", w.eval('G.level === 7 && G.step === "briefing"'));

  /* a fresh Level 7 run up to the Gauntlet, with the clock under test control */
  const start = async () => {
    w.eval("devJump(7);"); await sleep(30);
    next(); ready(); await sleep(30);
    for (let i = 0; i < 20; i++) { const b = $$("[data-pinc]").find(x => !x.disabled); if (!b) break; b.click(); await sleep(2); }
    next(); await sleep(40);
    for (let i = 0; i < 3 && $("#gtHostNext"); i++) { $("#gtHostNext").click(); await sleep(15); }
    w.eval("window.__t = G.now(); window.__t0 = window.__t; G._timer.clock = () => window.__t;");
  };
  const at = s => w.eval(`window.__t = window.__t0 + ${s * 1000}; G.activity(ME); const c = G.tick(window.__t); if (c.length) afterClose(c); else GauntletView.pulse();`);
  /* clear rooms 1 to 6 through Game (test shortcut), then Investigate the Conference Room on screen */
  const toConf = async () => {
    w.eval(`(() => { const cur = () => G.round.trial.toJSON().players.find(([id]) => id === ME.id)[1];
      for (let r = 1; r <= 6; r++) { const s = cur(); G.gauntletOpenRoom(ME, EP.GAUNTLET.ROOMS[s.cur].id);
        for (let k = 0; k < 40; k++) { const s2 = cur(); const res = G.gauntletAnswer(ME, EP.GauntletPuzzles.fromJSON(s2.puzzles[s2.cur]).botMove(false)); if (!res.ok || res.correct) break; }
        const pay = EP.Player.KEYS.reduce((m, k) => (ME.attrs[k] > ME.attrs[m] ? k : m), "focus");
        const rew = EP.Player.KEYS.find(k => ME.max(k) - ME.attrs[k] >= 3) || EP.Player.KEYS.find(k => ME.max(k) > ME.attrs[k]) || "focus";
        G.gauntletSettle(ME, pay, rew); } })(); render();`);
    await sleep(20);
    w.eval('GauntletView.devPlaceInRoom("conf"); doUse();'); await sleep(25);
  };
  const graduating = () => w.eval("ME.pathDone = false; EP.Player.KEYS.forEach(k => ME.setAttrsForTest({ [k]: Math.min(6, ME.max(k)) }));");
  const failing = () => w.eval("ME.pathDone = false; EP.Player.KEYS.forEach(k => ME.setAttrsForTest({ [k]: 1 }));");
  const waitFor = async (fn, ms) => { for (let t = 0; t < ms; t += 200) { if (fn()) return true; await sleep(200); } return fn(); };

  /* 1. buzzer -> win */
  await start(); await toConf(); graduating();
  $("#gtBuzzer").click(); await sleep(40);
  check("buzzer with graduating stats: the win cutscene plays (the Conference Room first)", !!$(".xcs") && $(".xcs").dataset.outcome === "win" && /Conference Room/.test($("#xcsCap").textContent) && w.eval('G.gauntletView(ME).outcome') === "win");
  check("the cutscene only reads the game: nothing to act on while it plays", w.eval("GauntletView.freeze() && !useAction().ok"));
  $("#xcsSkip").click(); await sleep(40);
  check("Skip ends it; the player is back on the map as a crowned ghost while the timer runs", !$(".xcs") && !w.eval("G.over") && !!$("#wme .gt-me-ghost") && !!$("#wme .gt-crown") && /You got out/.test($("#gtClueText").textContent));
  at(601); await sleep(40);
  check("the timer closes: the game reaches its end screen (no second cutscene)", !$(".xcs") && /Game over/.test($("#stage").textContent) && /You exited Floor 60/.test($("#stage").textContent) && /Graduated/.test($("#stage").textContent));
  const fin = $("#stage").innerHTML;
  check("the final results show no exact scores, no other players' stats and no bot flags", !/isBot|\bbot\b|Score \d|score \d/i.test(fin) && $$("#stage table.levels").length === 2 && !/data-attr|"attrs"/.test(fin));

  /* 2. buzzer -> lose, played through to the elevator scene */
  await start(); await toConf(); failing();
  $("#gtBuzzer").click(); await sleep(40);
  check("buzzer without the checks: the lose cutscene plays", !!$(".xcs") && $(".xcs").dataset.outcome === "lose" && w.eval('G.gauntletView(ME).outcome') === "lose");
  log("letting the lose cutscene play (about 20 s)");
  const elev = await waitFor(() => !!$(".xcs .xcs-elev"), 22000);
  check("the lose cutscene plays through to the elevator arrival scene", elev && /Floor 60|▲/.test($(".xcs").textContent));
  const ended = await waitFor(() => !$(".xcs"), 8000);
  check("after it ends, a ghost with a halo on the map while the timer runs", ended && !w.eval("G.over") && !!$("#wme .gt-me-ghost") && !!$("#wme .gt-halo") && /Contract renewed/.test($("#gtClueText").textContent));
  at(601); await sleep(40);
  check("the timer closes: end screen, Contract renewed", /Game over/.test($("#stage").textContent) && /Contract renewed/.test($("#stage").textContent) && !$(".xcs"));

  /* 3. the timer ends before the player finishes (no completed secret path: that would still win) */
  await start(); w.eval("ME.pathDone = false;");
  at(601); await sleep(40);
  check("timeout before finishing: the lose cutscene plays and the end screen waits", !!$(".xcs") && $(".xcs").dataset.outcome === "lose" && !!$("#gtEndHold") && !/Game over/.test($("#stage").textContent),
    JSON.stringify({ xcs: !!$(".xcs"), hold: !!$("#gtEndHold"), over: w.eval("G.over"), step: w.eval("S.step"), gstep: w.eval("G.step"), fin: w.eval("(G.gauntletView(ME) || {}).finished"), seen: w.eval("JSON.stringify(S.trialUI.gt && S.trialUI.gt.cutSeen)"), stage: $("#stage").textContent.slice(0, 80) }));
  $("#xcsSkip").click(); await sleep(40);
  check("after Skip: the game's end screen", !$(".xcs") && /Game over/.test($("#stage").textContent));

  /* 4. a cutscene still playing when the timer ends */
  await start(); await toConf(); graduating();
  $("#gtBuzzer").click(); await sleep(40);                  // the cutscene runs in real time...
  at(601); await sleep(60);                                 // ...while the game clock jumps past the deadline
  check("the timer ends mid-cutscene: the cutscene keeps playing and the end screen waits", !!$(".xcs") && $(".xcs").dataset.outcome === "win" && w.eval("G.over") && !!$("#gtEndHold") && !/Game over/.test($("#stage").textContent));
  await sleep(600);
  check("still playing a moment later (never cut off by the timer)", !!$(".xcs") && !!$("#gtEndHold"));
  $("#xcsSkip").click(); await sleep(40);
  check("once it is skipped, the end screen shows", !$(".xcs") && /Game over/.test($("#stage").textContent) && /You exited Floor 60/.test($("#stage").textContent));
  w.eval("G._timer.clock = () => Date.now();");
}

/* Step 7: Level 6 writing/vote owned by Game, Bots.hooks, castVote close rules, judgedView privacy, and clean screens. */
async function step7JudgedCleanupCases() {
  const res = w.eval(`(() => {
    const { Bots, Game, Rng, Team } = EP;
    const mkGame = (seed, humanIds = [0, 4]) => {
      const ps = Array.from({ length: 12 }, (_, i) => {
        const p = Bots.makePlayer(1100 + i, "JV" + i, ["coop", "indep", "contra"][i % 3]);
        if (humanIds.includes(i)) p.isBot = false;
        return p;
      });
      const teams = [0, 1, 2].map(i => new Team({ id: "jvT" + i, name: "JV Team " + i, members: ps.slice(i * 4, i * 4 + 4) }));
      const clock = { now: 1000000 };
      const g = new Game({ teams, rng: Rng.seeded(seed), clock: () => clock.now, hooks: Bots.hooks });
      return { g, ps, teams, clock };
    };

    // (d) Rejects outside the Level 6 vote step
    const { g, ps, clock } = mkGame(707, [0, 4]);
    const [h1, h2] = [ps[0], ps[4]];
    const rejectIntermission = g.castVote(h1, [ps[4].id, ps[8].id, ps[9].id]).ok === false;
    g.startNextRound(); // L1 briefing
    g.advance();        // L1 openFloor
    g.advance();        // L1 shelter
    const rejectLevel1 = g.castVote(h1, [ps[4].id, ps[8].id, ps[9].id]).ok === false;

    g.jumpToLevel(6);
    const rejectBriefing = g.castVote(h1, [ps[4].id, ps[8].id, ps[9].id]).ok === false;
    g.advance();        // L6 openFloor
    g.setTrialForTest(new EP.Trial.JudgedTrial(g.rng, 6));   // no level is judged now (Level 6 is Bug Bash): place one by hand
    const rejectOpenFloor = g.castVote(h1, [ps[4].id, ps[8].id, ps[9].id]).ok === false;
    g.advance();        // L6 trial -> auto-opens writing + Bots.submit via onStart("writing")
    const writingAutoOpened = g.round.trial.writing === "open" &&
      ps.filter(p => p.isBot).every(p => g.round.trial.submissions.has(p));
    const rejectDuringWriting = g.castVote(h1, [ps[4].id, ps[8].id, ps[9].id]).ok === false;

    // Close writing -> auto-opens vote + Bots.vote via onVoteStart
    g.submit(h1, "Human 1 answer");
    g.submit(h2, "Human 2 answer");
    const voteAutoOpened = g.round.trial.writing === "closed" && !!g.round.trial.vote &&
      ps.filter(p => p.isBot).every(p => g.round.trial.vote.ballots.has(p));

    // (e) judgedView(p) hides other ballots, Initiative weight, stats, types, and pre-close ranking
    const v1Pre = g.judgedView(h1);
    const v2Pre = g.judgedView(h2);
    const h1Choices = v1Pre.choices.slice(0, v1Pre.slots).map(c => c.id);
    const h2Choices = v2Pre.choices.slice(0, v2Pre.slots).map(c => c.id);

    // (a) One human vote does not close the vote while another active human has not voted
    const r1 = g.castVote(h1, h1Choices);
    const oneVoteStaysOpen = r1.ok === true && r1.closed === false && !g.didRun("runTrial");

    const v1Mid = g.judgedView(h1);
    const v2Mid = g.judgedView(h2);
    const v2Json = JSON.stringify(v2Mid);
    const privacyOk = v1Mid.hasVoted === true &&
      JSON.stringify(v1Mid.myBallot) === JSON.stringify(h1Choices) &&
      v2Mid.hasVoted === false && v2Mid.myBallot === null &&
      v1Mid.ranking === null && v2Mid.ranking === null &&
      !v2Json.includes("ballots") &&
      !v2Json.includes("voteWeight") &&
      !v2Json.includes('"attrs"') &&
      !v2Json.includes('"type"');

    // (b) The vote closes when the last active voter votes
    const r2 = g.castVote(h2, h2Choices);
    const v1Post = g.judgedView(h1);
    const lastVoteCloses = r2.ok === true && r2.closed === true && g.didRun("runTrial") &&
      v1Post.done === true && Array.isArray(v1Post.ranking) && v1Post.ranking.length === 3;
    const rejectAfterClose = g.castVote(h1, h1Choices).ok === false;

    // (c) Voter going idle lets the vote close on tick(), prior ballot stays, and 0 active voters closes at once
    const g2Ctx = mkGame(708, [0, 4]);
    const g2 = g2Ctx.g, pA = g2Ctx.ps[0], pB = g2Ctx.ps[4];
    g2.jumpToLevel(6);
    g2.advance(); // openFloor
    g2.setTrialForTest(new EP.Trial.JudgedTrial(g2.rng, 6));
    g2.advance(); // trial (writing open)
    g2.closeWriting(); // opens vote (bots voted, pA and pB have not)
    const picksA = g2.judgedView(pA).choices.slice(0, 3).map(c => c.id);
    const rA = g2.castVote(pA, picksA);
    pA.idle = true; // prior ballot must stay
    pB.idle = true; // last unvoted human goes idle
    const rejectIdleCall = g2.castVote(pB, picksA).ok === false;
    const closedOnTick = g2.tick(g2Ctx.clock.now + 1000);
    const idleTickOk = rA.ok && !rA.closed && rejectIdleCall && closedOnTick.includes("vote") && g2.didRun("runTrial") &&
      g2.round.trial.vote.ballots.has(pA);

    // 0 active voters when voting opens -> closes at once
    const g3Ctx = mkGame(709, [0]);
    const g3 = g3Ctx.g;
    g3.jumpToLevel(6);
    g3.advance(); // openFloor
    g3.setTrialForTest(new EP.Trial.JudgedTrial(g3.rng, 6));
    g3.advance(); // trial (writing open)
    g3.players.forEach(p => { p.idle = true; });
    g3.closeWriting();
    const zeroVotersAutoClosed = g3.didRun("runTrial") && !!g3.round.trial.ranking;

    return {
      rejectOutsideOk: rejectIntermission && rejectLevel1 && rejectBriefing && rejectOpenFloor && rejectDuringWriting && rejectAfterClose,
      autoOpenOk: writingAutoOpened && voteAutoOpened,
      oneVoteStaysOpen,
      lastVoteCloses,
      idleTickOk,
      zeroVotersAutoClosed,
      privacyOk,
    };
  })()`);

  const jvSrc = fs.readFileSync(path.join(repo, "judged-view.js"), "utf8");
  const vtSrc = fs.readFileSync(path.join(repo, "pages", "vote-test.js"), "utf8");
  const jvClean = !jvSrc.includes("G.round.trial") && !/\bv\.cast\b/.test(jvSrc) && !/\bEP\.Bots\b/.test(jvSrc);
  const vtClean = !/\bME\.earned\b/.test(vtSrc) && !/\bME\.placePoints\b/.test(vtSrc) && !/\bG\.startVote\b/.test(vtSrc) && !/\btoVote\b/.test(vtSrc) && !vtSrc.includes("G.round.trial");

  check("Game.castVote rejects calls outside the Level 6 vote step", res.rejectOutsideOk);
  check("Writing and voting auto-open in Game and run Bots.hooks", res.autoOpenOk);
  check("One human vote does not close the vote while another active human has not voted", res.oneVoteStaysOpen);
  check("Vote closes when the last active voter votes", res.lastVoteCloses);
  check("Voter going idle lets vote close on tick, keeping prior ballots, and 0 active voters closes at once", res.idleTickOk && res.zeroVotersAutoClosed);
  check("Game.judgedView(p) hides other ballots, Initiative weights, stats, types, and pre-close ranking", res.privacyOk);
  check("judged-view.js has no G.round.trial, v.cast, or EP.Bots", jvClean);
  check("pages/vote-test.js has no ME.earned, ME.placePoints, G.startVote, toVote, or G.round.trial", vtClean);
}

/* Step 8: draft-aware abilityLines, Round persistence, player-scoped Game reads, and screen cleanup. */
async function step8PlayerReadsCases() {
  const res = w.eval(`(() => {
    const { Bots, Game, Player, Rng, Team } = EP;
    let simNow = 1000000;
    try {
      // 1. Live Stats Update ability text preview before Lock In + abilityLines() default parity
      devJump(1);
      G._timer.clock = () => simNow;
      G.activity(ME);
      goForward();
      document.querySelector("#readyGo").click(); // -> openFloor
      simNow = G.timer.deadline; afterClose(G.tick()); G.activity(ME); // -> shelter
      simNow = G.timer.deadline; afterClose(G.tick()); G.activity(ME); // close shelter (at its timer)
      const shelterDone = G.shelterView(ME).done === true && typeof G.shelterView(ME).score === "number";
      goForward();
      document.querySelector("#readyGo").click(); // -> glitchReport (pays trial costs)
      G.activity(ME);
      const paymentPreReload = G.roundSummary(ME).trialPayment;
      const mateTarget = myTeam().mates(ME)[0];
      G.accuse(ME, mateTarget);
      const accPreReload = G.roundSummary(ME).accusation;

      // Save and reload mid-round keeps trialPayment, accusation result, and the closed shelter result
      const savedMid = G.toJSON();
      const GReload = Game.fromJSON(savedMid, { clock: () => simNow, hooks: Bots.hooks, tick: false });
      const meReload = GReload.players.find(p => p.id === ME.id);
      const sumReload = GReload.roundSummary(meReload);
      const saveReloadOk = shelterDone &&
        !!paymentPreReload &&
        JSON.stringify(sumReload.trialPayment) === JSON.stringify(paymentPreReload) &&
        JSON.stringify(GReload.shelterView(meReload)) === JSON.stringify(G.shelterView(ME)) &&
        sumReload.accusation.done === true &&
        sumReload.accusation.target === accPreReload.target &&
        sumReload.accusation.result === accPreReload.result &&
        sumReload.accusation.safe === accPreReload.safe;

      // Older saves missing trialPayments and accusations[].safe load cleanly
      const oldData = JSON.parse(JSON.stringify(savedMid));
      delete oldData.round.trialPayments;
      oldData.round.accusations.forEach(a => { delete a.safe; });
      const GOld = Game.fromJSON(oldData, { clock: () => simNow, hooks: Bots.hooks, tick: false });
      const oldSaveOk = JSON.stringify(GOld.round.trialPayments) === "{}" &&
        GOld.round.accusations.every(a => a.safe === false);

      // Advance to Stats Update to verify live Bug 6 preview before Lock In
      simNow = G.timer.deadline; afterClose(G.tick()); G.activity(ME); // -> giftWindow
      simNow = G.timer.deadline; afterClose(G.tick()); G.activity(ME); // -> statsUpdate
      const noDraftMatch = JSON.stringify(ME.abilityLines()) === JSON.stringify(ME.abilityLines(null));
      const noDraftTextOk = ME.abilityLines()[0].text === ("Focus " + Math.max(0, Math.min(10, ME.attrs.focus)) + ": " + (Math.max(0, Math.min(10, ME.attrs.focus)) * 10) + "% safe accusation");
      const abPanelText = () => {
        const panel = [...document.querySelectorAll("#stage .panel")].find(el => el.textContent.includes("Your abilities"));
        return panel ? panel.textContent : "";
      };
      const beforeAbText = abPanelText();
      const plusBtn = document.querySelector("[data-pinc]:not([disabled])");
      const pickKey = plusBtn ? plusBtn.dataset.pinc : null;
      const beforeCommitted = pickKey ? ME.attrs[pickKey] : null;
      if (plusBtn) plusBtn.click();
      const addedAbText = abPanelText();
      const committedUnchanged = pickKey ? ME.attrs[pickKey] === beforeCommitted : false;
      const minusBtn = pickKey ? document.querySelector('[data-pdec="' + pickKey + '"]:not([disabled])') : null;
      if (minusBtn) minusBtn.click();
      const revertedAbText = abPanelText();
      const liveDraftOk = !!plusBtn && !!minusBtn && committedUnchanged &&
        addedAbText !== beforeAbText &&
        revertedAbText === beforeAbText &&
        ME.earned > 0;

      // 2. Privacy & answerGiftByIndex check on custom team with Coop, Indep, Contra
      const pCoop = new Player({ id: 90, name: "CoopA", type: "coop", spend: Bots.typicalSpend("coop") });
      const pIndep = new Player({ id: 91, name: "IndepB", type: "indep", spend: Bots.typicalSpend("indep") });
      const pContra = new Player({ id: 92, name: "ContraC", type: "contra", spend: Bots.typicalSpend("contra") });
      const pCoop2 = new Player({ id: 93, name: "CoopD", type: "coop", spend: Bots.typicalSpend("coop") });
      const mkOther = (idBase, name) => [0, 1, 2].map(i => Bots.makePlayer(idBase + i, name + i, "coop"));
      const t0 = new Team({ id: 0, name: "PrivTeam", members: [pCoop, pIndep, pContra, pCoop2] });
      const t1 = new Team({ id: 1, name: "Other1", members: mkOther(100, "O1_") });
      const t2 = new Team({ id: 2, name: "Other2", members: mkOther(110, "O2_") });
      const gPriv = new Game({ teams: [t0, t1, t2], rng: Rng.seeded(888), clock: () => 500000 });
      gPriv.startNextRound();
      gPriv.advance(); // openFloor
      gPriv.sabotage(pContra, pCoop);
      gPriv.gift(pCoop, pIndep, 1); // refused by Independent
      gPriv.gift(pCoop, pCoop2, 1); // pending for CoopD
      const wrongReceiver = gPriv.answerGiftByIndex(pIndep, 1, true);
      const ansOk = gPriv.answerGiftByIndex(pCoop2, 1, true);
      gPriv.advance(); // trial
      gPriv.closeShelter();
      const shelterScoredOk = typeof gPriv.shelterView(pCoop).score === "number";
      gPriv.endTrial(); // glitchReport
      gPriv.accuse(pCoop, pContra);

      const rsJson = JSON.stringify(gPriv.roundSummary(pCoop));
      const goJson = JSON.stringify(gPriv.giftOptions(pCoop));
      const soJson = JSON.stringify(gPriv.sabotageOptions(pContra));
      const leakWords = /"attrs"|"hearts"|"type"|"skimUsed"|"cashOutUsed"|"refused"|"coop"|"indep"|"contra"/i;
      const sentIndep = gPriv.giftOptions(pCoop).sent.find(x => x.toId === pIndep.id);
      const privacyOk = !!sentIndep && sentIndep.status === "declined" &&
        wrongReceiver.ok === false && ansOk.ok === true &&
        !leakWords.test(rsJson) && !leakWords.test(goJson) && !leakWords.test(soJson);

      return {
        liveDraftOk,
        noDraftOk: noDraftMatch && noDraftTextOk,
        saveReloadOk,
        oldSaveOk,
        shelterScoredOk,
        privacyOk,
      };
    } finally {
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      render();
    }
  })()`);

  const gameSrc = fs.readFileSync(path.join(repo, "game.js"), "utf8");
  const mapSrc = fs.readFileSync(path.join(repo, "world-map.js"), "utf8");
  const forbiddenRe = /S\.pay|S\.acc|S\.gw\.sent|S\.sop\.inTime|S\.prog|new EP\.Round|G\.round\.|EP\.Gift\.|EP\.Sabotage\./;
  const screensClean = !forbiddenRe.test(gameSrc) && !forbiddenRe.test(mapSrc);

  check("Stats Update ability text previews draft points live and reverts before Lock In", res.liveDraftOk);
  check("abilityLines() with no draft matches abilityLines(null) and baseline format", res.noDraftOk);
  check("Save and reload mid-round keeps trialPayments, accusation result, and the shelter result (and loads old saves cleanly)", res.saveReloadOk && res.oldSaveOk && res.shelterScoredOk);
  check("roundSummary(p), giftOptions(p), and sabotageOptions(p) hide other players' stats, hearts, and types", res.privacyOk);
  check("game.js and world-map.js contain no stale round copies or direct Round/Gift/Sabotage calls", screensClean);
}

/* Step 9: anomalies saved on Player via Game, S.found removed, WATCHER counts once at Reception, HUD matches Game. */
async function step9AnomaliesCases() {
  const gameSrc = fs.readFileSync(path.join(repo, "game.js"), "utf8");
  const mapSrc = fs.readFileSync(path.join(repo, "world-map.js"), "utf8");
  const noSFoundInCode = !/\bS\.found\b/.test(gameSrc) && !/\bS\.found\b/.test(mapSrc) &&
    w.eval('!("found" in fresh()) && !("found" in S)');
  check("S.found is gone from game.js, world-map.js, and screen state", noSFoundInCode);

  const hudAnomText = () => {
    const row = [...d.querySelectorAll("#hud .side .row")].find(r => r.textContent.includes("Anomalies"));
    return row ? row.querySelector("span:last-child").textContent.trim() : "";
  };

  let res = null;
  try {
    // 1. Click capital L at sign-in before ME exists -> held in S.pendingL, transferred on newSession(), flag dropped
    w.eval('endSession(); S = fresh(); S.step = 0; S.maxStep = 0; render();');
    await sleep(20);
    $("#theL").click(); await sleep(10);
    const pendingBeforeSession = w.eval('S.pendingL === true && document.querySelector("#theL").classList.contains("found")');

    // Sign in -> My Badge: clicking #idline does not trigger WATCHER (only Reception check-in does)
    $("#em").value = "anom@icstars.org";
    $("#jc").value = "CYCLE60";
    next(); await sleep(20);
    w.eval('S.menu = "badge"; render();'); await sleep(10);
    $("#idline").click(); await sleep(10);

    // Wardrobe + Work style -> newSession()
    w.eval('S.name = "AnomTest"; S.step = 3; S.maxStep = 3; render();'); await sleep(10);
    $('[data-type="coop"]').click(); await sleep(10);
    while (true) { const b = $$("[data-inc]").find(x => !x.disabled); if (!b) break; b.click(); }
    next(); await sleep(20); // -> arrival + newSession()
    const afterSession = w.eval('({ pendingL: S.pendingL, list: G.anomaliesFor(ME), hudCount: anomaliesFound() })');
    w.eval('skipArrival(); S.arrived = true; render();'); await sleep(10);
    const hud1 = hudAnomText();

    // Advance to Level 1 Open Floor and check in at Reception twice -> WATCHER ("id") added once only
    next(); ready(); await sleep(10); // -> Briefing (ready check)
    next(); ready(); await sleep(10); // -> Open Floor (ready check)
    w.eval('S.wroom = "reception"; doUse(); doUse();'); await sleep(10);
    const afterReceptionTwice = w.eval('({ list: G.anomaliesFor(ME), hudCount: anomaliesFound() })');
    const hud2 = hudAnomText();

    // Advance through Level 1 Fallout Shelter (no anomaly tied to it): HUD & Glitch Report show 2/2
    finishTimedStep("openFloor"); await sleep(20);
    await shelterPlaceOneByUI();
    finishTimedStep("shelter"); await sleep(20);
    const afterShelter = w.eval('({ list: G.anomaliesFor(ME), hudCount: anomaliesFound() })');
    const hud3 = hudAnomText();
    next(); ready(); await sleep(20); // -> Glitch Report (ready check)
    const foundTags = $$(".report .clue .tag.s").map(el => el.textContent.trim());
    const hud3Report = hudAnomText();

    res = {
      pendingBeforeSession,
      afterSessionOk: afterSession.pendingL === false &&
        JSON.stringify(afterSession.list) === '["L"]' &&
        afterSession.hudCount === 1 && hud1 === "1/2",
      receptionTwiceOk: JSON.stringify(afterReceptionTwice.list) === '["L","id"]' &&
        afterReceptionTwice.hudCount === 2 && hud2 === "2/2",
      shelterAndReportOk: JSON.stringify(afterShelter.list) === '["L","id"]' &&
        afterShelter.hudCount === 2 && hud3 === "2/2" && hud3Report === "2/2" &&
        foundTags.length === 2 && foundTags.includes("ERROR") && foundTags.includes("WATCHER") && !foundTags.includes("LOOP"),
    };
  } finally {
    w.eval('elevTimers.forEach(clearTimeout); elevTimers = []; endSession(); S = fresh(); render();');
  }

  check("Sign-in ERROR transfers to Player on creation and Reception check-in twice records WATCHER once", !!res && res.pendingBeforeSession && res.afterSessionOk && res.receptionTwiceOk);
  check("HUD and Glitch Report anomaly counts match G.anomaliesFor(ME).length (2 anomalies, no LOOP)", !!res && res.shelterAndReportOk);
}

/* Step 10: empty Split Brief Lock In, Bug 1 focus fix, idle Setup gating, sign-in helpers, and Fallout Shelter pick up and empty floor. */
async function step10RuleChecksCases() {
  const gameSrc = fs.readFileSync(path.join(repo, "game.js"), "utf8");
  const noInlineSignIn = !/\/\^\[@\s\]\+@icstars\\\.org\//.test(gameSrc) && !/jc\s*!==\s*"CYCLE60"/.test(gameSrc);

  const authCheck = w.eval(`(() => {
    const e1 = EP.Game.checkEmail("  Alex@icstars.org  ");
    const e2 = EP.Game.checkEmail("USER@ICSTARS.ORG");
    const e3 = EP.Game.checkEmail("alex@gmail.com");
    const e4 = EP.Game.checkEmail("bad email@icstars.org");
    const e5 = EP.Game.checkEmail("   ");
    const c1 = EP.Game.checkJoinCode(" cycle60 ");
    const c2 = EP.Game.checkJoinCode("CYCLE60");
    const c3 = EP.Game.checkJoinCode("wrong");
    const c4 = EP.Game.checkJoinCode("  team9 ", "TEAM9");
    const c5 = EP.Game.checkJoinCode("CYCLE60", "TEAM9");
    return e1.ok && e1.value === "Alex@icstars.org" &&
      e2.ok && e2.value === "USER@ICSTARS.ORG" &&
      !e3.ok && !!e3.reason && !e4.ok && !e5.ok &&
      c1.ok && c1.value === "CYCLE60" && c2.ok &&
      !c3.ok && !!c3.reason && c4.ok && c4.value === "TEAM9" && !c5.ok;
  })()`);

  let shelterRes = null;
  let sbRes = null;
  try {
    // 1. Level 1 Fallout Shelter: place a bag and tap it to pick it up again; an empty floor scores 0 (no decoy point)
    w.eval('devJump(1);'); await sleep(20);
    next(); ready(); await sleep(10); // -> Open Floor (ready check)
    finishTimedStep("openFloor"); await sleep(20); // -> Level 1 Fallout Shelter Trial
    const placedSpot = await shelterPlaceOneByUI();
    const placedOk = !!placedSpot && w.eval("G.shelterView(ME).placed.length") === 1;
    const ownCell = w.eval('(() => { const p = G.shelterView(ME).placed[0]; return p ? p.cells[0][0] + "," + p.cells[0][1] : ""; })()');
    const ownBtn = ownCell ? $('[data-sh-cell="' + ownCell + '"]') : null;
    if (ownBtn) { ownBtn.click(); await sleep(10); }
    const pickedUpOk = !!ownBtn && w.eval("G.shelterView(ME).placed.length") === 0;
    const closeEmptyOk = w.eval(`(() => {
      G.closeShelter();
      const v = G.shelterView(ME);
      return !!v && v.done === true && v.score === 0 && !!v.decoy && Array.isArray(v.solution);
    })()`);
    shelterRes = placedOk && pickedUpOk && closeEmptyOk;

    // 2. Level 2 Split Brief: #splitLockBtn disabled on empty board, 1 task enables it, Bug 1 3rd note focus fix
    w.eval('devJump(2);'); await sleep(20);
    next(); ready(); await sleep(10); // -> Open Floor (ready check)
    finishTimedStep("openFloor"); await sleep(20); // -> Level 2 Split Brief Trial
    const sbEmptyDisabled = !!$("#splitLockBtn") && $("#splitLockBtn").disabled === true;
    const sbEmptyRejected = w.eval('(() => { const r = G.splitBriefLockIn(ME); return !r.ok && !!r.reason && !G.splitBriefView(ME).locked; })()');

    // Post 3 notes with empty board -> focus must not land on #splitLockBtn (goes to [data-sb-add])
    for (let i = 0; i < 3; i++) {
      $("#splitNoteIn").value = "Note " + (i + 1);
      $("#splitNoteIn").dispatchEvent(new w.Event("input", { bubbles: true }));
      $("#splitPostNote").click(); await sleep(10);
    }
    const focusEmpty3rd = w.eval(`({
      noteDisabled: document.querySelector("#splitNoteIn").disabled,
      activeId: document.activeElement ? document.activeElement.id : "",
      isAddBtn: !!(document.activeElement && document.activeElement.hasAttribute("data-sb-add")),
      noConfirm: !document.querySelector("#splitLockConfirm"),
    })`);

    // Add 1 task -> #splitLockBtn enabled; remove -> disabled again; fill 2 tasks -> disabled Add controls
    $('[data-sb-add="A"]').click(); await sleep(10);
    const sbOneEnabled = !!$("#splitLockBtn") && $("#splitLockBtn").disabled === false;
    $('[data-sb-rem="0"]').click(); await sleep(10);
    const sbRemovedDisabled = !!$("#splitLockBtn") && $("#splitLockBtn").disabled === true;

    // Fresh Split Brief with 2 tasks already on board -> post 3rd note -> focus moves to #splitBoardHead (not #splitLockBtn)
    w.eval('devJump(2);'); await sleep(20);
    next(); ready(); await sleep(10);
    finishTimedStep("openFloor"); await sleep(20);
    $('[data-sb-add="A"]').click(); await sleep(5);
    $('[data-sb-add="B"]').click(); await sleep(5);
    for (let i = 0; i < 3; i++) {
      $("#splitNoteIn").value = "Full " + (i + 1);
      $("#splitNoteIn").dispatchEvent(new w.Event("input", { bubbles: true }));
      $("#splitPostNote").click(); await sleep(10);
    }
    const focusFull3rd = w.eval(`({
      noteDisabled: document.querySelector("#splitNoteIn").disabled,
      activeId: document.activeElement ? document.activeElement.id : "",
      noConfirm: !document.querySelector("#splitLockConfirm"),
    })`);

    sbRes = sbEmptyDisabled && sbEmptyRejected && sbOneEnabled && sbRemovedDisabled &&
      focusEmpty3rd.noteDisabled && focusEmpty3rd.activeId !== "splitLockBtn" && focusEmpty3rd.isAddBtn && focusEmpty3rd.noConfirm &&
      focusFull3rd.noteDisabled && focusFull3rd.activeId === "splitBoardHead" && focusFull3rd.activeId !== "splitLockBtn" && focusFull3rd.noConfirm;
  } finally {
    w.eval('elevTimers.forEach(clearTimeout); elevTimers = []; endSession(); S = fresh(); render();');
  }

  check("Game.checkEmail and Game.checkJoinCode match sign-in rules and game.js keeps no inline copy", noInlineSignIn && authCheck);
  check("Fallout Shelter screen places a bag, a tap picks it up, and an empty floor scores 0", !!shelterRes);
  check("#splitLockBtn disables on empty board and 3rd note never focuses #splitLockBtn", !!sbRes);
}

/* Step 11: scoring/ranking moved to Game, shared standings places, and stat tie-order hints (Bug 7). */
async function step11ScoringAndStandingsCases() {
  const gameSrc = fs.readFileSync(path.join(repo, "game.js"), "utf8");
  const trialRegSrc = fs.readFileSync(path.join(repo, "trial-registry.js"), "utf8");
  const sbSrc = fs.readFileSync(path.join(repo, "splitbrief-view.js"), "utf8");
  const shelterSrc = fs.readFileSync(path.join(repo, "shelter-view.js"), "utf8");
  const cleanTextRe = /ties:|tie rule|bonus|influence|exact/i;

  const gameResultSlice = [
    trialRegSrc.match(/function trialResultHTML[\s\S]*?\n\}/)?.[0] || "",
    trialRegSrc.match(/function trialAutoScreen[\s\S]*?\n\}/)?.[0] || "",
    trialRegSrc.match(/function finalResultsScreen[\s\S]*?\n\}/)?.[0] || "",
    trialRegSrc.match(/function milestoneCompleteScreen[\s\S]*?\n\}/)?.[0] || "",
  ].join("\n");
  const noScoreMathInResults =
    !/const\s+shownScore\b/.test(gameSrc) &&
    !/const\s+shownScore\b/.test(trialRegSrc) &&
    !/Math\.round|\.sort\(/.test(gameResultSlice) &&
    !/Math\.round|\.sort\(/.test(shelterSrc) &&
    !/Math\.round|\.sort\(|SBT\.score/.test(sbSrc);

  let tieLabelOk = false;
  let sharedPlacesOk = false;
  let hintsOk = false;
  let shelterAndAutoOk = false;
  let splitResultOk = false;
  let standingsScreensOk = false;
  let noLeakWordsOk = true;

  try {
    // 1. Level 1 Fallout Shelter result view (rounded team score, your score, the decoy and one layout) + Glitch Report & Gift Window stat tie-order hints
    w.eval('devJump(1);'); await sleep(20);
    next(); ready(); await sleep(10); // -> Open Floor (ready check)
    finishTimedStep("openFloor"); await sleep(20); // -> Fallout Shelter Trial
    await shelterPlaceOneByUI();
    w.eval('G.closeShelter(); render();');
    await sleep(15);
    const shelterCheck = w.eval(`(() => {
      const tv = G.trialResultView(myTeam());
      const v = G.shelterView(ME);
      const text = document.querySelector("#stage").textContent;
      return {
        ok: !!tv && tv.done && typeof tv.shownScore === "number" && text.includes("Score " + tv.shownScore + " of 7") &&
          !!document.querySelector("#shScore") && document.querySelector("#shScore").textContent.includes("Your score: " + v.score + " of 7") &&
          !!document.querySelector("#shDecoy") && !!document.querySelector("#shSolution") && !!document.querySelector("#shFinal"),
        text,
      };
    })()`);
    if (cleanTextRe.test(shelterCheck.text)) noLeakWordsOk = false;

    next(); ready(); await sleep(15); // -> Glitch Report (ready check)
    const tieLabel = w.eval('({ inst: G.statTieOrderLabel(), stat: EP.Game.statTieOrderLabel() })');
    const expectedOrder = "Focus, Collaboration, Initiative, Grit, Composure";
    tieLabelOk = tieLabel.inst === expectedOrder && tieLabel.stat === expectedOrder;
    const accText = $("#stage").textContent;
    if (cleanTextRe.test(accText)) noLeakWordsOk = false;

    finishTimedStep("glitchReport"); await sleep(20); // -> Gift Window
    const gwText = $("#stage").textContent;
    if (cleanTextRe.test(gwText)) noLeakWordsOk = false;
    hintsOk = accText.includes("Tie order for highest stat: " + expectedOrder + ".") &&
      gwText.includes("Tie order for lowest stat: " + expectedOrder + ".");

    // 2. Level 2 Split Brief result view + Sprint 1 Complete shared places
    w.eval('devJump(2);'); await sleep(20);
    next(); ready(); await sleep(10); // -> Open Floor (ready check)
    finishTimedStep("openFloor"); await sleep(20); // -> Split Brief
    w.eval('G.closeSplitBrief(); render();'); await sleep(15);
    const sbCheck = w.eval('({ sb: G.splitBriefView(ME), text: document.querySelector("#stage").textContent })');
    splitResultOk = !!sbCheck.sb && sbCheck.sb.done && typeof sbCheck.sb.shownScore === "number" &&
      sbCheck.text.includes("Score " + sbCheck.sb.shownScore + " of " + sbCheck.sb.maxScore);
    if (cleanTextRe.test(sbCheck.text)) noLeakWordsOk = false;

    const tieCheck = w.eval(`(() => {
      G.teams[0].trialWins = 1;
      G.teams[1].trialWins = 2;
      G.teams[2].trialWins = 2;
      G.teams[3].trialWins = 0;
      const st = G.teamStandings();
      return {
        places: st.map(s => s.place),
        ids: st.map(s => s.team.id),
        wins: st.map(s => s.wins),
      };
    })()`);
    sharedPlacesOk = JSON.stringify(tieCheck.places) === "[1,1,3,4]" &&
      JSON.stringify(tieCheck.ids) === "[1,2,0,3]" &&
      JSON.stringify(tieCheck.wins) === "[2,2,1,0]";

    // Finish L2 to reach Sprint 1 Complete with tied wins [1, 2, 2, 0]
    w.eval(`(() => {
      G.endTrial(); G.endGlitchReport(); G.advance(); G.advance(); G.lockIn(); G.advance();
      G.computeEarnings(); G.placeAllRemaining(); G.finishRound();
      G.teams[0].trialWins = 1; G.teams[1].trialWins = 2; G.teams[2].trialWins = 2; G.teams[3].trialWins = 0;
      S.step = 9; render();
    })()`);
    await sleep(15);
    const s1Places = $$("#stage table.levels tbody tr").map(tr => tr.children[0].textContent.trim());
    const s1Text = $("#stage").textContent;
    if (cleanTextRe.test(s1Text)) noLeakWordsOk = false;

    // 3. Level 3 result view + Presentation Day Complete shared places
    w.eval('devJump(3);'); await sleep(20);
    next(); ready(); await sleep(10); // -> Open Floor (ready check)
    finishTimedStep("openFloor"); await sleep(20); // -> Mirror Lobby
    const l3ResCheck = w.eval(`(() => {
      G.closeMirrorLobby();
      if (!G.didRun("runTrial")) G.closeMirror({ showtimeSecondsLeft: 0 });
      S.step = 7; render();
      const text = document.querySelector("#stage").textContent;
      const hasTieEl = !!document.querySelector("#mirrorTieRule");
      G.endTrial(); G.endGlitchReport(); G.advance(); G.advance(); G.lockIn(); G.advance();
      G.computeEarnings(); G.placeAllRemaining(); G.finishRound();
      G.teams[0].trialWins = 1; G.teams[1].trialWins = 2; G.teams[2].trialWins = 2; G.teams[3].trialWins = 0;
      S.step = 9; render();
      return { text, hasTieEl };
    })()`);
    await sleep(15);
    if (l3ResCheck.hasTieEl || cleanTextRe.test(l3ResCheck.text)) noLeakWordsOk = false;
    const pdcPlaces = $$("#stage table.levels tbody tr").map(tr => tr.children[0].textContent.trim());
    const pdcText = $("#stage").textContent;
    if (cleanTextRe.test(pdcText)) noLeakWordsOk = false;

    // 4. Level 4 Geek Week pre-run and result view (the trial closes only at the 120 s timer)
    w.eval('devJump(4);'); await sleep(20);
    next(); ready(); await sleep(10); // -> Open Floor (ready check)
    finishTimedStep("openFloor"); await sleep(20); // -> Geek Week trial
    const autoPreText = $("#stage").textContent;
    if (cleanTextRe.test(autoPreText)) noLeakWordsOk = false;
    finishTimedStep("geekWeek"); await sleep(15);
    const autoRes = w.eval('({ tv: G.trialResultView(myTeam()), text: document.querySelector("#stage").textContent })');
    if (cleanTextRe.test(autoRes.text)) noLeakWordsOk = false;
    check("Geek Week trial result does not show the standings tie line", !autoRes.text.includes("Tied teams share a place."));
    shelterAndAutoOk = shelterCheck.ok && !!autoRes.tv && autoRes.tv.done &&
      autoRes.text.includes("Score " + autoRes.tv.shownScore + " of " + autoRes.tv.maxScore);

    // 5. Level 7 Final Results shared places + tie note
    w.eval(`(() => {
      devJump(7);
      G.advance();
      G.teams[0].trialWins = 1; G.teams[1].trialWins = 2; G.teams[2].trialWins = 2; G.teams[3].trialWins = 0;
      G.placeAllRemaining();
      G.results();
      S.step = 9; render();
      const skip = document.querySelector("#xcsSkip"); if (skip) skip.click();   // the Level 7 ending cutscene plays first
    })()`);
    await sleep(15);
    const finalPlaces = $$("#stage table.levels tbody tr")[0] ?
      [...$$("#stage .panel.tw")[0].querySelectorAll("tbody tr")].map(tr => tr.children[0].textContent.trim()) : [];
    const finalText = $("#stage").textContent;
    if (cleanTextRe.test(finalText)) noLeakWordsOk = false;

    standingsScreensOk =
      s1Text.includes("Sprint 1 Complete") && s1Text.includes("Tied teams share a place.") &&
      JSON.stringify(s1Places) === '["1","1","3","4"]' &&
      pdcText.includes("Presentation Day Complete") && pdcText.includes("Tied teams share a place.") &&
      JSON.stringify(pdcPlaces) === '["1","1","3","4"]' &&
      finalText.includes("Team standings") && finalText.includes("Tied teams share a place.") &&
      JSON.stringify(finalPlaces) === '["1","1","3","4"]';
  } finally {
    w.eval('elevTimers.forEach(clearTimeout); elevTimers = []; endSession(); S = fresh(); render();');
  }

  check("G.teamStandings() returns shared place numbers (1, 1, 3, 4) preserving order inside ties", sharedPlacesOk);
  check("Sprint 1 Complete, Presentation Day Complete, and Final Results show shared places and 'Tied teams share a place.'", standingsScreensOk);
  check("Gift and Accusation hints show stat tie order from Game.statTieOrderLabel()", tieLabelOk && hintsOk);
  check("G.trialResultView, G.shelterView and G.splitBriefView supply rounded scores with no Math.round or sort( in result code", noScoreMathInResults && shelterAndAutoOk && splitResultOk);
  check("Step 11 and Level 3 result screen text contains no 'ties:', 'tie rule', 'bonus', 'influence', or 'exact'", noLeakWordsOk);
}

/* Step 12: no SOP pile code left (Fallout Shelter tray order comes from the rules), protoNameStore localStorage helper, Bots.devBuild, and dead ghostHop removal. */
async function step12CleanupCases() {
  const fs = require("fs");
  const path = require("path");
  const root = path.join(__dirname, "..");
  const gameSrc = fs.readFileSync(path.join(root, "game.js"), "utf8");
  const mapSrc = fs.readFileSync(path.join(root, "world-map.js"), "utf8");
  const noSopCode = !/function trialSopScreen|sopPile|sopOrder|setSopBoard|submitSop/.test(gameSrc) &&
    !/\bconst\s+shuffle\b/.test(gameSrc);

  const lsLines = gameSrc.split(/\r?\n/).map((line, i) => ({ line, num: i + 1 })).filter(x => /\blocalStorage\b/.test(x.line));
  const protoBlock = gameSrc.match(/\/\/ prototype-only: replaced by Base44 login\r?\nconst protoNameStore\s*=\s*\{[\s\S]*?\n\};/)?.[0] || "";
  const lsOnlyInProto = lsLines.length === 2 &&
    lsLines.every(x => protoBlock.includes(x.line.trim())) &&
    !/\bsessionStorage\b/.test(gameSrc);

  const noTypicalSpendInGame = !/typicalSpend/.test(gameSrc) && gameSrc.includes("EP.Bots.devBuild(");
  const noGhostHop = !/ghostHop/.test(mapSrc) && !/setInterval/.test(mapSrc);

  let shelterTrayOk = false;
  let devJump2Ok = false;
  let nameStoreOk = false;
  try {
    w.eval('devJump(1);'); await sleep(20);
    next(); ready(); await sleep(15); // Open Floor (ready check)
    finishTimedStep("openFloor"); await sleep(15); // -> Fallout Shelter Trial
    const shCheck = w.eval(`(() => {
      const r0 = JSON.stringify(G.rng.getState());
      const tray1 = JSON.stringify(G.shelterView(ME).tray.map(b => b.id));
      render();
      const tray2 = JSON.stringify(G.shelterView(ME).tray.map(b => b.id));
      const r1 = JSON.stringify(G.rng.getState());
      const btns = [...document.querySelectorAll("[data-sh-bag]")];
      return { rUnchanged: r0 === r1, sameTray: tray1 === tray2, drawn: btns.length === 7 && G.shelterView(ME).tray.length === 7 };
    })()`);
    shelterTrayOk = shCheck.rUnchanged && shCheck.sameTray && shCheck.drawn;

    const dbCheck = w.eval(`(() => {
      const d1 = EP.Bots.devBuild(null, {});
      const custom = { focus: 6, collab: 3, initiative: 3, grit: 2, composure: 1 };
      const d2 = EP.Bots.devBuild("indep", custom);
      return d1.type === "coop" && JSON.stringify(d1.spend) === JSON.stringify(EP.Bots.typicalSpend("coop")) &&
        d2.type === "indep" && d2.spend === custom;
    })()`);

    w.eval('const ev = new KeyboardEvent("keydown", { key: "2", code: "Digit2", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }); window.dispatchEvent(ev);');
    await sleep(20);
    const dj2 = w.eval('({ level: G.level, gStep: G.step, sStep: S.step, spendOk: spendLeft() === 0 })');
    devJump2Ok = dbCheck && dj2.level === 2 && dj2.gStep === "briefing" && dj2.sStep === 5 && dj2.spendOk;

    nameStoreOk = w.eval(`(() => {
      protoNameStore.set("Step12@icstars.org", "Step12Name");
      return protoNameStore.get("step12@icstars.org") === "Step12Name" && savedName("STEP12@icstars.org") === "Step12Name";
    })()`);
  } catch (e) {
    errors.push(String(e.message || e));
  }

  check("Step 12: game.js has no SOP pile code, and the Fallout Shelter tray draws the same order with 0 Rng draws", noSopCode && shelterTrayOk, JSON.stringify({ noSopCode, shelterTrayOk }));
  check("Step 12: localStorage appears only in protoNameStore (with prototype-only comment) and preserves display name", lsOnlyInProto && nameStoreOk);
  check("Step 12: dev jump to Level 2 works via Bots.devBuild and dead ghostHop interval is removed from world-map.js", noTypicalSpendInGame && devJump2Ok && noGhostHop, JSON.stringify({ noTypicalSpendInGame, devJump2Ok, noGhostHop }));
}

/* Ready Check port: #runAuto check, Level 7 Briefing -> Graduation check, and devJump/endSession popup cleanup. */
async function readyCheckCases() {
  let res = null;
  try {
    // 1. AutoTrial (#runAuto) opens trialRun check, then All-hands opens trialPay check
    w.eval('devJump(2);'); await sleep(20);
    next(); ready(); await sleep(15); // -> Open Floor
    finishTimedStep("openFloor"); await sleep(15); // -> Trial
    w.eval('G.setTrialForTest(new EP.Trial.AutoTrial(G.rng)); G.round.trialKind = "auto"; render();'); await sleep(15);
    $("#runAuto").click(); await sleep(15);
    const autoOpenOk = !!$("#readyPop") && !$("#readyPop").hidden && /15\/16/.test($("#readyCt").textContent);
    ready(); await sleep(15);
    const autoDoneOk = w.eval('G.didRun("runTrial")') && $("#readyPop").hidden && !$("#navNext").disabled;
    next(); await sleep(15);
    const payOpenOk = !!$("#readyPop") && !$("#readyPop").hidden && /15\/16/.test($("#readyCt").textContent);
    ready(); await sleep(15);
    const payDoneOk = w.eval('G.step === "glitchReport" && S.step === 8') && $("#readyPop").hidden;

    // 2. Level 7 Briefing Ready Check navigates to Graduation (S.step === 9)
    w.eval('devJump(7);'); await sleep(20);
    next(); await sleep(15);
    const lv7OpenOk = !!$("#readyPop") && !$("#readyPop").hidden;
    ready(); await sleep(15);
    const lv7GradOk = w.eval('G.step === "graduation" && S.step === 9') && $("#readyPop").hidden;

    // 3. devJump() and endSession() clear readyFor and hide #readyPop
    w.eval('devJump(1);'); await sleep(20);
    next(); await sleep(15);
    const beforeJumpOpen = !$("#readyPop").hidden && w.eval('readyFor === "briefing"');
    w.eval('devJump(2);'); await sleep(20);
    const afterJumpClean = $("#readyPop").hidden && w.eval('readyFor === null');
    next(); await sleep(15);
    const beforeEndOpen = !$("#readyPop").hidden && w.eval('readyFor === "briefing"');
    w.eval('endSession();'); await sleep(15);
    const afterEndClean = $("#readyPop").hidden && w.eval('readyFor === null');

    res = { autoOpenOk, autoDoneOk, payOpenOk, payDoneOk, lv7OpenOk, lv7GradOk, beforeJumpOpen, afterJumpClean, beforeEndOpen, afterEndClean };
  } finally {
    w.eval('elevTimers.forEach(clearTimeout); elevTimers = []; endSession(); S = fresh(); render();');
  }
  check("Ready Check: #runAuto and All-hands gate AutoTrial via Ready Check", !!res && res.autoOpenOk && res.autoDoneOk && res.payOpenOk && res.payDoneOk, JSON.stringify(res));
  check("Ready Check: Level 7 Briefing Ready Check advances to Graduation and devJump/endSession clear popup", !!res && res.lv7OpenOk && res.lv7GradOk && res.beforeJumpOpen && res.afterJumpClean && res.beforeEndOpen && res.afterEndClean, JSON.stringify(res));
}

/* Step 2a: roster, map, badge, and Rook label render cleanly with non-pool names and no hardcoded team/bot lookups. */
async function step2aTeamCountCases() {
  let res = null;
  try {
    res = w.eval(`(() => {
      // 1. Badge card before game starts shows Unassigned (no hardcoded Kestrel)
      endSession();
      S = fresh();
      S.email = "roster@icstars.org";
      S.code = "CYCLE60";
      S.name = "Zed";
      S.step = 1;
      S.menu = "badge";
      render();
      const badgeBefore = (document.querySelector(".badgecard") || {}).textContent || "";
      const badgeBeforeOk = !badgeBefore.includes("Kestrel") && badgeBefore.includes("Unassigned");

      // 2. Build a 17-human game (Team 0 has 5 members, all non-pool names)
      const nonPoolNames = [
        "Zed", "Quincy", "Vesper", "Opal", "Bram", "Cora", "Soren", "Yuki",
        "Hana", "Milo", "Amina", "Devon", "Freya", "Gabe", "Iris", "Kofi", "Lina",
      ];
      const types = EP.CharacterType.all();
      const humans = nonPoolNames.map((n, i) => new EP.Player({
        id: i,
        name: n,
        type: types[i % types.length],
        spend: EP.Bots.typicalSpend(types[i % types.length].key),
        isBot: false,
        look: { body: i % 2, skin: i % 10, hair: i % 12, hairC: i % 10, top: i % 10, topS: i % 5, bot: i % 6, botS: i % 3, hat: i % 7, extra: i % 6, acc: i % 10, tool: i % 6 },
      }));
      const teams = EP.Game.dealTeams(humans, EP.Rng.seeded(404));
      const g = new EP.Game({ teams, rng: EP.Rng.seeded(404), hooks: EP.Bots.hooks });
      const fiveTeam = teams.find(t => t.size() === 5);
      const contraMe = fiveTeam.members.find(p => p.type.canSabotage()) || fiveTeam.members[0];
      G = g;
      ME = contraMe;
      S.name = ME.name;
      S.type = ME.type.key;
      S.spend = EP.Bots.typicalSpend(ME.type.key);
      S.av = { ...ME.look };
      S.arrived = true;
      S.doorsDone = true;
      S.arr = "done";

      // Badge card shows live team name from Game
      S.step = 1;
      S.menu = "badge";
      render();
      const badgeLive = (document.querySelector(".badgecard") || {}).textContent || "";
      const badgeLiveOk = badgeLive.includes(myTeam().name);

      // Lobby (V[4]) renders live team name, all 5 non-pool names, map sprites, and Rook label without Wren
      S.step = 4;
      S.maxStep = 4;
      S.visited.allskate = true;
      render();
      const lobbyTxt = (document.querySelector("#stage") || {}).textContent || "";
      const mates = myTeam().mates(ME);
      const lobbyNamesOk = lobbyTxt.includes(myTeam().name) && myTeam().members.every(m => lobbyTxt.includes(m.name));
      const mapNpcTexts = [...document.querySelectorAll("#wnpcs text")].map(el => el.textContent.trim());
      const mapMatesOk = mates.every(m => mapNpcTexts.includes(m.name));
      const mapRookOk = mapNpcTexts.includes("Rook") && !mapNpcTexts.some(t => /Rook.*Wren/i.test(t));

      // Open Floor: All Skate, Kitchen (gifts), Breakout (sabotage), and Rook popup
      g.startNextRound();
      g.advance(); // openFloor
      S.step = 6;
      S.maxStep = 6;

      S.room = "allskate";
      S.panel = "room";
      render();
      const allSkateTxt = (document.querySelector(".wpanel") || {}).textContent || "";
      const allSkateOk = mates.every(m => allSkateTxt.includes(m.name)) && !/\\bbot\\b/i.test(allSkateTxt);

      S.room = "kitchen";
      S.panel = "room";
      render();
      const kitchenTxt = (document.querySelector(".wpanel") || {}).textContent || "";
      const kitchenBtns = document.querySelectorAll(".wpanel [data-gift]").length;
      const kitchenOk = mates.every(m => kitchenTxt.includes(m.name)) && kitchenBtns >= mates.length;

      S.room = "breakout";
      S.panel = "room";
      render();
      const breakoutTxt = (document.querySelector(".wpanel") || {}).textContent || "";
      const breakoutOk = ME.type.canSabotage()
        ? (mates.every(m => breakoutTxt.includes(m.name)) && document.querySelectorAll(".wpanel [data-sab]").length === mates.length)
        : breakoutTxt.includes("Breakout Room");

      S.panel = "npc";
      render();
      const rookLabel = ((document.querySelector(".wpanel .label") || {}).textContent || "").trim();
      const rookPanelOk = rookLabel === "Rook";

      return {
        badgeBeforeOk,
        badgeLiveOk,
        lobbyNamesOk,
        mapMatesOk,
        mapRookOk,
        allSkateOk,
        kitchenOk,
        breakoutOk,
        rookPanelOk,
        rookLabel,
        mapNpcTexts,
      };
    })()`);
  } finally {
    w.eval('endSession(); S = fresh(); render();');
  }
  check("Step 2a: Badge reads live team name from Game (no hardcoded Kestrel)", !!res && res.badgeBeforeOk && res.badgeLiveOk, JSON.stringify(res));
  check("Step 2a: Lobby, All Skate, Kitchen, Breakout, and map render cleanly with non-pool names (5-member team)", !!res && res.lobbyNamesOk && res.mapMatesOk && res.allSkateOk && res.kitchenOk && res.breakoutOk, JSON.stringify(res));
  check("Step 2a: Hallway NPC Rook label is 'Rook' on both map and popup", !!res && res.mapRookOk && res.rookPanelOk, JSON.stringify({ rookLabel: res && res.rookLabel, mapNpcTexts: res && res.mapNpcTexts }));
}

/* Step 2b: Switch team button/popup, blocked switch messages, auto-decline pending gift,
   Open Floor close behavior, A-17 live reads across HUD/Badge/Board/Map/Trials/Glitch Report,
   and Stats Update copy fix. */
async function step2bTeamSwitchCases() {
  let res = null;
  try {
    res = w.eval(`(() => {
      const mkPlayer = (id, name, typeKey) => new EP.Player({
        id, name, type: typeKey, spend: EP.Bots.typicalSpend(typeKey), isBot: false,
        look: { body: id % 2, skin: id % 10, hair: id % 12, hairC: id % 10, top: id % 10, topS: id % 5, bot: id % 6, botS: id % 3, hat: id % 7, extra: id % 6, acc: id % 10, tool: id % 6 },
      });
      // Team 0 (4): HumanMe (contra), T0a, T0b, T0c
      const me = mkPlayer(0, "HumanMe", "contra");
      const t0 = [me, mkPlayer(1, "T0a", "coop"), mkPlayer(2, "T0b", "coop"), mkPlayer(3, "T0c", "indep")];
      // Team 1 (3): T1a, T1b, T1c (valid join target)
      const t1 = [mkPlayer(4, "T1a", "coop"), mkPlayer(5, "T1b", "coop"), mkPlayer(6, "T1c", "indep")];
      // Team 2 (5): T2a..T2e (full team, blocked join target)
      const t2 = [mkPlayer(7, "T2a", "coop"), mkPlayer(8, "T2b", "coop"), mkPlayer(9, "T2c", "coop"), mkPlayer(10, "T2d", "coop"), mkPlayer(11, "T2e", "coop")];

      const teams = [
        new EP.Team({ id: 0, name: "Team Kestrel", members: t0 }),
        new EP.Team({ id: 1, name: "Team Wren", members: t1 }),
        new EP.Team({ id: 2, name: "Team Finch", members: t2 }),
      ];
      let simNow = 2000000;
      const g = new EP.Game({ teams, rng: EP.Rng.seeded(2026), clock: () => simNow, attendance: { idleMs: 600000 }, hooks: EP.Bots.hooks });
      g.start();
      endSession();
      G = g; ME = me;
      S = { ...fresh(), email: "sw@icstars.org", code: "CYCLE60", name: me.name, type: "contra", spend: EP.Bots.typicalSpend("contra"), av: { ...me.look }, arrived: true, doorsDone: true, arr: "done", step: 4, maxStep: 4 };
      render();
      const hiddenLobby = document.querySelector("#switchBtn").hidden === true;

      g.startNextRound(); // briefing
      S.step = 5; S.maxStep = 5; render();
      const hiddenBriefing = document.querySelector("#switchBtn").hidden === true;

      g.advance(); // openFloor
      S.step = 6; S.maxStep = 6; render();
      const visibleOpenFloor = document.querySelector("#switchBtn").hidden === false;

      // Open Switch popup
      document.querySelector("#switchBtn").click();
      const ov = [...document.querySelectorAll(".board-ov")].find(el => el.querySelector("#switchTitle"));
      const openOk = !!ov && !ov.hidden && SWITCH.isOpen();
      const rowsBefore = [...document.querySelectorAll("#switchTable tr")];
      const listsAllTeams = rowsBefore.length === 3 &&
        rowsBefore[0].textContent.includes("Team Kestrel") && rowsBefore[0].textContent.includes("4 members") && rowsBefore[0].textContent.includes("Your team") && !rowsBefore[0].querySelector("[data-join-team]") &&
        rowsBefore[1].textContent.includes("Team Wren") && rowsBefore[1].textContent.includes("3 members") && !!rowsBefore[1].querySelector("[data-join-team]") &&
        rowsBefore[2].textContent.includes("Team Finch") && rowsBefore[2].textContent.includes("5 members") && !!rowsBefore[2].querySelector("[data-join-team]");
      const popText = ov ? ov.textContent : "";
      const noLeaksInPopup = !/Cooperative|Independent|Contrarian|Focus|Collaboration|Initiative|Grit|Composure|Heart|isBot|\\bbot\\b/i.test(popText);

      // Map keys ignored while Switch popup is open
      const posBeforeKey = { ...S.pos };
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
      const mapBlockedWhileOpen = S.pos.x === posBeforeKey.x && S.pos.y === posBeforeKey.y;

      // Esc closes Switch popup
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      const escClosedOk = !SWITCH.isOpen() && !!ov && ov.hidden === true;

      // Re-open, try blocked join on full team (Team Finch, id=2)
      document.querySelector("#switchBtn").click();
      document.querySelector('[data-join-team="2"]').click();
      const fullErr = (document.querySelector("#switchMsg") || {}).textContent || "";
      const blockedFullOk = fullErr.includes("full (5 members)") && g.teamOf(me).id === 0;

      // Send a pending gift to T0a during Open Floor before switching
      t0[0].setAttrsForTest({ collab: 0 });
      const giftRes = g.gift(me, t0[1], 1); // costs 1 heart -> 2 left
      const giftPendingBefore = giftRes.ok && giftRes.gift.status === "pending" && me.hearts.count === 2;

      // Join valid target Team Wren (id=1)
      document.querySelector('[data-join-team="1"]').click();
      const switchedToWren = g.teamOf(me).id === 1 && myTeam() === teams[1];
      const giftDeclinedOnSwitch = giftRes.gift.status === "declined" && me.hearts.count === 3;
      const rowsAfter = [...document.querySelectorAll("#switchTable tr")];
      const popupUpdatedOk = rowsAfter[0].textContent.includes("3 members") && !!rowsAfter[0].querySelector("[data-join-team]") &&
        rowsAfter[1].textContent.includes("Your team") && rowsAfter[1].textContent.includes("4 members") && !rowsAfter[1].querySelector("[data-join-team]");

      // Now Team Kestrel has 3 members: joining Team Kestrel from Team Wren leaves 3? No, Team Wren has 4, so let's test leaving a 3-member team with T1a trying to join Team Kestrel (or check saboteur block on me)
      // Test saboteur block via UI: me sabotages T1a on Team Wren, then tries to join Team Kestrel (id=0)
      g.sabotage(me, t1[0]);
      document.querySelector('[data-join-team="0"]').click();
      const sabErr = (document.querySelector("#switchMsg") || {}).textContent || "";
      const blockedSabOk = /sabotaged this round/i.test(sabErr) && g.teamOf(me).id === 1;

      // Test A-17 live reads right after switch (HUD, Board, Map NPCs, All Skate, Kitchen, Breakout, Badge)
      const hudTeamOk = ((document.querySelector("#hudTeam") || {}).textContent || "").trim() === "Team Wren";
      document.querySelector("#boardBtn").click();
      const boardTxt = (document.querySelector(".board-box:not(.switch-box)") || {}).textContent || "";
      const boardLiveOk = /HumanMe\s*Team Wren/.test(boardTxt);
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));

      const mapNpcs = [...document.querySelectorAll("#wnpcs text")].map(el => el.textContent.trim());
      const mapUpdatedOk = t1.filter(m => m !== me).every(m => mapNpcs.includes(m.name)) && !t0.filter(m => m !== me).some(m => mapNpcs.includes(m.name));

      S.room = "allskate"; S.panel = "room"; render();
      const allSkateTxt = (document.querySelector(".wpanel") || {}).textContent || "";
      const allSkateUpdatedOk = t1.filter(m => m !== me).every(m => allSkateTxt.includes(m.name)) && !allSkateTxt.includes("T0a");

      S.room = "kitchen"; S.panel = "room"; render();
      const kitchenTxt = (document.querySelector(".wpanel .roster") || {}).textContent || "";
      const kitchenUpdatedOk = t1.filter(m => m !== me).every(m => kitchenTxt.includes(m.name)) && !kitchenTxt.includes("T0a");

      S.room = "breakout"; S.panel = "room"; render();
      const breakoutTxt = (document.querySelector(".wpanel") || {}).textContent || "";
      const breakoutUpdatedOk = t1.filter(m => m !== me).every(m => breakoutTxt.includes(m.name)) && !breakoutTxt.includes("T0a");

      // Re-open Switch popup and end Open Floor -> popup closes and #switchBtn hides
      if (!SWITCH.isOpen()) document.querySelector("#switchBtn").click();
      const openBeforeEnd = SWITCH.isOpen();
      simNow = g.timer.deadline;
      const closed1 = g.tick();
      afterClose(closed1); // -> trial (Fallout Shelter)
      const closedOnOfEnd = !SWITCH.isOpen() && document.querySelector("#switchBtn").hidden === true && S.step === 7;

      // Fallout Shelter trial reads new team (Team Wren)
      const shSpotOf = v => {
        const used = new Set(v.blocked.map(c => c[0] + "," + c[1]));
        v.placed.forEach(x => x.cells.forEach(c => used.add(c[0] + "," + c[1])));
        const onFloor = new Set(v.placed.map(x => x.bag));
        for (let i = 0; i < v.tray.length; i++) {
          if (onFloor.has(v.tray[i].id)) continue;
          const cells = EP.FalloutShelterTrial.turnCells(v.tray[i].cells, 0);
          const hc = Math.min(...cells.filter(c => c[0] === 0).map(c => c[1])); // handle: leftmost cell in the top row
          for (let row = 0; row < v.rows; row++) for (let col = 0; col < v.cols; col++) {
            if (cells.every(c => c[0] + row < v.rows && c[1] + col < v.cols && !used.has((c[0] + row) + "," + (c[1] + col)))) return { i, bag: v.tray[i].id, row, col, tapCol: col + hc };
          }
        }
        return null;
      };
      const shPlaceByClick = v => {
        const s = shSpotOf(v);
        if (!s) return null;
        document.querySelector('[data-sh-bag="' + s.i + '"]').click();
        document.querySelector('[data-sh-cell="' + s.row + "," + s.tapCol + '"]').click();
        return s;
      };
      const placedOnScreen = !!shPlaceByClick(g.shelterView(me)) && g.shelterView(me).placed.length === 1;
      simNow = g.timer.deadline;
      afterClose(g.tick()); // closeShelter -> trial done
      const mineRow = (g.shelterView(me).ranking || []).find(r => r.isMine);
      const shelterUsesNewTeam = placedOnScreen && !!mineRow && mineRow.teamName === "Team Wren";
      const shelterResultOk = (document.querySelector("#stage").textContent || "").includes("Team Wren");

      // All-hands (V[8]) Glitch Report reads new team and teammates
      g.endTrial();
      S.step = 8; S.maxStep = 8; render();
      const grTxt = (document.querySelector("#stage") || {}).textContent || "";
      const accOpts = [...document.querySelectorAll("#accSel option")].map(o => o.textContent.trim());
      const glitchReportUpdatedOk = grTxt.includes("trial: Team Wren") &&
        t1.filter(m => m !== me).every(m => accOpts.includes(m.name)) &&
        !accOpts.includes("T0a") &&
        document.querySelector("#switchBtn").hidden === true;

      // Glitch Report -> Gift Window -> Stats Update copy fix
      g.skipAccusation(me);
      simNow = g.timer.deadline; afterClose(g.tick()); // -> giftWindow
      simNow = g.timer.deadline; afterClose(g.tick()); // -> statsUpdate (S.step === 9)
      const suTxt = (document.querySelector("#stage") || {}).textContent || "";
      const statsCopyOk = suTxt.includes("Points you have not placed go in automatically when the timer ends.") &&
        !suTxt.includes("the same way bots place theirs") &&
        document.querySelector("#switchBtn").hidden === true;

      // Badge reads live team after switch
      S.step = 1; S.menu = "badge"; render();
      const badgeUpdatedOk = ((document.querySelector(".badgecard") || {}).textContent || "").includes("Team Wren");

      // Also verify leaving a 3-member team via Switch popup shows min-size error
      const minG = new EP.Game({ teams: [new EP.Team({ id: 0, name: "Team Kestrel", members: [mkPlayer(0, "MinMe", "coop"), mkPlayer(1, "M1", "coop"), mkPlayer(2, "M2", "coop")] }), new EP.Team({ id: 1, name: "Team Wren", members: [mkPlayer(3, "W1", "coop"), mkPlayer(4, "W2", "coop"), mkPlayer(5, "W3", "coop")] })], rng: EP.Rng.seeded(99), clock: () => 500000 });
      minG.start(); minG.startNextRound(); minG.advance();
      G = minG; ME = minG.players[0]; S.step = 6; S.maxStep = 6; render();
      document.querySelector("#switchBtn").click();
      document.querySelector('[data-join-team="1"]').click();
      const minErr = (document.querySelector("#switchMsg") || {}).textContent || "";
      const blockedMinOk = /below 3 members/i.test(minErr) && minG.teamOf(ME).id === 0;
      SWITCH.close();

      return {
        hiddenLobby, hiddenBriefing, visibleOpenFloor,
        openOk, listsAllTeams, noLeaksInPopup, mapBlockedWhileOpen, escClosedOk,
        blockedFullOk, giftPendingBefore, switchedToWren, giftDeclinedOnSwitch, popupUpdatedOk, blockedSabOk, blockedMinOk,
        hudTeamOk, boardLiveOk, mapUpdatedOk, allSkateUpdatedOk, kitchenUpdatedOk, breakoutUpdatedOk,
        openBeforeEnd, closedOnOfEnd, shelterUsesNewTeam, shelterResultOk, glitchReportUpdatedOk, statsCopyOk, badgeUpdatedOk,
      };
    })()`);
  } finally {
    w.eval('SWITCH.close(); endSession(); S = fresh(); render();');
  }
  check("Step 2b: Switch button shows only during Open Floor", !!res && res.hiddenLobby && res.hiddenBriefing && res.visibleOpenFloor, JSON.stringify(res));
  check("Step 2b: Switch popup lists teams/sizes/Your team, hides private data, blocks map keys, closes on Esc", !!res && res.openOk && res.listsAllTeams && res.noLeaksInPopup && res.mapBlockedWhileOpen && res.escClosedOk, JSON.stringify(res));
  check("Step 2b: Blocked switches show Game reason and valid switch auto-declines pending gift", !!res && res.blockedFullOk && res.giftPendingBefore && res.switchedToWren && res.giftDeclinedOnSwitch && res.popupUpdatedOk && res.blockedSabOk && res.blockedMinOk, JSON.stringify(res));
  check("Step 2b: Switch popup closes when Open Floor ends", !!res && res.openBeforeEnd && res.closedOnOfEnd, JSON.stringify(res));
  check("Step 2b: A-17 live reads update HUD, Board, Badge, Map, All Skate, Kitchen, Breakout, Fallout Shelter, and Glitch Report", !!res && res.hudTeamOk && res.boardLiveOk && res.badgeUpdatedOk && res.mapUpdatedOk && res.allSkateUpdatedOk && res.kitchenUpdatedOk && res.breakoutUpdatedOk && res.shelterUsesNewTeam && res.shelterResultOk && res.glitchReportUpdatedOk, JSON.stringify(res));
  check("Step 2b: Stats Update shows updated auto-place copy", !!res && res.statsCopyOk, JSON.stringify(res));
}

/* 2-team Fallout Shelter: each player packs their own floor, mid-trial save/load, 120 s scoring, and 2-team Ready Check. */
async function shelterTwoTeamCases() {
  const res = w.eval(`(() => {
    const { Game, Team, Player, Bots, Rng } = EP;
    let simNow = 3000000;
    try {
      const pA = new Player({ id: 0, name: "Alice", type: "coop", spend: Bots.typicalSpend("coop"), isBot: false });
      const pB = new Player({ id: 1, name: "Bob", type: "indep", spend: Bots.typicalSpend("indep"), isBot: false });
      const mkBots = (base, tag) => [0, 1, 2].map(i => Bots.makePlayer(base + i, tag + i, "coop"));
      const tA = new Team({ id: 0, name: "Kestrel", members: [pA, ...mkBots(10, "KA")] });
      const tB = new Team({ id: 1, name: "Wren", members: [pB, ...mkBots(20, "WB")] });
      const tC = new Team({ id: 2, name: "Finch", members: [...mkBots(30, "FC"), Bots.makePlayer(33, "FC3", "contra")] });
      const tD = new Team({ id: 3, name: "Heron", members: [...mkBots(40, "HD"), Bots.makePlayer(43, "HD3", "indep")] });
      const shSpotOf = v => {
        const used = new Set(v.blocked.map(c => c[0] + "," + c[1]));
        v.placed.forEach(x => x.cells.forEach(c => used.add(c[0] + "," + c[1])));
        const onFloor = new Set(v.placed.map(x => x.bag));
        for (let i = 0; i < v.tray.length; i++) {
          if (onFloor.has(v.tray[i].id)) continue;
          const cells = EP.FalloutShelterTrial.turnCells(v.tray[i].cells, 0);
          const hc = Math.min(...cells.filter(c => c[0] === 0).map(c => c[1])); // handle: leftmost cell in the top row
          for (let row = 0; row < v.rows; row++) for (let col = 0; col < v.cols; col++) {
            if (cells.every(c => c[0] + row < v.rows && c[1] + col < v.cols && !used.has((c[0] + row) + "," + (c[1] + col)))) return { i, bag: v.tray[i].id, row, col, tapCol: col + hc };
          }
        }
        return null;
      };
      const shPlaceByClick = v => {
        const s = shSpotOf(v);
        if (!s) return null;
        document.querySelector('[data-sh-bag="' + s.i + '"]').click();
        document.querySelector('[data-sh-cell="' + s.row + "," + s.tapCol + '"]').click();
        return s;
      };

      endSession();
      S = fresh();
      S.name = pA.name; S.type = pA.type.key; S.arrived = true; S.doorsDone = true; S.arr = "done"; S.maxStep = 7;
      G = new Game({ teams: [tA, tB, tC, tD], rng: Rng.seeded(4242), clock: () => simNow, hooks: Bots.hooks });
      G.start();
      G.markReady(pA); G.markReady(pB);           // intermission -> briefing
      G.markReady(pA); G.markReady(pB);           // briefing -> openFloor
      simNow = G.timer.deadline;
      G.tick(simNow);                             // openFloor -> trial (shelter)
      G.activity(pA, simNow); G.activity(pB, simNow);

      // View as Alice (Team A): place a bag on her own floor; the trial stays open until its 120 s timer
      ME = pA; S.name = pA.name; S.type = pA.type.key; S.step = 7;
      render();
      const aSpot = shPlaceByClick(G.shelterView(pA));
      const aPlacedOk = !!aSpot && G.shelterView(pA).placed.length === 1 &&
        G.step === "trial" && !G.didRun("runTrial") && G.timerView() && G.timerView().name === "shelter";

      // View as Bob (Team B): his own floor is empty and he can act
      ME = pB; S.name = pB.name; S.type = pB.type.key;
      render();
      const bOwnFloorOk = G.shelterView(pB).placed.length === 0 && G.shelterView(pB).canAct === true &&
        !!document.querySelector("#shGrid") && [...document.querySelectorAll("[data-sh-bag]")].every(b => !b.disabled);

      // Save & load mid-trial: Alice's bag stays, Bob can still place
      const aBefore = JSON.stringify(G.shelterView(pA).placed);
      const snap = G.toJSON();
      G = Game.fromJSON(snap, { clock: () => simNow, hooks: Bots.hooks, tick: false });
      const pA2 = G.playerById(0);
      const pB2 = G.playerById(1);
      ME = pB2;
      const bSpot = shSpotOf(G.shelterView(pB2));
      const bPlace = bSpot ? G.shelterPlace(pB2, bSpot.bag, 0, bSpot.row, bSpot.col) : { ok: false };
      const afterReloadOk = JSON.stringify(G.shelterView(pA2).placed) === aBefore &&
        bPlace.ok === true && G.shelterView(pB2).placed.length === 1 && G.timerView().name === "shelter";

      // Advance to the 120 s deadline: both floors score
      simNow = G.timer.deadline;
      afterClose(G.tick(simNow));
      G.activity(pA2, simNow); G.activity(pB2, simNow);
      const vA = G.shelterView(pA2), vB = G.shelterView(pB2);
      const bothScoredOk = G.didRun("runTrial") && vA.done && vB.done &&
        typeof vA.score === "number" && typeof vB.score === "number" && !!vA.decoy && !!vB.decoy;

      // Ready Check appears for Alice and does not advance alone
      ME = pA2; S.name = pA2.name; S.type = pA2.type.key;
      render();
      const aAllHandsEnabled = !document.querySelector("#navNext").disabled &&
        document.querySelector("#navNext").textContent.includes("All-hands");
      document.querySelector("#navNext").click();
      const aPopBefore = !document.querySelector("#readyPop").hidden &&
        document.querySelector("#readyCt").textContent.includes("14/16");
      document.querySelector("#readyGo").click();
      const aWaiting = G.step === "trial" && !G.didRun("payTrialCosts") &&
        document.querySelector("#readyCt").textContent.includes("15/16") &&
        document.querySelector("#readyGo").disabled === true;
      closeReadyPop();

      // Ready Check appears for Bob and advances after Bob clicks Ready
      ME = pB2; S.name = pB2.name; S.type = pB2.type.key;
      render();
      const bAllHandsEnabled = !document.querySelector("#navNext").disabled &&
        document.querySelector("#navNext").textContent.includes("All-hands");
      document.querySelector("#navNext").click();
      const bPopBefore = !document.querySelector("#readyPop").hidden &&
        document.querySelector("#readyCt").textContent.includes("15/16");
      document.querySelector("#readyGo").click();
      const advancedAfterAllReady = G.step === "glitchReport" && G.didRun("payTrialCosts") &&
        S.step === 8 && document.querySelector("#readyPop").hidden === true;

      return {
        aPlacedOk, bOwnFloorOk, afterReloadOk, bothScoredOk,
        aAllHandsEnabled, aPopBefore, aWaiting,
        bAllHandsEnabled, bPopBefore, advancedAfterAllReady,
      };
    } finally {
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      render();
    }
  })()`);

  check(
    "2-team Fallout Shelter: own floors, mid-trial save/load, 120s scoring, and Ready Check for both teams",
    !!res && res.aPlacedOk && res.bOwnFloorOk && res.afterReloadOk && res.bothScoredOk &&
      res.aAllHandsEnabled && res.aPopBefore && res.aWaiting &&
      res.bAllHandsEnabled && res.bPopBefore && res.advancedAfterAllReady,
    JSON.stringify(res)
  );
}

/* Arrival tutorial and Level 1 Briefing attendance and Ready lines. */
async function attendanceAndReadyCopyCases() {
  const res = w.eval(`(() => {
    const tutLine1 = "One rule before you start. Stay active. Go quiet for a minute and I check on you. Miss my check-in and you glitch.";
    const tutLine2 = "When I ask if you're Ready, answer. The floor waits for everyone.";
    const briefLine1 = "Stay active. After 60 seconds with no input, a check-in pops up. Answer it within 15 seconds or you glitch.";
    const briefLine2 = "When asked, press Ready. The game waits for everyone.";
    try {
      endSession();
      S = fresh();
      S.email = "tester@icstars.org";
      S.code = "CYCLE60";
      S.name = "CopyCheck";
      S.type = "coop";
      S.spend = EP.Bots.typicalSpend("coop");
      newSession();

      S.step = 4;
      S.maxStep = 4;
      S.arrived = false;
      S.doorsDone = true;
      S.arr = "admin";
      S.arrLine = 0;
      render();

      const seenAdmin = [];
      for (let i = 0; i < 20 && S.arr === "admin"; i++) {
        seenAdmin.push((document.querySelector(".vn .vnl") || {}).textContent || "");
        document.querySelector("#navNext").click();
      }
      const adminOk = seenAdmin.length === ADMIN_LINES.length &&
        seenAdmin[seenAdmin.length - 3] === "You chose your work style. Your orientation lead will brief you now." &&
        seenAdmin[seenAdmin.length - 2] === tutLine1 &&
        seenAdmin[seenAdmin.length - 1] === tutLine2 &&
        S.arr === "role";

      S.arrived = true;
      S.arr = "done";
      render();
      document.querySelector("#navNext").click();
      const rbtn = document.querySelector("#readyGo");
      if (rbtn && !rbtn.disabled) rbtn.click();

      const memoText = (document.querySelector("#stage .memo") || {}).textContent || "";
      const prevEnd = "Your team's average decides the ranking.";
      const iPrev = memoText.indexOf(prevEnd);
      const iB1 = memoText.indexOf(briefLine1);
      const iB2 = memoText.indexOf(briefLine2);
      const briefOk = S.step === 5 && G.level === 1 && G.step === "briefing" &&
        iPrev >= 0 && iB1 > iPrev && iB2 > iB1 &&
        memoText.trim().endsWith(briefLine2);

      return { adminOk, briefOk, adminCount: seenAdmin.length, memoText };
    } finally {
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      render();
    }
  })()`);

  check(
    "Arrival tutorial shows both attendance and Ready lines as ADMIN_0's last two lines",
    !!res && res.adminOk,
    res ? `adminCount=${res.adminCount}` : "no result"
  );
  check(
    "Level 1 Briefing shows both attendance and Ready lines at the end of the memo",
    !!res && res.briefOk,
    res ? res.memoText : "no result"
  );
}

/* Open Floor floating gift banner anywhere on Floor 60, single prompt in Kitchen, and Kitchen sent status from Game. */
async function openFloorGiftBannerCases() {
  const res = w.eval(`(() => {
    try {
      endSession();
      S = fresh();
      S.email = "tester@icstars.org";
      S.code = "CYCLE60";
      S.name = "GiftMap";
      S.type = "coop";
      S.spend = EP.Bots.typicalSpend("coop");
      newSession();
      G.start();
      G.startNextRound();
      G.advance(); // openFloor
      S.step = 6;
      S.maxStep = 6;
      S.arrived = true;
      S.doorsDone = true;
      S.arr = "done";

      const mates = myTeam().mates(ME).filter(m => m.isBot && !m.isStuck());
      const bot1 = mates[0];
      const bot2 = mates[1] || mates[0];

      // Case 1: Kitchen panel closed, pending gift shows in #world floating banner; clicking Accept clears it.
      S.panel = false;
      S.room = "allskate";
      const r1 = G.gift(bot1, ME, 1);
      render();
      const worldEl1 = document.querySelector("#world");
      const worldTxt1 = worldEl1 ? worldEl1.textContent : "";
      const banner1 = document.querySelector("#world #wgift");
      const count1 = worldTxt1.split("Accept or Decline").length - 1;
      const shownClosedOk = r1.ok && r1.gift.status === "pending" && !!worldEl1 && !!banner1 &&
        !document.querySelector(".wpanel") &&
        worldTxt1.includes("Gift from " + bot1.name) && count1 === 1;

      const acceptBtn = document.querySelector('#world [data-ans][data-yes="1"]');
      if (acceptBtn) acceptBtn.click();
      const worldTxtAfter = (document.querySelector("#world") || {}).textContent || "";
      const acceptedClearedOk = r1.gift.status === "accepted" &&
        !document.querySelector("#wgift") &&
        !worldTxtAfter.includes("Accept or Decline");

      // Case 2: Kitchen panel open, pending gift prompt shows exactly once (GIFT_RULE in roster also mentions "Accept or Decline").
      S.room = "kitchen";
      S.panel = "room";
      const r2 = G.gift(bot2, ME, 1);
      render();
      const worldTxt2 = (document.querySelector("#world") || {}).textContent || "";
      const count2 = worldTxt2.split("Gift from " + bot2.name).length - 1;
      const kitchenOnceOk = r2.ok && r2.gift.status === "pending" &&
        !document.querySelector("#wgift") &&
        !!document.querySelector(".wpanel") &&
        count2 === 1 &&
        document.querySelectorAll('#world [data-ans][data-yes="1"]').length === 1;

      // Case 3: Kitchen sender status reads G.giftOptions(ME).sent via giftMsg() even when S.of.msg is blank.
      S.of.msg = "";
      const r3 = G.gift(ME, bot2, 1);
      render();
      const sent = G.giftOptions(ME).sent;
      const expectedSent = sent.length ? giftMsg(sent[0]) : "";
      const panelTxt3 = (document.querySelector(".wpanel") || {}).textContent || "";
      const sentStatusOk = r3.ok && S.of.msg === "" && !!expectedSent && panelTxt3.includes(expectedSent);

      return { shownClosedOk, acceptedClearedOk, kitchenOnceOk, sentStatusOk, count1, count2, expectedSent };
    } finally {
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      render();
    }
  })()`);

  check(
    "Open Floor gift banner shows in #world when Kitchen panel is closed and clears on Accept",
    !!res && res.shownClosedOk && res.acceptedClearedOk,
    JSON.stringify(res)
  );
  check(
    "Open Floor gift prompt shows exactly once when Kitchen panel is open",
    !!res && res.kitchenOnceOk,
    JSON.stringify(res)
  );
  check(
    "Kitchen panel renders sent gift status from G.giftOptions(ME).sent even when S.of.msg is blank",
    !!res && res.sentStatusOk,
    JSON.stringify(res)
  );
}

/* Online audit fixes: Level 0 Intermission attendance popup (fix 2), Open Floor team switch sig (fix 3),
   #restart hidden online on L1-6 and shown on L7 & solo (fix 4), S.type sync (fix 5), and act/activity throttle (fix 1). */
async function onlineFixesNetCases() {
  // 1. Fix 2: Attendance popup shows in Level 0 Intermission (G.round === null) and stays hidden while paused.
  const attL0 = w.eval(`(() => {
    try {
      let simNow = 20000000;
      const p0 = new EP.Player({ id: 0, name: "AttL0", type: "coop", spend: EP.Bots.typicalSpend("coop") });
      const human2 = new EP.Player({ id: 1, name: "AttL0B", type: "coop", spend: EP.Bots.typicalSpend("coop") });
      const teams = EP.Team.deal([p0, human2], EP.Rng.seeded(206));
      const g = new EP.Game({ teams, rng: EP.Rng.seeded(206), clock: () => simNow, hooks: EP.Bots.hooks });
      G = g;
      ME = p0;
      S = {
        ...fresh(),
        email: "att0@icstars.org",
        code: "CYCLE60",
        name: ME.name,
        type: ME.type.key,
        spend: EP.Bots.typicalSpend(ME.type.key),
        arrived: true,
        doorsDone: true,
        arr: "done",
        step: 4,
        maxStep: 4,
      };
      render();

      const beforeStartPaused = G.round === null && G.attendancePausedFor(ME) === true;
      simNow += 65000;
      ATT.sync(G.pollAttendance());
      const beforeStartQuiet = !ATT.isOpen();
      ATT.sync([{ player: ME, state: "popup", msLeft: 15000 }]);
      const pausedGuardOk = !ATT.isOpen();

      G.start();
      const startedL0Ok = G.round === null && G.step === "intermission" && !G.attendancePausedFor(ME);
      simNow += 60000;
      ATT.sync(G.pollAttendance());
      const popOpensL0Ok = G.round === null && ATT.isOpen() && ATT.kind() === "popup" &&
        (document.querySelector("#attSec") || {}).textContent === "15";

      simNow += 1000;
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "a", code: "KeyA", bubbles: true, cancelable: true }));
      window.dispatchEvent(new KeyboardEvent("keyup", { key: "a", code: "KeyA", bubbles: true, cancelable: true }));
      const keyClearsL0Ok = !ATT.isOpen() && ME.lastActivity === simNow;

      G.activity(human2);
      simNow += 60000;
      ATT.sync(G.pollAttendance());
      const reopenedOk = ATT.isOpen() && ATT.kind() === "popup";
      G.markReady(ME);
      const readyPausedOk = G.round === null && G.attendancePausedFor(ME) === true;
      ATT.sync(G.pollAttendance());
      const readyClosesPopOk = !ATT.isOpen();

      return {
        beforeStartPaused,
        beforeStartQuiet,
        pausedGuardOk,
        startedL0Ok,
        popOpensL0Ok,
        keyClearsL0Ok,
        reopenedOk,
        readyPausedOk,
        readyClosesPopOk,
      };
    } finally {
      ATT.close();
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      render();
    }
  })()`);
  check(
    "Level 0 Intermission shows attendance popup with G.round === null and hides when paused or ready",
    !!attL0 && attL0.beforeStartPaused && attL0.beforeStartQuiet && attL0.pausedGuardOk &&
      attL0.startedL0Ok && attL0.popOpensL0Ok && attL0.keyClearsL0Ok &&
      attL0.reopenedOk && attL0.readyPausedOk && attL0.readyClosesPopOk,
    JSON.stringify(attL0)
  );

  // 2. Fix 3: onlineStateSig() in Open Floor (step 6) changes on team switch, join/leave, and member status change.
  const sigRes = w.eval(`(() => {
    try {
      const sess = EP.Bots.soloGame({
        me: { name: "SigMe", type: "coop", spend: EP.Bots.typicalSpend("coop") },
        rng: EP.Rng.seeded(207),
        hooks: EP.Bots.hooks,
      });
      G = sess.game;
      ME = sess.me;
      G.start();
      G.startNextRound();
      G.advance(); // openFloor
      S = {
        ...fresh(),
        email: "sig@icstars.org",
        code: "CYCLE60",
        name: ME.name,
        type: ME.type.key,
        spend: EP.Bots.typicalSpend(ME.type.key),
        arrived: true,
        doorsDone: true,
        arr: "done",
        step: 6,
        maxStep: 6,
      };
      resetRoundUI();

      const oldTeam = myTeam();
      const otherTeam = G.teams.find(t => t !== oldTeam && t.size() < EP.Team.MAX);
      const thirdTeam = G.teams.find(t => t !== oldTeam && t !== otherTeam);
      const sig0 = onlineStateSig();

      const sw1 = G.switchTeam(ME, otherTeam);
      const sig1 = onlineStateSig();

      const mateOut = otherTeam.mates(ME)[0];
      const sw2 = G.switchTeam(mateOut, oldTeam);
      const sig2 = onlineStateSig();

      const joiner = thirdTeam.members[0];
      const sw3 = G.switchTeam(joiner, otherTeam);
      const sig3 = onlineStateSig();

      joiner.idle = true;
      const sig4 = onlineStateSig();

      return {
        ok: sw1.ok && sw2.ok && sw3.ok &&
          sig0 !== sig1 && sig1 !== sig2 && sig2 !== sig3 && sig3 !== sig4,
        sig0, sig1, sig2, sig3, sig4,
      };
    } finally {
      endSession();
      S = fresh();
      render();
    }
  })()`);
  check(
    "onlineStateSig() updates in Open Floor when switching teams, teammates join/leave, or status changes",
    !!sigRes && sigRes.ok,
    JSON.stringify(sigRes)
  );

  // 3. Fix 4 (solo): #restart remains visible on Level 1-6 end screens and final results in solo mode.
  const soloEndRes = w.eval(`(() => {
    try {
      const sess = EP.Bots.soloGame({
        me: { name: "SoloEnd", type: "coop", spend: EP.Bots.typicalSpend("coop") },
        rng: EP.Rng.seeded(208),
        hooks: EP.Bots.hooks,
      });
      G = sess.game;
      ME = sess.me;
      S = {
        ...fresh(),
        email: "solo@icstars.org",
        code: "CYCLE60",
        name: ME.name,
        type: ME.type.key,
        spend: EP.Bots.typicalSpend(ME.type.key),
        arrived: true,
        doorsDone: true,
        arr: "done",
        step: 9,
        maxStep: 9,
      };
      G.start();
      G.startNextRound();
      G.advance();
      G.advance();
      G.runTrial();
      G.endTrial();
      G.endGlitchReport();
      G.advance();
      G.advance();
      G.lockIn();
      G.advance();
      G.computeEarnings();
      G.placeAllRemaining();
      G.finishRound();
      render();

      const domHasRestart = !!document.querySelector("#restart");
      const allMidHaveRestart = [1, 2, 3, 4, 5, 6].every(lv => END_SCREENS[lv]().includes('id="restart"'));

      G.jumpToLevel(7);
      G.advance();
      G.placeAllRemaining();
      G.closeGauntlet();
      G.results();
      const finalHasRestart = END_SCREENS[7]().includes('id="restart"');

      return { domHasRestart, allMidHaveRestart, finalHasRestart };
    } finally {
      endSession();
      S = fresh();
      render();
    }
  })()`);
  check(
    "Solo mode keeps #restart (Back to sign-in) on Level 1-6 end screens and final results",
    !!soloEndRes && soloEndRes.domHasRestart && soloEndRes.allMidHaveRestart && soloEndRes.finalHasRestart,
    JSON.stringify(soloEndRes)
  );

  // 4. Online window checks: Fix 1 (act doesn't block sendActivity), Fix 4 (#restart hidden L1-6, shown L7), Fix 5 (S.type sync).
  const rawHtml = fs.readFileSync(path.join(repo, "index.html"), "utf8");
  const onlineHtml = rawHtml.replace(
    /window\.BASE44_SDK_READY\s*=\s*import\([\s\S]*?\}\);/,
    "/* test stubbed */"
  );
  const onlineErrors = [];
  const ovc = new VirtualConsole();
  ovc.on("jsdomError", e => {
    const msg = String(e.message || e).split("\n")[0];
    if (!isFontError(msg)) onlineErrors.push(msg);
  });
  ovc.on("error", e => onlineErrors.push("console.error " + e));

  const sent = [];
  let onMsg = null;
  const onlineDom = new JSDOM(onlineHtml, {
    url: "file:///" + repo.replace(/\\/g, "/") + "/index.html?room=FIXTEST",
    runScripts: "dangerously",
    resources: "usable",
    pretendToBeVisual: true,
    virtualConsole: ovc,
    beforeParse(ow) {
      ow.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => ({}) });
      ow.confirm = () => true;
      ow.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      ow.HTMLElement.prototype.scrollTo = () => {};
      if (!ow.HTMLFormElement.prototype.requestSubmit) {
        ow.HTMLFormElement.prototype.requestSubmit = function () { this.dispatchEvent(new ow.Event("submit", { cancelable: true })); };
      }
      ow.BASE44_SDK = {
        createClient: () => ({
          auth: { isAuthenticated: async () => true },
          actors: {
            game: () => ({
              connect: () => ({
                subscribe: fn => { onMsg = fn; return { unsubscribe: () => {} }; },
                send: msg => { sent.push(msg); },
                close: () => {},
              }),
            }),
          },
        }),
      };
    },
  });

  try {
    const ow = onlineDom.window, od = ow.document;
    await new Promise(r => ow.addEventListener("load", r));
    for (let i = 0; i < 20 && ow.NetClient.authStatus() !== "ready"; i++) await sleep(10);

    ow.NetClient.connect("AutoPl");
    ow.eval('S.step = 3; S.type = "coop";');

    const srv1 = w.eval(`(() => {
      const sess = EP.Bots.soloGame({
        me: { name: "AutoPl", type: "contra", spend: EP.Bots.typicalSpend("contra") },
        rng: EP.Rng.seeded(209),
        hooks: EP.Bots.hooks,
      });
      window._srvFixGame = sess.game;
      sess.game.start();
      return sess.game.toJSON();
    })()`);

    onMsg({ t: "welcome", playerId: 0, serverNow: Date.now(), seq: 1, state: srv1 });
    await sleep(10);
    const fix5Ok = ow.eval('S.type === "contra" && ME.type.key === "contra"');
    check("Online state handler updates S.type to match server's me.type (fix 5)", fix5Ok, ow.eval("S.type"));

    sent.length = 0;
    ow.eval("G.markReady(ME);");
    ow.dispatchEvent(new ow.KeyboardEvent("keydown", { key: "a", bubbles: true }));
    ow.dispatchEvent(new ow.KeyboardEvent("keydown", { key: "b", bubbles: true }));
    const actMsgs = sent.filter(m => m.t === "act" && m.m === "markReady");
    const activityMsgs = sent.filter(m => m.t === "act" && m.m === "activity");
    check(
      "Game action proxy does not block sendActivity() while keeping 5s throttle (fix 1)",
      actMsgs.length === 1 && activityMsgs.length === 1 && activityMsgs[0].a[0] === 0,
      `act=${actMsgs.length}, activity=${activityMsgs.length}`
    );

    const srv2 = w.eval(`(() => {
      const g = window._srvFixGame;
      g.startNextRound();
      g.advance();
      g.advance();
      g.runTrial();
      g.endTrial();
      g.endGlitchReport();
      g.advance();
      g.advance();
      g.lockIn();
      g.advance();
      g.computeEarnings();
      g.placeAllRemaining();
      g.finishRound();
      return g.toJSON();
    })()`);
    onMsg({ t: "state", serverNow: Date.now(), seq: 2, state: srv2 });
    await sleep(10);
    const onlineMidHidden = !od.querySelector("#restart") &&
      [1, 2, 3, 4, 5, 6].every(lv => !ow.eval("END_SCREENS[" + lv + "]()").includes('id="restart"'));
    check(
      "Online Level 1-6 end screens hide #restart (Back to sign-in) (fix 4)",
      onlineMidHidden && !!od.querySelector("#nextLevel"),
      `restartInDom=${!!od.querySelector("#restart")}`
    );

    const srv3 = w.eval(`(() => {
      const g = window._srvFixGame;
      g.jumpToLevel(7);
      g.advance();
      g.placeAllRemaining();
      g.closeGauntlet();
      g.results();
      delete window._srvFixGame;
      return g.toJSON();
    })()`);
    onMsg({ t: "state", serverNow: Date.now(), seq: 3, state: srv3 });
    await sleep(10);
    if (od.querySelector("#xcsSkip")) od.querySelector("#xcsSkip").click();
    const onlineFinalShown = ow.eval('G.over === true && END_SCREENS[7]().includes(\'id="restart"\')') &&
      !!od.querySelector("#restart");
    check("Online final results screen still shows #restart (fix 4)", onlineFinalShown);
    check("Online mode test window had no console errors", onlineErrors.length === 0, onlineErrors.join(" | ") || "none");
  } finally {
    onlineDom.window.eval("if (typeof elevTimers !== 'undefined') { elevTimers.forEach(clearTimeout); elevTimers = []; }");
    onlineDom.window.close();
  }
}

/* Display fixes: attendance idle-only wording (fix 1), online sabotage drain from rules (fix 2),
   Gift Window expiry notice on Stats Update (fix 3), and Open Floor gift banner on non-Kitchen panels (fix 4). */
async function displayFixesCases() {
  // 1. Attendance popup and miss wording on Briefing / Intermission vs Open Floor
  const attCopy = w.eval(`(() => {
    try {
      let simNow = 30000000;
      const p0 = new EP.Player({ id: 0, name: "AttCopy", type: "coop", spend: EP.Bots.typicalSpend("coop") });
      const p1 = new EP.Player({ id: 1, name: "AttCopyB", type: "coop", spend: EP.Bots.typicalSpend("coop") });
      const teams = EP.Team.deal([p0, p1], EP.Rng.seeded(311));
      const g = new EP.Game({ teams, rng: EP.Rng.seeded(311), clock: () => simNow, hooks: EP.Bots.hooks });
      G = g;
      ME = p0;
      S = {
        ...fresh(),
        email: "attcopy@icstars.org",
        code: "CYCLE60",
        name: ME.name,
        type: ME.type.key,
        spend: EP.Bots.typicalSpend(ME.type.key),
        arrived: true,
        doorsDone: true,
        arr: "done",
        step: 4,
        maxStep: 4,
      };
      G.start();
      render();

      const readAtt = () => {
        const title = (document.querySelector("#attT") || {}).textContent || "";
        const box = document.querySelector("#attT") ? document.querySelector("#attT").parentElement.textContent : "";
        const sec = (document.querySelector("#attSec") || {}).textContent || "";
        return { title, box, sec };
      };

      // Intermission (L0) popup and 1st miss (counted: false); keep p1 active so step stays intermission
      simNow += 35000;
      G.activity(p1);
      simNow += 25000;
      ATT.sync(G.pollAttendance());
      const interPop = readAtt();
      simNow += 15000;
      ATT.sync(G.pollAttendance());
      const interMiss = readAtt();

      // Clear idle, move to Briefing -> popup and 1st miss (counted: false)
      G.activity(ME);
      G.activity(p1);
      G.markReady(ME);
      G.markReady(p1);
      S.step = 5;
      S.maxStep = 5;
      render();
      simNow += 35000;
      G.activity(p1);
      simNow += 25000;
      ATT.sync(G.pollAttendance());
      const briefPop = readAtt();
      simNow += 15000;
      ATT.sync(G.pollAttendance());
      const briefMiss = readAtt();

      // Post-round Intermission online edge case: locked: true from prior round must still show idle-only copy
      ATT.sync([{ player: ME, state: "missed", counted: false, pending: false, locked: true, stuck: false }]);
      const briefLockedEdge = readAtt();

      // Open Floor: glitch popup, 1st miss (pending), real 2nd miss (counted: false, pending: false, locked: false)
      G.activity(ME);
      G.activity(p1);
      G.markReady(ME);
      G.markReady(p1);
      S.step = 6;
      S.maxStep = 6;
      render();
      simNow += 35000;
      G.activity(p1);
      simNow += 25000;
      ATT.sync(G.pollAttendance());
      const floorPop = readAtt();
      simNow += 15000;
      ATT.sync(G.pollAttendance());
      const floorMiss1 = readAtt();
      G.activity(ME);
      simNow += 35000;
      G.activity(p1);
      simNow += 25000;
      ATT.sync(G.pollAttendance());
      simNow += 15000;
      ATT.sync(G.pollAttendance());
      const floorMiss2 = readAtt();

      // Solo / last-human miss on Briefing auto-advances to openFloor inside pollAttendance: still shows idle-only copy
      const soloP = new EP.Player({ id: 0, name: "SoloAtt", type: "coop", spend: EP.Bots.typicalSpend("coop") });
      const soloG = new EP.Game({ teams: EP.Team.deal([soloP], EP.Rng.seeded(312)), rng: EP.Rng.seeded(312), clock: () => simNow, hooks: EP.Bots.hooks });
      G = soloG; ME = soloP;
      G.start();
      G.markReady(ME); // -> Briefing
      S.step = 5; S.maxStep = 5; render();
      simNow += 60000;
      ATT.sync(G.pollAttendance()); // opens idle popup in Briefing
      simNow += 15000;
      ATT.sync(G.pollAttendance()); // misses -> auto-advances to openFloor
      const soloBriefMiss = readAtt();

      return { interPop, interMiss, briefPop, briefMiss, briefLockedEdge, floorPop, floorMiss1, floorMiss2, soloBriefMiss };
    } finally {
      ATT.close();
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      render();
    }
  })()`);

  const checkIdlePop = p => p && p.title === "Still there?" &&
    p.box.includes("Press any key or click, or you'll be marked idle.") &&
    p.sec === "15" &&
    !/glitch|absent/i.test(p.box);
  const checkIdleMiss = m => m &&
    m.box.includes("You missed the check-in. You're marked idle until you act. No glitch.") &&
    !/already missed one|absent/i.test(m.box);

  check(
    "Briefing and Intermission attendance popup and miss use idle-only wording (no glitch/absent)",
    !!attCopy && checkIdlePop(attCopy.interPop) && checkIdleMiss(attCopy.interMiss) &&
      checkIdlePop(attCopy.briefPop) && checkIdleMiss(attCopy.briefMiss) &&
      checkIdleMiss(attCopy.briefLockedEdge) && checkIdleMiss(attCopy.soloBriefMiss),
    JSON.stringify(attCopy)
  );
  check(
    "Open Floor keeps glitch popup, pending miss, and real 2nd miss wording",
    !!attCopy &&
      attCopy.floorPop.box.includes("or you take a glitch") &&
      attCopy.floorMiss1.box.includes("You are Glitching") &&
      attCopy.floorMiss2.box.includes("You already missed one this round, so nothing more happens."),
    JSON.stringify(attCopy ? { floorPop: attCopy.floorPop, floorMiss1: attCopy.floorMiss1, floorMiss2: attCopy.floorMiss2 } : null)
  );

  // 2. Fix 2 (local + online): Breakout Room sabotage drain reads saved rules record (1 when Composure blocks, else 2)
  const sabLocal = w.eval(`(() => {
    try {
      const actor = new EP.Player({ id: 0, name: "SabAct", type: "contra", spend: EP.Bots.typicalSpend("contra") });
      const shieldTarget = new EP.Player({ id: 1, name: "Shielded", type: "coop", spend: { focus: 0, initiative: 0, collab: 7, composure: 7, grit: 1 } });
      const normalTarget = new EP.Player({ id: 2, name: "NormalT", type: "indep", spend: EP.Bots.typicalSpend("indep") });
      const filler = EP.Bots.makePlayer(3, "FillA", "coop");
      const team0 = new EP.Team({ id: 0, name: "Kestrel", members: [actor, shieldTarget, normalTarget, filler] });
      const team1 = new EP.Team({ id: 1, name: "Wren", members: [4, 5, 6, 7].map(i => EP.Bots.makePlayer(i, "W" + i, "coop")) });

      // Find a seed where Composure shield blocks on Shielded (drain 1) and does not block on NormalT (drain 2)
      let seed1 = 1;
      while (seed1 < 500) {
        const gTest = new EP.Game({
          teams: [new EP.Team({ id: 0, name: "K", members: [
            new EP.Player({ id: 0, name: "A", type: "contra", spend: EP.Bots.typicalSpend("contra") }),
            new EP.Player({ id: 1, name: "B", type: "coop", spend: { focus: 0, initiative: 0, collab: 7, composure: 7, grit: 1 } }),
            new EP.Player({ id: 2, name: "C", type: "indep", spend: EP.Bots.typicalSpend("indep") }),
          ] })],
          rng: EP.Rng.seeded(seed1),
          clock: () => 1000,
        });
        gTest.start();
        gTest.startNextRound();
        gTest.advance();
        const r1 = gTest.sabotage(gTest.players[0], gTest.players[1]);
        const r2 = gTest.sabotage(gTest.players[0], gTest.players[2]);
        if (r1.ok && r1.drain === 1 && r2.ok && r2.drain === 2) break;
        seed1++;
      }

      const g = new EP.Game({ teams: [team0, team1], rng: EP.Rng.seeded(seed1), clock: () => 1000, hooks: EP.Bots.hooks });
      G = g;
      ME = actor;
      g.start();
      g.startNextRound();
      g.advance(); // openFloor
      S = { ...fresh(), email: "sab@icstars.org", code: "CYCLE60", name: ME.name, type: ME.type.key, arrived: true, doorsDone: true, arr: "done", step: 6, maxStep: 6, room: "breakout", panel: "room" };
      clearSabotageMsg();
      render();
      document.querySelector('[data-sab-id="' + shieldTarget.id + '"]').click();
      const txt1 = (document.querySelector(".wpanel") || {}).textContent || "";

      document.querySelector('[data-sab-id="' + normalTarget.id + '"]').click();
      const txt2 = (document.querySelector(".wpanel") || {}).textContent || "";
      const records = G.round.sabotages.map(s => ({ to: s.target.name, drain: s.drain }));
      return {
        seed1,
        records,
        hasShieldMsg: records[0] && records[0].drain === 1 && txt1.includes("You drained Shielded by 1. They won't know it was you."),
        hasSecondMsg: records[1] && records[1].drain === 2 && txt2.includes("You drained NormalT by 2. They won't know it was you."),
      };
    } finally {
      clearSabotageMsg();
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      render();
    }
  })()`);
  check(
    "Breakout Room sabotage message reads saved drain (including Composure shield drain 1)",
    !!sabLocal && sabLocal.hasShieldMsg && sabLocal.hasSecondMsg,
    JSON.stringify(sabLocal)
  );

  // 3. Fix 4: Gift banner stays visible when non-Kitchen panels are open, and hides only for Kitchen room panel
  const bannerPanels = w.eval(`(() => {
    try {
      endSession();
      S = fresh();
      S.email = "ban@icstars.org";
      S.code = "CYCLE60";
      S.name = "BanMap";
      S.type = "coop";
      S.spend = EP.Bots.typicalSpend("coop");
      newSession();
      G.start();
      G.startNextRound();
      G.advance(); // openFloor
      S.step = 6;
      S.maxStep = 6;
      S.arrived = true;
      S.doorsDone = true;
      S.arr = "done";

      const mate = myTeam().mates(ME).find(m => m.isBot && !m.isStuck());
      const rGift = G.gift(mate, ME, 1);

      S.room = "breakout"; S.panel = "room"; render();
      const onBreakout = !!document.querySelector("#world #wgift") && !!document.querySelector(".wpanel");

      S.room = "allskate"; S.panel = "room"; render();
      const onAllSkate = !!document.querySelector("#world #wgift") && !!document.querySelector(".wpanel");

      S.room = "kitchen"; S.panel = "npc"; render();
      const onRookInKitchen = !!document.querySelector("#world #wgift") && !!document.querySelector(".wpanel");

      S.room = "kitchen"; S.panel = "ghost"; S.nearGhost = 0; render();
      const onGhostInKitchen = !!document.querySelector("#world #wgift") && !!document.querySelector(".wpanel");

      S.room = "kitchen"; S.panel = "other"; render();
      const onOtherInKitchen = !!document.querySelector("#world #wgift") && !!document.querySelector(".wpanel");

      S.room = "kitchen"; S.panel = "room"; render();
      const hiddenInKitchen = !document.querySelector("#world #wgift") &&
        ((document.querySelector(".wpanel") || {}).textContent || "").includes("Gift from " + mate.name);

      return { ok: rGift.ok, onBreakout, onAllSkate, onRookInKitchen, onGhostInKitchen, onOtherInKitchen, hiddenInKitchen };
    } finally {
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      render();
    }
  })()`);
  check(
    "Open Floor gift banner shows with non-Kitchen panels open and hides only for Kitchen room panel",
    !!bannerPanels && bannerPanels.ok && bannerPanels.onBreakout && bannerPanels.onAllSkate &&
      bannerPanels.onRookInKitchen && bannerPanels.onGhostInKitchen && bannerPanels.onOtherInKitchen &&
      bannerPanels.hiddenInKitchen,
    JSON.stringify(bannerPanels)
  );

  // 4. Fix 2 & Fix 3 in Online mode: sabotage drain=1 from server snapshot + Gift Window expired notice on Stats Update
  const rawHtml = fs.readFileSync(path.join(repo, "index.html"), "utf8");
  const onlineHtml = rawHtml.replace(
    /window\.BASE44_SDK_READY\s*=\s*import\([\s\S]*?\}\);/,
    "/* test stubbed */"
  );
  const onlineErrors = [];
  const ovc = new VirtualConsole();
  ovc.on("jsdomError", e => {
    const msg = String(e.message || e).split("\n")[0];
    if (!isFontError(msg)) onlineErrors.push(msg);
  });
  ovc.on("error", e => onlineErrors.push("console.error " + e));

  const sent = [];
  let onMsg = null;
  const onlineDom = new JSDOM(onlineHtml, {
    url: "file:///" + repo.replace(/\\/g, "/") + "/index.html?room=DISPFIX",
    runScripts: "dangerously",
    resources: "usable",
    pretendToBeVisual: true,
    virtualConsole: ovc,
    beforeParse(ow) {
      ow.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => ({}) });
      ow.confirm = () => true;
      ow.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      ow.HTMLElement.prototype.scrollTo = () => {};
      if (!ow.HTMLFormElement.prototype.requestSubmit) {
        ow.HTMLFormElement.prototype.requestSubmit = function () { this.dispatchEvent(new ow.Event("submit", { cancelable: true })); };
      }
      ow.BASE44_SDK = {
        createClient: () => ({
          auth: { isAuthenticated: async () => true },
          actors: {
            game: () => ({
              connect: () => ({
                subscribe: fn => { onMsg = fn; return { unsubscribe: () => {} }; },
                send: msg => { sent.push(msg); },
                close: () => {},
              }),
            }),
          },
        }),
      };
    },
  });

  try {
    const ow = onlineDom.window, od = ow.document;
    await new Promise(r => ow.addEventListener("load", r));
    for (let i = 0; i < 20 && ow.NetClient.authStatus() !== "ready"; i++) await sleep(10);

    ow.NetClient.connect("DispOnline");

    const srvOpen = w.eval(`(() => {
      const actor = new EP.Player({ id: 0, name: "DispOnline", type: "contra", spend: EP.Bots.typicalSpend("contra") });
      const shield = new EP.Player({ id: 1, name: "ShieldMate", type: "coop", spend: { focus: 0, initiative: 0, collab: 7, composure: 7, grit: 1 } });
      const mate2 = new EP.Player({ id: 2, name: "MateTwo", type: "coop", spend: EP.Bots.typicalSpend("coop") });
      const mate3 = new EP.Player({ id: 3, name: "MateThree", type: "coop", spend: EP.Bots.typicalSpend("coop") });
      const t0 = new EP.Team({ id: 0, name: "Kestrel", members: [actor, shield, mate2, mate3] });
      const t1 = new EP.Team({ id: 1, name: "Wren", members: [4, 5, 6, 7].map(i => EP.Bots.makePlayer(i, "OW" + i, "coop")) });
      let seed = 1;
      while (seed < 500) {
        const tg = new EP.Game({ teams: [new EP.Team({ id: 0, name: "K", members: [new EP.Player({ id: 0, name: "A", type: "contra", spend: EP.Bots.typicalSpend("contra") }), new EP.Player({ id: 1, name: "B", type: "coop", spend: { focus: 0, initiative: 0, collab: 7, composure: 7, grit: 1 } }), EP.Bots.makePlayer(2, "C", "coop")] })], rng: EP.Rng.seeded(seed), clock: () => 1000 });
        tg.start(); tg.startNextRound(); tg.advance();
        const tr = tg.sabotage(tg.players[0], tg.players[1]);
        if (tr.ok && tr.drain === 1) break;
        seed++;
      }
      const g = new EP.Game({ teams: [t0, t1], rng: EP.Rng.seeded(seed), clock: () => 1000 });
      window._dispFixSrv = g;
      g.start();
      g.startNextRound();
      g.advance(); // openFloor
      return g.toJSON();
    })()`);

    onMsg({ t: "welcome", playerId: 0, serverNow: Date.now(), seq: 1, state: srvOpen });
    await sleep(10);
    ow.eval('S.room = "breakout"; S.panel = "room"; render();');
    await sleep(10);
    const sigBefore = ow.eval("onlineStateSig()");

    sent.length = 0;
    od.querySelector('[data-sab-id="1"]').click();
    await sleep(10);
    const sabActSent = sent.some(m => m.t === "act" && m.m === "sabotage");
    const noPrematureBy2 = !od.body.textContent.includes("by 2");

    const srvAfterSab = w.eval(`(() => {
      const g = window._dispFixSrv;
      const r = g.sabotage(g.players[0], g.players[1]);
      if (!r.ok || r.drain !== 1) throw new Error("Expected drain 1 on server, got " + JSON.stringify(r));
      return g.toJSON();
    })()`);
    onMsg({ t: "state", serverNow: Date.now(), seq: 2, state: srvAfterSab });
    await sleep(10);
    const sigAfter = ow.eval("onlineStateSig()");
    const panelAfterSab = (od.querySelector(".wpanel") || {}).textContent || "";
    check(
      "Online sabotage avoids fake 'by 2' stub, updates sig, and shows real drain 1 from server state",
      sabActSent && noPrematureBy2 && sigBefore !== sigAfter &&
        panelAfterSab.includes("You drained ShieldMate by 1. They won't know it was you."),
      JSON.stringify({ sabActSent, noPrematureBy2, sigChanged: sigBefore !== sigAfter, panelAfterSab })
    );

    // Fix 3: Gift sent during Gift Window goes unanswered -> Gift Window closes -> Stats Update shows expiry notice
    const srvStatsExpired = w.eval(`(() => {
      const g = window._dispFixSrv;
      g.advance(); // trial
      g.closeShelter();
      g.endTrial(); // glitchReport
      g.endGlitchReport();
      g.advance(); // giftWindow
      const gr = g.gift(g.players[0], g.players[2], 1);
      if (!gr.ok) throw new Error("Expected gift in giftWindow to succeed: " + JSON.stringify(gr));
      g.closeGiftWindow(); // expires unanswered gift, locks in, moves to statsUpdate, computes earnings
      return g.toJSON();
    })()`);
    onMsg({ t: "state", serverNow: Date.now(), seq: 3, state: srvStatsExpired });
    await sleep(10);
    const expEl = od.querySelector("#expiredGifts");
    const expTxt = expEl ? expEl.textContent : "";
    check(
      "Online Stats Update displays Gift Window expired gift notice from Game state",
      !!expEl && expTxt.includes("MateTwo didn't answer in time. Your hearts came back."),
      expTxt
    );

    // Negative check: when no gift expired, #expiredGifts does not render
    w.eval("delete window._dispFixSrv;");
    const noExpiredShown = w.eval(`(() => {
      const sess = EP.Bots.soloGame({ me: { name: "NoExp", type: "coop", spend: EP.Bots.typicalSpend("coop") }, rng: EP.Rng.seeded(401) });
      const g2 = sess.game;
      g2.start(); g2.startNextRound(); g2.advance(); g2.advance(); g2.closeShelter(); g2.endTrial(); g2.endGlitchReport(); g2.advance(); g2.closeGiftWindow();
      G = g2; ME = sess.me;
      S = { ...fresh(), name: ME.name, type: ME.type.key, step: 9, maxStep: 9, arrived: true };
      render();
      const missing = !document.querySelector("#expiredGifts");
      endSession(); S = fresh(); render();
      return missing;
    })()`);
    check("Stats Update hides #expiredGifts when no sent gift expired", noExpiredShown);
    check("Display fixes online test window had no console errors", onlineErrors.length === 0, onlineErrors.join(" | ") || "none");
  } finally {
    onlineDom.window.eval("if (typeof elevTimers !== 'undefined') { elevTimers.forEach(clearTimeout); elevTimers = []; }");
    onlineDom.window.close();
  }
}

/* Attendance popup stacking order: with Ready Check (or any step dialog) open, "Still there?" is on top. */
async function attendanceStackingCases() {
  const res = w.eval(`(() => {
    const probes = [];
    try {
      let simNow = 31000000;
      const p0 = new EP.Player({ id: 0, name: "AttStackA", type: "coop", spend: EP.Bots.typicalSpend("coop") });
      const p1 = new EP.Player({ id: 1, name: "AttStackB", type: "coop", spend: EP.Bots.typicalSpend("coop") });
      const teams = EP.Team.deal([p0, p1], EP.Rng.seeded(371));
      const g = new EP.Game({ teams, rng: EP.Rng.seeded(371), clock: () => simNow, hooks: EP.Bots.hooks });
      G = g;
      ME = p0;
      S = {
        ...fresh(),
        email: "attstack@icstars.org",
        code: "CYCLE60",
        name: ME.name,
        type: ME.type.key,
        spend: EP.Bots.typicalSpend(ME.type.key),
        arrived: true,
        doorsDone: true,
        arr: "done",
        step: 4,
        maxStep: 4,
      };
      G.start();
      render();

      readyUp("intermission");
      simNow += 35000;
      G.activity(p1);
      simNow += 25000;
      ATT.sync(G.pollAttendance());

      const readyOv = document.querySelector("#readyPop");
      const attOv = document.querySelector(".board-ov.att-ov");
      const readyOpen = !!readyOv && !readyOv.hidden;
      const attOpen = !!attOv && !attOv.hidden;
      const bothOnBody = !!readyOv && !!attOv &&
        readyOv.parentElement === document.body &&
        attOv.parentElement === document.body;

      const attCs = attOv ? getComputedStyle(attOv) : null;
      const readyCs = readyOv ? getComputedStyle(readyOv) : null;
      const attZ = attCs ? Number(attCs.zIndex) : NaN;
      const readyZ = readyCs ? Number(readyCs.zIndex) : NaN;
      const aboveReady = !!attCs && attCs.position === "fixed" &&
        Number.isFinite(attZ) && Number.isFinite(readyZ) && attZ > readyZ;

      const dialogClasses = ["board-ov", "bb-twist", "gt-ov", "gt-host", "hostprev", "xcs", "gt-b", "gt-jv"];
      const dialogZ = {};
      for (const cls of dialogClasses) {
        const probe = document.createElement("div");
        probe.className = cls;
        document.body.appendChild(probe);
        probes.push(probe);
        dialogZ[cls] = Number(getComputedStyle(probe).zIndex);
      }
      const aboveAllDialogs = Number.isFinite(attZ) &&
        dialogClasses.every(cls => Number.isFinite(dialogZ[cls]) && attZ > dialogZ[cls]);

      // Answering the attendance popup via keydown closes only attendance and keeps Ready Check working
      window.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true }));
      window.dispatchEvent(new KeyboardEvent("keyup", { key: " ", code: "Space", bubbles: true, cancelable: true }));
      const attClosedAfterKey = !!attOv && attOv.hidden === true;
      const readyStillOpen = !!readyOv && readyOv.hidden === false;
      const notReadyBeforeClick = G.readyView(ME).iAmReady === false;
      document.querySelector("#readyGo").click();
      const readyAfterClick = G.readyView(ME).iAmReady === true;

      return {
        readyOpen, attOpen, bothOnBody, attZ, readyZ, aboveReady,
        dialogZ, aboveAllDialogs,
        attClosedAfterKey, readyStillOpen, notReadyBeforeClick, readyAfterClick,
      };
    } finally {
      probes.forEach(p => { if (p.parentNode) p.parentNode.removeChild(p); });
      ATT.close();
      closeReadyPop();
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      render();
    }
  })()`);

  check(
    "Attendance popup renders above Ready Check box when both are open",
    !!res && res.readyOpen && res.attOpen && res.bothOnBody && res.aboveReady,
    JSON.stringify(res ? { readyOpen: res.readyOpen, attOpen: res.attOpen, attZ: res.attZ, readyZ: res.readyZ } : null)
  );
  check(
    "Attendance popup z-index is higher than every step dialog overlay",
    !!res && res.aboveAllDialogs,
    JSON.stringify(res ? { attZ: res.attZ, dialogZ: res.dialogZ } : null)
  );
  check(
    "Answering attendance popup over Ready Check only closes attendance and leaves Ready Check working",
    !!res && res.attClosedAfterKey && res.readyStillOpen && res.notReadyBeforeClick && res.readyAfterClick,
    JSON.stringify(res ? {
      attClosedAfterKey: res.attClosedAfterKey,
      readyStillOpen: res.readyStillOpen,
      notReadyBeforeClick: res.notReadyBeforeClick,
      readyAfterClick: res.readyAfterClick,
    } : null)
  );
}

/* Attendance check-in bug fixes (items 1, 4, 5, 6, 7): solo and online paths. */
async function attendanceCheckinBugFixesCases() {
  // 1. Solo path: item 1 (missed shown while paused, popup still hidden while paused)
  //    and item 7 (Briefing miss jumping straight to Open Floor without open popup shows idle-only text)
  const soloRes = w.eval(`(() => {
    try {
      let simNow = 40000000;
      const p0 = new EP.Player({ id: 0, name: "SoloBug", type: "coop", spend: EP.Bots.typicalSpend("coop") });
      const g = new EP.Game({ teams: EP.Team.deal([p0], EP.Rng.seeded(411)), rng: EP.Rng.seeded(411), clock: () => simNow, hooks: EP.Bots.hooks });
      G = g; ME = p0;
      S = { ...fresh(), email: "solobug@icstars.org", code: "CYCLE60", name: ME.name, type: ME.type.key, spend: EP.Bots.typicalSpend(ME.type.key), arrived: true, doorsDone: true, arr: "done", step: 5, maxStep: 5 };
      G.start();
      G.markReady(ME); // -> Briefing (L1)
      render();

      const readAtt = () => ({
        open: ATT.isOpen(),
        kind: ATT.kind(),
        box: document.querySelector("#attT") ? document.querySelector("#attT").parentElement.textContent : "",
      });

      // Item 7 (solo, no popup open when miss arrives): Briefing miss jumps straight to openFloor
      ATT.close();
      simNow += 60000;
      G.checkAttendance(simNow); // opens popup on rules without rendering it in ATT
      simNow += 15000;
      const briefMissEvents = G.pollAttendance(); // misses -> auto-advances to openFloor
      const jumpedToFloor = G.step === "openFloor" && ME.attendanceMissesThisRound === 0;
      ATT.sync(briefMissEvents);
      const soloBriefJump = readAtt();
      ATT.close();
      G.activity(ME);

      // Item 1 (solo): move to paused step (glitchReport); popup stays hidden, missed still shows and stays open
      G.advance(); // -> trial
      G.runTrial();
      G.endTrial(); // -> glitchReport (paused)
      S.step = 8; S.maxStep = 8; render();
      const isPaused = G.step === "glitchReport" && G.attendancePausedFor(ME) === true;
      ATT.sync([{ player: ME, state: "popup", msLeft: 10000 }]);
      const popupHiddenWhilePaused = !ATT.isOpen();
      ATT.sync([{ player: ME, state: "missed", counted: true, pending: true, locked: false, stuck: false }]);
      const missShownWhilePaused = readAtt();
      ATT.sync([]);
      const missStaysOpenWhilePaused = ATT.isOpen() && ATT.kind() === "missed";

      return { jumpedToFloor, soloBriefJump, isPaused, popupHiddenWhilePaused, missShownWhilePaused, missStaysOpenWhilePaused };
    } finally {
      ATT.close();
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      render();
    }
  })()`);

  check(
    "Solo: paused step hides attendance popup but still shows missed check-in dialog (item 1)",
    !!soloRes && soloRes.isPaused && soloRes.popupHiddenWhilePaused &&
      soloRes.missShownWhilePaused.open && soloRes.missShownWhilePaused.kind === "missed" &&
      soloRes.missShownWhilePaused.box.includes("You are Glitching") && soloRes.missStaysOpenWhilePaused,
    JSON.stringify(soloRes ? { isPaused: soloRes.isPaused, popupHiddenWhilePaused: soloRes.popupHiddenWhilePaused, missShownWhilePaused: soloRes.missShownWhilePaused, missStaysOpenWhilePaused: soloRes.missStaysOpenWhilePaused } : null)
  );
  check(
    "Solo: Briefing miss jumping straight to Open Floor without open popup shows idle-only text (item 7)",
    !!soloRes && soloRes.jumpedToFloor && soloRes.soloBriefJump.open &&
      soloRes.soloBriefJump.box.includes("You're marked idle until you act. No glitch.") &&
      !soloRes.soloBriefJump.box.includes("already missed one"),
    JSON.stringify(soloRes ? { jumpedToFloor: soloRes.jumpedToFloor, soloBriefJump: soloRes.soloBriefJump } : null)
  );

  // 2. Online path: items 1, 4, 5, 6, 7 using real Game snapshots sent through NetClient
  const rawHtml = fs.readFileSync(path.join(repo, "index.html"), "utf8");
  const onlineHtml = rawHtml.replace(
    /window\.BASE44_SDK_READY\s*=\s*import\([\s\S]*?\}\);/,
    "/* test stubbed */"
  );

  const openOnlineWindow = async (roomName) => {
    const winErrors = [];
    const vc = new VirtualConsole();
    vc.on("jsdomError", e => {
      const msg = String(e.message || e).split("\n")[0];
      if (!isFontError(msg)) winErrors.push(msg);
    });
    vc.on("error", e => winErrors.push("console.error " + e));
    const sent = [];
    let onMsg = null;
    const dom = new JSDOM(onlineHtml, {
      url: "file:///" + repo.replace(/\\/g, "/") + "/index.html?room=" + roomName,
      runScripts: "dangerously",
      resources: "usable",
      pretendToBeVisual: true,
      virtualConsole: vc,
      beforeParse(ow) {
        ow.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => ({}) });
        ow.confirm = () => true;
        ow.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
        ow.HTMLElement.prototype.scrollTo = () => {};
        if (!ow.HTMLFormElement.prototype.requestSubmit) {
          ow.HTMLFormElement.prototype.requestSubmit = function () { this.dispatchEvent(new ow.Event("submit", { cancelable: true })); };
        }
        ow.BASE44_SDK = {
          createClient: () => ({
            auth: { isAuthenticated: async () => true },
            actors: {
              game: () => ({
                connect: () => ({
                  subscribe: fn => { onMsg = fn; return { unsubscribe: () => {} }; },
                  send: msg => { sent.push(msg); },
                  close: () => {},
                }),
              }),
            },
          }),
        };
      },
    });
    const ow = dom.window;
    await new Promise(r => ow.addEventListener("load", r));
    for (let i = 0; i < 20 && ow.NetClient.authStatus() !== "ready"; i++) await sleep(10);
    ow.NetClient.connect("OnlineAtt");
    const close = () => {
      ow.eval("if (typeof elevTimers !== 'undefined') { elevTimers.forEach(clearTimeout); elevTimers = []; }");
      ow.close();
    };
    return { dom, ow, od: ow.document, sent, send: msg => onMsg(msg), errors: winErrors, close };
  };

  // Prepare authoritative server snapshots inside main window's EP
  const snaps = w.eval(`(() => {
    let simNow = 50000000;
    const p0 = new EP.Player({ id: 0, name: "OnlineAtt", type: "coop", spend: EP.Bots.typicalSpend("coop") });
    const g = new EP.Game({ teams: EP.Team.deal([p0], EP.Rng.seeded(512)), rng: EP.Rng.seeded(512), clock: () => simNow, hooks: EP.Bots.hooks });
    g.start();
    g.markReady(p0); // -> Briefing (L1)
    const briefStart = { now: simNow, state: g.toJSON() };

    // Item 7 snapshot: Briefing miss auto-advances straight to openFloor
    simNow += 60000;
    g.checkAttendance(simNow); // popup in Briefing
    simNow += 15000;
    g.checkAttendance(simNow); // miss in Briefing -> jumps to openFloor
    const briefJumpMiss = { now: simNow, state: g.toJSON() };

    // Recover and open a real Open Floor popup (item 4)
    g.activity(p0, simNow);
    simNow += 60000;
    g.checkAttendance(simNow); // popup open in Open Floor at T_pop1
    const floorPopup1 = { now: simNow, state: g.toJSON() };

    // Server clears popup on activity, then opens a second popup at T_pop2
    g.activity(p0, simNow + 2000);
    g.checkAttendance(simNow + 2000);
    const floorCleared = { now: simNow + 2000, state: g.toJSON() };
    simNow += 62000;
    g.checkAttendance(simNow); // popup open at T_pop2
    const floorPopup2 = { now: simNow, state: g.toJSON() };

    // Item 6: 1st miss in Open Floor (pending)
    simNow += 15000;
    g.checkAttendance(simNow);
    const floorMiss1 = { now: simNow, state: g.toJSON() };

    // Item 6: 2nd miss in Open Floor while 1st miss is STILL pending
    g.activity(p0, simNow + 1000);
    simNow += 61000;
    g.checkAttendance(simNow); // popup open
    simNow += 15000;
    g.checkAttendance(simNow); // 2nd miss -> counted: false, while attendancePending is still true
    const floorMiss2 = { now: simNow, state: g.toJSON() };

    // Fallback test snapshot: attendanceMissAt advances without a new log entry (still 1 miss this round, pending true)
    const fallbackState = JSON.parse(JSON.stringify(floorMiss2.state));
    fallbackState.players.find(p => p.id === 0).attendanceMissAt = simNow + 76000;
    const floorMiss2Fallback = { now: simNow + 76000, state: fallbackState };

    // Item 1 snapshot: fresh game where 1st miss happens in Open Floor and step immediately enters paused Glitch Report
    let simNow2 = 60000000;
    const q0 = new EP.Player({ id: 0, name: "OnlineAtt", type: "coop", spend: EP.Bots.typicalSpend("coop") });
    const g2 = new EP.Game({ teams: EP.Team.deal([q0], EP.Rng.seeded(513)), rng: EP.Rng.seeded(513), clock: () => simNow2, hooks: EP.Bots.hooks });
    g2.start();
    g2.markReady(q0);
    g2.markReady(q0); // -> openFloor
    const pausedStart = { now: simNow2, state: g2.toJSON() };
    simNow2 += 60000;
    g2.checkAttendance(simNow2); // popup
    simNow2 += 15000;
    g2.checkAttendance(simNow2); // 1st miss (pending: true)
    g2.advance(); // -> trial
    g2.runTrial();
    if (g2.step === "trial") g2.endTrial(); // -> glitchReport (paused)
    const pausedWithMiss = { now: simNow2, state: g2.toJSON() };
    const pausedWithStalePopup = JSON.parse(JSON.stringify(pausedWithMiss.state));
    pausedWithStalePopup.players.find(p => p.id === 0).attendancePopupAt = simNow2;

    return {
      briefStart, briefJumpMiss, floorPopup1, floorCleared, floorPopup2,
      floorMiss1, floorMiss2, floorMiss2Fallback,
      pausedStart, pausedWithMiss, pausedWithStalePopup: { now: simNow2, state: pausedWithStalePopup },
    };
  })()`);

  const readOnlineAtt = (ow, od) => ({
    open: ow.eval("ATT.isOpen()"),
    kind: ow.eval("ATT.kind()"),
    box: od.querySelector("#attT") ? od.querySelector("#attT").parentElement.textContent : "",
  });

  // Online window A: items 7, 4, 6 (with log and fallback)
  const winA = await openOnlineWindow("ATTFIXA");
  try {
    winA.send({ t: "welcome", playerId: 0, serverNow: snaps.briefStart.now, seq: 1, state: snaps.briefStart.state });
    await sleep(10);
    winA.ow.eval("drawTimer();");

    // Item 7 online: Briefing miss jumps straight to Open Floor with no popup currently open
    winA.ow.eval("ATT.close();");
    winA.send({ t: "state", serverNow: snaps.briefJumpMiss.now, seq: 2, state: snaps.briefJumpMiss.state });
    await sleep(10);
    winA.ow.eval("drawTimer();");
    const briefJumpOnline = readOnlineAtt(winA.ow, winA.od);
    check(
      "Online: Briefing miss jumping straight to Open Floor shows idle-only text (item 7)",
      winA.ow.eval('G.step === "openFloor"') &&
        briefJumpOnline.open && briefJumpOnline.kind === "missed" &&
        briefJumpOnline.box.includes("You're marked idle until you act. No glitch.") &&
        !briefJumpOnline.box.includes("already missed one"),
      JSON.stringify(briefJumpOnline)
    );
    winA.ow.eval("ATT.close();");

    // Item 4 online: dismiss popup -> polling before server updates does NOT flash popup back open -> new popup DOES open
    winA.send({ t: "state", serverNow: snaps.floorPopup1.now, seq: 3, state: snaps.floorPopup1.state });
    await sleep(10);
    winA.ow.eval("drawTimer();");
    const pop1Open = winA.ow.eval('ATT.isOpen() && ATT.kind() === "popup"');
    winA.od.querySelector("#attOk").click();
    const closedRightAfterClick = !winA.ow.eval("ATT.isOpen()");
    // Simulate 250 ms timer polls while waiting for server's next state
    winA.ow.eval("drawTimer(); drawTimer();");
    const stayedClosedBeforeServer = !winA.ow.eval("ATT.isOpen()");
    winA.send({ t: "state", serverNow: snaps.floorCleared.now, seq: 4, state: snaps.floorCleared.state });
    await sleep(10);
    winA.ow.eval("drawTimer();");
    winA.send({ t: "state", serverNow: snaps.floorPopup2.now, seq: 5, state: snaps.floorPopup2.state });
    await sleep(10);
    winA.ow.eval("drawTimer();");
    const pop2Opens = winA.ow.eval('ATT.isOpen() && ATT.kind() === "popup"');
    check(
      "Online: dismissing attendance popup does not flash it back open before server reply, and a later popup still opens (item 4)",
      pop1Open && closedRightAfterClick && stayedClosedBeforeServer && pop2Opens,
      JSON.stringify({ pop1Open, closedRightAfterClick, stayedClosedBeforeServer, pop2Opens })
    );

    // Item 6 online: 1st miss -> "You are Glitching"; 2nd miss while 1st still pending -> "You already missed one..."
    winA.send({ t: "state", serverNow: snaps.floorMiss1.now, seq: 6, state: snaps.floorMiss1.state });
    await sleep(10);
    winA.ow.eval("drawTimer();");
    const miss1Online = readOnlineAtt(winA.ow, winA.od);
    winA.ow.eval("ATT.close();");
    winA.send({ t: "state", serverNow: snaps.floorMiss2.now, seq: 7, state: snaps.floorMiss2.state });
    await sleep(10);
    winA.ow.eval("drawTimer();");
    const miss2Online = readOnlineAtt(winA.ow, winA.od);
    winA.ow.eval("ATT.close();");
    // Also verify fallback path (when attendanceMissAt changes without a new log entry)
    winA.send({ t: "state", serverNow: snaps.floorMiss2Fallback.now, seq: 8, state: snaps.floorMiss2Fallback.state });
    await sleep(10);
    winA.ow.eval("drawTimer();");
    const miss2FallbackOnline = readOnlineAtt(winA.ow, winA.od);
    check(
      "Online: 2nd miss in one round while 1st is still pending shows already-missed text (item 6)",
      miss1Online.box.includes("You are Glitching") &&
        miss2Online.box.includes("You already missed one this round, so nothing more happens.") &&
        !miss2Online.box.includes("You are Glitching") &&
        miss2FallbackOnline.box.includes("You already missed one this round, so nothing more happens."),
      JSON.stringify({ miss1: miss1Online.box, miss2: miss2Online.box, fallback: miss2FallbackOnline.box })
    );
    check("Online attendance test window A had no console errors", winA.errors.length === 0, winA.errors.join(" | ") || "none");
  } finally {
    winA.close();
  }

  // Online window B: item 5 (reload replays old miss) + item 6 after reload
  const winB = await openOnlineWindow("ATTFIXB");
  try {
    winB.send({ t: "welcome", playerId: 0, serverNow: snaps.floorMiss1.now, seq: 1, state: snaps.floorMiss1.state });
    await sleep(10);
    winB.ow.eval("drawTimer();");
    const reloadSuppressedOldMiss = !winB.ow.eval("ATT.isOpen()") && winB.ow.eval("G.pollAttendance().length === 0");
    // A brand-new 2nd miss after reload still reports and still uses 2nd-miss text
    winB.send({ t: "state", serverNow: snaps.floorMiss2.now, seq: 2, state: snaps.floorMiss2.state });
    await sleep(10);
    winB.ow.eval("drawTimer();");
    const afterReloadMiss2 = readOnlineAtt(winB.ow, winB.od);
    check(
      "Online: reload welcome initializes lastReportedMissAt so old miss never replays, and a later 2nd miss still shows already-missed text (items 5 & 6)",
      reloadSuppressedOldMiss && afterReloadMiss2.open &&
        afterReloadMiss2.box.includes("You already missed one this round, so nothing more happens."),
      JSON.stringify({ reloadSuppressedOldMiss, afterReloadMiss2 })
    );
    check("Online attendance test window B had no console errors", winB.errors.length === 0, winB.errors.join(" | ") || "none");
  } finally {
    winB.close();
  }

  // Online window C: item 1 (missed delivered and shown immediately while paused in Glitch Report; popup still hidden)
  const winC = await openOnlineWindow("ATTFIXC");
  try {
    winC.send({ t: "welcome", playerId: 0, serverNow: snaps.pausedStart.now, seq: 1, state: snaps.pausedStart.state });
    await sleep(10);
    winC.ow.eval("drawTimer();");
    winC.send({ t: "state", serverNow: snaps.pausedWithMiss.now, seq: 2, state: snaps.pausedWithMiss.state });
    await sleep(10);
    winC.ow.eval("drawTimer();");
    const pausedMissOnline = readOnlineAtt(winC.ow, winC.od);
    const inGlitchReportPaused = winC.ow.eval('G.step === "glitchReport" && ME.attendancePaused === true');
    winC.ow.eval("ATT.close();");
    winC.send({ t: "state", serverNow: snaps.pausedWithStalePopup.now, seq: 3, state: snaps.pausedWithStalePopup.state });
    await sleep(10);
    winC.ow.eval("drawTimer();");
    const pausedPopupStillHidden = !winC.ow.eval("ATT.isOpen()");
    check(
      "Online: missed check-in is delivered and shown while paused in Glitch Report, while popup stays hidden (item 1)",
      inGlitchReportPaused && pausedMissOnline.open && pausedMissOnline.kind === "missed" &&
        pausedMissOnline.box.includes("You are Glitching") && pausedPopupStillHidden,
      JSON.stringify({ inGlitchReportPaused, pausedMissOnline, pausedPopupStillHidden })
    );
    check("Online attendance test window C had no console errors", winC.errors.length === 0, winC.errors.join(" | ") || "none");
  } finally {
    winC.close();
  }
}

async function hudStripTeamCases() {
  const res = w.eval(`(() => {
    try {
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      S.email = "tester@icstars.org";
      S.code = "CYCLE60";
      S.name = "HudStripper";
      S.type = "coop";
      S.spend = EP.Bots.typicalSpend("coop");
      newSession();
      G.start();
      G.startNextRound();
      G.advance(); // openFloor
      S.step = 6;
      S.maxStep = 6;
      S.arrived = true;
      S.doorsDone = true;
      S.arr = "done";
      render();

      const itemsBefore = [...document.querySelectorAll("#hud .hud-strip .hud-items .hud-item")];
      const firstBefore = itemsBefore[0] ? itemsBefore[0].querySelector("#hudStripTeam") : null;
      const secondBefore = itemsBefore[1] ? itemsBefore[1].textContent.trim() : "";
      const beforeTeamName = myTeam() ? myTeam().name : "";
      const beforeStripTxt = firstBefore ? firstBefore.textContent.trim() : "";
      const beforeDrawerTxt = (document.querySelector("#hudTeam") || {}).textContent || "";
      const sigBefore = onlineStateSig();

      const expandBtn = document.querySelector("#hudExpand");
      if (expandBtn) expandBtn.click();
      const openedOk = document.querySelector("#hud").classList.contains("open");
      const collapseBtn = document.querySelector("#hudCollapse");
      if (collapseBtn) collapseBtn.click();
      const collapsedOk = !document.querySelector("#hud").classList.contains("open");

      const switchBtn = document.querySelector("#switchBtn");
      if (switchBtn) switchBtn.click();
      const joinBtn = document.querySelector("#switchTable [data-join-team]");
      if (joinBtn) joinBtn.click();
      const closeBtn = document.querySelector("#switchClose");
      if (closeBtn) closeBtn.click();

      const itemsAfter = [...document.querySelectorAll("#hud .hud-strip .hud-items .hud-item")];
      const firstAfter = itemsAfter[0] ? itemsAfter[0].querySelector("#hudStripTeam") : null;
      const afterTeamName = myTeam() ? myTeam().name : "";
      const afterStripTxt = firstAfter ? firstAfter.textContent.trim() : "";
      const afterDrawerTxt = (document.querySelector("#hudTeam") || {}).textContent || "";
      const sigAfter = onlineStateSig();

      return {
        beforeTeamName,
        beforeStripTxt,
        beforeDrawerTxt: beforeDrawerTxt.trim(),
        secondBefore,
        afterTeamName,
        afterStripTxt,
        afterDrawerTxt: afterDrawerTxt.trim(),
        openedOk,
        collapsedOk,
        sigChanged: sigBefore !== sigAfter,
        firstIsTeamBefore: !!firstBefore && beforeStripTxt === beforeTeamName && /^Team [A-Z]/.test(beforeStripTxt) && !beforeStripTxt.startsWith("Team Team") && beforeStripTxt === beforeDrawerTxt.trim(),
        secondIsHearts: secondBefore.startsWith("Hearts"),
        changedAfterSwitch: !!firstAfter && afterTeamName !== beforeTeamName && afterStripTxt === afterTeamName && /^Team [A-Z]/.test(afterStripTxt) && !afterStripTxt.startsWith("Team Team") && afterStripTxt === afterDrawerTxt.trim(),
      };
    } finally {
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      render();
    }
  })()`);

  check(
    "HUD strip shows player's exact team name first before Hearts",
    !!res && res.firstIsTeamBefore && res.secondIsHearts && res.openedOk && res.collapsedOk,
    JSON.stringify(res)
  );
  check(
    "HUD strip team name and onlineStateSig update after a solo team switch",
    !!res && res.changedAfterSwitch && res.sigChanged,
    JSON.stringify(res)
  );
}

async function giftInfoLineCases() {
  const res = w.eval(`(() => {
    try {
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      S.email = "tester@icstars.org";
      S.code = "CYCLE60";
      S.name = "GiftLineTester";
      S.type = "coop";
      S.spend = EP.Bots.typicalSpend("coop");
      newSession();
      G.start();

      const expectedLine = "Your gift goes to the stat they're glitching in, or else their lowest stat with room. If they can't use all of it, decline, or don't answer in time, your hearts come back.";
      const expectedTie = "Tie order for lowest stat: " + EP.Game.statTieOrderLabel() + ".";

      // Case 1: Kitchen panel locked (Intermission)
      S.step = 4;
      S.maxStep = 4;
      S.arrived = true;
      S.doorsDone = true;
      S.arr = "done";
      S.room = "kitchen";
      S.panel = "room";
      render();
      const lockedPanelTxt = (document.querySelector(".wpanel") || {}).textContent || "";

      // Case 2: Kitchen panel open (Open Floor)
      G.startNextRound();
      G.advance(); // openFloor
      S.step = 6;
      S.maxStep = 6;
      S.room = "kitchen";
      S.panel = "room";
      render();
      const openPanelTxt = (document.querySelector(".wpanel") || {}).textContent || "";

      // Case 3: Open Gift Window (V[8])
      G.advance(); // trial
      G.closeShelter();
      G.endTrial();
      G.skipAccusation(ME);
      G.endGlitchReport();
      G.advance(); // giftWindow
      S.step = 8;
      S.maxStep = 8;
      S.panel = false;
      render();
      const gwStageTxt = (document.querySelector("#stage") || {}).textContent || "";

      return {
        lockedOk: lockedPanelTxt.includes(expectedLine) && lockedPanelTxt.includes(expectedTie) && !/Independent/i.test(lockedPanelTxt),
        openOk: openPanelTxt.includes(expectedLine) && openPanelTxt.includes(expectedTie) && !/Independent/i.test(openPanelTxt),
        gwStep: G.step,
        gwOk: G.step === "giftWindow" && gwStageTxt.includes(expectedLine) && gwStageTxt.includes(expectedTie) && !/Independent/i.test(gwStageTxt),
      };
    } finally {
      elevTimers.forEach(clearTimeout);
      elevTimers = [];
      endSession();
      S = fresh();
      render();
    }
  })()`);

  check(
    "Kitchen panel (open and locked) shows exact GIFT_INFO_LINE and tie order without mentioning Independent refusal",
    !!res && res.lockedOk && res.openOk,
    JSON.stringify(res)
  );
  check(
    "Open Gift Window shows exact GIFT_INFO_LINE and tie order without mentioning Independent refusal",
    !!res && res.gwOk,
    JSON.stringify(res)
  );
}

async function netErrorPositionCases() {
  const res = w.eval(`(() => {
    let el = null;
    try {
      showNetError("That spot is blocked.");
      el = document.querySelector("#netErr");
      const hud = document.querySelector("#hud");
      const att = document.querySelector(".board-ov.att-ov");
      const cs = el ? getComputedStyle(el) : null;
      const hudCs = hud ? getComputedStyle(hud) : null;
      const attCs = att ? getComputedStyle(att) : null;
      return {
        shown: !!el && !el.hidden && el.textContent.includes("That spot is blocked."),
        pos: cs && cs.position,
        top: cs && cs.top,
        bottom: cs && cs.bottom,
        z: cs ? Number(cs.zIndex) : NaN,
        hudZ: hudCs ? Number(hudCs.zIndex) : NaN,
        attZ: attCs ? Number(attCs.zIndex) : NaN,
      };
    } finally {
      if (el) {
        clearTimeout(el._t);
        el.hidden = true;
        el.remove();
      }
    }
  })()`);

  check(
    "online error notice (#netErr) is fixed at top above HUD and below attendance",
    !!res && res.shown && res.pos === "fixed" && res.top === "16px" && res.bottom === "auto" &&
      Number.isFinite(res.z) && Number.isFinite(res.hudZ) && res.z > res.hudZ &&
      Number.isFinite(res.attZ) && res.z < res.attZ,
    JSON.stringify(res)
  );
}

w.addEventListener("load", async () => {
  try {
    w.EP.Rng.randomSeed = () => 2026;
    await sleep(300);
    $("#em").value = "tester@icstars.org"; $("#jc").value = "CYCLE60"; next(); await sleep(50);
    next(); await sleep(50);
    const nm = $("#nm"); nm.value = "Tester"; nm.dispatchEvent(new w.Event("input", { bubbles: true })); await sleep(50);
    next(); await sleep(50);
    await creation();
    if (process.env.SCREENS_ONLY === "level7") { log("only: Level 7 Graduation Gauntlet"); await level7GauntletCases(); await level7EndingCases(); throw null; }   // quick dev loop
    log("run 1");
    await level1(0);
    await fullscreen();
    $("#replay").click(); await sleep(50);
    log("replay pressed");
    await creation();
    log("run 2");
    await level1(12000);
    log("waiting 10 s more for any stale timer");
    await sleep(10000);
    $("#replay").click(); await sleep(50);
    await creation("contra");
    log("run 3: Contrarian, Breakout Room label");
    await breakoutLabel();
    log("run 4: full 7-level game");
    await fullSevenLevelGame();
    log("run 5: pages/vote-test.html");
    await voteTestPage();
    log("run 6: Mirror Step 6b lobby and crew reveal edge cases");
    await mirrorStep6bCases();
    log("run 7: Mirror Step 6c-1 Setup Crew frame, cables, and sound");
    await mirrorStep6c1Cases();
    log("run 8: Mirror Step 6c-2 mic, deck, Q&A, and wrap up");
    await mirrorStep6c2Cases();
    log("run 9: Mirror Step 6d Dance Crew rhythm lane");
    await mirrorStep6dCases();
    log("run 10: Mirror Step 6e trial result and Presentation Day Complete");
    await mirrorStep6eCases();
    log("run 11: Step 7 dev jump (Ctrl+Shift+1..7)");
    await devJumpCases();
    log("run 12: Step 8 Level 3 mid-trial save/reload and live-stage flows");
    await mirrorStep8Cases();
    log("run 13: Step 1 attendance injected clock and server-ready tick");
    await attendanceClockAndTickCases();
    log("run 14: Step 2 timer banner alignment, gift window auto-advance, and arrival clock");
    await timerBannerAndSyncCases();
    log("run 15: Step 3a Level 3 seeded lobby cursor, cables bag, and sound spikes/jitter");
    await mirrorStep3aSeedCases();
    log("run 16: Step 3b Level 3 Setup deadlines owned by SetupCrew and checked in Game.tick");
    await mirrorStep3bDeadlineCases();
    log("run 17: Step 4 Level 3 Dance Crew note chart, judging, miss deadlines, and idle gating");
    await mirrorStep4DanceCases();
    log("run 18: Step 5 Back lock, onGift hook, and timed steps wait for timer");
    await step5CleanupCases();
    log("run 19: Step 6 Split Brief Game pass-throughs and player-scoped view");
    await step6SplitBriefCleanupCases();
    log("run 20: Step 7 Level 6 writing/vote Game ownership and judgedView privacy");
    await step7JudgedCleanupCases();
    log("run 21: Step 8 draft-aware abilityLines, Round records, and player-scoped Game reads");
    await step8PlayerReadsCases();
    log("run 22: Step 9 anomalies saved on Player via Game");
    await step9AnomaliesCases();
    log("run 23: Step 10 rule checks in rules (V-14, V-21, V-34)");
    await step10RuleChecksCases();
    log("run 24: Step 11 scoring, shared standings places, and stat tie-order hints");
    await step11ScoringAndStandingsCases();
    log("run 25: Step 12 no SOP pile code, shelter tray order, protoNameStore, Bots.devBuild, and ghostHop cleanup");
    await step12CleanupCases();
    log("run 26: Ready Check popup, #runAuto, Level 7 Graduation, and popup cleanup");
    await readyCheckCases();
    log("run 27: Level 5 Blind Build screens (merged onto main)");
    await level5BlindBuildCases();
    log("run 28: Level 6 Bug Bash screen");
    await level6BugBashCases();
    log("run 28b: Level 1 Fallout Shelter screen");
    await level1ShelterCases();
    log("run 28c: Level 1 Fallout Shelter tap handle (L and T bags, all 4 turns)");
    await level1ShelterHandleCases();
    log("run 29: Step 2a team count, player look, non-pool roster/map, and Rook label");
    await step2aTeamCountCases();
    log("run 30: Step 2b team switch popup, gift auto-decline, A-17 live reads, and Stats Update copy");
    await step2bTeamSwitchCases();
    log("run 31: Level 7 previews (the Host, win and lose cutscenes)");
    await level7PreviewCases();
    log("run 30: Level 7 Graduation Gauntlet on the map (rooms, puzzles, choosers, JV, B, buzzer, ghosts)");
    await level7GauntletCases();
    log("run 31: Level 7 endings (Level 6 unlocks 7, win and lose cutscenes, ghosts, timeout, end screen)");
    await level7EndingCases();
    log("run 32: 2-team Fallout Shelter own floors, mid-trial save/load, and Ready Check");
    await shelterTwoTeamCases();
    log("run 33: Arrival tutorial and Level 1 Briefing attendance and Ready lines");
    await attendanceAndReadyCopyCases();
    log("run 34: Open Floor floating gift banner and Kitchen sent status");
    await openFloorGiftBannerCases();
    log("run 35: Online audit fixes (attendance L0, team switch sig, #restart online, S.type sync, activity throttle)");
    await onlineFixesNetCases();
    log("run 36: Display fixes (attendance wording, sabotage drain, gift expiry, gift banner)");
    await displayFixesCases();
    log("run 37: Attendance popup stacking order above Ready Check and step dialogs");
    await attendanceStackingCases();
    log("run 38: Attendance check-in bug fixes (items 1, 4, 5, 6, 7 - solo and online)");
    await attendanceCheckinBugFixesCases();
    log("run 39: HUD strip team name and solo team switch");
    await hudStripTeamCases();
    log("run 40: Gift info line on Kitchen panel and open Gift Window");
    await giftInfoLineCases();
    log("run 41: online error notice (#netErr) position above HUD");
    await netErrorPositionCases();
  } catch (e) { if (e !== null) errors.push(String(e.message || e)); }
  check("no console errors", !errors.length, errors.length ? [...new Set(errors)].join(" | ") : "none");
  console.log("");
  console.log(passed + " passed, " + (errors.length ? [...new Set(errors)].length : 0) + " failed");
  process.exit(errors.length ? 1 : 0);
});
