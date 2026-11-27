/* ---------- code rain ---------- */
const WORDS=["JavaScript","Python","HTML","CSS","React","Node.js","SQL","Git","GitHub","API","JSON","TypeScript","Java","C#","Bash","Linux","Docker","Azure","AWS","Cloud","Figma","UX","Agile","Scrum","Sprint","Backlog","Debug","Deploy","Commit","Merge","Excel","Power BI","Base44","flexbox","<div>","async","await","function()","const","return","import","console.log","for loop","if/else","null","true","404","localhost","README","DevOps","Jira","Wireframe","Data","Kanban","Retro","Standup"];
const cv=document.getElementById("rain"),cx=cv.getContext("2d");let cols=[],rainOn=false,FS=20,lastT=0,sized=false;
const pick=()=>WORDS[Math.floor(Math.random()*WORDS.length)];
function sizeRain(){const d=Math.min(2,window.devicePixelRatio||1);cv.width=innerWidth*d;cv.height=innerHeight*d;cx.setTransform(d,0,0,d,0,0);FS=innerWidth<600?16:20;const n=Math.ceil(innerWidth/(FS*1.2));cols=Array.from({length:n},()=>({w:pick(),i:0,y:-Math.random()*innerHeight*1.2,gap:0}));sized=true}
function rainFrame(t){
  if(!rainOn)return;requestAnimationFrame(rainFrame);if(t-lastT<60)return;lastT=t;
  cx.fillStyle="rgba(20,25,34,0.15)";cx.fillRect(0,0,innerWidth,innerHeight);
  cx.font=`${FS}px VT323, ui-monospace, monospace`;cx.textAlign="center";cx.textBaseline="top";
  cols.forEach((c,k)=>{const x=k*FS*1.2+FS/2;
    if(c.gap>0){c.gap--;return}
    const ch=c.w[c.i];
    if(c.y>-FS){cx.fillStyle=Math.random()<.05?"#e0394d":"#3a74ff";cx.fillText(ch,x,c.y-FS);cx.fillStyle="#cfe8ff";cx.fillText(ch,x,c.y)}
    c.y+=FS;c.i++;
    if(c.i>=c.w.length){c.i=0;c.w=pick();c.gap=1+Math.floor(Math.random()*3);c.y+=FS}
    if(c.y>innerHeight+FS){c.y=-Math.random()*innerHeight*.5;c.i=0;c.w=pick()}
  })}
function staticRain(){cx.clearRect(0,0,innerWidth,innerHeight);cx.font=`${FS}px VT323, monospace`;cx.textAlign="center";cx.textBaseline="top";cols.forEach((c,k)=>{const x=k*FS*1.2+FS/2;let y=Math.random()*innerHeight*.7;for(let i=0;i<c.w.length;i++){cx.fillStyle=`rgba(105,170,255,${.12+.45*(i/c.w.length)})`;cx.fillText(c.w[i],x,y);y+=FS}})}
function setRain(level){
  cv.style.opacity=String(level);
  if(!sized){sizeRain();if(matchMedia("(prefers-reduced-motion: reduce)").matches)staticRain();else{rainOn=true;requestAnimationFrame(rainFrame)}}
}
addEventListener("resize",()=>{if(sized){sizeRain();if(!rainOn)staticRain()}});

/* ---------- data ---------- */
const A=[{k:"focus",n:"Focus"},{k:"initiative",n:"Initiative"},{k:"collab",n:"Collaboration"},{k:"composure",n:"Composure"},{k:"grit",n:"Grit"}];
const AN=Object.fromEntries(A.map(a=>[a.k,a.n]));
/* Rule data lives in rules/*.js. These tables only add display text. */
const TYPE_TEXT={
  coop:{blurb:"You lift the team. Strong at working with others and staying calm. Slower to jump in first.",pathDesc:"Cancel 1 teammate glitch with a gift in the gift window."},
  indep:{blurb:"You lock in and push through. Strong focus and grit. Teamwork costs you more.",pathDesc:"Make 1 correct accusation yourself."},
  contra:{blurb:"You question the system. Quick to act and hard to stop. Easier to rattle. Can sabotage.",pathDesc:"Get through 3 sabotage rounds without being caught."}};
/* ct is the rules CharacterType. Ask it (T().ct.canSabotage(), ...) instead of checking the type name. */
const TYPES=Object.fromEntries(EP.CharacterType.all().map(ct=>[ct.key,{ct,n:ct.name,bonus:ct.bonus,pen:ct.penalty,path:ct.pathName,goal:ct.goal,...TYPE_TEXT[ct.key]}]));
/* "1 heart per point", or "1 point costs 2 hearts, 2 points cost 3" */
const giftCostText=ct=>ct.giftCost(1)===1&&ct.giftCost(2)===2?"1 heart per point":`1 point costs ${ct.giftCost(1)} hearts, 2 points cost ${ct.giftCost(2)}`;
const ROUNDS=EP.Round.LEVELS.map(l=>({n:l.n,name:l.name,a:l.attr,c:l.cost}));
const TEAM=[{n:"Juno",av:{body:1,skin:2,hair:7,hairC:3,top:1,topS:3,bot:0,botS:0,hat:4,extra:2,acc:0,tool:0}},{n:"Dex",av:{body:0,skin:8,hair:0,hairC:0,top:6,topS:2,bot:1,botS:0,hat:3,extra:0,acc:0,tool:3}},{n:"Mara",av:{body:0,skin:5,hair:9,hairC:1,top:2,topS:4,bot:0,botS:0,hat:0,extra:4,acc:1,tool:2}}];
const OTHERS=[{t:"Team Wren",p:["Rook","Ivy","Sol","Kai"]},{t:"Team Finch",p:["Tess","Omar","Bea","Lin"]},{t:"Team Heron",p:["Nia","Theo","Ruth","Ash"]}];
const SOP=EP.Trial.SopTrial.STEPS;   // the coffee SOP lives in the rules (Trial.SopTrial)
const DECOY=EP.Trial.SopTrial.ENDLESS;
const CLUES=[
  {id:"L",kind:"ERROR",where:"Sign-in screen",found:"The title ends in a capital L. Systems don't make typos by accident.",hint:"Something on the very first screen was spelled wrong."},
  {id:"id",kind:"WATCHER",where:"Your badge",found:"Your intern ID says ATTEMPT 02. You have been here before.",hint:"Your badge flickered. Did you read it closely?"},
  {id:"loop",kind:"LOOP",where:"SOP trial",found:"One SOP step told you to repeat forever. You left it out.",hint:"One step in the procedure didn't belong."}];
/* Level 3, Presentation Day: connect every team's machine, pull up the signed deck, hold the room.
   The audience attention meter is the trial timer; mistakes drain it faster. Attention left = score. */
const MIR_TEAMS=[
  {id:"kestrel",n:"Team Kestrel",port:"HDMI",me:true},
  {id:"wren",n:"Team Wren",port:"USB-C"},
  {id:"finch",n:"Team Finch",port:"AirLink"},
  {id:"heron",n:"Team Heron",port:"VGA"}];
const MIR_CABLES=["HDMI","USB-C","AirLink","VGA"];
const MIR_FILES=[
  {n:"MEDLINE_deck_v1_draft.pptx"},
  {n:"MEDLINE_deck_v2_client_comments.pptx"},
  {n:"MEDLINE_deck_v3_CLIENT_SIGNED.pptx",ok:1},
  {n:"MEDLINE_budget_v3.xlsx"},
  {n:"team_retro_cat_video.mp4"},
  {n:"DO_NOT_OPEN.exe"}];
const MIR_QA=[
  {q:"The client asks: \u201cSo what is the difference between an Incident and a Problem?\u201d In the dry run that answer was muddy. What do you do?",
   a:["Read the definition off the tablet, word for word.",
      "Give a one-line plain-English answer, then a real example from the Medline data.",
      "Say you will follow up by email and move on."],ok:1,
   why:"Plain language plus a real example is what landed with Medline."},
  {q:"A teammate freezes mid-answer and the room goes quiet. What is your move?",
   a:["Step in with one sentence that hands them an easy next line.",
      "Wait it out. They will find their place.",
      "Take over the rest of the answer yourself."],ok:0,
   why:"A quiet hand-off keeps them in the presentation and keeps the room with you."},
  {q:"Medline leans in: \u201cYour timeline slipped twice already. Why should we trust the new date?\u201d",
   a:["Repeat the new date, louder, and move on.",
      "Own the slips in one sentence, then show the two guardrails that hold the date.",
      "Blame the vendor and promise to escalate."],ok:1,
   why:"Owning the miss and showing the guardrails is what rebuilt trust in the dry run."}];
const MIR_DANCE_CAP=45;   // the dance crew can only hold so much attention
const MIR_ARROWS=["left","up","right","down"];
const MIR_ARROW_GLYPH={left:"←",up:"↑",right:"→",down:"↓"};
const MIR_TRAVEL=10;       // ticks a note spends sliding toward the hit frame (2 s)
/* The choreography the bot dancers perform when you are not on their crew: random every presentation. */
function mirSeq(){const out=[];while(out.length<64){const d=MIR_ARROWS[Math.floor(Math.random()*MIR_ARROWS.length)];
  const n=out.length;if(n>1&&out[n-1]===d&&out[n-2]===d)continue;out.push(d)}
  return out}
const MIR_MOVES=["does the spreadsheet shuffle","hits the debugger dab","moonwalks past the projector","does the merge-conflict wiggle","spins like a loading icon"];
const MIR_WHY=["a wifi hiccup","a frozen screen","a cat on the keyboard","a VPN drop","a headset firmware update","an untimely system update"];
const MIR_LOBBY_TICKS=120;   // 30 seconds to get everyone into the call, then the doors close
const MIR_SIG_ZONE=14;       // width of the green band on the signal sweep
/* When you draw the dance crew, the setup crew works through this schedule on its own (in ticks). */
const MIR_BOT_SETUP=[[16,"connected every machine"],[40,"locked the house sound"],[64,"cleared the mic check"],[88,"pulled up the signed deck"],[112,"survived the Q&A"],[136,"wrapped up"]];
/* phase: 0 = the connect-the-team lobby, 2 = the crew reveal, 1 = showtime (you play your own crew's game). */
const freshMirror=()=>({phase:0,pen:0,links:{},rack:[],rackBag:null,rackNext:0,fileTried:[],fileOrder:null,fileShuffleAt:0,deck:false,qaIdx:0,qaRight:0,qaDeadline:0,msg:"",out:false,fail:false,
  login:null,lobbyT:0,roles:null,readyT:0,baseBoost:0,danceBoost:0,combo:0,seq:mirSeq(),beat:-1,t:0,cam:0,camMsg:"",stumble:0,
  notes:[],nextNote:0,lastN:[],avatarMove:"",bsetup:0,
  sound:45,soundOk:false,hold:0,spikeAt:0,micRound:0,micIdx:0,micOk:false,micSeq:null,micHideAt:0});

/* Trials past this level are still being built; their Next card stays locked. */
const BUILT_LEVELS=5;
/* Anomalies: the 3 CLUES above are the only ones that count. Ghosts give hints only. */
const anomaliesFound=()=>CLUES.filter(c=>S.found[c.id]).length;
const STEPS=["Sign in","Menu","Wardrobe","Work style","Arrival","Briefing","Open Floor","Trial","Glitch Report","Stats Update"];
const FAC=[
  ["Players sign in with their i.c.stars email and the join code you give them.","Do NOT mention a simulation. If anyone asks about the capital L, say: \"Please report any issues to IT.\""],
  ["Tell everyone to press PLAY. How to Play is the onboarding packet; give the room 3 minutes with it."],
  ["About 5 minutes in the wardrobe. Names: letters, numbers and spaces only. No real names."],
  ["Work style is secret. Remind players: never tell anyone your type or your numbers.","Everyone ends with 24 total points and 3 hearts."],
  ["Intermission in All Skate. Teams of 4. Move players between teams if needed, then start Level 1."],
  ["Reveal: Boot Up tests Grit. Every player pays 2 Grit after the trial."],
  ["Open Floor: players walk the office. Breakout Room = sabotage a teammate (Contrarians). High Tea = network with a guest for a hint. All Skate = reflect and plan. Conference Room has the emergency button. Kitchen = gift any teammate (also in the gift window).","Live game: ~3 minutes. Demo timer: 90 seconds."],
  ["Teams play the SOP challenge (coffee). Each team scores 1 point per step in the right place, +1 if they leave out the endless step. The top half of teams win."],
  ["All-hands meeting in the Conference Room. Each player may accuse one teammate.","Then open the 30-second gift window. Glitches lock in when it closes."],
  ["Win = 4 points, Loss = 2, glitched = 1. Bonuses: correct accusation +1, Skim, Cash Out. Players place points before the next trial is revealed. Hearts refill by 1."]];
const MEMOS=[["From: Management","Performance reviews are mandatory. Exit is not guaranteed."],["From: IT","We are aware of a typo on the sign-in screen. It is not a typo."],["From: Facilities","The Kitchen coffee machine has been restocked. Again. And again. And again."]];
/* Host script lines for the in-level steps, per current level. Steps 0 to 4 stay as listed in FAC. */
function facLines(step){
  if(step<=4)return FAC[step];
  const r=R(),an=AN[r.attr];
  if(step===5)return[`Reveal: ${r.name} tests ${an}. Every player pays ${r.cost} ${an} after the trial.`];
  if(step===6)return FAC[6];
  if(step===7)return r.trialKind==="sop"?FAC[7]
    :r.trialKind==="mirror"?["Presentation Day: teams connect their machines, find the signed deck and hold the room. Attention left when the deck wraps up is the score (0 to 7)."]
    :r.trialKind==="geekWeek"?["Geek Week: each player gets their own queue of SQL puzzles. Tap a keyword tile to fill the next blank, tap a filled blank to send it back, Check submits. A right answer moves to the next puzzle, a wrong one costs one mistake. The trial runs the full 3 minutes and never ends early.","Score is puzzles solved, averaged across the team, out of 15, plus light stat influence. Ties break to fewer team mistakes, then random. Top 2 of 4 teams win."]
    :r.trialKind==="blindBuild"?["Blind Build: one teammate is the client and sees the target page settings. Every other teammate is a builder and owns one page section, but never sees the targets: the client sends distance words (correct, very close, close, off, far, way off) with an optional closer or further trend, one hint every 2 seconds. With 60 seconds left the client changes their mind on one setting.","Score is how close every slider lands, averaged across the team as a percent out of 100, plus light stat influence. Ties break random. Top 2 of 4 teams win."]
    :["This trial is a stand-in run by the System while its mini-game is being built. Read the result, then call the all-hands."];
  if(step===8)return FAC[8];
  return FAC[9];
}
/* Briefing content per level (step 5). The trial attribute and cost come from the rules. */
const BRIEFINGS={
  1:{title:"Boot Up: Team Week",
     memo:"Your first client, a national medical supply company, has sent a Request for Proposal. Before Sprint 1 starts on Sep 8, your team must show it has the grit to see a task through: write a Standard Operating Procedure everyone can follow.",
     phase:"Weeks 1\u20132: Team Week, teams formed, Medline RFP, SOP challenge",shops:"LW2A Know Your Lens · LW2B Team Agreement"},
  2:{title:"Sprint 1: Against the Timer",
     memo:"Sprint 1 is on. The backlog is in Plaky, the first Medline meeting is booked, and there is more work than time. Back-plan the sprint and hold your priorities when the clock starts.",
     phase:"Weeks 3\u20135: Sprint 1, backlog in Plaky, back-planning, first client meeting",shops:"Prioritization workshop · Status updates"},
  3:{title:"The Mirror: Presentation Day",
     memo:"Today your team gives its initial client presentation to Medline. Grab every teammate's signal in the green before the doors close, then the deal splits the team at random: the setup crew patches the rack off a moving cable belt, holds the sound steady while the crowd spikes it, taps back three rounds of mic orders from memory and grabs the signed deck out of a reshuffling drive, while the dance crew keeps the room alive on the rhythm lane. You play whichever crew you draw. Then the Q&A gauntlet comes rapid-fire, and every question is on a clock.",
     phase:"Weeks 5\u20136: The Mirror, initial client presentation, feedback and Q&A",shops:"Verbal Presence · Professional Presence"},
  4:{title:"Geek Week: Testing Challenge",
     memo:"Medline's review board meets at the end of the week, and the incident reports are still sitting in the database. Pull them up: complete each query by filling the blanks with the right keywords in the right clause order, then Check your work. A wrong check costs one mistake. The trial ends when the timer runs out, not a second before. Step up and close the gap.",
     phase:"Week 6 (Oct 5 \u2013 Oct 9): Geek Week, incident report pull for the Medline review",shops:"LW6A Adaptability · LW6B Team Inclusion Audit · BW6B Organize for Outcomes · W6A Reframing for Growth"},
  5:{title:"Sprint 2: Blind Build",
     memo:"Signal needs its landing page today. One of you has seen the client's design. Everyone else has not. Client: watch the page and send hints. Builders: tune your section until it matches. The client may change their mind. Stay in sync.",
     phase:"Weeks 7\u20138: Sprint 2, the Signal landing page build, client check-ins",shops:"LW7A Values Map · LW7B Working Blind · W7A Design Handoff"},
};

