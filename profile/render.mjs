import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { buildAvatarGrid, getAvatarShades } from './lib/avatar.mjs';
import { buildEmbeddedFontCss } from './lib/fonts.mjs';
import { buildNameMatrix, renderIconSvg } from './lib/icons.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'profile', 'config.json');
const AVATAR_PATH = path.join(ROOT, 'profile', 'avatar.jpg');
const DATA_PATH = path.join(ROOT, 'profile', 'data', 'github.json');
const CARDS_DIR = path.join(ROOT, 'profile', 'cards');
const README_PATH = path.join(ROOT, 'README.md');

const LOOP_SECONDS = 12;

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function shortHash(text) {
  return crypto.createHash('sha1').update(String(text)).digest('hex').slice(0, 7);
}

function seededRand(seed) {
  let x = (seed ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function wrapText(text, maxChars, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/);
  const lines = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length > maxChars - 1 ? last.slice(0, maxChars - 1) + '…' : last + '…';
  }
  return lines;
}

function formatDateRange(start, end) {
  if (!start || !end) return '—';
  const fmt = (iso) => {
    const d = new Date(iso + 'T00:00:00Z');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  };
  return start === end ? fmt(start) : `${fmt(start)} – ${fmt(end)}`;
}

/**
 * Deterministic sample dataset used ONLY when profile/data/github.json is absent.
 * Cards displaying these numbers show a clear "Sample data" pill.
 */
function buildSampleGithubData() {
  const weeks = [];
  const baseDate = new Date('2025-12-21T00:00:00Z');
  let total = 0;
  let longest = { length: 0, start: null, end: null };
  let run = { length: 0, start: null, end: null };

  for (let w = 0; w < 52; w += 1) {
    const contributionDays = [];
    for (let d = 0; d < 7; d += 1) {
      const idx = w * 7 + d;
      const dt = new Date(baseDate.getTime() + idx * 86400000);
      const iso = dt.toISOString().slice(0, 10);
      const r = seededRand(idx * 31 + 7);

      // Force a realistic visible streak around weeks 30-32
      let count = 0;
      if (w >= 30 && w <= 32 && !(w === 32 && d > 3)) {
        count = Math.floor(r * 6) + 2;
      } else if (r > 0.42) {
        count = Math.floor(Math.pow(r, 2) * 8) + 1;
      }

      const level =
        count === 0
          ? 'NONE'
          : count <= 2
            ? 'FIRST_QUARTILE'
            : count <= 4
              ? 'SECOND_QUARTILE'
              : count <= 6
                ? 'THIRD_QUARTILE'
                : 'FOURTH_QUARTILE';

      total += count;
      if (count > 0) {
        if (run.length === 0) run.start = iso;
        run.end = iso;
        run.length += 1;
        if (run.length > longest.length) longest = { ...run };
      } else {
        run = { length: 0, start: null, end: null };
      }

      contributionDays.push({ date: iso, contributionCount: count, contributionLevel: level });
    }
    weeks.push({ contributionDays });
  }

  return {
    isSample: true,
    stats: {
      commits: 342,
      prs: 28,
      issues: 14,
      stars: 12,
      repos: 9,
      followers: 3,
    },
    languages: [
      { name: 'Python', percent: 44 },
      { name: 'JavaScript', percent: 34 },
      { name: 'CSS', percent: 12 },
      { name: 'HTML', percent: 6 },
      { name: 'SQL', percent: 4 },
    ],
    calendar: {
      totalContributions: total,
      weeks,
      longestStreak: longest,
      currentStreak: { length: 5, start: '2026-12-10', end: '2026-12-14' },
    },
  };
}

function levelToIndex(level) {
  switch (level) {
    case 'FIRST_QUARTILE':
      return 1;
    case 'SECOND_QUARTILE':
      return 2;
    case 'THIRD_QUARTILE':
      return 3;
    case 'FOURTH_QUARTILE':
      return 4;
    default:
      return 0;
  }
}

function wrapSvg({ width, height, palette, fontCss, extraCss, body, title }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}">
  <title>${escapeXml(title)}</title>
  <style>
    ${fontCss}
    svg, text { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .card-bg { fill: ${palette.card}; stroke: ${palette.border}; stroke-width: 1.5; }
    .txt-main { fill: ${palette.text}; }
    .txt-sec { fill: ${palette.secondary}; }
    .txt-acc { fill: ${palette.squares[3]}; }
    .pop-in {
      animation: popIn ${LOOP_SECONDS}s ease-out both infinite;
      transform-box: fill-box;
      transform-origin: center;
    }
    @keyframes popIn {
      0% { opacity: 0; transform: scale(0.55); }
      4% { opacity: 1; transform: scale(1); }
      82% { opacity: 1; transform: scale(1); }
      90% { opacity: 0; transform: scale(0.75); }
      100% { opacity: 0; transform: scale(0.55); }
    }
    @keyframes fadeCycle {
      0% { opacity: 0; }
      5% { opacity: 1; }
      82% { opacity: 1; }
      90% { opacity: 0; }
      100% { opacity: 0; }
    }
    ${extraCss || ''}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
        opacity: 1 !important;
        transform: none !important;
      }
    }
  </style>
  <rect class="card-bg" x="1" y="1" width="${width - 2}" height="${height - 2}" rx="14"/>
  ${body}
