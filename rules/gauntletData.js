/* Level 7 Graduation Gauntlet data: every number for the trial in one named object (like
   bugBashData.js). Pure data. No Rng draws, no timers, no DOM (Screen State Rule).

   The trial: every player runs the rooms alone, in order, at their own pace. Open the current
   room, solve its puzzle (mistakes are counted per room), then settle it: pay ROOM_COST from a
   stat you choose and place the reward in a stat you choose. After SKIP_AFTER_MISTAKES mistakes a
   room can be skipped (pay the cost, no reward). High Tea gives the keycard (solved or skipped).
   The Conference Room has the buzzer: press it to finish. Two wild cards hit every active,
   unfinished player at fixed times. The trial closes only when LEVEL_SECONDS run out. */

const GAUNTLET = {
  LEVEL_SECONDS: 600,          // 10:00; closes only when the timer runs out
  ROOM_COST: 1,                // paid from a stat the player picks, when settling or skipping a room
  REWARD_BASE: 2,              // reward for a solved room with no mistakes
  REWARD_PER_MISTAKE: 1,       // minus this per mistake in that room
  SKIP_AFTER_MISTAKES: 5,      // a room can be skipped once it has this many mistakes
  JV_AT_SECONDS: 270,          // wild card JV: the pop-up storm
  B_AT_SECONDS: 450,           // wild card B: scatter, then the coin flip
  COIN_POINTS: 2,              // the coin flip gives +2 or -2 to a stat the player picks
  FLASH_MS: 1500,              // Kitchen (Eavesdrop): each word shows this long, one at a time
  POPUPS: [                    // the 5 JV pop-ups; one of them is a trap
    { kind: "replyAll", title: "Reply All storm" },
    { kind: "sessionExpired", title: "Session expired" },
    { kind: "calendar", title: "Calendar invite" },
    { kind: "ad", title: "Ad" },
    { kind: "rateUs", title: "Rate your experience" },
  ],
  POPUP_TARGETS: ["x", "close"],   // every pop-up shows these two buttons; on the trap one is fake
  TRAP_SPAWNS: 2,              // the trap's fake close spawns this many more pop-ups

  /* Rooms in order. Room 0 is the Host intro: no puzzle, it points to All Skate (map room ids). */
  ROOMS: [
    { id: "host", name: "Host intro", intro: true },
    { id: "allskate", name: "All Skate" },
    { id: "reception", name: "Reception" },
    { id: "kitchen", name: "Kitchen" },
    { id: "breakout", name: "Breakout Room" },
    { id: "wellness", name: "Wellness Room" },
    { id: "hightea", name: "High Tea", keycard: true },
    { id: "conf", name: "Conference Room", buzzer: true },
  ],

  /* Placeholder puzzle (kept so older saves still load): pick the right one of 4 symbols.
     The six real puzzles and their banks live in Level7Puzzles.js and gauntletBanks.js. */
  PLACEHOLDER_OPTIONS: ["triangle", "circle", "square", "diamond"],

  /* Bots (seeded, zero Rng draws): seconds per room, the chance of each mistake in a room (repeats
     until it misses, at most BOT_MAX_MISTAKES), the chance to skip once a skip is allowed, seconds
     to close each pop-up, the chance of pressing the trap's fake button, and seconds to pick a stat
     for the coin. The game's bots play the "typical" profile; the balance report tries all three. */
  BOT_PROFILE: "typical",
  BOT_MAX_MISTAKES: 8,
  BOT_PROFILES: {
    careful: { roomSeconds: [45, 70], mistakePercent: 15, skipPercent: 0, popupSeconds: [2, 4], trapPercent: 10, coinSeconds: [3, 6] },
    typical: { roomSeconds: [40, 65], mistakePercent: 35, skipPercent: 30, popupSeconds: [2, 5], trapPercent: 30, coinSeconds: [3, 8] },
    sloppy: { roomSeconds: [30, 55], mistakePercent: 55, skipPercent: 80, popupSeconds: [1, 4], trapPercent: 60, coinSeconds: [2, 6] },
  },
};

export { GAUNTLET };
