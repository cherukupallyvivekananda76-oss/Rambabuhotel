const sharp = require('sharp');

async function prepareHeroLogo() {
  const mask = Buffer.from(`<svg width="441" height="415" xmlns="http://www.w3.org/2000/svg"><path fill="white" d="M 80,207 C 75,118 120,25 219,22 C 311,18 359,83 361,179 L 360,193 C 390,187 419,195 421,219 L 420,262 Q 418,284 381,294 Q 367,371 300,393 Q 205,422 124,372 Q 105,354 90,350 Q 40,362 17,335 Q 3,313 7,266 Q 8,234 30,225 Z"/></svg>`);
  const alpha = await sharp(mask).blur(3).png().toBuffer();
  await sharp('public/assets/rambabu-telugu.png').ensureAlpha()
    .composite([{ input: alpha, blend: 'dest-in' }]).png()
    .toFile('public/assets/rambabu-hero-mark.png');
}

prepareHeroLogo().catch(error => { console.error(error); process.exitCode = 1; });