/* ---------- state ---------- */
const fresh=()=>({step:0,maxStep:0,menu:"map",email:"",code:"",found:{},
  av:{body:1,skin:7,hair:4,hairC:0,top:0,topS:1,bot:1,botS:1,hat:0,extra:3,acc:4,tool:4},name:"",draft:"",tab:"body",
  type:null,spend:{focus:0,initiative:0,collab:0,composure:0,grit:0},
  room:"studio",arrived:false,arr:"elev",arrLine:0,doorsDone:false,pos:{x:100,y:710},visited:{elevator:true},panel:false,wroom:"elevator",nearGhost:0,
  of:{msg:""},mmHidden:false,prog:{level:0,done:0},/* badge: highest level reached, levels completed */
  sop:{pile:[],inTime:true},/* pile: display order only. The board itself is in Game (G.sopBoard). */
  mirror:freshMirror(),
  pay:null,acc:{target:"",result:null},gw:{received:[],sent:[]},trialUI:{},   /* countdowns: Game deadlines */
  });
let S=fresh();

/* ---------- rules engine session ----------
   G is the Game object from rules/Game.js. It owns every rule number.
   ME is your Player. S above only holds screen state. */
let G=null,ME=null,MYTEAM=null;
const MATE=n=>G&&G.players.find(p=>p.name===n);
function newSession(){
  ({game:G,me:ME,team:MYTEAM}=EP.Bots.soloGame({me:{name:S.name,type:S.type,spend:S.spend},
    myTeam:{name:"Team Kestrel",mates:TEAM.map(p=>p.n)},others:OTHERS.map(o=>({name:o.t,players:o.p})),
    rng:EP.Rng.seeded(EP.Rng.randomSeed()),hooks:EP.Bots.hooks}));   /* seeded so the game can be saved; bots act through Game hooks */
}
/* Round progress comes from Game, not from screen flags. */
const floorOpen=()=>!!G&&G.step==="openFloor";
const sopDone=()=>!!G&&G.didRun("runTrial");
const accDone=()=>!!G&&G.didRun("endGlitchReport");
const gwClosed=()=>!!G&&G.didRun("lockIn");
const roundDone=()=>!!G&&G.didRun("finishRound");
function endSession(){if(gwView&&gwView.cleanup)gwView.cleanup();gwView=null;if(bbv&&bbv.cleanup)bbv.cleanup();bbv=null;G=null;ME=null;MYTEAM=null}
/* Sign out keeps only the display name, saved under the email. Look, tool and progress reset.
   The name comes back on the next sign-in with the same email. */
const NAMES={};
const nameKey=em=>String(em||"").trim().toLowerCase();
function savedName(em){const k=nameKey(em);if(NAMES[k])return NAMES[k];try{return (JSON.parse(localStorage.getItem("ep.names")||"{}"))[k]||""}catch(e){return ""}}
function saveName(em,name){const k=nameKey(em);if(!k||!name)return;NAMES[k]=name;try{const all=JSON.parse(localStorage.getItem("ep.names")||"{}");all[k]=name;localStorage.setItem("ep.names",JSON.stringify(all))}catch(e){}}
function signOut(){saveName(S.email,S.name);endSession();S=fresh();render()}
/* Ready Check popup: untimed one-click steps wait until every active player clicks Ready
   (rules/ReadyCheck.js). The screen reads counts only from G.readyView(ME) and sends clicks
   to G.markReady(ME); it keeps no ready copy of its own. readyFor is which button opened
   the popup (the step key it waits on), nothing else. */
let readyFor=null;
function readyPop(){let ov=$("#readyPop");if(ov)return ov;
  ov=document.createElement("div");ov.id="readyPop";ov.className="board-ov";ov.hidden=true;
  ov.innerHTML=`<div class="board-box ready-box"><span class="label">Ready check</span><p id="readyCt">Waiting for players: 0/0</p><div class="row"><button class="btn red" id="readyGo">Ready</button></div></div>`;
  document.body.appendChild(ov);
  $("#readyGo").onclick=()=>{if(G&&ME)G.markReady(ME);drawReadyPop()};
  return ov}
function readyUp(key){if(!G||!ME)return;readyFor=key;readyPop().hidden=false;drawReadyPop()}
function drawReadyPop(){const ov=$("#readyPop");if(!ov||ov.hidden)return;
  const v=G&&ME?G.readyView(ME):null;
  if(!v||v.step!==readyFor){ov.hidden=true;const key=readyFor;readyFor=null;readyNav(key);return}
  $("#readyCt").textContent=`Waiting for players: ${v.readyCount}/${v.total}`;
  const b=$("#readyGo");b.disabled=v.iAmReady;b.textContent=v.iAmReady?"You're ready":"Ready"}
/* The check completed (or the step moved on its own): run the navigation the button stood for. */
function readyNav(key){
  if(key==="intermission"){S.prog.level=Math.max(S.prog.level,G.level);if(S.step===9)resetRoundScreen();go(5)}
  else if(key==="briefing")go(6);
  else if(key==="trialRun")render();
  else if(key==="trialPay"){S.pay=G.lastTrialPay&&G.lastTrialPay.get(ME)||null;go(8)}
}
const nextLevel=()=>EP.Round.LEVELS[R().n]||null;
const canStartNext=()=>{const nx=nextLevel();return roundDone()&&!!nx&&nx.n<=BUILT_LEVELS};
/* Per-round screen state resets when a new level starts (the rules keep the history). */
function resetRoundScreen(){S.sop={pile:[],inTime:true};S.pay=null;S.acc={target:"",result:null};S.gw={received:[],sent:[]};S.of={msg:""};S.panel=false;S.mirror=freshMirror();S.trialUI={}}
/* The previous level is done: Start Level N opens a ready check, then the briefing (readyNav). */
const R=()=>G&&G.round?G.round:new EP.Round(1);

/* ---------- helpers ---------- */
const $=s=>document.querySelector(s);const $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const aOrAn=w=>(/^[aeiou]/i.test(w)?"an ":"a ")+w;   // "an Independent", "a Contrarian"
const shownName=()=>S.name||"Guest";   // one name source for the top bar and My Badge
const T=()=>TYPES[S.type];
const isBonus=k=>!!S.type&&T().ct.isBonus(k);
const maxOf=k=>S.type?T().ct.max(k):EP.CharacterType.MAX;
const spendLeft=()=>EP.Player.spendLeft(S.spend);
const total=()=>ME.total();
const fmt=x=>Math.floor(Math.max(0,x)/60)+":"+String(Math.max(0,x)%60).padStart(2,"0");
function cleanName(v){return v.replace(/[^A-Za-z0-9 ]/g,"").replace(/\s{2,}/g," ").replace(/^\s+/,"").slice(0,16)}
const status=()=>ME?ME.flag():"OK";
const flag=s=>`<span class="flag ${s==="At risk"?"risk":s}">${s}</span>`;
const HEART=on=>`<svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 20.5 3.2 12A5.3 5.3 0 0 1 12 4.6 5.3 5.3 0 0 1 20.8 12Z" fill="${on?"#e0394d":"#3a1520"}" stroke="#0b0e13" stroke-width="2.4" stroke-linejoin="round"/>${on?'<path d="M7 8.5a2.5 2.5 0 0 1 3-1.5" stroke="#ffb3bd" stroke-width="1.8" fill="none" stroke-linecap="round"/>':""}</svg>`;
/* Timers live in Game (Part 13): each timed step has a deadline. The countdown reads it.
   One page clock asks Game to close any timer that ran out (G.tick), then follows on screen. */
function drawTimer(){const e=$("#tmr");if(!e)return;const s=G?G.secondsLeft():null;e.hidden=s==null;e.textContent=fmt(s==null?0:s);e.classList.toggle("low",s!=null&&s<=10)}
function afterClose(closed){
  for(const n of closed){
    if(n==="intermission"){S.prog.level=Math.max(S.prog.level,G.level);if(S.step===4){go(5);continue}}
    else if(n==="openFloor"){if(S.step===6){go(7);continue}}
    else if(n==="sop"){S.sop.inTime=false;sopScored()}
    else if(n==="mirror"){S.mirror.out=true}   /* time up: the room walks out, the last score stands */
    else if(n==="glitchReport"){S.acc.target="";S.acc.result=null}   /* time up: Skip */
    else if(n==="statsUpdate")S.prog.done=Math.max(S.prog.done,G.level);
  }
  render()}
setInterval(()=>{if(!G)return;const closed=G.tick();if(closed.length)afterClose(closed);else drawTimer();drawReadyPop();mirrorTick();gwTick();bbTick()},250);

/* ---------- navigation ---------- */
function canBack(){if(S.step===0)return false;if(S.maxStep>=5&&S.step<=4)return false;return true}
function fwd(){
  switch(S.step){
    case 0:return{label:"Clock in ▶",ok:true,cls:"red"};
    case 1:return{label:"Play ▶",ok:true,cls:"red"};
    case 2:return{label:"Save look ▶",ok:S.draft.trim().length>=2,cls:"green"};
    case 3:return{label:"Confirm stats ▶",ok:!!S.type&&spendLeft()===0,cls:"red"};
    case 4:return S.arrived?{label:"Start Level 1 ▶",ok:true,cls:"red"}:{label:S.arr==="elev"?"Skip intro ▶":"Continue ▶",ok:S.arr!=="spawn",cls:"blue"};
    case 5:return{label:"Open the floor ▶",ok:true,cls:"red"};
    case 6:return{label:"Ready for trial ▶",ok:true,cls:"red"};
    case 7:return{label:"All-hands ▶",ok:sopDone(),cls:"red"};
    case 8:return{label:"Stats Update ▶",ok:gwClosed(),cls:"red"};
    case 9:{const nx=nextLevel();return roundDone()?(canStartNext()?{label:`Start Level ${nx.n} \u25b6`,ok:true,cls:"red"}:{label:`Level ${R().n+1} locked`,ok:false,cls:"soft"}):{label:"Lock in points",ok:placeLeft()===0,cls:"green"}}
  }
}
function goForward(){
  if(!fwd().ok)return;
  switch(S.step){
    case 0:$("#signForm").requestSubmit();return;
    case 1:go(2);return;
    case 2:S.name=S.draft.trim();if(S.wardFrom==="badge"){S.menu="badge";go(1)}else go(3);return;
    case 3:if(S.maxStep<5)newSession();go(4);return;
    case 4:if(!S.arrived){if(S.arr==="elev")skipArrival();else arrivalAdvance();return}readyUp("intermission");return;
    case 5:if(G.step==="briefing")readyUp("briefing");else go(6);return;   /* Briefing > Open Floor, once every active player is ready */
    case 6:applyOpenFloorEnd();go(7);return;
    case 7:if(G.didRun("payTrialCosts")){if(!S.pay&&G.lastTrialPay)S.pay=G.lastTrialPay.get(ME)||null;go(8)}else readyUp("trialPay");return;
    case 9:if(!roundDone()){lockPoints();return}if(canStartNext())readyUp("intermission");return;
    default:go(S.step+1);
  }
}
function updateNav(){
  const b=$("#navBack"),n=$("#navNext"),f=fwd();
  b.hidden=S.step===0;b.disabled=!canBack();
  b.textContent=S.step===1?"◀ Sign out":"◀ Back";
  n.textContent=f.label;n.disabled=!f.ok;n.className="btn "+f.cls;
  $("#navMid").textContent=f.ok||S.step===9?STEPS[S.step]:({2:"Type a name to continue",3:"Pick a style and place all 15 points",7:"Finish the trial first",8:"Finish the accusation and gift window"}[S.step]||STEPS[S.step]);
}

/* ---------- chrome ---------- */
const BANNER={4:"Intermission",6:"Open Floor",7:"The Trial"};
function chrome(){
  const inGame=S.step>=5;
  setRain(S.step===0?1:S.step===1?.18:.06);
  document.body.classList.toggle("menucur",S.step<=2);
  $("#topbar").hidden=S.step===0;
  $("#whoName").textContent=shownName();
  $("#boardBtn").hidden=!(G&&S.step>=5);   /* Progress board: from the Level 1 briefing on */
  $("#fsBtn").hidden=S.step<4;   /* Full screen: every game screen, from the lobby on */
  $("#where").textContent=inGame?`Level ${R().n} · ${R().name}`:STEPS[S.step];
  $("#stage").classList.toggle("boxed",S.step>=3);
  $("#steps").hidden=S.step<=1||(S.step===4&&!S.arrived);
  $("#steps").innerHTML=STEPS.map((t,i)=>`<li class="${i===S.step?"on":i<S.step?"done":""}">${t}</li>`).join("");
  $("#fac").innerHTML=`<span class="label">Host script · ${STEPS[S.step]}</span><ul>${facLines(S.step).map(l=>`<li>${esc(l)}</li>`).join("")}</ul>`;
  const bl=S.step===8?(!accDone()?"Glitch Report":!gwClosed()?"Gift Window":null):S.step===9?(roundDone()?null:"Stats Update"):BANNER[S.step];
  const cin=S.step===4&&!S.arrived;
  const showB=!cin&&!!bl&&!(S.step===4&&S.maxStep>=5)&&!(S.step===7&&sopDone())&&!(S.step===6&&!floorOpen());
  $("#banner").hidden=!showB;if(showB)$("#bannerT").textContent=bl;
  const h=$("#hud");
  if(!ME||S.step<4||cin){h.hidden=true}else{h.hidden=false;
  h.innerHTML=A.map(a=>{const v=ME.attrs[a.k];return `<div class="attr ${isBonus(a.k)?"bonus":""}"><div class="top"><span>${a.n}</span><span class="v ${v<0?"neg":""}">${v}/${maxOf(a.k)}</span></div><span class="trk"><i style="width:${Math.max(0,v)/maxOf(a.k)*100}%"></i></span></div>`}).join("")+
  `<div class="side"><div class="row" style="justify-content:space-between;gap:6px"><span class="label">Hearts</span><span class="hearts">${Array.from({length:EP.Hearts.CAP},(_,i)=>HEART(i<ME.hearts.count)).join("")}</span></div><div class="row" style="justify-content:space-between;gap:6px"><span class="label">Glitches</span><span class="label" id="hudGlitches" style="color:${ME.glitches?"var(--pink)":"var(--muted)"}">${ME.glitches}/${EP.Player.STUCK_AT}</span></div><div class="row" style="justify-content:space-between;gap:6px"><span class="label">Status</span>${flag(status())}</div><div class="row" style="justify-content:space-between;gap:6px"><span class="label">Anomalies</span><span class="label" style="color:var(--pink)">${anomaliesFound()}/${CLUES.length}</span></div></div>`;}
  updateNav();
}
/* The Wardrobe name box edits S.draft. S.name changes only on Save. */
function go(n){S.panel=false;if(n!==2)S.wardFrom=null;if(n===2&&S.step!==2)S.draft=S.name;S.step=n;S.maxStep=Math.max(S.maxStep,n);$(".wrap").scrollTo({top:0});render()}

