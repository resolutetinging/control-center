/**
 * cc_tour_clock.js — 「2026 回顧導覽」用的假時鐘（只在網址帶 ?tour=1 時啟動；平常開頁整支檔案什麼都不做）
 *
 * 用途：導覽頁（review2026.html）把房間／小島載進隱藏 iframe（?tour=1），由導覽頁逐格推進時間、抓畫面、編碼成影片。
 *       要讓每次匯出的畫面一樣（可重現），頁面裡所有會影響畫面的計時都改跟這個假時鐘走：
 *       performance.now、Date（無參數建構與 Date.now）、setTimeout／setInterval、requestAnimationFrame；Math.random 固定種子。
 *       導覽模式下同時擋掉 localStorage／sessionStorage 寫入與 fetch／XHR 外連（導覽不得改到使用者資料、不連外）。
 *
 * 使用方式：在頁面 <head> 最前面（比 three.js 與頁面程式早）載入：<script src="cc_tour_clock.js"></script>
 * 推進：window.__tourClock.advanceTo(毫秒)（從啟動起算的虛擬經過時間；只能往前）
 * 網址參數：tour=1（啟動）、tourDate=YYYY-MM-DD（假日期，預設今天；時間固定 10:00）、tourSeed=整數（亂數種子，預設 2026）
 */
