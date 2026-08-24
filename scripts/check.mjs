// Slide self-checks (no vision needed — deterministic verification):
//  1. Font coverage: every text glyph must exist in the fonts declared by the slide
//     (catches tofu / "hieroglyphs"). Precise checks: <!-- check:Family:weight:text -->
//  2. Output PNG: correct size, not blank, content present in grid regions.
// Usage: node scripts/check.mjs <html files...>
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire("file:///home/user/tools/");
const fontkit = require("fontkit");
const { PNG } = require("pngjs");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const decodeEntities = (s) =>
  s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"');

const cssUnescape = (s) => s.replace(/\\\"/g, '"').replace(/\\'/g, "'");

// Collect @font-face rules from the HTML itself and any linked .css files.
function parseFaces(html, file) {
  const faces = [];
  const docs = [{ text: html, dir: path.dirname(file) }];
  for (const m of html.matchAll(/<link[^>]+rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g)) {
    const href = path.resolve(docs[0].dir, m[1]);
    if (fs.existsSync(href)) docs.push({ text: fs.readFileSync(href, "utf8"), dir: path.dirname(href) });
  }
  for (const doc of docs) {
    for (const m of doc.text.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
      const body = m[1];
      const fam = cssUnescape(
        (body.match(/font-family\s*:\s*"([^"]+)"/) || body.match(/font-family\s*:\s*([^;]+);/))?.[1]?.trim() || ""
      );
      const srcM = body.match(/src\s*:\s*url\(["']?([^"')]+)["']?\)/);
      const weight = body.match(/font-weight\s*:\s*(\d+)/)?.[1] || "400";
      const style = body.match(/font-style\s*:\s*(normal|italic)/)?.[1] || "normal";
      if (fam && srcM) {
        let src = srcM[1];
        if (src.startsWith("file://")) src = src.slice("file://".length);
        else if (/^https?:/.test(src)) src = null;
        else src = path.resolve(doc.dir, src);
        if (src) faces.push({ family: fam, weight, style, src });
      }
    }
  }
  return faces;
}

// Extract visible text nodes: strip styles, scripts, comments, then tags.
function textNodes(html) {
  const cleaned = html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const out = [];
  const re = /<[^>]*>|([^<]+)/g;
  let m;
  while ((m = re.exec(cleaned))) {
    if (m[1]) {
      const t = decodeEntities(m[1].trim());
      if (t.length) out.push(t);
    }
  }
  return out;
}

let allOk = true;

for (const arg of process.argv.slice(2)) {
  const file = path.resolve(ROOT, arg);
  const html = fs.readFileSync(file, "utf8");
  const faces = parseFaces(html, file);
  const cache = new Map();
  const load = (src) => {
    if (!cache.has(src)) cache.set(src, fontkit.openSync(src));
    return cache.get(src);
  };

  console.log(`\n=== ${path.relative(ROOT, file)} (${faces.length} fonts)`);

  // Precise per-declaration checks: <!-- check:Family:weight:text -->
  const checkRe = /<!--\s*check:([^:>]+):([^:>]+):([^>]*?)-->/g;
  let cm;
  while ((cm = checkRe.exec(html))) {
    const fam = cm[1].trim();
    const weight = cm[2].trim();
    const text = decodeEntities(cm[3].trim());
    const faceGroup = faces.filter((f) => f.family.toLowerCase() === fam.toLowerCase() && f.weight === weight);
    if (!faceGroup.length) {
      console.error(`  [FAIL] check "${fam} ${weight}" — font face not found`);
      allOk = false;
      continue;
    }
    const fontsOf = faceGroup.map((f) => load(f.src));
    const missing = [...new Set([...text])]
      .map((c) => c.codePointAt(0))
      .filter((cp) => !fontsOf.some((f) => f.hasGlyphForCodePoint(cp)));
    if (missing.length) {
      console.error(
        `  [FAIL] ${fam} ${weight} missing glyphs: ${missing.map((cp) => `U+${cp.toString(16)} ${String.fromCodePoint(cp)}`).join(", ")}`
      );
      allOk = false;
    } else {
      console.log(`  [ok] ${fam} ${weight}: "${text.slice(0, 70)}"`);
    }
  }

  // Union safety net: every visible text glyph must be covered by >=1 declared font.
  const fonts = faces.map((f) => load(f.src));
  const union = new Set();
  for (const f of fonts) {
    if (f.characterSet) for (const cp of f.characterSet) union.add(cp);
    else {
      for (let cp = 0x20; cp < 0x500; cp++) if (f.hasGlyphForCodePoint(cp)) union.add(cp);
    }
  }
  const bad = [];
  for (const node of textNodes(html)) {
    for (const ch of node) {
      const cp = ch.codePointAt(0);
      if (cp === 0x2002) continue; // hair space used as spacing
      if (!union.has(cp) && !bad.includes(cp)) bad.push(cp);
    }
  }
  if (bad.length) {
    console.error(`  [FAIL] glyphs not covered by any font: ${bad.map((cp) => `U+${cp.toString(16)} ${String.fromCodePoint(cp)}`).join(", ")}`);
    allOk = false;
  } else console.log(`  [ok] union coverage of all visible text`);

  // PNG sanity.
  const pngPath = file.replace(/\.html?$/, ".png");
  if (fs.existsSync(pngPath)) {
    const png = PNG.sync.read(fs.readFileSync(pngPath));
    const w = Number(html.match(/data-slide-width="(\d+)"/)?.[1] || 1080);
    const h = Number(html.match(/data-slide-height="(\d+)"/)?.[1] || 1350);
    if (png.width !== w || png.height !== h) {
      console.error(`  [FAIL] PNG size ${png.width}x${png.height}, expected ${w}x${h}`);
      allOk = false;
    } else {
      const grid = Array.from({ length: 9 }, () => []);
      for (let y = 0; y < png.height; y++)
        for (let x = 0; x < png.width; x++) {
          const i = (y * png.width + x) * 4;
          const lum = 0.299 * png.data[i] + 0.587 * png.data[i + 1] + 0.114 * png.data[i + 2];
          const gy = Math.min(2, Math.floor((y / png.height) * 3));
          const gx = Math.min(2, Math.floor((x / png.width) * 3));
          grid[gy * 3 + gx].push(lum);
        }
      const stats = grid.map((a) => {
        const mean = a.reduce((s, v) => s + v, 0) / a.length;
        const sd = Math.sqrt(a.reduce((s, v) => s + (v - mean) ** 2, 0) / a.length);
        return `${mean.toFixed(0)}/${sd.toFixed(1)}`;
      });
      console.log(`  [ok] PNG ${png.width}x${png.height}; grid mean/sd: ${stats.join("  ")}`);
      const flat = stats.filter((s) => Number(s.split("/")[1]) < 1.5).length;
      if (flat > 7) {
        console.error(`  [FAIL] image looks blank/flat (${flat}/9 regions)`);
        allOk = false;
      }
    }
  } else {
    console.error(`  [FAIL] PNG not found: ${path.relative(ROOT, pngPath)}`);
    allOk = false;
  }
}

console.log(allOk ? "\nALL CHECKS PASSED" : "\nCHECKS FAILED");
process.exit(allOk ? 0 : 1);
