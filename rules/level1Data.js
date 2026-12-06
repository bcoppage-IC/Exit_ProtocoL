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
};

export { SHELTER };
