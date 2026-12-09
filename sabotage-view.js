/* Breakout Room sabotage messages and button binding (moved out of game.js).
   Screen code only. Loaded by index.html before game.js.
   Reads the player's own saved sabotage records from Game (never computes drain)
   and forwards Sabotage clicks to Game.sabotage(). */
(function (root) {
  let sabErr = "";
  let sabErrLevel = -1;
  let sabErrTeam = null;

  function clearSabotageMsg() {
    sabErr = "";
    sabErrLevel = -1;
    sabErrTeam = null;
  }

  function sabotageSentHTML() {
    const lv = G ? G.level : -1;
    const tm = typeof myTeam === "function" ? myTeam() : null;
    const tid = tm ? tm.id : null;
    if (sabErrLevel !== lv || sabErrTeam !== tid) clearSabotageMsg();
    const list = G && ME && G.round && Array.isArray(G.round.sabotages)
      ? G.round.sabotages.filter(s => s.actor && s.actor.id === ME.id)
      : [];
    const lines = list.map(s =>
      `<span class="okmsg">${esc(`You drained ${s.target ? s.target.name : "teammate"} by ${s.drain}. They won't know it was you.`)}</span>`
    );
    if (sabErr) lines.push(`<span class="okmsg">${esc(sabErr)}</span>`);
    return lines.join("");
  }

  function bindSabotage() {
    $$("[data-sab]").forEach(b => b.onclick = () => {
      const q = b.dataset.sabId !== undefined ? G.playerById(+b.dataset.sabId) : MATE(b.dataset.sab);
      const r = G.sabotage(ME, q);
      if (!r.ok) {
        sabErr = r.reason || "";
        sabErrLevel = G ? G.level : -1;
        const tm = typeof myTeam === "function" ? myTeam() : null;
        sabErrTeam = tm ? tm.id : null;
      } else {
        clearSabotageMsg();
      }
      render();
    });
  }

  root.sabotageSentHTML = sabotageSentHTML;
  root.bindSabotage = bindSabotage;
  root.clearSabotageMsg = clearSabotageMsg;
})(typeof globalThis !== "undefined" ? globalThis : this);
