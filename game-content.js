/* Screen text tables only (no functions and no game state).
   Loaded by index.html after rules/rules.bundle.js and before game.js. */

const WORDS=["JavaScript","Python","HTML","CSS","React","Node.js","SQL","Git","GitHub","API","JSON","TypeScript","Java","C#","Bash","Linux","Docker","Azure","AWS","Cloud","Figma","UX","Agile","Scrum","Sprint","Backlog","Debug","Deploy","Commit","Merge","Excel","Power BI","Base44","flexbox","<div>","async","await","function()","const","return","import","console.log","for loop","if/else","null","true","404","localhost","README","DevOps","Jira","Wireframe","Data","Kanban","Retro","Standup"];
const A=[{k:"focus",n:"Focus"},{k:"collab",n:"Collaboration"},{k:"initiative",n:"Initiative"},{k:"grit",n:"Grit"},{k:"composure",n:"Composure"}];
const TYPE_TEXT={
  coop:{blurb:"You lift the team. Strong at working with others and staying calm. Slower to jump in first.",pathDesc:"Cancel 1 teammate glitch with a gift in the gift window."},
  indep:{blurb:"You lock in and push through. Strong focus and grit. Teamwork costs you more.",pathDesc:"Make 1 correct accusation yourself."},
  contra:{blurb:"You question the system. Quick to act and hard to stop. Easier to rattle. Can sabotage.",pathDesc:"Get through 3 sabotage rounds without being caught."}};
const CLUES=[
  {level:1,id:"L",kind:"ERROR",where:"Sign-in screen",found:"The title ends in a capital L. Systems don't make typos by accident.",hint:"Something on the very first screen was spelled wrong."},
  {level:1,id:"id",kind:"WATCHER",where:"Your badge",found:"Your intern ID says ATTEMPT 02. You have been here before.",hint:"Your badge flickered. Did you read it closely?"}];
const STEPS=["Sign in","Menu","Wardrobe","Work style","Arrival","Briefing","Open Floor","Trial","Glitch Report","Stats Update"];
const FAC=[
  ["Players sign in with their i.c.stars email and the join code you give them.","Do NOT mention a simulation. If anyone asks about the capital L, say: \"Please report any issues to IT.\""],
  ["Tell everyone to press PLAY. How to Play is the onboarding packet; give the room 3 minutes with it."],
  ["About 5 minutes in the wardrobe. Names: letters, numbers and spaces only. No real names."],
  ["Work style is secret. Remind players: never tell anyone your type or your numbers.","Everyone ends with 24 total points and 3 hearts."],
  ["Intermission in All Skate. Teams of 4. Move players between teams if needed, then start Level 1."],
  ["Reveal: Fallout Shelter tests Grit. Every player pays 2 Grit after the trial."],
  ["Open Floor: players walk the office. Breakout Room = sabotage a teammate (Contrarians). High Tea = network with a guest for a hint. All Skate = reflect and plan. Conference Room has the emergency button. Kitchen = gift any teammate (also in the gift window).","Live game: ~3 minutes. Demo timer: 90 seconds."],
  ["Teams play Fallout Shelter (Grit, cost 2). Each player packs their own shelter floor with sleeping bags: tap a bag, turn it with Rotate or R, then tap a cell to place it. Tap a placed bag to pick it up. One bag is a decoy that never fits. The trial runs the full 2 minutes and never ends early.","Player score: (real bag cells + half the decoy cells) / free cells x 6, rounded down, +1 if the decoy is left out and at least 1 bag is placed (max 7; an empty floor scores 0). Team score is the average of all its players (idle, Stuck and bots included), plus light stat influence. Ties break random. Top half win."],
  ["All-hands meeting in the Conference Room. Each player may accuse one teammate.","Then open the 30-second gift window. Glitches lock in when it closes."],
  ["Win = 4 points, Loss = 2, glitched = 1. Bonuses: correct accusation +1, Skim, Cash Out. Players place points before the next trial is revealed. Hearts refill by 1."]];
const MEMOS=[["From: Management","Performance reviews are mandatory. Exit is not guaranteed."],["From: IT","We are aware of a typo on the sign-in screen. It is not a typo."],["From: Facilities","The Kitchen coffee machine has been restocked. Again. And again. And again."]];

