/* Trial screen registry, trial mount/unmount helpers, and end screens.
   Loaded by index.html after all trial view files and before game.js. */

function sabotageAlertHTML(){const rs=R(),hit=rs.drainOn;return hit?`<div class="toast"><b>&gt; ALERT:</b> someone on your team sabotaged you. ${AN[rs.attr]} −${hit}. Remember this at the all-hands.</div>`:""}
function trialResultHTML(tv,note){
  const rs=R(),rank=tv?tv.ranking:[],maxScore=tv?tv.maxScore:EP.Trial.MAX_BASE,won=tv?tv.teamWon:rs.teamWon,myScore=tv?tv.shownScore:0,winners=tv?tv.winnersCount:EP.Trial.winners(rank.length);
  return `<div class="result"><b style="color:${won?"var(--ok)":"var(--bad)"}">Team ${won?"WIN":"LOSS"}. Score ${myScore} of ${maxScore}.</b>${note?`<span class="hint">${note}</span>`:""}<span class="hint">Ranking: ${rank.map(x=>`${x.place}. ${esc(x.teamName)} (${x.shownScore})`).join(" · ")}. Top ${winners} of ${rank.length} teams win.</span><span class="hint">Every player now pays ${rs.cost} ${AN[rs.attr]}. Press <b>All-hands</b> for the meeting.</span></div>`;
}
function trialSplitBriefScreen(){
  const view=SplitBriefView.screen({
    game:G,me:ME,team:myTeam(),state:S.trialUI,
    header:()=>`<div><span class="chip r">The Trial · ${AN[R().attr]}</span><h2 style="margin-top:8px">${esc(R().name)}: ${esc(R().trialName)}</h2></div>${sabotageAlertHTML()}`,
    costHint:()=>`Every player now pays ${R().cost} ${AN[R().attr]}. Press <b>All-hands</b> for the meeting.`,
    onRender:render,
  });
  return {html:view.html,bind:view.bind?()=>view.bind(document):null,tick:view.tick||null,waitHint:view.waitHint};
}
function trialAutoScreen(){
  const tv=G.trialResultView(myTeam());
  const html=`<div><span class="chip r">The Trial · ${AN[R().attr]}</span><h2 style="margin-top:8px">${esc(R().name)}: ${esc(R().trialName)}</h2></div>
${sabotageAlertHTML()}
${trialDone()?trialResultHTML(tv,"AutoTrial placeholder: random 0 to 7 score.")
:`<div class="panel"><span class="label">Placeholder trial</span><p>For now, ${esc(R().trialName)} ranks teams in random order (0 to 7). Top half win.</p><div class="row"><button class="btn green" id="runAuto">Run trial</button></div></div>`}`;
  const bind=()=>{on("#runAuto",()=>{if(!trialDone())readyUp("trialRun")})};
  return {html,bind,waitHint:"Run the trial first"};
}
function trialGeekWeekScreen(){
  const view=GeekWeekView.screen({
    game:G,me:ME,state:S.trialUI,
    header:()=>`<div><span class="chip r">The Trial · ${AN[R().attr]}</span><h2 style="margin-top:8px">${esc(R().name)}: ${esc(R().trialName)}</h2></div>${sabotageAlertHTML()}`,
    costHint:()=>`Every player now pays ${R().cost} ${AN[R().attr]}. Press <b>All-hands</b> for the meeting.`,
    onRender:render,
  });
  return {html:view.html,bind:view.bind?()=>view.bind(document):null,tick:view.tick||null,cleanup:view.cleanup||null,waitHint:view.waitHint};
}
/* Level 5 Blind Build: the page screen lives in blindbuild-view.js (tick and cleanup run through currentTrialView). */
function trialBlindBuildScreen(){
  const view=BlindBuildView.screen({
    game:G,me:ME,state:S.trialUI,
    header:()=>`<div><span class="chip r">The Trial · ${AN[R().attr]}</span><h2 style="margin-top:8px">${esc(R().name)}: ${esc(R().trialName)}</h2></div>${sabotageAlertHTML()}`,
    costHint:()=>`Every player now pays ${R().cost} ${AN[R().attr]}. Press <b>All-hands</b> for the meeting.`,
    onRender:render,
  });
  return {html:view.html,bind:view.bind?()=>view.bind(document):null,tick:view.tick||null,cleanup:view.cleanup||null,waitHint:view.waitHint};
}
/* Level 6 Bug Bash: the puzzle screen lives in bugbash-view.js (tick and cleanup run through currentTrialView). */
function trialBugBashScreen(){
  const view=BugBashView.screen({
    game:G,me:ME,state:S.trialUI,
    header:()=>`<div><span class="chip r">The Trial · ${AN[R().attr]}</span><h2 style="margin-top:8px">${esc(R().name)}: ${esc(R().trialName)}</h2></div>${sabotageAlertHTML()}`,
    costHint:()=>`Every player now pays ${R().cost} ${AN[R().attr]}. Press <b>All-hands</b> for the meeting.`,
    onRender:render,
  });
  return {html:view.html,bind:view.bind?()=>view.bind(document):null,tick:view.tick||null,cleanup:view.cleanup||null,waitHint:view.waitHint};
}
function trialMirrorScreen(){
  const view=MirrorView.screen({
    game:G,me:ME,team:myTeam(),state:S.trialUI,
    attrName:AN[R().attr],
    sabotageAlert:sabotageAlertHTML(),
    costHint:()=>`Every player now pays ${R().cost} ${AN[R().attr]}. Press <b>All-hands</b> for the meeting.`,
    avatarFor:p=>G?G.playerLook(p):null,
    onRender:render,
  });
  return {html:view.html,bind:view.bind?()=>view.bind(document):null,tick:view.tick||null,cleanup:view.cleanup||null,waitHint:view.waitHint};
}
function trialJudgedScreen(){
  const view=JudgedView.screen({
    game:G,me:ME,team:myTeam(),state:S.trialUI,
    header:()=>`<div><span class="chip r">The Trial · ${AN[R().attr]}</span><h2 style="margin-top:8px">${esc(R().name)}: ${esc(R().trialName)}</h2></div>${sabotageAlertHTML()}`,
    costHint:()=>`Every player now pays ${R().cost} ${AN[R().attr]}. Press <b>All-hands</b> for the meeting.`,
    onRender:render,
  });
  return {html:view.html,bind:view.bind?()=>view.bind(document):null,waitHint:view.waitHint};
}
/* Trial screen lookup keyed by Round.trialKind.
   To add a new trial kind: write one screen function that returns
   { html, bind, waitHint } and add one entry below matching that level's trialKind. */
