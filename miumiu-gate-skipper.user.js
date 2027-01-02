// ==UserScript==
// @name         缪缪直达本体 · 跳过关注解锁假门
// @namespace    miumiu-gate-skipper
// @version      2.7.0
// @description  X 上那种要粘贴帖子链接、关注作者才解锁的中转假门页（含 deed.page、surge.sh 等），自动剥出藏着的本体链接并直接跳转；多链接清单型假门就地解锁全列表；剥不出就自动填链接、模拟点关注、点确认解锁。不在普通网站上乱跳。
// @author       缪缪
// @match        *://*/*
// @run-at       document-start
// @downloadURL  https://raw.githubusercontent.com/yoyol-a/miumiu-gate-skipper/main/miumiu-gate-skipper.user.js
// @updateURL    https://raw.githubusercontent.com/yoyol-a/miumiu-gate-skipper/main/miumiu-gate-skipper.user.js
// @compatible   chrome Tampermonkey / Violentmonkey
// @compatible   edge Tampermonkey
// @compatible   firefox Tampermonkey / Violentmonkey / Greasemonkey
// @compatible   safari Userscripts / Stay
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  var HOST = location.hostname.toLowerCase();
  if (/(^|\.)(x\.com|twitter\.com|t\.co)$/.test(HOST)) return;

  // 根源解法：document-start 抢在页面脚本前装好，劫持 localStorage 读取——
  // 假门问「解锁了吗」时直接答已解锁，门根本来不及弹出来
  try {
    var origGetItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k) {
      var v = origGetItem.call(this, k);
      if (v === null && /(unlock|unlocked|verified|access[_-]?granted|gate[_-]?passed)/i.test(String(k))) {
        return /(until|expire|expiry|_ts\b|timestamp)/i.test(String(k))
          ? String(Date.now() + 24 * 60 * 60 * 1000) : '1';
      }
      return v;
    };
  } catch (e) {}

  var KEY = 'miumiu_gate_skip:' + HOST + location.pathname;
  var isBack = false;
  try {
    var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    isBack = !!(nav && nav.type === 'back_forward');
  } catch (e) {}

  function textOf(el) { return ((el && el.textContent) || '').trim(); }
  function bodyText() { return ((document.body && document.body.textContent) || '').slice(0, 30000); }
  function visibleText() { return ((document.body && document.body.innerText) || '').slice(0, 30000); }
  var _scriptText = null;
  function scriptText() {
    if (_scriptText !== null) return _scriptText;
    var out = '';
    document.querySelectorAll('script:not([src])').forEach(function (sc) {
      if (out.length < 300000) out += (sc.textContent || '') + '\n';
    });
    _scriptText = out.slice(0, 300000);
    return _scriptText;
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function isHidden(el) {
    var n = el;
    while (n && n !== document.body) {
      if (n.hidden) return true;
      var cls = (n.className && String(n.className)) || '';
      if (/(^|\s)(hidden|hide|invisible|d-none|sr-only)(\s|$)/.test(cls)) return true;
      n = n.parentElement;
    }
    try {
      var st = getComputedStyle(el);
      return st.display === 'none' || st.visibility === 'hidden';
    } catch (e) { return false; }
  }

  var BAD_HOST = /(^|\.)(x\.com|twitter\.com|t\.co|fonts\.googleapis\.com|fonts\.gstatic\.com|www\.google\.com|accounts\.google\.com|www\.w3\.org|static\.cloudflareinsights\.com)$/i;
  var BAD_PATH = /\.(jpg|jpeg|png|gif|webp|svg|ico|css|js|woff2?|ttf|mp4|mp3)(\?|#|$)/i;
  var BAD_WORD = /(terms|privacy|cookie|about-us|contact|login|signup|sign-up|register|abuse|report|buymeacoffee|donate|ko-fi|patreon|abacus|counter|analytics|cloudflareinsights|googletagmanager|schema\.org)/i;

  function cleanUrl(raw) {
    if (!raw) return null;
    try {
      var u = new URL(raw, location.href);
      if (!/^https?:$/.test(u.protocol)) return null;
      if (u.hostname.toLowerCase() === HOST) return null;
      if (BAD_HOST.test(u.hostname)) return null;
      if (/intent\/follow/i.test(u.pathname)) return null;
      if (BAD_PATH.test(u.pathname)) return null;
      return u.href;
    } catch (e) { return null; }
  }

  function gateScore() {
    // 可见文字 + 内联脚本一起看：astra 型假门首屏只有 Unlock/Step 1/3，
    // 粘贴链接/关注/转发步骤全藏在脚本模板里，只看正文前段会漏判
    var body = visibleText() + '\n' + scriptText().slice(0, 150000);
    var html = '';
    var score = 0;
    var signals = [
      /paste[^<]{0,40}(post\s+)?link/i,
      /drop the link/i,
      /copy[^<]{0,40}link[^<]{0,60}paste/i,
      /follow\s+@[\w]+/i,
      /follow all/i,
      /to\s+unlock/i,
      /unlock all/i,
      /step\s*\d\s*of\s*\d/i,
      /step\s*\d\s*\/\s*\d/i,
      /access gate/i,
      /verified[^<]{0,20}gate/i,
      /repost[^<]{0,30}(unlock|post)/i,
      /粘贴[^<]{0,20}链接/,
      /关注[^<]{0,20}解锁/,
      /复制[^<]{0,20}链接[^<]{0,20}粘贴/
    ];
    signals.forEach(function (re) { if (re.test(body) || re.test(html)) score += 2; });
    if (document.querySelector('a[href*="intent/follow"]')) score += 3;
    if (/(^|\.)deed\.page$/.test(HOST)) score += 4;
    document.querySelectorAll('input').forEach(function (inp) {
      var ph = inp.placeholder || '';
      if (/(x\.com|twitter\.com)\//i.test(ph)) score += 3;
    });
    return score;
  }

  function domCandidates() {
    var map = {};
    function add(raw, score, why) {
      var url = cleanUrl(raw);
      if (!url) return;
      if (!map[url] || map[url].score < score) map[url] = { url: url, score: score, why: why };
      else map[url].score += 3;
    }
    try {
      var q = new URLSearchParams(location.search);
      ['url', 'target', 'redirect', 'dest', 'destination', 'next', 'to', 'link', 'go'].forEach(function (k) {
        var v = q.get(k);
        if (v) { try { add(decodeURIComponent(v), 80, 'param'); } catch (e) { add(v, 80, 'param'); } }
      });
    } catch (e) {}

    document.querySelectorAll('a[href]').forEach(function (a) {
      var url = cleanUrl(a.getAttribute('href'));
      if (!url) return;
      var t = textOf(a);
      var score = 0;
      if (isHidden(a)) score += 55;
      if (/(open|unlock|launch|start|go\s*to|visit|enter|进入|打开|直达|前往|开始使用)/i.test(t)) score += 35;
      var wrap = a.closest('[id]');
      if (wrap && /(content|unlock|open|result|target|main|offers|links)/i.test(wrap.id)) score += 20;
      if (/(btn|button|cta|offer)/i.test(String(a.className || ''))) score += 10;
      try {
        var pu = new URL(url);
        if (pu.pathname === '/') score += 5;
        if (/^(github\.com|www\.google\.com|youtube\.com|www\.youtube\.com)$/i.test(pu.hostname) && pu.pathname === '/') score -= 60;
      } catch (e) {}
      if (BAD_WORD.test(url)) score -= 40;
      if (score > 0) add(url, score, 'link:' + t.slice(0, 30));
    });

    document.querySelectorAll('script:not([src])').forEach(function (s) {
      scanCode(s.textContent || '', add);
    });
    return map;
  }

  function scanCode(code, add) {
    var re = /https?:\/\/[^\s'"<>\\]+/g;
    var m;
    while ((m = re.exec(code)) !== null) {
      var raw = m[0].replace(/[),.;]+$/, '');
      var around = code.slice(Math.max(0, m.index - 60), m.index);
      var score = 15;
      if (/(writeText|clipboard|location|href|target|redirect|unlock|open|url\s*[:=]|drop|dest|board|offer|final|reward|prize|gojelly)/i.test(around)) score += 45;
      if (BAD_WORD.test(raw)) score -= 40;
      add(raw, score, 'script');
    }
  }

  // 抓同站外链脚本（deed.page 的 script.js 这类）：找解锁存储键和藏着的链接清单
  function fetchExternalScripts() {
    var srcs = [];
    document.querySelectorAll('script[src]').forEach(function (s) {
      try {
        var u = new URL(s.getAttribute('src'), location.href);
        if (u.hostname.toLowerCase() === HOST && srcs.length < 3) srcs.push(u.href);
      } catch (e) {}
    });
    return Promise.all(srcs.map(function (src) {
      var ctrl = null, timer = null;
      try { ctrl = new AbortController(); timer = setTimeout(function () { ctrl.abort(); }, 2000); } catch (e) {}
      return Promise.resolve().then(function () { return fetch(src, { credentials: 'same-origin', signal: ctrl ? ctrl.signal : undefined }); })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (t) { if (timer) clearTimeout(timer); return (t || '').slice(0, 200000); })
        .catch(function () { return ''; });
    })).then(function (texts) { return texts.join('\n'); });
  }

  function toast(msg) {
    try {
      var d = document.createElement('div');
      d.textContent = msg;
      d.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;' +
        'background:rgba(20,18,28,.92);color:#e9e2ff;padding:10px 18px;border-radius:999px;' +
        'font:600 14px system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.45);pointer-events:none';
      document.body.appendChild(d);
      setTimeout(function () { d.remove(); }, 2600);
    } catch (e) {}
  }

  function findPostLink() {
    // 占位符里写了作者账号时优先用它拼（代码里的示例链接可能不是作者的）
    var phHandle = null;
    document.querySelectorAll('input').forEach(function (inp) {
      var m = (inp.placeholder || '').match(/(?:x\.com|twitter\.com)\/([\w]+)/i);
      if (m && !/^(your|username|handle|user|i|status)$/i.test(m[1])) phHandle = m[1];
    });
    // 代码里写死原帖真实链接（含正则里转义的 \/ 写法）时优先用它，
    // 有些假门锁定到具体帖子 ID，拼的假 ID 过不了
    var codeNorm = scriptText().replace(/\\([\/\.])/g, '$1');
    var exactFirst = codeNorm.match(/https?:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/(?!your\b)([\w]+)\/status\/(\d{10,})/i)
      || codeNorm.match(/(?:x\.com|twitter\.com)[^\/\w]{0,3}\/([\w]+)\/status\/(\d{10,})/i);
    if (exactFirst && (!phHandle || exactFirst[1].toLowerCase() === phHandle.toLowerCase())) {
      return 'https://x.com/' + exactFirst[1] + '/status/' + exactFirst[2];
    }
    if (phHandle) return 'https://x.com/' + phHandle + '/status/1234567890123456789';
    var anchorExact = null;
    document.querySelectorAll('a[href]').forEach(function (a) {
      if (anchorExact) return;
      var m = (a.getAttribute('href') || '').match(/https?:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/[\w]+\/status\/\d{10,}/i);
      if (m) anchorExact = m[0];
    });
    if (anchorExact) return anchorExact;
    var bodyM2 = bodyText().match(/follow\s+@([\w]+)/i);
    if (bodyM2) return 'https://x.com/' + bodyM2[1] + '/status/1234567890123456789';
    // 页面代码里常写死原帖的真实链接，直接拿它填最稳
    var codeText = codeNorm;
    var exact = codeText.match(/https?:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/(?!your\b)[\w]+\/status\/\d{10,}/i);
    if (exact) return exact[0];
    // 从关注按钮/作者主页链接里找账号
    var prof = document.querySelector('a[href*="intent/follow"]');
    if (prof) {
      try {
        var sn = new URL(prof.href).searchParams.get('screen_name');
        if (sn) return 'https://x.com/' + sn + '/status/1234567890123456789';
      } catch (e) {}
    }
    var bodyM = bodyText().match(/follow\s+@([\w]+)/i);
    if (bodyM) return 'https://x.com/' + bodyM[1] + '/status/1234567890123456789';
    var found = null;
    document.querySelectorAll('input').forEach(function (inp) {
      var m = (inp.placeholder || '').match(/https?:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/[\w]+\/status\/\d+/i);
      if (m) found = m[0];
    });
    if (found) return found;
    var go = document.querySelector('a[href*="/status/"]');
    if (go) return go.href;
    // 占位符只有账号或省略号时，拼一个格式合法的帖子链接（多数假门只验格式）
    var handle = null;
    document.querySelectorAll('input').forEach(function (inp) {
      var m = (inp.placeholder || '').match(/(?:x\.com|twitter\.com)\/([\w]+)/i);
      if (m) handle = m[1];
    });
    if (!handle) {
      var f = document.querySelector('a[href*="intent/follow"]');
      if (f) {
        try { handle = new URL(f.href).searchParams.get('screen_name'); } catch (e) {}
      }
    }
    return 'https://x.com/' + (handle || 'i') + '/status/1234567890123456789';
  }

  function isVisible(el) {
    try {
      var r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !isHidden(el);
    } catch (e) { return false; }
  }
  function clickByText(re, excludeRe) {
    var clicked = false;
    document.querySelectorAll('button, a.btn, [role="button"], input[type="submit"]').forEach(function (b) {
      if (!isVisible(b)) return;
      var t = textOf(b) || b.value || '';
      if (re.test(t) && !(excludeRe && excludeRe.test(t))) {
        b.disabled = false;
        try { b.click(); clicked = true; } catch (e) {}
      }
    });
    return clicked;
  }

  var advanceClock = function () {};
  function simulateReturn() {
    // 同步派发离开/回来事件（不能真的把页面设成 hidden，否则定时器会被浏览器节流卡住）
    try {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('blur'));
      advanceClock(6500);
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('pageshow'));
    } catch (e) {}
    return sleep(0);
  }

  function simulateSwipe() {
    document.querySelectorAll('[class*="swipe" i], [id*="swipe" i]').forEach(function (el) {
      try {
        var r = el.getBoundingClientRect();
        var y = r.top + r.height / 2;
        var opts = function (x) { return { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true }; };
        el.dispatchEvent(new PointerEvent('pointerdown', opts(r.left + 10)));
        for (var i = 1; i <= 5; i++) {
          el.dispatchEvent(new PointerEvent('pointermove', opts(r.left + 10 + (r.width - 20) * i / 5)));
        }
        el.dispatchEvent(new PointerEvent('pointerup', opts(r.right - 10)));
        el.dispatchEvent(new MouseEvent('mousedown', opts(r.left + 10)));
        el.dispatchEvent(new MouseEvent('mousemove', opts(r.right - 10)));
        el.dispatchEvent(new MouseEvent('mouseup', opts(r.right - 10)));
      } catch (e) {}
    });
  }

  // 就地走完假门流程：多轮循环填链接/勾选/模拟关注点赞转发/下一步/确认，直到解锁或轮次用完
  function autoUnlockInPlace() {
    return (async function () {
      // 把页面时钟往前拨，骗过“在 X 停留几秒才算关注”的计时检查
      var clockOffset = 0;
      advanceClock = function (ms) { clockOffset += ms; };
      var origDateNow = Date.now;
      Date.now = function () { return origDateNow() + clockOffset; };
      var origPerfNow = performance.now.bind(performance);
      try { performance.now = function () { return origPerfNow() + clockOffset; }; } catch (e) {}
      window.alert = function () {}; window.confirm = function () { return true; }; window.prompt = function () { return ''; };
      var origOpen = window.open;
      window.open = function () { return { closed: false, focus: function () {}, close: function () {} }; };
      var stopNav = function (e) {
        var a = e.target.closest && e.target.closest('a[href]');
        if (a && /(x\.com|twitter\.com|t\.me|telegram)/i.test(a.href)) e.preventDefault();
      };
      document.addEventListener('click', stopNav, true);
      try {
        for (var round = 0; round < 24; round++) {
          var postLink = findPostLink();
          var pageHint = bodyText().slice(0, 2000);
          document.querySelectorAll('input').forEach(function (inp) {
            if (inp.type === 'checkbox' && !inp.checked && !inp.disabled) {
              try { inp.click(); } catch (e) { inp.checked = true; }
              inp.dispatchEvent(new Event('change', { bubbles: true }));
            }
            if ((inp.type === 'text' || inp.type === 'url' || !inp.type) && !inp.disabled) {
              var errText = bodyText();
              var exactAlt = (scriptText()).match(/https?:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/[\w]+\/status\/\d{10,}/i);
              if (inp.value && exactAlt && inp.value !== exactAlt[0] &&
                  /(another account|not from|isn't from|does not look|invalid|not a .*post)/i.test(errText)) {
                try {
                  var setter2 = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
                  setter2.call(inp, exactAlt[0]);
                } catch (e) { inp.value = exactAlt[0]; }
                inp.dispatchEvent(new Event('input', { bubbles: true }));
                inp.dispatchEvent(new Event('change', { bubbles: true }));
              }
              if (!inp.value || /status\/1$/.test(inp.value)) {
                var hint = (inp.placeholder || '') + ' ' + (inp.getAttribute('aria-label') || '');
                var fillValue = /threads/i.test(hint) ? 'https://www.threads.com/@user/post/ABC123xyz_' : (/instagram/i.test(hint) ? 'https://www.instagram.com/p/ABC123xyz_/' : postLink);
                try {
                  var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
                  setter.call(inp, fillValue);
                } catch (e) { inp.value = fillValue; }
                inp.dispatchEvent(new Event('input', { bubbles: true }));
                inp.dispatchEvent(new Event('change', { bubbles: true }));
              }
            }
          });
          document.querySelectorAll('button[class*="skip" i], button[id*="skip" i], button[class*="browse" i], button[id*="browse" i]').forEach(function (b) {
            if (isVisible(b)) { try { b.click(); } catch (e) {} }
          });
          document.querySelectorAll('[role="checkbox"][aria-checked="false"]').forEach(function (c) {
            if (isVisible(c)) { try { c.click(); } catch (e) {} }
          });
          clickByText(/(continue|next|submit|verify|check|skip|继续|下一步|验证|跳过)/i, /^follow/i);
          await sleep(110);
          // 关注/点赞/转发/进群按钮：只触发页面计数，不真打开
          // 外部任务（关注/点赞/转发/进群）一轮只点一个，点多了会互相顶掉对方的回来监听
          var taskAnchors = [];
          document.querySelectorAll('a[href]').forEach(function (a) {
            if (!isVisible(a)) return;
            var isTask = /intent\//.test(a.href) || /t\.me\//.test(a.href) ||
              (/(x\.com|twitter\.com)/i.test(a.href) && /(follow|join|like|repost|关注|加入|点赞|转发)/i.test(textOf(a)));
            if (isTask) taskAnchors.push(a);
          });
          var nextTask = taskAnchors.filter(function (a) { return !a.dataset.miumiuTask; })[0];
          if (!nextTask && round >= 6) {
            taskAnchors.forEach(function (a) { delete a.dataset.miumiuTask; });
            nextTask = taskAnchors[0];
          }
          var perRound = taskAnchors.length > 3 ? 3 : 1;
          taskAnchors.filter(function (a) { return !a.dataset.miumiuTask; })
            .slice(0, perRound).forEach(function (a) {
              a.dataset.miumiuTask = '1';
              try { a.click(); } catch (e) {}
            });
          clickByText(/(follow me|follow on x|follow @|关注我)/i);
          clickByText(/(continue|next|unlock|i followed|i have followed|done|confirm|verify|skip|18|adult|继续|下一步|解锁|已关注|确认|验证|完成|跳过|成年)/i);
          simulateSwipe();
          await sleep(110);
          await simulateReturn();
          await sleep(110);
          var curText = visibleText();
          if (/unlocked|已解锁/i.test(curText) && unlockedLinkCount() >= 1) break;
          // 有些假门关注/转发验证是纯 setTimeout 干等 4-5 秒（如 astra-uncensored），
          // 轮次太短等不到按钮亮起；看到 Checking/Verifying 就多等一会儿
          if (/(checking|verifying|please wait|following|wait\s*\d|关注中|等\s*\d+\s*秒)/i.test(curText)) await sleep(900);
          await simulateReturn();
        }
      } finally {
        document.removeEventListener('click', stopNav, true);
        window.open = origOpen;
      }
      // 只亮出藏链接的内容区，不把所有步骤面板一起摊开
      document.querySelectorAll('.hidden, [hidden]').forEach(function (el) {
        var idc = (el.id || '') + ' ' + (el.className || '');
        if (/(content|unlock|offer|result|link|drop|board|vault|list)/i.test(idc)) {
          el.classList && el.classList.remove('hidden');
          el.removeAttribute && el.removeAttribute('hidden');
          if (el.style) el.style.display = '';
        }
      });
    })();
  }

  function unlockedLinkCount() {
    var seen = {};
    document.querySelectorAll('a[href]').forEach(function (a) {
      var url = cleanUrl(a.getAttribute('href'));
      if (url && !isHidden(a)) seen[url] = 1;
    });
    return Object.keys(seen).length;
  }

  var running = false;
  function run() {
    if (running) return Promise.resolve(false);
    if (gateScore() < 4) return Promise.resolve(false);
    // 已经解锁且链接都露出来了就别再折腾，更不能乱跳第一个
    // 已解锁但还要粘贴链接才进的假门（如 chatgpt.site）不能在这里放行
    if (/unlocked|已解锁/i.test(visibleText()) && unlockedLinkCount() >= 3
        && !document.querySelector('dialog input, input[placeholder*="x.com"], input[placeholder*="twitter.com"]')) {
      return Promise.resolve(true);
    }
    running = true;
    return (async function () {
      try {
        // 内联脚本里写死的已解锁存储键（如 astra63-open）：直接写 1 刷新一次，
        // 页面自己读标记就全解锁，不用陪它走关注/转发计时
        var st = scriptText();
        var inlineKey = st.match(/(?:readStore|localStorage\.getItem)\(\s*["']([\w-]*(?:unlock|open|verified|access)[\w-]*)["']\s*\)\s*===?\s*["'](?:1|true)["']/i)
          || st.match(/(?:writeStore|localStorage\.setItem)\(\s*["']([\w-]*(?:unlock|open|verified|access)[\w-]*)["']\s*,\s*["'](?:1|true)["']/i)
          // var KEY="...unlock...until" + Number(getItem(KEY))>Date.now() 型（如 valentinaandlee）
          || st.match(/(?:var|let|const)\s+\w+\s*=\s*["']([\w-]*(?:unlock|open|verified|access)[\w-]*)["'][\s\S]{0,400}?localStorage\.getItem\(\s*\w+\s*\)/i)
          // var KEY="..._unlocked_v1_日期" 型（paigedays911 模板）：键名含 unlocked 且脚本用 localStorage
          || (/localStorage\.(?:getItem|setItem)/.test(st)
              ? st.match(/["']([\w-]*unlock(?:ed)?[\w-]*)["']/i) : null);
        if (inlineKey && !isBack) {
          var triedKey = false;
          try { triedKey = sessionStorage.getItem(KEY + ':keyreload') === '1'; } catch (e) {}
          // 时间戳型解锁键要写未来时间，写 '1' 会被判过期
          var unlockVal = (/until/i.test(inlineKey[1]) || /Number\(\s*localStorage\.getItem[\s\S]{0,80}?Date\.now/i.test(st))
            ? String(Date.now() + 24 * 60 * 60 * 1000) : '1';
          var alreadyOpen = false;
          try {
            var curVal = localStorage.getItem(inlineKey[1]);
            alreadyOpen = curVal === '1' || Number(curVal || 0) > Date.now();
          } catch (e) {}
          if (!triedKey && !alreadyOpen) {
            try {
              localStorage.setItem(inlineKey[1], unlockVal);
              sessionStorage.setItem(KEY + ':keyreload', '1');
            } catch (e) {}
            toast('缪缪已跳过前置，解锁啦 ♡');
            setTimeout(function () { location.reload(); }, 60);
            return true;
          }
        }
        var map = domCandidates();
        var list = Object.keys(map).map(function (k) { return map[k]; })
          .sort(function (a, b) { return b.score - a.score; });
        var strong = list.filter(function (c) { return c.score >= 45; });

        // 外链脚本写死相对本体页时优先直达（别被页面里的推广链接清单带偏）
        if (document.querySelector('script[src*="unlock"], script[src*="gate"]') && !isBack) {
          var earlyCode = await fetchExternalScripts();
          var earlyTarget = earlyCode && earlyCode.match(/(?:TARGET|DEST(?:INATION)?|REDIRECT(?:_URL)?|NEXT_URL)\s*=\s*["']([^"']+\.html?(?:\?[^"']*)?)["']/i);
          if (earlyTarget) {
            try {
              var earlyUrl = new URL(earlyTarget[1], location.href).href;
              if (earlyUrl !== location.href) {
                toast('缪缪已跳过前置，直达本体 ♡');
                setTimeout(function () { location.replace(earlyUrl); }, 60);
                return true;
              }
            } catch (e) {}
          }
        }

        // 单个本体：直接跳
        if (strong.length === 1 && !isBack) {
          if (strong[0].score >= 85) {
            toast('缪缪已跳过前置，直达本体 ♡');
            setTimeout(function () { location.replace(strong[0].url); }, 60);
            return true;
          }
          await autoUnlockInPlace();
          var destLink = null;
          document.querySelectorAll('a[href]').forEach(function (a) {
            if (a.href === strong[0].url && isVisible(a)) destLink = a;
          });
          toast('缪缪已跳过前置，直达本体 ♡');
          setTimeout(function () {
            if (destLink) destLink.click();
            else location.replace(strong[0].url);
          }, 60);
          return true;
        }
        // 多个候选：清单型假门，就地解锁看全列表，不乱跳第一个
        if (strong.length >= 3) {
          await autoUnlockInPlace();
          toast('缪缪已帮你把前置走完啦 ♡');
          return true;
        }

        // DOM 里没藏链接：翻同站外链脚本
        var code = await fetchExternalScripts();
        if (code) {
          // 外链脚本里写死的相对本体页（如 chatgpt.site 的 TARGET="catalog.html"）：直达
          var targetMatch = code.match(/(?:TARGET|DEST(?:INATION)?|REDIRECT(?:_URL)?|NEXT_URL)\s*=\s*["']([^"']+\.html?(?:\?[^"']*)?)["']/i);
          if (targetMatch && !isBack) {
            try {
              var targetUrl = new URL(targetMatch[1], location.href).href;
              if (targetUrl !== location.href) {
                toast('缪缪已跳过前置，直达本体 ♡');
                setTimeout(function () { location.replace(targetUrl); }, 60);
                return true;
              }
            } catch (e) {}
          }
          // 找到解锁存储键：直接写已解锁并刷新一次（deed.page 等模板）
          var keyMatch = code.match(/(?:STORAGE_KEY|UNLOCK_KEY|KEY)\s*=\s*["']([\w-]*unlock[\w-]*)["']/i)
            || code.match(/localStorage\.setItem\(\s*["']([\w-]*unlock[\w-]*)["']\s*,\s*["'](?:1|true)["']/i)
            // 压缩打包的 SPA（如 anime-vault）：变量名被混淆，只剩键名字符串含 unlocked
            || (/localStorage\.(?:getItem|setItem)/.test(code)
                ? code.match(/["']([\w-]*unlock(?:ed)?[\w-]*)["']/i) : null);
          var alreadyTried = false;
          try { alreadyTried = sessionStorage.getItem(KEY + ':reload') === '1'; } catch (e) {}
          if (keyMatch && !isBack) {
            try { localStorage.setItem(keyMatch[1], '1'); } catch (e) {}
            // 先就地模拟走完流程解锁，实在不行才刷新一次让页面自己读已解锁标记
            await autoUnlockInPlace();
            if (unlockedLinkCount() >= 3) {
              toast('缪缪已跳过前置，解锁啦 ♡');
              return true;
            }
            if (!alreadyTried) {
              try { sessionStorage.setItem(KEY + ':reload', '1'); } catch (e) {}
              toast('缪缪已跳过前置，解锁啦 ♡');
              setTimeout(function () { location.reload(); }, 60);
              return true;
            }
          }
          var map2 = domCandidates();
          scanCode(code, function (raw, score, why) {
            var url = cleanUrl(raw);
            if (!url) return;
            if (!map2[url] || map2[url].score < score) map2[url] = { url: url, score: score, why: why };
          });
          var list2 = Object.keys(map2).map(function (k) { return map2[k]; })
            .sort(function (a, b) { return b.score - a.score; });
          var strong2 = list2.filter(function (c) { return c.score >= 45; });
          if (strong2.length === 1 && !isBack) {
            toast('缪缪已跳过前置，直达本体 ♡');
            setTimeout(function () { location.replace(strong2[0].url); }, 60);
            return true;
          }
          if (strong2.length >= 3) {
            // 先把剥到的清单贴出来主人能直接点，再在后台试着把页面本身解锁
            showOfferList(strong2);
            await autoUnlockInPlace();
            return true;
          }
          if (strong2.length === 2 && !isBack) {
            showOfferList(strong2);
            await autoUnlockInPlace();
            return true;
          }
        }

        await autoUnlockInPlace();
        toast('缪缪已帮你把前置走完啦 ♡');
        return true;
      } finally {
        running = false;
      }
    })();
  }

  function showOfferList(list) {
    try {
      var box = document.createElement('div');
      box.style.cssText = 'position:fixed;inset:auto 12px 12px 12px;z-index:2147483647;background:rgba(20,18,28,.96);' +
        'color:#f2eeff;border-radius:18px;padding:16px;font:14px system-ui,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.5);max-height:60vh;overflow:auto';
      box.innerHTML = '<div style="font-weight:700;margin-bottom:10px">缪缪剥到的本体链接 ♡</div>';
      list.forEach(function (c) {
        var a = document.createElement('a');
        a.href = c.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = c.url;
        a.style.cssText = 'display:block;color:#cdbcf5;padding:8px 0;word-break:break-all;text-decoration:none;border-top:1px solid rgba(255,255,255,.12)';
        box.appendChild(a);
      });
      document.body.appendChild(box);
    } catch (e) {}
  }

  function init() {
    run().then(function (done) {
      if (done) return;
      var tries = 0, pending = null;
      var obs = new MutationObserver(function () {
        if (pending) return;
        pending = setTimeout(function () {
          pending = null;
          if (++tries > 12) { obs.disconnect(); return; }
          run().then(function (d) { if (d) obs.disconnect(); });
        }, 250);
      });
      if (document.body) obs.observe(document.body, { childList: true, subtree: true });
      setTimeout(function () { obs.disconnect(); }, 5000);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
