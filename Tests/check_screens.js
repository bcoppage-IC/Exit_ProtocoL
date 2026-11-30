/* Screen check: plays Level 1 in a fake browser (jsdom), then Level 2 (stand-in trial),
   Level 3 (Presentation Day: signal-grab lobby, the deal, then your crew's game),
   Level 4 (Geek Week SQL puzzles) and Level 5 (Blind Build: the client's hint bank or the
   builder's sliders, the change-of-mind popup, the result pages; the other role on a second seed),
   and confirms the gift window still closes on time with no console errors.
   The second run waits in the trial so the gift window overlaps the moment the
   first run's Stats Update timer (30 s) would have fired. Takes about 2 to 3 minutes.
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
/* Untimed one-click steps open the Ready Check popup: navNext opens it, #readyGo clicks Ready.
   Bots ready at once, so one click finishes the step in the solo test game. */
const ready = () => { const b = $("#readyGo"); if (b && !b.disabled) b.click(); };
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

async function creation(type = "coop") {
  $('[data-type="' + type + '"]').click(); await sleep(30);
  while (true) { const b = $$("[data-inc]").find(b => !b.disabled); if (!b) break; b.click(); await sleep(2); }
  next(); await sleep(50);
  for (let i = 0; i < 40 && !/Start Level 1/.test($("#navNext").textContent); i++) { next(); await sleep(200); }
}
async function level1(trialWait) {
  next(); await sleep(30);   // Start Level 1: ready check opens
  check("ready check popup shows, bots already ready", !!$("#readyPop") && !$("#readyPop").hidden && /Waiting for players: 15\/16/.test($("#readyCt").textContent), $("#readyCt") ? $("#readyCt").textContent : "no popup");
  ready(); await sleep(50);   // > briefing
  next(); ready(); await sleep(50);   // > open floor (ready check)
  next(); await sleep(50);   // > trial
  if (trialWait) { log("waiting " + trialWait / 1000 + " s in the trial"); await sleep(trialWait); }
  for (let i = 0; i < 6; i++) { const c = $("[data-pile]"); if (c) { c.click(); await sleep(5); } }
  $("#check").click(); await sleep(50);
  next(); ready(); await sleep(50);   // All-hands (ready check) > glitch report
  $("#skipAcc").click(); await sleep(50);
  log("gift window open, timer " + ($("#tmr") ? $("#tmr").textContent : "?"));
  const start = Date.now();
  for (let i = 0; i < 40 && $("#navNext").disabled; i++) await sleep(1000);
  const secs = (Date.now() - start) / 1000;
  check("gift window closed on time (about 30 s)", !$("#navNext").disabled && secs < 35, secs.toFixed(0) + " s");
  next(); await sleep(50);   // > stats update
  for (let i = 0; i < 20; i++) { const b = $$("[data-pinc]").find(b => !b.disabled); if (!b) break; b.click(); await sleep(5); }
  next(); await sleep(50);   // lock in
  check("points locked, Level 2 unlocked", /Start Level 2/.test($("#navNext").textContent), $("#navNext").textContent);
}

/* Level 2 (stand-in trial) and Level 3 (Presentation Day: lobby, setup, dance), fast-forwarding the gift window
   through the page clock instead of waiting 30 s. */
