// Renders the app's home-screen icons into public/icons/ from one SVG: the
// ring mark from the top bar, in white on the royal-purple gradient.
//
//   node scripts/make-icons.mjs
//
// "any" icons are a rounded square. "maskable" icons are full-bleed with the
// ring inside the central safe zone, so Android can crop them to a circle or
// a squircle without clipping the mark.
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';

const OUT = 'public/icons';
mkdirSync(OUT, { recursive: true });

function svg({ rounded, ringScale }) {
  const r = 150 * ringScale;
  const stroke = 44 * ringScale;
  // A three-quarter arc from 12 o'clock clockwise round to 9 o'clock.
  const arc = `M256 ${256 - r} A${r} ${r} 0 1 1 ${256 - r} 256`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#5b2399"/>
      <stop offset="1" stop-color="#3d1163"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="url(#g)"/>
  <circle cx="256" cy="256" r="${r}" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="${stroke}"/>
  <path d="${arc}" fill="none" stroke="#ffffff" stroke-width="${stroke}" stroke-linecap="round"/>
</svg>`;
}

const variants = [
  { name: 'icon', rounded: true, ringScale: 1 },
  // Safe zone is the central 80% circle; a smaller ring stays well inside it.
  { name: 'maskable', rounded: false, ringScale: 0.78 },
];

for (const v of variants) {
  for (const size of [192, 512]) {
    await sharp(Buffer.from(svg(v))).resize(size, size).png().toFile(`${OUT}/${v.name}-${size}.png`);
  }
}
// The browser-tab icon and the Apple/legacy touch icon.
await sharp(Buffer.from(svg(variants[0]))).resize(64, 64).png().toFile('src/app/icon.png');
console.log('icons written');
