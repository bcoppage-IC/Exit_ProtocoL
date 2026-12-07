# Net protocol (v1, fixed)

Both sides build against this file. Neither agent may change it. If something here does not work, stop and report to Ben.

## Design

- One Base44 actor session per game. The actor owns the only real `Game`.
- Full snapshot (design A, privacy parked for v1): the actor sends every player the whole `Game.toJSON()`. The client rebuilds a read-only mirror with `Game.fromJSON()`. Screens read the mirror exactly as they read `G` today.
- Player actions go to the actor. The actor runs them on the real `Game`.
- Client file: `net-client.js`. Actor: `base44/actors/game/entry.ts`.

## Client to server

| Message | When |
|---|---|
| `{ t: "hello", name }` | Right after connecting. The actor gets the user from `conn.identity.userId`. |
| `{ t: "character", choices }` | After the player finishes the character screen, before the game starts. `choices` = what the character screen passes to `Game` today (work style, look, stat points), as-is. Sending again replaces the earlier choices. |
| `{ t: "act", m, a }` | A screen calls a `Game` method that changes state. `m` = method name, `a` = the argument array, as-is. |
| `{ t: "act", m: "activity", a: [playerId] }` | Player input (key, click, touch, mouse move, scroll). Send at most once every 5 s. |

## Server to client

| Message | When |
|---|---|
| `{ t: "welcome", playerId, serverNow, seq, state }` | After `hello`. `state` is `null` before the game starts. |
| `{ t: "lobby", names, startsAt }` | Before the game starts, whenever someone joins. `startsAt` = lobby timer end (ms). |
| `{ t: "state", serverNow, seq, state }` | After any change. Sent to everyone: at most once every 500 ms after `activity` messages and ticks, and at once after any other accepted action, but at most once every 100 ms (latest state wins). |
| `{ t: "error", m, msg }` | An action was refused. The client shows `msg` and keeps going. |

- `state` = `Game.toJSON()`. `seq` goes up by 1 with every `state` sent.
- `serverNow` = the actor's clock (ms) when the message was sent.

## Actor rules

- Accepts any `act` whose `m` is a `Game` method, except: `tick`, `advance`, `start`, `startNextRound`, `toJSON`, `fromJSON`, test helpers, and dev jump. Those are refused with `error`.
- Runs `tick` itself: every 100 ms while a game is running and 1+ player is connected (`shouldTick()` true), plus a scheduled wake at `Game.nextWakeAt()` when no one is connected.
- Saves `Game.toJSON()` to `this.storage` after every change.
- Maps `userId` to `playerId`. A reconnect with the same `userId` gets the same player.
- Lobby: first join starts the 120 s timer. Stores each player's latest `character` choices. At the end, unfinished characters are auto-finished by the existing rule (keep choices made, random missing look and work style, bot-place unspent points), bots fill to 16, and the game starts.

## Client rules (`net-client.js`)

- **Local mode** (no server set): the game runs in the browser exactly as today.
- **Online mode:**
  - On each `state`: ignore it if `seq` is not higher than the last one; otherwise rebuild the mirror with `fromJSON`.
  - Clock: `offset = serverNow - Date.now()` from the latest message. The mirror's clock is `Date.now() + offset`, so countdowns match the server.
  - `G` = the mirror for reads. Any `G` method that changes state is sent as `act` instead of run locally.
  - Never call `tick`, `advance`, or any state-changing method on the mirror. Drop local `tick` calls.
  - `ME` = the mirror's player with `playerId`.
  - Character screen: on finish, send `character` instead of building the player locally, then show the lobby.
  - Dev jump is off.
