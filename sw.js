const CACHE_NAME = 'jdz-site-v5';

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k.startsWith('jdz-site-') && k !== CACHE_NAME).map(k => caches.delete(k)))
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

  // 页面与程序文件（html/js/css）：优先取最新版，网络慢于 2.5 秒才用缓存，保证更新发布后立即生效
  const isCode =
    url.pathname === '/' ||
    url.pathname.endsWith('/index.html') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css');
  const isAsset = url.pathname.startsWith('/assets/');

  if (!isCode && !isAsset) return;

  if (isCode) {
    event.respondWith(
      caches.open(CACHE_NAME).then(cache =>
        cache.match(req).then(cached => {
          const net = fetch(req, { cache: 'no-cache' }).then(async res => {
            if (res && res.ok && res.type === 'basic') await cache.put(req, res.clone()).catch(() => {});
            return res;
          });
          if (!cached) return net;
          event.waitUntil(net.catch(() => {}));
          const timeout = new Promise(resolve => setTimeout(() => resolve(cached), 2500));
          return Promise.race([net.catch(() => cached), timeout]);
        })
      )
    );
    return;
  }

  // 图片等静态资源：Stale-While-Revalidate
  event.respondWith(
    caches.open(CACHE_NAME).then(cache =>
      cache.match(req).then(cached => {
        const networkFetch = fetch(req, { cache: 'no-cache' })
          .then(res => {
            if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    )
  );
});
