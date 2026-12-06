/* M4 checks: Base44 game actor (base44/actors/game/server.js + entry.ts + rules.bundle.js).
   Run from the repo folder:  node Tests/check_actor.js
   Pass/fail check (no snapshot file). Registered in tools/baseline.js. */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { pathToFileURL } = require("url");

const ROOT = path.join(__dirname, "..");

let pass = 0, fail = 0;
function ok(name, cond, info) {
  console.log((cond ? "PASS  " : "FAIL  ") + name + (info !== undefined ? "  -> " + info : ""));
  cond ? pass++ : fail++;
}

function createFakeHost(initialNow = 100000) {
  let now = initialNow;
  const store = new Map();
  const storage = {
    async get(k) { return store.has(k) ? JSON.parse(JSON.stringify(store.get(k))) : undefined; },
    async put(k, v) { store.set(k, JSON.parse(JSON.stringify(v))); },
    async delete(k) { store.delete(k); },
    async deleteAll() { store.clear(); },
  };
  const broadcasts = [];
  const connections = new Set();
  const scheduled = new Map();
  const logs = [];

  function makeConn(userId) {
    const sent = [];
    let rejected = null;
    const conn = {
      id: "conn-" + userId + "-" + Math.random().toString(16).slice(2, 6),
      identity: userId ? { type: "authenticated", userId } : { type: "anonymous" },
      sent,
      get rejected() { return rejected; },
      send(msg) { sent.push(msg); },
      reject(code, reason) { rejected = { code, reason }; },
    };
    return conn;
  }

  const hostOpts = {
    storage,
    broadcast(msg) {
      broadcasts.push(msg);
      for (const c of connections) c.send(msg);
    },
    getConnections() { return [...connections]; },
    async schedule(key, at) { scheduled.set(key, at); },
    async cancelSchedule(key) { scheduled.delete(key); },
    now: () => now,
    seed: 12345,
    log: msg => logs.push(msg),
  };

  return {
    store,
    storage,
    broadcasts,
    connections,
    scheduled,
    logs,
    makeConn,
    hostOpts,
    getNow: () => now,
    setNow: v => { now = v; },
    advanceBy: ms => { now += ms; },
  };
}