</svg>`;
}

function renderCardChrome(palette, label, command, { width = 1280, isSample = false } = {}) {
  const pill = isSample
    ? `<g transform="translate(${width - 134}, 18)">
         <rect x="0" y="0" width="104" height="22" rx="6" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>
         <text x="52" y="15" text-anchor="middle" font-size="11" font-weight="600" class="txt-sec">Sample data</text>
       </g>`
    : '';

  return `
    <rect x="28" y="23" width="10" height="10" rx="2" fill="${palette.squares[3]}"/>
    <text x="46" y="32" font-size="13" font-weight="700" class="txt-main">${escapeXml(label)}</text>
    <text x="148" y="32" font-size="12" class="txt-sec">${escapeXml(command)}</text>
    <line x1="24" y1="48" x2="${width - 24}" y2="48" stroke="${palette.border}" stroke-width="1"/>
    ${pill}
  `;
}

async function renderHeaderCard(config, themeMode, palette, avatarGrid) {
  const width = 1280;
  const height = 420;
  const shades = getAvatarShades(themeMode, palette);

  // Left: 40x40 portrait grid
  const cell = 9;
  const sq = 7;
  const startX = 36;
  const startY = 31;
  const avatarRects = [];

  for (let r = 0; r < avatarGrid.length; r += 1) {
    for (let c = 0; c < avatarGrid[r].length; c += 1) {
      const shadeIdx = avatarGrid[r][c];
      const fill = shades[shadeIdx];
      const x = startX + c * cell;
      const y = startY + r * cell;
      if (shadeIdx === 0) {
        avatarRects.push(`<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="1.8" fill="${fill}"/>`);
      } else {
        const delay = ((r + c) * 0.02).toFixed(2);
        avatarRects.push(
          `<rect class="pop-in" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="1.8" fill="${fill}"/>`
        );
      }
    }
  }

  // Right: 5x7 pixel font name in contribution-square grid
  const { grid: nameGrid, rows, cols } = buildNameMatrix(config.name, 41, 9);
  const nCell = 19;
  const nSq = 15;
  const nStartX = 438;
  const nStartY = 64;
  const nameRects = [];

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = nStartX + c * nCell;
      const y = nStartY + r * nCell;
      const isLetter = nameGrid[r][c];
      const noise = seededRand(r * 97 + c * 13);

      if (isLetter) {
        const delay = (0.35 + c * 0.032 + r * 0.015).toFixed(2);
        const litColor = themeMode === 'dark' ? palette.squares[4] : palette.squares[3];
        nameRects.push(
          `<rect x="${x}" y="${y}" width="${nSq}" height="${nSq}" rx="3" fill="${palette.squares[0]}"/>` +
            `<rect class="name-sq" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${nSq}" height="${nSq}" rx="3" fill="${litColor}"/>`
        );
      } else {
        const baseFill = noise > 0.72 ? palette.squares[1] : palette.squares[0];
        if (noise > 0.8) {
          const delay = (noise * 0.8).toFixed(2);
          nameRects.push(
            `<rect class="bg-flicker" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${nSq}" height="${nSq}" rx="3" fill="${baseFill}"/>`
          );
        } else {
          nameRects.push(
            `<rect x="${x}" y="${y}" width="${nSq}" height="${nSq}" rx="3" fill="${baseFill}"/>`
          );
        }
      }
    }
  }

  const roleText = config.role || '';
  const locText = config.location || '';
  const fontText = `${roleText} ${locText} @${config.username}`;
  const fontCss = await buildEmbeddedFontCss(fontText);

  const extraCss = `
    .name-sq {
      animation: nameLight ${LOOP_SECONDS}s ease-in-out both infinite;
      transform-box: fill-box;
      transform-origin: center;
    }
    @keyframes nameLight {
      0% { opacity: 0; transform: scale(0.6); }
      5% { opacity: 1; transform: scale(1.06); }
      10% { opacity: 1; transform: scale(1); }
      15% { filter: brightness(1.35); }
      22% { filter: brightness(1); opacity: 1; }
      82% { opacity: 1; transform: scale(1); }
      90% { opacity: 0; transform: scale(0.6); }
      100% { opacity: 0; transform: scale(0.6); }
    }
    .bg-flicker {
      animation: bgPulse ${LOOP_SECONDS}s ease-in-out both infinite;
    }
    @keyframes bgPulse {
      0% { opacity: 1; }
      6% { opacity: 0.35; }
      12% { opacity: 1; }
      82% { opacity: 1; }
      90% { opacity: 0.4; }
      100% { opacity: 1; }
    }
    .meta-fade {
      animation: fadeCycle ${LOOP_SECONDS}s ease-out both infinite;
    }
  `;

  const body = `
    <g>${avatarRects.join('')}</g>
    <g>${nameRects.join('')}</g>
    <g class="meta-fade" style="animation-delay:0.9s">
      <text x="440" y="294" font-size="22" font-weight="700" class="txt-main">${escapeXml(roleText)}</text>
      <rect x="440" y="324" width="10" height="10" rx="2.5" fill="${palette.squares[3]}"/>
      <text x="460" y="334" font-size="16" class="txt-sec">${escapeXml(locText)}  ·  @${escapeXml(config.username)}</text>
    </g>
  `;

  return wrapSvg({
    width,
    height,
    palette,
    fontCss,
    extraCss,
    body,
    title: `${config.name} GitHub Profile Header`,
  });
}

