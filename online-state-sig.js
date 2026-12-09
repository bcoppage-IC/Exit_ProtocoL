/* Online redraw signature (moved out of game.js).
   Screen code only. Loaded by index.html before game.js; game.js calls it on every online state update.
   It reads the player's own view from Game and returns a short text key. When the key changes,
   game.js redraws the whole screen; otherwise it only refreshes the timer and side panels.
   No game state changes here (Screen State Rule). */
function onlineStateSig(){
  if(!G||!ME)return"";
  const r=G.roundSummary(ME),ps=G.playerState(ME);
  let extra="";
  if(S.step===4){
    const tr=G.teamRoster(ME);
    extra=G.level+":"+(tr?tr.members.map(m=>m.id+m.status).join(","):"");
  }else if(S.step===6){
    const go=G.giftOptions(ME),tr=G.teamRoster(ME);
    const teamSig=tr?tr.teamId+":"+tr.members.map(m=>m.id+":"+m.status).join(","):"";
    extra=floorOpen()+":"+teamSig+":"+ME.sabotagesThisRound+":"+(go?go.incoming.map(x=>x.index+x.status).join(",")+"|"+go.sent.map(x=>x.index+x.status).join(","):"");
  }else if(S.step===7&&r){
    if(r.trialKind==="shelter"){
      /* Level 1 Fallout Shelter: redraw when your own floor changes (a bag placed, moved or picked up) or the trial closes. */
      const v=G.shelterView(ME);
      extra=v?v.done+":"+v.canAct+":"+(v.placed||[]).map(p=>p.bag+"@"+p.turn+","+p.row+","+p.col).join("|"):"";
    }else if(r.trialKind==="splitBrief"){
      const v=G.splitBriefView(ME);
      extra=v?v.done+":"+v.locked+":"+v.board.join("|")+":"+v.twistFired:"";
    }else if(r.trialKind==="mirror"){
      extra=trialDone()+":"+G.mirrorPhase();
    }else if(r.trialKind==="geekWeek"){
      const v=G.geekWeekView(ME);
      extra=v?v.done+":"+v.puzzleNumber+":"+v.solved+":"+v.mistakes+":"+v.skips+":"+v.canAct:"";
    }else if(r.trialKind==="blindBuild"){
      const v=G.blindBuildView(ME);
      extra=v?v.done+":"+v.role:"";
    }else if(r.trialKind==="bugBash"){
      const v=G.bugBashView(ME);
      extra=v?v.done+":"+v.puzzleNumber+":"+v.fixedCount+":"+(v.puzzle?v.puzzle.step+":"+v.puzzle.wrong:""):"";
    }else if(r.trialKind==="judged"){
      const v=G.judgedView(ME);
      const typing=document.activeElement&&document.activeElement.id==="subDraft";
      extra=v?v.done+":"+v.phase+":"+v.hasVoted+(typing?"":":"+v.submittedCount+":"+v.votersDone):"";
    }else{
      extra=trialDone()+":"+G.didRun("payTrialCosts");
    }
  }else if(S.step===8){
    const go=G.giftOptions(ME);
    extra=accDone()+":"+gwClosed()+":"+(r?r.accusation.done:"")+":"+ME.glitches+":"+ME.hearts.count+":"+ME.isGlitchingAny()+":"+(go?go.incoming.map(x=>x.index+x.status).join(",")+"|"+go.sent.map(x=>x.index+x.status).join(","):"");
  }else if(S.step===9){
    const gv=G.gauntletView?G.gauntletView(ME):null;
    if(gv&&gv.started)extra="gt:"+gv.closed+":"+G.over;
    else extra=roundDone()+":"+G.over+":"+ME.earned+":"+ME.placedThisRound+":"+ME.cashedOutThisRound+":"+ME.isStuck()+":"+ME.hearts.count+":"+JSON.stringify(ME.draft);
  }
  return [S.step,G.step,G.level,ps?ps.hearts:"",ps?ps.glitches:"",ps?ps.status:"",extra].join("::");
}
