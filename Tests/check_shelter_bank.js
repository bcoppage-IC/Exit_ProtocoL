/* Proof for the Level 1 Fallout Shelter bank (rules/level1Data.js).
   For every shelter:
     a. The real bag sizes add up to the free cell count.
     b. The stored solution is valid: inside the grid, no blocked cells, no overlaps, covers every
        free cell, and each bag's cells are a rotation (never a flip) of its shape.
     c. An exhaustive search (rotations only) finds at least one exact fill with the 6 real bags.
     d. The decoy has the same size as exactly one real bag, and swapping the decoy in for that
        bag never fills the floor exactly (exhaustive search).
     e. Every shape is a rectangle, L, or T from SHAPES.
   The solver lives only in this test. Rules code never solves shelters.
   Run from the repo folder:  node Tests/check_shelter_bank.js
   Pass/fail check (no snapshot file). Registered in tools/baseline.js. */
const EP = require("../rules/index.js");
const { SHELTER } = EP;
const { ROWS, COLS, SHAPES, BANK } = SHELTER;

let pass = 0, fail = 0;
function expect(label, ok, detail) {
  console.log((ok ? "PASS  " : "FAIL  ") + label + (detail !== undefined ? "  -> " + detail : ""));
  ok ? pass++ : fail++;
}

/* ----- Shape helpers ----- */
const key = (r, c) => r + "," + c;
function normalize(cells) {
  const minR = Math.min(...cells.map(x => x[0]));
  const minC = Math.min(...cells.map(x => x[1]));
  return cells.map(([r, c]) => [r - minR, c - minC]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
const sig = cells => normalize(cells).map(([r, c]) => key(r, c)).join(" ");
/* The 4 rotations (90 degrees each), duplicates removed. No mirror images. */
function rotations(cells) {
  const out = [];
  const seen = new Set();
  let cur = cells;
  for (let i = 0; i < 4; i++) {
    const n = normalize(cur);
    const s = sig(n);
    if (!seen.has(s)) { seen.add(s); out.push(n); }
    cur = cur.map(([r, c]) => [c, -r]);
  }
  return out;
}
/* Shape class: rectangle (fills its box), L (a full edge row plus a full edge column),
   T (a full edge line plus a full line through the middle). Anything else: null. */
function shapeClass(cells) {
  const n = normalize(cells);
  const h = Math.max(...n.map(x => x[0])) + 1;
  const w = Math.max(...n.map(x => x[1])) + 1;
  const s = new Set(n.map(([r, c]) => key(r, c)));
  if (s.size === h * w) return "rectangle";
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const u = new Set();
      for (let j = 0; j < w; j++) u.add(key(r, j));
      for (let i = 0; i < h; i++) u.add(key(i, c));
      if (u.size !== s.size || [...u].some(k => !s.has(k))) continue;
      const rEdge = r === 0 || r === h - 1;
      const cEdge = c === 0 || c === w - 1;
      if (rEdge && cEdge) return "L";
      if (rEdge !== cEdge) return "T";
    }
  }
  return null;
}

/* ----- Exhaustive solver: counts every exact fill of the free cells with the given bags ----- */
function countFills(blocked, bagNames) {
  const filled = new Set(blocked.map(([r, c]) => key(r, c)));
  const shapes = bagNames.map(n => rotations(SHAPES[n]));
  const used = bagNames.map(() => false);
  let count = 0;
  function firstEmpty() {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (!filled.has(key(r, c))) return [r, c];
    return null;
  }
  function solve() {
    const spot = firstEmpty();
    if (!spot) { if (used.every(Boolean)) count++; return; }
    const [r0, c0] = spot;
    for (let b = 0; b < shapes.length; b++) {
      if (used[b]) continue;
      for (const rot of shapes[b]) {
        /* The first empty cell in reading order must be the shape's first cell in reading order. */
        const [ar, ac] = rot[0];
        const cells = rot.map(([r, c]) => [r - ar + r0, c - ac + c0]);
        if (!cells.every(([r, c]) => r >= 0 && r < ROWS && c >= 0 && c < COLS && !filled.has(key(r, c)))) continue;
        cells.forEach(([r, c]) => filled.add(key(r, c)));
        used[b] = true;
        solve();
        used[b] = false;
        cells.forEach(([r, c]) => filled.delete(key(r, c)));
      }
    }
  }
  solve();
  return count;
}

