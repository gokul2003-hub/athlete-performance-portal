/**
 * Generates placeholder video poster PNGs (no dependencies beyond node:zlib).
 * Usage: node scripts/generate-posters.mjs
 */
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, "..", "public", "videos");

// CRC32 for PNG chunks
const crcTable = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function makePng(width, height, pixelFn) {
  const raw = Buffer.alloc(height * (1 + width * 3));
  let off = 0;
  for (let y = 0; y < height; y++) {
    raw[off++] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixelFn(x, y, width, height);
      raw[off++] = r;
      raw[off++] = g;
      raw[off++] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: truecolor
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const posters = {
  sprint: { base: [220, 87, 28], accent: [255, 176, 92], shape: "stripes" },
  jump: { base: [29, 78, 216], accent: [147, 197, 253], shape: "circle" },
  plank: { base: [21, 128, 61], accent: [187, 247, 208], shape: "grid" },
  agility: { base: [124, 58, 237], accent: [221, 214, 254], shape: "zigzag" },
};

function makePainter({ base, accent, shape }) {
  return (x, y, w, h) => {
    // vertical gradient
    const t = y / h;
    let r = Math.round(base[0] * (1 - t) + accent[0] * t * 0.35);
    let g = Math.round(base[1] * (1 - t) + accent[1] * t * 0.35);
    let b = Math.round(base[2] * (1 - t) + accent[2] * t * 0.35);
    const light = 0.85;
    let on = false;
    if (shape === "stripes") on = ((x + y) % 64) < 24;
    else if (shape === "circle") {
      const dx = x - w / 2;
      const dy = y - h / 2;
      on = Math.sqrt(dx * dx + dy * dy) < Math.min(w, h) * 0.32;
    } else if (shape === "grid") on = x % 48 < 3 || y % 48 < 3;
    else if (shape === "zigzag") on = Math.abs(((x % 80) - 40) - (y - h / 2) * 0.4) < 8;
    if (on) {
      r = Math.round(r * light + accent[0] * (1 - light));
      g = Math.round(g * light + accent[1] * (1 - light));
      b = Math.round(b * light + accent[2] * (1 - light));
    }
    return [r, g, b];
  };
}

mkdirSync(OUT, { recursive: true });
for (const [name, cfg] of Object.entries(posters)) {
  const png = makePng(640, 360, makePainter(cfg));
  const file = path.join(OUT, `poster-${name}.png`);
  writeFileSync(file, png);
  console.log(`wrote ${file} (${png.length} bytes)`);
}