/* ---------- views ---------- */
const V=[];
V[0]=()=>`<div class="login"><div class="login-inner">
  <div class="logo" aria-label="Exit_ProtocoL"><span class="w1">EXIT_</span><span class="w2">PROTOCO<button class="glitch-L ${S.found.L?"found":""}" id="theL" aria-label="Letter L">L</button></span></div>
  <div class="boot"><span>&gt; loading employee_profile ....... ok</span><span>&gt; assigning cohort CYCLE_60 ...... ok</span><span>&gt; checking exit_conditions ....... <span class="s">NOT FOUND</span></span></div>
  <div class="idcard"><div class="strip"><b>Employee access</b><span>i.c.stars only</span></div>
  <form id="signForm" novalidate>
    <div class="field"><label for="em">i.c.stars email</label><input type="email" id="em" autocomplete="email" placeholder="you@icstars.org" value="${esc(S.email)}"></div>
    <div class="field"><label for="jc">Join code</label><input type="text" id="jc" autocomplete="off" placeholder="FROM YOUR HOST" value="${esc(S.code)}" style="text-transform:uppercase"></div>
    <div class="err" id="signErr" role="alert"></div>
    <button class="btn red" type="submit">Clock in</button>
    <div class="row" style="justify-content:space-between"><span class="label">Demo code: CYCLE60</span><span class="barcode" style="width:120px"></span></div>
  </form></div></div></div>`;

function screenContent(){
  if(S.menu==="howto")return `<span class="title">How to Play</span><div class="rule"></div><p class="hint">Meet your instructors. Press Next on each one.</p>${dialogsHTML()}${packet()}`;
  if(S.menu==="memos")return `<span class="title">Memos</span><div class="rule"></div><div style="display:grid;gap:10px">${MEMOS.map(([f,t])=>`<div class="memo"><span class="label">${f}</span><p>${esc(t)}</p></div>`).join("")}</div>`;
  if(S.menu==="badge")return `<span class="title">My Badge</span><div class="rule"></div>${badgeCard()}`;
  return `<span class="rec">LIVE · FLOOR 60</span><span class="title">The Office</span><div class="rule"></div><div class="mapwrap fog">${minimapSVG(false)}</div><p class="hint">Floor 60 of 7 floors. You won't see the whole floor until you walk it. Rooms marked LVL stay locked until later levels. Press <b>Play</b> to design your character and take the elevator up.</p>`;
}
function badgeCard(){const idn=String(((S.name.length*37)+S.email.length*11)%900+100);
  return `<div class="badgecard"><div class="bc-pic">${avatarSVG(S.av,{label:"Badge photo"})}</div><div class="bc-data">
   <span class="wide"><span class="k">Employee ID</span><br><button class="idline ${S.found.id?"found":""}" id="idline" style="color:#13294b">060-${idn} · <span class="flick">ATTEMPT 02</span></button></span>
   <span class="wide"><span class="k">Display name</span><br><span class="v">${esc(shownName())}</span></span>
   <span><span class="k">Team</span><br><span class="v">Kestrel</span></span><span><span class="k">Cohort</span><br><span class="v">Cycle 60</span></span>
   <span><span class="k">Level</span><br><span class="v">${S.prog.level}</span></span><span><span class="k">XP · ${S.prog.done} of 7 levels</span><div class="xp"><i style="width:${Math.round(S.prog.done/7*100)}%"></i></div></span>
  </div></div><div class="row" style="justify-content:center"><button class="btn outline" id="toWardrobe">Change look</button><button class="btn outline" id="toName">Change name</button></div>`}
function packet(){return `<div style="display:grid;gap:12px">
  <div class="memo"><span class="label">Onboarding packet · Cycle 60</span><p>You've been given a second chance: a 14-week tech internship. Everything here looks normal. Learn fast, support your team and pass each review. Complete all 7 phases and pass your final <b>Performance Review</b> to exit. Interns who don't qualify are kept on for another contract.</p>
  <p style="font-family:var(--code);font-size:1.2rem;color:var(--red2)">&gt; note: exit_conditions could not be located. Continue anyway.</p></div>
  <div class="cols"><div class="panel"><span class="chip b">5 attributes</span><p>Focus, Initiative, Collaboration, Composure and Grit. Each review tests one and costs points from it.</p></div>
  <div class="panel"><span class="chip r">3 hearts</span><p>They cover you when an attribute runs short. Refill 1 per round.</p></div>
  <div class="panel"><span class="chip p">Glitches</span><p>Below 0 and you glitch. A teammate's gift can save you. Glitch twice and you're stuck.</p></div>
  <div class="panel"><span class="chip g">To exit</span><p>By Level 7: ${EP.Player.GRAD_TOTAL}+ total points, every attribute ${EP.Player.GRAD_MIN}+, not stuck.</p></div></div>
  <div class="panel"><span class="label">Work style extras</span><div class="cols"><div><b>Skim (Contrarian)</b><p class="hint">+1 point for each round you sabotage and nobody catches you. Up to ${EP.Player.SKIM_MAX} per game.</p></div><div><b>Cash Out (Independent)</b><p class="hint">Once per game at Stats Update, with full hearts: trade ${EP.Player.CASHOUT_COST} hearts for 1 point.</p></div><div><b>Heart loss (Cooperative)</b><p class="hint">When a teammate's glitch locks in, each Cooperative on the team loses 1 heart.</p></div><div><b>Gifts to Independents</b><p class="hint">Independents cannot accept gifts. A gift to one comes back to you as a decline, and your hearts return.</p></div></div></div>
  <div class="panel tw"><table class="levels"><thead><tr><th>Level</th><th>Phase</th><th>Tests</th><th>Cost</th></tr></thead><tbody>
  ${ROUNDS.map(r=>`<tr><td class="n">${r.n}</td><td>${r.name}</td><td>${r.a?"Revealed at briefing":"Final review"}</td><td class="n">${r.n===1?r.c:r.c?"?":"0"}</td></tr>`).join("")}
  </tbody></table></div></div>`}
V[1]=()=>`<div class="client">
  <div class="frame side-menu">
    <div class="mlogo"><span class="a">EXIT_</span><span class="b">PROTOCOL</span></div>
    <div class="menu-box">
      <button class="big red" id="play"><span class="art">${avatarSVG(S.av,{head:true,label:""})}</span>Play</button>
      <button class="big" id="howTo"><span class="art">${IC.clip}</span>How to play</button>
      <button class="big" id="wardrobe"><span class="art">${IC.hanger}</span>Wardrobe</button>
    </div>
    <div class="menu-box">
      <button class="small" data-menu="map" aria-pressed="${S.menu==="map"}">${IC.map}Office map</button>
      <button class="small" data-menu="memos" aria-pressed="${S.menu==="memos"}">${IC.memo}Memos</button>
      <button class="small" data-menu="badge" aria-pressed="${S.menu==="badge"}">${IC.badge}My badge</button>
      <button class="small" disabled aria-label="Settings, coming soon">${IC.wrench}<span>Settings <span class="soon">Coming soon</span></span></button>
    </div>
    <span class="ver">v1.1 · cycle_60 · build 060-10</span>
  </div>
  <div class="screen">${screenContent()}</div></div>`;

function swRow(key,list,label){return `<span class="label">${label}</span><div class="swg">${list.map((c,i)=>`<button class="sw" data-k="${key}" data-i="${i}" style="background:${c}" aria-label="${label} ${i+1}" aria-pressed="${S.av[key]===i}"></button>`).join("")}</div>`}
function itRow(key,list,label,head,legs){return `<span class="label">${label}</span><div class="itg">${list.map((o,i)=>`<button class="it" data-k="${key}" data-i="${i}" aria-pressed="${S.av[key]===i}">${avatarSVG({...S.av,[key]:i},{head,legs,label:o})}${o}</button>`).join("")}</div>`}
V[2]=()=>{const t=S.tab,a=S.av;let left="",nm="",tag="Equipped";
  if(t==="body"){left=`<h3>Character</h3>${itRow("body",BODY,"Pick one",false)}${swRow("skin",SKIN,"Skin tone")}`;nm=BODY[a.body]}
  else if(t==="hair"){left=`<h3>Hair</h3>${itRow("hair",HAIR,"Style",true)}${swRow("hairC",HAIRC,"Hair color")}`;nm=HAIR[a.hair]}
  else if(t==="outfit"){left=`<h3>Outfit</h3>${itRow("topS",TOP,"Top",false)}${swRow("top",CLOTH,"Top color")}${itRow("botS",BOT,"Bottoms",false,true)}${swRow("bot",BOTC,"Bottom color")}`;nm=TOP[a.topS]+" + "+BOT[a.botS]}
  else if(t==="acc"){left=`<h3>Accessories</h3>${itRow("hat",HAT,"Hats",true)}${itRow("extra",EXTRA,"Extras",true)}${swRow("acc",CLOTH,"Hat, wrap and accessory color")}`;nm=HAT[a.hat]==="None"?EXTRA[a.extra]:HAT[a.hat];if(HAT[a.hat]==="None"&&EXTRA[a.extra]==="None")tag="Nothing equipped"}
  else{left=`<h3>Tool</h3><p class="hint">Carry one office tool. Abilities are being playtested by the team.</p><div class="toolg">${TOOLS.map((x,i)=>`<button class="tl" data-k="tool" data-i="${i}" aria-pressed="${a.tool===i}" style="--r:${x.r}"><span class="ta">${pix(x.m,x.p)}</span><span><b>${x.n}</b><span class="rar">${x.rar}</span><span class="ab">${x.ab}</span><span class="td">${x.d}</span></span></button>`).join("")}</div>`;nm=TOOLS[a.tool].n}
  return `<div class="wardrobe">
  <div class="wtabs" role="tablist"><button class="xclose" id="closeW" aria-label="Back to menu">✕</button>${WTABS.map(([k,l])=>`<button class="wt" role="tab" data-tab="${k}" aria-selected="${t===k}" aria-label="${l}">${tabIcon(k)}<span>${l}</span></button>`).join("")}<button class="btn soft sm" id="rand" style="margin-left:auto">Randomize</button></div>
  <div class="wbody">
    <div class="wleft">${left}</div>
    <div class="wright"><div class="fig">${avatarSVG(a,{label:"Your character"})}</div><span class="eqname">${esc(nm)}</span><span class="eqtag">${tag}</span>
      <span class="toolchip">${pix(TOOLS[a.tool].m,TOOLS[a.tool].p,4)}${TOOLS[a.tool].n}</span>
      <div class="namebar"><label for="nm" class="label" style="color:var(--sky)">Display name</label><input type="text" id="nm" maxlength="16" value="${esc(S.draft)}" placeholder="2–16 characters"><span class="namemsg" id="nmMsg">Letters, numbers and spaces only. No real names.</span></div>
    </div>
  </div></div>`};

V[3]=()=>{const left=spendLeft(),P=EP.Player,CT=EP.CharacterType;return `<div><span class="chip p">Secret</span><h2 style="margin-top:8px">Pick your work style</h2><p class="hint" style="margin-top:6px">Only you and the host see this. Other players only see your character, name, team and status.</p></div>
<div class="types">${Object.entries(TYPES).map(([k,t])=>`<button class="type" data-type="${k}" aria-pressed="${S.type===k}" ${S.maxStep>=5?"disabled":""}><h3>${t.n}</h3><span style="opacity:.9">${t.blurb}</span>
  <span class="row" style="gap:6px">${t.bonus.map(b=>`<span class="tag b">+${P.BOOST} ${AN[b]}</span>`).join("")}<span class="tag p">${AN[t.pen]} max ${CT.PEN_MAX}</span></span>
  <span style="opacity:.9;font-size:.92rem"><b>Secret path · ${t.path}:</b> ${t.pathDesc}</span></button>`).join("")}</div>
${S.type?`<div class="row" style="justify-content:space-between"><h3>Spend your points</h3><span class="counter" style="color:${left?"var(--gold)":"var(--ok)"}">${left} of ${P.SPEND} left</span></div>
<p class="hint">Every attribute starts at ${P.START_EACH}. Bonus attributes get +${P.BOOST} after you confirm. Max is ${CT.MAX} (your weak attribute caps at ${CT.PEN_MAX}).</p>
<div class="buy">${A.map(a=>{const v=P.START_EACH+S.spend[a.k];return `<div class="brow"><span class="nm">${a.n}${isBonus(a.k)?`<span class="tag b">+${P.BOOST} bonus</span>`:""}${T().pen===a.k?`<span class="tag p">max ${CT.PEN_MAX}</span>`:""}</span>
  <span class="step"><button class="minus" data-dec="${a.k}" aria-label="Lower ${a.n}" ${!P.canLower(S.spend,a.k)?"disabled":""}>−</button><span class="val">${v}</span><button class="plus" data-inc="${a.k}" aria-label="Raise ${a.n}" ${!P.canRaise(S.type,S.spend,a.k)?"disabled":""}>+</button></span>
  <span class="fin">final ${P.startValue(S.type,S.spend,a.k)}</span></div>`}).join("")}</div>`:""}`};

function personRow(p,me){return `<div class="person"><span class="who">${avatarSVG(p.av,{head:true,label:p.n})}${esc(p.n)}${me?' <span class="tag m">you</span>':""}</span>${flag(p.st||"OK")}</div>`}
V[4]=()=>{const t=T();if(!S.arrived)return elevatorScene();return `<div class="row" style="justify-content:space-between"><div><span class="chip b">Lobby · Code ${esc(S.code)}</span><h2 style="margin-top:8px">Floor 60 · Find your team</h2></div><span class="hint">Your team is waiting in All Skate. Explore while the intermission runs.</span></div>
${worldHTML("lobby")}
<div class="cols">
  <div class="panel"><span class="label">Team Kestrel</span><div class="roster">${personRow({n:S.name,av:S.av,st:status()},true)}${TEAM.map(p=>personRow({...p,st:MATE(p.n).flag()})).join("")}</div></div>
  <div class="panel"><span class="label">Secret path · ${t.path} <span class="tag s">${t.n}</span></span><p>${t.pathDesc}</p><span class="hint">Progress ${ME.pathProgress} / ${t.goal}. Only you can see this.</span></div>
  ${G&&G.level===7?`<div class="panel"><span class="label">Graduation check</span>${gradChecks()}</div>`:""}
</div>`};
/* Trial scores on screen: whole numbers, 0 to 7. The rules keep the exact value for ranking. */
const shownScore=x=>Math.min(EP.Trial.MAX_BASE,Math.max(0,Math.round(x)));
function gradChecks(){const c=ME.gradChecks(),GT=EP.Player.GRAD_TOTAL,GM=EP.Player.GRAD_MIN;
  return `<div class="check"><span class="${c.totalOk?"y":"x"}">${c.totalOk?"✓":"✗"}</span><span>Total points ${c.total} (need ${GT}+)</span></div><div class="check"><span class="${c.lowestOk?"y":"x"}">${c.lowestOk?"✓":"✗"}</span><span>Lowest attribute ${c.lowest} (need ${GM}+)</span></div><div class="check"><span class="${c.glitchesOk?"y":"x"}">${c.glitchesOk?"✓":"✗"}</span><span>Glitches ${c.glitches} (stuck at ${EP.Player.STUCK_AT})</span></div>`}

