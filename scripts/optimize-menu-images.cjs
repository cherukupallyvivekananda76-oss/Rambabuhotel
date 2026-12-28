const sharp = require("sharp");
const fs = require("node:fs/promises");
const path = require("node:path");

async function optimize() {
  const menu = await fs.readFile("src/lib/menu.ts", "utf8");
  const assets = [...new Set([...menu.matchAll(/\/assets\/([a-z0-9-]+)\.webp/g)].map((match) => match[1]))];
  for (const name of assets) {
    const base = path.join("public", "assets", name);
    const png = base + ".png";
    const source = await fs.access(png).then(() => png, () => base + ".webp");
    const large = source === png
      ? await sharp(source).resize({ width: 800, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer()
      : await fs.readFile(source);
    if (source === png) await fs.writeFile(base + ".webp", large);
    const small = await sharp(large).resize({ width: 480, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
    await fs.writeFile(base + "-480.webp", small);
  }
  await sharp("public/assets/hotel-verandah.png").resize({ width: 1600, withoutEnlargement: true })
    .webp({ quality: 82 }).toFile("public/assets/hotel-verandah.webp");
  console.log(`Optimized ${assets.length} menu images and the verandah background.`);
}

optimize().catch((error) => { console.error(error); process.exitCode = 1; });
