(function () {
  'use strict';
  let pdfJsPromise = null;
  function ensurePdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfJsPromise) return pdfJsPromise;
    pdfJsPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = './assets/pdfjs/pdf.min.js';
      s.onload = () => {
        if (!window.pdfjsLib) { reject(new Error('PDF.js not ready')); return; }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = './assets/pdfjs/pdf.worker.min.js';
        resolve(window.pdfjsLib);
      };
      s.onerror = () => { pdfJsPromise = null; reject(new Error('PDF.js load failed')); };
      document.head.appendChild(s);
    });
    return pdfJsPromise;
  }

  async function renderBox(box) {
    if (!box || box.dataset.loaded || box.dataset.loading) return;
    const url = box.dataset.pdfUrl;
    if (!url) return;
    box.dataset.loading = '1';
    box.innerHTML = '<p style="margin:8px 0;font-size:14px;opacity:.75">正在加载讲义内容…</p>';
    try {
      const pdfjs = await ensurePdfJs();
      const doc = await pdfjs.getDocument({ url }).promise;
      box.innerHTML = '';
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const wrapWidth = Math.max(280, (box.clientWidth || 720) - 2);
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const vp1 = page.getViewport({ scale: 1 });
        const cssScale = wrapWidth / vp1.width;
        const viewport = page.getViewport({ scale: cssScale * dpr });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.cssText = 'display:block;width:100%;height:auto;border:1px solid rgba(120,90,40,.18);border-radius:4px;background:#fff;margin-top:8px';
        box.appendChild(canvas);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      }
      box.dataset.loaded = '1';
    } catch (_) {
      box.innerHTML = '<p style="margin:8px 0;font-size:14px;opacity:.75">讲义加载较慢或网络中断，<button type="button" class="badge pdf-retry-btn">点此重试</button></p>';
      const btn = box.querySelector('.pdf-retry-btn');
      if (btn) btn.onclick = () => { delete box.dataset.loading; renderBox(box); };
    } finally {
      delete box.dataset.loading;
    }
  }

  // 接管缓存旧版 app.js 生成的 iframe，转换为 PDF.js 网页内直看
  document.addEventListener('toggle', event => {
    const details = event.target;
    if (!(details instanceof HTMLDetailsElement) || !details.open) return;
    details.querySelectorAll('iframe[src*=".pdf"]').forEach(iframe => {
      const url = iframe.getAttribute('src');
      if (!url) return;
      const box = document.createElement('div');
      box.className = 'pdf-inline-viewer';
      box.dataset.pdfUrl = url;
      iframe.replaceWith(box);
      renderBox(box);
    });
  }, true);
})();
