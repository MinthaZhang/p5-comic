/* ============================================================
   CASE 07 腹黑事件 —— 穿鞋上床 · 油汤泼床
   ============================================================ */
(function () {
  'use strict';
  var P5 = window.P5, UI = window.UI;

  /* 证物特写：一根卷曲的毛发（纯 SVG 绘制） */
  var HAIR = '<div class="panel" style="left:90px;top:150px;width:420px;height:400px;--rot:-4deg" data-fx="pop" data-at=".4" data-sfx="pop">'
    + '<div class="panel-in"><svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMid meet" style="position:absolute;inset:0;width:100%;height:100%">'
    + '<rect x="-200" y="-200" width="800" height="800" fill="#f4f1ea"/>'
    + '<circle cx="200" cy="215" r="150" fill="none" stroke="#e60012" stroke-width="9" stroke-dasharray="22 14"/>'
    + '<path d="M205 318 C118 318 96 232 152 196 C206 162 276 204 258 258 C244 300 180 300 168 262 C158 232 190 206 214 222 C232 234 226 262 206 262" fill="none" stroke="#0b0b0b" stroke-width="11" stroke-linecap="round"/>'
    + '</svg></div></div>';

  /* S1 看室友不顺眼 */
  var S1 = {
    id: 's1', dur: 6.5, bg: 'red',
    html: UI.bgRed()
      + UI.panel('c7_roommates.jpg', { x: 70, y: 130, w: 1300, h: 760, rot: -2, kb: 'kb-in', kbd: 6.4, fx: 'slam', at: 0, sfx: 'slam' })
      + UI.tag('宿舍', { x: 120, y: 150, rot: -4, cls: 'w', fs: 40, fx: 'pop', at: .45, sfx: 'pop' })
      + UI.bub('哈哈哈哈！', 'tl', { x: 930, y: 140, who: '室友们', fx: 'pop', at: 1.0, sfx: 'pop' })
      + UI.bub('……吵死了。', 'br', { x: 480, y: 150, cls: 'think', fx: 'pop', at: 1.7, sfx: 'pop' })
      + UI.tag('室友甲', { x: 690, y: 545, rot: -3, cls: 'w', fs: 32, fx: 'pop', at: 2.5, sfx: 'pop' })
      + UI.tag('室友乙', { x: 990, y: 525, rot: 3, cls: 'w', fs: 32, fx: 'pop', at: 2.8, sfx: 'pop' })
      + UI.cap('平时，男主角就看<br>这两位室友<em>不顺眼</em>。', { x: 110, y: 850, rot: -2, fx: 'in-b', at: .6, sfx: 'whoosh' }),
    sfx: UI.typeSfx(0.75, 14, 0.07)
  };

  /* S2 两人去上课 */
  var S2 = {
    id: 's2', dur: 5.5, bg: 'black',
    html: UI.bgBlack()
      + UI.panel('hero.jpg', { x: 90, y: 130, w: 1150, h: 780, rot: -2, kb: 'kb-out', kbd: 5.4, fx: 'in-l', at: 0, sfx: 'whoosh' })
      + UI.sfx('……', { x: 1290, y: 170, fs: 180, sw: 16, rot: -6, cls: 'red', fx: 'fade', at: .8, sfx: 'tick' })
      + UI.tag('两位室友：上课中', { x: 1300, y: 470, rot: 3, cls: 'w', fs: 38, fx: 'pop', at: 1.4, sfx: 'pop' })
      + UI.bub('……机会来了。', 'bl', { x: 1310, y: 600, who: '男主角', cls: 'k', fx: 'pop', at: 2.6, sfx: 'evil' })
      + UI.cap('这天，<em>两人去上课了</em>。', { x: 110, y: 860, rot: -2, fx: 'in-b', at: .4, sfx: 'whoosh' }),
    sfx: UI.typeSfx(0.55, 9, 0.07)
  };

  /* S3 穿鞋踩床 */
  var S3 = {
    id: 's3', dur: 7.5, bg: 'white',
    html: UI.bgWhite()
      + UI.panel('c7_shoes.jpg', { x: 110, y: 120, w: 1150, h: 800, rot: -3, kb: 'kb-in', kbd: 7.4, pos: '60% 60%', fx: 'slam', at: 0, sfx: 'slam' })
      + UI.sfx('啪', { x: 1350, y: 150, fs: 170, sw: 16, rot: -8, fx: 'slam', at: .7, sfx: 'step' })
      + UI.sfx('啪', { x: 1580, y: 380, fs: 150, sw: 14, rot: 6, fx: 'slam', at: 1.2, sfx: 'step' })
      + UI.sfx('啪', { x: 1400, y: 590, fs: 190, sw: 16, rot: -4, fx: 'slam', at: 1.7, sfx: 'step' })
      + UI.bub('……嗯，<br>床挺软。', 'bl', { x: 1330, y: 800, who: '男主角', cls: 'k', fx: 'pop', at: 2.8, sfx: 'pop' })
      + UI.cap('男主角偷偷<em>穿鞋</em>登上一位室友的床，<br>踩踏留下<em>脚印</em>——', { x: 110, y: 850, rot: -2, fx: 'in-b', at: .5, sfx: 'whoosh' }),
    sfx: UI.typeSfx(0.65, 22, 0.07)
  };

  /* S4 毛发 + 油汤 */
  var S4 = {
    id: 's4', dur: 7.5, bg: 'red',
    html: UI.bgRed({ c1: 'rgba(11,11,11,.85)' })
      + UI.panel('c7_soup.jpg', { x: 560, y: 130, w: 1260, h: 780, rot: 3, kb: 'kb-in', kbd: 6.2, fx: 'slam', at: 1.1, sfx: 'slam' })
      + HAIR
      + UI.bub('……还有这个。', 'br', { x: 130, y: 650, who: '男主角', cls: 'k', fx: 'pop', at: .8, sfx: 'pop' })
      + UI.tag('证物：卷曲的毛发', { x: 110, y: 575, rot: -3, cls: 'r', fs: 34, fx: 'pop', at: 1.4, sfx: 'pop' })
      + UI.sfx('哗啦！', { x: 1330, y: 150, fs: 170, sw: 16, rot: 5, fx: 'slam', at: 2.4, sfx: 'splash' })
      + UI.cap('随后，又<em>故意</em>将饭食<em>油汤</em>，<br>泼洒在另一位室友的床上。', { x: 110, y: 850, rot: -2, fx: 'in-b', at: 2.0, sfx: 'whoosh' }),
    sfx: UI.typeSfx(2.15, 20, 0.07)
  };

  /* S5 室友回来了 */
  var S5 = {
    id: 's5', dur: 6.0, bg: 'black', trans: 'cut',
    html: UI.bgBlack()
      + UI.panel('c7_shock.jpg', { x: 70, y: 130, w: 1300, h: 760, rot: -2, kb: 'kb-in', kbd: 5.9, fx: 'slam', at: 0, sfx: 'shock' })
      + UI.shout('我的床——！', { x: 90, y: 600, w: 620, h: 230, rot: -5, n: 14, seed: 7, fx: 'slam', at: .9, sfx: 'shock' })
      + UI.shout('谁干的？！', { x: 1180, y: 140, w: 560, h: 220, rot: 5, n: 13, seed: 11, cls: 'r', fx: 'slam', at: 1.6, sfx: 'hit' })
      + UI.cap('室友<em>回来了</em>。', { x: 110, y: 860, rot: -2, fx: 'in-b', at: .4, sfx: 'whoosh' }),
    sfx: UI.typeSfx(0.55, 6, 0.07)
  };

  /* S6 吹口哨：腹黑，完成 */
  var S6 = {
    id: 's6', dur: 7.0, bg: 'white',
    html: UI.bgWhite()
      + UI.panel('c7_whistle.jpg', { x: 620, y: 110, w: 1100, h: 820, rot: 3, kb: 'kb-in', kbd: 6.9, pos: '50% 30%', fx: 'slam', at: 0, sfx: 'slam' })
      + UI.sfx('口哨～', { x: 110, y: 150, fs: 150, sw: 14, rot: -6, cls: 'red', fx: 'pop', at: .6, sfx: 'sparkle' })
      + UI.bub('不是我，<br>我一直在<em>睡觉</em>。', 'br', { x: 250, y: 420, who: '男主角', fx: 'pop', at: 1.5, sfx: 'pop' })
      + UI.cap('男主角吹着口哨，<br>一脸<em>无辜</em>。', { x: 110, y: 650, rot: -2, fx: 'in-b', at: .5, sfx: 'whoosh' })
      + UI.big('腹黑，<em>完成</em>。', { x: 640, y: 820, fs: 140, rot: -4, fx: 'slam', at: 3.0, sfx: 'stamp' }),
    sfx: UI.typeSfx(0.65, 11, 0.07)
  };

  P5.define('c7', {
    kind: 'case', no: '07', title: '腹黑事件', music: 'case7',
    scenes: UI.intro({
      no: '07', title: '腹黑事件', en: 'THE DORM ROOM INCIDENT', img: 'c7_shoes.jpg',
      to: '两位室友', body: '你们的<b>床铺</b>，<br>我替你们重新装修了。', sign: '— 小气怪盗团', mission: 'SHOES ON THE BED'
    }).concat([S1, S2, S3, S4, S5, S6], [UI.outro({ result: '腹黑，完成。', verdict: '室友怒气 +200，伪装 +100。' })])
  });
})();
