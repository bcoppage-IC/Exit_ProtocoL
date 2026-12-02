/* Builds a clean static site directory in dist/ for "base44 site deploy".
   Run from the repo folder:  npm run build:site  (or: node tools/build-site.js) */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const INDEX = path.join(ROOT, "index.html");

function isExternalRef(raw) {
  return !raw || /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(raw);
}

function normalizeRel(raw) {
  const clean = decodeURIComponent(raw.trim().split(/[?#]/)[0]).replace(/^\/+/, "");
  const resolved = path.resolve(ROOT, clean);
  const rel = path.relative(ROOT, resolved);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("Reference escapes project root: " + raw);
  }
  return rel.replace(/\\/g, "/");
}

function collectIndexRefs(html) {
  const stripped = html.replace(/<!--[\s\S]*?-->/g, "");
  const refs = new Set();
  const tagRe = /<(script|link|img)\b([^>]*)>/gi;
  let tagMatch;
  while ((tagMatch = tagRe.exec(stripped)) !== null) {
    const tag = tagMatch[1].toLowerCase();
    const attrs = tagMatch[2];
    const attrName = tag === "link" ? "href" : "src";
    const attrRe = new RegExp("\\b" + attrName + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')", "i");
    const attrMatch = attrRe.exec(attrs);
    if (!attrMatch) continue;
    const raw = (attrMatch[1] !== undefined ? attrMatch[1] : attrMatch[2]).trim();
    if (isExternalRef(raw)) continue;
    refs.add(normalizeRel(raw));
  }
  return [...refs];
}

function copyFileRel(relPath, copiedMap) {
  const norm = relPath.replace(/\\/g, "/");
  const src = path.join(ROOT, norm);
  const dest = path.join(DIST, norm);
  if (!fs.existsSync(src) || !fs.statSync(src).isFile()) {
    throw new Error("Missing file referenced by index.html: " + norm);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  copiedMap.set(norm, fs.statSync(dest).size);
}

function copyDirRel(dirRel, skipPrefixes, copiedMap) {
  const rootDir = path.join(ROOT, dirRel);
  if (!fs.existsSync(rootDir) || !fs.statSync(rootDir).isDirectory()) return;

  function walk(absDir, relDir) {
    const entries = fs.readdirSync(absDir, { withFileTypes: true });
    for (const entry of entries) {
      const rel = relDir ? relDir + "/" + entry.name : entry.name;
      if (skipPrefixes.some(p => rel === p || rel.startsWith(p + "/"))) continue;
      const abs = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        walk(abs, rel);
      } else if (entry.isFile()) {
        copyFileRel(rel, copiedMap);
      }
    }
  }

  walk(rootDir, dirRel.replace(/\\/g, "/"));
}

function buildSite() {
  if (!fs.existsSync(INDEX) || !fs.statSync(INDEX).isFile()) {
    throw new Error("Missing index.html at project root.");
  }

  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  const html = fs.readFileSync(INDEX, "utf8");
  const refs = collectIndexRefs(html);
  const copied = new Map();

  copyFileRel("index.html", copied);
  for (const rel of refs) {
    copyFileRel(rel, copied);
  }

  copyDirRel("assets", ["assets/ref"], copied);
  copyDirRel("audio", [], copied);

  let totalBytes = 0;
  for (const size of copied.values()) totalBytes += size;
  const mb = (totalBytes / (1024 * 1024)).toFixed(2);
  console.log("Built dist/: " + copied.size + " files, " + totalBytes + " bytes (" + mb + " MB)");
}

try {
  buildSite();
} catch (err) {
  console.error("build-site failed: " + err.message);
  process.exit(1);
}
