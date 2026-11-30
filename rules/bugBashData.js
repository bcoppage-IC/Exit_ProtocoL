/* Level 6 Bug Bash data: every constant for the trial and the puzzle bank, in one named object
   (like blindBuildData.js). Pure data. No Rng draws, no timers, no DOM (Screen State Rule).

   The trial: each player gets their own series of 5 puzzles (2 easy, 2 medium, 1 hard), drawn
   per player with the seeded Rng. A puzzle shows 1 or 2 lines of code split into tokens, with an
   error message. Step 1 (find): click the bug token. Step 2 (fix): pick 1 of 3 fixes. A wrong
   click or a wrong pick is a wrong attempt.

   Puzzle shape:
     id, language ("html" | "css" | "python" | "javascript"), difficulty ("easy" | "medium" | "hard")
     tokens: the code as a list of pieces. Whitespace pieces (spaces, "\n" for a new line) are not
       clickable. Joining every piece gives the broken code exactly.
     bug: index of the one bug token in `tokens`.
     error: the error message in that language's real format. Points at the problem, never the fix.
     choices: 3 fixes, each { label, code }: `code` replaces the bug token. Exactly 1 is correct.
     correct: index of the correct choice in `choices`.
     why: one plain sentence on why it broke (shown after the player fixes it).
     markup (CSS only): the HTML the rule styles, for the selector check in the proof test. */

const BUG_BASH = {
  TRIAL_SECONDS: 150,          // the trial runs the full time and never closes early (no twist)
  SERIES: ["easy", "easy", "medium", "medium", "hard"],   // each player's 5 puzzles, in this order
  CHOICES: 3,                  // fix choices per puzzle (order shuffled per player by seed)
  SCORE_FIXED: 100,            // a fixed puzzle scores this
  WRONG_PENALTY: 15,           // minus this per wrong attempt on that puzzle
  SCORE_FLOOR: 25,             // a fixed puzzle never scores below this
  SCORE_UNFIXED: 0,            // an unfixed puzzle scores this
  BOT_SECONDS: { easy: [20, 35], medium: [30, 50], hard: [45, 75] },   // seeded time per puzzle (2.5x the first draft, so bots run out of time)
  BOT_WRONG_PERCENT: 25,       // seeded chance of each wrong attempt
  BOT_MAX_WRONG: 2,            // at most this many wrong attempts per puzzle
};

