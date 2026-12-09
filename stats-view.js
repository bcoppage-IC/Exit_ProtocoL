/* Stats Update and Graduation screen (V[9], moved out of game.js).
   Screen code only. Loaded by index.html before game.js.
   Displays earnings, expired gift notices, point placement, status, abilities, and end screens. */
function expiredGiftNoticesHTML() {
  if (!G || !ME) return "";
  const go = G.giftOptions(ME);
  const expired = go && Array.isArray(go.sent) ? go.sent.filter(m => m.status === "expired") : [];
  if (!expired.length) return "";
  return `<div class="panel" id="expiredGifts"><span class="label">Unanswered gifts</span>${expired.map(m => `<span class="okmsg">${esc(giftMsg(m))}</span>`).join("")}</div>`;
}
function statsUpdateHTML(){
  if(G&&G.over)return typeof GauntletView!=="undefined"&&GauntletView.endHold()?GauntletView.endHoldHTML():END_SCREENS[7]();   /* Level 7: your ending cutscene first */
  if((R().n===2||R().n===3)&&roundDone())return END_SCREENS[R().n]();
  const left=placeLeft();const t=T();const got=ME.earned+ME.placedThisRound;const nx=EP.Round.LEVELS[R().n]||null;
  if(R().isFinal){
    const gv=G.gauntletView(ME);if(gv&&gv.started)return typeof GauntletView!=="undefined"?GauntletView.screenHTML():gauntletPlaceholder(gv);
    return `<div><span class="chip g">Graduation</span><h2 style="margin-top:8px">Final Performance Review, ${esc(S.name)}</h2></div>
    <div class="result"><b>${ME.isStuck()?"You are Stuck and watch the final review.":ME.earned>0?`You have ${ME.earned} final point${ME.earned===1?"":"s"} to place.`:`Final points locked in (${ME.placedThisRound} placed).`}</b><span class="hint">Graduate with ${EP.Player.GRAD_TOTAL}+ total points, every attribute ${EP.Player.GRAD_MIN}+, and not Stuck (or a completed secret path).</span></div>
    ${ME.isStuck()||ME.earned===0?`<p class="hint" id="gradWait">${ME.placedThisRound>0?"Your final points are locked in. ":""}Waiting for the Graduation timer to finish.</p>`
    :`<div class="row" style="justify-content:space-between"><h3>Place your final points</h3><span class="counter" style="color:${left?"var(--gold)":"var(--ok)"}">${left} left</span></div>
    <p class="hint">Graduation ends when the 60-second timer runs out. Unplaced points go in automatically.</p>
    ${pointBuyHTML()}`}
    <div class="cols"><div class="panel"><span class="label">Graduation check</span>${gradChecks()}</div>
    <div class="panel"><span class="label">Status</span>${flag(status())}<span class="hint">${ME.idle?"A completed second path counts only if you press the Gauntlet buzzer in time. Running out of time or going idle means Contract renewed.":"Be active when results lock in to graduate."}</span></div>
    <div class="panel"><span class="label">Secret path · ${t.path}</span><span>${ME.pathDone?"Complete. This counts as a win.":`Progress ${ME.pathProgress} / ${t.goal}`}</span></div></div>`;
  }
return `<div><span class="chip g">Stats Update</span><h2 style="margin-top:8px">Level ${R().n} complete, ${esc(S.name)}</h2></div>
<div class="result"><b>You earned ${got} point${got===1?"":"s"}.</b><span class="hint">${[...R().earnings,...(ME.cashedOutThisRound?["Cash Out: +1"]:[])].map(esc).join(" · ")}</span></div>
${expiredGiftNoticesHTML()}
${!roundDone()&&ME.canCashOut()?`<div class="panel"><span class="label">Cash Out · once per game</span><p>Spend 2 hearts for +1 point. Only works with full hearts.</p><button class="btn green sm" id="cashOut">Cash Out</button></div>`:""}
${roundDone()?"":ME.isStuck()?`<p class="hint" id="statsWait">You are Stuck this round and have no points to place. Waiting for the Stats Update timer to finish.</p>`
:ME.earned===0?`<p class="hint" id="statsWait">${ME.placedThisRound>0?"Points locked in.":"No points left to place."} Waiting for the Stats Update timer to finish.</p>`
:`<div class="row" style="justify-content:space-between"><h3>Place your points</h3><span class="counter" style="color:${left?"var(--gold)":"var(--ok)"}">${left} left</span></div>
<p class="hint">Place them now. The next trial's attribute stays hidden until the next briefing.${nx?(nx.cost?` Level ${nx.n} costs ${nx.cost}.`:` Level ${nx.n} has no trial cost.`):""}</p>
<p class="hint">Stats Update ends on its own when the timer at the top runs out. It started when the gift window closed. Points you have not placed go in automatically when the timer ends.</p>
${pointBuyHTML()}`}
<div class="cols"><div class="panel"><span class="label">Status</span>${flag(status())}<span class="hint">At risk means one of your attributes, even with the hearts that could cover it, could not pay a cost of ${EP.Player.AT_RISK_COST}. This ${EP.Player.AT_RISK_COST} is a fixed safety check for every level. It is not the next trial's cost.</span></div>
<div class="panel"><span class="label">Your abilities · only you see these</span>${G.playerState(ME).abilityLines.map(l=>`<span class="hint">${esc(l.text)}</span>`).join("")}</div>
<div class="panel"><span class="label">Secret path · ${t.path}</span><span>${ME.pathDone?"Complete. This counts as a win.":`Progress ${ME.pathProgress} / ${t.goal}`}</span></div></div>
${roundDone()?(END_SCREENS[R().n]||END_SCREENS[1])():""}`;}