async function renderAboutCard(config, palette) {
  const width = 1280;
  const commits = config.about || [];
  const rowH = 48;
  const startY = 82;
  const height = startY + commits.length * rowH + 22;

  const lineLength = Math.max(10, (commits.length - 1) * rowH);
  const rowsMarkup = [];
  const texts = ['about', '$ git log --graph'];

  commits.forEach((c, idx) => {
    const y = startY + idx * rowH;
    const hash = shortHash(c.message + c.date);
    const delay = (0.25 + idx * 0.28).toFixed(2);
    const isHead = idx === 0 || c.head;
    const msgX = isHead ? 302 : 168;
    const headBadge = isHead
      ? `<text x="168" y="${y + 5}" font-size="14" font-weight="700" fill="${palette.squares[3]}">(HEAD -&gt; main)</text>`
      : '';

    texts.push(hash, '(HEAD -> main)', c.message, c.date);

    rowsMarkup.push(`
      <g class="commit-row" style="animation-delay:${delay}s">
        <rect x="48" y="${y - 6}" width="12" height="12" rx="3" fill="${isHead ? palette.squares[3] : palette.squares[2]}" stroke="${palette.card}" stroke-width="2"/>
        <text x="78" y="${y + 5}" font-size="14" font-weight="700" class="txt-acc">${escapeXml(hash)}</text>
        ${headBadge}
        <text x="${msgX}" y="${y + 5}" font-size="15" class="txt-main">${escapeXml(c.message)}</text>
        <text x="${width - 36}" y="${y + 5}" text-anchor="end" font-size="13" class="txt-sec">${escapeXml(c.date)}</text>
      </g>
    `);
  });

  const fontCss = await buildEmbeddedFontCss(texts.join(' '));
  const extraCss = `
    .branch-line {
      stroke-dasharray: ${lineLength};
      stroke-dashoffset: 0;
      animation: drawBranch ${LOOP_SECONDS}s ease-out both infinite;
    }
    @keyframes drawBranch {
      0% { stroke-dashoffset: ${lineLength}; }
      14% { stroke-dashoffset: 0; }
      82% { stroke-dashoffset: 0; }
      90% { stroke-dashoffset: ${lineLength}; }
      100% { stroke-dashoffset: ${lineLength}; }
    }
    .commit-row {
      animation: slideRow ${LOOP_SECONDS}s ease-out both infinite;
    }
    @keyframes slideRow {
      0% { opacity: 0; transform: translateX(-8px); }
      5% { opacity: 1; transform: translateX(0); }
      82% { opacity: 1; transform: translateX(0); }
      90% { opacity: 0; transform: translateX(-8px); }
      100% { opacity: 0; transform: translateX(-8px); }
    }
  `;

  const body = `
    ${renderCardChrome(palette, 'about', '$ git log --graph', { width })}
    <line class="branch-line" x1="54" y1="${startY}" x2="54" y2="${startY + lineLength}" stroke="${palette.squares[2]}" stroke-width="2.5" stroke-linecap="round"/>
    ${rowsMarkup.join('')}
  `;

  return wrapSvg({ width, height, palette, fontCss, extraCss, body, title: 'About git log' });
}

