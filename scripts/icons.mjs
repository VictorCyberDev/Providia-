import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";
const svg = readFileSync("design/app-icon.svg");
// "any" icons: rounded tile; "maskable": full-bleed (safe zone respected by 96px inset)
const rounded = Buffer.from(svg.toString().replace('<rect width="512" height="512" fill="#0A7A5A"/>', '<rect width="512" height="512" rx="112" fill="#0A7A5A"/>'));
for (const s of [192, 512]) {
  await sharp(rounded).resize(s, s).png().toFile(`public/icons/icon-${s}.png`);
  await sharp(svg).resize(s, s).png().toFile(`public/icons/maskable-${s}.png`);
}
await sharp(svg).resize(180, 180).png().toFile("public/icons/apple-touch-icon.png");
await sharp(rounded).resize(32, 32).png().toFile("public/icons/favicon-32.png");
// Google Search shows a site icon only if it's square and a multiple of 48 px: 48, 96 and favicon.ico.
for (const s of [48, 96]) await sharp(rounded).resize(s, s).png().toFile(`public/icons/favicon-${s}.png`);
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((s) => sharp(rounded).resize(s, s).png().toBuffer()));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(0, 0);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const e = 6 + 16 * i;
  head.writeUInt8(s, e);
  head.writeUInt8(s, e + 1);
  head.writeUInt16LE(1, e + 4);
  head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(pngs[i].length, e + 8);
  head.writeUInt32LE(offset, e + 12);
  offset += pngs[i].length;
});
writeFileSync("src/app/favicon.ico", Buffer.concat([head, ...pngs]));
writeFileSync("src/app/icon.svg", readFileSync("design/logo-mark.svg"));
console.log("icons ok");
