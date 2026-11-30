/* Switch team popup. Screen code only, shared via SwitchView.mount.
   Draws from Game.switchOptions(ME): team name, current size, and Join button.
   Shows no work styles, stats, hearts, or bot flags. Closes on Open Floor end, Close, backdrop, or Esc. */
(function (root) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function html(d, msg = "") {
    return `<div class="board-box switch-box" role="dialog" aria-modal="true" aria-labelledby="switchTitle">
      <div class="row" style="justify-content:space-between"><h2 id="switchTitle">Switch team</h2><button class="btn soft sm" id="switchClose">Close (Esc)</button></div>
      <p class="hint">Teams stay between ${d.minSize} and ${d.maxSize} members. Switching is open during Open Floor only.</p>
      <table class="board-t" id="switchTable"><tbody>${d.teams.map(t => `<tr><td>${esc(t.name)}</td><td class="hint">${t.size} ${t.size === 1 ? "member" : "members"}</td><td>${t.isMine ? '<span class="tag m">Your team</span>' : `<button class="btn blue sm" type="button" data-join-team="${esc(t.id)}">Join</button>`}</td></tr>`).join("")}</tbody></table>
      <div class="err" id="switchMsg" role="alert">${msg ? esc(msg) : ""}</div>
    </div>`;
  }

  /* getOptions: returns Game.switchOptions(ME), or null when no game/player is active.
     onJoin(teamId): calls Game.switchTeam(ME, teamId) and returns { ok, reason }. */
  function mount(getOptions, onJoin) {
    const el = document.createElement("div");
    el.className = "board-ov";
    el.hidden = true;
    document.body.appendChild(el);
    let last = null;
    let msg = "";

    const api = {
      isOpen: () => !el.hidden,
      open() {
        const d = getOptions();
        if (!d || !d.open) return;
        msg = "";
        last = document.activeElement;
        el.hidden = false;
        if (draw()) {
          const closeBtn = el.querySelector("#switchClose");
          if (closeBtn) closeBtn.focus();
        }
      },
      close() {
        if (el.hidden) return;
        msg = "";
        el.hidden = true;
        el.innerHTML = "";
        const prev = last;
        last = null;
        if (prev && prev.focus) prev.focus();
      },
      refresh() {
        if (!el.hidden) draw();
      },
    };

    function draw() {
      const d = getOptions();
      if (!d || !d.open) {
        api.close();
        return false;
      }
      el.innerHTML = html(d, msg);
      el.querySelector("#switchClose").onclick = api.close;
      el.querySelectorAll("[data-join-team]").forEach(btn => {
        btn.onclick = () => {
          const team = d.teams.find(t => String(t.id) === btn.dataset.joinTeam);
          if (!team) return;
          msg = "";
          const res = onJoin(team.id);
          if (!res || !res.ok) {
            msg = (res && res.reason) || "Cannot switch teams.";
            draw();
            return;
          }
          if (!el.hidden) {
            draw();
            const closeBtn = el.querySelector("#switchClose");
            if (closeBtn) closeBtn.focus();
          }
        };
      });
      return true;
    }

    el.addEventListener("click", e => { if (e.target === el) api.close(); });
    addEventListener("keydown", e => {
      if ((e.key === "Escape" || e.key === "Esc") && api.isOpen()) {
        e.stopImmediatePropagation();
        api.close();
      }
    }, true);

    return api;
  }

  root.SwitchView = { mount, html };
})(typeof globalThis !== "undefined" ? globalThis : this);
