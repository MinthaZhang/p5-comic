# -*- coding: utf-8 -*-
"""Generate tools/flow_test.html from index.html (paths rewritten, main.js replaced by a flow test)."""
import io, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
src = io.open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()

src = src.replace('href="css/', 'href="../css/').replace('src="js/', 'src="../js/')
# drop main.js (it would boot the app itself)
src = re.sub(r'\s*<script src="\.\./js/main\.js"></script>', "", src)

TEST = u"""
<pre id="out" style="position:fixed;left:0;top:0;z-index:99999;background:#fff;color:#000;font:12px/1.3 monospace;white-space:pre">RUNNING</pre>
<script>
(function () {
  var out = document.getElementById('out'), log = [];
  function L(s) { log.push(s); }
  function st() { return P5.cur.id + '#' + P5.idx + '/' + P5.cur.scenes.length; }
  function key(k) { (document.body || document).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); }
  function hud() { return document.getElementById('hud').hidden ? 'hudOff' : 'hudOn'; }
  function run() {
    try {
      L('screens=' + Object.keys(P5.screens).join(','));
      P5.title(); L('start ' + st() + ' ' + hud());
      // 1) title -> Enter -> menu -> ArrowDown -> Enter  (keyboard path)
      key('Enter'); L('title+Enter ' + st() + ' ' + hud());
      key('ArrowDown'); key('Enter'); L('menu+Down+Enter ' + st() + ' ' + hud());
      // 2) single case to the end -> menu
      var g = 0;
      while (P5.cur.kind === 'case' && g++ < 40) { P5.next(); L('  next ' + st() + ' ' + hud()); }
      L('after single case -> ' + st());
      // 3) prev / prev at scene 0
      P5.play('c7'); P5.next(); P5.next(); L('c7 ' + st());
      P5.prev(); L('prev ' + st()); P5.prev(); L('prev ' + st()); P5.prev(); L('prev@0 ' + st());
      // 4) ALL: c1 > c2 > c7 > finale
      P5.play('all'); L('play all ' + st());
      var seq = [], g2 = 0;
      while (g2++ < 90) {
        var id = P5.cur.id;
        if (seq[seq.length - 1] !== id) seq.push(id);
        if (id === 'finale') break;
        P5.next();
      }
      L('all seq=' + seq.join('>') + ' end=' + st() + ' ' + hud());
      // 5) finale -> title -> menu via keyboard
      key('Enter'); L('finale+Enter ' + st());
      key('Enter'); L('title+Enter ' + st());
      // 6) Esc from a case -> menu, queue must be cleared
      P5.play('all'); key('Escape'); L('all+Esc ' + st());
      P5.next(); L('menu+next ' + st());
      L('DONE');
    } catch (e) { L('EXC ' + e.message + ' @ ' + String(e.stack || '').split('\\n')[1]); }
    out.textContent = log.join('\\n');
    document.title = 'FLOW DONE';
  }
  if (document.readyState === 'complete') run(); else window.addEventListener('load', run);
})();
</script>
</body>"""

pos = src.rindex("</body>")
src = src[:pos] + TEST + "\n</html>\n"
io.open(os.path.join(HERE, "flow_test.html"), "w", encoding="utf-8").write(src)
print("written", os.path.join(HERE, "flow_test.html"), len(src))
