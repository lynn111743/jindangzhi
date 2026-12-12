const CACHE_NAME = 'jdz-site-v2';

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 放行健康检查、发布校验、接口与大体积媒体文件
  if (
    url.pathname === '/data.js' ||
    url.pathname === '/__health' ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/media/') ||
    url.searchParams.has('jdz_check') ||
    url.searchParams.has('jdz_qa') ||
    url.searchParams.has('jdz_r2_check')
  ) {
    return;
  }

  const isStaticOrData =
    url.pathname === '/' ||
    url.pathname.endsWith('/index.html') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.startsWith('/assets/');

  if (!isStaticOrData) return;

  // Stale-While-Revalidate: 先秒出缓存，同时后台静默更新
  event.respondWith(
    caches.open(CACHE_NAME).then(cache =>
      cache.match(req).then(cached => {
        const networkFetch = fetch(req, { cache: 'no-cache' })
          .then(res => {
            if (res && res.ok && res.type === 'basic') {
              cache.put(req, res.clone());
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    )
  );
});