/* Per-level briefing, ghost/tea hint, and host script tables (keyed by level 1 to 7). */
const BRIEFINGS={
  1:{
    header:"System Briefing · Level 1",
    title:"Fallout Shelter: Team Week",
    memo:"Fallout Shelter. The doors are sealed. Pack the sleeping bags so every free cell of floor is covered. Tap a bag, turn it with Rotate or R, then tap a cell to place it. Tap a placed bag to pick it up. One bag never fits. Leave it out. You have 2 minutes. Your team's average decides the ranking. Stay active. After 60 seconds with no input, a check-in pops up. Answer it within 15 seconds or you glitch. When asked, press Ready. The game waits for everyone.",
    phase:"Weeks 1–2: Team Week, teams formed, Medline RFP, Fallout Shelter",
    workshops:"LW2A Know Your Lens · LW2B Team Agreement",
  },
  2:{
    header:"System Briefing · Level 2",
    title:"Sprint 1: Back-Plan the Demo",
    memo:"Medline wants a demo in 4 days. Your team has more work than time. Each of you holds part of the client brief. Share what you know, pick the 2 tasks that matter, and put them in order. Plans change. Stay alert.",
    phase:"Weeks 2–4 (Sep 8 – Sep 25)",
    workshops:"LW3A Perception vs. Intent · LW3B Roles + Handoff · BW3B Prioritize Under Pressure · W3A 14-Week Budget · BW4A Credibility in Writing · BW4B Tell the Story · LW4A Act on Purpose Under Pressure · W4A Emotional Patterns Map",
  },
  3:{
    header:"System Briefing · Level 3",
    title:"The Mirror: Presentation Day",
    memo:"Today you present to Medline. The call opens in 30 seconds. Every active member must connect before the doors close, or the room empties and your team scores zero. Once you're in, crews are drawn at random. Setup Crew runs the steps in order: cables, sound, mic, deck, Q&A. Dance Crew keeps the audience awake. Attention drains from the moment showtime starts. Finish fast and finish clean.",
    phase:"Week 5 (Oct 1): Medline presentation and Q&A feedback",
    workshops:"Q&A prep · Presentation review",
  },
  4:{
    header:"System Briefing · Level 4",
    title:"Geek Week: Testing Challenge",
    memo:"Medline's review board meets at the end of the week, and the incident reports are still sitting in the database. Pull them up: complete each query by filling the blanks with the right keywords in the right clause order, then Check your work. A wrong check costs one mistake. The trial ends when the timer runs out, not a second before. Step up and close the gap.",
    phase:"Week 6 (Oct 5 – Oct 9): Geek Week, incident report pull for the Medline review",
    workshops:"LW6A Adaptability · LW6B Team Inclusion Audit · BW6B Organize for Outcomes · W6A Reframing for Growth",
  },
  5:{
    header:"System Briefing · Level 5",
    title:"Sprint 2: Blind Build",
    memo:"Signal needs its landing page today. One of you has seen the client's design. Everyone else has not. Client: watch the page and send hints. Builders: tune your section until it matches. The client may change their mind. Stay in sync.",
    phase:"Sprint 2, Oct 5 – Oct 30",
    workshops:"",
  },
  6:{
    header:"System Briefing · Level 6",
    title:"Sprint 3: Bug Bash",
    memo:"Final testing found bugs in the build. Each of you gets your own set of 5 broken lines of code. Find the piece that broke, then pick the fix. Every wrong try costs points. The trial ends when the timer runs out.",
    phase:"Sprint 3, Nov 2 – Nov 27",
    workshops:"",
  },
  7:{
    header:"System Briefing · Level 7",
    title:"Graduation: Final Performance Review",
    memo:`Week 14. Floor 60 reaches its final review. Place your final 3 points and face the exit check: ${EP.Player.GRAD_TOTAL} or more total points, every attribute at least ${EP.Player.GRAD_MIN}, and not Stuck. A completed secret path also counts as a win.`,
    phase:"Week 14 (Nov 30 – Dec 1): Dry run and final Medline presentation",
    workshops:"Final Performance Review",
  },
};
const LEVEL_HINTS={
  1:{
    ghosts:{
      "USER_???":"Did you read your badge? Read it again.",
      "ATTEMPT_01":"One bag never fits... leave it out.",
      "NULL":"Someone on Team Wren keeps slipping into the Breakout Room.",
    },
    tea:"My first week, we packed a supply closet and fought one box for an hour. It was never going to fit. Now I place the big pieces first, fill the gaps, and leave out what doesn't belong.",
  },
  2:{
    ghosts:{
      "ATTEMPT_01":"We locked our plan in early. Then the client changed everything.",
      "NULL":"Not every note is true. Check who wrote it.",
      "USER_???":"The news comes halfway through. Only one of you hears it first.",
    },
    tea:"On my first sprint, we committed to a plan on day one. Halfway through, our vendor went down and the plan was dead. Now I wait for the news before I commit. And whoever hears it first tells everyone.",
  },
  3:{
    ghosts:{
      "USER_???":"The doors closed with one of us still outside. They don't wait for stragglers. Neither does the client.",
      "ATTEMPT_01":"I grabbed the first deck I saw. Draft. Wrong version. The client only trusts what they signed.",
      "NULL":"Seventy to eighty-five. Louder is not better. When the crowd roars, pull the sound down.",
    },
    tea:"My first client demo, the projector cable didn't fit. We had tested everything except the room. Now I check the setup first, I keep the signed version of the deck in one place, and I know the client's problem cold before anyone asks me a question. A presentation fails in the setup long before it fails on stage.",
  },
  4:{
    ghosts:{
      "USER_???":"Every word you need is in the bank. The order is the whole answer.",
      "ATTEMPT_01":"I burned a mistake checking too soon. Fill every blank, read it once, then Check.",
      "NULL":"Filter first. Group second. Count before you sort. The database rewards patience.",
    },
    tea:"My first review board, I pulled every record in the system and sorted it at my desk. They only wanted the open cases. Now I filter before I group and count before I sort, and I never check my work in a rush. A wrong check costs more than a slow one.",
  },
  5:{
    ghosts:{
      "USER_???":"The client sees the design. You do not. Listen to the words, not the noise.",
      "ATTEMPT_01":"We all moved at once. Nobody knew which change helped.",
      "NULL":"The design can change. Check again before the end.",
    },
    tea:"When you cannot see the target, small steps and clear feedback beat big guesses.",
  },
  6:{
    ghosts:{
      "USER_???":"One floor left. Check your numbers before the final bell.",
      "ATTEMPT_01":"Five points is a steep price if your Focus is thin.",
      "NULL":"Every round counts toward who leaves Floor 60.",
    },
    tea:"At hand-off, the client only keeps what works cleanly. Cut the noise and ship what stands on its own.",
  },
  7:{
    ghosts:{
      "USER_???":`Every attribute at ${EP.Player.GRAD_MIN} or higher. Total ${EP.Player.GRAD_TOTAL}. Do the math.`,
      "ATTEMPT_01":"The elevator remembers everyone who stayed.",
      "NULL":"Even if the numbers miss, a second path still opens the door.",
    },
    tea:"There is no trick left on Floor 7. Either the record holds together or the contract renews.",
  },
};
const FAC_BY_LEVEL={
  1:{
    5:FAC[5],
    7:FAC[7],
  },
  2:{
    5:["Reveal: Sprint 1 tests Collaboration. Every player pays 3 Collaboration after the trial."],
    7:["Teams play Split Brief (Collaboration, cost 3). Each player gets private brief cards and can share up to 3 team notes (80 characters max).","Teams pick 2 tasks in order on the board. Halfway through the 180-second timer (at 90s), one active player per team gets a twist card.","Post-twist scoring is out of 5. Ties after influence break to the earliest Lock In after the twist fired, then random. Top half win."],
  },
  3:{
    5:["Level 3. Presentation Day. Read the memo. You present to the Medline client today."],
    7:{
      lobby:["Doors open. Connect to the call in the next 30 seconds. Anyone left outside, the whole team fails."],
      showtime:["Crews are locked. Setup, work your steps in order. Dancers, keep the room awake. Attention is draining. Go."],
    },
  },
  4:{
    5:["Reveal: Geek Week tests Initiative. Every player pays 4 Initiative after the trial."],
    7:["Teams play Geek Week (Initiative, cost 4). Each player gets their own queue of SQL puzzles: tap a keyword tile to fill the next blank, tap a filled blank to send it back, Check submits. A right answer moves to the next puzzle, a wrong one costs one mistake. The trial runs the full 3 minutes and never ends early.","Score is puzzles solved, averaged across the team, out of 15, plus light stat influence. Ties break to fewer team mistakes, then random. Top 2 of 4 teams win."],
  },
  5:{
    5:["Reveal: Sprint 2 tests Composure. Every player pays 4 Composure after the trial."],
    7:["Teams play Blind Build (Composure, cost 4). One teammate is the client and sees the target page settings. Every other teammate is a builder and owns one page section (color, alignment and size sliders), but never sees the targets: the client sends distance words (correct, very close, close, off, far, way off) with an optional closer or further trend, one hint every 2 seconds. With 60 seconds left the client changes their mind on one setting.","Score is how close every slider lands, averaged across the team as a percent out of 100, plus light stat influence. Ties break random. The trial runs the full 150 seconds. Top half win."],
  },
  6:{
    5:["Reveal: Sprint 3 tests Focus. Every player pays 5 Focus after the trial."],
    7:["Teams play Bug Bash (Focus, cost 5). Each player gets their own 5 code puzzles (2 easy, 2 medium, 1 hard): click the broken piece, then pick 1 of 3 fixes. The trial runs the full 150 seconds.","A fixed puzzle scores 100 minus 15 per wrong try (never below 25); an unfixed one scores 0. Team score is the average of all its players, plus light stat influence. Ties break random. Top half win."],
  },
  7:{
    5:["Final review: no trial cost. Players go straight to Graduation to place their final 3 points."],
    9:[`Graduation check: ${EP.Player.GRAD_TOTAL}+ total points, every attribute ${EP.Player.GRAD_MIN}+, not Stuck, or a completed secret path. Lock in final points or wait out the 60-second timer to see endings.`],
  },
};
/* Level 7: once All Skate is done, ATTEMPT_01 says this instead of the level hint. */
const GAUNTLET_ATTEMPT_LINE="Attempt 1 is logged and fades away. Pursue Attempt 2.";
const TIMER_LABELS={
  intermission:"Intermission",openFloor:"Open Floor",
  shelter:"The Trial",splitBrief:"The Trial",mirrorLobby:"The Trial",mirrorReveal:"The Trial",mirrorShowtime:"The Trial",geekWeek:"The Trial",blindBuild:"The Trial",bugBash:"The Trial",writing:"The Trial",
  glitchReport:"Glitch Report",giftWindow:"Gift Window",statsUpdate:"Stats Update",graduation:"Graduation",gauntlet:"Graduation Gauntlet"
};
const HOW_TO_PLAY={
  label:"Onboarding packet · Cycle 60",
  intro:"You've been given a second chance: a 14-week tech internship. Everything here looks normal. Learn fast, support your team and pass each review. Complete all 7 phases and pass your final <b>Performance Review</b> to exit. Interns who don't qualify are kept on for another contract.",
  note:"> note: exit_conditions could not be located. Continue anyway.",
  cards:[
    {chip:"b",title:"5 attributes",text:"Focus, Collaboration, Initiative, Grit and Composure. Each review tests one and costs points from it."},
    {chip:"r",title:"3 hearts",text:"They cover you when an attribute runs short. Refill 1 per round."},
    {chip:"p",title:"Glitches",text:"Below 0 and you glitch. A teammate's gift can save you. Glitch twice and you're stuck."},
    {chip:"g",title:"To exit",text:`By Level 7: ${EP.Player.GRAD_TOTAL}+ total points, every attribute ${EP.Player.GRAD_MIN}+, not stuck.`},
  ],
  extrasLabel:"Work style extras",
  extras:[
    {title:"Skim (Contrarian)",text:`+1 point for each round you sabotage and nobody catches you. Up to ${EP.Player.SKIM_MAX} per game. If you are caught: you lose that round's Skim and Exploit credit. You cannot sabotage next round on any team, or later on the team that caught you. Switching teams lets you sabotage again. Exploit progress you already have is never lost.`},
    {title:"Cash Out (Independent)",text:`Once per game at Stats Update, with full hearts: trade ${EP.Player.CASHOUT_COST} hearts for 1 point.`},
    {title:"Heart loss (Cooperative)",text:"When a teammate's glitch locks in, each Cooperative on the team loses 1 heart."},
    {title:"Gifts to Independents",text:"Independents cannot accept gifts. A gift to one comes back to you as a decline, and your hearts return."},
  ],
};
const GLITCH_FAREWELL={who:"ATTENDANT_06",line:"station 06 is dark. The pressure off the floor got to be a lot, so they stepped out to take care of real life. No strike, no mark. Their chair stays theirs."};
const ADMIN_LINES=[
  "Welcome to Floor 60. You don't remember the elevator ride. No one ever does.",
  "You agreed to all of this. You signed. You just don't remember signing.",
  "Out there, you are someone else. In here, you are an intern. The two of you will not meet.",
  "This is a 14-week internship. Seven floors. Every floor ends in a review, and every review costs you something.",
  "Pass all seven and the exit opens. Fail, and your contract is renewed. Indefinitely.",
  "You'll see things on this floor that aren't on the org chart. Don't follow them. Listen to them.",
  "You chose your work style. Your orientation lead will brief you now.",
  "One rule before you start. Stay active. Go quiet for a minute and I check on you. Miss my check-in and you glitch.",
  "When I ask if you're Ready, answer. The floor waits for everyone."];
