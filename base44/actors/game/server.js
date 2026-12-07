/* Plain ESM game server module for Base44 actor and Node tests.
   Loads rules/rules.bundle.js (copied beside this file by npm run build:actor)
   into globalThis.EP and runs the single authoritative Game instance. */
import "./rules.bundle.js";

export const LOBBY_DURATION_MS = 120000;
export const BROADCAST_THROTTLE_MS = 500;
export const IMMEDIATE_MIN_GAP_MS = 100;
export const DEFAULT_OP_TIMEOUT_MS = 5000;
export const WAKE_LOBBY_KEY = "lobby-start";
export const WAKE_GAME_KEY = "game-next-wake";
export const STORAGE_GAME_KEY = "game";
export const STORAGE_META_KEY = "meta";

export const REFUSED_METHODS = new Set([
  "tick",
  "advance",
  "start",
  "startNextRound",
  "toJSON",
  "fromJSON",
  "jumpToLevel",
  "setTrialForTest",
  "constructor",
]);

const TWO_PLAYER_ARG_METHODS = new Set(["sabotage", "accuse", "gift"]);

const ONE_PLAYER_ARG_METHODS = new Set([
  "activity",
  "markReady",
  "switchTeam",
  "splitBriefPostNote",
  "splitBriefSetBoard",
  "splitBriefLockIn",
  "geekWeekCheck",
  "geekWeekSkip",
  "blindBuildSetSlider",
  "blindBuildSendHint",
  "bugBashClick",
  "bugBashPickFix",
  "bugBashSkip",
  "shelterPlace",
  "shelterPickUp",
  "gauntletOpenRoom",
  "gauntletAnswer",
  "gauntletSettle",
  "gauntletSkip",
  "gauntletPressBuzzer",
  "gauntletClosePopup",
  "gauntletApplyCoin",
  "gauntletGhostRoom",
  "mirrorConnect",
  "mirrorMiss",
  "mirrorCableHit",
  "mirrorCableMiss",
  "mirrorSoundAdjust",
  "mirrorSoundHeld",
  "mirrorSoundFeedback",
  "mirrorMicTap",
  "mirrorPickFile",
  "mirrorAnswerQa",
  "mirrorTimeoutQa",
  "mirrorWrapUp",
  "mirrorDancePress",
  "mirrorDanceHit",
  "mirrorDanceMiss",
  "mirrorDanceStray",
  "typeSubmission",
  "submit",
  "castVote",
  "skipAccusation",
  "answerGiftByIndex",
  "draftPoint",
  "lockPoints",
  "cashOut",
  "autoPlacePoints",
  "recordAnomaly",
]);

const TEAM_ARG0_METHODS = new Set([
  "mirrorNextCable",
  "mirrorReturnCable",
  "mirrorNextSoundSpike",
  "mirrorNextSoundJitter",
  "mirrorReshuffleDeck",
  "mirrorCheckAttention",
  "mirrorFinishTeam",
]);

function cloneJson(value) {
  return value === undefined ? null : JSON.parse(JSON.stringify(value));
}

function cleanName(raw, fallback) {
  const s = typeof raw === "string" ? raw.trim().slice(0, 16) : "";
  return s || fallback;
}

function resolvePlayer(game, raw) {
  if (!game) return raw;
  const id = raw && typeof raw === "object" && raw.id !== undefined ? raw.id : raw;
  const direct = game.playerById(id);
  if (direct) return direct;
  if (typeof id === "string" && /^\d+$/.test(id)) {
    return game.playerById(Number(id));
  }
  return null;
}

function resolveTeam(game, raw) {
  if (!game) return raw;
  const id = raw && typeof raw === "object" && raw.id !== undefined ? raw.id : raw;
  return game.teams.find(t => t.id === id || (typeof id === "string" && /^\d+$/.test(id) && t.id === Number(id))) || null;
}

/* Complete an unfinished character using existing rules: keep valid choices,
   pick random missing look/work style with seeded Rng, and place any unspent
   points using Economy.allocate (the bot placement rule). */
