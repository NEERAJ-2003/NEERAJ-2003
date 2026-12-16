import * as simpleIcons from 'simple-icons';

/**
 * Fallback 24x24 paths for brands not bundled in simple-icons v16+
 * (e.g. AWS S3, LinkedIn) or generic icons.
 */
const FALLBACK_ICONS = {
  amazons3: {
    mode: 'stroke',
    paths: [
      'M12 3L4 7.5v9L12 21l8-4.5v-9L12 3z',
      'M4 7.5L12 12l8-4.5',
      'M12 12v9',
    ],
  },
  linkedin: {
    mode: 'fill',
    paths: [
      'M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z',
    ],
  },
  globe: {
    mode: 'stroke',
    paths: [
      'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z',
      'M2 12h20',
      'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
    ],
  },
  code: {
    mode: 'stroke',
    paths: ['M8 6l-6 6 6 6', 'M16 6l6 6-6 6', 'M14 4l-4 16'],
  },
};

function slugToExportName(slug) {
  const clean = String(slug || '').replace(/[^a-zA-Z0-9]/g, '');
  if (!clean) return '';
  return 'si' + clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
}

/**
 * Returns SVG inner markup for a 24x24 icon colored with `color`.
 */
export function renderIconSvg(slug, color, size = 24) {
  const exportName = slugToExportName(slug);
  const si = exportName ? simpleIcons[exportName] : null;
  const scale = size / 24;

  if (si && si.path) {
    return `<g transform="scale(${scale.toFixed(4)})"><path d="${si.path}" fill="${color}"/></g>`;
  }

  const fb = FALLBACK_ICONS[slug] || FALLBACK_ICONS.code;
  if (fb.mode === 'fill') {
    const paths = fb.paths.map((d) => `<path d="${d}" fill="${color}"/>`).join('');
    return `<g transform="scale(${scale.toFixed(4)})">${paths}</g>`;
  }

  const paths = fb.paths
    .map(
      (d) =>
        `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
    )
    .join('');
  return `<g transform="scale(${scale.toFixed(4)})">${paths}</g>`;
}

/**
 * 5x7 pixel font for header square-grid name.
 */
const PIXEL_FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ' ': ['000', '000', '000', '000', '000', '000', '000'],
};

/**
 * Builds a 2D boolean matrix (rows x cols) for the pixel text, padded inside totalCols x 9.
 */
export function buildNameMatrix(text, totalCols = 41, totalRows = 9) {
  const upper = String(text || 'NEERAJ').toUpperCase().slice(0, 8);
  const glyphs = [...upper].map((ch) => PIXEL_FONT_5X7[ch] || PIXEL_FONT_5X7[' ']);
  const textWidth = glyphs.reduce((acc, g, idx) => acc + g[0].length + (idx > 0 ? 1 : 0), 0);
  const cols = Math.max(totalCols, textWidth + 2);
  const padLeft = Math.floor((cols - textWidth) / 2);
  const padTop = Math.floor((totalRows - 7) / 2);

  const grid = Array.from({ length: totalRows }, () => Array(cols).fill(false));
  let cursorX = padLeft;

  for (const glyph of glyphs) {
    const gw = glyph[0].length;
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < gw; c += 1) {
        if (glyph[r][c] === '1') {
          grid[padTop + r][cursorX + c] = true;
        }
      }
    }
    cursorX += gw + 1;
  }

  return { grid, rows: totalRows, cols };
}
