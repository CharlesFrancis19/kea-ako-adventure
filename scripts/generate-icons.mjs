#!/usr/bin/env node
/**
 * Generates all app icon PNGs from a tiny built-in rasteriser — no image
 * tools required. The artwork mirrors assets/icon.svg (Kiki the Kea with
 * a party hat on a sunny sky).
 *
 * Outputs:
 *   assets/icon-1024.png                     (master, opaque)
 *   android mipmaps: ic_launcher.png / ic_launcher_round.png (opaque)
 *   android mipmaps: ic_launcher_foreground.png (Kiki only, transparent,
 *                    for the adaptive icon)
 *   ios AppIcon.appiconset/*.png             (opaque)
 */
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/* ------------------------------ PNG encoder ----------------------------- */
const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePNG(rgba, size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    Buffer.from(rgba.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/* ------------------------------- rasteriser ----------------------------- */
function hex(hexStr) {
  const n = parseInt(hexStr.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function makeCanvas(size) {
  return { size, data: new Uint8Array(size * size * 4) };
}

function blend(cv, x, y, [r, g, b], alpha) {
  if (x < 0 || y < 0 || x >= cv.size || y >= cv.size) return;
  const i = (y * cv.size + x) * 4;
  const a = cv.data[i + 3] / 255;
  const outA = alpha + a * (1 - alpha);
  if (outA <= 0) return;
  cv.data[i] = Math.round((r * alpha + cv.data[i] * a * (1 - alpha)) / outA);
  cv.data[i + 1] = Math.round((g * alpha + cv.data[i + 1] * a * (1 - alpha)) / outA);
  cv.data[i + 2] = Math.round((b * alpha + cv.data[i + 2] * a * (1 - alpha)) / outA);
  cv.data[i + 3] = Math.round(outA * 255);
}

function eachPixel(cv, test, color, alpha = 1) {
  const [r, g, b] = typeof color === "string" ? hex(color) : color;
  for (let y = 0; y < cv.size; y++) {
    for (let x = 0; x < cv.size; x++) {
      if (test(x, y)) blend(cv, x, y, [r, g, b], alpha);
    }
  }
}

// All drawing happens in a 512x512 design space, scaled to the canvas.
function drawScene(size, { background = true, roundMask = false } = {}) {
  const cv = makeCanvas(size);
  const s = size / 512;
  const X = (v) => v * s;
  const ellipse = (cx, cy, rx, ry, rotDeg = 0) => {
    const rot = (rotDeg * Math.PI) / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    return (x, y) => {
      const dx = x - X(cx);
      const dy = y - X(cy);
      const lx = dx * cos + dy * sin;
      const ly = -dx * sin + dy * cos;
      return (lx * lx) / (X(rx) * X(rx)) + (ly * ly) / (X(ry) * X(ry)) <= 1;
    };
  };
  const circle = (cx, cy, r) => ellipse(cx, cy, r, r);
  const polygon = (pts) => (x, y) => {
    const px = x / s;
    const py = y / s;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
    return inside;
  };

  if (background) {
    // Sky gradient
    const top = hex("#6ec3f5");
    const bottom = hex("#cdeffb");
    for (let y = 0; y < size; y++) {
      const t = y / size;
      const row = [
        Math.round(top[0] + (bottom[0] - top[0]) * t),
        Math.round(top[1] + (bottom[1] - top[1]) * t),
        Math.round(top[2] + (bottom[2] - top[2]) * t),
      ];
      for (let x = 0; x < size; x++) blend(cv, x, y, row, 1);
    }
    eachPixel(cv, circle(424, 86, 42), "#ffd93b");
    eachPixel(cv, ellipse(110, 96, 64, 24), "#ffffff", 0.9);
    eachPixel(cv, ellipse(392, 150, 52, 19), "#ffffff", 0.85);
    eachPixel(cv, ellipse(256, 478, 230, 34), "#77b255");
  }

  // Kiki
  eachPixel(cv, ellipse(246, 330, 128, 104), "#5c8a3c"); // body
  eachPixel(cv, ellipse(262, 356, 82, 66), "#93c06f"); // belly
  eachPixel(cv, ellipse(222, 338, 46, 74, -14), "#476e2c"); // wing
  eachPixel(cv, ellipse(230, 352, 30, 54, -14), "#e8762d"); // underwing
  eachPixel(cv, circle(322, 206, 66), "#6fa04a"); // head
  eachPixel(cv, circle(342, 222, 32), "#93c06f", 0.85); // cheek
  eachPixel(cv, polygon([[366, 182], [452, 202], [458, 218], [372, 216]]), "#4a4a4a");
  eachPixel(cv, polygon([[370, 218], [438, 222], [428, 238], [372, 234]]), "#666666");
  eachPixel(cv, circle(338, 192, 17), "#ffffff");
  eachPixel(cv, circle(343, 192, 9), "#1a1a1a");
  eachPixel(cv, circle(347, 188, 3.5), "#ffffff");
  eachPixel(cv, polygon([[292, 152], [346, 152], [318, 84]]), "#ff5d8f"); // party hat
  eachPixel(cv, polygon([[303, 118], [334, 118], [318, 92]]), "#ffd93b");
  eachPixel(cv, circle(318, 80, 13), "#ffd93b");

  if (roundMask) {
    const c = size / 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - c;
        const dy = y - c;
        if (dx * dx + dy * dy > c * c) cv.data[(y * size + x) * 4 + 3] = 0;
      }
    }
  }
  return encodePNG(cv.data, size);
}

/* -------------------------------- outputs ------------------------------- */
function write(path, buf) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, buf);
  console.log("wrote", path.replace(root, "."), buf.length, "bytes");
}

