/* ============================================================
   盲验工具：index.html?lint
   逐个场景渲染 → 把全部动画 seek 到结尾 → 用几何检查代替"看图"：
   越界 / HUD 重叠 / 文字互相重叠 / 字号过小 / 气泡太挤 / 动画超过时长 / 图片没加载
   结果写到 #lint-out，并把 document.title 设为 "LINT DONE err=N warn=M"
   ============================================================ */
(function () {
  'use strict';
  var P5 = window.P5, W = 1920, H = 1080;
  var stage = document.getElementById('stage'), sceneEl = document.getElementById('scene');
  var out = document.getElementById('lint-out') || document.body.appendChild(document.createElement('pre'));
  out.id = 'lint-out';
  document.body.classList.add('lint', 'shot');

  var TEXT = '.cap,.bub,.shout,.sfx,.tag,.big,.tt-tag,.tt-main,.tt-sub,.tt-en,.tt-start,.tt-hint,.mn-tag,.mn-h,.mn-en,.mn-keys,' +
    '.mi-no,.mi-t,.mi-e,.mn-foot,.card-to,.card-body,.card-sign,.card-tag,.tc-no,.tc-case,.tc-title,.tc-en,.tc-mission span,' +
    '.oc-big,.stamp,.oc-verdict,.oc-next,.fn-big,.fn-thanks,.fn-end,.receipt,.coin,.badge,.phone';
  var HUD = [[30, 20, 420, 96], [1440, 16, 1900, 92], [0, 1026, 1920, 1080]];
  var lines = [], nErr = 0, nWarn = 0;

  function ok(el, kind) { return !!el.closest('[data-ok~="' + kind + '"]'); }
  function nm(el) {
    return el.tagName.toLowerCase() + '.' + String(el.className).trim().split(/\s+/).slice(0, 2).join('.') + ' "' +
      (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 14) + '"';
  }
  function angleOf(el) {
    var a = 0, n = el;
    while (n && n !== sceneEl) {
      var t = getComputedStyle(n).transform;
      if (t && t !== 'none') { var m = new DOMMatrixReadOnly(t); a += Math.atan2(m.b, m.a); }
      n = n.parentElement;
    }
    return a;
  }
  function box(el) {
    var r = el.getBoundingClientRect(), s = stage.getBoundingClientRect(), k = s.width / W;
    return {
      cx: (r.left + r.width / 2 - s.left) / k, cy: (r.top + r.height / 2 - s.top) / k,
      hw: el.offsetWidth / 2, hh: el.offsetHeight / 2, a: angleOf(el), w: el.offsetWidth, h: el.offsetHeight
    };
  }
  function corners(b) {
    var c = Math.cos(b.a), s = Math.sin(b.a);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (p) {
      return [b.cx + p[0] * b.hw * c - p[1] * b.hh * s, b.cy + p[0] * b.hw * s + p[1] * b.hh * c];
    });
  }
  function ext(c) {
    var xs = c.map(function (p) { return p[0]; }), ys = c.map(function (p) { return p[1]; });
    return { x0: Math.min.apply(null, xs), x1: Math.max.apply(null, xs), y0: Math.min.apply(null, ys), y1: Math.max.apply(null, ys) };
  }
  /* 两个有向矩形在 4 条分离轴上的最小穿透深度（>0 = 相交） */
  function depth(A, B) {
    var axes = [[Math.cos(A.a), Math.sin(A.a)], [-Math.sin(A.a), Math.cos(A.a)], [Math.cos(B.a), Math.sin(B.a)], [-Math.sin(B.a), Math.cos(B.a)]];
    var ca = corners(A), cb = corners(B), min = Infinity;
    axes.forEach(function (ax) {
      var pa = ca.map(function (p) { return p[0] * ax[0] + p[1] * ax[1]; });
      var pb = cb.map(function (p) { return p[0] * ax[0] + p[1] * ax[1]; });
      var ov = Math.min(Math.max.apply(null, pa), Math.max.apply(null, pb)) - Math.max(Math.min.apply(null, pa), Math.min.apply(null, pb));
      if (ov < min) min = ov;
    });
    return min;
  }
  function rectBox(x0, y0, x1, y1) { return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2, a: 0 }; }
  /* 文本在元素自身坐标系里的尺寸（去掉旋转造成的 AABB 放大） */
  function textSize(el, a) {
    var rg = document.createRange(); rg.selectNodeContents(el);
    var r = rg.getBoundingClientRect(), s = stage.getBoundingClientRect(), k = s.width / W;
    var Wd = r.width / k, Hd = r.height / k, c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a)), d = c * c - sn * sn;
    if (Math.abs(d) < 0.25) return { w: Wd, h: Hd };
    return { w: (Wd * c - Hd * sn) / d, h: (Hd * c - Wd * sn) / d };
  }
  function r2(v) { return Math.round(v * 100) / 100; }

  function lintScene(id, i) {
    var scr = P5.screens[id], sc = scr.scenes[i], isCase = scr.kind === 'case';
    var T = sc.dur || 10;
    P5.shot(id, i, T, { hud: isCase });
    var err = [], warn = [];
    var els = [].slice.call(sceneEl.querySelectorAll(TEXT)).filter(function (el) {
      var cs = getComputedStyle(el);
      return cs.display !== 'none' && parseFloat(cs.opacity) > 0.05 && el.offsetWidth > 0 && el.offsetHeight > 0;
    });
    var B = els.map(box);
    els.forEach(function (el, k) {
      var b = B[k], e = ext(corners(b)), cs = getComputedStyle(el), name = nm(el);
      if (!ok(el, 'off') && (e.x0 < -3 || e.y0 < -3 || e.x1 > W + 3 || e.y1 > H + 3))
        err.push('off [' + Math.round(e.x0) + ',' + Math.round(e.y0) + ' → ' + Math.round(e.x1) + ',' + Math.round(e.y1) + '] ' + name);
      if (!ok(el, 'tiny') && parseFloat(cs.fontSize) < 22) err.push('tiny ' + cs.fontSize + ' ' + name);
      if (isCase && !ok(el, 'hud')) {
        HUD.forEach(function (z, zi) {
          if (depth(b, rectBox(z[0], z[1], z[2], z[3])) > 2) err.push('hud' + zi + ' ' + name);
        });
      }
      var tgt = el.classList.contains('shout') ? (el.querySelector('.txt') || el) : el;
      var ts = textSize(tgt, b.a), q = '';
      if (el.classList.contains('bub')) { if (ts.w > b.w * 0.84 || ts.h > b.h * 0.7) q = 'bub'; }
      else if (el.classList.contains('shout')) { if (ts.w > b.w * 0.6 || ts.h > b.h * 0.56) q = 'shout'; }
      else if (el.classList.contains('cap')) { if (ts.w > b.w - 54 || ts.h > b.h - 24) q = 'cap'; }
      if (q) err.push('tight ' + q + ' ' + r2(ts.w / b.w) + 'x' + r2(ts.h / b.h) + ' ' + name);
      for (var j = k + 1; j < els.length; j++) {
        if (el.contains(els[j]) || els[j].contains(el)) continue;
        if (ok(el, 'overlap') || ok(els[j], 'overlap')) continue;
        var d = depth(b, B[j]);
        if (d > 6) err.push('overlap ' + Math.round(d) + 'px ' + name + ' × ' + nm(els[j]));
      }
    });
    sceneEl.querySelectorAll('[data-fx]').forEach(function (el) {
      if (!ok(el, 'hidden') && parseFloat(getComputedStyle(el).opacity) < 0.9) err.push('hidden ' + nm(el));
    });
    sceneEl.querySelectorAll('img').forEach(function (im) {
      var src = im.getAttribute('src');
      if (!PRE[src] || !PRE[src].naturalWidth) err.push('img not loaded ' + src);
    });
    sceneEl.querySelectorAll('.panel').forEach(function (el) {
      if (ok(el, 'bleed')) return;
      var e = ext(corners(box(el)));
      if (e.x0 < -30 || e.y0 < -30 || e.x1 > W + 30 || e.y1 > H + 30) warn.push('bleed [' + Math.round(e.x0) + ',' + Math.round(e.y0) + ' → ' + Math.round(e.x1) + ',' + Math.round(e.y1) + '] ' + nm(el));
    });
    var maxEnd = 0, maxName = '', nAnim = 0;
    document.getAnimations().forEach(function (an) {
      nAnim++;
      var t = an.effect.getComputedTiming();
      if (t.iterations === Infinity) return;
      if (t.endTime > maxEnd) { maxEnd = t.endTime; maxName = an.animationName + '@' + (an.effect.target ? String(an.effect.target.className).slice(0, 30) : '::'); }
    });
    if (!sc.wait && maxEnd > T * 1000 - 40) err.push('time: anim ends ' + r2(maxEnd / 1000) + 's > dur ' + T + 's (' + maxName + ')');
    nErr += err.length; nWarn += warn.length;
    lines.push('[' + id + '/' + i + ' ' + sc.id + '] ' + (sc.wait ? 'wait' : 'dur=' + T) + ' end=' + r2(maxEnd / 1000) + 's els=' + els.length + ' anims=' + nAnim +
      ' ' + (err.length || warn.length ? 'ERR' + err.length + ' WARN' + warn.length : 'OK'));
    err.forEach(function (m) { lines.push('   ERR  ' + m); });
    warn.forEach(function (m) { lines.push('   WARN ' + m); });
  }

  /* 预加载：把全部用到的图作为隐藏 <img> 挂进文档（会推迟 load 事件），
     这样 --dump-dom 取 DOM 时图片一定已经就绪，校验可以在 load 事件里同步跑完 */
  var PRE = {};
  function preload() {
    var srcs = {}, box = document.createElement('div');
    box.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
    Object.keys(P5.screens).forEach(function (id) {
      P5.screens[id].scenes.forEach(function (sc) {
        (sc.html.match(/assets\/img\/[\w.-]+/g) || []).forEach(function (s) { srcs[s] = 1; });
      });
    });
    Object.keys(srcs).forEach(function (s) {
      var im = new Image();
      im.onerror = function () { lines.push('PRELOAD FAIL ' + s); };
      im.src = s;
      PRE[s] = im;
      box.appendChild(im);
    });
    document.body.appendChild(box);
  }

  function dbgScene(id, i) {
    var scr = P5.screens[id], sc = scr.scenes[i], T = sc.dur || 10;
    P5.shot(id, i, T, { hud: scr.kind === 'case' });
    var st = document.getElementById('stage').getBoundingClientRect();
    lines.push('VIEW iw=' + innerWidth + ' ih=' + innerHeight + ' dpr=' + devicePixelRatio + ' stage=' + [st.left, st.top, st.width, st.height].map(Math.round).join(',') +
      ' scroll=' + scrollX + ',' + scrollY + ' doc=' + document.documentElement.scrollWidth + 'x' + document.documentElement.scrollHeight);
    sceneEl.querySelectorAll(TEXT).forEach(function (el) {
      var b = box(el), tgt = el.classList.contains('shout') ? (el.querySelector('.txt') || el) : el;
      var rg = document.createRange(); rg.selectNodeContents(tgt);
      var rs = [].slice.call(rg.getClientRects()).map(function (r) { return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; });
      var ts = textSize(tgt, b.a), cs = getComputedStyle(tgt), ce = getComputedStyle(el);
      lines.push(nm(el) + ' box=' + [Math.round(b.cx), Math.round(b.cy), b.w, b.h, r2(b.a)].join(',') + ' ts=' + Math.round(ts.w) + 'x' + Math.round(ts.h) +
        ' fs=' + cs.fontSize + '/' + ce.fontSize + ' ff=' + cs.fontFamily.slice(0, 40) + ' rects=' + JSON.stringify(rs));
    });
    if (new URLSearchParams(location.search).get('all')) {
      var walk = function (el, d) {
        var b = box(el), cs = getComputedStyle(el), r = el.getBoundingClientRect();
        lines.push('  '.repeat(d) + el.tagName.toLowerCase() + '.' + (el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className) +
          ' [' + Math.round(r.left) + ',' + Math.round(r.top) + ' → ' + Math.round(r.right) + ',' + Math.round(r.bottom) + ']' +
          ' bg=' + cs.backgroundColor + ' op=' + cs.opacity + ' z=' + cs.zIndex + ' f=' + cs.filter.slice(0, 24) +
          (el.tagName === 'IMG' ? ' src=' + el.getAttribute('src') : ''));
        [].forEach.call(el.children, function (c) { if (d < 6) walk(c, d + 1); });
      };
      walk(sceneEl, 0);
    }
  }

  function run() {
    try {
      var dbg = new URLSearchParams(location.search).get('dbg');
      if (dbg) {
        var p = dbg.split('.');
        dbgScene(p[0], parseInt(p[1], 10));
      } else {
        Object.keys(P5.screens).forEach(function (id) {
          P5.screens[id].scenes.forEach(function (sc, i) { lintScene(id, i); });
        });
        lines.push('LINT DONE err=' + nErr + ' warn=' + nWarn + ' scenes=' + lines.filter(function (l) { return l[0] === '['; }).length);
      }
    } catch (e) {
      lines.push('LINT CRASH ' + (e && e.stack || e));
    }
    out.textContent = lines.join('\n');
    document.title = lines[lines.length - 1].slice(0, 40);
  }

  preload();
  if (document.readyState === 'complete') run();
  else window.addEventListener('load', run);
})();