const PUZZLES = [
  /* ----- JavaScript ----- */
  {
    id: "js-easy", language: "javascript", difficulty: "easy",
    tokens: ["consle", ".", "log", "(", "\"Welcome, intern!\"", ")", ";"],
    bug: 0,
    error: "main.js:1\nReferenceError: consle is not defined",
    choices: [{ label: "console", code: "console" }, { label: "Console", code: "Console" }, { label: "consol", code: "consol" }],
    correct: 0,
    why: "The word console was missing a letter, so JavaScript did not know what consle meant.",
  },
  {
    id: "js-medium", language: "javascript", difficulty: "medium",
    tokens: ["console", ".", "Log", "(", "\"Signal ready\"", ")", ";"],
    bug: 2,
    error: "main.js:1\nTypeError: console.Log is not a function",
    choices: [{ label: "log", code: "log" }, { label: "LOG", code: "LOG" }, { label: "print", code: "print" }],
    correct: 0,
    why: "JavaScript cares about capital letters, so Log and log are different words, and only log exists.",
  },
  {
    id: "js-hard", language: "javascript", difficulty: "hard",
    tokens: ["const", " ", "badge", " ", "=", " ", "\"silver\"", ";", "\n", "badge", " ", "=", " ", "\"gold\"", ";"],
    bug: 0,
    error: "main.js:2\nTypeError: Assignment to constant variable.",
    choices: [{ label: "let", code: "let" }, { label: "Const", code: "Const" }, { label: "constant", code: "constant" }],
    correct: 0,
    why: "A value made with const can never change, so line 2 could not swap it; let makes a value you are allowed to change.",
  },

  /* ----- Python ----- */
  {
    id: "py-easy", language: "python", difficulty: "easy",
    tokens: ["prnt", "(", "\"Hello, team!\"", ")"],
    bug: 0,
    error: "File \"main.py\", line 1\nNameError: name 'prnt' is not defined",
    choices: [{ label: "print", code: "print" }, { label: "Print", code: "Print" }, { label: "printf", code: "printf" }],
    correct: 0,
    why: "The word print was missing a letter, so Python did not know what prnt meant.",
  },
  {
    id: "py-easy-2", language: "python", difficulty: "easy",
    tokens: ["print", "(", "\"Ready to test", ")"],
    bug: 2,
    error: "File \"main.py\", line 1\nSyntaxError: unterminated string literal (detected at line 1)",
    choices: [{ label: "\"Ready to test\"", code: "\"Ready to test\"" }, { label: "\"Ready to test'", code: "\"Ready to test'" }, { label: "'Ready to test\"", code: "'Ready to test\"" }],
    correct: 0,
    why: "Text needs a quote mark at both ends, and this text had an opening quote but no closing one.",
  },
  {
    id: "py-medium", language: "python", difficulty: "medium",
    tokens: ["team_name", " ", "=", " ", "\"Signal\"", "\n", "print", "(", "team_name", ".", "Upper", "(", ")", ")"],
    bug: 10,
    error: "File \"main.py\", line 2\nAttributeError: 'str' object has no attribute 'Upper'",
    choices: [{ label: "upper", code: "upper" }, { label: "UPPER", code: "UPPER" }, { label: "uppercase", code: "uppercase" }],
    correct: 0,
    why: "Python cares about capital letters, and the tool that turns text into capitals is spelled upper in small letters.",
  },
  {
    id: "py-hard", language: "python", difficulty: "hard",
    tokens: ["lives", " ", "=", " ", "\"3\"", "\n", "print", "(", "lives", " ", "+", " ", "1", ")"],
    bug: 4,
    error: "File \"main.py\", line 2\nTypeError: can only concatenate str (not \"int\") to str",
    choices: [{ label: "3", code: "3" }, { label: "'3'", code: "'3'" }, { label: "\"three\"", code: "\"three\"" }],
    correct: 0,
    why: "The quotes on line 1 made 3 a piece of text instead of a number, and Python cannot add a number to text.",
  },

  /* ----- HTML ----- */
  {
    id: "html-easy", language: "html", difficulty: "easy",
    tokens: ["<p>", "Welcome", " ", "to", " ", "Floor", " ", "60", "</p"],
    bug: 8,
    error: "Error: End of file inside end tag. Line 1.",
    choices: [{ label: "</p>", code: "</p>" }, { label: "<p>", code: "<p>" }, { label: "</p/>", code: "</p/>" }],
    correct: 0,
    why: "Every tag needs a closing > at the end, and the last tag on the line was missing it.",
  },
  {
    id: "html-medium", language: "html", difficulty: "medium",
    tokens: ["<h1>", "Team", " ", "Signal", "</h2>"],
    bug: 4,
    error: "Error: End tag \"h2\" seen, but there were open elements. Line 1.",
    choices: [{ label: "</h1>", code: "</h1>" }, { label: "</h3>", code: "</h3>" }, { label: "<h1>", code: "<h1>" }],
    correct: 0,
    why: "A tag has to close with the same name it opened with, and this heading opened as h1 but closed as h2.",
  },
  {
    id: "html-medium-2", language: "html", difficulty: "medium",
    tokens: ["<img", " ", "scr", "=", "\"badge.png\"", " ", "alt", "=", "\"Gold badge\"", ">"],
    bug: 2,
    error: "Error: Attribute \"scr\" not allowed on element \"img\" at this point. Line 1.",
    choices: [{ label: "src", code: "src" }, { label: "source", code: "source" }, { label: "href", code: "href" }],
    correct: 0,
    why: "An image finds its picture through a setting named src, short for source, and here the letters were swapped.",
  },
  {
    id: "html-hard", language: "html", difficulty: "hard",
    tokens: ["<div>", "Badge:", " ", "gold", "\n", "<p>", "Earned", " ", "today", "</p>"],
    bug: 3,
    error: "Error: End of file seen and there were open elements. Line 2.",
    choices: [{ label: "gold</div>", code: "gold</div>" }, { label: "gold<div>", code: "gold<div>" }, { label: "gold</dvi>", code: "gold</dvi>" }],
    correct: 0,
    why: "The box opened with <div> on line 1 was never closed, so the page ended with it still open.",
  },

  /* ----- CSS ----- */
  {
    id: "css-easy", language: "css", difficulty: "easy",
    tokens: ["h1", " ", "{", " ", "color", " ", "blue", ";", " ", "}"],
    bug: 4,
    error: "1:6  ✖  Unknown word  CssSyntaxError",
    choices: [{ label: "color:", code: "color:" }, { label: "color;", code: "color;" }, { label: "color=", code: "color=" }],
    correct: 0,
    why: "A style needs a colon between its name and its value, like color: blue, and the colon was missing.",
    markup: "<h1>Team Signal</h1>",
  },
  {
    id: "css-medium", language: "css", difficulty: "medium",
    tokens: ["p", " ", "{", " ", "text-color", ":", " ", "gray", ";", " ", "}"],
    bug: 4,
    error: "1:5  ✖  Unexpected unknown property \"text-color\"  property-no-unknown",
    choices: [{ label: "color", code: "color" }, { label: "colors", code: "colors" }, { label: "font-color", code: "font-color" }],
    correct: 0,
    why: "CSS only knows certain style names, and the name for text color is simply color.",
    markup: "<p>Earned today</p>",
  },
  {
    id: "css-hard", language: "css", difficulty: "hard",
    tokens: ["h1", " ", "{", " ", "color", ":", " ", "navy", "\n", "font-size", ":", " ", "24px", ";", " ", "}"],
    bug: 7,
    error: "1:13  ✖  Unexpected unknown value \"navy font-size: 24px\" for property \"color\"  declaration-property-value-no-unknown",
    choices: [{ label: "navy;", code: "navy;" }, { label: "navy:", code: "navy:" }, { label: "navy,", code: "navy," }],
    correct: 0,
    why: "Each style must end with a semicolon; without one after navy, the next line was read as part of the color.",
    markup: "<h1>Team Signal</h1>",
  },
];

BUG_BASH.PUZZLES = PUZZLES;   // the puzzle bank, read as BUG_BASH.PUZZLES

export { BUG_BASH };