write(join(root, "assets/icon-1024.png"), drawScene(1024));

const androidRes = join(root, "android/app/src/main/res");
for (const [dpi, px] of [["mdpi", 48], ["hdpi", 72], ["xhdpi", 96], ["xxhdpi", 144], ["xxxhdpi", 192]]) {
  write(join(androidRes, `mipmap-${dpi}/ic_launcher.png`), drawScene(px));
  write(join(androidRes, `mipmap-${dpi}/ic_launcher_round.png`), drawScene(px, { roundMask: true }));
}
for (const [dpi, px] of [["mdpi", 108], ["hdpi", 162], ["xhdpi", 216], ["xxhdpi", 324], ["xxxhdpi", 432]]) {
  write(
    join(androidRes, `mipmap-${dpi}/ic_launcher_foreground.png`),
    drawScene(px, { background: false }),
  );
}

const iosSet = join(root, "ios/App/App/Assets.xcassets/AppIcon.appiconset");
const iosIcons = [
  ["icon-20@2x.png", 40], ["icon-20@3x.png", 60],
  ["icon-29@2x.png", 58], ["icon-29@3x.png", 87],
  ["icon-40@2x.png", 80], ["icon-40@3x.png", 120],
  ["icon-60@2x.png", 120], ["icon-60@3x.png", 180],
  ["icon-76@2x.png", 152], ["icon-83.5@2x.png", 167],
  ["icon-1024.png", 1024],
];
for (const [name, px] of iosIcons) write(join(iosSet, name), drawScene(px));

const contents = {
  images: [
    ...iosIcons.slice(0, 2).map(([f]) => ({ filename: f, idiom: "iphone", scale: f.includes("2x") ? "2x" : "3x", size: "20x20" })),
    ...iosIcons.slice(2, 4).map(([f]) => ({ filename: f, idiom: "iphone", scale: f.includes("2x") ? "2x" : "3x", size: "29x29" })),
    ...iosIcons.slice(4, 6).map(([f]) => ({ filename: f, idiom: "iphone", scale: f.includes("2x") ? "2x" : "3x", size: "40x40" })),
    ...iosIcons.slice(6, 8).map(([f]) => ({ filename: f, idiom: "iphone", scale: f.includes("2x") ? "2x" : "3x", size: "60x60" })),
    { filename: "icon-76@2x.png", idiom: "ipad", scale: "2x", size: "76x76" },
    { filename: "icon-83.5@2x.png", idiom: "ipad", scale: "2x", size: "83.5x83.5" },
    { filename: "icon-1024.png", idiom: "ios-marketing", scale: "1x", size: "1024x1024" },
  ],
  info: { author: "xcode", version: 1 },
};
writeFileSync(join(iosSet, "Contents.json"), JSON.stringify(contents, null, 2) + "\n");
console.log("wrote Contents.json");
