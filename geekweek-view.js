/* Level 4 Geek Week trial screen.
   Screen code only, loaded by index.html before game.js.
   Reads only Game.geekWeekView(p) and acts only through Game.geekWeekCheck(p, ...).
   Rules live in rules/Level4Parts.js (GeekWeekTrial) and rules/level4Data.js. */
(function (root) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmt = x => Math.floor(Math.max(0, x) / 60) + ":" + String(Math.max(0, x) % 60).padStart(2, "0");

  /* opts:
     - game: Game instance
     - me: Player instance
     - state: mutable UI state object (gwPuzzle, gwFill, gwMsg, gwMark, gwPend)
     - onRender: () => void
     - header: () => string
     - costHint: () => string */
  function screen(opts) {
    const G = opts.game, ME = opts.me, state = opts.state;
    const view = G.geekWeekView(ME);
    const hdr = opts.header ? opts.header() : `<div><span class="chip r">The Trial · Level ${G.level}</span><h2 style="margin-top:8px">Geek Week</h2></div>`;
    if (!view) return { html: hdr, bind: null, tick: null, waitHint: "Wait for the Geek Week timer to finish" };

    if (view.done) {
      const rank = view.ranking || [];
      const mine = rank.find(x => x.isMine);
      const won = view.teamWon;
      const myScore = mine ? mine.shownScore : view.teamScore;
      const hint = opts.costHint ? `<span class="hint">${opts.costHint()}</span>` : "";
      const html = `${hdr}<div class="result"><b style="color:${won ? "var(--ok)" : "var(--bad)"}">Team ${won ? "WIN" : "LOSS"}. Score ${myScore} of ${view.maxScore}.</b><span class="hint">Your puzzles: ${view.solved} solved, ${view.mistakes} mistake${view.mistakes === 1 ? "" : "s"}. Top ${view.winnersCount} of ${rank.length} teams win.</span><table class="levels"><thead><tr><th>Place</th><th>Team</th><th>Score</th><th>Result</th></tr></thead><tbody>${rank.map(r => `<tr><td class="n">${r.place}</td><td>${esc(r.teamName)}${r.isMine ? " (you)" : ""}</td><td class="n">${r.shownScore} / ${view.maxScore}</td><td>${r.won ? "Win" : "Loss"}</td></tr>`).join("")}</tbody></table>${hint}</div>`;
      return { html, bind: null, tick: null, waitHint: "Wait for the Geek Week trial to finish" };
    }

    const puzzle = view.puzzle;
    const canAct = view.canAct;

    /* Local fills belong to one puzzle; a new puzzle (or a reload) starts them over. */
    if (puzzle && state.gwPuzzle !== puzzle.id) {
      state.gwPuzzle = puzzle.id;
      state.gwFill = Array(puzzle.blankCount).fill(null);
      state.gwMsg = "";
    }
    if (!puzzle) { state.gwPuzzle = null; state.gwFill = []; }

    /* Online, Check answers at once with a pending reply (no "correct" yet). Once the rules'
       state comes back, the counts show the result: one more solved is right, one more
       mistake is wrong. */
    const pend = state.gwPend;
    if (pend) {
      if (view.solved > pend.solved) { state.gwPend = null; state.gwMark = "right"; }
      else if (view.mistakes > pend.mistakes) { state.gwPend = null; state.gwMark = "wrong"; }
    }
    const fill = state.gwFill || [];
    const used = new Set(fill.filter(x => x !== null));
    const filledCount = fill.filter(x => x !== null).length;

    let body;
    if (!puzzle) {
      body = `<div class="panel"><p id="gwWait"><b>${view.solved === view.totalPuzzles ? "You solved every puzzle." : "You have been through every puzzle."}</b> Nothing left to check. Waiting for the timer to finish.</p></div>`;
    } else if (!canAct) {
      body = `<div class="panel"><p id="gwWait"><b>${view.isStuck ? "You are Stuck and cannot answer." : "You are marked idle and cannot answer this trial."}</b> Waiting for the timer to finish.</p></div>`;
    } else {
      const blanks = Array.from({ length: puzzle.blankCount }, (_, i) => {
        const t = fill[i];
        const label = t === null ? `Blank ${i + 1}, empty` : `Blank ${i + 1}, filled with ${puzzle.bank[t]}`;
        return `<button type="button" class="gw-blank${t === null ? "" : " on"}" data-gw-blank="${i}" aria-label="${esc(label)}" ${t === null ? "disabled" : ""}>${t === null ? "___" : esc(puzzle.bank[t])}</button>`;
      });
      let bi = 0;
      const queryHTML = puzzle.parts.map(part => part === null ? blanks[bi++] : `<span>${esc(part)}</span>`).join("");
      const bankHTML = puzzle.bank.map((tile, i) =>
        `<button type="button" class="gw-tile" data-gw-tile="${i}" ${used.has(i) ? "disabled" : ""}>${esc(tile)}</button>`).join("");
      const mark = state.gwMark === "right"
        ? `<span class="gw-mark ok" id="gwMark">Correct. Next puzzle.</span>`
        : state.gwMark === "wrong"
          ? `<span class="gw-mark bad" id="gwMark">Not quite. That is one mistake.</span>`
          : "";
      body = `
<div class="panel"><div class="row" style="justify-content:space-between"><span class="label">Puzzle ${view.puzzleNumber} of ${view.totalPuzzles}</span><span class="counter" id="gwTmr">${fmt(view.secondsLeft || 0)}</span></div>
<div class="row" style="justify-content:space-between"><span class="hint">Solved ${view.solved} · Mistakes ${view.mistakes} · Skipped ${view.skips}</span><span class="hint" id="gwTeam">Team score ${view.teamScore} of ${view.maxScore}</span></div></div>
<div class="panel gw-panel"><span class="label" id="gwQueryHead" tabindex="-1">Fill in the missing keywords</span>
<p class="gw-task" id="gwTask">${esc(puzzle.task)}</p>
<pre class="gw-query" id="gwQuery">${queryHTML}</pre>
<div class="gw-bank" id="gwBank">${bankHTML}</div>
${state.gwMsg ? `<div class="err" id="gwMsg">${esc(state.gwMsg)}</div>` : ""}
<div class="row"><button type="button" class="btn green" id="gwCheck" ${filledCount === puzzle.blankCount ? "" : "disabled"}>Check</button><button type="button" class="btn soft" id="gwSkip">Skip</button>${mark}<span class="hint">Tap a tile to fill the next blank. Tap a filled blank to send it back. Backspace clears the last blank. Skip moves on: no point, no mistake.</span></div>
</div>`;
    }

    const html = `${hdr}
<p class="hint">Medline needs its incident reports pulled before review. Complete each SQL query with the right keywords in the right clause order. Right answer: next puzzle. Wrong answer: one mistake. The trial ends when the timer runs out, never before.</p>
${body}`;

    let mountedRoot = null;
    let markTimer = null;
    let lastTeam = view.teamScore;
    let keyTarget = null;
    let keyHandler = null;

    const clearMarkLater = () => {
      if (markTimer) clearTimeout(markTimer);
      markTimer = setTimeout(() => {
        markTimer = null;
        if (state.gwMark) { state.gwMark = null; opts.onRender(); }
      }, 1400);
    };

    const bind = rootEl => {
      mountedRoot = rootEl;
      if (!puzzle || !canAct) return;

      rootEl.querySelectorAll("[data-gw-tile]").forEach(btn => {
        btn.onclick = () => {
          const slot = fill.indexOf(null);
          if (slot === -1 || used.has(+btn.dataset.gwTile)) return;
          fill[slot] = +btn.dataset.gwTile;
          state.gwMsg = "";
          state.gwFocus = { kind: "tile", index: +btn.dataset.gwTile };
          opts.onRender();
        };
      });
      rootEl.querySelectorAll("[data-gw-blank]").forEach(btn => {
        btn.onclick = () => {
          const i = +btn.dataset.gwBlank;
          if (fill[i] === null) return;
          fill[i] = null;
          state.gwMsg = "";
          state.gwFocus = { kind: "blank", index: i };
          opts.onRender();
        };
      });
      const onKey = e => {
        if (e.key !== "Backspace") return;
        const tag = e.target && e.target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        e.preventDefault();
        for (let i = fill.length - 1; i >= 0; i--) {
          if (fill[i] !== null) {
            fill[i] = null;
            state.gwMsg = "";
            state.gwFocus = { kind: "blank", index: i };
            opts.onRender();
            return;
          }
        }
      };
      if (keyTarget) keyTarget.removeEventListener("keydown", keyHandler);
      keyTarget = rootEl;
      keyHandler = onKey;
      rootEl.addEventListener("keydown", onKey);

      const skipBtn = rootEl.querySelector("#gwSkip");
      if (skipBtn) skipBtn.onclick = () => {
        const r = G.geekWeekSkip(ME);
        if (!r.ok) { state.gwMsg = r.reason; opts.onRender(); return; }
        state.gwMsg = "";
        state.gwMark = null;
        state.gwPend = null;
        state.gwFocus = { kind: "head" };
        opts.onRender();
      };

      const checkBtn = rootEl.querySelector("#gwCheck");
      if (checkBtn) checkBtn.onclick = () => {
        const cur = G.geekWeekView(ME);
        if (!cur || !cur.puzzle) return;
        if (fill.some(x => x === null)) { state.gwMsg = "Fill every blank first."; opts.onRender(); return; }
        const r = G.geekWeekCheck(ME, cur.puzzle.id, fill.slice());
        if (!r.ok) {
          state.gwMsg = r.reason;
          opts.onRender();
          return;
        }
        state.gwMsg = "";
        if (r.pending) {
          state.gwPend = { solved: cur.solved, mistakes: cur.mistakes };
          state.gwMark = null;
          opts.onRender();
          return;
        }
        state.gwPend = null;
        state.gwMark = r.correct ? "right" : "wrong";
        if (!r.correct) clearMarkLater();
        opts.onRender();
      };

      if (state.gwMark) clearMarkLater();

      /* Focus after a render lands on a tile or blank, never on Check. */
      const f = state.gwFocus;
      state.gwFocus = null;
      const pick = sel => {
        const el = rootEl.querySelector(sel);
        if (el && !el.disabled) { el.focus(); return true; }
        return false;
      };
      if (f && f.kind === "head") {
        pick("#gwQueryHead");
      } else if (f && f.kind === "tile") {
        if (!pick("[data-gw-tile]:not(:disabled)")) pick("#gwQueryHead");
      } else if (f && f.kind === "blank") {
        if (!pick("[data-gw-tile]:not(:disabled)")) pick("#gwQueryHead");
      }
    };

    const tick = (txt, low) => {
      if (!mountedRoot) return;
      const st = mountedRoot.querySelector("#gwTmr");
      if (st) { st.textContent = txt; st.classList.toggle("low", !!low); }
      const cur = G.geekWeekView(ME);
      if (!cur) return;
      if (cur.teamScore !== lastTeam) {
        lastTeam = cur.teamScore;
        const el = mountedRoot.querySelector("#gwTeam");
        if (el) el.textContent = `Team score ${cur.teamScore} of ${cur.maxScore}`;
      }
    };

    const cleanup = () => {
      if (markTimer) { clearTimeout(markTimer); markTimer = null; }
      if (keyTarget && keyHandler) { keyTarget.removeEventListener("keydown", keyHandler); keyTarget = null; keyHandler = null; }
    };

    return { html, bind, tick, cleanup, waitHint: puzzle ? "Finish the current puzzle or wait for the timer" : "Waiting for the Geek Week timer to finish" };
  }

  root.GeekWeekView = { screen };
})(typeof globalThis !== "undefined" ? globalThis : this);
