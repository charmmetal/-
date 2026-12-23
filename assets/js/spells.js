/* 法表：领域筛选 + 神阶筛选 + 关键词检索 */
(function () {
  var DATA = window.TT_SPELLS || [];
  var TIERS = ['神阶八', '神阶七', '神阶六', '神阶五', '神阶四', '神阶三'];
  var state = { dom: 'all', tier: 'all', q: '' };

  var domBar = document.getElementById('domainBar');
  var tierBar = document.getElementById('tierBar');
  var list = document.getElementById('list');
  var count = document.getElementById('count');
  var q = document.getElementById('q');

  function total() {
    var n = 0;
    DATA.forEach(function (d) { TIERS.forEach(function (t) { n += (d.tiers[t] || []).length; }); });
    return n;
  }

  /* 领域按钮 */
  var allBtn = document.createElement('button');
  allBtn.className = 'chip';
  allBtn.type = 'button';
  allBtn.innerHTML = '全部领域<span class="n">' + total() + '</span>';
  allBtn.onclick = function () { state.dom = 'all'; paint(); };
  domBar.appendChild(allBtn);
  DATA.forEach(function (d, i) {
    var n = 0; TIERS.forEach(function (t) { n += (d.tiers[t] || []).length; });
    var b = document.createElement('button');
    b.className = 'chip'; b.type = 'button'; b.dataset.dom = d.name;
    b.innerHTML = d.name + '<span class="n">' + n + '</span>';
    b.onclick = function () { state.dom = d.name; paint(); };
    domBar.appendChild(b);
  });

  /* 神阶按钮 */
  var tAll = document.createElement('button');
  tAll.className = 'chip'; tAll.type = 'button'; tAll.dataset.tier = 'all';
  tAll.textContent = '全部神阶';
  tAll.onclick = function () { state.tier = 'all'; paint(); };
  tierBar.appendChild(tAll);
  TIERS.forEach(function (t) {
    var b = document.createElement('button');
    b.className = 'chip'; b.type = 'button'; b.dataset.tier = t;
    b.textContent = t;
    b.onclick = function () { state.tier = t; paint(); };
    tierBar.appendChild(b);
  });

  q.addEventListener('input', function () {
    state.q = q.value.trim();
    paint();
  });

  function mark(text, needle) {
    if (!needle) return escapeHtml(text);
    var i = text.toLowerCase().indexOf(needle.toLowerCase());
    if (i < 0) return escapeHtml(text);
    return escapeHtml(text.slice(0, i)) + '<mark>' + escapeHtml(text.slice(i, i + needle.length)) + '</mark>' +
      escapeHtml(text.slice(i + needle.length));
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function paint() {
    /* 按钮态 */
    [].forEach.call(domBar.children, function (b) {
      var name = b.dataset.dom || 'all';
      b.classList.toggle('on', name === state.dom);
    });
    [].forEach.call(tierBar.children, function (b) {
      b.classList.toggle('on', b.dataset.tier === state.tier);
    });

    var needle = state.q, shown = 0, html = '';
    DATA.forEach(function (d) {
      if (state.dom !== 'all' && d.name !== state.dom) return;
      var groups = '';
      TIERS.forEach(function (t) {
        if (state.tier !== 'all' && state.tier !== t) return;
        var items = (d.tiers[t] || []).filter(function (s) {
          return !needle || (s.name + s.text).toLowerCase().indexOf(needle.toLowerCase()) >= 0;
        });
        if (!items.length) return;
        shown += items.length;
        groups += '<div class="spell-group"><h3>' + t + '<small>' + items.length + ' 条</small></h3>';
        items.forEach(function (s) {
          groups += '<div class="spell"><div><div class="nm">' + mark(s.name, needle) +
            '</div><div class="tier">' + d.name + '　' + t + '</div></div>' +
            '<div class="tx">' + mark(s.text, needle) + '</div></div>';
        });
        groups += '</div>';
      });
      if (groups) html += groups;
    });

    count.textContent = shown ? '命中 ' + shown + ' 条' : '没有符合条件的条目';
    list.innerHTML = html || '<p class="domain-note">换一个关键词，或放宽领域与神阶筛选。</p>';
  }

  paint();
})();
