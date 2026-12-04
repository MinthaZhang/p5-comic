/* ============================================================
   小气怪盗团 事件簿 — 舞台引擎
   - 固定 1920×1080 舞台等比缩放
   - 场景时间线：data-at（秒）+ data-fx（入场动画）+ data-sfx（音效）
   - 自动播放 / 点击或空格下一格 / ← 上一格 / P 暂停 / M 静音 / Esc 菜单
   ============================================================ */
(function () {
  'use strict';
  var W = 1920, H = 1080;
  var qs = new URLSearchParams(location.search);
  var SHOT = qs.has('shot') || qs.has('lint');
  var stage = document.getElementById('stage');
  var sceneEl = document.getElementById('scene');
  var hud = document.getElementById('hud');
  var trans = document.getElementById('trans');
  var flash = document.getElementById('flash');
  var A = window.P5Audio || {};

  function sfx(name, opts) { try { if (A.sfx && !SHOT) A.sfx(name, opts || {}); } catch (e) { } }
  function music(name, opts) { try { if (A.playTrack && !SHOT) A.playTrack(name, opts || {}); } catch (e) { } }

  var screens = {}, cur = null, idx = 0;
  var t0 = 0, playing = false, paused = false, pausedT = 0, busy = false, raf = 0;
  var cues = [], queue = [], fromAll = false, lastCase = null, scale = 1, unlocked = false;

  /* ---------- 缩放 ---------- */
  function fit() {
    scale = Math.min(window.innerWidth / W, window.innerHeight / H) || 1;
    stage.style.transform = 'scale(' + scale + ')';
  }
  window.addEventListener('resize', fit);
  fit();

  /* ---------- 场景预处理 ---------- */
  var RE_TOKEN = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]|[A-Za-z0-9¥$%.,:;!?'"+\-]+|\s+|./gu;

  function splitType(el) {
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    var i = 0;
    nodes.forEach(function (n) {
      var frag = document.createDocumentFragment();
      var m;
      RE_TOKEN.lastIndex = 0;
      while ((m = RE_TOKEN.exec(n.nodeValue))) {
        var tok = m[0];
        if (/^\s+$/.test(tok)) { frag.appendChild(document.createTextNode(' ')); continue; }
        var isWord = /^[A-Za-z0-9¥$%.,:;!?'"+\-]+$/.test(tok);
        var host = isWord ? document.createElement('span') : frag;
        if (isWord) host.className = 'wd';
        for (var c = 0; c < tok.length; c++) {
          var s = document.createElement('span');
          s.className = 'ch';
          s.style.setProperty('--i', i++);
          s.textContent = tok[c];
          host.appendChild(s);
        }
        if (isWord) frag.appendChild(host);
      }
      n.parentNode.replaceChild(frag, n);
    });
    el.dataset.n = i;
  }

  function prepare(root, sc) {
    root.querySelectorAll('[data-at]').forEach(function (el) {
      el.style.setProperty('--at', parseFloat(el.dataset.at) + 's');
    });
    root.querySelectorAll('.tw').forEach(splitType);
    cues = [];
    root.querySelectorAll('[data-sfx]').forEach(function (el) {
      cues.push({
        t: parseFloat(el.dataset.sfxAt != null ? el.dataset.sfxAt : (el.dataset.at || 0)),
        name: el.dataset.sfx, opts: el.dataset.sfxGain ? { gain: parseFloat(el.dataset.sfxGain) } : null, done: false
      });
    });
    (sc.sfx || []).forEach(function (c) {
      cues.push({ t: c[0], name: c[1], opts: c[2] || null, done: false });
    });
    cues.sort(function (a, b) { return a.t - b.t; });
  }

  /* ---------- 渲染 ---------- */
  function render(sc) {
    sceneEl.className = 'bg-' + (sc.bg || 'black');
    sceneEl.innerHTML = sc.html;
    prepare(sceneEl, sc);
    if (sc.onShow) sc.onShow(sceneEl);
    setHud(!!(cur && cur.kind === 'case'));
    updateHud(0);
  }

  function playTrans(type, cb) {
    if (SHOT) { cb(); return; }
    if (type === 'cut') {
      flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go');
      sfx('hit');
      setTimeout(cb, 70);
      setTimeout(function () { flash.classList.remove('go'); }, 300);
      return;
    }
    trans.className = 'in';
    sfx('whoosh');
    setTimeout(function () { cb(); trans.className = 'out'; sfx('whoosh', { gain: 0.6 }); }, 380);
    setTimeout(function () { trans.className = ''; }, 780);
  }

  function goTo(i, o) {
    o = o || {};
    if (!cur || busy) return;
    if (i < 0) { if (cur.kind === 'case') P5.menu(); return; }
    if (i >= cur.scenes.length) { endScreen(); return; }
    var sc = cur.scenes[i];
    busy = true;
    stopClock();
    playTrans(o.trans || sc.trans || 'wipe', function () {
      idx = i;
      render(sc);
      startClock();
      busy = false;
    });
  }

  function show(id, o) {
    o = o || {};
    if (!screens[id]) { console.warn('no screen', id); return; }
    cur = screens[id]; idx = 0; if (o.queue) queue = o.queue;
    if (cur.music && !o.keepMusic) music(cur.music, { fade: o.fade });
    goTo(0, { trans: o.trans || 'wipe' });
  }

  function endScreen() {
    if (!cur) return;
    if (cur.kind === 'case') {
      if (queue.length) { show(queue.shift()); return; }
      if (fromAll) { fromAll = false; show('finale'); return; }
      P5.menu(); return;
    }
    if (cur.onEnd) cur.onEnd();
  }

  /* ---------- 时钟 ---------- */
  function sceneTime() { return paused ? pausedT : (performance.now() - t0) / 1000; }
  function startClock() {
    t0 = performance.now(); playing = true; paused = false;
    sceneEl.classList.remove('paused');
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  }
  function stopClock() { playing = false; cancelAnimationFrame(raf); }
  function tick() {
    if (!playing) return;
    var t = sceneTime(), i;
    for (i = 0; i < cues.length; i++) {
      if (!cues[i].done && t >= cues[i].t) { cues[i].done = true; sfx(cues[i].name, cues[i].opts); }
    }
    updateHud(t);
    var sc = cur.scenes[idx];
    if (!paused && !sc.wait && sc.dur && t >= sc.dur) { advance(); return; }
    raf = requestAnimationFrame(tick);
  }
  function advance() { goTo(idx + 1, { auto: true }); }

  /* ---------- HUD ---------- */
  var hudNo = hud.querySelector('.hud-no'), hudTitle = hud.querySelector('.hud-title');
  var hudBar = hud.querySelector('.hud-bar i'), hudIdx = hud.querySelector('.hud-idx');
  var btnToggle = hud.querySelector('[data-act=toggle]'), btnMute = hud.querySelector('[data-act=mute]');
  function updateHud(t) {
    if (!cur || cur.kind !== 'case') return;
    var sc = cur.scenes[idx], n = cur.scenes.length;
    hudNo.textContent = 'CASE ' + cur.no;
    hudTitle.textContent = cur.title;
    var f = sc.dur && !sc.wait ? Math.min(1, Math.max(0, t / sc.dur)) : 1;
    hudBar.style.width = ((idx + f) / n * 100).toFixed(2) + '%';
    hudIdx.textContent = (idx + 1) + ' / ' + n;
  }
  function setHud(on) { hud.hidden = !on; }

  /* ---------- 公开 API ---------- */
  var P5 = window.P5 = {
    screens: screens,
    define: function (id, def) { def.id = id; screens[id] = def; },
    get cur() { return cur; },
    get idx() { return idx; },
    get paused() { return paused; },
    scale: function () { return scale; },
    title: function () { queue = []; fromAll = false; show('title'); },
    menu: function () { queue = []; fromAll = false; show('menu'); },
    play: function (id) {
      if (id === 'all') { fromAll = true; show('c1', { queue: ['c2', 'c7'] }); }
      else { queue = []; fromAll = false; lastCase = id; show(id); }
    },
    replay: function () { if (lastCase) P5.play(lastCase); },
    next: function () { if (cur && cur.kind === 'case') goTo(idx + 1); },
    prev: function () { if (cur && cur.kind === 'case') goTo(idx - 1); },
    togglePause: function () {
      if (!cur || cur.kind !== 'case' || !playing) return;
      if (!paused) {
        paused = true; pausedT = sceneTime();
        sceneEl.classList.add('paused');
        try { if (A.setMusicVolume) A.setMusicVolume(0.25); } catch (e) { }
      } else {
        paused = false; t0 = performance.now() - pausedT * 1000;
        sceneEl.classList.remove('paused');
        try { if (A.setMusicVolume) A.setMusicVolume(1); } catch (e) { }
      }
      btnToggle.textContent = paused ? '▶' : 'Ⅱ';
      btnToggle.classList.toggle('off', paused);
    },
    toggleMute: function () {
      var m = false;
      try { m = A.isMuted ? A.isMuted() : false; if (A.setMuted) A.setMuted(!m); m = !m; } catch (e) { }
      btnMute.textContent = m ? '♪ OFF' : '♪';
      btnMute.classList.toggle('off', m);
    },
    action: function (a) {
      if (a === 'start' || a === 'menu') P5.menu();
      else if (a === 'title') P5.title();
      else if (a === 'all') P5.play('all');
      else if (a === 'replay') P5.replay();
      else if (a.indexOf('case:') === 0) P5.play(a.slice(5));
    },
    unlock: function () {
      if (unlocked) return;
      unlocked = true;
      try { if (A.unlock) A.unlock(); } catch (e) { }
    },
    /* 截图 / 校验用：直接渲染某个场景并把全部动画定位到 t 秒 */
    shot: function (id, i, t, o) {
      o = o || {};
      document.body.classList.add('shot');
      cur = screens[id]; idx = i;
      var sc = cur.scenes[i];
      render(sc);
      setHud(!!o.hud && cur.kind === 'case');
      P5.seek(t == null ? (sc.dur || 10) : t);
      return sc;
    },
    seek: function (t) {
      var anims = document.getAnimations();
      for (var k = 0; k < anims.length; k++) {
        try { anims[k].pause(); anims[k].currentTime = t * 1000; } catch (e) { }
      }
    }
  };

  /* ---------- 输入 ---------- */
  function unlockOnce() { P5.unlock(); }
  window.addEventListener('pointerdown', unlockOnce, true);
  window.addEventListener('keydown', unlockOnce, true);

  stage.addEventListener('click', function (e) {
    var a = e.target.closest('[data-action]');
    if (a) { P5.action(a.dataset.action); return; }
    if (e.target.closest('#hud')) return;
    if (cur && cur.onClick && cur.onClick(e)) return;
    if (cur && cur.kind === 'case') P5.next();
  });
  hud.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    e.stopPropagation();
    var act = b.dataset.act;
    if (act === 'next') P5.next();
    else if (act === 'prev') P5.prev();
    else if (act === 'toggle') P5.togglePause();
    else if (act === 'mute') P5.toggleMute();
    else if (act === 'menu') P5.menu();
  });
  window.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key;
    if (cur && cur.onKey && cur.onKey(e)) { e.preventDefault(); return; }
    if (k === 'Escape') { P5.menu(); e.preventDefault(); }
    else if (k === 'm' || k === 'M') { P5.toggleMute(); }
    else if (k === 'p' || k === 'P') { P5.togglePause(); }
    else if (k === ' ' || k === 'ArrowRight' || k === 'Enter') {
      if (cur && cur.kind === 'case') P5.next();
      else if (cur && cur.onAction) cur.onAction();
      e.preventDefault();
    }
    else if (k === 'ArrowLeft') { if (cur && cur.kind === 'case') P5.prev(); }
  });

  P5._internal = { prepare: prepare, render: render, goTo: goTo, show: show };
})();