V[5]=()=>{const b=BRIEFINGS[R().n]||{title:R().name,memo:`Level ${R().n}: ${R().trialName}.`,phase:"To be scheduled",shops:"To be announced"};
return `<div><span class="chip r">System Briefing · Level ${R().n}</span><h2 style="margin-top:8px">${b.title}</h2></div>
<div class="memo"><span class="label">Interoffice memo</span><p><b>To:</b> ${esc(S.name)}, Team Kestrel</p><p>${b.memo}</p></div>
<div class="cols"><div class="panel"><span class="label">This trial tests</span><h3>${AN[R().attr]}</h3></div><div class="panel"><span class="label">Cost for every player</span><h3>${R().cost} points</h3></div><div class="panel"><span class="label">Your ${AN[R().attr]}</span><h3>${ME.attrs[R().attr]}${isBonus(R().attr)?' <span class="tag b">bonus</span>':""}</h3><span class="hint">${ME.coversFromPoints(R().attr,R().cost)?"You can cover this.":"You'll need hearts to cover this."}</span></div></div>
<div class="cols"><div class="panel"><span class="label">Real phase</span><span>${b.phase}</span></div><div class="panel"><span class="label">Workshops</span><span>${b.shops}</span></div></div>`};

V[6]=()=>`<div class="row" style="justify-content:space-between"><div><span class="chip b">Open Floor</span><h2 style="margin-top:8px">Walk the office</h2></div><span class="hint">${!floorOpen()?"Open Floor is over. Press Ready for trial to continue.":"Kitchen = gift a teammate · Breakout Room = sabotage (Contrarians) · High Tea = network with a guest · Ghosts = whispers"}</span></div>
${worldHTML("floor")}`;

function sopView(){const s=S.sop,built=G.sopBoard(MYTEAM),res=(G.round.sopResults||{})[MYTEAM.id]||{right:0,endlessOut:false},rank=G.round.trial.ranking||[];const hit=G.round.drainOn(ME);return `<div><span class="chip r">The Trial · ${AN[R().attr]}</span><h2 style="margin-top:8px">Write the coffee SOP</h2></div>
${hit?`<div class="toast"><b>&gt; ALERT:</b> someone on your team sabotaged you. ${AN[R().attr]} −${hit}. Remember this at the all-hands.</div>`:""}
<p class="hint">Tap the steps in order. Leave out anything that doesn't belong. Tap a placed step to send it back. Score: 1 point per step in the right place, +1 for leaving out the step that doesn't belong (0 to 7). The top half of teams win.</p>
<div class="sop"><div><span class="label">Available steps</span><div class="pile">${sopPile().map((t,i)=>`<button class="scard" data-pile="${i}" ${sopDone()?"disabled":""}><span class="num">·</span><span>${esc(t)}</span></button>`).join("")||'<span class="hint">All steps placed.</span>'}</div></div>
<div><span class="label">Team SOP</span><div class="built">${built.map((t,i)=>`<button class="scard ${sopDone()?(SOP[i]===t?"right":"wrong"):""}" data-built="${i}" ${sopDone()?"disabled":""}><span class="num">${i+1}.</span><span>${esc(t)}</span></button>`).join("")||'<span class="hint">Nothing yet.</span>'}</div></div></div>
${sopDone()?`<div class="result"><b style="color:${MYTEAM.won?"var(--ok)":"var(--bad)"}">Team ${MYTEAM.won?"WIN":"LOSS"}. Score ${shownScore(rank.find(x=>x.team===MYTEAM).score)} of ${EP.Trial.SopTrial.MAX_SCORE}.</b><span class="hint">${res.right} of 6 steps in place${!built.length?", no steps placed":res.endlessOut?", extra step left out":", extra step included"}${s.inTime?"":", time ran out"}. Your team's ${AN[R().attr]} can move the score a little.</span><span class="hint">Ranking: ${rank.map(x=>`${x.place}. ${esc(x.team.name)} (${shownScore(x.score)})`).join(" · ")}. Top ${EP.Trial.winners(rank.length)} of ${rank.length} teams win.</span><span class="hint">Every player now pays ${R().cost} ${AN[R().attr]}. Press <b>All-hands</b> for the meeting.</span></div>`
:`<div class="row"><button class="btn green" id="check" ${built.length?"":"disabled"}>Submit SOP</button><button class="btn soft" id="reset">Start over</button></div>`}`};

/* The Trial screen depends on the level's trial kind. Level 1: SOP board (above).
   Level 3: Presentation Day. Levels with no mini-game yet: a stand-in run by the System. */
V[7]=()=>R().trialKind==="sop"?sopView():R().trialKind==="mirror"?mirrorView():R().trialKind==="geekWeek"?geekWeekView():R().trialKind==="blindBuild"?bbView():autoView();

function trialResult(extra=""){const rank=G.round.trial.ranking||[];const mine=rank.find(x=>x.team===MYTEAM);
  return `<div class="result"><b style="color:${MYTEAM.won?"var(--ok)":"var(--bad)"}">Team ${MYTEAM.won?"WIN":"LOSS"}. Score ${shownScore(mine.score)} of ${EP.Trial.MAX_BASE}.</b>${extra}
  <span class="hint">Ranking: ${rank.map(x=>`${x.place}. ${esc(x.team.name)} (${shownScore(x.score)})`).join(" · ")}. Top ${EP.Trial.winners(rank.length)} of ${rank.length} teams win.</span>
  <span class="hint">Every player now pays ${R().cost} ${AN[R().attr]}. Press <b>All-hands</b> for the meeting.</span></div>`}

/* Stand-in trial for levels whose mini-game is not built yet. */
function autoView(){const hit=G.round.drainOn(ME);
  return `<div><span class="chip r">The Trial · ${AN[R().attr]}</span><h2 style="margin-top:8px">${esc(R().trialName)}</h2></div>
${hit?`<div class="toast"><b>&gt; ALERT:</b> someone on your team sabotaged you. ${AN[R().attr]} −${hit}. Remember this at the all-hands.</div>`:""}
<p class="hint">This trial's mini-game is still being built by the team. For now the System runs it: your team's ${AN[R().attr]} nudges the outcome, and the top half of teams win.</p>
${sopDone()?trialResult():`<div class="row"><button class="btn green" id="runTrial">Run the trial</button></div>`}`}

/* Level 4 Geek Week: the puzzle screen lives in geekweek-view.js. gwView keeps the mounted view
   so bind, tick, and cleanup reach it between renders. */
let gwView=null;
function geekWeekView(){
  gwView=GeekWeekView.screen({game:G,me:ME,state:S.trialUI,
    header:()=>{const hit=G.round.drainOn(ME);return `<div><span class="chip r">The Trial · ${AN[R().attr]}</span><h2 style="margin-top:8px">${esc(R().name)}: ${esc(R().trialName)}</h2></div>${hit?`<div class="toast"><b>&gt; ALERT:</b> someone on your team sabotaged you. ${AN[R().attr]} −${hit}. Remember this at the all-hands.</div>`:""}`},
    costHint:()=>`Every player now pays ${R().cost} ${AN[R().attr]}. Press <b>All-hands</b> for the meeting.`,
    onRender:render});
  return gwView.html;
}
function gwTick(){if(S.step!==7||!G||!G.round||R().trialKind!=="geekWeek"||!gwView||!gwView.tick)return;const s=G.secondsLeft();gwView.tick(fmt(s==null?0:s),s!=null&&s<=10)}

/* Level 5 Blind Build: the page screen lives in blindbuild-view.js. bbv keeps the mounted view
   so bind, tick, and cleanup reach it between renders. */
let bbv=null;
function bbView(){
  bbv=BlindBuildView.screen({game:G,me:ME,state:S.trialUI,
    header:()=>{const hit=G.round.drainOn(ME);return `<div><span class="chip r">The Trial · ${AN[R().attr]}</span><h2 style="margin-top:8px">${esc(R().name)}: ${esc(R().trialName)}</h2></div>${hit?`<div class="toast"><b>&gt; ALERT:</b> someone on your team sabotaged you. ${AN[R().attr]} −${hit}. Remember this at the all-hands.</div>`:""}`},
    costHint:()=>`Every player now pays ${R().cost} ${AN[R().attr]}. Press <b>All-hands</b> for the meeting.`,
    onRender:render});
  return bbv.html;
}
function bbTick(){if(S.step!==7||!G||!G.round||R().trialKind!=="blindBuild"||!bbv||!bbv.tick)return;const s=G.secondsLeft();bbv.tick(fmt(s==null?0:s),s!=null&&s<=10)}

/* Audience attention: the trial timer counts down from 100%; mistakes drain it faster.
   baseBoost resets the meter to full when showtime starts; danceBoost is the dance crew holding the room. */
const mirAtt=()=>{const s=G?G.secondsLeft():null;const base=s==null?0:s/EP.Game.STEP_SECONDS.mirrorTrial*100;const m=S.mirror;return Math.max(0,Math.round(Math.min(100,base+m.baseBoost+m.danceBoost-m.pen)))};
/* The deal: everyone who made the call is shuffled, then dealt into two crews.
   Even split, the extra person lands on setup when odd. You play whichever crew you draw, never both. */
function mirRoles(){const m=S.mirror;
  if(m.roles)return m.roles;
  const inCall=m.login?m.login.filter(x=>x.in).map(x=>x.name):MYTEAM.members.map(p=>p.name);
  const pool=shuffle(MYTEAM.members.filter(p=>inCall.includes(p.name)));
  const setupN=Math.ceil(pool.length/2);
  m.roles={crew:pool.slice(0,setupN),hype:pool.slice(setupN)};
  return m.roles}
const meOnSetup=()=>mirRoles().crew.includes(ME);
/* The lobby: a signal-grab timing game, one sweeper per teammate. Built lazily. */
function mirLogin(){const m=S.mirror;if(m.login)return m.login;
  m.login=MYTEAM.members.map(p=>({name:p.name,me:p===ME,in:false,
    pos:Math.floor(Math.random()*100),dir:Math.random()<.5?-1:1,speed:7+Math.floor(Math.random()*4),
    zone:10+Math.floor(Math.random()*(100-MIR_SIG_ZONE-20)),miss:0}));
  return m.login}
function pushMirrorScore(){if(!G||!G.round||R().trialKind!=="mirror"||sopDone()||S.mirror.phase!==1)return;G.setMirrorScore(MYTEAM,mirAtt())}
function endMirror(out){if(sopDone())return;pushMirrorScore();S.mirror.out=!!out;G.closeTimer();render()}
function afterMirrorAction(){pushMirrorScore();if(S.mirror.phase===1&&mirAtt()<=0)endMirror(true);else render()}
/* Signal grab: tap a teammate when the sweep crosses their green band. A miss wobbles the line and speeds it up. */
function grabSignal(i){const m=S.mirror,L=mirLogin()[i];
  if(m.phase!==0||L.in)return;
  if(L.pos>=L.zone&&L.pos<=L.zone+MIR_SIG_ZONE){L.in=true;m.msg=L.name+" is in the call.";
    if(m.login.every(x=>x.in)){m.phase=2;m.readyT=0;
      const r=mirRoles();m.msg="Everyone is in. "+r.crew.length+" on setup, "+r.hype.length+" on dance. Showtime."}}
  else{L.miss++;L.speed=Math.min(16,L.speed+2);m.msg=L.name+" lost the signal ("+MIR_WHY[Math.floor(Math.random()*MIR_WHY.length)]+"). The sweep comes back faster."}
  render()}
/* The doors close: teammates still outside miss the presentation. If that includes you, the trial fails on the spot. */
function closeLobby(){const m=S.mirror;if(m.phase!==0)return;
  if(!mirLogin().find(x=>x.me).in){m.fail=true;m.msg="The doors closed with you still outside. The client presented to an empty chair.";endMirror(true);return}
  m.phase=2;m.readyT=0;
  const lost=mirLogin().filter(x=>!x.in).map(x=>x.name),r=mirRoles();
  m.msg=(lost.length?"Doors closed. "+lost.join(", ")+" never made it in. ":"Everyone made it. ")+r.crew.length+" on setup, "+r.hype.length+" on dance.";
  render()}
/* The dance game: notes slide left down the lane. Hit the matching arrow as one crosses the frame. */
function spawnNote(m){let d;do{d=MIR_ARROWS[Math.floor(Math.random()*MIR_ARROWS.length)]}while(m.lastN.length>1&&m.lastN[m.lastN.length-1]===d&&m.lastN[m.lastN.length-2]===d);
  m.lastN.push(d);if(m.lastN.length>2)m.lastN.shift();
  m.notes.push({d,t0:m.t,j:null,jT:0})}
const noteGap=m=>m.notes.length>40?4:m.notes.length>20?5:6;   // the tempo ramps up the longer you dance
function notesHTML(m){return `<span class="hitframe"><b class="perfect"></b></span>`+m.notes.map(n=>{if(n.j&&m.t-n.jT>2)return "";
  const prog=(m.t-n.t0)/MIR_TRAVEL;
  return `<span class="note ${n.j?"j"+n.j:""}" style="left:${Math.max(-6,(1-prog)*100)}%">${MIR_ARROW_GLYPH[n.d]}</span>`}).join("")}
function danceHit(dir){const m=S.mirror;
  if(S.step!==7||!G||!G.round||R().trialKind!=="mirror"||sopDone()||m.phase!==1||meOnSetup())return;
  let best=null,bd=99;
  for(const n of m.notes){if(n.j||n.d!==dir)continue;const d=Math.abs(m.t-(n.t0+MIR_TRAVEL));if(d<bd){bd=d;best=n}}
  if(best&&bd<=2){const perfect=bd<=1;best.j=perfect?"perfect":"good";best.jT=m.t;
    m.danceBoost=Math.min(MIR_DANCE_CAP,m.danceBoost+(perfect?3:2));m.combo++;m.avatarMove=dir;
    m.camMsg=(perfect?"PERFECT. the crowd is with you":"good. "+MIR_MOVES[m.cam++%MIR_MOVES.length])}
  else{m.combo=0;m.stumble=3;m.pen+=1;m.camMsg="off beat. the crowd winces (attention −1)"}
  afterMirrorAction()}
addEventListener("keydown",e=>{if(e.ctrlKey||e.shiftKey||e.altKey||e.metaKey)return;
  const d={ArrowLeft:"left",ArrowUp:"up",ArrowRight:"right",ArrowDown:"down"}[e.key];
  if(d&&S.step===7&&G&&G.round&&R().trialKind==="mirror"&&!sopDone()&&S.mirror.phase===1&&!meOnSetup()){e.preventDefault();danceHit(d)}});
/* When you dance, the setup crew works the deck on its own schedule, with the odd hiccup. */
function botSetupTick(m){const i=m.bsetup;if(i>=MIR_BOT_SETUP.length||m.t<MIR_BOT_SETUP[i][0])return;
  m.bsetup++;
  if(Math.random()<.3&&i<MIR_BOT_SETUP.length-1){m.pen+=3;m.camMsg="setup crew: "+MIR_BOT_SETUP[i][1]+", after a hiccup (attention −3)"}
  else m.camMsg="setup crew: "+MIR_BOT_SETUP[i][1];
  if(i===MIR_BOT_SETUP.length-1)endMirror(false);else render()}
/* The patch bay: cables ride a conveyor toward the plug frame. Click the machine that takes the cable inside the frame. */
const MIR_PLUG_TRAVEL=11;   // ticks a cable rides before it reaches the plug frame
function rackBag(m){if(m.rackBag&&m.rackBag.length)return m.rackBag;
  const need=MIR_TEAMS.filter(t=>!m.links[t.id]).map(t=>t.port);
  m.rackBag=shuffle(need.concat(need));   // doubles keep the belt moving while you hunt
  return m.rackBag}
const rackNeeds=t=>MIR_TEAMS.some(x=>!S.mirror.links[x.id]&&x.port===t);
function spawnCable(m){let type=null,bag=rackBag(m);
  while(bag.length){const c=bag.pop();if(rackNeeds(c)){type=c;break}}
  if(type)m.rack.push({type,t0:m.t,j:null,jT:0});else m.rackBag=null}
const rackGap=m=>Object.keys(m.links).length>2?4:Object.keys(m.links).length>0?5:6;   // the belt speeds up as you connect machines
function rackHTML(m){return `<span class="hitframe plug"><b></b></span>`+m.rack.map(c=>{if(c.j&&m.t-c.jT>2)return "";
  const prog=(m.t-c.t0)/MIR_PLUG_TRAVEL;
  return `<span class="note cablebit ${c.j?"j"+c.j:""}" style="left:${Math.max(-14,(1-prog)*100)}%">${c.type}</span>`}).join("")}
function plugCable(id){const m=S.mirror;
  if(S.step!==7||!G||!G.round||R().trialKind!=="mirror"||sopDone()||m.phase!==1||!meOnSetup())return;
  const t=MIR_TEAMS.find(x=>x.id===id);
  if(!t||m.links[id])return;
  let best=null,bd=99;
  for(const c of m.rack){if(c.j||c.type!==t.port)continue;const d=Math.abs(m.t-(c.t0+MIR_PLUG_TRAVEL));if(d<bd){bd=d;best=c}}
  if(best&&bd<=2){best.j="plug";best.jT=m.t;m.links[id]=t.port;
    const left=MIR_TEAMS.filter(x=>!m.links[x.id]).length;
    m.msg=t.n+" is on the projector. "+(left?left+" to go.":"Every machine is live. Sound check next.")}
  else{m.pen+=3;m.msg="Spark. "+t.n+" takes "+t.port+" and there is no "+t.port+" cable in the frame (attention \u22123)."}
  afterMirrorAction()}
/* Mic memory: three rounds, longer every round, flashed then hidden. */
const mirMicSeq=len=>Array.from({length:len},()=>1+Math.floor(Math.random()*4));
/* Page clock: the lobby sweep, the reveal, then showtime on whichever side you drew. */
function mirrorTick(){if(S.step!==7||!G||!G.round||R().trialKind!=="mirror"||sopDone())return;
  const m=S.mirror;
  if(m.phase===0){m.lobbyT++;
    if(m.lobbyT>=MIR_LOBBY_TICKS){closeLobby();return}
    mirLogin().forEach((L,i)=>{if(L.in)return;L.pos+=L.dir*L.speed;
      if(L.pos>=100){L.pos=100;L.dir=-1}else if(L.pos<=0){L.pos=0;L.dir=1}
      const f=$("#sig"+i+" i");if(f){f.style.left=L.pos+"%";f.classList.toggle("hot",L.pos>=L.zone&&L.pos<=L.zone+MIR_SIG_ZONE)}});
    const cd=$("#lobbyCd");if(cd)cd.textContent=Math.ceil((MIR_LOBBY_TICKS-m.lobbyT)/4)+"s";
    return}
  if(m.phase===2){m.readyT++;   // one breath to read the deal, then showtime
    if(m.readyT>=4){m.phase=1;const s=G.secondsLeft();m.baseBoost=100-(s==null?0:s/EP.Game.STEP_SECONDS.mirrorTrial*100);render()}
    return}
  m.t++;
  const hype=mirRoles().hype;
  if(meOnSetup()){
    const advanced=m.t%6===0;
    if(advanced){m.beat=(m.beat+1)%m.seq.length;
      const mv=$("#mvNow");if(mv)mv.textContent=MIR_ARROW_GLYPH[m.seq[m.beat]];
      const nx=$("#mvNext");if(nx)nx.textContent=[1,2].map(k=>MIR_ARROW_GLYPH[m.seq[(m.beat+k)%m.seq.length]]).join(" ");
      $$(".dancer").forEach(x=>{x.className="dancer";void x.offsetWidth;x.classList.add("mv-"+m.seq[m.beat])})}
    const dt=Math.max(6,12-2*hype.length);   // the dance crew holds the floor on its own
    if(m.t%dt===0&&hype.length&&m.danceBoost<MIR_DANCE_CAP){m.danceBoost++;m.camMsg=hype[m.cam%hype.length].name+" "+MIR_MOVES[m.cam%MIR_MOVES.length];m.cam++}
    const rackDone=MIR_TEAMS.every(t2=>m.links[t2.id]);
    if(!rackDone){   // the belt keeps feeding cables until every machine is live
      if(m.t>=m.rackNext){spawnCable(m);m.rackNext=m.t+rackGap(m)}
      for(const c of m.rack){if(!c.j&&m.t-(c.t0+MIR_PLUG_TRAVEL)>2){c.j="past";c.jT=m.t;
        if(rackNeeds(c.type)){rackBag(m).push(c.type);m.msg="the "+c.type+" cable slid past the frame. back on the belt."}}}
      const rl=$("#rackLane");if(rl)rl.innerHTML=rackHTML(m)}
    if(!m.soundOk&&rackDone){   // the house level keeps sliding back to 45, and the crowd spikes it
      if(!m.spikeAt)m.spikeAt=m.t+12+Math.floor(Math.random()*6);
      if(m.t>=m.spikeAt){m.sound=Math.min(110,m.sound+8+Math.floor(Math.random()*10));
        m.spikeAt=m.t+12+Math.floor(Math.random()*9);m.msg="The crowd whoops and the level jumps. Pull it back.";render()}
      m.sound=Math.max(0,Math.min(110,m.sound+(m.sound>45?-2:m.sound<45?2:0)+Math.round(Math.random()*3.4-1.7)));
      if(m.sound>=100){m.sound=45;m.hold=0;m.pen+=4;m.msg="FEEDBACK. The front row covers its ears. Back to 45 (attention −4).";render()}
      else{if(m.sound>=70&&m.sound<=85){m.hold++;
          if(m.hold>=12){m.soundOk=true;m.micSeq=mirMicSeq(3);m.micHideAt=m.t+9;m.msg="Steady. Sound locked at "+m.sound+". Mic check, round 1 of 3.";render()}}
        else m.hold=0;
        const f=$("#soundFill");if(f){f.style.width=Math.min(100,m.sound)+"%";f.classList.toggle("zone",m.sound>=70&&m.sound<=85)}
        const v=$("#soundVal");if(v)v.textContent=m.sound;
        const h=$("#holdN");if(h)h.textContent="holding "+(m.hold/4).toFixed(1)+"s of 3.0s"}}
    if(m.soundOk&&!m.micOk&&m.micSeq){const d2=$("#micSeqDisp");if(d2)d2.textContent=m.t<m.micHideAt?m.micSeq.join(" · "):"? ".repeat(m.micSeq.length).trim()+" (from memory)"}
    if(m.micOk&&!m.deck){   // the shared drive reshuffles itself every couple of seconds
      if(m.fileOrder===null){m.fileOrder=shuffle(MIR_FILES.map((f,i2)=>i2));m.fileShuffleAt=m.t+8}
      if(m.t>=m.fileShuffleAt){m.fileOrder=shuffle(MIR_FILES.map((f,i2)=>i2));m.fileShuffleAt=m.t+8;
        m.fileOrder.forEach((fi,pos)=>{const fb=$("#fileBtn"+fi);if(fb)fb.style.order=pos})}}
    if(m.deck&&m.qaIdx<MIR_QA.length){   // rapid-fire Q&A: answer before the bar empties
      if(!m.qaDeadline)m.qaDeadline=m.t+29;
      const leftT=Math.max(0,m.qaDeadline-m.t),qb=$("#qaCd i");
      if(qb){qb.style.width=Math.round(leftT/29*100)+"%";qb.classList.toggle("low",leftT<=8)}
      if(leftT<=0){m.pen+=5;m.qaIdx++;m.qaDeadline=m.qaIdx<MIR_QA.length?m.t+29:0;
        m.msg="You hesitate and the room cools (attention −5).";render()}}
  }else{
    botSetupTick(m);
    if(sopDone())return;   // the setup crew just wrapped the trial
    if(m.t>=m.nextNote){spawnNote(m);m.nextNote=m.t+noteGap(m)}
    for(const n of m.notes){if(!n.j&&m.t-(n.t0+MIR_TRAVEL)>2){n.j="miss";n.jT=m.t;m.combo=0;m.stumble=3;m.pen+=2;m.camMsg="a missed note. the crowd dips (attention −2)"}}
    const lane=$("#lane");if(lane)lane.innerHTML=notesHTML(m);
    const ds=$$(".dancer");
    if(m.stumble>0){m.stumble--;ds.forEach(x=>{x.className="dancer stumble"})}
    else if(m.avatarMove)ds.forEach(x=>{x.className="dancer mv-"+m.avatarMove});
  }
  const a=mirAtt();pushMirrorScore();
  const bar=$("#attnBar i");if(bar){bar.style.width=a+"%";bar.classList.toggle("low",a<=25)}
  const t=$("#attnPct");if(t)t.textContent=a+"%";
  const cam=$("#danceCam");if(cam)cam.textContent="> "+(m.camMsg||"waiting for the first move");
  const cb=$("#comboN");if(cb)cb.textContent="combo ×"+m.combo;
  if(a<=0)endMirror(true)}

/* Level 3, The Mirror: get the team connected, read the deal, then play your own crew's game. */
function mirrorView(){const m=S.mirror,hit=G.round.drainOn(ME),a=mirAtt();
  const res=(G.round.mirrorResults||{})[MYTEAM.id];
  const head=`<div class="preshead"><span class="chip r">The Trial · ${AN[R().attr]}</span><div class="presday">PRESENTATION DAY</div><span class="label">Level 3 · The Mirror · initial client presentation</span></div>