async function level2() {
  next(); ready(); await sleep(50);   // start Level 2 (ready check) > briefing
  check("Level 2 briefing shows", /Sprint 1/.test($("#stage").innerHTML));
  next(); ready(); await sleep(50);   // > open floor (ready check)
  next(); await sleep(50);   // > trial
  check("Level 2 stand-in trial shows", /Run the trial/.test($("#stage").innerHTML));
  $("#runTrial").click(); ready(); await sleep(50);   // run the trial (ready check)
  check("Level 2 trial scored", /Score \d of 7/.test($("#stage").innerHTML));
  next(); ready(); await sleep(50);   // All-hands (ready check) > glitch report
  $("#skipAcc").click(); await sleep(50);
  w.eval("G.closeTimer(); render()"); await sleep(50);   // gift window closes now, then redraw
  next(); await sleep(50);   // > stats update
  for (let i = 0; i < 20; i++) { const b = $$("[data-pinc]").find(b => !b.disabled); if (!b) break; b.click(); await sleep(5); }
  next(); await sleep(50);   // lock in
  check("points locked, Level 3 unlocked", /Start Level 3/.test($("#navNext").textContent), $("#navNext").textContent);
}
async function level3() {
  next(); ready(); await sleep(50);   // start Level 3 (ready check) > briefing
  check("Level 3 briefing shows", /Presentation Day/.test($("#stage").innerHTML));
  next(); ready(); await sleep(50);   // > open floor (ready check)
  next(); await sleep(50);   // > trial
  check("PRESENTATION DAY shows", /PRESENTATION DAY/.test($("#stage").innerHTML));
  // Connect-the-team minigame: grab each signal in the green band before the doors close
  const nLogin = $$("[data-login]").length;
  check("lobby has the whole team", nLogin === w.eval("MYTEAM.members.length"), nLogin + " tiles, " + w.eval("MYTEAM.members.length") + " members");
  check("lobby says it is a game", /not a real login/.test($("#stage").innerHTML));
  check("doors countdown shows", !!$("#lobbyCd"));
  // one deliberate miss: click member 0 while the sweep is clearly outside the band
  let missed = false;
  for (let i = 0; i < 80 && !missed; i++) {
    const st = w.eval("({p:S.mirror.login[0].pos,z:S.mirror.login[0].zone,in:S.mirror.login[0].in})");
    if (!st.in && (st.p < st.z - 10 || st.p > st.z + 30)) { $(`[data-login="0"]`).click(); await sleep(10); missed = !w.eval("S.mirror.login[0].in") && /lost the signal/.test($("#stage").innerHTML); }
    else await sleep(40);
  }
  check("a missed grab wobbles the connection", missed);
  // grab every teammate in parallel, clicking whoever is in the green (like a player would)
  const t0 = Date.now();
  while (!w.eval("S.mirror.login.every(x=>x.in)") && Date.now() - t0 < 25000) {
    const hot = w.eval("S.mirror.login.map((x,i)=>({i,hot:!x.in&&x.pos>=x.zone+1&&x.pos<=x.zone+13})).filter(o=>o.hot).map(o=>o.i)");
    for (const i of hot) { const b = $(`[data-login="${i}"]`); if (b) b.click(); await sleep(5); }
    await sleep(30);
  }
  check("whole team is in the call", w.eval("S.mirror.login.every(x=>x.in)"));
  check("crew reveal shows before showtime", /CREW LOCKED/.test($("#stage").innerHTML) && /You drew/.test($("#stage").innerHTML));
  // the deal is random: sample fresh draws, then pin you to setup for this pass
  const draws = w.eval("Array.from({length:14},()=>{S.mirror.roles=null;return mirRoles().hype.map(p=>p.name).join('|')})");
  check("the deal is actually random", new Set(draws).size > 1, [...new Set(draws)].join(" vs "));
  w.eval("const mt=MYTEAM.mates(ME); S.mirror.roles={crew:[ME,mt[0]],hype:mt.slice(1)}");
  for (let i = 0; i < 30 && w.eval("S.mirror.phase") !== 1; i++) await sleep(100);   // the one-second reveal
  check("you are on setup this run", w.eval("meOnSetup()") === true);
  check("even split, majority on setup", w.eval("mirRoles().crew.length") === Math.ceil(w.eval("MYTEAM.members.length") / 2), w.eval("mirRoles().crew.length") + " of " + w.eval("MYTEAM.members.length"));
  check("crews partition the call", w.eval("mirRoles().crew.concat(mirRoles().hype).length") === nLogin);
  check("choreography is a random run", w.eval("S.mirror.seq.length") >= 32 && w.eval("S.mirror.seq.some((d,i)=>i>0&&d!==S.mirror.seq[0])"));
  check("attention meter shows", !!$("#attnPct"));
  check("dance cam shows the dance crew", $$("[data-dancer]").length === w.eval("mirRoles().hype.length"), $$("[data-dancer]").length + " dancers, hype " + w.eval("mirRoles().hype.length"));
  // patch the rack: one deliberate spark (click a machine with no matching cable in the frame), then plug for real
  let sparked = false;
  for (let i = 0; i < 60 && !sparked; i++) {
    const tgt = w.eval(`(()=>{const m=S.mirror;
      for(const t of MIR_TEAMS){if(m.links[t.id])continue;
        const near=m.rack.some(c=>!c.j&&c.type===t.port&&Math.abs(m.t-(c.t0+MIR_PLUG_TRAVEL))<=2);
        if(!near)return t.id}
      return null})()`);
    if (tgt) { $(`[data-mteam="${tgt}"]`).click(); await sleep(10); sparked = /Spark/.test($("#stage").innerHTML); }
    else await sleep(100);
  }
  check("a wrong plug sparks", sparked);
  const tRack = Date.now();
  while (w.eval("MIR_TEAMS.some(t=>!S.mirror.links[t.id])") && Date.now() - tRack < 40000) {
    const hit = w.eval(`(()=>{const m=S.mirror;
      let best=null,bd=99;
      for(const c of m.rack){if(c.j)continue;const t=MIR_TEAMS.find(x=>!m.links[x.id]&&x.port===c.type);if(!t)continue;
        const d=Math.abs(m.t-(c.t0+MIR_PLUG_TRAVEL));if(d<bd){bd=d;best=t.id}}
      return bd<=1?best:null})()`);
    if (hit) { $(`[data-mteam="${hit}"]`).click(); await sleep(10); }
    else await sleep(120);
  }
  check("all four teams connected", $$("[data-mteam].on").length === 4, $$("[data-mteam].on").length);
  // sound hold: slam it to feedback first, then steer it into the green and hold 3 seconds
  for (let i = 0; i < 6; i++) { $('[data-gain="10"]').click(); await sleep(5); }
  let reset = false;   // overshoot feeds back on the spot, then the level mean-reverts around 45
  for (let i = 0; i < 10 && !reset; i++) { await sleep(100); reset = w.eval("S.mirror.sound") < 60 && w.eval("S.mirror.hold") === 0 && !w.eval("S.mirror.soundOk"); }
  check("feedback resets the sound level", reset, w.eval("S.mirror.sound"));
  let locked = false;
  for (let i = 0; i < 140 && !locked; i++) {
    const s = w.eval("S.mirror.sound");
    if (s > 85) $('[data-gain="-10"]').click();
    else if (s < 78) $(s < 68 ? '[data-gain="10"]' : '[data-gain="5"]').click();
    await sleep(260);
    locked = w.eval("S.mirror.soundOk");
  }
  check("sound held steady and locked", locked, "sound " + w.eval("S.mirror.sound") + ", hold " + w.eval("S.mirror.hold"));
  // mic memory: wait out the flash, one wrong tap, then three rounds from memory
  for (let i = 0; i < 60 && w.eval("S.mirror.t<S.mirror.micHideAt"); i++) await sleep(100);
  const seq0 = w.eval("S.mirror.micSeq.slice()");
  const wrongMic = [1, 2, 3, 4].find(n => n !== seq0[0]);
  $(`[data-mic="${wrongMic}"]`).click(); await sleep(10);
  check("a wrong mic restarts the count", w.eval("S.mirror.micIdx") === 0 && /squeal/i.test($("#stage").innerHTML));
  for (let round = 0; round < 3 && !w.eval("S.mirror.micOk"); round++) {
    for (let i = 0; i < 60 && w.eval("S.mirror.t<S.mirror.micHideAt"); i++) await sleep(100);
    const seq = w.eval("S.mirror.micSeq.slice()");
    for (const n of seq) { $(`[data-mic="${n}"]`).click(); await sleep(30); }
    await sleep(30);
  }
  check("mic check complete, three rounds", w.eval("S.mirror.micOk") === true && w.eval("S.mirror.micRound") === 2);
  // the drive reshuffles on its own, then grab the signed deck between shuffles
  const order0 = w.eval("S.mirror.fileOrder.join(',')");
  let reshuffled = false;
  for (let i = 0; i < 20 && !reshuffled; i++) { await sleep(250); reshuffled = w.eval("S.mirror.fileOrder.join(',')") !== order0; }
  check("the drive reshuffles on its own", reshuffled, order0 + " -> " + w.eval("S.mirror.fileOrder.join(',')"));
  const before = $("#attnPct").textContent;
  $$("[data-file]").find(b => !b.disabled && !/v3_CLIENT_SIGNED/.test(b.textContent)).click(); await sleep(10);   // wrong file on purpose
  $$("[data-file]").find(b => /v3_CLIENT_SIGNED/.test(b.textContent)).click(); await sleep(10);
  check("a wrong file drained attention", $("#attnPct").textContent !== before, before + " -> " + $("#attnPct").textContent);
  check("deck up, rapid-fire Q&A open", $$("[data-qa]").length === 3 && !!$("#qaCd"), $$("[data-qa]").length);
  w.eval("S.mirror.qaDeadline=S.mirror.t+1"); await sleep(600);   // force a timeout on question one
  check("hesitating on a question costs attention", /hesitate/i.test($("#stage").innerHTML) && w.eval("S.mirror.qaIdx") === 1);
  for (let qi = 0; qi < 2; qi++) {   // answer the rest inside the window
    const okIdx = w.eval("MIR_QA[S.mirror.qaIdx].ok");
    $$("[data-qa]")[okIdx].click(); await sleep(30);
  }
  check("all three questions closed", w.eval("S.mirror.qaIdx") >= 3);
  $("#wrapUp").click(); await sleep(50);
  check("presentation scored", /Score \d of 7/.test($("#stage").innerHTML));
  next(); ready(); await sleep(50);   // All-hands (ready check) > glitch report
  $("#skipAcc").click(); await sleep(50);
  w.eval("G.closeTimer(); render()"); await sleep(50);
  next(); await sleep(50);   // > stats update
  for (let i = 0; i < 20; i++) { const b = $$("[data-pinc]").find(b => !b.disabled); if (!b) break; b.click(); await sleep(5); }
  next(); await sleep(50);   // lock in
  check("points locked, Level 4 unlocked", /Start Level 4/.test($("#navNext").textContent), $("#navNext").textContent);
}

