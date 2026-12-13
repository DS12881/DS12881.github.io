/* Квиз «Что ждёт тебя в любви в 2027». Всё считается в браузере, ничего никуда не отправляется. */
(function () {
  "use strict";

  var TARIFFS = "../#tariffs";
  var DIRECT = "https://ig.me/m/astrologin160";

  var SIGNS = [
    ["♈", "Овен"], ["♉", "Телец"], ["♊", "Близнецы"], ["♋", "Рак"],
    ["♌", "Лев"], ["♍", "Дева"], ["♎", "Весы"], ["♏", "Скорпион"],
    ["♐", "Стрелец"], ["♑", "Козерог"], ["♒", "Водолей"], ["♓", "Рыбы"]
  ];

  /* Баллы [R1, R2, R3, R4, R5] по матрице из исходника квиза (веса уже учтены). */
  var QUESTIONS = [
    { sign: true, text: "Какой у тебя знак зодиака?" },
    { text: "Что сейчас происходит в твоей личной жизни?", opts: [
      ["Я свободна",                      [2,0,0,0,0]],
      ["Я в отношениях, и мне хорошо",     [0,2,0,0,0]],
      ["Я в отношениях, но сомневаюсь",    [0,0,2,0,1]],
      ["У нас пауза или расставание",      [0,0,0,2,1]] ] },
    { text: "О чём ты думаешь чаще всего?", opts: [
      ["Хочу встретить своего человека",          [3,0,0,0,0]],
      ["Хочу сохранить наши отношения",           [0,3,0,0,0]],
      ["Хочу понять его чувства",                 [0,0,3,0,0]],
      ["Хочу отпустить прошлое и вернуться к себе",[0,0,0,3,3]] ] },
    { text: "Как ты ведёшь себя в близких отношениях?", opts: [
      ["Иду за сердцем",              [1,1,0,0,0]],
      ["Много думаю и анализирую",    [0,0,1,0,0]],
      ["Держу дистанцию",             [0,0,0,1,1]],
      ["Отдаю больше, чем получаю",   [0,0,0,0,1]] ] },
    { text: "Что для тебя важнее всего в партнёре?", opts: [
      ["Забота и стабильность",            [1,1,0,0,0]],
      ["Уважение моей свободы",            [0,0,0,1,1]],
      ["Страсть и эмоции",                 [1,0,0,0,0]],
      ["Глубокие разговоры и понимание",   [0,1,1,0,0]] ] },
    { text: "Что ты обычно делаешь после ссоры?", opts: [
      ["Стараюсь сразу поговорить",  [0,1,1,0,0]],
      ["Беру паузу, чтобы остыть",   [0,1,0,0,1]],
      ["Замыкаюсь в себе",           [0,0,1,1,0]],
      ["Первой иду мириться",        [0,0,0,0,1]] ] },
    { text: "Какой вечер тебе ближе всего?", opts: [
      ["Тёплый плед, свечи и время для себя", [0,0,0,1,1]],
      ["Прогулка и новые впечатления",       [1,0,0,0,0]],
      ["Душевный разговор до утра",          [0,1,1,0,0]],
      ["Уютный дом и ужин вдвоём",           [0,1,0,0,0]] ] },
    { text: "Чего ты боишься в любви больше всего?", opts: [
      ["Остаться одной",          [2,0,0,0,0]],
      ["Потерять себя",           [0,0,0,0,2]],
      ["Быть обманутой",          [0,0,2,1,0]],
      ["Что чувства остынут",     [0,2,0,0,0]] ] }
  ];
  var TOTAL = QUESTIONS.length;

  /* 5 категорий исходника сводим к 4 результатам: R4 и R5 -> «Год возвращения к себе». */
  var RESULTS = {
    r1: { em: "💗", title: "Твой 2027 — год открытого сердца",
      text: [
        "Судя по твоим ответам, тебе хочется не просто отношений, а настоящей близости. Того самого ощущения, когда рядом с человеком можно быть собой, смеяться над мелочами и не бояться говорить о чувствах.",
        "Пусть главной темой твоего 2027 года станет открытость новому — без необходимости торопить события."
      ],
      tip: "запиши три качества, которые помогут тебе чувствовать себя счастливой рядом с партнёром." },
    r2: { em: "🤍", title: "Твой 2027 — год глубины",
      text: [
        "Для тебя любовь — это не только красивые слова и яркие эмоции. Тебе важно чувствовать, что рядом есть человек, с которым можно разделить обычные дни, мечты и маленькие радости.",
        "Судя по твоим ответам, особенное значение для тебя имеет сохранение близости. Пусть в 2027 году будет больше пространства для искренних разговоров и взаимного внимания."
      ],
      tip: "вспомни, какой маленький совместный момент недавно сделал тебя счастливой." },
    r3: { em: "🌙", title: "Твой 2027 — год ясности",
      text: [
        "Иногда сложнее всего в любви не отсутствие чувств, а неопределённость. Когда хочется понять, что происходит между вами, почему человек отдаляется и чего ты сама ждёшь от этих отношений.",
        "Твои ответы показывают, что сейчас для тебя особенно важна ясность. Пусть 2027 год станет поводом внимательнее прислушиваться к своим желаниям, не пытаясь угадывать чужие мысли."
      ],
      tip: "спроси себя: «Что я чувствую рядом с этим человеком?»" },
    r4: { em: "🌷", title: "Твой 2027 — год возвращения к себе",
      text: [
        "Возможно, ты привыкла заботиться о других, первой идти навстречу и замечать чужие желания раньше собственных. А может быть, в сердце ещё живёт история, которая закончилась или изменилась. И то и другое — повод бережно вернуться к себе.",
        "Судя по твоим ответам, сейчас тебе особенно важно вспомнить, чего хочется именно тебе, и постепенно освобождать место для нового. Пусть это станет одной из главных тем твоего 2027 года."
      ],
      tip: "вспомни занятие, которое когда-то приносило тебе радость, и выдели для него немного времени." }
  };

  var stage = document.getElementById("qstage");
  var progress = document.getElementById("qprogress");
  var bar = document.getElementById("qbar");
  var count = document.getElementById("qcount");
  var back = document.getElementById("qback");

  var step = -1;          // -1 старт, 0..TOTAL-1 вопросы, TOTAL результат
  var answers = [];       // индекс выбранного варианта
  var sign = null;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]; }); }

  function show(html) {
    stage.classList.remove("qcard--in");
    stage.innerHTML = html;
    void stage.offsetWidth;
    stage.classList.add("qcard--in");
    window.scrollTo(0, 0);
  }

  function setProgress() {
    if (step < 0 || step >= TOTAL) { progress.hidden = true; return; }
    progress.hidden = false;
    bar.style.width = Math.round(((step + 1) / TOTAL) * 100) + "%";
    count.textContent = "Вопрос " + (step + 1) + " из " + TOTAL;
  }

  function renderStart() {
    step = -1; setProgress();
    show(
      '<p class="qmoon" aria-hidden="true">☾</p>' +
      '<p class="eyebrow" style="text-align:center">✦ Бесплатный квиз ✦</p>' +
      '<h1 class="qtitle">Что ждёт тебя в любви в <span class="gold">2027</span>?</h1>' +
      '<p class="qlead">Иногда, чтобы открыть новую главу в любви, нужно немного лучше понять себя. Ответь на 8 простых вопросов и узнай, какая тема любви может стать для тебя особенно важной в 2027 году.</p>' +
      '<button type="button" class="btn btn--gold qstart" id="qstart">Начать квиз</button>' +
      '<p class="qmeta">Бесплатно · около 2 минут · без регистрации</p>' +
      '<p class="qnote">Развлекательный формат, не является прогнозом.</p>'
    );
    document.getElementById("qstart").onclick = function () { step = 0; renderQuestion(); };
  }

  function renderQuestion() {
    var q = QUESTIONS[step];
    setProgress();
    var html = '<h2 class="qq">' + esc(q.text) + '</h2><div class="qopts' + (q.sign ? ' qsigns' : '') + '">';
    if (q.sign) {
      for (var i = 0; i < SIGNS.length; i++) {
        html += '<button type="button" class="qopt' + (sign === i ? ' is-sel' : '') + '" data-i="' + i + '"><i aria-hidden="true">' + SIGNS[i][0] + '</i>' + SIGNS[i][1] + '</button>';
      }
    } else {
      for (var j = 0; j < q.opts.length; j++) {
        html += '<button type="button" class="qopt' + (answers[step] === j ? ' is-sel' : '') + '" data-i="' + j + '">' + esc(q.opts[j][0]) + '</button>';
      }
    }
    html += '</div>';
    show(html);
    var btns = stage.querySelectorAll(".qopt");
    for (var k = 0; k < btns.length; k++) {
      btns[k].onclick = function () {
        var idx = +this.getAttribute("data-i");
        if (QUESTIONS[step].sign) sign = idx; else answers[step] = idx;
        this.classList.add("is-sel");
        var next = step + 1;
        setTimeout(function () {
          step = next;
          if (step >= TOTAL) renderResult(); else renderQuestion();
        }, 180);
      };
    }
  }

  function compute() {
    var score = [0, 0, 0, 0, 0], per = [];
    for (var s = 1; s < TOTAL; s++) {
      var pts = QUESTIONS[s].opts[answers[s]][1];
      per[s] = pts;
      for (var r = 0; r < 5; r++) score[r] += pts[r];
    }
    // R4 и R5 объединяем
    var cat = [score[0], score[1], score[2], Math.max(score[3], score[4])];
    var max = Math.max.apply(null, cat);
    var lead = [];
    for (var c = 0; c < 4; c++) if (cat[c] === max) lead.push(c);
    // Разрешение равенства: вопрос 3, затем 2, затем 8, затем 4; потом меньший номер.
    var tie = [2, 1, 7, 3];
    function catPts(ci, qi) {
      var p = per[qi] || [0, 0, 0, 0, 0];
      return ci < 3 ? p[ci] : Math.max(p[3], p[4]);
    }
    for (var t = 0; t < tie.length && lead.length > 1; t++) {
      var best = -1, keep = [];
      for (var l = 0; l < lead.length; l++) best = Math.max(best, catPts(lead[l], tie[t]));
      for (var m = 0; m < lead.length; m++) if (catPts(lead[m], tie[t]) === best) keep.push(lead[m]);
      lead = keep;
    }
    return { key: "r" + (lead[0] + 1), scores: cat };
  }

  function renderResult() {
    step = TOTAL; setProgress();
    var res = compute();
    var R = RESULTS[res.key];
    var signName = sign !== null ? SIGNS[sign][1] : "";
    var html =
      '<div class="rhead">' +
        '<span class="rbadge">Твой результат</span>' +
        '<p class="rem" aria-hidden="true">' + R.em + '</p>' +
        '<h1 class="rtitle" id="rtitle" data-result="' + res.key + '">' + esc(R.title) + '</h1>' +
        (signName ? '<p class="rsign">Твой знак зодиака — ' + esc(signName) + '</p>' : '') +
      '</div><div class="rtext">';
    for (var i = 0; i < R.text.length; i++) html += '<p>' + esc(R.text[i]) + '</p>';
    html += '<p class="rtip"><b>Подсказка на сегодня:</b> ' + esc(R.tip) + '</p></div>' +
      '<div class="offer">' +
        '<h3>Полный разбор — <span class="gold">«Любовный портрет 2027»</span> за 490 ₽</h3>' +
        '<p class="offer__sub">Персональный PDF, около 10 страниц, по твоему имени и знаку зодиака.</p>' +
        '<ul class="list">' +
          '<li>Твой знак в любви и твой стиль любви</li>' +
          '<li>Главная тема любви на 2027 год</li>' +
          '<li>Три периода года: начало, середина и конец</li>' +
          '<li>Что мешает близости и что помогает</li>' +
          '<li>Вопросы к себе и мягкие практики</li>' +
        '</ul>' +
        '<a class="btn btn--gold btn--block" id="btn-tariffs" href="' + TARIFFS + '">Смотреть «Любовный портрет 2027»</a>' +
        '<a class="btn btn--ghost btn--block" id="btn-direct" href="' + DIRECT + '" rel="noopener">Написать в директ</a>' +
      '</div>' +
      '<p class="qnote">Развлекательный формат, не является прогнозом.</p>' +
      '<button type="button" class="restart" id="qrestart">Пройти квиз ещё раз</button>';
    show(html);
    document.getElementById("qrestart").onclick = function () { answers = []; sign = null; renderStart(); };
  }

  back.onclick = function () {
    if (step > 0) { step--; renderQuestion(); }
    else renderStart();
  };

  window.QUIZ_DEBUG = { compute: compute, get answers() { return answers; } };
  renderStart();
})();
