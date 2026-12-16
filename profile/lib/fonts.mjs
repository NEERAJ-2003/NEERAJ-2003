import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import subsetFont from 'subset-font';

const require = createRequire(import.meta.url);
const FONTS_DIR = path.dirname(require.resolve('@fontsource/jetbrains-mono/package.json'));

let regularFontPromise;
let boldFontPromise;

async function loadFonts() {
  if (!regularFontPromise) {
    regularFontPromise = fs.readFile(
      path.join(FONTS_DIR, 'files', 'jetbrains-mono-latin-400-normal.woff2')
    );
  }
  if (!boldFontPromise) {
    boldFontPromise = fs.readFile(
      path.join(FONTS_DIR, 'files', 'jetbrains-mono-latin-700-normal.woff2')
    );
  }
  const [regular, bold] = await Promise.all([regularFontPromise, boldFontPromise]);
  return { regular, bold };
}

/**
 * Subsets JetBrains Mono (400 & optionally 700) to the exact characters used by a card,
 * returning CSS @font-face rules with base64 woff2 data URIs.
 */
export async function buildEmbeddedFontCss(cardText, { includeBold = true } = {}) {
  const uniqueChars = [...new Set(String(cardText || ' '))].join('');
  const { regular, bold } = await loadFonts();

  const regularSub = await subsetFont(regular, uniqueChars, { targetFormat: 'woff2' });
  let css = `
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 400;
  src: url('data:font/woff2;base64,${regularSub.toString('base64')}') format('woff2');
}`;

  if (includeBold) {
    const boldSub = await subsetFont(bold, uniqueChars, { targetFormat: 'woff2' });
    css += `
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 700;
  src: url('data:font/woff2;base64,${boldSub.toString('base64')}') format('woff2');
}`;
  }

  return css;
}
