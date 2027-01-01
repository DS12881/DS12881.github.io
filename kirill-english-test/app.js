/* English Polo — PWA для Кирилла. Без внешних зависимостей. */
(function () {
  'use strict';

  var KEY = 'englishPolo.test.v1';
  var PREP_KEY = 'englishPolo.test.prep.v1';
  var DAY = 86400000;
  var SRS_STEPS = [0, 1, 3, 7, 14, 30]; // дни до следующего повтора по уровню
  var KNOWN_LEVEL = 1; // «Знаю» хотя бы раз = фраза засчитана как выученная

  var D = null; // curriculum
  var S = null; // state
  var P = null; // preparation tracker
  var PLAN = null; // monthly prep plan
  var prepMonth = '';
  var view = document.getElementById('view');
  var tab = 'today';
  var session = null;
  var cardState = { month: 0, track: 'all', queue: [], idx: 0, flipped: false };
  var dlgState = null;
  var sosState = { cat: 'all', q: '' };

  // ---------- storage ----------
  function defaults() {
    return {
      v: 1, xp: 0, streak: 0, bestStreak: 0, lastDay: null, activeDays: {},
      startDate: today(), monthOverride: 0, srs: {}, dialogues: {},
      dailyDone: {}, sessions: 0,
      settings: { slow: false, accent: 'en-US', showPhon: true, translateOptions: false }
    };
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      var d = defaults();
      if (!raw) return d;
      var p = JSON.parse(raw);
      for (var k in d) if (p[k] !== undefined) d[k] = p[k];
      d.settings = Object.assign(defaults().settings, p.settings || {});
      return d;
    } catch (e) { return defaults(); }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  function prepDefaults() {
    return { v: 1, daily: {}, goals: {}, scores: [], lastSyncWeek: '' };
  }
  function loadPrep() {
    try {
      var raw = localStorage.getItem(PREP_KEY);
      var d = prepDefaults();
      if (!raw) return d;
      var p = JSON.parse(raw);
      d.daily = p.daily && typeof p.daily === 'object' ? p.daily : {};
      d.goals = p.goals && typeof p.goals === 'object' ? p.goals : {};
      d.scores = Array.isArray(p.scores) ? p.scores : [];
      d.lastSyncWeek = p.lastSyncWeek || '';
      return d;
    } catch (e) { return prepDefaults(); }
  }
  function savePrep() { try { localStorage.setItem(PREP_KEY, JSON.stringify(P)); } catch (e) {} }

  // ---------- dates ----------
  function today(d) {
    d = d || new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + String(d.getDate()).padStart(2, '0');
  }
  function parseDay(s) { var p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]).getTime(); }
  function daysBetween(a, b) { return Math.round((parseDay(b) - parseDay(a)) / DAY); }

  function markActiveDay() {
    var t = today();
    if (S.lastDay === t) return;
    if (S.lastDay && daysBetween(S.lastDay, t) === 1) S.streak += 1; else S.streak = 1;
    S.bestStreak = Math.max(S.bestStreak || 0, S.streak);
    S.lastDay = t;
    S.activeDays[t] = 1;
  }
  function currentStreak() {
    if (!S.lastDay) return 0;
    var diff = daysBetween(S.lastDay, today());
    return diff <= 1 ? S.streak : 0;
  }

  // ---------- helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function seeded(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return function () { h += 0x6D2B79F5; var t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function seededShuffle(a, seed) { var r = seeded(seed); a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function trackById(id) { return D.tracks.filter(function (t) { return t.id === id; })[0] || { title: id, emoji: '' }; }
  function cardById(id) { return D.cards.filter(function (c) { return c.id === id; })[0]; }
  function level(id) { return (S.srs[id] && S.srs[id].lvl) || 0; }
  function isKnown(id) { return level(id) >= KNOWN_LEVEL; }
  function currentMonth() {
    if (S.monthOverride) return S.monthOverride;
    var w = Math.floor(daysBetween(S.startDate, today()) / 7);
    return Math.max(1, Math.min(6, Math.floor(w / 4) + 1));
  }
  function currentWeek() { return Math.max(1, Math.min(24, Math.floor(daysBetween(S.startDate, today()) / 7) + 1)); }
  function addXp(n) { S.xp += n; }

  var toastTimer;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }

  // ---------- speech: MP3 first, speechSynthesis fallback ----------
  var AUDIO_MAP = {};
  var audioEl = null;
  var audioUnlocked = false;
  var speakingBtn = null;
  var SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQEAAACBhY0A';

  function getAudioEl() {
    if (audioEl) return audioEl;
    audioEl = new Audio();
    audioEl.setAttribute('playsinline', 'true');
    audioEl.setAttribute('webkit-playsinline', 'true');
    audioEl.preload = 'auto';
    return audioEl;
  }
  function unlockAudio() {
    if (audioUnlocked) return;
    var a = getAudioEl();
    try {
      a.src = SILENT_WAV;
      var p = a.play();
      audioUnlocked = true;
      if (p && p.then) {
        p.then(function () {
          if (String(a.src).indexOf('data:audio/wav') === 0) a.pause();
        }).catch(function () {});
      } else if (String(a.src).indexOf('data:audio/wav') === 0) {
        a.pause();
      }
    } catch (e) { audioUnlocked = false; }
  }
  function clearSpeakOutline() {
    if (speakingBtn) { speakingBtn.style.outline = ''; speakingBtn = null; }
  }
  function markSpeakBtn(btn) {
    clearSpeakOutline();
    if (btn) { speakingBtn = btn; btn.style.outline = '2px solid #4cc3ff'; }
  }

  var voices = [];
  function loadVoices() { try { voices = window.speechSynthesis.getVoices() || []; } catch (e) { voices = []; } }
  if ('speechSynthesis' in window) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }
  function pickVoice(lang) {
    var en = voices.filter(function (v) { return /^en/i.test(v.lang); });
    var exact = en.filter(function (v) { return v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase(); });
    var pool = exact.length ? exact : en;
    var pref = pool.filter(function (v) { return /samantha|google us|google uk|daniel|karen|aaron|ava|allison|serena|nicky|natural/i.test(v.name); });
    return pref[0] || pool[0] || null;
  }
  function speakFallback(text, slow, btn) {
    if (!('speechSynthesis' in window) || !text) { toast('Озвучка недоступна в этом браузере'); return; }
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(String(text).replace(/\.\.\.|…/g, ' '));
      u.lang = S.settings.accent;
      var v = pickVoice(S.settings.accent); if (v) u.voice = v;
      u.rate = slow ? 0.7 : 0.95;
      markSpeakBtn(btn);
      u.onend = u.onerror = function () { clearSpeakOutline(); };
      window.speechSynthesis.speak(u);
    } catch (e) { toast('Не удалось озвучить'); }
  }
  function speak(text, slow, btn) {
    if (!text) return;
    try { if ('speechSynthesis' in window && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) window.speechSynthesis.cancel(); } catch (e) {}
    var file = AUDIO_MAP[text];
    if (!file) { speakFallback(text, slow, btn); return; }
    try {
      var a = getAudioEl();
      var token = (speak.token = (speak.token || 0) + 1);
      a.pause();
      a.onended = a.onerror = null;
      a.src = './audio/' + file;
      a.playbackRate = slow ? 0.7 : 1;
      markSpeakBtn(btn);
      function failPlay() {
        if (speak.token !== token) return;
        clearSpeakOutline();
        speakFallback(text, slow, btn);
      }
      a.onended = function () { if (speak.token === token) clearSpeakOutline(); };
      a.onerror = failPlay;
      var p = a.play();
      try { a.playbackRate = slow ? 0.7 : 1; } catch (e2) {}
      if (p && p.then) p.then(function () { audioUnlocked = true; }).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        failPlay();
      });
    } catch (e) {
      speakFallback(text, slow, btn);
    }
  }
  // speak buttons: data-say + optional data-slow
  function sayBtns(text) {
    var a = esc(text);
    return '<div class="audio-row"><button class="speak" data-say="' + a + '" aria-label="Слушать">🔊</button>' +
      '<button class="speak slow" data-say="' + a + '" data-slow="1" aria-label="Слушать медленно">🐢 0.7x</button></div>';
  }
  function sayMini(text) {
    var a = esc(text);
    return '<button class="speak" data-say="' + a + '" aria-label="Слушать">🔊</button><button class="speak slow" data-say="' + a + '" data-slow="1" aria-label="Медленно">🐢</button>';
  }

  // ---------- microphone pronunciation check (MediaRecorder + Worker, Web Speech fallback) ----------
  var SR = null;
  try { SR = window.SpeechRecognition || window.webkitSpeechRecognition || null; } catch (e) { SR = null; }
  var MIC_CHECK_URL = 'https://kirill-english-speech.d-stefinov.workers.dev/check-pronunciation';
  var MIC_MAX_BYTES = 2 * 1024 * 1024;
  var MIC_MAX_MS = 5000;
  var mic = { status: 'idle', key: '', target: '', heard: '', result: null, msg: '', rec: null, timer: null, stream: null, chunks: [], mime: '', mode: '' };
  var MIC_HINT = 'Микрофон работает в Safari на iPhone или Chrome на Android после открытия по HTTPS. Проверь, что доступ к микрофону разрешён.';
  function canRecord() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  }
  function pickRecordMime() {
    var types = ['audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg'];
    if (!window.MediaRecorder) return '';
    for (var i = 0; i < types.length; i++) {
      try {
        if (!MediaRecorder.isTypeSupported || MediaRecorder.isTypeSupported(types[i])) return types[i];
      } catch (e) {}
    }
    return '';
  }
  function baseMime(m) {
    m = String(m || 'audio/mp4').split(';')[0].trim().toLowerCase();
    if (m === 'audio/m4a' || m === 'audio/x-m4a' || m === 'audio/mp4a-latm') return 'audio/mp4';
    if (m === 'audio/x-aac') return 'audio/aac';
    return m || 'audio/mp4';
  }
  function stopMicStream() {
    if (mic.stream) {
      try { mic.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      mic.stream = null;
    }
  }
  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result || '')); };
      r.onerror = function () { reject(r.error || new Error('read')); };
      r.readAsDataURL(blob);
    });
  }

  var CONTRACTIONS = {
    "i'm": 'i am', "you're": 'you are', "we're": 'we are', "they're": 'they are', "he's": 'he is', "she's": 'she is', "it's": 'it is',
    "that's": 'that is', "what's": 'what is', "there's": 'there is', "where's": 'where is', "who's": 'who is', "here's": 'here is', "let's": 'let us',
    "i've": 'i have', "you've": 'you have', "we've": 'we have', "they've": 'they have',
    "i'll": 'i will', "you'll": 'you will', "he'll": 'he will', "she'll": 'she will', "we'll": 'we will', "they'll": 'they will', "it'll": 'it will',
    "i'd": 'i would', "you'd": 'you would', "we'd": 'we would', "they'd": 'they would',
    "can't": 'can not', cannot: 'can not', "won't": 'will not', "don't": 'do not', "doesn't": 'does not', "didn't": 'did not',
    "isn't": 'is not', "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not', "haven't": 'have not', "hasn't": 'has not', "hadn't": 'had not',
    "couldn't": 'could not', "shouldn't": 'should not', "wouldn't": 'would not', "mustn't": 'must not',
    im: 'i am', dont: 'do not', cant: 'can not', wont: 'will not', thats: 'that is', whats: 'what is', youre: 'you are', theyre: 'they are', ive: 'i have', ill: 'i will', lets: 'let us', isnt: 'is not', doesnt: 'does not', didnt: 'did not', theres: 'there is', gonna: 'going to', wanna: 'want to', gotta: 'got to', ya: 'you', cuz: 'because', ok: 'okay', okay: 'okay'
  };
  var NUMBERS = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', twenty: '20', hundred: '100' };

  function normWords(s) {
    s = String(s || '').toLowerCase().replace(/[\u2018\u2019\u02bc`]/g, "'");
    s = s.replace(/\.{3}|\u2026/g, ' ').replace(/[^a-z0-9' ]+/g, ' ');
    var out = [];
    s.split(/\s+/).forEach(function (w) {
      w = w.replace(/^'+|'+$/g, '');
      if (!w) return;
      var ex = CONTRACTIONS[w] || w;
      ex.split(' ').forEach(function (x) { if (x) out.push(NUMBERS[x] || x); });
    });
    return out;
  }
  function lev(a, b) {
    var m = a.length, n = b.length, d = [], i, j;
    for (i = 0; i <= m; i++) { d[i] = [i]; }
    for (j = 0; j <= n; j++) { d[0][j] = j; }
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    return d[m][n];
  }
  function wordSim(a, b) {
    if (a === b) return 1;
    var L = Math.max(a.length, b.length);
    if (L <= 3) return 0;
    var dist = lev(a, b);
    if (dist <= 1) return 0.85;
    if (L >= 7 && dist <= 2) return 0.7;
    return 0;
  }
  // Compare spoken text with target. Returns {score, words:[{w, ok}], heard}
  function compareSpeech(target, heard) {
    var T = normWords(target), H = normWords(heard);
    var disp = String(target || '').replace(/\.{3}|\u2026/g, '').split(/\s+/).filter(Boolean);
    // map display words to normalized tokens (for highlighting)
    var owner = [], k = 0;
    disp.forEach(function (dw, di) { var n = normWords(dw).length; for (var q = 0; q < n; q++) owner.push(di); });
    var m = T.length, n = H.length, dp = [], i, j;
    for (i = 0; i <= m; i++) { dp[i] = []; for (j = 0; j <= n; j++) dp[i][j] = 0; }
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) {
      var s = wordSim(T[i - 1], H[j - 1]);
      dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1], s > 0 ? dp[i - 1][j - 1] + s : 0);
    }
    var matched = new Array(m).fill(false);
    i = m; j = n;
    while (i > 0 && j > 0) {
      var sim = wordSim(T[i - 1], H[j - 1]);
      if (sim > 0 && Math.abs(dp[i][j] - (dp[i - 1][j - 1] + sim)) < 1e-9) { matched[i - 1] = sim >= 0.7; i--; j--; }
      else if (dp[i - 1][j] >= dp[i][j - 1]) i--; else j--;
    }
    var total = dp[m][n];
    var score = m ? Math.round(total / m * 100) : 0;
    if (n > m) score = Math.round(score * Math.max(0.8, m / n)); // penalize lots of extra words
    score = Math.max(0, Math.min(100, score));
    var words = disp.map(function (w, di) {
      var idx = []; owner.forEach(function (o, q) { if (o === di) idx.push(q); });
      var ok = idx.length ? idx.every(function (q) { return matched[q]; }) : false;
      return { w: w, ok: ok };
    });
    return { score: score, words: words, heard: heard };
  }
  function feedbackFor(score) {
    if (score >= 85) return { cls: 'good', text: 'Отлично! 👍' };
    if (score >= 60) return { cls: 'mid', text: 'Почти! Попробуй ещё раз' };
    return { cls: 'bad', text: 'Не совсем — послушай 🐢 и повтори' };
  }

  function micStop(silent) {
    if (mic.timer) { clearTimeout(mic.timer); mic.timer = null; }
    var r = mic.rec; mic.rec = null;
    if (r) {
      try {
        if (mic.mode === 'record') {
          r.ondataavailable = r.onerror = r.onstop = null;
          if (r.state === 'recording') r.stop();
        } else {
          r.onresult = r.onerror = r.onend = null;
          r.stop();
        }
      } catch (e) {}
    }
    stopMicStream();
    if (mic.status === 'listening') mic.status = 'idle';
    if (!silent) render();
  }
  function micReset() {
    micStop(true);
    mic.key = ''; mic.target = ''; mic.heard = ''; mic.result = null; mic.msg = '';
    mic.status = 'idle'; mic.chunks = []; mic.mime = ''; mic.mode = '';
  }

  function applyMicScore(target, heard, score, passed, feedback) {
    var cmp = compareSpeech(target, heard || '');
    if (typeof score === 'number' && !isNaN(score)) cmp.score = Math.max(0, Math.min(100, Math.round(score)));
    mic.heard = heard || '';
    mic.result = cmp;
    mic.result.passed = typeof passed === 'boolean' ? passed : cmp.score >= 70;
    mic.result.feedback = feedback || '';
    mic.status = 'done';
    if (mic.result.passed || cmp.score >= 85) addXp(2);
    save();
    render();
  }

  function sendPronunciation(blob, mime, target) {
    mic.status = 'checking';
    mic.msg = '';
    render();
    if (blob.size > MIC_MAX_BYTES) {
      mic.status = 'error';
      mic.msg = 'Запись слишком длинная. Скажи фразу короче и попробуй ещё раз.';
      render();
      return;
    }
    blobToDataUrl(blob).then(function (dataUrl) {
      var payload = {
        audioBase64: dataUrl,
        mimeType: baseMime(mime),
        expectedText: target,
        expected: target
      };
      return fetch(MIC_CHECK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          return { res: res, data: data || {} };
        });
      });
    }).then(function (out) {
      var data = out.data, res = out.res;
      if (!res.ok || data.ok === false) {
        mic.status = 'error';
        if (data.error === 'too_large') mic.msg = 'Запись слишком большая. Скажи фразу короче.';
        else if (res.status === 429) mic.msg = 'Слишком много попыток. Подожди немного и попробуй ещё раз.';
        else mic.msg = 'Не удалось проверить произношение. Послушай 🐢 и повтори вслух.';
        render();
        return;
      }
      applyMicScore(target, data.transcript || '', Number(data.score), data.passed, data.feedback || '');
    }).catch(function () {
      mic.status = 'error';
      mic.msg = navigator.onLine === false
        ? 'Нет интернета: проверка произношения требует сети. Послушай 🐢 и повтори вслух.'
        : 'Не удалось связаться с сервером проверки. Послушай 🐢 и повтори вслух.';
      render();
    });
  }

  function finishRecording(target) {
    var rec = mic.rec;
    mic.rec = null;
    if (mic.timer) { clearTimeout(mic.timer); mic.timer = null; }
    var chunks = mic.chunks.slice();
    var mime = (rec && rec.mimeType) || mic.mime || 'audio/mp4';
    stopMicStream();
    var blob = new Blob(chunks, { type: mime });
    if (!blob.size) {
      mic.status = 'error';
      mic.msg = 'Не расслышал. Нажми 🎤 и скажи фразу чуть громче.';
      render();
      return;
    }
    sendPronunciation(blob, mime, target);
  }

  function micStartRecord(key, target) {
    mic.mode = 'record';
    mic.status = 'listening';
    mic.chunks = [];
    mic.mime = pickRecordMime();
    render();
    navigator.mediaDevices.getUserMedia({ audio: true, video: false }).then(function (stream) {
      if (mic.key !== key || mic.status !== 'listening') {
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        return;
      }
      mic.stream = stream;
      var rec;
      try {
        rec = mic.mime ? new MediaRecorder(stream, { mimeType: mic.mime }) : new MediaRecorder(stream);
      } catch (e) {
        try { rec = new MediaRecorder(stream); } catch (e2) {
          stopMicStream();
          mic.status = 'error';
          mic.msg = 'Не удалось включить запись. ' + MIC_HINT;
          render();
          return;
        }
      }
      mic.rec = rec;
      mic.mime = rec.mimeType || mic.mime || 'audio/mp4';
      rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) mic.chunks.push(ev.data); };
      rec.onerror = function () {
        mic.rec = null;
        stopMicStream();
        mic.status = 'error';
        mic.msg = 'Запись прервалась. Нажми 🎤 и попробуй ещё раз.';
        render();
      };
      rec.onstop = function () { finishRecording(target); };
      try {
        rec.start();
        mic.timer = setTimeout(function () {
          if (mic.rec === rec && rec.state === 'recording') {
            try { rec.stop(); } catch (e) {}
          }
        }, MIC_MAX_MS);
      } catch (e) {
        mic.rec = null;
        stopMicStream();
        mic.status = 'error';
        mic.msg = 'Не удалось включить микрофон. ' + MIC_HINT;
        render();
      }
    }).catch(function (err) {
      stopMicStream();
      mic.status = 'error';
      var name = (err && err.name) || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') mic.msg = 'Доступ к микрофону запрещён. Разреши микрофон для этого сайта в настройках браузера.';
      else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') mic.msg = 'Микрофон не найден или занят другим приложением.';
      else mic.msg = 'Не удалось включить микрофон. ' + MIC_HINT;
      render();
    });
  }

  function micStartSpeech(key, target) {
    mic.mode = 'speech';
    if (!SR) { mic.status = 'error'; mic.msg = 'Этот браузер не умеет распознавать речь. ' + MIC_HINT; render(); return; }
    var rec;
    try { rec = new SR(); } catch (e) { mic.status = 'error'; mic.msg = 'Не удалось включить микрофон. ' + MIC_HINT; render(); return; }
    mic.rec = rec;
    var finished = false, gotResult = false, lastErr = '';
    try {
      rec.lang = S.settings.accent || 'en-US';
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      rec.continuous = false;
    } catch (e) {}
    rec.onresult = function (ev) {
      try {
        var finals = [], interim = '';
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          var res = ev.results[i];
          if (res.isFinal) { for (var a = 0; a < res.length; a++) finals.push(res[a].transcript); }
          else interim += res[0].transcript;
        }
        if (finals.length) {
          gotResult = true;
          var best = null;
          finals.forEach(function (t) { var c = compareSpeech(target, t); if (!best || c.score > best.score) best = c; });
          applyMicScore(target, best.heard, best.score, best.score >= 70, '');
        } else if (interim) {
          mic.heard = interim; updateMicLive();
        }
      } catch (e) { /* ignore */ }
    };
    rec.onerror = function (ev) { lastErr = (ev && ev.error) || 'unknown'; };
    rec.onend = function () {
      if (finished) return; finished = true;
      if (mic.timer) { clearTimeout(mic.timer); mic.timer = null; }
      if (mic.rec === rec) mic.rec = null;
      if (gotResult) return;
      if (mic.status !== 'listening') return;
      mic.status = 'error';
      if (lastErr === 'not-allowed' || lastErr === 'service-not-allowed') mic.msg = 'Доступ к микрофону запрещён. Разреши микрофон для этого сайта в настройках браузера.';
      else if (lastErr === 'audio-capture') mic.msg = 'Микрофон не найден или занят другим приложением.';
      else if (lastErr === 'network') mic.msg = 'Распознавание речи сейчас недоступно (нужен интернет). Послушай 🐢 и повтори вслух.';
      else if (lastErr === 'language-not-supported') mic.msg = 'Этот язык распознавания не поддерживается браузером.';
      else if (lastErr === 'aborted') { mic.status = 'idle'; render(); return; }
      else mic.msg = 'Не расслышал. Нажми 🎤 и скажи фразу чуть громче.';
      render();
    };
    try {
      rec.start();
      mic.status = 'listening';
      mic.timer = setTimeout(function () { try { rec.stop(); } catch (e) {} }, MIC_MAX_MS);
    } catch (e) {
      mic.rec = null; mic.status = 'error'; mic.msg = 'Не удалось включить микрофон. ' + MIC_HINT;
    }
    render();
  }

  function micStart(key, target) {
    if (mic.status === 'listening' && mic.key === key) {
      if (mic.mode === 'record' && mic.rec && mic.rec.state === 'recording') {
        try { mic.rec.stop(); } catch (e) { micStop(false); }
        return;
      }
      micStop(false);
      return;
    }
    if (mic.status === 'checking') return;
    micStop(true);
    mic.key = key; mic.target = target; mic.heard = ''; mic.result = null; mic.msg = '';
    try { if (audioEl) audioEl.pause(); } catch (e) {}
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) {}
    if (window.isSecureContext === false) { mic.status = 'error'; mic.msg = 'Микрофон доступен только по защищённому адресу (HTTPS). ' + MIC_HINT; render(); return; }
    if (navigator.onLine === false) { mic.status = 'error'; mic.msg = 'Нет интернета: проверка произношения требует сети. Послушай 🐢 и повтори вслух.'; render(); return; }
    if (canRecord()) { micStartRecord(key, target); return; }
    micStartSpeech(key, target);
  }
  function updateMicLive() {
    var el = document.querySelector('.mic-live');
    if (el) el.textContent = mic.heard ? 'Слышу: "' + mic.heard + '"' : '';
  }

  // key: stable id of phrase on screen; target: English phrase
  function micBlock(key, target) {
    var active = mic.key === key;
    var listening = active && mic.status === 'listening';
    var checking = active && mic.status === 'checking';
    var html = '<div class="mic-wrap"><button class="btn mic-btn' + (listening ? ' listening' : '') + '" data-mic="' + esc(key) + '" data-target="' + esc(target) + '"' + (checking ? ' disabled' : '') + '>' +
      (listening ? '<span class="pulse">🎤</span> Говори… (нажми, чтобы остановить)' : (checking ? 'Проверяю…' : '🎤 Произнести')) + '</button>';
    if (active && listening) html += '<div class="mic-live small muted">' + (mic.heard ? 'Слышу: "' + esc(mic.heard) + '"' : 'Говори…') + '</div>';
    if (active && checking) html += '<div class="mic-live small muted">Проверяю произношение…</div>';
    if (active && mic.status === 'error') html += '<div class="mic-result mid"><div>' + esc(mic.msg) + '</div></div>';
    if (active && mic.status === 'done' && mic.result) {
      var f = feedbackFor(mic.result.score);
      if (mic.result.passed) f = { cls: 'good', text: 'Отлично! 👍' };
      else if (mic.result.score >= 60) f = { cls: 'mid', text: 'Почти! Попробуй ещё раз' };
      html += '<div class="mic-result ' + f.cls + '"><div class="mic-score"><b>' + esc(mic.result.feedback || f.text) + '</b><span>' + mic.result.score + '%</span></div>' +
        '<div class="small">Ты сказал: "' + esc(mic.heard) + '"</div>' +
        '<div class="mic-words">' + mic.result.words.map(function (w) { return '<span class="' + (w.ok ? 'ok' : 'miss') + '">' + esc(w.w) + '</span>'; }).join(' ') + '</div>' +
        '<div class="audio-row"><button class="speak" data-say="' + esc(target) + '" aria-label="Слушать">🔊</button><button class="speak slow" data-say="' + esc(target) + '" data-slow="1">🐢 0.7x</button></div></div>';
    }
    return html + '</div>';
  }

  // ---------- header ----------
  function renderHeader() {
    document.getElementById('pillStreak').textContent = '🔥 ' + currentStreak();
    document.getElementById('pillXp').textContent = '⭐ ' + S.xp;
    var m = currentMonth();
    document.getElementById('topSub').textContent = 'Месяц ' + m + ' · неделя ' + currentWeek() + ' из 24';
  }

  function setTab(t) {
    tab = t; session = null; dlgState = null; micReset();
    document.querySelectorAll('.tab').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === t); });
    render(); window.scrollTo(0, 0);
  }
  function render() {
    renderHeader();
    if (tab === 'today') return session ? renderSession() : renderToday();
    if (tab === 'cards') return renderCards();
    if (tab === 'dialogues') return dlgState ? renderDialogue() : renderDialogueList();
    if (tab === 'sos') return renderSos();
    if (tab === 'progress') return renderProgress();
    if (tab === 'prep') return renderPrep();
  }

  // ================= TODAY =================
  function buildDaily() {
    var t = today(), m = currentMonth(), now = Date.now();
    var picks = [];
    // 1) due reviews
    var due = D.cards.filter(function (c) { var r = S.srs[c.id]; return r && r.seen && r.due <= now && r.lvl < SRS_STEPS.length - 1; })
      .sort(function (a, b) { return S.srs[a.id].due - S.srs[b.id].due; });
    due.forEach(function (c) { if (picks.length < 4 && picks.indexOf(c) < 0) picks.push(c); });
    // 2) new cards from current month, spread over tracks
    var tracks = ['survival', 'waterpolo', 'peers'];
    var fresh = {};
    tracks.forEach(function (tr) { fresh[tr] = D.cards.filter(function (c) { return c.month === m && c.track === tr && !S.srs[c.id]; }); });
    var guard = 0;
    while (picks.length < 10 && guard++ < 60) {
      var added = false;
      tracks.forEach(function (tr) { if (picks.length < 10 && fresh[tr].length) { picks.push(fresh[tr].shift()); added = true; } });
      if (!added) break;
    }
    // 3) new cards from earlier / later months
    if (picks.length < 10) {
      D.cards.filter(function (c) { return !S.srs[c.id] && picks.indexOf(c) < 0; })
        .sort(function (a, b) { return Math.abs(a.month - m) - Math.abs(b.month - m) || a.month - b.month; })
        .forEach(function (c) { if (picks.length < 10) picks.push(c); });
    }
    // 4) refill with weakest known cards
    if (picks.length < 10) {
      D.cards.filter(function (c) { return picks.indexOf(c) < 0; })
        .sort(function (a, b) { return level(a.id) - level(b.id); })
        .forEach(function (c) { if (picks.length < 10) picks.push(c); });
    }
    // dialogue: today's month first unfinished, else by day rotation
    var dl = D.dialogues.filter(function (d) { return d.month <= m; });
    var unfin = dl.filter(function (d) { return !S.dialogues[d.id]; });
    var dlg = unfin.length ? unfin[unfin.length - 1] : dl[Math.floor(parseDay(t) / DAY) % dl.length];
    return { cards: seededShuffle(picks, t), dialogue: dlg };
  }

  function renderToday() {
    var m = currentMonth(), mm = D.months[m - 1], plan = buildDaily(), t = today();
    var done = !!S.dailyDone[t];
    var knownTotal = D.cards.filter(function (c) { return isKnown(c.id); }).length;
    var html = '<div class="hero"><div class="big">' + (done ? '✅' : '🎯') + '</div>' +
      '<h1>Сегодняшняя тренировка</h1>' +
      '<p class="muted">15 минут: 10 карточек → мини-диалог → мини-тест. Месяц ' + m + ' («' + esc(mm.title_ru) + '», ' + esc(mm.level) + ').</p>' +
      '<div class="grid2" style="margin:10px 0"><div class="card" style="margin:0;text-align:center"><b style="font-size:24px">🔥 ' + currentStreak() + '</b><div class="small muted">дней подряд</div></div>' +
      '<div class="card" style="margin:0;text-align:center"><b style="font-size:24px">' + knownTotal + ' / ' + D.cards.length + '</b><div class="small muted">фраз выучено</div></div></div>' +
      '<button class="btn primary" data-act="startDaily">' + (done ? '🔁 Пройти ещё раз' : '▶️ Начать тренировку') + '</button>' +
      (done ? '<p class="small muted" style="text-align:center">Сегодня уже сделано — серия засчитана 💪</p>' : '') + '</div>';

    html += '<h2>План на сегодня</h2><div class="card">';
    plan.cards.slice(0, 10).forEach(function (c, i) {
      html += '<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid var(--line)"><span>' + (i + 1) + '. <b>' + esc(c.en) + '</b></span><span class="muted small" style="text-align:right">' + esc(c.ru) + '</span></div>';
    });
    html += '<p style="margin-top:10px">💬 Диалог: <b>' + esc(plan.dialogue.emoji || '') + ' ' + esc(plan.dialogue.title_ru) + '</b></p></div>';

    html += '<h2>Дорожная карта · 6 месяцев</h2>';
    D.months.forEach(function (mo) {
      var cs = D.cards.filter(function (c) { return c.month === mo.month; });
      var k = cs.filter(function (c) { return isKnown(c.id); }).length;
      html += '<div class="month' + (mo.month === m ? ' current' : '') + '"><div class="bar-label" style="margin-top:0"><span><b>Месяц ' + mo.month + '</b> · ' + esc(mo.title_ru) + (mo.month === m ? ' <span class="tag">сейчас</span>' : '') + '</span><span class="tag y">' + esc(mo.level) + '</span></div>' +
        '<div class="small muted">Недели ' + esc(mo.weeks) + ' · ' + esc(mo.goal_ru) + '</div>' +
        '<div class="progress" style="margin-top:8px"><i style="width:' + Math.round(k / cs.length * 100) + '%"></i></div><div class="small muted">' + k + ' из ' + cs.length + ' фраз</div></div>';
    });
    view.innerHTML = html;
  }

  function startDaily() {
    micReset();
    var plan = buildDaily();
    session = { phase: 'cards', cards: plan.cards, ci: 0, flipped: false, dlg: plan.dialogue, dTurn: 0, dScore: 0, dAnswered: false, dPicked: -1, dLog: [], quiz: [], qi: 0, qScore: 0, qAnswered: false, qPicked: -1, xpStart: S.xp, repeat: [] };
    session.cards.forEach(function (c) { if (!S.srs[c.id]) S.srs[c.id] = { lvl: 0, due: 0, seen: 0 }; });
    save();
    renderSession(); window.scrollTo(0, 0);
  }

  function sessionProgress() {
    var s = session, total = s.cards.length + 1 + Math.max(1, s.quiz.length), done = 0;
    if (s.phase === 'cards') done = s.ci;
    else if (s.phase === 'dialogue') done = s.cards.length;
    else if (s.phase === 'quiz') done = s.cards.length + 1 + s.qi;
    else done = total;
    return Math.round(done / total * 100);
  }

  function flashcardHtml(c, flipped, actions) {
    var tr = trackById(c.track);
    var face;
    if (!flipped) {
      face = '<div class="face front"><div class="top"><span class="tag">' + tr.emoji + ' ' + esc(tr.title) + '</span><span class="tag y">Месяц ' + c.month + '</span></div>' +
        '<div class="mid"><div class="en">' + esc(c.en) + '</div>' + (S.settings.showPhon ? '<div class="phon">[' + esc(c.phon) + ']</div>' : '') +
        sayBtns(c.en) + '</div><div class="hint">Нажми на карточку, чтобы увидеть перевод</div></div>';
    } else {
      face = '<div class="face back"><div class="top"><span class="tag">' + esc(c.topic_ru || '') + '</span><span class="tag y">Месяц ' + c.month + '</span></div><div class="mid">' +
        '<div class="ru" style="font-size:22px;font-weight:700">' + esc(c.ru) + '</div>' +
        '<div class="en" style="font-size:20px">' + esc(c.en) + '</div>' +
        (c.ex_en ? '<div style="margin-top:6px"><div>' + esc(c.ex_en) + '</div><div class="small muted">' + esc(c.ex_ru) + '</div></div>' : '') +
        (c.tip_ru ? '<div class="small" style="color:var(--yellow)">💡 ' + esc(c.tip_ru) + '</div>' : '') +
        sayBtns(c.ex_en || c.en) + '</div><div class="hint">Нажми, чтобы скрыть перевод</div></div>';
    }
    return '<div class="flashcard' + (flipped ? ' revealed' : '') + '" data-act="flip">' + face + '</div>' + micBlock('card:' + c.id, c.en) + actions;
  }

  function renderSession() {
    var s = session;
    var head = '<div style="display:flex;align-items:center;gap:10px"><button class="speak" data-act="exitSession" aria-label="Выйти">✕</button><div class="progress" style="flex:1"><i style="width:' + sessionProgress() + '%"></i></div></div>';
    var html = head;
    if (s.phase === 'cards') {
      var c = s.cards[s.ci];
      html += '<p class="muted small" style="text-align:center;margin-top:10px">Карточка ' + (s.ci + 1) + ' из ' + s.cards.length + '</p>';
      html += flashcardHtml(c, s.flipped,
        s.flipped ? '<div class="row"><button class="btn again" data-act="rate" data-ok="0">🔁 Повторить</button><button class="btn good" data-act="rate" data-ok="1">✅ Знаю</button></div>'
          : '<button class="btn" data-act="flip">Показать перевод</button>');
    } else if (s.phase === 'dialogue') {
      html += '<h2>💬 Мини-диалог: ' + esc(s.dlg.title_ru) + '</h2><p class="muted small">' + esc(s.dlg.situation_ru) + '</p>';
      html += dialogueBody(s.dlg, s, true);
    } else if (s.phase === 'quiz') {
      if (!s.quiz.length) buildQuiz();
      html += quizHtml();
    } else {
      html += resultHtml();
    }
    view.innerHTML = html;
  }

  function rate(ok) {
    var s = session, c = s.cards[s.ci], r = S.srs[c.id] || (S.srs[c.id] = { lvl: 0, due: 0, seen: 0 });
    r.seen = (r.seen || 0) + 1;
    if (ok) { r.lvl = Math.min(SRS_STEPS.length - 1, (r.lvl || 0) + 1); addXp(5); }
    else { r.lvl = 0; addXp(1); s.repeat.push(c.id); }
    r.due = Date.now() + SRS_STEPS[r.lvl] * DAY + (r.lvl === 0 ? 10 * 60000 : 0);
    s.ci++; s.flipped = false; micReset();
    if (s.ci >= s.cards.length) { s.phase = 'dialogue'; s.dTurn = 0; s.dLog = []; s.dScore = 0; s.dAnswered = false; }
    save(); renderSession(); window.scrollTo(0, 0);
  }

  // dialogue engine shared by session and dialogues tab; st holds dTurn/dLog/dScore/dAnswered/dPicked
  function dialogueBody(dlg, st, inSession) {
    var html = '';
    st.dLog.forEach(function (l) {
      html += '<div class="bubble ' + l.who + '"><div class="who">' + esc(l.role) + '</div><div class="en">' + esc(l.en) + '</div>' +
        (S.settings.showPhon && l.phon ? '<div class="phon">[' + esc(l.phon) + ']</div>' : '') + '<div class="ru">' + esc(l.ru) + '</div>' +
        '<div class="audio-row" style="justify-content:flex-start;margin-top:8px">' + sayMini(l.en) + '</div></div>';
    });
    if (st.dTurn >= dlg.turns.length) {
      var meTurns = dlg.turns.filter(function (t) { return t.who === 'me'; }).length;
      html += '<div class="card result"><div class="big">🏁</div><h3>Диалог пройден: ' + st.dScore + ' из ' + meTurns + ' верно</h3>' +
        '<div class="row" style="margin-top:10px">' + (inSession ? '<button class="btn primary" data-act="afterDialogue">Дальше: мини-тест ➜</button>' : '<button class="btn" data-act="dlgRestart">🔁 Ещё раз</button><button class="btn primary" data-act="dlgBack">К списку</button>') + '</div></div>';
      return html;
    }
    // show pending 'them' lines automatically
    var t = dlg.turns[st.dTurn];
    if (t.who === 'them') {
      st.dLog.push({ who: 'them', role: t.role_ru, en: t.en, ru: t.ru, phon: t.phon });
      st.dTurn++;
      speak(t.en, S.settings.slow);
      return dialogueBody(dlg, st, inSession);
    }
    html += '<div class="card"><div class="small muted">Твоя реплика</div><div style="font-size:18px;font-weight:700">🗣 ' + esc(t.prompt_ru) + '</div></div>';
    var opts = st.dOrder || (st.dOrder = shuffle(t.options.map(function (o, i) { return i; })));
    opts.forEach(function (oi) {
      var o = t.options[oi], cls = '';
      if (st.dAnswered) { if (o.ok) cls = ' correct'; else if (oi === st.dPicked) cls = ' wrong'; }
      html += '<button class="opt' + cls + '" data-act="dlgPick" data-i="' + oi + '"' + (st.dAnswered ? ' disabled' : '') + '><b>' + esc(o.en) + '</b>' +
        ((S.settings.translateOptions || st.dAnswered) && o.ru ? '<small>' + esc(o.ru) + '</small>' : '') + '</button>';
    });
    if (st.dAnswered) {
      var ok = t.options[st.dPicked].ok;
      html += '<div class="card" style="border-color:' + (ok ? 'var(--green)' : 'var(--orange)') + '">' + (ok ? '✅ Верно!' : '❌ Не совсем.') + ' <span class="small">' + esc(t.explain_ru || '') + '</span></div>';
      var corr = t.options.filter(function (x) { return x.ok; })[0];
      html += micBlock('dlg:' + dlg.id + ':' + st.dTurn, corr.en);
      html += '<button class="btn primary" data-act="dlgNext">Дальше ➜</button>';
    }
    return html;
  }

  function dlgPick(i) {
    var st = session && session.phase === 'dialogue' ? session : dlgState;
    if (!st || st.dAnswered) return;
    var dlg = st.dlg, t = dlg.turns[st.dTurn], o = t.options[i];
    st.dAnswered = true; st.dPicked = i;
    speak(o.en, S.settings.slow);
    if (o.ok) { st.dScore++; addXp(4); }
    st.dLog.push({ who: 'me', role: t.role_ru || 'Ты', en: o.ok ? o.en : t.options.filter(function (x) { return x.ok; })[0].en, ru: o.ok ? o.ru : t.options.filter(function (x) { return x.ok; })[0].ru, phon: o.ok ? o.phon : t.options.filter(function (x) { return x.ok; })[0].phon });
    save(); render();
  }
  function dlgNext() {
    var st = session && session.phase === 'dialogue' ? session : dlgState;
    st.dTurn++; st.dAnswered = false; st.dPicked = -1; st.dOrder = null; micReset();
    if (st.dTurn >= st.dlg.turns.length || allRemainingThem(st)) {
      // push trailing 'them' lines
      while (st.dTurn < st.dlg.turns.length && st.dlg.turns[st.dTurn].who === 'them') {
        var t = st.dlg.turns[st.dTurn]; st.dLog.push({ who: 'them', role: t.role_ru, en: t.en, ru: t.ru, phon: t.phon }); st.dTurn++;
      }
      finishDialogue(st);
    }
    save(); render(); window.scrollTo(0, document.body.scrollHeight);
  }
  function allRemainingThem(st) { for (var i = st.dTurn; i < st.dlg.turns.length; i++) if (st.dlg.turns[i].who === 'me') return false; return true; }
  function finishDialogue(st) {
    var id = st.dlg.id, meTurns = st.dlg.turns.filter(function (t) { return t.who === 'me'; }).length;
    var prev = S.dialogues[id] || { best: 0, tries: 0 };
    S.dialogues[id] = { best: Math.max(prev.best, st.dScore), total: meTurns, tries: prev.tries + 1, last: today() };
    addXp(10);
  }

  function buildQuiz() {
    var s = session;
    var pool = shuffle(s.cards).slice(0, 5);
    s.quiz = pool.map(function (c, i) {
      var mode = i % 2 === 0 ? 'ru2en' : 'listen';
      var same = shuffle(D.cards.filter(function (x) { return x.id !== c.id && x.month === c.month && x.track === c.track; }));
      var near = shuffle(D.cards.filter(function (x) { return x.id !== c.id && Math.abs(x.month - c.month) <= 1 && !(x.month === c.month && x.track === c.track); }));
      var wrong = same.concat(near).slice(0, 3);
      var opts = shuffle([c].concat(wrong));
      return { c: c, mode: mode, opts: opts, answer: c.id };
    });
  }
  function quizHtml() {
    var s = session, q = s.quiz[s.qi];
    var html = '<p class="muted small" style="text-align:center;margin-top:10px">Мини-тест · вопрос ' + (s.qi + 1) + ' из ' + s.quiz.length + '</p>';
    html += '<div class="card" style="text-align:center">';
    if (q.mode === 'ru2en') html += '<div class="small muted">Как это сказать по-английски?</div><div class="ru" style="font-size:24px;font-weight:800">' + esc(q.c.ru) + '</div>';
    else html += '<div class="small muted">Послушай и выбери перевод</div>' + sayBtns(q.c.en);
    html += '</div>';
    q.opts.forEach(function (o) {
      var cls = '';
      if (s.qAnswered) { if (o.id === q.answer) cls = ' correct'; else if (o.id === s.qPicked) cls = ' wrong'; }
      var label = q.mode === 'ru2en' ? o.en : o.ru;
      html += '<button class="opt' + cls + '" data-act="quizPick" data-id="' + esc(o.id) + '"' + (s.qAnswered ? ' disabled' : '') + '><b>' + esc(label) + '</b>' + (s.qAnswered && q.mode === 'ru2en' && S.settings.showPhon ? '<small>[' + esc(o.phon) + ']</small>' : '') + '</button>';
    });
    if (s.qAnswered) html += '<button class="btn primary" data-act="quizNext">' + (s.qi + 1 < s.quiz.length ? 'Дальше ➜' : 'Итоги 🏁') + '</button>';
    return html;
  }
  function quizPick(id) {
    var s = session; if (s.qAnswered) return;
    var q = s.quiz[s.qi];
    s.qAnswered = true; s.qPicked = id;
    if (id === q.answer) { s.qScore++; addXp(3); }
    speak(q.c.en, S.settings.slow);
    save(); renderSession();
  }
  function quizNext() {
    var s = session;
    s.qi++; s.qAnswered = false; s.qPicked = -1;
    if (s.qi >= s.quiz.length) {
      s.phase = 'done';
      var t = today();
      if (!S.dailyDone[t]) { S.dailyDone[t] = 1; addXp(20); }
      S.sessions++;
      markActiveDay();
      markPrepEnglishFromDaily(t);
    }
    save(); renderSession(); window.scrollTo(0, 0);
  }
  function resultHtml() {
    var s = session, gained = S.xp - s.xpStart;
    var meTurns = s.dlg.turns.filter(function (t) { return t.who === 'me'; }).length;
    var html = '<div class="card result"><div class="big">🏆</div><h1>Тренировка завершена!</h1>' +
      '<p class="muted">Серия: 🔥 ' + currentStreak() + ' дн. · +' + gained + ' XP</p>' +
      '<div class="grid2"><div class="card" style="margin:0"><b>' + (s.cards.length - s.repeat.length) + '/' + s.cards.length + '</b><div class="small muted">карточек «Знаю»</div></div>' +
      '<div class="card" style="margin:0"><b>' + s.dScore + '/' + meTurns + '</b><div class="small muted">диалог</div></div></div>' +
      '<div class="card" style="margin-top:10px"><b>' + s.qScore + '/' + s.quiz.length + '</b><div class="small muted">мини-тест</div></div>';
    if (s.repeat.length) {
      html += '<h3 style="text-align:left">Повторить ещё раз:</h3><div style="text-align:left">';
      s.repeat.forEach(function (id) { var c = cardById(id); html += '<div style="padding:4px 0"><b>' + esc(c.en) + '</b> — <span class="muted">' + esc(c.ru) + '</span> <button class="speak" data-say="' + esc(c.en) + '">🔊</button></div>'; });
      html += '</div>';
    }
    html += '<button class="btn primary" data-act="exitSession" style="margin-top:12px">Готово</button></div>';
    return html;
  }

  // ================= CARDS =================
  function buildCardQueue() {
    var cs = D.cards.filter(function (c) { return (cardState.month === 0 || c.month === cardState.month) && (cardState.track === 'all' || c.track === cardState.track); });
    var now = Date.now();
    var due = cs.filter(function (c) { var r = S.srs[c.id]; return r && r.due <= now; });
    var fresh = cs.filter(function (c) { return !S.srs[c.id]; });
    var rest = cs.filter(function (c) { return S.srs[c.id] && due.indexOf(c) < 0; });
    cardState.queue = due.concat(fresh, rest);
    cardState.idx = 0; cardState.flipped = false;
  }
  function renderCards() {
    if (!cardState.queue.length) buildCardQueue();
    var html = '<h1>🃏 Карточки</h1><div class="chips"><button class="chip' + (cardState.month === 0 ? ' active' : '') + '" data-act="cm" data-m="0">Все месяцы</button>';
    for (var m = 1; m <= 6; m++) html += '<button class="chip' + (cardState.month === m ? ' active' : '') + '" data-act="cm" data-m="' + m + '">Месяц ' + m + '</button>';
    html += '</div><div class="chips"><button class="chip' + (cardState.track === 'all' ? ' active' : '') + '" data-act="ct" data-t="all">Все темы</button>';
    D.tracks.forEach(function (t) { html += '<button class="chip' + (cardState.track === t.id ? ' active' : '') + '" data-act="ct" data-t="' + t.id + '">' + t.emoji + ' ' + esc(t.title) + '</button>'; });
    html += '</div>';
    if (!cardState.queue.length) { view.innerHTML = html + '<div class="card">Нет карточек для этого фильтра.</div>'; return; }
    if (cardState.idx >= cardState.queue.length) {
      view.innerHTML = html + '<div class="card result"><div class="big">🎉</div><h3>Все ' + cardState.queue.length + ' карточек пройдены!</h3><button class="btn primary" data-act="cardsRestart">Начать заново</button></div>';
      return;
    }
    var c = cardState.queue[cardState.idx], lv = level(c.id);
    html += '<p class="muted small" style="text-align:center">' + (cardState.idx + 1) + ' из ' + cardState.queue.length + ' · уровень памяти: ' + '●'.repeat(lv) + '○'.repeat(SRS_STEPS.length - 1 - lv) + '</p>';
    html += flashcardHtml(c, cardState.flipped,
      '<div class="row"><button class="btn again" data-act="crate" data-ok="0">🔁 Повторить</button><button class="btn good" data-act="crate" data-ok="1">✅ Знаю</button></div>' +
      '<div class="row" style="margin-top:8px"><button class="btn ghost sm" data-act="cprev">← Назад</button><button class="btn ghost sm" data-act="cskip">Пропустить →</button></div>');
    view.innerHTML = html;
  }
  function cardRate(ok) {
    micReset();
    var c = cardState.queue[cardState.idx]; if (!c) return;
    var r = S.srs[c.id] || (S.srs[c.id] = { lvl: 0, due: 0, seen: 0 });
    r.seen = (r.seen || 0) + 1;
    if (ok) { r.lvl = Math.min(SRS_STEPS.length - 1, (r.lvl || 0) + 1); addXp(3); }
    else { r.lvl = 0; addXp(1); cardState.queue.push(c); } // repeat later in this round
    r.due = Date.now() + SRS_STEPS[r.lvl] * DAY + (r.lvl === 0 ? 10 * 60000 : 0);
    markActiveDay();
    cardState.idx++; cardState.flipped = false;
    save(); renderCards();
  }

  // ================= DIALOGUES =================
  function renderDialogueList() {
    var html = '<h1>💬 Диалоги-симуляторы</h1><p class="muted small">Выбирай правильный ответ — фраза озвучивается. Ошибаться можно, правильный вариант подсветится.</p>';
    var lastM = 0;
    D.dialogues.forEach(function (d) {
      if (d.month !== lastM) { lastM = d.month; html += '<h2>Месяц ' + d.month + ' · ' + esc(D.months[d.month - 1].level) + '</h2>'; }
      var r = S.dialogues[d.id], tr = trackById(d.track);
      html += '<button class="list-item" data-act="dlgOpen" data-id="' + d.id + '"><span class="emoji">' + esc(d.emoji || '💬') + '</span><span class="grow"><b>' + esc(d.title_ru) + '</b><div class="small muted">' + tr.emoji + ' ' + esc(tr.title) + ' · ' + esc(d.situation_ru) + '</div></span>' +
        (r ? '<span class="tag g">' + r.best + '/' + r.total + '</span>' : '<span class="tag">новый</span>') + '</button>';
    });
    view.innerHTML = html;
  }
  function openDialogue(id) {
    var d = D.dialogues.filter(function (x) { return x.id === id; })[0];
    dlgState = { dlg: d, dTurn: 0, dScore: 0, dAnswered: false, dPicked: -1, dLog: [], dOrder: null };
    render(); window.scrollTo(0, 0);
  }
  function renderDialogue() {
    var d = dlgState.dlg;
    view.innerHTML = '<div style="display:flex;align-items:center;gap:10px"><button class="speak" data-act="dlgBack" aria-label="Назад">←</button><div><b>' + esc(d.emoji || '') + ' ' + esc(d.title_ru) + '</b><div class="small muted">' + esc(d.situation_ru) + '</div></div></div>' + dialogueBody(d, dlgState, false);
  }

  // ================= SOS =================
  function renderSos() {
    var cats = [];
    D.sos.forEach(function (s) { if (cats.indexOf(s.cat) < 0) cats.push(s.cat); });
    var q = sosState.q.trim().toLowerCase();
    var list = D.sos.filter(function (s) { return (sosState.cat === 'all' || s.cat === sosState.cat) && (!q || (s.en + ' ' + s.ru).toLowerCase().indexOf(q) >= 0); });
    var html = '<h1>🆘 Шпаргалка SOS</h1><p class="muted small">Нажми 🔊 — фраза прозвучит. 🐢 — медленно.</p>' +
      '<input class="search" id="sosSearch" type="search" placeholder="Поиск по-русски или по-английски" value="' + esc(sosState.q) + '">' +
      '<div class="chips" style="margin-top:8px"><button class="chip' + (sosState.cat === 'all' ? ' active' : '') + '" data-act="sosCat" data-c="all">Все</button>';
    cats.forEach(function (c) { html += '<button class="chip' + (sosState.cat === c ? ' active' : '') + '" data-act="sosCat" data-c="' + esc(c) + '">' + esc(c) + '</button>'; });
    html += '</div>';
    list.forEach(function (s) {
      html += '<div class="sos-item"><div class="grow"><div class="en">' + esc(s.en) + '</div>' + (S.settings.showPhon ? '<div class="phon">[' + esc(s.phon) + ']</div>' : '') + '<div class="ru">' + esc(s.ru) + '</div><div class="small muted">' + esc(s.cat) + '</div></div>' + sayMini(s.en) + '</div>';
    });
    if (!list.length) html += '<div class="card">Ничего не найдено.</div>';
    view.innerHTML = html;
    var inp = document.getElementById('sosSearch');
    inp.addEventListener('input', function () {
      sosState.q = inp.value; var pos = inp.selectionStart; renderSos();
      var n = document.getElementById('sosSearch'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {}
    });
  }

  // ================= PROGRESS =================
  function renderProgress() {
    var known = D.cards.filter(function (c) { return isKnown(c.id); }).length;
    var seen = D.cards.filter(function (c) { return S.srs[c.id] && S.srs[c.id].seen; }).length;
    var dlgDone = Object.keys(S.dialogues).length;
    var days = Object.keys(S.dailyDone).length;
    var html = '<h1>📈 Прогресс</h1><div class="grid2">' +
      '<div class="card" style="text-align:center;margin:0"><b style="font-size:24px">🔥 ' + currentStreak() + '</b><div class="small muted">серия (рекорд ' + (S.bestStreak || 0) + ')</div></div>' +
      '<div class="card" style="text-align:center;margin:0"><b style="font-size:24px">⭐ ' + S.xp + '</b><div class="small muted">XP</div></div>' +
      '<div class="card" style="text-align:center;margin:0"><b style="font-size:24px">' + known + '/' + D.cards.length + '</b><div class="small muted">выучено фраз (видел ' + seen + ')</div></div>' +
      '<div class="card" style="text-align:center;margin:0"><b style="font-size:24px">' + dlgDone + '/' + D.dialogues.length + '</b><div class="small muted">диалогов пройдено</div></div></div>';

    html += '<h2>Месяцы</h2>';
    D.months.forEach(function (mo) {
      var cs = D.cards.filter(function (c) { return c.month === mo.month; });
      var k = cs.filter(function (c) { return isKnown(c.id); }).length;
      var dl = D.dialogues.filter(function (d) { return d.month === mo.month; });
      var dd = dl.filter(function (d) { return S.dialogues[d.id]; }).length;
      html += '<div class="month' + (mo.month === currentMonth() ? ' current' : '') + '"><div class="bar-label" style="margin-top:0"><span><b>Месяц ' + mo.month + '</b> · ' + esc(mo.title_ru) + '</span><span class="tag y">' + esc(mo.level) + '</span></div>' +
        '<div class="progress"><i style="width:' + Math.round(k / cs.length * 100) + '%"></i></div><div class="small muted">Фразы: ' + k + '/' + cs.length + ' · Диалоги: ' + dd + '/' + dl.length + '</div></div>';
    });
    html += '<h2>Направления</h2>';
    D.tracks.forEach(function (t) {
      var cs = D.cards.filter(function (c) { return c.track === t.id; });
      var k = cs.filter(function (c) { return isKnown(c.id); }).length;
      html += '<div class="bar-label"><span>' + t.emoji + ' ' + esc(t.title) + '</span><span>' + k + '/' + cs.length + '</span></div><div class="progress g"><i style="width:' + Math.round(k / cs.length * 100) + '%"></i></div>';
    });

    html += '<h2>Последние 4 недели</h2><div class="card"><div class="cal">';
    var now = new Date(); now.setHours(0, 0, 0, 0);
    for (var i = 27; i >= 0; i--) {
      var d = new Date(now.getTime() - i * DAY), ds = today(d);
      html += '<i class="' + (S.activeDays[ds] ? 'on ' : '') + (i === 0 ? 'today' : '') + '">' + d.getDate() + '</i>';
    }
    html += '</div><div class="small muted" style="margin-top:6px">Дней с занятиями: ' + Object.keys(S.activeDays).length + ' · тренировок дня пройдено: ' + days + '</div></div>';

    var st = S.settings;
    html += '<h2>Настройки</h2><div class="card">' +
      '<div class="setting"><span>Акцент озвучки</span><select data-set="accent"><option value="en-US"' + (st.accent === 'en-US' ? ' selected' : '') + '>Американский</option><option value="en-GB"' + (st.accent === 'en-GB' ? ' selected' : '') + '>Британский</option></select></div>' +
      '<div class="setting"><span>Озвучивать диалоги медленно</span><select data-set="slow"><option value="0"' + (!st.slow ? ' selected' : '') + '>Обычно</option><option value="1"' + (st.slow ? ' selected' : '') + '>Медленно</option></select></div>' +
      '<div class="setting"><span>Показывать транскрипцию</span><select data-set="showPhon"><option value="1"' + (st.showPhon ? ' selected' : '') + '>Да</option><option value="0"' + (!st.showPhon ? ' selected' : '') + '>Нет</option></select></div>' +
      '<div class="setting"><span>Перевод вариантов в диалогах</span><select data-set="translateOptions"><option value="0"' + (!st.translateOptions ? ' selected' : '') + '>Скрыт до ответа</option><option value="1"' + (st.translateOptions ? ' selected' : '') + '>Показывать</option></select></div>' +
      '<div class="setting"><span>Текущий месяц программы</span><select data-set="monthOverride"><option value="0"' + (!S.monthOverride ? ' selected' : '') + '>Авто (по дате)</option>' + [1, 2, 3, 4, 5, 6].map(function (m) { return '<option value="' + m + '"' + (S.monthOverride === m ? ' selected' : '') + '>Месяц ' + m + '</option>'; }).join('') + '</select></div>' +
      '<div class="setting"><span>Старт программы</span><span class="muted">' + esc(S.startDate) + ' <button class="btn sm" data-act="resetStart">Сегодня</button></span></div>' +
      '</div>';

    html += '<h2>Резервная копия</h2><div class="card"><p class="small muted">Прогресс хранится только на этом телефоне. Сохраняй копию раз в неделю.</p>' +
      '<div class="row"><button class="btn" data-act="exportJson">⬇️ Скачать</button><button class="btn" data-act="copyJson">📋 Скопировать</button></div>' +
      '<label class="btn" style="margin-top:8px">⬆️ Загрузить копию<input type="file" id="importFile" accept="application/json,.json" class="hidden"></label>' +
      '<button class="btn ghost" data-act="resetAll" style="margin-top:8px;color:var(--red)">Сбросить весь прогресс</button></div>';
    html += '<p class="small muted" style="text-align:center;margin-top:16px">English Polo · работает без интернета</p>';
    view.innerHTML = html;

    view.querySelectorAll('select[data-set]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var k = sel.dataset.set, v = sel.value;
        if (k === 'accent') S.settings.accent = v;
        else if (k === 'monthOverride') S.monthOverride = Number(v);
        else S.settings[k] = v === '1';
        save(); render();
      });
    });
    var fi = document.getElementById('importFile');
    fi.addEventListener('change', function () {
      var f = fi.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var p = JSON.parse(r.result);
          if (!p || typeof p !== 'object' || !p.srs) throw new Error('bad');
          var d = defaults(); for (var k in d) if (p[k] !== undefined) d[k] = p[k];
          d.settings = Object.assign(defaults().settings, p.settings || {});
          S = d; save(); toast('Прогресс восстановлен'); render();
        } catch (e) { toast('Файл не подходит'); }
      };
      r.readAsText(f);
    });
  }

  function exportJson() {
    var blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'english-polo-backup-' + today() + '.json';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function copyJson() {
    var txt = JSON.stringify(S);
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { toast('Скопировано'); }, function () { prompt('Скопируй текст:', txt); });
    else prompt('Скопируй текст:', txt);
  }

  // ================= PREP / ПОДГОТОВКА =================
  function prepCfg() { return window.PREP_CONFIG || { SYNC_URL: '', PRACTICE: {} }; }
  function currentPrepMonthId() {
    var t = today();
    var id = t.slice(0, 7);
    var months = (PLAN && PLAN.months) || [];
    if (!months.length) return id;
    if (id < months[0].id) return months[0].id;
    if (id > months[months.length - 1].id) return months[months.length - 1].id;
    return id;
  }
  function dayState(day) {
    if (!P.daily[day]) P.daily[day] = { english: false, sat: false, training: false };
    return P.daily[day];
  }
  function markPrepEnglishFromDaily(day) {
    if (!S.dailyDone[day]) return;
    var st = dayState(day);
    if (!st.english) { st.english = true; savePrep(); }
  }
  function englishDoneOn(day) {
    return !!(S.dailyDone[day] || (P.daily[day] && P.daily[day].english));
  }
  function prepEnglishStreak() {
    var n = 0, d = new Date(); d.setHours(0, 0, 0, 0);
    if (!englishDoneOn(today(d))) d = new Date(d.getTime() - DAY);
    while (englishDoneOn(today(d))) { n++; d = new Date(d.getTime() - DAY); }
    return n;
  }
  function togglePrepDaily(key, on) {
    var st = dayState(today());
    st[key] = !!on;
    savePrep();
    maybeSyncWeekly();
    renderPrep();
  }
  function togglePrepGoal(id, on) {
    if (on) P.goals[id] = 1; else delete P.goals[id];
    savePrep();
    renderPrep();
  }
  function practiceLinksHtml(kind) {
    var list = ((prepCfg().PRACTICE || {})[kind]) || [];
    if (!list.length) return '';
    var html = '<div class="prep-links">';
    list.forEach(function (item) {
      html += '<a class="btn sm" href="' + esc(item.url) + '" target="_blank" rel="noopener noreferrer">Позаниматься бесплатно · ' + esc(item.label) + '</a>';
    });
    html += '</div>';
    return html;
  }
  function goalsProgress() {
    var months = (PLAN && PLAN.months) || [];
    var total = 0, done = 0;
    months.forEach(function (m) {
      (m.goals || []).forEach(function (g) {
        total++;
        if (P.goals[g.id]) done++;
      });
    });
    return { total: total, done: done, pct: total ? Math.round(done / total * 100) : 0 };
  }
  function addPrepScore(form) {
    var type = (form.elements.type && form.elements.type.value) || 'DET';
    var date = (form.elements.date && form.elements.date.value) || today();
    var score = Number(form.elements.score && form.elements.score.value);
    if (!score && score !== 0) { toast('Введи балл'); return; }
    if (type === 'DET' && (score < 10 || score > 160)) { toast('DET: балл от 10 до 160'); return; }
    if (type === 'SAT' && (score < 400 || score > 1600)) { toast('SAT: балл от 400 до 1600'); return; }
    P.scores.push({ id: String(Date.now()), type: type, date: date, score: score });
    P.scores.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    savePrep();
    toast('Балл записан');
    renderPrep();
  }
  function deletePrepScore(id) {
    P.scores = P.scores.filter(function (s) { return s.id !== id; });
    savePrep();
    renderPrep();
  }
  function scoreTrendHtml(type) {
    var rows = P.scores.filter(function (s) { return s.type === type; }).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    if (rows.length < 2) return '';
    var max = type === 'SAT' ? 1600 : 160;
    var html = '<div class="small muted" style="margin-top:8px">Динамика ' + type + '</div><div class="trend">';
    rows.slice(-8).forEach(function (s) {
      html += '<i title="' + esc(s.date) + ': ' + s.score + '" style="height:' + Math.max(8, Math.round(s.score / max * 100)) + '%"></i>';
    });
    html += '</div>';
    var last = rows[rows.length - 1], prev = rows[rows.length - 2];
    var diff = last.score - prev.score;
    html += '<div class="small muted">' + (diff > 0 ? 'Последний результат выше на ' + diff : diff < 0 ? 'Последний результат ниже на ' + Math.abs(diff) : 'Последний результат тот же') + '</div>';
    return html;
  }
  function weekKey(d) {
    d = d || new Date();
    var tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    var day = tmp.getUTCDay() || 7;
    tmp.setUTCDate(tmp.getUTCDate() + 4 - day);
    var yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
    var week = Math.ceil((((tmp - yearStart) / DAY) + 1) / 7);
    return tmp.getUTCFullYear() + '-W' + String(week).padStart(2, '0');
  }
  function maybeSyncWeekly() {
    var url = String((prepCfg().SYNC_URL || '')).trim();
    if (!url) return;
    var wk = weekKey();
    if (P.lastSyncWeek === wk) return;
    var days = {};
    Object.keys(P.daily).forEach(function (day) {
      var st = P.daily[day] || {};
      days[day] = { english: !!st.english || !!S.dailyDone[day], sat: !!st.sat, training: !!st.training };
    });
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ week: wk, days: days })
    }).then(function (res) {
      if (res && res.ok) { P.lastSyncWeek = wk; savePrep(); }
    }).catch(function () {});
  }
  function renderPrep() {
    markPrepEnglishFromDaily(today());
    var t = today(), st = dayState(t);
    var streak = prepEnglishStreak();
    var prog = goalsProgress();
    var months = (PLAN && PLAN.months) || [];
    if (!prepMonth) prepMonth = currentPrepMonthId();
    var month = months.filter(function (m) { return m.id === prepMonth; })[0] || months[0];

    var html = '<h1>📋 Подготовка</h1><p class="muted small">Отмечай день, открывай бесплатную официальную практику и следи за планом до поступления.</p>';

    html += '<div class="hero"><div class="grid2"><div class="card" style="margin:0;text-align:center"><b style="font-size:24px">🔥 ' + streak + '</b><div class="small muted">дней английского подряд</div></div>' +
      '<div class="card" style="margin:0;text-align:center"><b style="font-size:24px">' + prog.pct + '%</b><div class="small muted">целей плана сделано</div></div></div>' +
      '<div class="weekstrip">';
    var now = new Date(); now.setHours(0, 0, 0, 0);
    var wd = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
    for (var i = 6; i >= 0; i--) {
      var d = new Date(now.getTime() - i * DAY), ds = today(d);
      html += '<i class="' + (englishDoneOn(ds) ? 'on ' : '') + (i === 0 ? 'today' : '') + '"><b>' + d.getDate() + '</b>' + wd[d.getDay()] + '</i>';
    }
    html += '</div><div class="small muted" style="margin-top:6px">Полоска за 7 дней: зелёный = английский сделан.</div></div>';

    html += '<h2>Сегодня</h2><div class="card">';
    html += '<div class="prep-task"><label class="prep-check"><input type="checkbox" data-prep-daily="english"' + ((st.english || S.dailyDone[t]) ? ' checked' : '') + (S.dailyDone[t] ? ' disabled' : '') + '><span><b>Английский 30–45 мин</b><span class="small muted">' + (S.dailyDone[t] ? 'Засчитано: сегодняшняя тренировка в приложении уже пройдена' : 'Можно отметить вручную или пройти тренировку дня') + '</span></span></label>' + practiceLinksHtml('english') + '</div>';
    html += '<div class="prep-task"><label class="prep-check"><input type="checkbox" data-prep-daily="sat"' + (st.sat ? ' checked' : '') + '><span><b>SAT 20–30 мин</b><span class="small muted">Короткий блок математики или чтения</span></span></label>' + practiceLinksHtml('sat') + '</div>';
    html += '<div class="prep-task"><label class="prep-check"><input type="checkbox" data-prep-daily="training"' + (st.training ? ' checked' : '') + '><span><b>Тренировка</b><span class="small muted">Вода, зал или восстановление</span></span></label></div>';
    html += '</div>';

    html += '<h2>TOEFL</h2><div class="card"><p class="small muted">Если понадобится запасной экзамен по английскому — вот официальная бесплатная практика.</p>' + practiceLinksHtml('toefl') + '</div>';

    html += '<h2>Прогресс плана</h2><div class="card"><div class="bar-label" style="margin-top:0"><span>Цели января 2027 — января 2028</span><span>' + prog.done + '/' + prog.total + '</span></div>' +
      '<div class="progress g"><i style="width:' + prog.pct + '%"></i></div><div class="small muted" style="margin-top:6px">' + prog.pct + '% месячных целей отмечено</div></div>';

    html += '<h2>Цели по месяцам</h2><div class="month-pick">';
    months.forEach(function (m) {
      html += '<button class="chip' + (m.id === prepMonth ? ' active' : '') + '" data-act="prepMonth" data-m="' + esc(m.id) + '">' + esc(m.title.replace(' 20', ' ’')) + '</button>';
    });
    html += '</div>';
    if (month) {
      var mDone = (month.goals || []).filter(function (g) { return P.goals[g.id]; }).length;
      html += '<div class="month' + (month.id === currentPrepMonthId() ? ' current' : '') + '"><div class="bar-label" style="margin-top:0"><span><b>' + esc(month.title) + '</b>' + (month.id === currentPrepMonthId() ? ' <span class="tag">сейчас</span>' : '') + '</span><span>' + mDone + '/' + (month.goals || []).length + '</span></div>';
      (month.goals || []).forEach(function (g) {
        var on = !!P.goals[g.id];
        html += '<label class="goal-row' + (on ? ' done' : '') + '"><input type="checkbox" data-prep-goal="' + esc(g.id) + '"' + (on ? ' checked' : '') + '><span>' + esc(g.text) + '</span></label>';
      });
      html += '</div>';
    } else {
      html += '<div class="card">План пока не загрузился.</div>';
    }

    html += '<h2>Пробный тест раз в месяц</h2><div class="card"><p class="small muted">Запиши балл бесплатного DET или SAT и смотри, растёт ли результат.</p>' +
      '<form id="prepScoreForm" class="score-form">' +
      '<label>Тип<select name="type"><option value="DET">DET</option><option value="SAT">SAT</option></select></label>' +
      '<label>Дата<input type="date" name="date" value="' + esc(t) + '"></label>' +
      '<label>Балл<input type="number" name="score" inputmode="numeric" placeholder="Например 105 или 1100"></label>' +
      '<button class="btn primary" type="submit">Сохранить балл</button></form>';
    html += scoreTrendHtml('DET') + scoreTrendHtml('SAT');
    if (!P.scores.length) html += '<p class="small muted" style="margin-top:10px">Пока нет записей.</p>';
    P.scores.forEach(function (s) {
      html += '<div class="score-item"><div><b>' + esc(s.type) + ' · ' + s.score + '</b><div class="small muted">' + esc(s.date) + '</div></div>' +
        '<button class="btn sm ghost" data-act="prepScoreDel" data-id="' + esc(s.id) + '">Удалить</button></div>';
    });
    html += '</div>';

    html += '<p class="small muted" style="text-align:center;margin-top:16px">Все отметки хранятся только на этом телефоне.</p>';
    view.innerHTML = html;
  }

  // ---------- events ----------
  document.addEventListener('pointerdown', function () { unlockAudio(); }, true);
  document.addEventListener('click', function (e) {
    unlockAudio();
    var mb = e.target.closest('[data-mic]');
    if (mb) { e.stopPropagation(); micStart(mb.dataset.mic, mb.dataset.target); return; }
    var say = e.target.closest('[data-say]');
    if (say) { e.stopPropagation(); speak(say.dataset.say, !!say.dataset.slow || S.settings.slow, say); return; }
    var tb = e.target.closest('.tab');
    if (tb) { setTab(tb.dataset.tab); return; }
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var a = el.dataset.act;
    switch (a) {
      case 'startDaily': startDaily(); break;
      case 'exitSession': session = null; render(); break;
      case 'flip':
        if (session && session.phase === 'cards') { session.flipped = !session.flipped; renderSession(); }
        else if (tab === 'cards') { cardState.flipped = !cardState.flipped; renderCards(); }
        break;
      case 'rate': rate(el.dataset.ok === '1'); break;
      case 'dlgPick': dlgPick(Number(el.dataset.i)); break;
      case 'dlgNext': dlgNext(); break;
      case 'afterDialogue': session.phase = 'quiz'; session.qi = 0; session.quiz = []; renderSession(); window.scrollTo(0, 0); break;
      case 'quizPick': quizPick(el.dataset.id); break;
      case 'quizNext': quizNext(); break;
      case 'cm': cardState.month = Number(el.dataset.m); buildCardQueue(); renderCards(); break;
      case 'ct': cardState.track = el.dataset.t; buildCardQueue(); renderCards(); break;
      case 'crate': cardRate(el.dataset.ok === '1'); break;
      case 'cskip': micReset(); cardState.idx++; cardState.flipped = false; renderCards(); break;
      case 'cprev': micReset(); cardState.idx = Math.max(0, cardState.idx - 1); cardState.flipped = false; renderCards(); break;
      case 'cardsRestart': micReset(); buildCardQueue(); renderCards(); break;
      case 'dlgOpen': openDialogue(el.dataset.id); break;
      case 'dlgBack': dlgState = null; render(); window.scrollTo(0, 0); break;
      case 'dlgRestart': micReset(); openDialogue(dlgState.dlg.id); break;
      case 'sosCat': sosState.cat = el.dataset.c; renderSos(); break;
      case 'exportJson': exportJson(); break;
      case 'copyJson': copyJson(); break;
      case 'resetStart': S.startDate = today(); S.monthOverride = 0; save(); toast('Старт — сегодня'); render(); break;
      case 'resetAll': if (confirm('Удалить весь прогресс? Это нельзя отменить.')) { S = defaults(); P = prepDefaults(); save(); savePrep(); toast('Прогресс сброшен'); render(); } break;
      case 'prepMonth': prepMonth = el.dataset.m; renderPrep(); break;
      case 'prepScoreDel': deletePrepScore(el.dataset.id); break;
    }
  });

  document.addEventListener('change', function (e) {
    var box = e.target;
    if (!box || !box.dataset) return;
    if (box.dataset.prepDaily) { togglePrepDaily(box.dataset.prepDaily, box.checked); return; }
    if (box.dataset.prepGoal) { togglePrepGoal(box.dataset.prepGoal, box.checked); return; }
  });

  document.addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'prepScoreForm') {
      e.preventDefault();
      addPrepScore(e.target);
    }
  });

  // ---------- boot ----------
  S = load();
  P = loadPrep();
  Promise.all([
    fetch('./curriculum.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }),
    fetch('./audio/manifest.json').then(function (r) { return r.ok ? r.json() : { files: {} }; }).catch(function () { return { files: {} }; }),
    fetch('./prep-plan.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(function () { return { months: [] }; })
  ]).then(function (pair) {
    D = pair[0];
    AUDIO_MAP = (pair[1] && pair[1].files) || {};
    PLAN = pair[2] || { months: [] };
    prepMonth = currentPrepMonthId();
    markPrepEnglishFromDaily(today());
    maybeSyncWeekly();
    render();
  }).catch(function () {
    view.innerHTML = '<div class="card">Не удалось загрузить учебные данные. Открой приложение через http(s)-адрес, а не как файл.</div>';
  });

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('./sw.js').catch(function () {}); });
  }
})();