${hit?`<div class="toast"><b>&gt; ALERT:</b> someone on your team sabotaged you. ${AN[R().attr]} −${hit}. Remember this at the all-hands.</div>`:""}`;
  const attnBar=`<div class="attn"><span class="label">Audience attention</span><span class="atrk" id="attnBar"><i style="width:${a}%"></i></span><span class="apct" id="attnPct">${a}%</span></div>`;
  if(sopDone()){const left=res?res.attention:a;
    const failNote=m.fail?"You never made it into the call. The client presented to an empty chair.":left<=0?"The room emptied before the end.":"";
    return head+attnBar+trialResult(`${failNote?`<span class="failnote">TRIAL FAILED. ${failNote}</span>`:""}<span class="hint">Attention left: ${left}%${m.out?", the room walked out":""}. Your team's ${AN[R().attr]} can move the score a little.</span>`)}
  if(m.phase===0){const L=mirLogin();
    return head+`
<p class="hint">Medline is filing into the Conference Room. The doors close in <b id="lobbyCd">${Math.ceil((MIR_LOBBY_TICKS-m.lobbyT)/4)}s</b>. Get your whole team connected before that, or they miss the presentation. If <b>you</b> are not in, the trial fails on the spot.</p>
<div class="panel"><span class="label">Step 0 · Connect the team (a game, not a real login, never type a real password)</span>
  <p class="hint">Each teammate's signal sweeps back and forth. Tap them when the cursor crosses the green band to bring them in. Miss, and their connection wobbles and sweeps faster.</p>
  <div class="lobby">${L.map((x,i)=>`<button class="ltile sig ${x.in?"in":""}" data-login="${i}" ${x.in?"disabled":""}><span class="mname">${esc(x.name)}${x.me?' <span class="tag m">you</span>':""}</span><span class="atrk sig" id="sig${i}"><b class="zn" style="left:${x.zone}%;width:${MIR_SIG_ZONE}%"></b><i style="left:${x.pos}%" class="${x.pos>=x.zone&&x.pos<=x.zone+MIR_SIG_ZONE?"hot":""}"></i></span><span class="lstat">${x.in?"IN THE CALL":x.miss?"wobbling · speed +"+x.miss:"connecting…"}</span></button>`).join("")}</div></div>
${m.msg?`<div class="mmsg">&gt; ${esc(m.msg)}</div>`:""}`}
  const roles=mirRoles(),onSetup=meOnSetup();
  const crew=roles.crew.map(p=>p===ME?"you":esc(p.name)).join(", "),hype=roles.hype.map(p=>esc(p.name)).join(", ");
  if(m.phase===2)return head+`
<div class="panel ready"><div class="readybig">CREW LOCKED</div>
  <p class="hint"><b>You drew ${onSetup?"PRESENTATION SETUP":"the DANCE CREW"}.</b></p>
  <p class="hint"><b>Presentation crew:</b> ${crew}. <b>Dance crew:</b> ${hype||"nobody made it, the room is on its own"}.</p>
  <p class="hint">${onSetup?"You set the room up. The dance crew holds the audience without you.":"You keep the audience alive. The setup crew runs the deck without you."} Showtime in a second<span class="rdots">…</span></p></div>
${m.msg?`<div class="mmsg">&gt; ${esc(m.msg)}</div>`:""}`
  const rolesPanel=`<div class="panel roles"><span class="label">Roles · ${mirLogin().filter(x=>x.in).length} made the call, split ${roles.crew.length} and ${roles.hype.length}</span>
  <p class="hint"><b>You are on ${onSetup?"presentation setup":"the dance crew"}.</b> <b>Presentation crew:</b> ${crew}. <b>Dance crew:</b> ${hype||"nobody"}. Dealt at random; an odd team puts the extra person on setup.</p></div>`;
  const avFor=n=>{const t2=TEAM.find(x=>x.n===n);return t2?t2.av:S.av};
  if(!onSetup){
    return head+attnBar+rolesPanel+`
<div class="panel dpanel"><span class="label">You are the dance crew · keep the room alive</span>
  <div class="lane" id="lane">${notesHTML(m)}</div>
  <div class="dpad">${MIR_ARROWS.map(d=>`<button class="dkey" data-dance="${d}">${MIR_ARROW_GLYPH[d]}</button>`).join("")}<span class="combo" id="comboN">combo ×${m.combo}</span><span class="hint">boost +${m.danceBoost}/${MIR_DANCE_CAP}</span></div>
  <div class="dancers">${roles.hype.map(p=>`<div class="dancer ${m.avatarMove?"mv-"+m.avatarMove:""}" data-dancer>${avatarSVG(avFor(p.name),{label:p.name})}</div>`).join("")}</div>
  <div class="dcam" id="danceCam">&gt; ${esc(m.camMsg||"notes incoming. watch the frame.")}</div>
  <span class="hint">Notes slide left. Hit the matching arrow key (or tap a pad arrow) as a note crosses the frame: the inner band is PERFECT (+3), the outer band is good (+2). A missed note costs 2 attention, a stray press costs 1, and the tempo ramps up. Attention at zero and the room walks out.</span></div>
<div class="panel"><span class="label">Setup crew · live status</span>
  <div class="bstatus">${MIR_BOT_SETUP.map((s,i)=>`<span class="bstep ${i<m.bsetup?"done":i===m.bsetup?"now":""}">${i<m.bsetup?"✓":i===m.bsetup?"…":"·"} ${s[1]}</span>`).join("")}</div>
  <span class="hint">${crew} handle the deck. The trial ends when they wrap up, so keep the room until then.</span></div>
${m.msg?`<div class="mmsg">&gt; ${esc(m.msg)}</div>`:""}`}
  const allLinked=MIR_TEAMS.every(t=>m.links[t.id]);
  const qaOpen=m.deck&&m.qaIdx<MIR_QA.length;
  const inZone=m.sound>=70&&m.sound<=85;
  const cur=m.beat>=0?m.seq[m.beat]:null;
  return head+attnBar+rolesPanel+`
<p class="hint">Medline is seated in the Conference Room. Set the room up: connect every team's machine, hold the sound steady, clear the mic check from memory, pull up the signed deck. Attention left when you wrap up is your score (0 to 7). If it hits zero, the room walks out and the trial fails.</p>
<div class="panel"><span class="label">Step 1 · Patch the rack</span>
  <p class="hint">Cables ride the belt toward the plug frame. When one is inside the frame, click the machine that takes that plug. A wrong click sparks (3 attention). A cable that slides past loops back onto the belt, and the belt speeds up as you connect machines.</p>
  <div class="lane rack" id="rackLane">${rackHTML(m)}</div>
  <div class="mteams">${MIR_TEAMS.map(t=>{const linked=m.links[t.id];return `<button class="mteam ${linked?"on":""}" data-mteam="${t.id}" ${linked?"disabled":""}><span class="mname">${t.n}${t.me?' <span class="tag m">you</span>':""}</span><span class="mport">${linked?linked+" · connected":"PORT · "+t.port}</span><span class="mstat">${linked?"signal locked":"waiting for the cable"}</span></button>`}).join("")}</div></div>
${allLinked?`<div class="panel"><span class="label">Step 2 · Sound check · hold it steady</span>
  <p class="hint">The house level slides back to 45 and the crowd keeps spiking it upward. Nudge it into the green (70 to 85) and HOLD it there for 3 seconds while the room pushes back. Touch 100 and the feedback costs 4 attention.</p>
  <div class="mixer"><span class="atrk mix"><i id="soundFill" style="width:${Math.min(100,m.sound)}%" class="${inZone?"zone":""}"></i><b class="zn"></b></span><span class="apct" id="soundVal">${m.sound}</span></div>
  <div class="row">${[-10,5,10].map(g=>`<button class="btn soft sm" data-gain="${g}" ${m.soundOk?"disabled":""}>${g>0?"+"+g:g}</button>`).join("")}<span class="hint" id="holdN">${m.soundOk?"locked":"holding "+(m.hold/4).toFixed(1)+"s of 3.0s"}</span></div></div>`:""}
${m.soundOk?`<div class="panel"><span class="label">Step 3 · Mic check · three rounds from memory</span>
  <p class="hint">Round ${m.micRound+1} of 3. The facilitator flashes an order, then you tap it back from memory: <b id="micSeqDisp">${m.micSeq?(m.t<m.micHideAt?m.micSeq.join(" · "):"? ".repeat(m.micSeq.length).trim()+" (from memory)"):"…"}</b> Each round runs longer than the last. A wrong tap is feedback (4 attention) and a new order flashes.</p>
  <div class="mics">${[1,2,3,4].map(n=>`<button class="cable mic ${m.micOk||(m.micSeq&&m.t>=m.micHideAt&&m.micSeq.slice(0,m.micIdx).includes(n))?"done":""}" data-mic="${n}" ${m.micOk?"disabled":""}>MIC ${n}</button>`).join("")}<span class="hint">${m.micOk?"every channel is clean":"round "+(m.micRound+1)+" of 3 · "+m.micIdx+" of "+(m.micSeq?m.micSeq.length:3)}</span></div></div>`:""}
${m.micOk?`<div class="panel"><span class="label">Step 4 · Grab the deck · the drive keeps shuffling</span>
  <p class="hint">The shared drive reshuffles itself every couple of seconds. The sponsor's note: "The client signed off on version 3." Grab MEDLINE_deck_v3_CLIENT_SIGNED.pptx while you can find it. A wrong file costs 6 attention and the drive reshuffles out of spite.</p>
  <div class="mfiles" id="fileGrid">${MIR_FILES.map((f,i)=>{const tried=m.fileTried.includes(i);return `<button class="mfile ${tried?"bad":""} ${m.deck&&f.ok?"ok":""}" id="fileBtn${i}" style="order:${m.fileOrder?m.fileOrder.indexOf(i):i}" data-file="${i}" ${tried||m.deck?"disabled":""}>${esc(f.n)}</button>`}).join("")}</div></div>`:""}
${m.deck?`<div class="panel"><span class="label">Step 5 · The Q&A gauntlet · rapid fire</span>
  ${qaOpen?`<div class="mq">${esc(MIR_QA[m.qaIdx].q)}</div><span class="atrk qacd" id="qaCd"><i style="width:${m.qaDeadline?Math.round(Math.max(0,m.qaDeadline-m.t)/29*100):100}%"></i></span><div class="mqa">${MIR_QA[m.qaIdx].a.map((x,i)=>`<button class="mopt" data-qa="${i}"><span class="num">${i+1}.</span><span>${esc(x)}</span></button>`).join("")}</div><span class="hint">Answer before the bar empties. Hesitating costs 5 attention, a wrong answer costs 5, landing it buys 5 back.</span>`
  :`<p>The deck held. Medline is nodding.</p><div class="row"><button class="btn green" id="wrapUp">Wrap up the presentation</button></div>`}</div>`:""}
${roles.hype.length?`<div class="panel dpanel"><span class="label">Dance crew · holding the room for you</span>
  <div class="choreo"><span class="label">now</span><span class="mvg" id="mvNow">${cur?MIR_ARROW_GLYPH[cur]:"…"}</span><span class="label">next</span><span class="mvnext" id="mvNext">${[1,2].map(k=>MIR_ARROW_GLYPH[m.seq[(Math.max(0,m.beat)+k)%m.seq.length]]).join(" ")}</span></div>
  <div class="dancers">${roles.hype.map(p=>`<div class="dancer ${cur?"mv-"+cur:""}" data-dancer>${avatarSVG(avFor(p.name),{label:p.name})}</div>`).join("")}</div>
  <div class="dcam" id="danceCam">&gt; ${esc(m.camMsg||"the dance crew is warming up")}</div>
  <span class="hint">${hype} ${roles.hype.length>1?"dance":"dances"} on their own: +1 attention every few seconds, faster with more dancers. Their boost is +${m.danceBoost}/${MIR_DANCE_CAP}. Your job is the setup.</span></div>`:`<div class="panel"><span class="label">Dance crew</span><p class="hint">Nobody made the dance crew. Every second of attention is on you now.</p></div>`}
${m.msg?`<div class="mmsg">&gt; ${esc(m.msg)}</div>`:""}`}