const ROLE_BRIEF={
  coop:{lead:2,lines:["Hey, Cooperative! I'm Meep. On this floor you're the glue.","Your gifts cost only 1 heart per point. Gift any teammate during Open Floor or the gift window. A gift can pull a glitching teammate back to safety.","Watch out: you're slow to take Initiative. It caps at 4. And when a teammate's glitch locks in, you lose a heart too.","Your secret path is Lifeline. Cancel 1 teammate glitch with a gift and you win your own way, even if the floor goes badly."],face:"Collaboration +2 · Composure +2",weak:"Initiative caps at 4",watch:"A teammate's locked glitch costs you a heart."},
  indep:{lead:3,lines:["Signal received, Independent. I'm Projection.","You're strongest at Focus and Grit. You'll carry trials others can't.","Collaboration costs you more. 1 gift point costs 2 hearts, 2 points cost 3. And you can't accept gifts.","Your secret path is Auditor. Make 1 correct accusation yourself. Once per game, with full hearts, you can Cash Out 2 hearts for 1 point."],face:"Focus +2 · Grit +2",weak:"Collaboration caps at 4",watch:"Someone on your team may be sabotaging."},
  contra:{lead:1,lines:["So. You don't trust the system either. Good. I'm SYS-ADMIN 02.","From the Breakout Room you can sabotage a teammate. The first one each round costs 1 heart and drains 2 points.","At every all-hands, each teammate can accuse one person. Get caught and that round does not count. You cannot sabotage on any team next round, and never again on the team that caught you.","Your secret path is Exploit: 3 sabotage rounds nobody catches. Each uncaught round also pays +1 point, up to 2. Stay calm. Your Composure caps at 4."],face:"Initiative +2 · Grit +2",weak:"Composure caps at 4",watch:"Don't be the one who's always near the Breakout Room."}};
const HOST_LINES=[
  "Welcome, intern! Rules in a riddle: run alone, room by room, in order. Solve one, pay a point from a stat you pick, place your reward where you like.",
  "Too many mistakes? You may skip, but the reward slips away. The clock reads 10:00, so don't delay.",
  "Every build begins the same: align your team before you aim. Roll to the room that skates with no wheels."];
const GIFT_INFO_LINE="Your gift goes to the stat they're glitching in, or else their lowest stat with room. If they can't use all of it, decline, or don't answer in time, your hearts come back.";
