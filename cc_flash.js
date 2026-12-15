// cc_flash.js — 卡片內容變動提示（11-26 新增）
// 每張卡記下上次看到時的文字指紋；這次打開若內容不同（或是新出現的卡），卡片捲進畫面時外框低調閃 2 次，閃過才記為已讀。
// 第一次在這台裝置開該頁只建立紀錄、不閃。紀錄只存本機（localStorage cc_flash_seen_v1），不進 Gist 同步。
// 用法：<script src=".../control-center/cc_flash.js" data-flash-sel=".card" data-flash-page="頁面代號"></script>
//   data-flash-sel：卡片選擇器（巢狀命中時只取最外層）；data-flash-page：省略時用檔名
//   卡內會自己跳動的元素（倒數、時鐘）加 data-flash-ignore；input／textarea／select／canvas 一律不計
//   卡片識別：data-flash-key → id → 卡內第一個標題文字 → 順序
(function(){
  if (window.ccFlash) return;
  var KEY = 'cc_flash_seen_v1', CAP = 1000;   // 12-15：300→1000；淘汰依「最後看到」（scan 見到未變動的卡也會把它移到最新端）
  var me = document.currentScript;
  var SEL = (me && me.getAttribute('data-flash-sel')) || '.card';
  var PAGE = (me && me.getAttribute('data-flash-page')) || (location.pathname.split('/').pop() || 'index');
  var IGN = 'input,textarea,select,script,style,canvas,svg,[data-flash-ignore]';

  function load(){
    try { var o = JSON.parse(localStorage.getItem(KEY) || '{}'); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {}; }
    catch (e) { return {}; }
  }
  function save(){
    try { var all = load(); all[PAGE] = pg; localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) {}
  }
  function hash(s){ var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function textOf(el){
    var c = el.cloneNode(true);
    var ig = c.querySelectorAll(IGN);
    for (var i = 0; i < ig.length; i++) ig[i].parentNode && ig[i].parentNode.removeChild(ig[i]);
    return (c.textContent || '').replace(/\s+/g, ' ').trim();
  }
  // cnt：本輪掃描已用過的標題 key 次數表；同標題的第 2 張起加序號後綴（依 DOM 順序），有 data-flash-key／id 的卡不受影響
  function keyOf(el, i, cnt){
    var k = el.getAttribute('data-flash-key') || el.id;
    if (k) return '#' + k;
    var h = el.querySelector('h1,h2,h3,h4,.card-title');
    var t = h ? textOf(h).slice(0, 60) : '';
    if (!t) return 'i:' + i;
    var base = 't:' + t, n = cnt ? (cnt[base] = (cnt[base] || 0) + 1) : 1;
    return n > 1 ? base + '#' + n : base;
  }
  function setSeen(k, h){
    if (Object.prototype.hasOwnProperty.call(pg, k)) delete pg[k];   // 移到最後＝最新
    pg[k] = h;
    var ks = Object.keys(pg);
    for (var i = 0; i < ks.length - CAP; i++) delete pg[ks[i]];
  }

  var stored = load()[PAGE];
  var first = !(stored && typeof stored === 'object' && !Array.isArray(stored));
  var pg = first ? {} : stored;

  var css = document.createElement('style');
  css.textContent = '@keyframes ccFlashPulse{0%,100%{box-shadow:0 0 0 0 rgba(96,122,160,0)}50%{box-shadow:0 0 0 2px rgba(96,122,160,.55)}}'
    + '.cc-flash{animation:ccFlashPulse 1.2s ease-in-out 2}'
    + '@media (prefers-reduced-motion:reduce){.cc-flash{animation:none;box-shadow:0 0 0 2px rgba(96,122,160,.45)}}';
  (document.head || document.documentElement).appendChild(css);

  var io = ('IntersectionObserver' in window) ? new IntersectionObserver(function(ents){
    ents.forEach(function(en){
      if (!en.isIntersecting) return;
      var el = en.target; io.unobserve(el);
      var p = el._ccfPend; if (!p) return;
      el._ccfPend = null;
      var h2 = hash(textOf(el));          // 閃之前重算：載入中佔位文字已換成正式內容、且與上次相同就不閃
      if (pg[p.k] === h2) return;
      flash(el); setSeen(p.k, h2); save();
    });
  }, {threshold: 0.3}) : null;

  function flash(el){
    el.classList.remove('cc-flash'); void el.offsetWidth; el.classList.add('cc-flash');
    setTimeout(function(){ el.classList.remove('cc-flash'); }, 2600);
  }

  function scan(){
    var els = document.querySelectorAll(SEL), dirty = false, cnt = {};
    for (var i = 0; i < els.length; i++){
      var el = els[i];
      if (el.parentElement && el.parentElement.closest(SEL)) continue;
      var k = keyOf(el, i, cnt), h = hash(textOf(el));
      if (el._ccfH === h && el._ccfK === k) continue;
      el._ccfH = h; el._ccfK = k;
      // 使用者剛操作（切換分頁、範圍鈕）造成的變動：不閃也不記，保留以預設畫面為準的紀錄
      // 例外：操作後才第一次出現的畫面（例如第一次切到某個面向）直接記為基準，下次開頁不閃
      if (Date.now() - lastAct < 2000){
        if (!Object.prototype.hasOwnProperty.call(pg, k)){ setSeen(k, h); dirty = true; }
        continue;
      }
      if (first || pg[k] === h){
        if (pg[k] !== h || !first){ setSeen(k, h); dirty = true; }   // 未變動也重寫一次＝更新「最後看到」順序
        el._ccfPend = null;
        continue;
      }
      el._ccfPend = {k: k, h: h};
      if (io) io.observe(el); else { flash(el); setSeen(k, h); el._ccfPend = null; dirty = true; }
    }
    if (dirty) save();
  }

  var t = null, lastAct = 0;
  ['pointerdown', 'keydown', 'change'].forEach(function(ev){
    document.addEventListener(ev, function(){ lastAct = Date.now(); }, true);
  });
  // first 整個工作階段維持：第一次開這頁時，非同步載入或之後才點開分頁的卡也只建紀錄、不閃
  function later(){ clearTimeout(t); t = setTimeout(scan, 500); }
  function start(){
    setTimeout(later, 1500);   // 等非同步資料先填進卡片
    try { new MutationObserver(later).observe(document.body, {childList: true, subtree: true, characterData: true}); } catch (e) {}
  }
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);

  window.ccFlash = { scan: scan, page: PAGE };
})();
