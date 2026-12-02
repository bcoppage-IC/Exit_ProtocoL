/* Builds rules/rules.bundle.js via tools/build-rules.js, then copies it into
   base44/actors/game/rules.bundle.js so Base44 actor deploy uploads it. */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "rules", "rules.bundle.js");
const DEST_DIR = path.join(ROOT, "base44", "actors", "game");
const DEST = path.join(DEST_DIR, "rules.bundle.js");

execFileSync(process.execPath, [path.join(__dirname, "build-rules.js")], { stdio: "inherit" });
fs.mkdirSync(DEST_DIR, { recursive: true });
fs.copyFileSync(SRC, DEST);
console.log("Copied " + path.relative(ROOT, SRC) + " -> " + path.relative(ROOT, DEST));
