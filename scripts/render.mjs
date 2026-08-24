// Batch slide renderer: HTML (1080x1350 design) -> PNG
// Usage: node scripts/render.mjs <html-file> [more html files...]
// Output: PNG written next to each HTML with the same basename.
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire("file:///home/user/tools/");
const puppeteer = require("puppeteer-core");
const chromium = require("@sparticuz/chromium").default;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TOOLS = "/home/user/tools";

process.env.LD_LIBRARY_PATH = `${TOOLS}/aldeb/lib:${process.env.LD_LIBRARY_PATH || ""}`;
chromium.setGraphicsMode = false;

const files = process.argv.slice(2).map((f) => path.resolve(ROOT, f));
if (!files.length) {
  console.error("Usage: node scripts/render.mjs <html file(s)>");
  process.exit(1);
}

const browser = await puppeteer.launch({
  args: chromium.args,
  executablePath: await chromium.executablePath(),
  headless: "shell",
});

let failed = 0;
for (const file of files) {
  const out = file.replace(/\.html?$/, ".png");
  try {
    const page = await browser.newPage();
    const html = fs.readFileSync(file, "utf8");
    const w = Number(html.match(/data-slide-width="(\d+)"/)?.[1] || 1080);
    const h = Number(html.match(/data-slide-height="(\d+)"/)?.[1] || 1350);
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    await page.goto("file://" + file, { waitUntil: "load" });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((r) => setTimeout(r, 300));
    });
    // Geometry check: absolutely positioned elements must stay inside the slide.
    // Decorative background layers are allowlisted by class.
    const overflow = await page.evaluate(() => {
      const allow = ["bg", "photo", "vignette", "glow", "blob", "blob1", "blob2", "diag", "diag2", "grid-lines", "stripes", "rule"];
      const bad = [];
      const vw = window.innerWidth, vh = window.innerHeight;
      for (const el of document.querySelectorAll("body *")) {
        const cs = getComputedStyle(el);
        if (cs.position !== "absolute" && cs.position !== "fixed") continue;
        const cls = (el.className || "").toString().split(/\s+/);
        if (cls.some((c) => allow.includes(c))) continue;
        const r = el.getBoundingClientRect();
        if (r.bottom > vh + 1 || r.right > vw + 1 || r.top < -1 || r.left < -1) {
          bad.push(`${el.tagName.toLowerCase()}.${cls[0] || ""} rect=${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}`);
        }
      }
      return bad;
    });
    if (overflow.length) {
      console.error(`  GEOMETRY OVERFLOW in ${path.relative(ROOT, file)}:`);
      for (const o of overflow) console.error(`    ${o}`);
    }
    await page.screenshot({ path: out });
    await page.close();
    console.log(`OK  ${path.relative(ROOT, file)} -> ${path.relative(ROOT, out)} (${w}x${h})`);
  } catch (e) {
    failed++;
    console.error(`ERR ${path.relative(ROOT, file)}: ${e.message.split("\n")[0]}`);
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