async function renderStackCard(config, palette) {
  const width = 1280;
  const tools = (config.stack || []).slice(0, 16);
  const cols = 8;
  const tileW = 138;
  const tileH = 108;
  const gapX = 14;
  const gapY = 14;
  const rows = Math.ceil(tools.length / cols);
  const startX = 39;
  const startY = 68;
  const height = startY + rows * tileH + (rows - 1) * gapY + 28;

  const tilesMarkup = [];
  const texts = ['stack', `$ ls ~/stack | wc -l  ${tools.length}`];

  tools.forEach((tool, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = startX + c * (tileW + gapX);
    const y = startY + r * (tileH + gapY);
    const delay = (idx * 0.09).toFixed(2);
    const iconMarkup = renderIconSvg(tool.slug, palette.squares[3], 34);
    texts.push(tool.name);

    tilesMarkup.push(`
      <g class="flip-tile" style="animation-delay:${delay}s">
        <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="10" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1.2"/>
        <g transform="translate(${x + tileW / 2 - 17}, ${y + 22})">${iconMarkup}</g>
        <text x="${x + tileW / 2}" y="${y + 84}" text-anchor="middle" font-size="13" font-weight="600" class="txt-main">${escapeXml(tool.name)}</text>
      </g>
    `);
  });

  const fontCss = await buildEmbeddedFontCss(texts.join(' '));
  const extraCss = `
    .flip-tile {
      transform-box: fill-box;
      transform-origin: center;
      animation: flipIn ${LOOP_SECONDS}s ease-out both infinite;
    }
    @keyframes flipIn {
      0% { opacity: 0; transform: scaleY(0.15); }
      5% { opacity: 1; transform: scaleY(1); }
      82% { opacity: 1; transform: scaleY(1); }
      90% { opacity: 0; transform: scaleY(0.15); }
      100% { opacity: 0; transform: scaleY(0.15); }
    }
  `;

  const body = `
    ${renderCardChrome(palette, 'stack', `$ ls ~/stack | wc -l  ${tools.length}`, { width })}
    ${tilesMarkup.join('')}
  `;

  return wrapSvg({ width, height, palette, fontCss, extraCss, body, title: 'Tech Stack' });
}

async function renderStatsCard(statsData, isSample, palette) {
  const width = 630;
  const height = 340;
  const items = [
    { label: 'Commits', value: statsData.commits },
    { label: 'PRs', value: statsData.prs },
    { label: 'Issues', value: statsData.issues },
    { label: 'Stars', value: statsData.stars },
    { label: 'Repos', value: statsData.repos },
  ];

  const maxBlocks = 10;
  const blockW = 54;
  const blockH = 14;
  const blockGap = 4;
  const baseY = 278;
  const colSpacing = 112;
  const startX = 64;

  const towers = [];
  const texts = ['stats', '$ gh api user/stats', isSample ? 'Sample data' : ''];

  items.forEach((item, colIdx) => {
    const val = Math.max(0, Number(item.value) || 0);
    const activeBlocks =
      val === 0 ? 0 : Math.min(maxBlocks, Math.max(1, Math.round(Math.log10(val + 1) * 3.1)));
    const x = startX + colIdx * colSpacing;
    texts.push(item.label, String(val));

    // Active falling blocks forming the tower
    const blocks = [];
    for (let b = 0; b < activeBlocks; b += 1) {
      const y = baseY - (b + 1) * (blockH + blockGap);
      const shadeIdx = Math.min(4, Math.max(1, Math.ceil(((b + 1) / maxBlocks) * 4)));
      const delay = (colIdx * 0.14 + b * 0.06).toFixed(2);
      blocks.push(
        `<rect class="drop-blk" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="3" fill="${palette.squares[shadeIdx]}"/>`
      );
    }

    const numY = baseY - activeBlocks * (blockH + blockGap) - 10;
    const numDelay = (colIdx * 0.14 + activeBlocks * 0.06 + 0.1).toFixed(2);

    towers.push(`
      <g>
        ${blocks.join('')}
        <text class="meta-fade txt-main" style="animation-delay:${numDelay}s" x="${x + blockW / 2}" y="${numY}" text-anchor="middle" font-size="15" font-weight="700">${escapeXml(val)}</text>
        <text x="${x + blockW / 2}" y="${baseY + 22}" text-anchor="middle" font-size="13" class="txt-sec">${escapeXml(item.label)}</text>
      </g>
    `);
  });

  const fontCss = await buildEmbeddedFontCss(texts.join(' '));
  const extraCss = `
    .drop-blk {
      animation: dropBlock ${LOOP_SECONDS}s cubic-bezier(0.22, 1, 0.36, 1) both infinite;
    }
    @keyframes dropBlock {
      0% { opacity: 0; transform: translateY(-22px); }
      5% { opacity: 1; transform: translateY(0); }
      82% { opacity: 1; transform: translateY(0); }
      90% { opacity: 0; transform: translateY(8px); }
      100% { opacity: 0; transform: translateY(-22px); }
    }
    .meta-fade {
      animation: fadeCycle ${LOOP_SECONDS}s ease-out both infinite;
    }
  `;

  const body = `
    ${renderCardChrome(palette, 'stats', '$ gh api user/stats', { width, isSample })}
    ${towers.join('')}
  `;

  return wrapSvg({ width, height, palette, fontCss, extraCss, body, title: 'GitHub Stats' });
}

