/* Level 1 Fallout Shelter data: every constant for the trial and the shelter bank, in one named
   object (like bugBashData.js). Pure data. No Rng draws, no timers, no DOM (Screen State Rule).

   The floor is a grid of ROWS x COLS cells. Cells are [row, col]: rows 0-4 top to bottom,
   columns 0-5 left to right. Some cells are blocked.

   SHAPES: base cells of each bag shape. Bags may be rotated, never flipped.

   Shelter shape:
     id        unique id
     blocked   cells that cannot hold a bag
     bags      the 6 real bag shapes; their sizes add up to the free cell count
     decoy     1 extra shape, the same size as one real bag; it never fits with the other 5
     solution  one exact fill: { shape, cells } per real bag (proof data for Tests/check_shelter_bank.js)

   Every shelter is proven by Tests/check_shelter_bank.js. */

const SHELTER = {
  ROWS: 5,
  COLS: 6,
  TIMER_MS: 120000,
  FLOOR_POINTS: 6,
  DECOY_BONUS: 1,
  DECOY_CELL_WEIGHT: 0.5,

  SHAPES: {
    I3: [[0, 0], [0, 1], [0, 2]],
    I4: [[0, 0], [0, 1], [0, 2], [0, 3]],
    O4: [[0, 0], [0, 1], [1, 0], [1, 1]],
    R6: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]],
    L4: [[0, 0], [1, 0], [2, 0], [2, 1]],
    L5: [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1]],
    V5: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]],
    T4: [[0, 0], [0, 1], [0, 2], [1, 1]],
    T5: [[0, 0], [0, 1], [0, 2], [1, 1], [2, 1]],
  },

  BANK: [
    {
      id: "shelter1",
      blocked: [[0, 4], [3, 0]],
      bags: ["V5", "I3", "R6", "L4", "T5", "L5"],
      decoy: "O4",
      solution: [
        { shape: "V5", cells: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]] },
        { shape: "L4", cells: [[0, 1], [0, 2], [0, 3], [1, 1]] },
        { shape: "L5", cells: [[0, 5], [1, 2], [1, 3], [1, 4], [1, 5]] },
        { shape: "T5", cells: [[2, 3], [3, 1], [3, 2], [3, 3], [4, 3]] },
        { shape: "R6", cells: [[2, 4], [2, 5], [3, 4], [3, 5], [4, 4], [4, 5]] },
        { shape: "I3", cells: [[4, 0], [4, 1], [4, 2]] },
      ],
    },
    {
      id: "shelter2",
      blocked: [[0, 1], [0, 2], [4, 3]],
      bags: ["R6", "I4", "V5", "O4", "T4", "L4"],
      decoy: "L5",
      solution: [
        { shape: "L4", cells: [[0, 0], [1, 0], [2, 0], [2, 1]] },
        { shape: "V5", cells: [[0, 3], [0, 4], [0, 5], [1, 5], [2, 5]] },
        { shape: "I4", cells: [[1, 1], [1, 2], [1, 3], [1, 4]] },
        { shape: "T4", cells: [[2, 2], [2, 3], [2, 4], [3, 3]] },
        { shape: "R6", cells: [[3, 0], [3, 1], [3, 2], [4, 0], [4, 1], [4, 2]] },
        { shape: "O4", cells: [[3, 4], [3, 5], [4, 4], [4, 5]] },
      ],
    },
    {
      id: "shelter3",
      blocked: [[0, 3], [1, 1], [1, 3], [3, 5]],
      bags: ["L4", "T4", "V5", "R6", "O4", "I3"],
      decoy: "T5",
      solution: [
        { shape: "V5", cells: [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0]] },
        { shape: "R6", cells: [[0, 4], [0, 5], [1, 4], [1, 5], [2, 4], [2, 5]] },
        { shape: "T4", cells: [[1, 2], [2, 1], [2, 2], [2, 3]] },
        { shape: "O4", cells: [[3, 0], [3, 1], [4, 0], [4, 1]] },
        { shape: "L4", cells: [[3, 2], [3, 3], [3, 4], [4, 2]] },
        { shape: "I3", cells: [[4, 3], [4, 4], [4, 5]] },
      ],
    },
  ],

  /* Bots: each bot gets a profile from a pure hash of the saved seed and its id (about a third
     each). Every plan is fixed: [bag, turn, row, col] per placement, built from the shelter's
     stored solution. Bots vary only in the order and timing of their placements, never pick a
     bag up, and finish before the deadline (20 s + 5 x 18 s = 110 s at most).
       good   all 6 real bags (score 7)
       gaps   5 real bags, R6 left out, decoy left out (score 5)
       decoy  the decoy on a valid spot plus 3 real bags that do not overlap it (score 3)
     Proven by Tests/check_shelter.js. */
  BOT: {
    PROFILES: ["good", "gaps", "decoy"],
    FIRST_MS: [8000, 20000],   // first placement this long after the trial starts
    GAP_MS: [10000, 18000],    // then one placement every this long
  },
  BOT_PLANS: {
    shelter1: {
      good: [["V5", 0, 0, 0], ["L4", 1, 0, 1], ["L5", 3, 0, 2], ["T5", 1, 2, 1], ["R6", 1, 2, 4], ["I3", 0, 4, 0]],
      gaps: [["V5", 0, 0, 0], ["L4", 1, 0, 1], ["L5", 3, 0, 2], ["T5", 1, 2, 1], ["I3", 0, 4, 0]],
      decoy: [["O4", 0, 2, 4], ["V5", 0, 0, 0], ["L4", 1, 0, 1], ["T5", 1, 2, 1]],
    },
    shelter2: {
      good: [["L4", 0, 0, 0], ["V5", 2, 0, 3], ["I4", 0, 1, 1], ["T4", 0, 2, 2], ["R6", 0, 3, 0], ["O4", 0, 3, 4]],
      gaps: [["L4", 0, 0, 0], ["V5", 2, 0, 3], ["I4", 0, 1, 1], ["T4", 0, 2, 2], ["O4", 0, 3, 4]],
      decoy: [["L5", 0, 0, 0], ["V5", 2, 0, 3], ["I4", 0, 1, 1], ["T4", 0, 2, 2]],
    },
    shelter3: {
      good: [["V5", 1, 0, 0], ["R6", 1, 0, 4], ["T4", 2, 1, 1], ["O4", 0, 3, 0], ["L4", 1, 3, 2], ["I3", 0, 4, 3]],
      gaps: [["V5", 1, 0, 0], ["T4", 2, 1, 1], ["O4", 0, 3, 0], ["L4", 1, 3, 2], ["I3", 0, 4, 3]],
      decoy: [["T5", 1, 1, 2], ["V5", 1, 0, 0], ["O4", 0, 3, 0], ["I3", 0, 4, 3]],
    },
  },
};

export { SHELTER };
