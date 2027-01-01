/* English Polo TEST — вкладка «Подготовка». Данные только в localStorage. */
(function (global) {
  'use strict';

  var PREP_KEY = 'englishPolo.test.prep.v1';
  var APP_KEY = 'englishPolo.test.v1';
  var DAY = 86400000;
  var WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

  var config = { SYNC_URL: '', practice: { english: [], sat: [], toefl: [] } };
  var plan = { months: [] };
  var P = null;
  var ui = { month: '', testKind: 'DET', testDate: '', testScore: '' };

  function today(d) {
    d = d || new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + String(d.getDate()).padStart(2, '0');
  }
  function parseDay(s) { var p = String(s).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function addDays(s, n) { var d = parseDay(s); d.setDate(d.getDate() + n); return today(d); }
  function monthId(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function defaults() {
    return { v: 1, days: {}, goals: {}, tests: [] };
  }
  function load() {
    try {
      var raw = localStorage.getItem(PREP_KEY);
      var d = defaults();
      if (!raw) return d;
      var p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        d.days = p.days && typeof p.days === 'object' ? p.days : {};
        d.goals = p.goals && typeof p.goals === 'object' ? p.goals : {};
        d.tests = Array.isArray(p.tests) ? p.tests : [];
      }
      return d;
    } catch (e) { return defaults(); }
  }
  function save() {
    try { localStorage.setItem(PREP_KEY, JSON.stringify(P)); } catch (e) {}
    maybeSyncCheckins();
  }

  function appDailyDone(day) {
    try {
      var raw = localStorage.getItem(APP_KEY);
      if (!raw) return false;
      var s = JSON.parse(raw);
      return !!(s && s.dailyDone && s.dailyDone[day]);
    } catch (e) { return false; }
  }
  function dayRec(day) {
    if (!P.days[day]) P.days[day] = { english: false, sat: false, training: false };
    return P.days[day];
  }
  function englishDone(day) {
    return appDailyDone(day) || !!(P.days[day] && P.days[day].english);
  }
  function englishStreak() {
    var d = today();
    if (!englishDone(d)) d = addDays(d, -1);
    var n = 0;
    while (englishDone(d)) { n++; d = addDays(d, -1); }
    return n;
  }

  function allGoals() {
    var out = [];
    (plan.months || []).forEach(function (m) {
      (m.goals || []).forEach(function (g) { out.push(g); });
    });
    return out;
  }
  function goalsProgress() {
    var goals = allGoals();
    var done = goals.filter(function (g) { return !!P.goals[g.id]; }).length;
    var pct = goals.length ? Math.round(done / goals.length * 100) : 0;
    return { done: done, total: goals.length, pct: pct };
  }

  function practiceButtons(list) {
    if (!list || !list.length) return '';
    return list.map(function (item) {
      return '<a class="btn sm prep-link" href="' + esc(item.url) + '" target="_blank" rel="noopener noreferrer">Позаниматься бесплатно · ' + esc(item.label) + '</a>';
    }).join('');
  }

  function currentPlanMonth() {
    var id = monthId();
    var months = plan.months || [];
    if (!months.length) return id;
    if (id < months[0].id) return months[0].id;
    if (id > months[months.length - 1].id) return months[months.length - 1].id;
    return id;
  }

  function render(view) {
    if (!P) P = load();
    if (!ui.month) ui.month = currentPlanMonth();
    if (!ui.testDate) ui.testDate = today();

    var t = today();
    var rec = dayRec(t);
    var autoEn = appDailyDone(t);
    var enOn = englishDone(t);
    var satOn = !!rec.sat;
    var trOn = !!rec.training;
    var streak = englishStreak();
    var prog = goalsProgress();
    var html = '';

    html += '<div class="hero"><div class="big">📋</div><h1>Подготовка</h1>' +
      '<p class="muted">Ежедневные галочки, план до января 2028 и пробные тесты. Всё хранится только на этом телефоне.</p>' +
      '<p class="small muted">Это тестовая копия. Прогресс живого English Polo сюда не переносится и не меняется.</p></div>';

    html += '<div class="grid2">' +
      '<div class="card" style="margin:0;text-align:center"><b style="font-size:24px">🔥 ' + streak + '</b><div class="small muted">дней подряд с английским</div></div>' +
      '<div class="card" style="margin:0;text-align:center"><b style="font-size:24px">' + prog.pct + '%</b><div class="small muted">целей плана выполнено</div></div></div>';

    html += '<h2>Последние 7 дней · английский</h2><div class="card"><div class="weekstrip">';
    for (var i = 6; i >= 0; i--) {
      var ds = addDays(t, -i);
      var d = parseDay(ds);
      html += '<div class="weekcell' + (englishDone(ds) ? ' on' : '') + (i === 0 ? ' today' : '') + '"><b>' + d.getDate() + '</b><span>' + WEEKDAYS[d.getDay()] + '</span></div>';
    }
    html += '</div></div>';

    html += '<h2>Сегодня</h2>';
    html += checkCard('english', 'Английский 30–45 мин', enOn, autoEn,
      autoEn ? 'Засчитано: сегодняшняя тренировка в приложении уже пройдена.' : 'Можно отметить вручную или пройти тренировку во вкладке «Сегодня».',
      practiceButtons(config.practice.english));
    html += checkCard('sat', 'SAT 20–30 мин', satOn, false, 'Короткая ежедневная практика.',
      practiceButtons(config.practice.sat));
    html += checkCard('training', 'Тренировка', trOn, false, 'Вода, зал или другая тренировка дня.', '');

    html += '<div class="card"><h3>TOEFL</h3><p class="small muted">Официальная бесплатная практика ETS, если понадобится запасной экзамен.</p>' +
      practiceButtons(config.practice.toefl) + '</div>';

    html += '<h2>Прогресс плана</h2><div class="card">' +
      '<div class="bar-label" style="margin-top:0"><span>Цели месяцев</span><span>' + prog.done + ' / ' + prog.total + '</span></div>' +
      '<div class="progress g"><i style="width:' + prog.pct + '%"></i></div>' +
      '<div class="small muted" style="margin-top:6px">' + prog.pct + '% выполнено</div></div>';

    html += '<h2>Цели по месяцам</h2><p class="muted small">Январь 2027 → январь 2028. Отмечай цель, когда она сделана.</p>';
    html += '<div class="chips">';
    (plan.months || []).forEach(function (m) {
      html += '<button class="chip' + (ui.month === m.id ? ' active' : '') + '" data-prep="month" data-id="' + esc(m.id) + '">' + esc(m.title.replace(' 20', ' ’')) + '</button>';
    });
    html += '</div>';
    (plan.months || []).forEach(function (m) {
      var open = m.id === ui.month;
      var gDone = (m.goals || []).filter(function (g) { return !!P.goals[g.id]; }).length;
      html += '<div class="month' + (open ? ' current' : '') + '" id="prep-month-' + esc(m.id) + '"><div class="bar-label" style="margin-top:0"><span><b>' + esc(m.title) + '</b>' +
        (m.id === currentPlanMonth() ? ' <span class="tag">сейчас</span>' : '') + '</span><span class="tag y">' + gDone + '/' + (m.goals || []).length + '</span></div>';
      (m.goals || []).forEach(function (g) {
        var on = !!P.goals[g.id];
        html += '<label class="prep-check"><input type="checkbox" data-prep="goal" data-id="' + esc(g.id) + '"' + (on ? ' checked' : '') + '><span>' + esc(g.text) + '</span></label>';
      });
      html += '</div>';
    });

    html += '<h2>Пробный тест раз в месяц</h2><div class="card">' +
      '<p class="small muted">Запиши результат бесплатного DET или SAT. Так видно, растёт ли балл.</p>' +
      '<div class="prep-form">' +
      '<label>Дата<input type="date" id="prepTestDate" value="' + esc(ui.testDate) + '"></label>' +
      '<label>Тест<select id="prepTestKind"><option value="DET"' + (ui.testKind === 'DET' ? ' selected' : '') + '>DET</option><option value="SAT"' + (ui.testKind === 'SAT' ? ' selected' : '') + '>SAT</option></select></label>' +
      '<label>Балл<input type="number" id="prepTestScore" inputmode="numeric" min="0" max="1600" placeholder="' + (ui.testKind === 'SAT' ? '400–1600' : '10–160') + '" value="' + esc(ui.testScore) + '"></label>' +
      '</div><button class="btn primary" data-prep="addTest" style="margin-top:10px">Сохранить результат</button></div>';

    html += renderTests();
    view.innerHTML = html;
    bindForm();
    if (ui.scrollMonth) {
      var target = document.getElementById('prep-month-' + ui.month);
      if (target) target.scrollIntoView({ block: 'start' });
      ui.scrollMonth = false;
    }
  }

  function checkCard(id, title, on, locked, hint, links) {
    return '<div class="card prep-task"><label class="prep-check big"><input type="checkbox" data-prep="day" data-id="' + id + '"' +
      (on ? ' checked' : '') + (locked ? ' disabled' : '') + '><span><b>' + esc(title) + '</b><div class="small muted">' + esc(hint) + '</div></span></label>' +
      (links ? '<div class="prep-links">' + links + '</div>' : '') + '</div>';
  }

  function renderTests() {
    var tests = (P.tests || []).slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    var html = '<div class="card">';
    if (!tests.length) {
      html += '<p class="muted">Пока нет записей. После пробного теста добавь дату и балл.</p></div>';
      return html;
    }
    html += trendHtml(tests.filter(function (x) { return x.kind === 'DET'; }), 'DET', 160) +
      trendHtml(tests.filter(function (x) { return x.kind === 'SAT'; }), 'SAT', 1600);
    tests.forEach(function (x) {
      html += '<div class="score-row"><div><b>' + esc(x.kind) + ' · ' + esc(String(x.score)) + '</b><div class="small muted">' + esc(x.date) + '</div></div>' +
        '<button class="btn sm ghost" data-prep="delTest" data-id="' + esc(x.id) + '">Удалить</button></div>';
    });
    html += '</div>';
    return html;
  }

  function trendHtml(list, kind, max) {
    if (!list.length) return '';
    var chrono = list.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var last = chrono[chrono.length - 1];
    var prev = chrono.length > 1 ? chrono[chrono.length - 2] : null;
    var delta = prev ? (last.score - prev.score) : 0;
    var note = prev ? ((delta > 0 ? '+' : '') + delta + ' к прошлому') : 'первая запись';
    var html = '<div class="small muted" style="margin:4px 0 8px">' + kind + ': последний ' + last.score + ' · ' + note + '</div><div class="trend">';
    chrono.slice(-8).forEach(function (x) {
      var h = Math.max(8, Math.round((Number(x.score) / max) * 72));
      html += '<div class="trend-col" title="' + esc(x.date) + '"><i style="height:' + h + 'px"></i><span>' + esc(String(x.score)) + '</span></div>';
    });
    return html + '</div>';
  }

  function bindForm() {
    var date = document.getElementById('prepTestDate');
    var kind = document.getElementById('prepTestKind');
    var score = document.getElementById('prepTestScore');
    if (date) date.addEventListener('change', function () { ui.testDate = date.value; });
    if (kind) kind.addEventListener('change', function () { ui.testKind = kind.value; });
    if (score) score.addEventListener('input', function () { ui.testScore = score.value; });
  }

  function toast(msg) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg; t.classList.add('show');
    setTimeout(function () { t.classList.remove('show'); }, 1800);
  }

  function addTest() {
    var dateEl = document.getElementById('prepTestDate');
    var kindEl = document.getElementById('prepTestKind');
    var scoreEl = document.getElementById('prepTestScore');
    var date = (dateEl && dateEl.value) || today();
    var kind = (kindEl && kindEl.value) || 'DET';
    var score = Number(scoreEl && scoreEl.value);
    if (!date) { toast('Укажи дату'); return false; }
    if (!isFinite(score) || score <= 0) { toast('Укажи балл'); return false; }
    if (kind === 'DET' && (score < 10 || score > 160)) { toast('DET обычно от 10 до 160'); return false; }
    if (kind === 'SAT' && (score < 400 || score > 1600)) { toast('SAT обычно от 400 до 1600'); return false; }
    P.tests.push({ id: String(Date.now()), date: date, kind: kind, score: Math.round(score) });
    ui.testScore = '';
    ui.testDate = date;
    ui.testKind = kind;
    save();
    toast('Результат сохранён');
    return true;
  }

  function handleChange(el) {
    if (!el || !el.dataset) return false;
    if (!P) P = load();
    if (el.dataset.prep === 'day') {
      var rec = dayRec(today());
      rec[el.dataset.id] = !!el.checked;
      save();
      return true;
    }
    if (el.dataset.prep === 'goal') {
      P.goals[el.dataset.id] = !!el.checked;
      save();
      return true;
    }
    return false;
  }

  function handleClick(el) {
    if (!el || !el.dataset || !el.dataset.prep) return false;
    if (!P) P = load();
    if (el.dataset.prep === 'month') { ui.month = el.dataset.id; ui.scrollMonth = true; return true; }
    if (el.dataset.prep === 'addTest') return addTest();
    if (el.dataset.prep === 'delTest') {
      P.tests = P.tests.filter(function (x) { return x.id !== el.dataset.id; });
      save();
      toast('Запись удалена');
      return true;
    }
    return false;
  }

  /* Optional later weekly sync of check-in booleans. Disabled while SYNC_URL is empty. */
  function maybeSyncCheckins() {
    var url = String((config && config.SYNC_URL) || '').trim();
    if (!url) return;
    var payload = {
      v: 1,
      sentAt: new Date().toISOString(),
      days: {},
      goals: P.goals || {}
    };
    Object.keys(P.days || {}).forEach(function (day) {
      var rec = P.days[day] || {};
      payload.days[day] = {
        english: englishDone(day),
        sat: !!rec.sat,
        training: !!rec.training
      };
    });
    try {
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        mode: 'cors'
      }).catch(function () {});
    } catch (e) {}
  }

  function reset() {
    P = defaults();
    try { localStorage.removeItem(PREP_KEY); } catch (e) {}
  }

  function init(cfg, pl) {
    config = cfg || config;
    plan = pl || plan;
    P = load();
    ui.month = currentPlanMonth();
    ui.testDate = today();
  }

  global.PoloPrep = {
    init: init,
    render: render,
    handleClick: handleClick,
    handleChange: handleChange,
    reset: reset,
    englishStreak: englishStreak
  };
})(window);
