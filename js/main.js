/* ============================================================
   启动
   - 默认：标题页
   - ?shot=<screen>&i=<场景序号>&t=<秒>&hud：渲染单个场景并把动画定位到 t（截图 / 校验用）
   - ?lint：加载 tools/lint.js 做全场景几何校验
   ============================================================ */
(function () {
  'use strict';
  var qs = new URLSearchParams(location.search);
  if (qs.has('lint')) {
    var s = document.createElement('script');
    s.src = 'tools/lint.js';
    document.body.appendChild(s);
  } else if (qs.has('shot')) {
    if (qs.has('static')) document.body.classList.add('static');
    P5.shot(qs.get('shot'), parseInt(qs.get('i') || '0', 10), qs.has('t') ? parseFloat(qs.get('t')) : null, { hud: qs.has('hud') });
  } else {
    P5.title();
  }
})();
