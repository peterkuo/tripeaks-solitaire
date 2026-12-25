import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

function roundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - (hw - r);
  const dy = Math.abs(py - cy) - (hh - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function renderPNG(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  const bg = [0x2c, 0x4e, 0x41];
  const bgDark = [0x1c, 0x35, 0x2c];
  const ivory = [0xfb, 0xf9, 0xf4];
  const gold = [0xe2, 0xbb, 0x58];
  const cream = [0xe8, 0xe1, 0xd0];
  const border = [0xbe, 0xb2, 0x9c];
  const red = [0xb8, 0x32, 0x27];
  const ink = [0x22, 0x20, 0x1d];

  // Minimalist 3 golden-apex mountain peaks + crisp foreground cards
  const peaks = [
    { cx: 0.24, top: 0.26, bot: 0.72, hw: 0.22 },
    { cx: 0.50, top: 0.17, bot: 0.74, hw: 0.25 },
    { cx: 0.76, top: 0.26, bot: 0.72, hw: 0.22 }
  ];

  const cards = [
    { cx: 0.24, cy: 0.62, hw: 0.12, hh: 0.16, fill: ivory, suit: 'diamond' },
    { cx: 0.50, cy: 0.58, hw: 0.13, hh: 0.17, fill: gold, suit: 'heart' },
    { cx: 0.76, cy: 0.62, hw: 0.12, hh: 0.16, fill: cream, suit: 'spade' }
  ];

  const ss = 2;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let rAcc = 0, gAcc = 0, bAcc = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = (x + (sx + 0.5) / ss) / size;
          const v = (y + (sy + 0.5) / ss) / size;
          const rad = Math.hypot(u - 0.5, v - 0.5);
          const t = Math.min(1, rad / 0.75);
          let col = [
            bg[0] + (bgDark[0] - bg[0]) * t * 0.65,
            bg[1] + (bgDark[1] - bg[1]) * t * 0.65,
            bg[2] + (bgDark[2] - bg[2]) * t * 0.65
          ];

          // Three sunlit triangular silhouettes
          for (const pk of peaks) {
            if (v >= pk.top && v <= pk.bot) {
              const span = ((v - pk.top) / (pk.bot - pk.top)) * pk.hw;
              if (Math.abs(u - pk.cx) <= span) {
                const cap = v < pk.top + 0.11;
                col = cap ? [0xf0, 0xd4, 0x82] : [col[0] + 18, col[1] + 24, col[2] + 18];
              }
            }
          }

          for (const c of cards) {
            const dSh = roundedRect(u - 0.01, v - 0.014, c.cx, c.cy, c.hw, c.hh, 0.025);
            if (dSh < 0 && roundedRect(u, v, c.cx, c.cy, c.hw, c.hh, 0.025) >= 0) {
              col = [col[0] * 0.56, col[1] * 0.56, col[2] * 0.56];
            }
            const d = roundedRect(u, v, c.cx, c.cy, c.hw, c.hh, 0.025);
            if (d < 0) {
              col = d > -0.01 ? border : c.fill;
              if (c.suit === 'diamond') {
                const dm = Math.abs(u - c.cx) + Math.abs(v - c.cy);
                if (dm < 0.05) col = red;
              } else if (c.suit === 'heart') {
                const d1 = Math.hypot(u - (c.cx - 0.026), v - (c.cy - 0.018));
                const d2 = Math.hypot(u - (c.cx + 0.026), v - (c.cy - 0.018));
                const tip = v > c.cy - 0.01 && v < c.cy + 0.056 && Math.abs(u - c.cx) < (c.cy + 0.056 - v) * 0.92;
                if (d1 < 0.031 || d2 < 0.031 || tip) col = red;
              } else if (c.suit === 'spade') {
                const dm = Math.abs(u - c.cx) * 1.15 + Math.abs(v - (c.cy - 0.01));
                const stem = Math.abs(u - c.cx) < 0.016 && v >= c.cy + 0.01 && v < c.cy + 0.056;
                if (dm < 0.048 || stem) col = ink;
              }
            }
          }
          rAcc += col[0]; gAcc += col[1]; bAcc += col[2];
        }
      }
      const off = y * (size * 3 + 1) + 1 + x * 3;
      raw[off] = Math.min(255, Math.round(rAcc / (ss * ss)));
      raw[off + 1] = Math.min(255, Math.round(gAcc / (ss * ss)));
      raw[off + 2] = Math.min(255, Math.round(bAcc / (ss * ss)));
    }
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(size), u32(size), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) writeFileSync(`icons/app-${n}.png`, renderPNG(n));
console.log('Generated tripeaks-solitaire icons: 180, 192, 512');
