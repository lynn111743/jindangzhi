(function (root) {
  'use strict';
  class AudioRouter {
    constructor(hosts, options) {
      const o = options || {};
      this.hosts = hosts;
      this.r2 = o.r2 || false;
      this.scoreKey = this.r2 ? 'jdz_r2_audio_routes_v1' : 'jdz_audio_routes_v2';
      this.fetch = o.fetch || root.fetch.bind(root);
      this.now = o.now || Date.now;
      this.storage = o.storage;
      if (!this.storage) try { this.storage = root.localStorage; } catch (_) {}
      if (!this.storage) this.storage = {getItem:()=>null, setItem:()=>{}};
      this.timeout = o.timeout || 4500;
      this.scores = {};
      this.controllers = [];
      try { const scores = JSON.parse(this.storage.getItem(this.scoreKey) || '{}');
        if (scores && typeof scores === 'object') for (const [host, value] of Object.entries(scores)) {
          if (this.hosts.includes(host) && value && Number.isFinite(value.ms) && value.ms > 0 && Number.isFinite(value.at)) this.scores[host] = value;
        }
      } catch (_) {}
    }
    candidates(original) {
      let u;
      try { u = new URL(original); } catch (_) { return [original]; }
      return this.r2 ? this.hosts.map(host => host + u.pathname + u.search) : [original];
    }
    order(original) {
      const urls = this.candidates(original);
      return urls.map((u, index) => {
        const s = this.scores[new URL(u).origin];
        const fresh = s && this.now() - s.at < 300000;
        return {u, index, score: fresh ? s.ms : 100000 + index};
      }).sort((a,b) => a.score - b.score || a.index - b.index).map(x => x.u);
    }
    cancel() { this.controllers.forEach(c => c.abort()); this.controllers = []; }
    async rank(original) {
      this.cancel();
      const urls = this.candidates(original);
      if (urls.length < 2) return this.order(original);
      const recent = urls.every(u => {
        const s = this.scores[new URL(u).origin];
        return s && this.now() - s.at < 300000;
      });
      if (recent) return this.order(original);
      const controllers = urls.map(() => new AbortController());
      this.controllers = controllers;
      await Promise.all(urls.map(async (u, i) => {
        const controller = controllers[i], start = this.now();
        const timer = setTimeout(() => controller.abort(), this.timeout);
        let response;
        try {
          response = await this.fetch(u, {headers:{Range:'bytes=0-65535'}, credentials:'omit', signal:controller.signal});
          const range = response.headers.get('Content-Range') || '';
          const length = Number(response.headers.get('Content-Length'));
          if (response.status !== 206 || (range && !/^bytes 0-\d+\/\d+$/.test(range)) || /text\/html/.test(response.headers.get('Content-Type') || '') || length > 65536) throw Error('invalid media probe');
          const bytes = new Uint8Array(await response.arrayBuffer());
          const match = /^bytes 0-(\d+)\/(\d+)$/.exec(range);
          const marker = String.fromCharCode(...bytes.slice(0,4));
          const audioHeader = marker.startsWith('ID3') || (bytes[0] === 255 && (bytes[1] & 224) === 224) || ['OggS','fLaC','RIFF'].includes(marker) || String.fromCharCode(...bytes.slice(4,8)) === 'ftyp';
          if (!bytes.length || bytes.length > 65536 || (match && bytes.length !== Number(match[1]) + 1) || !audioHeader) throw Error('invalid media bytes');
          if (this.controllers !== controllers) return;
          this.scores[new URL(u).origin] = {ms:Math.max(1,this.now()-start), at:this.now()};
        } catch (_) {
          if (response && response.body) try { await response.body.cancel(); } catch (_) {}
        } finally { clearTimeout(timer); }
      }));
      if (this.controllers === controllers) {
        this.controllers = [];
        try { this.storage.setItem(this.scoreKey, JSON.stringify(this.scores)); } catch (_) {}
      }
      return this.order(original);
    }
  }
  root.JDZAudioRouter = AudioRouter;
})(typeof window === 'undefined' ? globalThis : window);

/* ==========================================================
   以法相見 · 二部律师法宝流通 —— 新版前端逻辑
   纯静态、无依赖；数据来自 data.js（window.SITE_DATA）
   ========================================================== */
