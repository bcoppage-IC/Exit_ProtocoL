/* Level 1 Fallout Shelter trial screen.
   Screen code only, loaded by index.html before game.js.
   Reads only Game.shelterView(p) and acts only through Game.shelterPlace(p, bag, turn, row, col)
   and Game.shelterPickUp(p, bag). The rules check every move and give the reason for a refusal.
   Rules live in rules/Level1Parts.js (FalloutShelterTrial) and rules/level1Data.js (SHELTER).
   UI-only state in opts.state: the selected bag (tray index), its current turn, the hover cell,
   the last refusal message, and where focus goes after a redraw. */
(function (root) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmt = x => Math.floor(Math.max(0, x) / 60) + ":" + String(Math.max(0, x) % 60).padStart(2, "0");
  const key = (r, c) => r + "," + c;
  /* One color per tray slot (the same for every bag kind, so color never hints at anything). */
  const COLORS = ["#3a74ff", "#4fe08a", "#f2b84b", "#ff4fa3", "#5ff2ff", "#e0394d", "#b18cff"];
  const colorAt = i => COLORS[i % COLORS.length];
  /* A shape's cells after `turn` quarter turns, from the rules (the same math the rules check with). */
  const turned = (cells, turn) => {
    const F = root.EP && root.EP.FalloutShelterTrial;
    return F ? F.turnCells(cells, turn) : cells.map(([r, c]) => [r, c]);
  };
  /* A bag's handle: the leftmost filled cell in its top row, in its current turn.
     Tapping a floor cell puts the handle on that cell, so the tapped cell is always part of the bag. */
  const handleOf = cells => {
    const top = Math.min(...cells.map(x => x[0]));
    return [top, Math.min(...cells.filter(x => x[0] === top).map(x => x[1]))];
  };

  /* Pixel crate for blocked floor cells (same crisp pixel style as pixel-art.js). */
  const CRATE_MAP = ["kkkkkkkk", "kbbbbbbk", "kdbbbbdk", "kbdbbdbk", "kbbddbbk", "kbdbbdbk", "kdbbbbdk", "kkkkkkkk"];
  const CRATE_PAL = { k: "#0b0e13", b: "#a8743f", d: "#6e4a24" };
  const crateSVG = () => {
    let r = "";
    CRATE_MAP.forEach((row, y) => [...row].forEach((ch, x) => { r += `<rect x="${x}" y="${y}" width="1.05" height="1.05" fill="${CRATE_PAL[ch]}"/>`; }));
    return `<svg class="sh-crate" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true">${r}</svg>`;
  };
  /* Small drawing of a bag's shape. With `handle` set, a small dot marks the handle cell. */
  const shapeSVG = (cells, color, handle) => {
    const h = Math.max(...cells.map(x => x[0])) + 1, w = Math.max(...cells.map(x => x[1])) + 1;
    const rects = cells.map(([r, c]) => `<rect x="${c * 10 + 1}" y="${r * 10 + 1}" width="8" height="8" fill="${color}" stroke="#0b0e13" stroke-width="1.5"/>`).join("");
    const dot = handle ? `<circle class="sh-handle" cx="${handle[1] * 10 + 5}" cy="${handle[0] * 10 + 5}" r="2.2" shape-rendering="geometricPrecision"/>` : "";
    return `<svg class="sh-shape" viewBox="0 0 ${w * 10} ${h * 10}" width="${w * 12}" height="${h * 12}" shape-rendering="crispEdges" aria-hidden="true">${rects}${dot}</svg>`;
  };

  /* opts:
     - game: Game instance
     - me: Player instance
     - state: mutable UI state object (shSel, shTurn, shHover, shMsg, shFocus)
     - onRender: () => void
     - header: () => string
     - costHint: () => string */
  function screen(opts) {
    const G = opts.game, ME = opts.me, state = opts.state;
    const view = G.shelterView(ME);
    const hdr = opts.header ? opts.header() : `<div><span class="chip r">The Trial · Level ${G.level}</span><h2 style="margin-top:8px">Fallout Shelter</h2></div>`;
    if (!view || !view.tray) return { html: hdr, bind: null, tick: null, cleanup: null, waitHint: "Wait for the Fallout Shelter timer to finish" };

    const tray = view.tray;
    const indexOf = id => tray.findIndex(b => b.id === id);
    const blocked = new Set(view.blocked.map(([r, c]) => key(r, c)));
    const cellOwner = new Map();   // "r,c" -> placed bag record
    view.placed.forEach(p => p.cells.forEach(([r, c]) => cellOwner.set(key(r, c), p)));

    /* A read-only grid (result screen): divs, not buttons. */
    const staticGrid = (id, layout, label) => {
      const own = new Map();
      layout.forEach(x => x.cells.forEach(([r, c]) => own.set(key(r, c), x.bag)));
      let cells = "";
      for (let r = 0; r < view.rows; r++) for (let c = 0; c < view.cols; c++) {
        const k = key(r, c);
        if (blocked.has(k)) cells += `<div class="sh-cell sh-blocked">${crateSVG()}</div>`;
        else if (own.has(k)) { const i = indexOf(own.get(k)); cells += `<div class="sh-cell sh-bag" style="background:${colorAt(i)}"><span>${i + 1}</span></div>`; }
        else cells += `<div class="sh-cell"></div>`;
      }
      return `<div class="sh-grid sh-static" id="${id}" role="img" aria-label="${esc(label)}" style="grid-template-columns:repeat(${view.cols},1fr)">${cells}</div>`;
    };

    /* ----- result (after the timer closes) ----- */
    if (view.done) {
      const rank = view.ranking || [];
      const mine = rank.find(x => x.isMine);
      const won = view.teamWon;
      const hint = opts.costHint ? `<span class="hint">${opts.costHint()}</span>` : "";
      const di = indexOf(view.decoy);
      const decoy = di >= 0
        ? `<div class="panel sh-decoy" id="shDecoy"><span class="label">This bag never fit</span><div class="row">${shapeSVG(tray[di].cells, colorAt(di))}<span><b>Bag ${di + 1}</b> · ${tray[di].size} cells. No layout fits it together with the others.</span></div></div>`
        : "";
      const html = `${hdr}<div class="result"><b style="color:${won ? "var(--ok)" : "var(--bad)"}">Team ${won ? "WIN" : "LOSS"}. Score ${mine ? mine.shownScore : "?"} of ${view.maxScore}.</b><span class="hint" id="shScore">Your score: ${view.score} of ${view.maxScore}. Floor: ${view.coveredCount} of ${view.freeCount} cells. Top ${view.winnersCount} of ${rank.length} teams win.</span><table class="levels"><thead><tr><th>Place</th><th>Team</th><th>Score</th><th>Result</th></tr></thead><tbody>${rank.map(r => `<tr><td class="n">${r.place}</td><td>${esc(r.teamName)}${r.isMine ? " (you)" : ""}</td><td class="n">${r.shownScore} / ${view.maxScore}</td><td>${r.won ? "Win" : "Loss"}</td></tr>`).join("")}</tbody></table>${hint}</div>
<div class="sh-results">
<div class="panel"><span class="label">Your shelter</span>${staticGrid("shFinal", view.placed, "Your final floor")}</div>
<div class="panel"><span class="label">One layout that fits</span>${staticGrid("shSolution", view.solution || [], "One layout that fits your shelter")}</div>
</div>
${decoy}`;
      return { html, bind: null, tick: null, cleanup: null, waitHint: "Wait for the Fallout Shelter trial to finish" };
    }

    /* ----- live trial ----- */
    const canAct = !!view.canAct;
    if (state.shSel != null && !(state.shSel >= 0 && state.shSel < tray.length)) state.shSel = null;
    if (!Number.isInteger(state.shTurn)) state.shTurn = 0;
    const sel = canAct ? state.shSel : null;
    const selCells = sel != null ? turned(tray[sel].cells, state.shTurn) : null;
    const selHandle = selCells ? handleOf(selCells) : null;

    let grid = "";
    for (let r = 0; r < view.rows; r++) for (let c = 0; c < view.cols; c++) {
      const k = key(r, c), where = `Row ${r + 1}, column ${c + 1}`;
      if (blocked.has(k)) {
        grid += `<button type="button" class="sh-cell sh-blocked" data-sh-cell="${k}" disabled aria-label="${where}: blocked">${crateSVG()}</button>`;
      } else if (cellOwner.has(k)) {
        const p = cellOwner.get(k), i = indexOf(p.bag);
        grid += `<button type="button" class="sh-cell sh-bag${sel === i ? " sel" : ""}" data-sh-cell="${k}" ${canAct ? "" : "disabled"} style="background:${colorAt(i)}" aria-label="${where}: bag ${i + 1}. Tap to pick it up."><span>${i + 1}</span></button>`;
      } else {
        grid += `<button type="button" class="sh-cell" data-sh-cell="${k}" ${canAct ? "" : "disabled"} aria-label="${where}: empty"></button>`;
      }
    }

    const trayHTML = tray.map((b, i) => {
      const placed = view.placed.some(p => p.bag === b.id);
      const cells = sel === i ? selCells : b.cells;
      return `<button type="button" class="sh-trayitem${sel === i ? " sel" : ""}${placed ? " placed" : ""}" data-sh-bag="${i}" ${canAct ? "" : "disabled"} aria-pressed="${sel === i}" aria-label="Bag ${i + 1}, ${b.size} cells${placed ? ", placed" : ""}">${shapeSVG(cells, colorAt(i), sel === i ? selHandle : null)}<span class="sh-trayname">Bag ${i + 1}</span><span class="hint">${b.size} cells</span>${placed ? `<span class="sh-tag">Placed</span>` : ""}</button>`;
    }).join("");

    const status = `<div class="panel"><div class="row" style="justify-content:space-between"><span class="label">Free floor: ${view.freeCount} cells</span><span class="label">Time left <span class="counter" id="shTmr">${fmt(view.secondsLeft || 0)}</span></span></div>
<span class="hint" id="shFloor">Floor: ${view.coveredCount} of ${view.freeCount} cells</span></div>`;

    const lock = canAct ? "" : `<div class="panel"><p id="shLocked"><b>You can't act right now.</b></p></div>`;
    const selLine = sel != null ? `Bag ${sel + 1} selected. Tap the floor cell where its dot goes. Press Rotate or R to turn it.` : "Tap a bag in the tray to pick it.";

    const html = `${hdr}
<p class="hint">Pack the shelter floor with bags. Pick a bag, turn it if you like, then tap the floor where its dot goes. Tap a bag on the floor to pick it back up. Fill as much of the floor as you can before the timer runs out.</p>
${status}
${lock}
<div class="sh-play">
<div class="panel sh-floorpanel"><span class="label">Shelter floor</span>
${state.shMsg ? `<div class="err" id="shMsg">${esc(state.shMsg)}</div>` : ""}
<div class="sh-grid${canAct ? "" : " locked"}" id="shGrid" style="grid-template-columns:repeat(${view.cols},1fr)">${grid}</div>
<span class="hint" id="shSelLine">${canAct ? selLine : ""}</span>
</div>
<div class="panel sh-traypanel"><div class="row" style="justify-content:space-between"><span class="label">Bags</span><button type="button" class="btn soft" id="shRotate" ${canAct && sel != null ? "" : "disabled"}>Rotate (R)</button></div>
<div class="sh-tray" id="shTray">${trayHTML}</div>
</div>
</div>`;

    let mountedRoot = null;
    let onKey = null;

    const bind = rootEl => {
      mountedRoot = rootEl;
      if (!canAct) return;
      const cellBtns = [...rootEl.querySelectorAll("[data-sh-cell]")];
      const btnAt = k => cellBtns.find(b => b.dataset.shCell === k);

      /* Hover preview: see-through bag, red where it would not fit (drawing only; the rules decide). */
      /* The bag's top-left row and col when its handle sits on floor cell (r, c). */
      const originFor = (r, c) => [r - selHandle[0], c - selHandle[1]];
      const clearPreview = () => cellBtns.forEach(b => b.classList.remove("sh-prev", "sh-prev-bad", "sh-prev-handle"));
      const showPreview = (hr, hc) => {
        clearPreview();
        if (sel == null) return;
        const [r0, c0] = originFor(hr, hc);
        const cells = selCells.map(([r, c]) => [r + r0, c + c0]);
        const off = cells.some(([r, c]) => r < 0 || r >= view.rows || c < 0 || c >= view.cols);
        cells.forEach(([r, c]) => {
          const b = btnAt(key(r, c));
          if (!b) return;
          const owner = cellOwner.get(key(r, c));
          const bad = off || blocked.has(key(r, c)) || (owner && owner.bag !== tray[sel].id);
          b.classList.add("sh-prev");
          if (bad) b.classList.add("sh-prev-bad");
          b.style.setProperty("--sh-prev", colorAt(sel));
        });
        const hb = btnAt(key(hr, hc));
        if (hb) hb.classList.add("sh-prev-handle");
      };
      cellBtns.forEach(b => {
        b.addEventListener("mouseenter", () => {
          const [r, c] = b.dataset.shCell.split(",").map(Number);
          state.shHover = [r, c];
          showPreview(r, c);
        });
      });
      const gridEl = rootEl.querySelector("#shGrid");
      if (gridEl) gridEl.addEventListener("mouseleave", () => { state.shHover = null; clearPreview(); });
      if (state.shHover && sel != null) showPreview(state.shHover[0], state.shHover[1]);

      /* Tap a floor cell: pick up the bag there, or place the selected bag with its handle on this cell. */
      cellBtns.forEach(b => {
        if (b.disabled) return;
        b.onclick = () => {
          const k = b.dataset.shCell;
          const [r, c] = k.split(",").map(Number);
          const owner = cellOwner.get(k);
          state.shFocus = "cell:" + k;
          if (owner) {
            const res = G.shelterPickUp(ME, owner.bag);
            if (!res.ok) { state.shMsg = res.reason; opts.onRender(); return; }
            state.shMsg = "";
            state.shSel = indexOf(owner.bag);
            state.shTurn = owner.turn;
            opts.onRender();
            return;
          }
          if (sel == null) { state.shMsg = "Pick a bag from the tray first."; opts.onRender(); return; }
          const [r0, c0] = originFor(r, c);
          const res = G.shelterPlace(ME, tray[sel].id, state.shTurn, r0, c0);
          if (!res.ok) { state.shMsg = res.reason; opts.onRender(); return; }
          state.shMsg = "";
          state.shSel = null;
          state.shTurn = 0;
          opts.onRender();
        };
      });

      /* Tap a tray bag to select it (tap again to put it down). A placed bag keeps its turn. */
      rootEl.querySelectorAll("[data-sh-bag]").forEach(b => {
        b.onclick = () => {
          const i = +b.dataset.shBag;
          state.shFocus = "bag:" + i;
          state.shMsg = "";
          if (state.shSel === i) { state.shSel = null; opts.onRender(); return; }
          const p = view.placed.find(x => x.bag === tray[i].id);
          state.shSel = i;
          state.shTurn = p ? p.turn : 0;
          opts.onRender();
        };
      });

      const rotate = () => {
        if (sel == null) return;
        state.shTurn = (state.shTurn + 1) % 4;
        opts.onRender();
      };
      const rotBtn = rootEl.querySelector("#shRotate");
      if (rotBtn) rotBtn.onclick = () => { state.shFocus = "rotate"; rotate(); };
      onKey = e => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key !== "r" && e.key !== "R") return;
        const t = e.target;
        if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
        if (sel == null) return;
        e.preventDefault();
        rotate();
      };
      document.addEventListener("keydown", onKey);

      /* Focus after a redraw: back on the cell, bag or button you used. */
      const f = state.shFocus;
      state.shFocus = null;
      const el = !f ? null
        : f === "rotate" ? rootEl.querySelector("#shRotate")
        : f.startsWith("cell:") ? btnAt(f.slice(5))
        : f.startsWith("bag:") ? rootEl.querySelector(`[data-sh-bag="${f.slice(4)}"]`) : null;
      if (el && !el.disabled) el.focus();
    };

    /* Page clock: timer text only. */
    const tick = (txt, low) => {
      if (!mountedRoot) return;
      const st = mountedRoot.querySelector("#shTmr");
      if (st) { st.textContent = txt; st.classList.toggle("low", !!low); }
    };

    const cleanup = () => {
      if (onKey) document.removeEventListener("keydown", onKey);
      onKey = null;
      mountedRoot = null;
    };

    return { html, bind, tick, cleanup, waitHint: "Pack your shelter or wait for the timer" };
  }

  root.ShelterView = { screen };
})(typeof globalThis !== "undefined" ? globalThis : this);
