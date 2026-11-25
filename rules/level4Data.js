/* Level 4 Geek Week data: 15 fill-in-the-keyword SQL puzzles, easy to medium, on the made-up
   Medline dataset (tables: incidents, sites, staff). Standard SQL only; no LIMIT or TOP.
   Pure data plus tiny pure helpers. No Rng draws, no timers, no DOM (Screen State Rule).

   Puzzle shape:
     id      unique id
     task    one line of Medline context: what this query is for (safe to show on screen)
     parts   query text as an array; each null is one blank, in blank order
     blanks  [{ tile, accept? }] the correct tile per blank; accept lists valid alternatives
     bank    the tile bank: every correct tile (with duplicates as needed) plus distractors

   Blank markers render between the surrounding text parts, so clause order in the filled
   query must follow: SELECT, FROM, JOIN/ON, WHERE, GROUP BY, HAVING, ORDER BY. */

const PUZZLES = [
  {
    id: "gw01",
    task: "The review board only wants incidents that are still open.",
    parts: ["SELECT *\nFROM incidents\n", null, " status = 'open'"],
    blanks: [{ tile: "WHERE" }],
    bank: ["WHERE", "ORDER BY", "GROUP BY", "HAVING"],
  },
  {
    id: "gw02",
    task: "List every active staff member, names A to Z, for the shift roster.",
    parts: ["SELECT name\nFROM staff\n", null, " active = 1\n", null, " name"],
    blanks: [{ tile: "WHERE" }, { tile: "ORDER BY" }],
    bank: ["WHERE", "ORDER BY", "GROUP BY", "ON", "HAVING"],
  },
  {
    id: "gw03",
    task: "The board wants sites in the north or the south. Pull both regions in one pass.",
    parts: ["SELECT name\nFROM sites\nWHERE region = 'north' ", null, " region = 'south'"],
    blanks: [{ tile: "OR" }],
    bank: ["OR", "AND", "IN", "NOT"],
  },
  {
    id: "gw04",
    task: "Count the incidents at each site, busiest site first.",
    parts: ["SELECT site_id, COUNT(*) AS n\nFROM incidents\n", null, " site_id\n", null, " n DESC"],
    blanks: [{ tile: "GROUP BY" }, { tile: "ORDER BY" }],
    bank: ["GROUP BY", "ORDER BY", "WHERE", "HAVING", "JOIN"],
  },
  {
    id: "gw05",
    task: "Count how many different sites have incidents on file. Each site counts once.",
    parts: ["SELECT COUNT(", null, " site_id) AS n\nFROM incidents"],
    blanks: [{ tile: "DISTINCT" }],
    bank: ["DISTINCT", "ALL", "*", "AS"],
  },
  {
    id: "gw06",
    task: "Match each incident to the staff member who reported it.",
    parts: ["SELECT s.name, i.severity\nFROM staff s\n", null, " incidents i ", null, " i.reporter_id = s.id"],
    blanks: [{ tile: "JOIN", accept: ["JOIN", "INNER JOIN"] }, { tile: "ON" }],
    bank: ["JOIN", "INNER JOIN", "ON", "WHERE", "AND"],
  },
  {
    id: "gw07",
    task: "Narrow it to incidents that are both high severity and still open.",
    parts: ["SELECT *\nFROM incidents\n", null, " severity = 'high' ", null, " status = 'open'"],
    blanks: [{ tile: "WHERE" }, { tile: "AND" }],
    bank: ["WHERE", "AND", "OR", "ON", "HAVING"],
  },
  {
    id: "gw08",
    task: "List every distinct role held at sites in the north region.",
    parts: ["SELECT ", null, " role\nFROM staff\n", null, " site_id ", null, " (SELECT id FROM sites WHERE region = 'north')"],
    blanks: [{ tile: "DISTINCT" }, { tile: "WHERE" }, { tile: "IN" }],
    bank: ["DISTINCT", "WHERE", "IN", "JOIN", "LIKE", "ON"],
  },
  {
    id: "gw09",
    task: "Flag the sites with more than 5 high or critical incidents.",
    parts: ["SELECT site_id, COUNT(*) AS n\nFROM incidents\n", null, " severity IN ('high', 'critical')\n", null, " site_id\n", null, " COUNT(*) > 5"],
    blanks: [{ tile: "WHERE" }, { tile: "GROUP BY" }, { tile: "HAVING" }],
    bank: ["WHERE", "GROUP BY", "HAVING", "ORDER BY", "AND"],
  },
  {
    id: "gw10",
    task: "Pull every incident reported during Geek Week, Oct 5 to Oct 9.",
    parts: ["SELECT id, reported_at\nFROM incidents\n", null, " reported_at ", null, " '2026-10-05' ", null, " '2026-10-09'"],
    blanks: [{ tile: "WHERE" }, { tile: "BETWEEN" }, { tile: "AND" }],
    bank: ["WHERE", "BETWEEN", "AND", "IN", "OR"],
  },
  {
    id: "gw11",
    task: "Find the sites with no incidents on file at all.",
    parts: ["SELECT s.name\nFROM sites s\n", null, " incidents i ", null, " i.site_id = s.id\n", null, " i.id ", null],
    blanks: [{ tile: "LEFT JOIN", accept: ["LEFT JOIN", "LEFT OUTER JOIN"] }, { tile: "ON" }, { tile: "WHERE" }, { tile: "IS NULL" }],
    bank: ["LEFT JOIN", "LEFT OUTER JOIN", "ON", "WHERE", "IS NULL", "JOIN", "IN"],
  },
  {
    id: "gw12",
    task: "List the staff whose role does not start with 'lead'.",
    parts: ["SELECT name\nFROM staff\n", null, " role ", null, " 'lead%'"],
    blanks: [{ tile: "WHERE" }, { tile: "NOT LIKE" }],
    bank: ["WHERE", "NOT LIKE", "LIKE", "IN", "AND"],
  },
  {
    id: "gw13",
    task: "Rank the regions by resolved incident count, regions with at least 3 only.",
    parts: ["SELECT s.region, COUNT(*) AS n\nFROM sites s\n", null, " incidents i ", null, " i.site_id = s.id\n", null, " i.status = 'resolved'\n", null, " s.region\n", null, " COUNT(*) >= 3\n", null, " n DESC"],
    blanks: [{ tile: "JOIN", accept: ["JOIN", "INNER JOIN"] }, { tile: "ON" }, { tile: "WHERE" }, { tile: "GROUP BY" }, { tile: "HAVING" }, { tile: "ORDER BY" }],
    bank: ["JOIN", "INNER JOIN", "ON", "WHERE", "GROUP BY", "HAVING", "ORDER BY", "AND", "LEFT JOIN", "IN"],
  },
  {
    id: "gw14",
    task: "List the active staff at south-region sites, names A to Z.",
    parts: ["SELECT name\nFROM staff\n", null, " active = 1\n", null, " site_id ", null, " (SELECT id ", null, " sites ", null, " region = 'south')\n", null, " name"],
    blanks: [{ tile: "WHERE" }, { tile: "AND" }, { tile: "IN" }, { tile: "FROM" }, { tile: "WHERE" }, { tile: "ORDER BY" }],
    bank: ["WHERE", "WHERE", "AND", "IN", "FROM", "ORDER BY", "OR", "ON"],
  },
  {
    id: "gw15",
    task: "The review system rejects unterminated statements. Close the query.",
    parts: ["SELECT id, status\nFROM incidents\nWHERE site_id = 4", null],
    blanks: [{ tile: ";" }],
    bank: [";", ".", ",", ")"],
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
