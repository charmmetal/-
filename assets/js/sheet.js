/* =========================================================
   《通天》角色制卡
   半自动结算 + JSON 存档导入导出 + PNG 竖版卡面导出
   ========================================================= */
(function () {
  'use strict';

  var L = window.TT_LINEAGES || [];
  var CN = '零一二三四五六七八九';
  var BASE_DEF = { 9: 5, 8: 4, 7: 3, 6: 0, 5: 0, 4: 0, 3: 0, 2: 0, 1: 0, 0: 0 };
  var STR_CAP = { 9: 18, 8: 18, 7: 20, 6: 24, 5: 28 };
  /* 力量 → 近战伤害加成：[下限, 骰数, 骰面, 固定] */
  var MELEE = [
    [0, -1, 4, -2], [8, -1, 4, 0], [10, 0, 0, 0], [12, 0, 0, 1], [13, 1, 2, 0],
    [14, 1, 3, 0], [16, 1, 3, 1], [17, 1, 3, 2], [18, 1, 4, 2], [20, 1, 4, 3],
    [22, 1, 6, 3], [24, 1, 6, 4], [26, 2, 4, 6], [28, 2, 4, 8]
  ];
  var PROFS = [
    ['初学乍练', '0 / 5', -4, -2], ['初窥门径', '0 / 10', -2, -1], ['略有小成', '0 / 20', 0, 0],
    ['登堂入室', '0 / 30', 1, 0], ['融会贯通', '0 / 50', 1, 1], ['炉火纯青', '0 / 80', 2, 1],
    ['登峰造极', '0 / 120', 2, 2], ['返璞归真', '—', 3, 3]
  ];
  var SKILLS = ['医学', '机械', '神秘学', '历史', '博物', '导航', '侦查', '隐匿', '格斗', '射击', '说服', '欺瞒', '野外生存'];
  var SLEVELS = [['一无所知', 0], ['似懂非懂', 1], ['略有小成', 2], ['驾轻就熟', 3], ['博学多才', 4], ['超群绝艳', 5]];
  var ATTRS = [['str', '力量'], ['dex', '敏捷'], ['con', '体质'], ['int', '智力'], ['per', '感知'], ['cha', '魅力'], ['luk', '幸运']];
  var ARMOR_PARTS = ['头部', '胸背部', '臂部 1', '臂部 2', '腿部 1', '腿部 2'];

  /* ---------------- 基础工具 ---------------- */
  function $(id) { return document.getElementById(id); }
  function num(id, d) { var v = parseFloat($(id).value); return isFinite(v) ? v : (d || 0); }
  function str(id) { return ($(id).value || '').trim(); }
  function adj(v) { return Math.floor((v - 10) / 2); }
  function sgn(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n); }
  function attrName(k) { for (var i = 0; i < ATTRS.length; i++) if (ATTRS[i][0] === k) return ATTRS[i][1]; return k; }
  function attrVal(k) { return num('a' + k.charAt(0).toUpperCase() + k.slice(1), 10); }

  function melee(tier, str_) {
    var cap = STR_CAP[tier] != null ? STR_CAP[tier] : 99;
    var use = Math.min(str_, cap);
    var e = MELEE[0];
    for (var i = 0; i < MELEE.length; i++) if (use >= MELEE[i][0]) e = MELEE[i];
    var n = e[1], d = e[2], f = e[3], excess = Math.max(0, str_ - cap);
    if (excess > 0 && n !== 0) {
      var reduce = Math.min(excess, Math.max(0, d - 1));
      d -= reduce;
      var rest = excess - reduce;
      if (rest > 0) f += (n >= 0 ? 1 : -1) * rest;
    }
    return { n: n, d: d, f: f, cap: cap, excess: excess };
  }
  function diceText(o) {
    var s = '';
    if (o.n === 1) s = '1d' + o.d;
    else if (o.n === -1) s = '−1d' + o.d;
    else if (o.n) s = o.n + 'd' + o.d;
    if (o.f) s += (s ? (o.f > 0 ? '+' : '−') : (o.f < 0 ? '−' : '')) + Math.abs(o.f);
    return s || '0';
  }
  function diceMean(o) { return o.n * (o.d + 1) / 2 + o.f; }

  /* 解析 “1d6+2” / “2d4” / “+3” */
  function parseDice(t) {
    t = String(t || '').replace(/−/g, '-').replace(/\s/g, '').toLowerCase();
    var m = t.match(/^([+-]?\d*)d(\d+)([+-]\d+)?$/);
    if (m) {
      var n = m[1] === '' ? 1 : (m[1] === '-' ? -1 : (m[1] === '+' ? 1 : parseInt(m[1], 10)));
      return { n: n, d: parseInt(m[2], 10), f: m[3] ? parseInt(m[3], 10) : 0 };
    }
    var m2 = t.match(/^([+-]?\d+)$/);
    if (m2) return { n: 0, d: 0, f: parseInt(m2[1], 10) };
    return { n: 0, d: 0, f: 0 };
  }

  /* ---------------- 下拉与行 ---------------- */
  var sel = $('bLineage');
  var groups = { olympus: '奥林匹斯神系' };
  Object.keys(groups).forEach(function (k) {
    var og = document.createElement('optgroup');
    og.label = groups[k];
    L.filter(function (d) { return d.sys === k; }).forEach(function (d) {
      var o = document.createElement('option');
      o.value = d.name; o.textContent = d.name;
      og.appendChild(o);
    });
    sel.appendChild(og);
  });

  var tierSel = $('bTier');
  for (var t = 9; t >= 0; t--) {
    var o = document.createElement('option');
    o.value = t; o.textContent = '神阶' + CN[t];
    tierSel.appendChild(o);
  }

  function rowInput(id, val, type) {
    return '<input id="' + id + '" type="' + (type || 'text') + '" value="' + (val == null ? '' : val) + '">';
  }

  /* 护甲行 */
  var armorBody = $('armorBody');
  armorBody.innerHTML = ARMOR_PARTS.map(function (p, i) {
    return '<tr><td>' + p + '</td>' +
      '<td>' + rowInput('ar' + i + '_name', '') + '</td>' +
      '<td>' + rowInput('ar' + i + '_phys', 0, 'number') + '</td>' +
      '<td>' + rowInput('ar' + i + '_mag', 0, 'number') + '</td>' +
      '<td>' + rowInput('ar' + i + '_spi', 0, 'number') + '</td>' +
      '<td>' + rowInput('ar' + i + '_hit', 0, 'number') + '</td>' +
      '<td>' + rowInput('ar' + i + '_dmg', 0, 'number') + '</td></tr>';
  }).join('');

  /* 武器行 */
  var weaponBody = $('weaponBody');
  var weaponSlots = ['主手', '副手'];
  weaponBody.innerHTML = weaponSlots.map(function (s, i) {
    var attrOpts = ATTRS.filter(function (a) { return a[0] !== 'luk'; }).map(function (a) {
      return '<option value="' + a[0] + '"' + (a[0] === (i === 0 ? 'str' : 'dex') ? ' selected' : '') + '>' + a[1] + '</option>';
    }).join('');
    var profOpts = PROFS.map(function (p, k) {
      return '<option value="' + k + '"' + (k === 0 ? ' selected' : '') + '>' + p[0] + '</option>';
    }).join('');
    var typeOpts = ['近战', '远程', '法术'].map(function (x) {
      return '<option value="' + x + '"' + ((i === 0 && x === '近战') || (i === 1 && x === '远程') ? ' selected' : '') + '>' + x + '</option>';
    }).join('');
    return '<tr><td>' + s + '</td>' +
      '<td>' + rowInput('wp' + i + '_name', '') + '</td>' +
      '<td>' + rowInput('wp' + i + '_base', '1d6') + '</td>' +
      '<td><select id="wp' + i + '_attr">' + attrOpts + '</select></td>' +
      '<td>' + rowInput('wp' + i + '_hit', 0, 'number') + '</td>' +
      '<td>' + rowInput('wp' + i + '_dmg', 0, 'number') + '</td>' +
      '<td><select id="wp' + i + '_type">' + typeOpts + '</select></td>' +
      '<td><select id="wp' + i + '_prof">' + profOpts + '</select></td>' +
      '<td class="sum" id="wp' + i + '_hitOut">—</td>' +
      '<td class="sum" id="wp' + i + '_dmgOut">—</td></tr>';
  }).join('');

  /* 学识行 */
  var skillBody = $('skillBody');
  skillBody.innerHTML = SKILLS.map(function (s, i) {
    return '<tr><td>' + s + '</td><td><select id="sk' + i + '">' +
      SLEVELS.map(function (l) { return '<option value="' + l[1] + '">' + l[0] + '</option>'; }).join('') +
      '</select></td><td class="c" id="sk' + i + '_out">+0</td></tr>';
  }).join('');

  /* 神遗器 / 饰品 */
  var relicBody = $('relicBody');
  relicBody.innerHTML = [0, 1].map(function (i) {
    return '<tr><td class="c">' + (i + 1) + '</td><td>' + rowInput('rl' + i + '_name', '') + '</td>' +
      '<td>' + rowInput('rl' + i + '_pow', '') + '</td><td>' + rowInput('rl' + i + '_curse', '') + '</td></tr>';
  }).join('');
  var trinketBody = $('trinketBody');
  trinketBody.innerHTML = [0, 1, 2, 3].map(function (i) {
    return '<tr><td class="c">' + (i + 1) + '</td><td>' + rowInput('tk' + i + '_name', '') + '</td>' +
      '<td>' + rowInput('tk' + i + '_eff', '') + '</td><td>' + rowInput('tk' + i + '_curse', '') + '</td></tr>';
  }).join('');

  /* ---------------- 结算 ---------------- */
  function armorVal(i, k) { return num('ar' + i + '_' + k, 0); }
  function sumCap(k) {
    var vals = [];
    for (var i = 0; i < 6; i++) { var v = armorVal(i, k); if (v) vals.push(v); }
    if ($('armorCap').checked) { vals.sort(function (a, b) { return b - a; }); vals = vals.slice(0, 3); }
    return vals.reduce(function (a, b) { return a + b; }, 0);
  }
  function sumAll(k) {
    var s = 0;
    for (var i = 0; i < 6; i++) s += armorVal(i, k);
    return s;
  }

  function card() {
    var tier = parseInt(tierSel.value, 10);
    var sig = 11 - tier;
    var base = { str: num('aStr', 10), dex: num('aDex', 10), con: num('aCon', 10), int: num('aInt', 10), per: num('aPer', 10), cha: num('aCha', 10), luk: num('aLuk', 10) };
    var g = lineageMods();
    var useGain = $('useGain').checked;
    var A = {}, gain = {};
    ATTR_KEYS.forEach(function (k) {
      gain[k] = useGain ? (g.attr[k] || 0) : 0;
      A[k] = base[k] + gain[k];
    });
    var baseDef = BASE_DEF[tier];
    var aPhys = sumCap('phys'), aMag = sumCap('mag'), aSpi = sumCap('spi');
    var hpBonus = g.hpFlat + g.hpPs * sig;
    var hp = A.con + Math.max(A.con - 10, 0) + num('xHp', 0) + hpBonus;
    var powAttr = g.pow ? g.pow.attr : $('pAttr').value;
    var mult = g.pow ? g.pow.mult : num('pMult', 1);
    var perSig = g.pow ? true : $('pPerSigma').checked;
    var power = mult > 0 ? Math.round(A[powAttr] * mult * (perSig ? sig : 1) + num('pFixed', 0)) : 0;
    if (g.powDouble) power *= 2;
    var locked = num('pLocked', 0);
    var mAttr = g.melee ? g.melee.attr : 'str';
    var mVal = A[mAttr] + (g.melee ? g.melee.off : 0);
    var ml = melee(tier, mVal);
    if (g.meleePs) ml.f += g.meleePs * sig;
    var dattr = { phys: g.defSub.phys || 'dex', mag: g.defSub.mag || 'con', spi: g.defSub.spi || 'per' };
    var move = num('xMove', 6) + g.moveFlat + g.movePs * sig;
    var d = {
      tier: tier, sig: sig, A: A, base: base, gain: gain, mods: g, useGain: useGain,
      baseDef: baseDef, hpBonus: hpBonus, move: move, dattr: dattr, mAttr: mAttr, mVal: mVal,
      hp: hp, power: power, locked: locked, usable: power - locked,
      phys: baseDef + aPhys + adj(A[dattr.phys]) + num('dPPhys', 0) + g.defFlat.phys + g.defPs.phys * sig,
      mag: baseDef + aMag + adj(A[dattr.mag]) + num('dPMag', 0) + g.defFlat.mag + g.defPs.mag * sig,
      spi: baseDef + aSpi + adj(A[dattr.spi]) + num('dPSpi', 0) + g.defFlat.spi + g.defPs.spi * sig,
      aPhys: aPhys, aMag: aMag, aSpi: aSpi,
      aHit: sumAll('hit'), aDmg: sumAll('dmg'),
      melee: ml, meleeText: diceText(ml), meleeMean: diceMean(ml),
      san: A.per * 2 + A.int * 2,
      charm: {
        nonCombat: Math.floor(A.cha / 5),
        combat: Math.floor(A.cha / 10),
        high: A.cha >= 20,
        token: Math.max(0, Math.min(15, Math.ceil(A.cha - 10)))
      },
      powerFrom: mult > 0
        ? attrName(powAttr) + '×' + mult + (perSig ? '×Σ' : '') + (num('pFixed', 0) ? sgn(num('pFixed', 0)) : '') +
          (g.powDouble ? '，神性翻倍' : '') + (g.pow ? '（本脉条文）' : '（手填）')
        : '本脉条文未给出神力公式，按规则为 0，可手填系数'
    };
    d.weapons = [0, 1].map(function (i) {
      var k = parseInt($('wp' + i + '_prof').value, 10) || 0;
      var dice = parseDice($('wp' + i + '_base').value);
      var attr = $('wp' + i + '_attr').value;
      var type = $('wp' + i + '_type').value;
      var hitBonus = adj(A[attr]) + PROFS[k][2] + num('wp' + i + '_hit', 0);
      var dmgBonus = PROFS[k][3] + num('wp' + i + '_dmg', 0) + (type === '近战' ? ml.f : 0);
      var mean = diceMean(dice) + dmgBonus + (type === '近战' ? ml.n * (ml.d + 1) / 2 : 0);
      return {
        slot: weaponSlots[i], name: str('wp' + i + '_name'), base: str('wp' + i + '_base'),
        attr: attrName(attr), type: type, prof: PROFS[k][0], hit: hitBonus, mean: mean,
        dice: dice, dmgBonus: dmgBonus
      };
    });
    return d;
  }

  function paint() {
    var d = card();
    var cap = function (k) { return k.charAt(0).toUpperCase() + k.slice(1); };
    var gainBits = [];
    ATTR_KEYS.forEach(function (k) {
      $('a' + cap(k) + 'M').textContent = '调整 ' + sgn(adj(d.A[k]));
      var gEl = $('a' + cap(k) + 'G');
      var gv = d.gain[k] || 0;
      gEl.textContent = '总 ' + d.A[k] + (gv ? '（+' + gv + '）' : '');
      gEl.classList.toggle('on', !!gv);
      if (gv) gainBits.push(attrName(k) + '+' + gv);
    });
    $('dGain').textContent = gainBits.length ? gainBits.join('　') : '无';
    $('dMove').textContent = d.move;
    $('dMoveN').textContent = '基础 ' + num('xMove', 6) + (d.mods.moveFlat || d.mods.movePs ? ' ＋ 神脉 ' + [d.mods.moveFlat ? d.mods.moveFlat : '', d.mods.movePs ? d.mods.movePs + 'Σ' : ''].filter(Boolean).join('＋') : '');
    $('dHpN').textContent = '体质 ' + d.A.con + (d.A.con > 10 ? ' ＋ 体质−10 的 ' + (d.A.con - 10) : '') + (num('xHp', 0) ? ' ＋ 额外 ' + num('xHp', 0) : '') + (d.hpBonus ? ' ＋ 神脉 ' + d.hpBonus : '');
    ['phys', 'mag', 'spi'].forEach(function (k) {
      var el = $('d' + cap(k) + 'N');
      if (!el) return;
      var src = attrName(d.dattr[k]) + ' ' + sgn(adj(d.A[d.dattr[k]]));
      var extra = d.mods.defFlat[k] + d.mods.defPs[k] * d.sig;
      el.textContent = '基础 ' + d.baseDef + ' ＋ 护甲 ' + d['a' + cap(k)] + ' ＋ ' + src + (extra ? ' ＋ 神脉 ' + extra : '') + (num('dP' + cap(k), 0) ? ' ＋ 被动 ' + num('dP' + cap(k), 0) : '');
    });
    var condEl = $('condNote');
    if (d.mods.cond.length) {
      condEl.hidden = false;
      var cl = d.mods.cond;
      condEl.textContent = '以下条文含条件或对象限制，未自动计入，请按情境手调：' +
        cl.slice(0, 3).join('；') + (cl.length > 3 ? '；等 ' + cl.length + ' 条' : '');
    } else {
      condEl.hidden = true;
      condEl.textContent = '';
    }
    $('dTitle').textContent = ({ 9: '觉醒者', 8: '受训者', 7: '历战者', 6: '精英', 5: '半神英雄', 4: '神裔', 3: '神性化身', 2: '近神者', 1: '准神', 0: '神明' })[d.tier];
    $('dSig').textContent = d.sig;
    $('seal').innerHTML = '神阶' + CN[d.tier] + ' ' + $('dTitle').textContent + '<br>Σ ' + d.sig;

    $('dHp').textContent = d.hp;
    $('dPow').textContent = d.power;
    $('dUsable').textContent = d.usable;
    $('dPowN').textContent = d.powerFrom;
    $('dBaseDef').textContent = d.baseDef;
    $('dPhys').textContent = d.phys;
    $('dMag').textContent = d.mag;
    $('dSpi').textContent = d.spi;
    $('dSan').textContent = d.san;
    $('dMelee').textContent = d.meleeText;
    var mName = attrName(d.mAttr) + (d.mods.melee && d.mods.melee.off ? sgn(d.mods.melee.off) : '');
    $('dMeleeN').textContent = mName + ' ' + d.mVal +
      (d.melee.excess ? ' 超出上限 ' + d.melee.cap + '，超限 ' + d.melee.excess + ' 点已折算' : '，上限 ' + (d.melee.cap > 90 ? '无' : d.melee.cap)) +
      (d.mods.meleePs ? '，另加 ' + d.mods.meleePs + 'Σ' : '');

    $('dCharmN').textContent = d.charm.nonCombat;
    $('dCharmC').textContent = d.charm.combat;
    $('dCharmH').textContent = d.charm.high ? '是' : '否';
    $('dCharmT').textContent = d.charm.token + '%';

    $('sumPhys').textContent = d.aPhys;
    $('sumMag').textContent = d.aMag;
    $('sumSpi').textContent = d.aSpi;
    $('sumHit').textContent = sgn(d.aHit);
    $('sumDmg').textContent = sgn(d.aDmg);
    $('armorNote').textContent = $('armorCap').checked ? '同一项取前 3 件' : '全部累加';

    for (var i = 0; i < SKILLS.length; i++) {
      $('sk' + i + '_out').textContent = sgn(parseInt($('sk' + i).value, 10) || 0);
    }
    d.weapons.forEach(function (w, i) {
      $('wp' + i + '_hitOut').textContent = sgn(w.hit);
      $('wp' + i + '_dmgOut').textContent = w.mean.toFixed(1);
    });

    /* 检定速算 */
    var dv = parseInt($('cD20').value, 10) || 0;
    var av = adj(d.A[$('cAttr').value]);
    var total = dv + av + num('cProf', 0) + num('cOther', 0);
    var dc = num('cDC', 0);
    var res, cls, det;
    if (dv === 20) { res = '大成功'; cls = 'ok'; det = '自然 20，直接成功'; }
    else if (dv === 1) { res = '大失败'; cls = 'bad'; det = '自然 1，直接失败'; }
    else if (total > dc) { res = '成功'; cls = 'ok'; det = '总值 ' + total + ' > 难度 ' + dc; }
    else { res = '失败'; cls = 'bad'; det = '总值 ' + total + ' ≤ 难度 ' + dc; }
    $('cTotal').textContent = total;
    var rEl = $('cResult');
    rEl.textContent = res;
    rEl.className = cls;
    $('cDetail').textContent = det;

    var gn = num('gN', 1), gd = num('gDie', 6);
    var g = gn * (gd + 1) / 2 + num('gFix', 0) + num('gProf', 0) + num('gOther', 0);
    $('gOut').textContent = g.toFixed(1);
    $('gResult').textContent = g.toFixed(1);
    $('gDetail').textContent = gn + 'd' + gd + ' 期望 ' + (gn * (gd + 1) / 2).toFixed(1) +
      '，加值 ' + (num('gFix', 0) + num('gProf', 0) + num('gOther', 0)) + '；暴击按 1.5 倍另计';
  }

  /* ---------------- 神脉联动 ---------------- */
  function lineageByName(n) {
    for (var i = 0; i < L.length; i++) if (L[i].name === n) return L[i];
    return null;
  }
  function tierOf(l, t) {
    if (!l) return null;
    for (var i = 0; i < l.tiers.length; i++) if (l.tiers[i].tier === t) return l.tiers[i];
    return null;
  }
  function detectPower(text) {
    var m = text.match(/神力\s*[=＝]\s*(力量|敏捷|体质|智力|感知|魅力|幸运)\s*[×xX*]\s*(\d)\s*Σ/);
    if (!m) m = text.match(/每[^。\n]{0,10}?点\s*(力量|敏捷|体质|智力|感知|魅力|幸运)[^。\n]{0,8}?获(?:得)?\s*(\d)\s*[×xX*]?\s*Σ/);
    if (!m) return null;
    var map = { '力量': 'str', '敏捷': 'dex', '体质': 'con', '智力': 'int', '感知': 'per', '魅力': 'cha', '幸运': 'luk' };
    return { attr: map[m[1]], mult: parseInt(m[2], 10) };
  }
  /* ---------------- 晋升转脉：神阶五 → 神阶四 ---------------- */
  var swSel = $('bSwitch');
  var abilityList = $('abilityList');
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function cleanLine(t) { return String(t || '').replace(/^[●·•]\s*/, ''); }
  function switchCandidates(initName) {
    var l = lineageByName(initName);
    if (!l) return { adj: [], same: [] };
    var adj = (l.adj || []).slice();
    var same = L.filter(function (x) { return x.sys === l.sys && x.name !== l.name && adj.indexOf(x.name) < 0; })
      .map(function (x) { return x.name; });
    return { adj: adj, same: same };
  }
  function refreshSwitchOptions() {
    var cur = swSel.value, init = sel.value;
    var c = switchCandidates(init);
    var html = '<option value="">不转脉（沿用初始神脉）</option>';
    if (c.adj.length) {
      html += '<optgroup label="相邻神脉（原文列出）">' + c.adj.map(function (n) {
        return '<option value="' + esc(n) + '">' + esc(n) + '</option>';
      }).join('') + '</optgroup>';
    }
    if (c.same.length) {
      html += '<optgroup label="同神系其他神脉（引导者裁定）">' + c.same.map(function (n) {
        return '<option value="' + esc(n) + '">' + esc(n) + '</option>';
      }).join('') + '</optgroup>';
    }
    swSel.innerHTML = html;
    swSel.value = (cur && cur !== init && (c.adj.indexOf(cur) >= 0 || c.same.indexOf(cur) >= 0)) ? cur : '';
  }
  function effective() {
    var tier = parseInt(tierSel.value, 10);
    var init = sel.value, sw = swSel.value;
    var picked = !!sw && sw !== init;
    var canSwitch = tier <= 4 && picked;
    return { tier: tier, init: init, sw: canSwitch ? sw : '', canSwitch: canSwitch, picked: picked };
  }
  function abilityEntries() {
    var e = effective();
    var initL = lineageByName(e.init), swL = e.canSwitch ? lineageByName(e.sw) : null;
    var out = [], floor = e.canSwitch ? 5 : e.tier;
    (initL ? initL.tiers : []).filter(function (t) { return t.tier >= floor && t.tier <= 9; })
      .sort(function (a, b) { return b.tier - a.tier; })
      .forEach(function (t) { out.push({ tier: t.tier, obj: t, from: 'init', lineage: e.init }); });
    if (e.canSwitch && swL) {
      swL.tiers.filter(function (t) { return t.tier >= e.tier && t.tier <= 4; })
        .sort(function (a, b) { return b.tier - a.tier; })
        .forEach(function (t) { out.push({ tier: t.tier, obj: t, from: 'sw', lineage: e.sw }); });
    }
    return out;
  }
  var ATTR_KEYS = ['str', 'dex', 'con', 'int', 'per', 'cha', 'luk'];
  function blankMods() {
    return {
      attr: {}, hpFlat: 0, hpPs: 0,
      defFlat: { phys: 0, mag: 0, spi: 0 }, defPs: { phys: 0, mag: 0, spi: 0 }, defSub: {},
      moveFlat: 0, movePs: 0, melee: null, meleePs: 0,
      pow: null, powDouble: false, cond: []
    };
  }
  function lineageMods() {
    var m = blankMods();
    var entries = abilityEntries();
    entries.forEach(function (en) {
      var x = en.obj.mods;
      if (!x) return;
      ATTR_KEYS.forEach(function (k) { if (x.attr && x.attr[k]) m.attr[k] = (m.attr[k] || 0) + x.attr[k]; });
      m.hpFlat += (x.hp && x.hp.flat) || 0;
      m.hpPs += (x.hp && x.hp.ps) || 0;
      ['phys', 'mag', 'spi'].forEach(function (k) {
        m.defFlat[k] += (x.defFlat && x.defFlat[k]) || 0;
        m.defPs[k] += (x.defPs && x.defPs[k]) || 0;
        if (x.defSub && x.defSub[k]) m.defSub[k] = x.defSub[k];
      });
      m.moveFlat += (x.move && x.move.flat) || 0;
      m.movePs += (x.move && x.move.ps) || 0;
      if (x.melee) m.melee = x.melee;
      m.meleePs += x.meleePs || 0;
      if (x.pow) m.pow = x.pow;
      if (x.powDouble) m.powDouble = true;
      (x.cond || []).forEach(function (c) {
        if (m.cond.indexOf(c) < 0) m.cond.push(c);
      });
    });
    return m;
  }
  var abKey = '';
  function renderAbilities() {
    var e = effective();
    var l = lineageByName(e.init);
    $('dEffLineage').textContent = e.canSwitch ? e.sw : (e.init || '—');
    $('dSwitchState').textContent = e.canSwitch ? '自神阶四起转用' : (e.picked ? '已选，神阶' + CN[e.tier] + '尚未生效' : '未转脉');
    $('dAdjHint').textContent = (l && l.adjText) ? '原文列出' : '引导者裁定';
    var note = $('adjNote');
    if (note) {
      note.textContent = (l && l.adjText)
        ? '原文本脉相邻神脉：' + l.adjText.replace(/^【相邻神脉】/, '').replace(/。\s*$/, '') + '。转脉只能在神阶五晋升神阶四时完成，转入后自神阶四起改用相邻神脉的能力，神阶五及以上的能力仍按初始神脉结算。'
        : '本脉原文未列出相邻神脉，按同神系范围由引导者依神话亲缘或领域相近裁定。转脉只能在神阶五晋升神阶四时完成，转入后自神阶四起改用相邻神脉的能力。';
    }
    var key = e.init + '|' + swSel.value + '|' + e.tier;
    if (key === abKey) return;
    abKey = key;
    var entries = abilityEntries();
    if (!entries.length) { abilityList.innerHTML = '<p class="domain-note">选定神脉后自动列出各阶能力。</p>'; return; }
    abilityList.innerHTML = entries.map(function (en) {
      var lines = en.obj.lines.map(function (tt) {
        var t = cleanLine(tt);
        var cls = /^(被动|主动)[:：]$/.test(t) ? ' class="lbl"' : '';
        return '<p' + cls + '>' + esc(t) + '</p>';
      }).join('');
      return '<article class="ab' + (en.from === 'sw' ? ' sw' : '') + '">' +
        '<header class="ab-h"><span class="ab-tier">神阶' + CN[en.tier] + '</span>' +
        '<span class="ab-name">' + esc(en.obj.name || '') + '</span>' +
        '<span class="ab-src">' + esc(en.lineage) + (en.from === 'sw' ? '（转脉）' : '') + '</span></header>' +
        '<div class="ab-b">' + lines + '</div></article>';
    }).join('');
  }
  function syncLineage() {
    var entries = abilityEntries();
    if (!entries.length) return;
    var p = lineageMods().pow;
    if (!p) {
      var txt = entries.slice().reverse().map(function (en) { return en.obj.lines.join('\n'); }).join('\n');
      p = detectPower(txt);
    }
    if (p) { $('pAttr').value = p.attr; $('pMult').value = p.mult; $('pPerSigma').checked = true; }
    else { $('pMult').value = 0; }
  }

  /* ---------------- 已掌握神术 ---------------- */
  var SPELLS = window.TT_SPELLS || [];
  var SP_TIERS = ['神阶八', '神阶七', '神阶六', '神阶五', '神阶四', '神阶三'];
  var SRC_LABEL = { init: '初始神脉', sw: '转脉神脉', custom: '自定' };
  var DOMAIN_MAP = {
    '雷霆': '雷霆·王权·天象', '风暴': '雷霆·王权·天象', '天空': '雷霆·王权·天象', '气象': '雷霆·王权·天象',
    '天象': '雷霆·王权·天象', '王权': '雷霆·王权·天象', '苍穹': '雷霆·王权·天象',
    '战争': '战争·勇武', '勇武': '战争·勇武',
    '弓猎': '狩猎·月亮', '荒野': '狩猎·月亮', '狩猎': '狩猎·月亮', '月亮': '狩猎·月亮',
    '时间': '信使·时间', '信使': '信使·时间',
    '空间': '旅者·空间', '旅者': '旅者·空间', '旅途': '旅者·空间', '通行': '旅者·空间',
    '谋略': '谋略', '智慧': '谋略', '誓言': '光明·秩序',
    '心灵': '睡梦·幻象', '幻象': '睡梦·幻象', '梦境': '睡梦·幻象', '睡梦': '睡梦·幻象', '混乱': '睡梦·幻象',
    '秩序': '光明·秩序', '律法': '光明·秩序', '光明': '光明·秩序',
    '大地': '农业·医疗·丰饶', '丰饶': '农业·医疗·丰饶', '生命': '农业·医疗·丰饶', '医药': '农业·医疗·丰饶',
    '治愈': '农业·医疗·丰饶', '自然': '农业·医疗·丰饶', '农业': '农业·医疗·丰饶',
    '海洋': '海洋·地震', '航海': '海洋·地震', '地震': '海洋·地震', '潮汐': '海洋·地震',
    '火焰': '火山·工匠', '火山': '火山·工匠', '技艺': '火山·工匠', '构筑': '火山·工匠',
    '工匠': '火山·工匠', '锻造': '火山·工匠',
    '死亡': '冥界·死亡', '黑暗': '冥界·死亡', '冥界': '冥界·死亡', '灵体': '冥界·死亡', '诅咒': '冥界·死亡',
    '爱欲': '爱欲·美', '美': '爱欲·美'
  };
  var SEL_SP = [];
  var spGrantKey = '';
  var spGroupSel = $('spGroup'), spTierSel = $('spTier'), spSrcSel = $('spSrc');
  var spList = $('spList'), spChosen = $('spChosen'), spGrant = $('spGrant'), spCount = $('spCount');

  function spellGroups() { return SPELLS.map(function (c) { return c.name; }); }
  function spellCat(name) {
    for (var i = 0; i < SPELLS.length; i++) if (SPELLS[i].name === name) return SPELLS[i];
    return null;
  }
  function spellGrants() {
    var out = [], seen = {};
    abilityEntries().forEach(function (en) {
      en.obj.lines.forEach(function (raw) {
        var t = cleanLine(raw);
        if (t.indexOf('神术') < 0) return;
        var m = t.match(/(?:学习|掌握)([^，。；、]{1,20}?)领域神术/);
        var ritual = t.indexOf('仪式神术') >= 0;
        if (!m && !ritual) return;
        var groups = [];
        if (m) {
          m[1].split(/[与和、]/).forEach(function (w) {
            w = w.replace(/^(学习|掌握)/, '').replace(/领域$/, '');
            var g = DOMAIN_MAP[w];
            if (!g) {
              Object.keys(DOMAIN_MAP).forEach(function (k) { if (!g && w.indexOf(k) >= 0) g = DOMAIN_MAP[k]; });
            }
            if (g && groups.indexOf(g) < 0) groups.push(g);
          });
        }
        var cnt = (t.match(/初始[^）)]{0,24}/) || [''])[0].replace(/[（）)]/g, '');
        var key = en.lineage + '|' + en.tier + '|' + groups.join(',') + '|' + ritual;
        if (seen[key]) return;
        seen[key] = 1;
        out.push({ tier: en.tier, lineage: en.lineage, sw: en.from === 'sw', groups: groups, ritual: ritual, note: cnt });
      });
    });
    return out;
  }
  function spellAccess() {
    var a = { init: {}, sw: {} };
    spellGrants().forEach(function (g) {
      var bucket = g.sw ? 'sw' : 'init';
      (g.groups || []).forEach(function (n) { a[bucket][n] = true; });
    });
    return a;
  }
  function spHas(name, group, tier) {
    return SEL_SP.some(function (x) { return x.name === name && x.group === group && x.tier === tier; });
  }
  function spAdd(o) {
    if (spHas(o.name, o.group, o.tier)) return;
    if (SEL_SP.length >= 60) { toast('已掌握神术最多录入 60 条'); return; }
    SEL_SP.push(o);
    renderChosen(); renderSpellList(); paint();
  }
  function spRemove(i) {
    SEL_SP.splice(i, 1);
    renderChosen(); renderSpellList(); paint();
  }
  function renderSpellGrants() {
    var access = spellAccess(), e = effective();
    var cur = spGroupSel.value;
    var groups = spellGroups();
    spGroupSel.innerHTML = groups.map(function (n) {
      var mark = access.init[n] || access.sw[n] ? '　· 条文提及' : '';
      return '<option value="' + esc(n) + '">' + esc(n) + mark + '</option>';
    }).join('');
    var key = e.init + '|' + e.sw + '|' + e.tier;
    var list = groups.filter(function (n) { return access.init[n] || access.sw[n]; });
    if (spGrantKey !== key) {
      spGrantKey = key;
      if (list.length && (!cur || !(access.init[cur] || access.sw[cur]))) cur = list[0];
    }
    spGroupSel.value = groups.indexOf(cur) >= 0 ? cur : (groups[0] || '');

    spTierSel.innerHTML = SP_TIERS.map(function (t) { return '<option value="' + t + '">' + t + '</option>'; }).join('');
    if (!spTierSel.value) spTierSel.value = SP_TIERS[0];

    var swOpt = spSrcSel.options[1];
    if (swOpt) {
      swOpt.disabled = !e.canSwitch;
      swOpt.textContent = e.canSwitch ? '转脉神脉（' + e.sw + '）' : '转脉神脉（神阶四起可用）';
    }
    if (!e.canSwitch && spSrcSel.value === 'sw') spSrcSel.value = 'init';

    var grants = spellGrants();
    var swGranted = grants.some(function (g) { return g.sw; });
    var head = '<span class="g-line"><b>当前可习得范围</b>　' +
      (e.canSwitch ? '神阶九至五按 ' + e.init + '，神阶四及以下按 ' + e.sw : '按 ' + (e.init || '—') + ' 至神阶' + CN[e.tier]) + '</span>';
    if (!grants.length) {
      spGrant.innerHTML = head + '<span class="g-line g-none">条文中未见神术习得条目，可在下方按领域直接录入。</span>';
      return;
    }
    spGrant.innerHTML = head + (e.canSwitch && !swGranted
      ? '<span class="g-line g-none">转脉神脉在神阶四及以下条文中未见神术习得条目，新学神术按领域直接录入。</span>' : '') +
      grants.map(function (g) {
      var what = g.groups.length ? g.groups.join('、') : '仪式神术';
      return '<span class="g-line">神阶' + CN[g.tier] + '　' + esc(g.lineage) + (g.sw ? '（转脉）' : '') +
        '：<b>' + esc(what) + '</b>' + (g.note ? '，' + esc(g.note) : '') + '</span>';
    }).join('');
  }
  function renderSpellList() {
    var cat = spellCat(spGroupSel.value), tier = spTierSel.value;
    if (!cat || !cat.tiers[tier] || !cat.tiers[tier].length) {
      spList.innerHTML = '<p class="sp-empty">该领域在本神阶没有条目。</p>';
      return;
    }
    spList.innerHTML = cat.tiers[tier].map(function (sp) {
      var on = spHas(sp.name, cat.name, tier);
      return '<label class="sp-row' + (on ? ' on' : '') + '" data-n="' + esc(sp.name) + '">' +
        '<input type="checkbox"' + (on ? ' checked' : '') + '>' +
        '<span class="sp-nm">' + esc(sp.name) + '</span>' +
        '<span class="sp-tx">' + esc(sp.text) + '</span></label>';
    }).join('');
  }
  function renderChosen() {
    var total = SEL_SP.length;
    spCount.textContent = total ? '已录入 ' + total + ' 条' : '未录入';
    if (!total) {
      spChosen.innerHTML = '<p class="sp-empty">尚未录入神术。在上方选领域与神阶，点条目即可加入。</p>';
      return;
    }
    var order = ['init', 'sw', 'custom'];
    spChosen.innerHTML = order.map(function (k) {
      var idx = [];
      SEL_SP.forEach(function (x, i) { if ((x.src || 'custom') === k) idx.push(i); });
      if (!idx.length) return '';
      return '<div class="sp-grp"><div class="sp-grp-h">' + SRC_LABEL[k] + '</div>' +
        idx.map(function (i) {
          var x = SEL_SP[i];
          return '<div class="sp-item"><span class="n">' + esc(x.name) + '</span>' +
            '<span class="m">' + esc(x.tier || '—') + '　' + esc(x.group || '—') + '</span>' +
            '<input class="cost" data-i="' + i + '" value="' + esc(x.cost || '') + '" placeholder="神力消耗">' +
            '<button type="button" data-rm="' + i + '">移除</button></div>';
        }).join('') + '</div>';
    }).join('');
  }
  function renderSpells() { renderSpellGrants(); renderSpellList(); renderChosen(); }

  spGroupSel.addEventListener('change', renderSpellList);
  spTierSel.addEventListener('change', renderSpellList);
  spSrcSel.addEventListener('change', function () { if (spSrcSel.value === 'sw' && !effective().canSwitch) spSrcSel.value = 'init'; });
  spList.addEventListener('click', function (ev) {
    var row = ev.target.closest('.sp-row');
    if (!row) return;
    var name = row.getAttribute('data-n'), group = spGroupSel.value, tier = spTierSel.value;
    if (spHas(name, group, tier)) {
      for (var i = 0; i < SEL_SP.length; i++) {
        if (SEL_SP[i].name === name && SEL_SP[i].group === group && SEL_SP[i].tier === tier) { SEL_SP.splice(i, 1); break; }
      }
    } else {
      SEL_SP.push({ name: name, group: group, tier: tier, cost: '', src: spSrcSel.value });
    }
    renderChosen(); renderSpellList(); paint();
  });
  spChosen.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t.classList.contains('cost')) return;
    var i = parseInt(t.getAttribute('data-i'), 10);
    if (SEL_SP[i]) { SEL_SP[i].cost = t.value; paint(); }
  });
  spChosen.addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-rm]');
    if (!b) return;
    spRemove(parseInt(b.getAttribute('data-rm'), 10));
  });
  $('spAddCustom').addEventListener('click', function () {
    var nm = str('spCustomName');
    if (!nm) { toast('请先填写神术名'); return; }
    spAdd({ name: nm, group: spGroupSel.value, tier: spTierSel.value, cost: str('spCustomCost'), src: 'custom' });
    $('spCustomName').value = ''; $('spCustomCost').value = '';
  });

  /* ---------------- 事件 ---------------- */
  var inputs = document.querySelectorAll('#sheetDoc input, #sheetDoc select, #sheetDoc textarea');
  [].forEach.call(inputs, function (el) {
    el.addEventListener('input', paint);
    el.addEventListener('change', paint);
  });
  sel.addEventListener('change', function () { refreshSwitchOptions(); syncLineage(); renderAbilities(); renderSpells(); paint(); });
  swSel.addEventListener('change', function () { syncLineage(); renderAbilities(); renderSpells(); paint(); });
  tierSel.addEventListener('change', function () { syncLineage(); renderAbilities(); renderSpells(); paint(); });

  /* ---------------- 存档 ---------------- */
  function getState() {
    var s = {
      meta: { app: 'tongtian-trpg', version: 1, savedAt: new Date().toISOString() },
      base: {}, attrs: {}, combat: {}, armor: [], weapons: [], skills: {}, relics: [], trinkets: [], spells: [],
      passive: $('passiveText').value, notes: $('notes').value
    };
    ['bName', 'bPlayer', 'bAge', 'bGender', 'bLineage', 'bTier', 'bSwitch', 'bAlign', 'bCamp', 'bHeight', 'bBg'].forEach(function (k) { s.base[k] = $(k).value; });
    ATTRS.forEach(function (a) { s.attrs[a[0]] = $( 'a' + a[0].charAt(0).toUpperCase() + a[0].slice(1)).value; });
    ['xHp', 'xMove', 'useGain', 'pAttr', 'pMult', 'pPerSigma', 'pFixed', 'pLocked', 'dPPhys', 'dPMag', 'dPSpi', 'hitAttr', 'armorCap'].forEach(function (k) {
      var el = $(k); s.combat[k] = el.type === 'checkbox' ? el.checked : el.value;
    });
    for (var i = 0; i < 6; i++) {
      s.armor.push({
        part: ARMOR_PARTS[i], name: str('ar' + i + '_name'),
        phys: num('ar' + i + '_phys', 0), mag: num('ar' + i + '_mag', 0), spi: num('ar' + i + '_spi', 0),
        hit: num('ar' + i + '_hit', 0), dmg: num('ar' + i + '_dmg', 0)
      });
    }
    for (var j = 0; j < 2; j++) {
      s.weapons.push({
        slot: weaponSlots[j], name: str('wp' + j + '_name'), base: str('wp' + j + '_base'),
        attr: $('wp' + j + '_attr').value, hit: num('wp' + j + '_hit', 0), dmg: num('wp' + j + '_dmg', 0),
        type: $('wp' + j + '_type').value, prof: $('wp' + j + '_prof').value
      });
    }
    SKILLS.forEach(function (n, i) { s.skills[n] = $('sk' + i).value; });
    [0, 1].forEach(function (i) { s.relics.push({ name: str('rl' + i + '_name'), pow: str('rl' + i + '_pow'), curse: str('rl' + i + '_curse') }); });
    [0, 1, 2, 3].forEach(function (i) { s.trinkets.push({ name: str('tk' + i + '_name'), eff: str('tk' + i + '_eff'), curse: str('tk' + i + '_curse') }); });
    s.spells = SEL_SP.map(function (x) { return { name: x.name, group: x.group, tier: x.tier, cost: x.cost || '', src: x.src || 'custom' }; });
    s.calc = { d20: $('cD20').value, attr: $('cAttr').value, prof: $('cProf').value, other: $('cOther').value, dc: $('cDC').value };
    return s;
  }

  function applyState(s) {
    if (!s || s.meta && s.meta.app && s.meta.app !== 'tongtian-trpg') throw new Error('不是本页导出的存档');
    Object.keys(s.base || {}).forEach(function (k) { if (k === 'bSwitch') return; if ($(k)) $(k).value = s.base[k]; });
    if (!lineageByName(sel.value)) sel.value = L.length ? L[0].name : '';
    refreshSwitchOptions();
    var want = (s.base && s.base.bSwitch) || '';
    swSel.value = [].some.call(swSel.options, function (o) { return o.value === want; }) ? want : '';
    ATTRS.forEach(function (a) {
      if (s.attrs && s.attrs[a[0]] != null) $('a' + a[0].charAt(0).toUpperCase() + a[0].slice(1)).value = s.attrs[a[0]];
    });
    Object.keys(s.combat || {}).forEach(function (k) {
      var el = $(k); if (!el) return;
      if (el.type === 'checkbox') el.checked = !!s.combat[k]; else el.value = s.combat[k];
    });
    (s.armor || []).forEach(function (a, i) {
      if (i > 5) return;
      $('ar' + i + '_name').value = a.name || '';
      ['phys', 'mag', 'spi', 'hit', 'dmg'].forEach(function (k) { $('ar' + i + '_' + k).value = a[k] || 0; });
    });
    (s.weapons || []).forEach(function (w, i) {
      if (i > 1) return;
      $('wp' + i + '_name').value = w.name || '';
      $('wp' + i + '_base').value = w.base || '';
      if (w.attr) $('wp' + i + '_attr').value = w.attr;
      $('wp' + i + '_hit').value = w.hit || 0;
      $('wp' + i + '_dmg').value = w.dmg || 0;
      if (w.type) $('wp' + i + '_type').value = w.type;
      if (w.prof != null) $('wp' + i + '_prof').value = w.prof;
    });
    SKILLS.forEach(function (n, i) { if (s.skills && s.skills[n] != null) $('sk' + i).value = s.skills[n]; });
    (s.relics || []).forEach(function (r, i) {
      if (i > 1) return;
      $('rl' + i + '_name').value = r.name || ''; $('rl' + i + '_pow').value = r.pow || ''; $('rl' + i + '_curse').value = r.curse || '';
    });
    (s.trinkets || []).forEach(function (r, i) {
      if (i > 3) return;
      $('tk' + i + '_name').value = r.name || ''; $('tk' + i + '_eff').value = r.eff || ''; $('tk' + i + '_curse').value = r.curse || '';
    });
    SEL_SP = (s.spells || []).filter(function (x) { return x && x.name; }).slice(0, 60).map(function (x) {
      return { name: String(x.name), group: x.group || '', tier: x.tier || '', cost: x.cost || '', src: SRC_LABEL[x.src] ? x.src : 'custom' };
    });
    if (s.passive != null) $('passiveText').value = s.passive;
    if (s.notes != null) $('notes').value = s.notes;
    if (s.calc) Object.keys(s.calc).forEach(function (k) { if ($(k)) $(k).value = s.calc[k]; });
    abKey = ''; syncLineage(); renderAbilities(); renderSpells(); paint();
  }

  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  }

  $('btnJson').addEventListener('click', function () {
    var s = getState();
    var nm = (s.base.bName || '未命名角色');
    download(new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' }), nm + '_通天角色存档.json');
    toast('JSON 存档已导出');
  });

  $('btnImport').addEventListener('click', function () { $('fileInput').click(); });
  $('fileInput').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        applyState(JSON.parse(r.result));
        toast('存档已导入');
      } catch (e) {
        toast('导入失败：' + (e.message || '文件格式不符'));
      }
    };
    r.readAsText(f);
    this.value = '';
  });

  $('btnClear').addEventListener('click', function () {
    if (!confirm('清空当前卡面并恢复默认值？未导出的修改会丢失。')) return;
    var blank = getState();
    blank.base = { bName: '', bPlayer: '', bAge: '', bGender: '', bSwitch: '', bAlign: '', bCamp: '', bHeight: '', bBg: '' };
    blank.attrs = { str: 10, dex: 10, con: 10, int: 10, per: 10, cha: 10, luk: 10 };
    blank.armor = []; blank.weapons = []; blank.skills = {}; blank.relics = []; blank.trinkets = []; blank.spells = [];
    blank.passive = ''; blank.notes = '';
    applyState(blank);
    paint();
  });

  /* =========================================================
     PNG 导出：Canvas 逐层绘制，宽度 1000，二倍分辨率
     ========================================================= */
  var MC = document.createElement('canvas').getContext('2d');
  var C = { ink: '#1b1916', sub: '#6b6357', line: '#d7cebc', soft: '#f6f1e5', bronze: '#8d6333', deep: '#232f35' };
  var FT = {
    brand: '700 12px "Noto Sans SC", sans-serif',
    h1: '900 40px "Noto Serif SC", serif',
    h2: '600 13px "Noto Sans SC", sans-serif',
    t: '400 13px "Noto Sans SC", sans-serif',
    tb: '500 13px "Noto Sans SC", sans-serif',
    sm: '400 11px "Noto Sans SC", sans-serif',
    v: '700 19px "Noto Serif SC", serif',
    big: '700 24px "Noto Serif SC", serif'
  };

  function wrap(text, maxW, font) {
    MC.font = font;
    var out = [], cur = '';
    var s = String(text == null ? '' : text);
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === '\n') { out.push(cur); cur = ''; continue; }
      var test = cur + ch;
      if (MC.measureText(test).width > maxW && cur) { out.push(cur); cur = ch; }
      else cur = test;
    }
    out.push(cur);
    return out;
  }

  function buildCard() {
    var d = card();
    var ops = [];
    var W = 1000, PAD = 48;
    var y = 44;

    function text(x, y, s, font, color, align) { ops.push({ t: 't', x: x, y: y, s: s, f: font, c: color || C.ink, a: align || 'left' }); }
    function line(x1, y1, x2, y2, color, w) { ops.push({ t: 'l', x1: x1, y1: y1, x2: x2, y2: y2, c: color || C.line, w: w || 1 }); }
    function rect(x, y, w, h, fill, stroke) { ops.push({ t: 'r', x: x, y: y, w: w, h: h, fill: fill, s: stroke }); }

    /* 页眉 */
    text(PAD, y, '通 天', FT.h2, C.bronze);
    text(PAD + 62, y, 'TRPG CHARACTER SHEET', FT.sm, C.sub);
    var dt = new Date();
    text(W - PAD, y, dt.getFullYear() + '.' + String(dt.getMonth() + 1).padStart(2, '0') + '.' + String(dt.getDate()).padStart(2, '0'), FT.sm, C.sub, 'right');
    y += 14;
    line(PAD, y, W - PAD, y, C.bronze, 1.4);
    y += 34;

    /* 标题区 */
    var nm = str('bName') || '未命名角色';
    text(PAD, y + 26, nm, FT.h1, C.ink);
    var e0 = effective();
    var lname = e0.init || '未选神脉';
    text(W - PAD, y + 4, e0.canSwitch ? (e0.init + '　转 ' + e0.sw) : lname, FT.big, C.deep, 'right');
    text(W - PAD, y + 30, '神阶' + CN[d.tier] + '　' + $('dTitle').textContent + '　Σ ' + d.sig, FT.t, C.sub, 'right');
    if (e0.canSwitch) text(W - PAD, y + 50, '神阶四自 ' + e0.init + ' 转脉至 ' + e0.sw, FT.sm, C.bronze, 'right');
    y += e0.canSwitch ? 78 : 62;
    line(PAD, y, W - PAD, y, C.ink, 2);

    /* 通用表格 */
    function table(x, y, w, cols, rows, opt) {
      opt = opt || {};
      var fs = opt.font || FT.t, hf = opt.head || FT.sm;
      var totalW = cols.reduce(function (a, c) { return a + c.w; }, 0);
      var widths = cols.map(function (c) { return c.w / totalW * w; });
      var padX = 7, padY = 6, lh = 19;
      var yy = y;
      if (opt.header !== false) {
        var hh = 26;
        rect(x, yy, w, hh, C.soft, C.line);
        var cx = x;
        cols.forEach(function (c, i) {
          text(cx + padX, yy + 17, c.label, hf, C.sub, c.a || 'left');
          cx += widths[i];
        });
        yy += hh;
      }
      rows.forEach(function (row, ri) {
        var cells = row.map(function (val, i) {
          return wrap(val == null ? '' : val, widths[i] - padX * 2, fs);
        });
        var maxLines = Math.max.apply(null, cells.map(function (c) { return c.length; }));
        var rh = Math.max(opt.rowH || 27, maxLines * lh + padY * 2 - 4);
        if (opt.zebra !== false && ri % 2 === 1) rect(x, yy, w, rh, '#fbf8f1');
        var cx = x;
        cells.forEach(function (cl, i) {
          cl.forEach(function (l, k) {
            text(cx + padX, yy + 18 + k * lh, l, fs, opt.color || C.ink, cols[i].a || 'left');
          });
          cx += widths[i];
        });
        yy += rh;
        line(x, yy, x + w, yy, C.line, 0.8);
      });
      /* 竖线 */
      var acc = x;
      cols.forEach(function (c, i) {
        if (i) line(acc, y, acc, yy, C.line, 0.8);
        acc += widths[i];
      });
      line(x, y, x, yy, C.line, 0.8);
      line(x + w, y, x + w, yy, C.line, 0.8);
      if (opt.header !== false) line(x, y + 26, x + w, y + 26, C.line, 0.8);
      return yy;
    }

    function sectionTitle(label, y, right) {
      y += 26;
      text(PAD, y, label, FT.h2, C.bronze);
      if (right) text(W - PAD, y, right, FT.sm, C.sub, 'right');
      line(PAD, y + 8, W - PAD, y + 8, C.line, 1);
      return y + 24;
    }

    /* 基本信息 */
    y = sectionTitle('基本信息', y);
    y = table(PAD, y, W - PAD * 2, [
      { label: '玩家', w: 1 }, { label: '年龄 / 性别', w: 1 }, { label: '阵营', w: 1 }, { label: '所属营', w: 1 }
    ], [[str('bPlayer') || '—', (str('bAge') || '—') + ' / ' + (str('bGender') || '—'), str('bAlign') || '—', str('bCamp') || '—']], { rowH: 32 });
    y = table(PAD, y, W - PAD * 2, [
      { label: '身高 / 体重', w: 1 }, { label: '身份背景', w: 1.7 }, { label: '神阶值 Σ', w: 0.6 }
    ], [[str('bHeight') || '—', str('bBg') || '—', String(d.sig)]], { rowH: 32 });

    /* 属性 */
    y = sectionTitle('基础属性', y, '调整值＝⌊(属性值−10)÷2⌋' + (d.useGain && Object.keys(d.gain).some(function (k) { return d.gain[k]; }) ? '　已计入神脉增益' : ''));
    var cw = (W - PAD * 2) / 7;
    var labels = ATTRS.map(function (a) { return a[1]; });
    var vals = ATTRS.map(function (a) { return String(d.A[a[0]]) + '　' + sgn(adj(d.A[a[0]])); });
    rect(PAD, y, W - PAD * 2, 62, '#fffdf8', C.line);
    for (var i = 0; i < 7; i++) {
      var x0 = PAD + cw * i;
      text(x0 + cw / 2, y + 20, labels[i], FT.sm, C.sub, 'center');
      var parts = vals[i].split('　');
      text(x0 + cw / 2 - 11, y + 47, parts[0], FT.big, C.ink, 'center');
      text(x0 + cw / 2 + 26, y + 47, parts[1], FT.sm, C.bronze, 'center');
      if (i) line(x0, y + 8, x0, y + 54, C.line, 0.8);
    }
    y += 62;

    /* 战斗核心 */
    y = sectionTitle('战斗核心', y, d.useGain ? '已计入神脉增益与条文加值' : '按基础属性结算，未计神脉增益');
    var items = [
      ['生命值 HP', String(d.hp)], ['神力值', String(d.power)], ['固化神力', String(d.locked)], ['可用神力', String(d.usable)],
      ['基础防御', String(d.baseDef)], ['物理防御', String(d.phys)], ['魔法防御', String(d.mag)], ['精神防御', String(d.spi)],
      ['近战伤害加成', d.meleeText], ['移速', String(d.move)], ['SAN 值', String(d.san)], ['神力公式', d.powerFrom]
    ];
    var perRow = 4, bw = (W - PAD * 2) / perRow;
    items.forEach(function (it, k) {
      var r = Math.floor(k / perRow), c = k % perRow;
      var bx = PAD + c * bw, by = y + r * 62;
      rect(bx, by, bw, 58, k % 2 ? '#fffdf8' : '#fffdf8', C.line);
      text(bx + 12, by + 20, it[0], FT.sm, C.sub);
      text(bx + 12, by + 44, it[1], it[1].length > 8 ? FT.t : FT.v, C.ink);
    });
    y += 62 * Math.ceil(items.length / perRow);

    /* 魅力 */
    y = sectionTitle('魅力特殊收益', y, '大失败不适用');
    var ch = '非战斗优势骰 ' + d.charm.nonCombat + ' 个 / 模组　　战斗优势骰 ' + d.charm.combat +
      ' 个 / 场　　高魅力社交追加 ' + (d.charm.high ? '是' : '否') + '　　代币奖励加成 ' + d.charm.token + '%';
    text(PAD, y + 16, ch, FT.t, C.ink);
    y += 26;

    /* 护甲 */
    y = sectionTitle('护甲与装备', y, $('armorCap').checked ? '同一项防御取前 3 件累计' : '全部累加');
    var aRows = [];
    for (var a = 0; a < 6; a++) {
      var nmA = str('ar' + a + '_name');
      if (!nmA && !armorVal(a, 'phys') && !armorVal(a, 'mag') && !armorVal(a, 'spi')) continue;
      aRows.push([ARMOR_PARTS[a], nmA || '—', armorVal(a, 'phys'), armorVal(a, 'mag'), armorVal(a, 'spi'),
        sgn(armorVal(a, 'hit')), sgn(armorVal(a, 'dmg'))]);
    }
    if (!aRows.length) aRows.push(['—', '未装备护甲', '—', '—', '—', '—', '—']);
    aRows.push(['合计', '', d.aPhys, d.aMag, d.aSpi, sgn(d.aHit), sgn(d.aDmg)]);
    y = table(PAD, y, W - PAD * 2, [
      { label: '部位', w: 0.9 }, { label: '名称', w: 2.4 }, { label: '物防', w: 0.7, a: 'center' },
      { label: '魔防', w: 0.7, a: 'center' }, { label: '精防', w: 0.7, a: 'center' },
      { label: '命中', w: 0.7, a: 'center' }, { label: '伤害', w: 0.7, a: 'center' }
    ], aRows);

    /* 武器 */
    y = sectionTitle('武器与命中', y, '命中＝属性调整＋熟练度＋武器');
    var wRows = d.weapons.filter(function (w) { return w.name; }).map(function (w) {
      return [w.slot, w.name, w.base, w.attr, w.type, w.prof, sgn(w.hit), w.mean.toFixed(1)];
    });
    if (!wRows.length) wRows.push(['—', '未记录武器', '—', '—', '—', '—', '—', '—']);
    y = table(PAD, y, W - PAD * 2, [
      { label: '位置', w: 0.8 }, { label: '名称', w: 1.8 }, { label: '基础伤害', w: 1, a: 'center' },
      { label: '属性', w: 0.8, a: 'center' }, { label: '类型', w: 0.8, a: 'center' },
      { label: '熟练', w: 1.8 }, { label: '命中', w: 0.8, a: 'center' }, { label: '伤害期望', w: 1, a: 'center' }
    ], wRows);

    /* 学识：两栏 */
    y = sectionTitle('学识熟练度', y, '自选 2 项至“似懂非懂”');
    var sk = SKILLS.map(function (n, i) {
      var lv = parseInt($('sk' + i).value, 10) || 0;
      return [n, SLEVELS[lv][0], sgn(lv)];
    }).filter(function (r) { return r[2] !== '0'; });
    if (!sk.length) sk = [['—', '尚无熟练学识', '0']];
    var half = Math.ceil(sk.length / 2);
    var colW = (W - PAD * 2 - 16) / 2;
    var y1 = table(PAD, y, colW, [{ label: '学识', w: 1.2 }, { label: '等级', w: 1.6 }, { label: '加值', w: 0.6, a: 'center' }], sk.slice(0, half));
    var y2 = table(PAD + colW + 16, y, colW, [{ label: '学识', w: 1.2 }, { label: '等级', w: 1.6 }, { label: '加值', w: 0.6, a: 'center' }], sk.slice(half));
    y = Math.max(y1, y2);

    /* 神遗器与饰品 */
    var rRows = [];
    [0, 1].forEach(function (i) {
      var n = str('rl' + i + '_name');
      if (n) rRows.push(['神遗器 ' + (i + 1), n, str('rl' + i + '_pow') || '—', str('rl' + i + '_curse') || '—']);
    });
    [0, 1, 2, 3].forEach(function (i) {
      var n = str('tk' + i + '_name');
      if (n) rRows.push(['饰品 ' + (i + 1), n, str('tk' + i + '_eff') || '—', str('tk' + i + '_curse') || '—']);
    });
    if (rRows.length) {
      y = sectionTitle('神遗器与饰品', y, '神遗器限 2 件');
      y = table(PAD, y, W - PAD * 2, [
        { label: '栏位', w: 1 }, { label: '名称', w: 2 }, { label: '效果', w: 3.4 }, { label: '负面效果', w: 2 }
      ], rRows);
    }

    /* 文本块 */
    function textBlock(label, content, y, right, cap) {
      content = (content || '').trim();
      if (!content) return y;
      y = sectionTitle(label, y, right);
      var lines = wrap(content, W - PAD * 2, FT.t);
      cap = cap || 40;
      if (lines.length > cap) lines = lines.slice(0, cap).concat('（后略，详见页面）');
      rect(PAD, y - 4, W - PAD * 2, lines.length * 20 + 16, '#fbf8f1', C.line);
      lines.forEach(function (l, i) { text(PAD + 12, y + 16 + i * 20, l, FT.t, C.ink); });
      return y + lines.length * 20 + 24;
    }
    var abs = abilityEntries();
    var digest = abs.map(function (en) {
      return '神阶' + CN[en.tier] + '　' + (en.obj.name || '') + '（' + en.lineage + (en.from === 'sw' ? '，转脉获得' : '') + '）';
    }).map(function (head, i) {
      return head + '\n' + abs[i].obj.lines.map(cleanLine).join('\n');
    }).join('\n');
    if ($('passiveText').value.trim()) digest += '\n补充备注：' + $('passiveText').value.trim();
    y = textBlock('已有神脉能力', digest, y, e0.canSwitch ? '神阶五及以上按 ' + e0.init + ' 结算' : '当前神阶及以下可用', 80);

    /* 已掌握神术 */
    if (SEL_SP.length) {
      var spRows = SEL_SP.slice(0, 30).map(function (x) {
        return [x.name, x.tier || '—', x.group || '—', x.cost || '—', SRC_LABEL[x.src] || '自定'];
      });
      y = sectionTitle('已掌握神术', y, '共 ' + SEL_SP.length + ' 条' + (SEL_SP.length > 30 ? '，卡面列前 30 条' : ''));
      y = table(PAD, y, W - PAD * 2, [
        { label: '神术', w: 2.4 }, { label: '神阶', w: 1.1 }, { label: '领域', w: 2.7 },
        { label: '神力消耗', w: 1.5 }, { label: '归属', w: 1.6 }
      ], spRows);
    }
    y = textBlock('背景与备注', $('notes').value, y, '');

    /* 页脚 */
    y += 18;
    line(PAD, y, W - PAD, y, C.bronze, 1);
    y += 18;
    text(PAD, y, '《通天》TRPG 角色卡　依据规则书与神术法表结算', FT.sm, C.sub);
    text(W - PAD, y, (str('bName') || '未命名') + '　神阶' + CN[d.tier], FT.sm, C.sub, 'right');
    y += 26;

    return { ops: ops, W: W, H: y };
  }

  function render() {
    var built = buildCard();
    var scale = 2;
    var cv = document.createElement('canvas');
    cv.width = built.W * scale;
    cv.height = Math.round(built.H * scale);
    var ctx = cv.getContext('2d');
    ctx.scale(scale, scale);
    ctx.fillStyle = '#fffdf8';
    ctx.fillRect(0, 0, built.W, built.H);

    built.ops.forEach(function (o) {
      if (o.t === 't') {
        ctx.font = o.f;
        ctx.fillStyle = o.c;
        ctx.textAlign = o.a;
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(o.s, o.x, o.y);
      } else if (o.t === 'l') {
        ctx.beginPath();
        ctx.strokeStyle = o.c;
        ctx.lineWidth = o.w;
        ctx.moveTo(o.x1, o.y1);
        ctx.lineTo(o.x2, o.y2);
        ctx.stroke();
      } else if (o.t === 'r') {
        if (o.fill) { ctx.fillStyle = o.fill; ctx.fillRect(o.x, o.y, o.w, o.h); }
        if (o.s) { ctx.strokeStyle = o.s; ctx.lineWidth = 0.8; ctx.strokeRect(o.x + 0.4, o.y + 0.4, o.w - 0.8, o.h - 0.8); }
      }
    });
    return cv;
  }

  $('btnPng').addEventListener('click', function () {
    var btn = this;
    btn.disabled = true;
    var done = function () {
      try {
        var cv = render();
        cv.toBlob(function (b) {
          var nm = (str('bName') || '未命名角色');
          download(b, nm + '_通天角色卡.png');
          toast('PNG 已导出');
          btn.disabled = false;
        }, 'image/png');
      } catch (e) {
        toast('导出失败：' + (e.message || '未知错误'));
        btn.disabled = false;
      }
    };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(done); else done();
  });

  /* ---------------- 初始化 ---------------- */
  var params = new URLSearchParams(location.search);
  if (params.get('lineage') && lineageByName(params.get('lineage'))) {
    sel.value = params.get('lineage');
  } else {
    sel.value = L.length ? L[0].name : '';
  }
  if (params.get('tier')) tierSel.value = String(Math.min(9, Math.max(0, parseInt(params.get('tier'), 10))));
  refreshSwitchOptions();
  if (params.get('switch')) {
    var sw0 = params.get('switch');
    if ([].some.call(swSel.options, function (o) { return o.value === sw0; })) swSel.value = sw0;
  }
  syncLineage();
  renderAbilities();
  renderSpells();
  paint();
})();
