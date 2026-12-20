import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'profile', 'config.json');
const PORT = Number(process.env.PORT || 4173);

function renderStackHtml(mode, linkCount) {
  const img = (name, width) =>
    `<img src="/profile/cards/${name}-${mode}.svg" alt="${name}" style="width:${width};display:inline-block;vertical-align:top;">`;
  const linkWidth = linkCount === 3 ? '32%' : linkCount === 2 ? '49%' : linkCount === 1 ? '100%' : '23.5%';
  const linkImgs = Array.from({ length: linkCount }, (_, i) => img(`link-${i + 1}`, linkWidth)).join(' ');

  return `
    <div class="readme-box ${mode}">
      <div class="row">${img('header', '100%')}</div>
      <div class="row">${img('about', '100%')}</div>
      <div class="row">${img('stack', '100%')}</div>
      <div class="row pair">${img('stats', '49%')} ${img('languages', '49%')}</div>
      <div class="row">${img('streak', '100%')}</div>
      <div class="row">${img('projects-heading', '100%')}</div>
      <div class="row pair">${img('project-1', '49%')} ${img('project-2', '49%')}</div>
      <div class="row pair">${img('project-3', '49%')} ${img('project-4', '49%')}</div>
      <div class="row links">${linkImgs}</div>
      <div class="row">${img('footer', '100%')}</div>
    </div>
  `;
}

function buildPreviewHtml(linkCount) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>GitHub Profile README Preview — NEERAJ-2003</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #161b22;
      color: #f0f6fc;
    }
    .header-bar {
      max-width: 1840px;
      margin: 0 auto 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
    }
    .grid {
      max-width: 1840px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(896px, 1fr));
      gap: 24px;
      align-items: start;
    }
    .col-title {
      font-size: 13px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #8b949e;
      margin-bottom: 10px;
    }
    .readme-box {
      width: 100%;
      max-width: 896px;
      padding: 24px;
      border-radius: 12px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .readme-box.dark {
      background: #0d1117;
      border: 1px solid #30363d;
    }
    .readme-box.light {
      background: #ffffff;
      border: 1px solid #d0d7de;
    }
    .row.pair, .row.links {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
    }
  </style>
</head>
<body>
  <div class="header-bar">
    <div>
      <strong>NEERAJ-2003 / README.md</strong> — Preview at GitHub README width (896px)
    </div>
    <button onclick="location.reload()" style="padding:8px 14px;border-radius:8px;border:1px solid #30363d;background:#21262d;color:#f0f6fc;cursor:pointer;">Replay animations</button>
  </div>
  <div class="grid">
    <div>
      <div class="col-title">Dark Mode (GitHub Default)</div>
      ${renderStackHtml('dark', linkCount)}
    </div>
    <div>
      <div class="col-title">Light Mode</div>
      ${renderStackHtml('light', linkCount)}
    </div>
  </div>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/' || urlPath === '/index.html') {
    const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
    const linkCount = Math.min(4, (config.links || []).length);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(buildPreviewHtml(linkCount));
    return;
  }

  if (urlPath.startsWith('/profile/cards/') && urlPath.endsWith('.svg')) {
    const safeName = path.basename(urlPath);
    const filePath = path.join(ROOT, 'profile', 'cards', safeName);
    try {
      const content = await fs.readFile(filePath, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(content);
      return;
    } catch {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Preview server running at http://127.0.0.1:${PORT}/`);
});
