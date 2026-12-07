/* Bottom HUD strip and expandable stat drawer (moved out of game.js).
   Screen code only. Loaded by index.html before game.js.
   Reads the player's own stats, team name, hearts, glitches, status, and anomalies from Game/ME.
   S.hudOpen is pure UI state (never saved or sent to Game). */
function drawHud(){
  const h=document.getElementById("hud");
  if(!h)return;
  const cin=S.step===4&&!S.arrived;
  if(!ME||S.step<4||cin){h.hidden=true;h.classList.remove("open");return}
  h.hidden=false;
  const open=!!S.hudOpen;
  h.classList.toggle("open",open);
  const tm=myTeam();
  const teamName=tm?tm.name:"";
  const hearts=Array.from({length:EP.Hearts.CAP},(_,i)=>HEART(i<ME.hearts.count)).join("");
  const gCol=ME.glitches?"var(--pink)":"var(--muted)";
  const gTxt=`${ME.glitches}/${EP.Player.STUCK_AT}`;
  const stHtml=flag(status());
  const aTxt=`${anomaliesFound()}/${CLUES.length}`;
  const attrs=A.map(a=>{const v=ME.attrs[a.k];return `<div class="attr ${isBonus(a.k)?"bonus":""}"><div class="top"><span>${a.n}</span><span class="v ${v<0?"neg":""}">${v}/${maxOf(a.k)}</span></div><span class="trk"><i style="width:${Math.max(0,v)/maxOf(a.k)*100}%"></i></span></div>`}).join("");
  const side=`<div class="side"><div class="row" style="justify-content:space-between;gap:6px"><span class="label">Team</span><span class="label" id="hudTeam">${esc(teamName)}</span></div><div class="row" style="justify-content:space-between;gap:6px"><span class="label">Hearts</span><span class="hearts">${hearts}</span></div><div class="row" style="justify-content:space-between;gap:6px"><span class="label">Glitches</span><span class="label" id="hudGlitches" style="color:${gCol}">${gTxt}</span></div><div class="row" style="justify-content:space-between;gap:6px"><span class="label">Status</span>${stHtml}</div><div class="row" style="justify-content:space-between;gap:6px"><span class="label">Anomalies</span><span class="label" style="color:var(--pink)">${aTxt}</span></div></div>`;
  h.innerHTML=`<div class="hud-strip"><div class="hud-in"><div class="hud-items"><span class="hud-item"><span class="label" id="hudStripTeam" style="color:var(--ink)">${esc(teamName)}</span></span><span class="hud-item"><span class="label">Hearts</span><span class="hearts">${hearts}</span></span><span class="hud-item"><span class="label">Glitches</span><span class="label" style="color:${gCol}">${gTxt}</span></span><span class="hud-item"><span class="label">Status</span>${stHtml}</span><span class="hud-item"><span class="label">Anomalies</span><span class="label" style="color:var(--pink)">${aTxt}</span></span></div><button type="button" class="btn soft sm hud-toggle" id="hudExpand" aria-expanded="${open}" aria-controls="hudExpanded" aria-label="Expand stat bar">▲ Expand</button></div></div>`+
    `<div class="hud-drawer" id="hudExpanded"${open?"":" hidden"}><div class="hud-drawer-in"><div class="hud-head"><span class="label">My stats</span><button type="button" class="btn soft sm hud-toggle" id="hudCollapse" aria-expanded="${open}" aria-controls="hudExpanded" aria-label="Collapse stat bar">▼ Collapse</button></div><div class="hud-grid">${attrs}${side}</div></div></div>`;
}
/* Collapsible stat bar toggle: pure UI state, never saved or sent to Game. */
const hudEl=document.getElementById("hud");
if(hudEl){
  hudEl.addEventListener("click",e=>{
    const btn=e.target.closest&&e.target.closest("#hudExpand,#hudCollapse");
    if(!btn)return;
    S.hudOpen=btn.id==="hudExpand";
    drawHud();
    const next=document.querySelector(S.hudOpen?"#hudCollapse":"#hudExpand");
    if(next&&!e.detail)next.focus();
    else if(next)next.blur();
  });
}