function allocateHundredSquares(languages) {
  const top = languages.slice(0, 5);
  if (!top.length) return [];
  const total = top.reduce((s, l) => s + l.percent, 0) || 100;
  const raw = top.map((l) => (l.percent / total) * 100);
  const floors = raw.map((v) => Math.floor(v));
  let remainder = 100 - floors.reduce((s, v) => s + v, 0);
  const order = raw
    .map((v, i) => ({ i, frac: v - floors[i] }))
    .sort((a, b) => b.frac - a.frac);
  for (let k = 0; k < remainder; k += 1) {
    floors[order[k % order.length].i] += 1;
  }
  return top.map((l, i) => ({
    name: l.name,
    percent: Math.round((l.percent / total) * 100),
    squares: floors[i],
  }));
}

async function renderLanguagesCard(languagesData, isSample, palette) {
  const width = 630;
  const height = 340;
  const items = allocateHundredSquares(languagesData);
  const shadeOrder = [
    palette.squares[4],
    palette.squares[3],
    palette.squares[2],
    palette.squares[1],
    palette.secondary,
  ];

  // Expand 100 squares in order
  const cellColors = [];
  items.forEach((lang, idx) => {
    const color = shadeOrder[idx % shadeOrder.length];
    for (let k = 0; k < lang.squares; k += 1) {
      cellColors.push(color);
    }
  });
  while (cellColors.length < 100) cellColors.push(palette.squares[0]);

  const sq = 18;
  const gap = 4;
  const startX = 36;
  const startY = 76;
  const gridRects = [];

  for (let idx = 0; idx < 100; idx += 1) {
    const r = Math.floor(idx / 10);
    const c = idx % 10;
    const x = startX + c * (sq + gap);
    const y = startY + r * (sq + gap);
    const delay = (idx * 0.018).toFixed(2);
    gridRects.push(
      `<rect class="pop-in" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3.5" fill="${cellColors[idx]}"/>`
    );
  }

  const legendItems = [];
  const texts = ['languages', '$ linguist --breakdown', isSample ? 'Sample data' : ''];
  const legX = 296;
  const legStartY = 98;

  items.forEach((lang, idx) => {
    const y = legStartY + idx * 42;
    const color = shadeOrder[idx % shadeOrder.length];
    const delay = (0.2 + idx * 0.16).toFixed(2);
    const pctText = `${lang.squares}%`;
    texts.push(lang.name, pctText);

    legendItems.push(`
      <g class="meta-fade" style="animation-delay:${delay}s">
        <rect x="${legX}" y="${y - 12}" width="14" height="14" rx="3" fill="${color}"/>
        <text x="${legX + 24}" y="${y}" font-size="15" font-weight="600" class="txt-main">${escapeXml(lang.name)}</text>
        <text x="${width - 36}" y="${y}" text-anchor="end" font-size="14" font-weight="700" class="txt-sec">${escapeXml(pctText)}</text>
      </g>
    `);
  });

  const fontCss = await buildEmbeddedFontCss(texts.join(' '));
  const extraCss = `
    .meta-fade { animation: fadeCycle ${LOOP_SECONDS}s ease-out both infinite; }
  `;

  const body = `
    ${renderCardChrome(palette, 'languages', '$ linguist --breakdown', { width, isSample })}
    <g>${gridRects.join('')}</g>
    <g>${legendItems.join('')}</g>
  `;

  return wrapSvg({ width, height, palette, fontCss, extraCss, body, title: 'Top Languages' });
}

