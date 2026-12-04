/* ============================================================
   小气怪盗团 事件簿 — UI 组件 helper + 标题 / 菜单 / 预告信 / 标题卡 / 结案 / 全篇完
   ============================================================ */
(function () {
  'use strict';
  var P5 = window.P5;
  var UI = window.UI = {};
  var IMG = 'assets/img/';

  /* ---------- 星星 / 爆炸框 ---------- */
  var STAR_PTS = (function () {
    var p = [];
    for (var k = 0; k < 10; k++) {
      var a = (-90 + k * 36) * Math.PI / 180, r = k % 2 ? 40 : 100;
      p.push((Math.sin(a) * r).toFixed(1) + ',' + (-Math.cos(a) * r).toFixed(1));
    }
    return p.join(' ');
  })();
  UI.star = function (x, y, w, h, o) {
    o = o || {};
    return '<div class="star ' + (o.cls || '') + '" style="left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px;' +
      (o.c ? '--c:' + o.c + ';' : '') + (o.s ? '--s:' + o.s + ';' : '') + (o.style || '') + '"' + attrs(o) +
      '><svg viewBox="-110 -110 220 220"><polygon points="' + STAR_PTS + '"/></svg></div>';
  };
  function burst(n, seed) {
    var p = [], r, a, k;
    for (k = 0; k < n * 2; k++) {
      a = (k / (n * 2)) * Math.PI * 2 - Math.PI / 2;
      r = k % 2 === 0 ? 50 : 29 + ((k * 37 + seed * 13) % 9);
      p.push((50 + Math.cos(a) * r).toFixed(1) + ',' + (50 + Math.sin(a) * r).toFixed(1));
    }
    return p.join(' ');
  }

  /* ---------- 通用属性 ---------- */
  function attrs(o) {
    var s = '';
    if (o.fx) s += ' data-fx="' + o.fx + '"';
    if (o.at != null) s += ' data-at="' + o.at + '"';
    if (o.sfx) s += ' data-sfx="' + o.sfx + '"';
    if (o.sfxAt != null) s += ' data-sfx-at="' + o.sfxAt + '"';
    if (o.gain != null) s += ' data-sfx-gain="' + o.gain + '"';
    if (o.ok) s += ' data-ok="' + o.ok + '"';
    return s;
  }
  function tf(o) {
    var s = '';
    if (o.rot != null) s += '--rot:' + o.rot + 'deg;';
    if (o.tx != null) s += '--tx:' + o.tx + 'px;';
    if (o.ty != null) s += '--ty:' + o.ty + 'px;';
    if (o.sc != null) s += '--sc:' + o.sc + ';';
    if (o.skew != null) s += '--skew:' + o.skew + 'deg;';
    if (o.dur != null) s += '--dur:' + o.dur + 's;';
    return s;
  }
  function pos(o) {
    var s = '';
    if (o.x != null) s += 'left:' + o.x + 'px;';
    if (o.y != null) s += 'top:' + o.y + 'px;';
    if (o.r != null) s += 'right:' + o.r + 'px;';
    if (o.b != null) s += 'bottom:' + o.b + 'px;';
    if (o.w != null) s += 'width:' + o.w + 'px;';
    if (o.h != null) s += 'height:' + o.h + 'px;';
    return s;
  }
  function sty(o) { return pos(o) + tf(o) + (o.style || ''); }

  /* ---------- 背景 ---------- */
  UI.bg = function (cls, o) { o = o || {}; return '<div class="' + cls + '" style="' + sty(o) + '"' + attrs(o) + '></div>'; };
  UI.rays = function (o) { o = o || {}; return UI.bg('rays' + (o.hard ? ' hard' : ''), o); };
  UI.dots = function (o) { return UI.bg('dots ' + (o.cls || ''), o); };
  UI.stripes = function (o) { return UI.bg('stripes ' + (o.cls || ''), o); };
  UI.focus = function (o) { return UI.bg('focus', o); };
  UI.speed = function (o) { return UI.bg('speed', o); };
  /* 锯齿块：o.x/y/w/h + o.pts(clip-path polygon 百分比) */
  UI.jag = function (o) { o = o || {}; o.style = 'clip-path:polygon(' + o.pts + ');' + (o.style || ''); return UI.bg('jag', o); };

  /* ---------- 分镜格 / 立绘 ---------- */
  UI.panel = function (img, o) {
    o = o || {};
    return '<div class="panel ' + (o.cls || '') + '" style="' + sty(o) + (o.kbd != null ? '--kbd:' + o.kbd + 's;' : '') + '"' + attrs(o) + '><div class="panel-in"><img class="kb ' + (o.kb || '') +
      '" src="' + IMG + img + '" style="--pos:' + (o.pos || '50% 50%') + '" alt=""></div></div>';
  };
  UI.cut = function (img, o) {
    o = o || {};
    return '<div class="cut ' + (o.cls || '') + '" style="' + sty(o) + '"' + attrs(o) + '><img src="' + IMG + img + '" alt=""></div>';
  };

  /* ---------- 文字 ---------- */
  UI.cap = function (html, o) {
    o = o || {};
    return '<div class="cap ' + (o.cls || '') + (o.tw === false ? '' : ' tw') + '" style="' + sty(o) + '"' + attrs(o) + '>' + html + '</div>';
  };
  UI.bub = function (html, tail, o) {
    o = o || {};
    return '<div class="bub ' + tail + ' ' + (o.cls || '') + '" style="' + sty(o) + '"' + attrs(o) + '>' +
      (o.who ? '<small>' + o.who + '</small>' : '') + html + '</div>';
  };
  UI.shout = function (html, o) {
    o = o || {};
    return '<div class="shout ' + (o.cls || '') + '" style="' + sty(o) + '"' + attrs(o) +
      '><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points="' + burst(o.n || 11, o.seed || 1) + '"/></svg>' +
      '<span class="txt">' + html + '</span></div>';
  };
  UI.sfx = function (t, o) {
    o = o || {};
    return '<div class="sfx ' + (o.cls || '') + '" data-t="' + t + '" style="--fs:' + (o.fs || 180) + 'px;--sw:' + (o.sw || 18) + 'px;' + sty(o) + '"' +
      attrs(o) + '>' + t + '</div>';
  };
  UI.tag = function (html, o) {
    o = o || {};
    return '<div class="tag ' + (o.cls || '') + '" style="--fs:' + (o.fs || 34) + 'px;' + sty(o) + '"' + attrs(o) + '>' + html + '</div>';
  };
  UI.big = function (html, o) {
    o = o || {};
    return '<div class="big ' + (o.cls || '') + '" style="--fs:' + (o.fs || 160) + 'px;' + sty(o) + '"' + attrs(o) + '>' + html + '</div>';
  };

  /* ============================================================
     标题页
     ============================================================ */
  function titleHtml() {
    return ''
      + UI.rays({ style: '--c1:#e60012;--c2:transparent;--w:6deg;', fx: 'fade', at: 0 })
      + UI.dots({ x: 0, y: 600, w: 1920, h: 480, cls: 'fade-b', style: '--c:#e60012;--s:26px;' })
      + UI.star(1500, 60, 300, 300, { cls: 'spin', c: '#f4f1ea' })
      + UI.star(1180, 800, 190, 190, { cls: 'spin-r', c: '#e60012', s: '#f4f1ea' })
      + '<div class="tt-band" data-fx="wipe" data-at="0" data-sfx="whooshBig"></div>'
      + UI.cut('cut_hero.png', { x: 1160, y: 20, w: 740, cls: 'k', fx: 'in-r', at: .45, sfx: 'whoosh', rot: -2 })
      + '<div class="tt-tag" data-fx="pop" data-at=".2" data-sfx="pop">TAKE YOUR <em style="color:#e60012">¥10</em></div>'
      + '<div class="tt-main"><span class="rt" data-fx="slam" data-at=".4" data-sfx="slam">小气</span><span class="rt w" data-fx="slam" data-at=".56" data-sfx="slam">怪盗团</span></div>'
      + '<div class="tt-sub"><span class="rt r" data-fx="pop" data-at=".8" data-sfx="pop">事件簿</span></div>'
      + '<div class="tt-en" data-fx="in-l" data-at="1.1" data-sfx="whoosh">THE PETTY PHANTOMS<em>COMIC</em></div>'
      + '<div style="position:absolute;left:96px;top:850px" data-fx="pop" data-at="1.5" data-sfx="confirm"><div class="tt-start" data-action="start" style="position:relative;left:0;top:0"><i>▶</i>点击开始</div></div>'
      + '<div class="tt-hint" data-fx="fade" data-at="1.9">按 <b>ENTER</b> / <b>空格</b> 开始<br>配乐与音效需点击页面后才会播放</div>';
  }
  P5.define('title', {
    kind: 'screen', music: 'menu',
    scenes: [{ id: 'title', dur: 0, wait: true, bg: 'black', html: titleHtml() }],
    onAction: function () { P5.menu(); },
    onClick: function () { P5.menu(); return true; }
  });

  /* ============================================================
     菜单
     ============================================================ */
  var ITEMS = [
    { act: 'case:c1', no: '01', t: '情侣衫事件', e: 'THE COUPLE TEE<em>AA 制 · 十元</em>' },
    { act: 'case:c2', no: '02', t: '巧克力事件', e: 'THE BITTEN CHOCOLATE<em>浪漫 · 少一口</em>' },
    { act: 'case:c7', no: '07', t: '腹黑事件', e: 'THE DORM ROOM<em>脚印 · 油汤</em>' },
    { act: 'all', no: 'ALL', t: '三个连播', e: 'ALL CASES<em>一口气看完</em>' }
  ];
  var sel = 0;
  var QUIET = /[?&](shot|lint)/.test(location.search);
  function sfx(n) { if (!QUIET && window.P5Audio && P5Audio.sfx) P5Audio.sfx(n); }
  function mark(silent) {
    var els = document.querySelectorAll('#scene .mi');
    els.forEach(function (el, k) { el.classList.toggle('sel', k === sel); });
    if (!silent) sfx('select');
  }
  function activate() {
    sfx('confirm');
    P5.action(ITEMS[sel].act);
  }
  function menuHtml() {
    var h = ''
      + UI.panel('hero.jpg', { x: 0, y: 0, w: 1920, h: 1080, cls: 'none', kb: 'kb-l', fx: 'fade', at: 0, ok: 'bleed' })
      + '<div style="position:absolute;inset:0;background:rgba(230,0,18,.8)"></div>'
      + UI.stripes({ x: 700, y: -100, w: 1400, h: 1300, style: '--ang:-55deg;--c1:rgba(11,11,11,.2);--c2:transparent;--w:46px;' })
      + UI.star(1560, 780, 420, 420, { cls: 'spin', c: '#0b0b0b', s: '#f4f1ea' })
      + '<div class="mn-left" data-fx="in-l" data-at="0" data-sfx="whoosh"><div class="in">'
      + '<div class="mn-tag">CASE FILE</div>'
      + '<div class="mn-h">事件<em>簿</em></div>'
      + '<div class="mn-en">THE PETTY <em>PHANTOMS</em></div>'
      + '</div></div>'
      + '<div class="mn-keys" data-fx="fade" data-at=".6"><b>↑</b><b>↓</b> 选择　<b>ENTER</b> 确定　<b>ESC</b> 回标题　<b>M</b> 静音</div>';
    var tops = [150, 330, 510, 700], rots = [-3, 2, -2, 3];
    ITEMS.forEach(function (it, k) {
      h += '<div style="position:absolute;left:800px;top:' + tops[k] + 'px;width:980px;height:150px" data-fx="in-r" data-at="' + (0.15 + k * 0.09) + '" data-sfx="whoosh" data-sfx-gain="0.5">'
        + '<div class="mi" data-action="' + it.act + '" style="position:absolute;left:0;top:0;--mi-rot:' + rots[k] + 'deg">'
        + '<div class="mi-no">' + it.no + '</div><div class="mi-t">' + it.t + '</div><div class="mi-e">' + it.e + '</div></div></div>';
    });
    h += '<div class="mn-foot" data-fx="fade" data-at=".7">© THE PETTY PHANTOMS</div>';
    return h;
  }
  P5.define('menu', {
    kind: 'screen', music: 'menu',
    scenes: [{
      id: 'menu', dur: 0, wait: true, bg: 'red', html: menuHtml(),
      onShow: function (root) {
        root.querySelectorAll('.mi').forEach(function (el, k) {
          el.addEventListener('mouseenter', function () { if (sel !== k) { sel = k; mark(); } });
        });
        mark(true);
      }
    }],
    onKey: function (e) {
      var k = e.key;
      if (k === 'ArrowDown' || k === 's' || k === 'S') { sel = (sel + 1) % ITEMS.length; mark(); return true; }
      if (k === 'ArrowUp' || k === 'w' || k === 'W') { sel = (sel + ITEMS.length - 1) % ITEMS.length; mark(); return true; }
      if (k === 'Enter' || k === ' ') { activate(); return true; }
      if (k === 'Escape') { P5.title(); return true; }
      return false;
    },
    onAction: activate
  });

  /* ============================================================
     预告信 + 标题卡（每个事件开头）
     ============================================================ */
  UI.intro = function (c) {
    var card = ''
      + UI.stripes({ x: 0, y: 0, w: 1920, h: 1080, style: '--ang:-55deg;--c1:#e60012;--c2:transparent;--w:70px;', fx: 'fade', at: 0 })
      + UI.rays({ style: '--c1:rgba(11,11,11,.55);--c2:transparent;--w:5deg;' })
      + UI.star(1380, 60, 520, 520, { cls: 'spin', c: '#0b0b0b', s: '#f4f1ea' })
      + UI.star(60, 760, 300, 300, { cls: 'spin-r', c: '#f4f1ea' })
      + '<div class="card" style="left:330px;top:210px;--rot:-4deg" data-fx="drop" data-at=".25" data-sfx="slam">'
      + '<div class="card-tag">预告信 · CALLING CARD</div>'
      + '<div class="card-star">' + UI.star(0, 0, 110, 110, { c: '#e60012' }) + '</div>'
      + '<div class="card-to">致：' + c.to + '</div>'
      + '<div class="card-body">' + c.body + '</div><div style="height:74px"></div>'
      + '<div class="card-sign">' + c.sign + '</div>'
      + '</div>';
    var m = c.mission + '<em>★</em>';
    var title = ''
      + UI.rays({ style: '--c1:#e60012;--c2:transparent;--w:7deg;', fx: 'fade', at: 0 })
      + '<div class="tc-no" data-t="' + c.no + '" style="left:110px;top:100px" data-fx="slam" data-at="0" data-sfx="slam" data-ok="overlap">' + c.no + '</div>'
      + UI.panel(c.img, { x: 1090, y: 120, w: 720, h: 600, cls: 'k', rot: 5, fx: 'in-r', at: .15, sfx: 'whoosh', ok: 'bleed', style: '--kbd:3s' })
      + '<div class="tc-case" style="left:700px;top:150px;--rot:-4deg" data-fx="pop" data-at=".3" data-sfx="pop">CASE ' + c.no + '</div>'
      + '<div class="tc-band" style="left:110px;top:470px;--rot:-5deg" data-fx="wipe" data-at=".45" data-sfx="whooshBig"><div class="tc-title">' + c.title + '</div></div>'
      + '<div class="tc-en" style="left:136px;top:716px;--rot:-5deg" data-fx="in-l" data-at=".85" data-sfx="whoosh">' + c.en + '</div>'
      + '<div class="tc-mission" style="top:880px" data-fx="wipe" data-at="1.05" data-ok="off hud"><span>' + m + m + m + m + m + m + '</span></div>';
    return [
      { id: 'card', dur: 3.6, bg: 'black', html: card },
      { id: 'title', dur: 3.4, bg: 'black', html: title }
    ];
  };

  /* ============================================================
     结案卡（每个事件结尾）
     ============================================================ */
  UI.outro = function (c) {
    var h = ''
      + UI.rays({ style: '--c1:#0b0b0b;--c2:transparent;--w:6deg;', fx: 'fade', at: 0 })
      + UI.dots({ x: 0, y: 0, w: 1920, h: 1080, cls: 'fade-radial', style: '--c:rgba(11,11,11,.5);--s:30px;' })
      + UI.star(1500, 620, 380, 380, { cls: 'spin', c: '#f4f1ea' })
      + '<div class="oc-big" data-t="CASE CLOSED" style="left:90px;top:190px;--rot:-5deg" data-fx="slam" data-at=".2" data-sfx="slam">CASE CLOSED</div>'
      + '<div class="stamp" style="left:1500px;top:160px;--rot:14deg" data-fx="slam" data-at="1.0" data-sfx="stamp" data-ok="overlap">结案</div>'
      + '<div class="oc-verdict" style="left:120px;top:560px;--rot:-2deg" data-fx="in-l" data-at="1.6" data-sfx="whoosh"><em>结果：</em>' + c.result + '</div>'
      + '<div class="oc-verdict" style="left:170px;top:720px;--rot:-2deg" data-fx="in-l" data-at="2.4" data-sfx="whoosh"><em>评价：</em>' + c.verdict + '</div>'
      + '<div style="position:absolute;right:80px;bottom:110px" data-fx="pop" data-at="3.1" data-sfx="confirm"><div class="oc-next" data-action="menu" style="position:relative;right:auto;bottom:auto">返回事件簿 ▶</div></div>';
    return { id: 'closed', dur: 7.5, bg: 'red', html: h };
  };

  /* ============================================================
     全篇完
     ============================================================ */
  function finaleHtml() {
    return ''
      + UI.rays({ style: '--c1:#0b0b0b;--c2:transparent;--w:6deg;', fx: 'fade', at: 0 })
      + UI.star(1400, 80, 460, 460, { cls: 'spin', c: '#f4f1ea' })
      + UI.star(120, 800, 240, 240, { cls: 'spin-r', c: '#0b0b0b', s: '#f4f1ea' })
      + '<div class="fn-big" data-t="ALL CASES" style="left:100px;top:110px;--rot:-5deg" data-fx="slam" data-at=".2" data-sfx="slam">ALL CASES</div>'
      + '<div class="fn-big" data-t="CLEARED" style="left:520px;top:350px;--rot:-5deg" data-fx="slam" data-at=".6" data-sfx="slam">CLEARED</div>'
      + '<div class="fn-thanks" style="left:980px;top:650px;--rot:5deg;font-size:58px" data-fx="pop" data-at="1.4" data-sfx="ding">THANK YOU FOR WATCHING</div>'
      + '<div class="fn-end" style="left:120px;top:810px;--rot:-3deg" data-fx="in-l" data-at="2.0" data-sfx="whoosh">小气怪盗团 事件簿　完</div>'
      + '<div style="position:absolute;right:80px;bottom:110px" data-fx="pop" data-at="2.8" data-sfx="confirm"><div class="oc-next" data-action="title" style="position:relative;right:auto;bottom:auto">回到标题 ▶</div></div>';
  }
  P5.define('finale', {
    kind: 'screen', music: 'finale',
    scenes: [{ id: 'finale', dur: 0, wait: true, bg: 'red', html: finaleHtml() }],
    onAction: function () { P5.title(); }
  });

  /* ============================================================
     分镜公用：整页背景 / 打字机音效
     ============================================================ */
  var JAG_B = '0 34%,10% 0,23% 38%,37% 6%,52% 34%,66% 0,80% 36%,92% 8%,100% 30%,100% 100%,0 100%';
  var JAG_T = '0 0,100% 0,100% 62%,90% 100%,76% 58%,61% 96%,47% 60%,32% 100%,18% 56%,6% 94%,0 60%';
  /* 红底：黑放射线 + 网点 + 底部黑色锯齿 */
  UI.bgRed = function (o) {
    o = o || {};
    return UI.rays({ style: '--c1:' + (o.c1 || 'rgba(11,11,11,.92)') + ';--c2:transparent;--w:' + (o.w || 5) + 'deg;' })
      + UI.dots({ x: 0, y: 520, w: 1920, h: 560, cls: 'fade-b', style: '--c:rgba(11,11,11,.6);--s:' + (o.s || 26) + 'px;' })
      + UI.jag({ x: -80, y: 760, w: 2080, h: 420, pts: JAG_B, style: '--c:#0b0b0b' });
  };
  /* 黑底：红放射线 + 斜条 + 顶部红网点 */
  UI.bgBlack = function (o) {
    o = o || {};
    return UI.rays({ style: '--c1:' + (o.c1 || 'rgba(230,0,18,.9)') + ';--c2:transparent;--w:' + (o.w || 6) + 'deg;' })
      + UI.stripes({ x: -100, y: -100, w: 2120, h: 1280, style: '--ang:-55deg;--c1:rgba(244,241,234,.07);--c2:transparent;--w:60px;' })
      + UI.dots({ x: 0, y: 0, w: 1920, h: 460, cls: 'fade-t', style: '--c:rgba(230,0,18,.8);--s:22px;' });
  };
  /* 白底：径向网点 + 顶部红色锯齿 */
  UI.bgWhite = function (o) {
    o = o || {};
    return UI.dots({ x: 0, y: 0, w: 1920, h: 1080, cls: 'fade-radial', style: '--c:rgba(11,11,11,.5);--s:' + (o.s || 30) + 'px;' })
      + UI.jag({ x: -80, y: -60, w: 2080, h: 300, pts: JAG_T, style: '--c:#e60012' });
  };
  /* 打字机音效 cue 列表：t 起 n 声，每声间隔 step 秒 */
  UI.typeSfx = function (t, n, step, gain) {
    var a = [];
    for (var i = 0; i < n; i++) a.push([t + i * (step || 0.06), 'type', { gain: gain || 0.35 }]);
    return a;
  };
})();
