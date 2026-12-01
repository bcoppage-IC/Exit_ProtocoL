/* Level 7 Graduation Gauntlet: the six room puzzle pop-ups (screen only).
   Each puzzle draws from Game.gauntletView(ME).puzzle and answers through one callback, act(input),
   which calls Game.gauntletAnswer. The screen never decides right or wrong, mistakes or timing:
   the Kitchen shows whatever word the view says right now. Typed text and tap-to-place picks are
   pure UI state kept in S.trialUI.gt (u). Every control is a real button or text box, so mouse,
   touch and keyboard all work; placing is always tap-to-place (no drag needed).
   Loaded before game.js; uses the shared helpers esc, avatarSVG, sprite and GHOSTS at call time. */
const GauntletPuzzlesView=(()=>{
  /* One plain instruction line per puzzle (under 20 words). */
  const INSTRUCTIONS={
    finishLine:"Each team told one truth and one fib. Tap teams into finish order, then press Check.",
    badgeBarcode:"Match each group of bars to the key card. Type the word the badge spells.",
    eavesdrop:"Catch the four words as they flash by. Type them in any order, then Submit.",
    wipedBoard:"Pick a box, then a label. The faint letters show what fits. Two labels are extra.",
    softenMessage:"Click each harsh phrase, then pick a calmer way to say it.",
    escapeLoop:"Use the story's facts. Click the next box from where you stand. Avoid steps that circle back.",
  };
  const BARW={"1":7,"0":2.5};
  /* An SVG barcode for a list of bar patterns ("1" thick, "0" thin). */
  function barsSVG(groups,h=46,label="Badge barcode"){
    let x=6;const parts=[];
    groups.forEach((g,gi)=>{[...g].forEach(b=>{parts.push(`<rect x="${x}" y="4" width="${BARW[b]}" height="${h}" fill="#0b0e13"/>`);x+=BARW[b]+3});if(gi<groups.length-1)x+=9});
    return `<svg class="gt-bars" viewBox="0 0 ${x+3} ${h+8}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`}
  const hintHTML=h=>[...h].map(c=>c==="_"?`<i class="gt-u">_</i>`:`<b class="gt-faint">${esc(c)}</b>`).join("");

  /* ---------- 1. All Skate: Finish Line ---------- */
  function finishLine(p,u){
    const slots=u.skate||(u.skate=[null,null,null,null]);
    const placed=new Set(slots.filter(Boolean));
    return `<div class="gt-cards">${p.statements.map(s=>`<button type="button" class="gt-card" data-gt-team="${s.team}" ${placed.has(s.team)?"disabled":""}><b>Team ${s.team}</b>${s.lines.map(l=>`<span>“${esc(l)}”</span>`).join("")}</button>`).join("")}</div>
    <div class="gt-slots" aria-label="Finish order">${slots.map((t,i)=>`<button type="button" class="gt-slot${t?" on":""}" data-gt-slot="${i}" aria-label="${["1st","2nd","3rd","4th"][i]} place${t?": Team "+t+" (tap to clear)":""}"><span>${["1st","2nd","3rd","4th"][i]}</span><b>${t?"Team "+t:"·"}</b></button>`).join("")}</div>
    <div class="row"><button type="button" class="btn green" id="gtCheck" ${slots.every(Boolean)?"":"disabled"}>Check</button></div>`}
  function bindFinishLine(p,u,act,redraw){
    $$("[data-gt-team]").forEach(b=>b.onclick=()=>{const i=u.skate.indexOf(null);if(i<0)return;u.skate[i]=b.dataset.gtTeam;redraw()});
    $$("[data-gt-slot]").forEach(b=>b.onclick=()=>{u.skate[+b.dataset.gtSlot]=null;redraw()});
    const c=$("#gtCheck");if(c)c.onclick=()=>act(u.skate.slice(),r=>{if(r.ok&&!r.correct)u.skate=[null,null,null,null]})}

  /* ---------- 2. Reception: Badge Barcode ---------- */
  function badgeBarcode(p,u){
    return `<div class="gt-badgewrap"><div class="gt-badge"><span class="gt-badge-top">FLOOR 60 · VISITOR</span><b class="gt-badge-att">ATTEMPT 02</b>${barsSVG(p.barcode)}<span class="hint">Anomaly logged: WATCHER.</span></div>
    <div class="gt-keycard" aria-label="Key card"><span class="label">Key card</span><div class="gt-keygrid">${p.key.map(k=>`<span class="gt-key"><b>${esc(k.letter)}</b>${barsSVG([k.bars],22,"Bars for "+k.letter)}</span>`).join("")}</div></div></div>
    <label class="gt-field"><span class="label">The word</span><input type="text" id="gtWord" autocomplete="off" spellcheck="false" maxlength="12" value="${esc(u.word||"")}"></label>
    <div class="row"><button type="button" class="btn green" id="gtSubmit">Submit</button></div>`}
  function bindBadgeBarcode(p,u,act){
    const i=$("#gtWord");if(i){i.oninput=()=>{u.word=i.value};i.onkeydown=e=>{if(e.key==="Enter")$("#gtSubmit").click()}}
    const s=$("#gtSubmit");if(s)s.onclick=()=>act(u.word||"",r=>{if(r.ok&&!r.correct)u.word=""})}

  /* ---------- 3. Kitchen: Eavesdrop ---------- */
  const nullSVG=()=>avatarSVG(GHOSTS[2].a,{label:"NULL",holo:true,ghost:true,holoC:"#e9ecff"});
  function flashInfo(p){return p.flashing?`Word ${p.shown} of ${p.count}`:p.typeNow?`Type the four words (try ${p.attempt})`:"Listen…"}
  function eavesdrop(p,u){
    const kw=u.kw||(u.kw=["","","",""]);
    return `<div class="gt-kitchen"><div class="gt-null">${nullSVG()}<span class="label">NULL</span></div>
      <div class="gt-flash" aria-live="polite"><span class="gt-flashword" id="gtFlashWord">${p.word?esc(p.word):"…"}</span><span class="hint" id="gtFlashInfo">${flashInfo(p)}</span></div></div>
    <div class="gt-kw">${kw.map((x,i)=>`<input type="text" data-gt-kw="${i}" aria-label="Word ${i+1}" autocomplete="off" spellcheck="false" maxlength="14" value="${esc(x)}">`).join("")}</div>
    <div class="row"><button type="button" class="btn green" id="gtSubmit">Submit</button></div>`}
  function bindEavesdrop(p,u,act){
    $$("[data-gt-kw]").forEach(i=>{i.oninput=()=>{u.kw[+i.dataset.gtKw]=i.value};i.onkeydown=e=>{if(e.key==="Enter")$("#gtSubmit").click()}});
    const s=$("#gtSubmit");if(s)s.onclick=()=>act(u.kw.join(" "),r=>{if(r.ok&&!r.correct)u.kw=["","","",""]})}
  /* Live update (page clock): only the word and its line change, so typing keeps focus. */
  function liveEavesdrop(p){const w=$("#gtFlashWord"),i=$("#gtFlashInfo");if(w)w.textContent=p.word||"…";if(i)i.textContent=flashInfo(p)}

  /* ---------- 4. Breakout Room: Wiped Board ---------- */
  function wipedBoard(p,u){
    if(!u.board||u.board.length!==p.boxes.length)u.board=p.boxes.map(()=>null);
    const used=new Set(u.board.filter(x=>x!=null));
    return `<div class="gt-board" aria-label="${esc(p.name)} whiteboard">${p.boxes.map((b,i)=>`<button type="button" class="gt-note${u.boardSel===i?" sel":""}${u.board[i]!=null?" on":""}" data-gt-box="${i}" aria-label="Box ${i+1}${u.board[i]!=null?": "+esc(p.labels[u.board[i]]):", hint "+esc(b.hint.replace(/_/g," blank "))}">${u.board[i]!=null?`<b>${esc(p.labels[u.board[i]])}</b>`:""}<span class="gt-hint">${hintHTML(b.hint)}</span></button>${b.next!=null?`<span class="gt-arrow" aria-hidden="true">→</span>`:""}`).join("")}</div>
    <div class="gt-chips">${p.labels.map((l,li)=>`<button type="button" class="gt-chip" data-gt-label="${li}" ${used.has(li)?"disabled":""}>${esc(l)}</button>`).join("")}</div>
    <p class="gt-fadednote" aria-hidden="true">${"▒".repeat(18)}</p>
    <div class="row"><button type="button" class="btn green" id="gtCheck">Check</button></div>`}
  function bindWipedBoard(p,u,act,redraw){
    $$("[data-gt-box]").forEach(b=>b.onclick=()=>{const i=+b.dataset.gtBox;if(u.board[i]!=null)u.board[i]=null;u.boardSel=i;redraw()});
    $$("[data-gt-label]").forEach(b=>b.onclick=()=>{const li=+b.dataset.gtLabel;let i=u.boardSel!=null&&u.board[u.boardSel]==null?u.boardSel:u.board.indexOf(null);if(i<0)return;u.board[i]=li;const nx=u.board.indexOf(null);u.boardSel=nx<0?null:nx;redraw()});
    const c=$("#gtCheck");if(c)c.onclick=()=>act(u.board.slice())}

  /* ---------- 5. Wellness Room: Soften the Message ---------- */
  function softenMessage(p){
    return `<div class="gt-msg"><span class="label">To: ${esc(p.to)}</span><p class="gt-msgtext">${p.phrases.map(ph=>`<button type="button" class="gt-phrase${ph.softened?" soft":""}${p.selected===ph.phrase?" sel":""}" data-gt-phrase="${ph.phrase}" ${ph.softened?"disabled":""}>${esc(ph.text)}</button>`).join(" ")}</p>
    <p class="gt-signoff">${esc(p.signOff)}</p></div>
    ${p.choices?`<div class="gt-choices"><span class="label">Say it more calmly:</span>${p.choices.map((c,j)=>`<button type="button" class="btn soft" data-gt-pick="${j}">${esc(c)}</button>`).join("")}</div>`:""}
    <p class="hint">Softened ${p.softened} of ${p.needed}.</p>`}
  function bindSoftenMessage(p,u,act){
    $$("[data-gt-phrase]").forEach(b=>b.onclick=()=>act({click:+b.dataset.gtPhrase}));
    $$("[data-gt-pick]").forEach(b=>b.onclick=()=>act({pick:+b.dataset.gtPick}))}

  /* ---------- 6. High Tea: Escape the Loop ---------- */
  const SPONSOR={body:1,skin:4,hair:8,hairC:6,top:7,topS:1,bot:0,botS:1,hat:0,extra:1,acc:2};   // the High Tea guest on the map
  /* Box layout: a shuffled but fixed order per puzzle, from a small stable hash of the puzzle (its story)
     and each box id. Same on every render and after a reload; no randomness. Start stays first. */
  function stableHash(str){let h=2166136261>>>0;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)>>>0}return h>>>0}
  const layout=p=>p.boxes.slice().sort((a,b)=>a.kind==="start"?-1:b.kind==="start"?1:stableHash(p.story+"|"+a.id)-stableHash(p.story+"|"+b.id));
  function escapeLoop(p,u){
    const ex=p.exits||{},tag={};Object.entries(ex).forEach(([k,id])=>{tag[id]=k==="yes"?"Yes":k==="no"?"No":"Next"});
    const spin=u.spinAt&&performance.now()-u.spinAt<900;
    return `<div class="gt-tea"><div class="gt-sponsor">${avatarSVG(SPONSOR,{label:"Sponsor"})}<span class="label">Sponsor</span></div>
      <div><p class="gt-quote">“${esc(p.opening)}”</p><p class="gt-story">${esc(p.story)}</p></div></div>
    <div class="gt-flow${spin?" gt-spin":""}" aria-label="Flowchart">${layout(p).map(b=>{const can=b.id in tag,cur=b.id===p.current,on=p.path.includes(b.id);
      return `<button type="button" class="gt-fbox k-${b.kind}${cur?" cur":""}${on&&!cur?" on":""}${can?" can":""}" data-gt-fbox="${esc(b.id)}" ${can?"":"disabled"}>${can?`<em>${tag[b.id]} →</em>`:""}${esc(b.text)}</button>`}).join("")}</div>`}
  function bindEscapeLoop(p,u,act){
    $$("[data-gt-fbox]").forEach(b=>b.onclick=()=>act({box:b.dataset.gtFbox},r=>{if(r.ok&&r.looped)u.spinAt=performance.now()}))}

  const VIEWS={
    finishLine:[finishLine,bindFinishLine],badgeBarcode:[badgeBarcode,bindBadgeBarcode],eavesdrop:[eavesdrop,bindEavesdrop],
    wipedBoard:[wipedBoard,bindWipedBoard],softenMessage:[softenMessage,bindSoftenMessage],escapeLoop:[escapeLoop,bindEscapeLoop],
  };
  return {
    INSTRUCTIONS,barsSVG,
    /* The puzzle body for this view, or a neutral line for an unknown kind. */
    html(p,u){const v=VIEWS[p&&p.kind];return v?v[0](p,u):`<p class="hint">This room has nothing to solve.</p>`},
    bind(p,u,act,redraw){const v=VIEWS[p&&p.kind];if(v)v[1](p,u,act,redraw)},
    live(p){if(p&&p.kind==="eavesdrop")liveEavesdrop(p)},
  };
})();
