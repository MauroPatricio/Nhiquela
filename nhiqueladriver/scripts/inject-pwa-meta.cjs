const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');
const distDir = path.join(rootDir, 'dist');
const indexPath = path.join(distDir, 'index.html');

if (!fs.existsSync(distDir) || !fs.existsSync(indexPath)) {
  console.error('[PWA] dist/index.html não encontrado. Execute expo export --platform web primeiro.');
  process.exit(1);
}

for (const file of ['manifest.json', 'sw.js', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png']) {
  const src = path.join(publicDir, file);
  const dst = path.join(distDir, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dst);
  }
}

const leafletCssSrc = path.join(rootDir, 'node_modules', 'leaflet', 'dist', 'leaflet.css');
if (fs.existsSync(leafletCssSrc)) {
  fs.copyFileSync(leafletCssSrc, path.join(distDir, 'leaflet.css'));
}

let html = fs.readFileSync(indexPath, 'utf8');

const viewportTag = '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1, user-scalable=no" />';
if (/<meta\s+name=["']viewport["'][^>]*>/i.test(html)) {
  html = html.replace(/<meta\s+name=["']viewport["'][^>]*>/i, viewportTag);
} else {
  html = html.replace('</head>', `  ${viewportTag}\n</head>`);
}

const markerStart = '<!-- NHIQUELADRIVER_IOS_PWA_START -->';
const markerEnd = '<!-- NHIQUELADRIVER_IOS_PWA_END -->';
const pwaHeadBlock = `${markerStart}
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  <meta name="apple-mobile-web-app-title" content="Nhiquela Driver" />
  <meta name="theme-color" content="#7F00FF" />
  <link rel="manifest" href="/manifest.json" />
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
  <link id="leaflet-css" rel="stylesheet" href="/leaflet.css" />
  <style id="nhiqueladriver-pwa-ios-styles">
    html, body, #root {
      height: 100%;
      min-height: 100dvh;
      margin: 0;
      padding: 0;
      overscroll-behavior-y: none;
      -webkit-tap-highlight-color: transparent;
      -webkit-touch-callout: none;
      background-color: #0F172A;
    }
    body {
      padding-left: env(safe-area-inset-left);
      padding-right: env(safe-area-inset-right);
    }
  </style>
  <script>
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('/sw.js').catch(function () {});
      });
    }
  </script>
${markerEnd}`;

const existingRegex = new RegExp(`${markerStart}[\\s\\S]*?${markerEnd}`, 'm');
if (existingRegex.test(html)) {
  html = html.replace(existingRegex, pwaHeadBlock);
} else {
  html = html.replace('</head>', `${pwaHeadBlock}\n</head>`);
}

fs.writeFileSync(indexPath, html, 'utf8');
console.log('[PWA] Meta tags iOS e ficheiros PWA injetados em dist/index.html (Nhiquela Driver).');
