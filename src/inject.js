// MasterGo Tabs+ 注入脚本（v3.2.1）
// 1) hover 页签原地展开，显示完整文件名
// 2) 单个「收藏」入口，hover 弹出面板列出全部收藏（点开即用）
// 3) 收藏标题自动跟随真实文件名（修复「加载中」）
(() => {
  if (window.__MGP__) return 'already injected';

  const PORT = 9222;
  const FAV_KEY = 'mgTabsPlus.favorites.v2';
  const OLD_KEY = 'mgTabsPlus.favorites.v1';

  /* ---------------- 数据 ----------------
     双写：localStorage（快）+ 磁盘 JSON（客户端清缓存/重启也不丢） */
  const STORE = (() => {
    try {
      const fs = require('fs');
      const path = require('path');
      const os = require('os');
      const dir = path.join(os.homedir(), 'Library/Application Support/MasterGo Tabs+');
      return { fs, dir, file: path.join(dir, 'favorites.json') };
    } catch (e) { return null; }
  })();
  const readDisk = () => {
    if (!STORE) return [];
    try { return JSON.parse(STORE.fs.readFileSync(STORE.file, 'utf8')) || []; } catch (e) { return []; }
  };
  const writeDisk = (v) => {
    if (!STORE) return;
    try {
      STORE.fs.mkdirSync(STORE.dir, { recursive: true });
      STORE.fs.writeFileSync(STORE.file, JSON.stringify(v, null, 2));
    } catch (e) {}
  };
  const isPlaceholder = (t) => !t || /未命名|加载中/.test(t);
  const union = (a, b) => {
    const out = [];
    const push = (f) => {
      if (!f || !f.url) return;
      const hit = out.find((x) => x.url === f.url);
      if (!hit) { out.push({ url: f.url, title: f.title || '' }); return; }
      if (isPlaceholder(hit.title) && !isPlaceholder(f.title)) hit.title = f.title;
    };
    (a || []).forEach(push);
    (b || []).forEach(push);
    return out;
  };
  const loadFavs = () => {
    let ls = [];
    try {
      ls = JSON.parse(localStorage.getItem(FAV_KEY) || 'null') || [];
      if (!ls.length) {
        const old = JSON.parse(localStorage.getItem(OLD_KEY) || '[]');
        ls = old.map((f) => ({ url: f.url, title: f.title }));
      }
    } catch (e) { ls = []; }
    const merged = union(readDisk(), ls);
    if (JSON.stringify(merged) !== JSON.stringify(ls)) {
      try { localStorage.setItem(FAV_KEY, JSON.stringify(merged)); } catch (e) {}
      writeDisk(merged);
    }
    return merged;
  };
  const saveFavs = (v) => {
    try { localStorage.setItem(FAV_KEY, JSON.stringify(v)); } catch (e) {}
    writeDisk(v);
  };
  const isFav = (url) => loadFavs().some((f) => f.url === url);
  const fileId = (url) => (url.match(/\/file\/(\d+)/) || [])[1] || '';

  const tabs = () => (window.vm && window.vm.list) || [];
  const titleOf = (tabEl) => {
    const s = tabEl.querySelector('span');
    return s ? s.textContent.trim() : '';
  };
  const metaOf = (title) => tabs().find((t) => t.title === title) || null;

  // 用当前打开的页签标题修正收藏里的名字（修「加载中」这类脏数据）
  function syncTitles() {
    const favs = loadFavs();
    const open = tabs();
    let dirty = false;
    favs.forEach((f) => {
      const hit = open.find((t) => t.url === f.url);
      if (hit && hit.title && hit.title !== f.title) { f.title = hit.title; dirty = true; }
    });
    if (dirty) saveFavs(favs);
    return favs;
  }

  /* ---------------- 样式 ---------------- */
  const css = document.createElement('style');
  css.id = 'mgp-style';
  css.textContent = `
  .items-draggable-group .tab { transition: max-width .13s ease-out, background .13s ease-out; }
  .items-draggable-group .tab.mgp-expanded {
    flex: 0 0 auto !important;
    width: max-content !important;
    max-width: min(420px, 40vw) !important;
    background: rgba(255,255,255,.16) !important;
  }
  .mgp-star {
    -webkit-app-region: no-drag;
    width: 16px; height: 16px; margin-left: 2px;
    display: none; align-items: center; justify-content: center;
    cursor: pointer; opacity: .45; flex: 0 0 auto;
  }
  .tab:hover .mgp-star, .tab.mgp-expanded .mgp-star, .mgp-star.is-on { display: flex; }
  .mgp-star.is-on { opacity: 1; color: #ffd24a; }
  .mgp-star svg { width: 12px; height: 12px; }

  .mgp-entry {
    -webkit-app-region: no-drag;
    display: flex; align-items: center; gap: 5px;
    height: 30px; padding: 0 9px; margin: 0 10px 0 0; box-sizing: border-box;
    border-radius: 6px; cursor: pointer;
    background: rgba(255,255,255,.06);
    border-right: none;
    color: rgba(255,255,255,.75);
    font: 500 11px/1 -apple-system, "PingFang SC", sans-serif;
    white-space: nowrap;
  }
  .mgp-entry:hover, .mgp-entry.is-open { background: rgba(255,255,255,.16); color: #fff; }
  .mgp-entry svg { width: 11px; height: 11px; color: #ffd24a; }
  .mgp-entry .n { opacity: .75; }

  .mgp-scrim {
    -webkit-app-region: no-drag;
    position: fixed; left: 0; top: 52px; right: 0; bottom: 0;
    background: rgba(0,0,0,.28);
    opacity: 0; transition: opacity .12s ease-out;
    pointer-events: none;
  }
  .mgp-scrim.on { opacity: 1; pointer-events: auto; }

  .mgp-pop {
    -webkit-app-region: no-drag;
    position: fixed; top: 50px; width: 340px;
    max-height: min(60vh, 460px);
    display: none; flex-direction: column;
    border-radius: 10px; overflow: hidden;
    background: #232323; border: 1px solid rgba(255,255,255,.10);
    box-shadow: 0 18px 44px rgba(0,0,0,.5);
    color: rgba(255,255,255,.9);
    font: 12px/1.4 -apple-system, "PingFang SC", sans-serif;
    z-index: 2147483000;
  }
  .mgp-pop.on { display: flex; }
  .mgp-pop-hd {
    display: flex; align-items: center; justify-content: space-between;
    padding: 10px 12px 8px; border-bottom: 1px solid rgba(255,255,255,.07);
  }
  .mgp-pop-hd b { font-size: 12px; font-weight: 600; letter-spacing: .3px; }
  .mgp-pop-hd span { color: rgba(255,255,255,.38); font-size: 11px; }
  .mgp-quit {
    -webkit-app-region: no-drag;
    display: flex; align-items: center; height: 20px; padding: 0 7px;
    border: 1px solid rgba(255,255,255,.12); border-radius: 5px;
    background: transparent; color: rgba(255,255,255,.42);
    font: 11px/1 -apple-system, "PingFang SC", sans-serif;
    cursor: pointer; white-space: nowrap;
  }
  .mgp-quit:hover { background: rgba(255,255,255,.08); color: rgba(255,255,255,.8); }
  .mgp-quit.arm { border-color: rgba(255,110,110,.5); color: #ff8080; background: rgba(255,80,80,.12); }
  .mgp-list { overflow-y: auto; padding: 4px; }
  .mgp-row {
    display: flex; align-items: center; gap: 8px;
    padding: 7px 8px; border-radius: 6px; cursor: pointer;
  }
  .mgp-row:hover { background: rgba(255,255,255,.08); }
  .mgp-row .dot {
    width: 5px; height: 5px; border-radius: 50%; flex: 0 0 auto;
    background: rgba(255,255,255,.18);
  }
  .mgp-row.is-open .dot { background: #3ddc84; }
  .mgp-row .t {
    flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    color: rgba(255,255,255,.86);
  }
  .mgp-row .t small { color: rgba(255,255,255,.3); margin-left: 6px; }
  .mgp-row .x {
    opacity: 0; flex: 0 0 auto; width: 16px; height: 16px;
    display: flex; align-items: center; justify-content: center;
    color: rgba(255,255,255,.5); font-size: 13px;
  }
  .mgp-row:hover .x { opacity: 1; }
  .mgp-row .x:hover { color: #ff5f57; }
  .mgp-ft { padding: 8px; border-top: 1px solid rgba(255,255,255,.07); }
  .mgp-ft input {
    width: 100%; box-sizing: border-box; height: 28px; padding: 0 9px;
    border-radius: 6px; border: 1px solid rgba(255,255,255,.10);
    background: rgba(255,255,255,.05); color: #fff;
    font: 11px -apple-system, "PingFang SC", sans-serif; outline: none;
  }
  .mgp-ft input::placeholder { color: rgba(255,255,255,.28); }
  .mgp-ft input:focus { border-color: rgba(255,255,255,.3); }
  .mgp-empty { padding: 18px 12px; color: rgba(255,255,255,.3); text-align: center; font-size: 11px; }
  `;
  document.head.appendChild(css);

  const STAR_ON = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.3 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8z"/></svg>';
  const STAR_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.8l6.1-.7z"/></svg>';

  /* ---------------- 打开文件 ---------------- */
  function cdpEval(wsUrl, expression) {
    return new Promise((resolve) => {
      const ws = new WebSocket(wsUrl);
      const done = (v) => { try { ws.close(); } catch (e) {} resolve(v); };
      ws.onopen = () => ws.send(JSON.stringify({
        id: 1, method: 'Runtime.evaluate',
        params: { expression, returnByValue: true, userGesture: true },
      }));
      ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id === 1) done(m.result); };
      ws.onerror = () => done(null);
      setTimeout(() => done(null), 3000);
    });
  }

  async function openFile(url) {
    const opened = tabs().find((t) => t.url === url);
    if (opened) { window.vm.select(opened.id); return 'switched'; }
    const id = fileId(url);
    if (!id) return 'failed';
    const path = '/file/' + id;
    // 只有「列表型视图」（主页 / 草稿箱 / 团队页…）才认 navigationTo，文档视图发出去会被忽略
    const isDoc = (u) => /\/file\/\d/.test(u);
    const isCommunity = (u) => u.includes('/community');
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`, { redirect: 'error' })).json();
      const pages = list.filter((x) => x.type === 'page' && /^https:\/\/([a-z0-9-]+\.)*mastergo\.com\//i.test(x.url) && x.webSocketDebuggerUrl?.startsWith('ws://127.0.0.1:' + PORT + '/devtools/page/'));
      const relays = pages.filter((x) => !isDoc(x.url) && !isCommunity(x.url))
        .concat(pages.filter((x) => isDoc(x.url)));
      for (const relay of relays) {
        try {
          await cdpEval(relay.webSocketDebuggerUrl,
            `require('electron').ipcRenderer.send('navigationTo',{path:${JSON.stringify(path)}})`);
        } catch (e) { continue; }
        for (let i = 0; i < 6; i++) {
          await new Promise((r) => setTimeout(r, 300));
          if (tabs().some((t) => t.url === url || t.url.startsWith(url))) return 'opened';
        }
      }
    } catch (e) {}
    return 'failed';
  }

  /* ---------------- 收藏面板 ---------------- */
  let entry = null, pop = null, scrim = null, overlayOn = false, closeTimer = null, openTimer = null;

  function ensureUI() {
    const bar = document.querySelector('.title-bar');
    if (!bar) return false;
    if (!entry || !document.body.contains(entry)) {
      entry = document.createElement('div');
      entry.className = 'mgp-entry';
      entry.innerHTML = `${STAR_ON}<span class="n">0</span>`;
      const anchor = document.querySelector('.title-bar-fixed-tab');
      anchor ? anchor.after(entry) : bar.appendChild(entry);
      // 点击切换，不随鼠标悬停误触
      entry.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (pop && pop.classList.contains('on')) hidePanel();
        else showPanel();
      });
    }
    if (!scrim) {
      scrim = document.createElement('div');
      scrim.className = 'mgp-scrim';
      scrim.addEventListener('click', hidePanel);
      document.body.appendChild(scrim);
    }
    if (!pop) {
      pop = document.createElement('div');
      pop.className = 'mgp-pop';
      // 点击打开后不再随鼠标离开自动收起，点空白处或再点入口才关
      document.body.appendChild(pop);
    }
    return true;
  }

  function setOverlay(v) {
    if (overlayOn === v) return;
    overlayOn = v;
    try { window.require('electron').ipcRenderer.send('set-topbar-overlay-visible', v); } catch (e) {}
  }

  function showPanel() {
    if (!ensureUI()) return;
    renderPanel();
    const r = entry.getBoundingClientRect();
    pop.style.left = Math.min(r.left, window.innerWidth - 356) + 'px';
    scrim.classList.add('on');
    pop.classList.add('on');
    entry.classList.add('is-open');
    setOverlay(true);
  }

  function scheduleClose() {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(hidePanel, 220);
  }

  function hidePanel() {
    if (!pop) return;
    pop.classList.remove('on');
    scrim?.classList.remove('on');
    entry?.classList.remove('is-open');
    setOverlay(false);
  }

  function notifyFailed() {
    let tip = document.getElementById('mgp-tip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'mgp-tip';
      tip.style.cssText = 'position:fixed;left:50%;top:70px;transform:translateX(-50%);z-index:2147483600;'
        + 'background:#3a1f1f;color:#ff9b9b;font:12px/1.6 -apple-system,sans-serif;padding:8px 14px;'
        + 'border-radius:8px;border:1px solid rgba(255,120,120,.35);-webkit-app-region:no-drag';
      tip.textContent = '打开失败：页签没响应。可先点一下客户端左侧的「主页」再试。';
      document.body.appendChild(tip);
      setTimeout(() => tip.remove(), 4000);
    }
  }

  /* ---------------- 退出增强 ---------------- */
  // 只停守护 + 拆掉自己，不重启客户端：不会丢未保存的画布
  function quitAll() {
    hidePanel();
    setOverlay(false);
    try {
      const fs = window.require('fs'), os = window.require('os'), path = window.require('path');
      const dir = path.join(os.homedir(), 'Library/Application Support/MasterGo Tabs+');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'disabled'), new Date().toISOString()); // 守护看到就不再接管
    } catch (e) {}
    try { window.__MGP__.destroy(); } catch (e) {}
    const tip = document.createElement('div');
    tip.style.cssText = 'position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:2147483600;'
      + 'background:rgba(40,40,40,.96);color:rgba(255,255,255,.9);font:12px/1.5 -apple-system,"PingFang SC",sans-serif;'
      + 'padding:6px 14px;border-radius:8px;border:1px solid rgba(255,255,255,.12);-webkit-app-region:no-drag;'
      + 'box-shadow:0 8px 24px rgba(0,0,0,.45)';
    tip.textContent = '增强已关闭 · 点 Dock 上的 ⭐ 图标可再打开';
    document.body.appendChild(tip);
    setTimeout(() => tip.remove(), 2600);
  }

  function renderPanel() {
    const favs = syncTitles();
    const openUrls = new Set(tabs().map((t) => t.url));
    entry.querySelector('.n').textContent = favs.length ? String(favs.length) : '';
    pop.innerHTML = '';

    const hd = document.createElement('div');
    hd.className = 'mgp-pop-hd';
    hd.innerHTML = '<b>常用文件</b>';
    const quit = document.createElement('button');
    quit.className = 'mgp-quit';
    quit.textContent = '退出';
    quit.title = '退出增强模式，恢复原生 MasterGo';
    let armed = false, armTimer = null;
    quit.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!armed) {
        armed = true;
        quit.classList.add('arm');
        quit.textContent = '再点一次';
        armTimer = setTimeout(() => {
          armed = false; quit.classList.remove('arm'); quit.textContent = '退出';
        }, 3000);
        return;
      }
      clearTimeout(armTimer);
      quitAll();
    });
    hd.appendChild(quit);
    pop.appendChild(hd);

    const list = document.createElement('div');
    list.className = 'mgp-list';
    if (!favs.length) {
      const e = document.createElement('div');
      e.className = 'mgp-empty';
      e.textContent = '还没有收藏。把鼠标移到页签上，点右边的星标即可。';
      list.appendChild(e);
    }
    favs.forEach((f) => {
      const row = document.createElement('div');
      row.className = 'mgp-row' + (openUrls.has(f.url) ? ' is-open' : '');
      row.title = f.title;
      row.innerHTML = `<i class="dot"></i><div class="t"></div><div class="x">✕</div>`;
      row.querySelector('.t').textContent = f.title || '未命名文件';
      row.addEventListener('click', (e) => {
        if (e.target.classList.contains('x')) return;
        hidePanel();
        openFile(f.url).then((r) => {
          if (r === 'failed') notifyFailed();
        });
      });
      row.querySelector('.x').addEventListener('click', (e) => {
        e.stopPropagation();
        removeFav(f.url);
        renderPanel();
        decorate();
      });
      list.appendChild(row);
    });
    pop.appendChild(list);

    const ft = document.createElement('div');
    ft.className = 'mgp-ft';
    const input = document.createElement('input');
    input.placeholder = '粘贴 MasterGo 文件链接，回车收藏';
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key !== 'Enter') return;
      const v = input.value.trim();
      const id = fileId(v);
      if (!id) { input.value = ''; input.placeholder = '链接里没找到文件 ID，再试一次'; return; }
      const url = `https://mastergo.com/file/${id}`;
      addFav(url, '未命名文件（打开后自动补全）');
      input.value = '';
      renderPanel();
    });
    ft.appendChild(input);
    pop.appendChild(ft);
  }

  function addFav(url, title) {
    const favs = loadFavs();
    if (favs.some((f) => f.url === url)) return;
    favs.push({ url, title });
    saveFavs(favs);
    decorate();
  }
  function removeFav(url) {
    saveFavs(loadFavs().filter((f) => f.url !== url));
    decorate();
  }
  function toggleFav(url, title) {
    if (isFav(url)) removeFav(url); else addFav(url, title);
    return isFav(url);
  }

  /* ---------------- 页签装饰 ---------------- */
  let busy = false;
  function decorate() {
    if (busy) return;
    busy = true;
    try {
      // 每轮都以最新收藏为准，页签上的星标和面板永远一致
      const favs = syncTitles();
      const favUrls = new Set(favs.map((f) => f.url));
      const list = tabs();
      [...document.querySelectorAll('.items-draggable-group .tab')].forEach((tab, i) => {
        const meta = metaOf(titleOf(tab)) || list[i] || null;
        let star = tab.querySelector('.mgp-star');
        if (!star) {
          star = document.createElement('span');
          star.className = 'mgp-star';
          star.addEventListener('click', (e) => {
            e.stopPropagation();
            e.preventDefault();
            const m = metaOf(titleOf(tab)) || list[i] || null;
            if (!m) return;
            toggleFav(m.url, m.title);
            decorate();
            if (document.querySelector('.mgp-pop.on')) renderPanel();
          });
          const closeBox = tab.querySelector('.close-btn-box');
          tab.insertBefore(star, closeBox || null);
          tab.addEventListener('mouseenter', () => {
            const span = tab.querySelector('span');
            if (span && span.scrollWidth > span.clientWidth + 1) tab.classList.add('mgp-expanded');
          });
          tab.addEventListener('mouseleave', () => tab.classList.remove('mgp-expanded'));
        }
        const on = meta ? favUrls.has(meta.url) : false;
        if (star.__on !== on) {
          star.__on = on;
          star.classList.toggle('is-on', on);
          star.innerHTML = on ? STAR_ON : STAR_OFF;
        }
      });
      const entryEl = document.querySelector('.mgp-entry .n');
      if (entryEl) entryEl.textContent = favs.length ? String(favs.length) : '';
    } finally {
      busy = false;
    }
  }

  /* ---------------- 监听 ---------------- */
  let timer = null;
  const mo = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => { decorate(); ensureUI(); }, 80);
  });
  const hook = () => {
    const group = document.querySelector('.items-draggable-group');
    if (!group) return setTimeout(hook, 300);
    mo.observe(group, { childList: true });
  };
  hook();
  const tick = setInterval(() => { decorate(); }, 1500);

  document.addEventListener('keydown', (e) => {
  }, true);
  window.addEventListener('blur', hidePanel);
  window.addEventListener('beforeunload', () => setOverlay(false));

  ensureUI();
  decorate();

  window.__MGP__ = {
    version: '3.2.1',
    decorate, syncTitles, toggleFav, loadFavs, openFile,
    showPanel, hidePanel,
    destroy() {
      mo.disconnect();
      clearInterval(tick);
      hidePanel();
      document.getElementById('mgp-style')?.remove();
      document.querySelectorAll('.mgp-star, .mgp-entry, .mgp-pop, .mgp-scrim').forEach((e) => e.remove());
      document.querySelectorAll('.tab.mgp-expanded').forEach((e) => e.classList.remove('mgp-expanded'));
      delete window.__MGP__;
    },
  };
  return 'injected';
})();
