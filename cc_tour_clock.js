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

  window.__tourClock = {
    on: true,
    advanceTo: advanceTo,
    now: function () { return now; },
    epoch: EPOCH,
    pending: function () { return { timers: Q.length, raf: RAF.length }; },
    realNow: realNow
  };
})();