/* Level 4 (Geek Week): fill each SQL query with the right keywords. A wrong Check costs a mistake,
   the trial closes when the timer runs out. Level 5 unlocks. */
async function level4() {
  next(); ready(); await sleep(50);   // start Level 4 (ready check) > briefing
  check("Level 4 briefing shows", /Geek Week/.test($("#stage").innerHTML));
  next(); ready(); await sleep(50);   // > open floor (ready check)
  next(); await sleep(50);   // > trial (the Geek Week timer starts)
  check("Geek Week puzzle UI shows task, query, tile bank, Check, and timer", !!$("#gwTask") && $("#gwTask").textContent.length > 10 && !!$("#gwQuery") && !!$("#gwBank") && !!$("#gwCheck") && !!$("#gwTmr"));
  // a wrong Check: blank 0 gets a tile outside its accept list, so the answer is always wrong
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
  check("a wrong Check adds one mistake and stays on the puzzle", gwWrong.mistakes === 1 && gwWrong.samePuzzle && /mistake/i.test(gwWrong.mark), JSON.stringify(gwWrong));
  check("focus never lands on Check after an action", gwWrong.focusSafe);
  // tap a tile, tap the filled blank to send it back, then Backspace clears it again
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
  check("tap-to-fill, tap-to-return, and Backspace-to-clear all work",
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
  check("Skip moves on with no solve and no mistake",
    gwSkip.moved && gwSkip.solved && gwSkip.mistakes && gwSkip.skips && gwSkip.focusSafe && gwSkip.taskShown, JSON.stringify(gwSkip));
  // solve two puzzles through the screen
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
  check("solving through the screen advances the solved count", gwSolvedOk);
  w.eval("G.closeTimer(); render()"); await sleep(50);   // the Geek Week timer runs out: trial closes
  check("Geek Week result shows", /Team (WIN|LOSS)\. Score \d+ of \d+/.test($("#stage").innerHTML));
  next(); ready(); await sleep(50);   // All-hands (ready check) > glitch report
  $("#skipAcc").click(); await sleep(50);
  w.eval("G.closeTimer(); render()"); await sleep(50);   // gift window closes now, then redraw
  next(); await sleep(50);   // > stats update
  for (let i = 0; i < 20; i++) { const b = $$("[data-pinc]").find(b => !b.disabled); if (!b) break; b.click(); await sleep(5); }
  next(); await sleep(50);   // lock in
  check("points locked, Level 5 unlocked", /Start Level 5/.test($("#navNext").textContent), $("#navNext").textContent);
}


/* Level 5 (Blind Build): the client watches the team page and sends distance-word hints;
   builders tune their own section's sliders blind. At 90 s the client changes their mind
   (fast-forwarded here through the game clock). The human's role depends on the seed;
   bbOtherRole covers the other one on a fresh seed. Level 6 stays locked. */
async function bbAsClient() {
  check("client screen: both page previews show", !!$("#bbPageTarget") && !!$("#bbPageLive"));
  check("client screen: match meter shows", !!$("#bbMatchFill") && /^\d+%$/.test($("#bbMatchPct").textContent), $("#bbMatchPct") ? $("#bbMatchPct").textContent : "none");
  check("client screen: hint bank shows, no sliders", !!$("#bbSend") && $$("[data-bb-sec]").length >= 2 && $$("[data-bb-set]").length === 3 && $$("[data-bb-slider]").length === 0);
  $$("[data-bb-sec]")[0].click(); await sleep(30);
  $$("[data-bb-set]")[1].click(); await sleep(30);
  $("[data-bb-trend]").click(); await sleep(30);
  check("client screen: trend toggle switches on", $("[data-bb-trend]").getAttribute("aria-pressed") === "true", $("[data-bb-trend]").getAttribute("aria-pressed") || "none");
  const before = w.eval("G.blindBuildView(ME).feed.length");
  $("#bbSend").click(); await sleep(80);
  const after = w.eval("G.blindBuildView(ME)");
  check("a sent hint reaches Game and lands in the feed", after.feed.length === before + 1, before + " -> " + after.feed.length);
  check("the feed row reads Section · Setting: word", /\w+ · \w+: (correct|very close|close|off|far|way off)( · (closer|further|steady))?/.test($("#bbFeed").textContent), $("#bbFeed").textContent.trim().slice(0, 50));
  check("Send is disabled during the cooldown, seconds left shown", $("#bbSend").disabled && /Send again in \d+s/.test($("#bbSend").textContent), $("#bbSend").textContent);
  check("focus stays in the hint bank after sending", d.activeElement && !!d.activeElement.closest(".bb-bank"), d.activeElement ? String(d.activeElement.className) : "none");
}
async function bbAsBuilder() {
  const own = w.eval("G.blindBuildView(ME).section.id");
  check("builder screen: one live preview, own section marked", !!$("#bbPageLive") && !!$(".bb-sec.bb-own") && $(".bb-sec.bb-own").dataset.bbSecview === own, own);
  check("builder screen: never targets or a meter", !$("#bbPageTarget") && !$("#bbMatchFill") && !/Client's design/.test($("#stage").innerHTML));
  const ownLabel = own[0].toUpperCase() + own.slice(1);
  check("builder screen: exactly three labeled sliders, own section only",
    $$("[data-bb-slider]").length === 3 && $$("[data-bb-slider]").every(sl => (sl.getAttribute("aria-label") || "").indexOf(ownLabel + " ") === 0 && !!sl.getAttribute("aria-valuetext")),
    $$("[data-bb-slider]").map(sl => sl.getAttribute("aria-label")).join(" | "));
  const sl = $$("[data-bb-slider]")[0], setting = sl.dataset.bbSlider;
  const from = w.eval("G.blindBuildView(ME).values." + own + "." + setting);
  const to = from > 60 ? from - 25 : from + 25;
  sl.value = to;
  sl.dispatchEvent(new w.Event("input", { bubbles: true })); await sleep(30);
  sl.dispatchEvent(new w.Event("change", { bubbles: true })); await sleep(60);
  const now = w.eval("G.blindBuildView(ME).values." + own + "." + setting);
  check("a slider release reaches Game", now === to, from + " -> " + now + " (wanted " + to + ")");
  check("builder screen: team feed shows", !!$("#bbFeed"));
  const al = $("[data-bb-slider=align]");
  check("builder screen: Alignment slider labeled like 'Header Alignment slider'", !!al && al.getAttribute("aria-label") === ownLabel + " Alignment slider" && /Alignment/.test(al.closest(".bb-slrow").textContent), al ? al.getAttribute("aria-label") : "none");
  const alignAt = async v => {
    al.value = v;
    al.dispatchEvent(new w.Event("input", { bubbles: true })); await sleep(20);
    al.dispatchEvent(new w.Event("change", { bubbles: true })); await sleep(40);
    return $(".bb-sec.bb-own").style.getPropertyValue("--bb-align").trim();
  };
  const leftEnd = await alignAt(0), mid = await alignAt(125), rightEnd = await alignAt(250);
  check("Alignment: 0 is flush left, 125 centered, 250 flush right", leftEnd === "0.00" && mid === "50.00" && rightEnd === "100.00", [leftEnd, mid, rightEnd].join(" / "));
  const gameVal = () => w.eval("G.blindBuildView(ME).values." + own + ".align");
  check("builder sliders step by 1", $$("[data-bb-slider]").every(s => s.getAttribute("step") === "1"));
  // One arrow key press: the browser moves the value by 1 and fires input; the key release sends it.
  al.value = 101; al.dispatchEvent(new w.Event("input", { bubbles: true })); await sleep(10);
  al.value = 102; al.dispatchEvent(new w.Event("input", { bubbles: true }));   // inside the 250 ms throttle
  al.dispatchEvent(new w.KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true })); await sleep(20);
  check("a key release sends the final value at once (not lost to the throttle)", gameVal() === 102, gameVal());
  // A fast drag that ends with no change event: the trailing send still delivers the last value.
  al.value = 110; al.dispatchEvent(new w.Event("input", { bubbles: true })); await sleep(10);
  al.value = 117; al.dispatchEvent(new w.Event("input", { bubbles: true })); await sleep(10);
  const mid2 = gameVal();
  await sleep(350);
  check("a throttled drag still sends its last value", gameVal() === 117, mid2 + " -> " + gameVal());
  al.dispatchEvent(new w.Event("change", { bubbles: true })); await sleep(30);
}
async function level5() {
  next(); ready(); await sleep(50);   // start Level 5 (ready check) > briefing
  check("Level 5 briefing shows", /Blind Build/.test($("#stage").innerHTML) && /Signal needs its landing page today/.test($("#stage").innerHTML));
  next(); ready(); await sleep(50);   // > open floor (ready check)
  next(); await sleep(50);   // > trial (the Blind Build timer starts)
  const role = w.eval("G.blindBuildView(ME).role");
  check("Blind Build deals you a role", role === "client" || role === "builder", role);
  check("the timer shows in the trial", !!$("#bbTmr") && /^\d+:\d\d$/.test($("#bbTmr").textContent), $("#bbTmr") ? $("#bbTmr").textContent : "none");
  if (role === "client") await bbAsClient(); else await bbAsBuilder();
  const secs = $$("#bbPageLive .bb-sec");
  check("live page: every section has a text block, an alignment and a height, no text-size style",
    secs.length >= 2 && secs.every(s => !!s.querySelector(".bb-secbody") && s.style.getPropertyValue("--bb-align") !== "" && s.style.minHeight !== "" && s.style.fontSize === ""),
    secs.map(s => s.getAttribute("style")).join(" | ").slice(0, 120));
  w.eval("G.tick(G.round.trial.endsAt - 55000)");   // tick at start + 95 s: past the 90 s change of mind, the game clock untouched
  let popup = false;
  for (let i = 0; i < 20 && !popup; i++) { await sleep(150); popup = !!$(".bb-twist"); }
  check("the twist popup shows after the change of mind", popup);
  if (popup) {
    const txt = $(".bb-twist").textContent;
    check("the twist popup says the client changed their mind", /Client changed their mind/.test(txt), txt.trim().slice(0, 60));
    check("the twist popup names no section or setting", !/header|hero|form|footer|color|align|font|size/i.test(txt), txt.trim().slice(0, 60));
    await sleep(600);
    check("the twist popup shows once", $$(".bb-twist").length === 1, $$(".bb-twist").length);
    $("#bbTwistOk").click(); await sleep(100);
    check("the twist popup closes on the button", $$(".bb-twist").length === 0);
  }
  w.eval("G.closeTimer(); render()"); await sleep(80);   // the Blind Build timer runs out: trial closes
  const res = $("#stage").innerHTML;
  check("Blind Build result shows a rounded score and the ranking", /Team (WIN|LOSS)\. Score \d+ of 100/.test(res) && $$("#stage table.levels tbody tr").length === 4, $$("#stage table.levels tbody tr").length + " rows");
  check("Blind Build result says tied teams share a place", /Tied teams share a place/.test(res));
  check("Blind Build result shows the final page next to the design", /Client's design/.test(res) && /Your team's page/.test(res) && $$("#stage .bb-resultpages .bb-page").length === 2);
  next(); ready(); await sleep(50);   // All-hands (ready check) > glitch report
  $("#skipAcc").click(); await sleep(50);
  w.eval("G.closeTimer(); render()"); await sleep(50);   // gift window closes now, then redraw
  next(); await sleep(50);   // > stats update
  for (let i = 0; i < 20; i++) { const b = $$("[data-pinc]").find(b => !b.disabled); if (!b) break; b.click(); await sleep(5); }
  next(); await sleep(50);   // lock in
  check("points locked, Level 6 stays locked", /Level 6 locked/.test($("#navNext").textContent), $("#navNext").textContent);
  return role;
}

