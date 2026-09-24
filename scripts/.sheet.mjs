import sharp from "sharp";
import { readdirSync } from "node:fs";
const [dir, filter, per = "4"] = process.argv.slice(2);
const fs = readdirSync(dir).filter((f) => f.includes(filter) && !f.startsWith("_")).sort();
const P = Number(per);
for (let i = 0; i < fs.length; i += P) {
  const group = fs.slice(i, i + P);
  const w = filter.includes("desktop") ? 720 : 390, h = filter.includes("desktop") ? 450 : 844;
  const imgs = await Promise.all(group.map((f) => sharp(`${dir}/${f}`).resize(w, h).toBuffer()));
  await sharp({ create: { width: P * (w + 10), height: h, channels: 3, background: "#888" } })
    .composite(imgs.map((b, j) => ({ input: b, left: j * (w + 10), top: 0 })))
    .png().toFile(`${dir}/_sheet-${filter}-${String(i / P).padStart(2, "0")}.png`);
  console.log(`${dir}/_sheet-${filter}-${String(i / P).padStart(2, "0")}.png`, group.join(" | "));
}
