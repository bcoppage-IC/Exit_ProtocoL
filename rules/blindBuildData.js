/* Level 5 Blind Build data: every constant for the trial in one named object (like level4Data.js).
   Pure data. No Rng draws, no timers, no DOM (Screen State Rule).

   The trial: one teammate is the client and sees the target page settings; every other teammate
   is a builder and owns one page section (header, hero, form, footer). Each section has a color,
   alignment, and size slider (0 to 250, starting at 125). The client sends distance-word hints, with an
   optional closer/further trend; the builders never see the targets. At 90 s the client changes
   their mind: one target jumps. */

const BLIND_BUILD = {
  TRIAL_SECONDS: 150,          // the trial runs the full time and never closes early
  TWIST_AFTER_SECONDS: 90,     // the client changes their mind 90 s in (60 s left)
  TWIST_MIN_MOVE: 60,          // the twist moves one target at least this far
  SLIDER_MIN: 0,
  SLIDER_MAX: 250,
  SLIDER_START: 125,
  MIN_TARGET_GAP: 35,          // every target starts at least this far from the start value
  HINT_WORDS: [[3, "correct"], [50, "very close"], [81, "close"], [119, "off"], [169, "far"], [Infinity, "way off"]],   // distance limit -> word
  COOLDOWN_SECONDS: 2,         // the client sends at most one hint per this many seconds
  SCORE_FULL_WITHIN: 3,        // distance up to this (the "correct" hint band) scores 100
  SCORE_ZERO_AT: 50,           // distance from here up scores 0 (even drop between)
  SECTIONS: ["header", "hero", "form", "footer"],
  SETTINGS: ["color", "align", "size"],   // "align" was "font" before; old saves are mapped on load
  BOT_DELAY_MIN_MS: 2000,      // a bot builder answers a hint after a seeded 2 to 5 s
  BOT_DELAY_MAX_MS: 5000,
  BOT_MOVE_MIN_FRAC: 0.4,      // and closes a seeded 40% to 80% of the gap
  BOT_MOVE_MAX_FRAC: 0.8,
  BOT_ERROR_PERCENT: 20,       // 20% of bot moves go the wrong way
};

export { BLIND_BUILD };
