/* 神脉：神系切换 + 检索 + 逐阶展开 */
(function () {
  var DATA = window.TT_LINEAGES || [];
  var SYS = { olympus: '奥林匹斯' };
  var state = { sys: 'olympus', q: '' };

  var grid = document.getElementById('grid');
  var sysBar = document.getElementById('sysBar');
  var count = document.getElementById('count');
  var q = document.getElementById('q');

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /* 神系按钮 */
  var nOl = DATA.filter(function (d) { return d.sys === 'olympus'; }).length;
  var sysList = [['olympus', nOl]];
  if (sysList.length > 1) {
    sysList.forEach(function (p) {
      var b = document.createElement('button');
      b.className = 'chip'; b.type = 'button'; b.dataset.sys = p[0];
      b.innerHTML = SYS[p[0]] + '<span class="n">' + p[1] + '</span>';
      b.onclick = function () { state.sys = p[0]; paint(); };
      sysBar.appendChild(b);
    });
  } else {
    var tag = document.createElement('span');
    tag.className = 'sys-label';
    tag.textContent = SYS[sysList[0][0]] + '神系　' + sysList[0][1] + ' 条';
    sysBar.appendChild(tag);
  }

  q.addEventListener('input', function () { state.q = q.value.trim(); paint(); });

  function tierBlock(t) {
    var lines = t.lines.map(function (l) {
      var cls = /^(被动|主动)[:：]$/.test(l) ? ' class="lbl"' : '';
      return '<p' + cls + '>' + esc(l) + '</p>';
    }).join('');
    return '<details class="tier-item"><summary><span class="sig">神阶' +
      '零一二三四五六七八九'[t.tier] + '</span><span class="tn">' + esc(t.name) +
      '</span><span class="arrow">›</span></summary><div class="tier-body">' + lines + '</div></details>';
  }

  function paint() {
    [].forEach.call(sysBar.children, function (b) {
      b.classList.toggle('on', b.dataset.sys === state.sys);
    });
    var needle = state.q.toLowerCase();
    var shown = 0, html = '';
    DATA.forEach(function (d) {
      if (d.sys !== state.sys) return;
      var hay = d.name + ' ' + d.motto + ' ' + d.tiers.map(function (t) {
        return t.title + ' ' + t.lines.join(' ');
      }).join(' ');
      if (needle && hay.toLowerCase().indexOf(needle) < 0) return;
      shown++;

      var tiers = d.tiers.slice().sort(function (a, b) { return b.tier - a.tier; }).map(tierBlock).join('');
      var extras = d.extras.length
        ? '<details class="tier-item"><summary><span class="tn" style="color:var(--bronze)">登神仪式 · 神话形态 · 神域</span>' +
          '<span class="arrow">›</span></summary><div class="tier-body">' +
          d.extras.map(function (e) { return '<p class="extra">' + esc(e) + '</p>'; }).join('') +
          '</div></details>'
        : '';
      var motto = d.motto ? '<p class="motto">' + esc(d.motto) + '</p>' : '';
      var adj = (d.adj && d.adj.length)
        ? '<p class="adj">相邻神脉：' + d.adj.map(function (n) {
            return '<a href="sheet.html?lineage=' + encodeURIComponent(d.name) + '&tier=4&switch=' + encodeURIComponent(n) + '">' + esc(n) + '</a>';
          }).join('、') + '<span class="adj-n">神阶四起可转脉</span></p>'
        : '<p class="adj muted">相邻神脉：原文未列出，由引导者裁定</p>';

      html += '<article class="lineage"><header><h3>' + esc(d.name) + '</h3>' +
        '<span class="tagx">' + SYS[d.sys] + '</span></header>' + motto + adj +
        '<div class="body">' + tiers + extras + '</div>' +
        '<footer><a class="btn" href="sheet.html?lineage=' + encodeURIComponent(d.name) +
        '&tier=9">带入制卡</a><a class="btn ghost" href="spells.html">对照法表</a></footer></article>';
    });
    count.textContent = shown + ' 条神脉';
    grid.innerHTML = html || '<p class="domain-note">没有匹配的神脉，换个关键词试试。</p>';
  }

  paint();
})();