/* Close the Blind Build trial and walk the round to its end (glitch report, gift window,
   stats update, lock in), so the screen is back at Stats Update with the replay button. */
async function bbFinishRound() {
  w.eval("G.closeTimer(); render()"); await sleep(60);   // close the Blind Build trial
  next(); ready(); await sleep(50);   // All-hands (ready check) > glitch report
  $("#skipAcc").click(); await sleep(50);
  w.eval("G.closeTimer(); render()"); await sleep(50);   // gift window closes now, then redraw
  next(); await sleep(50);   // > stats update
  for (let i = 0; i < 20; i++) { const b = $$("[data-pinc]").find(b => !b.disabled); if (!b) break; b.click(); await sleep(5); }
  next(); await sleep(50);   // lock in
}
/* The human's Blind Build role depends on the seed. Replay on fresh seeds and dev jump back to
   Level 5 until the other role shows, then check its screen shape. If the rolls never flip,
   mount the screen against a stub view of the other role. */
async function bbOtherRole(firstRole) {
  const want = firstRole === "client" ? "builder" : "client";
  for (let attempt = 0; attempt < 8; attempt++) {
    $("#replay").click(); await sleep(50);
    await creation();
    w.eval("devJump(5)"); await sleep(300);
    next(); ready(); await sleep(60);   // briefing > open floor (ready check)
    next(); await sleep(60);   // > trial
    const role = w.eval("G.blindBuildView(ME) && G.blindBuildView(ME).role");
    if (role !== want) { await bbFinishRound(); continue; }
    check("second seed: the other role shows (" + want + ")", true, "attempt " + (attempt + 1));
    if (want === "client") {
      check("other role screen: hint bank and meter, no sliders",
        !!$("#bbSend") && !!$("#bbMatchFill") && $$("[data-bb-slider]").length === 0 && $$("[data-bb-sec]").length >= 2);
    } else {
      const own = w.eval("G.blindBuildView(ME).section.id");
      check("other role screen: three sliders, no meter or targets",
        $$("[data-bb-slider]").length === 3 && !$("#bbMatchFill") && !$("#bbPageTarget") && !!own, own);
    }
    await bbFinishRound();
    return;
  }
  const stubOk = w.eval(`(() => {
    const values = { header: { color: 50, align: 50, size: 50 } };
    const base = { done: false, kind: "blindBuild", level: 5, secondsLeft: 120, timeSeconds: 150, maxScore: 100,
      teamWon: false, winnersCount: 0, ranking: null, mine: null, values, feed: [], twist: false };
    const want = ${JSON.stringify(want)};
    const view = want === "client"
      ? Object.assign({}, base, { role: "client", targets: { header: { color: 20, align: 80, size: 35 } }, cooldownLeft: 0, meter: 50 })
      : Object.assign({}, base, { role: "builder", section: { id: "header", settings: ["color", "align", "size"] } });
    const G2 = { level: 5, blindBuildView: () => view, blindBuildSetSlider: () => ({ ok: true }), blindBuildSendHint: () => ({ ok: true }) };
    const scr = BlindBuildView.screen({ game: G2, me: {}, state: {}, onRender: () => {}, header: () => "", costHint: () => "" });
    const div = document.createElement("div"); div.innerHTML = scr.html; document.body.appendChild(div);
    const found = want === "client"
      ? !!(div.querySelector("#bbSend") && div.querySelector("#bbMatchFill") && !div.querySelector("[data-bb-slider]"))
      : div.querySelectorAll("[data-bb-slider]").length === 3 && !div.querySelector("#bbMatchFill") && !div.querySelector("#bbPageTarget");
    div.remove();
    return found;
  })()`);
  check("other role screen verified on a stub view (" + want + ", seeds never flipped)", stubOk);
  await bbFinishRound();
}