const TRIAL_SCREENS={
  /* Level 1 SOP screen stays in game.js until Hannah deletes it; look it up by name when Level 1 starts. */
  sop:()=>typeof trialSopScreen==="function"?trialSopScreen():trialAutoScreen(),
  splitBrief:trialSplitBriefScreen,
  mirror:trialMirrorScreen,
  geekWeek:trialGeekWeekScreen,
  blindBuild:trialBlindBuildScreen,
  bugBash:trialBugBashScreen,
  /* New Level 1 Fallout Shelter (not wired into a level yet): the floor screen lives in shelter-view.js. */
  shelter:()=>{const view=ShelterView.screen({game:G,me:ME,state:S.trialUI,header:()=>`<div><span class="chip r">The Trial · ${AN[R().attr]}</span><h2 style="margin-top:8px">${esc(R().name)}: Fallout Shelter</h2></div>${sabotageAlertHTML()}`,costHint:()=>`Every player now pays ${R().cost} ${AN[R().attr]}. Press <b>All-hands</b> for the meeting.`,onRender:render});return {html:view.html,bind:view.bind?()=>view.bind(document):null,tick:view.tick||null,cleanup:view.cleanup||null,waitHint:view.waitHint};},
  auto:trialAutoScreen,
  judged:trialJudgedScreen,
};
let currentTrialView=null;
function trialView(){const fn=TRIAL_SCREENS[R().trialKind]||trialAutoScreen;return fn();}
function unmountTrialScreen(){if(currentTrialView&&currentTrialView.cleanup)currentTrialView.cleanup();currentTrialView=null;}
function mountTrialScreen(){unmountTrialScreen();currentTrialView=trialView();return currentTrialView;}
function trialScreenHTML(){return currentTrialView?currentTrialView.html:"";}
function bindTrialScreen(){if(currentTrialView&&currentTrialView.bind)currentTrialView.bind();}
function tickTrialScreen(txt,low){if(currentTrialView&&currentTrialView.tick)currentTrialView.tick(txt,low);}
function trialWaitHint(){return (currentTrialView&&currentTrialView.waitHint)||"Finish the trial first";}

