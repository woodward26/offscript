import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const projectFile = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const source = await readFile(projectFile("public/icon-master.svg"));
const outputs = [
  [192, "icon-192.png"],
  [512, "icon-512.png"],
  [180, "apple-touch-icon.png"],
];

for (const [size, file] of outputs) {
  await sharp(source, { density: 512 })
    .resize(size, size, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .flatten({ background: "#120E1E" })
    .toColorspace("srgb")
    .png({
      compressionLevel: 9,
      adaptiveFiltering: false,
      palette: false,
    })
    .toFile(projectFile(`public/${file}`));
}