(function () {
  'use strict';

  const D = window.SITE_DATA || { site: {}, categories: [], albums: [], qa: [] };
  if (D.site && (!D.site.title || /今[當当]知/.test(D.site.title))) D.site.title = '以法相見';
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const app = $('#app');
  const COLLECTION_R2 = 'https://erbulvshi.com';
  const R2_MIRRORS = [
    COLLECTION_R2
  ];
  function collectionPath(source) {
    if (typeof source !== 'string' || !source.startsWith(COLLECTION_R2 + '/')) return '';
    const path = source.slice(COLLECTION_R2.length);
    return /^\/media\/(?:download\/)?(?:qa|topic|albums)\//.test(path) ? path : '';
  }
  function collectionMediaUrl(source) {
    const path = collectionPath(source);
    return path && R2_MIRRORS.includes(location.origin) ? location.origin + path : source;
  }
  function collectionMediaSource(source) {
    const url = collectionMediaUrl(source);
    return `src="${esc(url)}"${url !== source ? ` data-r2-fallback="${esc(source)}"` : ''}`;
  }
  document.addEventListener('error', event => {
    const media = event.target;
    if (!media?.dataset?.r2Fallback) return;
    const fallback = media.dataset.r2Fallback;
    delete media.dataset.r2Fallback;
    const playing = media instanceof HTMLVideoElement && !media.paused;
    media.src = fallback;
    if (playing) media.play().catch(() => {});
  }, true);
  const PAGE = 60;
  const QA_CAT = '问答';
  const CHAPTER_SEP = ' / ';

  function chapterOrder(names) {
    const children = new Map([['', []]]);
    names.filter(Boolean).forEach(name => {
      let parent = '';
      name.split(CHAPTER_SEP).forEach(part => {
        const path = parent ? parent + CHAPTER_SEP + part : part;
        if (!children.has(parent)) children.set(parent, []);
        if (!children.get(parent).includes(path)) children.get(parent).push(path);
        if (!children.has(path)) children.set(path, []);
        parent = path;
      });
    });
    const paths = [];
    function visit(parent) { children.get(parent).forEach(path => { paths.push(path); visit(path); }); }
    visit('');
    return paths;
  }
  function originalFor(a, it) {
    const files = it.sourceFiles || [];
    if ((it.o || '').trim() || (it.ob || []).length) return { text: it.o || '', source: it.os || '', blocks: it.ob || [], files };
    let path = it.c || '';
    while (path) {
      const doc = (a.originals || {})[path];
      if (doc && ((doc.originalText || '').trim() || (doc.originalBlocks || []).length)) return { text: doc.originalText || '', source: doc.originalSource || '', blocks: doc.originalBlocks || [], files };
      path = path.includes(CHAPTER_SEP) ? path.slice(0, path.lastIndexOf(CHAPTER_SEP)) : '';
    }
    return { text: '', source: '', blocks: [], files };
  }
  function hasOriginalReading(original) {
    return !!(original.text.trim() || original.blocks.length || original.files.length);
  }
  function readingBlocks(blocks, fallback) {
    return blocks?.length ? blocks : (fallback || '').split(/\n{2,}/).filter(text => text.trim()).map(text => ({type: 'paragraph', text}));
  }

  function readingTextKey(text) {
    return (text || '').normalize('NFKC').replace(/[\s\u200b\ufeff]/g, '');
  }

  function trackReading(a, it) {
    const original = originalFor(a, it);
    const notes = readingBlocks(it.tb, it.t);
    const noteText = readingTextKey(notes.map(block => block.text || '').join(''));
    const images = new Set(notes.flatMap(block => (block.images || []).map(image => collectionMediaUrl(image.src))));
    const extra = readingBlocks(original.blocks, original.text).flatMap(block => {
      if (block.type === 'gallery') {
        const distinct = (block.images || []).filter(image => !images.has(collectionMediaUrl(image.src)));
        if (distinct.length) return [{...block, images: distinct}];
        return block.caption && !noteText.includes(readingTextKey(block.caption))
          ? [{type: 'paragraph', text: block.caption}] : [];
      }
      const key = readingTextKey(block.text);
      return key && !noteText.includes(key) ? [block] : [];
    });
    const paired = it.p && pdfUrl(a, it.p);
    const files = [...original.files,
      ...((it.attachments || []).filter(file => file.kind !== 'image' && file.kind !== 'video')),
      ...(paired ? [{url: paired, name: it.p}] : [])];
    const fileMap = new Map();
    for (const file of files) {
      if (!file.url || !/^(https?:\/\/|\/?media\/)/i.test(file.url)) continue;
      const href = collectionMediaUrl(file.url);
      if (!fileMap.has(href)) fileMap.set(href, {...file, url: href});
    }
    return { blocks: [...notes, ...extra], source: original.source, files: [...fileMap.values()],
      hasTranscript: !!(notes.length || extra.length || fileMap.size) };
  }

  function renderTranscript(it, reading) {
    const attrs = file => 'href="' + esc(file.url) + '" target="_blank" rel="noopener"';
    const fileHtml = reading.files.map(file => {
      const name = esc(file.name || '文稿');
      if (!/\.pdf(?:[?#]|$)/i.test(file.url)) return '<p><a class="badge" ' + attrs(file) + '>' + name + '</a></p>';
      return '<details class="reading-document"><summary>PDF · ' + name + '</summary><p><a ' + attrs(file) +
        '>打开 PDF</a></p><iframe loading="lazy" src="' + esc(file.url) + '" title="' + name + '"></iframe></details>';
    }).join('');
    const source = reading.source ? '<p class="reading-source">' + esc(reading.source) + '</p>' : '';
    return source + renderReadingBlocks(reading.blocks, '') + fileHtml;
  }

  function readingLabel(type) {
    return type === 'transcript' ? '讲记' : '配图';
  }

  function addAlbumReadingFiles(a) {
    const pdfs = [...(a.pdfs || []), a.pdf].filter(file => file?.u);
    const seen = new Set(a.items.flatMap(item => [
      item.p,
      ...(item.sourceFiles || []).flatMap(file => [file.url, file.name]),
      ...(item.attachments || []).flatMap(file => [file.url, file.name])
    ]).filter(Boolean));
    const audio = a.items.filter(item => item.u);
    const documentTitle = value => (value || '').normalize('NFKC').replace(/\.pdf$/i, '')
      .replace(/^T\d{4}\s*/i, '').replace(/【[^】]*】|\(全\)/g, '').replace(/\s+/g, '');
    const albumTitle = documentTitle(a.title);
    for (const pdf of pdfs) {
      if (seen.has(pdf.u) || seen.has(pdf.n)) continue;
      seen.add(pdf.u);
      if (pdf.n) seen.add(pdf.n);
      const file = {url: pdf.u, name: pdf.n || '文稿.pdf', kind: 'pdf'};
      const name = (pdf.n || '文稿').replace(/\.pdf$/i, '');
      const title = documentTitle(pdf.n);
      const reference = (pdf.n || '').match(/^T\d{4}(?!\d)/i)?.[0];
      const exact = title && a.items.find(item => documentTitle(item.n) === title);
      const cited = reference && audio.find(item => originalFor(a, item).source?.includes(reference));
      const volume = title && title === albumTitle && audio[0];
      const target = exact || cited || volume;
      if (target) {
        target.sourceFiles = [...(target.sourceFiles || []), file];
      } else {
        a.items.push({n: name, u: '', c: '讲记资料', t: '', i: [], p: '', sourceFiles: [file]});
      }
    }
  }

  /* ---------- 首页卷首法语（可在此自由增删或修改） ---------- */
  const HERO_VERSES = Array.isArray(D.site.verses) ? D.site.verses : window.JDZ_DEFAULT_VERSES;
  const VERSE_INTERVAL = 9000; // 自动切换间隔（毫秒）：放缓节奏，令人从容读完
  let homeCleanups = [];
  let isHomePage = false;
  function clearHomeEffects() {
    homeCleanups.forEach(fn => { try { fn(); } catch (e) { } });
    homeCleanups = [];
  }

  /* ---------- 四大分类定义与映射 ---------- */
  const FOUR_CATS = ['律部', '经部', '专题', '问答'];
  const CAT_META = {
    '律部': { ch: '律', desc: '广律原典 · 戒法行仪' },
    '经部': { ch: '经', desc: '佛说经典 · 因缘果报' },
    '专题': { ch: '法', desc: '专题开示 · 警策行持' },
    '问答': { ch: '释', desc: '持犯开遮 · 释疑解惑' }
  };
  const catMeta = c => CAT_META[c] || { ch: (c || '法').charAt(0), desc: '法宝流通' };

  // 将原有多级分类规范归并至「律部 / 经部 / 专题 / 问答」四大类
  const ALBUM_CAT_OVERRIDE = {
    'jindangzhi_wufenlv_yuanban_2026': '律部',
    'jindangzhi_sengqilv_yuanban_2026': '律部',
    'jindangzhi_shixiani_yuanban_2026': '律部',
    'jindangzhi_sangui_wujie_yuanban_2026': '律部',
    'jindangzhi_xuefoxingyi_yuanban_2026': '律部',
    'jindangzhi_bingtoulu_yuanban_2026': '经部',
    'jindangzhi_zimenchongxing_yuanban_2026': '经部',
    'jindangzhi_zhuanti_yuanban_2026': '专题',
    'jindangzhi_jinghuajianji_yuanban_2026': '专题',
    'jindangzhi_yimengmanyan_yuanban_2026': '专题',
    'jindangzhi_wujiazhihuan_yuanban_2026': '专题'
  };
  const ALBUM_ORDER = {
    // 律部排序：南山律与大部广律优先，继以律典导读、在家戒与行仪
    'jindangzhi_xingshichao_yuanban_2026': 1,
    'jindangzhi_jiemeoshu_yuanban_2026': 2,
    'jindangzhi_suijijieme_yuanban_2026': 3,
    'jindangzhi_shoujieyuanji_yuanban_2026': 4,
    'jindangzhi_biqiunijie_yuanban_2026': 5,
    'jindangzhi_dazhenglvzang_yuanban_2026': 6,
    'jindangzhi_wufenlv_yuanban_2026': 7,
    'jindangzhi_sengqilv_yuanban_2026': 8,
    'jindangzhi_shixiani_yuanban_2026': 9,
    'jindangzhi_sangui_wujie_yuanban_2026': 10,
    'jindangzhi_xuefoxingyi_yuanban_2026': 11,
    // 专题排序：专题开示、精华剪辑在前，继以一梦漫言与污家之患
    'jindangzhi_zhuanti_yuanban_2026': 1,
    'jindangzhi_jinghuajianji_yuanban_2026': 2,
    'jindangzhi_yimengmanyan_yuanban_2026': 3,
    'jindangzhi_wujiazhihuan_yuanban_2026': 4
  };
  function mapCategory(a) {
    if (ALBUM_CAT_OVERRIDE[a.id]) return ALBUM_CAT_OVERRIDE[a.id];
    const c = a.cat || '';
    if (c === '律部' || c === '律大典' || c === '律藏大典') return '律部';
    if (c === '经部' || c === '经部讲记' || c === '经部讲录') return '经部';
    if (c === '问答' || c === '学戒答疑' || c === '问答合集') return '问答';
    if (/五分律|僧祇律|沙弥|式叉|比丘|羯磨|行事钞|律藏|三归|五戒|八戒|行仪/.test(a.title || '')) return '律部';
    if (/经|宾头卢/.test(a.title || '')) return '经部';
    return '专题';
  }

  /* ---------- 数据预处理 ---------- */
  function topicTitle(name) {
    return (name || '').normalize('NFC').replace(/\.(?:mp3|m4a|wav|mp4|png|jpg|jpeg|webp|gif|docx?|txt|pdf)$/i, '').trim();
  }
  function organizeTopicOriginals(a) {
    if (a.id !== 'jindangzhi_zhuanti_yuanban_2026') return;
    const titles = new Map();
    const addTitle = item => {
      const title = topicTitle(item.n);
      titles.set(title, titles.has(title) ? null : item);
    };
    a.items.forEach(addTitle);
    const findItem = material => {
      const title = topicTitle(material.name);
      const variant = title.replace(/\s*[（(](?:原图|配图)[）)]$/, '').trim();
      return titles.get(topicTitle(material.questionKey)) || titles.get(title) || titles.get(variant) ||
        (material.kind === 'image' && titles.get(variant.replace(/[ _-]*\d+$/, ''))) || null;
    };
    const isOriginal = item => ['document', 'image'].includes(item.kind) && /^https?:\/\//i.test(item.url || '');
    const pictures = new Map();
    const addOriginal = (item, file) => {
      if (file.kind === 'image') {
        const group = pictures.get(item) || new Map();
        group.set(file.url, {src: file.url, name: file.name});
        pictures.set(item, group);
      } else {
        item.sourceFiles ||= [];
        if (!item.sourceFiles.some(other => other.url === file.url)) item.sourceFiles.push(file);
      }
    };
    for (const item of a.items) {
      if (!item.attachments) continue;
      item.attachments.filter(isOriginal).forEach(file => addOriginal(item, file));
      item.attachments = item.attachments.filter(file => !isOriginal(file));
    }
    a.materials = (a.materials || []).filter(file => {
      if (!isOriginal(file)) return true;
      let item = findItem(file);
      if (!item) {
        item = {n: topicTitle(file.name), u: '', s: 0, c: file.chapter || a.title, t: '', i: [], p: ''};
        a.items.push(item);
        addTitle(item);
      }
      addOriginal(item, file);
      return false;
    });
    for (const [item, group] of pictures) {
      const blocks = (item.ob || []).slice();
      const embedded = blocks.flatMap(block => block.images || []);
      const images = [...group.values()].filter(image => !embedded.some(other =>
        other.src === image.src || (other.name && topicTitle(other.name) === topicTitle(image.name))));
      if (!images.length) continue;
      if (!blocks.length && (item.o || '').trim()) blocks.push({type: 'paragraph', text: item.o});
      blocks.push({type: 'gallery', images});
      item.ob = blocks;
    }
    a.videoOriginals = new Map();
    for (const item of a.items) {
      for (const file of item.attachments || []) if (file.kind === 'video') a.videoOriginals.set(file.url, item);
    }
    for (const file of a.materials) {
      if (file.kind === 'video') {
        const item = findItem(file);
        if (item) a.videoOriginals.set(file.url, item);
      }
    }
  }

  const albums = D.albums.map((a, ai) => {
    organizeTopicOriginals(a);
    addAlbumReadingFiles(a);
    a.cat = mapCategory(a);
    a.items.forEach((it, i) => { it.idx = i; it.key = a.id + '#' + i; });
    // 按篇章顺序分组
    const order = chapterOrder((a.chapters || []).concat(a.items.map(it => it.c)));
    a.groups = order.map(c => ({ name: c, items: a.items.filter(it => it.c === c) }));
    const noCh = a.items.filter(it => !it.c);
    if (noCh.length) a.groups.push({ name: '', items: noCh });
    a.ordered = a.groups.flatMap(g => g.items);
    a.groups.forEach(g => { g.allItems = a.ordered.filter(it => !g.name ? !it.c : it.c === g.name || (it.c || '').startsWith(g.name + CHAPTER_SEP)); });
    a.playable = a.ordered.filter(it => it.u);
    a.color = /^c[1-6]$/.test(a.cover?.color || '') ? a.cover.color : 'c' + ((ai % 6) + 1);
    return a;
  });
  albums.sort((x, y) => {
    const cx = FOUR_CATS.indexOf(x.cat), cy = FOUR_CATS.indexOf(y.cat);
    if (cx !== cy) return cx - cy;
    return (Number.isFinite(x.shelfOrder) ? x.shelfOrder : ALBUM_ORDER[x.id] || 99) - (Number.isFinite(y.shelfOrder) ? y.shelfOrder : ALBUM_ORDER[y.id] || 99);
  });
  const albumById = Object.fromEntries(albums.map(a => [a.id, a]));
  const visibleAlbums = albums.filter(a => !(a.cat === QA_CAT && !a.playable.length));
  const qaAlbum = albumById['jindangzhi_wenda_yuanban_2026'];
  const qaCollection = !D.qa.length && qaAlbum?.playable.length ? qaAlbum : null;
  const qaCount = qaCollection ? qaCollection.items.length : D.qa.length;
  const cats = FOUR_CATS.filter(c => c === QA_CAT ? (D.qa.length > 0 || albums.some(a => a.cat === c)) : albums.some(a => a.cat === c));
  const totalAudio = albums.reduce((n, a) => n + a.playable.length, 0);
  const totalText = albums.reduce((n, a) => n + a.items.filter(i => i.t || (i.tb || []).length || hasOriginalReading(originalFor(a, i))).length, 0);

  /* ---------- 工具函数 ---------- */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enc = encodeURIComponent;
  const fmtTime = s => {
    if (!isFinite(s) || s < 0) s = 0;
    const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = Math.floor(s % 60);
    const p = n => String(n).padStart(2, '0');
    return (h ? h + ':' + p(m) : p(m)) + ':' + p(ss);
  };
  const fmtSize = b => b ? (b / 1048576).toFixed(1) + ' MB' : '';
  const paras = t => esc(t).split(/\n\s*\n|\n/).map(s => s.trim()).filter(Boolean).map(s => '<p>' + s + '</p>').join('');
  const hl = (text, q) => {
    const e = esc(text);
    if (!q) return e;
    const qe = esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return e.replace(new RegExp(qe, 'gi'), m => '<mark>' + m + '</mark>');
  };
  const store = {
    get(k, d) { try { const v = localStorage.getItem('jdz_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('jdz_' + k, JSON.stringify(v)); } catch (e) { } }
  };
  let toastTimer;
  const toast = msg => {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  };
  const ICON = {
    play: '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg>',
    prev: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
    arrow: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4.2-4.2"/></svg>',
    book: '<svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>',
    headphone: '<svg viewBox="0 0 24 24"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="7" rx="1"/><rect x="17" y="14" width="4" height="7" rx="1"/></svg>'
  };
  const directMedia = source => /^(?:https?:\/\/|\/?media\/)/i.test(source || '') ? source : '';
  const imgUrl = (a, name) => directMedia(name) || (a.materials || [])
    .find(file => file.kind === 'image' && file.name === name)?.url || '';
  const pdfUrl = (a, name) => directMedia(name) || (a.pdfs || []).concat(a.pdf ? [a.pdf] : [])
    .find(file => file.n === name)?.u || (a.materials || []).find(file => file.name === name)?.url || '';


  /* ---------- 导航 ---------- */
  function catHref(c) { return c === QA_CAT ? '#/qa' : '#/c/' + enc(c); }
  function buildNav() {
    const links = [['#/', '首页']].concat(cats.map(c => [catHref(c), c]), [['#/downloads', '下载']]);
    const pretty = h => h.split('jindangzhi_').join('yifaxiangjian_');
    $('#nav').innerHTML = links.map(([h, t]) => {
      const main = `<a href="${h}" data-href="${h}">${esc(t)}</a>`;
      const list = (t === '首页' || t === QA_CAT || h === '#/downloads') ? [] : visibleAlbums.filter(a => a.cat === t);
      if (!list.length) return main;
      return `<div class="nav-item">${main}<div class="nav-menu">${list.map(a => `<a href="${pretty('#/a/' + enc(a.id))}" title="${esc(a.title)}">${esc(a.title)}</a>`).join('')}<a class="nav-home" href="#/">回到首页</a></div></div>`;
    }).join('');
    $('#drawerNav').innerHTML = links.map(([h, t]) => {
      const n = t === '首页' || h === '#/downloads' ? '' : (t === QA_CAT ? qaCount + ' 则' : albums.filter(a => a.cat === t).reduce((s, a) => s + a.playable.length, 0) + ' 讲');
      const main = `<a href="${h}" data-href="${h}"><span>${esc(t)}</span><small>${n}</small></a>`;
      const list = (t === '首页' || t === QA_CAT || h === '#/downloads') ? [] : visibleAlbums.filter(a => a.cat === t);
      if (!list.length) return main;
      return `<div class="drawer-group"><div class="drawer-row">${main}<button type="button" class="drawer-toggle" aria-label="展开${esc(t)}专栏" aria-expanded="false"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button></div><div class="drawer-sub">${list.map(a => `<a href="${pretty('#/a/' + enc(a.id))}">${esc(a.title)}</a>`).join('')}<a class="drawer-home" href="#/">回到首页</a></div></div>`;
    }).join('');
    $('#drawerNav').onclick = e => {
      const b = e.target.closest('.drawer-toggle');
      if (!b) return;
      const g = b.closest('.drawer-group'), open = g.classList.toggle('open');
      b.setAttribute('aria-expanded', open);
    };
  }
  function markNav(key) {
    $$('#nav a, #drawerNav a').forEach(a => a.classList.toggle('active', a.dataset.href === key));
  }

  /* ---------- 路由 ---------- */
  function parseHash() {
    const h = (decodeURIComponent(location.hash.replace(/^#/, '')) || '/').split('yifaxiangjian_').join('jindangzhi_');
    const [path, query] = h.split('?');
    const parts = path.split('/').filter(Boolean);
    const q = {};
    (query || '').split('&').forEach(kv => { if (kv) { const [k, v] = kv.split('='); q[k] = v || ''; } });
    return { parts, q };
  }
  /* 地址栏与链接中的 jindangzhi_ 显示为 yifaxiangjian_（内部数据 ID 不变） */
  function prettyUrl() {
    $$('a[href^="#"][href*="jindangzhi_"]').forEach(a => a.setAttribute('href', a.getAttribute('href').split('jindangzhi_').join('yifaxiangjian_')));
    if (location.hash.includes('jindangzhi_')) history.replaceState(null, '', location.hash.split('jindangzhi_').join('yifaxiangjian_'));
  }
  let lastRoute = '';
  function route() {
    clearHomeEffects();
    const { parts, q } = parseHash();
    const key = parts.join('/');
    const sameAlbum = lastRoute.split('/')[0] === 'a' && parts[0] === 'a' && lastRoute.split('/')[1] === parts[1];
    lastRoute = key;
    closeDrawer(); closeSearch();
    let navKey = '#/';
    isHomePage = false;
    if (parts[0] === 'c' && parts[1]) { renderCategory(parts[1]); navKey = catHref(parts[1]); }
    else if (parts[0] === 'a' && albumById[parts[1]]) { const a = albumById[parts[1]]; renderAlbum(a, parts[2], q.t, sameAlbum, q.p); navKey = catHref(a.cat); }
    else if (parts[0] === 'qa') {
      if (qaCollection) renderAlbum(qaCollection);
      else renderQA(parts[1], q.id);
      navKey = '#/qa';
    }
    else if (parts[0] === 'downloads') { renderDownloads(); navKey = '#/downloads'; }
    else if (parts[0] === 's') { renderSearch(parts.slice(1).join('/')); navKey = ''; }
    else { isHomePage = true; renderHome(); }
    markNav(navKey);
    prettyUrl();
    if (!sameAlbum && !q.t && !q.id) window.scrollTo(0, 0);
    syncTopbar();
    syncPlaying();
  }

  /* ---------- 书卡 ---------- */
  function bookCard(a, opts) {
    const n = a.playable ? a.playable.length : 0, tx = a.items ? a.items.filter(i => i.t).length : 0;
    const meta = (opts && opts.meta) || [n ? n + ' 讲' : '', !n && tx ? tx + ' 篇' : ''].filter(Boolean).join(' · ');
    const href = (opts && opts.href) || ('#/a/' + enc(a.id));
    const rev = opts && typeof opts === 'object' && opts.reveal ? ` reveal" style="--delay:${(opts.delay || 0).toFixed(2)}s` : '';
    return `<a class="book${rev}" href="${href}">
      ${window.JDZBookCover.render(a, a.color)}
      <div class="book-name">${esc(a.title)}</div>
      <div class="book-meta">${esc(meta)}</div>
    </a>`;
  }

  /* ---------- 首页 ---------- */
  function formatHeadline(s) {
    return esc(s).replace(/\s*·\s*/g, '<span class="dot">·</span>');
  }
  function renderHome() {
    document.title = '毗尼学处 · ' + (D.site.title || '以法相見');
    const last = store.get('last');
    const la = last && albumById[last.a];
    const lt = la && la.items[last.i];
    const resume = lt ? `<div class="resume reveal"><span class="tag">继续收听</span><span class="t">${esc(la.title)} · ${esc(lt.n)}</span><button class="btn btn-primary btn-sm" id="resumeBtn">${ICON.play} 续听</button></div>` : '';
    const catCards = cats.map((c, idx) => {
      const m = catMeta(c);
      const cnt = c === QA_CAT ? qaCount + ' 则' : albums.filter(a => a.cat === c).length + ' 类 · ' + albums.filter(a => a.cat === c).reduce((s, a) => s + a.playable.length, 0) + ' 讲';
      return `<a class="cat-card reveal" style="--delay:${(idx * 0.07).toFixed(2)}s" href="${catHref(c)}" data-char="${esc(m.ch)}"><span class="cat-icon">${esc(m.ch)}</span><div><h3>${esc(c)}</h3><p>${esc(m.desc)}</p><p>${cnt}</p></div></a>`;
    }).join('');
    const blocks = cats.map(c => {
      if (c === QA_CAT) {
        const qaPlayable = visibleAlbums.filter(a => a.cat === QA_CAT);
        const cards = [];
        if (D.qa.length) {
          cards.push(bookCard({ id: 'qa', title: '问答合集', color: 'c4' }, { reveal: true, delay: 0, href: '#/qa', meta: D.qa.length + ' 则' }));
        }
        qaPlayable.forEach((a, idx) => cards.push(bookCard(a, { reveal: true, delay: Math.min((idx + 1) * 0.06, 0.36) })));
        if (!cards.length) return '';
        return `<div class="cat-block">
          <div class="cat-block-head reveal"><h3>${esc(c)}<small>${esc(catMeta(c).desc)}</small></h3><a class="more-link" href="${catHref(c)}">查看全部 ${ICON.arrow}</a></div>
          <div class="book-grid">${cards.join('')}</div>
        </div>`;
      }
      const list = visibleAlbums.filter(a => a.cat === c);
      if (!list.length) return '';
      return `<div class="cat-block">
        <div class="cat-block-head reveal"><h3>${esc(c)}<small>${esc(catMeta(c).desc)}</small></h3><a class="more-link" href="${catHref(c)}">查看全部 ${ICON.arrow}</a></div>
        <div class="book-grid">${list.map((a, idx) => bookCard(a, { reveal: true, delay: Math.min(idx * 0.06, 0.36) })).join('')}</div>
      </div>`;
    }).join('');
    const firstVerse = HERO_VERSES[0] || {text:'',cite:''};
    const verseDots = HERO_VERSES.length > 1 ? HERO_VERSES.map((_, i) => `<button class="verse-dot${i === 0 ? ' active' : ''}" data-vi="${i}" aria-label="第 ${i + 1} 句法语"></button>`).join('') : '';
    const motes = [
      'left:56%;top:68%;width:9px;height:9px;--dur:9s;--del:0s;--dx:28px',
      'left:68%;top:54%;width:7px;height:7px;--dur:11s;--del:1.4s;--dx:-30px',
      'left:78%;top:72%;width:11px;height:11px;--dur:10s;--del:2.8s;--dx:24px',
      'left:62%;top:80%;width:8px;height:8px;--dur:12s;--del:.8s;--dx:34px',
      'left:86%;top:46%;width:9px;height:9px;--dur:13s;--del:3.2s;--dx:-24px',
      'left:72%;top:36%;width:6px;height:6px;--dur:9.5s;--del:4.5s;--dx:22px',
      'left:90%;top:64%;width:8px;height:8px;--dur:11.5s;--del:1.9s;--dx:-26px',
      'left:50%;top:76%;width:7px;height:7px;--dur:10.5s;--del:5.2s;--dx:30px',
      'left:82%;top:28%;width:6px;height:6px;--dur:12.5s;--del:2.1s;--dx:-18px',
      'left:64%;top:44%;width:10px;height:10px;--dur:11s;--del:6.0s;--dx:20px'
    ].map(s => `<i style="${s}"></i>`).join('');
    const titleChars = Array.from(D.site.title || '以法相見').map((ch, i) => `<span class="ink-ch" style="--cd:${(0.1 + i * 0.35).toFixed(2)}s">${esc(ch)}</span>`).join('');
    app.innerHTML = `<div class="page-enter">
      <section class="hero" id="hero">
        <div class="hero-bg" id="heroBg">
          <div class="hero-sun" aria-hidden="true"><span class="sun-rays"></span><span class="sun-core"></span></div>
          <div class="hero-fg" aria-hidden="true"></div>
          <div class="hero-goldwash" aria-hidden="true"></div>
        </div>
        <div class="hero-mist" aria-hidden="true"></div>
        <div class="hero-motes" aria-hidden="true">${motes}</div>
        <div class="hero-inner">
          <div class="hero-title-wrap">
            <div class="hero-title">${titleChars}</div>
            <span class="brand-seal seal-mark">二部律师</span>
          </div>
          <div class="hero-divider" aria-hidden="true"></div>
          <div class="hero-copy"${HERO_VERSES.length ? '' : ' hidden'}>
            <div class="hero-verse hero-stagger" id="heroVerse" style="--d:.42s;--verse-dur:${VERSE_INTERVAL}ms">
              <div class="verse-stage" id="verseStage">
                <div class="verse-text" id="verseText">${esc(firstVerse.text)}</div>
                <div class="verse-foot">
                  <cite id="verseCite">——${esc(firstVerse.cite)}</cite>
                  ${HERO_VERSES.length > 1 ? `<div class="verse-dots" id="verseDots">${verseDots}</div>` : ''}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <div class="stats reveal">
        <div class="stat"><b data-target="${albums.length}">${albums.length}</b><span>部法宝</span></div>
        <div class="stat"><b data-target="${totalAudio}">${totalAudio}</b><span>讲音声</span></div>
        <div class="stat"><b data-target="${totalText}">${totalText}</b><span>篇文字</span></div>
        <div class="stat"><b data-target="${qaCount}">${qaCount}</b><span>则问答</span></div>
      </div>
      ${resume}
      <section class="section"><div class="wrap">
        <div class="section-head reveal"><h2>法宝部类</h2><p>毗尼住世 · 正法久住</p></div>
        <div class="cat-grid">${catCards}</div>
      </div></section>
      <section class="verse-band reveal">
        <blockquote><span class="vb-line" style="--ld:.15s">汝等比丘，于我灭后，当尊重珍敬波罗提木叉，</span><br><span class="vb-line" style="--ld:.65s">如暗遇明，贫人得宝。</span><br><span class="vb-line" style="--ld:1.15s">当知此则是汝大师，若我住世，无异此也。</span></blockquote>
        <cite>——《佛垂般涅槃略说教诫经》</cite>
      </section>
      <section class="section" id="library"><div class="wrap">
        <div class="section-head reveal"><h2>经律总览</h2><p>听闻正法 · 法随法行</p></div>
        ${blocks}
      </div></section>
    </div>`;
    const rb = $('#resumeBtn');
    if (rb) rb.onclick = () => playTrack(la, last.i, last.t || 0);
    const lib = $('a[href="#library"]', app);
    if (lib) lib.onclick = e => { e.preventDefault(); $('#library').scrollIntoView({ behavior: 'smooth' }); };
    initHeroVerses();
    initHomeAnimations();
  }

  /* ---------- 首页卷首法语切换动画 ---------- */
  function initHeroVerses() {
    if (HERO_VERSES.length <= 1) return;
    const box = $('#heroVerse');
    const stage = $('#verseStage');
    const textEl = $('#verseText');
    const citeEl = $('#verseCite');
    const dotsWrap = $('#verseDots');
    const progEl = $('#verseProgress');
    if (!box || !stage || !textEl || !citeEl) return;

    let idx = 0;
    let switching = false;
    let paused = false;
    let timer = null;
    let swapTimer = null;
    let endTimer = null;
    let startedAt = Date.now();
    let remaining = VERSE_INTERVAL;

    const restartBar = () => {
      box.classList.remove('running', 'paused');
      if (progEl) void progEl.offsetWidth; // 强制重排以重启进度条动画
      box.classList.add('running');
      if (paused) box.classList.add('paused');
    };
    const updateDots = () => {
      if (!dotsWrap) return;
      $$('.verse-dot', dotsWrap).forEach((d, i) => d.classList.toggle('active', i === idx));
    };
    const schedule = (ms) => {
      clearTimeout(timer);
      remaining = ms;
      startedAt = Date.now();
      if (paused || document.hidden) return;
      timer = setTimeout(() => goTo((idx + 1) % HERO_VERSES.length), ms);
    };
    const goTo = (nextIdx) => {
      const target = (nextIdx + HERO_VERSES.length) % HERO_VERSES.length;
      if (target === idx && !switching) return;
      switching = true;
      clearTimeout(timer);
      clearTimeout(swapTimer);
      clearTimeout(endTimer);
      idx = target;
      updateDots();
      stage.classList.remove('is-entering', 'is-leaving');
      void stage.offsetWidth;
      stage.classList.add('is-leaving');
      swapTimer = setTimeout(() => {
        const v = HERO_VERSES[idx];
        textEl.textContent = v.text;
        citeEl.textContent = '——' + v.cite;
        stage.classList.remove('is-leaving');
        void stage.offsetWidth;
        stage.classList.add('is-entering');
        restartBar();
        endTimer = setTimeout(() => {
          stage.classList.remove('is-entering');
          switching = false;
          schedule(VERSE_INTERVAL);
        }, 1220);
      }, 660);
    };

    const pause = () => {
      if (paused) return;
      paused = true;
      clearTimeout(timer);
      remaining = Math.max(800, remaining - (Date.now() - startedAt));
      box.classList.add('paused');
    };
    const resume = () => {
      if (!paused) return;
      paused = false;
      box.classList.remove('paused');
      if (!switching) schedule(remaining);
    };

    const prevBtn = $('#versePrev');
    const nextBtn = $('#verseNext');
    if (prevBtn) prevBtn.onclick = () => goTo((idx - 1 + HERO_VERSES.length) % HERO_VERSES.length);
    if (nextBtn) nextBtn.onclick = () => goTo((idx + 1) % HERO_VERSES.length);
    if (dotsWrap) {
      dotsWrap.onclick = e => {
        const d = e.target.closest('.verse-dot');
        if (d) goTo(+d.dataset.vi);
      };
    }

    box.addEventListener('mouseenter', pause);
    box.addEventListener('mouseleave', resume);
    box.addEventListener('focusin', pause);
    box.addEventListener('focusout', resume);
    const onVis = () => { document.hidden ? pause() : resume(); };
    document.addEventListener('visibilitychange', onVis);

    restartBar();
    schedule(VERSE_INTERVAL);

    homeCleanups.push(() => {
      clearTimeout(timer);
      clearTimeout(swapTimer);
      clearTimeout(endTimer);
      document.removeEventListener('visibilitychange', onVis);
    });
  }

  /* ---------- 首页滚动渐现、数字递增与轻微视差 ---------- */
  function initHomeAnimations() {
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const reveals = $$('.reveal', app);
    const animateCount = (el) => {
      const target = +el.dataset.target || 0;
      if (reduced || !target) { el.textContent = target; return; }
      const dur = target > 500 ? 1200 : 850;
      const start = performance.now();
      const tick = (now) => {
        const p = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(target * eased);
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };

    if (reduced || !('IntersectionObserver' in window)) {
      reveals.forEach(el => el.classList.add('is-visible'));
    } else {
      let counted = false;
      const io = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          el.classList.add('is-visible');
          if (!counted && el.classList.contains('stats')) {
            counted = true;
            $$('b[data-target]', el).forEach(animateCount);
          }
          io.unobserve(el);
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -32px 0px' });
      reveals.forEach(el => io.observe(el));
      homeCleanups.push(() => io.disconnect());
    }

    // 轻微水墨背景视差
    const heroBg = $('#heroBg');
    const heroEl = $('#hero');
    if (heroBg && heroEl && !reduced) {
      let ticking = false;
      const onScroll = () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => {
          const y = window.scrollY;
          const h = heroEl.offsetHeight || 700;
          if (y <= h) heroBg.style.translate = `0 ${(y * 0.14).toFixed(1)}px`;
          ticking = false;
        });
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      homeCleanups.push(() => window.removeEventListener('scroll', onScroll));
    }
  }

  /* ---------- 分类页 ---------- */
  function renderCategory(c) {
    const list = visibleAlbums.filter(a => a.cat === c);
    document.title = '毗尼学处 · ' + (D.site.title || '以法相見');
    const n = list.reduce((s, a) => s + a.playable.length, 0);
    app.innerHTML = `<div class="page-enter">
      ${pageHead([['#/', '首页']], c, `<span>共 <b>${list.length}</b> 部</span><span><b>${n}</b> 讲音声</span><span>${esc(catMeta(c).desc)}</span>`)}
      <section class="section" style="padding-top:48px"><div class="wrap">
        ${list.length ? `<div class="book-grid">${list.map(bookCard).join('')}</div>` : '<div class="empty">此门类暂无内容</div>'}
      </div></section>
    </div>`;
  }
  function pageHead(crumbs, title, desc, actions) {
    return `<section class="page-head"><div class="wrap">
      <div class="crumbs">${crumbs.map(([h, t]) => `<a href="${h}">${esc(t)}</a><i>/</i>`).join('')}<span>${esc(title)}</span></div>
      <h1>${esc(title)}</h1>
      ${desc ? `<div class="desc">${desc}</div>` : ''}
      ${actions ? `<div class="actions">${actions}</div>` : ''}
    </div></section>`;
  }

  /* ---------- 专栏详情 ---------- */
  let albumState = null;
  const chapterExpansion = new Map();
  const readingStates = new Map();
  const usesClipPages = a => a.id === 'jindangzhi_jinghuajianji_yuanban_2026';
  const CLIPS_PER_PAGE = 50;
  function clipPageHref(a, page) {
    return '#/a/' + enc(a.id).replace('jindangzhi_', 'yifaxiangjian_') + ('?p=' + page);
  }
  function clipCatalog(a, page) {
    const total = a.ordered.length;
    const pages = Math.ceil(total / CLIPS_PER_PAGE);
    const start = (page - 1) * CLIPS_PER_PAGE + 1;
    const end = Math.min(total, page * CLIPS_PER_PAGE);
    const options = Array.from({ length: pages }, (_, i) => {
      const first = i * CLIPS_PER_PAGE + 1, last = Math.min(total, first + CLIPS_PER_PAGE - 1);
      return '<option value="' + (i + 1) + '"' + (page === i + 1 ? ' selected' : '') + '>第 ' + first + '–' + last + ' 条</option>';
    }).join('');
    return '<nav class="clip-catalog" aria-label="讲次导航">' +
      '<div class="clip-catalog-count"><span>全部讲次</span><small>' + total + ' 条</small></div>' +
      '<label class="clip-catalog-select"><span>跳至讲次</span><select data-clip-page>' + options + '</select></label>' +
      '<div class="clip-catalog-pager">' +
      (page > 1 ? '<a class="badge" href="' + clipPageHref(a, page - 1) + '">上一组</a>' : '<button class="badge" disabled>上一组</button>') +
      (page < pages ? '<a class="badge" href="' + clipPageHref(a, page + 1) + '">下一组</a>' : '<button class="badge" disabled>下一组</button>') +
      '</div></nav>';
  }
  app.addEventListener('change', e => {
    if (e.target.matches('[data-clip-page]') && albumState) {
      location.hash = clipPageHref(albumState.a, Number(e.target.value));
    }
  });


  function chapterLinks(a, selected, focusIdx) {
    const selectedName = a.groups[selected] && a.groups[selected].name;
    const opened = chapterExpansion.get(a.id) || new Map();
    const nodes = new Map(a.groups.filter(g => g.name).map((g, i) => [g.name, { g, index: a.groups.indexOf(g), children: [] }]));
    const roots = [];
    nodes.forEach((node, path) => {
      const parent = path.includes(CHAPTER_SEP) ? path.slice(0, path.lastIndexOf(CHAPTER_SEP)) : '';
      if (parent && nodes.has(parent)) nodes.get(parent).children.push(node); else roots.push(node);
    });
    const materialCount = path => (a.materials || []).filter(x => !path || x.chapter === path || (x.chapter || '').startsWith(path + CHAPTER_SEP)).length;
    const link = node => `<a href="#/a/${enc(a.id)}/${node.index}" class="${selected === node.index ? 'active' : ''}"${selected === node.index && focusIdx == null ? ' aria-current="page"' : ''}><span>${esc(node.g.name.split(CHAPTER_SEP).pop() || (roots.length ? '未分篇章' : a.title))}</span><small>${node.g.allItems.length || (materialCount(node.g.name) ? materialCount(node.g.name) + '份资料' : 0)}</small></a>`;
    const ordinal = n => {
      const digits = '零一二三四五六七八九';
      if (n < 10) return digits[n];
      if (n < 100) return (n < 20 ? '' : digits[Math.floor(n / 10)]) + '十' + (n % 10 ? digits[n % 10] : '');
      return String(n);
    };
    const lectures = node => node.g.items.map((it, i) => {
      const current = focusIdx != null && +focusIdx === it.idx;
      return `<li class="chapter-track"><a href="#/a/${enc(a.id)}/${node.index}?t=${it.idx}" data-chapter-track="${it.idx}" class="${current ? 'active' : ''}"${current ? ' aria-current="page"' : ''} title="${esc(it.n)}"><span class="chapter-lecture-number">第${ordinal(i + 1)}讲</span><span class="chapter-lecture-name">${esc(it.n)}</span></a></li>`;
    }).join('');
    const render = node => {
      if (!node.children.length && !node.g.items.length) return `<li class="chapter-leaf">${link(node)}</li>`;
      const containsFocus = focusIdx != null && node.g.allItems.some(it => it.idx === +focusIdx);
      const isOpen = containsFocus || (opened.has(node.g.name) ? opened.get(node.g.name) : a.groups.length === 1 || !!(selectedName && (selectedName === node.g.name || selectedName.startsWith(node.g.name + CHAPTER_SEP))));
      return `<li><details data-chapter-branch="${esc(node.g.name)}"${isOpen ? ' open' : ''}><summary><span class="chapter-chevron" aria-hidden="true">›</span>${link(node)}</summary><ul>${lectures(node)}${node.children.map(render).join('')}</ul></details></li>`;
    };
    const other = a.groups.findIndex(g => !g.name);
    const flat = a.groups.length === 1 && !!a.groups[0].name && a.items.every(it => (it.c || '') === a.groups[0].name);
    const allLink = flat ? '' : `<a class="chapter-all ${selected < 0 ? 'active' : ''}" href="#/a/${enc(a.id)}"><span>全部篇章</span><small>${a.items.length || (materialCount('') ? materialCount('') + '份资料' : 0)}</small></a>`;
    return `${allLink}<ul class="chapter-tree">${roots.map(render).join('')}${other >= 0 ? render({ g: a.groups[other], index: other, children: [] }) : ''}</ul>`;
  }
  app.addEventListener('toggle', e => {
    const el = e.target;
    if (!el.matches('details[data-chapter-branch]') || !albumState) return;
    if (!chapterExpansion.has(albumState.a.id)) chapterExpansion.set(albumState.a.id, new Map());
    chapterExpansion.get(albumState.a.id).set(el.dataset.chapterBranch, el.open);
  }, true);
  function albumVideos(a) {
    const entries = (a.materials || []).concat(a.items.flatMap(item => item.attachments || []));
    const videos = entries.filter(x => x.kind === 'video' && /^https?:\/\//i.test(x.url || ''));
    return [...new Map(videos.map(video => [video.url, video])).values()];
  }
  function cloudMaterials(rows, heading, a) {
    if (!rows.length) return '';
    const tight = '<style>.video-item>summary{display:flex;gap:14px;align-items:flex-start;list-style:none;cursor:pointer}.video-item>summary::-webkit-details-marker{display:none}.video-item>summary .badge{font-size:12px;padding:1px 8px}.video-item iframe{width:100%;height:70vh;border:1px solid rgba(120,90,40,.18);border-radius:4px;background:#fff}</style>';
    const body = rows.map(x => {
      if (x.kind !== 'video') {
        return `<details style="margin:12px 0"><summary style="display:flex;align-items:center;gap:12px">${x.poster ? `<img loading="lazy" src="${esc(x.poster)}" alt="" style="width:108px;height:61px;object-fit:cover;border-radius:4px;flex:none">` : ''}<span>${esc(x.name)}</span> <small>${esc(x.chapter || '')}</small></summary><p><a href="${esc(collectionMediaUrl(x.url))}" target="_blank" rel="noopener">查看／下载原稿</a></p></details>`;
      }
      const pdf = (x.docs || []).find(d => /\.pdf$/i.test(d.u || ''));
      const dl = `<a class="badge" href="${esc(audioDownloadUrl(x.url))}" download onclick="event.stopPropagation()">下载</a>`;
      const item = a.videoOriginals?.get(x.url);
      const reading = item ? trackReading(a, item) : null;
      const text = reading?.hasTranscript ? renderTranscript(item, reading) :
        (x.o || '').trim() ? renderReadingBlocks(null, x.o) : '';
      const frame = pdf ? `<iframe loading="lazy" src="${esc(collectionMediaUrl(pdf.u))}" title="${esc(pdf.n)}"></iframe>` : '';
      const inner = (text || frame)
        ? `${text}${frame}`
        : '<p style="opacity:.6">本讲暂无讲记</p>';
      return `<details class="video-item" style="margin:18px 0;padding-bottom:14px;border-bottom:1px solid rgba(120,90,40,.14)">
        <summary>
          ${x.poster ? `<img loading="lazy" src="${esc(x.poster)}" alt="" style="width:124px;height:70px;object-fit:cover;border-radius:4px;flex:none">` : ''}
          <div style="flex:1;min-width:0">
            <div class="track-name">${esc(x.name)}</div>
            <div class="track-sub">${dl}<span class="badge">讲记</span></div>
          </div>
        </summary>
        <div style="margin-top:12px">${inner}</div>
      </details>`;
    }).join('');
    return `${tight}<section class="pdf-panel"><h4>${esc(heading)}</h4>${body}</section>`;
  }
    function renderAlbum(a, chIdx, focusIdx, keepScroll, pageNumber) {
    document.title = '毗尼学处 · ' + (D.site.title || '以法相見');
    const availableVideos = albumVideos(a);
    const videoCount = availableVideos.length;
    const ch = chIdx != null && chIdx !== '' && a.groups[+chIdx] ? +chIdx : -1;
    const clipView = usesClipPages(a) && ch < 0;
    const clipPos = focusIdx == null ? -1 : a.ordered.findIndex(it => it.idx === +focusIdx);
    const clipPages = Math.ceil(a.ordered.length / CLIPS_PER_PAGE);
    const clipPage = clipPos >= 0 ? Math.floor(clipPos / CLIPS_PER_PAGE) + 1 :
      Math.max(1, Math.min(clipPages, Number.isInteger(+pageNumber) ? +pageNumber : 1));
    const multi = !usesClipPages(a) && (a.groups.length > 1 || a.groups.some(g => g.name.includes(CHAPTER_SEP)));
    const actions = [
      a.playable.length ? `<button class="btn btn-primary" id="playAll">${ICON.play} 从头播放</button>` : '',
    ].join('');
    const desc = `<span>${esc(a.cat)}</span><span><b>${a.playable.length}</b> 讲</span>${multi ? `<span><b>${a.groups.length}</b> 篇</span>` : ''}${a.items.some(i => i.t || (i.tb || []).length || hasOriginalReading(originalFor(a, i))) ? `<span>含文字 <b>${a.items.filter(i => i.t || (i.tb || []).length || hasOriginalReading(originalFor(a, i))).length}</b> 篇</span>` : ''}`;
    const chLinks = clipView ? clipCatalog(a, clipPage) : chapterLinks(a, ch, focusIdx);
    const catalogName = clipView ? '讲次目录' : '篇章目录';
    const chapterName = clipView ? '第 ' + ((clipPage - 1) * CLIPS_PER_PAGE + 1) + '–' +
      Math.min(a.ordered.length, clipPage * CLIPS_PER_PAGE) + ' 条' :
      ch >= 0 ? a.groups[ch].name.split(CHAPTER_SEP).pop() || a.title :
      a.groups.length === 1 && a.groups[0].name ? a.groups[0].name.split(CHAPTER_SEP).pop() : '全部篇章';
    const sameView = keepScroll && albumState && albumState.a === a && $('.album-layout');
    if (!sameView) {
      app.innerHTML = `<div class="page-enter">
        ${pageHead([['#/', '首页'], [catHref(a.cat), a.cat]], a.title, desc, actions)}
        <div class="wrap"><div class="album-layout">
          <aside class="chapter-side"><h4>${catalogName}</h4><div id="chSide">${chLinks}</div></aside>
          <div class="album-main">
            <div class="chapter-chips tree-mobile"><details><summary>${catalogName} · ${esc(chapterName)}</summary><div id="chChips">${chLinks}</div></details></div>
            ${videoCount ? `<div class="qa-tabs" id="album-media-view" role="group" aria-label="媒体类型">
              <button type="button" data-album-view="audio" aria-pressed="true">音频</button>
              <button type="button" data-album-view="video" aria-pressed="false">视频（${videoCount}）</button>
            </div>` : ''}
            <div class="toolbar">
              <label class="filter">${ICON.search}<input id="filterInput" type="search" placeholder="在本部中查找讲次……"></label>
              <span class="count" id="trackCount"></span>
            </div>
            <div id="audioTrackGroup">
              <div class="track-list" id="trackList"></div>
              <div class="load-more" id="loadMore"></div>
            </div>
            <div id="cloudMaterialList"></div>
          </div>
        </div></div>
      </div>`;
      const pa = $('#playAll'); if (pa) pa.onclick = () => playTrack(a, a.playable[0].idx);
      $$('#album-media-view button').forEach(button => button.onclick = () => {
        const videos = button.dataset.albumView === 'video';
        if (albumState.videos === videos) return;
        albumState.videos = videos;
        albumState.shown = PAGE;
        drawTracks();
      });
      $('#filterInput').addEventListener('input', debounce(() => { albumState.filter = $('#filterInput').value.trim(); albumState.shown = PAGE; drawTracks(); }, 200));
    } else {
      if ($('#chSide')) $('#chSide').innerHTML = chLinks;
      const mob = $('.tree-mobile > details'); if (mob) mob.open = false;
      if ($('#chChips')) { $('#chChips').innerHTML = chLinks; $('.tree-mobile > details > summary').textContent = catalogName + ' · ' + chapterName; }
      if (focusIdx == null) {
        const top = $('.album-layout').getBoundingClientRect().top + window.scrollY - 70;
        if (window.scrollY > top) window.scrollTo({ top, behavior: 'smooth' });
      }
    }
    const videos = focusIdx == null && pageNumber == null && (sameView ? albumState.videos : videoCount > 0 && !a.items.length);
    albumState = { a, ch, filter: focusIdx != null || (clipView && sameView && clipPage !== albumState.clipPage) ? '' : sameView ? albumState.filter : '', shown: PAGE, videos, availableVideos, clipView, clipPage };
    $('#filterInput').value = albumState.filter;
    if (focusIdx != null) {
      const pos = currentList().findIndex(it => it.idx === +focusIdx);
      if (pos >= 0) albumState.shown = Math.max(PAGE, pos + 10);
    }
    drawTracks();
    if (focusIdx != null) {
      const mob = $('.tree-mobile > details'); if (mob) mob.open = false;
      const el = $(`.track[data-idx="${+focusIdx}"]`);
      if (el) { focusTrackElement(el); }
    }
  }
  const CHAPTER_DOWNLOAD_VERSION = '20261213-chapter2';
  let chapterPackAssets;
  let chapterPackBusy = false;

  function chapterPackName(s) {
    return String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').trim().replace(/[. ]+$/g, '').slice(0, 100) || '文件';
  }

  function chapterDownloadSelection(group, album) {
    let audioCount = 0;
    const entries = [], usedPaths = new Set(), addedUrls = new Set(), sharedText = new Set();
    const readingOrigin = COLLECTION_R2 + '/';
    const title = group.wholeAlbum ? '' : group.name ? group.name.split(CHAPTER_SEP).join(' · ') : '未分篇章';
    function uniquePath(folder, title, extension) {
      let name = folder + '/' + chapterPackName(title) + extension;
      for (let copy = 2; usedPaths.has(name.toLowerCase()); copy++) {
        name = folder + '/' + chapterPackName(title) + ' (' + copy + ')' + extension;
      }
      usedPaths.add(name.toLowerCase());
      return name;
    }
    function addAsset(source, folder, label, required = false, bytes = 0) {
      if (!source || !/^(https?:\/\/|\/?media\/)/i.test(source)) return;
      let address, basename;
      try {
        address = new URL(collectionMediaUrl(source), readingOrigin);
        basename = decodeURIComponent(address.pathname.split('/').pop());
      } catch { return; }
      if (addedUrls.has(address.href)) return;
      addedUrls.add(address.href);
      const extension = basename.match(/\.[a-z0-9]{1,8}$/i)?.[0] || '';
      const base = (label || basename).replace(/\.[a-z0-9]{1,8}$/i, '');
      entries.push({ name: uniquePath(folder, base, extension), url: address.href, required, bytes: Number(bytes) || 0 });
    }
    function addReading(label, fallback, blocks, trackName) {
      const text = ((blocks || []).map(block => block.type === 'gallery'
        ? [block.caption, ...(block.images || []).map(image => image.caption)].filter(Boolean).join('\n')
        : block.text).filter(Boolean).join('\n\n') || fallback || '').trim();
      if (text && !sharedText.has(label + '\n' + text)) {
        sharedText.add(label + '\n' + text);
        entries.push({ name: uniquePath('文字', trackName + ' · ' + label, '.txt'), text });
      }
      for (const block of blocks || []) {
        if (block.type === 'gallery') for (const image of block.images || []) {
          addAsset(readingImageSource(image.src), '图片', image.caption || image.name);
        }
      }
    }
    for (const item of group.allItems) {
      const trackName = item.n || '第 ' + (item.idx + 1) + ' 讲';
      if (item.u) {
        audioCount++;
        addAsset(item.u, '音频', String(audioCount).padStart(3, '0') + ' ' + trackName, true, item.s);
      }
      const reading = trackReading(album, item);
      addReading('讲记', '', reading.blocks, trackName);
      for (const file of reading.files) addAsset(file.url, file.kind === 'image' ? '图片' : '文字', file.name);
      for (const file of item.attachments || []) addAsset(file.url, file.kind === 'video' ? '视频' : file.kind === 'image' ? '图片' : '文字', file.name, file.kind === 'video', file.size);
      if (item.p) addAsset(pdfUrl(album, item.p), '文字', item.p);
      for (const picture of item.i || []) addAsset(imgUrl(album, picture), '图片', picture);
    }
    for (const file of album.materials || []) {
      if (group.wholeAlbum || (file.chapter || '') === group.name || (file.chapter || '').startsWith(group.name + CHAPTER_SEP)) {
        addAsset(file.url, file.kind === 'video' ? '视频' : file.kind === 'image' ? '图片' : '文字', file.name, file.kind === 'video', file.size);
      }
    }
    if (group.wholeAlbum) {
      for (const pdf of [...album.pdfs, album.pdf]) if (pdf) addAsset(pdf.u, '文字', pdf.n, false, pdf.s || pdf.size);
    }
    const filename = chapterPackName([album.title, title].filter(Boolean).join(' · ')) + '.zip';
    return { filename, entries };
  }

  function loadChapterPack() {
    const loadScript = name => new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = 'assets/' + name + '?v=' + CHAPTER_DOWNLOAD_VERSION;
      tag.onload = resolve;
      tag.onerror = () => { tag.remove(); reject(new Error('下载组件加载失败，请稍后重试。')); };
      document.head.append(tag);
    });
    if (!chapterPackAssets) {
      chapterPackAssets = loadScript('zip-core-2.25.1.min.js')
        .then(() => loadScript('chapter-pack.js'))
        .catch(error => { chapterPackAssets = null; throw error; });
    }
    return chapterPackAssets;
  }

  function focusTrackElement(el) {
    $$('#trackList .track.focus-hit').forEach(x => x.classList.remove('focus-hit'));
    el.classList.add('focus-hit');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const bar = $('#topbar') ? $('#topbar').getBoundingClientRect().height : 60;
      const mobBar = $('.tree-mobile');
      const mobSum = $('.tree-mobile > details > summary');
      const mobH = (mobBar && getComputedStyle(mobBar).display !== 'none' && mobSum) ? (mobSum.getBoundingClientRect().height + 14) : 0;
      const targetTop = Math.max(0, el.getBoundingClientRect().top + window.scrollY - bar - mobH - 12);
      window.scrollTo({ top: targetTop, behavior: 'smooth' });
    }));
  }
  function currentList() {
    const { a, ch, filter } = albumState;
    let items = ch >= 0 ? a.groups[ch].allItems : a.ordered;
    if (!filter && albumState.clipView) items = items.slice((albumState.clipPage - 1) * CLIPS_PER_PAGE, albumState.clipPage * CLIPS_PER_PAGE);
    if (filter) { const f = filter.toLowerCase(); items = items.filter(it => (it.n + ' ' + it.c + ' ' + it.t + ' ' + originalFor(a, it).text).toLowerCase().includes(f)); }
    return items;
  }
  function drawTracks() {
    const { a, ch, filter, videos, availableVideos } = albumState;
    const path = ch >= 0 ? a.groups[ch].name : '';
    const query = filter.toLowerCase();
    const materials = (videos ? availableVideos : (a.materials || [])).filter(x =>
      /^https?:\/\//i.test(x.url || '') && (x.kind === 'video') === videos &&
      (!path || x.chapter === path || (x.chapter || '').startsWith(path + CHAPTER_SEP)) &&
      (!query || (x.name + ' ' + (x.chapter || '')).toLowerCase().includes(query))
    );
    $$('#album-media-view button').forEach(button => {
      const active = (button.dataset.albumView === 'video') === videos;
      button.setAttribute('aria-pressed', String(active));
      button.classList.toggle('on', active);
    });
    $('#filterInput').placeholder = videos ? '在本部中查找视频……' : '在本部中查找讲次……';
    $('#audioTrackGroup').hidden = videos;
    const materialList = $('#cloudMaterialList');
    materialList.innerHTML = cloudMaterials(materials, videos ? '视频' : '文稿与配图', a);
    if (videos) {
      if (moreObs) moreObs.disconnect();
      $('#trackCount').textContent = filter ? `找到 ${materials.length} 个视频` : `共 ${materials.length} 个视频`;
      if (!materials.length) materialList.innerHTML = '<div class="empty">没有找到相关视频</div>';
      return;
    }
    const items = currentList();
    const show = items.slice(0, albumState.shown);
    $('#trackCount').textContent = albumState.clipView && !filter
      ? '共 ' + a.ordered.length + ' 条'
      : filter ? `找到 ${items.length} 条` : `共 ${items.length} 条`;
    let html = '', lastCh = null;
    const showHead = a.groups.length > 1 && !usesClipPages(a);
    show.forEach((it, i) => {
      if (showHead && it.c !== lastCh) {
        const g = a.groups.find(g => g.name === it.c);
        html += `<div class="chapter-title">${esc(it.c || '其他')}<small>${g ? g.items.length + ' 讲' : ''}</small></div>`;
        lastCh = it.c;
      }
      html += trackHTML(a, it, i + 1 + (albumState.clipView && !filter ? (albumState.clipPage - 1) * CLIPS_PER_PAGE : 0), filter);
    });
    $('#trackList').innerHTML = html || '<div class="empty">没有找到相关讲次</div>';
    const lm = $('#loadMore');
    if (items.length > show.length) {
      lm.innerHTML = `<button class="btn btn-ghost btn-sm">加载更多（还有 ${items.length - show.length} 条）</button>`;
      lm.firstChild.onclick = () => { albumState.shown += PAGE * 2; drawTracks(); };
      observeMore(lm);
    } else if (albumState.clipView && !filter) {
      const pager = $('.chapter-side .clip-catalog-pager');
      lm.innerHTML = pager ? pager.outerHTML : '';
    } else lm.innerHTML = '';
    syncPlaying();
  }
  let moreObs;
  function observeMore(el) {
    if (!('IntersectionObserver' in window)) return;
    if (moreObs) moreObs.disconnect();
    moreObs = new IntersectionObserver(es => {
      if (es[0].isIntersecting && el.firstChild) { moreObs.disconnect(); albumState.shown += PAGE; drawTracks(); }
    }, { rootMargin: '400px' });
    moreObs.observe(el);
  }
  function readingImageSource(value) {
    return typeof value === 'string' && (/^media\/[a-f0-9]{64}\.(png|jpg|gif|webp)$/.test(value) || /^https?:\/\//i.test(value)) ? value : '';
  }
  function renderReadingBlocks(blocks, fallback) {
    if (!Array.isArray(blocks) || !blocks.length) return paras(fallback || '');
    return blocks.map(block => {
      if (block.type === 'heading') return `<h3 class="reading-heading">${esc(block.text || '')}</h3>`;
      if (block.type === 'quote') return `<blockquote class="reading-quote">${paras(block.text || '')}</blockquote>`;
      if (block.type === 'paragraph') return `<div class="reading-paragraph">${paras(block.text || '')}</div>`;
      if (block.type !== 'gallery') return '';
      const images = (block.images || []).filter(img => readingImageSource(img.src));
      if (!images.length) return '';
      return `<section class="reading-gallery" aria-label="插图组，共 ${images.length} 张"><div class="gallery-viewport" tabindex="0" aria-label="左右滑动查看插图">${images.map((img, i) => `<figure class="gallery-slide"><button class="reading-image" data-image-src="${esc(img.src)}" data-image-caption="${esc(img.caption || img.name || '')}" aria-label="放大第 ${i + 1} 张插图"><img loading="lazy" ${collectionMediaSource(img.src)} alt="${esc(img.caption || img.name || '插图 ' + (i + 1))}"></button>${img.caption ? `<figcaption>${esc(img.caption)}</figcaption>` : ''}</figure>`).join('')}</div><div class="gallery-controls"><button class="badge" data-gallery-step="-1" aria-label="上一张插图" disabled>上一张</button><output class="gallery-counter" aria-live="polite">1 / ${images.length}</output><button class="badge" data-gallery-step="1" aria-label="下一张插图"${images.length < 2 ? ' disabled' : ''}>下一张</button></div>${block.caption ? `<p class="gallery-caption">${esc(block.caption)}</p>` : ''}</section>`;
    }).join('');
  }
  function moveGallery(gallery, step) {
    const viewport = $('.gallery-viewport', gallery);
    const count = $$('.gallery-slide', viewport).length;
    const current = Math.round(viewport.scrollLeft / Math.max(1, viewport.clientWidth));
    const next = Math.max(0, Math.min(count - 1, current + step));
    viewport.scrollTo({ left: next * viewport.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  let imageViewer = null;
  document.addEventListener('click', e => {
    const step = e.target.closest('[data-gallery-step]');
    if (step) { e.preventDefault(); e.stopPropagation(); moveGallery(step.closest('.reading-gallery'), +step.dataset.galleryStep); return; }
    const picture = e.target.closest('[data-image-src]');
    if (!picture || !readingImageSource(picture.dataset.imageSrc)) return;
    e.preventDefault(); e.stopPropagation();
    if (!imageViewer) {
      imageViewer = document.createElement('dialog'); imageViewer.className = 'reading-image-viewer'; imageViewer.setAttribute('aria-label', '查看插图');
      imageViewer.innerHTML = '<header><button class="badge" data-image-size>查看原尺寸</button><button class="badge" data-image-close>关闭</button></header><div class="image-viewer-body"><img alt=""></div><p></p>';
      document.body.append(imageViewer);
      $('[data-image-close]', imageViewer).onclick = () => imageViewer.close();
      $('[data-image-size]', imageViewer).onclick = () => { imageViewer.classList.toggle('image-actual-size'); $('[data-image-size]', imageViewer).textContent = imageViewer.classList.contains('image-actual-size') ? '适应窗口' : '查看原尺寸'; };
    }
    const img = $('img', imageViewer);
    const source = picture.dataset.imageSrc;
    const url = collectionMediaUrl(source);
    if (url !== source) img.dataset.r2Fallback = source;
    else delete img.dataset.r2Fallback;
    img.src = url;
    img.alt = picture.dataset.imageCaption || '插图';
    $('p', imageViewer).textContent = picture.dataset.imageCaption || '';
    imageViewer.classList.remove('image-actual-size'); $('[data-image-size]', imageViewer).textContent = '查看原尺寸';
    imageViewer.showModal();
  });
  document.addEventListener('scroll', e => {
    const viewport = e.target;
    if (!viewport.classList || !viewport.classList.contains('gallery-viewport')) return;
    const gallery = viewport.closest('.reading-gallery'), count = $$('.gallery-slide', viewport).length;
    const position = Math.max(0, Math.min(count - 1, Math.round(viewport.scrollLeft / Math.max(1, viewport.clientWidth))));
    $('.gallery-counter', gallery).textContent = (position + 1) + ' / ' + count;
    $('[data-gallery-step="-1"]', gallery).disabled = position === 0;
    $('[data-gallery-step="1"]', gallery).disabled = position === count - 1;
  }, true);
  document.addEventListener('keydown', e => {
    if (!e.target.classList || !e.target.classList.contains('gallery-viewport') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault(); e.stopImmediatePropagation(); moveGallery(e.target.closest('.reading-gallery'), e.key === 'ArrowLeft' ? -1 : 1);
  });
  function audioDownloadUrl(source) {
    if (!source) return '';
    const content = 'https://erbulvshi.com/media/';
    const downloads = content + 'download/';
    if (source.startsWith(content + 'qa/') || source.startsWith(content + 'topic/') || source.startsWith(content + 'albums/')) {
      return collectionMediaUrl(downloads + source.slice(content.length));
    }
      return /^https?:\/\//i.test(source) ? source : '';
  }

  const downloadSizes = new Map();
  const downloadTextEncoder = new TextEncoder();

  function formatDownloadSize(bytes) {
    if (bytes >= 1e9) return (bytes / 1e9).toFixed(1) + ' GB';
    if (bytes >= 1e6) return (bytes / 1e6).toFixed(1) + ' MB';
    if (bytes >= 1e3) return (bytes / 1e3).toFixed(1) + ' KB';
    return bytes + ' B';
  }

  async function estimateChapterDownload(entries, signal) {
    let bytes = 22;
    const unknown = [];
    for (const entry of entries) {
      bytes += 140 + 2 * downloadTextEncoder.encode(entry.name).length;
      if (entry.text !== undefined) bytes += downloadTextEncoder.encode(entry.text).length;
      else if (entry.bytes > 0) bytes += entry.bytes;
      else if (downloadSizes.has(entry.url)) bytes += downloadSizes.get(entry.url);
      else unknown.push(entry.url);
    }

    let cursor = 0, missing = 0;
    async function readSizes() {
      while (cursor < unknown.length && !signal.aborted) {
        const url = unknown[cursor++];
        const request = new AbortController();
        const stop = () => request.abort();
        signal.addEventListener('abort', stop, { once: true });
        const timeout = setTimeout(stop, 3500);
        try {
          const response = await fetch(url, { method: 'HEAD', signal: request.signal, credentials: 'omit' });
          const length = response.headers.get('Content-Length');
          const size = Number(length);
          if (response.ok && length !== null && Number.isSafeInteger(size) && size >= 0 &&
              !/text\/html/i.test(response.headers.get('Content-Type') || '')) {
            downloadSizes.set(url, size);
            bytes += size;
          } else {
            missing++;
          }
        } catch {
          missing++;
        } finally {
          clearTimeout(timeout);
          signal.removeEventListener('abort', stop);
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(6, unknown.length) }, readSizes));
    return { bytes, missing };
  }

  function renderDownloads() {
    document.title = '下载 · ' + (D.site.title || '以法相見');
    const available = visibleAlbums.filter(album =>
      album.items.length || album.materials?.length || album.pdf || album.pdfs.length);
    const grouped = FOUR_CATS.map(category => {
      const entries = available.filter(album => album.cat === category);
      return `<section class="download-group" aria-label="${esc(category)}">
        <h2>${esc(category)}</h2>
        ${entries.length ? `<div class="track-list">${entries.map(album => `
          <details class="download-album" name="download-album" data-album="${esc(album.id)}">
            <summary><span>${esc(album.title)}</span></summary>
            <div class="download-panel">
              <div class="download-chapter-controls"></div>
            </div>
          </details>`).join('')}</div>` : '<p class="download-meta">暂无合集</p>'}
      </section>`;
    }).join('');
    app.innerHTML = `<div class="page-enter">
      ${pageHead([['#/', '首页']], '下载')}
      <div class="section"><div class="wrap download-catalog">${grouped}</div></div>
    </div>`;

    const packages = fetch(COLLECTION_R2 + '/media/packages/catalog.json', { cache: 'no-cache' })
      .then(response => response.ok ? response.json() : null)
      .catch(() => null);
    for (const panel of $$('.download-album', app)) {
      panel.addEventListener('toggle', () => {
        if (panel.open) prepareDownloadPanel(panel, albumById[panel.dataset.album], packages);
      });
    }
  }

  function prepareDownloadPanel(panel, album, packages) {
    const controls = $('.download-chapter-controls', panel);
    if (controls.childElementCount) return;
    const materialPaths = (album.materials || []).map(file => file.chapter);
    const paths = chapterOrder(album.groups.map(group => group.name).concat(materialPaths));
    const byName = new Map(album.groups.map(group => [group.name, group]));
    const groups = paths.map(name => byName.get(name) || { name, allItems: [] }).filter(group =>
      group.allItems.length || materialPaths.some(path => path === group.name || path?.startsWith(group.name + CHAPTER_SEP))
    );
    if (!groups.length) {
      groups.push({ name: '', allItems: album.ordered, wholeAlbum: true });
    } else if (byName.has('') || materialPaths.some(path => !path)) {
      groups.push(byName.get('') || { name: '', allItems: [] });
    }

    const action = document.createElement('div');
    action.className = 'download-action';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-primary';
    button.textContent = '下载';
    const size = document.createElement('span');
    size.className = 'download-size';
    size.setAttribute('role', 'status');
    action.append(button, size);

    let selection, wholePackage, request;
    function choose(group, prebuilt) {
      request?.abort();
      selection = group ? chapterDownloadSelection(group, album) : null;
      wholePackage = prebuilt;
      button.disabled = !selection?.entries.length && !prebuilt;
      const count = selection?.entries.filter(entry => entry.name.startsWith('音频/')).length;
      const videos = selection?.entries.filter(entry => entry.name.startsWith('视频/')).length;
      const countLabel = prebuilt && album.playable.length ? '目录共 ' + album.playable.length + ' 讲'
        : count ? '共 ' + count + ' 讲' : videos ? '共 ' + videos + ' 个视频' : '';
      const showDetails = sizeLabel => { size.textContent = [countLabel, sizeLabel].filter(Boolean).join(' · '); };
      if (prebuilt) {
        showDetails(formatDownloadSize(prebuilt.size));
      } else if (selection?.entries.length) {
        request = new AbortController();
        const { signal } = request;
        showDetails('正在估算…');
        estimateChapterDownload(selection.entries, signal).then(result => {
          if (signal.aborted) return;
          showDetails(result.missing
            ? (result.bytes >= 1000 ? '约 ' + formatDownloadSize(result.bytes) + ' 起' : '大小待确认')
            : '约 ' + formatDownloadSize(result.bytes));
        }).catch(() => {
          if (!signal.aborted) showDetails('大小待确认');
        });
      } else {
        showDetails('');
      }
    }
    if (groups.length > 1) {
      const label = document.createElement('label');
      label.textContent = '选择篇章';
      const select = document.createElement('select');
      select.add(new Option('请选择', ''));
      groups.forEach((group, index) => select.add(new Option(
        group.name ? group.name.split(CHAPTER_SEP).join(' › ') : '未分篇章', String(index)
      )));
      let savedPackage;
      packages.then(catalog => {
        const entry = catalog && Object.hasOwn(catalog, album.id) ? catalog[album.id] : null;
        if (typeof entry?.url === 'string' && entry.url.startsWith('/media/packages/') && entry.size > 0) {
          savedPackage = entry;
          select.add(new Option(entry.includesMaterials ? '整个合集' : '整个合集（音视频）', 'whole'), 1);
        }
      });
      select.onchange = () => choose(
        select.value === '' || select.value === 'whole' ? null : groups[Number(select.value)],
        select.value === 'whole' ? savedPackage : null
      );
      select.onchange();
      label.append(select);
      controls.append(label);
    } else {
      choose({ ...groups[0], wholeAlbum: true }, null);
    }
    controls.append(action);
    button.onclick = async () => {
      if (wholePackage) {
        const link = document.createElement('a');
        link.href = COLLECTION_R2 + wholePackage.url;
        link.download = '';
        link.hidden = true;
        controls.append(link);
        link.click();
        link.remove();
        return;
      }
      if (chapterPackBusy || !selection?.entries.length) return;
      const pack = selection;
      chapterPackBusy = true;
      button.disabled = true;
      try {
        await loadChapterPack();
        await window.JDZChapterPack.start(pack.filename, pack.entries);
      } catch (error) {
        toast(error.message || '打包失败，请稍后再试。');
      } finally {
        chapterPackBusy = false;
        button.disabled = !selection?.entries.length && !wholePackage;
      }
    };
  }

  function trackHTML(a, it, no, q) {
    const reading = trackReading(a, it);
    const { hasTranscript } = reading;
    const imgs = (it.i || []).map(name => ({name, src: imgUrl(a, name)})).filter(image => image.src);
    const state = readingStates.get(it.key) || { open: false, type: hasTranscript ? 'transcript' : 'images' };
    const panelId = a.id + '-reading-' + it.idx;
    const downloadUrl = audioDownloadUrl(it.u);
    const badges = [
      downloadUrl ? `<a class="badge" data-act="download" href="${esc(downloadUrl)}" download>下载</a>` : '',
      `<button class="badge reading-tab" data-act="read-transcript" aria-controls="${esc(panelId)}" aria-expanded="${state.open && state.type === 'transcript'}" aria-pressed="${state.open && state.type === 'transcript'}"${hasTranscript ? '' : ' disabled title="讲记待补"'}>讲记</button>`,
      imgs.length ? `<button class="badge" data-act="text">配图 ${imgs.length}</button>` : '',
      ...(it.attachments || []).filter(x => x.kind === 'image' && /^https?:\/\//i.test(x.url || '')).map(x => `<a class="badge" href="${esc(collectionMediaUrl(x.url))}" target="_blank" rel="noopener">${esc(x.kind === 'image' ? '配图' : '文稿')}: ${esc(x.name)}</a>`)
    ].filter(Boolean).join('');
    const trackVideos = (it.attachments || []).filter(x => x.kind === 'video' && /^https?:\/\//i.test(x.url || ''));
    const videoBody = trackVideos.map(x => `<div class="track-video"><video controls preload="none" playsinline style="width:100%;max-height:65vh;background:#000;border-radius:8px" ${collectionMediaSource(x.url)} poster="${esc(x.poster || '')}"></video></div>`).join('');
    const body = (imgs.length || hasTranscript) ? `<section class="track-text reading-panel" id="${esc(panelId)}" aria-label="本讲阅读内容"><div class="reading-tools"><span data-reading-label>${readingLabel(state.type)}</span><div><button class="badge" data-act="read-focus">专注阅读</button><button class="badge" data-act="read-close">收起</button></div></div><div data-reading-pane="transcript"${state.type === 'transcript' ? '' : ' hidden'}>${renderTranscript(it, reading)}</div><div data-reading-pane="images"${state.type === 'images' ? '' : ' hidden'}>${imgs.map(image => `<figure><img loading="lazy" src="${esc(collectionMediaUrl(image.src))}" alt="${esc(image.name)}"></figure>`).join('')}</div></section>` : '';
    return `<div class="track${state.open ? ' open' : ''}" data-idx="${it.idx}">
      <div class="track-row">
        <span class="track-no">${no}</span>
        ${it.u ? `<button class="track-play" data-act="play" aria-label="播放">${ICON.play}</button>` : `<span class="track-play" style="opacity:.35">文</span>`}
        <div class="track-main" data-act="${it.u ? 'play' : 'text'}">
          <div class="track-name">${hl(it.n, q)}${it.u ? '' : '<span class="track-no-audio">无音频</span>'}</div>
          <div class="track-sub">${badges}</div>
        </div>
      </div>${videoBody}${body}
    </div>`;
  }
  function updateReadRow(a, idx, type, open = true) {
    const it = a.items[idx];
    readingStates.set(it.key, { type, open });
    if (!albumState || albumState.a !== a) return;
    const tr = $(`#trackList .track[data-idx="${idx}"]`);
    if (!tr) return;
    tr.classList.toggle('open', open);
    $$('[data-reading-pane]', tr).forEach(el => { el.hidden = el.dataset.readingPane !== type; });
    const label = $('[data-reading-label]', tr);
    if (label) label.textContent = readingLabel(type);
    $$('.reading-tab', tr).forEach(el => {
      const selected = open && !el.disabled && el.dataset.act === 'read-' + type;
      el.setAttribute('aria-expanded', String(selected)); el.setAttribute('aria-pressed', String(selected));
    });
  }
  let readerContext = null;
  let readerDialog = null;
  function updateReaderControls() {
    if (!readerDialog || !readerDialog.open || !readerContext) return;
    if (!readerContext.a.items[readerContext.idx].u) return;
    const el = $('#audio'), playingThis = cur.a === readerContext.a && cur.i === readerContext.idx;
    $('[data-reader="play"]', readerDialog).textContent = playingThis && !el.paused ? '暂停' : '播放本讲';
    $('[data-reader-time]', readerDialog).textContent = playingThis ? fmtTime(el.currentTime) + ' / ' + fmtTime(el.duration) : '本讲音频尚未播放';
  }
  function openReader(a, idx) {
    const it = a.items[idx], reading = trackReading(a, it);
    const { hasTranscript } = reading;
    const state = readingStates.get(it.key) || { type: hasTranscript ? 'transcript' : 'images', open: true };
    if (!readerDialog) {
      readerDialog = document.createElement('dialog'); readerDialog.className = 'reading-dialog'; document.body.append(readerDialog);
      readerDialog.addEventListener('click', e => {
        const button = e.target.closest('[data-reader]'); if (!button || !readerContext) return;
        const { a: current, idx: n } = readerContext, action = button.dataset.reader;
        if (action === 'close') readerDialog.close();
        else if (action === 'play') { if (cur.a === current && cur.i === n) togglePlay(); else playTrack(current, n); updateReaderControls(); }
        else { updateReadRow(current, n, action, true); openReader(current, n); }
      });
      ['timeupdate', 'play', 'pause', 'loadedmetadata', 'ended'].forEach(event => $('#audio').addEventListener(event, updateReaderControls));
    }
    readerContext = { a, idx };
    readerDialog.setAttribute('aria-label', '专注阅读');
    readerDialog.innerHTML = `<header class="reading-dialog-head"><div><p class="reading-source">${esc(a.title)}${it.c ? ' · ' + esc(it.c) : ''}</p><h2>${esc(it.n)}</h2></div><button class="badge" data-reader="close">返回目录</button></header><nav class="reading-dialog-tabs" aria-label="阅读内容">${hasTranscript ? `<button class="badge${state.type === 'transcript' ? ' on' : ''}" data-reader="transcript" aria-pressed="${state.type === 'transcript'}">讲记</button>` : ''}${it.i && it.i.length ? `<button class="badge${state.type === 'images' ? ' on' : ''}" data-reader="images">配图</button>` : ''}</nav><article class="reading-dialog-body">${state.type === 'transcript' ? renderTranscript(it, reading) : (it.i || []).map(n => `<figure><img src="${esc(imgUrl(a, n))}" alt="${esc(n)}"></figure>`).join('')}</article><footer class="reading-dialog-footer">${it.u ? '<button class="btn btn-primary btn-sm" data-reader="play">播放本讲</button><span data-reader-time aria-live="off"></span>' : '<span>本讲暂无音频</span>'}</footer>`;
    if (!readerDialog.open) readerDialog.showModal();
    if (it.u) updateReaderControls();
  }
  app.addEventListener('click', e => {
    const chLink = e.target.closest('#chChips a, #chSide a');
    if (chLink) {
      const mob = $('.tree-mobile > details'); if (mob) mob.open = false;
      const href = chLink.getAttribute('href') || '';
      if (href && href === location.hash && chLink.dataset.chapterTrack != null) {
        const el = $(`.track[data-idx="${+chLink.dataset.chapterTrack}"]`);
        if (el) { e.preventDefault(); focusTrackElement(el); }
      }
    }
    const actEl = e.target.closest('[data-act]');
    if (!actEl || !albumState) return;
    const tr = actEl.closest('.track'); if (!tr) return;
    const a = albumState.a, idx = +tr.dataset.idx;
    const act = actEl.dataset.act;
    if (act === 'play') {
      if (e.target.closest('.badge')) return;
      if (cur.a === a && cur.i === idx) togglePlay(); else playTrack(a, idx);
    } else if (act === 'read-transcript') {
      e.stopPropagation(); updateReadRow(a, idx, 'transcript', true);
    } else if (act === 'read-close') {
      e.stopPropagation(); updateReadRow(a, idx, (readingStates.get(a.items[idx].key) || {}).type || 'transcript', false);
    } else if (act === 'read-focus') {
      e.stopPropagation(); openReader(a, idx);
    } else if (act === 'text') {
      e.stopPropagation(); const previous = readingStates.get(a.items[idx].key);
      updateReadRow(a, idx, (a.items[idx].i || []).length ? 'images' : 'transcript', !(previous && previous.open));
    }
  });

  /* ---------- 问答 ---------- */
  function renderQA(sub, focusId) {
    document.title = '毗尼学处 · ' + (D.site.title || '以法相見');
    const subs = [...new Set(D.qa.map(x => x.sub))];
    const cur = sub && subs.includes(sub) ? sub : '';
    const intro = catMeta(QA_CAT).desc;
    app.innerHTML = `<div class="page-enter">
      ${pageHead([['#/', '首页']], '问答', `<span>共 <b>${D.qa.length}</b> 则</span><span>${esc(intro)}</span>`)}
      <div class="wrap"><div class="qa-layout">
        <div class="qa-tabs">${['全部'].concat(subs).map(s => `<button data-sub="${esc(s === '全部' ? '' : s)}" class="${(s === '全部' ? '' : s) === cur ? 'on' : ''}">${esc(s)}</button>`).join('')}</div>
        <div class="toolbar"><label class="filter">${ICON.search}<input id="qaFilter" type="search" placeholder="在问答中查找……"></label><span class="count" id="qaCount"></span></div>
        <div id="qaList"></div>
      </div></div>
    </div>`;
    const draw = () => {
      const f = $('#qaFilter').value.trim().toLowerCase();
      const list = D.qa.filter(x => (!cur || x.sub === cur) && (!f || (x.q + x.a).toLowerCase().includes(f)));
      $('#qaCount').textContent = `${list.length} 则`;
      $('#qaList').innerHTML = list.map(x => qaHTML(x, f)).join('') || '<div class="empty">没有找到相关问答</div>';
    };
    $$('.qa-tabs button').forEach(b => b.onclick = () => { location.hash = b.dataset.sub ? '#/qa/' + enc(b.dataset.sub) : '#/qa'; });
    $('#qaFilter').addEventListener('input', debounce(draw, 200));
    draw();
    if (focusId) {
      const el = $(`.qa-item[data-id="${CSS.escape(focusId)}"]`);
      if (el) { el.classList.add('open'); setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80); }
    }
  }
  function qaHTML(x, q) {
    const ans = esc(x.a).split(/\n+/).map(s => s.trim()).filter(Boolean)
      .map(s => /^【[^】]{1,60}】$/.test(s) ? `<p class="h">${s}</p>` : `<p>${s}</p>`).join('');
    return `<div class="qa-item" data-id="${esc(x.id)}">
      <button class="qa-q"><span class="qa-mark">问</span><span class="qa-q-text"><span class="id">${esc(x.sub)} · ${esc(x.id)}</span><span class="q">${hl(x.q, q)}</span></span><span class="qa-arrow">${ICON.down}</span></button>
      <div class="qa-a"><span class="qa-mark a">答</span><div class="qa-a-body">${ans}</div></div>
    </div>`;
  }
  app.addEventListener('click', e => {
    const b = e.target.closest('.qa-q'); if (!b) return;
    b.parentElement.classList.toggle('open');
  });

  /* ---------- 搜索 ---------- */
  function renderSearch(q) {
    q = (q || '').trim();
    document.title = '毗尼学处 · ' + (D.site.title || '以法相見');
    const lq = q.toLowerCase();
    const inAlbums = q ? visibleAlbums.filter(a => a.title.toLowerCase().includes(lq)) : [];
    const tracks = [];
    if (q) albums.forEach(a => a.ordered.forEach(it => {
      if (tracks.length < 300 && (it.n + ' ' + it.c).toLowerCase().includes(lq)) tracks.push([a, it, 'n']);
    }));
    const texts = [];
    if (q) albums.forEach(a => a.ordered.forEach(it => {
      if (texts.length < 100 && !(it.n + ' ' + it.c).toLowerCase().includes(lq) && ((it.t || '') + ' ' + originalFor(a, it).text).toLowerCase().includes(lq)) texts.push([a, it]);
    }));
    const qas = q ? D.qa.filter(x => (x.q + x.a).toLowerCase().includes(lq)) : [];
    const snip = (t) => {
      const i = t.toLowerCase().indexOf(lq); const s = Math.max(0, i - 30);
      return (s ? '…' : '') + hl(t.slice(s, i + q.length + 60).replace(/\s+/g, ' '), q) + '…';
    };
    const total = inAlbums.length + tracks.length + texts.length + qas.length;
    app.innerHTML = `<div class="page-enter">
      ${pageHead([['#/', '首页']], '搜索「' + q + '」', `<span>共找到 <b>${total}</b> 条结果</span>`)}
      <div class="wrap" style="padding-bottom:40px">
        ${inAlbums.length ? `<div class="result-group"><h3>法宝专栏<small>${inAlbums.length}</small></h3><div class="book-grid">${inAlbums.map(bookCard).join('')}</div></div>` : ''}
        ${tracks.length ? `<div class="result-group"><h3>讲次<small>${tracks.length}${tracks.length >= 300 ? '+' : ''}</small></h3>${tracks.map(([a, it]) => `<a class="result-link" href="#/a/${enc(a.id)}?t=${it.idx}"><div class="t">${hl(it.n, q)}</div><div class="s">${esc(a.title)}${it.c ? ' · ' + hl(it.c, q) : ''}</div></a>`).join('')}</div>` : ''}
        ${texts.length ? `<div class="result-group"><h3>讲记<small>${texts.length}</small></h3>${texts.map(([a, it]) => `<a class="result-link" href="#/a/${enc(a.id)}?t=${it.idx}"><div class="t">${esc(it.n)}<span style="font-weight:400;color:var(--ink-3);font-size:13px"> · ${esc(a.title)}</span></div><div class="s">${snip((it.t || '').toLowerCase().includes(lq) ? it.t : originalFor(a, it).text)}</div></a>`).join('')}</div>` : ''}
        ${qas.length ? `<div class="result-group"><h3>问答<small>${qas.length}</small></h3>${qas.map(x => `<a class="result-link" href="#/qa?id=${enc(x.id)}"><div class="t">${x.q.toLowerCase().includes(lq) ? snip(x.q) : esc(x.q.slice(0, 60))}</div><div class="s">${x.q.toLowerCase().includes(lq) ? esc(x.sub) : snip(x.a)}</div></a>`).join('')}</div>` : ''}
        ${!total ? '<div class="empty">未找到相关内容，请换个关键词试试</div>' : ''}
      </div>
    </div>`;
  }

  /* ---------- 抽屉 / 搜索层 ---------- */
  function openDrawer() { document.body.classList.add('drawer-open'); }
  function closeDrawer() { document.body.classList.remove('drawer-open'); }
  function openSearch() { document.body.classList.add('search-open'); setTimeout(() => $('#searchInput').focus(), 60); }
  function closeSearch() { document.body.classList.remove('search-open'); }
  $('#menuBtn').onclick = openDrawer;
  $('#drawerClose').onclick = closeDrawer;
  $('#drawerMask').onclick = closeDrawer;
  $('#searchBtn').onclick = openSearch;
  $('#searchClose').onclick = closeSearch;
  $('#searchInput').addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.value.trim()) { location.hash = '#/s/' + enc(e.target.value.trim()); e.target.blur(); }
    if (e.key === 'Escape') closeSearch();
  });
  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

  /* ---------- 播放器 ---------- */
  const audio = $('#audio');
  const cur = { a: null, i: -1 };
  const routes = new window.JDZAudioRouter([]);
  const r2Hosts = [location.origin, COLLECTION_R2, ...R2_MIRRORS]
    .filter((host, index, hosts) => R2_MIRRORS.includes(host) && hosts.indexOf(host) === index);
  const r2Routes = new window.JDZAudioRouter(r2Hosts, {r2: true});
  function audioRoutes(source) { return collectionPath(source) ? r2Routes : routes; }
  function cancelAudioRoutes() { routes.cancel(); r2Routes.cancel(); }
  let routeToken = 0, routeTimer;
  function clearRouteTimer() { clearTimeout(routeTimer); }
  function armRouteTimer() {
    clearRouteTimer();
    const token = routeToken, source = audio.src;
    routeTimer = setTimeout(() => {
      if (token === routeToken && audio.src === source && !audio.paused && !audio.ended && !seeking) switchRoute();
    }, audio.readyState < 2 ? 8000 : 12000);
  }
  function loadRoute(url, pos) {
    clearRouteTimer();
    const token = routeToken;
    if (cur.metadata) audio.removeEventListener('loadedmetadata', cur.metadata);
    const metadata = function () {
      audio.removeEventListener('loadedmetadata', metadata);
      if (token !== routeToken || audio.src !== url) return;
      if (pos > 0 && Number.isFinite(audio.duration)) audio.currentTime = Math.min(pos, Math.max(0, audio.duration - 0.1));
      audio.playbackRate = speed;
    };
    cur.metadata = metadata;
    audio.addEventListener('loadedmetadata', metadata);
    cur.tried.add(url); audio.src = url; audio.playbackRate = speed;
    audio.play().catch(() => {}); armRouteTimer();
  }
  function switchRoute() {
    if (!cur.a) return;
    const it = cur.a.items[cur.i], next = audioRoutes(it.u).order(it.u).find(url => !cur.tried.has(url));
    clearRouteTimer();
    if (!next) { toast('音频暂时无法加载，请稍后再试'); return; }
    const pos = Math.max(cur.resume || 0, Number.isFinite(audio.currentTime) ? audio.currentTime : 0);
    cur.resume = pos; loadRoute(next, pos); toast('正在切换备用线路……');
  }
  audio.addEventListener('playing', clearRouteTimer);
  audio.addEventListener('waiting', () => { if (!audio.paused) armRouteTimer(); });
  audio.addEventListener('stalled', () => { if (!audio.paused) armRouteTimer(); });
  audio.addEventListener('pause', clearRouteTimer);

  const speeds = [1, 1.25, 1.5, 2, 0.75];
  let speed = store.get('speed', 1);
  document.body.classList.add('paused');

  function playTrack(a, idx, startAt) {
    const it = a.items[idx]; if (!it || !it.u) return;
    const token = ++routeToken;
    cancelAudioRoutes(); cur.a = a; cur.i = idx; cur.tried = new Set();
    const pos = startAt != null ? startAt : (store.get('pos', {})[it.key] || 0);
    const router = audioRoutes(it.u);
    cur.resume = pos; loadRoute(router.order(it.u)[0], pos);
    router.rank(it.u).then(order => {
      if (token !== routeToken || audio.paused || audio.readyState >= 2) return;
      const fastest = order.find(url => !cur.tried.has(url));
      if (fastest && fastest === order[0]) loadRoute(fastest, Math.max(cur.resume || 0, audio.currentTime || 0));
    }).catch(() => {});
    $('#playerTitle').textContent = it.n;
    $('#playerSub').textContent = a.title + (it.c && it.c !== a.title ? ' · ' + it.c : '');
    document.body.classList.add('has-player');
    document.documentElement.style.setProperty('--player-h', $('#player').offsetHeight + 'px');
    store.set('last', { a: a.id, i: idx, t: pos });
    syncPlaying();
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: it.n, artist: '以法相見 · 二部律师', album: a.title });
    }
  }
  function togglePlay() {
    if (!audio.src) { const last = store.get('last'); if (last && albumById[last.a]) playTrack(albumById[last.a], last.i, last.t); return; }
    audio.paused ? audio.play().catch(() => { }) : audio.pause();
  }
  function step(d) {
    if (!cur.a) return;
    const list = cur.a.playable; const p = list.findIndex(it => it.idx === cur.i);
    const n = list[p + d];
    if (n) playTrack(cur.a, n.idx, d > 0 ? 0 : undefined); else toast(d > 0 ? '已是本部最后一讲' : '已是本部第一讲');
  }
  function syncPlaying() {
    $$('.track.playing').forEach(t => t.classList.remove('playing'));
    if (albumState && cur.a === albumState.a) {
      const el = $(`.track[data-idx="${cur.i}"]`); if (el) el.classList.add('playing');
    }
  }
  audio.addEventListener('play', () => document.body.classList.remove('paused'));
  audio.addEventListener('pause', () => { document.body.classList.add('paused'); savePos(); });
  audio.addEventListener('ended', () => { savePos(0); step(1); });
  audio.addEventListener('error', () => { if (audio.error && cur.a) switchRoute(); });
  let lastSave = 0;
  audio.addEventListener('timeupdate', () => {
    const d = audio.duration || 0, t = audio.currentTime;
    if (cur.a && audio.readyState >= 1 && Number.isFinite(t)) cur.resume = t;
    if (!seeking) {
      $('#progressBar').style.width = d ? (t / d * 100) + '%' : '0';
      $('#seek').value = d ? Math.round(t / d * 1000) : 0;
    }
    $('#playerTime').textContent = fmtTime(t) + ' / ' + fmtTime(d);
    if (Date.now() - lastSave > 5000) { lastSave = Date.now(); savePos(); }
  });
  audio.addEventListener('progress', () => {
    try { const b = audio.buffered; if (b.length && audio.duration) $('#bufferBar').style.width = (b.end(b.length - 1) / audio.duration * 100) + '%'; } catch (e) { }
  });
  function savePos(force) {
    if (!cur.a) return;
    const it = cur.a.items[cur.i]; const t = force === 0 ? 0 : audio.currentTime;
    const pos = store.get('pos', {});
    pos[it.key] = Math.floor(t);
    const keys = Object.keys(pos); if (keys.length > 300) delete pos[keys[0]];
    store.set('pos', pos);
    store.set('last', { a: cur.a.id, i: cur.i, t: Math.floor(t) });
  }
  let seeking = false;
  const seek = $('#seek');
  seek.addEventListener('input', () => { seeking = true; $('#progressBar').style.width = (seek.value / 10) + '%'; $('#playerTime').textContent = fmtTime(seek.value / 1000 * (audio.duration || 0)) + ' / ' + fmtTime(audio.duration); });
  seek.addEventListener('change', () => { if (audio.duration) audio.currentTime = seek.value / 1000 * audio.duration; seeking = false; });
  $('#playBtn').onclick = togglePlay;
  $('#prevBtn').onclick = () => step(-1);
  $('#nextBtn').onclick = () => step(1);
  $('#backBtn').onclick = () => { audio.currentTime = Math.max(0, audio.currentTime - 15); };
  $('#fwdBtn').onclick = () => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 15); };
  const speedBtn = $('#speedBtn');
  const showSpeed = () => speedBtn.textContent = (speed % 1 ? String(speed) : speed.toFixed(1)) + '×';
  showSpeed();
  speedBtn.onclick = () => { speed = speeds[(speeds.indexOf(speed) + 1) % speeds.length]; audio.playbackRate = speed; store.set('speed', speed); showSpeed(); toast('播放速度 ' + speedBtn.textContent); };
  $('#closePlayer').onclick = () => { ++routeToken; cancelAudioRoutes(); clearRouteTimer(); audio.pause(); document.body.classList.remove('has-player'); document.documentElement.style.setProperty('--player-h', '0px'); };
  $('#playerInfo').onclick = () => { if (cur.a) location.hash = '#/a/' + enc(cur.a.id) + '?t=' + cur.i; };
  if ('mediaSession' in navigator) {
    const ms = navigator.mediaSession;
    ms.setActionHandler('play', () => audio.play());
    ms.setActionHandler('pause', () => audio.pause());
    ms.setActionHandler('previoustrack', () => step(-1));
    ms.setActionHandler('nexttrack', () => step(1));
    try { ms.setActionHandler('seekbackward', () => { audio.currentTime -= 15; }); ms.setActionHandler('seekforward', () => { audio.currentTime += 15; }); } catch (e) { }
  }
  document.addEventListener('keydown', e => {
    if (e.target.matches('input, textarea')) return;
    if (e.code === 'Space' && cur.a) { e.preventDefault(); togglePlay(); }
    if (e.key === '/') { e.preventDefault(); openSearch(); }
  });
  window.addEventListener('resize', () => { if (document.body.classList.contains('has-player')) document.documentElement.style.setProperty('--player-h', $('#player').offsetHeight + 'px'); });

  /* ---------- 返回顶部 & 顶栏阴影 ---------- */
  const toTop = document.createElement('button');
  toTop.className = 'to-top'; toTop.innerHTML = ICON.up; toTop.setAttribute('aria-label', '返回顶部');
  toTop.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  document.body.appendChild(toTop);
  function syncTopbar() {
    const y = window.scrollY;
    const tb = $('#topbar');
    tb.classList.toggle('scrolled', y > 10);
    tb.classList.toggle('at-home-top', isHomePage && y < 140);
    toTop.classList.toggle('show', y > 600);
    const sp = $('#scrollProgress');
    if (sp) {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      sp.style.width = h > 0 ? Math.min(100, Math.max(0, y / h * 100)).toFixed(2) + '%' : '0';
    }
  }
  window.addEventListener('scroll', syncTopbar, { passive: true });

  /* ---------- 启动 ---------- */
  buildNav();
  window.addEventListener('hashchange', route);
  route();
})();
