/* ================= SOUND: music and sound effects =================
   Screen code only. No rules live here. game.js and world-map.js call SOUND.
   Files live in audio/music (MP3) and audio/sfx (WAV).
   Each sound effect WAV has silence before the sound and holds 2 or 3 takes of it,
   so an effect plays only a short slice of its file: [start, end] in seconds.
   Browsers block sound until the player's first click or key press; music starts then. */
const SOUND=(()=>{
  const off=/jsdom/i.test(navigator.userAgent);   // the screen test runs in jsdom, which cannot play audio
  const MUSIC_VOL=0.6,SFX_VOL=1;
  const MUSIC={
    main:{src:"audio/music/Exit_Protocol Main Theme.mp3",loop:true},
    floor:{src:"audio/music/Exit_Protocol_Floor_60.mp3",loop:true},
    trial:{src:"audio/music/Exit_Protocol Trial OST.mp3",loop:false},
    allhands:{src:"audio/music/Exit_Protocol All Hands Meeting OST.mp3",loop:true},
    stats:{src:"audio/music/Exit_Protocol Stats Update OST_2.mp3",loop:false}};
  /* Footstep slices start where each step lands in the recording. */
  const steps=(starts,len)=>starts.map(s=>[s-0.02,s+len]);
  const SFX={
    select:{src:"Exit_Protocol_Select_SFX.wav",cuts:[[1.52,1.75]]},
    error:{src:"Exit_Protocol_Error_Alert_SFX.wav",cuts:[[1.53,1.85]],gap:400},
    advance:{src:"Exit_Protocol_Text_Advance_SFX.wav",cuts:[[1.39,1.7]]},
    swoop:{src:"Exit_Protocol_TextBox_Swoop_SFX.wav",cuts:[[1.38,1.6]]},
    key:{src:"Exit_Protocol_Keyboard_Typing_SFX.wav",cuts:[[1.34,1.49],[1.55,1.7]]},
    heart:{src:"Exit_Protocol_1_Heart_SFX.wav",cuts:[[1.18,1.56]]},
    stepM:{src:"Exit_Protocol_Male_Walking_SFX.wav",cuts:steps([1.87,2.59,3.37,4.11,4.88,5.63,6.38,7.12,7.89,8.63,9.37,10.11,10.88,11.62,12.36,13.12],0.22)},
    stepF:{src:"Exit_Protocol_Female_Walking_SFX.wav",cuts:steps([2.18,2.72,3.27,3.81,4.46,5.1,5.73,6.35,6.98,7.68,8.36],0.22)}};
  const HEART_BEAT_MS=1460;   // one heartbeat in the recording, so the loop keeps its rhythm
  const ELEVATOR={src:"Exit_Protocol_Elevator_SFX.wav",start:2.05};

  let muted=false;
  try{muted=localStorage.getItem("ep.muted")==="1"}catch(e){}
  const make=src=>{const a=new Audio(encodeURI(src));a.preload="auto";return a};
  const tryPlay=a=>{try{const p=a.play();if(p&&p.catch)p.catch(()=>{});return p}catch(e){return null}};
  /* Fade one audio element's volume to a level over ms, then run done. */
  function fade(a,to,ms,done){clearInterval(a._fade);const from=a.volume,t0=performance.now();
    a._fade=setInterval(()=>{const k=Math.min(1,(performance.now()-t0)/ms);a.volume=Math.max(0,Math.min(1,from+(to-from)*k));if(k>=1){clearInterval(a._fade);if(done)done()}},40)}

  /* ---- sound effects: 3 copies of each file so quick repeats can overlap ---- */
  const pools={};
  function pool(name){if(pools[name])return pools[name];const s=SFX[name];
    return pools[name]={els:[0,1,2].map(()=>make("audio/sfx/"+s.src)),n:0,c:0,last:0}}
  function sfx(name){if(off||muted)return;const s=SFX[name],p=pool(name),now=performance.now();
    if(s.gap&&now-p.last<s.gap)return;p.last=now;
    const a=p.els[p.n++%p.els.length],[st,en]=s.cuts[p.c++%s.cuts.length];
    clearTimeout(a._stop);a.pause();a.volume=SFX_VOL;try{a.currentTime=st}catch(e){}
    tryPlay(a);a._stop=setTimeout(()=>a.pause(),(en-st)*1000)}

  /* ---- music: one track at a time; a new track fades the old one out ---- */
  let cur=null;   // {name, a, started}
  function startCur(){if(off||muted||!cur||cur.started)return;const c=cur,p=tryPlay(c.a);
    if(p&&p.then)p.then(()=>{c.started=true;fade(c.a,MUSIC_VOL,600)}).catch(()=>{});   // blocked: try again on the next click or key
    else c.started=true}
  function music(name){if(off)return;name=name||null;if((cur&&cur.name)===name)return;
    if(cur){const a=cur.a;fade(a,0,1200,()=>a.pause())}
    cur=null;if(!name)return;
    const m=MUSIC[name],a=make(m.src);a.loop=m.loop;a.volume=0;cur={name,a,started:false};startCur()}
  if(!off)["pointerdown","keydown"].forEach(t=>addEventListener(t,startCur,true));

  /* ---- 1 heart: a heartbeat that repeats while on is true ---- */
  let heartT=0;
  function heart(on){if(off)return;on=!!on&&!muted;
    if(on&&!heartT){sfx("heart");heartT=setInterval(()=>sfx("heart"),HEART_BEAT_MS)}
    else if(!on&&heartT){clearInterval(heartT);heartT=0}}

  /* ---- elevator ride: plays until stopped, then fades out ---- */
  let lift=null;
  const liftEl=off?null:make("audio/sfx/"+ELEVATOR.src);
  function elevator(on){if(off)return;
    if(on){if(lift||muted)return;lift=liftEl;clearInterval(lift._fade);lift.volume=SFX_VOL;try{lift.currentTime=ELEVATOR.start}catch(e){}tryPlay(lift)}
    else if(lift){const a=lift;lift=null;fade(a,0,500,()=>a.pause())}}

  function setMuted(v){muted=!!v;try{localStorage.setItem("ep.muted",muted?"1":"0")}catch(e){}
    if(muted){if(cur){cur.a.pause();cur.started=false}heart(false);elevator(false);Object.values(pools).forEach(p=>p.els.forEach(a=>a.pause()))}
    else if(cur&&!cur.a.ended)startCur()}

  if(!off)Object.keys(SFX).forEach(pool);   // load every effect now so the first play is on time
  return {sfx,music,heart,elevator,
    step:feminine=>sfx(feminine?"stepF":"stepM"),
    setMuted,isMuted:()=>muted};
})();
