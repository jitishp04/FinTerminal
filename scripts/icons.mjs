// Draws the installed app's icons (src/app/manifest.ts) from the logo, src/app/icon.svg: `node scripts/icons.mjs`.

import sharp from "sharp"; // comes with Next.js

for (const size of [192, 512]) {
  await sharp("src/app/icon.svg", { density: (72 * size) / 32 }).resize(size, size).png().toFile(`public/icon-${size}.png`);
}
