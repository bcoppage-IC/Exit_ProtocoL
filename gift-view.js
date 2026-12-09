/* Gift UI helpers, gift rule copy, and gift window text (moved out of game.js).
   Screen code only. Loaded by index.html after game-content.js and before game.js.
   Reads gift options and sends gift/answer actions through Game. */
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
const GIFT_RULE=GIFT_INFO_LINE+" Tie order for lowest stat: "+EP.Game.statTieOrderLabel()+".";
function giftRoster(){const go=G.giftOptions(ME);return `<p class="hint">${GIFT_RULE}</p><div class="roster">${(go?go.targets:[]).map(q=>`<div class="person"><span class="who">${avatarSVG(q.look,{head:true,label:esc(q.name)})}${esc(q.name)}</span><span class="row" style="gap:6px">${flag(q.status)}${!q.isStuck?q.amounts.map(a=>`<button class="btn green sm" data-gift="${esc(q.name)}" data-gift-id="${q.id}" data-pts="${a.pts}" ${a.reason?`disabled title="${esc(a.reason)}"`:""}>Gift ${a.pts} (${a.cost} heart${a.cost>1?"s":""})</button>`).join(""):""}</span></div>`).join("")}</div>`}
const plural=(n,w)=>`${n} ${w}${n===1?"":"s"}`;
function giftMsg(g){
  if(g.status==="declined")return `${g.toName} declined your gift. Your hearts came back.`;
  if(g.status==="expired")return `${g.toName} didn't answer in time. Your hearts came back.`;
  if(g.status==="pending")return `Waiting for ${g.toName} to answer. If they don't answer before this step ends, your hearts come back.`;
  return `${g.toName} accepted your ${plural(g.pts,"point")} (−${plural(g.cost,"heart")}${g.discount?", 1 less thanks to your Collaboration":""}).${g.cancelled?` ${g.toName} is safe.`:""}${g.cancelled&&T().ct.pathCounts(EP.CharacterType.PATH_EVENTS.rescue)?` ${T().path} complete.`:""}${g.overflow?` ${plural(g.overflow,"point")} had nowhere to go. Your hearts for them came back.`:""}`}
function bindGifts(onMsg){$$("[data-gift]").forEach(b=>b.onclick=()=>{const q=b.dataset.giftId!==undefined?G.playerById(+b.dataset.giftId):MATE(b.dataset.gift),pts=+b.dataset.pts,r=G.gift(ME,q,pts);if(!r.ok)return;if(onMsg){const sent=G.giftOptions(ME).sent;const last=sent[sent.length-1];if(last)onMsg(giftMsg(last))}render()})}
/* Gifts sent to you: "Gift from [name]: Accept or Decline." */
function incomingGifts(){const go=G.giftOptions(ME);return (go?go.incoming:[]).map(x=>{const who=esc(x.fromName),n=plural(x.pts,"point");
  if(x.status==="pending")return `<div class="person"><span><b>Gift from ${who}</b>: ${n}. Accept or Decline.</span><span class="row" style="gap:6px"><button class="btn green sm" data-ans="${x.index}" data-yes="1">Accept</button><button class="btn soft sm" data-ans="${x.index}" data-yes="0">Decline</button></span></div>`;
  if(x.status==="accepted")return `<span class="okmsg">You accepted ${n} from ${who}.${x.target?` It went to your ${AN[x.target]}.`:""}</span>`;
  if(x.status==="declined")return `<span class="hint">You declined ${who}'s gift. It went back to them.</span>`;
  return `<span class="hint">${who}'s gift expired with no answer. It went back to them.</span>`}).join("")}
function bindIncoming(){$$("[data-ans]").forEach(b=>b.onclick=()=>{if(!G.answerGiftByIndex(ME,+b.dataset.ans,b.dataset.yes==="1").ok)return;render()})}
