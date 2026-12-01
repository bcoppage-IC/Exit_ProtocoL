/* Level 7 ending cutscenes (in progress: not wired into the Level 7 round yet).
   Screen code only, loaded by index.html before game.js. Pure display: the outcome is read once,
   at the start, from Game.exitOutcome(me) (or a dev preview passes it in), and nothing here ever
   changes game state. The cosmetic timers below only touch this overlay's own elements.
   Shared start: the Conference Room, with the big red EMERGENCY button on the table.
   Lose: zoom on the big "Exit_Protocol" label, whose lowercase l is a slot; the keycard slides into
     it like a disc into a drive, the button is pressed, the door at the far end of the room drops
     away onto darkness, a re-enrollment
     contract, then the elevator arrival scene.
   Win: the same zoom, a horizontal slot opens from the foot of the l so the label becomes
     "Exit_ProtocoL", the keycard slides into the new slot like a disc into a drive, the button is pressed, a door opens on
     the left, an employment contract, a pixel handshake, then the player's avatar dances while
     pixel money rains down.
   Skip ends either one at once. prefers-reduced-motion gets a simpler version: still frames held
   longer, no zoom, no sliding, no dancing and no falling money. */
(function (root) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const INK = "#0b0e13";

  const CONTRACTS = {
    lose: {
      title: "Re-enrollment Agreement",
      sub: "Floor 60 Internship · Attempt 03",
      body: "The intern agrees to restart orientation with full enthusiasm, to forget the previous attempt (already done), and to keep the same badge photo. Benefits include unlimited coffee refills and one (1) motivational poster. Term: until the exit opens.",
      sign: "Signed: You, apparently.",
    },
    win: {
      title: "Offer of Employment",
      sub: "Position: Real Job, Outside",
      body: "Start date: the moment you walk through that door. Salary: actual money, not hearts. Perks: weekends, windows, and a desk chair that is not a beanbag. Duties: keep being exactly this good.",
      sign: "Signed: Floor 60, reluctantly.",
    },
  };

  /* ----- scenes (SVG 1000 x 600) ----- */
  /* The hazard-striped EMERGENCY button panel, drawn like the one in the Conference Room on the map. */
  function hazardPanel(x, y, size) {
    const h = size / 2, r = size * 0.32;
    const stripes = [-3, -2, -1, 0, 1, 2, 3].map(k => {
      const o = k * size * 0.3;
      return '<path d="M' + (x - h + o) + ' ' + (y + h) + ' L' + (x + h + o) + ' ' + (y - h) + '" stroke="' + INK + '" stroke-width="' + (size * 0.07) + '"/>';
    }).join("");
    return '<clipPath id="xcsHaz' + size + '"><rect x="' + (x - h) + '" y="' + (y - h) + '" width="' + size + '" height="' + size + '" rx="' + (size * 0.12) + '"/></clipPath>' +
      '<rect x="' + (x - h) + '" y="' + (y - h) + '" width="' + size + '" height="' + size + '" rx="' + (size * 0.12) + '" fill="#f2b84b"/>' +
      '<g clip-path="url(#xcsHaz' + size + ')">' + stripes + '</g>' +
      '<rect x="' + (x - h) + '" y="' + (y - h) + '" width="' + size + '" height="' + size + '" rx="' + (size * 0.12) + '" fill="none" stroke="' + INK + '" stroke-width="' + Math.max(4, size * 0.07) + '"/>';
  }

  /* The Conference Room (where the emergency button lives): blue carpet, the long table, the
     screen on the back wall, the end door (lose) and the left-wall door (win). */
  function room(door) {
    const carpet = [0, 1, 2, 3, 4, 5].map(i => '<path d="M' + (250 + i * 100) + ' 380 L' + (-100 + i * 240) + ' 600" stroke="#4a6690" stroke-width="2"/>').join("") +
      [0, 1, 2].map(i => '<path d="M' + (220 - i * 70) + ' ' + (420 + i * 60) + ' H' + (780 + i * 70) + '" stroke="#4a6690" stroke-width="2"/>').join("");
    const endDoor = door === "drop"
      ? '<rect x="560" y="215" width="96" height="165" fill="#000"/><g class="xcs-drop"><rect x="560" y="215" width="96" height="165" fill="#8d97a6" stroke="' + INK + '" stroke-width="5"/><rect x="640" y="292" width="7" height="16" rx="3" fill="#5b6577"/></g>'
      : '<rect x="560" y="215" width="96" height="165" fill="#8d97a6" stroke="' + INK + '" stroke-width="5"/><rect x="640" y="292" width="7" height="16" rx="3" fill="#5b6577"/>';
    const leftPts = "95,230 195,250 195,430 95,480";
    const leftDoor = door === "left"
      ? '<polygon points="' + leftPts + '" fill="#fff6cf"/><polygon points="' + leftPts + '" fill="#ffe27a" opacity=".55"/><g class="xcs-swing"><polygon points="' + leftPts + '" fill="#6b7a8f" stroke="' + INK + '" stroke-width="5"/></g>'
      : '<polygon points="' + leftPts + '" fill="#6b7a8f" stroke="' + INK + '" stroke-width="5"/><circle cx="180" cy="345" r="6" fill="#cbd3dc"/>';
    const chairs = [[330, 420], [430, 420], [570, 420], [670, 420]].map(([x, y]) => '<rect x="' + (x - 22) + '" y="' + (y - 38) + '" width="44" height="40" rx="8" fill="#2a3140" stroke="' + INK + '" stroke-width="4"/>').join("") +
      [[250, 560], [750, 560]].map(([x, y]) => '<rect x="' + (x - 30) + '" y="' + (y - 52) + '" width="60" height="56" rx="10" fill="#2a3140" stroke="' + INK + '" stroke-width="4"/>').join("");
    return '<svg viewBox="0 0 1000 600" class="xcs-svg" role="img" aria-label="The Conference Room, with the big red emergency button on the table">' +
      '<rect width="1000" height="600" fill="#0b0e13"/>' +
      '<polygon points="0,0 1000,0 780,120 220,120" fill="#1d2433" stroke="' + INK + '" stroke-width="4"/>' +
      [0, 1, 2].map(i => '<rect x="' + (380 + i * 90) + '" y="' + (40 + i * 18) + '" width="70" height="10" rx="4" fill="#fffbe8" opacity="' + (0.55 - i * 0.1) + '"/>').join("") +
      '<rect x="220" y="120" width="560" height="260" fill="#3b4a66" stroke="' + INK + '" stroke-width="4"/>' +
      '<polygon points="0,0 220,120 220,380 0,600" fill="#2f3c55" stroke="' + INK + '" stroke-width="4"/>' +
      '<polygon points="1000,0 780,120 780,380 1000,600" fill="#2a3650" stroke="' + INK + '" stroke-width="4"/>' +
      '<polygon points="0,600 220,380 780,380 1000,600" fill="#55729e" stroke="' + INK + '" stroke-width="4"/>' + carpet +
      '<rect x="270" y="160" width="230" height="130" rx="6" fill="#0d141c" stroke="' + INK + '" stroke-width="5"/><rect x="284" y="174" width="202" height="102" fill="#13202b"/><text x="385" y="232" text-anchor="middle" font-family="Pixelify Sans,monospace" font-size="22" fill="#5ff2ff" opacity=".8">EXIT REVIEW</text>' +
      leftDoor + endDoor + chairs +
      '<polygon points="300,430 700,430 790,560 210,560" fill="#8a5a36" stroke="' + INK + '" stroke-width="5"/><polygon points="300,430 700,430 712,446 288,446" fill="#a97448"/>' +
      '<polygon points="210,560 790,560 790,578 210,578" fill="#6b4226" stroke="' + INK + '" stroke-width="4"/>' +
      hazardPanel(500, 488, 84) +
      '<circle cx="500" cy="488" r="26" fill="#e0394d" stroke="' + INK + '" stroke-width="5"/><circle cx="494" cy="482" r="10" fill="#ff7a88"/>' +
      '<text x="500" y="548" text-anchor="middle" font-family="Barlow Condensed,sans-serif" font-weight="800" font-size="18" fill="#fff" letter-spacing="2" stroke="' + INK + '" stroke-width="3" paint-order="stroke">EMERGENCY</text>' +
      '</svg>';
  }

  /* The side of the emergency button panel, up close. The label is big, and its last letter is a
     real slot. Lose: the lowercase l is a tall slot and the keycard drops into it, swallowed like a
     disc into a disc drive. Win: a horizontal slot opens from the foot of the l, the label becomes
     Exit_ProtocoL, and the keycard slides into the new slot the same way. */
  function closeup(kind, phase) {
    const won = kind === "win";
    const capital = won && phase !== "zoom";
    const rim = capital ? "#4fe08a" : "#e0394d";
    /* The slot letter: a tall bar (the l). For the capital L, a foot slot opens to the right. */
    const SX = 806, SW = 36, TOP = 268, BASE = 420, FOOT_H = 36, FOOT_END = 968;
    const bar = '<rect x="' + SX + '" y="' + TOP + '" width="' + SW + '" height="' + (BASE - TOP) + '" rx="6" fill="#05070b" stroke="' + rim + '" stroke-width="6"/>';
    const foot = capital ? '<rect class="xcs-slot" x="' + SX + '" y="' + (BASE - FOOT_H) + '" width="' + (FOOT_END - SX) + '" height="' + FOOT_H + '" rx="6" fill="#05070b" stroke="' + rim + '" stroke-width="6"/>' : "";
    const cardFace = (x, y, w, h, stripeV) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="5" fill="#f2b84b" stroke="' + INK + '" stroke-width="4"/>' +
      (stripeV ? '<rect x="' + (x + 7) + '" y="' + (y + 10) + '" width="' + (w - 14) + '" height="46" fill="' + INK + '"/>' : '<rect x="' + (x + 10) + '" y="' + (y + 7) + '" width="46" height="' + (h - 14) + '" fill="' + INK + '"/>');
    let card = "";
    if (phase !== "zoom" && !won) {
      /* Only what is above the slot's mouth shows: the card disappears into the l as it goes in. */
      card = '<clipPath id="xcsMouthL"><rect x="0" y="0" width="1000" height="' + (TOP + 3) + '"/></clipPath>' +
        '<g clip-path="url(#xcsMouthL)"><g class="xcs-cardlose">' + cardFace(SX + 5, TOP - 44, SW - 10, 220, true) + '</g></g>';
    }
    if (phase !== "zoom" && won) {
      card = '<clipPath id="xcsMouthW"><rect x="' + (FOOT_END - 3) + '" y="0" width="200" height="600"/></clipPath>' +
        '<g clip-path="url(#xcsMouthW)"><g class="xcs-cardwin">' + cardFace(FOOT_END - 180, BASE - FOOT_H + 5, 222, FOOT_H - 10, false) + '</g></g>';
    }
    return '<svg viewBox="0 0 1000 600" class="xcs-svg' + (phase === "zoom" ? " xcs-zoom" : "") + '" role="img" aria-label="' + (capital ? "The label now reads Exit_ProtocoL: its capital L is a slot, and the keycard slides into it" : "The label reads Exit_Protocol: its lowercase l is a slot") + '">' +
      '<rect width="1000" height="600" fill="#1b2130"/>' +
      hazardPanel(500, 300, 940) +
      '<circle cx="840" cy="120" r="74" fill="#e0394d" stroke="' + INK + '" stroke-width="9"/><circle cx="824" cy="104" r="24" fill="#ff7a88"/>' +
      '<rect x="30" y="232" width="960" height="224" rx="18" fill="#cbd3dc" stroke="' + INK + '" stroke-width="8"/>' +
      '<text x="52" y="420" textLength="736" lengthAdjust="spacingAndGlyphs" font-family="Pixelify Sans,monospace" font-weight="700" font-size="150" fill="' + INK + '">Exit_Protoco</text>' +
      bar + foot + card + '</svg>';
  }

  function press() {
    return '<svg viewBox="0 0 1000 600" class="xcs-svg" role="img" aria-label="The big red emergency button is pressed">' +
      '<rect width="1000" height="600" fill="#1b2130"/>' + hazardPanel(500, 290, 470) +
      '<g class="xcs-press"><circle cx="500" cy="290" r="160" fill="#e0394d" stroke="' + INK + '" stroke-width="10"/><circle cx="460" cy="250" r="50" fill="#ff7a88"/></g>' +
      '<text x="500" y="580" text-anchor="middle" font-family="Pixelify Sans,monospace" font-weight="700" font-size="40" fill="#f2f5f8" class="xcs-click">CLICK.</text></svg>';
  }

  function contract(kind) {
    const c = CONTRACTS[kind];
    return `<div class="xcs-paper ${kind === "win" ? "win" : "lose"}" role="document" aria-label="${esc(c.title)}"><span class="xcs-stamp">${kind === "win" ? "HIRED" : "RENEWED"}</span><h3>${esc(c.title)}</h3><p class="xcs-sub">${esc(c.sub)}</p><p>${esc(c.body)}</p><p class="xcs-sign">${esc(c.sign)}</p></div>`;
  }

  /* Pixel handshake: two hands meet in the middle. */
  function handshake() {
    const s = 14, row = (y, x0, w, c) => `<rect x="${x0 * s}" y="${y * s}" width="${w * s + 0.4}" height="${s + 0.4}" fill="${c}"/>`;
    const L = "#f6cba8", R = "#ad7448", cuffL = "#1f8a3b", cuffR = "#2f5fe0";
    let px = "";
    for (let y = 4; y <= 8; y++) px += row(y, 0, 6, cuffL) + row(y, 30, 6, cuffR);
    for (let y = 3; y <= 9; y++) px += row(y, 6, 10, L) + row(y, 20, 10, R);
    const Ld = "#d9a98a", Rd = "#8a5a36";
    px += row(5, 16, 4, L) + row(6, 16, 4, R) + row(7, 15, 6, L) + row(10, 22, 3, R);
    /* the left hand's fingers wrap over the back of the right hand; the right thumb rests on top */
    px += row(3, 19, 5, L) + row(4, 19, 5, Ld) + row(5, 20, 5, L) + row(6, 20, 5, Ld) + row(7, 20, 4, L) + row(8, 20, 4, Ld);
    px += row(1, 12, 6, R) + row(2, 11, 8, R) + row(2, 17, 1, Rd) + row(1, 17, 1, Rd);
    return `<svg viewBox="0 0 ${36 * s} ${13 * s}" class="xcs-svg xcs-shake" shape-rendering="crispEdges" role="img" aria-label="A pixel handshake">${px}</svg>`;
  }

  /* The player's own avatar dances while pixel money rains down. Money positions are cosmetic only. */
  function party(avatarHTML, rm) {
    const bills = Array.from({ length: rm ? 14 : 28 }, (_, i) => {
      const x = Math.floor(Math.random() * 96);   // cosmetic-ok
      const delay = (Math.random() * 2.4).toFixed(2);   // cosmetic-ok
      const top = rm ? Math.floor(Math.random() * 80) : -12;   // cosmetic-ok
      return `<span class="xcs-bill" style="left:${x}%;top:${top}%;animation-delay:${delay}s">$</span>`;
    }).join("");
    return `<div class="xcs-party"><div class="xcs-rain" aria-hidden="true">${bills}</div><div class="xcs-dancer" role="img" aria-label="Your avatar dances">${avatarHTML}</div></div>`;
  }

  /* opts:
     - game, me: read once for Game.exitOutcome(me), unless outcome is given (dev preview)
     - outcome: "win" | "lose" (optional)
     - avatar: () => string (the player's avatar SVG from pixel-art.js)
     - elevator: () => string (the existing elevator arrival scene markup, for the lose ending)
     - onDone: () => void (called once, after Skip or the last scene) */
  function play(opts) {
    const kind = opts.outcome === "win" || opts.outcome === "lose" ? opts.outcome
      : (opts.game && opts.game.exitOutcome ? opts.game.exitOutcome(opts.me) : "lose") || "lose";
    const avatarHTML = opts.avatar ? opts.avatar() : "";
    const elevatorHTML = opts.elevator ? opts.elevator() : "";
    const rm = !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const slow = rm ? 1.6 : 1;

    const ov = document.createElement("div");
    ov.className = "xcs" + (rm ? " rm" : "");
    ov.setAttribute("role", "dialog");
    ov.setAttribute("aria-label", kind === "win" ? "Exit cutscene: you got out" : "Exit cutscene: contract renewed");
    ov.dataset.outcome = kind;
    ov.innerHTML = `<div class="xcs-stage" id="xcsStage"></div><p class="xcs-cap" id="xcsCap" aria-live="polite"></p><button type="button" class="btn soft sm xcs-skip" id="xcsSkip">Skip ▶</button>`;
    document.body.appendChild(ov);
    const stage = ov.querySelector("#xcsStage"), cap = ov.querySelector("#xcsCap"), skipBtn = ov.querySelector("#xcsSkip");

    const steps = kind === "win" ? [
      { html: room(), cap: "The Conference Room. The big red emergency button waits on the table.", ms: 2400 },
      { html: closeup("win", "zoom"), cap: "Exit_Protocol.", ms: 1800 },
      { html: closeup("win", "card"), cap: "A new slot opens. The label changes: Exit_ProtocoL. The keycard slides in.", ms: 3000 },
      { html: press(), cap: "Press.", ms: 1400 },
      { html: room("left"), cap: "A door opens on the left wall.", ms: 2400 },
      { html: contract("win"), cap: "", ms: 5200 },
      { html: handshake(), cap: "Welcome aboard.", ms: 2000 },
      { html: party(avatarHTML, rm), cap: "You cracked the simulation.", ms: 5000, last: true },
    ] : [
      { html: room(), cap: "The Conference Room. The big red emergency button waits on the table.", ms: 2400 },
      { html: closeup("lose", "zoom"), cap: "Exit_Protocol.", ms: 1800 },
      { html: closeup("lose", "card"), cap: "The keycard slides into the l, like a disc into a drive.", ms: 2600 },
      { html: press(), cap: "Press.", ms: 1400 },
      { html: room("drop"), cap: "The door at the far end drops away. Nothing behind it.", ms: 2600 },
      { html: contract("lose"), cap: "", ms: 5200 },
      { html: elevatorHTML, cap: "", ms: 3600, elevator: true, last: true },
    ];

    let timers = [], i = -1, finished = false;
    const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };
    const onKey = e => { if (e.key === "Escape" || e.key === "Esc") finish(); };
    const finish = () => {
      if (finished) return;
      finished = true;
      if (typeof window !== "undefined") window.removeEventListener("keydown", onKey);
      timers.forEach(clearTimeout);
      timers = [];
      if (ov.parentNode) ov.parentNode.removeChild(ov);
      if (opts.onDone) opts.onDone();
    };
    /* The elevator counts up to floor 60 (display only, inside this overlay). */
    const runFloors = () => {
      const flr = ov.querySelector("#flr");
      if (!flr) return;
      let f = 1;
      const stepF = () => {
        if (finished) return;
        f += Math.max(1, Math.round((60 - f) / 6));
        if (f > 60) f = 60;
        flr.textContent = "▲ " + String(f).padStart(2, "0");
        if (f < 60) later(stepF, rm ? 40 : 90);
      };
      later(stepF, 400);
    };
    const next = () => {
      if (finished) return;
      i += 1;
      if (i >= steps.length) { finish(); return; }
      const s = steps[i];
      stage.className = "xcs-stage" + (s.elevator ? " xcs-elev" : "");
      stage.innerHTML = s.html;
      cap.textContent = s.cap;
      if (s.elevator) runFloors();
      if (s.last) skipBtn.textContent = "Close ✕";
      later(next, Math.round(s.ms * slow));
    };
    skipBtn.onclick = finish;
    if (typeof window !== "undefined") window.addEventListener("keydown", onKey);
    next();
    skipBtn.focus();
    return { outcome: kind, skip: finish, element: ov };
  }

  root.ExitCutscenes = { play, CONTRACTS };
})(typeof globalThis !== "undefined" ? globalThis : this);