/* Run 4: Level 3 again, this time with you dealt onto the dance crew.
   The rhythm lane is your game; the setup crew works the deck on its own and wraps the trial itself. */
async function danceCrew() {
  w.eval("devJump(3)"); await sleep(250);
  next(); ready(); await sleep(80);   // briefing > open floor (ready check)
  next(); await sleep(80);   // > trial (lobby)
  w.eval("const mt=MYTEAM.mates(ME); S.mirror.roles={crew:mt.slice(0,2),hype:[ME,mt[2]]}");   // pin the deal: you dance
  const t0 = Date.now();   // connect everyone, parallel grabs
  while (!w.eval("S.mirror.login.every(x=>x.in)") && Date.now() - t0 < 25000) {
    const hot = w.eval("S.mirror.login.map((x,i)=>({i,hot:!x.in&&x.pos>=x.zone+1&&x.pos<=x.zone+13})).filter(o=>o.hot).map(o=>o.i)");
    for (const i of hot) { const b = $(`[data-login="${i}"]`); if (b) b.click(); await sleep(5); }
    await sleep(30);
  }
  check("dance run: whole team is in the call", w.eval("S.mirror.login.every(x=>x.in)"));
  for (let i = 0; i < 30 && w.eval("S.mirror.phase") !== 1; i++) await sleep(100);
  check("dance run: you drew the dance crew", w.eval("meOnSetup()") === false && /dance crew/i.test($("#stage").innerHTML));
  check("dance run: rhythm lane shows", !!$("#lane"));
  check("dance run: setup status shows", $$(".bstep").length >= 5, $$(".bstep").length + " steps");
  let hit = false;   // catch a note inside the perfect window
  for (let i = 0; i < 80 && !hit; i++) {
    const n = w.eval("(()=>{const m=S.mirror;for(const n of m.notes){if(!n.j&&Math.abs(m.t-(n.t0+MIR_TRAVEL))<=1)return {d:n.d}}return null})()");
    if (n) {
      const key = { left: "ArrowLeft", up: "ArrowUp", right: "ArrowRight", down: "ArrowDown" }[n.d];
      const before = w.eval("S.mirror.danceBoost");
      w.eval(`window.dispatchEvent(new KeyboardEvent("keydown",{key:"${key}"}))`);
      await sleep(10);
      hit = w.eval("S.mirror.combo") >= 1 && w.eval("S.mirror.danceBoost") > before;
    } else await sleep(60);
  }
  check("dance run: a note hit lands for a boost", hit);
  let stray = false;   // a press with no note to hit costs you
  for (let i = 0; i < 80 && !stray; i++) {
    const free = w.eval("(()=>{const m=S.mirror;const dirs=['left','up','right','down'];return dirs.find(d=>!m.notes.some(n=>!n.j&&n.d===d&&Math.abs(m.t-(n.t0+MIR_TRAVEL))<=2))||null})()");
    if (free) {
      const key = { left: "ArrowLeft", up: "ArrowUp", right: "ArrowRight", down: "ArrowDown" }[free];
      const penBefore = w.eval("S.mirror.pen");
      w.eval(`window.dispatchEvent(new KeyboardEvent("keydown",{key:"${key}"}))`);
      await sleep(10);
      stray = w.eval("S.mirror.combo") === 0 && w.eval("S.mirror.pen") > penBefore;
    } else await sleep(60);
  }
  check("dance run: a stray press costs attention", stray);
  let progressed = false;   // the setup crew works on its own schedule
  for (let i = 0; i < 60 && !progressed; i++) { await sleep(300); progressed = w.eval("S.mirror.bsetup") >= 2; }
  check("dance run: the setup crew works on its own", progressed, "bsetup " + w.eval("S.mirror.bsetup"));
  let wrapped = false;   // the trial wraps itself and scores
  for (let i = 0; i < 160 && !wrapped; i++) { await sleep(300); wrapped = w.eval("sopDone()"); }
  check("dance run: the trial wraps and scores", wrapped && /Score \d of 7/.test($("#stage").innerHTML), wrapped ? "" : "never wrapped");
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
  next(); ready(); await sleep(50);   // Start Level 1 (ready check) > briefing
  next(); ready(); await sleep(100);  // > open floor (ready check, map)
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

w.addEventListener("load", async () => {
  try {
    await sleep(300);
    $("#em").value = "tester@icstars.org"; $("#jc").value = "CYCLE60"; next(); await sleep(50);
    next(); await sleep(50);
    const nm = $("#nm"); nm.value = "Tester"; nm.dispatchEvent(new w.Event("input", { bubbles: true })); await sleep(50);
    next(); await sleep(50);
    await creation();
    log("run 1");
    await level1(0);
    await level2();
    await level3();
    await level4();
    const bbRole = await level5();
    await bbOtherRole(bbRole);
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
    log("run 4: Level 3, dealt onto the dance crew");
    await danceCrew();
  } catch (e) { errors.push(String(e.message || e)); }
  check("no console errors", !errors.length, errors.length ? [...new Set(errors)].join(" | ") : "none");
  console.log("");
  console.log(passed + " passed, " + (errors.length ? [...new Set(errors)].length : 0) + " failed");
  process.exit(errors.length ? 1 : 0);
});