async function renderStreakCard(calendarData, isSample, palette) {
  const width = 1280;
  const height = 286;
  const weeks = (calendarData.weeks || []).slice(-53);
  const longest = calendarData.longestStreak || { length: 0, start: null, end: null };
  const current = calendarData.currentStreak || { length: 0, start: null, end: null };

  const sq = 13;
  const gap = 3;
  const startX = 36;
  const startY = 84;
  const cells = [];

  // Precompute streak day order for sequential lighting
  let streakIndex = 0;
  weeks.forEach((week, wIdx) => {
    (week.contributionDays || []).forEach((day, dIdx) => {
      const x = startX + wIdx * (sq + gap);
      const y = startY + dIdx * (sq + gap);
      const lvl = levelToIndex(day.contributionLevel);
      const inLongest =
        longest.start &&
        longest.end &&
        day.date >= longest.start &&
        day.date <= longest.end &&
        day.contributionCount > 0;

      if (inLongest) {
        const delay = (0.7 + streakIndex * 0.045).toFixed(2);
        streakIndex += 1;
        cells.push(
          `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${palette.squares[0]}"/>` +
            `<rect class="streak-lit" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${palette.squares[4]}"/>`
        );
      } else if (lvl > 0) {
        const delay = (wIdx * 0.014).toFixed(2);
        cells.push(
          `<rect class="pop-in" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${palette.squares[lvl]}"/>`
        );
      } else {
        cells.push(
          `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${palette.squares[0]}"/>`
        );
      }
    });
  });

  const statsX = 918;
  const totalStr = `${calendarData.totalContributions || 0}`;
  const curStr = `${current.length || 0} days`;
  const longStr = `${longest.length || 0} days`;
  const curDates = formatDateRange(current.start, current.end);
  const longDates = formatDateRange(longest.start, longest.end);

  const texts = [
    'streak',
    '$ git log --since=1y',
    isSample ? 'Sample data' : '',
    'Total Contributions',
    totalStr,
    'last 12 months',
    'Current Streak',
    curStr,
    curDates,
    'Longest Streak',
    longStr,
    longDates,
  ];
  const fontCss = await buildEmbeddedFontCss(texts.join(' '));
  const extraCss = `
    .streak-lit {
      animation: streakGlow ${LOOP_SECONDS}s ease-in-out both infinite;
      transform-box: fill-box;
      transform-origin: center;
    }
    @keyframes streakGlow {
      0% { opacity: 0; transform: scale(0.5); }
      7% { opacity: 1; transform: scale(1.15); filter: brightness(1.3); }
      14% { opacity: 1; transform: scale(1); filter: brightness(1); }
      82% { opacity: 1; transform: scale(1); }
      90% { opacity: 0; transform: scale(0.5); }
      100% { opacity: 0; transform: scale(0.5); }
    }
    .meta-fade { animation: fadeCycle ${LOOP_SECONDS}s ease-out both infinite; }
  `;

  const body = `
    ${renderCardChrome(palette, 'streak', '$ git log --since=1y', { width, isSample })}
    <g>${cells.join('')}</g>
    <text x="${startX}" y="${startY + 7 * (sq + gap) + 22}" font-size="12" class="txt-sec">Past 52 weeks · Longest streak highlighted</text>
    <line x1="894" y1="68" x2="894" y2="${height - 24}" stroke="${palette.border}" stroke-width="1"/>
    <g class="meta-fade" style="animation-delay:0.35s">
      <text x="${statsX}" y="94" font-size="12" class="txt-sec">Total Contributions</text>
      <text x="${statsX}" y="120" font-size="24" font-weight="700" class="txt-main">${escapeXml(totalStr)}</text>
      <text x="${statsX + 92}" y="118" font-size="12" class="txt-sec">last 12 months</text>

      <text x="${statsX}" y="164" font-size="12" class="txt-sec">Current Streak</text>
      <text x="${statsX}" y="188" font-size="20" font-weight="700" class="txt-acc">${escapeXml(curStr)}</text>
      <text x="${statsX + 122}" y="187" font-size="12" class="txt-sec">${escapeXml(curDates)}</text>

      <text x="${statsX}" y="232" font-size="12" class="txt-sec">Longest Streak</text>
      <text x="${statsX}" y="256" font-size="20" font-weight="700" class="txt-acc">${escapeXml(longStr)}</text>
      <text x="${statsX + 122}" y="255" font-size="12" class="txt-sec">${escapeXml(longDates)}</text>
    </g>
  `;

  return wrapSvg({ width, height, palette, fontCss, extraCss, body, title: 'Contribution Streak' });
}

async function renderProjectsHeadingCard(config, palette) {
  const width = 1280;
  const height = 66;
  const countText = `${(config.projects || []).length} repositories`;
  const fontCss = await buildEmbeddedFontCss(`projects $ ls -la ~/projects ${countText}`);
  const body = `
    <rect x="28" y="28" width="10" height="10" rx="2" fill="${palette.squares[3]}"/>
    <text x="46" y="37" font-size="14" font-weight="700" class="txt-main">projects</text>
    <text x="148" y="37" font-size="12" class="txt-sec">$ ls -la ~/projects</text>
    <text x="${width - 32}" y="37" text-anchor="end" font-size="13" class="txt-sec">${escapeXml(countText)}</text>
  `;
  return wrapSvg({ width, height, palette, fontCss, body, title: 'Projects Heading' });
}

async function renderProjectCard(project, index, palette) {
  const width = 630;
  const height = 210;
  const descLines = wrapText(project.description, 52, 2);
  const tags = (project.tags || []).slice(0, 3);
  const texts = [project.name, ...descLines, project.language, ...tags, '↗'];
  const fontCss = await buildEmbeddedFontCss(texts.join(' '));

  const tagMarkup = [];
  let tagX = width - 28;
  for (let i = tags.length - 1; i >= 0; i -= 1) {
    const t = tags[i];
    const pillW = Math.max(54, t.length * 8.2 + 20);
    tagX -= pillW;
    tagMarkup.push(`
      <rect x="${tagX}" y="156" width="${pillW}" height="26" rx="6" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>
      <text x="${tagX + pillW / 2}" y="173" text-anchor="middle" font-size="11.5" font-weight="600" class="txt-sec">${escapeXml(t)}</text>
    `);
    tagX -= 8;
  }

  const delay = (index * 0.16).toFixed(2);
  const extraCss = `
    .proj-body { animation: fadeCycle ${LOOP_SECONDS}s ease-out both infinite; }
  `;

  const body = `
    <g class="proj-body" style="animation-delay:${delay}s">
      <rect x="28" y="28" width="14" height="14" rx="3" fill="${palette.squares[3]}"/>
      <text x="52" y="40" font-size="18" font-weight="700" class="txt-main">${escapeXml(project.name)}</text>
      <text x="${width - 28}" y="40" text-anchor="end" font-size="16" class="txt-sec">↗</text>
      <text x="28" y="84" font-size="14" class="txt-sec">${escapeXml(descLines[0] || '')}</text>
      <text x="28" y="108" font-size="14" class="txt-sec">${escapeXml(descLines[1] || '')}</text>
      <circle cx="35" cy="169" r="5.5" fill="${project.languageColor || palette.squares[3]}"/>
      <text x="48" y="174" font-size="13" font-weight="600" class="txt-main">${escapeXml(project.language || '')}</text>
      ${tagMarkup.join('')}
    </g>
  `;

  return wrapSvg({ width, height, palette, fontCss, extraCss, body, title: project.name });
}

