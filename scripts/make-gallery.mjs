// Rebuilds design/index.html — a gallery of every rendered slide.
// Usage: node scripts/make-gallery.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DESIGN = path.join(ROOT, "design");

const groups = fs
  .readdirSync(DESIGN, { withFileTypes: true })
  .filter((d) => d.isDirectory() && /^carousel-/.test(d.name))
  .sort()
  .map((d) => {
    const slides = fs
      .readdirSync(path.join(DESIGN, d.name))
      .filter((f) => f.endsWith(".png"))
      .sort();
    return { name: d.name, slides };
  });

const cards = groups
  .map((g) => {
    const items = g.slides
      .map(
        (s, i) => `
      <figure>
        <img loading="lazy" src="${g.name}/${s}" alt="${s}">
        <figcaption>${i + 1}. ${s.replace(".png", "")}</figcaption>
      </figure>`
      )
      .join("");
    return `
    <section>
      <h2>${g.name} <span>(${g.slides.length} слайдов)</span></h2>
      <div class="row">${items}</div>
    </section>`;
  })
  .join("");

const html = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>Protein — carousels preview</title>
<style>
  body{margin:0;padding:24px;background:#0e0f14;color:#e8ecf5;font-family:Arial,sans-serif}
  h1{font-size:20px;margin:8px 0 24px}
  h2{font-size:16px;text-transform:uppercase;letter-spacing:.06em;color:#ffd23f}
  h2 span{color:#7b8294;font-weight:400}
  .row{display:flex;gap:16px;overflow-x:auto;padding:12px 0 28px}
  figure{margin:0;flex:0 0 auto}
  img{height:340px;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
  figcaption{font-size:12px;color:#9aa1b2;margin-top:8px;text-align:center}
</style></head><body>
<h1>Протеин — карусели для карточки товара (превью)</h1>
${cards}
</body></html>`;

fs.writeFileSync(path.join(DESIGN, "index.html"), html);
console.log(`Gallery written: ${groups.map((g) => `${g.name}=${g.slides.length}`).join(", ")}`);
