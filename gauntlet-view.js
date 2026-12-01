/* Level 7 Graduation Gauntlet: the Floor 60 map layer (screen only).
   The Gauntlet plays on the map, with no screen switch: a short glitch, the Host's intro, a Clue panel
   (latest clue, mistakes in this room, time left), "Investigate" in your current room, the six puzzle
   pop-ups (gauntlet-puzzles-view.js), the settle and skip choosers, JV's pop-ups, B's scatter and coin,
   the Conference Room buzzer, the ending cutscene (exit-cutscenes.js) once your outcome is decided, and
   finished players as ghosts with a crown or a halo. When the trial closes, the game's end screen waits
   until your own cutscene finishes or is skipped.

   Data rule: reads only Game.gauntletView(ME) (with its public ghost list) and your own stats for the
   chooser, the same ME stats the HUD shows; acts only through Game.gauntlet* methods (and the existing
   G.recordAnomaly at Reception). Never decides correctness, mistakes, timing, scatter rooms, coin
   results or outcomes. UI-only state (open pop-up, picks, typed text, when a sprite popped) lives in
   S.trialUI.gt; cosmetic timing uses performance.now(); ghost drift uses Math.random (cosmetic only).
   Loaded before game.js; uses the shared screen helpers at call time. */
const GauntletView=(()=>{
  const MAP_ROOMS=["allskate","reception","kitchen","breakout","wellness","hightea","conf"];
  const ATTEMPT_LINE="Attempt 1 is logged and fades away. Pursue Attempt 2.";
  const B_LINE="Are you having a meeting while I'm in a meeting?";
  const POPUP_TEXT={
    replyAll:"Re: Re: Re: Fwd: Who took the good stapler? (38 replies)",
    sessionExpired:"Your session expired. Sign in again to keep working.",
    calendar:"New invite: Sync about the sync. Tomorrow, 7:30 AM.",
    ad:"You won a free desk chair! Click here to claim it!",
    rateUs:"How was your experience today? Rate us 1 to 5 stars.",
  };
  const TARGET_LABEL={x:"✕",close:"Close"};
  let cache=null,cacheAt=-1e9,lastSig=null,lastGhosts=null,frameT=0;
  let cut=null,cutGame=null;    // the ending cutscene now playing (display only) and the game it belongs to
  const drift=new Map();        // cosmetic ghost drift: name -> {x,y,dx,dy,room}

  const now=()=>performance.now();
  const u=()=>S.trialUI.gt||(S.trialUI.gt={});
  const since=t=>t==null?1e9:Math.max(0,now()-t);
  function fresh(){cache=null}
  function view(){
    if(cache&&now()-cacheAt<100)return cache;
    let v=null;try{v=G&&ME&&G.gauntletView?G.gauntletView(ME):null}catch(e){v=null}
    cache=v;cacheAt=now();return v}
  function on(){if(!G||!ME||G.over||S.step!==9)return false;const v=view();return !!(v&&v.started&&!v.closed)}

  /* ---------- clues ---------- */
  function clue(v){
    if(!v)return{who:"Floor 60",text:"You have no run in this Gauntlet."};
    if(v.finished)return{who:"Outcome",text:outcomeLine(v)};
    if(!u().hostDone)return{who:"Marc",text:"Listen to Marc first."};
    if(v.isStuck||v.isIdle||!v.canAct)return{who:"Floor 60",text:"You can't act right now."};
    const note=id=>{const n=(v.notes||[]).find(x=>x.roomId===id);return n?n.text:null};
    switch(v.currentRoom){
      case "allskate":return{who:"Marc",text:"Roll to the room that skates with no wheels."};
      case "reception":return{who:"ATTEMPT_01",text:ATTEMPT_LINE};
      case "kitchen":return{who:"Your badge",text:"Your badge spelled the next stop. Someone is chatting where the snacks are."};
      case "breakout":return{who:"NULL",text:note("kitchen")||"Someone keeps slipping in and out of the Breakout Room."};
      case "wellness":return{who:"The board",text:note("breakout")||"The wiped board said every sprint ends with rest."};
      case "hightea":return{who:"Your message",text:"See you at 4. The guest holds the key."};
      case "conf":return{who:"Keycard",text:"Keycard in hand. The big red button waits where the meetings happen."};
      default:return{who:"Floor 60",text:"Keep moving."};
    }}
  /* The Clue panel line once your run is over. */
  function outcomeLine(v){return v.outcome==="win"?"You got out. Wander the floor as a ghost until the timer ends.":"Contract renewed. Wander the floor as a ghost until the timer ends."}

  /* ---------- sprites: JV and B (original, same sprite grid and palette as everyone) ---------- */
  const JV_PRESET={body:0,skin:3,hair:0,hairC:7,top:9,topS:2,bot:2,botS:2,hat:1,extra:5,acc:4};
  function jvPaint(set,R){   /* a wide grin and a tiny fake pop-up window in his hand */
    set(6,11,"#0b0e13");R(7,11,2,1,"#f2f5f8");set(9,11,"#0b0e13");
    R(13,13,3,3,"#f2f5f8");R(13,13,3,1,"#2f5fe0");set(15,13,"#d8323f")}
  const B_PRESET={body:1,skin:6,hair:7,hairC:1,top:1,topS:1,bot:1,botS:0,hat:3,extra:4,acc:5};
  function bPaint(set,R){    /* a coffee mug in hand */
    R(13,15,2,3,"#f2f5f8");set(15,16,"#f2f5f8");set(13,15,"#7a4d2a");set(14,15,"#7a4d2a")}
  const jvSVG=()=>sprite(JV_PRESET,{label:"JV",cell:10,paint:jvPaint});
  const bSVG=()=>sprite(B_PRESET,{label:"B",cell:10,paint:bPaint});

  /* ---------- ghosts ---------- */
  function markSVG(mark){return mark==="crown"
    ?`<path class="gt-crown" d="M-15 -114 V-126 L-8 -119 L0 -130 L8 -119 L15 -126 V-114Z" fill="#f2b84b" stroke="#0b0e13" stroke-width="3"/>`
    :`<ellipse class="gt-halo" cx="0" cy="-118" rx="17" ry="5" fill="none" stroke="#fff3a8" stroke-width="4"/>`}
  /* Fallback look from the name (unsigned shifts, so every index stays in range). */
  const GHOST_LOOK=n=>{let h=0;for(const c of String(n))h=(h*31+c.charCodeAt(0))>>>0;return{body:h%2,skin:h%10,hair:h%11,hairC:(h>>>3)%10,top:(h>>>5)%10,topS:(h>>>7)%5,bot:(h>>>9)%6,botS:(h>>>11)%3,hat:0,extra:0,acc:0}};
  /* A ghost wears the player's own look (Game.playerLook), else the fallback. */
  function lookFor(name){const p=G&&G.players?G.players.find(x=>x.name===name):null;const look=p&&G.playerLook?G.playerLook(p):null;return look&&Number.isInteger(look.skin)?look:GHOST_LOOK(name)}
  function ghostSVG(av,name,mark){return `${avatarSVG(av,{label:name+" (ghost)",holo:true,ghost:true,holoC:"#e9ecff",extra:' x="-30" y="-100" width="60" height="101"'})}${markSVG(mark)}<text y="22" text-anchor="middle" font-family="Pixelify Sans,monospace" font-weight="700" font-size="15" fill="#e9ecff" stroke="#0b0e13" stroke-width="4" paint-order="stroke" opacity=".9">${esc(name)} · ghost</text>`}
  function roomOf(id){return WROOMS.find(r=>r.id===id)}
  function driftFor(g){
    let d=drift.get(g.name);
    if(!d||d.room!==g.room){const r=roomOf(g.room);if(!r)return null;
      const sp=r.spots[Math.floor(Math.random()*r.spots.length)];   // cosmetic-ok
      d={x:sp[0],y:sp[1],dx:0,dy:0,room:g.room};drift.set(g.name,d);turn(d)}
    return d}
  function turn(d){const a=Math.random()*Math.PI*2;d.dx=Math.cos(a);d.dy=Math.sin(a)}   // cosmetic-ok
  /* Other finished players drift slowly, Roomba-like, inside their room: cosmetic only. */
  function svgLayer(){const v=view();return v?`<g id="gtGhosts">${ghostsInner(v)}</g>`:""}
  const otherGhosts=v=>(v.ghosts||[]).filter(g=>g.name!==ME.name);
  function ghostsInner(v){
    const x=u(),others=otherGhosts(v);
    const att=x.attemptAt!=null&&since(x.attemptAt)<7000?`<g class="gt-attemptghost" transform="translate(1250 330)" style="animation-delay:-${Math.round(since(x.attemptAt))}ms">${avatarSVG(GHOSTS[1].a,{label:"ATTEMPT_01",holo:true,ghost:true,holoC:"#e9ecff",extra:' x="-30" y="-100" width="60" height="101"'})}<text y="22" text-anchor="middle" font-family="Pixelify Sans,monospace" font-weight="700" font-size="15" fill="#e9ecff" stroke="#0b0e13" stroke-width="4" paint-order="stroke">ATTEMPT_01</text></g>`:"";
    return `${others.map(g=>{const d=driftFor(g);if(!d)return "";return `<g class="gt-ghost" data-gt-ghost="${esc(g.name)}" data-mark="${g.mark}" transform="translate(${d.x.toFixed(1)} ${d.y.toFixed(1)})" opacity=".55">${ghostSVG(lookFor(g.name),g.name,g.mark)}</g>`}).join("")}${att}`}
  /* Your own avatar once you finish: translucent, with your crown or halo. */
  function meGhost(){const v=view();if(!v||!v.finished)return null;
    return `<g class="gt-me-ghost" opacity=".6">${avatarSVG(S.av,{label:S.name+" (ghost)",holo:true,ghost:true,holoC:"#e9ecff",extra:' x="-30" y="-100" width="60" height="101"'})}${markSVG(v.outcome==="win"?"crown":"halo")}</g>`}
  function frame(t){
    const dt=Math.min(.05,(t-(frameT||t))/1000);frameT=t;
    for(const el of document.querySelectorAll(".gt-ghost")){const d=drift.get(el.dataset.gtGhost);if(!d)continue;const r=roomOf(d.room);if(!r)continue;
      const nx=d.x+d.dx*22*dt,ny=d.y+d.dy*22*dt;
      if(inPoly(nx,ny,r.pts)&&canStand(nx,ny)){d.x=nx;d.y=ny}else turn(d);
      if(Math.random()<.002)turn(d);   // cosmetic-ok
      el.setAttribute("transform",`translate(${d.x.toFixed(1)} ${d.y.toFixed(1)})`)}}

  /* ---------- the map's use button ---------- */
  function freeze(){const v=view();if(!v)return false;const x=u();
    return !!(v.popups.length||v.coin!=null||v.pendingSettle||(!x.hostDone&&!v.finished)||(x.open&&v.roomOpen&&!v.finished)||cut!==null)}
  function useAction(rid){
    const v=view();if(!v||v.finished||freeze())return{label:"USE",ok:false};
    if(!v.canAct||v.isIdle||v.isStuck)return{label:"Investigate",ok:false};
    if(!roomOf(rid))return{label:"USE",ok:false};
    if(rid===v.currentRoom)return{label:"Investigate",ok:true,cls:rid==="conf"?"red":"green",act:"gt"};
    return{label:"USE",ok:true,act:"gtNothing",quiet:true}}
  function toast(msg){const x=u();x.toast=msg;x.toastAt=now()}
  function use(act){
    const v=view();if(!v)return;const x=u();
    if(act==="gtNothing"){const st=(v.rooms.find(r=>r.id===S.wroom)||{}).status;toast(st==="settled"||st==="skipped"?"You already cleared this room.":"Nothing here yet.");render();return}
    const r=G.gauntletOpenRoom(ME,v.currentRoom);fresh();
    if(r.ok){x.open=true;x.msg="";x.skipMode=false;if(v.currentRoom==="reception")G.recordAnomaly(ME,"id");sndCall("sfx","swoop")}
    else toast(r.reason);
    render()}
  /* Test-only helper (Tests/check_screens.js): stand the avatar in a room without walking there. */
  function devPlaceInRoom(id){const r=roomOf(id);if(!r)return false;S.pos={x:r.spots[0][0],y:r.spots[0][1]};S.wroom=id;S.room=id;return true}

  /* ---------- choosers ---------- */
  const GRAD_MIN=()=>EP.Player.GRAD_MIN,GRAD_TOTAL=()=>EP.Player.GRAD_TOTAL;
  function statsTable(){
    const total=A.reduce((s,a)=>s+ME.attrs[a.k],0),need=Math.max(0,GRAD_TOTAL()-total);
    return `<table class="gt-stats"><thead><tr><th>Stat</th><th>Now</th><th>Max</th><th>To graduate</th></tr></thead><tbody>${A.map(a=>{const val=ME.attrs[a.k],gap=Math.max(0,GRAD_MIN()-val);return `<tr${gap?' class="gap"':""}><td>${a.n}</td><td>${val}</td><td>${ME.max(a.k)}</td><td>${gap?`needs +${gap}`:"ok"}</td></tr>`}).join("")}</tbody></table>
    <p class="gt-total${need?" gap":""}">Total ${total} of ${GRAD_TOTAL()}: ${need?`${need} to go`:"enough"}. Every stat needs ${GRAD_MIN()} or more.</p>`}
  const statBtns=(attr,sel)=>A.map(a=>{const full=ME.attrs[a.k]>=ME.max(a.k);return `<button type="button" class="btn soft sm gt-stat${sel===a.k?" on":""}" ${attr}="${a.k}" aria-pressed="${sel===a.k}">${a.n} <b>${ME.attrs[a.k]}</b>${full?' <span class="gt-full">full</span>':""}</button>`}).join("");
  function solvedBanner(v,roomId){
    const n=(v.notes||[]).find(x=>x.roomId===roomId);
    if(roomId==="kitchen"&&n)return `<div class="gt-nullsay"><span class="gt-nullfig">${avatarSVG(GHOSTS[2].a,{label:"NULL",holo:true,ghost:true,holoC:"#e9ecff"})}</span><p><b>NULL:</b> “${esc(n.text)}”</p></div>`;
    if(roomId==="breakout"&&n)return `<p class="gt-sharpnote">“${esc(n.text)}”</p>`;
    if(roomId==="hightea")return `<div class="gt-keyhand" aria-label="The sponsor hands you the keycard"><span class="gt-keycard-svg"><svg viewBox="0 0 80 50" role="img" aria-label="Keycard"><rect x="4" y="6" width="72" height="40" rx="6" fill="#f2b84b" stroke="#0b0e13" stroke-width="4"/><rect x="12" y="16" width="20" height="14" fill="#0b0e13"/><rect x="40" y="18" width="28" height="4" fill="#0b0e13"/><rect x="40" y="27" width="20" height="4" fill="#0b0e13"/></svg></span><p>The sponsor slides the keycard across the table.</p></div>`;
    return ""}
  function settleHTML(v){const x=u(),ps=v.pendingSettle,room=v.rooms.find(r=>r.id===ps.roomId);
    return `<div class="gt-ov" role="dialog" aria-modal="true" aria-label="Settle the room"><div class="gt-modal gt-settle">
      <span class="label">${esc(room?room.name:ps.roomId)} · solved</span>${solvedBanner(v,ps.roomId)}
      <p class="gt-instr">Pay ${ps.cost} from one stat, then add your reward of ${ps.reward} to one stat. Fill your gaps.</p>
      ${statsTable()}
      <div class="gt-pick"><span class="label">Pay ${ps.cost} from:</span><div class="row">${statBtns("data-gt-pay",x.pay)}</div></div>
      <div class="gt-pick"><span class="label">Add ${ps.reward} to:</span><div class="row">${statBtns("data-gt-rew",x.rew)}</div></div>
      ${x.msg?`<p class="gt-msgline" id="gtMsg">${esc(x.msg)}</p>`:""}
      <div class="row"><button type="button" class="btn green" id="gtSettle" ${x.pay&&x.rew?"":"disabled"}>Confirm</button></div></div></div>`}
  function coinHTML(v){const x=u(),plus=v.coin>0,n=Math.abs(v.coin);
    return `<div class="gt-ov" role="dialog" aria-modal="true" aria-label="Coin flip"><div class="gt-modal gt-coin">
      <span class="label">B's coin flip</span><div class="gt-coinface${plus?" up":" down"}">${plus?"+":"−"}${n}</div>
      <p class="gt-instr">${plus?`Add ${n} to one stat:`:`Take ${n} from one stat:`}</p>${statsTable()}
      <div class="row">${statBtns("data-gt-coin",null)}</div>${x.msg?`<p class="gt-msgline" id="gtMsg">${esc(x.msg)}</p>`:""}</div></div>`}

  /* ---------- JV's pop-ups ---------- */
  /* Spread the windows over the screen by their place in the list, with a small fixed nudge per id. */
  function hashPos(id,i){let h=7;for(const c of id)h=(h*131+c.charCodeAt(0))>>>0;return{l:4+((i*19)%56)+h%6,t:8+((i*29)%58)+(h>>>4)%5}}
  function jvHTML(v){const x=u();
    return `<div class="gt-jv" role="dialog" aria-modal="true" aria-label="Pop-ups: close them all">
      <div class="gt-jvsprite" style="animation-delay:-${Math.round(since(x.jvAt))}ms">${jvSVG()}<b class="gt-tag">JV</b><span class="gt-bubble">Pop quiz! Close every window.</span></div>
      ${v.popups.map((p,i)=>{const pos=hashPos(p.id,i);return `<div class="gt-win" data-gt-win="${esc(p.id)}" style="left:${pos.l}%;top:${pos.t}%"><div class="gt-wintop"><b>${esc(p.title)}</b>${p.targets.includes("x")?`<button type="button" class="gt-winx" data-gt-pop="${esc(p.id)}" data-gt-tgt="x" aria-label="Close ${esc(p.title)} (x)">${TARGET_LABEL.x}</button>`:""}</div><p>${esc(POPUP_TEXT[p.kind]||p.title)}</p><div class="row">${p.targets.filter(t=>t!=="x").map(t=>`<button type="button" class="btn soft sm" data-gt-pop="${esc(p.id)}" data-gt-tgt="${esc(t)}">${esc(TARGET_LABEL[t]||t)}</button>`).join("")}</div></div>`}).join("")}</div>`}

  /* ---------- the puzzle pop-up, the buzzer, the Host ---------- */
  function puzzleHTML(v){const x=u(),p=v.puzzle,room=v.rooms.find(r=>r.id===v.currentRoom),PV=GauntletPuzzlesView;
    const cost=EP.GAUNTLET.ROOM_COST;
    const skip=!v.canSkip?"":x.skipMode?`<div class="gt-pick"><span class="label">Skip: pay ${cost} from (no reward):</span><div class="row">${statBtns("data-gt-skippay",null)}</div></div>`
      :`<button type="button" class="btn soft sm" id="gtSkip">Skip (pay ${cost}, no reward)</button>`;
    return `<div class="gt-ov" role="dialog" aria-modal="true" aria-label="${esc(room.name)} puzzle"><div class="gt-modal gt-p-${esc(p.kind)}">
      <button type="button" class="xclose" id="gtClose" aria-label="Close the puzzle (progress is kept)">✕</button>
      <span class="label">${esc(room.name)} · ${esc(p.title||"")}</span><p class="gt-instr">${esc(PV.INSTRUCTIONS[p.kind]||"")}</p>
      ${PV.html(p,x)}
      ${x.msg?`<p class="gt-msgline" id="gtMsg">${esc(x.msg)}</p>`:""}
      <div class="gt-foot"><span class="hint">Mistakes here: ${v.mistakes}</span>${skip}</div></div></div>`}
  function buzzerHTML(){return `<div class="gt-ov" role="dialog" aria-modal="true" aria-label="Conference Room"><div class="gt-modal gt-buzz">
      <button type="button" class="xclose" id="gtClose" aria-label="Close">✕</button>
      <span class="label">Conference Room · Emergency button</span><p class="gt-instr">Press the big red button to end your run. The checks are read the moment you press.</p>
      <button type="button" class="gt-buzzer" id="gtBuzzer" aria-label="Press the big red buzzer">PRESS</button></div></div>`}
  /* ---------- the ending cutscene ----------
     Plays once per run, as soon as the rules have decided your outcome: at the buzzer, or when the
     timer closes on an unfinished run (always "lose" then). It only reads the decided outcome. */
  function needCut(v){return !!(v&&v.started&&v.finished&&(v.outcome==="win"||v.outcome==="lose")&&!u().cutSeen)}
  function startCut(v){
    if(typeof ExitCutscenes==="undefined")return;
    u().cutSeen=true;cutGame=G;
    cut=ExitCutscenes.play({outcome:v.outcome,avatar:()=>avatarSVG(S.av,{label:S.name}),
      elevator:typeof elevatorPreviewHTML==="function"?elevatorPreviewHTML:null,
      onDone:()=>{const same=cutGame===G;cut=null;cutGame=null;if(same)render()}})}
  function playing(){return cut!==null}
  /* After the trial closes: hold the end screen while your cutscene plays (or is about to). */
  function endHold(){if(cut)return true;if(!G||!ME||!G.over)return false;fresh();return needCut(view())}
  function endHoldHTML(){return `<div><span class="chip g">Graduation Gauntlet</span><h2 style="margin-top:8px">Time is up</h2></div><p class="hint" id="gtEndHold">Your ending plays first. The results follow when it ends.</p>`}
  function hostHTML(){const x=u(),i=Math.min(x.hostLine||0,HOST_LINES.length-1),last=i>=HOST_LINES.length-1,d=Math.round(since(x.hostStart));
    return `<div class="gt-glitch" style="animation-delay:-${d}ms" aria-hidden="true"></div>
    <div class="gt-host" style="animation-delay:-${d}ms" role="dialog" aria-label="Marc, the Host">${vnBox("Marc","The Host · Graduation Gauntlet",`<div class="vnportrait">${hostSVG({head:true})}</div>`,HOST_LINES[i],i,HOST_LINES.length,`<div class="row"><button type="button" class="btn ${last?"red":"green"} sm" id="gtHostNext">${last?"Start ▶":"Continue ▶"}</button></div>`)}</div>`}

  /* The map layer: the Clue panel plus whichever pop-up is up (one at a time, most urgent first). */
  function layerHTML(){
    const v=view();if(!v)return "";const x=u(),c=clue(v);
    let top="";
    if(v.popups.length)top=jvHTML(v);
    else if(v.coin!=null)top=coinHTML(v);
    else if(v.pendingSettle)top=settleHTML(v);
    else if(!x.hostDone&&!v.finished)top=hostHTML();
    else if(x.open&&v.roomOpen&&!v.finished)top=v.currentRoom==="conf"?(v.buzzerReady?buzzerHTML():""):v.puzzle?puzzleHTML(v):"";
    const b=x.bAt!=null&&since(x.bAt)<5000?`<div class="gt-b" style="animation-delay:-${Math.round(since(x.bAt))}ms" aria-live="polite">${bSVG()}<b class="gt-tag">B</b><span class="gt-bubble">${esc(B_LINE)}</span></div>`:"";
    const att=x.attemptAt!=null&&since(x.attemptAt)<7000?`<div class="gt-attempt" style="animation-delay:-${Math.round(since(x.attemptAt))}ms" aria-live="polite"><b>ATTEMPT_01:</b> “${esc(ATTEMPT_LINE)}”</div>`:"";
    const t=x.toastAt!=null&&since(x.toastAt)<2600?`<div class="gt-toast" style="animation-delay:-${Math.round(since(x.toastAt))}ms" role="status">${esc(x.toast)}</div>`:"";
    return `<div class="gt-clue${v.finished?" done":""}" id="gtClue" aria-live="polite"><span class="label">Clue · ${esc(c.who)}</span><p id="gtClueText">${esc(c.text)}</p>
      <div class="gt-cluefoot"><span>Mistakes here: <b id="gtMist">${v.finished?0:v.mistakes}</b></span><span>Time left <b id="gtTime">${fmt(v.secondsLeft||0)}</b></span></div></div>
      ${att}${t}${top}${b}`}

  /* Notice wild cards and milestones once (UI-only flags, cosmetic times), before drawing. */
  function sync(v){const x=u();if(!v)return;
    if(x.hostStart==null)x.hostStart=now();
    if(v.popups.length&&!x.jvSeen){x.jvSeen=true;x.jvAt=now();x.open=false}
    if(v.scatter&&!x.bSeen){x.bSeen=true;x.bAt=now();x.open=false;x.skipMode=false;const r=roomOf(v.scatter);if(r){S.pos={x:r.spots[0][0],y:r.spots[0][1]}}}
    if(v.rooms[1]&&["settled","skipped"].includes(v.rooms[1].status)&&!x.attemptSeen){x.attemptSeen=true;x.attemptAt=now()}
    if(v.finished)x.open=false}
  function screenHTML(){fresh();const v=view();sync(v);
    return `<div class="row gt-head"><div><span class="chip g">Graduation Gauntlet</span><h2 style="margin-top:8px">Crack the simulation, ${esc(S.name)}</h2></div></div>${worldHTML("gauntlet")}`}

  /* ---------- actions (through Game only) ---------- */
  function answer(input,after){const x=u();const r=G.gauntletAnswer(ME,input);fresh();if(after)after(r);
    x.msg=!r.ok?r.reason:r.correct?"":r.looped?"That step circles back. You are at the last question again. (1 mistake)":r.reflash?"Not all four. New words are on the way. (1 mistake)":r.mistake?"Not quite. That counts as 1 mistake.":"";
    sndCall("sfx",r.ok&&r.mistake?"error":"advance");render()}
  /* Pop-ups go to a top-level box so they sit above the stat bar and the bottom bar (the map's
     scroll area is its own layer). Cleared on every redraw. */
  function topBox(){let t=document.getElementById("gtTop");if(!t){t=document.createElement("div");t.id="gtTop";document.body.appendChild(t)}return t}
  function cleanup(){const t=document.getElementById("gtTop");if(t)t.innerHTML="";if(cut&&cutGame!==G)cut.skip()}   /* a new game never inherits an old cutscene */
  function hoist(){const t=topBox();t.innerHTML="";for(const el of document.querySelectorAll("#world .gt-ov, #world .gt-jv, #world .gt-host, #world .gt-glitch, #world .gt-b"))t.appendChild(el)}
  function bind(){
    fresh();{const v=view();if(needCut(v))startCut(v)}   /* your outcome was just decided: play your ending */
    if(!on())return;hoist();const v=view(),x=u();lastSig=sig(v);lastGhosts=JSON.stringify(otherGhosts(v));
    const hn=$("#gtHostNext");if(hn){hn.onclick=()=>{if((x.hostLine||0)>=HOST_LINES.length-1){x.hostDone=true;toast("New clue on the Clue panel.")}else{x.hostLine=(x.hostLine||0)+1;sndCall("sfx","advance")}render()};hn.focus()}
    on1("#gtClose",()=>{x.open=false;x.msg="";x.skipMode=false;render()});
    on1("#gtSkip",()=>{x.skipMode=true;render()});
    $$("[data-gt-skippay]").forEach(b=>b.onclick=()=>{const r=G.gauntletSkip(ME,b.dataset.gtSkippay);fresh();x.msg=r.ok?"":r.reason;if(r.ok){x.open=false;x.skipMode=false;toast("Room skipped. New clue on the Clue panel.")}render()});
    $$("[data-gt-pay]").forEach(b=>b.onclick=()=>{x.pay=b.dataset.gtPay;render()});
    $$("[data-gt-rew]").forEach(b=>b.onclick=()=>{x.rew=b.dataset.gtRew;render()});
    on1("#gtSettle",()=>{const r=G.gauntletSettle(ME,x.pay,x.rew);fresh();x.msg=r.ok?"":r.reason;if(r.ok){x.pay=x.rew=null;x.open=false;toast("Room settled. New clue on the Clue panel.");sndCall("sfx","advance")}render()});
    $$("[data-gt-coin]").forEach(b=>b.onclick=()=>{const r=G.gauntletApplyCoin(ME,b.dataset.gtCoin);fresh();x.msg=r.ok?"":r.reason;render()});
    $$("[data-gt-pop]").forEach(b=>b.onclick=()=>{G.gauntletClosePopup(ME,b.dataset.gtPop,b.dataset.gtTgt);fresh();render()});
    on1("#gtBuzzer",()=>{const r=G.gauntletPressBuzzer(ME);fresh();if(!r.ok)toast(r.reason);sndCall("sfx",r.ok?"advance":"error");render()});
    if(v&&v.puzzle&&x.open&&!v.pendingSettle&&!v.popups.length&&v.coin==null)GauntletPuzzlesView.bind(v.puzzle,x,answer,render);
    const first=document.querySelector(".gt-ov input:not([disabled])");if(first&&!first.value)first.focus()}
  function on1(sel,fn){const e=$(sel);if(e)e.onclick=fn}
  /* What decides a redraw: the view without the clock and the Kitchen's live flash. */
  function sig(v){if(!v)return "none";const p=v.puzzle?{...v.puzzle,word:0,shown:0,wordMsLeft:0,flashing:0,typeNow:0}:null;
    return JSON.stringify({...v,secondsLeft:0,puzzle:p,ghosts:0})}
  /* Page clock (every 250 ms): redraw only when the view changed; otherwise update the clock and the flash. */
  function pulse(){
    if(!on()){lastSig=null;cleanup();return}
    fresh();const v=view(),s=sig(v);
    if(lastSig!==null&&s!==lastSig){render();return}
    const t=$("#gtTime");if(t)t.textContent=fmt(v.secondsLeft||0);
    const gs=JSON.stringify(otherGhosts(v)),gl=document.getElementById("gtGhosts");if(gs!==lastGhosts&&gl){lastGhosts=gs;gl.innerHTML=ghostsInner(v)}   /* ghosts redraw in place: typing keeps focus */
    if(u().open)GauntletPuzzlesView.live(v.puzzle)}
  /* A finished player who walks into a new room reports it (the public ghost list shows it). */
  function onRoom(rid){const v=view();if(!v||!v.finished||!MAP_ROOMS.includes(rid)||rid===v.ghostRoom)return;G.gauntletGhostRoom(ME,rid);fresh()}

  addEventListener("keydown",e=>{if(e.key!=="Escape"&&e.key!=="Esc")return;if(!on())return;const x=u(),v=view();
    if(v&&v.popups.length)return;   /* pop-ups close only with their own buttons */
    if(x.open){x.open=false;x.msg="";x.skipMode=false;render()}});

  return {on,view,cleanup,endHold,endHoldHTML,playing,screenHTML,layerHTML,svgLayer,meGhost,frame,freeze,useAction,use,onRoom,bind,pulse,devPlaceInRoom};
})();