async function renderLinkCard(link, index, palette, totalLinks = 4) {
  const width = totalLinks === 3 ? 410 : totalLinks === 2 ? 630 : totalLinks === 1 ? 1280 : 300;
  const height = 84;
  const fontCss = await buildEmbeddedFontCss(`${link.label} ↗`);
  const delay = (index * 0.14).toFixed(2);
  const iconMarkup = renderIconSvg(link.slug, palette.squares[3], 24);
  const extraCss = `
    .link-inner { animation: fadeCycle ${LOOP_SECONDS}s ease-out both infinite; }
  `;

  const body = `
    <g class="link-inner" style="animation-delay:${delay}s">
      <rect x="20" y="20" width="44" height="44" rx="10" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>
      <g transform="translate(30, 30)">${iconMarkup}</g>
      <text x="80" y="48" font-size="17" font-weight="700" class="txt-main">${escapeXml(link.label)}</text>
      <text x="${width - 24}" y="48" text-anchor="end" font-size="16" class="txt-sec">↗</text>
    </g>
  `;

  return wrapSvg({ width, height, palette, fontCss, extraCss, body, title: link.label });
}

async function renderFooterCard(palette) {
  const width = 1280;
  const height = 92;
  const leftText = '$ git push origin main';
  const rightText = 'Everything up-to-date';
  const fontCss = await buildEmbeddedFontCss(`${leftText} ${rightText}`);

  const totalSq = 24;
  const sq = 16;
  const gap = 6;
  const startX = 380;
  const sqY = 38;
  const barSq = [];

  for (let i = 0; i < totalSq; i += 1) {
    const x = startX + i * (sq + gap);
    const shade = Math.min(4, Math.max(1, Math.ceil(((i + 1) / totalSq) * 4)));
    const delay = (0.2 + i * 0.06).toFixed(2);
    barSq.push(
      `<rect x="${x}" y="${sqY}" width="${sq}" height="${sq}" rx="3" fill="${palette.squares[0]}"/>` +
        `<rect class="pop-in" style="animation-delay:${delay}s" x="${x}" y="${sqY}" width="${sq}" height="${sq}" rx="3" fill="${palette.squares[shade]}"/>`
    );
  }

  const extraCss = `
    .done-msg { animation: fadeCycle ${LOOP_SECONDS}s ease-out both infinite; }
  `;

  const body = `
    <text x="36" y="51" font-size="14" font-weight="600" class="txt-sec">${escapeXml(leftText)}</text>
    <g>${barSq.join('')}</g>
    <text class="done-msg txt-acc" style="animation-delay:1.65s" x="${width - 36}" y="51" text-anchor="end" font-size="14" font-weight="700">${escapeXml(rightText)}</text>
  `;

  return wrapSvg({ width, height, palette, fontCss, extraCss, body, title: 'Git Push Footer' });
}

