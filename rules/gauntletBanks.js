/* Level 7 Graduation Gauntlet puzzle banks: the content for the six room puzzles. Pure data.
   No Rng draws, no timers, no DOM (Screen State Rule). The puzzle classes in Level7Puzzles.js
   pick from these banks with the seeded Rng at trial start. Every entry is proven by
   Tests/check_gauntlet_puzzles.js (unique answers, hints, loops). Beginner words only, work-appropriate,
   no real people or company data. Answers never reach a player view.

   allskate   Finish Line: each team (A to D) makes 2 statements about the finish order; for every team
              exactly one is true. Statement kinds: { t: "pos", team, n } "<team> finished nth" and
              { t: "before", a, b } "<a> finished ahead of <b>". The comment shows the one valid order.
   reception  Badge Barcode: 4 to 6 letter words that point to the Kitchen. Each puzzle gets its own
              seeded key (letter -> 4-bar pattern of thick "1" and thin "0" bars) with decoy letters.
   kitchen    Eavesdrop: single beginner tech words; 4 at a time flash for GAUNTLET.FLASH_MS each.
   breakout   Wiped Board: 6 boxes in a flow, each with a faint hint (1 or 2 letters kept, "_" for each
              wiped letter, so the length shows), plus 2 decoys as long as some real label. A hint may fit
              2 labels, but exactly one placement of 6 of the 8 labels fits every hint. A note sharpens
              when the board is right and points to the Wellness Room.
   wellness   Soften the Message: phrases of a stressed message; 3 are harsh, each with 3 replacements
              (the first listed is the right one; the puzzle shuffles them). The sign-off is fixed.
   hightea    Escape the Loop: the sponsor's opening, a short story with facts, and a flowchart from
              Start to Done with 3 yes-or-no decision boxes ("answer" is what the story's facts decide).
              A wrong branch runs through 1 or 2 steps, then its arrow points back to an earlier box. */

