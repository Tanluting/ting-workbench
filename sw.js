/* 婷工作台 · Service Worker
 * 策略：network-first（网络优先）+ 版本化缓存
 * 目的：部署新版本后用户一定能拿到最新文件，离线时回退缓存，绝不卡在旧版。
 * 版本号：每次大改后请把 CACHE 版本 +1（如 ting-app-v1 → ting-app-v2），旧缓存会被自动清除。
 */
const CACHE = 'ting-app-v1';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './icon.svg',
  './manifest.json'
];

self.addEventListener('install', (e) => {
  self.skipWaiting(); // 新 SW 立刻激活，不等旧页面关闭
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).catch(() => {})
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()) // 立即接管已在打开的页面
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // 跨域资源（Google 字体等）：网络优先，失败回退缓存，不影响离线体验
  if (url.origin !== self.location.origin) {
    e.respondWith(fetch(req).catch(() => caches.match(req)));
    return;
  }

  // 页面导航：网络优先，失败回退缓存首页（保证始终拿到最新 HTML/SW）
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const r = res.clone();
          caches.open(CACHE).then((c) => c.put(req, r));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // 同源静态资源：网络优先，成功则后台更新缓存；失败回退缓存（离线可用）
  e.respondWith(
    fetch(req)
      .then((res) => {
        const r = res.clone();
        caches.open(CACHE).then((c) => c.put(req, r));
        return res;
      })
      .catch(() => caches.match(req).then((m) => m || caches.match('./index.html')))
  );
});