function buildPicture(name, alt, width, hashes = {}) {
  const darkHash = hashes[`${name}-dark.svg`];
  const lightHash = hashes[`${name}-light.svg`];
  const darkSrc = `profile/cards/${name}-dark.svg${darkHash ? `?v=${darkHash}` : ''}`;
  const lightSrc = `profile/cards/${name}-light.svg${lightHash ? `?v=${lightHash}` : ''}`;
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="${darkSrc}"><source media="(prefers-color-scheme: light)" srcset="${lightSrc}"><img src="${darkSrc}" alt="${escapeXml(alt)}" width="${width}"></picture>`;
}

function generateReadme(config, hashes = {}) {
  const projects = config.projects || [];
  const links = config.links || [];

  const projectRow1 = projects
    .slice(0, 2)
    .map((p, i) => `<a href="${p.url}">${buildPicture(`project-${i + 1}`, `${p.name} repository card`, '49%', hashes)}</a>`)
    .join(' ');
  const projectRow2 = projects
    .slice(2, 4)
    .map((p, i) => `<a href="${p.url}">${buildPicture(`project-${i + 3}`, `${p.name} repository card`, '49%', hashes)}</a>`)
    .join(' ');

  const visibleLinks = links.slice(0, 4);
  const linkWidth =
    visibleLinks.length === 3 ? '32%' : visibleLinks.length === 2 ? '49%' : visibleLinks.length === 1 ? '100%' : '23%';
  const linksRow = visibleLinks
    .map((l, i) => `<a href="${l.url}">${buildPicture(`link-${i + 1}`, `${l.label} link button`, linkWidth, hashes)}</a>`)
    .join(' ');

  return `<p align="center">
  ${buildPicture('header', `${config.name} — ${config.role}`, '100%', hashes)}
</p>

<p align="center">
  ${buildPicture('about', `About ${config.name} git log`, '100%', hashes)}
</p>

<p align="center">
  ${buildPicture('stack', 'Tech stack grid', '100%', hashes)}
</p>

<p align="center">
  ${buildPicture('stats', 'GitHub statistics', '49%', hashes)} ${buildPicture('languages', 'Top languages breakdown', '49%', hashes)}
</p>

<p align="center">
  ${buildPicture('streak', 'GitHub contribution streak', '100%', hashes)}
</p>

<p align="center">
  ${buildPicture('projects-heading', 'Featured projects heading', '100%', hashes)}
</p>

<p align="center">
  ${projectRow1}
</p>

<p align="center">
  ${projectRow2}
</p>

<p align="center">
  ${linksRow}
</p>

<p align="center">
  ${buildPicture('footer', 'git push origin main — Everything up-to-date', '100%', hashes)}
</p>
`;
}

async function loadGithubData() {
  try {
    const raw = await fs.readFile(DATA_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.stats && parsed.calendar) {
      return { ...parsed, isSample: false };
    }
  } catch {
    // Fall back to sample data when profile/data/github.json does not exist
  }
  return buildSampleGithubData();
}

async function validateSvg(name, content) {
  if (!content.startsWith('<?xml') || !content.includes('<svg ') || !content.trim().endsWith('</svg>')) {
    throw new Error(`Invalid SVG structure in ${name}`);
  }
  const stripped = content.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, '');
  if (stripped.includes('&')) {
    throw new Error(`Unescaped '&' detected in ${name}`);
  }
  const meta = await sharp(Buffer.from(content, 'utf8')).metadata();
  if (!meta.width || !meta.height) {
    throw new Error(`SVG XML/rasterization check failed for ${name}`);
  }
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const githubData = await loadGithubData();
  const avatarGrid = await buildAvatarGrid(AVATAR_PATH, 40, config.avatarCrop || null);

  await fs.mkdir(CARDS_DIR, { recursive: true });

  const outputs = [];
  for (const mode of ['light', 'dark']) {
    const palette = config.colors[mode];

    outputs.push([`header-${mode}.svg`, await renderHeaderCard(config, mode, palette, avatarGrid)]);
    outputs.push([`about-${mode}.svg`, await renderAboutCard(config, palette)]);
    outputs.push([`stack-${mode}.svg`, await renderStackCard(config, palette)]);
    outputs.push([`stats-${mode}.svg`, await renderStatsCard(githubData.stats, githubData.isSample, palette)]);
    outputs.push([`languages-${mode}.svg`, await renderLanguagesCard(githubData.languages, githubData.isSample, palette)]);
    outputs.push([`streak-${mode}.svg`, await renderStreakCard(githubData.calendar, githubData.isSample, palette)]);
    outputs.push([`projects-heading-${mode}.svg`, await renderProjectsHeadingCard(config, palette)]);

    for (let i = 0; i < Math.min(4, (config.projects || []).length); i += 1) {
      outputs.push([`project-${i + 1}-${mode}.svg`, await renderProjectCard(config.projects[i], i, palette)]);
    }
    const linksCount = Math.min(4, (config.links || []).length);
    for (let i = 0; i < linksCount; i += 1) {
      outputs.push([`link-${i + 1}-${mode}.svg`, await renderLinkCard(config.links[i], i, palette, linksCount)]);
    }
    for (let i = linksCount; i < 4; i += 1) {
      await fs.rm(path.join(CARDS_DIR, `link-${i + 1}-${mode}.svg`), { force: true });
    }

    outputs.push([`footer-${mode}.svg`, await renderFooterCard(palette)]);
  }

  const hashes = {};
  for (const [filename, svg] of outputs) {
    await validateSvg(filename, svg);
    await fs.writeFile(path.join(CARDS_DIR, filename), svg, 'utf8');
    hashes[filename] = crypto.createHash('sha1').update(svg).digest('hex').slice(0, 8);
  }

  const readme = generateReadme(config, hashes);
  await fs.writeFile(README_PATH, readme, 'utf8');

  console.log(
    `Rendered ${outputs.length} SVG cards (${githubData.isSample ? 'Sample data' : 'Real GitHub data'}) and updated README.md`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