const GAUNTLET_BANKS = {
  allskate: {
    title: "Finish Line",
    prompt: "Four teams raced at All Skate. Each team said two things about the finish order: one is true and one is false. Put the teams in finish order.",
    puzzles: [
      { A: [{ t: "pos", team: "B", n: 1 }, { t: "pos", team: "B", n: 4 }],
        B: [{ t: "before", a: "A", b: "D" }, { t: "pos", team: "D", n: 4 }],
        C: [{ t: "pos", team: "C", n: 4 }, { t: "before", a: "C", b: "A" }],
        D: [{ t: "pos", team: "C", n: 3 }, { t: "before", a: "A", b: "B" }] },   // CADB
      { A: [{ t: "before", a: "D", b: "A" }, { t: "before", a: "C", b: "A" }],
        B: [{ t: "before", a: "B", b: "D" }, { t: "pos", team: "D", n: 3 }],
        C: [{ t: "before", a: "B", b: "C" }, { t: "before", a: "D", b: "C" }],
        D: [{ t: "pos", team: "D", n: 4 }, { t: "pos", team: "B", n: 3 }] },   // BCAD
      { A: [{ t: "before", a: "A", b: "D" }, { t: "before", a: "C", b: "A" }],
        B: [{ t: "pos", team: "C", n: 1 }, { t: "before", a: "B", b: "A" }],
        C: [{ t: "before", a: "C", b: "D" }, { t: "pos", team: "A", n: 2 }],
        D: [{ t: "pos", team: "B", n: 4 }, { t: "pos", team: "B", n: 2 }] },   // CDAB
      { A: [{ t: "pos", team: "A", n: 4 }, { t: "before", a: "D", b: "B" }],
        B: [{ t: "before", a: "A", b: "B" }, { t: "pos", team: "B", n: 1 }],
        C: [{ t: "pos", team: "C", n: 2 }, { t: "before", a: "C", b: "D" }],
        D: [{ t: "before", a: "B", b: "D" }, { t: "before", a: "D", b: "C" }] },   // DCAB
      { A: [{ t: "before", a: "D", b: "B" }, { t: "before", a: "D", b: "C" }],
        B: [{ t: "before", a: "D", b: "A" }, { t: "pos", team: "D", n: 1 }],
        C: [{ t: "pos", team: "C", n: 1 }, { t: "before", a: "C", b: "A" }],
        D: [{ t: "pos", team: "D", n: 2 }, { t: "pos", team: "B", n: 4 }] },   // BDCA
      { A: [{ t: "pos", team: "D", n: 4 }, { t: "before", a: "A", b: "D" }],
        B: [{ t: "pos", team: "C", n: 2 }, { t: "pos", team: "D", n: 1 }],
        C: [{ t: "before", a: "C", b: "A" }, { t: "pos", team: "B", n: 4 }],
        D: [{ t: "before", a: "B", b: "A" }, { t: "before", a: "D", b: "B" }] },   // ACDB
      { A: [{ t: "pos", team: "C", n: 3 }, { t: "pos", team: "B", n: 2 }],
        B: [{ t: "before", a: "C", b: "A" }, { t: "pos", team: "A", n: 1 }],
        C: [{ t: "pos", team: "A", n: 4 }, { t: "pos", team: "B", n: 1 }],
        D: [{ t: "before", a: "B", b: "C" }, { t: "before", a: "B", b: "D" }] },   // CBDA
    ],
  },

  reception: {
    title: "Badge Barcode",
    prompt: "The key card shows which bar pattern stands for which letter. Read the badge barcode and type the word.",
    words: ["KETTLE", "SNACK", "COFFEE", "TOAST", "SPOON", "FRIDGE", "BAGEL", "SINK"],
    keyLetters: 10,          // letters on each key card: the word's letters plus decoys
    bars: 4,                 // bars per letter (thick "1" or thin "0"): 16 possible patterns
  },

  kitchen: {
    title: "Eavesdrop",
    prompt: "Someone is talking in the Kitchen. Four tech words drift by, one at a time. Type all four (any order).",
    words: ["SERVER", "BROWSER", "CODE", "BUG", "LAPTOP", "CLOUD", "PASSWORD", "MOUSE", "KEYBOARD", "PIXEL",
            "EMAIL", "BACKUP", "LOGIN", "DATA", "WIFI", "FOLDER", "CURSOR", "SCREEN", "APP", "NETWORK"],
    perSet: 4,
    note: { from: "NULL", text: "Someone keeps slipping in and out of the Breakout Room." },
  },

  breakout: {
    title: "Wiped Board",
    prompt: "Someone wiped the sticky-note flow. Put the right label in each box. Two labels do not belong.",
    flows: [
      { name: "Sprint board",                    // Test/Rest and Show/Ship share a hint each
        boxes: [{ label: "Plan", hint: "P___" }, { label: "Code", hint: "C___" }, { label: "Test", hint: "_e__" },
                { label: "Show", hint: "S___" }, { label: "Ship", hint: "__i_" }, { label: "Rest", hint: "R___" }],
        decoys: ["Docs", "Task"],
        note: "Every sprint ends with rest. The Wellness Room is next." },
      { name: "Bug fix",                         // Report/Repeat and Repeat/Retest: a chain
        boxes: [{ label: "Report", hint: "__p___" }, { label: "Repeat", hint: "___e__" }, { label: "Debug", hint: "__b__" },
                { label: "Patch", hint: "P____" }, { label: "Retest", hint: "__t___" }, { label: "Close", hint: "C____" }],
        decoys: ["Ignore", "Delay"],
        note: "After the fix, take a breath. The Wellness Room is the next stop." },
      { name: "New feature",                     // Mock/Code and Review/Revise share a hint each
        boxes: [{ label: "Idea", hint: "I___" }, { label: "Mock", hint: "M___" }, { label: "Code", hint: "_o__" },
                { label: "Review", hint: "__v___" }, { label: "Revise", hint: "____s_" }, { label: "Release", hint: "__l____" }],
        decoys: ["Rewrite", "Remove"],
        note: "Shipped it? Good. Now rest. The Wellness Room is waiting." },
      { name: "First week",                      // Setup/Share, Login/Learn and Learn/Share: a chain
        boxes: [{ label: "Badge", hint: "B____" }, { label: "Setup", hint: "S____" }, { label: "Login", hint: "_o___" },
                { label: "Lunch", hint: "_u___" }, { label: "Learn", hint: "____n" }, { label: "Share", hint: "___r_" }],
        decoys: ["Leave", "Label"],
        note: "A good week ends with a pause. Find the Wellness Room." },
    ],
  },

  wellness: {
    title: "Soften the Message",
    prompt: "This message was sent in a rush. Click each harsh phrase and pick a calmer way to say it.",
    signOff: "See you at 4. The guest holds the key.",
    messages: [
      { to: "Jordan",
        phrases: [
          { text: "Jordan," },
          { text: "your slides are a mess.", harsh: ["your slides need a little cleanup.", "your slides are not good enough.", "fix your slides already."] },
          { text: "The demo is tomorrow at 10." },
          { text: "Stop ignoring my messages.", harsh: ["Can we find 10 minutes to talk today?", "Answer my messages.", "I guess my messages don't matter."] },
          { text: "I added notes in our team folder." },
          { text: "Just get it done.", harsh: ["Let me know if you want help finishing it.", "Just do your part.", "Fine, I'll do it myself."] },
        ] },
      { to: "Riley",
        phrases: [
          { text: "Riley, the login page broke again." },
          { text: "Why didn't you test it?", harsh: ["Can we walk through how it was tested?", "Did you even look at it?", "You never test anything."] },
          { text: "The client checks it at 3." },
          { text: "I can't keep cleaning up after you.", harsh: ["I'd like us to share the fixes.", "This is all on you.", "I'm tired of fixing your stuff."] },
          { text: "I put the error log in our team chat." },
          { text: "Fix it now.", harsh: ["Could you look at it before 2 so we have time to check?", "Fix it. No excuses.", "Fix it now or I'm telling our lead."] },
        ] },
      { to: "Casey",
        phrases: [
          { text: "Casey, quick note about standup." },
          { text: "You keep showing up late.", harsh: ["I noticed you've joined late a few times.", "You're always late.", "Being late is rude."] },
          { text: "Standup starts at 9." },
          { text: "Everyone is annoyed with you.", harsh: ["The team misses your updates when you're not there.", "Nobody wants to wait for you.", "People are talking about it."] },
          { text: "If mornings are hard, tell me." },
          { text: "Don't let it happen again.", harsh: ["Can we figure out a plan that works for you?", "Last warning.", "Do better."] },
        ] },
      { to: "Morgan",
        phrases: [
          { text: "Morgan, I read your review." },
          { text: "Your comments were rude.", harsh: ["Some of your comments felt sharp to me.", "Your comments were not okay.", "You were rude, period."] },
          { text: "I fixed the spacing you mentioned." },
          { text: "I don't need you telling me how to code.", harsh: ["Can we talk through the other changes together?", "I know how to code, thanks.", "Keep your opinions to yourself."] },
          { text: "The branch is ready again." },
          { text: "Approve it already.", harsh: ["Could you take another look today?", "Just approve it.", "Hurry up and approve it."] },
        ] },
    ],
  },

  hightea: {
    title: "Escape the Loop",
    opening: "In the shelter, one bag never fit, no matter how you turned it. A procedure works the same way. If a step sends you in circles, it doesn't belong. Leave it out.",
    prompt: "Follow the flowchart from Start to Done. Use the story's facts at every question.",
    charts: [
      { story: "The client meeting is at 2 in the Conference Room. The slides were approved this morning. The projector bulb burned out yesterday, and nobody has replaced it.",
        start: "s",
        boxes: [
          { id: "s", kind: "start", text: "Start: get ready for the client meeting", next: "d1" },
          { id: "d1", kind: "decision", text: "Are the slides approved?", yes: "d2", no: "w1", answer: "yes" },
          { id: "w1", kind: "step", text: "Ask your lead to approve the slides", next: "d1" },
          { id: "d2", kind: "decision", text: "Does the projector work?", yes: "w2", no: "b", answer: "no" },
          { id: "w2", kind: "step", text: "Plug in the projector", next: "w3" },
          { id: "w3", kind: "step", text: "Wait for the projector to warm up", next: "d1" },
          { id: "b", kind: "step", text: "Borrow the portable screen from Reception", next: "d3" },
          { id: "d3", kind: "decision", text: "Is the meeting before noon?", yes: "w4", no: "done", answer: "no" },
          { id: "w4", kind: "step", text: "Set up right now, before lunch", next: "b" },
          { id: "done", kind: "done", text: "Done: set up at 1:30 and greet the client" },
        ] },
      { story: "A teammate says the login page shows an error. You can make the same error happen on your laptop. The fix is one line, and your test passed on the first try.",
        start: "s",
        boxes: [
          { id: "s", kind: "start", text: "Start: a bug report comes in", next: "d1" },
          { id: "d1", kind: "decision", text: "Can you make the error happen again?", yes: "d2", no: "w1", answer: "yes" },
          { id: "w1", kind: "step", text: "Ask the reporter for more details", next: "d1" },
          { id: "d2", kind: "decision", text: "Is it a big change?", yes: "w2", no: "b", answer: "no" },
          { id: "w2", kind: "step", text: "Plan a bigger rewrite", next: "w3" },
          { id: "w3", kind: "step", text: "Wait for the next sprint", next: "d1" },
          { id: "b", kind: "step", text: "Make the fix and run the test", next: "d3" },
          { id: "d3", kind: "decision", text: "Did the test pass?", yes: "done", no: "w4", answer: "yes" },
          { id: "w4", kind: "step", text: "Change the fix again", next: "b" },
          { id: "done", kind: "done", text: "Done: send the fix for review" },
        ] },
      { story: "It is your first day on Floor 60. Your badge arrived last week, but IT is still setting up your laptop. Your buddy, Avery, is in the office today.",
        start: "s",
        boxes: [
          { id: "s", kind: "start", text: "Start: your first day", next: "d1" },
          { id: "d1", kind: "decision", text: "Did your badge arrive?", yes: "d2", no: "w1", answer: "yes" },
          { id: "w1", kind: "step", text: "Wait at the front desk for a badge", next: "s" },
          { id: "d2", kind: "decision", text: "Is your laptop ready?", yes: "w2", no: "a", answer: "no" },
          { id: "w2", kind: "step", text: "Log in to your laptop", next: "w3" },
          { id: "w3", kind: "step", text: "Install your tools", next: "d1" },
          { id: "a", kind: "step", text: "Read the team SOP while IT finishes", next: "d3" },
          { id: "d3", kind: "decision", text: "Is your buddy in today?", yes: "done", no: "w4", answer: "yes" },
          { id: "w4", kind: "step", text: "Email your buddy and wait", next: "a" },
          { id: "done", kind: "done", text: "Done: shadow Avery for the day" },
        ] },
    ],
  },
};

export { GAUNTLET_BANKS };
