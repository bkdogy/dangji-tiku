/* 党校集中培训题库 · 刷题应用（纯静态，无需后端） */
(function () {
  'use strict';

  var DATA = window.QUIZ_DATA || { meta: { counts: {} }, single: [], multi: [], short: [] };
  var TYPE_NAME = { single: '单选题', multi: '多选题', short: '简答题' };
  var TYPE_ORDER = ['single', 'multi', 'short'];
  var STORE_KEY = 'dx_quiz_v1';
  var PREF_KEY = 'dx_quiz_pref_v1';

  /* ---------------- data index ---------------- */
  var ITEMS = [];
  var MAP = {};
  TYPE_ORDER.forEach(function (t) {
    (DATA[t] || []).forEach(function (q) {
      var item = {
        id: q.id, type: t, q: q.q,
        opts: q.opts || null, answer: q.answer || '', a: q.a || ''
      };
      ITEMS.push(item);
      MAP[item.id] = item;
    });
  });
  var COUNTS = {
    single: (DATA.single || []).length,
    multi: (DATA.multi || []).length,
    short: (DATA.short || []).length
  };
  var TOTAL = COUNTS.single + COUNTS.multi + COUNTS.short;

  /* ---------------- storage ---------------- */
  function defaults() {
    return {
      v: 1,
      stats: {
        total: 0, correct: 0,
        byType: { single: { t: 0, c: 0 }, multi: { t: 0, c: 0 }, short: { t: 0, c: 0 } },
        days: {}
      },
      wrong: {}
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return defaults();
      var s = JSON.parse(raw);
      var d = defaults();
      if (!s || typeof s !== 'object') return d;
      s.stats = s.stats || d.stats;
      s.stats.byType = s.stats.byType || d.stats.byType;
      s.stats.days = s.stats.days || {};
      s.wrong = s.wrong || {};
      ['total', 'correct'].forEach(function (k) {
        if (typeof s.stats[k] !== 'number') s.stats[k] = 0;
      });
      TYPE_ORDER.forEach(function (t) {
        if (!s.stats.byType[t]) s.stats.byType[t] = { t: 0, c: 0 };
      });
      return s;
    } catch (e) { return defaults(); }
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) { /* quota/私密模式 */ }
  }

  function loadPref() {
    try {
      var p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
      return {
        type: p.type || 'all',
        mode: p.mode === 'random' ? 'random' : 'order'
      };
    } catch (e) { return { type: 'all', mode: 'order' }; }
  }

  function savePref() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(pref)); } catch (e) {}
  }

  var store = load();
  var pref = loadPref();

  /* ---------------- helpers ---------------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function dayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }

  function wrongIds() {
    return Object.keys(store.wrong);
  }

  function updateBadge() {
    var n = wrongIds().length;
    var b = $('#wrongBadge');
    if (!b) return;
    b.textContent = n;
    b.hidden = n === 0;
  }

  function rateOf(t, c) { return t ? Math.round((c / t) * 100) : 0; }

  /* ---------------- recording ---------------- */
  function record(item, correct) {
    var s = store.stats;
    s.total += 1;
    if (correct) s.correct += 1;
    var bt = s.byType[item.type];
    bt.t += 1;
    if (correct) bt.c += 1;

    var k = dayKey();
    if (!s.days[k]) s.days[k] = { t: 0, c: 0 };
    s.days[k].t += 1;
    if (correct) s.days[k].c += 1;

    if (correct) {
      delete store.wrong[item.id];
    } else {
      var w = store.wrong[item.id] || { count: 0, ts: 0, type: item.type };
      w.count += 1;
      w.ts = Date.now();
      w.type = item.type;
      store.wrong[item.id] = w;
    }
    pruneDays();
    save();
    updateBadge();
  }

  function pruneDays() {
    var keys = Object.keys(store.stats.days).sort();
    if (keys.length <= 60) return;
    keys.slice(0, keys.length - 60).forEach(function (k) { delete store.stats.days[k]; });
  }

  /* ---------------- session ---------------- */
  var session = null;
  var view = 'home';

  function buildQueue(type, mode, source) {
    var pool;
    if (source === 'wrong') {
      pool = wrongIds()
        .map(function (id) { return MAP[id]; })
        .filter(Boolean);
      pool.sort(function (a, b) {
        return (store.wrong[b.id].ts || 0) - (store.wrong[a.id].ts || 0);
      });
    } else if (type === 'all') {
      pool = ITEMS.slice();
    } else {
      pool = ITEMS.filter(function (it) { return it.type === type; });
    }
    pool = pool.slice();
    if (mode === 'random') shuffle(pool);
    return pool;
  }

  function startPractice(opts) {
    var type = opts.type || 'all';
    var mode = opts.mode || 'order';
    var source = opts.source || 'normal';
    var queue = buildQueue(type, mode, source);

    if (!queue.length) {
      toast(source === 'wrong' ? '错题本还是空的，先去做几道题吧' : '没有可练习的题目');
      return;
    }

    var idx = 0;
    if (opts.startId) {
      for (var i = 0; i < queue.length; i++) {
        if (queue[i].id === opts.startId) { idx = i; break; }
      }
    }

    session = {
      items: queue, idx: idx, results: {},
      type: type, mode: mode, source: source
    };
    renderPractice();
  }

  function currentItem() { return session.items[session.idx]; }

  /* ---------------- views ---------------- */
  function setNav(name) {
    $$('.nav a').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('data-nav') === name);
    });
  }

  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  function route() {
    var h = (location.hash || '#home').replace('#', '');
    session = null;
    if (h === 'wrong') { view = 'wrong'; renderWrong(); }
    else if (h === 'stats') { view = 'stats'; renderStats(); }
    else { view = 'home'; renderHome(); }
    setNav(h === 'wrong' ? 'wrong' : h === 'stats' ? 'stats' : 'home');
    window.scrollTo(0, 0);
  }

  /* ---------- home ---------- */
  function renderHome() {
    var typeCount = pref.type === 'all' ? TOTAL : COUNTS[pref.type];
    var wrongN = wrongIds().length;
    var acc = rateOf(store.stats.total, store.stats.correct);

    var typeBtns = [['all', '全部', TOTAL], ['single', '单选题', COUNTS.single],
                    ['multi', '多选题', COUNTS.multi], ['short', '简答题', COUNTS.short]]
      .map(function (x) {
        return '<button data-type="' + x[0] + '"' + (pref.type === x[0] ? ' class="on"' : '') + '>' +
          esc(x[1]) + '<small>' + x[2] + ' 题</small></button>';
      }).join('');

    var modeBtns = [['order', '顺序', '按题库顺序'], ['random', '随机', '打乱出题']]
      .map(function (x) {
        return '<button data-mode="' + x[0] + '"' + (pref.mode === x[0] ? ' class="on"' : '') + '>' +
          esc(x[1]) + '<small>' + esc(x[2]) + '</small></button>';
      }).join('');

    $('#app').innerHTML =
      '<section class="card hero">' +
        '<h1>开始刷题</h1>' +
        '<p>选择题型与出题方式即可开始，答题进度与错题自动保存在本机浏览器。</p>' +
        '<div class="hero-stats">' +
          '<div><b>' + TOTAL + '</b><span>题目总数</span></div>' +
          '<div><b>' + COUNTS.single + '</b><span>单选题</span></div>' +
          '<div><b>' + COUNTS.multi + '</b><span>多选题</span></div>' +
          '<div><b>' + COUNTS.short + '</b><span>简答题</span></div>' +
        '</div>' +
      '</section>' +

      '<section class="card setup">' +
        '<h2>题型</h2>' +
        '<div class="field"><div class="seg" id="typeSeg">' + typeBtns + '</div></div>' +
        '<h2 style="margin-top:20px">出题方式</h2>' +
        '<div class="field"><div class="seg" id="modeSeg">' + modeBtns + '</div></div>' +
        '<div class="start-row">' +
          '<button class="btn primary big" id="startBtn">开始刷题</button>' +
          '<span class="start-hint">本次共 ' + typeCount + ' 题</span>' +
        '</div>' +
      '</section>' +

      '<div class="entries">' +
        '<a class="card entry" href="#wrong">' +
          '<span><span class="entry-t">错题本</span>' +
          '<span class="entry-d">答错的题会自动收录</span></span>' +
          '<span class="entry-n">' + wrongN + '</span>' +
        '</a>' +
        '<a class="card entry" href="#stats">' +
          '<span><span class="entry-t">刷题统计</span>' +
          '<span class="entry-d">累计正确率 ' + acc + '%</span></span>' +
          '<span class="entry-n">' + store.stats.total + '</span>' +
        '</a>' +
      '</div>';

    $('#typeSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-type]');
      if (!b) return;
      pref.type = b.getAttribute('data-type');
      savePref();
      renderHome();
    });

    $('#modeSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-mode]');
      if (!b) return;
      pref.mode = b.getAttribute('data-mode');
      savePref();
      renderHome();
    });

    $('#startBtn').addEventListener('click', function () {
      startPractice({ type: pref.type, mode: pref.mode });
    });
  }

  /* ---------- practice ---------- */
  function typeTag(t) {
    return '<span class="tag ' + t + '">' + TYPE_NAME[t] + '</span>';
  }

  function renderPractice() {
    view = 'practice';
    setNav(session && session.source === 'wrong' ? 'wrong' : 'home');

    if (!session) { route(); return; }
    if (session.idx >= session.items.length) { renderSummary(); return; }

    var item = currentItem();
    var R = session.results[session.idx];
    var answered = !!R && R.correct !== null && typeof R.correct === 'boolean';
    var revealed = !!R && (answered || R.correct === null);

    var pct = Math.round(((session.idx) / session.items.length) * 100);

    var optHtml = '';
    if (item.opts) {
      item.opts.forEach(function (o) {
        var cls = 'opt';
        if (answered) {
          cls += ' locked';
          var isAns = item.answer.indexOf(o.k) >= 0;
          var picked = (R.chosen || []).indexOf(o.k) >= 0;
          if (isAns) cls += ' correct';
          else if (picked) cls += ' wrong';
          else cls += ' dim';
        } else if (R && (R.chosen || []).indexOf(o.k) >= 0) {
          cls += ' selected';
        }
        optHtml += '<button class="' + cls + '" data-k="' + o.k + '"' + (answered ? ' disabled' : '') + '>' +
          '<span class="key">' + o.k + '</span>' +
          '<span class="txt">' + esc(o.t) + '</span></button>';
      });
    }

    var hint = '';
    if (!item.opts) hint = '简答题：在下方写出你的答案，提交后自动与参考答案比对要点。';
    else if (item.type === 'multi') hint = '多选题：选出全部正确答案后提交。';

    var chosenNow = (R && R.chosen) ? R.chosen : [];
    var actions = '';
    if (!item.opts) {
      if (answered) {
        actions = '<button class="btn primary" id="nextBtn">下一题</button>';
      } else if (!revealed) {
        actions = '<button class="btn primary" id="submitShort">提交答案</button>' +
          '<button class="btn ghost sm" id="revealBtn">不会，直接看答案</button>';
      } else {
        actions = '';
      }
    } else if (item.type === 'single') {
      actions = answered ? '<button class="btn primary" id="nextBtn">下一题</button>' : '';
    } else {
      actions = answered
        ? '<button class="btn primary" id="nextBtn">下一题</button>'
        : '<button class="btn primary" id="submitBtn"' +
          (chosenNow.length ? '' : ' disabled') + '>提交答案</button>';
    }

    var cmp = (R && R.cmp) ? R.cmp : null;

    var shortBox = '';
    if (!item.opts) {
      if (answered || revealed) {
        shortBox = '<div class="short-answer"><span class="lab">参考答案</span>' + esc(item.a) + '</div>';
      } else {
        shortBox = '<div class="short-editor">' +
          '<textarea id="shortInput" class="short-input" rows="5" placeholder="在这里写下你的答案，可以按要点分条写…">' +
            esc((R && R.text) || '') +
          '</textarea>' +
          '<div class="short-tip">提交后自动比对参考答案的要点，命中率达到 80% 判定为正确；按 Ctrl / ⌘ + Enter 也可提交。</div>' +
        '</div>';
      }
    }

    var selfAssess = '';
    if (!item.opts && revealed && !answered) {
      selfAssess = '<div class="actions">' +
        '<button class="btn" id="selfOk">我答对了</button>' +
        '<button class="btn" id="selfNo">我答错了</button>' +
        '<span class="start-hint">自评结果会计入统计</span></div>';
    }

    var feedback = '';
    if (answered) {
      if (item.opts) {
        feedback = '<div class="feedback ' + (R.correct ? 'ok' : 'bad') + '">' +
          '<b>' + (R.correct ? '回答正确' : '回答错误') + '</b>' +
          '　正确答案：<span class="ans">' + esc(item.answer) + '</span>' +
          (R.correct ? '' : '　你的选择：<span class="ans">' + esc((R.chosen || []).join('')) + '</span>') +
          '</div>';
      } else if (cmp) {
        var cpct = Math.round(cmp.score * 100);
        var verdict = cmp.correct ? '回答正确' : (cpct >= 50 ? '回答不完整' : '回答错误');
        feedback = '<div class="feedback ' + (cmp.correct ? 'ok' : 'bad') + '">' +
            '<b>' + verdict + '</b>　要点命中 ' + cmp.hit + ' / ' + cmp.total +
            '　覆盖度 <span class="ans">' + cpct + '%</span></div>' +
          '<div class="cmp">' +
            '<div class="cmp-head"><span class="lab">你的作答</span>' +
              '<span class="cmp-mine">' + esc(cmp.text) + '</span></div>' +
            '<ul class="cmp-list">' + cmp.points.map(function (p) {
              return '<li class="' + (p.hit ? 'hit' : 'miss') + '">' +
                '<span class="mk">' + (p.hit ? '✓' : '✗') + '</span>' +
                '<span class="tx">' + esc(p.t) + '</span></li>';
            }).join('') + '</ul>' +
            '<div class="cmp-foot"><span>判定不符？</span>' +
              '<button class="link" id="markOk">改为答对</button>' +
              '<button class="link" id="markNo">改为答错</button></div>' +
          '</div>';
      } else {
        feedback = '<div class="feedback ' + (R.correct ? 'ok' : 'bad') + '">' +
          '<b>' + (R.correct ? '已标记为掌握' : '已加入错题本') + '</b>' +
          '　正确答案见上方参考答案。</div>';
      }
    }

    $('#app').innerHTML =
      '<div class="pbar-top">' +
        '<div class="pmeta">' + typeTag(item.type) +
          '<span>第 ' + (session.idx + 1) + ' / ' + session.items.length + ' 题</span>' +
          (session.source === 'wrong' ? '<span class="tag">错题练习</span>' : '') +
        '</div>' +
        '<button class="btn ghost sm" id="quitBtn">退出</button>' +
      '</div>' +
      '<div class="progress"><i style="width:' + pct + '%"></i></div>' +
      '<section class="card qcard">' +
        '<p class="qstem">' + esc(item.q) + '</p>' +
        (hint && !answered ? '<p class="qhint">' + hint + '</p>' : '') +
        (item.opts ? '<div class="opts">' + optHtml + '</div>' : '') +
        shortBox +
        feedback +
        '<div class="actions" id="actions">' + actions + '</div>' +
        selfAssess +
      '</section>' +
      '<div class="nav-row">' +
        '<button class="btn" id="prevBtn"' + (session.idx === 0 ? ' disabled' : '') + '>上一题</button>' +
        '<span></span>' +
      '</div>';

    bindPractice(item, R, answered);
  }

  function bindPractice(item, R, answered) {
    var optsBox = $('.opts');
    if (optsBox && !answered) {
      optsBox.addEventListener('click', function (e) {
        var b = e.target.closest('.opt');
        if (!b) return;
        var k = b.getAttribute('data-k');
        if (item.type === 'single') {
          submitChoice([k]);
        } else {
          var cur = session.results[session.idx];
          var chosen = (cur && cur.chosen) ? cur.chosen.slice() : [];
          var i = chosen.indexOf(k);
          if (i >= 0) chosen.splice(i, 1); else chosen.push(k);
          session.results[session.idx] = { chosen: chosen, correct: null };
          renderPractice();
        }
      });
    }

    var submitBtn = $('#submitBtn');
    if (submitBtn) {
      submitBtn.addEventListener('click', function () {
        var cur = session.results[session.idx];
        var chosen = (cur && cur.chosen) ? cur.chosen.slice() : [];
        if (!chosen.length) { toast('请先选择答案'); return; }
        submitChoice(chosen);
      });
    }

    var nextBtn = $('#nextBtn');
    if (nextBtn) nextBtn.addEventListener('click', goNext);

    var prevBtn = $('#prevBtn');
    if (prevBtn) prevBtn.addEventListener('click', function () {
      if (session.idx > 0) { session.idx -= 1; renderPractice(); }
    });

    var quitBtn = $('#quitBtn');
    if (quitBtn) quitBtn.addEventListener('click', function () { go('#home'); });

    var revealBtn = $('#revealBtn');
    if (revealBtn) revealBtn.addEventListener('click', function () {
      session.results[session.idx] = { chosen: [], correct: null };
      renderPractice();
    });

    var selfOk = $('#selfOk');
    if (selfOk) selfOk.addEventListener('click', function () { finishShort(true); });
    var selfNo = $('#selfNo');
    if (selfNo) selfNo.addEventListener('click', function () { finishShort(false); });

    var submitShortBtn = $('#submitShort');
    if (submitShortBtn) submitShortBtn.addEventListener('click', submitShort);

    var shortInput = $('#shortInput');
    if (shortInput) {
      shortInput.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submitShort(); }
      });
    }

    var markOk = $('#markOk');
    if (markOk) markOk.addEventListener('click', function () { amendShort(true); });
    var markNo = $('#markNo');
    if (markNo) markNo.addEventListener('click', function () { amendShort(false); });
  }

  /* ---------- 简答题：文本比对 ---------- */
  function normText(s) {
    return String(s == null ? '' : s)
      .replace(/[\s\u3000]+/g, '')
      .replace(/[，。、；：？！“”‘’（）《》【】·,.;:?!"'()\[\]<>…—\-~]/g, '')
      .toLowerCase();
  }

  function bigramCount(s) {
    var m = {};
    for (var i = 0; i < s.length - 1; i++) {
      var g = s.substr(i, 2);
      m[g] = (m[g] || 0) + 1;
    }
    return m;
  }

  /* 单个要点被用户答案覆盖的比例（0~1） */
  function coverageOf(point, userNorm) {
    var p = normText(point);
    if (!p || !userNorm) return 0;
    if (userNorm.indexOf(p) >= 0) return 1;
    var bp = bigramCount(p), bu = bigramCount(userNorm);
    var hit = 0, tot = 0;
    Object.keys(bp).forEach(function (g) {
      tot += bp[g];
      hit += Math.min(bp[g], bu[g] || 0);
    });
    return tot ? hit / tot : 0;
  }

  /* 参考答案按标点切成若干要点 */
  function splitPoints(ans) {
    return String(ans || '')
      .split(/[，。；、：？！\n]+/)
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return normText(s).length >= 4; });
  }

  function compareShort(item, text) {
    var userNorm = normText(text);
    var pts = splitPoints(item.a);
    if (!pts.length) pts = [item.a];

    var points = pts.map(function (t) {
      var c = coverageOf(t, userNorm);
      return { t: t, c: c, hit: c >= 0.7 };
    });
    var sum = points.reduce(function (a, p) { return a + Math.min(1, p.c); }, 0);
    var score = sum / points.length;
    return {
      points: points,
      total: points.length,
      hit: points.filter(function (p) { return p.hit; }).length,
      score: score,
      correct: score >= 0.8,
      text: text
    };
  }

  function submitShort() {
    var item = currentItem();
    var R = session.results[session.idx];
    if (R && typeof R.correct === 'boolean') return;

    var el = $('#shortInput');
    var text = el ? el.value.trim() : '';
    if (normText(text).length < 4) {
      toast('答案太短了，请补充后再提交');
      if (el) el.focus();
      return;
    }
    var cmp = compareShort(item, text);
    session.results[session.idx] = { chosen: [], correct: cmp.correct, cmp: cmp, text: text };
    record(item, cmp.correct);
    renderPractice();
  }

  /* 人工改写判定：撤销上一次记录后按新结果重记 */
  function amendShort(correct) {
    var item = currentItem();
    var R = session.results[session.idx];
    if (!R || typeof R.correct !== 'boolean' || R.correct === correct) return;

    var s = store.stats;
    s.total = Math.max(0, s.total - 1);
    if (R.correct) s.correct = Math.max(0, s.correct - 1);
    var bt = s.byType[item.type];
    bt.t = Math.max(0, bt.t - 1);
    if (R.correct) bt.c = Math.max(0, bt.c - 1);
    var dk = dayKey();
    if (s.days[dk]) {
      s.days[dk].t = Math.max(0, s.days[dk].t - 1);
      if (R.correct) s.days[dk].c = Math.max(0, s.days[dk].c - 1);
    }
    if (!R.correct) {
      var w = store.wrong[item.id];
      if (w) {
        w.count -= 1;
        if (w.count <= 0) delete store.wrong[item.id];
      }
    }
    R.correct = correct;
    record(item, correct);
    renderPractice();
  }

  function submitChoice(chosen) {
    var item = currentItem();
    if (session.results[session.idx] && session.results[session.idx].correct !== null) return;

    var ans = item.answer.split('').sort().join('');
    var got = chosen.slice().sort().join('');
    var correct = ans === got;

    session.results[session.idx] = { chosen: chosen.slice(), correct: correct };
    record(item, correct);
    renderPractice();
  }

  function finishShort(ok) {
    var item = currentItem();
    var R = session.results[session.idx];
    if (R && typeof R.correct === 'boolean') return;
    session.results[session.idx] = { chosen: [], correct: ok };
    record(item, ok);
    renderPractice();
  }

  function goNext() {
    session.idx += 1;
    if (session.idx >= session.items.length) renderSummary();
    else { renderPractice(); window.scrollTo(0, 0); }
  }

  /* ---------- summary ---------- */
  function renderSummary() {
    view = 'summary';
    var total = session.items.length;
    var done = 0;
    var right = 0;
    Object.keys(session.results).forEach(function (k) {
      var r = session.results[k];
      if (r && typeof r.correct === 'boolean') {
        done += 1;
        if (r.correct) right += 1;
      }
    });
    var acc = done ? Math.round((right / done) * 100) : 0;
    window.scrollTo(0, 0);

    $('#app').innerHTML =
      '<section class="card summary">' +
        '<h2>本轮完成</h2>' +
        '<div class="pct">' + acc + '%</div>' +
        '<div class="sub">答对 ' + right + ' 题 / 共作答 ' + done + ' 题　（题库 ' + total + ' 题）</div>' +
        '<div class="summary-actions">' +
          '<button class="btn primary big" id="againBtn">再来一轮</button>' +
          '<button class="btn big" id="backHome">返回首页</button>' +
        '</div>' +
      '</section>';

    $('#againBtn').addEventListener('click', function () {
      startPractice({ type: session.type, mode: session.mode, source: session.source });
    });
    $('#backHome').addEventListener('click', function () { go('#home'); });
  }

  /* ---------- wrong book ---------- */
  function renderWrong() {
    var ids = wrongIds();
    ids.sort(function (a, b) { return (store.wrong[b].ts || 0) - (store.wrong[a].ts || 0); });

    var toolbar = '';
    var list = '';

    if (!ids.length) {
      list = '<div class="card empty"><div class="big">✓</div>' +
        '<p>错题本是空的。答错的题目会自动出现在这里。</p>' +
        '<a class="btn" href="#home">去刷题</a></div>';
    } else {
      toolbar = '<div class="start-row" style="border-top:0;padding-top:0;margin:0 0 16px">' +
        '<button class="btn primary" id="practiceWrong">练习全部错题（' + ids.length + '）</button>' +
        '<button class="btn danger sm" id="clearWrong" style="margin-left:auto">清空错题本</button>' +
        '</div>';

      list = '<div class="wrong-list">';
      ids.forEach(function (id) {
        var it = MAP[id];
        if (!it) return;
        var w = store.wrong[id];
        var d = new Date(w.ts || Date.now());
        var when = (d.getMonth() + 1) + '月' + d.getDate() + '日';
        list += '<div class="wrong-item" data-id="' + it.id + '">' +
          '<div class="wrong-body">' +
            '<p class="wrong-q">' + esc(it.q) + '</p>' +
            '<div class="wrong-meta">' + typeTag(it.type) +
              '<span>错误 ' + (w.count || 1) + ' 次</span>' +
              '<span>加入于 ' + when + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="wrong-act"><button class="link" data-remove="' + it.id + '">移除</button></div>' +
        '</div>';
      });
      list += '</div>';
    }

    $('#app').innerHTML =
      '<h1 class="page-title">错题本</h1>' +
      '<p class="page-sub">共 ' + ids.length + ' 道待复习。答对后会自动移出。</p>' +
      toolbar + list;

    if (!ids.length) return;

    $('#practiceWrong').addEventListener('click', function () {
      startPractice({ source: 'wrong', mode: 'order' });
    });

    $('#clearWrong').addEventListener('click', function () {
      if (!confirm('确定清空全部 ' + wrongIds().length + ' 道错题吗？')) return;
      store.wrong = {};
      save();
      updateBadge();
      renderWrong();
      toast('错题本已清空');
    });

  }

  /* ---------- 错题本行点击（全局委托，只绑定一次） ---------- */
  function bindGlobalDelegates() {
    $('#app').addEventListener('click', function (e) {
      if (view !== 'wrong') return;
      var rm = e.target.closest('[data-remove]');
      if (rm) {
        e.stopPropagation();
        delete store.wrong[rm.getAttribute('data-remove')];
        save(); updateBadge(); renderWrong();
        toast('已移除');
        return;
      }
      var row = e.target.closest('.wrong-item');
      if (row) {
        startPractice({ source: 'wrong', mode: 'order', startId: row.getAttribute('data-id') });
      }
    });
  }

  /* ---------- stats ---------- */
  function renderStats() {
    var s = store.stats;
    var acc = rateOf(s.total, s.correct);
    var today = s.days[dayKey()] || { t: 0, c: 0 };
    var wrongN = wrongIds().length;

    var rows = TYPE_ORDER.map(function (t) {
      var b = s.byType[t];
      return '<tr><td>' + TYPE_NAME[t] + '</td>' +
        '<td class="num">' + b.t + '</td>' +
        '<td class="num">' + b.c + '</td>' +
        '<td class="num rate">' + rateOf(b.t, b.c) + '%</td></tr>';
    }).join('');

    // 最近 7 天
    var days = [];
    for (var i = 6; i >= 0; i--) {
      var d = new Date();
      d.setDate(d.getDate() - i);
      var k = dayKey(d);
      var rec = s.days[k] || { t: 0, c: 0 };
      days.push({ label: (d.getMonth() + 1) + '/' + d.getDate(), t: rec.t, c: rec.c, today: i === 0 });
    }
    var max = Math.max.apply(null, days.map(function (x) { return x.t; }).concat([1]));
    var chart = days.map(function (x) {
      var h = x.t ? Math.max(4, Math.round((x.t / max) * 80)) : 2;
      return '<div class="col' + (x.t ? ' has' : '') + '">' +
        '<span class="val">' + (x.t || '') + '</span>' +
        '<div class="bar" style="height:' + h + '%"></div>' +
        '<span class="lbl">' + x.label + '</span></div>';
    }).join('');

    $('#app').innerHTML =
      '<h1 class="page-title">刷题统计</h1>' +
      '<p class="page-sub">数据仅保存在本机，清除浏览器数据会一并丢失。</p>' +

      '<div class="stat-grid">' +
        '<div class="stat"><b>' + s.total + '</b><span>累计答题</span></div>' +
        '<div class="stat"><b>' + acc + '%</b><span>总正确率</span></div>' +
        '<div class="stat"><b>' + today.t + '</b><span>今日答题</span></div>' +
        '<div class="stat"><b>' + wrongN + '</b><span>待复习错题</span></div>' +
      '</div>' +

      '<section class="card panel">' +
        '<h3>分题型</h3>' +
        '<table class="tbl"><thead><tr>' +
        '<th>题型</th><th class="num">作答</th><th class="num">答对</th><th class="num">正确率</th>' +
        '</tr></thead><tbody>' + rows + '</tbody></table>' +
      '</section>' +

      '<section class="card panel">' +
        '<h3>最近 7 天</h3>' +
        '<div class="chart">' + chart + '</div>' +
      '</section>' +

      '<section class="card panel">' +
        '<h3>数据管理</h3>' +
        '<p style="margin:0 0 14px;color:var(--muted);font-size:13px">' +
          '清空后累计统计与错题本都会重置，且无法恢复。</p>' +
        '<button class="btn danger" id="resetAll">清空全部数据</button>' +
      '</section>';

    $('#resetAll').addEventListener('click', function () {
      if (!confirm('确定清空所有答题记录和错题吗？此操作无法撤销。')) return;
      store = defaults();
      save();
      updateBadge();
      renderStats();
      toast('数据已清空');
    });
  }

  /* ---------------- keyboard ---------------- */
  document.addEventListener('keydown', function (e) {
    if (view !== 'practice' || !session) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    var item = currentItem();
    var R = session.results[session.idx];
    var answered = !!R && typeof R.correct === 'boolean';

    if (e.key === 'Enter') {
      if (answered) { e.preventDefault(); goNext(); }
      else if (item.type === 'multi') {
        var cur = session.results[session.idx];
        if (cur && cur.chosen && cur.chosen.length) { e.preventDefault(); submitChoice(cur.chosen); }
      }
      return;
    }

    if (item.opts && !answered) {
      var n = parseInt(e.key, 10);
      var letter = null;
      if (!isNaN(n) && n >= 1 && n <= item.opts.length) letter = item.opts[n - 1].k;
      else if (/^[a-eA-E]$/.test(e.key)) letter = e.key.toUpperCase();
      if (letter && item.answer.length >= 0) {
        var exists = item.opts.some(function (o) { return o.k === letter; });
        if (exists) {
          e.preventDefault();
          if (item.type === 'single') submitChoice([letter]);
          else {
            var c2 = (R && R.chosen) ? R.chosen.slice() : [];
            var i = c2.indexOf(letter);
            if (i >= 0) c2.splice(i, 1); else c2.push(letter);
            session.results[session.idx] = { chosen: c2, correct: null };
            renderPractice();
          }
        }
      }
    }
  });

  /* ---------------- boot ---------------- */
  function boot() {
    var ft = $('#footTotal');
    if (ft) ft.textContent = TOTAL;
    updateBadge();
    bindGlobalDelegates();

    // 同一 hash 重复点击导航时手动重绘
    $$('a[data-nav], .brand').forEach(function (a) {
      a.addEventListener('click', function () {
        var target = '#' + (a.getAttribute('data-nav') || 'home');
        if (location.hash === target || (!location.hash && target === '#home')) {
          setTimeout(route, 0);
        }
      });
    });

    if (!location.hash) {
      try { history.replaceState(null, '', '#home'); } catch (e) { location.hash = '#home'; }
    }
    window.addEventListener('hashchange', route);
    route();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