(function () {
  'use strict';
  var qs = location.search;
  if (!/[?&]tour=1(&|$)/.test(qs)) return;

  var RD = Date, RP = window.performance, realNow = RP.now.bind(RP);
  // ── 假日期：tourDate 指定日期（格式不對就用今天）、時間固定 10:00 ──
  var md = /[?&]tourDate=(\d{4})-(\d{2})-(\d{2})(&|$)/.exec(qs), d0 = new RD();
  var Y = md ? +md[1] : d0.getFullYear(), M = md ? +md[2] - 1 : d0.getMonth(), Dd = md ? +md[3] : d0.getDate();
  var EPOCH = new RD(Y, M, Dd, 10, 0, 0, 0).getTime();
  if (!isFinite(EPOCH)) EPOCH = new RD(d0.getFullYear(), d0.getMonth(), d0.getDate(), 10, 0, 0, 0).getTime();
  var PERF0 = 1000; // 假的 performance.now 起點
  var now = 0;      // 虛擬經過毫秒

  // ── 亂數：固定種子（mulberry32） ──
  var ms = /[?&]tourSeed=(\d{1,9})(&|$)/.exec(qs), seed = (ms ? +ms[1] : 2026) >>> 0;
  Math.random = function () {
    seed = (seed + 0x6D2B79F5) >>> 0; var t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // ── performance.now／Date ──
  try { RP.now = function () { return PERF0 + now; }; } catch (e) {}
  if (RP.now() !== PERF0 + now) { try { Object.defineProperty(RP, 'now', { value: function () { return PERF0 + now; }, configurable: true }); } catch (e) {} }
  function FD() {
    var a = arguments;
    if (!(this instanceof FD)) return new RD(EPOCH + now).toString();
    var r = a.length === 0 ? new RD(EPOCH + now) : a.length === 1 ? new RD(a[0]) : new RD(a[0], a[1], a.length > 2 ? a[2] : 1, a[3] || 0, a[4] || 0, a[5] || 0, a[6] || 0);
    Object.setPrototypeOf(r, FD.prototype); return r;
  }
  FD.prototype = RD.prototype;
  FD.now = function () { return EPOCH + now; }; FD.UTC = RD.UTC; FD.parse = RD.parse;
  window.Date = FD;

  // ── 計時器：全部排進佇列，由 advanceTo 依時間順序觸發 ──
  var Q = [], RAF = [], nextId = 1;
  function addT(fn, ms, args, rep) {
    var id = nextId++; ms = +ms || 0; if (ms < 0) ms = 0;
    Q.push({ id: id, at: now + ms, fn: fn, args: args, rep: rep ? Math.max(1, ms) : 0 });
    return id;
  }
  function clr(id) { for (var i = 0; i < Q.length; i++) if (Q[i].id === id) { Q.splice(i, 1); return; } }
  window.setTimeout = function (fn, ms) { return addT(fn, ms, Array.prototype.slice.call(arguments, 2), false); };
  window.setInterval = function (fn, ms) { return addT(fn, ms, Array.prototype.slice.call(arguments, 2), true); };
  window.clearTimeout = clr; window.clearInterval = clr;
  window.requestAnimationFrame = function (fn) { var id = nextId++; RAF.push({ id: id, fn: fn }); return id; };
  window.cancelAnimationFrame = function (id) { for (var i = 0; i < RAF.length; i++) if (RAF[i].id === id) { RAF.splice(i, 1); return; } };
  if (window.requestIdleCallback) { window.requestIdleCallback = function (fn) { return addT(function () { fn({ didTimeout: false, timeRemaining: function () { return 10; } }); }, 1, [], false); }; window.cancelIdleCallback = clr; }

  function run(fn, args) {
    try { if (typeof fn === 'function') fn.apply(window, args || []); }
    catch (e) { if (window.console) console.error(e); }
  }
  // 推進到虛擬時間 t（毫秒）：依序觸發到期的計時器（同時到期依建立順序），最後跑一輪 requestAnimationFrame
  function advanceTo(t) {
    t = +t; if (!(t >= now)) t = now;
    var guard = 0;
    while (guard++ < 20000) {
      var bi = -1;
      for (var i = 0; i < Q.length; i++) if (Q[i].at <= t && (bi < 0 || Q[i].at < Q[bi].at || (Q[i].at === Q[bi].at && Q[i].id < Q[bi].id))) bi = i;
      if (bi < 0) break;
      var e = Q[bi];
      if (e.at > now) now = e.at;
      if (e.rep) e.at += e.rep; else Q.splice(bi, 1);
      run(e.fn, e.args);
    }
    now = t;
    var list = RAF; RAF = [];
    for (var j = 0; j < list.length; j++) run(list[j].fn, [PERF0 + now]);
    return now;
  }

  // ── 導覽模式不寫入任何 storage、不連外 ──
  try {
    var SP = window.Storage && window.Storage.prototype;
    if (SP) { SP.setItem = function () {}; SP.removeItem = function () {}; SP.clear = function () {}; }
  } catch (e) {}
  if (window.fetch) window.fetch = function () { return Promise.reject(new TypeError('tour: offline')); };
  if (window.XMLHttpRequest) window.XMLHttpRequest.prototype.send = function () { throw new Error('tour: offline'); };
  if (navigator.sendBeacon) { try { navigator.sendBeacon = function () { return false; }; } catch (e) {} }

  // ── 小島導覽共用：第一人稱鏡頭腳本＋逐格出圖（各小島頁 ?tour=1 掛勾呼叫 __tourClock.rig；平常不會執行到） ──
  // o：T、renderer、scene、canvas；keys＝[[秒, 位置欄…, 朝向（度；0＝面向 -z、90＝面向 +x）, 俯仰（度）]]；posCols＝位置欄數（預設 2：x、z）
  //    toPose(v)＝欄位值 → {x,z,yaw,pitch}（預設 v＝[x,z,yaw,pitch]）；ground(x,z)＝鏡頭腳下地面高；eye＝眼高（預設 1.5）；fov（預設 72）
  //    sky()＝[天頂色, 地平線色]（頁面天空是 CSS 背景時，導覽改畫進 3D 背景）；pre(t)／post(t,pose)＝每格推進時間前／放好鏡頭後；hit(x,z)＝測試用碰撞檢查
  // 網址 tourLen＝這座島的段落秒數（導覽頁依解鎖島數分配）：鏡頭腳本依比例縮放，動畫照真實秒數
  function rig(o) {
    var T = o.T, R = o.renderer, EYE = o.eye || 1.5, TW = 1080, TH = 1920, PC = o.posCols || 2;
    var ml = /[?&]tourLen=(\d{1,2}(?:\.\d{1,3})?)(&|$)/.exec(qs), len = ml ? +ml[1] : 0;
    var K0 = o.keys, base = K0[K0.length - 1][0], sc = (len >= 3 && len <= 30) ? len / base : 1;
    var K = K0.map(function (k) { var r = k.slice(); r[0] = k[0] * sc; return r; }), DUR = K[K.length - 1][0];
    var toPose = o.toPose || function (v) { return { x: v[0], z: v[1], yaw: v[2], pitch: v[3], eye: v[4] }; }; // 第 6 欄（可省略）＝該格眼高（坐下等）
    function same(a, b) { for (var c = 1; c <= PC; c++) if (a[c] !== b[c]) return false; return true; }
    function hermite(i, c, u) { // 時間不等距的 Catmull-Rom（停留點切線為 0），同房間
      function tan(j) { var a = K[j - 1], b = K[j + 1], p = K[j]; if (!a || !b) return 0;
        if (c <= PC && (same(a, p) || same(b, p))) return 0; if (c > PC && (a[c] === p[c] || b[c] === p[c])) return 0; return (b[c] - a[c]) / (b[0] - a[0]); }
      var p0 = K[i][c], p1 = K[i + 1][c], h = K[i + 1][0] - K[i][0], m0 = tan(i) * h, m1 = tan(i + 1) * h, u2 = u * u, u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1;
    }
    function pose(t) { t = Math.max(0, Math.min(DUR, t)); var i = 0; while (i < K.length - 2 && K[i + 1][0] <= t) i++;
      var u = (t - K[i][0]) / (K[i + 1][0] - K[i][0]), v = []; for (var c = 1; c < K[i].length; c++) v.push(hermite(i, c, u)); return toPose(v); }
    var STEP = [], acc = 0, pv = pose(0); // 走路上下晃動：依走過距離，每步 0.7 m、幅度 0.8 cm（同房間）
    for (var n = 0; n <= DUR * 60; n++) { var pp = pose(n / 60); acc += Math.hypot(pp.x - pv.x, pp.z - pv.z); STEP.push(acc); pv = pp; }
    function walked(t) { var f = Math.max(0, Math.min(STEP.length - 1, t * 60)), a = Math.floor(f), b = Math.min(STEP.length - 1, a + 1); return STEP[a] + (STEP[b] - STEP[a]) * (f - a); }
    function bob(t) { return 0.008 * Math.sin(walked(t) / 0.7 * Math.PI * 2); }
    var cam = new T.PerspectiveCamera(o.fov || 72, TW / TH, o.near || 0.05, o.far || 400);
    function eyeOf(p) { return p.eye != null && isFinite(p.eye) ? p.eye : EYE; }
    function place(t) { var p = pose(t), yw = p.yaw * Math.PI / 180, pt = p.pitch * Math.PI / 180, y = o.ground(p.x, p.z) + eyeOf(p) + bob(t);
      cam.position.set(p.x, y, p.z); cam.lookAt(p.x + Math.sin(yw) * Math.cos(pt), y + Math.sin(pt), p.z - Math.cos(yw) * Math.cos(pt)); cam.updateMatrixWorld(); p.y = y; return p; }
    var realRender = R.render.bind(R); R.render = function () {}; // 頁面自己的重繪全部略過，只畫導覽鏡頭
    var bgSig = '', bgTex = null;
    function sky() { var s = o.sky && o.sky(); if (!s) return; var sig = s.join(','); if (sig === bgSig) return; bgSig = sig;
      var cv = document.createElement('canvas'); cv.width = 4; cv.height = 256; var g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, s[0]); gr.addColorStop(0.5, s[1]); gr.addColorStop(1, s[1]); g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
      if (bgTex) bgTex.dispose(); bgTex = new T.CanvasTexture(cv); bgTex.colorSpace = T.SRGBColorSpace; o.scene.background = bgTex; }
    var started = false, lastT = 0;
    var api = { ok: true, W: TW, H: TH, fps: 30, duration: DUR, marks: {},
      start: function () { if (started) return true; started = true; R.setPixelRatio(1); R.setSize(TW, TH, false); R.shadowMap.needsUpdate = true; if (o.start) o.start(); return true; },
      frame: function (t, dry) { if (!started) api.start(); t = Math.max(lastT, +t || 0); lastT = t; // dry＝只推進時間與狀態、不畫（導覽頁拖進度列時快轉用）
        if (o.pre) o.pre(t, pose(t)); advanceTo(t * 1000); var p = place(t); if (o.post) o.post(t, p); sky();
        if (!dry) realRender(o.scene, cam); return o.canvas; },
      cam: function (t) { var p = pose(t), y = o.ground(p.x, p.z) + eyeOf(p) + bob(t); return { x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch, eye: y - o.ground(p.x, p.z) }; },
      hit: o.hit || function () { return ''; }, camera: cam,
      peek: function (x, z, yaw, pitch, eye) { if (!started) api.start(); var yw = yaw * Math.PI / 180, pt = pitch * Math.PI / 180, y = o.ground(x, z) + (eye || EYE); // 測試用：任意站位看一格（排鏡頭路線用；eye 可省略）
        cam.position.set(x, y, z); cam.lookAt(x + Math.sin(yw) * Math.cos(pt), y + Math.sin(pt), z - Math.cos(yw) * Math.cos(pt)); cam.updateMatrixWorld(); sky(); realRender(o.scene, cam); return o.canvas; } };
    return api;
  }

  window.__tourClock = {
    on: true,
    rig: rig,
    advanceTo: advanceTo,
    now: function () { return now; },
    epoch: EPOCH,
    pending: function () { return { timers: Q.length, raf: RAF.length }; },
    realNow: realNow
  };
})();
