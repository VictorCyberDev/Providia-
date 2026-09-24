import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";
const svg = readFileSync("design/app-icon.svg");
// "any" icons: rounded tile; "maskable": full-bleed (safe zone respected by 96px inset)
const rounded = Buffer.from(svg.toString().replace('<rect width="512" height="512" fill="url(#g)"/>', '<rect width="512" height="512" rx="112" fill="url(#g)"/>'));
for (const s of [192, 512]) {
  await sharp(rounded).resize(s, s).png().toFile(`public/icons/icon-${s}.png`);
  await sharp(svg).resize(s, s).png().toFile(`public/icons/maskable-${s}.png`);
}
await sharp(svg).resize(180, 180).png().toFile("public/icons/apple-touch-icon.png");
await sharp(rounded).resize(32, 32).png().toFile("public/icons/favicon-32.png");
writeFileSync("src/app/icon.svg", readFileSync("design/logo-mark.svg"));
console.log("icons ok");
