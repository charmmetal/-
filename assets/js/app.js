/* 全站通用脚本：导航、目录高亮、提示条 */
(function () {
  var btn = document.getElementById('menuBtn');
  var nav = document.getElementById('nav');
  if (btn && nav) {
    btn.addEventListener('click', function () {
      nav.classList.toggle('open');
    });
  }

  /* 规则书目录：滚动时高亮当前章节 */
  var toc = document.getElementById('toc');
  if (toc) {
    var links = [].slice.call(toc.querySelectorAll('a'));
    var targets = links.map(function (a) {
      return document.getElementById(a.getAttribute('href').slice(1));
    }).filter(Boolean);
    var ticking = false;
    function sync() {
      var y = window.scrollY + 120, cur = null;
      targets.forEach(function (t) {
        if (t.offsetTop <= y) cur = t;
      });
      links.forEach(function (a) {
        a.classList.toggle('on', !!cur && a.getAttribute('href') === '#' + cur.id);
      });
      ticking = false;
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(sync); }
    }, { passive: true });
    sync();
  }
})();

/* 轻提示 */
function toast(msg) {
  var el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(function () { el.classList.remove('show'); }, 2200);
}
