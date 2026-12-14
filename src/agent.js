'use strict';
/**
 * MasterGo Tabs+ 注入器
 *   --inject ：端口就绪就注入一次，然后退出（由 launcher 调用）
 *   --watch  ：常驻守护，只补注入；MasterGo 退出或变成普通实例后自行收工
 *
 * 本文件不启动、不退出、不重启 MasterGo。那件事交给 launcher（bash）做：
 * 它不属于 MasterGo 这个 bundle，LaunchServices 才不会把「启动」当成「切到已有实例」。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

// 端口由 launcher 决定并通过 --port 传入（9222 可能被别的程序占用）
function readPort() {
  const a = process.argv.slice(2);
  const i = a.indexOf('--port');
  const v = i >= 0 ? Number(a[i + 1]) : Number(process.env.MGP_PORT || 9222);
  return Number.isFinite(v) && v > 0 ? v : 9222;
}
const PORT = readPort();
const PID_FILE = path.join(os.homedir(), 'Library/Application Support/MasterGo Tabs+/watch.pid');
const LOG_FILE = path.join(os.homedir(), 'Library/Logs/MasterGoTabsPlus.log');
const LOG_MIRROR = path.join(os.homedir(), 'Library/Logs/MasterGoTabsPlus-agent.log');
const STATE_DIR = path.join(os.homedir(), 'Library/Application Support/MasterGo Tabs+');
const FLAG = path.join(STATE_DIR, 'disabled');
const INJECT = fs.readFileSync(path.join(__dirname, 'inject.js'), 'utf8').replace('const PORT = 9222;', 'const PORT = ' + PORT + ';');
// 宿主可能是有全局 WebSocket 的 node，也可能是 MasterGo 自带的 Electron（v20，没有）
const WSImpl = typeof WebSocket === 'function' ? WebSocket : require('./ws-min.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function log(...a) {
  const line = new Date().toLocaleString() + ' ' + a.map(String).join(' ');
  for (const f of [LOG_FILE, LOG_MIRROR]) {
    try {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.appendFileSync(f, line + '\n');
    } catch (e) {}
  }
  if (process.stdout.isTTY) console.log(line);
}

/** 'none' 没在跑 / 'boosted' 带着我们的端口 / 'plain' 普通实例 */
function mgState() {
  let out = '';
  try { out = execFileSync('/bin/ps', ['-Ao', 'command='], { encoding: 'utf8' }); } catch (e) { return 'none'; }
  const lines = out.split('\n').filter((l) =>
    /MasterGo\.app\/Contents\/MacOS\/MasterGo(\s|$)/.test(l) && !l.includes('agent.js'));
  if (!lines.length) return 'none';
  if (!lines.some((l) => l.includes('--remote-debugging-port=' + PORT))) return 'plain';
  return 'boosted';
}

function notify(text) {
  try {
    execFileSync('/usr/bin/osascript',
      ['-e', `display notification ${JSON.stringify(text)} with title "MasterGo Tabs+"`],
      { stdio: 'ignore' });
  } catch (e) {}
}

async function portAlive() {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/version`, { redirect: 'error', signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch (e) {
    return false;
  }
}

async function targets() {
  const r = await fetch(`http://127.0.0.1:${PORT}/json/list`, { redirect: 'error', signal: AbortSignal.timeout(2500) });
  return r.json();
}

function evaluate(wsUrl, expression, timeout = 8000) {
  return new Promise((resolve, reject) => {
    let ws;
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws && ws.close(); } catch (_) {}
      fn(value);
    };
    const timer = setTimeout(() => finish(reject, new Error('timeout')), timeout);
    if (!wsUrl.startsWith('ws://127.0.0.1:' + PORT + '/devtools/page/')) return finish(reject, new Error('非本地目标'));
    ws = new WSImpl(wsUrl);
    ws.onopen = () => ws.send(JSON.stringify({
      id: 1,
      method: 'Runtime.evaluate',
      params: { expression, returnByValue: true, awaitPromise: true },
    }));
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id !== 1) return;
      if (m.result && m.result.exceptionDetails) {
        return finish(reject, new Error(m.result.exceptionDetails.text || 'eval error'));
      }
      finish(resolve, m.result && m.result.result ? m.result.result.value : undefined);
    };
    ws.onerror = () => finish(reject, new Error('ws error'));
  });
}

/** 注入还在就不动，不在了就补 */
async function ensureInjected() {
  const list = await targets();
  const t = list.find((x) => x.type === 'page' && /^app:\/\/\.\/index\.html/.test(x.url));
  if (!t) {
    log('等待页签界面加载');
    return false;
  }
  let alive = false;
  try {
    alive = await evaluate(t.webSocketDebuggerUrl,
      'typeof window.__MGP__ === "object" && !!document.querySelector(".mgp-entry")');
  } catch (e) {
    log('检测注入状态失败:', e.message);
    return false;
  }
  if (alive) return true;   // 已在位就不打扰日志
  try {
    await evaluate(t.webSocketDebuggerUrl, INJECT);
    log('已注入');
    return true;
  } catch (e) {
    log('注入失败:', e.message);
    return false;
  }
}

function markDisabled() {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(FLAG, new Date().toISOString());
  } catch (e) {}
}

/* ---------------- 模式一：一次性注入 ---------------- */
async function inject() {
  log('--- inject 开始 ---');
  if (!(await portAlive())) {
    log('端口不可用，注入跳过（MasterGo 状态：' + mgState() + '）');
    return 2;
  }
  const ready = await ensureInjected().catch((e) => log('注入异常:', e.message));
  if (ready) notify('页签增强已启用，悬停可查看完整文件名');
  log('inject 完成');
  return 0;
}

/* ---------------- 模式二：守护（只补注入） ---------------- */
function alreadyWatching() {
  try {
    const pid = parseInt(fs.readFileSync(PID_FILE, 'utf8'), 10);
    if (!pid) return false;
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return false;
  }
}

async function watch() {
  if (alreadyWatching()) { log('已有守护在跑，本进程退出'); return 0; }
  fs.writeFileSync(PID_FILE, String(process.pid));
  const cleanExit = () => {
    try {
      if (parseInt(fs.readFileSync(PID_FILE, 'utf8'), 10) === process.pid) fs.unlinkSync(PID_FILE);
    } catch (e) {}
    process.exit(0);
  };
  process.on('SIGTERM', cleanExit);
  process.on('SIGINT', cleanExit);

  log('守护启动 pid=' + process.pid);
  let gone = 0;
  let warned = false;

  for (;;) {
    try {
      if (fs.existsSync(FLAG)) { log('用户已退出增强模式，守护收工'); return cleanExit(); }

      const st = mgState();
      if (st === 'none') {
        gone += 1;
        if (gone > 15) { log('MasterGo 已退出，守护收工'); return cleanExit(); }
      } else if (st === 'boosted') {
        gone = 0;
        await ensureInjected();
      } else {
        gone = 0;
        if (!warned) {
          warned = true;
          log('MasterGo 变成普通实例，守护收工（不重启客户端）');
          markDisabled();
          notify('MasterGo 已不是增强模式启动，功能已停。再点一次「MasterGo Tabs+」即可恢复');
        }
        return cleanExit();
      }
    } catch (e) {
      log('守护轮次异常:', e.message);
    }
    await sleep(4000);
  }
}

const mode = process.argv[2] === '--watch' ? 'watch' : 'inject';
(mode === 'watch' ? watch() : inject())
  .then((code) => { if (mode !== 'watch') process.exit(code || 0); })
  .catch((e) => { log('异常:', e.message); process.exit(1); });
