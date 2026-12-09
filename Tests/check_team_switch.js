/* Step 2b checks: Game.switchTeam step/size/role checks, pending gift auto-decline on switch,
   and Game.switchOptions(p) read-only view.
   Run from the repo folder:  node Tests/check_team_switch.js
   Pass/fail check (no snapshot file). Registered in tools/baseline.js. */
const EP = require("../rules/index.js");
const { Game, Team, Player, CharacterType, Gift, Bots, Rng } = EP;

let pass = 0, fail = 0;
function ok(name, cond, info) {
  console.log((cond ? "PASS  " : "FAIL  ") + name + (info !== undefined ? "  -> " + info : ""));
  cond ? pass++ : fail++;
}

function makeFixture(seed = 202) {
  const mk = (id, name, type, spend) => new Player({
    id, name, type, spend: spend || Bots.typicalSpend(type), isBot: false,
  });
  // Team A (4): Coop, Indep, Contra, Coop
  const a0 = mk(1, "A0", "coop");
  const a1 = mk(2, "A1", "indep");
  const a2 = mk(3, "A2", "contra");
  const a3 = mk(4, "A3", "coop");
  // Team B (3): Coop, Indep, Contra
  const b0 = mk(5, "B0", "coop");
  const b1 = mk(6, "B1", "indep");
  const b2 = mk(7, "B2", "contra");
  // Team C (5): Coop x5
  const c0 = mk(8, "C0", "coop");
  const c1 = mk(9, "C1", "coop");
  const c2 = mk(10, "C2", "coop");
  const c3 = mk(11, "C3", "coop");
  const c4 = mk(12, "C4", "coop");

  const A = new Team({ id: 10, name: "Team Kestrel", members: [a0, a1, a2, a3] });
  const B = new Team({ id: 11, name: "Team Wren", members: [b0, b1, b2] });
  const C = new Team({ id: 12, name: "Team Finch", members: [c0, c1, c2, c3, c4] });
  const g = new Game({ teams: [A, B, C], rng: Rng.seeded(seed) });
  return { g, A, B, C, players: { a0, a1, a2, a3, b0, b1, b2, c0, c1, c2, c3, c4 } };
}

/* ---------- 1. Step checks across every non-Open-Floor step ---------- */
{
  const { g, A, B, players } = makeFixture(101);
  const resInter = g.switchTeam(players.a0, B);
  g.startNextRound(); // briefing
  const resBrief = g.switchTeam(players.a0, B);
  g.advance(); // openFloor
  g.advance(); // trial
  const resTrial = g.switchTeam(players.a0, B);
  g.closeShelter();
  g.payTrialCosts();
  g.advance(); // glitchReport
  const resGr = g.switchTeam(players.a0, B);
  g.closeGlitchReport(); // giftWindow
  const resGw = g.switchTeam(players.a0, B);
  g.closeGiftWindow(); // statsUpdate
  const resSu = g.switchTeam(players.a0, B);

  // Level 7 graduation check
  const g7 = makeFixture(102);
  g7.g.jumpToLevel(7);
  g7.g.advance(); // graduation
  const resGrad = g7.g.switchTeam(g7.players.a0, g7.B);

  ok(
    "switchTeam rejects every step outside Open Floor with a plain reason",
    [resInter, resBrief, resTrial, resGr, resGw, resSu, resGrad].every(r => !r.ok && /Open Floor/i.test(r.reason)),
    [resInter, resBrief, resTrial, resGr, resGw, resSu, resGrad].map(r => r.reason).join(" | ")
  );
  ok("switchTeam did not move player on rejected steps", g.teamOf(players.a0) === A && B.size() === 3);
}

/* ---------- 2. Team id support, unknown player/team, size/sabotage/Stuck checks ---------- */
{
  const { g, A, B, C, players } = makeFixture(103);
  g.startNextRound();
  g.advance(); // openFloor

  const outsider = new Player({ id: 999, name: "Outsider", type: "coop", spend: Bots.typicalSpend("coop") });
  const badPlayer = g.switchTeam(outsider, B);
  const badTeam = g.switchTeam(players.a0, 999);
  const sameTeam = g.switchTeam(players.a0, A.id);
  const fullTeam = g.switchTeam(players.a0, C.id);
  const minTeam = g.switchTeam(players.b0, A.id);

  ok("switchTeam rejects unknown player cleanly", !badPlayer.ok && /player|team/i.test(badPlayer.reason));
  ok("switchTeam rejects unknown team id cleanly", !badTeam.ok && /No such team/i.test(badTeam.reason));
  ok("switchTeam rejects switching to current team", !sameTeam.ok && /already/i.test(sameTeam.reason));
  ok("switchTeam rejects full team (5 members)", !fullTeam.ok && /full/i.test(fullTeam.reason));
  ok("switchTeam rejects leaving a 3-member team", !minTeam.ok && /below 3/i.test(minTeam.reason));

  // Switch by team id works
  const byId = g.switchTeam(players.a0, B.id);
  ok("switchTeam accepts numeric team id and updates sizes", byId.ok && g.teamOf(players.a0) === B && A.size() === 3 && B.size() === 4);
}

