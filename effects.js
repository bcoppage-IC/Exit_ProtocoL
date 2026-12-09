/* Cosmetic screen effects only (drawing and animations; no game state).
   Loaded by index.html after game-content.js and before game.js. */

/* ---------- code rain ---------- */
const cv=document.getElementById("rain"),cx=cv.getContext("2d");let cols=[],rainOn=false,FS=20,lastT=0,sized=false;
const pick=()=>WORDS[Math.floor(Math.random()*WORDS.length)]; // cosmetic-ok
function sizeRain(){const d=Math.min(2,window.devicePixelRatio||1);cv.width=innerWidth*d;cv.height=innerHeight*d;cx.setTransform(d,0,0,d,0,0);FS=innerWidth<600?16:20;const n=Math.ceil(innerWidth/(FS*1.2));cols=Array.from({length:n},()=>({w:pick(),i:0,y:-Math.random()*innerHeight*1.2,gap:0}));sized=true} // cosmetic-ok
function rainFrame(t){
  if(!rainOn)return;requestAnimationFrame(rainFrame);if(t-lastT<60)return;lastT=t;
  cx.fillStyle="rgba(20,25,34,0.15)";cx.fillRect(0,0,innerWidth,innerHeight);
  cx.font=`${FS}px VT323, ui-monospace, monospace`;cx.textAlign="center";cx.textBaseline="top";
  cols.forEach((c,k)=>{const x=k*FS*1.2+FS/2;
    if(c.gap>0){c.gap--;return}
    const ch=c.w[c.i];
    if(c.y>-FS){cx.fillStyle=Math.random()<.05?"#e0394d":"#3a74ff";cx.fillText(ch,x,c.y-FS);cx.fillStyle="#cfe8ff";cx.fillText(ch,x,c.y)} // cosmetic-ok
    c.y+=FS;c.i++;
    if(c.i>=c.w.length){c.i=0;c.w=pick();c.gap=1+Math.floor(Math.random()*3);c.y+=FS} // cosmetic-ok
    if(c.y>innerHeight+FS){c.y=-Math.random()*innerHeight*.5;c.i=0;c.w=pick()} // cosmetic-ok
  })}
function staticRain(){cx.clearRect(0,0,innerWidth,innerHeight);cx.font=`${FS}px VT323, monospace`;cx.textAlign="center";cx.textBaseline="top";cols.forEach((c,k)=>{const x=k*FS*1.2+FS/2;let y=Math.random()*innerHeight*.7;for(let i=0;i<c.w.length;i++){cx.fillStyle=`rgba(105,170,255,${.12+.45*(i/c.w.length)})`;cx.fillText(c.w[i],x,y);y+=FS}})} // cosmetic-ok
function setRain(level){
  cv.style.opacity=String(level);
  if(!sized){sizeRain();if(matchMedia("(prefers-reduced-motion: reduce)").matches)staticRain();else{rainOn=true;requestAnimationFrame(rainFrame)}}
}
addEventListener("resize",()=>{if(sized){sizeRain();if(!rainOn)staticRain()}});

/* ---------- red glitch cursor (menus only) ---------- */
const curRed=`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M4 2 L4 26 L10 20 L14 30 L19 28 L15 18 L24 18Z" fill="#e0394d" stroke="#0b0e13" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
const curGl=`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M6 2 L6 26 L12 20 L16 30 L21 28 L17 18 L26 18Z" fill="#ff4fa3" opacity=".8"/><path d="M2 2 L2 26 L8 20 L12 30 L17 28 L13 18 L22 18Z" fill="#38e6d6" opacity=".8"/><path d="M4 2 L4 26 L10 20 L14 30 L19 28 L15 18 L24 18Z" fill="#e0394d" stroke="#0b0e13" stroke-width="2.5" stroke-linejoin="round"/><rect x="0" y="12" width="28" height="3" fill="#ff4fa3"/></svg>`;
const curUri=x=>`url("data:image/svg+xml,${encodeURIComponent(x)}") 4 2`;
document.documentElement.style.setProperty("--cur-red",curUri(curRed));document.documentElement.style.setProperty("--cur-gl",curUri(curGl));
document.addEventListener("pointerdown",()=>{if(!document.body.classList.contains("menucur"))return;document.body.classList.add("curgl");setTimeout(()=>document.body.classList.remove("curgl"),220)});
document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("button");if(b&&document.body.classList.contains("menucur")){b.classList.add("btngl");setTimeout(()=>b.classList.remove("btngl"),220)}});