const milestoneTitle=()=>R().n===2?"Sprint 1 Complete":R().n===3?"Presentation Day Complete":null;
function nextLevelCard(level,detail){
  const nx=EP.Round.LEVELS[level]||null;
  return `<div class="locked" style="border-style:solid;border-color:var(--ok)"><div><span class="label">Next · Level ${nx?nx.n:""}</span><h3>${nx?esc(nx.name):""}</h3><span class="hint">${esc(detail)}</span></div><span class="tag" style="background:var(--ok)">READY</span></div>
  <div class="row"><button class="btn red" id="nextLevel">Start Level ${nx?nx.n:""} ▶</button><button class="btn blue" id="replay">Replay Level ${level}</button><button class="btn soft" id="restart">Back to sign-in</button></div>`;
}
function finalResultsScreen(){
  const res=G.results(),mine=res.find(r=>r.player===ME),t=T(),tm=myTeam();
  const standings=G.teamStandings();
  return `<div><span class="chip ${mine.wins?"g":"r"}">Game over · Performance Review</span><h2 style="margin-top:8px">${mine.wins?"You exited Floor 60":"Contract renewed"}</h2><p class="hint" style="margin-top:6px">Result: <b>${esc(mine.ending)}</b></p></div>
  <div class="cols">
    <div class="panel"><span class="label">Your outcome</span><p><b>${esc(mine.ending)}</b></p><span class="hint">Hearts: ${ME.hearts.count}/${EP.Hearts.CAP} · Glitches: ${ME.glitches}/${EP.Player.STUCK_AT}</span>${flag(status())}${gradChecks()}</div>
    <div class="panel"><span class="label">Your 5 attributes</span>${A.map(a=>`<div class="row" style="justify-content:space-between"><span>${a.n}</span><b>${ME.attrs[a.k]}/${maxOf(a.k)}</b></div>`).join("")}<span class="hint">Total: ${ME.total()}</span></div>
    <div class="panel"><span class="label">Secret path · ${t.path}</span><span>${ME.pathDone?"Complete. This counts as a win.":`Progress ${ME.pathProgress} / ${t.goal}`}</span></div>
  </div>
  <div class="panel tw"><span class="label">Team standings</span><table class="levels"><thead><tr><th>Place</th><th>Team</th><th>Trial wins</th></tr></thead><tbody>${standings.map(s=>`<tr><td class="n">${s.place}</td><td>${esc(s.team.name)}${s.team===tm?" (you)":""}</td><td class="n">${s.wins} / 6</td></tr>`).join("")}</tbody></table><span class="hint">Tied teams share a place.</span></div>
  <div class="panel tw"><span class="label">Cohort endings</span><table class="levels"><thead><tr><th>Intern</th><th>Team</th><th>Outcome</th></tr></thead><tbody>${res.map(r=>`<tr><td>${esc(r.player.name)}${r.player===ME?" (you)":""}</td><td>${esc(G.teamOf(r.player).name)}</td><td>${esc(r.player===ME?r.ending:r.wins?"Exited":"Contract renewed")}</td></tr>`).join("")}</tbody></table><span class="hint">Other interns show only whether they got out.</span></div>
  <div class="row"><button class="btn blue" id="replay">Play again</button><button class="btn soft" id="restart">Back to sign-in</button></div>`;
}
function milestoneCompleteScreen({title,levelCount,locked,nextDetail}){
  const tm=myTeam(),res=G.teamTrialResults(tm);
  const rows=EP.Round.LEVELS.slice(0,levelCount).map(lv=>{
    const win=res[lv.n]!==undefined?!!res[lv.n]:(lv.n===R().n?!!(tm&&tm.won):false);
    return `<div class="row" style="justify-content:space-between"><span>Level ${lv.n} · ${esc(lv.name)}</span><b style="color:${win?"var(--ok)":"var(--bad)"}">${win?"WIN":"LOSS"}</b></div>`;
  }).join("");
  const standings=G.teamStandings();
  const nx=EP.Round.LEVELS[levelCount];
  const nextCard=locked
    ?`<div class="locked"><div><span class="label">Next · Level ${nx.n}</span><h3>Level ${nx.n} locked</h3><span class="hint">${esc(nextDetail)}</span></div><span class="tag">LOCKED</span></div>
  <div class="row"><button class="btn blue" id="replay">Replay</button><button class="btn soft" id="restart">Back to sign-in</button></div>`
    :`<div class="locked" style="border-style:solid;border-color:var(--ok)"><div><span class="label">Next · Level ${nx.n}</span><h3>${esc(nx.name)}</h3><span class="hint">${esc(nextDetail)}</span></div><span class="tag" style="background:var(--ok)">READY</span></div>
  <div class="row"><button class="btn red" id="nextLevel">Start Level ${nx.n} ▶</button><button class="btn blue" id="replay">Replay</button><button class="btn soft" id="restart">Back to sign-in</button></div>`;
  return `<div><span class="chip g">${esc(title)}</span><h2 style="margin-top:8px">${esc(title)}, ${esc(S.name)}</h2></div>
  <div class="cols">
    <div class="panel"><span class="label">Your trial results</span>${rows}</div>
    <div class="panel"><span class="label">Your status</span><span class="hint">Hearts: ${ME.hearts.count}/${EP.Hearts.CAP} · Glitches: ${ME.glitches}/${EP.Player.STUCK_AT}</span>${flag(status())}</div>
    <div class="panel"><span class="label">Your 5 attributes</span>${A.map(a=>`<div class="row" style="justify-content:space-between"><span>${a.n}</span><b>${ME.attrs[a.k]}</b></div>`).join("")}<span class="hint">Total: ${ME.total()}</span></div>
  </div>
  <div class="panel"><span class="label">Your team</span><p><b>${esc(tm?tm.name:"")}</b> · ${tm?tm.trialWins:0} / ${levelCount} trial wins</p></div>
  <div class="panel tw"><span class="label">Team standings</span><table class="levels"><thead><tr><th>Place</th><th>Team</th><th>Trial wins</th></tr></thead><tbody>${standings.map(s=>`<tr><td class="n">${s.place}</td><td>${esc(s.team.name)}${s.team===tm?" (you)":""}</td><td class="n">${s.wins} / ${levelCount}</td></tr>`).join("")}</tbody></table><span class="hint">Tied teams share a place.</span></div>
  ${nextCard}`;
}
const END_SCREENS={
  1:()=>nextLevelCard(1,"Sep 8–25 · Trial cost 3 · Attribute revealed at the briefing"),
  2:()=>milestoneCompleteScreen({title:"Sprint 1 Complete",levelCount:2,locked:false,nextDetail:`Oct 1 · Trial cost ${EP.Round.LEVELS[2].cost} · Attribute revealed at the briefing`}),
  3:()=>milestoneCompleteScreen({title:"Presentation Day Complete",levelCount:3,locked:false,nextDetail:`Geek Week (Oct 5–9) · Trial cost ${EP.Round.LEVELS[3].cost} · Attribute revealed at the briefing`}),
  4:()=>milestoneCompleteScreen({title:"Geek Week Complete",levelCount:4,locked:false,nextDetail:`Sprint 2 (Oct 5–30) · Trial cost ${EP.Round.LEVELS[4].cost} · Attribute revealed at the briefing`}),
  5:()=>nextLevelCard(5,"Nov 2–27 · Trial cost 5 · Attribute revealed at the briefing"),
  6:()=>nextLevelCard(6,"Nov 30 – Dec 1 · Final Performance Review · Trial cost 0"),
  7:()=>finalResultsScreen(),
};
