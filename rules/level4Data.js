/* Level 4 Geek Week data: 12 fill-in-the-keyword SQL puzzles, easy to hard, on the made-up
   Medline dataset (tables: incidents, sites, staff). Standard SQL only; no LIMIT or TOP.
   Pure data plus tiny pure helpers. No Rng draws, no timers, no DOM (Screen State Rule).

   Puzzle shape:
     id      unique id
     parts   query text as an array; each null is one blank, in blank order
     blanks  [{ tile, accept? }] the correct tile per blank; accept lists valid alternatives
     bank    the tile bank: every correct tile (with duplicates as needed) plus distractors

   Blank markers render between the surrounding text parts, so clause order in the filled
   query must follow: SELECT, FROM, JOIN/ON, WHERE, GROUP BY, HAVING, ORDER BY. */

const PUZZLES = [
  {
    id: "gw01",
    parts: ["SELECT *\nFROM incidents\n", null, " status = 'open'"],
    blanks: [{ tile: "WHERE" }],
    bank: ["WHERE", "ORDER BY", "GROUP BY", "HAVING"],
  },
  {
    id: "gw02",
    parts: ["SELECT name\nFROM staff\n", null, " active = 1\n", null, " name"],
    blanks: [{ tile: "WHERE" }, { tile: "ORDER BY" }],
    bank: ["WHERE", "ORDER BY", "GROUP BY", "ON", "HAVING"],
  },
  {
    id: "gw03",
    parts: ["SELECT site_id, COUNT(*) AS n\nFROM incidents\n", null, " site_id\n", null, " n DESC"],
    blanks: [{ tile: "GROUP BY" }, { tile: "ORDER BY" }],
    bank: ["GROUP BY", "ORDER BY", "WHERE", "HAVING", "JOIN"],
  },
  {
    id: "gw04",
    parts: ["SELECT s.name, i.severity\nFROM staff s\n", null, " incidents i ", null, " i.reporter_id = s.id"],
    blanks: [{ tile: "JOIN", accept: ["JOIN", "INNER JOIN"] }, { tile: "ON" }],
    bank: ["JOIN", "INNER JOIN", "ON", "WHERE", "AND"],
  },
  {
    id: "gw05",
    parts: ["SELECT *\nFROM incidents\n", null, " severity = 'high' ", null, " status = 'open'"],
    blanks: [{ tile: "WHERE" }, { tile: "AND" }],
    bank: ["WHERE", "AND", "OR", "ON", "HAVING"],
  },
  {
    id: "gw06",
    parts: ["SELECT ", null, " role\nFROM staff\n", null, " site_id ", null, " (SELECT id FROM sites WHERE region = 'north')"],
    blanks: [{ tile: "DISTINCT" }, { tile: "WHERE" }, { tile: "IN" }],
    bank: ["DISTINCT", "WHERE", "IN", "JOIN", "LIKE", "ON"],
  },
  {
    id: "gw07",
    parts: ["SELECT site_id, COUNT(*) AS n\nFROM incidents\n", null, " severity IN ('high', 'critical')\n", null, " site_id\n", null, " COUNT(*) > 5"],
    blanks: [{ tile: "WHERE" }, { tile: "GROUP BY" }, { tile: "HAVING" }],
    bank: ["WHERE", "GROUP BY", "HAVING", "ORDER BY", "AND"],
  },
  {
    id: "gw08",
    parts: ["SELECT id, reported_at\nFROM incidents\n", null, " reported_at ", null, " '2026-10-05' ", null, " '2026-10-09'"],
    blanks: [{ tile: "WHERE" }, { tile: "BETWEEN" }, { tile: "AND" }],
    bank: ["WHERE", "BETWEEN", "AND", "IN", "OR"],
  },
  {
    id: "gw09",
    parts: ["SELECT s.name\nFROM sites s\n", null, " incidents i ", null, " i.site_id = s.id\n", null, " i.id ", null],
    blanks: [{ tile: "LEFT JOIN", accept: ["LEFT JOIN", "LEFT OUTER JOIN"] }, { tile: "ON" }, { tile: "WHERE" }, { tile: "IS NULL" }],
    bank: ["LEFT JOIN", "LEFT OUTER JOIN", "ON", "WHERE", "IS NULL", "JOIN", "IN"],
  },
  {
    id: "gw10",
    parts: ["SELECT name\nFROM staff\n", null, " role ", null, " 'lead%'"],
    blanks: [{ tile: "WHERE" }, { tile: "NOT LIKE" }],
    bank: ["WHERE", "NOT LIKE", "LIKE", "IN", "AND"],
  },
  {
    id: "gw11",
    parts: ["SELECT s.region, COUNT(*) AS n\nFROM sites s\n", null, " incidents i ", null, " i.site_id = s.id\n", null, " i.status = 'resolved'\n", null, " s.region\n", null, " COUNT(*) >= 3\n", null, " n DESC"],
    blanks: [{ tile: "JOIN", accept: ["JOIN", "INNER JOIN"] }, { tile: "ON" }, { tile: "WHERE" }, { tile: "GROUP BY" }, { tile: "HAVING" }, { tile: "ORDER BY" }],
    bank: ["JOIN", "INNER JOIN", "ON", "WHERE", "GROUP BY", "HAVING", "ORDER BY", "AND", "LEFT JOIN", "IN"],
  },
  {
    id: "gw12",
    parts: ["SELECT name\nFROM staff\n", null, " active = 1\n", null, " site_id ", null, " (SELECT id ", null, " sites ", null, " region = 'south')\n", null, " name"],
    blanks: [{ tile: "WHERE" }, { tile: "AND" }, { tile: "IN" }, { tile: "FROM" }, { tile: "WHERE" }, { tile: "ORDER BY" }],
    bank: ["WHERE", "WHERE", "AND", "IN", "FROM", "ORDER BY", "OR", "ON"],
  },
];

/* The clause order every filled query must follow (checked by Tests/check_geek_week.js). */
const CLAUSE_ORDER = ["SELECT", "FROM", "JOIN", "INNER JOIN", "LEFT JOIN", "LEFT OUTER JOIN", "ON", "WHERE", "GROUP BY", "HAVING", "ORDER BY"];

/* The query text with blank i replaced by fill[i] (tile text). For tests and bot fills. */
function fillSql(puzzle, fill) {
  let b = 0;
  return puzzle.parts.map(part => (part === null ? fill[b++] : part)).join("");
}

const Level4Data = { PUZZLES, CLAUSE_ORDER, fillSql };

export { Level4Data };