/* ----- e. Shapes ----- */
console.log("-- Shapes");
for (const [name, cells] of Object.entries(SHAPES)) {
  const cls = shapeClass(cells);
  expect("shape " + name + " is a rectangle, L, or T", cls !== null, cls);
}

/* ----- Shelters ----- */
const freeCount = blocked => ROWS * COLS - blocked.length;
const size = name => SHAPES[name].length;

for (const sh of BANK) {
  console.log("-- " + sh.id);
  const blockedSet = new Set(sh.blocked.map(([r, c]) => key(r, c)));

  /* e. Every bag and the decoy are known shapes of a known class. */
  const names = [...sh.bags, sh.decoy];
  expect(sh.id + ": every bag and the decoy come from SHAPES",
    names.every(n => SHAPES[n] && shapeClass(SHAPES[n]) !== null), names.join(" "));
  expect(sh.id + ": 6 real bags, 1 decoy", sh.bags.length === 6 && typeof sh.decoy === "string");
  expect(sh.id + ": blocked cells are inside the grid and distinct",
    blockedSet.size === sh.blocked.length && sh.blocked.every(([r, c]) => r >= 0 && r < ROWS && c >= 0 && c < COLS));

  /* a. Sizes */
  const bagTotal = sh.bags.reduce((t, n) => t + size(n), 0);
  expect(sh.id + ": bag sizes add up to free cells", bagTotal === freeCount(sh.blocked),
    bagTotal + " of " + freeCount(sh.blocked));

  /* b. Stored solution */
  const seen = new Set();
  let inside = true, clear = true, overlap = false;
  for (const piece of sh.solution) {
    for (const [r, c] of piece.cells) {
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS) inside = false;
      if (blockedSet.has(key(r, c))) clear = false;
      if (seen.has(key(r, c))) overlap = true;
      seen.add(key(r, c));
    }
    const shape = SHAPES[piece.shape];
    const ok = !!shape && rotations(shape).some(rot => sig(rot) === sig(piece.cells));
    expect(sh.id + ": solution " + piece.shape + " is a rotation (not a flip) of its shape", ok);
  }
  const usedShapes = sh.solution.map(p => p.shape).sort().join(" ");
  expect(sh.id + ": solution uses each real bag once", usedShapes === [...sh.bags].sort().join(" "), usedShapes);
  expect(sh.id + ": solution inside the grid", inside);
  expect(sh.id + ": solution avoids blocked cells", clear);
  expect(sh.id + ": solution has no overlaps", !overlap);
  expect(sh.id + ": solution covers every free cell", seen.size === freeCount(sh.blocked) && inside && clear,
    seen.size + " of " + freeCount(sh.blocked));

  /* c. Exhaustive search with the real bags */
  const fills = countFills(sh.blocked, sh.bags);
  expect(sh.id + ": exhaustive search finds at least one fill with the real bags", fills >= 1, fills + " fills");

  /* d. Decoy */
  const same = sh.bags.filter(n => size(n) === size(sh.decoy));
  expect(sh.id + ": decoy " + sh.decoy + " matches the size of exactly one real bag", same.length === 1,
    "size " + size(sh.decoy) + ", matches " + (same.join(" ") || "none"));
  if (same.length === 1) {
    const swapped = sh.bags.map(n => (n === same[0] ? sh.decoy : n));
    const decoyFills = countFills(sh.blocked, swapped);
    expect(sh.id + ": decoy " + sh.decoy + " swapped in for " + same[0] + " never fills the floor",
      decoyFills === 0, decoyFills + " fills");
  }
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
