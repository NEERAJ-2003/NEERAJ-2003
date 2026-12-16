import fs from 'node:fs';
import sharp from 'sharp';

/**
 * Generates a 40x40 matrix of shade levels (0 = background/empty, 1..7 = face/foreground)
 * from profile/avatar.jpg using sharp.
 *
 * Works cleanly with both plain light-background headshots and dark-background portraits.
 */
export async function buildAvatarGrid(avatarPath, gridSize = 40) {
  if (!fs.existsSync(avatarPath)) {
    return Array.from({ length: gridSize }, () => Array(gridSize).fill(0));
  }

  const image = sharp(avatarPath);
  const meta = await image.metadata();
  const w = meta.width || 400;
  const h = meta.height || 400;

  // Tighter crop focused on hair-to-chin / upper torso portrait area
  const cropSize = Math.round(Math.min(w, h) * 0.72);
  const left = Math.max(0, Math.round((w - cropSize) * 0.5));
  const top = Math.max(0, Math.round((h - cropSize) * 0.18));

  const { data } = await image
    .extract({
      left,
      top,
      width: Math.min(cropSize, w - left),
      height: Math.min(cropSize, h - top),
    })
    .resize(gridSize, gridSize, { fit: 'cover' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const pixels = [];
  for (let i = 0; i < gridSize * gridSize; i += 1) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    pixels.push({ r, g, b, lum });
  }

  // Sample border corners to determine whether the photo has a light or dark background
  const borderIndices = [];
  for (let y = 0; y < gridSize; y += 1) {
    for (let x = 0; x < gridSize; x += 1) {
      if (x <= 1 || x >= gridSize - 2 || y <= 1) {
        borderIndices.push(y * gridSize + x);
      }
    }
  }
  const avgBorderLum =
    borderIndices.reduce((acc, idx) => acc + pixels[idx].lum, 0) / borderIndices.length;
  const isLightBg = avgBorderLum > 165;

  // Flood-fill / detect background from top & side borders
  const isBg = new Array(gridSize * gridSize).fill(false);
  if (isLightBg) {
    const threshold = Math.max(180, avgBorderLum - 28);
    for (let i = 0; i < pixels.length; i += 1) {
      if (pixels[i].lum >= threshold) isBg[i] = true;
    }
  } else {
    // Dark/colored background: flood-fill from top/left/right border pixels that stay dark or cool-blue
    const queue = [];
    const visited = new Uint8Array(gridSize * gridSize);
    const isBgCandidate = (idx, x, y) => {
      const { r, g, b, lum } = pixels[idx];
      // Protect center face ellipse from accidental flood
      const dx = (x - gridSize * 0.5) / (gridSize * 0.28);
      const dy = (y - gridSize * 0.45) / (gridSize * 0.34);
      if (dx * dx + dy * dy < 0.72) return false;
      const isCoolDark = b > r + 8 && lum < 120;
      const isVeryDark = lum < 52;
      return isCoolDark || isVeryDark;
    };

    for (let y = 0; y < gridSize; y += 1) {
      for (let x = 0; x < gridSize; x += 1) {
        if (x === 0 || x === gridSize - 1 || y === 0) {
          const idx = y * gridSize + x;
          if (isBgCandidate(idx, x, y)) {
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
        if (isBgCandidate(nIdx, nx, ny)) {
          visited[nIdx] = 1;
          isBg[nIdx] = true;
          queue.push([nx, ny]);
        }
      }
    }
  }

  // Compute foreground luminance percentiles for crisp 7-shade quantization
  const fgLums = pixels
    .filter((_, idx) => !isBg[idx])
    .map((p) => p.lum)
    .sort((a, b) => a - b);

  const minLum = fgLums.length ? fgLums[Math.floor(fgLums.length * 0.04)] : 20;
  const maxLum = fgLums.length ? fgLums[Math.floor(fgLums.length * 0.96)] : 230;
  const span = Math.max(20, maxLum - minLum);

  const grid = Array.from({ length: gridSize }, () => Array(gridSize).fill(0));
  for (let y = 0; y < gridSize; y += 1) {
    for (let x = 0; x < gridSize; x += 1) {
      const idx = y * gridSize + x;
      if (isBg[idx]) {
        grid[y][x] = 0;
        continue;
      }
      // Normalized brightness: 0 = darkest (hair/shadows), 1 = brightest (skin highlights)
      const norm = Math.max(0, Math.min(1, (pixels[idx].lum - minLum) / span));
      // Quantize to 1..7 (1 = brightest highlight, 7 = darkest shadow/hair)
      const shade = Math.min(7, Math.max(1, 7 - Math.floor(norm * 6.99)));
      grid[y][x] = shade;
    }
  }

  return grid;
}

/**
 * 7-shade palette for light and dark mode so the face flips naturally between themes:
 * - Light mode: shade 1 (highlights) is faint warm blush, shade 7 (hair/eyes) is deep crimson.
 * - Dark mode: shade 1 (highlights) is bright glowing red-pink, shade 7 (hair/shadows) is deep dark maroon.
 * Wait — actually in dark mode, bright skin = brighter red squares and dark hair = darker squares!
 * And in light mode, dark hair = darker red squares and bright skin = lighter red squares!
 * Both read like a natural monochrome red portrait!
 */
export function getAvatarShades(themeMode) {
  if (themeMode === 'dark') {
    // 0 = empty bg, 1 = brightest skin highlight -> 7 = darkest hair/shadow
    return ['#24100F', '#FF8588', '#FF5A5E', '#E1141A', '#B51117', '#860F14', '#5A0D12', '#3B0B0E'];
  }
  // Light mode: 0 = empty bg, 1 = brightest skin highlight -> 7 = darkest hair/shadow
  return ['#F1E2DD', '#F9DBD6', '#F4B6AE', '#EC867D', '#E1141A', '#BA1015', '#920C10', '#5E070A'];
}
