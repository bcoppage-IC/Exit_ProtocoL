/* Level 6 Bug Bash trial screen.
   Screen code only, loaded by index.html before game.js.
   Reads only Game.bugBashView(p) and acts only through Game.bugBashClick(p, tokenIndex),
   Game.bugBashPickFix(p, choiceIndex) and Game.bugBashSkip(p). It never knows which token is the
   bug or which fix is right: the rules answer every click. Rules live in rules/Level6Parts.js
   (BugBashTrial) and rules/bugBashData.js. UI-only state (last message, focus) lives in opts.state. */
(function (root) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmt = x => Math.floor(Math.max(0, x) / 60) + ":" + String(Math.max(0, x) % 60).padStart(2, "0");
  const LANG = { html: "HTML", css: "CSS", python: "Python", javascript: "JavaScript" };
  const isBlank = t => /^\s+$/.test(t);

  /* opts:
     - game: Game instance
     - me: Player instance
     - state: mutable UI state object (bugMsg, bugMark, bugPicked, bugFocus, bugPend)
     - onRender: () => void
     - header: () => string
     - costHint: () => string */
  function screen(opts) {
    const G = opts.game, ME = opts.me, state = opts.state;
    const view = G.bugBashView(ME);
    const hdr = opts.header ? opts.header() : `<div><span class="chip r">The Trial · Level ${G.level}</span><h2 style="margin-top:8px">Bug Bash</h2></div>`;
    if (!view) return { html: hdr, bind: null, tick: null, cleanup: null, waitHint: "Wait for the Bug Bash timer to finish" };

    const notesHTML = list => !list.length ? "" :
      `<div class="panel bug-notes" id="bugNotes"><span class="label">Why it broke · your fixed puzzles</span>${list.map(n =>
        `<div class="bug-note"><span class="bug-lang">Puzzle ${n.puzzleNumber} · ${esc(LANG[n.language] || n.language)}</span><span>${esc(n.why)}</span></div>`).join("")}</div>`;

    /* ----- result (after the timer closes) ----- */
    if (view.done) {
      const rank = view.ranking || [];
      const mine = rank.find(x => x.isMine);
      const won = view.teamWon;
      const hint = opts.costHint ? `<span class="hint">${opts.costHint()}</span>` : "";
      const html = `${hdr}<div class="result"><b style="color:${won ? "var(--ok)" : "var(--bad)"}">Team ${won ? "WIN" : "LOSS"}. Score ${mine ? mine.shownScore : "?"} of ${view.maxScore}.</b><span class="hint">You fixed ${view.fixedCount} of ${view.totalPuzzles} puzzles. Your team fixed ${view.teamFixed} of ${view.teamTotal}. Top ${view.winnersCount} of ${rank.length} teams win.</span><table class="levels"><thead><tr><th>Place</th><th>Team</th><th>Score</th><th>Result</th></tr></thead><tbody>${rank.map(r => `<tr><td class="n">${r.place}</td><td>${esc(r.teamName)}${r.isMine ? " (you)" : ""}</td><td class="n">${r.shownScore} / ${view.maxScore}</td><td>${r.won ? "Win" : "Loss"}</td></tr>`).join("")}</tbody></table>${hint}</div>${notesHTML(view.notes)}`;
      return { html, bind: null, tick: null, cleanup: null, waitHint: "Wait for the Bug Bash trial to finish" };
    }

    /* ----- live trial ----- */
    const pz = view.puzzle;
    const canAct = view.canAct;
    /* Online, a click or fix answers at once with a pending reply (no "found" or "fixed" yet).
       Once the rules' state comes back, the view shows the result: step 2 on the same puzzle
       means found, one more fixed means fixed, one more wrong try means a miss. */
    const pend = state.bugPend;
    if (pend) {
      const samePz = pz && view.puzzleNumber === pend.puzzleNumber;
      if (pend.kind === "click") {
        if (samePz && pz.step === "fix") { state.bugPend = null; state.bugMark = "found"; state.bugPicked = pend.tok; state.bugFocus = "fix"; }
        else if (samePz && pz.wrong > pend.wrong) { state.bugPend = null; state.bugMark = "wrong-click"; state.bugFocus = "tok"; }
      } else if (view.fixedCount > pend.fixedCount) { state.bugPend = null; state.bugMark = "fixed"; state.bugFocus = "head"; }
      else if (samePz && pz.wrong > pend.wrong) { state.bugPend = null; state.bugMark = "wrong-fix"; state.bugFocus = "fix"; }
    }
    /* A new puzzle (or a skip) clears the highlight of the piece you found on the last one. */
    const key = pz ? view.puzzleNumber + ":" + pz.step : "none";
    if (state.bugKey !== key) {
      if (!pz || pz.step !== "fix" || (state.bugKey || "").split(":")[0] !== String(view.puzzleNumber)) state.bugPicked = null;
      state.bugKey = key;
    }

    const status = `<div class="panel"><div class="row" style="justify-content:space-between"><span class="label">${pz ? `Puzzle ${view.puzzleNumber} of ${view.totalPuzzles}` : "All puzzles"}</span><span class="label">Time left <span class="counter" id="bugTmr">${fmt(view.secondsLeft || 0)}</span></span></div>
<div class="row" style="justify-content:space-between"><span class="hint" id="bugMine">Fixed ${view.fixedCount} of ${view.totalPuzzles} · Your score: ${view.score} of ${view.maxScore} (average of your ${view.totalPuzzles} puzzles)</span><span class="hint" id="bugTeam">Team fixed ${view.teamFixed} of ${view.teamTotal}</span></div></div>`;

    let body;
    if (view.finished) {
      body = `<div class="panel"><p id="bugWait"><b>You fixed all ${view.totalPuzzles} puzzles.</b> Nice work. Waiting for the timer to finish.</p></div>`;
    } else if (!canAct) {
      body = `<div class="panel"><p id="bugWait"><b>${view.isStuck ? "You are Stuck and cannot fix code." : "You are marked idle and cannot fix code right now."}</b> Waiting for the timer to finish.</p></div>`;
    } else if (pz) {
      const finding = pz.step === "find";
      /* Code: every non-blank piece is a button in step 1; blanks and new lines are plain text. */
      const code = pz.tokens.map((t, i) => {
        if (t === "\n") return "\n";
        if (isBlank(t)) return esc(t);
        const picked = state.bugPicked === i;
        return `<button type="button" class="bug-tok${picked ? " picked" : ""}" data-bug-tok="${i}" ${finding ? "" : "disabled"} aria-label="${esc("Code piece " + t)}">${esc(t)}</button>`;
      }).join("");
      const mark = state.bugMark === "wrong-click" ? `<span class="bug-mark bad" id="bugMark">Not that piece. One wrong try.</span>`
        : state.bugMark === "found" ? `<span class="bug-mark ok" id="bugMark">Found it. Now pick the fix.</span>`
        : state.bugMark === "wrong-fix" ? `<span class="bug-mark bad" id="bugMark">That fix does not work. One wrong try. Pick again.</span>`
        : state.bugMark === "fixed" ? `<span class="bug-mark ok" id="bugMark">Fixed. Next puzzle.</span>`
        : state.bugMark === "skipped" ? `<span class="bug-mark" id="bugMark">Skipped. It comes back after the others.</span>`
        : "";
      const fixes = !finding && pz.choices
        ? `<div class="bug-fixes" id="bugFixes">${pz.choices.map((c, i) => `<button type="button" class="bug-fix" data-bug-fix="${i}" aria-label="${esc("Fix option " + (i + 1) + ": " + c)}"><code>${esc(c)}</code></button>`).join("")}</div>`
        : "";
      body = `
<div class="panel bug-panel"><div class="row" style="justify-content:space-between"><span class="label" id="bugHead" tabindex="-1">${esc(LANG[pz.language] || pz.language)} · ${esc(pz.difficulty)}</span><span class="hint">Wrong tries on this puzzle: ${pz.wrong}</span></div>
<span class="label">${finding ? "Step 1 · click the piece of code that broke" : "Step 2 · pick the fix for the piece you found"}</span>
<pre class="bug-code" id="bugCode">${code}</pre>
<span class="label">Error message</span>
<pre class="bug-error" id="bugError">${esc(pz.error)}</pre>
${fixes}
${state.bugMsg ? `<div class="err" id="bugMsg">${esc(state.bugMsg)}</div>` : ""}
<div class="row"><button type="button" class="btn soft" id="bugSkip" ${view.canSkip ? "" : "hidden disabled"}>Skip for now</button>${mark}<span class="hint">${view.canSkip ? "Skip moves this puzzle to the back of your line. It comes back after the others, with your progress kept." : "This is your last puzzle, so it cannot be skipped."}</span></div>
</div>`;
    } else {
      body = `<div class="panel"><p id="bugWait">Waiting for the trial to start.</p></div>`;
    }

    const html = `${hdr}
<p class="hint">Final testing found bugs in the build. Each puzzle shows a line or two of code and the error it causes. Click the piece that broke, then pick the fix. A fixed puzzle scores 100, minus 15 for every wrong try (never below 25). An unfixed puzzle scores 0. The trial ends when the timer runs out.</p>
${status}
${body}
${notesHTML(view.notes)}`;

    let mountedRoot = null;
    let lastTeam = view.teamFixed;

    const bind = rootEl => {
      mountedRoot = rootEl;
      if (!pz || !canAct || view.finished) return;

      rootEl.querySelectorAll("[data-bug-tok]").forEach(btn => {
        btn.onclick = () => {
          const i = +btn.dataset.bugTok;
          const r = G.bugBashClick(ME, i);
          if (!r.ok) { state.bugMsg = r.reason; opts.onRender(); return; }
          state.bugMsg = "";
          if (r.pending) {
            state.bugPend = { kind: "click", tok: i, puzzleNumber: view.puzzleNumber, wrong: pz.wrong, fixedCount: view.fixedCount };
            state.bugMark = null;
            opts.onRender();
            return;
          }
          state.bugPend = null;
          state.bugMark = r.found ? "found" : "wrong-click";
          if (r.found) state.bugPicked = i;
          state.bugFocus = r.found ? "fix" : "tok";
          opts.onRender();
        };
      });
      rootEl.querySelectorAll("[data-bug-fix]").forEach(btn => {
        btn.onclick = () => {
          const r = G.bugBashPickFix(ME, +btn.dataset.bugFix);
          if (!r.ok) { state.bugMsg = r.reason; opts.onRender(); return; }
          state.bugMsg = "";
          if (r.pending) {
            state.bugPend = { kind: "fix", puzzleNumber: view.puzzleNumber, wrong: pz.wrong, fixedCount: view.fixedCount };
            state.bugMark = null;
            opts.onRender();
            return;
          }
          state.bugPend = null;
          state.bugMark = r.fixed ? "fixed" : "wrong-fix";
          state.bugFocus = r.fixed ? "head" : "fix";
          opts.onRender();
        };
      });
      const skipBtn = rootEl.querySelector("#bugSkip");
      if (skipBtn) skipBtn.onclick = () => {
        const r = G.bugBashSkip(ME);
        if (!r.ok) { state.bugMsg = r.reason; opts.onRender(); return; }
        state.bugMsg = "";
        state.bugMark = "skipped";
        state.bugPend = null;
        state.bugPicked = null;
        state.bugFocus = "head";
        opts.onRender();
      };

      /* Focus after a render: on the code in step 1, on the first fix in step 2, or on the heading. */
      const f = state.bugFocus;
      state.bugFocus = null;
      const pick = sel => { const el = rootEl.querySelector(sel); if (el && !el.disabled) { el.focus(); return true; } return false; };
      if (f === "fix") { if (!pick("[data-bug-fix]")) pick("#bugHead"); }
      else if (f === "tok") { if (!pick("[data-bug-tok]:not(:disabled)")) pick("#bugHead"); }
      else if (f === "head") pick("#bugHead");
    };

    /* Page clock: timer text and the team's fixed count (bots fix puzzles as time passes). */
    const tick = (txt, low) => {
      if (!mountedRoot) return;
      const st = mountedRoot.querySelector("#bugTmr");
      if (st) { st.textContent = txt; st.classList.toggle("low", !!low); }
      const cur = G.bugBashView(ME);
      if (!cur || cur.done) return;
      if (cur.teamFixed !== lastTeam) {
        lastTeam = cur.teamFixed;
        const el = mountedRoot.querySelector("#bugTeam");
        if (el) el.textContent = `Team fixed ${cur.teamFixed} of ${cur.teamTotal}`;
      }
    };

    const cleanup = () => { mountedRoot = null; };

    return { html, bind, tick, cleanup, waitHint: view.finished || !pz ? "Waiting for the Bug Bash timer to finish" : "Fix your puzzles or wait for the timer" };
  }

  root.BugBashView = { screen };
})(typeof globalThis !== "undefined" ? globalThis : this);