export function autoFinishCharacter(entry, rng, ep = globalThis.EP) {
  const { Player, CharacterType, Economy } = ep;
  const choices = entry && entry.choices && typeof entry.choices === "object" ? entry.choices : {};

  let ct = null;
  if (choices.type) {
    try { ct = CharacterType.get(choices.type); } catch (_) { ct = null; }
  }
  if (!ct) {
    const all = CharacterType.all();
    ct = all[Math.floor(rng() * all.length)];
  }

  const rawLook = choices.look || choices.av;
  const limits = Player.LOOK_LIMITS;
  const look = {};
  for (const k of Object.keys(limits)) {
    const v = rawLook && typeof rawLook === "object" ? rawLook[k] : undefined;
    look[k] = Number.isInteger(v) && v >= 0 && v < limits[k] ? v : Math.floor(rng() * limits[k]);
  }

  const spend = {};
  let budget = Player.SPEND;
  const rawSpend = choices.spend && typeof choices.spend === "object" ? choices.spend : null;
  for (const k of Player.KEYS) {
    const raw = rawSpend ? rawSpend[k] : 0;
    const room = ct.max(k) - Player.START_EACH - (ct.isBonus(k) ? Player.BOOST : 0);
    const val = Number.isInteger(raw) && raw > 0 ? Math.min(raw, room, budget) : 0;
    spend[k] = val;
    budget -= val;
  }

  const left = Player.spendLeft(spend);
  if (left > 0) {
    const attrs = {};
    for (const k of Player.KEYS) attrs[k] = Player.startValue(ct, spend, k);
    const add = Economy.allocate({ attrs, type: ct, max: k => ct.max(k) }, left, false);
    for (const k of Player.KEYS) spend[k] += add[k] || 0;
  }

  return new Player({
    id: entry.playerId,
    name: entry.name,
    type: ct,
    spend,
    isBot: false,
    look,
  });
}

export class GameServer {
  constructor(opts = {}) {
    const ep = opts.ep || globalThis.EP;
    if (!ep || !ep.Game || !ep.Bots || !ep.Rng || !ep.Player || !ep.CharacterType || !ep.Economy || !ep.Trial) {
      throw new Error("EP rules bundle is not loaded on globalThis.EP.");
    }
    this._EP = ep;
    this._storage = opts.storage || null;
    this._broadcastFn = typeof opts.broadcast === "function" ? opts.broadcast : () => {};
    this._getConnectionsFn = typeof opts.getConnections === "function" ? opts.getConnections : null;
    this._scheduleFn = typeof opts.schedule === "function" ? opts.schedule : null;
    this._cancelScheduleFn = typeof opts.cancelSchedule === "function" ? opts.cancelSchedule : null;
    this._nowFn = typeof opts.now === "function" ? opts.now : () => Date.now();
    this._seed = opts.seed !== undefined ? opts.seed : null;
    this._logFn = typeof opts.log === "function" ? opts.log : (...args) => console.log(...args);
    this._opTimeoutMs = typeof opts.opTimeoutMs === "number" && opts.opTimeoutMs > 0
      ? opts.opTimeoutMs
      : DEFAULT_OP_TIMEOUT_MS;

    this.game = null;
    this._seq = 0;
    this._nextPlayerId = 0;
    this._userToPlayer = new Map();
    this._lobby = { startsAt: null, players: [] };
    this._conns = new Set();
    this._connUser = new Map();
    this._connIdUser = new Map();
    this._lastBroadcastAt = -Infinity;
    this._dirtyBroadcast = false;
    this._lastSavedJsonStr = null;
    this._scheduledWakeAt = null;
    this._scheduledWakeReason = null;
    this._ticking = false;
    this._started = false;
    this._startError = null;
    this._lastError = null;
    this._lastTickErrAt = -Infinity;
    this._opChain = Promise.resolve();
  }

  _enqueue(fn) {
    const run = this._opChain.then(fn, fn);
    this._opChain = run.catch(() => {});
    return run;
  }

  _errMsg(err) {
    return err && err.message ? String(err.message) : String(err);
  }