/* ---------- 3. Pending gifts auto-decline and refund on switch (sent, received, both, idle) ---------- */
{
  // 3a. Switcher sent a pending gift and received a pending gift; unrelated pending gift stays pending
  const { g, A, B, players } = makeFixture(104);
  g.startNextRound();
  g.advance(); // openFloor

  // Give a0 a low collab or force collab=0 so discount never triggers, and separately test a discounted gift
  players.a0.setAttrsForTest({ collab: 0 });
  players.a3.setAttrsForTest({ collab: 0 });
  const sentRes = g.gift(players.a0, players.a3, 2);      // a0 pays 2 hearts -> 1 left
  const recvRes = g.gift(players.a3, players.a0, 1);      // a3 pays 1 heart -> 2 left
  // Unrelated pending gift on Team C (c0 -> c1)
  players.c0.setAttrsForTest({ collab: 0 });
  const otherRes = g.gift(players.c0, players.c1, 1);

  const preCheck = sentRes.ok && recvRes.ok && otherRes.ok &&
    sentRes.gift.status === "pending" && recvRes.gift.status === "pending" && otherRes.gift.status === "pending" &&
    players.a0.hearts.count === 1 && players.a3.hearts.count === 2;

  const sw = g.switchTeam(players.a0, B);
  ok(
    "pending sent and received gifts auto-decline and refund exact paid hearts on switch; unrelated gifts stay pending",
    preCheck && sw.ok &&
      sentRes.gift.status === "declined" && recvRes.gift.status === "declined" &&
      players.a0.hearts.count === 3 && players.a3.hearts.count === 3 &&
      otherRes.gift.status === "pending" && players.c0.hearts.count === 2,
    `a0=${players.a0.hearts.count}, a3=${players.a3.hearts.count}, sent=${sentRes.gift.status}, recv=${recvRes.gift.status}, other=${otherRes.gift.status}`
  );
  ok("after switch, a0 cannot answer the old declined gift", !g.answerGift(recvRes.gift, true).ok);
}

{
  // 3b. Discounted gift refunds exact paid hearts (not base cost)
  const { g, B, players } = makeFixture(105);
  g.startNextRound();
  g.advance(); // openFloor
  players.a0.setAttrsForTest({ collab: 10 }); // 100% discount
  const dRes = g.gift(players.a0, players.a3, 2); // base 2, discounted to 1 heart
  const paid = dRes.gift.cost;
  const heartsAfterSend = players.a0.hearts.count;
  const sw = g.switchTeam(players.a0, B);
  ok(
    "discounted pending gift refunds exact discounted cost on switch",
    dRes.ok && paid === 1 && heartsAfterSend === 2 && sw.ok && dRes.gift.status === "declined" && players.a0.hearts.count === 3
  );
}

{
  // 3c. Idle player switching auto-declines incoming pending gift, while manual decline stays blocked for idle
  const { g, B, players } = makeFixture(106);
  g.startNextRound();
  g.advance(); // openFloor
  players.a3.setAttrsForTest({ collab: 0 });
  const gRes = g.gift(players.a3, players.a0, 2); // a3 pays 2 -> 1 left
  players.a0.idle = true;
  const manualIdleDecline = g.answerGift(gRes.gift, false);
  const sw = g.switchTeam(players.a0, B);
  ok(
    "idle player still cannot manually decline, but switchTeam auto-declines and refunds their pending gift",
    !manualIdleDecline.ok && gRes.gift.status === "declined" && sw.ok && players.a3.hearts.count === 3 && g.teamOf(players.a0) === B
  );
}

{
  // 3d. Blocked switch leaves pending gifts untouched and does NOT refund hearts
  const { g, C, players } = makeFixture(107);
  g.startNextRound();
  g.advance(); // openFloor
  players.a0.setAttrsForTest({ collab: 0 });
  const gRes = g.gift(players.a0, players.a3, 2); // a0 pays 2 -> 1 left
  const blocked = g.switchTeam(players.a0, C); // C is full (5)
  ok(
    "blocked switch leaves pending gift pending and hearts unrefunded",
    !blocked.ok && gRes.gift.status === "pending" && players.a0.hearts.count === 1
  );
}

/* ---------- 4. Game.switchOptions(p) read-only view and privacy ---------- */
{
  const { g, A, B, C, players } = makeFixture(108);
  g.startNextRound(); // briefing
  const beforeOf = g.switchOptions(players.a0);
  g.advance(); // openFloor
  const duringOf = g.switchOptions(players.a0);
  g.switchTeam(players.a0, B.id);
  const afterSwitch = g.switchOptions(players.a0);

  const blob = JSON.stringify(duringOf);
  const noLeaks = !/isBot|coop|indep|contra|hearts|attrs|focus|collab|initiative|grit|composure/i.test(blob);
  const mineBefore = duringOf.teams.find(t => t.id === A.id);
  const mineAfter = afterSwitch.teams.find(t => t.id === B.id);
  const oldAfter = afterSwitch.teams.find(t => t.id === A.id);

  ok(
    "switchOptions reflects open status, current team, and live sizes with zero leaks",
    beforeOf.open === false &&
      duringOf.open === true &&
      duringOf.minSize === Team.MIN &&
      duringOf.maxSize === Team.MAX &&
      duringOf.teams.length === 3 &&
      mineBefore.isMine === true && mineBefore.size === 4 &&
      afterSwitch.currentTeamId === B.id &&
      mineAfter.isMine === true && mineAfter.size === 4 &&
      oldAfter.isMine === false && oldAfter.size === 3 &&
      C.size() === 5 &&
      noLeaks
  );
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