V[8]=()=>{const p=S.pay||(G&&G.lastTrialPay?G.lastTrialPay.get(ME):null)||{before:0,after:0,heartsUsed:0},g=S.gw,a=S.acc,k=R().attr;return `<div class="meeting">All-hands meeting</div>
<div class="report shake"><span class="h">&gt; GLITCH REPORT: irregularities detected in your environment</span>
<span>&gt; trial: Team Kestrel ${MYTEAM.won?"WIN":"LOSS"} · cost paid: ${AN[k]} −${R().cost}</span>
${G.round.drainOn(ME)?`<span>&gt; sabotage before the trial: ${AN[k]} −${G.round.drainOn(ME)}</span>`:""}
<span>&gt; your ${AN[k]} at the trial: ${p.before} → ${p.after}${p.heartsUsed?` (hearts used: ${p.heartsUsed}, ${ME.rate(k)} per point)`:""}${p.after<0?` · <b style="color:var(--pink)">GLITCHING</b>`:""}</span>
${CLUES.map(c=>S.found[c.id]?`<div class="clue"><span class="tag s">${c.kind}</span><span><b>${c.where}.</b> ${esc(c.found)}</span></div>`:`<div class="clue"><span class="tag m">???</span><span>${esc(c.hint)}</span></div>`).join("")}
<span>&gt; please continue working normally.</span></div>
${accDone()?caughtNotices():""}
${accDone()&&ME.sabotagesThisRound?`<div class="toast">${ME.caughtThisRound?`<b>&gt; CAUGHT:</b> a teammate correctly accused you. This round does not count toward Exploit. You cannot sabotage on any team next round, or ever again while on this team.`:`<b>&gt; CLEAN:</b> nobody caught your sabotage. Exploit progress ${ME.pathProgress}/${T().goal}.`}</div>`:""}
<div class="panel"><span class="label">Accusation · one per player · teammates only</span>
${accDone()?`<p>${a.result===true?`<b style="color:var(--ok)">Correct.</b> ${esc(a.target)} sabotaged this round. You get +1 point at Stats Update.${T().ct.pathCounts(EP.CharacterType.PATH_EVENTS.correctAccusation)?` ${T().path} complete.`:""}`:a.result===false?`<b style="color:var(--bad)">Wrong.</b> ${esc(a.target)} didn't sabotage this round. ${a.safe?`Your Focus kept it from costing you anything.`:`You lost 1 point from your highest attribute.`}`:"You skipped your accusation."}</p>`
:`<p><b>Suspect a teammate? Accuse or Skip.</b></p><div class="row"><select id="accSel" style="max-width:240px" aria-label="Accuse a teammate"><option value="">Choose a teammate…</option>${MYTEAM.mates(ME).map(q=>`<option ${a.target===q.name?"selected":""}>${esc(q.name)}</option>`).join("")}</select><button class="btn red sm" id="accuse">Accuse</button><button class="btn soft sm" id="skipAcc">Skip</button></div><span class="hint">Correct: +1 point. Wrong: you lose 1 point from your highest attribute.</span><span class="hint">The Glitch Report ends on its own in ${EP.Game.AUTO_ADVANCE_SECONDS.glitchReport} seconds. No answer counts as Skip.</span>`}</div>
${accDone()?`<div class="panel"><div class="row" style="justify-content:space-between"><span class="label">Gift window</span>${gwClosed()?flag(status()):`<span class="hearts">${Array.from({length:EP.Hearts.CAP},(_,i)=>HEART(i<ME.hearts.count)).join("")}</span>`}</div>
  ${incomingGifts()}
  ${!gwClosed()?giftRoster():""}
  ${g.sent.map(m=>`<span class="okmsg">${esc(m)}</span>`).join("")}
  ${gwClosed()?`<p>${gwClosedText()}</p>`:`${gwOpenText()}<span class="hint">The gift window lasts ${EP.Game.STEP_SECONDS.giftWindow} seconds. Anything still below 0, or a missed check-in nobody saved, becomes a glitch when it closes.</span>`}
</div>`:""}`};

/* Gift window state for you. Never says "No glitch" while a glitch is pending or locked this round. */
function gwOpenText(){
  if(ME.attendancePending)return `<p><b style="color:var(--pink)">You missed the check-in. You are Glitching.</b> A teammate's gift can save you before the gift window closes.</p>`;
  if(ME.isGlitching())return `<p><b style="color:var(--pink)">You are Glitching.</b> A teammate's gift can save you before the gift window closes.</p>`;
  return ""}
function gwClosedText(){
  const n=`Glitches: ${ME.glitches}/${EP.Player.STUCK_AT}.`;
  if(ME.glitchedThisRound&&ME.attendanceGlitchThisRound)return `<b style="color:var(--pink)">Glitch locked in.</b> You missed the check-in and no gift saved you. Hearts set to 0. Your attributes are unchanged. ${n}`;
  if(ME.glitchedThisRound)return `<b style="color:var(--pink)">Glitch locked in.</b> Reboot: points taken evenly from your other attributes to bring it back to 1. Hearts set to 0. ${n}`;
  if(ME.isGlitchingAny())return `<b style="color:var(--pink)">You are Glitching.</b> ${n}`;
  return "Window closed. No glitch for you this round."}
/* Gift buttons for every teammate (Open Floor and gift window). Stuck players are spectators. */
const GIFT_RULE="They choose Accept or Decline. Accepted points go to their glitching attribute if they are Glitching, otherwise to their lowest attribute with room. You don't pick the attribute. If they decline, or don't answer before this step ends, your hearts come back.";
function giftRoster(){return `<p class="hint">${GIFT_RULE}</p><div class="roster">${MYTEAM.mates(ME).map(q=>`<div class="person"><span class="who">${avatarSVG(TEAM.find(x=>x.n===q.name).av,{head:true,label:q.name})}${esc(q.name)}</span><span class="row" style="gap:6px">${flag(q.flag())}${!q.isStuck()?[1,2].map(n=>{const c=EP.Gift.cost(ME,n),why=EP.Gift.check(ME,q,MYTEAM,n);return `<button class="btn green sm" data-gift="${esc(q.name)}" data-pts="${n}" ${why?`disabled title="${esc(why)}"`:""}>Gift ${n} (${c} heart${c>1?"s":""})</button>`}).join(""):""}</span></div>`).join("")}</div>`}
const plural=(n,w)=>`${n} ${w}${n===1?"":"s"}`;
function giftMsg(q,pts,g){
  /* An automatic refusal (Independent) reads exactly like a normal decline. Never mention the type. */
  if(g.status==="refused"||g.status==="declined")return `${q.name} declined your gift. Your hearts came back.`;
  if(g.status==="pending")return `Waiting for ${q.name} to answer. If they don't answer before this step ends, your hearts come back.`;
  return `${q.name} accepted your ${plural(pts,"point")} (−${plural(g.cost,"heart")}${g.discount?", 1 less thanks to your Collaboration":""}).${g.cancelled?` ${q.name} is safe.`:""}${g.cancelled&&T().ct.pathCounts(EP.CharacterType.PATH_EVENTS.rescue)?` ${T().path} complete.`:""}${g.overflow?` ${plural(g.overflow,"point")} had nowhere to go. Your hearts for them came back.`:""}`}
function bindGifts(onMsg){$$("[data-gift]").forEach(b=>b.onclick=()=>{const q=MATE(b.dataset.gift),pts=+b.dataset.pts,r=G.gift(ME,q,pts);if(!r.ok)return;EP.Bots.answer(G,r.gift,G.rng);onMsg(giftMsg(q,pts,r.gift));render()})}
/* Gifts sent to you: "Gift from [name]: Accept or Decline." */
function incomingGifts(){return G.round.gifts.map((x,i)=>{if(x.receiver!==ME||x.status==="refused")return "";const who=esc(x.giver.name),n=plural(x.pts,"point");
  if(x.status==="pending")return `<div class="person"><span><b>Gift from ${who}</b>: ${n}. Accept or Decline.</span><span class="row" style="gap:6px"><button class="btn green sm" data-ans="${i}" data-yes="1">Accept</button><button class="btn soft sm" data-ans="${i}" data-yes="0">Decline</button></span></div>`;
  if(x.status==="accepted")return `<span class="okmsg">You accepted ${n} from ${who}.${x.target?` It went to your ${AN[x.target]}.`:""}</span>`;
  if(x.status==="declined")return `<span class="hint">You declined ${who}'s gift. It went back to them.</span>`;
  return `<span class="hint">${who}'s gift expired with no answer. It went back to them.</span>`}).join("")}
function bindIncoming(){$$("[data-ans]").forEach(b=>b.onclick=()=>{const gft=G.round.gifts[+b.dataset.ans];if(!G.answerGift(gft,b.dataset.yes==="1").ok)return;render()})}
/* All-hands: as soon as accusations resolve, announce any teammate caught sabotaging. (If you were caught, your own notice shows instead.) */
function caughtNotices(){return G.round.caughtOn(MYTEAM,ME).map(q=>`<div class="toast"><b>&gt; CAUGHT:</b> ${esc(q.name)} was caught sabotaging. They cannot sabotage this team again.</div>`).join("")}
function placeLeft(){return ME?ME.placeLeft(ME.draft):0}
V[9]=()=>{const left=placeLeft();const t=T();const got=roundDone()?ME.placedThisRound:ME.earned;const nx=EP.Round.LEVELS[R().n]||null;
return `<div><span class="chip g">Stats Update</span><h2 style="margin-top:8px">Level ${R().n} complete, ${esc(S.name)}</h2></div>
<div class="result"><b>You earned ${got} point${got===1?"":"s"}.</b><span class="hint">${[...((G.round.earnings||{})[ME.id]||[]),...(ME.cashedOutThisRound?["Cash Out: +1"]:[])].map(esc).join(" · ")}</span></div>
${!roundDone()&&ME.canCashOut()?`<div class="panel"><span class="label">Cash Out · once per game</span><p>Spend 2 hearts for +1 point. Only works with full hearts.</p><button class="btn green sm" id="cashOut">Cash Out</button></div>`:""}
${roundDone()?"":`<div class="row" style="justify-content:space-between"><h3>Place your points</h3><span class="counter" style="color:${left?"var(--gold)":"var(--ok)"}">${left} left</span></div>
<p class="hint">Place them now. The next trial's attribute stays hidden until the next briefing.${nx?` Level ${nx.n} costs ${nx.cost}.`:""}</p>
<p class="hint">Stats Update ends on its own when the timer at the top runs out. It started when the gift window closed. Points you have not placed go in automatically, the same way bots place theirs.</p>
<div class="buy">${A.map(a=>{const v=ME.attrs[a.k]+(ME.draft[a.k]||0);return `<div class="brow"><span class="nm">${a.n}${isBonus(a.k)?'<span class="tag b">bonus</span>':""}</span><span class="step"><button class="minus" data-pdec="${a.k}" aria-label="Remove from ${a.n}" ${!ME.canUnplace(ME.draft,a.k)?"disabled":""}>−</button><span class="val">${v}</span><button class="plus" data-pinc="${a.k}" aria-label="Add to ${a.n}" ${!ME.canPlace(ME.draft,a.k)?"disabled":""}>+</button></span><span class="fin">max ${maxOf(a.k)}</span></div>`}).join("")}</div>`}
<div class="cols"><div class="panel"><span class="label">Status</span>${flag(status())}<span class="hint">At risk means one of your attributes, even with the hearts that could cover it, could not pay a cost of ${EP.Player.AT_RISK_COST}. This ${EP.Player.AT_RISK_COST} is a fixed safety check for every level. It is not the next trial's cost.</span></div>
<div class="panel"><span class="label">Your abilities · only you see these</span>${ME.abilityLines().map(l=>`<span class="hint">${esc(l.text)}</span>`).join("")}</div>
${R().n===7?`<div class="panel"><span class="label">Graduation check</span>${gradChecks()}</div>`:""}
<div class="panel"><span class="label">Secret path · ${t.path}</span><span>${ME.pathDone?"Complete. This counts as a win.":`Progress ${ME.pathProgress} / ${t.goal}`}</span></div></div>
${roundDone()?`<div class="locked ${canStartNext()?"open":""}"><div><span class="label">Next · Level ${nx?nx.n:""}</span><h3>${nx?nx.name:""}</h3><span class="hint">${nx?nx.trialName:""} · Trial cost ${nx?nx.cost:""} · Attribute revealed at the briefing</span></div><span class="tag ${canStartNext()?"g":"m"}">${canStartNext()?"UNLOCKED":"LOCKED"}</span></div>${canStartNext()?`<p class="hint">Press <b>Start Level ${nx.n}</b> below to move on.</p>`:""}<div class="row"><button class="btn blue" id="replay">Replay from Level 1</button><button class="btn soft" id="restart">Back to sign-in</button></div>`:""}`};

