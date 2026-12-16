import fs from 'node:fs';
import sharp from 'sharp';

/**
 * Generates a 40x40 matrix of shade levels (0 = background/empty, 1..7 = face/foreground)
 * from profile/avatar.jpg using sharp.
 *
 * Supports optional `crop` overrides from config (`{ left, top, size }` in 0..1 fractions)
 * and defaults to a tight hair-to-chin portrait crop.
 */
export async function buildAvatarGrid(avatarPath, gridSize = 40, cropOverride = null) {
  if (!fs.existsSync(avatarPath)) {
    return Array.from({ length: gridSize }, () => Array(gridSize).fill(0));
  }

  const image = sharp(avatarPath);
  const meta = await image.metadata();
  const w = meta.width || 400;
  const h = meta.height || 400;
  const minDim = Math.min(w, h);

  // Tight hair-to-chin portrait crop
  const sizeFrac = cropOverride?.size ?? 0.54;
  const leftFrac = cropOverride?.left ?? 0.25;
  const topFrac = cropOverride?.top ?? 0.11;

  const cropSize = Math.max(40, Math.round(minDim * sizeFrac));
  const left = Math.max(0, Math.min(w - cropSize, Math.round(w * leftFrac)));
  const top = Math.max(0, Math.min(h - cropSize, Math.round(h * topFrac)));

  const { data } = await image
    .extract({ left, top, width: cropSize, height: cropSize })
    .resize(gridSize, gridSize, { fit: 'cover', kernel: sharp.kernel.lanczos3 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const pixels = [];
  for (let i = 0; i < gridSize * gridSize; i += 1) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];
    // Down-weight blue channel slightly so cool rim lighting doesn't speckle dark hair
    const lum = 0.42 * r + 0.48 * g + 0.10 * b;
    pixels.push({ r, g, b, lum });
  }

  // Detect whether outer corners are light or dark
  const cornerIdx = [
    0, 1, gridSize,
    gridSize - 1, gridSize - 2, 2 * gridSize - 1,
    (gridSize - 1) * gridSize,
    gridSize * gridSize - 1,
  ];
  const avgCornerLum = cornerIdx.reduce((s, idx) => s + pixels[idx].lum, 0) / cornerIdx.length;
  const isLightBg = avgCornerLum > 165;

  // Separate background from foreground head/neck
  const isBg = new Array(gridSize * gridSize).fill(false);
  const visited = new Uint8Array(gridSize * gridSize);
  const queue = [];

  const isBgPixel = (idx, x, y) => {
    const { r, g, b, lum } = pixels[idx];
    if (isLightBg) {
      return lum >= Math.max(178, avgCornerLum - 25);
    }

    // Protect warm skin tones and central head/face silhouette
    const isWarm = r >= b + 4 && lum > 55;
    if (isWarm) return false;

    const dx = (x - gridSize * 0.51) / (gridSize * 0.34);
    const dy = (y - gridSize * 0.49) / (gridSize * 0.41);
    if (dx * dx + dy * dy < 0.88) return false;

    // Outside the head ellipse: dark blue background / monitor / dark edges
    return (b > r + 10 && lum < 135) || lum < 48;
  };

  for (let y = 0; y < gridSize; y += 1) {
    for (let x = 0; x < gridSize; x += 1) {
      if (x === 0 || x === gridSize - 1 || y === 0 || y === gridSize - 1) {
        const idx = y * gridSize + x;
        if (isBgPixel(idx, x, y)) {
          visited[idx] = 1;
          isBg[idx] = true;
          queue.push([x, y]);
        }
      }
    }
  }

  while (queue.length > 0) {
    const [cx, cy] = queue.shift();
    for (const [nx, ny] of [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ]) {
      if (nx < 0 || ny < 0 || nx >= gridSize || ny >= gridSize) continue;
      const nIdx = ny * gridSize + nx;
      if (visited[nIdx]) continue;
      if (isBgPixel(nIdx, nx, ny)) {
        visited[nIdx] = 1;
        isBg[nIdx] = true;
        queue.push([nx, ny]);
      }
    }
  }

  // Despeckle stray isolated background/foreground pixels
  const cleanedBg = [...isBg];
  for (let y = 1; y < gridSize - 1; y += 1) {
    for (let x = 1; x < gridSize - 1; x += 1) {
      const idx = y * gridSize + x;
      let fgNeighbors = 0;
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ]) {
        if (!isBg[ny * gridSize + nx]) fgNeighbors += 1;
      }
      if (!isBg[idx] && fgNeighbors <= 1) cleanedBg[idx] = true;
      if (isBg[idx] && fgNeighbors >= 3) cleanedBg[idx] = false;
    }
  }

  // Contrast-normalize foreground luminance across 7 shades
  const fgLums = pixels
    .filter((_, idx) => !cleanedBg[idx])
    .map((p) => p.lum)
    .sort((a, b) => a - b);

  const minLum = fgLums.length ? fgLums[Math.floor(fgLums.length * 0.05)] : 15;
  const maxLum = fgLums.length ? fgLums[Math.floor(fgLums.length * 0.96)] : 225;
  const span = Math.max(25, maxLum - minLum);

  const grid = Array.from({ length: gridSize }, () => Array(gridSize).fill(0));
  for (let y = 0; y < gridSize; y += 1) {
    for (let x = 0; x < gridSize; x += 1) {
      const idx = y * gridSize + x;
      if (cleanedBg[idx]) {
        grid[y][x] = 0;
        continue;
      }
      const norm = Math.max(0, Math.min(1, (pixels[idx].lum - minLum) / span));
      const curved = Math.pow(norm, 0.92);
      // 1 = brightest skin highlight, 7 = darkest hair/brows/eyes
      grid[y][x] = Math.min(7, Math.max(1, 7 - Math.floor(curved * 6.99)));
    }
  }

  return grid;
}

/**
 * 7-shade palette for light and dark mode so the face always reads naturally as a face.
 * Index 0 = empty background square.
 * Index 1..7 = brightest highlight -> darkest shadow/hair.
 */
export function getAvatarShades(themeMode, palette = null) {
  if (Array.isArray(palette?.avatarShades) && palette.avatarShades.length === 8) {
    return palette.avatarShades;
  }
  if (themeMode === 'dark') {
    return ['#101633', '#82B8FF', '#589BFF', '#2E6BFF', '#2150D6', '#1B3BA6', '#162978', '#131E54'];
  }
  return ['#E5ECFC', '#D9E6FE', '#A6C4FC', '#6B96FA', '#2E6BFF', '#1E46C7', '#152E99', '#0D1C6E'];
}
