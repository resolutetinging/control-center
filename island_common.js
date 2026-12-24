// ════════ island_common.js：小島頁（露營場、之後的沙灘）共用工具 ════════
// 只給小島頁用，不是全家族共用檔。只讀 localStorage，不新增、不寫入任何 key；不連任何外部網址。
// 載入順序：vendor/three-r187-room.min.js 之後、頁面 inline script 之前（載入當下就讀 window.THREE）。
// 全部匯出放在 window.ISL，頁面用 var x=ISL.x 取用。
//
// 介面摘要：
//  工具：_localDateKey、lsGet、lsJSON、isObj、numIn、okDate、utcOf、dayDiff、clamp、lerp、sstep、hash01、hasGL
//  房間設定（只讀）：ROOM_KEY、DEV_KEY、WX_LOCS、BREEDS、THEME_IDS、breedOk、breedName、readPets(q)、wxCode、readDev()、readCombat(today)
//  時段：hourNow(q)（?hour= 測試用）、phaseOf(h)、PHASE_NAME；天色表各島自帶（SKY 物件），共用的是 makeGrade 混色
//  色調：UI、GRADE、makeGrade(themeKey) → gradeHex(hex)、applyUI(themeKey)
//  3D：mat、mesh、box、cyl、canvasTex、disposeTree、attr、softDisc(R,y0,dy,n,op,Ctor,parent,list)
//  地形：heightField({x0,x1,z0,z1,hs,nx,nz,hf}) → {HG,hAt,groundY,slopeAt}
//        hs＝網格間距、nx／nz＝格數、hf(x,z)＝高度函式；groundY 與 PlaneGeometry 三角面一致
//  可站判斷：obstDist(o,x,z)（o.k='c' 圓 {x,z,r}；o.k='b' 矩形 {x0,z0,x1,z1}）
//        makeStandable({x0,x1,z0,z1,edge,slopeMax,obst,groundY,slopeAt}) → {inBlock,standable}
//        沙灘可另寫自己的 standable(x,z,R)（例如再加水線條件），不一定要用這個
//  尋路：createNav({x0,x1,z0,z1,cell,anchor:{x,z},standable:function(x,z,R)})
//        → {navGrid(R),nearestComp(x,z,R,needLine),reachable(x,z,R),findPath(from,to,R),segClear(ax,az,bx,bz,R)}
//        格網依寵物半徑分開快取；只走 anchor 所在的主連通區；找不到路回 null（沒有直線後備）
//        地形或障礙改變（例如潮位換時段）時呼叫 nav.reset() 清快取
//  寵物：createPets({scene,isTouch,groundY,standable,nav,spots,bounds:{x0,x1,z0,z1},edge,obst,face:{名稱:function(x,z)→ry},curlFace})
//        → {pets,active,makePet,buildPet,petApply,petUpdate,petPlaceAt,petStep,settle,spotFor,petGoTo,carryTo,dragStart,dragDrop}
//        位置只經 petPlaceAt／petStep 改變；active＝頁面迴圈設定的「活動中」旗標
(function(){
'use strict';
var T=window.THREE;
var ISL={};

// ── 日期與 localStorage 讀取（只讀） ──
function _localDateKey(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function lsGet(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }
function lsJSON(k){ var r=lsGet(k); if(r==null) return null; try{ return JSON.parse(r); }catch(e){ return null; } }
function isObj(o){ return !!o && typeof o==='object' && !Array.isArray(o); }
function numIn(v,lo,hi){ if(v===null||v===undefined||v===''||typeof v==='boolean'||typeof v==='object') return null; var n=Number(v); return (Number.isFinite(n)&&n>=lo&&n<=hi)?n:null; }
var DATE_RE=/^\d{4}-\d{2}-\d{2}$/;
function okDate(s){ return typeof s==='string' && DATE_RE.test(s); }
function utcOf(s){ return Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10)); }
function dayDiff(a,b){ return Math.round((utcOf(b)-utcOf(a))/86400000); }
function clamp(v,a,b){ return v<a?a:v>b?b:v; }
function lerp(a,b,k){ return a+(b-a)*k; }
function sstep(a,b,v){ var t=clamp((v-a)/(b-a),0,1); return t*t*(3-2*t); }
function hash01(s){ var h=2166136261; for(var i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,16777619); } h^=h>>>13; h=Math.imul(h,0x5bd1e995); h^=h>>>15; return (h>>>0)/4294967296; }
function hasGL(){ try{ var c=document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2')||c.getContext('webgl'))); }catch(e){ return false; } }

// ── 讀房間的 key（只讀）：cc_room_v1.pet（同 room.html cleanRoom 的寵物部分）、cc_room_device_v1.theme／wxLoc／wx ──
var ROOM_KEY='cc_room_v1', DEV_KEY='cc_room_device_v1';
var WX_LOCS=[{id:'taipei',name:'台北'},{id:'taoyuan',name:'桃園'}]; // 與 room.html WX_LOCS 的 id 一致（小島頁不抓天氣，只讀快取）
var BREEDS={cat:[{id:'black',name:'黑貓'},{id:'calico',name:'三花'},{id:'tortie',name:'玳瑁'}], dog:[{id:'shiba',name:'柴犬'},{id:'golden',name:'黃金獵犬'},{id:'samoyed',name:'薩摩耶'}]};
var THEME_IDS=['linen','cream','cool','graphite'];
function breedOk(type,b){ return (BREEDS[type]||[]).some(function(x){ return x.id===b; }); }
function breedName(b){ var n=''; ['cat','dog'].forEach(function(t){ BREEDS[t].forEach(function(x){ if(x.id===b) n=x.name; }); }); return n; }
function readPets(q){ // 規則同 room.html cleanRoom：type／breed＝第一隻；multi===true 且 list 全部合法（≤3、品種不重複）才多隻；q＝網址參數（?pet=／?breed= 測試用）
  var o=lsJSON(ROOM_KEY), first={type:'cat',breed:'black'}, list;
  if(isObj(o) && isObj(o.pet) && (o.pet.type==='cat'||o.pet.type==='dog')) first={type:o.pet.type, breed:breedOk(o.pet.type,o.pet.breed)?o.pet.breed:BREEDS[o.pet.type][0].id};
  var qp=q.get('pet'); if(qp==='cat'||qp==='dog'){ first={type:qp, breed:breedOk(qp,q.get('breed'))?q.get('breed'):BREEDS[qp][0].id}; } // 測試參數只覆蓋第一隻
  list=[first];
  if(isObj(o) && isObj(o.pet) && o.pet.multi===true && Array.isArray(o.pet.list) && o.pet.list.length && o.pet.list.length<=3){
    var L=[first], bad=false;
    o.pet.list.forEach(function(e){ if(!isObj(e) || (e.type!=='cat'&&e.type!=='dog') || !breedOk(e.type,e.breed)){ bad=true; return; } if(!L.some(function(x){ return x.breed===e.breed; })) L.push({type:e.type, breed:e.breed}); });
    if(!bad && L.length<=3) list=L; }
  return list;
}
function wxCode(v){ return (typeof v==='number' && isFinite(v) && Math.floor(v)===v && v>=0 && v<=99) ? v : null; }
function readDev(){
  var o=lsJSON(DEV_KEY), r={theme:'linen', loc:WX_LOCS[0].id, wx:null};
  if(!isObj(o)) return r;
  if(THEME_IDS.indexOf(o.theme)>=0) r.theme=o.theme;
  if(WX_LOCS.some(function(l){ return l.id===o.wxLoc; })) r.loc=o.wxLoc;
  if(isObj(o.wx) && isObj(o.wx[r.loc])){ var e=o.wx[r.loc], t=numIn(e.t,0,Date.now()+6e4), x={t:t, code:null, fc:null};
    if(t!==null && wxCode(e.code)!==null) x.code=e.code;
    if(isObj(e.fc) && okDate(e.fc.d) && wxCode(e.fc.c)!==null) x.fc={d:e.fc.d, c:e.fc.c};
    r.wx=x; }
  return r;
}
var SLEEP_STALE_DAYS=2;
function readCombat(today){ // 照抄 room.html readCombat：parseInt(sas_combat_weighted)（近 3 晚加權戰力），超過 2 天沒更新當沒資料
  var d=lsGet('sas_combat_date'); if(okDate(d)){ var dd=dayDiff(d,today); if(dd<-1||dd>SLEEP_STALE_DAYS) return null; }
  var v=parseInt(lsGet('sas_combat_weighted')||'0',10); return (v>=1&&v<=100)?v:null;
}

// ── 晝夜：本機時間（?hour= 測試用） ──
function hourNow(q){ var hq=numIn(q.get('hour'),0,23.99); if(hq!==null) return hq; var d=new Date(); return d.getHours()+d.getMinutes()/60; }
function phaseOf(h){ return (h>=5&&h<7)?'dawn':(h>=7&&h<16.5)?'day':(h>=16.5&&h<19)?'dusk':'night'; }
var PHASE_NAME={dawn:'日出',day:'白天',dusk:'黃昏',night:'夜晚'};

// ── 色調（讀房間的設定，只讀）：UI 色同 room.html THEMES[].ui；場景顏色依色調混色 ──
var UI={
  linen:{ bg:'#e5e3e0', bg2:'#eae8e6', card:'#f2f0ee', ink:'#262521', sub:'#52504d', faint:'#787573', deep:'#6a7a88', panel:'rgba(244,241,236,.9)' },
  cream:{ bg:'#ebe7e0', bg2:'#efebe5', card:'#f5f2ed', ink:'#3a3732', sub:'#5f5a53', faint:'#7d7871', deep:'#74828e', panel:'rgba(246,243,238,.9)' },
  cool:{ bg:'#e3e6e8', bg2:'#e9ebed', card:'#f3f4f5', ink:'#22262a', sub:'#4c5257', faint:'#737a80', deep:'#5a7186', panel:'rgba(243,244,245,.9)' },
  graphite:{ bg:'#4b4f54', bg2:'#41454a', card:'#33363a', ink:'#f1f0ed', sub:'#d3d1cc', faint:'#b3b1ac', deep:'#8fb0c8', panel:'rgba(51,54,58,.94)', dark:true }
};
var GRADE={ linen:{to:'#b3aca2',k:0.16,dk:1}, cream:{to:'#d6cfc3',k:0.38,dk:1.04}, cool:{to:'#93a1ad',k:0.22,dk:0.98}, graphite:{to:'#50555c',k:0.34,dk:0.8} };
function makeGrade(themeKey){ return function gradeHex(h){ var g=GRADE[themeKey], c=new T.Color(h); c.lerp(new T.Color(g.to), g.k); c.multiplyScalar(g.dk); return '#'+c.getHexString(); }; }
function applyUI(themeKey){ var u=UI[themeKey], st=document.documentElement.style; for(var k in u) if(k!=='dark') st.setProperty('--'+k,u[k]); document.body.classList.toggle('dark',!!u.dark); }

// ── 3D 小工具 ──
function mat(c,o){ var m=new T.MeshLambertMaterial({color:c}); if(o){ for(var k in o) m[k]=o[k]; } return m; }
function mesh(geo,c,x,y,z,parent,opt){ var m=new T.Mesh(geo,(c&&c.isMaterial)?c:mat(c)); m.position.set(x||0,y||0,z||0); opt=opt||{};
  m.castShadow=opt.cast!==false; m.receiveShadow=opt.recv!==false; if(opt.rx) m.rotation.x=opt.rx; if(opt.ry) m.rotation.y=opt.ry; if(opt.rz) m.rotation.z=opt.rz; if(parent) parent.add(m); return m; }
function box(w,h,d,c,x,y,z,p,o){ return mesh(new T.BoxGeometry(w,h,d),c,x,y,z,p,o); }
function cyl(rt,rb,h,seg,c,x,y,z,p,o){ return mesh(new T.CylinderGeometry(rt,rb,h,seg),c,x,y,z,p,o); }
function canvasTex(w,h,draw){ var cv=document.createElement('canvas'); cv.width=w; cv.height=h; draw(cv.getContext('2d'),w,h); var t=new T.CanvasTexture(cv); t.colorSpace=T.SRGBColorSpace; return t; }
function disposeTree(o){ o.traverse(function(n){ if(n.geometry) n.geometry.dispose(); if(n.material){ var ms=Array.isArray(n.material)?n.material:[n.material]; ms.forEach(function(m){ if(m.map) m.map.dispose(); m.dispose(); }); } }); }
function attr(arr,n){ var P=new T.PlaneGeometry(1,1,1,1), A=P.attributes.position.constructor; P.dispose(); return new A(arr,n); } // 打包檔沒匯出 BufferAttribute：借 PlaneGeometry 的建構子
// 柔邊圓盤：多層同心圓疊加（不用貼圖），中心較實、往外漸淡；list 收集材質供改色
// 12-18：原本用放射漸層貼圖做邊緣淡出，iPhone WebKit 在大面積半透明貼圖上出現彩色雜訊，所以改成這個做法
function softDisc(R,y0,dy,n,op,Ctor,parent,list){ var g=new T.Group(); g.position.y=y0; parent.add(g);
  for(var i=0;i<n;i++){ var r=R*(0.55+0.45*(n-i)/n), m=new Ctor({color:'#ffffff', transparent:true, opacity:op, depthWrite:false}); list.push(m);
    mesh(new T.CircleGeometry(r,48),m,0,i*dy,0,g,{cast:false,recv:false,rx:-Math.PI/2}); }
  return g; }

// ── 地形高度場：高度＝網格三角面，寵物 y 用同一套三角內插，腳一定貼地 ──
function heightField(o){
  var BX0=o.x0, BX1=o.x1, BZ0=o.z0, BZ1=o.z1, HS=o.hs, HNX=o.nx, HNZ=o.nz, hf=o.hf;
  var HG=new Float32Array((HNX+1)*(HNZ+1));
  for(var iz=0;iz<=HNZ;iz++) for(var ix=0;ix<=HNX;ix++) HG[ix+iz*(HNX+1)]=hf(BX0+ix*HS,BZ0+iz*HS);
  function hAt(ix,iz){ return HG[ix+iz*(HNX+1)]; }
  function groundY(x,z){ // 與地形網格的兩個三角面完全一致（PlaneGeometry 分割：a-b-d／b-c-d）
    var fx=(clamp(x,BX0,BX1)-BX0)/HS, fz=(clamp(z,BZ0,BZ1)-BZ0)/HS, ix=Math.min(HNX-1,Math.floor(fx)), iz=Math.min(HNZ-1,Math.floor(fz)); fx-=ix; fz-=iz;
    var ha=hAt(ix,iz), hb=hAt(ix,iz+1), hc=hAt(ix+1,iz+1), hd=hAt(ix+1,iz);
    return (fx+fz<=1) ? ha+(hd-ha)*fx+(hb-ha)*fz : hc+(hb-hc)*(1-fx)+(hd-hc)*(1-fz);
  }
  function slopeAt(x,z){ var e=0.1; return Math.max(Math.abs(groundY(x+e,z)-groundY(x-e,z)), Math.abs(groundY(x,z+e)-groundY(x,z-e)))/(2*e); }
  return {HG:HG, hAt:hAt, groundY:groundY, slopeAt:slopeAt};
}

// ── 障礙（寵物中心到外框距離須 ≥ 寵物半徑）：c＝圓 {x,z,r}、b＝矩形 {x0,z0,x1,z1}；h＝高度（抱著經過時抬高用） ──
function obstDist(o,x,z){ if(o.k==='c'){ var dx=x-o.x, dz=z-o.z; return Math.sqrt(dx*dx+dz*dz)-o.r; }
  var ddx=Math.max(o.x0-x,0,x-o.x1), ddz=Math.max(o.z0-z,0,z-o.z1); if(ddx===0&&ddz===0) return -Math.min(x-o.x0,o.x1-x,z-o.z0,o.z1-z); return Math.sqrt(ddx*ddx+ddz*ddz); }
function makeStandable(o){ // edge＝寵物身體離平台邊緣的距離；slopeMax＝坡度（高度差／水平距離）上限；obst＝障礙陣列（之後 push 進去的也算）
  var BX0=o.x0, BX1=o.x1, BZ0=o.z0, BZ1=o.z1, EDGE_M=o.edge, SLOPE_MAX=o.slopeMax, OBST=o.obst, groundY=o.groundY, slopeAt=o.slopeAt;
  function inBlock(x,z,R){ var m=EDGE_M+R; return x>=BX0+m && x<=BX1-m && z>=BZ0+m && z<=BZ1-m; }
  function standable(x,z,R){ // 可站立：在平台內、不碰任何物體、身體下方地面夠平（中心與四周 0.7R 的高度差）
    if(!inBlock(x,z,R)) return false;
    for(var i=0;i<OBST.length;i++) if(obstDist(OBST[i],x,z)<R) return false;
    if(slopeAt(x,z)>SLOPE_MAX) return false;
    var h0=groundY(x,z), r=R*0.7, lim=SLOPE_MAX*r+0.04;
    return Math.abs(groundY(x+r,z)-h0)<=lim && Math.abs(groundY(x-r,z)-h0)<=lim && Math.abs(groundY(x,z+r)-h0)<=lim && Math.abs(groundY(x,z-r)-h0)<=lim;
  }
  return {inBlock:inBlock, standable:standable};
}

// ── 尋路格網（cell，露營場 0.2），依寵物半徑分開快取；只走主連通區，BFS 不切角；找不到路就不動（沒有直線後備） ──
function createNav(o){
  var BX0=o.x0, BX1=o.x1, BZ0=o.z0, BZ1=o.z1, NG=o.cell, standable=o.standable, NAV_ANCHOR=o.anchor;
  var GNX=Math.round((BX1-BX0)/NG)+1, GNZ=Math.round((BZ1-BZ0)/NG)+1, NAVC={};
  function cx(i){ return BX0+i*NG; } function cz(j){ return BZ0+j*NG; }
  function segClear(ax,az,bx,bz,R){ var dx=bx-ax, dz=bz-az, n=Math.max(1,Math.ceil(Math.sqrt(dx*dx+dz*dz)/0.05)); for(var k=1;k<=n;k++){ if(!standable(ax+dx*k/n, az+dz*k/n, R)) return false; } return true; }
  function navGrid(R){
    var key=R.toFixed(3); if(NAVC[key]) return NAVC[key];
    var free=new Uint8Array(GNX*GNZ), comp=new Uint8Array(GNX*GNZ), i, j;
    for(j=0;j<GNZ;j++) for(i=0;i<GNX;i++) free[i+j*GNX]=standable(cx(i),cz(j),R)?1:0;
    var best=-1, bd=1e9; for(j=0;j<GNZ;j++) for(i=0;i<GNX;i++){ if(!free[i+j*GNX]) continue; var d=Math.pow(cx(i)-NAV_ANCHOR.x,2)+Math.pow(cz(j)-NAV_ANCHOR.z,2); if(d<bd){ bd=d; best=i+j*GNX; } }
    var qu=[best]; if(best>=0) comp[best]=1;
    while(qu.length){ var c=qu.shift(), ci=c%GNX, cj=(c-ci)/GNX;
      [[1,0],[-1,0],[0,1],[0,-1]].forEach(function(dd){ var ni=ci+dd[0], nj=cj+dd[1]; if(ni<0||nj<0||ni>=GNX||nj>=GNZ) return; var n=ni+nj*GNX; if(!free[n]||comp[n]) return;
        if(!segClear(cx(ci),cz(cj),cx(ni),cz(nj),R)) return; comp[n]=1; qu.push(n); }); }
    NAVC[key]={free:free, comp:comp}; return NAVC[key];
  }
  function nearestComp(x,z,R,needLine){ // 主連通區內離 (x,z) 最近的格子；needLine＝從 (x,z) 直線過去不能碰任何東西
    var nv=navGrid(R), ci=Math.round((x-BX0)/NG), cj=Math.round((z-BZ0)/NG), best=null, bd=1e9;
    for(var rad=0;rad<Math.max(GNX,GNZ);rad++){
      for(var j=cj-rad;j<=cj+rad;j++) for(var i=ci-rad;i<=ci+rad;i++){ if(Math.max(Math.abs(i-ci),Math.abs(j-cj))!==rad) continue; if(i<0||j<0||i>=GNX||j>=GNZ) continue; var n=i+j*GNX; if(!nv.comp[n]) continue;
        var d=Math.pow(cx(i)-x,2)+Math.pow(cz(j)-z,2); if(d>=bd) continue; if(needLine && !segClear(x,z,cx(i),cz(j),R)) continue; bd=d; best={i:i,j:j,x:cx(i),z:cz(j)}; }
      if(best && (rad*NG)*(rad*NG)>bd+1e-9) break; if(needLine && rad>12 && !best) break; }
    return best;
  }
  function reachable(x,z,R){ if(!standable(x,z,R)) return false; var c=nearestComp(x,z,R,true); return !!c && Math.hypot(c.x-x,c.z-z)<=NG*1.5; }
  function findPath(from,to,R){ // from＝目前位置；to＝目標（不可站或不可達時改到最近可達格）
    var nv=navGrid(R), s=nearestComp(from.x,from.z,R,true); if(!s) return null;
    var tgt=reachable(to.x,to.z,R) ? {x:to.x,z:to.z} : null, g=nearestComp(to.x,to.z,R,!!tgt); if(!g) return null;
    var S=s.i+s.j*GNX, G=g.i+g.j*GNX, prev=new Int32Array(GNX*GNZ).fill(-1), qu=[S]; prev[S]=S;
    while(qu.length){ var c=qu.shift(); if(c===G) break; var ci=c%GNX, cj=(c-ci)/GNX;
      [[1,0],[-1,0],[0,1],[0,-1]].forEach(function(dd){ var ni=ci+dd[0], nj=cj+dd[1]; if(ni<0||nj<0||ni>=GNX||nj>=GNZ) return; var n=ni+nj*GNX; if(!nv.comp[n]||prev[n]>=0) return;
        if(!segClear(cx(ci),cz(cj),cx(ni),cz(nj),R)) return; prev[n]=c; qu.push(n); }); }
    if(prev[G]<0) return null;
    var cells=[], c2=G; while(c2!==S){ cells.push(c2); c2=prev[c2]; } cells.push(S); cells.reverse();
    var pts=[{x:from.x,z:from.z}]; cells.forEach(function(c){ var ci=c%GNX; pts.push({x:cx(ci), z:cz((c-ci)/GNX)}); });
    if(tgt) pts.push(tgt);
    var out=[pts[0]], k=0; // 拉直：從目前點往後找最遠、直線不碰東西的點
    while(k<pts.length-1){ var far=k+1; for(var m=pts.length-1;m>k+1;m--){ if(segClear(pts[k].x,pts[k].z,pts[m].x,pts[m].z,R)){ far=m; break; } } out.push(pts[far]); k=far; }
    if(out.length>=2 && Math.hypot(out[1].x-out[0].x,out[1].z-out[0].z)<1e-6) out.splice(1,1);
    return out;
  }
  function reset(){ NAVC={}; } // 地形或障礙改變後清快取
  return {navGrid:navGrid, nearestComp:nearestComp, reachable:reachable, findPath:findPath, segClear:segClear, reset:reset, cell:NG, nx:GNX, nz:GNZ};
}


// ════════ 寵物（造型與姿勢照抄 room.html buildPet／petApply；移動規則只走地面） ════════
var PET_SCALE=1.225, PET_SPEED=0.77, PET_TURN=6; // 12-24 寵物縮成 0.7 倍（原 1.75／0.92）；速度取 √0.7 倍，縮小後不顯得太快
var BREED_DEF={
  black: {kind:'cat', tl:0.42,ry:0.095,rz:0.09, leg:0.17,legR:0.024, neck:0.06, hr:0.092, mz:0.035, ear:'cat',  tail:'cat',    tailN:6, tailL:0.058,
          pal:{A:'#262321',B:'#1c1a19',C:'#2e2a28',eye:'#b8d23a',pupil:'#0e0d0c',nose:'#3a302d',inner:'#4c403b'}},
  calico:{kind:'cat', tl:0.42,ry:0.095,rz:0.09, leg:0.17,legR:0.024, neck:0.06, hr:0.092, mz:0.035, ear:'cat',  tail:'cat',    tailN:6, tailL:0.058,
          pal:{A:'#f5f0e7',B:'#d8873b',C:'#f8f4ec',P:'#2b2725',eye:'#9fb54a',pupil:'#141210',nose:'#d29a88',inner:'#e9bba7'}},
  shiba: {kind:'dog', tl:0.44,ry:0.1,  rz:0.095,leg:0.23,legR:0.03, neck:0.07, hr:0.1,  mz:0.065,ear:'erect',tail:'curl',   tailN:0, tailL:0,
          pal:{A:'#c46f35',B:'#a95c29',C:'#f4e7d0',eye:'#2a211c',pupil:'#2a211c',nose:'#1f1a17',inner:'#f4e7d0'}},
  golden:{kind:'dog', tl:0.64,ry:0.145,rz:0.135,leg:0.27,legR:0.047, neck:0.1,  hr:0.118,mz:0.11, ear:'flop', tail:'plume',  tailN:4, tailL:0.082,
          pal:{A:'#d6a243',B:'#c48f35',C:'#e6b95e',eye:'#3a2417',pupil:'#3a2417',nose:'#161311',inner:'#c48f35'}},
  tortie:{kind:'cat', tl:0.42,ry:0.095,rz:0.09, leg:0.17,legR:0.024, neck:0.06, hr:0.092, mz:0.035, ear:'cat',  tail:'cat',    tailN:6, tailL:0.058,
          pal:{A:'#26201d',B:'#8e4826',C:'#2e2622',P:'#cf7d36',eye:'#d0a238',pupil:'#120f0d',nose:'#3d2b25',inner:'#5c3b30'}},
  samoyed:{kind:'dog', tl:0.56,ry:0.135,rz:0.13, leg:0.25,legR:0.042, neck:0.1,  hr:0.11, mz:0.075,ear:'erect',tail:'curl',   tailN:0, tailL:0, curlR:0.085, curlT:0.055,
          pal:{A:'#f2f0ea',B:'#e4e0d6',C:'#faf9f5',eye:'#1d1714',pupil:'#1d1714',nose:'#161311',inner:'#e8d6cc'}}
};
function petRof(b){ var d=BREED_DEF[b]; return (d.tl*0.5+0.06)*PET_SCALE*0.8; }
function ell(r,c,x,y,z,sx,sy,sz,p,seg){ var s=seg||18; var m=mesh(new T.SphereGeometry(r,s,Math.max(6,Math.round(s*0.66))),c,x,y,z,p,{cast:false}); m.scale.set(sx,sy,sz); return m; }
function capY(r1,r2,len,c,p,seg){ var s=seg||10; cyl(r1,r2,len,s,c,0,-len/2,0,p,{cast:false}); ell(r1,c,0,0,0,1,1,1,p,s); ell(r2,c,0,-len,0,1,1,1,p,s); }
function newPose(){ return {lie:1,curl:0,headUp:0,bow:0,phase:0,rollX:0,crouch:0,hop:0,lean:0,headYaw:0,tailYaw:0,paddle:0,gait:0,wagFast:0,tailUp:-1,swipe:0,sit:0,yawn:0,sniff:0,scratch:0,lick:0,knead:0}; }
var GAIT_A=0.42, GALLOP_A=0.65;
function stepPhase(pet,dt,speed,amp){ var l=pet.d.leg*PET_SCALE; return dt*speed/(4*l*Math.sin(amp))*Math.PI*2; }
var FID_DUR={yawn:2.6, look:3.4, sniff:2.8, wag:2.2, lick:3.6};

// 寵物系統：頁面傳入場景、地形、可站判斷、尋路與休息點；回傳的 pets 陣列就是頁面的 PETS
function createPets(E){
  var S={pets:[], active:false};
  var scene=E.scene, isTouch=!!E.isTouch, groundY=E.groundY, standable=E.standable, reachable=E.nav.reachable, nearestComp=E.nav.nearestComp, findPath=E.nav.findPath;
  var SPOTS=E.spots, PETS=S.pets, FACE=E.face||{}, BX0=E.bounds.x0, BX1=E.bounds.x1, BZ0=E.bounds.z0, BZ1=E.bounds.z1, EDGE_M=E.edge, OBST=E.obst;
  function buildPet(pet){ // 照抄 room.html buildPet（品種造型、長毛、三花／玳瑁貼圖），拿掉房間專用的部分
    var petBreed=pet.breed, d=BREED_DEF[petBreed], pal=d.pal, cat=d.kind==='cat', A=pal.A, B=pal.B, Cc=pal.C;
    var root=new T.Group(), P={};
    var standLen=d.tl+d.hr*2+d.mz+0.06, standH=d.leg+d.ry*2+d.hr*1.6;
    P.shadow=mesh(new T.CircleGeometry(standLen*0.5,24), new T.MeshBasicMaterial({color:'#000000',transparent:true,opacity:0.16,depthWrite:false}),0,0.006,0,root,{cast:false,recv:false,rx:-Math.PI/2});
    P.shadow.scale.set(1,0.62,1);
    var pad=isTouch?0.14/PET_SCALE:0.02; // 觸控熱區外擴量以世界尺寸固定 0.14（縮小寵物後手機仍好點）
    pet.hit=mesh(new T.BoxGeometry(standLen+pad,standH*0.85+pad,d.rz*2.6+pad), new T.MeshBasicMaterial({colorWrite:false,depthWrite:false,transparent:true,opacity:0}),d.hr*0.6,standH*0.42,0,root,{cast:false,recv:false});
    pet.hit.userData.pet=pet;
    P.body=new T.Group(); root.add(P.body);
    P.fur=[];
    var fs=7; function frand(){ fs=(fs*16807)%2147483647; return fs/2147483647; }
    function tuft(par,x,y,z,len,r,rx,rz,col){ var tg=new T.Group(); tg.position.set(x,y,z); tg.rotation.set(rx,0,rz); par.add(tg);
      var m=mesh(new T.ConeGeometry(r,len,4,1,true),col,0,len/2,0,tg,{cast:false}); m.scale.z=0.55; m.userData.fur=true;
      P.fur.push({g:tg, rz:rz, ph:(x*37+y*23+z*41)%6.283}); return tg; }
    function furPatch(par,x,y,z,sx,sy,sz,n,len,r,rx,rz,col){ for(var i=0;i<n;i++) tuft(par, x+(frand()-0.5)*sx, y+(frand()-0.5)*sy, z+(frand()-0.5)*sz, len*(0.7+0.6*frand()), r*(0.8+0.4*frand()), rx+(frand()-0.5)*0.5, rz+(frand()-0.5)*0.4, col); }
    P.bodyMesh=new T.Group(); P.body.add(P.bodyMesh);
    var chestK=cat?1.0:1.1;
    var calicoTex = petBreed==='calico' ? canvasTex(256,128,function(g,w,h){ g.fillStyle=A; g.fillRect(0,0,w,h);
      function blob(x,y,rx,ry,col,a){ g.fillStyle=col; g.beginPath(); g.ellipse(x,y,rx,ry,a||0,0,7); g.fill(); if(x+rx>w){ g.beginPath(); g.ellipse(x-w,y,rx,ry,a||0,0,7); g.fill(); } if(x-rx<0){ g.beginPath(); g.ellipse(x+w,y,rx,ry,a||0,0,7); g.fill(); } }
      [[30,30,46,30,0.2],[118,26,54,32,-0.1],[205,38,48,30,0.3],[160,58,30,20,0]].forEach(function(b){ blob(b[0],b[1],b[2],b[3],B,b[4]); });
      [[62,22,34,22,0.4],[150,40,30,24,-0.3],[232,20,28,18,0.1]].forEach(function(b){ blob(b[0],b[1],b[2],b[3],pal.P,b[4]); });
      g.fillStyle=A; g.fillRect(0,h*0.74,w,h*0.26); }) : null;
    var furC = petBreed==='calico' ? new T.MeshLambertMaterial({map:calicoTex}) : petBreed==='tortie' ? new T.MeshLambertMaterial({map:canvasTex(256,128,function(g,w,h){ g.fillStyle=A; g.fillRect(0,0,w,h);
      var cols=['#4a2a1a',B,'#4a2a1a',pal.P,'#3a2318',B];
      for(var i=0;i<110;i++){ var x=(i*97.3)%w, y=(i*53.7+((i*i)%17)*3)%h, r=1.5+((i*7)%6); g.fillStyle=cols[i%5]; g.globalAlpha=0.55+((i*13)%5)*0.09;
        g.beginPath(); g.ellipse(x,y,r*1.6,r,((i*31)%6)*0.5,0,7); g.fill(); if(x+r*2>w){ g.beginPath(); g.ellipse(x-w,y,r*1.6,r,0,0,7); g.fill(); } }
      g.globalAlpha=1; })}) : A;
    ell(1,furC,0,0,0,d.tl*0.6,d.ry,d.rz,P.bodyMesh,24);
    ell(1,furC,d.tl*0.2,d.ry*0.04,0,d.tl*0.34,d.ry*chestK,d.rz*chestK*0.98,P.bodyMesh,20);
    if(petBreed==='shiba'){
      ell(1,Cc,d.tl*0.02,-d.ry*0.42,0,d.tl*0.42,d.ry*0.5,d.rz*0.78,P.bodyMesh,14);
      ell(1,Cc,d.tl*0.42,-d.ry*0.05,0,d.tl*0.14,d.ry*0.72,d.rz*0.8,P.bodyMesh,14);
    }else if(petBreed==='golden'){
      for(var f=0;f<4;f++) ell(1,Cc,d.tl*0.46-f*0.035,-d.ry*(0.5+f*0.2),0,0.055,0.075,d.rz*(0.72-f*0.12),P.bodyMesh,10);
      ell(1,Cc,-d.tl*0.05,-d.ry*0.74,0,d.tl*0.32,d.ry*0.34,d.rz*0.62,P.bodyMesh,10);
    }else if(petBreed==='samoyed'){
      ell(1,Cc,d.tl*0.36,d.ry*0.25,0,d.tl*0.2,d.ry*1.15,d.rz*1.25,P.bodyMesh,14);
      [-1,1].forEach(function(sz){ ell(1,Cc,-d.tl*0.08,-d.ry*0.1,sz*d.rz*0.55,d.tl*0.42,d.ry*0.75,d.rz*0.55,P.bodyMesh,12); });
      ell(1,Cc,-d.tl*0.42,d.ry*0.05,0,d.tl*0.16,d.ry*0.8,d.rz*0.95,P.bodyMesh,12);
    }
    if(petBreed==='golden'||petBreed==='samoyed'){
      furPatch(P.body, d.tl*0.42, -d.ry*0.5, 0, 0.1, 0.14, d.rz*1.3, 14, 0.07, 0.028, 0, Math.PI-0.35, Cc);
      [-1,1].forEach(function(sz){ furPatch(P.body, -d.tl*0.02, -d.ry*0.78, sz*d.rz*0.35, d.tl*0.6, 0.03, d.rz*0.4, 6, 0.05, 0.024, sz*0.3, Math.PI-0.5, Cc); });
    }
    if(petBreed==='samoyed'){ for(var ai=0;ai<22;ai++){ var an=ai/22*Math.PI*2+(frand()-0.5)*0.2; tuft(P.body, d.tl*(0.38+frand()*0.06), d.ry*0.3+Math.cos(an)*d.ry*0.95, Math.sin(an)*d.rz*1.0, 0.08*(0.75+frand()*0.5), 0.04, an, 1.35+(frand()-0.5)*0.3, Cc); } }
    P.neck=ell(1,furC,d.tl*0.44,d.ry*0.55,0,d.neck*0.9,d.neck*1.2,d.rz*0.75,P.body,14);
    if(petBreed==='shiba') ell(1,Cc,d.tl*0.5,d.ry*0.35,0,d.neck*0.6,d.neck*0.9,d.rz*0.6,P.body,12);
    if(petBreed==='golden') ell(1,Cc,d.tl*0.52,d.ry*0.2,0,d.neck*0.62,d.neck*1.1,d.rz*0.7,P.body,10);
    P.head=new T.Group(); P.head.position.set(d.tl*0.5+d.neck*0.4, d.ry*0.55+d.neck*0.9, 0); P.body.add(P.head);
    var hr=d.hr;
    if(petBreed==='golden') ell(hr,A,0,0,0,1.0,0.92,1.1,P.head,18);
    else if(petBreed==='samoyed') ell(hr,A,0,0,0,1.0,0.95,1.08,P.head,18);
    else ell(hr,furC,0,0,0,cat?1.0:1.05,cat?0.9:0.92,cat?1.08:0.98,P.head,20);
    if(petBreed==='samoyed'){ [-1,1].forEach(function(sz){ ell(hr,Cc,-hr*0.1,-hr*0.25,sz*hr*0.62,0.6,0.7,0.5,P.head,10);
      tuft(P.head,-hr*0.25,-hr*0.3,sz*hr*0.8,hr*0.5,0.03,sz*1.2,1.0,Cc); tuft(P.head,-hr*0.45,-hr*0.05,sz*hr*0.75,hr*0.45,0.03,sz*1.1,1.2,Cc); }); }
    if(petBreed==='calico'){ ell(hr,B,-hr*0.08,hr*0.3,hr*0.3,0.86,0.72,0.74,P.head,14); ell(hr,pal.P,-hr*0.14,hr*0.36,-hr*0.12,0.8,0.68,0.66,P.head,14); ell(hr,B,-hr*0.2,hr*0.5,-hr*0.42,0.5,0.4,0.4,P.head,10); }
    if(petBreed==='shiba'){ [-1,1].forEach(function(sz){ ell(hr,Cc,hr*0.45,-hr*0.35,sz*hr*0.5,0.5,0.45,0.42,P.head,12); }); }
    var mzCol = petBreed==='black'||petBreed==='tortie'?B : petBreed==='calico'?Cc : petBreed==='shiba'?Cc : petBreed==='samoyed'?Cc : A;
    var mx=hr*0.72+d.mz*0.4, my=-hr*0.28;
    if(cat){ [-1,1].forEach(function(sz){ ell(hr*0.32,mzCol,hr*0.78,-hr*0.3,sz*hr*0.17,0.8,0.7,0.9,P.head,12); }); ell(hr*0.24,mzCol,hr*0.76,-hr*0.48,0,0.7,0.6,0.9,P.head,10); }
    else if(petBreed==='shiba'){ var m1=ell(1,mzCol,mx,my,0,d.mz*0.85,hr*0.34,hr*0.36,P.head,14); m1.rotation.z=-0.12; }
    else if(petBreed==='golden'){
      box(d.mz*1.3,hr*0.62,hr*0.82,mzCol,mx-0.004,my,0,P.head,{cast:false}); ell(1,mzCol,mx+d.mz*0.62,my,0,0.022,hr*0.3,hr*0.4,P.head,10);
      ell(1,B,mx-0.01,my-hr*0.32,0,d.mz*0.55,hr*0.16,hr*0.34,P.head,8); }
    else if(petBreed==='samoyed'){
      var m2=ell(1,mzCol,mx,my,0,d.mz*0.85,hr*0.36,hr*0.4,P.head,12); m2.rotation.z=-0.08;
      var smile=mesh(new T.TorusGeometry(hr*0.22,0.0045,4,12,Math.PI*0.9),pal.nose,mx+d.mz*0.25,my-hr*0.05,0,P.head,{cast:false}); smile.rotation.set(0,Math.PI/2,Math.PI*1.05); }
    else { ell(1,mzCol,mx+0.005,my-0.005,0,d.mz*0.7,hr*0.42,hr*0.44,P.head,14); ell(1,B,mx-0.01,my-hr*0.3,0,d.mz*0.55,hr*0.18,hr*0.36,P.head,10); }
    var nx = cat ? hr*1.02 : mx+d.mz*(petBreed==='shiba'?0.82:petBreed==='golden'?0.72:petBreed==='samoyed'?0.8:0.7), ny = cat ? -hr*0.18 : my+hr*(petBreed==='golden'?0.2:0.12);
    ell(cat?0.014:(petBreed==='golden'?0.034:petBreed==='samoyed'?0.026:0.022),pal.nose,nx,ny,0,0.8,0.7,1.15,P.head,10);
    P.mouth=ell(1,'#5b2f2c', cat?hr*0.84:mx+d.mz*0.2, cat?-hr*0.52:my-hr*0.3, 0, cat?hr*0.2:d.mz*0.6, hr*0.3, cat?hr*0.2:hr*0.3, P.head, 10);
    P.mouth.userData.fur=true; P.mouthY=P.mouth.scale.y; P.mouthY0=P.mouth.position.y; P.mouth.visible=false;
    P.eyes=[];
    [-1,1].forEach(function(sz){
      var gold=petBreed==='golden';
      var eg=new T.Group(); eg.position.set(hr*(cat?0.78:gold?0.8:0.74), hr*(cat?0.16:gold?0.24:0.2), sz*hr*(cat?0.42:gold?0.48:0.44)); eg.rotation.y=-sz*0.35; P.head.add(eg);
      if(cat){ ell(1,pal.eye,0,0,0,0.012,0.026,0.024,eg,12); ell(1,pal.pupil,0.009,0,0,0.006,0.02,0.007,eg,8); }
      else { ell(1,pal.eye,0,0,0,0.012,0.021,0.02,eg,12); }
      ell(0.006,'#ffffff',0.014,0.008,-sz*0.006,1,1,1,eg,6);
      P.eyes.push(eg);
    });
    P.ears=[];
    [-1,1].forEach(function(sz){
      var eg=new T.Group(); P.head.add(eg); P.ears.push(eg);
      if(d.ear==='cat'||d.ear==='erect'){
        var eh=cat?0.072:petBreed==='samoyed'?0.07:0.082, er=cat?0.042:petBreed==='samoyed'?0.044:0.046;
        eg.position.set(-hr*0.05, hr*0.78, sz*hr*0.5); eg.rotation.x=sz*0.28;
        var o=mesh(new T.ConeGeometry(er,eh,12),petBreed==='calico'&&sz<0?pal.P:(petBreed==='calico'||(petBreed==='tortie'&&sz>0)?B:A),0,eh/2,0,eg,{cast:false}); o.scale.set(petBreed==='samoyed'?0.75:0.55,1,1);
        var i=mesh(new T.ConeGeometry(er*0.62,eh*0.7,10),pal.inner,0.012,eh*0.4,0,eg,{cast:false}); i.scale.set(0.35,1,1);
      }else{
        eg.position.set(-hr*0.12, hr*0.62, sz*hr*0.92); eg.rotation.x=sz*0.1;
        ell(1,B,0,-hr*0.5,sz*0.006,hr*0.36,hr*0.62,0.026,eg,12);
        for(var ek=0;ek<3;ek++) tuft(eg,(ek-1)*hr*0.2,-hr*0.85,sz*0.008,hr*0.5,0.024,0,Math.PI+(ek-1)*0.15,B);
      }
    });
    P.legs=[];
    var paw = petBreed==='shiba'||petBreed==='calico'||petBreed==='samoyed' ? Cc : A;
    [[1,1],[1,-1],[-1,1],[-1,-1]].forEach(function(s){
      var front=s[0]>0, hip=new T.Group();
      hip.position.set(s[0]*d.tl*0.36, -d.ry*0.25, s[1]*d.rz*0.6); P.body.add(hip);
      var up=d.leg*0.5, lo=d.leg*0.5;
      ell(1,A,0,-up*0.45,0,d.legR*(front?1.6:2.1),up*0.62,d.legR*(front?1.5:1.9),hip,12);
      if(petBreed==='golden') ell(1,Cc,-d.legR*1.15,-up*(front?0.75:0.5),0,d.legR*(front?0.8:1.1),up*(front?0.45:0.55),d.legR*1.1,hip,8);
      if(petBreed==='golden'||petBreed==='samoyed') furPatch(hip,-d.legR*1.0,-up*0.55,0,0.02,up*0.6,d.legR*1.2,petBreed==='golden'?4:3,0.06,0.024,0,Math.PI-0.95,Cc);
      if(petBreed==='samoyed') ell(1,Cc,-d.legR*0.3,-up*0.45,0,d.legR*1.55,up*0.55,d.legR*1.5,hip,10);
      var knee=new T.Group(); knee.position.set(0,-up,0); hip.add(knee);
      capY(d.legR,d.legR*0.85,lo-d.legR,A,knee,10);
      ell(d.legR*1.25,paw,d.legR*0.45,-lo+d.legR*0.15,0,1.25,0.7,1.05,knee,10);
      P.legs.push({hip:hip,knee:knee,front:front,side:s[1]});
    });
    P.tail=new T.Group(); P.tail.rotation.order='YZX'; P.tail.position.set(-d.tl*0.52,d.ry*0.35,0); P.body.add(P.tail);
    P.tailSegs=[];
    if(d.tail==='curl'){
      var tg=new T.Group(); tg.position.set(0.02,0.03,0); P.tail.add(tg); P.tailSegs.push(tg);
      var cr=d.curlR||0.065, ct=d.curlT||0.034;
      mesh(new T.TorusGeometry(cr,ct,10,18,Math.PI*1.55),A,0.04,cr+0.01,0,tg,{cast:false,rz:-0.75});
      ell(ct*0.9,Cc,cr*1.55,cr+0.005,0,1,0.8,1,tg,10);
      if(petBreed==='samoyed') for(var ci=0;ci<6;ci++){ var th=ci/5*Math.PI*1.4-0.75; tuft(tg,0.04+cr*Math.cos(th),cr+0.01+cr*Math.sin(th),0,0.06,0.034,0,th-Math.PI/2-0.5,Cc); }
    }else{
      var parent=P.tail, tc = petBreed==='calico' ? B : A;
      for(var k=0;k<d.tailN;k++){
        var sg=new T.Group(); if(k>0) sg.position.set(0,d.tailL,0); parent.add(sg); P.tailSegs.push(sg);
        if(d.tail==='cat'){ var r1=0.022-k*0.0015; cyl(r1*0.92,r1,d.tailL,10,tc,0,d.tailL/2,0,sg,{cast:false}); ell(r1,tc,0,0,0,1,1,1,sg,8); if(k===d.tailN-1) ell(r1*0.95,tc,0,d.tailL,0,1,1,1,sg,8); }
        else {
          var rr=0.034-k*0.005; cyl(rr*0.85,rr,d.tailL,8,A,0,d.tailL/2,0,sg,{cast:false}); ell(rr,A,0,0,0,1,1,1,sg,8);
          ell(1,Cc,-rr*1.2,d.tailL*0.5,0,0.05-k*0.007,d.tailL*0.8,0.034-k*0.004,sg,10);
          furPatch(sg,-rr*0.9,d.tailL*0.5,0,0.01,d.tailL*0.8,0.03,3,0.08-k*0.01,0.028,0,Math.PI/2-0.55,Cc);
        }
        parent=sg;
      }
    }
    root.traverse(function(n){ if(n.isMesh){ n.castShadow=false; n.receiveShadow=false; } });
    root.scale.setScalar(PET_SCALE);
    scene.add(root); pet.root=root; pet.p=P; pet.d=d;
  }
  function petApply(pet){ // 照抄 room.html petApply（姿勢）；位置一律用 pet.pos（地面）或抱著時的 pet.carry
    var p=pet.p, d=pet.d, P=pet.pose; if(!p) return;
    var lie=P.lie, bow=P.bow, curl=P.curl*(1-P.headUp*0.6), hu=P.headUp, t=pet.t;
    var napping=pet.st==='rest' && pet.kind==='lie' && !pet.fid;
    var br = (pet.st==='rest' && S.active) ? Math.sin(t*Math.PI*2/3.8) : 0;
    var gait=P.gait, ph=P.phase, drag=pet.st==='drag', paddle=P.paddle;
    var amp = P.gallop ? GALLOP_A : GAIT_A;
    var bob = gait ? Math.abs(Math.cos(ph))*(P.gallop?0.022:0.009) : 0;
    if(drag) pet.root.position.set(pet.carry.x,pet.carry.y,pet.carry.z); else pet.root.position.copy(pet.pos);
    pet.root.rotation.y=pet.ry;
    p.shadow.position.y = drag ? -(pet.carry.y-groundY(pet.carry.x,pet.carry.z))/PET_SCALE+0.006 : 0.006;
    var standY=d.leg+d.ry*0.3, lieY=d.ry*0.95;
    p.body.position.y = lerp(standY, lieY, lie) - bow*d.ry*0.5 - P.crouch*d.leg*0.42 + bob + P.hop - (P.sit||0)*d.leg*0.3;
    p.body.rotation.order='YXZ';
    p.body.rotation.z = -bow*0.34 + P.crouch*0.06 + (gait? Math.sin(ph*2)*(P.gallop?0.06:0.015):0) + (P.sit||0)*0.55 - (P.sniff||0)*0.1;
    p.body.rotation.x = P.rollX + P.lean + (gait&&!P.gallop? Math.sin(ph)*0.03:0);
    p.body.rotation.y = P.pounceWiggle||0;
    p.bodyMesh.scale.set(1-curl*0.08, 1+br*0.04*lie, 1+br*0.03*lie);
    if(p.fur && p.fur.length){ var fa = gait ? (P.gallop?0.3:0.18) : 0.03*br, fp = gait ? ph*2 : t*3;
      p.fur.forEach(function(f){ f.g.rotation.z = f.rz + fa*Math.sin(fp+f.ph); }); }
    p.legs.forEach(function(L,i){
      var off=(i===0||i===3)?0:Math.PI;
      if(P.gallop) off=(L.front?0:Math.PI*0.6)+(L.side>0?0:0.5);
      var s=Math.sin(ph+off), c=Math.cos(ph+off);
      var sw = gait ? s*amp*(1-lie) : drag ? Math.sin(t*5+i)*0.18 : paddle ? Math.sin(t*10+i*1.7)*0.5 : 0;
      var foldF=1.45, foldR=1.2;
      var fold = lie*(L.front?foldF:foldR)*(1-paddle*0.65) + bow*(L.front?1.05:0.2) + P.crouch*(L.front?0.55:0.95);
      var sit=P.sit||0, kx=0;
      if(sit){ if(L.front) fold-= sit*0.55; else { fold+= sit*1.05; kx-= sit*1.4; } }
      if(P.scratch && !L.front && L.side>0){ fold+= P.scratch*(2.0+Math.sin(t*24)*0.22); kx-= P.scratch*0.5; L.hip.position.y=-d.ry*0.25+P.scratch*d.leg*0.25; } else if(!L.front && L.side>0) L.hip.position.y=-d.ry*0.25;
      if(P.lick && L.front && L.side>0){ fold+= P.lick*(2.15+Math.sin(t*7)*0.12); kx-= P.lick*2.1; }
      if(P.knead && L.front){ fold-= P.knead*Math.max(0,Math.sin(t*6+(L.side>0?0:Math.PI)))*0.7; }
      L.hip.rotation.z = sw + fold;
      var kneeB = gait ? Math.max(0, c)*(L.front?-0.55:0.6) : 0;
      L.knee.rotation.z = kneeB + lie*(L.front?-0.25:-0.9)*(1-paddle) + P.crouch*(L.front?-0.6:-1.4) + kx;
      L.hip.scale.y = 1 - lie*(L.front ? 0.12 : 0.18)*(1-paddle);
    });
    var nod = gait ? Math.sin(ph*2-0.7)*(P.gallop?0.08:0.045) : 0;
    p.head.rotation.order='YXZ';
    p.head.rotation.z = -lie*0.22 + hu*(0.28+lie*0.3) + nod + bow*0.3 + P.crouch*0.25 + (P.yawn||0)*0.5 - (P.sniff||0)*(0.8+Math.sin(t*9)*0.06) - (P.lick||0)*(0.3+Math.sin(t*7)*0.1) - (P.sit||0)*0.3;
    p.head.rotation.y = curl*0.9 + hu*0.35 + P.headYaw;
    p.head.rotation.x = (P.rollX ? -Math.sin(P.rollX)*0.4 : 0) + (P.scratch||0)*0.35;
    if(p.mouth){ p.mouth.visible=(P.yawn||0)>0.04; p.mouth.scale.y=p.mouthY*(0.25+0.75*(P.yawn||0)); p.mouth.position.y=p.mouthY0-(P.yawn||0)*p.mouthY*0.6; }
    p.head.position.y = d.ry*0.55+d.neck*0.9 - lie*d.neck*0.5 - curl*0.02;
    p.neck.rotation.z = -lie*0.4;
    p.eyes.forEach(function(e){ e.scale.y = ((napping && hu<0.3) || (P.yawn||0)>0.5 || (P.lick||0)>0.6) ? 0.15 : 1; });
    if(d.ear==='flop') p.ears.forEach(function(e){ e.rotation.z = gait ? Math.sin(ph*2-1.2)*0.12 : hu*0.15; });
    var wagAmp = P.wagFast ? 0.55*P.wagFast : gait ? 0.2 : 0.05, wagW = P.wagFast ? 14 : gait ? ph : t*1.2;
    var baseUp;
    if(d.tail==='cat') baseUp = P.tailUp>=0 ? P.tailUp : lerp(0.85, 1.6, lie);
    else if(d.tail==='plume') baseUp = lerp(1.38, 1.62, lie) - (P.wagFast?0.12:0) + (gait?0.05:0);
    else baseUp = lerp(0, 0.6, lie);
    p.tail.rotation.z = baseUp;
    p.tail.rotation.y = curl*(d.tail==='curl'?0.4:0.9) + P.tailYaw + Math.sin(P.wagFast?t*wagW:wagW)*wagAmp*(d.tail==='curl'?0.6:0.5);
    p.tailSegs.forEach(function(sg,i){
      if(i===0) return;
      var wv = Math.sin((P.wagFast?t*wagW:wagW) - i*0.7)*wagAmp*0.45;
      var curlZ = d.tail==='cat' ? (lie>0.5 ? 0.12 : -0.2) : -0.06;
      sg.rotation.z = curlZ*(P.tailUp>=0 && d.tail==='cat' ? 0.4 : 1);
      sg.rotation.y = wv + curl*0.35*(d.tail==='cat'?1:0.5);
    });
  }
  function makePet(cfg){ return {type:cfg.type, breed:cfg.breed, R:petRof(cfg.breed), root:null, hit:null, p:null, d:null, pos:new T.Vector3(), carry:new T.Vector3(), ry:0,
    st:'rest', kind:'lie', spot:null, path:null, seg:0, t:Math.random()*10, restEnd:0, fid:null, pose:newPose(), replans:0, waitT:0, lastFid:null, moved:0, blocks:0}; }
  // ── 位置只經這兩個入口改變 ──
  function petPlaceAt(pet,x,z){ // 瞬間放置（初始化、放下）：不能站或不可達就放到主連通區最近的格子
    if(!reachable(x,z,pet.R)){ var c=nearestComp(x,z,pet.R,false); if(!c) return false; x=c.x; z=c.z; }
    pet.pos.set(x,groundY(x,z),z); return true; }
  function petStep(pet,x,z){ // 每格移動：下一點不能站（出界、碰物體、太陡）就不動
    if(!standable(x,z,pet.R)){ pet.blocks++; return false; }
    pet.pos.set(x,groundY(x,z),z); return true; }
  function spotTaken(sp,self){ return PETS.some(function(o){ if(o===self) return false; var s=o.st==='walk'&&o.spot ? o.spot : (o.st==='rest'?o.spot:null); return (s && s.id===sp.id) || Math.hypot(o.pos.x-sp.x,o.pos.z-sp.z)<o.R+self.R+0.2; }); }
  function spotFor(pet,sp){ if(standable(sp.x,sp.z,pet.R) && reachable(sp.x,sp.z,pet.R)) return sp; var c=nearestComp(sp.x,sp.z,pet.R,false); return c ? {id:sp.id,name:sp.name,x:c.x,z:c.z,kind:sp.kind,face:sp.face,ry:sp.ry} : null; }
  function startWalk(pet,tx,tz,spot){
    var path=findPath(pet.pos,{x:tx,z:tz},pet.R);
    if(!path || path.length<2){ if(pet.st==='walk') settle(pet,null); return false; }
    pet.path=path; pet.seg=1; pet.st='walk'; pet.spot=spot||null; pet.fid=null; pet.waitT=0; return true; }
  function settle(pet,spot){ pet.st='rest'; pet.path=null; pet.spot=spot; pet.kind=spot?spot.kind:'lie';
    if(spot){ pet.ry = (spot.face && FACE[spot.face]) ? FACE[spot.face](pet.pos.x,pet.pos.z) : (spot.ry!=null?spot.ry:pet.ry); }
    pet.restEnd=pet.t+3+Math.random()*5; }
  function petGoTo(pet,x,z){ pet.replans=0; return startWalk(pet,x,z,null); }
  function pickSpot(pet){ var c=SPOTS.filter(function(s){ return (!pet.spot || s.id!==pet.spot.id) && !spotTaken(s,pet); }); if(!c.length) return null; return spotFor(pet,c[Math.floor(Math.random()*c.length)]); }
  function otherBlocking(pet,x,z){ return PETS.some(function(o){ return o!==pet && o.st!=='drag' && Math.hypot(o.pos.x-x,o.pos.z-z)<(o.R+pet.R)*0.85 && Math.hypot(o.pos.x-x,o.pos.z-z)<Math.hypot(o.pos.x-pet.pos.x,o.pos.z-pet.pos.z); }); }
  function petUpdate(pet,dt,auto){
    pet.t+=dt; var P=pet.pose;
    if(pet.st==='drag'){ P.lie=lerp(P.lie,0,0.2); P.sit=lerp(P.sit,0,0.2); P.gait=0; return; }
    if(pet.st==='walk'){
      var tgt=pet.path[pet.seg], dx=tgt.x-pet.pos.x, dz=tgt.z-pet.pos.z, dist=Math.hypot(dx,dz), sp=PET_SPEED, mv=Math.min(dist,sp*dt);
      var want=Math.atan2(-dz,dx), da=want-pet.ry; while(da>Math.PI) da-=Math.PI*2; while(da<-Math.PI) da+=Math.PI*2; pet.ry+=da*Math.min(1,PET_TURN*dt);
      P.lie=lerp(P.lie,0,Math.min(1,dt*6)); P.sit=lerp(P.sit,0,Math.min(1,dt*6)); P.curl=lerp(P.curl,0,Math.min(1,dt*6)); P.yawn=0; P.sniff=0; P.headYaw=0; P.wagFast=0; P.headUp=0;
      if(P.lie>0.15){ P.gait=0; return; } // 先站起來再走
      P.gait=1;
      if(dist>1e-6){ var nx=pet.pos.x+dx/dist*mv, nz=pet.pos.z+dz/dist*mv;
        if(otherBlocking(pet,nx,nz)){ pet.waitT+=dt; P.gait=0; if(pet.waitT>1.6) settle(pet,null); return; }
        pet.waitT=0;
        if(!petStep(pet,nx,nz)){ P.gait=0; var g=pet.path[pet.path.length-1]; if(pet.replans<3){ pet.replans++; startWalk(pet,g.x,g.z,pet.spot); } else settle(pet,null); return; }
        pet.moved+=mv; P.phase+=stepPhase(pet,dt,sp,GAIT_A); }
      if(dist-mv<1e-4){ pet.seg++; if(pet.seg>=pet.path.length){ P.gait=0; settle(pet,pet.spot); } }
      return; }
    // 休息：姿勢依休息點；活動時間內偶爾做小動作或換位置
    P.gait=0;
    var k=Math.min(1,dt*4), tl=pet.kind==='lie'?1:0, ts=pet.kind==='sit'?1:0, tc=(pet.kind==='lie'&&pet.spot&&E.curlFace&&pet.spot.face===E.curlFace&&pet.d.kind==='cat')?0.7:0;
    P.lie=lerp(P.lie,tl,k); P.sit=lerp(P.sit,ts,k); P.curl=lerp(P.curl,tc,k);
    if(pet.fid){ var f=pet.fid; f.t+=dt; var u=Math.sin(Math.PI*clamp(f.t/f.dur,0,1));
      P.yawn=f.type==='yawn'?u:0; P.sniff=f.type==='sniff'?u*0.8:0; P.headYaw=f.type==='look'?Math.sin(f.t*2.2)*0.6*u:0; P.wagFast=f.type==='wag'?u:0; P.lick=f.type==='lick'?u:0; P.headUp=f.type==='look'?u*0.5:0;
      if(f.t>=f.dur){ pet.fid=null; P.yawn=P.sniff=P.headYaw=P.wagFast=P.lick=P.headUp=0; pet.restEnd=pet.t+2+Math.random()*4; } return; }
    if(!auto || pet.t<pet.restEnd) return;
    var r=Math.random();
    if(r<0.4){ var s=pickSpot(pet); if(s){ pet.replans=0; if(startWalk(pet,s.x,s.z,s)) return; } }
    if(r<0.85){ var list=['yawn','look','sniff', pet.d.kind==='dog'?'wag':'lick'].filter(function(x){ return x!==pet.lastFid; }); var ty=list[Math.floor(Math.random()*list.length)]; pet.lastFid=ty; pet.fid={type:ty,t:0,dur:FID_DUR[ty]}; return; }
    pet.restEnd=pet.t+3+Math.random()*4;
  }
  // ── 抱起與放下：抱著時身體離地（經過矮物件抬到物件上方），不能進高物件、不能出平台；放下落在可站處，否則放回最近可站點 ──
  var DRAG_LIFT=0.2*PET_SCALE; // 抱起離地高度隨寵物縮放（原 0.35＝0.2×1.75）
  function carryTo(pet,x,z){
    var m=EDGE_M+0.05; x=clamp(x,BX0+m,BX1-m); z=clamp(z,BZ0+m,BZ1-m);
    var top=0, tall=false; OBST.forEach(function(o){ if(obstDist(o,x,z)<0.15){ if(o.h>1.2) tall=true; else top=Math.max(top,o.h); } });
    if(tall) return false; // 不穿過帳篷、樹、燈柱：停在邊緣
    pet.carry.set(x, groundY(x,z)+DRAG_LIFT+top, z); return true; }
  function dragStart(pet){ pet.st='drag'; pet.path=null; pet.fid=null; pet.carry.copy(pet.pos); pet.carry.y+=DRAG_LIFT; }
  function dragDrop(pet){ if(pet.st!=='drag') return; petPlaceAt(pet,pet.carry.x,pet.carry.z); var sp=null;
    SPOTS.forEach(function(s){ if(Math.hypot(s.x-pet.pos.x,s.z-pet.pos.z)<0.6) sp=s; }); settle(pet, sp ? {id:sp.id,name:sp.name,kind:sp.kind,face:sp.face,ry:sp.ry} : {id:'drop',kind:'lie',ry:pet.ry}); }
  S.makePet=makePet; S.buildPet=buildPet; S.petApply=petApply; S.petUpdate=petUpdate; S.petPlaceAt=petPlaceAt; S.petStep=petStep;
  S.settle=settle; S.spotFor=spotFor; S.petGoTo=petGoTo; S.carryTo=carryTo; S.dragStart=dragStart; S.dragDrop=dragDrop;
  return S;
}

// ── 匯出 ──
ISL._localDateKey=_localDateKey; ISL.lsGet=lsGet; ISL.lsJSON=lsJSON; ISL.isObj=isObj; ISL.numIn=numIn; ISL.DATE_RE=DATE_RE;
ISL.okDate=okDate; ISL.utcOf=utcOf; ISL.dayDiff=dayDiff; ISL.clamp=clamp; ISL.lerp=lerp; ISL.sstep=sstep; ISL.hash01=hash01;
ISL.hasGL=hasGL; ISL.ROOM_KEY=ROOM_KEY; ISL.DEV_KEY=DEV_KEY; ISL.WX_LOCS=WX_LOCS; ISL.BREEDS=BREEDS; ISL.THEME_IDS=THEME_IDS;
ISL.breedOk=breedOk; ISL.breedName=breedName; ISL.readPets=readPets; ISL.wxCode=wxCode; ISL.readDev=readDev;
ISL.SLEEP_STALE_DAYS=SLEEP_STALE_DAYS; ISL.readCombat=readCombat; ISL.hourNow=hourNow; ISL.phaseOf=phaseOf; ISL.PHASE_NAME=PHASE_NAME;
ISL.UI=UI; ISL.GRADE=GRADE; ISL.makeGrade=makeGrade; ISL.applyUI=applyUI; ISL.mat=mat; ISL.mesh=mesh; ISL.box=box; ISL.cyl=cyl;
ISL.canvasTex=canvasTex; ISL.disposeTree=disposeTree; ISL.attr=attr; ISL.softDisc=softDisc; ISL.heightField=heightField;
ISL.obstDist=obstDist; ISL.makeStandable=makeStandable; ISL.createNav=createNav; ISL.PET_SCALE=PET_SCALE; ISL.PET_SPEED=PET_SPEED;
ISL.PET_TURN=PET_TURN; ISL.BREED_DEF=BREED_DEF; ISL.petRof=petRof; ISL.newPose=newPose; ISL.GAIT_A=GAIT_A; ISL.GALLOP_A=GALLOP_A;
ISL.FID_DUR=FID_DUR; ISL.createPets=createPets;
window.ISL=ISL;
})();
