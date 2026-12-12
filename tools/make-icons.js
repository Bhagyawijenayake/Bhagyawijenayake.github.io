// Generates the app icons (PNG) without any extra libraries. Run: node tools/make-icons.js
const fs = require('fs'), path = require('path'), zlib = require('zlib');

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x / size, y / size);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const lerp = (a, b, t) => Math.round(a + (b - a) * t);
// full-bleed gradient (works as maskable) with a white wallet + green coin
function pixel(u, v) {
  const t = (u + v) / 2;
  let col = [lerp(0x6c, 0x8f, t), lerp(0x7c, 0x6c, t), 0xff, 255];
  // wallet body
  const inRect = (x0, y0, x1, y1, r) => {
    const cx = Math.max(x0 + r, Math.min(u, x1 - r)), cy = Math.max(y0 + r, Math.min(v, y1 - r));
    return (u - cx) ** 2 + (v - cy) ** 2 <= r * r && u >= x0 && u <= x1 && v >= y0 && v <= y1;
  };
  if (inRect(0.24, 0.32, 0.76, 0.72, 0.06)) col = [255, 255, 255, 255];
  if (inRect(0.24, 0.32, 0.76, 0.40, 0.04)) col = [0xdf, 0xe3, 0xff, 255];
  if (inRect(0.56, 0.47, 0.80, 0.59, 0.04)) col = [0xe9, 0xec, 0xff, 255];
  const d = Math.hypot(u - 0.64, v - 0.53);
  if (d < 0.035) col = [0x3d, 0xdc, 0x97, 255];
  return col;
}
const out = path.join(__dirname, '..', 'icons');
fs.mkdirSync(out, { recursive: true });
for (const s of [192, 512]) fs.writeFileSync(path.join(out, `icon-${s}.png`), png(s, pixel));
console.log('icons written to', out);
