/* Level 5 Blind Build trial screen.
   Screen code only, loaded by index.html before game.js.
   Reads only Game.blindBuildView(p) and acts only through Game.blindBuildSetSlider(p, ...)
   and Game.blindBuildSendHint(p, ...). It never computes scores, distances, hint words or
   cooldowns itself. Rules live in rules/Level5Parts.js and rules/blindBuildData.js.
   UI-only state (drag values, hint bank picks, the twist popup flag) lives in opts.state. */
(function (root) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmt = x => Math.floor(Math.max(0, x) / 60) + ":" + String(Math.max(0, x) % 60).padStart(2, "0");

  const BB = root.EP && root.EP.BLIND_BUILD;
  const ORDER = BB ? BB.SECTIONS.slice() : ["header", "hero", "form", "footer"];
  const SETTING_IDS = BB ? BB.SETTINGS.slice() : ["color", "align", "size"];
  const SLIDER_MIN = BB ? BB.SLIDER_MIN : 0;
  const SLIDER_MAX = BB ? BB.SLIDER_MAX : 200;
  const SLIDER_START = BB ? BB.SLIDER_START : 100;
  const COOLDOWN = BB ? BB.COOLDOWN_SECONDS : 4;
  const WORD_LADDER = (BB ? BB.HINT_WORDS.map(w => w[1]) : ["correct", "very close", "close", "off", "far", "way off"]).join(" · ");
  const SECTION_LABEL = { header: "Header", hero: "Hero", form: "Form", footer: "Footer" };
  const SETTING_LABEL = { color: "Color", align: "Alignment", size: "Size" };
  /* The mock "Signal" landing page copy. Display text only, never rule data. */
  const SECTION_COPY = {
    header: "Signal · Care, coordinated",
    hero: "Every record, one signal. The landing page has to land today.",
    form: "Get the briefing · name · work email",
    footer: "Signal Health Systems · Cycle 60 build",
  };

  /* One pure display function: a slider value (SLIDER_MIN to SLIDER_MAX) becomes a visual.
     color -> hue (red, around the whole color wheel, back to red), align -> where the text
     block sits across the section (flush left at SLIDER_MIN, centered at SLIDER_START, flush
     right at SLIDER_MAX, sliding smoothly between), size -> section height and padding
     (compact to roomy). Text size is fixed in styles.css. Same value, same visual.
     Align sets --bb-align (0 to 100); styles.css turns it into the text block's position. */
  function displayFor(setting, v) {
    const x = Math.max(0, Math.min(100, Math.round((Number(v) - SLIDER_MIN) * 100 / (SLIDER_MAX - SLIDER_MIN) || 0)));
    if (setting === "color") {
      const hue = Math.round(x * 3.6);   // sweep the whole color wheel
      const ink = hue >= 45 && hue <= 190 ? "#101826" : "#f4f8ff";   // dark ink reads better on bright hues
      return { background: "hsl(" + hue + ", 68%, 52%)", color: ink };
    }
    if (setting === "align") {   // 0 = flush left, 50 = centered, 100 = flush right (unrounded: smooth)
      const p = Math.max(0, Math.min(100, ((Number(v) || 0) - SLIDER_MIN) * 100 / (SLIDER_MAX - SLIDER_MIN)));
      return { "--bb-align": p.toFixed(2) };
    }
    return { minHeight: (34 + x * 1.06).toFixed(1) + "px", padding: (4 + x * 0.16).toFixed(1) + "px" };   // compact to roomy
  }

  /* Style for one section from its three slider values, through displayFor only. */
  function sectionStyle(vals) {
    const parts = [];
    for (const s of SETTING_IDS) {
      const st = displayFor(s, vals ? vals[s] : SLIDER_START);
      for (const k in st) parts.push(k.replace(/[A-Z]/g, c => "-" + c.toLowerCase()) + ":" + st[k]);   // minHeight -> min-height (CSS text needs dashes)
    }
    return parts.join(";");
  }

  /* The mock page: sections in site order, only the sections this team has. Smooth CSS
     transitions (see styles.css) make bot and slider moves glide instead of jump. */
  function pageHTML(values, ownId) {
    const secs = ORDER.filter(id => values && values[id]);
    const body = secs.map(id => {
      const own = id === ownId;
      return `<div class="bb-sec${own ? " bb-own" : ""}" data-bb-secview="${id}" style="${sectionStyle(values[id])}">` +
        (own ? `<span class="bb-yoursec">Your section</span>` : "") +
        `<span class="bb-secbody"><span class="bb-secname">${SECTION_LABEL[id] || id}</span>` +
        `<span class="bb-seccopy">${esc(SECTION_COPY[id] || "")}</span></span></div>`;
    }).join("");
    return `<div class="bb-chrome"><i></i><i></i><i></i><span>signal.example</span></div>` +
      (body || `<div class="bb-sec" style="${sectionStyle(null)}"><span class="bb-secbody"><span class="bb-secname">Signal</span><span class="bb-seccopy">The page is on its way.</span></span></div>`);
  }

  /* Team feed, newest first: "Header · Color: close · closer" (the trend is optional).
     Hints about your own section glow. */
  function feedHTML(feed, ownId) {
    const items = (feed || []).slice().reverse();
    if (!items.length) return `<div class="bb-feedrow dim">No hints yet.</div>`;
    return items.map(f =>
      `<div class="bb-feedrow${ownId && f.sectionId === ownId ? " bb-own" : ""}">` +
      `<span class="bb-feedwhat">${SECTION_LABEL[f.sectionId] || f.sectionId} · ${SETTING_LABEL[f.setting] || f.setting}:</span> ` +
      `<span class="bb-feedword">${esc(f.word)}</span>` +
      (f.trend ? ` <span class="bb-feedword bb-feedtrend">· ${esc(f.trend)}</span>` : "") +
      `</div>`).join("");
  }

  /* Pinned hints for a builder: the latest feed hint for each of their own section's sliders
     (a newer hint replaces an older one). Worked out from the view on every draw, so a reload
     shows the same pins. Other sections' hints never pin. */
  function pinsFor(feed, ownId) {
    const out = {};
    if (!ownId) return out;
    for (const f of feed || []) if (f.sectionId === ownId) out[f.setting] = f;
    return out;
  }

  /* One pin: "No hint yet", or the word plus the trend if sent. A hint sent before the client
     changed their mind (its time is earlier than twistAt) is gray with a "before the change" tag.
     The pin never says which section or setting moved. */
  function pinHTML(f, twistAt) {
    if (!f) return `<span class="bb-pin bb-pinnone">No hint yet</span>`;
    const old = twistAt != null && f.at < twistAt;
    return `<span class="bb-pin${old ? " bb-pinold" : ""}"><span class="bb-pinword">${esc(f.word)}</span>` +
      (f.trend ? ` <span class="bb-pintrend">· ${esc(f.trend)}</span>` : "") +
      (old ? ` <span class="bb-pintag">before the change</span>` : "") + `</span>`;
  }

  /* opts:
     - game: Game instance
     - me: Player instance
     - state: mutable UI state object (bbDrag, bbSel, bbSet, bbMsg, bbFocus, bbTwist, bbTwistTimer, bbTwistKill)
     - onRender: () => void
     - header: () => string
     - costHint: () => string */
  function screen(opts) {
    const G = opts.game, ME = opts.me, state = opts.state;
    const view = G.blindBuildView(ME);
    const hdr = opts.header ? opts.header() : `<div><span class="chip r">The Trial · Level ${G.level}</span><h2 style="margin-top:8px">Blind Build</h2></div>`;
    if (!view) return { html: hdr, bind: null, tick: null, cleanup: null, waitHint: "Wait for the Blind Build timer to finish" };

    /* ----- result (after the timer closes) ----- */
    if (view.done) {
      const rank = view.ranking || [];
      const mine = rank.find(x => x.isMine);
      const won = view.teamWon;
      const hint = opts.costHint ? `<span class="hint">${opts.costHint()}</span>` : "";
      const pages = `<div class="bb-duo bb-resultpages">` +
        `<div class="bb-pane"><span class="label">Client's design</span><div class="bb-page">${pageHTML(view.targets)}</div></div>` +
        `<div class="bb-pane"><span class="label">Your team's page</span><div class="bb-page">${pageHTML(view.values)}</div></div></div>`;
      const html = `${hdr}<div class="result"><b style="color:${won ? "var(--ok)" : "var(--bad)"}">Team ${won ? "WIN" : "LOSS"}. Score ${mine ? mine.shownScore : "?"} of ${view.maxScore}.</b><span class="hint">Top ${view.winnersCount} of ${rank.length} teams win.</span>` +
        `<table class="levels"><thead><tr><th>Place</th><th>Team</th><th>Score</th><th>Result</th></tr></thead><tbody>${rank.map(r => `<tr><td class="n">${r.place}</td><td>${esc(r.teamName)}${r.isMine ? " (you)" : ""}</td><td class="n">${r.shownScore} / ${view.maxScore}</td><td>${r.won ? "Win" : "Loss"}</td></tr>`).join("")}</tbody></table>` +
        `${pages}${hint}</div>`;
      return { html, bind: null, tick: null, cleanup: null, waitHint: "Wait for the Blind Build trial to finish" };
    }

    /* ----- live trial ----- */
    const role = view.role;
    const own = role === "builder" && view.section ? view.section.id : null;
    const values = view.values || {};
    if (!state.bbDrag) state.bbDrag = {};
    if (!state.bbSel || !values[state.bbSel]) state.bbSel = ORDER.find(id => values[id]) || null;
    if (!state.bbSet) state.bbSet = SETTING_IDS[0];

    const roleLine = role === "client" ? "You are the client" :
      role === "builder" ? "You are a builder · " + (SECTION_LABEL[own] || "no") + " section" :
      "Watching the build";
    const intro = role === "client"
      ? "You have seen the client's design. Your builders have not. Pick a section and a setting, then Send: the feed tells them how close they are, never which way to move. One hint every " + COOLDOWN + " seconds. Turn on the trend toggle to add closer or further to a hint, still never which way. The client may change their mind mid-build."
      : role === "builder"
        ? "You own the " + (SECTION_LABEL[own] || "section") + " section of the Signal page. Tune the sliders until the feed says correct: the client sees how close you are, you never see the targets. The trial ends when the timer runs out."
        : "You are not building in this trial. You can watch your team's page.";
    const waitHint = role === "client" || role === "builder" ? "Building. The timer ends the trial." : "Watching. The timer ends the trial.";

    const timerRow = `<div class="panel"><div class="row" style="justify-content:space-between"><span class="label">${esc(roleLine)}</span><span class="label">Time left <span class="counter" id="bbTmr">${fmt(view.secondsLeft || 0)}</span></span></div></div>`;

    /* Effective values: the view's values, with local drag positions on top for the live feel. */
    const effValues = () => {
      const out = {};
      for (const id in values) out[id] = Object.assign({}, values[id], id === own ? state.bbDrag : null);
      return out;
    };

    let main = "";
    if (role === "client") {
      const cd = view.cooldownLeft || 0;
      const secs = ORDER.filter(id => values[id]);
      main = `
<div class="bb-duo">
  <div class="bb-pane"><span class="label">Client's design</span><div class="bb-page" id="bbPageTarget">${pageHTML(view.targets || {})}</div></div>
  <div class="bb-pane"><span class="label">Your team's page</span><div class="bb-page" id="bbPageLive">${pageHTML(effValues())}</div></div>
</div>
<div class="attn bb-match"><span class="label">Match</span><span class="atrk" id="bbMatchTrk"><i id="bbMatchFill" style="width:${view.meter}%"></i></span><span class="apct" id="bbMatchPct">${view.meter}%</span></div>
<div class="panel bb-bank"><span class="label">Hint bank · tell the builders how close one setting is</span>
  <div class="bb-bankrow"><span class="label">Section</span><div class="bb-picks">${secs.map(id => `<button type="button" class="bb-pick${id === state.bbSel ? " on" : ""}" data-bb-sec="${id}" aria-pressed="${id === state.bbSel}">${SECTION_LABEL[id] || id}</button>`).join("")}</div></div>
  <div class="bb-bankrow"><span class="label">Setting</span><div class="bb-picks">${SETTING_IDS.map(s => `<button type="button" class="bb-pick${s === state.bbSet ? " on" : ""}" data-bb-set="${s}" aria-pressed="${s === state.bbSet}">${SETTING_LABEL[s]}</button>`).join("")}</div></div>
  <div class="bb-bankrow"><span class="label">Trend</span><div class="bb-picks"><button type="button" class="bb-pick${state.bbTrend ? " on" : ""}" data-bb-trend aria-pressed="${!!state.bbTrend}">Add closer / further</button></div></div>
  <div class="row"><button type="button" class="btn green" id="bbSend" ${cd > 0 ? "disabled" : ""}>${cd > 0 ? "Send again in " + cd + "s" : "Send hint"}</button><span class="hint">One hint every ${COOLDOWN} seconds. Words: ${esc(WORD_LADDER)}. The word says how close; the optional trend says closer or further, never which way.</span></div>
  ${state.bbMsg ? `<div class="err" id="bbMsg">${esc(state.bbMsg)}</div>` : `<div class="err" id="bbMsg"></div>`}
</div>
<div class="panel"><span class="label">Team feed · newest first</span><div class="bb-feed" id="bbFeed">${feedHTML(view.feed)}</div></div>`;
    } else if (role === "builder") {
      const pins = pinsFor(view.feed, own);
      const sliders = (view.section ? view.section.settings : SETTING_IDS).map(s => {
        const cur = state.bbDrag[s] != null ? state.bbDrag[s] : (values[own] ? values[own][s] : SLIDER_START);
        return `<div class="bb-slrow"><label for="bb-sl-${s}">${SETTING_LABEL[s]}</label>` +
          `<input type="range" class="bb-slider" id="bb-sl-${s}" data-bb-slider="${s}" min="${SLIDER_MIN}" max="${SLIDER_MAX}" step="1" value="${cur}" ` +
          `aria-label="${SECTION_LABEL[own] || "Section"} ${SETTING_LABEL[s]} slider" aria-valuetext="${cur} of ${SLIDER_MAX}">` +
          `<span class="bb-slval" id="bb-val-${s}">${cur}</span>` +
          `<span class="bb-pinbox" id="bb-pin-${s}" data-bb-pin="${s}" aria-label="Latest ${SETTING_LABEL[s]} hint">${pinHTML(pins[s], view.twistAt)}</span></div>`;
      }).join("");
      main = `
<div class="bb-pane"><span class="label">Your team's page · live</span><div class="bb-page" id="bbPageLive">${pageHTML(effValues(), own)}</div></div>
<div class="panel bb-tools"><span class="label">Your ${SECTION_LABEL[own] || "section"} sliders</span>
  ${sliders}
  ${state.bbMsg ? `<div class="err" id="bbMsg">${esc(state.bbMsg)}</div>` : `<div class="err" id="bbMsg"></div>`}
  <span class="hint">Drag a slider: the page moves as you drag, and the value is sent when you let go. Keyboard: focus a slider and use the arrow keys (each press moves 1).</span>
</div>
<div class="panel"><span class="label">Team feed · newest first</span><div class="bb-feed" id="bbFeed">${feedHTML(view.feed, own)}</div></div>`;
    } else {
      main = `
<div class="bb-pane"><span class="label">Your team's page · live</span><div class="bb-page" id="bbPageLive">${pageHTML(effValues())}</div></div>
<div class="panel"><span class="label">Team feed · newest first</span><div class="bb-feed" id="bbFeed">${feedHTML(view.feed)}</div></div>`;
    }

    const html = `${hdr}
${timerRow}
<p class="hint">${esc(intro)}</p>
${main}`;

    let mountedRoot = null;
    let lastFeed = (view.feed || []).length;
    let lastMeter = role === "client" ? view.meter : null;
    let lastTwistAt = view.twistAt == null ? null : view.twistAt;   // repaint trigger only; pins come from the view
    let lastSendAt = 0;   // performance.now() of the last throttled slider send
    const trailingClears = [];   // one per slider: cancels its pending trailing send

    /* Repaint one page element from values (target page when isTarget). Drag positions win. */
    const repaintPage = (el, vals, skipDrag) => {
      if (!el) return;
      el.querySelectorAll("[data-bb-secview]").forEach(sec => {
        const id = sec.dataset.bbSecview;
        if (!vals || !vals[id]) return;
        const merged = Object.assign({}, vals[id], !skipDrag && id === own ? state.bbDrag : null);
        sec.style.cssText = sectionStyle(merged);
      });
    };

    const repaintFeed = feed => {
      const el = mountedRoot && mountedRoot.querySelector("#bbFeed");
      if (el) el.innerHTML = feedHTML(feed, own);
    };

    /* Builder pins, redrawn from the current view (never from remembered hints). */
    const repaintPins = cur => {
      if (role !== "builder" || !mountedRoot) return;
      const pins = pinsFor(cur.feed, own);
      mountedRoot.querySelectorAll("[data-bb-pin]").forEach(el => { el.innerHTML = pinHTML(pins[el.dataset.bbPin], cur.twistAt); });
    };

    /* After a send, redraw from the rules view, never from local guesses. */
    const refreshFromView = () => {
      const cur = G.blindBuildView(ME);
      if (!cur || !mountedRoot) return cur;
      repaintPage(mountedRoot.querySelector("#bbPageLive"), cur.values);
      if (role === "client") repaintPage(mountedRoot.querySelector("#bbPageTarget"), cur.targets, true);
      if (role === "builder" && own && cur.values && cur.values[own]) {
        for (const s of SETTING_IDS) {
          const sl = mountedRoot.querySelector("#bb-sl-" + s);
          if (sl && state.bbDrag[s] == null) {
            sl.value = cur.values[own][s];
            sl.setAttribute("aria-valuetext", cur.values[own][s] + " of " + SLIDER_MAX);
            const lbl = mountedRoot.querySelector("#bb-val-" + s);
            if (lbl) lbl.textContent = cur.values[own][s];
          }
        }
      }
      return cur;
    };

    const sendSlider = (setting, value) => {
      const r = G.blindBuildSetSlider(ME, setting, value);
      if (!r.ok) {
        state.bbMsg = r.reason;
        const msg = mountedRoot && mountedRoot.querySelector("#bbMsg");
        if (msg) msg.textContent = r.reason;
        return false;
      }
      state.bbMsg = "";
      return true;
    };

    const bind = rootEl => {
      mountedRoot = rootEl;

      /* Builder sliders (step 1: each arrow key press moves 1, so a builder can land within the
         3-point "correct" band). Local preview while dragging, a throttled send at most every
         250 ms, and the final value is always sent: on change, on key release and on pointer
         release, plus a trailing send if the throttle skipped the last drag value. */
      rootEl.querySelectorAll("[data-bb-slider]").forEach(sl => {
        const setting = sl.dataset.bbSlider;
        let trailing = null;   // timeout id of a pending trailing send
        const valueOf = () => Math.max(SLIDER_MIN, Math.min(SLIDER_MAX, Math.round(+sl.value || 0)));
        const clearTrailing = () => { if (trailing) { clearTimeout(trailing); trailing = null; } };
        const commit = () => {
          clearTrailing();
          const v = valueOf();
          delete state.bbDrag[setting];
          if (sendSlider(setting, v)) lastSendAt = performance.now();
          refreshFromView();
        };
        sl.addEventListener("input", () => {
          const v = valueOf();
          state.bbDrag[setting] = v;
          sl.setAttribute("aria-valuetext", v + " of " + SLIDER_MAX);
          const lbl = rootEl.querySelector("#bb-val-" + setting);
          if (lbl) lbl.textContent = v;
          const cur = G.blindBuildView(ME);
          if (cur) repaintPage(rootEl.querySelector("#bbPageLive"), cur.values);
          const now = performance.now();
          clearTrailing();
          if (now - lastSendAt >= 250) { lastSendAt = now; sendSlider(setting, v); }
          else trailing = setTimeout(() => { trailing = null; if (mountedRoot) { lastSendAt = performance.now(); sendSlider(setting, valueOf()); } }, 250 - (now - lastSendAt));
        });
        sl.addEventListener("change", commit);
        sl.addEventListener("keyup", commit);
        sl.addEventListener("pointerup", commit);
        trailingClears.push(clearTrailing);
      });

      /* Hint bank: pick a section, pick a setting, Send. Focus stays inside the bank. */
      rootEl.querySelectorAll("[data-bb-sec]").forEach(btn => {
        btn.onclick = () => { state.bbSel = btn.dataset.bbSec; state.bbMsg = ""; state.bbFocus = "bank"; opts.onRender(); };
      });
      rootEl.querySelectorAll("[data-bb-set]").forEach(btn => {
        btn.onclick = () => { state.bbSet = btn.dataset.bbSet; state.bbMsg = ""; state.bbFocus = "bank"; opts.onRender(); };
      });
      const trendBtn = rootEl.querySelector("[data-bb-trend]");
      if (trendBtn) trendBtn.onclick = () => { state.bbTrend = !state.bbTrend; state.bbMsg = ""; state.bbFocus = "bank"; opts.onRender(); };
      const sendBtn = rootEl.querySelector("#bbSend");
      if (sendBtn) sendBtn.onclick = () => {
        const r = G.blindBuildSendHint(ME, state.bbSel, state.bbSet, !!state.bbTrend);
        state.bbMsg = r.ok ? "" : r.reason;
        state.bbFocus = "bank";
        opts.onRender();
      };
      if (state.bbFocus === "bank") {
        state.bbFocus = null;
        const send = rootEl.querySelector("#bbSend");
        const target = (send && !send.disabled) ? send : rootEl.querySelector(".bb-bank .bb-pick:not(:disabled)");
        if (target) target.focus();
      }
    };

    /* Page clock: timer text, live page repaint (bot builders move), meter, cooldown, feed,
       and the twist popup, once per player per trial. */
    const tick = (txt, low) => {
      if (!mountedRoot) return;
      const st = mountedRoot.querySelector("#bbTmr");
      if (st) { st.textContent = txt; st.classList.toggle("low", !!low); }
      const cur = G.blindBuildView(ME);
      if (!cur || cur.done) return;
      repaintPage(mountedRoot.querySelector("#bbPageLive"), cur.values);
      if (role === "client") {
        repaintPage(mountedRoot.querySelector("#bbPageTarget"), cur.targets, true);
        if (cur.meter !== lastMeter) {
          lastMeter = cur.meter;
          const fill = mountedRoot.querySelector("#bbMatchFill");
          if (fill) fill.style.width = cur.meter + "%";
          const pct = mountedRoot.querySelector("#bbMatchPct");
          if (pct) pct.textContent = cur.meter + "%";
        }
        const send = mountedRoot.querySelector("#bbSend");
        if (send) {
          const cd = cur.cooldownLeft || 0;
          send.disabled = cd > 0;
          send.textContent = cd > 0 ? "Send again in " + cd + "s" : "Send hint";
        }
      }
      const twistAt = cur.twistAt == null ? null : cur.twistAt;
      if ((cur.feed || []).length !== lastFeed || twistAt !== lastTwistAt) {
        lastFeed = (cur.feed || []).length;
        lastTwistAt = twistAt;
        repaintFeed(cur.feed);
        repaintPins(cur);
      }
      if (cur.twist && !state.bbTwist) showTwist(state);
    };

    const cleanup = () => {
      trailingClears.forEach(f => f());
      if (state.bbTwistTimer) { clearTimeout(state.bbTwistTimer); state.bbTwistTimer = null; }
      if (state.bbTwistKill) { state.bbTwistKill(); state.bbTwistKill = null; }
      mountedRoot = null;
    };

    return { html, bind, tick, cleanup, waitHint };
  }

  /* "Client changed their mind": once per player per trial, naming no section or setting.
     Closes on the button or hides on its own after a few seconds. */
  function showTwist(state) {
    state.bbTwist = true;
    const ov = document.createElement("div");
    ov.className = "bb-twist";
    ov.setAttribute("role", "alertdialog");
    ov.setAttribute("aria-label", "Client changed their mind");
    ov.innerHTML = `<div class="bb-twistbox"><span class="label">Change request</span><p><b>Client changed their mind.</b></p><p>One setting on the page moved. Check the design again.</p><div class="row"><button type="button" class="btn red" id="bbTwistOk">Got it</button></div></div>`;
    document.body.appendChild(ov);
    const kill = () => {
      if (state.bbTwistTimer) { clearTimeout(state.bbTwistTimer); state.bbTwistTimer = null; }
      if (ov.parentNode) ov.parentNode.removeChild(ov);
      state.bbTwistKill = null;
    };
    ov.querySelector("#bbTwistOk").onclick = kill;
    state.bbTwistTimer = setTimeout(kill, 6000);
    state.bbTwistKill = kill;
  }

  root.BlindBuildView = { screen };
})(typeof globalThis !== "undefined" ? globalThis : this);
