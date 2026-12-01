import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.join(__dirname, 'build', 'web');
const PORT = Number(process.env.MOBILE_PREVIEW_PORT || 8088);
const API_TARGET_HOST = '127.0.0.1';
const API_TARGET_PORT = 8443;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const IPHONE_FRAME_HTML = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>TALA Owner — iPhone 17 Pro Max Live Preview</title>
  <style>
    :root {
      --bg: #070709;
      --gold: #d8b474;
      --gold-soft: rgba(216, 180, 116, 0.16);
      --frame-edge-1: #5a4c3b;
      --frame-edge-2: #d6c2a5;
      --frame-edge-3: #3e3428;
      --frame-inner: #0b0b0e;
    }
    body.black-titanium {
      --frame-edge-1: #2b2c31;
      --frame-edge-2: #575962;
      --frame-edge-3: #18191d;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      height: 100%;
      width: 100%;
      overflow: hidden;
      background:
        radial-gradient(circle at 22% 18%, rgba(216, 180, 116, 0.14), transparent 42%),
        radial-gradient(circle at 80% 82%, rgba(182, 139, 64, 0.10), transparent 46%),
        var(--bg);
      color: #f6f3ec;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .stage {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 44px;
      padding: 18px 24px;
      height: 100vh;
      width: 100%;
    }
    .side-panel {
      width: 280px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      background: rgba(20, 20, 25, 0.72);
      border: 1px solid rgba(216, 180, 116, 0.22);
      backdrop-filter: blur(20px);
      border-radius: 24px;
      padding: 22px;
      box-shadow: 0 24px 60px rgba(0,0,0,0.45);
    }
    .brand-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.12em;
      color: var(--gold);
      background: var(--gold-soft);
      border: 1px solid rgba(216, 180, 116, 0.35);
      padding: 5px 11px;
      border-radius: 999px;
      width: fit-content;
    }
    .live-dot {
      width: 7px; height: 7px; border-radius: 50%;
      background: #2ecc8f;
      box-shadow: 0 0 10px #2ecc8f;
      animation: pulse 1.8s infinite;
    }
    @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.35; } }
    .side-panel h1 {
      font-size: 20px;
      font-weight: 800;
      line-height: 1.3;
    }
    .side-panel p {
      font-size: 13px;
      color: #a49f96;
      line-height: 1.65;
    }
    .cred-box {
      background: rgba(255,255,255,0.03);
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 14px;
      padding: 12px 14px;
      font-size: 12.5px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .cred-box code {
      color: var(--gold);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      direction: ltr;
      display: inline-block;
    }
    .finish-row {
      display: flex;
      gap: 8px;
    }
    .finish-btn {
      flex: 1;
      padding: 9px 10px;
      border-radius: 12px;
      border: 1px solid rgba(216, 180, 116, 0.25);
      background: rgba(255,255,255,0.04);
      color: #f6f3ec;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.2s ease;
    }
    .finish-btn.active {
      background: linear-gradient(135deg, #d8b474, #b68b40);
      color: #12100b;
      border-color: transparent;
    }

    /* iPhone 17 Pro Max Chassis */
    .iphone-scale-wrap {
      display: flex;
      align-items: center;
      justify-content: center;
      height: 100%;
    }
    .iphone-17-pro-max {
      position: relative;
      width: 416px;
      height: 876px;
      border-radius: 62px;
      padding: 11px;
      background: linear-gradient(145deg, var(--frame-edge-2) 0%, var(--frame-edge-1) 35%, var(--frame-edge-3) 70%, var(--frame-edge-2) 100%);
      box-shadow:
        0 40px 100px rgba(0, 0, 0, 0.78),
        0 0 0 1px rgba(255, 255, 255, 0.16) inset,
        0 0 42px rgba(216, 180, 116, 0.16);
      transform-origin: center center;
    }
    @media (max-height: 920px) {
      .iphone-17-pro-max { transform: scale(0.90); }
    }
    @media (max-height: 820px) {
      .iphone-17-pro-max { transform: scale(0.80); }
    }
    @media (max-width: 820px) {
      .side-panel { display: none; }
    }
    /* Titanium Side Buttons */
    .btn-side {
      position: absolute;
      background: linear-gradient(180deg, var(--frame-edge-2), var(--frame-edge-3));
      border-radius: 3px;
    }
    .btn-action { left: -4px; top: 150px; width: 4px; height: 32px; }
    .btn-vol-up { left: -4px; top: 205px; width: 4px; height: 58px; }
    .btn-vol-dn { left: -4px; top: 276px; width: 4px; height: 58px; }
    .btn-power  { right: -4px; top: 230px; width: 4px; height: 92px; }
    .btn-camera { right: -4px; top: 540px; width: 4px; height: 64px; opacity: 0.85; }

    .iphone-bezel {
      position: relative;
      width: 100%;
      height: 100%;
      border-radius: 52px;
      background: #000;
      padding: 6px;
      overflow: hidden;
      box-shadow: inset 0 0 0 2px #101014;
    }
    .iphone-screen {
      position: relative;
      width: 100%;
      height: 100%;
      border-radius: 47px;
      overflow: hidden;
      background: #0a0a0d;
      display: flex;
      flex-direction: column;
    }
    /* iOS Status Bar + Dynamic Island */
    .ios-status-bar {
      position: relative;
      height: 46px;
      background: #0a0a0d;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 26px 0;
      direction: ltr;
      z-index: 20;
      flex-shrink: 0;
    }
    .ios-time {
      font-size: 14px;
      font-weight: 700;
      color: #fff;
      letter-spacing: -0.02em;
    }
    .dynamic-island {
      position: absolute;
      left: 50%;
      top: 10px;
      transform: translateX(-50%);
      width: 118px;
      height: 32px;
      background: #000;
      border-radius: 999px;
      box-shadow: 0 0 0 1px rgba(255,255,255,0.08);
      display: flex;
      align-items: center;
      justify-content: flex-end;
      padding-right: 11px;
    }
    .di-camera {
      width: 11px;
      height: 11px;
      border-radius: 50%;
      background: radial-gradient(circle at 35% 35%, #2c4a7c, #090d16 65%, #000);
      box-shadow: inset 0 0 2px rgba(120, 175, 255, 0.6);
    }
    .ios-indicators {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      font-weight: 700;
      color: #fff;
    }
    .battery {
      width: 24px;
      height: 12px;
      border: 1.5px solid rgba(255,255,255,0.85);
      border-radius: 3.5px;
      padding: 1.5px;
      position: relative;
    }
    .battery::after {
      content: '';
      position: absolute;
      right: -3.5px;
      top: 3px;
      width: 2px;
      height: 4px;
      border-radius: 0 2px 2px 0;
      background: rgba(255,255,255,0.8);
    }
    .battery-fill {
      width: 85%;
      height: 100%;
      border-radius: 1.5px;
      background: #2ecc8f;
    }
    .app-frame {
      flex: 1;
      width: 100%;
      border: 0;
      background: #0a0a0d;
    }
    .home-indicator {
      position: absolute;
      bottom: 7px;
      left: 50%;
      transform: translateX(-50%);
      width: 132px;
      height: 5px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.38);
      pointer-events: none;
      z-index: 30;
    }
  </style>
</head>
<body>
  <div class="stage">
    <aside class="side-panel">
      <div class="brand-pill"><span class="live-dot"></span> IPHONE 17 PRO MAX</div>
      <h1>تطبيق المالك — TALA Owner</h1>
      <p>معاينة حية لتطبيق Flutter الحقيقي متصل مباشرة بسيرفر TALA ERP مع تحديث تلقائي لحظي (SSE) للأرقام والتقارير.</p>
      <div class="cred-box">
        <div><strong>حساب المالك:</strong> <code>owner@tala.store</code></div>
        <div><strong>كلمة المرور:</strong> <code>Tala@2026!</code></div>
      </div>
      <div class="finish-row">
        <button class="finish-btn active" id="btnDesert" onclick="setFinish('desert')">تيتانيوم صحراوي</button>
        <button class="finish-btn" id="btnBlack" onclick="setFinish('black')">تيتانيوم أسود</button>
      </div>
    </aside>

    <div class="iphone-scale-wrap">
      <div class="iphone-17-pro-max">
        <div class="btn-side btn-action"></div>
        <div class="btn-side btn-vol-up"></div>
        <div class="btn-side btn-vol-dn"></div>
        <div class="btn-side btn-power"></div>
        <div class="btn-side btn-camera"></div>

        <div class="iphone-bezel">
          <div class="iphone-screen">
            <div class="ios-status-bar">
              <span class="ios-time" id="iosClock">9:41</span>
              <div class="dynamic-island"><span class="di-camera"></span></div>
              <div class="ios-indicators">
                <span>5G</span>
                <div class="battery"><div class="battery-fill"></div></div>
              </div>
            </div>
            <iframe class="app-frame" src="/app/" title="TALA Owner Mobile App"></iframe>
            <div class="home-indicator"></div>
          </div>
        </div>
      </div>
    </div>
  </div>
  <script>
    function updateClock() {
      const d = new Date();
      const h = String(d.getHours()).padStart(2, '0');
      const m = String(d.getMinutes()).padStart(2, '0');
      document.getElementById('iosClock').textContent = h + ':' + m;
    }
    updateClock();
    setInterval(updateClock, 15000);

    function setFinish(mode) {
      document.body.classList.toggle('black-titanium', mode === 'black');
      document.getElementById('btnDesert').classList.toggle('active', mode === 'desert');
      document.getElementById('btnBlack').classList.toggle('active', mode === 'black');
    }
  </script>
</body>
</html>`;

function proxyApi(req, res) {
  const headers = { ...req.headers };
  headers.host = `localhost:${API_TARGET_PORT}`;
  headers.origin = `https://localhost:${API_TARGET_PORT}`;
  delete headers.referer;
  delete headers['accept-encoding'];

  const proxyReq = https.request(
    {
      hostname: API_TARGET_HOST,
      port: API_TARGET_PORT,
      path: req.url,
      method: req.method,
      headers,
      rejectUnauthorized: false,
    },
    (proxyRes) => {
      const outHeaders = { ...proxyRes.headers };
      outHeaders['access-control-allow-origin'] = '*';
      res.writeHead(proxyRes.statusCode || 502, outHeaders);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'API proxy unreachable', detail: err.message }));
    }
  });

  req.pipe(proxyReq);
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath.startsWith('/api/')) {
    return proxyApi(req, res);
  }

  if (urlPath === '/' || urlPath === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(IPHONE_FRAME_HTML);
  }

  if (urlPath === '/app' || urlPath === '/app/') {
    const idx = path.join(WEB_DIR, 'index.html');
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    });
    return fs.createReadStream(idx).pipe(res);
  }

  if (urlPath.startsWith('/app/')) {
    const rel = decodeURIComponent(urlPath.slice('/app/'.length));
    const filePath = path.join(WEB_DIR, rel);
    if (filePath.startsWith(WEB_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      });
      return fs.createReadStream(filePath).pipe(res);
    }
    const idx = path.join(WEB_DIR, 'index.html');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return fs.createReadStream(idx).pipe(res);
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`TALA_IPHONE_PREVIEW_READY=http://localhost:${PORT}`);
});