  _withTimeout(promise, label) {
    const ms = this._opTimeoutMs;
    let timer = null;
    const timeout = new Promise((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error(label + " timed out after " + ms + "ms"));
      }, ms);
      if (timer && typeof timer.unref === "function") timer.unref();
    });
    return Promise.race([Promise.resolve(promise), timeout]).finally(() => {
      if (timer !== null) clearTimeout(timer);
    });
  }

  _now() {
    return this._nowFn();
  }

  _log(msg) {
    this._logFn(msg);
  }

  _listConnections() {
    if (!this._getConnectionsFn) return [...this._conns];
    const raw = this._getConnectionsFn();
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw[Symbol.iterator] === "function") return [...raw];
    return [...this._conns];
  }

  _connectionCount() {
    if (this._getConnectionsFn) {
      const list = this._getConnectionsFn();
      if (Array.isArray(list)) return list.length;
      if (list && typeof list.size === "number") return list.size;
      if (list && typeof list[Symbol.iterator] === "function") {
        let n = 0;
        for (const _ of list) n += 1;
        return n;
      }
    }
    return this._conns.size;
  }

  _trackConn(conn) {
    if (!conn || typeof conn !== "object") return;
    this._conns.add(conn);
    const rawUserId = conn.identity ? conn.identity.userId : null;
    if (rawUserId !== null && rawUserId !== undefined && rawUserId !== "") {
      const uid = String(rawUserId);
      this._connUser.set(conn, uid);
      if (typeof conn.id === "string" && conn.id) {
        this._connIdUser.set(conn.id, uid);
      }
    }
  }

  _getConnUser(conn) {
    if (!conn || typeof conn !== "object") return null;
    const mapped = this._connUser.get(conn);
    if (mapped !== undefined) return mapped;
    if (typeof conn.id === "string" && conn.id && this._connIdUser.has(conn.id)) {
      return this._connIdUser.get(conn.id);
    }
    const raw = conn.identity ? conn.identity.userId : null;
    return raw !== null && raw !== undefined && raw !== "" ? String(raw) : null;
  }

  shouldTick() {
    return !!this.game && !this.game.over && this._connectionCount() > 0;
  }

  async _storageGet(key) {
    if (!this._storage || typeof this._storage.get !== "function") return undefined;
    return await this._withTimeout(this._storage.get(key), "storage.get(" + key + ")");
  }

  async _storagePut(key, value) {
    if (!this._storage || typeof this._storage.put !== "function") return;
    await this._withTimeout(this._storage.put(key, value), "storage.put(" + key + ")");
  }

  async _schedule(key, at) {
    if (!this._scheduleFn) return;
    await this._withTimeout(this._scheduleFn(key, at), "schedule(" + key + ")");
  }

  async _cancelSchedule(key) {
    if (!this._cancelScheduleFn) return;
    await this._withTimeout(this._cancelScheduleFn(key), "cancelSchedule(" + key + ")");
  }

  _send(conn, msg) {
    if (conn && typeof conn.send === "function") conn.send(msg);
  }

  _broadcast(msg) {
    this._broadcastFn(msg);
  }

  async _saveMeta() {
    await this._storagePut(STORAGE_META_KEY, {
      seq: this._seq,
      nextPlayerId: this._nextPlayerId,
      userToPlayer: [...this._userToPlayer.entries()],
      lobby: {
        startsAt: this._lobby.startsAt,
        players: this._lobby.players.map(p => ({
          userId: p.userId,
          playerId: p.playerId,
          name: p.name,
          choices: cloneJson(p.choices),
        })),
      },
      scheduledWakeAt: this._scheduledWakeAt,
      scheduledWakeReason: this._scheduledWakeReason,
      dirtyBroadcast: this._dirtyBroadcast,
      lastBroadcastAt: Number.isFinite(this._lastBroadcastAt) ? this._lastBroadcastAt : null,
    });
  }

  async _saveGameState(stateJson = null) {
    if (!this.game) return null;
    const json = stateJson || this.game.toJSON();
    const jsonStr = JSON.stringify(json);
    await this._storagePut(STORAGE_GAME_KEY, json);
    this._lastSavedJsonStr = jsonStr;
    return json;
  }

  _advanceGame(now) {
    if (!this.game) return { changed: false, stateJson: null, stateStr: null };
    const beforeStr = this._lastSavedJsonStr;
    this.game.tick(now);
    const att = this.game.checkAttendance(now);
    if (att.some(e => e.state === "missed")) {
      this.game.tick(now);
    }
    const stateJson = this.game.toJSON();
    const stateStr = JSON.stringify(stateJson);
    return { changed: stateStr !== beforeStr, stateJson, stateStr };
  }

  async _scheduleNextGameWake(now) {
    if (!this.game || this.game.over) {
      if (this._scheduledWakeAt != null) {
        this._scheduledWakeAt = null;
        this._scheduledWakeReason = null;
        await this._cancelSchedule(WAKE_GAME_KEY);
        await this._saveMeta();
      }
      return null;
    }
    const wake = this.game.nextWakeAt(now);
    const flushAt = this._dirtyBroadcast ? this._lastBroadcastAt + BROADCAST_THROTTLE_MS : null;
    let chosen = wake;
    if (flushAt != null && (!chosen || flushAt < chosen.at)) {
      chosen = { at: flushAt, reason: "flushBroadcast" };
    }
    if (!chosen) {
      if (this._scheduledWakeAt != null) {
        this._scheduledWakeAt = null;
        this._scheduledWakeReason = null;
        await this._cancelSchedule(WAKE_GAME_KEY);
        await this._saveMeta();
      }
      return null;
    }
    const targetAt = chosen.at <= now ? now + 100 : chosen.at;
    if (
      targetAt === this._scheduledWakeAt &&
      chosen.reason === this._scheduledWakeReason &&
      this._scheduledWakeAt > now
    ) {
      return { at: targetAt, reason: chosen.reason };
    }
    this._scheduledWakeAt = targetAt;
    this._scheduledWakeReason = chosen.reason;
    this._log("wake:scheduled " + chosen.reason + " at " + targetAt);
    await this._schedule(WAKE_GAME_KEY, targetAt);
    await this._saveMeta();
    return { at: targetAt, reason: chosen.reason };
  }

  async _sendStateNow(now, stateJson = null) {
    if (!this.game) return;
    const json = stateJson || this.game.toJSON();
    this._seq += 1;
    this._lastBroadcastAt = now;
    this._dirtyBroadcast = false;
    let metaErr = null;
    try {
      await this._saveMeta();
    } catch (err) {
      metaErr = err;
    }
    this._broadcast({
      t: "state",
      serverNow: now,
      seq: this._seq,
      state: json,
    });
    if (metaErr) throw metaErr;
  }

  async _flushBroadcastIfDue(now, stateJson = null, immediate = false) {
    if (!this.game || !this._dirtyBroadcast) return false;
    const minGap = immediate ? IMMEDIATE_MIN_GAP_MS : BROADCAST_THROTTLE_MS;
    if (now - this._lastBroadcastAt < minGap) return false;
    await this._sendStateNow(now, stateJson);
    return true;
  }

  async _ensureStarted() {
    if (this._started) return;
    await this._handleStartImpl();
  }

  async handleStart() {
    return this._enqueue(() => this._ensureStarted());
  }

  async _handleStartImpl() {
    if (this._started) return;
    try {
      for (const c of this._listConnections()) {
        this._trackConn(c);
      }
    } catch (err) {
      this._log("error:start:conns " + this._errMsg(err));
    }

    let meta;
    let savedGame;
    try {
      meta = await this._storageGet(STORAGE_META_KEY);
      savedGame = await this._storageGet(STORAGE_GAME_KEY);
    } catch (err) {
      const msg = "Storage read failed on start: " + this._errMsg(err);
      this._startError = msg;
      this._lastError = msg;
      this._log("error:start " + msg);
      return;
    }

    this._started = true;
    this._startError = null;

    if (meta && typeof meta === "object") {
      this._seq = Number.isInteger(meta.seq) ? meta.seq : 0;
      this._nextPlayerId = Number.isInteger(meta.nextPlayerId) ? meta.nextPlayerId : 0;
      this._userToPlayer = new Map(
        Array.isArray(meta.userToPlayer)
          ? meta.userToPlayer.filter(e => Array.isArray(e) && e.length >= 2)
          : []
      );
      if (meta.lobby && typeof meta.lobby === "object") {
        this._lobby = {
          startsAt: typeof meta.lobby.startsAt === "number" ? meta.lobby.startsAt : null,
          players: Array.isArray(meta.lobby.players)
            ? meta.lobby.players.map(p => ({
                userId: String(p.userId),
                playerId: p.playerId,
                name: p.name,
                choices: cloneJson(p.choices),
              }))
            : [],
        };
        for (const p of this._lobby.players) {
          if (p.userId && p.playerId !== undefined && !this._userToPlayer.has(p.userId)) {
            this._userToPlayer.set(p.userId, p.playerId);
          }
          if (Number.isInteger(p.playerId) && p.playerId >= this._nextPlayerId) {
            this._nextPlayerId = p.playerId + 1;
          }
        }
      }
      this._scheduledWakeAt = typeof meta.scheduledWakeAt === "number" ? meta.scheduledWakeAt : null;
      this._scheduledWakeReason = typeof meta.scheduledWakeReason === "string" ? meta.scheduledWakeReason : null;
      this._dirtyBroadcast = !!meta.dirtyBroadcast;
      this._lastBroadcastAt = typeof meta.lastBroadcastAt === "number" ? meta.lastBroadcastAt : -Infinity;
      if (this._scheduledWakeAt != null && this._scheduledWakeAt <= this._now()) {
        this._scheduledWakeAt = null;
        this._scheduledWakeReason = null;
      }
    }

    if (savedGame && typeof savedGame === "object") {
      const now = this._now();
      let savedStr = "";
      let afterJson = null;
      let afterStr = "";
      try {
        savedStr = JSON.stringify(savedGame);
        this.game = this._EP.Game.fromJSON(savedGame, {
          clock: () => this._now(),
          hooks: this._EP.Bots.hooks,
          tick: true,
        });
        const att = this.game.checkAttendance(now);
        if (att.some(e => e.state === "missed")) {
          this.game.tick(now);
        }
        afterJson = this.game.toJSON();
        afterStr = JSON.stringify(afterJson);
        this._lastSavedJsonStr = afterStr;
      } catch (err) {
        const msg = "Saved game restore failed: " + this._errMsg(err);
        this.game = null;
        this._startError = msg;
        this._lastError = msg;
        this._log("error:start:fromJSON " + msg);
        return;
      }
      try {
        if (afterStr !== savedStr) {
          await this._saveGameState(afterJson);
          this._dirtyBroadcast = true;
        }
        if (this._dirtyBroadcast && this._connectionCount() > 0) {
          await this._flushBroadcastIfDue(now, afterJson);
        }
        await this._scheduleNextGameWake(now);
        if (this._dirtyBroadcast) await this._saveMeta();
      } catch (err) {
        const msg = "Start sync warning: " + this._errMsg(err);
        this._lastError = msg;
        this._log("error:start:sync " + msg);
      }
      return;
    }

    if (this._lobby.startsAt != null) {
      const now = this._now();
      try {
        if (now >= this._lobby.startsAt) {
          await this._startGameFromLobby();
        } else {
          await this._schedule(WAKE_LOBBY_KEY, this._lobby.startsAt);
        }
      } catch (err) {
        const msg = "Lobby start recovery failed: " + this._errMsg(err);
        this._lastError = msg;
        this._log("error:start:lobby " + msg);
      }
    }
  }

  async handleConnect(conn) {
    return this._enqueue(async () => {
      try {
        await this._ensureStarted();
        await this._handleConnectImpl(conn);
      } catch (err) {
        const msg = "Connect error: " + this._errMsg(err);
        this._lastError = msg;
        this._log("error:connect " + msg);
        this._send(conn, { t: "error", m: "connect", msg });
      }
    });
  }

  async _handleConnectImpl(conn) {
    const rawUserId = conn && conn.identity ? conn.identity.userId : null;
    if (rawUserId === null || rawUserId === undefined || rawUserId === "") {
      if (conn && typeof conn.reject === "function") conn.reject(401, "Login required");
      return;
    }
    const userId = String(rawUserId);
    this._trackConn(conn);

    if (this._startError) {
      this._send(conn, { t: "error", m: "start", msg: this._startError });
    }

    if (!this._userToPlayer.has(userId) && !this.game && !this._startError) {
      const playerId = this._nextPlayerId++;
      this._userToPlayer.set(userId, playerId);
      await this._saveMeta();
    }
  }

  async handleClose(conn) {
    return this._enqueue(async () => {
      try {
        await this._ensureStarted();
        await this._handleCloseImpl(conn);
      } catch (err) {
        this._log("error:close " + this._errMsg(err));
      }
    });
  }

  async _handleCloseImpl(conn) {
    this._conns.delete(conn);
    this._connUser.delete(conn);
    if (conn && typeof conn.id === "string" && conn.id) {
      this._connIdUser.delete(conn.id);
      for (const c of this._conns) {
        if (c && c.id === conn.id) this._conns.delete(c);
      }
    }
    if (this.game && !this.game.over) {
      await this._scheduleNextGameWake(this._now());
    }
  }

  async handleMessage(conn, msg) {
    return this._enqueue(async () => {
      const actionName = msg && typeof msg === "object"
        ? String(msg.t === "act" && msg.m ? msg.m : (msg.t || ""))
        : "";
      try {
        await this._ensureStarted();
        await this._handleMessageImpl(conn, msg);
      } catch (err) {
        const errMsg = this._errMsg(err);
        this._lastError = errMsg;
        this._log("error:message:" + actionName + " " + errMsg);
        this._send(conn, { t: "error", m: actionName, msg: errMsg });
      }
    });
  }

  async _handleMessageImpl(conn, msg) {
    if (!msg || typeof msg !== "object") {
      this._send(conn, { t: "error", m: "", msg: "Invalid message." });
      return;
    }

    const userId = this._getConnUser(conn);
    if (userId === null) {
      this._send(conn, { t: "error", m: String(msg.t || ""), msg: "Not authenticated." });
      return;
    }
    this._trackConn(conn);

    if (msg.t === "hello") {
      await this._onHello(conn, userId, msg);
      return;
    }
    if (msg.t === "character") {
      await this._onCharacter(conn, userId, msg);
      return;
    }
    if (msg.t === "activity") {
      const playerId = this._userToPlayer.get(userId);
      await this._onAct(conn, userId, { t: "act", m: "activity", a: playerId !== undefined ? [playerId] : [] });
      return;
    }
    if (msg.t === "act") {
      await this._onAct(conn, userId, msg);
      return;
    }

    this._send(conn, { t: "error", m: String(msg.t || ""), msg: "Unknown message type." });
  }

  async _onHello(conn, userId, msg) {
    if (!this.game && this._startError) {
      this._send(conn, { t: "error", m: "start", msg: this._startError });
      return;
    }
    let playerId = this._userToPlayer.get(userId);
    if (playerId === undefined) {
      if (this.game) {
        this._send(conn, { t: "error", m: "hello", msg: "Game already started." });
        return;
      }
      playerId = this._nextPlayerId++;
      this._userToPlayer.set(userId, playerId);
    }

    const now = this._now();
    if (!this.game) {
      const name = cleanName(msg.name, "Player " + (playerId + 1));
      let entry = this._lobby.players.find(p => p.userId === userId);
      if (!entry) {
        entry = { userId, playerId, name, choices: null };
        this._lobby.players.push(entry);
      } else if (typeof msg.name === "string" && msg.name.trim()) {
        entry.name = name;
      }

      if (this._lobby.startsAt == null) {
        this._lobby.startsAt = now + LOBBY_DURATION_MS;
        this._log("wake:scheduled lobbyStart at " + this._lobby.startsAt);
        await this._schedule(WAKE_LOBBY_KEY, this._lobby.startsAt);
      }

      await this._saveMeta();
      this._send(conn, {
        t: "welcome",
        playerId,
        serverNow: now,
        seq: this._seq,
        state: null,
      });
      this._broadcast({
        t: "lobby",
        names: this._lobby.players.map(p => p.name),
        startsAt: this._lobby.startsAt,
      });
      return;
    }

    const adv = this._advanceGame(now);
    if (adv.changed) {
      await this._saveGameState(adv.stateJson);
      this._dirtyBroadcast = true;
    }
    const stateJson = adv.stateJson || this.game.toJSON();
    this._send(conn, {
      t: "welcome",
      playerId,
      serverNow: now,
      seq: this._seq,
      state: stateJson,
    });
    if (this._dirtyBroadcast) {
      await this._flushBroadcastIfDue(now, stateJson);
      await this._scheduleNextGameWake(now);
    }
  }

  async _onCharacter(conn, userId, msg) {
    if (this.game) {
      this._send(conn, { t: "error", m: "character", msg: "Game already started." });
      return;
    }
    const entry = this._lobby.players.find(p => p.userId === userId);
    if (!entry) {
      this._send(conn, { t: "error", m: "character", msg: "Send hello first." });
      return;
    }
    const choices = msg.choices && typeof msg.choices === "object" ? cloneJson(msg.choices) : {};
    entry.choices = choices;
    if (typeof choices.name === "string" && choices.name.trim()) {
      entry.name = cleanName(choices.name, entry.name);
    }
    await this._saveMeta();
  }

  _isAllowedActMethod(m) {
    if (typeof m !== "string" || !m) return false;
    if (m.startsWith("_") || REFUSED_METHODS.has(m) || /ForTest$/i.test(m)) return false;
    if (!Object.prototype.hasOwnProperty.call(this._EP.Game.prototype, m)) return false;
    return typeof this.game[m] === "function";
  }

  _resolveActArgs(m, rawArgs, userId) {
    const args = Array.isArray(rawArgs) ? rawArgs.slice() : [];
    const senderId = this._userToPlayer.get(userId);

    if (m === "activity") {
      const target = args.length > 0 ? args[0] : senderId;
      return [resolvePlayer(this.game, target), this._now()];
    }

    if (TWO_PLAYER_ARG_METHODS.has(m)) {
      if (args.length > 0) args[0] = resolvePlayer(this.game, args[0]);
      if (args.length > 1) args[1] = resolvePlayer(this.game, args[1]);
      return args;
    }

    if (ONE_PLAYER_ARG_METHODS.has(m)) {
      if (args.length > 0) args[0] = resolvePlayer(this.game, args[0]);
      if (m === "switchTeam" && args.length > 1) {
        args[1] = resolveTeam(this.game, args[1]);
      } else if (m === "castVote" && Array.isArray(args[1])) {
        args[1] = args[1].map(x => (x && typeof x === "object" && x.id !== undefined ? x.id : x));
      } else if ((m === "typeSubmission" || m === "submit") && args.length > 2) {
        args.length = 2;
      }
      return args;
    }

    if (TEAM_ARG0_METHODS.has(m)) {
      if (args.length > 0) args[0] = resolveTeam(this.game, args[0]);
      return args;
    }

    return args;
  }

  async _onAct(conn, userId, msg) {
    const m = typeof msg.m === "string" ? msg.m : "";
    if (!this.game) {
      this._send(conn, { t: "error", m, msg: "Game has not started yet." });
      return;
    }
    if (!this._isAllowedActMethod(m)) {
      this._send(conn, { t: "error", m, msg: "Action '" + m + "' is not allowed." });
      return;
    }

    const now = this._now();
    const isActivity = m === "activity";
    let pre;
    if (isActivity) {
      const beforeStr = this._lastSavedJsonStr;
      this.game.tick(now);
      const tickJson = this.game.toJSON();
      const tickStr = JSON.stringify(tickJson);
      pre = { changed: tickStr !== beforeStr, stateJson: tickJson, stateStr: tickStr };
    } else {
      pre = this._advanceGame(now);
    }
    if (pre.changed) {
      await this._saveGameState(pre.stateJson);
      this._dirtyBroadcast = true;
    }

    const args = this._resolveActArgs(m, msg.a, userId);
    let res;
    try {
      res = this.game[m](...args);
    } catch (err) {
      if (isActivity) {
        const att = this.game.checkAttendance(now);
        if (att.some(e => e.state === "missed")) {
          this.game.tick(now);
        }
        const errJson = this.game.toJSON();
        if (JSON.stringify(errJson) !== this._lastSavedJsonStr) {
          await this._saveGameState(errJson);
          this._dirtyBroadcast = true;
          pre = { changed: true, stateJson: errJson };
        }
      }
      if (this._dirtyBroadcast) {
        await this._flushBroadcastIfDue(now, pre.stateJson);
        await this._scheduleNextGameWake(now);
        if (this._dirtyBroadcast) await this._saveMeta();
      }
      this._send(conn, { t: "error", m, msg: err && err.message ? err.message : String(err) });
      return;
    }

    if (isActivity) {
      const att = this.game.checkAttendance(now);
      if (att.some(e => e.state === "missed")) {
        this.game.tick(now);
      }
    }

    if (res && typeof res === "object" && res.ok === false) {
      if (this._dirtyBroadcast) {
        await this._flushBroadcastIfDue(now, pre.stateJson);
        await this._scheduleNextGameWake(now);
        if (this._dirtyBroadcast) await this._saveMeta();
      }
      this._send(conn, { t: "error", m, msg: res.reason || "Action refused." });
      return;
    }

    const afterJson = this.game.toJSON();
    const afterStr = JSON.stringify(afterJson);
    const changed = afterStr !== this._lastSavedJsonStr;
    let ioErr = null;
    if (changed) {
      this._dirtyBroadcast = true;
      try {
        await this._saveGameState(afterJson);
      } catch (err) {
        ioErr = err;
      }
    }
    const immediate = m !== "activity";
    const wasDirty = this._dirtyBroadcast;
    if (this._dirtyBroadcast) {
      try {
        await this._flushBroadcastIfDue(now, afterJson, immediate);
      } catch (err) {
        if (!ioErr) ioErr = err;
      }
    }
    if (changed || pre.changed || wasDirty || this._dirtyBroadcast) {
      try {
        await this._scheduleNextGameWake(now);
        if (this._dirtyBroadcast) await this._saveMeta();
      } catch (err) {
        if (!ioErr) ioErr = err;
      }
    }
    if (ioErr) {
      const errMsg = this._errMsg(ioErr);
      this._lastError = errMsg;
      this._log("error:act:" + m + " " + errMsg);
      this._send(conn, { t: "error", m, msg: errMsg });
    }
  }

  async handleTick() {
    if (this._ticking) return;
    if (!this.game && this._started) return;
    this._ticking = true;
    return this._enqueue(async () => {
      try {
        await this._ensureStarted();
        if (!this.game) return;
        const now = this._now();
        const { changed, stateJson } = this._advanceGame(now);
        if (changed) {
          this._dirtyBroadcast = true;
          await this._saveGameState(stateJson);
        }
        const flushed = await this._flushBroadcastIfDue(now, stateJson);
        if (changed || flushed) {
          await this._scheduleNextGameWake(now);
          if (this._dirtyBroadcast) await this._saveMeta();
        }
      } catch (err) {
        const errMsg = this._errMsg(err);
        this._lastError = errMsg;
        this._log("error:tick " + errMsg);
        const now = this._now();
        if (now - this._lastTickErrAt >= 5000 && this._connectionCount() > 0) {
          this._lastTickErrAt = now;
          this._broadcast({ t: "error", m: "tick", msg: errMsg });
        }
      } finally {
        this._ticking = false;
      }
    });
  }

  async handleWake(key) {
    return this._enqueue(async () => {
      try {
        await this._ensureStarted();
        await this._handleWakeImpl(key);
      } catch (err) {
        const errMsg = this._errMsg(err);
        this._lastError = errMsg;
        this._log("error:wake " + errMsg);
        if (this._connectionCount() > 0) {
          this._broadcast({ t: "error", m: "wake", msg: errMsg });
        }
      }
    });
  }

  async _handleWakeImpl(key) {
    const wakeKey = key && typeof key === "object" && typeof key.key === "string" ? key.key : key;
    const now = this._now();
    if (!this.game && !this._startError && (wakeKey === WAKE_LOBBY_KEY || this._lobby.startsAt != null)) {
      this._log("wake:fired lobbyStart");
      await this._startGameFromLobby();
      return;
    }
    if (!this.game) return;

    const reason = this._scheduledWakeReason || String(wakeKey || "gameWake");
    this._log("wake:fired " + reason);
    this._scheduledWakeAt = null;
    this._scheduledWakeReason = null;

    const { changed, stateJson } = this._advanceGame(now);
    if (changed) {
      this._dirtyBroadcast = true;
      await this._saveGameState(stateJson);
    }
    await this._flushBroadcastIfDue(now, stateJson);
    await this._scheduleNextGameWake(now);
    if (this._dirtyBroadcast) await this._saveMeta();
  }

  async _startGameFromLobby() {
    if (this.game) return;
    const { Game, Bots, Rng } = this._EP;
    const now = this._now();
    const seed = this._seed !== null && this._seed !== undefined ? this._seed : Rng.randomSeed();
    const rng = Rng.seeded(seed);

    const humans = this._lobby.players.map(entry => autoFinishCharacter(entry, rng, this._EP));
    const teams = Game.dealTeams(humans, rng);
    this.game = new Game({
      teams,
      rng,
      clock: () => this._now(),
      hooks: Bots.hooks,
    });
    this.game.start();
    this._lobby.startsAt = null;

    const stateJson = await this._saveGameState();
    await this._scheduleNextGameWake(now);
    await this._sendStateNow(now, stateJson);
  }
}
