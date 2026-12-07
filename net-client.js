/* Browser multiplayer client proxy for Exit_ProtocoL (docs/net-protocol.md).
   Local mode (no ?room=CODE in URL): does nothing so the prototype runs identically.
   Online mode (?room=CODE): authenticates via Base44, connects once to the game actor,
   maintains a read-only Game mirror rebuilt with Game.fromJSON, and forwards actions. */
(function (root) {
  const ACTIVITY_THROTTLE_MS = 5000;

  const READ_METHODS = new Set([
    "now",
    "stepName",
    "didRun",
    "wrongStep",
    "timerName",
    "secondsLeft",
    "timerView",
    "nextWakeAt",
    "attendancePausedFor",
    "attendanceCanWait",
    "teamOf",
    "playerById",
    "playerLook",
    "teamRoster",
    "switchOptions",
    "playerState",
    "roundSummary",
    "sabotageOptions",
    "giftOptions",
    "anomaliesFor",
    "board",
    "readyView",
    "exitOutcome",
    "splitBriefView",
    "geekWeekView",
    "blindBuildView",
    "bugBashView",
    "shelterView",
    "gauntletView",
    "judgedView",
    "mirrorPhase",
    "mirrorLobbyTeam",
    "mirrorLobbyCursorStart",
    "mirrorCrew",
    "mirrorSetupSlots",
    "mirrorRole",
    "mirrorFailReason",
    "mirrorSetupTeam",
    "mirrorSetupView",
    "mirrorDanceTeam",
    "mirrorDanceView",
    "mirrorAttention",
    "mirrorScore",
    "mirrorLobbyElapsed",
    "mirrorShowtimeSecondsLeft",
    "mirrorShowtimeElapsed",
    "trialRanking",
    "trialResultView",
    "teamTrialResults",
    "teamStandings",
    "statTieOrderLabel",
    "placingWhy",
  ]);

  const DROPPED_METHODS = new Set([
    "tick",
    "advance",
    "start",
    "startNextRound",
    "jumpToLevel",
    "toJSON",
    "fromJSON",
    "setTrialForTest",
    "closeTimer",
    "closeTimerAt",
    "refreshTimer",
    "syncAttendance",
    "checkAttendance",
    "placeAllRemaining",
    "closeSplitBrief",
    "closeMirrorLobby",
    "startMirrorShowtime",
    "closeMirror",
    "closeGeekWeek",
    "closeBlindBuild",
    "closeBugBash",
    "closeShelter",
    "closeGauntlet",
    "closeWriting",
    "startVote",
    "runTrial",
    "payTrialCosts",
    "endTrial",
    "endGlitchReport",
    "closeGlitchReport",
    "lockIn",
    "closeGiftWindow",
    "computeEarnings",
    "finishRound",
  ]);

  const KEY_PENDING_ROOM = "ep.net.pendingRoom";

  function getStored(key) {
    try {
      return root.sessionStorage ? root.sessionStorage.getItem(key) || "" : "";
    } catch (_) {
      return "";
    }
  }

  function setStored(key, val) {
    try {
      if (!root.sessionStorage) return;
      if (val) root.sessionStorage.setItem(key, val);
      else root.sessionStorage.removeItem(key);
    } catch (_) {}
  }

  function parseRoomCode() {
    let urlRoom = "";
    try {
      const search = root.location && root.location.search ? root.location.search : "";
      const params = new URLSearchParams(search);
      const raw = params.get("room");
      urlRoom = raw ? raw.trim() : "";
    } catch (_) {
      urlRoom = "";
    }
    if (urlRoom) return urlRoom;
    const saved = getStored(KEY_PENDING_ROOM).trim();
    if (saved) {
      try {
        if (root.location && root.history && typeof root.history.replaceState === "function") {
          const next = new URL(root.location.href);
          if (!next.searchParams.get("room")) {
            next.searchParams.set("room", saved);
            root.history.replaceState(null, "", next.pathname + next.search + next.hash);
          }
        }
      } catch (_) {}
    }
    return saved;
  }

  const room = parseRoomCode();

  if (!room) {
    root.NetClient = {
      isOnline: () => false,
      roomCode: () => "",
    };
    return;
  }

  const KEY_CONN_ID = "ep.net.connId." + room;
  const KEY_NAME = "ep.net.name." + room;
  const KEY_CHAR = "ep.net.charSent." + room;

  let base44 = null;
  let conn = null;
  let unsub = null;
  let mirror = null;
  let myPlayerId = null;
  let welcomed = false;
  let lastSeq = 0;
  let offset = 0;
  let lobby = { names: [], startsAt: null };
  let authState = "checking"; // "checking" | "redirecting" | "ready" | "error"
  let authErr = "";
  let lastActivityAt = -Infinity;
  let lastReportedMissAt = null;
  let lastMissLogCount = 0;
  let lastMissRound = null;
  let lastMissCountInRound = 0;
  let dismissedPopupAt = null;
  let listenersAttached = false;
  let initStarted = false;
  let cbs = {};

  function getOrCreateConnId() {
    let id = getStored(KEY_CONN_ID);
    if (id) return id;
    if (root.crypto && typeof root.crypto.randomUUID === "function") {
      id = root.crypto.randomUUID();
    } else {
      id = "p-" + Math.random().toString(36).slice(2, 10) + "-" + Date.now().toString(36);
    }
    setStored(KEY_CONN_ID, id);
    return id;
  }

  function serverClock() {
    return Date.now() + offset;
  }

  function getMe() {
    if (!mirror || myPlayerId === null || myPlayerId === undefined) return null;
    return mirror.playerById(myPlayerId);
  }

  function resolveMirrorArg(arg) {
    if (!mirror || !arg || typeof arg !== "object") return arg;
    const EP = root.EP;
    if (EP && EP.Player && arg instanceof EP.Player) {
      return mirror.playerById(arg.id) || arg;
    }
    if (EP && EP.Team && arg instanceof EP.Team) {
      return mirror.teams.find(t => t.id === arg.id) || arg;
    }
    return arg;
  }

  function serializeArg(arg) {
    if (arg == null || typeof arg !== "object") return arg;
    const EP = root.EP;
    if (EP && EP.Player && arg instanceof EP.Player) return arg.id;
    if (EP && EP.Team && arg instanceof EP.Team) return arg.id;
    if (Array.isArray(arg)) return arg.map(serializeArg);
    return arg;
  }

  function sendMessage(msg) {
    if (!conn || typeof conn.send !== "function") return false;
    conn.send(msg);
    return true;
  }

  function myMissLogs(game, playerId) {
    if (!game || !Array.isArray(game.log) || playerId === null || playerId === undefined) return [];
    return game.log.filter(e => e && e.event === "attendanceMiss" && e.player === playerId);
  }

  function resetAttendanceTracking(fromMirror = false) {
    if (fromMirror && mirror) {
      const me = getMe();
      lastReportedMissAt = me && me.attendanceMissAt != null ? me.attendanceMissAt : null;
      lastMissLogCount = myMissLogs(mirror, myPlayerId).length;
      lastMissRound = mirror.level;
      lastMissCountInRound = me ? (me.attendanceMissesThisRound || 0) : 0;
    } else {
      lastReportedMissAt = null;
      lastMissLogCount = 0;
      lastMissRound = null;
      lastMissCountInRound = 0;
    }
    dismissedPopupAt = null;
  }

  function sendActivity() {
    if (!conn || !mirror || myPlayerId === null || myPlayerId === undefined || mirror.over) return;
    const me = getMe();
    if (me && me.attendancePopupAt != null) {
      dismissedPopupAt = me.attendancePopupAt;
    }
    const now = Date.now();
    if (now - lastActivityAt < ACTIVITY_THROTTLE_MS) return;
    lastActivityAt = now;
    sendMessage({ t: "act", m: "activity", a: [myPlayerId] });
  }

  function attachActivityListeners() {
    if (listenersAttached || typeof root.addEventListener !== "function") return;
    listenersAttached = true;
    const onInput = () => sendActivity();
    ["keydown", "click", "touchstart", "mousemove", "scroll"].forEach(ev => {
      root.addEventListener(ev, onInput, { passive: true });
    });
  }

  function pollAttendanceReadOnly() {
    const me = getMe();
    if (!mirror || mirror.over || !me) return [];
    if (dismissedPopupAt != null && me.attendancePopupAt !== dismissedPopupAt) {
      dismissedPopupAt = null;
    }
    if (me.attendanceMissAt != null && me.attendanceMissAt !== lastReportedMissAt) {
      lastReportedMissAt = me.attendanceMissAt;
      const entries = myMissLogs(mirror, me.id);
      const curCount = me.attendanceMissesThisRound || 0;
      if (entries.length > lastMissLogCount) {
        lastMissLogCount = entries.length;
        lastMissRound = mirror.level;
        lastMissCountInRound = curCount;
        const latest = entries[entries.length - 1];
        return [{
          player: me,
          state: "missed",
          counted: !!latest.counted,
          pending: !!latest.pending,
          locked: !!latest.locked,
          stuck: !!latest.stuck,
        }];
      }
      if (entries.length < lastMissLogCount) lastMissLogCount = entries.length;
      const prevCount = mirror.level !== lastMissRound ? 0 : lastMissCountInRound;
      const isCounted = curCount > prevCount;
      lastMissRound = mirror.level;
      lastMissCountInRound = curCount;
      return [{
        player: me,
        state: "missed",
        counted: isCounted,
        pending: isCounted && !!me.attendancePending,
        locked: isCounted && !me.attendancePending && !!me.attendanceGlitchThisRound,
        stuck: me.isStuck(),
      }];
    }
    const paused = mirror.attendancePausedFor ? mirror.attendancePausedFor(me) : !!me.attendancePaused;
    if (me.isStuck() || paused) return [];
    const att = mirror.attendance;
    if (
      me.attendancePopupAt != null &&
      me.attendancePopupAt !== dismissedPopupAt &&
      !(me.lastActivity != null && me.lastActivity >= me.attendancePopupAt)
    ) {
      const popupMs = att && att.settings ? att.settings.popupMs : 15000;
      const msLeft = Math.max(0, me.attendancePopupAt + popupMs - mirror.now());
      return [{ player: me, state: "popup", msLeft }];
    }
    return [];
  }

  function actionStub(method, rawArgs) {
    if (method === "mirrorNextCable") return { ok: false, pending: true };
    if (method === "mirrorMiss") return { ok: true, pending: true, glitchReason: "" };
    if (method === "mirrorCableHit") return { ok: true, pending: true, remaining: "" };
    if (method === "mirrorMicTap") return { ok: true, pending: true, hit: true, remaining: "", round: 0 };
    if (method === "mirrorPickFile") return { ok: true, pending: true, fileName: "" };
    if (method === "mirrorAnswerQa") return { ok: true, pending: true, why: "" };
    return { ok: true, pending: true };
  }

  const gameProxy = new Proxy({}, {
    get(_target, prop) {
      if (prop === "tick") {
        return () => [];
      }
      if (prop === "pollAttendance") {
        return pollAttendanceReadOnly;
      }
      if (prop === "results") {
        return () => (mirror && mirror.over ? mirror.results() : []);
      }
      if (prop === "activity") {
        return () => { sendActivity(); };
      }
      if (prop === "typeSubmission") {
        return (_p, text) => {
          sendActivity();
          return root.EP && root.EP.Trial && root.EP.Trial.JudgedTrial
            ? root.EP.Trial.JudgedTrial.typeSubmission(text)
            : { length: String(text || "").trim().length, tooLong: false };
        };
      }
      if (typeof prop === "string" && DROPPED_METHODS.has(prop)) {
        return () => ({ ok: false, reason: "Handled by server." });
      }
      if (typeof prop === "string" && READ_METHODS.has(prop)) {
        return (...args) => {
          if (!mirror || typeof mirror[prop] !== "function") return null;
          return mirror[prop](...args.map(resolveMirrorArg));
        };
      }
      const proto = root.EP && root.EP.Game ? root.EP.Game.prototype : null;
      const desc = typeof prop === "string" && proto ? Object.getOwnPropertyDescriptor(proto, prop) : null;
      if (desc && typeof desc.value === "function") {
        return (...args) => {
          sendMessage({ t: "act", m: prop, a: args.map(serializeArg) });
          return actionStub(prop, args);
        };
      }
      if (!mirror) return undefined;
      const val = mirror[prop];
      return typeof val === "function" ? val.bind(mirror) : val;
    },
    set() {
      return false;
    },
    has(_target, prop) {
      return !!mirror && prop in mirror;
    },
    ownKeys() {
      return mirror ? Reflect.ownKeys(mirror) : [];
    },
    getOwnPropertyDescriptor(_target, prop) {
      return mirror ? Object.getOwnPropertyDescriptor(mirror, prop) : undefined;
    },
  });

  function rebuildMirror(stateJson) {
    if (!stateJson || !root.EP || !root.EP.Game) return;
    mirror = root.EP.Game.fromJSON(stateJson, {
      clock: serverClock,
      hooks: {},
      tick: false,
    });
  }

  function handleMessage(msg) {
    if (!msg || typeof msg !== "object") return;
    if (typeof msg.serverNow === "number") {
      offset = msg.serverNow - Date.now();
    }
    if (msg.t === "welcome") {
      myPlayerId = msg.playerId;
      welcomed = true;
      if (typeof msg.seq === "number" && msg.seq > lastSeq) lastSeq = msg.seq;
      if (msg.state) {
        rebuildMirror(msg.state);
        resetAttendanceTracking(true);
        if (cbs.onWelcome) cbs.onWelcome(msg);
        if (cbs.onState) cbs.onState(gameProxy, getMe());
      } else {
        resetAttendanceTracking(false);
        if (cbs.onWelcome) cbs.onWelcome(msg);
      }
      return;
    }
    if (msg.t === "lobby") {
      lobby = {
        names: Array.isArray(msg.names) ? msg.names.slice() : [],
        startsAt: typeof msg.startsAt === "number" ? msg.startsAt : null,
      };
      if (cbs.onLobby) cbs.onLobby(lobby);
      return;
    }
    if (msg.t === "state") {
      if (typeof msg.seq === "number" && msg.seq <= lastSeq) return;
      if (typeof msg.seq === "number") lastSeq = msg.seq;
      if (!msg.state) return;
      rebuildMirror(msg.state);
      if (cbs.onState) cbs.onState(gameProxy, getMe());
      return;
    }
    if (msg.t === "error") {
      if (cbs.onError) cbs.onError(msg.msg || "Action refused.", msg.m || "");
    }
  }

  function buildReturnUrl() {
    if (!root.location || !root.location.href) {
      return "/?room=" + encodeURIComponent(room);
    }
    try {
      const next = new URL(root.location.href);
      next.searchParams.set("room", room);
      return next.toString();
    } catch (_) {
      return root.location.href;
    }
  }

  async function init(callbacks) {
    cbs = callbacks || {};
    if (initStarted) return;
    initStarted = true;
    try {
      const sdk = root.BASE44_SDK || (root.BASE44_SDK_READY ? await root.BASE44_SDK_READY : null);
      const createClient = sdk && (sdk.createClient || (sdk.default && sdk.default.createClient));
      if (typeof createClient !== "function") {
        throw new Error("Base44 SDK failed to load.");
      }
      const appId = root.NET_CONFIG && root.NET_CONFIG.appId;
      if (!appId) {
        throw new Error("Missing Base44 appId in net-config.js.");
      }
      base44 = createClient({ appId });
      let authed = false;
      if (base44.auth && typeof base44.auth.isAuthenticated === "function") {
        authed = !!(await base44.auth.isAuthenticated());
      } else if (base44.auth && typeof base44.auth.hasToken === "function") {
        authed = !!base44.auth.hasToken();
      }
      if (!authed) {
        if (!base44.auth || typeof base44.auth.loginWithProvider !== "function") {
          throw new Error("Base44 Google sign-in is unavailable.");
        }
        setStored(KEY_PENDING_ROOM, room);
        authState = "redirecting";
        if (cbs.onAuthChange) cbs.onAuthChange(authState);
        await base44.auth.loginWithProvider("google", buildReturnUrl());
        return;
      }
      setStored(KEY_PENDING_ROOM, "");
      authState = "ready";
      if (cbs.onAuthChange) cbs.onAuthChange(authState);
      const saved = getStored(KEY_NAME);
      if (saved) connect(saved);
    } catch (err) {
      authState = "error";
      authErr = err && err.message ? err.message : String(err);
      if (cbs.onAuthChange) cbs.onAuthChange(authState, authErr);
    }
  }

  function connect(displayName) {
    if (!base44 || authState !== "ready") return false;
    const clean = String(displayName || "").trim().slice(0, 16);
    if (!clean) return false;
    setStored(KEY_NAME, clean);
    if (!conn) {
      const id = getOrCreateConnId();
      conn = base44.actors.game(room).connect({ id });
      unsub = conn.subscribe(handleMessage);
      attachActivityListeners();
    }
    sendMessage({ t: "hello", name: clean });
    return true;
  }

  function sendCharacter(choices) {
    setStored(KEY_CHAR, "1");
    return sendMessage({ t: "character", choices });
  }

  function disconnect() {
    if (unsub && typeof unsub.unsubscribe === "function") unsub.unsubscribe();
    else if (typeof unsub === "function") unsub();
    if (conn && typeof conn.close === "function") conn.close();
    conn = null;
    unsub = null;
    mirror = null;
    myPlayerId = null;
    welcomed = false;
    lastSeq = 0;
    resetAttendanceTracking(false);
    lobby = { names: [], startsAt: null };
    setStored(KEY_NAME, "");
    setStored(KEY_CHAR, "");
  }

  function lobbySecondsLeft() {
    if (lobby.startsAt == null) return null;
    return Math.max(0, Math.ceil((lobby.startsAt - serverClock()) / 1000));
  }

  root.NetClient = {
    isOnline: () => true,
    roomCode: () => room,
    now: serverClock,
    playerId: () => myPlayerId,
    getGame: () => (mirror ? gameProxy : null),
    getMe,
    getLobby: () => ({ names: lobby.names.slice(), startsAt: lobby.startsAt }),
    lobbySecondsLeft,
    authStatus: () => authState,
    authError: () => authErr,
    savedDisplayName: () => getStored(KEY_NAME),
    charSent: () => getStored(KEY_CHAR) === "1",
    hasWelcomed: () => welcomed,
    init,
    connect,
    sendCharacter,
    disconnect,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