/* ================= ARRIVAL (elevator → ADMIN_0 → role lead → spawn) ================= */
function adminFig(){return `<g transform="translate(440 210)">
<rect x="34" y="200" width="18" height="70" rx="6" fill="#141922" stroke="#0b0e13" stroke-width="4"/><rect x="68" y="200" width="18" height="70" rx="6" fill="#141922" stroke="#0b0e13" stroke-width="4"/>
<rect x="8" y="110" width="22" height="80" rx="10" fill="#1d232e" stroke="#0b0e13" stroke-width="4"/><rect x="90" y="110" width="22" height="80" rx="10" fill="#1d232e" stroke="#0b0e13" stroke-width="4"/>
<rect x="24" y="100" width="72" height="110" rx="18" fill="#1d232e" stroke="#0b0e13" stroke-width="4"/><path d="M48 104 L60 150 L72 104" fill="#f2f5f8" stroke="#0b0e13" stroke-width="3"/><path d="M60 112 l-5 6 5 26 5 -26z" fill="#e0394d" stroke="#0b0e13" stroke-width="2"/>
<rect x="52" y="88" width="16" height="14" fill="#4a5568" stroke="#0b0e13" stroke-width="4"/>
<rect x="10" y="10" width="100" height="80" rx="16" fill="#e6ecf2" stroke="#0b0e13" stroke-width="5"/><rect x="20" y="20" width="80" height="60" rx="10" fill="#0d141c" stroke="#0b0e13" stroke-width="3"/>
<rect x="38" y="46" width="16" height="4" fill="#f2f5f8"/><rect x="66" y="46" width="16" height="4" fill="#f2f5f8"/><rect x="54" y="62" width="12" height="3" fill="#f2f5f8" opacity=".6"/></g>`}
/* While the type lead speaks, the lead stands in the doorway instead of ADMIN_0. */
function leadInDoor(){const d=DIALOGS[ROLE_BRIEF[S.type].lead];return d.draw("talk").replace("<svg ",'<svg x="400" y="230" width="200" height="240" ')}
function adminPortrait(){return `<svg viewBox="440 210 120 160">${adminFig()}</svg>`}
function elevatorScene(){const open=S.arr!=="elev",opening=open&&!S.doorsDone;
  return `<div class="cine"><svg viewBox="0 0 1000 600" class="cinesvg" role="img" aria-label="First-person view from inside an elevator">
  <defs><linearGradient id="lob" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d1220"/><stop offset=".55" stop-color="#1b2540"/><stop offset="1" stop-color="#0b0e13"/></linearGradient>
  <radialGradient id="spot" cx=".5" cy=".75" r=".5"><stop offset="0" stop-color="rgba(255,236,190,.35)"/><stop offset="1" stop-color="rgba(255,236,190,0)"/></radialGradient></defs>
  <rect width="1000" height="600" fill="url(#lob)"/>
  ${[0,1,2,3,4,5,6,7].map(i=>`<path d="M500 330 L${-200+i*200} 600" stroke="#2a3448" stroke-width="2"/>`).join("")}
  ${[0,1,2,3].map(i=>`<path d="M${330-i*60} ${380+i*50} H${670+i*60}" stroke="#2a3448" stroke-width="2"/>`).join("")}
  <rect x="300" y="110" width="400" height="220" fill="#111827" stroke="#2a3448" stroke-width="3"/>
  ${[0,1,2,3,4].map(i=>`<rect x="${320+i*76}" y="130" width="60" height="70" fill="#0b0e13" stroke="#2a3448"/><rect x="${330+i*76}" y="140" width="40" height="${10+((i*7)%30)}" fill="#e0394d" opacity=".25"/>`).join("")}
  <text x="500" y="100" text-anchor="middle" font-family="Pixelify Sans,monospace" font-size="22" fill="#e0394d" opacity=".75">FLOOR 60 · ORIENTATION</text>
  <ellipse cx="500" cy="500" rx="200" ry="60" fill="url(#spot)"/>
  ${S.arr==="role"||S.arr==="spawn"?leadInDoor():`<g class="adm ${open?"in":""} ${opening?"opening":""}">${adminFig()}</g>`}
  <g class="door l ${open?"open":""} ${opening?"opening":""}"><rect x="180" y="60" width="320" height="480" fill="#8d97a6" stroke="#0b0e13" stroke-width="6"/><path d="M200 80 V520" stroke="#a9b2bf" stroke-width="4"/><rect x="470" y="260" width="12" height="80" rx="4" fill="#5b6577"/></g>
  <g class="door r ${open?"open":""} ${opening?"opening":""}"><rect x="500" y="60" width="320" height="480" fill="#8d97a6" stroke="#0b0e13" stroke-width="6"/><path d="M800 80 V520" stroke="#a9b2bf" stroke-width="4"/><rect x="518" y="260" width="12" height="80" rx="4" fill="#5b6577"/></g>
  <polygon points="0,0 180,60 180,540 0,600" fill="#5b6577" stroke="#0b0e13" stroke-width="6"/><polygon points="1000,0 820,60 820,540 1000,600" fill="#4a5568" stroke="#0b0e13" stroke-width="6"/>
  <polygon points="0,0 1000,0 820,60 180,60" fill="#2a3140" stroke="#0b0e13" stroke-width="6"/><rect x="380" y="16" width="240" height="14" rx="6" fill="#fffbe8" opacity=".9"/>
  <polygon points="0,600 180,540 820,540 1000,600" fill="#2a2f3a" stroke="#0b0e13" stroke-width="6"/>
  <rect x="440" y="20" width="120" height="34" rx="6" fill="#0b0e13"/><text id="flr" x="500" y="46" text-anchor="middle" font-family="Pixelify Sans,monospace" font-weight="700" font-size="24" fill="#e0394d">▲ ${open?"60":"01"}</text>
  <g transform="translate(880 250)"><rect x="-30" y="-10" width="64" height="150" rx="8" fill="#2a3140" stroke="#0b0e13" stroke-width="5"/>${[0,1,2,3,4,5].map(i=>`<circle cx="${i%2?16:-12}" cy="${14+Math.floor(i/2)*40}" r="10" fill="${i===5?"#e0394d":"#cbd3dc"}" stroke="#0b0e13" stroke-width="3"/>`).join("")}</g>
  </svg>
  ${S.arr==="elev"?`<div class="cinecap">Connecting<span class="dotsanim">...</span></div>`:""}
  ${S.arr==="admin"?vnBox("ADMIN_0","Host",adminPortrait(),ADMIN_LINES[S.arrLine],S.arrLine,ADMIN_LINES.length):""}
  ${S.arr==="role"?roleBrief():""}
  ${S.arr==="elev"||S.arr==="admin"?`<button class="btn soft sm cineskip" id="skipIntro">Skip intro ▶</button>`:""}
  ${S.arr==="spawn"?`<div class="spawn"><div class="spfig">${avatarSVG(S.av,{label:S.name})}</div><span class="sptxt">SPAWNING ${esc(S.name.toUpperCase())} · FLOOR 60</span></div>`:""}
  </div>`}
const ADMIN_LINES=[
  "Welcome to Floor 60. You don't remember the elevator ride. No one ever does.",
  "You agreed to all of this. You signed. You just don't remember signing.",
  "Out there, you are someone else. In here, you are an intern. The two of you will not meet.",
  "This is a 14-week internship. Seven floors. Every floor ends in a review, and every review costs you something.",
  "Pass all seven and the exit opens. Fail, and your contract is renewed. Indefinitely.",
  "You'll see things on this floor that aren't on the org chart. Don't follow them. Listen to them.",
  "You chose your work style. Your orientation lead will brief you now."];
const ROLE_BRIEF={
  coop:{lead:2,lines:["Hey, Cooperative! I'm Meep. On this floor you're the glue.","Your gifts cost only 1 heart per point. Gift any teammate during Open Floor or the gift window. A gift can pull a glitching teammate back to safety.","Watch out: you're slow to take Initiative. It caps at 4. And when a teammate's glitch locks in, you lose a heart too.","Your secret path is Lifeline. Cancel 1 teammate glitch with a gift and you win your own way, even if the floor goes badly."],face:"Collaboration +2 · Composure +2",weak:"Initiative caps at 4",watch:"A teammate's locked glitch costs you a heart."},
  indep:{lead:3,lines:["Signal received, Independent. I'm Projection.","You're strongest at Focus and Grit. You'll carry trials others can't.","Collaboration costs you more. 1 gift point costs 2 hearts, 2 points cost 3. And you can't accept gifts.","Your secret path is Auditor. Make 1 correct accusation yourself. Once per game, with full hearts, you can Cash Out 2 hearts for 1 point."],face:"Focus +2 · Grit +2",weak:"Collaboration caps at 4",watch:"Someone on your team may be sabotaging."},
  contra:{lead:1,lines:["So. You don't trust the system either. Good. I'm SYS-ADMIN 02.","From the Breakout Room you can sabotage a teammate. The first one each round costs 1 heart and drains 2 points.","At every all-hands, each teammate can accuse one person. Get caught and that round does not count. You cannot sabotage on any team next round, and never again on the team that caught you.","Your secret path is Exploit: 3 sabotage rounds nobody catches. Each uncaught round also pays +1 point, up to 2. Stay calm. Your Composure caps at 4."],face:"Initiative +2 · Grit +2",weak:"Composure caps at 4",watch:"Don't be the one who's always near the Breakout Room."}};
function vnBox(who,role,portrait,line,i,n,extra=""){return `<div class="vn"><div class="vnp">${portrait}</div><div class="vnt"><div class="vnh"><b>${who}</b><span class="chip b">${role}</span></div><p class="vnl">${esc(line)}</p>${extra}<div class="vnf"><span class="dots">${Array.from({length:n},(_,j)=>`<i class="${j<=i?"on":""}"></i>`).join("")}</span><span class="label">Press Continue</span></div></div></div>`}
function roleBrief(){const rb=ROLE_BRIEF[S.type],d=DIALOGS[rb.lead],t=T();
  const dossier=`<div class="dossier"><span><b>Strengths</b>${rb.face}</span><span><b>Weakness</b>${rb.weak}</span><span><b>Gifts</b>${giftCostText(t.ct)}</span><span><b>Secret path</b>${t.path}</span><span class="w"><b>Watch for</b>${rb.watch}</span></div>`;
  return vnBox(d.who,t.n+" briefing",`<div class="vnportrait">${d.draw("talk")}</div>`,rb.lines[S.arrLine],S.arrLine,rb.lines.length,S.arrLine===rb.lines.length-1?dossier:"")}
/* Skip intro: skips the elevator animation, all dialogue and the spawn, straight to the floor. */
/* Skip intro skips the elevator and ADMIN_0 only. The work-style briefing is never skippable. */
function skipArrival(){elevTimers.forEach(clearTimeout);elevTimers=[];S.doorsDone=true;S.arr="role";S.arrLine=0;render()}
function arrivalAdvance(){
  if(S.arr==="elev"){S.arr="admin";S.arrLine=0;render();return}
  if(S.arr==="admin"){if(S.arrLine<ADMIN_LINES.length-1)S.arrLine++;else{S.arr="role";S.arrLine=0}render();return}
  if(S.arr==="role"){const n=ROLE_BRIEF[S.type].lines.length;if(S.arrLine<n-1)S.arrLine++;else{S.arr="spawn";render();setTimeout(()=>{if(S.arr==="spawn"){S.arrived=true;render()}},1800);return}render();return}
  if(S.arr==="spawn"){S.arrived=true;render()}
}
let elevTimers=[];
function runElevator(){elevTimers.forEach(clearTimeout);elevTimers=[];let f=1;const el=()=>$("#flr");
  const stepF=()=>{f+=Math.max(1,Math.round((60-f)/6));if(f>60)f=60;if(el())el().textContent="▲ "+String(f).padStart(2,"0");if(f<60)elevTimers.push(setTimeout(stepF,90));else elevTimers.push(setTimeout(()=>{if(S.step===4&&S.arr==="elev")arrivalAdvance()},700))};
  elevTimers.push(setTimeout(stepF,500))}

/* Escape closes any open popup, same as its X: room and ghost panels, and the whisper box. Works wherever focus is. */
addEventListener("keydown",e=>{if(e.key!=="Escape"&&e.key!=="Esc")return;const w=$("#whisper");if(!w.hidden)w.hidden=true;if(S.panel){S.panel=false;render()}});

/* ---------- render + bind ---------- */
function render(){
  if(gwView&&gwView.cleanup)gwView.cleanup();gwView=null;if(bbv&&bbv.cleanup)bbv.cleanup();bbv=null;
  if(S.step===7&&!S.sop.pile.length)S.sop.pile=shuffle([...SOP,DECOY]);
  stopWorld();chrome();$("#stage").innerHTML=V[S.step]();bind();BOARD.refresh();
  document.body.classList.toggle("mapscreen",!!$("#world"));
  /* Map screens: the name bar and stat bar get their own rows above the scroll area, so nothing scrolls under them. */
  {const top=$("#topbar"),hud=$("#hud"),wrap=$(".wrap");if($("#world")){if(hud.parentNode!==document.body){document.body.insertBefore(top,wrap);document.body.insertBefore(hud,wrap)}}
   else if(hud.parentNode!==wrap){wrap.insertBefore(top,wrap.firstChild);wrap.insertBefore(hud,$("#steps"))}}
  if($("#world")){fitWorld();initWorld()}else W.fitFor=null;
  if(S.step===4&&!S.arrived&&S.arr==="elev")runElevator();
  if(S.step===4&&!S.arrived&&S.arr==="admin"&&!S.doorsDone)setTimeout(()=>{S.doorsDone=true},1600);
}
const on=(sel,fn)=>{const e=$(sel);if(e)e.onclick=fn};
function bind(){
  if(S.step===0){
    on("#theL",()=>{S.found.L=1;render()});
    $("#signForm").onsubmit=e=>{e.preventDefault();const em=$("#em").value.trim(),jc=$("#jc").value.trim().toUpperCase();S.email=em;S.code=jc;
      if(!/^[^@\s]+@icstars\.org$/i.test(em)){$("#signErr").textContent="Use your i.c.stars email (ends in @icstars.org). This game is for the i.c.stars community only.";return}
      if(jc!=="CYCLE60"){$("#signErr").textContent="That join code doesn't match an open game. Check with your host.";return}
      S.name=savedName(em)||S.name;go(1)};
  }
  if(S.step===1){
    on("#play",()=>go(2));on("#wardrobe",()=>go(2));
    on("#howTo",()=>{S.menu="howto";render()});
    $$("[data-dnext]").forEach(b=>b.onclick=()=>{const i=+b.dataset.dnext;DPOS[i]=(DPOS[i]+1)%DIALOGS[i].lines.length;render()});
    $$("[data-menu]").forEach(b=>b.onclick=()=>{S.menu=b.dataset.menu;render()});
    on("#idline",()=>{S.found.id=1;render()});
    on("#toWardrobe",()=>{go(2);S.wardFrom="badge"});on("#toName",()=>{go(2);S.wardFrom="badge";setTimeout(()=>{const n=$("#nm");if(n)n.focus()},50)});
  }
  if(S.step===2){
    const nm=$("#nm");
    nm.addEventListener("input",()=>{const raw=nm.value,c=cleanName(raw);const msg=$("#nmMsg");if(c!==raw){const p=Math.max(0,nm.selectionStart-(raw.length-c.length));nm.value=c;try{nm.setSelectionRange(p,p)}catch(e){}msg.textContent="Letters, numbers and spaces only. Special characters were removed.";msg.classList.add("bad")}
      S.draft=c;updateNav()});
    nm.addEventListener("blur",()=>{S.draft=S.draft.trim();nm.value=S.draft});
    $$("[data-tab]").forEach(b=>b.onclick=()=>{S.tab=b.dataset.tab;render()});
    $$("[data-k]").forEach(b=>b.onclick=()=>{S.av[b.dataset.k]=+b.dataset.i;render()});
    on("#closeW",()=>go(1));
    on("#rand",()=>{const r=n=>Math.floor(Math.random()*n);S.av={body:r(2),skin:r(SKIN.length),hair:r(HAIR.length),hairC:r(HAIRC.length),top:r(CLOTH.length),topS:r(TOP.length),bot:r(BOTC.length),botS:r(BOT.length),hat:r(HAT.length),extra:r(EXTRA.length),acc:r(CLOTH.length),tool:r(TOOLS.length)};render()});
  }
  if(S.step===3){
    $$("[data-type]").forEach(b=>b.onclick=()=>{const t=b.dataset.type;if(t===S.type)return;
      if(S.type&&spendLeft()<EP.Player.SPEND&&!confirm("Switching resets your points. Continue?"))return;   /* confirm before wiping placed points */
      S.type=t;S.spend=Object.fromEntries(A.map(a=>[a.k,0]));render()});
    $$("[data-inc]").forEach(b=>b.onclick=()=>{const k=b.dataset.inc;if(EP.Player.canRaise(S.type,S.spend,k)){S.spend[k]++;render()}});
    $$("[data-dec]").forEach(b=>b.onclick=()=>{const k=b.dataset.dec;if(EP.Player.canLower(S.spend,k)){S.spend[k]--;render()}});
  }
  if(S.step===4&&S.arrived&&S.maxStep<5&&!G.running)G.start();   /* the first intermission's timer starts now */
  if(S.step===4)on("#skipIntro",skipArrival);
  if(S.step===4||S.step===6)on("#closeP",()=>{S.panel=false;render()});
  if(S.step===6){
    if(floorOpen())$$(".room.click").forEach(g=>g.onclick=()=>{S.room=g.dataset.room;render()});
    bindGifts(m=>{S.of.msg=m});bindIncoming();
    $$("[data-sab]").forEach(b=>b.onclick=()=>{const r=G.sabotage(ME,MATE(b.dataset.sab));S.of.msg=r.ok?`You drained ${r.target.name} by ${r.drain}. They won't know it was you.`:r.reason;render()});
  }
  if(S.step===7&&R().trialKind==="auto"){
    on("#runTrial",()=>readyUp("trialRun"));
  }
  if(S.step===7&&R().trialKind==="geekWeek"&&gwView&&gwView.bind)gwView.bind(document);
  if(S.step===7&&R().trialKind==="blindBuild"&&bbv&&bbv.bind)bbv.bind(document);
  if(S.step===7&&R().trialKind==="mirror"){
    $$("[data-login]").forEach(b=>b.onclick=()=>grabSignal(+b.dataset.login));
    $$("[data-mteam]").forEach(b=>b.onclick=()=>plugCable(b.dataset.mteam));
    $$("[data-gain]").forEach(b=>b.onclick=()=>{const m=S.mirror;if(m.soundOk)return;
      m.sound=Math.max(0,Math.min(110,m.sound+(+b.dataset.gain)));
      if(m.sound>=100){m.sound=45;m.hold=0;m.pen+=4;m.msg="FEEDBACK. The front row covers its ears. Back to 45 (attention −4)."}   // overshoot feeds back the moment it happens
      afterMirrorAction()});
    $$("[data-mic]").forEach(b=>b.onclick=()=>{const m=S.mirror;if(m.micOk||!m.micSeq||m.t<m.micHideAt)return;
      const len=3+m.micRound;
      if(+b.dataset.mic===m.micSeq[m.micIdx]){m.micIdx++;
        if(m.micIdx===m.micSeq.length){
          if(m.micRound>=2){m.micOk=true;m.fileOrder=shuffle(MIR_FILES.map((f,i)=>i));m.fileShuffleAt=m.t+8;m.msg="Mic check complete. Every channel is clean. Grab the deck."}
          else{m.micRound++;m.micIdx=0;m.micSeq=mirMicSeq(len+1);m.micHideAt=m.t+6+len+1;m.msg="Round "+(m.micRound+1)+" of 3. Watch the flash."}}
        else m.msg="Mic "+b.dataset.mic+" checks out. "+(m.micSeq.length-m.micIdx)+" to go."}
      else{m.micIdx=0;m.pen+=4;m.micSeq=mirMicSeq(len);m.micHideAt=m.t+6+len;m.msg="Feedback squeal (attention \u22124). New order for round "+(m.micRound+1)+", watch closely."}
      afterMirrorAction()});
    $$("[data-dance]").forEach(b=>b.onclick=()=>danceHit(b.dataset.dance));
    $$("[data-file]").forEach(b=>b.onclick=()=>{const m=S.mirror,i=+b.dataset.file,f=MIR_FILES[i];
      if(f.ok){m.deck=true;m.qaDeadline=m.t+29;m.msg="The deck is up. Medline is watching. Questions coming in hot."}
      else{m.fileTried.push(i);m.pen+=6;m.fileShuffleAt=m.t+2;m.msg=`${f.n} is not the deck. The drive reshuffles out of spite (attention \u22126).`}
      afterMirrorAction()});
    $$("[data-qa]").forEach(b=>b.onclick=()=>{const m=S.mirror,q=MIR_QA[m.qaIdx];
      if(+b.dataset.qa===q.ok){m.qaRight++;m.pen=Math.max(0,m.pen-5);m.msg="Land it. "+q.why}
      else{m.pen+=5;m.msg="The room cools. "+q.why}
      m.qaIdx++;m.qaDeadline=m.qaIdx<MIR_QA.length?m.t+29:0;afterMirrorAction()});
    on("#wrapUp",()=>endMirror(false));
  }
  if(S.step===7&&R().trialKind==="sop"){
    const s=S.sop,built=()=>G.sopBoard(MYTEAM);   /* any teammate edits the shared board in Game */
    $$("[data-pile]").forEach(b=>sopPress(b,()=>{const t=sopPile()[+b.dataset.pile];if(G.setSopBoard(ME,[...built(),t]).ok)render()}));
    $$("[data-built]").forEach(b=>sopPress(b,()=>{const t=built()[+b.dataset.built];if(G.setSopBoard(ME,built().filter(x=>x!==t)).ok){s.pile=[...s.pile.filter(x=>x!==t),t];render()}}));
    on("#check",checkSop);on("#reset",()=>{if(G.setSopBoard(ME,[]).ok){s.pile=shuffle([...SOP,DECOY]);render()}});
  }
  if(S.step===8){
    on("#accuse",()=>{const v=$("#accSel").value;if(!v)return;const r=G.accuse(ME,MATE(v));if(!r.ok)return;S.acc.target=v;S.acc.result=r.correct;S.acc.safe=!!r.safe;endAccusations()});
    on("#skipAcc",()=>{S.acc.target="";S.acc.result=null;endAccusations()});
    bindGifts(m=>S.gw.sent.push(m));bindIncoming();
  }
  if(S.step===9){
    $$("[data-pinc]").forEach(b=>b.onclick=()=>{if(G.draftPoint(ME,b.dataset.pinc,1).ok)render()});
    $$("[data-pdec]").forEach(b=>b.onclick=()=>{if(G.draftPoint(ME,b.dataset.pdec,-1).ok)render()});
    on("#cashOut",()=>{if(G.cashOut(ME).ok)render()});
    on("#replay",()=>{const keep={email:S.email,code:S.code,av:S.av,name:S.name,prog:{...S.prog},visited:{...S.visited}};/* rooms stay revealed on the Office Map *//* anomalies and the Glitch Report start over at 0 of 3 */endSession();S=fresh();Object.assign(S,keep);S.step=3;S.maxStep=3;render()});
    on("#restart",signOut);
  }
}
/* SOP cards: a mouse or pen press counts on button-down, so a fast click that slips off the card is never lost.
   The click that follows a press is ignored, so nothing counts twice. Keyboard (Enter/Space) and touch taps use click. */
