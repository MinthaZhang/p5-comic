/* ============================================================
   CASE 02 巧克力事件 —— 浪漫，咬了一口
   ============================================================ */
(function () {
  'use strict';
  var P5 = window.P5, UI = window.UI;

  /* S1 考场外：X 女士进场 */
  var S1 = {
    id: 's1', dur: 6.5, bg: 'red',
    html: UI.bgRed()
      + UI.panel('c2_gate.jpg', { x: 70, y: 130, w: 1300, h: 760, rot: -2, kb: 'kb-in', kbd: 6.4, fx: 'slam', at: 0, sfx: 'slam' })
      + UI.panel('c2_gate.jpg', { x: 1400, y: 130, w: 440, h: 420, rot: 4, kb: 'kb-l', kbd: 6.2, pos: '82% 34%', cls: 'k', fx: 'in-r', at: .25, sfx: 'whoosh' })
      + UI.tag('考场外', { x: 120, y: 150, rot: -4, cls: 'w', fs: 40, fx: 'pop', at: .45, sfx: 'pop' })
      + UI.bub('我去考试啦，<br>等我～', 'tl', { x: 1010, y: 100, who: 'X 女士', fx: 'pop', at: 1.3, sfx: 'pop' })
      + UI.bub('……嗯。', 'bl', { x: 300, y: 570, who: '男主角', fx: 'pop', at: 2.6, sfx: 'pop' })
      + UI.cap('X 女士去参加考试，<br>男主角在<em>考场外</em>等候。', { x: 110, y: 850, rot: -2, fx: 'in-b', at: .6, sfx: 'whoosh' }),
    sfx: UI.typeSfx(0.75, 14, 0.07)
  };

  /* S2 买巧克力 */
  var S2 = {
    id: 's2', dur: 6.0, bg: 'black',
    html: UI.bgBlack()
      + UI.panel('c2_buy.jpg', { x: 80, y: 130, w: 1000, h: 780, rot: -2, kb: 'kb-out', kbd: 5.9, pos: '42% 30%', fx: 'in-l', at: 0, sfx: 'whoosh' })
      + UI.sfx('浪漫', { x: 1130, y: 150, fs: 230, sw: 18, rot: -6, fx: 'slam', at: .8, sfx: 'sparkle' })
      + UI.tag('便利店', { x: 1150, y: 420, rot: -3, cls: 'r', fs: 40, fx: 'pop', at: 1.3, sfx: 'pop' })
      + UI.bub('浪漫，<br>要有<em>仪式感</em>。', 'bl', { x: 760, y: 420, who: '男主角', fx: 'pop', at: 2.2, sfx: 'pop' })
      + '<div class="receipt" style="left:1480px;top:600px;--rot:5deg" data-fx="drop" data-at="2.8" data-sfx="page">'
      + '<small>小票</small>'
      + '<div class="row"><span>巧克力 ×1</span><span>¥12</span></div><hr>'
      + '<div class="row big-line"><span>合计</span><span>¥12</span></div></div>'
      + UI.cap('为了体现<em>浪漫</em>，<br>男主角特意买了<em>一块巧克力</em>。', { x: 110, y: 850, rot: -2, fx: 'in-b', at: .4, sfx: 'whoosh' }),
    sfx: UI.typeSfx(0.55, 14, 0.07)
  };

  /* S3 等待 */
  var S3 = {
    id: 's3', dur: 6.5, bg: 'white',
    html: UI.bgWhite()
      + UI.panel('c2_wait.jpg', { x: 70, y: 130, w: 1240, h: 740, rot: 2, kb: 'kb-in', kbd: 6.4, fx: 'slam', at: 0, sfx: 'slam' })
      + '<div class="clock" style="--d:230px;left:1430px;top:160px;--cd:5s" data-fx="drop" data-at=".3" data-sfx="clock"></div>'
      + UI.sfx('滴答', { x: 1400, y: 440, fs: 160, sw: 14, rot: 4, cls: 'red', fx: 'pop', at: 1.0, sfx: 'tick' })
      + UI.tag('已经 5 分钟', { x: 1420, y: 650, rot: -3, cls: 'r', fs: 40, fx: 'pop', at: 2.6, sfx: 'pop' })
      + UI.bub('……好慢。', 'bl', { x: 400, y: 130, cls: 'think', fx: 'pop', at: 3.4, sfx: 'pop' })
      + UI.cap('等待的时间，<br>总是格外<em>漫长</em>。', { x: 110, y: 850, rot: -2, fx: 'in-b', at: .5, sfx: 'whoosh' }),
    sfx: UI.typeSfx(0.65, 11, 0.07).concat([[1.6, 'tick', { gain: .5 }], [2.2, 'tick', { gain: .5 }]])
  };

  /* S4 忍不住 */
  var S4 = {
    id: 's4', dur: 5.5, bg: 'red',
    html: UI.bgRed({ c1: 'rgba(11,11,11,.85)' })
      + UI.panel('c2_bite.jpg', { x: 420, y: 110, w: 1100, h: 820, rot: -3, kb: 'kb-in', kbd: 5.4, pos: '55% 55%', fx: 'slam', at: 0, sfx: 'slam' })
      + UI.shout('啊——呜！', { x: 80, y: 150, w: 560, h: 230, rot: -6, n: 14, seed: 5, fx: 'slam', at: .7, sfx: 'bite' })
      + UI.sfx('咔嚓', { x: 1480, y: 650, fs: 170, sw: 16, rot: 6, fx: 'slam', at: 1.3, sfx: 'hit' })
      + UI.cap('他实在<em>忍不住</em>——', { x: 110, y: 850, rot: -2, fx: 'in-b', at: .4, sfx: 'whoosh' }),
    sfx: UI.typeSfx(0.55, 8, 0.07)
  };

  /* S5 出考场：递上缺角的巧克力 */
  var S5 = {
    id: 's5', dur: 7.0, bg: 'black', trans: 'cut',
    html: UI.bgBlack()
      + UI.panel('c2_give.jpg', { x: 70, y: 130, w: 1300, h: 760, rot: 2, kb: 'kb-in', kbd: 6.9, fx: 'slam', at: 0, sfx: 'slam' })
      + UI.panel('c2_give.jpg', { x: 1400, y: 140, w: 440, h: 380, rot: 4, kb: 'kb-out', kbd: 6.3, pos: '52% 40%', cls: 'k', fx: 'in-r', at: .6, sfx: 'whoosh' })
      + UI.bub('……给，<em>巧克力</em>。', 'tl', { x: 440, y: 70, who: '男主角', fx: 'pop', at: 1.4, sfx: 'pop' })
      + UI.bub('……给我的？', 'tr', { x: 895, y: 80, who: 'X 女士', fx: 'pop', at: 2.4, sfx: 'pop' })
      + UI.tag('5 分钟后', { x: 130, y: 700, rot: -4, cls: 'w', fs: 44, fx: 'pop', at: .4, sfx: 'pop' })
      + UI.tag('缺了一角', { x: 1440, y: 550, rot: -3, cls: 'r', fs: 36, fx: 'pop', at: 1.9, sfx: 'pop' })
      + UI.cap('五分钟后，<br>X 女士<em>走出考场</em>。', { x: 110, y: 850, rot: -2, fx: 'in-b', at: .5, sfx: 'whoosh' }),
    sfx: UI.typeSfx(0.65, 12, 0.07)
  };

  /* S6 偷吃一口 */
  var S6 = {
    id: 's6', dur: 7.5, bg: 'red',
    html: UI.bgRed()
      + UI.panel('c2_face.jpg', { x: 800, y: 110, w: 1040, h: 820, rot: 3, kb: 'kb-in', kbd: 7.4, pos: '55% 40%', fx: 'slam', at: 0, sfx: 'slam' })
      + UI.shout('我实在忍不住，<br>偷吃了<em>一口</em>！', { x: 60, y: 150, w: 680, h: 300, rot: -5, n: 16, seed: 3, fx: 'slam', at: .8, sfx: 'slam' })
      + UI.cap('X 女士接过巧克力——<br>缺了<em>一角</em>。', { x: 70, y: 520, rot: -2, fx: 'in-l', at: 2.4, sfx: 'whoosh' })
      + UI.tag('……沉默', { x: 120, y: 720, rot: -4, cls: 'k', fs: 44, fx: 'pop', at: 3.6, sfx: 'tick' }),
    sfx: UI.typeSfx(0.9, 10, 0.07)
  };

  P5.define('c2', {
    kind: 'case', no: '02', title: '巧克力事件', music: 'case2',
    scenes: UI.intro({
      no: '02', title: '巧克力事件', en: 'THE BITTEN CHOCOLATE', img: 'c2_buy.jpg',
      to: 'X 女士', body: '那块<b>巧克力</b>，<br>我替你先尝了一口。', sign: '— 小气怪盗团', mission: 'A BITE OF ROMANCE'
    }).concat([S1, S2, S3, S4, S5, S6], [UI.outro({ result: '浪漫，咬了一口。', verdict: '巧克力 −1 角，体面 −100。' })])
  });
})();
