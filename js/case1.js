/* ============================================================
   CASE 01 情侣衫事件 —— AA 制 · 十元
   ============================================================ */
(function () {
  'use strict';
  var P5 = window.P5, UI = window.UI;

  /* S1 服装店：相约买情侣衫 */
  var S1 = {
    id: 's1', dur: 6.5, bg: 'red',
    html: UI.bgRed()
      + UI.panel('c1_store.jpg', { x: 70, y: 130, w: 1300, h: 800, rot: -3, kb: 'kb-in', kbd: 6.4, fx: 'slam', at: 0, sfx: 'slam' })
      + UI.panel('c1_store.jpg', { x: 1400, y: 120, w: 440, h: 520, rot: 4, kb: 'kb-l', kbd: 6.2, pos: '85% 22%', cls: 'k', fx: 'in-r', at: .25, sfx: 'whoosh' })
      + UI.tag('某服装店', { x: 120, y: 150, rot: -4, cls: 'w', fs: 40, fx: 'pop', at: .45, sfx: 'pop' })
      + UI.bub('就这件！<br>我们穿<em>情侣款</em>～', 'br', { x: 1330, y: 620, who: 'X 女士', fx: 'pop', at: 1.3, sfx: 'pop' })
      + UI.bub('……行。', 'br', { x: 230, y: 640, who: '男主角', fx: 'pop', at: 2.6, sfx: 'pop' })
      + UI.cap('男主角与首任女友 X 女士，<br>相约一起购买<em>情侣衫</em>。', { x: 110, y: 850, rot: -2, fx: 'in-b', at: .6, sfx: 'whoosh' }),
    sfx: UI.typeSfx(0.75, 14, 0.07)
  };

  /* S2 AA 购买 */
  var S2 = {
    id: 's2', dur: 6.0, bg: 'black',
    html: UI.bgBlack()
      + UI.panel('c1_store.jpg', { x: 80, y: 130, w: 1240, h: 780, rot: -2, kb: 'kb-out', kbd: 5.9, pos: '50% 40%', fx: 'in-l', at: 0, sfx: 'whoosh' })
      + UI.sfx('AA', { x: 1290, y: 170, fs: 380, sw: 26, rot: -8, fx: 'slam', at: .9, sfx: 'slam' })
      + UI.tag('各付各的', { x: 1160, y: 650, rot: -4, cls: 'r', fs: 40, fx: 'pop', at: 1.4, sfx: 'pop' })
      + '<div class="receipt" style="left:1420px;top:640px;--rot:4deg" data-fx="drop" data-at="1.8" data-sfx="page">'
      + '<small>收据 RECEIPT</small>'
      + '<div class="row"><span>情侣衫 ×2</span><span>¥200</span></div><hr>'
      + '<div class="row big-line"><span>每人应付</span><span>¥100</span></div>'
      + '<div class="row"><span>男主角实付</span><span>¥100</span></div>'
      + '<div class="row"><span>X 女士实付</span><span>¥100</span></div></div>'
      + UI.bub('各付各的，<br>公平。', 'bl', { x: 640, y: 560, who: '男主角', fx: 'pop', at: 2.6, sfx: 'pop' })
      + UI.bub('……好。', 'tr', { x: 640, y: 160, who: 'X 女士', fx: 'pop', at: 3.4, sfx: 'pop' })
      + UI.cap('男主角选择——<em>AA 购买</em>。', { x: 110, y: 860, rot: -2, fx: 'in-b', at: .4, sfx: 'whoosh' }),
    sfx: UI.typeSfx(0.55, 9, 0.07)
  };

  /* S3 多算十元 */
  var S3 = {
    id: 's3', dur: 7.0, bg: 'red',
    html: UI.bgRed({ c1: 'rgba(11,11,11,.85)' })
      + UI.panel('c1_bill.jpg', { x: 660, y: 130, w: 1160, h: 790, rot: 3, kb: 'kb-in', kbd: 6.9, fx: 'slam', at: 0, sfx: 'slam' })
      + UI.tag('几日后', { x: 120, y: 140, rot: -5, cls: 'w', fs: 44, fx: 'pop', at: .3, sfx: 'pop' })
      + UI.cap('几日后，男主角发现：<br>X 女士在计算两人费用时，<br>多算了他<em>十元钱</em>。', { x: 100, y: 230, rot: -2, fx: 'in-l', at: .5, sfx: 'whoosh' })
      + '<div class="receipt" style="left:130px;top:470px;--rot:-4deg" data-fx="drop" data-at="1.8" data-sfx="page">'
      + '<small>AA 账单</small>'
      + '<div class="row"><span>情侣衫（每人）</span><span>¥100</span></div>'
      + '<div class="row"><span>X 女士实收</span><span>¥110</span></div><hr>'
      + '<div class="row big-line"><span>多收</span><span>+¥10</span></div></div>'
      + UI.sfx('¥10', { x: 130, y: 815, fs: 180, sw: 16, rot: -5, cls: 'k', fx: 'slam', at: 2.8, sfx: 'ding' })
      + UI.bub('……多收了<br>我十块？', 'bl', { x: 700, y: 150, cls: 'think', fx: 'pop', at: 3.8, sfx: 'pop' }),
    sfx: UI.typeSfx(0.65, 20, 0.07)
  };

  /* S4 水房：双手占满 */
  var S4 = {
    id: 's4', dur: 6.5, bg: 'white',
    html: UI.bgWhite()
      + UI.panel('c1_water.jpg', { x: 400, y: 130, w: 1420, h: 790, rot: 2, kb: 'kb-l', kbd: 6.4, fx: 'in-r', at: 0, sfx: 'whoosh' })
      + UI.tag('水房', { x: 110, y: 150, rot: -4, fs: 44, fx: 'pop', at: .3, sfx: 'pop' })
      + UI.cap('趁 X 女士和闺蜜<br>一起在水房打水、<br><em>双手占满</em>——', { x: 90, y: 230, rot: -2, fx: 'in-l', at: .5, sfx: 'whoosh' })
      + UI.bub('帮我接一下水壶～', 'br', { x: 420, y: 480, who: 'X 女士', fx: 'pop', at: 1.4, sfx: 'pop' })
      + UI.bub('来了来了！', 'tr', { x: 1120, y: 140, who: '闺蜜', fx: 'pop', at: 1.9, sfx: 'pop' })
      + '<div class="ring" style="--d:300px;left:120px;top:440px" data-fx="pop" data-at="3.0"></div>'
      + '<div class="ring r" style="--d:230px;left:155px;top:475px" data-fx="pop" data-at="2.8"></div>'
      + '<div class="phone" data-t="来电" style="--w:160px;left:140px;top:560px;--rot:-8deg" data-fx="drop" data-at="2.6" data-sfx="ring" data-ok="tiny"></div>'
      + UI.sfx('铃铃铃', { x: 330, y: 700, fs: 130, sw: 14, rot: -10, cls: 'k', fx: 'pop', at: 3.0, sfx: 'ring' }),
    sfx: [[0.2, 'water', { gain: 0.6 }], [3.6, 'ring', { gain: 0.7 }], [4.3, 'ring', { gain: 0.7 }]].concat(UI.typeSfx(0.65, 12, 0.07))
  };

  /* S5 专程来电讨要十元 */
  var S5 = {
    id: 's5', dur: 7.5, bg: 'black', trans: 'cut',
    html: UI.bgBlack()
      + UI.panel('c1_call.jpg', { x: 60, y: 150, w: 840, h: 760, rot: -3, kb: 'kb-in', kbd: 7.4, fx: 'slam', at: 0, sfx: 'slam' })
      + UI.panel('c1_stun.jpg', { x: 1030, y: 160, w: 800, h: 700, rot: 3, kb: 'kb-out', kbd: 7.2, pos: '45% 40%', fx: 'slam', at: .25, sfx: 'slam' })
      + UI.star(830, 400, 250, 250, { cls: 'spin', c: '#e60012', s: '#f4f1ea', fx: 'pop', at: .5, sfx: 'pop' })
      + UI.tag('通话中', { x: 880, y: 500, rot: -6, cls: 'w', fx: 'pop', at: .6, sfx: 'pop' })
      + UI.bub('那十块钱，<br>现在转我。', 'br', { x: 110, y: 610, who: '男主角', fx: 'pop', at: 1.2, sfx: 'pop' })
      + UI.bub('……我在打水。', 'bl', { x: 1500, y: 600, who: 'X 女士', fx: 'pop', at: 2.6, sfx: 'pop' })
      + UI.shout('我手占满啦！', { x: 1250, y: 800, w: 600, h: 180, rot: -4, n: 12, seed: 3, fx: 'pop', at: 3.8, sfx: 'shock' })
      + UI.cap('男主角竟<em>专程打来电话</em>，<br>只为讨要这十元钱。', { x: 90, y: 850, rot: -2, fx: 'in-b', at: .5, sfx: 'whoosh' }),
    sfx: UI.typeSfx(0.65, 16, 0.07)
  };

  /* S6 十元到手 */
  var S6 = {
    id: 's6', dur: 6.5, bg: 'red',
    html: UI.bgRed()
      + UI.star(500, 130, 230, 230, { cls: 'spin', c: '#f4f1ea' })
      + UI.star(1210, 560, 170, 170, { cls: 'spin-r', c: '#0b0b0b', s: '#f4f1ea' })
      + UI.cut('cut_x.png', { x: 60, y: 400, w: 400, cls: 'k', fx: 'in-l', at: .1, sfx: 'whoosh' })
      + UI.cut('cut_hero.png', { x: 1460, y: 300, w: 400, cls: 'w', fx: 'in-r', at: .2, sfx: 'whoosh' })
      + '<div class="coin" style="--d:460px;left:730px;top:250px" data-fx="slam" data-at=".5" data-sfx="ding">¥10</div>'
      + UI.bub('……转你了。', 'tr', { x: 150, y: 200, who: 'X 女士', fx: 'pop', at: 1.6, sfx: 'pop' })
      + UI.bub('收到。', 'tl', { x: 1540, y: 150, who: '男主角', fx: 'pop', at: 2.6, sfx: 'pop' })
      + UI.big('十元，<em>到手</em>。', { x: 600, y: 760, fs: 170, rot: -4, fx: 'slam', at: 3.2, sfx: 'stamp' }),
    sfx: [[3.3, 'sparkle', { gain: 0.7 }]]
  };

  P5.define('c1', {
    kind: 'case', no: '01', title: '情侣衫事件', music: 'case1',
    scenes: UI.intro({
      no: '01', title: '情侣衫事件', en: 'THE COUPLE TEE INCIDENT', img: 'c1_store.jpg',
      to: 'X 女士', body: '多算的<b>十元</b>，<br>今晚如数奉还。', sign: '— 小气怪盗团', mission: 'TAKE YOUR ¥10'
    }).concat([S1, S2, S3, S4, S5, S6], [UI.outro({ result: '十元，到手。', verdict: '浪漫值 −100，小气值 +100。' })])
  });
})();