async function main() {
  const actorDir = path.join(ROOT, "base44", "actors", "game");
  const entryPath = path.join(actorDir, "entry.ts");
  const serverPath = path.join(actorDir, "server.js");
  const bundlePath = path.join(actorDir, "rules.bundle.js");

  ok(
    "actor files exist (entry.ts, server.js, rules.bundle.js)",
    fs.existsSync(entryPath) && fs.existsSync(serverPath) && fs.existsSync(bundlePath)
  );

  const entrySrc = fs.readFileSync(entryPath, "utf8");
  ok(
    "entry.ts extends Actor and wires all lifecycle handlers",
    entrySrc.includes("base44:runtime/actors") &&
      /export\s+default\s+class\s+\w+\s+extends\s+Actor/.test(entrySrc) &&
      ["handleConnect", "handleMessage", "handleTick", "handleWake", "handleStart", "shouldTick"].every(h => entrySrc.includes(h))
  );

  const mod = await import(pathToFileURL(serverPath).href);
  const { GameServer, LOBBY_DURATION_MS, WAKE_LOBBY_KEY, WAKE_GAME_KEY, REFUSED_METHODS } = mod;

  ok(
    "EP rules bundle loads onto globalThis.EP",
    !!(globalThis.EP && globalThis.EP.Game && globalThis.EP.Bots && globalThis.EP.Team && globalThis.EP.Player)
  );

  const host = createFakeHost(100000);
  const server = new GameServer(host.hostOpts);
  await server.handleStart();

  // 1. Two players connect and send hello
  const alice = host.makeConn("u-alice");
  const bob = host.makeConn("u-bob");
  host.connections.add(alice);
  await server.handleConnect(alice);
  await server.handleMessage(alice, { t: "hello", name: "Alice" });

  host.advanceBy(1000);
  host.connections.add(bob);
  await server.handleConnect(bob);
  await server.handleMessage(bob, { t: "hello", name: "Bob" });

  const aliceWelcome = alice.sent.find(m => m.t === "welcome");
  const bobWelcome = bob.sent.find(m => m.t === "welcome");
  const lobbyMsgs = host.broadcasts.filter(m => m.t === "lobby");

  ok(
    "hello assigns playerIds, sends welcome(state:null), starts 120s lobby timer, broadcasts lobby on each join",
    !!aliceWelcome && aliceWelcome.playerId === 0 && aliceWelcome.state === null && aliceWelcome.seq === 0 &&
      !!bobWelcome && bobWelcome.playerId === 1 && bobWelcome.state === null &&
      lobbyMsgs.length === 2 &&
      lobbyMsgs[0].names.join(",") === "Alice" &&
      lobbyMsgs[1].names.join(",") === "Alice,Bob" &&
      lobbyMsgs[1].startsAt === 100000 + LOBBY_DURATION_MS &&
      host.scheduled.get(WAKE_LOBBY_KEY) === 100000 + LOBBY_DURATION_MS &&
      server.shouldTick() === false,
    `startsAt=${lobbyMsgs[1] && lobbyMsgs[1].startsAt}, wake=${host.scheduled.get(WAKE_LOBBY_KEY)}`
  );

  // 2. Send character (Alice full, Bob partial)
  await server.handleMessage(alice, {
    t: "character",
    choices: {
      type: "coop",
      spend: { focus: 3, initiative: 2, collab: 4, composure: 4, grit: 2 },
      look: { body: 1, skin: 2, hair: 3, hairC: 4, top: 2, topS: 1, bot: 1, botS: 1, hat: 0, extra: 0, acc: 1, tool: 2 },
    },
  });
  await server.handleMessage(bob, {
    t: "character",
    choices: {
      type: "indep",
      spend: { focus: 4 },
    },
  });

  // 3. Lobby timer ends -> auto-finish, fill bots to 16, start Game
  host.setNow(100000 + LOBBY_DURATION_MS);
  await server.handleWake(WAKE_LOBBY_KEY);

  const state1Msg = host.broadcasts.find(m => m.t === "state");
  const pAlice = server.game && server.game.playerById(0);
  const pBob = server.game && server.game.playerById(1);
  const bots = server.game ? server.game.players.filter(p => p.isBot) : [];
  const botNames = new Set(bots.map(b => b.name));

  ok(
    "lobby wake auto-finishes characters, fills bots to 16, starts game, saves storage, and broadcasts state seq=1",
    !!server.game &&
      server.game.players.length === 16 &&
      server.game.teams.length === 4 &&
      bots.length === 14 &&
      botNames.size === 14 &&
      !!pAlice && pAlice.type.key === "coop" && pAlice.attr("collab") === 7 && pAlice.look.hair === 3 &&
      !!pBob && pBob.type.key === "indep" && pBob.attr("focus") >= 7 && pBob.total() === 24 &&
      !!state1Msg && state1Msg.seq === 1 && state1Msg.serverNow === 220000 &&
      !!host.store.get("game") &&
      server.shouldTick() === true &&
      host.scheduled.has(WAKE_GAME_KEY),
    `players=${server.game && server.game.players.length}, seq=${state1Msg && state1Msg.seq}, nextWake=${host.scheduled.get(WAKE_GAME_KEY)}`
  );

  // 4. One act runs (Alice marks Ready after >500ms) -> state seq goes up
  host.advanceBy(600);
  await server.handleMessage(alice, { t: "act", m: "markReady", a: [0] });
  const state2Msg = host.broadcasts.filter(m => m.t === "state").pop();
  ok(
    "act runs on Game, saves state, and increments seq to 2",
    !!state2Msg && state2Msg.seq === 2 && server.game.readyView(pAlice).iAmReady === true,
    `seq=${state2Msg && state2Msg.seq}`
  );

  // 5. 500ms broadcast throttle + handleTick flush
  host.advanceBy(100);
  await server.handleMessage(bob, { t: "act", m: "markReady", a: [1] });
  const countBeforeThrottle = host.broadcasts.filter(m => m.t === "state").length;
  host.advanceBy(450);
  await server.handleTick();
  const state3Msg = host.broadcasts.filter(m => m.t === "state").pop();

  ok(
    "state broadcasts throttle to 500ms and flush in handleTick with seq=3",
    countBeforeThrottle === 2 &&
      !!state3Msg && state3Msg.seq === 3 &&
      server.game.level === 1 && server.game.step === "briefing",
    `before=${countBeforeThrottle}, seq=${state3Msg && state3Msg.seq}, step=${server.game.step}`
  );

  // 6. Activity message updates lastActivity
  host.advanceBy(600);
  const actNow = host.getNow();
  await server.handleMessage(alice, { t: "act", m: "activity", a: [0] });
  const state4Msg = host.broadcasts.filter(m => m.t === "state").pop();
  ok(
    "activity updates player lastActivity using server clock",
    pAlice.lastActivity === actNow && !!state4Msg && state4Msg.seq === 4
  );

  // 7. Refused acts return error without incrementing seq
  const seqBeforeRefused = state4Msg.seq;
  const refusedCases = [...REFUSED_METHODS, "_makeTimer", "jumpToLevel", "setTrialForTest", "doesNotExist"];
  let allRefused = true;
  for (const m of refusedCases) {
    const prevLen = alice.sent.length;
    await server.handleMessage(alice, { t: "act", m, a: [] });
    const reply = alice.sent[prevLen];
    if (!reply || reply.t !== "error" || reply.m !== m || !reply.msg) {
      allRefused = false;
      break;
    }
  }
  const seqAfterRefused = host.broadcasts.filter(m => m.t === "state").pop().seq;
  ok(
    "refused act methods return error without changing seq",
    allRefused && seqAfterRefused === seqBeforeRefused,
    `checked=${refusedCases.length}, seq=${seqAfterRefused}`
  );

  // 8. Reconnect with same userId gets same playerId + welcome with live state
  host.connections.delete(alice);
  await server.handleClose(alice);
  const alice2 = host.makeConn("u-alice");
  host.connections.add(alice2);
  await server.handleConnect(alice2);
  await server.handleMessage(alice2, { t: "hello", name: "Alice" });
  const alice2Welcome = alice2.sent.find(m => m.t === "welcome");
  ok(
    "reconnect with same userId returns same playerId=0 and live state",
    !!alice2Welcome && alice2Welcome.playerId === 0 && alice2Welcome.seq === seqAfterRefused && !!alice2Welcome.state
  );

  // 9. handleStart restores Game.fromJSON + userId mapping from storage
  const server2 = new GameServer({ ...host.hostOpts, log: msg => host.logs.push(msg) });
  await server2.handleStart();
  const bob2 = host.makeConn("u-bob");
  host.connections.clear();
  host.connections.add(bob2);
  await server2.handleConnect(bob2);
  await server2.handleMessage(bob2, { t: "hello", name: "Bob" });
  const bob2Welcome = bob2.sent.find(m => m.t === "welcome");
  ok(
    "handleStart restores Game.fromJSON, seq, and userId->playerId mapping",
    !!server2.game &&
      server2.game.level === 1 &&
      server2.game.step === "briefing" &&
      !!bob2Welcome && bob2Welcome.playerId === 1 && bob2Welcome.seq === seqAfterRefused
  );

  // 10. handleWake when 0 players connected: shouldTick false, ticks game, logs reason, schedules next wake
  host.connections.clear();
  await server2.handleClose(bob2);
  const wakeAt = host.scheduled.get(WAKE_GAME_KEY);
  const logsBeforeWake = host.logs.length;
  host.setNow(wakeAt);
  await server2.handleWake(WAKE_GAME_KEY);
  const wakeLogs = host.logs.slice(logsBeforeWake);
  ok(
    "handleWake ticks when idle, logs wake reason, and schedules next wake",
    server2.shouldTick() === false &&
      wakeLogs.some(l => l.includes("wake:fired")) &&
      host.scheduled.has(WAKE_GAME_KEY),
    `logs=${wakeLogs.join(" | ")}`
  );

  // 11. Built actor bundle matches rules/rules.bundle.js
  const repoBundlePath = path.join(ROOT, "rules", "rules.bundle.js");
  const actorBundleSrc = fs.readFileSync(bundlePath, "utf8");
  const repoBundleSrc = fs.readFileSync(repoBundlePath, "utf8");
  ok(
    "base44/actors/game/rules.bundle.js matches rules/rules.bundle.js",
    actorBundleSrc === repoBundleSrc
  );

  // 12. Base44 runtime simulation: load built actor bundle in a clean VM with bundler-renamed
  //     class declarations (as esbuild/minifiers rename shadowed classes inside IIFEs), then
  //     run GameServer from built actor files through handleTick and markReady (15/16 -> advance).
  const renamedBundle = [
    ["GeekWeekTrial", "GeekWeekTrial2"],
    ["BlindBuildTrial", "BlindBuildTrial2"],
    ["BugBashTrial", "BugBashTrial2"],
    ["GauntletTrial", "GauntletTrial2"],
  ].reduce((code, [orig, renamed]) => {
    const re = new RegExp("class\\s+" + orig + "\\s+extends\\s+Trial\\b[\\s\\S]*?return\\s+" + orig + ";");
    return code.replace(re, match => match.replace(new RegExp('(?<!["\'])\\b' + orig + '\\b(?!["\'])', "g"), renamed));
  }, actorBundleSrc);

  const actorSandbox = {};
  actorSandbox.globalThis = actorSandbox;
  vm.createContext(actorSandbox);
  vm.runInContext(renamedBundle, actorSandbox, { filename: "base44/actors/game/rules.bundle.js" });

  const expectedTrialClasses = [
    "FalloutShelterTrial",
    "AutoTrial",
    "SplitBriefTrial",
    "MirrorTrial",
    "JudgedTrial",
    "GeekWeekTrial",
    "BlindBuildTrial",
    "BugBashTrial",
    "GauntletTrial",
  ];
  const missingTrialClasses = expectedTrialClasses.filter(
    name => !actorSandbox.EP || !actorSandbox.EP.Trial || typeof actorSandbox.EP.Trial[name] !== "function"
  );
  const renamedClassNamesOk = ["GeekWeekTrial", "BlindBuildTrial", "BugBashTrial", "GauntletTrial"].every(
    name => actorSandbox.EP && actorSandbox.EP.Trial && actorSandbox.EP.Trial[name] && actorSandbox.EP.Trial[name].name === name + "2"
  );

  const b44Host = createFakeHost(500000);
  const b44Server = new GameServer({ ...b44Host.hostOpts, ep: actorSandbox.EP });
  await b44Server.handleStart();

  const solo = b44Host.makeConn("u-solo");
  b44Host.connections.add(solo);
  await b44Server.handleConnect(solo);
  await b44Server.handleMessage(solo, { t: "hello", name: "Solo" });
  b44Host.setNow(500000 + LOBBY_DURATION_MS);
  await b44Server.handleWake(WAKE_LOBBY_KEY);

  const readyBefore = b44Server.game && b44Server.game.readyView(b44Server.game.playerById(0));
  b44Host.advanceBy(600);
  await b44Server.handleTick();
  await b44Server.handleMessage(solo, { t: "act", m: "markReady", a: [0] });
  const afterFirstReady = b44Server.game ? { level: b44Server.game.level, step: b44Server.game.step } : null;

  b44Host.advanceBy(600);
  await b44Server.handleMessage(solo, { t: "act", m: "markReady", a: [0] });
  const afterSecondReady = b44Server.game ? { level: b44Server.game.level, step: b44Server.game.step } : null;
  const b44Errors = solo.sent.filter(m => m.t === "error");

  ok(
    "built actor bundle with bundler-renamed classes registers all Trial classes and runs tick + markReady without error",
    missingTrialClasses.length === 0 &&
      renamedClassNamesOk &&
      !!readyBefore && readyBefore.readyCount === 15 && readyBefore.total === 16 &&
      !!afterFirstReady && afterFirstReady.level === 1 && afterFirstReady.step === "briefing" &&
      !!afterSecondReady && afterSecondReady.level === 1 && afterSecondReady.step === "openFloor" &&
      b44Errors.length === 0,
    `missing=[${missingTrialClasses.join(",")}], renamedOk=${renamedClassNamesOk}, errors=${b44Errors.map(e => e.m + ":" + e.msg).join("; ")}, after1=${JSON.stringify(afterFirstReady)}, after2=${JSON.stringify(afterSecondReady)}`
  );

  // 11. 2-human-team Fallout Shelter (Level 1) over actor: shelterPlace and shelterPickUp arrive as act
  //     messages, actor reload mid-trial keeps each floor, 120 s closes the trial, Ready Check advances after both ready.
  {
    const shHost = createFakeHost(700000);
    // Pick a seed where Alice (id 0) and Bob (id 1) land on different teams
    let shSeed = 100;
    for (let s = 1; s < 50; s++) {
      const rng = globalThis.EP.Rng.seeded(s);
      const h0 = new globalThis.EP.Player({ id: 0, name: "Alice", type: "coop", spend: globalThis.EP.Bots.typicalSpend("coop"), isBot: false });
      const h1 = new globalThis.EP.Player({ id: 1, name: "Bob", type: "indep", spend: globalThis.EP.Bots.typicalSpend("indep"), isBot: false });
      const ts = globalThis.EP.Game.dealTeams([h0, h1], rng);
      if (ts.find(t => t.has(h0)) !== ts.find(t => t.has(h1))) { shSeed = s; break; }
    }
    /* A spot where a tray bag fits on this player's floor right now (read from the view, like a player would). */
    const fitFor = view => {
      const F = globalThis.EP.FalloutShelterTrial;
      const used = new Set(view.blocked.map(([r, c]) => r + "," + c));
      view.placed.forEach(pl => pl.cells.forEach(([r, c]) => used.add(r + "," + c)));
      const onFloor = new Set(view.placed.map(pl => pl.bag));
      for (const b of view.tray) {
        if (onFloor.has(b.id)) continue;
        for (let turn = 0; turn < 4; turn++) {
          const cells = F.turnCells(b.cells, turn);
          for (let row = 0; row < view.rows; row++) for (let col = 0; col < view.cols; col++) {
            const ok = cells.every(([r, c]) => r + row >= 0 && r + row < view.rows && c + col >= 0 && c + col < view.cols && !used.has((r + row) + "," + (c + col)));
            if (ok) return { bag: b.id, turn, row, col };
          }
        }
      }
      return null;
    };
    const place = async (srv, conn, id) => {
      const spot = fitFor(srv.game.shelterView(id));
      await srv.handleMessage(conn, { t: "act", m: "shelterPlace", a: [id, spot.bag, spot.turn, spot.row, spot.col] });
      return spot;
    };
    const srv1 = new GameServer({ ...shHost.hostOpts, seed: shSeed });
    await srv1.handleStart();

    const cA = shHost.makeConn("u-sh-a");
    const cB = shHost.makeConn("u-sh-b");
    shHost.connections.add(cA);
    shHost.connections.add(cB);
    await srv1.handleConnect(cA);
    await srv1.handleMessage(cA, { t: "hello", name: "Alice" });
    await srv1.handleConnect(cB);
    await srv1.handleMessage(cB, { t: "hello", name: "Bob" });

    shHost.setNow(700000 + LOBBY_DURATION_MS);
    await srv1.handleWake(WAKE_LOBBY_KEY);

    // Advance intermission -> briefing -> openFloor -> trial (shelter), keeping both humans active
    await srv1.handleMessage(cA, { t: "act", m: "markReady", a: [0] });
    await srv1.handleMessage(cB, { t: "act", m: "markReady", a: [1] });
    await srv1.handleMessage(cA, { t: "act", m: "markReady", a: [0] });
    await srv1.handleMessage(cB, { t: "act", m: "markReady", a: [1] });
    shHost.advanceBy(45000);
    await srv1.handleMessage(cA, { t: "act", m: "activity", a: [0] });
    await srv1.handleMessage(cB, { t: "act", m: "activity", a: [1] });
    shHost.setNow(srv1.game.timer.deadline);
    await srv1.handleTick();
    await srv1.handleMessage(cA, { t: "act", m: "activity", a: [0] });
    await srv1.handleMessage(cB, { t: "act", m: "activity", a: [1] });

    const inShelter = srv1.game.step === "trial" && srv1.game.timerView().name === "shelter" &&
      srv1.game.round.trialKind === "shelter" &&
      srv1.game.teamOf(srv1.game.playerById(0)) !== srv1.game.teamOf(srv1.game.playerById(1));

    // Alice places a bag; Bob places one and picks it back up; a bad spot is refused with an error
    const aSpot = await place(srv1, cA, 0);
    const bSpot = await place(srv1, cB, 1);
    const bPlacedOk = srv1.game.shelterView(1).placed.length === 1;
    await srv1.handleMessage(cB, { t: "act", m: "shelterPickUp", a: [1, bSpot.bag] });
    const errsBefore = cA.sent.filter(m => m.t === "error").length;
    await srv1.handleMessage(cA, { t: "act", m: "shelterPlace", a: [0, aSpot.bag, 0, -1, -1] });
    const badRefused = cA.sent.filter(m => m.t === "error").length === errsBefore + 1;
    const actsOk = srv1.game.shelterView(0).placed.length === 1 && bPlacedOk &&
      srv1.game.shelterView(1).placed.length === 0 && badRefused &&
      cB.sent.filter(m => m.t === "error").length === 0;

    // Actor restarts from storage mid-trial: both floors as they stood, play continues
    const srv2 = new GameServer({ ...shHost.hostOpts, seed: shSeed });
    await srv2.handleStart();
    const afterRestartOk = srv2.game.timerView().name === "shelter" &&
      JSON.stringify(srv2.game.shelterView(0).placed) === JSON.stringify(srv1.game.shelterView(0).placed) &&
      srv2.game.shelterView(1).placed.length === 0;
    await place(srv2, cB, 1);
    const bPlaceAfterRestart = srv2.game.shelterView(1).placed.length === 1;

    // 120 s deadline closes the trial: both floors score, Ready Check opens for both, advances when both click Ready
    shHost.advanceBy(30000);
    await srv2.handleMessage(cA, { t: "act", m: "activity", a: [0] });
    await srv2.handleMessage(cB, { t: "act", m: "activity", a: [1] });
    shHost.setNow(srv2.game.timer.deadline);
    await srv2.handleTick();
    const vA = srv2.game.shelterView(0), vB = srv2.game.shelterView(1);
    const scoredOk = srv2.game.didRun("runTrial") && vA.done && vB.done &&
      Number.isInteger(vA.score) && Number.isInteger(vB.score) && vA.score >= 1 && vB.score >= 1 && !!vA.decoy;
    const rvA = srv2.game.readyView(srv2.game.playerById(0));
    const rvB = srv2.game.readyView(srv2.game.playerById(1));
    const readyOpenBoth = !!rvA && rvA.step === "trialPay" && rvA.readyCount === 14 && rvA.total === 16 &&
      !!rvB && rvB.step === "trialPay" && rvB.readyCount === 14 && rvB.total === 16;

    await srv2.handleMessage(cA, { t: "act", m: "markReady", a: [0] });
    const stillWaiting = srv2.game.step === "trial" && !srv2.game.didRun("payTrialCosts");
    await srv2.handleMessage(cB, { t: "act", m: "markReady", a: [1] });
    const advancedOk = srv2.game.step === "glitchReport" && srv2.game.didRun("payTrialCosts");

    ok(
      "2-human-team Fallout Shelter in actor: place and pick up as act messages, mid-trial reload, 120s close, and trialPay Ready Check",
      inShelter && actsOk && afterRestartOk && bPlaceAfterRestart &&
        scoredOk && readyOpenBoth && stillWaiting && advancedOk,
      JSON.stringify({ inShelter, actsOk, afterRestartOk, bPlaceAfterRestart, scoredOk, readyOpenBoth, stillWaiting, advancedOk })
    );
  }

  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