let sopDownAt=-1e9;
function sopPress(b,fn){
  b.onpointerdown=e=>{if(e.pointerType==="touch"||e.button!==0||b.disabled)return;e.preventDefault();sopDownAt=performance.now();fn()};
  b.onclick=e=>{if(e.detail>0&&performance.now()-sopDownAt<1000)return;fn()}}
/* Lock in: Game places your draft, then Stats Update ends early (everyone else already placed).
   If the timer runs out first, Game keeps your picks and places the rest by the bot rule. */
function lockPoints(){if(!G.lockPoints(ME).ok)return;S.prog.done=Math.max(S.prog.done,R().n);G.closeTimer();render()}
function applyOpenFloorEnd(){
  if(!floorOpen())return;
  G.closeTimer();   // Open Floor ends early: bots sabotage (hook), then Open Floor > Trial
}
/* Level 1: Game scores the SOP board, then the trial ranks every team (bot teams get a random score). Top half win. */
function checkSop(){if(sopDone())return;G.closeTimer();sopScored();render()}   /* Submit: the SOP timer ends early */
/* Available steps: the display order, minus the steps already on the board. */
function sopPile(){const b=G.sopBoard(MYTEAM);return S.sop.pile.filter(t=>!b.includes(t))}
function sopScored(){const r=(G.round.sopResults||{})[MYTEAM.id];if(r&&r.endlessOut)S.found.loop=1}   /* nothing placed: no LOOP */
/* All-hands pays the trial cost through a ready check (readyUp("trialPay")); Game.endTrial runs there. */
/* Glitch Report ends early: bots accuse (hook), Exploit credit, gift window opens and bots gift (hook).
   The gift window closes on its own timer in Game: Lock-in, then Stats Update and earnings; bots place points (hook). */
function endAccusations(){
  if(accDone())return;
  G.closeTimer();
  render();
}

/* red glitch cursor (menus only) */
const curRed=`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M4 2 L4 26 L10 20 L14 30 L19 28 L15 18 L24 18Z" fill="#e0394d" stroke="#0b0e13" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
const curGl=`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M6 2 L6 26 L12 20 L16 30 L21 28 L17 18 L26 18Z" fill="#ff4fa3" opacity=".8"/><path d="M2 2 L2 26 L8 20 L12 30 L17 28 L13 18 L22 18Z" fill="#38e6d6" opacity=".8"/><path d="M4 2 L4 26 L10 20 L14 30 L19 28 L15 18 L24 18Z" fill="#e0394d" stroke="#0b0e13" stroke-width="2.5" stroke-linejoin="round"/><rect x="0" y="12" width="28" height="3" fill="#ff4fa3"/></svg>`;
const curUri=x=>`url("data:image/svg+xml,${encodeURIComponent(x)}") 4 2`;
document.documentElement.style.setProperty("--cur-red",curUri(curRed));document.documentElement.style.setProperty("--cur-gl",curUri(curGl));
document.addEventListener("pointerdown",()=>{if(!document.body.classList.contains("menucur"))return;document.body.classList.add("curgl");setTimeout(()=>document.body.classList.remove("curgl"),220)});
document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("button");if(b&&document.body.classList.contains("menucur")){b.classList.add("btngl");setTimeout(()=>b.classList.remove("btngl"),220)}});
$("#navBack").onclick=()=>{if(!canBack())return;if(S.step===1&&S.menu!=="map"){S.menu="map";render();return}if(S.step===1){signOut();return}go(S.step-1)};
$("#navNext").onclick=goForward;
/* Progress board: read-only, open at any time in the game. Data comes only from Game.board(). */
const BOARD=BoardView.mount(()=>G?G.board():null);
$("#boardBtn").onclick=()=>BOARD.open();
/* Full screen button: screen code in fullscreen-view.js. Esc exits and the label updates on its own. */
FullscreenView.mount($("#fsBtn"));
$("#facBtn").onclick=e=>{const v=e.currentTarget.getAttribute("aria-pressed")!=="true";e.currentTarget.setAttribute("aria-pressed",v);$("#fac").hidden=!v};
/* Dev jump: Ctrl+Shift+2..7 fast-forwards the rules to that level's briefing. Levels in between are
   simulated with bot behavior (no timers fire), so testers can reach a level without playing the run. */
/* Play out the round in progress with bot behavior (no timers fire). Noop at intermission. */
function fastForwardRound(){
  if(!G.round||G.round.isFinal)return;   /* Level 7 has no trial to skip through */
  while(G.step!=="intermission"){
    const s=G.step;
    if(s==="briefing"||s==="openFloor")G.advance();
    else if(s==="trial"){EP.Bots.trial(G,G.rng);G.payTrialCosts();G.advance()}
    else if(s==="glitchReport")G.closeGlitchReport();
    else if(s==="giftWindow")G.closeGiftWindow();
    else if(s==="statsUpdate"){G.placeAllRemaining();G.finishRound()}
    else break;
  }
}
function devJump(n){
  if(!S.name)S.name="Dev";
  if(!S.type){S.type="coop";S.spend=EP.Bots.typicalSpend("coop")}
  if(!G)newSession();
  try{
    while(G.level<n&&G.level<7){
      fastForwardRound();   /* finish any round in progress */
      if(G.step==="intermission"&&G.level<n)G.startNextRound();   /* stop at the target level's briefing */
    }
    if(!G.running)G.start();   /* a jumped game still needs its step timers */
  }catch(err){console.warn("dev jump stopped:",err)}
  resetRoundScreen();S.arrived=true;S.maxStep=Math.max(S.maxStep,5);
  S.prog.level=Math.max(S.prog.level,G.level);S.prog.done=Math.max(S.prog.done,G.level-1);
  go(5);
}
addEventListener("keydown",e=>{const m=/^Digit([2-7])$/.exec(e.code||"");if(!(e.ctrlKey&&e.shiftKey&&m))return;e.preventDefault();devJump(+m[1])});
/* Host Script: only the host sees the button. Solo testing: Ctrl+Shift+H turns host view on or off. */
addEventListener("keydown",e=>{if(!(e.ctrlKey&&e.shiftKey&&(e.key==="H"||e.key==="h")))return;e.preventDefault();
  const b=$("#facBtn");b.hidden=!b.hidden;if(b.hidden){b.setAttribute("aria-pressed","false");$("#fac").hidden=true}});
/* Attendance popup: screen code in attendance-view.js. The rules live in rules/Attendance.js and rules/Game.js.
   Input only counts once a round exists. Pausing is decided in rules/Game.js. */
const ATT=AttendanceView.mount({game:()=>G,me:()=>ME,onChange:()=>render()});
render();
