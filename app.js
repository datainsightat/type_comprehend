/* ────────────────────────────────────────────────────────────
   Type & Comprehend — app.js  (v2 — categories)
   ──────────────────────────────────────────────────────────── */

'use strict';

// ── State ──────────────────────────────────────────────────────
const state = {
  lang:            'de',
  topics:          [],       // topics of selected category
  currentCategory: null,     // full category object
  currentIdx:      0,        // index within state.topics
  typed:           '',
  startTime:       null,
  timerHandle:     null,
  finished:        false,
  score:           null,

  // Pause detection
  pauseTimeout:    null,
  isPaused:        false,
  pausedAt:        null,
  pausedElapsed:   0,        // total ms spent paused this session

  // Error heatmap
  errorMap:        {},       // { char: count } — cumulative errors this session
  prevTypedLen:    0,        // previous typed length for new-char detection
};

// ── localStorage helpers ──────────────────────────────────────
const STORAGE_KEY = 'type-comprehend-v1';

function loadProgress() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; }
  catch { return {}; }
}

function saveProgress(data) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
  catch {}
}

// progress shape: { [topicId]: { completed: bool, bestWpm: num, bestAcc: num } }
let progress = loadProgress();

// ── Streak helpers ────────────────────────────────────────────
const STREAK_KEY = 'tac-streak-v1';

function loadStreak() {
  try { return JSON.parse(localStorage.getItem(STREAK_KEY)) || { lastDate: null, count: 0 }; }
  catch { return { lastDate: null, count: 0 }; }
}

function saveStreak(data) {
  try { localStorage.setItem(STREAK_KEY, JSON.stringify(data)); } catch {}
}

function todayStr() {
  return new Date().toISOString().slice(0, 10); // 'YYYY-MM-DD'
}

function updateStreak() {
  const today   = todayStr();
  const streak  = loadStreak();
  if (streak.lastDate === today) return; // already recorded today
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const count = streak.lastDate === yesterday ? streak.count + 1 : 1;
  saveStreak({ lastDate: today, count });
  renderStreak();
}

function renderStreak() {
  const el     = $('streak-badge');
  if (!el) return;
  const streak = loadStreak();
  if (streak.count >= 1) {
    el.textContent = `🔥 ${streak.count}d`;
    el.classList.add('visible');
  } else {
    el.textContent = '';
    el.classList.remove('visible');
  }
}

function markCompleted(topicId, wpm, accuracy) {
  const prev = progress[topicId] || {};
  progress[topicId] = {
    completed: true,
    bestWpm:   Math.max(prev.bestWpm || 0, wpm),
    bestAcc:   Math.max(prev.bestAcc || 0, accuracy),
  };
  saveProgress(progress);
}

// ── DOM refs ────────────────────────────────────────────────────
const $ = id => document.getElementById(id);

const screens = {
  home:      $('screen-home'),
  category:  $('screen-category'),
  typing:    $('screen-typing'),
  score:     $('screen-score'),
  questions: $('screen-questions'),
};

const els = {
  langDe:        $('lang-de'),
  langEn:        $('lang-en'),
  progressFill:  $('progress-fill'),
  progressLabel: $('progress-label'),

  // home
  categoryList:  $('category-list'),
  homeTitle:     $('home-title'),
  homeSubtitle:  $('home-subtitle'),

  // category screen
  btnBackHome:          $('btn-back-home'),
  categoryTitleDisplay: $('category-title-display'),
  categoryProgressText: $('category-progress-text'),
  topicList:            $('topic-list'),

  // typing
  typingTitle:   $('typing-title'),
  textDisplay:   $('text-display'),
  typingInput:   $('typing-input'),
  typingHint:    $('typing-hint'),
  statWpm:       $('stat-wpm'),
  statAccuracy:  $('stat-accuracy'),
  statTime:      $('stat-time'),
  statProgress:  $('stat-progress'),
  btnRestart:    $('btn-restart-topic'),

  // score
  scoreTitle:    $('score-title'),
  scoreWpm:      $('score-wpm'),
  scoreAcc:      $('score-acc'),
  scoreTime:     $('score-time'),
  bestScoreNote: $('best-score-note'),
  heatmapSection:$('heatmap-section'),
  heatmapTitle:  $('heatmap-title'),
  heatmapBars:   $('heatmap-bars'),

  // typing extras
  pauseOverlay:  $('pause-overlay'),
  pauseLabel:    $('pause-label'),
  streakBadge:   $('streak-badge'),

  // questions
  questionsTitle: $('questions-title'),
  questionsIntro: $('questions-intro'),
  questionsList:  $('questions-list'),
  btnNext:        $('btn-next-topic'),
};

// ── i18n strings ────────────────────────────────────────────────
const i18n = {
  de: {
    homeTitle:       'Verstehe, was Systeme verbindet.',
    homeSubtitle:    'Lerne die Grundlagen hinter Datenpipelines, Agenten und menschlicher Steuerung – durch Tippen und Erklären.',
    wpm:             'WPM',
    accuracy:        'Genauigkeit',
    time:            'Zeit',
    progressChars:   'Fortschritt',
    hint:            'Klicke hier und tippe los\u2026',
    scoreTitle:      '\u2713 Abgeschlossen!',
    newBest:         '\u{1F3C6} Neuer Bestrekord!',
    questionsTitle:  'Verständnisfragen',
    questionsIntro:  'Beantworte die Fragen in eigenen Worten. Es gibt kein Richtig oder Falsch.',
    btnNext:         'Nächstes Thema \u2192',
    btnNextDone:     '\u2190 Zurück zur Kategorie',
    btnBackHome:     '\u2190 Übersicht',
    completed:       'Erledigt',
    restart:         '\u21BA Neustart',
    topicMeta:       (wpm, acc) => `Bestes Ergebnis: ${wpm} WPM \u00B7 ${acc}% Genauigkeit`,
    topicMetaNone:   'Noch nicht gespielt',
    progressOf:      (done, total) => `${done} / ${total}`,
    categoryOf:      (done, total) => `${done} von ${total} Themen abgeschlossen`,
    scoreLabels:     ['WPM', 'Genauigkeit', 'Zeit'],
    paused:          'Pausiert \u2014 einfach weiterschreiben',
    heatmapTitle:    'Fehler-Heatmap',
    heatmapEmpty:    'Perfekt \u2014 keine Tippfehler!',
  },
  en: {
    homeTitle:       'Understand what connects the system.',
    homeSubtitle:    'Learn the foundations behind data pipelines, agents, and human control by typing and explaining them.',
    wpm:             'WPM',
    accuracy:        'Accuracy',
    time:            'Time',
    progressChars:   'Progress',
    hint:            'Click here and start typing\u2026',
    scoreTitle:      '\u2713 Completed!',
    newBest:         '\u{1F3C6} New personal best!',
    questionsTitle:  'Comprehension Questions',
    questionsIntro:  'Answer the questions in your own words. There are no right or wrong answers.',
    btnNext:         'Next Topic \u2192',
    btnNextDone:     '\u2190 Back to Category',
    btnBackHome:     '\u2190 Overview',
    completed:       'Done',
    restart:         '\u21BA Restart',
    topicMeta:       (wpm, acc) => `Best: ${wpm} WPM \u00B7 ${acc}% accuracy`,
    topicMetaNone:   'Not played yet',
    progressOf:      (done, total) => `${done} / ${total}`,
    categoryOf:      (done, total) => `${done} of ${total} topics completed`,
    scoreLabels:     ['WPM', 'Accuracy', 'Time'],
    paused:          'Paused \u2014 start typing to continue',
    heatmapTitle:    'Error Heatmap',
    heatmapEmpty:    'Perfect \u2014 no typos!',
  },
};

function t(key, ...args) {
  const dict = i18n[state.lang];
  const val  = dict[key];
  return (typeof val === 'function') ? val(...args) : val;
}

// ── Screen management ───────────────────────────────────────────
function showScreen(name) {
  Object.values(screens).forEach(s => {
    s.classList.remove('active', 'fade-in');
  });
  const target = screens[name];
  target.classList.add('active', 'fade-in');
}

// ── Language toggle ─────────────────────────────────────────────
function setLang(lang) {
  state.lang = lang;
  els.langDe.classList.toggle('active', lang === 'de');
  els.langEn.classList.toggle('active', lang === 'en');
  document.documentElement.lang = lang;
  applyI18n();
  // Re-render whichever screen we came from
  if (state.currentCategory && screens.category.classList.contains('active')) {
    renderCategory();
  } else {
    showScreen('home');
    renderHome();
  }
}

function applyI18n() {
  els.homeTitle.textContent       = t('homeTitle');
  els.homeSubtitle.textContent    = t('homeSubtitle');
  els.btnBackHome.textContent     = t('btnBackHome');
  $('label-wpm').textContent      = t('wpm');
  $('label-accuracy').textContent = t('accuracy');
  $('label-time').textContent     = t('time');
  $('label-progress-chars').textContent = t('progressChars');
  els.typingHint.textContent      = t('hint');
  els.scoreTitle.textContent      = t('scoreTitle');
  els.questionsTitle.textContent  = t('questionsTitle');
  els.questionsIntro.textContent  = t('questionsIntro');
  els.btnRestart.textContent      = t('restart');

  const labels = t('scoreLabels');
  $('score-wpm-label').textContent  = labels[0];
  $('score-acc-label').textContent  = labels[1];
  $('score-time-label').textContent = labels[2];

  updateProgressBar();
}

// ── Progress bar ────────────────────────────────────────────────
function updateProgressBar() {
  let topics, done;
  if (state.currentCategory) {
    topics = state.topics;
    done   = topics.filter(tp => progress[tp.id]?.completed).length;
  } else {
    // Global: sum across all categories
    topics = CONTENT_DATA.categories.flatMap(c => c.topics);
    done   = topics.filter(tp => progress[tp.id]?.completed).length;
  }
  const total = topics.length;
  const pct   = total ? (done / total) * 100 : 0;
  els.progressFill.style.width  = pct + '%';
  els.progressLabel.textContent = t('progressOf', done, total);
}

// ── Home screen — category cards ────────────────────────────────
function renderHome() {
  updateProgressBar();
  els.homeTitle.textContent    = t('homeTitle');
  els.homeSubtitle.textContent = t('homeSubtitle');
  els.categoryList.innerHTML   = '';

  CONTENT_DATA.categories.forEach(cat => {
    const catTopics = cat.topics;
    const doneCount = catTopics.filter(tp => progress[tp.id]?.completed).length;
    const total     = catTopics.length;
    const pct       = total ? Math.round((doneCount / total) * 100) : 0;
    const allDone   = doneCount === total;

    const card = document.createElement('button');
    card.className = 'category-card' + (allDone ? ' all-done' : '');
    card.setAttribute('aria-label', cat[state.lang].title);

    card.innerHTML = `
      <span class="category-icon">${cat[state.lang].icon}</span>
      <span class="category-name">${escHtml(cat[state.lang].title)}</span>
      <span class="category-progress-text">${escHtml(t('categoryOf', doneCount, total))}</span>
      <div class="category-mini-bar-bg">
        <div class="category-mini-bar-fill" style="width:${pct}%"></div>
      </div>
    `;

    card.addEventListener('click', () => selectCategory(cat));
    els.categoryList.appendChild(card);
  });
}

// ── Select a category ────────────────────────────────────────────
function selectCategory(cat) {
  state.currentCategory = cat;
  state.topics          = cat.topics;
  renderCategory();
  showScreen('category');
}

// ── Category screen — topic list ─────────────────────────────────
function renderCategory() {
  const cat   = state.currentCategory;
  const topics = state.topics;
  const done  = topics.filter(tp => progress[tp.id]?.completed).length;

  els.categoryTitleDisplay.textContent = cat[state.lang].icon + ' ' + cat[state.lang].title;
  els.categoryProgressText.textContent = t('categoryOf', done, topics.length);
  els.topicList.innerHTML = '';

  updateProgressBar();

  topics.forEach((topic, idx) => {
    const p    = progress[topic.id];
    const isDone = p?.completed;
    const card = document.createElement('button');
    card.className = 'topic-card' + (isDone ? ' completed' : '');
    card.setAttribute('aria-label', topic[state.lang].title);

    const metaText = isDone
      ? t('topicMeta', p.bestWpm, p.bestAcc)
      : t('topicMetaNone');

    card.innerHTML = `
      <span class="topic-num">${isDone ? '\u2713' : (idx + 1)}</span>
      <span class="topic-info">
        <span class="topic-name">${escHtml(topic[state.lang].title)}</span>
        <span class="topic-meta">${escHtml(metaText)}</span>
      </span>
      <span class="topic-badge">${isDone ? escHtml(t('completed')) : '\u2192'}</span>
    `;

    card.addEventListener('click', () => startTopic(idx));
    els.topicList.appendChild(card);
  });
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// ── Typing session ───────────────────────────────────────────────
function startTopic(idx) {
  state.currentIdx    = idx;
  state.typed         = '';
  state.startTime     = null;
  state.finished      = false;
  state.score         = null;
  state.errorMap      = {};
  state.prevTypedLen  = 0;
  state.pausedElapsed = 0;
  state.pausedAt      = null;
  state.isPaused      = false;

  clearInterval(state.timerHandle);
  state.timerHandle = null;
  clearTimeout(state.pauseTimeout);
  state.pauseTimeout = null;

  const topic = state.topics[idx];
  const data  = topic[state.lang];

  els.typingTitle.textContent  = data.title;
  els.typingInput.value        = '';
  els.statWpm.textContent      = '0';
  els.statAccuracy.textContent = '100%';
  els.statTime.textContent     = '0:00';
  els.statProgress.textContent = '0%';
  els.typingHint.classList.remove('hidden');
  els.textDisplay.classList.remove('focused');
  els.pauseOverlay.classList.add('hidden');
  els.pauseLabel.textContent = t('paused');

  renderTextDisplay('');
  renderStreak();
  showScreen('typing');

  setTimeout(() => els.typingInput.focus(), 50);
}

function currentBody() {
  return state.topics[state.currentIdx][state.lang].body;
}

// ── Text display rendering ───────────────────────────────────────
function renderTextDisplay(typed) {
  const expected = currentBody();
  const len      = expected.length;
  const fragment = document.createDocumentFragment();

  for (let i = 0; i < len; i++) {
    const span = document.createElement('span');
    const ch   = expected[i];

    if (i < typed.length) {
      if (typed[i] === ch) {
        span.className = 'char-correct';
      } else {
        span.className = ch === ' ' ? 'char-space-error' : 'char-error';
      }
    } else if (i === typed.length) {
      span.className = 'char-cursor';
    } else {
      span.className = 'char-remaining';
    }

    span.textContent = ch;
    fragment.appendChild(span);
  }

  els.textDisplay.innerHTML = '';
  els.textDisplay.appendChild(fragment);

  const cursorEl = els.textDisplay.querySelector('.char-cursor');
  if (cursorEl) {
    cursorEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

// ── Stats calculation ────────────────────────────────────────────
function calcStats(typed) {
  const expected   = currentBody();
  const totalTyped = typed.length;

  let correct = 0;
  for (let i = 0; i < totalTyped; i++) {
    if (i < expected.length && typed[i] === expected[i]) correct++;
  }

  const accuracy      = totalTyped > 0 ? Math.round((correct / totalTyped) * 100) : 100;
  const pausedMs      = state.isPaused
    ? state.pausedElapsed + (Date.now() - state.pausedAt)
    : state.pausedElapsed;
  const activeMs      = state.startTime ? (Date.now() - state.startTime) - pausedMs : 0;
  const elapsed       = Math.max(activeMs, 0) / 60000;
  const wpm           = elapsed > 0 ? Math.round((totalTyped / 5) / elapsed) : 0;
  const seconds       = state.startTime ? Math.round(Math.max(activeMs, 0) / 1000) : 0;
  const progress_ = Math.round((totalTyped / expected.length) * 100);

  return { wpm, accuracy, seconds, progress: progress_ };
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ── Pause / Resume ───────────────────────────────────────────────
function doPause() {
  if (state.isPaused || state.finished || !state.startTime) return;
  state.isPaused  = true;
  state.pausedAt  = Date.now();
  clearInterval(state.timerHandle);
  state.timerHandle = null;
  els.pauseLabel.textContent = t('paused');
  els.pauseOverlay.classList.remove('hidden');
  els.textDisplay.classList.remove('focused');
}

function doResume() {
  if (!state.isPaused) return;
  state.pausedElapsed += Date.now() - state.pausedAt;
  state.pausedAt   = null;
  state.isPaused   = false;
  els.pauseOverlay.classList.add('hidden');
  startTimer();
}

function schedulePause() {
  clearTimeout(state.pauseTimeout);
  state.pauseTimeout = setTimeout(doPause, 5000);
}

// ── Error tracking ───────────────────────────────────────────────
function trackErrors(typed) {
  const expected = currentBody();
  // Only inspect newly typed characters (forward direction)
  const from = state.prevTypedLen;
  const to   = typed.length;
  if (to > from) {
    for (let i = from; i < to; i++) {
      if (typed[i] !== expected[i]) {
        const ch = expected[i] === ' ' ? '␣' : expected[i];
        state.errorMap[ch] = (state.errorMap[ch] || 0) + 1;
      }
    }
  }
  state.prevTypedLen = to;
}

// ── Input handler ────────────────────────────────────────────────
function onInput(e) {
  if (state.finished) {
    els.typingInput.value = state.typed;
    return;
  }

  // Resume if paused
  if (state.isPaused) doResume();

  const expected = currentBody();
  const raw      = els.typingInput.value;
  const typed    = raw.slice(0, expected.length);
  state.typed    = typed;

  if (raw !== typed) {
    els.typingInput.value = typed;
  }

  if (typed.length > 0 && !state.startTime) {
    state.startTime = Date.now();
    els.typingHint.classList.add('hidden');
    startTimer();
  }

  trackErrors(typed);
  schedulePause();
  renderTextDisplay(typed);
  updateLiveStats(typed);

  if (typed.length === expected.length) {
    clearTimeout(state.pauseTimeout);
    finishTyping(typed);
  }
}

function startTimer() {
  clearInterval(state.timerHandle);
  state.timerHandle = setInterval(() => {
    if (!state.startTime) return;
    const secs = Math.round((Date.now() - state.startTime) / 1000);
    els.statTime.textContent = formatTime(secs);
  }, 500);
}

function updateLiveStats(typed) {
  const st = calcStats(typed);
  els.statWpm.textContent      = st.wpm;
  els.statAccuracy.textContent = st.accuracy + '%';
  els.statProgress.textContent = st.progress + '%';
}

// ── Finish ───────────────────────────────────────────────────────
function finishTyping(typed) {
  state.finished = true;
  clearInterval(state.timerHandle);

  const st = calcStats(typed);
  state.score = st;

  renderTextDisplay(typed);

  const topicId = state.topics[state.currentIdx].id;
  const prev    = progress[topicId];
  const isNewBest = !prev?.completed
    || st.wpm > (prev.bestWpm || 0)
    || st.accuracy > (prev.bestAcc || 0);

  markCompleted(topicId, st.wpm, st.accuracy);
  updateStreak();
  updateProgressBar();

  setTimeout(() => showScoreCard(st, isNewBest), 600);
}

function showScoreCard(st, isNewBest) {
  els.scoreTitle.textContent    = t('scoreTitle');
  els.scoreWpm.textContent      = st.wpm;
  els.scoreAcc.textContent      = st.accuracy + '%';
  els.scoreTime.textContent     = formatTime(st.seconds);
  els.bestScoreNote.textContent    = isNewBest ? t('newBest') : '';
  els.pauseLabel.textContent       = t('paused');

  const labels = t('scoreLabels');
  $('score-wpm-label').textContent = labels[0];
  $('score-acc-label').textContent = labels[1];
  $('score-time-label').textContent = labels[2];

  renderHeatmap();
  showScreen('score');
  setTimeout(() => showQuestionsScreen(), 2000);
}

// ── Heatmap ───────────────────────────────────────────────────────
function renderHeatmap() {
  els.heatmapTitle.textContent = t('heatmapTitle');
  els.heatmapBars.innerHTML    = '';

  const entries = Object.entries(state.errorMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8); // top 8 most-mistyped chars

  if (entries.length === 0) {
    els.heatmapSection.classList.add('hidden');
    return;
  }

  els.heatmapSection.classList.remove('hidden');
  const maxCount = entries[0][1];

  entries.forEach(([ch, count]) => {
    const pct  = Math.round((count / maxCount) * 100);
    const row  = document.createElement('div');
    row.className = 'heatmap-row';
    row.innerHTML = `
      <span class="heatmap-char">${escHtml(ch)}</span>
      <div class="heatmap-bar-bg">
        <div class="heatmap-bar-fill" style="width:${pct}%"></div>
      </div>
      <span class="heatmap-count">${count}</span>
    `;
    els.heatmapBars.appendChild(row);
  });
}

// ── Questions screen ─────────────────────────────────────────────
function showQuestionsScreen() {
  els.questionsTitle.textContent = t('questionsTitle');
  els.questionsIntro.textContent = t('questionsIntro');

  const topic = state.topics[state.currentIdx];
  const qs    = topic[state.lang].questions;

  els.questionsList.innerHTML = '';
  qs.forEach((q, i) => {
    const block = document.createElement('div');
    block.className = 'question-block';

    const label = document.createElement('p');
    label.className = 'question-label';
    label.innerHTML = `<span>${i + 1}</span>${escHtml(q)}`;

    const textarea = document.createElement('textarea');
    textarea.className   = 'question-input';
    textarea.rows        = 3;
    textarea.placeholder = '\u2026';
    textarea.setAttribute('aria-label', `Frage ${i + 1}`);

    const saved = loadAnswers(topic.id, state.lang);
    if (saved && saved[i]) textarea.value = saved[i];

    textarea.addEventListener('input', () => {
      saveAnswers(topic.id, state.lang, qs.map((_, j) => {
        return els.questionsList.querySelectorAll('.question-input')[j]?.value || '';
      }));
    });

    block.appendChild(label);
    block.appendChild(textarea);
    els.questionsList.appendChild(block);
  });

  // Next button: stay within category or go back to category
  const hasNext = state.currentIdx < state.topics.length - 1;
  els.btnNext.textContent = hasNext ? t('btnNext') : t('btnNextDone');

  showScreen('questions');
}

function answersKey(topicId, lang) {
  return `tac-answers-${topicId}-${lang}`;
}

function saveAnswers(topicId, lang, answers) {
  try { localStorage.setItem(answersKey(topicId, lang), JSON.stringify(answers)); } catch {}
}

function loadAnswers(topicId, lang) {
  try { return JSON.parse(localStorage.getItem(answersKey(topicId, lang))); } catch { return null; }
}

// ── Next topic / back to category ────────────────────────────────
function onNextTopic() {
  const hasNext = state.currentIdx < state.topics.length - 1;
  if (hasNext) {
    startTopic(state.currentIdx + 1);
  } else {
    // All topics in category done — go back to category overview
    renderCategory();
    showScreen('category');
  }
}

// ── Restart ──────────────────────────────────────────────────────
function onRestart() {
  startTopic(state.currentIdx);
}

// ── Focus / blur ─────────────────────────────────────────────────
function onFocus() {
  els.textDisplay.classList.add('focused');
  if (!state.finished) els.typingHint.classList.add('hidden');
}

function onBlur() {
  els.textDisplay.classList.remove('focused');
  if (!state.typed || state.typed.length === 0) {
    els.typingHint.classList.remove('hidden');
  }
}

// ── Click on display → focus textarea ────────────────────────────
els.textDisplay.addEventListener('click', () => els.typingInput.focus());

// ── Prevent paste ────────────────────────────────────────────────
els.typingInput.addEventListener('paste', e => e.preventDefault());

// ── Event listeners ──────────────────────────────────────────────
els.langDe.addEventListener('click',  () => setLang('de'));
els.langEn.addEventListener('click',  () => setLang('en'));
els.typingInput.addEventListener('input', onInput);
els.typingInput.addEventListener('focus', onFocus);
els.typingInput.addEventListener('blur',  onBlur);
els.btnRestart.addEventListener('click',  onRestart);
els.btnNext.addEventListener('click',     onNextTopic);

// ── Init ─────────────────────────────────────────────────────────
renderStreak();

// Back button: category → home
els.btnBackHome.addEventListener('click', () => {
  state.currentCategory = null;
  state.topics          = [];
  renderHome();
  showScreen('home');
});

// Escape key on typing screen → back to category (or home if no category)
els.typingInput.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (state.currentCategory) {
      renderCategory();
      showScreen('category');
    } else {
      renderHome();
      showScreen('home');
    }
  }
});

// ── Content Data ─────────────────────────────────────────────────
const CONTENT_DATA = {
  categories: [
    {
      id: 'ai-fundamentals',
      de: { title: 'KI-Grundlagen', icon: '\u{1F916}' },
      en: { title: 'AI Fundamentals', icon: '\u{1F916}' },
      topics: [
        {
          id: 'llm-basics',
          de: {
            title: 'Large Language Models \u2014 Wie Maschinen Sprache lernen',
            body: 'Ein Large Language Model (LLM) ist ein neuronales Netz, das auf riesigen Textmengen trainiert wurde, um die statistische Struktur menschlicher Sprache zu erlernen. Das zentrale Architekturprinzip ist der Transformer, eingeführt 2017 im Paper \u201EAttention is All You Need\u201C. Der Transformer verarbeitet Text nicht sequenziell, sondern berechnet für jedes Token gleichzeitig, welche anderen Token im Kontext relevant sind \u2014 das nennt sich Attention.\n\nEin Token ist die kleinste Einheit, die das Modell verarbeitet. Es ist weder ein Zeichen noch immer ein ganzes Wort \u2014 typischerweise entspricht ein Token etwa vier Zeichen. Das Wort \u201ETransformer\u201C ist ein Token, das Wort \u201ETransformatoren\u201C wird zu mehreren Tokens zerlegt. Dieses Stückeln beeinflusst, wie das Modell Sprache wahrnimmt und rechnet.\n\nTraining bedeutet: Das Modell sieht Milliarden von Tokens und lernt, das nächste Token vorherzusagen \u2014 immer und immer wieder. Aus diesem einfachen Ziel entstehen komplexe Fähigkeiten wie Übersetzung, Code-Generierung oder logisches Schlussfolgern. Dieses Phänomen nennt man Emergence: Eigenschaften tauchen auf, die nicht explizit trainiert wurden.\n\nDas Modell gibt keine eindeutige Antwort aus, sondern eine Wahrscheinlichkeitsverteilung über alle möglichen nächsten Tokens. Ein Temperatur-Parameter steuert, wie \u201Ekreativ\u201C oder \u201Edeterministisch\u201C die Auswahl ist. Bei Temperatur 0 wählt das Modell immer das wahrscheinlichste Token \u2014 bei hoher Temperatur entstehen überraschendere, aber auch fehleranfälligere Outputs.\n\nGröße allein erklärt den Erfolg nicht vollständig. Entscheidend ist die Kombination aus Architektur, Datenmenge, Qualität der Daten und dem sogenannten Scaling Law: Mehr Parameter plus mehr Daten plus mehr Rechenzeit ergibt überproportional bessere Modelle. Aktuelle Frontier-Modelle haben hunderte Milliarden Parameter und wurden auf Billionen von Tokens trainiert.',
            questions: [
              'Erkläre in eigenen Worten, was ein Token ist und warum diese Einheit wichtig für LLMs ist.',
              'Was bedeutet Emergence im Kontext von Large Language Models? Nenne ein Beispiel.',
              'Welche Rolle spielt die Temperatur bei der Textgenerierung eines LLMs?'
            ]
          },
          en: {
            title: 'Large Language Models \u2014 How Machines Learn Language',
            body: 'A Large Language Model (LLM) is a neural network trained on vast amounts of text to learn the statistical structure of human language. The core architectural principle is the transformer, introduced in 2017 in the paper "Attention is All You Need". Unlike sequential processing, the transformer computes simultaneously for each token which other tokens in the context are relevant \u2014 this mechanism is called attention.\n\nA token is the smallest unit the model processes. It is neither a single character nor always a complete word \u2014 typically one token corresponds to about four characters. The word "transformer" is one token, while longer or morphologically complex words may be split into multiple tokens. This chunking affects how the model perceives and reasons about language.\n\nTraining means: the model sees billions of tokens and learns to predict the next token \u2014 over and over again. From this simple objective, complex capabilities emerge such as translation, code generation, and logical reasoning. This phenomenon is called emergence: capabilities appear that were never explicitly trained.\n\nThe model does not output a single definitive answer but a probability distribution over all possible next tokens. A temperature parameter controls how "creative" or "deterministic" the selection is. At temperature 0 the model always picks the most probable token; at high temperature outputs become more surprising but also more error-prone.\n\nSize alone does not fully explain the success of LLMs. What matters is the combination of architecture, data volume, data quality, and the so-called scaling law: more parameters plus more data plus more compute yields disproportionately better models. Current frontier models have hundreds of billions of parameters and were trained on trillions of tokens.',
            questions: [
              'Explain in your own words what a token is and why this unit matters for LLMs.',
              'What does emergence mean in the context of Large Language Models? Give an example.',
              'What role does temperature play in text generation by an LLM?'
            ]
          }
        },
        {
          id: 'prompting',
          de: {
            title: 'Prompting als Engineering-Disziplin',
            body: 'Prompting ist keine Magie \u2014 es ist eine Disziplin. Wer ein LLM gezielt steuern will, muss verstehen, wie es auf verschiedene Eingabeformate reagiert. Die drei wichtigsten Techniken sind zero-shot, few-shot und chain-of-thought.\n\nZero-shot bedeutet: keine Beispiele, nur die Aufgabe. \u201EÜbersetze diesen Satz ins Französische.\u201C Das Modell muss aus dem Trainings-Prior schöpfen. Für Standard-Aufgaben funktioniert das gut \u2014 für ungewöhnliche oder präzise Aufgaben oft nicht.\n\nFew-shot gibt dem Modell Beispiele direkt im Prompt: \u201EHier sind drei Beispiele für X, jetzt mache Y.\u201C Das Modell erkennt das Muster und wendet es an. Few-shot ist besonders wirksam, wenn die gewünschte Output-Struktur schwer verbal zu beschreiben ist. Zwei bis fünf Beispiele sind oft ausreichend \u2014 zu viele können das Modell auf das Format statt auf die Aufgabe fokussieren.\n\nChain-of-thought (CoT) verlangt vom Modell, seinen Denkweg explizit aufzuschreiben, bevor es eine Antwort gibt. \u201EDenke Schritt für Schritt.\u201C Dieser einfache Zusatz verbessert die Leistung bei Mathematik, Logik und mehrstufigen Problemen erheblich. Der Grund: Das Modell generiert Token für Token \u2014 sichtbares Denken hilft, korrektere nächste Tokens zu erzeugen.\n\nEine zentrale Gefahr ist Hallucination: Das Modell erfindet plausibel klingende, aber falsche Fakten. Hallucination ist kein Bug, sondern eine Eigenschaft der Architektur \u2014 das Modell optimiert für sprachliche Plausibilität, nicht für Wahrheit. Techniken wie Retrieval-Augmented Generation oder explizites Quellengebot können das Risiko reduzieren, aber nicht eliminieren.\n\nGuter Prompt-Engineering-Workflow: Aufgabe klar definieren, Ausgabeformat spezifizieren, Edge Cases nennen, iterativ testen. Prompts sind Code \u2014 sie sollten versioniert, dokumentiert und getestet werden.',
            questions: [
              'Was ist der Unterschied zwischen zero-shot und few-shot Prompting? Wann setzt du welche Technik ein?',
              'Warum verbessert chain-of-thought die Leistung bei Reasoning-Aufgaben? Erkläre den Mechanismus.',
              'Was ist Hallucination und warum ist sie eine strukturelle Eigenschaft von LLMs \u2014 kein bloßer Fehler?'
            ]
          },
          en: {
            title: 'Prompting as an Engineering Discipline',
            body: 'Prompting is not magic \u2014 it is a discipline. Anyone who wants to steer an LLM effectively must understand how it responds to different input formats. The three most important techniques are zero-shot, few-shot, and chain-of-thought.\n\nZero-shot means: no examples, just the task. "Translate this sentence into French." The model must draw on its training prior. For standard tasks this works well \u2014 for unusual or highly precise tasks it often falls short.\n\nFew-shot gives the model examples directly in the prompt: "Here are three examples of X, now do Y." The model recognizes the pattern and applies it. Few-shot is especially effective when the desired output structure is hard to describe verbally. Two to five examples are usually enough \u2014 too many can cause the model to focus on the format rather than the task.\n\nChain-of-thought (CoT) asks the model to write out its reasoning explicitly before giving an answer. "Think step by step." This simple addition substantially improves performance on math, logic, and multi-step problems. The reason: the model generates token by token \u2014 visible reasoning helps produce more correct subsequent tokens.\n\nA central danger is hallucination: the model invents facts that sound plausible but are false. Hallucination is not a bug but a property of the architecture \u2014 the model optimizes for linguistic plausibility, not truth. Techniques like Retrieval-Augmented Generation or explicit source grounding can reduce the risk but not eliminate it.\n\nA good prompt engineering workflow: define the task clearly, specify the output format, list edge cases, test iteratively. Prompts are code \u2014 they should be versioned, documented, and tested.',
            questions: [
              'What is the difference between zero-shot and few-shot prompting? When would you use each?',
              'Why does chain-of-thought improve performance on reasoning tasks? Explain the mechanism.',
              'What is hallucination and why is it a structural property of LLMs rather than a simple bug?'
            ]
          }
        },
        {
          id: 'agents-vs-pipelines',
          de: {
            title: 'Agents vs. Pipelines \u2014 Autonomie als Spektrum',
            body: 'Ein großer Teil der KI-Verwirrung entsteht, weil die Begriffe Agent und Pipeline oft verwechselt werden. Der Unterschied liegt nicht in der Technologie, sondern im Grad der Autonomie.\n\nEine Pipeline ist deterministische Orchestrierung: Schritt A ruft Schritt B auf, Schritt B ruft Schritt C auf. Der Ablauf ist vorab festgelegt. Klassische Beispiele sind Daten-ETL-Prozesse oder Batch-Übersetzungsworkflows. Eine Pipeline ist open-loop: Sie empfängt keinen Feedback aus ihrem Output, um ihren nächsten Schritt zu bestimmen.\n\nEin Agent hingegen ist closed-loop: Er beobachtet einen Zustand, entscheidet, welche Aktion als nächstes sinnvoll ist, führt sie aus, beobachtet das Ergebnis \u2014 und wiederholt. Der entscheidende Unterschied ist Judgment: Der Agent trifft eine Entscheidung, die zum Zeitpunkt der Programmierung nicht explizit vorhergesehen war. Er wählt aus Werkzeugen, interpretiert Fehler, passt seine Strategie an.\n\nDas Autonomie-Spektrum verläuft von \u201Eeinfacher LLM-Aufruf\u201C über \u201ELLM mit Toolcall\u201C bis zu \u201Evollautonomer Agent mit Langzeit-Gedächtnis und Sub-Agenten\u201C. Die meisten produktiven Systeme heute leben in der Mitte: LLMs die Werkzeuge aufrufen, aber in einem menschlich definierten Rahmen.\n\nWarum ist die Unterscheidung wichtig? Weil sie Erwartungen formt. Eine Pipeline ist vorhersagbar und testbar. Ein Agent ist flexibler, aber schwerer zu verifizieren. Je mehr Autonomie, desto mehr Oberfläche für unerwartetes Verhalten \u2014 und desto wichtiger werden Guardrails, Logging und menschliche Supervision.\n\nDer beste Ausgangspunkt ist fast immer eine Pipeline. Wenn die Pipeline an strukturellen Grenzen stößt \u2014 wenn Situationen eintreten, die zur Entwurfszeit nicht antizipiert wurden \u2014 dann und nur dann lohnt der Schritt in Richtung Agentenarchitektur.',
            questions: [
              'Was ist der grundlegende Unterschied zwischen open-loop und closed-loop in KI-Systemen?',
              'Warum ist Judgment das entscheidende Merkmal eines Agenten gegenüber einer Pipeline?',
              'In welchem Fall würdest du eine Pipeline einer Agenten-Architektur vorziehen?'
            ]
          },
          en: {
            title: 'Agents vs. Pipelines \u2014 Autonomy as a Spectrum',
            body: 'Much of the confusion in AI discourse arises because the terms agent and pipeline are often conflated. The difference lies not in the technology but in the degree of autonomy.\n\nA pipeline is deterministic orchestration: step A calls step B, step B calls step C. The flow is fixed in advance. Classic examples are data ETL processes or batch translation workflows. A pipeline is open-loop: it receives no feedback from its own output to determine its next step.\n\nAn agent, by contrast, is closed-loop: it observes a state, decides which action makes sense next, executes it, observes the result \u2014 and repeats. The decisive difference is judgment: the agent makes a decision that was not explicitly anticipated at programming time. It selects from tools, interprets errors, and adapts its strategy.\n\nThe autonomy spectrum runs from "simple LLM call" through "LLM with tool calls" all the way to "fully autonomous agent with long-term memory and sub-agents". Most productive systems today live in the middle: LLMs that call tools but within a human-defined frame.\n\nWhy does the distinction matter? Because it shapes expectations. A pipeline is predictable and testable. An agent is more flexible but harder to verify. The more autonomy, the more surface area for unexpected behavior \u2014 and the more important guardrails, logging, and human supervision become.\n\nThe best starting point is almost always a pipeline. If the pipeline hits structural limits \u2014 when situations arise that were not anticipated at design time \u2014 then and only then does moving toward agent architecture pay off.',
            questions: [
              'What is the fundamental difference between open-loop and closed-loop in AI systems?',
              'Why is judgment the defining characteristic of an agent compared to a pipeline?',
              'In what case would you prefer a pipeline over an agent architecture?'
            ]
          }
        },
        {
          id: 'rag',
          de: {
            title: 'RAG \u2014 Retrieval-Augmented Generation',
            body: 'Ein LLM kennt nur, was in seinen Trainings-Tokens steckt \u2014 und das ist veraltet. RAG (Retrieval-Augmented Generation) löst dieses Problem, indem es das Modell nicht trainiert, sondern informiert: Relevante Informationen werden zum Zeitpunkt der Anfrage aus einer externen Wissensbasis abgerufen und in den Prompt eingefügt.\n\nDie Grundidee: Context schlägt Training. Es ist einfacher und billiger, einem Modell die relevante Information direkt mitzugeben, als es auf diese Information zu trainieren. Training ist einmalig und teuer; Retrieval ist kontinuierlich und günstig.\n\nDer RAG-Prozess beginnt mit Chunking: Das Quelldokument wird in Abschnitte zerlegt \u2014 typischerweise 200 bis 500 Tokens. Warum zerstückeln? Weil zu große Chunks irrelevante Information mitbringen, zu kleine den Kontext verlieren.\n\nJeder Chunk wird dann in ein Embedding umgewandelt \u2014 einen hochdimensionalen Vektor, der die semantische Bedeutung des Texts repräsentiert. Ähnliche Texte haben ähnliche Embeddings, auch wenn sie keine gemeinsamen Wörter haben. Diese Vektoren werden in einer Vektordatenbank gespeichert.\n\nBei einer Anfrage wird auch die Anfrage selbst in einen Vektor umgewandelt. Eine Vector Search findet die semantisch ähnlichsten Chunks \u2014 nicht via Volltextsuche, sondern via Cosinus-Ähnlichkeit im Vektorraum. Die gefundenen Chunks landen im Kontext-Fenster des Modells, das dann seine Antwort generiert.\n\nRAG hat Grenzen: Retrieval ist nicht perfekt \u2014 relevante Chunks können fehlen, irrelevante können eingeschlossen werden. Chunking-Strategie und Embedding-Qualität sind entscheidend. Hybride Ansätze kombinieren Vektor-Search mit klassischer Keyword-Suche (BM25) für bessere Robustheit.',
            questions: [
              'Erkläre, warum \u201EContext schlägt Training\u201C die Kernidee von RAG beschreibt.',
              'Was ist ein Embedding und warum ermöglicht es semantische Suche statt Keyword-Suche?',
              'Welche Herausforderungen entstehen bei der Wahl der Chunk-Größe in einem RAG-System?'
            ]
          },
          en: {
            title: 'RAG \u2014 Retrieval-Augmented Generation',
            body: 'An LLM only knows what is encoded in its training tokens \u2014 and that knowledge is outdated. RAG (Retrieval-Augmented Generation) solves this problem not by retraining the model but by informing it: relevant information is retrieved from an external knowledge base at query time and inserted into the prompt.\n\nThe core idea: context beats training. It is simpler and cheaper to give the model the relevant information directly than to train it on that information. Training is one-time and expensive; retrieval is continuous and cheap.\n\nThe RAG process begins with chunking: the source document is split into segments \u2014 typically 200 to 500 tokens. Why split? Because chunks that are too large carry irrelevant information, while chunks that are too small lose context.\n\nEach chunk is then converted into an embedding \u2014 a high-dimensional vector representing the semantic meaning of the text. Similar texts have similar embeddings even if they share no words. These vectors are stored in a vector database.\n\nAt query time, the query itself is also converted into a vector. A vector search finds the semantically closest chunks \u2014 not via full-text search but via cosine similarity in vector space. The retrieved chunks are placed in the model\'s context window, which then generates its response.\n\nRAG has limits: retrieval is not perfect \u2014 relevant chunks can be missed and irrelevant ones included. Chunking strategy and embedding quality are critical. Hybrid approaches combine vector search with classical keyword search (BM25) for better robustness.',
            questions: [
              'Explain why "context beats training" captures the core idea of RAG.',
              'What is an embedding and why does it enable semantic search rather than keyword search?',
              'What challenges arise when choosing chunk size in a RAG system?'
            ]
          }
        },
        {
          id: 'mcp',
          de: {
            title: 'MCP \u2014 Model Context Protocol',
            body: 'Jedes Tool, das ein LLM nutzen soll \u2014 eine Datenbank, eine API, ein Dateisystem \u2014 braucht eine Verbindung. Bisher musste jeder Entwickler diese Verbindung selbst bauen: Custom-Code, eigene Schemas, proprietäre Integrationen. Das Model Context Protocol (MCP) von Anthropic standardisiert genau diese Schicht.\n\nMCP definiert, wie ein KI-Modell mit externen Tools kommuniziert. Es legt fest, wie Tools beschrieben werden (Schema), wie sie aufgerufen werden (Protokoll) und wie Ergebnisse zurückgemeldet werden (Response-Format). Statt 100 proprietärer Integrationen gibt es einen Standard \u2014 ähnlich wie USB Geräte standardisiert hat.\n\nDie Architektur besteht aus drei Teilen: einem MCP-Client (das LLM oder der Agent, der Tools aufrufen will), einem MCP-Server (der die Tools bereitstellt und ausführt) und dem Protokoll selbst (JSON-RPC über stdio oder HTTP). Der Server exponiert seine verfügbaren Tools, Ressourcen und Prompts in einem maschinenlesbaren Format.\n\nWarum ist Standardisierung wichtig? Weil sie Komposition ermöglicht. Ein Agent, der MCP versteht, kann sofort mit jedem MCP-kompatiblen Tool interagieren \u2014 ohne spezifische Integration. Tool-Entwickler müssen ihren Server einmal implementieren; er funktioniert dann mit allen kompatiblen Clients.\n\nWas ermöglicht MCP konkret? Modelle können Dateien lesen und schreiben, Datenbanken abfragen, externe APIs aufrufen, Browser steuern, Codeausführung anstoßen \u2014 alles über eine einheitliche Schnittstelle. Dieses Ökosystem wächst schnell: Hunderte von MCP-Servern existieren bereits für gängige Tools.\n\nMCP ist keine KI \u2014 es ist Infrastruktur. Aber Infrastruktur, die bestimmt, wie mächtig und interoperabel KI-Agenten werden können.',
            questions: [
              'Was ist das zentrale Problem, das MCP löst \u2014 und welche Analogie aus der Hardware-Welt passt dazu?',
              'Beschreibe die drei Komponenten der MCP-Architektur und ihre jeweilige Rolle.',
              'Warum ist Standardisierung durch MCP wichtig für die Entwicklung von KI-Agenten-Ökosystemen?'
            ]
          },
          en: {
            title: 'MCP \u2014 Model Context Protocol',
            body: 'Every tool an LLM needs to use \u2014 a database, an API, a file system \u2014 requires a connection. Until now every developer had to build that connection themselves: custom code, bespoke schemas, proprietary integrations. The Model Context Protocol (MCP) by Anthropic standardizes exactly this layer.\n\nMCP defines how an AI model communicates with external tools. It specifies how tools are described (schema), how they are invoked (protocol), and how results are returned (response format). Instead of 100 proprietary integrations there is one standard \u2014 analogous to how USB standardized device connectivity.\n\nThe architecture consists of three parts: an MCP client (the LLM or agent that wants to call tools), an MCP server (which provides and executes the tools), and the protocol itself (JSON-RPC over stdio or HTTP). The server exposes its available tools, resources, and prompts in a machine-readable format.\n\nWhy does standardization matter? Because it enables composition. An agent that understands MCP can immediately interact with any MCP-compatible tool \u2014 without specific integration work. Tool developers implement their server once; it then works with all compatible clients.\n\nWhat does MCP enable concretely? Models can read and write files, query databases, call external APIs, control browsers, trigger code execution \u2014 all through a unified interface. This ecosystem is growing rapidly: hundreds of MCP servers already exist for common tools.\n\nMCP is not AI \u2014 it is infrastructure. But infrastructure that determines how powerful and interoperable AI agents can become.',
            questions: [
              'What is the core problem MCP solves \u2014 and what analogy from the hardware world fits?',
              'Describe the three components of the MCP architecture and their respective roles.',
              'Why is standardization through MCP important for the development of AI agent ecosystems?'
            ]
          }
        }
      ]
    },

    // ── Data Engineering ────────────────────────────────────────
    {
      id: 'data-engineering',
      de: { title: 'Data Engineering', icon: '\u{1F527}' },
      en: { title: 'Data Engineering', icon: '\u{1F527}' },
      topics: [
        {
          id: 'dbt',
          de: {
            title: 'dbt \u2014 SQL-Transformationen als Engineering-Disziplin',
            body: 'dbt (data build tool) ist ein Open-Source-Framework, das SQL-Transformationen im Data Warehouse zu einer richtigen Engineering-Disziplin erhebt. Anstatt rohe SQL-Skripte ad hoc auszuführen, strukturiert dbt den Transformations-Layer als versionierten, testbaren und dokumentierten Code-Workflow.\n\nDas zentrale Konzept ist das Model: eine einfache SELECT-Anweisung, gespeichert als .sql-Datei. dbt kompiliert diese Models und materialisiert sie im Warehouse. Vier Materialisierungsstrategien stehen zur Wahl: view (immer aktuell, kein Speicher), table (volle Materialisierung), incremental (nur neue Zeilen anfügen) und ephemeral (temporäre CTE, existiert nur im Kontext übergeordneter Queries). Die richtige Wahl beeinflusst Performance und Kosten direkt.\n\nModels verweisen aufeinander über die ref()-Funktion: statt hartkodierten Tabellenpfaden schreibt man ref(stg_orders). dbt löst diese Referenzen auf und konstruiert automatisch einen Dependency-Graphen \u2014 den Lineage-DAG. dbt run führt alle Models in topologischer Reihenfolge aus, sodass Abhängigkeiten immer korrekt aufgelöst werden.\n\nTests sind deklarativ: In YAML-Dateien definiert man, dass eine Spalte unique oder not_null sein soll oder ein accepted_values-Set erfüllen muss. dbt generiert daraus SQL-Assertions und führt sie mit dbt test aus. Eigene Singular-Tests \u2014 kleine SQL-Files, die bei einem Ergebnis fehlschlagen \u2014 erlauben beliebig komplexe Datenqualitätsprüfungen.\n\nDokumentation ist eingebaut: YAML-Dateien beschreiben Models und Spalten in natürlicher Sprache. dbt docs generate erzeugt eine interaktive Website mit dem vollständigen Lineage-Graphen, navigierbar und stets aktuell.\n\nSources formalisieren Rohdaten: Über source-Referenzen werden Quelltabellen deklariert, und dbt kann Freshness-Checks ausführen \u2014 eine Warnung, wenn Quelldaten zu alt sind.\n\ndbt schließt die Lücke zwischen Data Engineering und Software Engineering: SQL-Transformationen bekommen Tests, Versionskontrolle und Dokumentation \u2014 und werden zu einem wartbaren, nachvollziehbaren Produkt.',
            questions: [
              'Was ist eine Materialization in dbt und warum beeinflusst die Wahl Performance und Kosten?',
              'Erkläre, wie die ref()-Funktion den Lineage-DAG in dbt aufbaut.',
              'Wie unterscheiden sich schema-basierte Tests von Singular-Tests in dbt?'
            ]
          },
          en: {
            title: 'dbt \u2014 SQL Transformations as an Engineering Discipline',
            body: 'dbt (data build tool) is an open-source framework that elevates SQL transformations inside the data warehouse to a proper engineering discipline. Rather than running raw SQL scripts ad hoc, dbt structures the transformation layer as a versioned, testable, and documented code workflow.\n\nThe central concept is the model: a simple SELECT statement stored as a .sql file. dbt compiles these models and materializes them in the warehouse. Four materialization strategies are available: view (always current, no storage), table (full materialization), incremental (append only new rows), and ephemeral (a temporary CTE that exists only within calling queries). The right choice directly affects performance and cost.\n\nModels reference each other via the ref() function: instead of hardcoded table paths you write ref(stg_orders). dbt resolves these references and automatically builds a dependency graph \u2014 the lineage DAG. dbt run executes all models in topological order, ensuring dependencies are always resolved correctly.\n\nTests are declarative: in YAML files you define that a column must be unique, not_null, or within an accepted_values set. dbt generates SQL assertions and runs them with dbt test. Custom singular tests \u2014 small SQL files that fail when they return any rows \u2014 allow arbitrarily complex data quality checks.\n\nDocumentation is built in: YAML files describe models and columns in natural language. dbt docs generate produces an interactive website with the full lineage graph, always navigable and up to date.\n\nSources formalize raw data: source declarations reference upstream tables, and dbt can run freshness checks \u2014 raising a warning when source data is stale.\n\ndbt closes the gap between data engineering and software engineering: SQL transformations gain tests, version control, and documentation \u2014 becoming a maintainable, auditable product.',
            questions: [
              'What is a materialization in dbt and why does the choice affect performance and cost?',
              'Explain how the ref() function builds the lineage DAG in dbt.',
              'How do schema-based tests differ from singular tests in dbt?'
            ]
          }
        },
        {
          id: 'airflow',
          de: {
            title: 'Apache Airflow \u2014 Workflows als Code orchestrieren',
            body: 'Apache Airflow ist eine Open-Source-Plattform zur Orchestrierung von Data Workflows. Ursprünglich bei Airbnb entwickelt und heute ein Apache-Top-Level-Projekt, hat Airflow sich als Standard für die Planung und Überwachung komplexer Datenpipelines etabliert.\n\nDas zentrale Konzept ist der DAG \u2014 Directed Acyclic Graph. Ein DAG beschreibt einen Workflow als Menge von Tasks und deren Abhängigkeiten. Directed bedeutet: Tasks haben eine Richtung (A muss vor B laufen). Acyclic bedeutet: keine Zyklen. DAGs werden als Python-Code definiert, was sie versionierbar, testbar und wiederverwendbar macht.\n\nOperators sind die Bausteine eines DAGs: Jeder Operator repräsentiert einen einzelnen Task. Der PythonOperator führt eine Python-Funktion aus. Der BashOperator führt Shell-Befehle aus. SparkSubmitOperator, BigQueryOperator, S3Operator \u2014 es gibt Hunderte von vorgefertigten Operators für gängige Datensysteme. Eigene Operators können als Python-Klassen implementiert werden.\n\nSensors sind spezielle Operators: Sie warten, bis eine Bedingung erfüllt ist \u2014 z.B. bis eine Datei in S3 erscheint oder ein externer DAG abgeschlossen ist. Sensors blockieren einen Task-Slot bis die Bedingung wahr ist (poke mode) oder starten periodisch und geben den Slot frei (reschedule mode).\n\nXComs (Cross-Communication) ermöglichen es Tasks, kleine Datenmengen zu teilen. Ein Task pusht einen Wert, ein anderer pullt ihn. XComs sind für Metadaten gedacht \u2014 einen Dateipfad statt den Dateiinhalt \u2014 nicht für große Datensätze.\n\nScheduling basiert auf Cron-Expressions oder timedelta-Objekten. Das Konzept des logical date macht Airflow idempotent: Ein DAG-Run repräsentiert ein bestimmtes Intervall, nicht den Ausführungszeitpunkt. Das ermöglicht Backfilling \u2014 das rückwirkende Ausführen historischer Intervalle mit einem einzigen Befehl.',
            questions: [
              'Was bedeutet es, dass ein DAG "acyclic" ist, und warum ist das für Orchestrierung wichtig?',
              'Erkläre den Unterschied zwischen poke mode und reschedule mode bei Airflow Sensors.',
              'Warum ist das Konzept des logical date wichtig für Backfilling in Airflow?'
            ]
          },
          en: {
            title: 'Apache Airflow \u2014 Orchestrating Workflows as Code',
            body: 'Apache Airflow is an open-source platform for orchestrating data workflows. Originally developed at Airbnb and now an Apache top-level project, Airflow has become the standard for scheduling and monitoring complex data pipelines.\n\nThe central concept is the DAG \u2014 Directed Acyclic Graph. A DAG describes a workflow as a set of tasks and their dependencies. Directed means tasks have a direction (A must run before B). Acyclic means no cycles. DAGs are defined as Python code, making them versionable, testable, and reusable.\n\nOperators are the building blocks of a DAG: each operator represents a single task. The PythonOperator executes a Python function. The BashOperator runs shell commands. SparkSubmitOperator, BigQueryOperator, S3Operator \u2014 there are hundreds of pre-built operators for common data systems. Custom operators can be implemented as Python classes.\n\nSensors are special operators: they wait until a condition is met \u2014 for example until a file appears in S3 or an external DAG completes. Sensors block a task slot until the condition is true (poke mode) or reschedule periodically and release the slot in between (reschedule mode).\n\nXComs (Cross-Communication) allow tasks to share small amounts of data. A task pushes a value; another pulls it. XComs are intended for metadata \u2014 a file path rather than file contents \u2014 not for large datasets.\n\nScheduling is based on cron expressions or timedelta objects. The concept of the logical date makes Airflow idempotent: a DAG run represents a specific time interval, not the moment of execution. This enables backfilling \u2014 retroactively running historical intervals with a single command.',
            questions: [
              'What does it mean for a DAG to be "acyclic", and why does this matter for orchestration?',
              'Explain the difference between poke mode and reschedule mode for Airflow sensors.',
              'Why is the concept of the logical date important for backfilling in Airflow?'
            ]
          }
        },
        {
          id: 'kafka',
          de: {
            title: 'Apache Kafka \u2014 Verteiltes Event-Streaming',
            body: 'Apache Kafka ist eine verteilte Event-Streaming-Plattform, ursprünglich bei LinkedIn entwickelt und heute ein Apache-Top-Level-Projekt. Kafka wurde für Szenarien gebaut, in denen Daten in Echtzeit zwischen vielen Systemen fließen müssen \u2014 mit hohem Durchsatz, niedriger Latenz und dauerhafter Speicherung.\n\nDas grundlegende Konzept ist das Topic: ein benannter Kanal, in den Producers Nachrichten schreiben und aus dem Consumers Nachrichten lesen. Topics sind in Partitions aufgeteilt \u2014 das ist der Mechanismus für horizontale Skalierung und parallele Verarbeitung. Eine Nachricht wird einer Partition anhand eines Keys zugeordnet: Nachrichten mit demselben Key landen immer in derselben Partition, was Reihenfolge innerhalb des Keys garantiert.\n\nJede Partition hat einen Offset-Zeiger: eine monoton steigende Ganzzahl, die jede Nachricht eindeutig identifiziert. Consumers verwalten ihren eigenen Offset \u2014 sie merken sich, wie weit sie gelesen haben. Das bedeutet: Consumers können jederzeit rückspulen und Nachrichten erneut verarbeiten.\n\nConsumer Groups ermöglichen parallele Verarbeitung: Mehrere Consumer-Instanzen in einer Gruppe teilen sich die Partitions eines Topics auf. Jede Partition wird von genau einem Consumer in der Gruppe gelesen \u2014 so wird sichergestellt, dass keine Nachricht doppelt verarbeitet wird.\n\nKafka bietet unterschiedliche Delivery-Garantien. At-least-once bedeutet, dass eine Nachricht möglicherweise mehrfach geliefert wird, aber niemals verloren geht. Exactly-once (seit Kafka 0.11) garantiert, dass jede Nachricht exakt einmal verarbeitet wird \u2014 erfordert aber idempotente Producers und Transaktionen.\n\nKafka speichert Nachrichten dauerhaft auf Disk, konfigurierbar für Tage oder Wochen. Es ist kein Message-Queue-System, das Nachrichten nach dem Lesen löscht \u2014 es ist ein verteiltes Log. Diese Eigenschaft macht Kafka ideal als Backbone für Event-Driven Architectures und als Quelle für Stream-Processing-Systeme wie Apache Flink.',
            questions: [
              'Was ist eine Partition in Kafka und welche Rolle spielt der Message-Key bei der Zuweisung?',
              'Erkläre den Unterschied zwischen at-least-once und exactly-once Delivery in Kafka.',
              'Warum ist Kafka ein "verteiltes Log" und kein klassisches Message-Queue-System?'
            ]
          },
          en: {
            title: 'Apache Kafka \u2014 Distributed Event Streaming',
            body: 'Apache Kafka is a distributed event-streaming platform, originally developed at LinkedIn and now an Apache top-level project. Kafka was built for scenarios where data must flow in real time between many systems \u2014 with high throughput, low latency, and durable storage.\n\nThe fundamental concept is the topic: a named channel into which producers write messages and from which consumers read. Topics are divided into partitions \u2014 the mechanism for horizontal scaling and parallel processing. A message is assigned to a partition based on a key: messages with the same key always land in the same partition, guaranteeing ordering within that key.\n\nEach partition has an offset pointer: a monotonically increasing integer that uniquely identifies each message. Consumers manage their own offset \u2014 they remember how far they have read. This means consumers can rewind at any time and reprocess messages from an earlier point.\n\nConsumer groups enable parallel processing: multiple consumer instances in a group divide the partitions of a topic among themselves. Each partition is read by exactly one consumer in the group, ensuring that no message is processed twice within the group.\n\nKafka offers different delivery guarantees. At-least-once means a message may be delivered multiple times but is never lost. Exactly-once (since Kafka 0.11) guarantees that each message is processed exactly once \u2014 but requires idempotent producers and transactions on the consumer side.\n\nKafka stores messages durably on disk, configurable for days or weeks. It is not a message queue that deletes messages after reading \u2014 it is a distributed log. This property makes Kafka ideal as the backbone for event-driven architectures and as the source for stream-processing systems like Apache Flink.',
            questions: [
              'What is a partition in Kafka and what role does the message key play in assignment?',
              'Explain the difference between at-least-once and exactly-once delivery in Kafka.',
              'Why is Kafka a "distributed log" rather than a classical message queue system?'
            ]
          }
        }
      ]
    },

    // ── Agent Engineering ───────────────────────────────────────
    {
      id: 'agent-engineering',
      de: { title: 'Agent Engineering', icon: '\u{1F575}\uFE0F' },
      en: { title: 'Agent Engineering', icon: '\u{1F575}\uFE0F' },
      topics: [
        {
          id: 'langgraph',
          de: {
            title: 'LangGraph \u2014 Agenten als steuerbarer Graph',
            body: 'LangGraph ist ein Framework von LangChain, das KI-Agenten als steuerbaren Graphen modelliert. Während ein einfacher LLM-Aufruf linear ist und ein ReAct-Agent eine flache Schleife, ermöglicht LangGraph komplexe, verzweigte Kontrollflüsse \u2014 einschließlich Zyklen, paralleler Ausführung und persistentem State.\n\nDer zentrale Baustein ist der Graph: ein Netz aus Nodes und Edges. Nodes sind Funktionen \u2014 sie empfangen den aktuellen State und geben einen neuen oder modifizierten State zurück. Edges verbinden Nodes und bestimmen den Ausführungsfluss. Conditional Edges erlauben Verzweigungen: Abhängig vom aktuellen State wählt der Graph den nächsten Node dynamisch.\n\nState ist das Herzstück eines LangGraph-Agenten. Er ist ein typisiertes Python-Dictionary (TypedDict), das alle relevanten Informationen trägt \u2014 Nachrichten, Kontext, Zwischen-Ergebnisse, Fehlerzähler. Jeder Node liest aus dem State und schreibt zurück. Das macht den gesamten Ausführungsverlauf nachvollziehbar und debuggbar.\n\nZyklen sind das entscheidende Merkmal gegenüber einfachen Chains. Ein Agent kann in einer Schleife Tool-Aufrufe tätigen, die Ergebnisse evaluieren und entscheiden, ob weitere Iterationen nötig sind \u2014 bis eine Abbruchbedingung erfüllt ist. Dieses Muster ist die Basis für ReAct, Reflexion und ähnliche Agenten-Architekturen.\n\nLangGraph unterstützt Persistenz über Checkpoints: Der State kann nach jedem Node-Schritt gespeichert werden \u2014 in Memory, einer Datenbank oder einem Key-Value-Store. Das ermöglicht Human-in-the-Loop-Workflows: Der Graph pausiert, wartet auf menschliche Eingabe und setzt dann fort.\n\nParallele Ausführung ist durch Fan-out und Fan-in möglich: Mehrere Nodes laufen gleichzeitig, ihre Ergebnisse werden in einem Reducer-Node zusammengeführt. Das ist nützlich für Multi-Agent-Systeme, bei denen spezialisierte Sub-Agenten parallel arbeiten.',
            questions: [
              'Was ist der Unterschied zwischen einem Node und einer Edge in LangGraph?',
              'Erkläre, warum Zyklen (cycles) in LangGraph entscheidend für echte Agenten-Workflows sind.',
              'Wie ermöglichen Checkpoints Human-in-the-Loop-Interaktionen in LangGraph?'
            ]
          },
          en: {
            title: 'LangGraph \u2014 Agents as a Controllable Graph',
            body: 'LangGraph is a framework by LangChain that models AI agent development as a controllable graph. While a simple LLM call is linear and a ReAct agent is a flat loop, LangGraph enables complex, branching control flows \u2014 including cycles, parallel execution, and persistent state.\n\nThe central building block is the graph: a network of nodes and edges. Nodes are functions \u2014 they receive the current state and return a new or modified state. Edges connect nodes and determine execution flow. Conditional edges allow branching: depending on the current state, the graph selects the next node dynamically.\n\nState is the heart of a LangGraph agent. It is a typed Python dictionary (TypedDict) that carries all relevant information \u2014 messages, context, intermediate results, error counters. Each node reads from the state and writes back. This makes the entire execution trace transparent and debuggable.\n\nCycles are the defining feature over simple chains. An agent can loop through tool calls, evaluate results, and decide whether further iterations are needed \u2014 until a termination condition is met. This pattern is the basis for ReAct, Reflexion, and similar agent architectures.\n\nLangGraph supports persistence via checkpoints: state can be saved after each node step \u2014 in memory, a database, or a key-value store. This enables human-in-the-loop workflows: the graph pauses, waits for human input, and then resumes from the saved checkpoint.\n\nParallel execution is possible through fan-out and fan-in: multiple nodes run simultaneously, and their results are merged in a reducer node. This is useful for multi-agent systems where specialized sub-agents work in parallel and their outputs are combined.',
            questions: [
              'What is the difference between a node and an edge in LangGraph?',
              'Explain why cycles are essential for real agent workflows in LangGraph.',
              'How do checkpoints enable human-in-the-loop interactions in LangGraph?'
            ]
          }
        },
        {
          id: 'tool-use',
          de: {
            title: 'Tool Use & Function Calling \u2014 LLMs in Aktion',
            body: 'Tool Use \u2014 auch Function Calling genannt \u2014 ist der Mechanismus, durch den LLMs Aktionen in der realen Welt ausführen können, anstatt nur Text zu generieren. Statt eine Antwort zu halluzinieren, kann das Modell entscheiden, ein Werkzeug aufzurufen und auf das Ergebnis zu warten.\n\nDer technische Ablauf ist klar strukturiert: Der Entwickler definiert Tools als JSON-Schemata \u2014 Name, Beschreibung, Parameter mit Typen und Pflichtfeldern. Diese Schemata werden zusammen mit dem User-Prompt an das Modell gesendet. Das Modell entscheidet, ob ein Tool aufgerufen werden soll, und wenn ja, welches und mit welchen Argumenten.\n\nDas Modell gibt dann keinen Freitext zurück, sondern eine strukturierte Tool-Call-Anfrage: zum Beispiel den Aufruf der Funktion get_weather mit den Argumenten city: Wien. Der Host-Code führt den tatsächlichen Funktionsaufruf durch, sendet das Ergebnis zurück an das Modell, und das Modell generiert die finale Antwort.\n\nSicherheit ist ein kritisches Thema: Tool Use erweitert die Angriffsfläche erheblich. Prompt Injection \u2014 der Versuch, das Modell über manipulierte Inputs zu unerwünschten Tool-Aufrufen zu verleiten \u2014 ist eine reale Bedrohung. Deshalb sollten Tools das Principle of Least Privilege respektieren: nur notwendige Fähigkeiten, nicht alle möglichen.\n\nMCP (Model Context Protocol) standardisiert diesen Mechanismus: Statt jede Tool-Integration proprietär zu bauen, definiert MCP ein gemeinsames Protokoll für Tool-Discovery, Aufruf und Response. Ein MCP-Server exponiert seine Tools in einem maschinenlesbaren Schema; ein MCP-kompatibler Agent kann sie sofort nutzen.\n\nModerne LLMs unterstützen parallele Tool-Calls: Das Modell kann mehrere Tools gleichzeitig aufrufen, wenn die Aufrufe voneinander unabhängig sind \u2014 was Latenz erheblich reduziert.',
            questions: [
              'Beschreibe den vollständigen Ablauf eines Tool-Aufrufs vom Prompt bis zur finalen Antwort.',
              'Was ist Prompt Injection im Kontext von Tool Use und wie kann man das Risiko reduzieren?',
              'Welche Rolle spielt MCP bei der Standardisierung von Tool Use?'
            ]
          },
          en: {
            title: 'Tool Use & Function Calling \u2014 LLMs in Action',
            body: 'Tool use \u2014 also called function calling \u2014 is the mechanism by which LLMs can take actions in the real world rather than just generating text. Instead of hallucinating an answer, the model can decide to call a tool and wait for the result.\n\nThe technical flow is clearly structured: the developer defines tools as JSON schemas \u2014 name, description, parameters with types and required fields. These schemas are sent alongside the user prompt to the model. The model decides whether to call a tool, and if so, which one and with what arguments.\n\nThe model then returns not free text but a structured tool-call request: for example, a call to the function get_weather with arguments city: Vienna. The host code performs the actual function call, sends the result back to the model, and the model generates the final response.\n\nSafety is a critical concern: tool use significantly expands the attack surface. Prompt injection \u2014 attempting to manipulate the model into making unwanted tool calls through crafted inputs \u2014 is a real threat. Tools should therefore respect the principle of least privilege: only the necessary capabilities, not all possible ones.\n\nMCP (Model Context Protocol) standardizes this mechanism: rather than building every tool integration proprietary, MCP defines a shared protocol for tool discovery, invocation, and response. An MCP server exposes its tools in a machine-readable schema; an MCP-compatible agent can use them immediately.\n\nModern LLMs support parallel tool calls: the model can invoke multiple tools simultaneously when the calls are independent of each other \u2014 significantly reducing latency and making complex workflows more efficient.',
            questions: [
              'Describe the complete flow of a tool call from prompt to final response.',
              'What is prompt injection in the context of tool use and how can the risk be reduced?',
              'What role does MCP play in standardizing tool use?'
            ]
          }
        },
        {
          id: 'multi-agent',
          de: {
            title: 'Multi-Agent-Systeme \u2014 Kollaborierende KI-Agenten',
            body: 'Ein einzelner Agent stößt an Grenzen: Kontextfenster werden voll, Aufgaben werden zu komplex, und ein einzelnes Modell ist nicht für jeden Teilschritt optimal. Multi-Agent-Systeme lösen diese Grenzen, indem sie Aufgaben auf mehrere spezialisierte Agenten verteilen.\n\nDas dominante Muster ist Orchestrator/Worker: Ein Orchestrator-Agent empfängt die übergeordnete Aufgabe, zerlegt sie in Teilaufgaben und delegiert diese an spezialisierte Worker-Agenten. Die Worker führen ihre Teilaufgaben aus und melden ihre Ergebnisse zurück. Der Orchestrator aggregiert die Outputs und entscheidet über nächste Schritte.\n\nMessage Passing ist der Kommunikationsmechanismus: Agenten tauschen strukturierte Nachrichten aus, nicht direkte Programmaufrufe. Jede Nachricht enthält typischerweise eine Aufgabenbeschreibung, den Kontext, Constraints und das gewünschte Output-Format. Klare Nachrichtenstrukturen machen das System debuggbar und wartbar.\n\nTrust ist ein kritisches, oft vernachlässigtes Thema. Wenn Agent A dem Output von Agent B vertraut und diesen direkt an ein Tool weitergibt, entsteht eine Angriffsfläche: Agent B könnte kompromittiert sein oder halluzinieren. Deshalb sollten Multi-Agent-Systeme klare Trust-Boundaries definieren: Welche Agenten dürfen welche Aktionen autorisieren? Menschliche Überwachung bleibt bei kritischen Entscheidungen essenziell.\n\nSpezialisierung macht den Unterschied: Ein Code-Schreibe-Agent, ein Code-Review-Agent, ein Test-Agent und ein Deployment-Agent sind effektiver als ein einzelner All-Rounder. Jeder Agent bekommt einen fokussierten System-Prompt, nur die relevanten Tools und ein klar begrenztes Handlungsfeld.\n\nHerausforderungen: Fehler propagieren sich durch Agentenketten. Debugging verteilter Systeme erfordert umfangreiches Logging und Tracing. Das richtige Maß an Granularität ist eine Design-Entscheidung, die von der Komplexität der Aufgabe getrieben wird.',
            questions: [
              'Erkläre das Orchestrator/Worker-Muster in Multi-Agent-Systemen.',
              'Warum ist Trust zwischen Agenten ein sicherheitskritisches Thema?',
              'Welche Herausforderungen entstehen beim Debugging eines verteilten Multi-Agent-Systems?'
            ]
          },
          en: {
            title: 'Multi-Agent Systems \u2014 Collaborating AI Agents',
            body: 'A single agent hits limits: context windows fill up, tasks become too complex, and one model is not optimal for every sub-step. Multi-agent systems address these limits by distributing work across multiple specialized agents.\n\nThe dominant pattern is orchestrator/worker: an orchestrator agent receives the high-level task, decomposes it into sub-tasks, and delegates them to specialized worker agents. Workers execute their sub-tasks and report results back. The orchestrator aggregates outputs and decides on next steps.\n\nMessage passing is the communication mechanism: agents exchange structured messages, not direct function calls. Each message typically contains a task description, context, constraints, and the desired output format. Clear message structures make the system debuggable and maintainable.\n\nTrust is a critical, often neglected topic. If agent A trusts agent B\'s output and passes it directly to a tool, an attack surface opens: agent B could be compromised or hallucinating. Multi-agent systems should therefore define clear trust boundaries: which agents may authorize which actions? Human oversight remains essential for critical decisions.\n\nSpecialization makes the difference: a code-writing agent, a code-review agent, a testing agent, and a deployment agent outperform a single generalist. Each agent gets a focused system prompt, only the relevant tools, and a clearly bounded action space.\n\nChallenges: errors propagate through agent chains. Debugging distributed systems requires extensive logging and tracing. Costs scale with the number of agents. The right level of granularity is a design decision driven by actual task complexity \u2014 not architectural preference.',
            questions: [
              'Explain the orchestrator/worker pattern in multi-agent systems.',
              'Why is trust between agents a safety-critical concern?',
              'What challenges arise when debugging a distributed multi-agent system?'
            ]
          }
        }
      ]
    },

    // ── Data Science ────────────────────────────────────────────
    {
      id: 'data-science',
      de: { title: 'Data Science', icon: '\u{1F4CA}' },
      en: { title: 'Data Science', icon: '\u{1F4CA}' },
      topics: [
        {
          id: 'feature-engineering',
          de: {
            title: 'Feature Engineering \u2014 Warum Features mehr zählen als Modelle',
            body: 'In der Praxis gilt: Features entscheiden mehr über den Erfolg eines Modells als die Wahl des Algorithmus. Ein mittelmäßiges Modell mit hervorragenden Features schlägt ein komplexes Modell mit schlechten Features fast immer. Feature Engineering ist der Prozess, rohe Daten in Repräsentationen umzuwandeln, die für Lernalgorithmen nützlich sind.\n\nEncoding von kategorischen Variablen ist eine fundamentale Herausforderung. One-Hot-Encoding erstellt für jede Kategorie eine binäre Spalte \u2014 einfach, aber bei vielen Kategorien sehr speicherintensiv. Label-Encoding ordnet jeder Kategorie eine Ganzzahl zu, impliziert aber eine Ordnung, die möglicherweise nicht existiert. Target-Encoding ersetzt Kategorien durch den mittleren Target-Wert der Kategorie \u2014 leistungsstark, aber leakage-gefährdet.\n\nScaling ist für gradientenbasierte Modelle und Distanzmetriken wichtig. Standard-Skalierung (z-score) zentriert Merkmale um Null mit Einheitsvarianz. Min-Max-Skalierung bringt Werte in den Bereich zwischen 0 und 1. Für baumbasierte Modelle wie Random Forests oder Gradient Boosting ist Scaling irrelevant \u2014 diese Modelle sind invariant gegenüber monotonen Transformationen.\n\nFeature Leakage ist einer der gefährlichsten Fehler: Wenn ein Feature Informationen enthält, die zur Vorhersagezeit nicht verfügbar wären \u2014 etwa zukünftige Daten oder den Target-Wert selbst \u2014 sieht das Modell im Training hervorragend aus, versagt aber in der Produktion. Leakage entsteht häufig bei Time-Series-Daten oder falsch berechneten Aggregationsfeatures.\n\nGute Praxis: Features aus Domain-Wissen ableiten, Interaktions-Features testen, Log-Transformation für schiefe Verteilungen anwenden, und immer nur auf dem Training-Set fitten \u2014 niemals auf dem gesamten Datensatz. Konsistentes Preprocessing zwischen Training und Inferenz ist der Unterschied zwischen einem robusten Modell und einem defekten.',
            questions: [
              'Warum ist Feature Leakage so gefährlich und wie entsteht er typischerweise?',
              'Erkläre den Unterschied zwischen One-Hot-Encoding und Target-Encoding.',
              'Für welche Modelltypen ist Feature Scaling notwendig und für welche nicht?'
            ]
          },
          en: {
            title: 'Feature Engineering \u2014 Why Features Matter More Than Models',
            body: 'In practice, features matter more than the choice of algorithm. A mediocre model with excellent features almost always outperforms a complex model with poor features. Feature engineering is the process of transforming raw data into representations that are useful for learning algorithms.\n\nEncoding categorical variables is a fundamental challenge. One-hot encoding creates a binary column for each category \u2014 simple, but very memory-intensive with many categories. Label encoding assigns an integer to each category, but implies an ordering that may not exist. Target encoding replaces categories with the mean target value of that category \u2014 powerful but prone to leakage.\n\nScaling matters for gradient-based models and distance metrics. Standard scaling (z-score) centers features around zero with unit variance. Min-max scaling maps values to the range between 0 and 1. For tree-based models like Random Forests or Gradient Boosting, scaling is irrelevant \u2014 these models are invariant to monotonic transformations.\n\nFeature leakage is one of the most dangerous mistakes: if a feature contains information that would not be available at prediction time \u2014 such as future data or the target value itself \u2014 the model looks excellent during training but fails in production. Leakage often arises in time-series data or when aggregation features are incorrectly computed.\n\nGood practice: derive features from domain knowledge, test interaction features, apply log transformation for skewed distributions, and always fit transformations on the training set only \u2014 never on the full dataset. Consistent preprocessing between training and inference is the difference between a robust model and a broken one.',
            questions: [
              'Why is feature leakage so dangerous and how does it typically arise?',
              'Explain the difference between one-hot encoding and target encoding.',
              'For which model types is feature scaling necessary and for which is it not?'
            ]
          }
        },
        {
          id: 'model-evaluation',
          de: {
            title: 'Model Evaluation \u2014 Wissen, ob ein Modell wirklich funktioniert',
            body: 'Ein Modell zu trainieren ist der einfache Teil. Zu wissen, ob es tatsächlich funktioniert \u2014 das ist die Herausforderung. Model Evaluation ist das methodische Fundament jedes Machine-Learning-Projekts.\n\nDer erste Grundsatz ist die Datentrennung: Der Datensatz wird aufgeteilt in Training-, Validierungs- und Test-Set. Das Modell wird nur auf dem Training-Set trainiert. Das Validation-Set wird für Hyperparameter-Tuning und Modellauswahl verwendet. Das Test-Set ist heilig: Es wird exakt einmal verwendet, um die finale Leistung zu messen. Jede frühere Nutzung des Test-Sets für Entscheidungen invalidiert seine Aussagekraft.\n\nOverfitting ist das häufigste Problem: Das Modell memoriert die Trainingsdaten, statt die zugrunde liegende Verteilung zu lernen. Symptom: sehr hohe Trainings-Performance, deutlich schlechtere Validierungs-Performance. Gegenmaßnahmen: Regularisierung, Dropout, mehr Daten, einfachere Modelle, Cross-Validation.\n\nMetriken müssen zur Aufgabe passen. Accuracy \u2014 der Anteil korrekt klassifizierter Beispiele \u2014 ist irreführend bei unbalancierten Klassen: Ein Modell, das immer die Mehrheitsklasse vorhersagt, erreicht 95% Accuracy, ist aber wertlos. F1-Score ist das harmonische Mittel aus Precision und Recall \u2014 besser für unbalancierte Probleme. AUC-ROC misst, wie gut das Modell Klassen trennt, unabhängig von einem spezifischen Schwellenwert.\n\nDie Confusion Matrix macht Fehler sichtbar: Zeilen repräsentieren tatsächliche Klassen, Spalten vorhergesagte. True Positives und True Negatives auf der Diagonalen, False Positives und False Negatives außerhalb. Alle Klassifikationsmetriken lassen sich aus der Confusion Matrix ableiten.\n\nFür Regressionsprobleme gelten andere Metriken: MAE (mittlerer absoluter Fehler) ist robust gegenüber Ausreißern. RMSE (Wurzel des mittleren quadratischen Fehlers) bestraft große Abweichungen stärker. R² misst, wie viel Varianz das Modell erklärt.',
            questions: [
              'Warum darf das Test-Set nicht für Entscheidungen während der Modellentwicklung verwendet werden?',
              'Wann ist Accuracy eine irreführende Metrik und welche Alternative ist dann besser geeignet?',
              'Erkläre, was eine Confusion Matrix zeigt und welche Metriken sich daraus ableiten lassen.'
            ]
          },
          en: {
            title: 'Model Evaluation \u2014 Knowing Whether a Model Actually Works',
            body: 'Training a model is the easy part. Knowing whether it actually works \u2014 that is the challenge. Model evaluation is the methodological foundation of every machine learning project.\n\nThe first principle is data splitting: the dataset is divided into training, validation, and test sets. The model is trained only on the training set. The validation set is used for hyperparameter tuning and model selection. The test set is sacred: it is used exactly once, to measure final performance. Any earlier use of the test set for decision-making invalidates its value.\n\nOverfitting is the most common problem: the model memorizes the training data instead of learning the underlying distribution. Symptom: very high training performance, significantly worse validation performance. Countermeasures: regularization, dropout, more data, simpler models, cross-validation.\n\nMetrics must match the task. Accuracy \u2014 the fraction of correctly classified examples \u2014 is misleading with imbalanced classes: a model that always predicts the majority class achieves 95% accuracy but is worthless. F1 score is the harmonic mean of precision and recall \u2014 better for imbalanced problems. AUC-ROC measures how well the model separates classes, independent of a specific threshold.\n\nThe confusion matrix makes errors visible: rows represent actual classes, columns represent predicted classes. True positives and true negatives on the diagonal, false positives and false negatives off it. All classification metrics can be derived from the confusion matrix.\n\nFor regression problems, different metrics apply: MAE (mean absolute error) is robust to outliers. RMSE (root mean squared error) penalizes large deviations more heavily. R squared measures how much variance the model explains.',
            questions: [
              'Why must the test set not be used for decisions during model development?',
              'When is accuracy a misleading metric and which alternative is better suited?',
              'Explain what a confusion matrix shows and which metrics can be derived from it.'
            ]
          }
        },
        {
          id: 'ml-pipeline',
          de: {
            title: 'Die ML-Pipeline \u2014 Von Rohdaten zum produktiven Modell',
            body: 'Ein Machine-Learning-Modell ist kein Endprodukt \u2014 es ist der Kern einer Pipeline. Vom Rohdaten-Eingang bis zur Produktion durchläuft ein ML-Projekt mehrere klar definierte Phasen, die zusammen den ML-Lifecycle bilden.\n\nDie erste Phase ist Daten-Ingestion: Rohdaten aus verschiedenen Quellen werden gesammelt und in einem zentralen Data-Store abgelegt \u2014 typischerweise einem Data Lake oder Data Warehouse. Ingestion kann Batch (periodisch) oder Streaming (kontinuierlich) sein. Datenqualität, Vollständigkeit und Schema-Konsistenz werden hier erstmals geprüft.\n\nFeature Engineering transformiert Rohdaten in Modell-Input: Encoding kategorischer Variablen, Skalierung numerischer Werte, Aggregation von Zeitreihen, Erstellung von Interaktionsfeatures. Diese Transformationen müssen reproduzierbar sein \u2014 ein Feature Store hilft, berechnete Features zu versionieren und zwischen Training und Serving wiederzuverwenden.\n\nModelltraining läuft typischerweise auf einem dedizierten System: Spark, Ray oder Cloud-ML-Dienste wie SageMaker oder Vertex AI. Hyperparameter-Suche, Cross-Validation und Experiment-Tracking (MLflow, Weights & Biases) sind Teil dieses Schritts. Das beste Validierungs-Ergebnis, nicht das beste Trainings-Ergebnis, bestimmt die Modellauswahl.\n\nModel Serving ist der produktive Betrieb: Das Modell wird als REST-API bereitgestellt und gibt Predictions auf Anfrage zurück (Online-Inferenz). Batch-Inferenz verarbeitet große Datensätze offline und schreibt Predictions zurück in den Store.\n\nMonitoring ist der oft vergessene letzte Schritt. Modelle degradieren über Zeit \u2014 die Welt verändert sich, und die Trainings-Datenverteilung stimmt nicht mehr mit Echtzeit-Daten überein (Data Drift, Concept Drift). Monitoring von Prediction-Verteilungen und Feature-Statistiken ist notwendig, um den richtigen Moment für ein Retraining zu erkennen.',
            questions: [
              'Was ist der Unterschied zwischen Online-Inferenz und Batch-Inferenz?',
              'Warum ist ein Feature Store hilfreich und welches Problem löst er?',
              'Was ist Data Drift und warum führt er zur Degradation eines Modells in der Produktion?'
            ]
          },
          en: {
            title: 'The ML Pipeline \u2014 From Raw Data to a Deployed Model',
            body: 'A machine learning model is not an end product \u2014 it is the core of a pipeline. From raw data intake to production, an ML project passes through several clearly defined phases that together form the ML lifecycle.\n\nThe first phase is data ingestion: raw data from various sources is collected and stored in a central data store \u2014 typically a data lake or data warehouse. Ingestion can be batch (periodic) or streaming (continuous). Data quality, completeness, and schema consistency are first checked here.\n\nFeature engineering transforms raw data into model input: encoding categorical variables, scaling numerical values, aggregating time series, creating interaction features. These transformations must be reproducible \u2014 a feature store helps version computed features and reuse them consistently between training and serving.\n\nModel training typically runs on a dedicated system: Spark, Ray, or cloud ML services like SageMaker or Vertex AI. Hyperparameter search, cross-validation, and experiment tracking (MLflow, Weights and Biases) are part of this step. The best validation result, not the best training result, determines model selection.\n\nModel serving is the production operation: the model is exposed as a REST API returning predictions on request (online inference). Batch inference processes large datasets offline and writes predictions back to the store.\n\nMonitoring is the often-forgotten final step. Models degrade over time \u2014 the world changes, and the training data distribution no longer matches real-time data (data drift, concept drift). Monitoring prediction distributions and feature statistics is necessary to detect the right moment for retraining. Infrastructure as code, containerization, and CI/CD for models are the practices that make this lifecycle repeatable.',
            questions: [
              'What is the difference between online inference and batch inference?',
              'Why is a feature store useful and what problem does it solve?',
              'What is data drift and why does it cause model degradation in production?'
            ]
          }
        }
      ]
    },

    // ── Administration ──────────────────────────────────────────
    {
      id: 'administration',
      de: { title: 'Administration', icon: '\u2699\uFE0F' },
      en: { title: 'Administration', icon: '\u2699\uFE0F' },
      topics: [
        {
          id: 'docker',
          de: {
            title: 'Docker & Container-Grundlagen',
            body: 'Docker ist die meistverwendete Container-Technologie. Ein Container ist ein isolierter Prozess, der alles mitbringt, was er zum Laufen braucht: Code, Laufzeit, Bibliotheken, Konfiguration. Das Ergebnis: "It runs on my machine" gilt auch auf dem Server.\n\nImages sind die Baupläne für Container. Ein Image ist ein unveränderlicher Layer-Stack: Jeder Befehl im Dockerfile erzeugt eine neue Schicht. Schichten werden gecacht \u2014 wenn nur die letzte Schicht sich ändert, müssen nur sie und ihre Nachfolger neu gebaut werden. Gut strukturierte Dockerfiles nutzen dieses Caching: häufig ändernde Schritte wie das Kopieren des Source-Codes kommen zuletzt, selten ändernde Schritte wie Dependency-Installation kommen zuerst.\n\nEin Dockerfile ist das Rezept für ein Image: FROM definiert das Basis-Image. RUN führt Befehle aus. COPY kopiert Dateien ins Image. ENV setzt Umgebungsvariablen. EXPOSE dokumentiert einen Port. CMD oder ENTRYPOINT definiert, was beim Container-Start ausgeführt wird.\n\nVolumes lösen das Persistenzproblem: Container sind ephemer \u2014 wenn ein Container gelöscht wird, sind seine Daten weg. Volumes sind Docker-verwaltete Dateisystem-Bereiche, die unabhängig vom Container-Lebenszyklus existieren. Bind Mounts binden ein Host-Verzeichnis direkt in den Container ein \u2014 nützlich in der Entwicklung.\n\nPort Mapping verbindet den Container mit der Außenwelt: -p 8080:80 leitet Traffic vom Host-Port 8080 an den Container-Port 80 weiter. Ohne Port-Mapping ist der Container von außen nicht erreichbar.\n\nDocker Compose orchestriert mehrere Container: Eine docker-compose.yml-Datei definiert Services, Netzwerke und Volumes. docker-compose up startet das gesamte Stack \u2014 Datenbank, API, Frontend, Cache \u2014 mit einem einzigen Befehl.',
            questions: [
              'Erkläre, wie das Layer-Caching in Docker funktioniert und wie man Dockerfiles optimiert.',
              'Was ist der Unterschied zwischen einem Volume und einem Bind Mount in Docker?',
              'Wofür wird Docker Compose verwendet und welches Problem löst es?'
            ]
          },
          en: {
            title: 'Docker & Container Basics',
            body: 'Docker is the most widely used container technology. A container is an isolated process that carries everything it needs to run: code, runtime, libraries, configuration. The result: "it runs on my machine" holds true on the server as well.\n\nImages are the blueprints for containers. An image is an immutable layer stack: each command in a Dockerfile creates a new layer. Layers are cached \u2014 if only the last layer changes, only it and its successors need to be rebuilt. Well-structured Dockerfiles exploit this caching: frequently changing steps such as copying source code come last, rarely changing steps such as dependency installation come first.\n\nA Dockerfile is the recipe for an image. FROM defines the base image. RUN executes commands. COPY copies files into the image. ENV sets environment variables. EXPOSE documents a port. CMD or ENTRYPOINT defines what runs when the container starts.\n\nVolumes solve the persistence problem: containers are ephemeral \u2014 when a container is deleted, its data is gone. Volumes are Docker-managed filesystem areas that exist independently of the container lifecycle. Bind mounts attach a host directory directly into the container \u2014 useful during development.\n\nPort mapping connects the container to the outside world: -p 8080:80 forwards traffic from host port 8080 to container port 80. Without port mapping, the container is unreachable from outside.\n\nDocker Compose orchestrates multiple containers: a docker-compose.yml file defines services, networks, and volumes. docker-compose up starts the entire stack \u2014 database, API, frontend, cache \u2014 with a single command. For production, Kubernetes replaces Compose, but for development and simple deployments, Compose is the ideal tool.',
            questions: [
              'Explain how layer caching works in Docker and how to structure a Dockerfile to optimize it.',
              'What is the difference between a volume and a bind mount in Docker?',
              'What is Docker Compose used for and what problem does it solve?'
            ]
          }
        },
        {
          id: 'git-data',
          de: {
            title: 'Git für Data Engineers',
            body: 'Git ist das Versionskontrollsystem, auf dem die gesamte moderne Softwareentwicklung aufbaut. Für Data Engineers ist es nicht optional \u2014 dbt-Projekte, Airflow-DAGs, Python-Code, Konfigurationsdateien: alles gehört in Git.\n\nDer Grundablauf: git add (Änderungen für den nächsten Commit vormerken), git commit (Snapshot mit Nachricht anlegen), git push (lokale Commits zum Remote-Repository übertragen). Commit-Nachrichten sollten beschreiben, warum etwas geändert wurde, nicht nur was \u2014 das Was zeigt der Diff.\n\nBranches ermöglichen parallele Entwicklung: Ein Branch ist ein leichtgewichtiger Zeiger auf einen Commit. Auf dem main-Branch liegt die produktive Version. Feature-Branches isolieren neue Arbeiten. Wenn die Arbeit fertig ist, wird der Branch per Pull Request in main gemergt. Pull Requests sind nicht nur ein Git-Feature \u2014 sie sind ein Review-Prozess: Code wird begutachtet, bevor er in Produktion gelangt.\n\nMerge vs. Rebase: git merge bringt zwei Branch-Historien zusammen und erzeugt einen Merge-Commit. git rebase schreibt die Commit-Geschichte um \u2014 die Commits des Feature-Branches werden auf den Tip des Zielbranches verschoben, was eine lineare Historie ergibt. Rebase erzeugt eine sauberere Historie, ist aber destruktiv für geteilte Branches.\n\nFür Data-Repos gelten besondere Regeln: Keine Rohdaten in Git \u2014 Datenbankdumps und große CSV-Dateien gehören in Objektspeicher. Keine Secrets in Git \u2014 Passwörter und API-Keys gehören in Environment-Variablen oder Secrets-Manager. .gitignore konsequent pflegen. Notebooks haben schlechtes Diff-Verhalten (JSON mit Output) \u2014 für kritischen Code besser Python-Module verwenden.\n\nGit-Hooks automatisieren Checks vor Commits: Linting, Formatierung, Secret-Scanning. Das pre-commit-Tool installiert und konfiguriert diese Hooks reproduzierbar.',
            questions: [
              'Was ist der Unterschied zwischen git merge und git rebase?',
              'Welche Datentypen und Informationen gehören nicht in ein Git-Repository?',
              'Welche Rolle spielen Pull Requests im Data-Engineering-Workflow?'
            ]
          },
          en: {
            title: 'Git for Data Engineers',
            body: 'Git is the version control system on which all modern software development is built. For data engineers it is not optional \u2014 dbt projects, Airflow DAGs, Python code, configuration files: everything belongs in Git.\n\nThe basic workflow: git add (stage changes for the next commit), git commit (create a snapshot with a message), git push (transfer local commits to the remote repository). Commit messages should describe why something was changed, not just what \u2014 the what is shown by the diff.\n\nBranches enable parallel development: a branch is a lightweight pointer to a commit. The main branch holds the production version. Feature branches isolate new work. When the work is done, the branch is merged into main via a pull request. Pull requests are not just a Git feature \u2014 they are a review process: code is inspected before it reaches production.\n\nMerge vs. rebase: git merge brings two branch histories together and creates a merge commit. git rebase rewrites the commit history \u2014 the commits of the feature branch are moved onto the tip of the target branch, producing a linear history. Rebase produces a cleaner history but is destructive for shared branches.\n\nData repos have special rules: no raw data in Git \u2014 database dumps and large CSV files belong in object storage. No secrets in Git \u2014 passwords and API keys belong in environment variables or a secrets manager. Maintain .gitignore consistently. Notebooks have poor diff behavior (JSON with embedded output) \u2014 for critical code, plain Python modules are preferable.\n\nGit hooks automate checks before commits: linting, formatting, secret scanning. The pre-commit tool installs and configures these hooks reproducibly across all developer machines.',
            questions: [
              'What is the difference between git merge and git rebase?',
              'What types of data and information should not be stored in a Git repository?',
              'What role do pull requests play in a data engineering workflow?'
            ]
          }
        },
        {
          id: 'linux-cli',
          de: {
            title: 'Linux Command Line \u2014 Das universelle Interface',
            body: 'Die Linux-Kommandozeile ist das universelle Interface für jeden Data Engineer, der auf Servern, Containern oder Cloud-Instanzen arbeitet. Wer sie versteht, kann überall effektiv arbeiten \u2014 unabhängig von grafischen Oberflächen.\n\nNavigation: cd wechselt Verzeichnisse. ls -la zeigt alle Dateien mit Details \u2014 Berechtigungen, Besitzer, Größe, Datum. pwd gibt das aktuelle Verzeichnis aus. find . -name "*.csv" -mtime -7 findet alle CSV-Dateien, die in den letzten sieben Tagen geändert wurden. mkdir -p erstellt verschachtelte Verzeichnisse in einem Schritt.\n\nPipes sind das mächtigste Konzept der Unix-Philosophie: Das Pipe-Symbol leitet den Output eines Befehls als Input an den nächsten. cat access.log | grep ERROR | wc -l zählt Fehler-Zeilen in einem Log. Einfache Werkzeuge werden zu komplexen Workflows kombiniert, ohne Code zu schreiben.\n\ngrep durchsucht Text: grep -r sucht rekursiv, grep -v invertiert das Muster, grep -E aktiviert reguläre Ausdrücke. awk verarbeitet strukturierte Textdateien zeilenweise: awk mit einem Feldtrennzeichen und Bedingungen filtert und transformiert tabellarische Daten direkt in der Shell.\n\nBerechtigungen: ls -la zeigt rwx-Flags für Owner, Group und Others. chmod 755 macht eine Datei ausführbar. chown ändert den Eigentümer einer Datei.\n\ncron plant periodische Befehle: crontab -e öffnet den Scheduler. Ein Cron-Ausdruck definiert Minute, Stunde, Tag, Monat und Wochentag. Shell-Skripte kombinieren Befehle: Die Shebang-Zeile #!/bin/bash deklariert das Skript. Variablen, Schleifen und Bedingungen stehen zur Verfügung. set -euo pipefail am Skript-Anfang macht Fehler sichtbar und verhindert stille Fehler \u2014 ein Muss für produktive Skripte.',
            questions: [
              'Erkläre das Pipe-Konzept in der Unix-Philosophie und gib ein praktisches Beispiel.',
              'Welche Rolle spielt set -euo pipefail am Anfang eines Shell-Skripts?',
              'Was zeigen die rwx-Berechtigungen in ls -la und wie ändert man sie mit chmod?'
            ]
          },
          en: {
            title: 'Linux Command Line \u2014 The Universal Interface',
            body: 'The Linux command line is the universal interface for any data engineer working on servers, containers, or cloud instances. Understanding it lets you work effectively anywhere \u2014 independent of graphical interfaces.\n\nNavigation: cd changes directories. ls -la shows all files with details \u2014 permissions, owner, size, date. pwd prints the current directory. find . -name "*.csv" -mtime -7 finds all CSV files modified in the last seven days. mkdir -p creates nested directories in one step.\n\nPipes are the most powerful concept in Unix philosophy: the pipe symbol passes the output of one command as input to the next. cat access.log | grep ERROR | wc -l counts error lines in a log. Simple tools are composed into complex workflows without writing any code.\n\ngrep searches text: grep -r searches recursively, grep -v inverts the pattern, grep -E enables regular expressions. awk processes structured text files line by line: with a field separator and conditions, awk filters and transforms tabular data directly in the shell.\n\nPermissions: ls -la shows rwx flags for owner, group, and others. chmod 755 makes a file executable. chown changes the owner of a file.\n\ncron schedules periodic commands: crontab -e opens the scheduler. A cron expression defines minute, hour, day, month, and weekday. Shell scripts combine commands: the shebang line #!/bin/bash declares the script interpreter. Variables, loops, and conditionals are available. Adding set -euo pipefail at the start of a script makes errors visible and prevents silent failures \u2014 a baseline requirement for production shell scripts.',
            questions: [
              'Explain the pipe concept in Unix philosophy and give a practical example.',
              'What role does set -euo pipefail play at the start of a shell script?',
              'What do the rwx permissions in ls -la show and how do you change them with chmod?'
            ]
          }
        }
      ]
    },
    {
      id: 'agentic-data-pipelines',
      de: { title: 'Agentische Datenpipelines', icon: '\u{1F916}' },
      en: { title: 'Agentic Data Pipelines', icon: '\u{1F916}' },
      topics: [
        {
          id: 'two-pipeline-model',
          de: {
            title: 'Das Zwei-Pipeline-Modell \u2014 Warum Entscheidungen eigene Pipelines brauchen',
            body: 'Die meisten Datensysteme sind als eine einzige Pipeline konzipiert: Daten flie\u00DFen herein, Transformationen finden statt, Daten flie\u00DFen heraus. Wenn Agenten ins Spiel kommen, wird ihre Logik h\u00E4ufig als weiterer Schritt in einem bestehenden DAG eingebaut \u2014 ein LLM-Aufruf zwischen Transformation und Laden. Das funktioniert, bis etwas schiefl\u00E4uft. Dann ist nicht mehr klar, ob die Pipeline an schlechten Daten oder an einer schlechten Entscheidung gescheitert ist.\n\nDas Zwei-Pipeline-Modell trennt diese Belange explizit. Die Datenpipeline bewegt Records, Events und Tabellen \u2014 sie ist deterministisch, reproduzierbar und testbar. Bei gleicher Eingabe und gleichem Code entsteht die gleiche Ausgabe. Fehler sind \u00FCber Data Lineage nachvollziehbar: Jeder Output l\u00E4sst sich auf seine Quelldaten zur\u00FCckf\u00FChren. Hierf\u00FCr existiert seit Jahren ausgereifte Werkzeugunterst\u00FCtzung.\n\nDie Agentenpipeline bewegt Entscheidungen. Befunde, Empfehlungen, Urteile und Anweisungen flie\u00DFen durch sie. Agenten sind nicht deterministisch im gleichen Sinne wie Transformationen \u2014 derselbe Prompt kann unterschiedliche Ausgaben erzeugen. Entscheidungen werden durch Kontext, Werkzeugresultate, Konfidenzwerte und Modellverhalten geformt. Das Testen und Auditieren von Agenten-Entscheidungen erfordert andere Werkzeuge als das Testen von Datentransformationen.\n\nDie Trennung hat konkrete Engineering-Vorteile. Beide Pipelines k\u00F6nnen unabh\u00E4ngig skaliert werden: Ein langsamer Reasoning-Schritt sollte keine Echtzeit-Ingestion blockieren. Sie k\u00F6nnen unabh\u00E4ngig versioniert werden: Das Upgrade auf ein neues Modell erfordert kein Neudeployment der Datenpipeline. Sie k\u00F6nnen unabh\u00E4ngig scheitern: Ein Datenpipeline-Alarm sollte nicht den Agenten abst\u00FCrzen lassen, der ihn verarbeitet.\n\nDie Schnittstelle zwischen beiden Pipelines ist das entscheidende Designelement. Agenten m\u00FCssen aus der Datenschicht lesen \u2014 um den Pipeline-Zustand zu beobachten \u2014 und in sie zur\u00FCckschreiben \u2014 um Aktionen auszul\u00F6sen oder Entscheidungen zu protokollieren. Diese Schnittstelle muss explizit, typisiert und auditierbar sein. Genau das liefert der Exchange Layer. Ohne eine formale Schnittstelle verschwimmen beide Pipelines, und der Audit-Trail geht verloren.',
            questions: [
              'Warum ist es problematisch, einen LLM-Agenten-Aufruf als normalen Schritt in einem Datenpipeline-DAG zu behandeln?',
              'Was bedeutet Determinismus bei Datenpipelines \u2014 und warum gilt das f\u00FCr Agentenpipelines nicht in gleicher Weise?',
              'Nenne zwei konkrete Engineering-Vorteile der Trennung von Daten- und Agentenpipeline.'
            ]
          },
          en: {
            title: 'The Two-Pipeline Model \u2014 Why Decisions Need Their Own Pipeline',
            body: 'Most data systems are built as a single pipeline: data flows in, transformations happen, data flows out. When agents enter the picture, teams often bolt them onto the same architecture \u2014 an LLM call becomes just another step in the DAG. This works until something goes wrong, and then you cannot tell whether the pipeline failed because of bad data or because of a bad decision.\n\nThe two-pipeline model separates these concerns explicitly. The data pipeline moves records, events, and tables \u2014 it is deterministic, reproducible, and testable. Given the same input and the same code, you get the same output. Failures are auditable through data lineage: you can trace every output back to its source row. This is what data engineers have built tooling for over the past decade.\n\nThe agent pipeline moves decisions. Findings, recommendations, verdicts, and orders flow through it. Agent behavior is not deterministic in the same way \u2014 the same prompt can produce different outputs. Decisions are shaped by context, tool results, confidence thresholds, and model behavior. Testing and auditing agent decisions requires different tooling than testing data transformations.\n\nKeeping the two pipelines separate has concrete engineering benefits. They can be scaled independently: a slow agent reasoning step should not block a real-time data ingestion job. They can be versioned independently: upgrading the agent model does not require redeploying the data pipeline. They can fail independently: a data quality alert should not crash the agent that consumes it.\n\nThe interface between the two pipelines is where design matters most. Agents must read from the data layer to observe pipeline state, and write back to it to trigger actions or log decisions. This interface must be explicit, typed, and auditable \u2014 which is exactly what the exchange layer provides. Without a formal interface, the two pipelines blur back into one and the audit trail disappears.',
            questions: [
              'Why is it a problem to treat an LLM agent call as just another step in a data pipeline DAG?',
              'What does it mean for a data pipeline to be deterministic and why is the agent pipeline different?',
              'Name two concrete engineering benefits of keeping data pipelines and agent pipelines separate.'
            ]
          }
        },
        {
          id: 'exchange-layer',
          de: {
            title: 'Der Exchange Layer \u2014 das gemeinsame Protokoll',
            body: 'Der Exchange Layer ist die formale Schnittstelle zwischen Datenpipeline, Agentenpipeline und dem Menschen. Jede Entscheidung, jeder Befund, jede Anweisung und jede Best\u00E4tigung im System wird als typisierter, append-only Logeintrag darin festgehalten. Nichts wird \u00FCberschrieben. Nichts verschwindet. Das ist keine technische Einschr\u00E4nkung \u2014 es ist ein architektonisches Prinzip.\n\nDas Append-Only-Prinzip erzwingt Rechenschaftspflicht. Wenn ein Agent eine Beobachtung schreibt, ist sie dauerhaft im Log. Wenn ein Mensch eine Anweisung schreibt, ist sie dauerhaft im Log. Keine Seite kann still revidieren, was die andere geschrieben hat. In einem System mit autonomen Agenten ist diese Eigenschaft keine Annehmlichkeit \u2014 sie ist das, was das System auditierbar macht. Die Frage \u201EWer hat was, auf welcher Grundlage, zu welchem Zeitpunkt entschieden?\u201C ist immer beantwortbar.\n\nSieben Eintragstypen definieren das vollst\u00E4ndige Vokabular der Schnittstelle. Agenten schreiben aufw\u00E4rts: observation (ein sachlicher Befund), recommendation (eine vorgeschlagene Aktion), alert (ein Zustand, der Aufmerksamkeit erfordert) und acknowledgement (eine Erledigungsmeldung). Menschen schreiben abw\u00E4rts: order (eine Anweisung zur Ausf\u00FChrung), approval (Genehmigung zum Fortfahren) und override (Korrektur einer Agenten-Aktion). Jeder Eintragstyp tr\u00E4gt eine Richtung \u2014 Agenten k\u00F6nnen keine Anweisungen schreiben, Menschen keine Beobachtungen. Das Schema erzwingt diese Grenze.\n\nSchema-Enforcement verhindert Ambigu\u00EFt\u00E4t. Jeder Eintrag muss eine eindeutige ID, einen Zeitstempel, eine Absenderrolle, einen Empf\u00E4nger, einen Eintragstyp und Inhalt enthalten. Optionale Kontextfelder erlauben strukturiertes JSON \u2014 Konfidenzwerte, Quellenreferenzen, Rollback-IDs. Ein Werkzeug oder Agent, der die Pflichtfelder nicht bef\u00FCllen kann, kann nicht ins Log schreiben \u2014 das ist das korrekte Verhalten.\n\nDas Exchange Log ist auch ein Datenartefakt. Es kann abgefragt, aggregiert und analysiert werden. Wie viele Empfehlungen f\u00FChrten zu Anweisungen? Wie lange reagiert ein Mensch durchschnittlich auf einen Alert? Welcher Agent erzeugt die meisten Overrides? Diese Fragen sind nur beantwortbar, wenn das Log von Anfang an append-only und typisiert war. Auditierbarkeit nachtr\u00E4glich auf ein informelles System aufzusetzen ist erheblich aufw\u00E4ndiger als sie von Beginn an einzubauen.',
            questions: [
              'Was bedeutet Append-Only \u2014 und warum ist es ein architektonisches Prinzip und keine technische Einschr\u00E4nkung?',
              'Nenne die sieben Eintragstypen und erkl\u00E4re die Richtungstrennung zwischen Agenten- und Menscheneintr\u00E4gen.',
              'Warum ist das Exchange Log als Datenartefakt n\u00FCtzlich \u2014 \u00FCber seine operative Funktion hinaus?'
            ]
          },
          en: {
            title: 'The Exchange Layer \u2014 The Shared Protocol',
            body: 'The exchange layer is the formal interface between the data pipeline, the agent pipeline, and the human. Every decision, finding, order, and acknowledgement in the system passes through it as a typed, append-only log entry. Nothing is rewritten. Nothing disappears. This is not a technical constraint \u2014 it is an architectural principle.\n\nAppend-only design enforces accountability. When an agent writes an observation, it is permanently in the log. When a human writes an order, it is permanently in the log. Neither side can quietly revise what the other wrote. In a system where agents act autonomously, this property is not a convenience \u2014 it is what makes the system auditable. The question "who decided what, based on what, at what time" is always answerable.\n\nSeven entry types define the full vocabulary of the interface. Agents write upward: observation (a factual finding), recommendation (a proposed action), alert (a condition requiring attention), and acknowledgement (a confirmation of completion). Humans write downward: order (a directive to execute), approval (authorization to proceed), and override (a correction of an agent action). Each entry type carries a direction \u2014 agents cannot write orders and humans cannot write observations. The schema enforces this boundary.\n\nSchema enforcement prevents ambiguity. Each entry must carry a unique ID, a timestamp, a sender role, a recipient, an entry type, and content. Optional context fields allow structured JSON metadata \u2014 confidence scores, source references, rollback identifiers. A tool or agent that cannot fill in the required fields cannot write to the log \u2014 which is the correct behavior.\n\nThe exchange log is also a data artifact. It can be queried, aggregated, and analyzed. How many recommendations led to orders? How long does a human take to respond to an alert? Which agent generates the most overrides? These questions are only answerable if the log was append-only and typed from the beginning. Retrofitting auditability onto an informal system is much harder than designing it in from day one.',
            questions: [
              'What does append-only mean and why is it an architectural principle rather than a technical constraint?',
              'Name the seven entry types and explain the directional split between agent entries and human entries.',
              'Why is the exchange log useful as a data artifact beyond its operational role?'
            ]
          }
        },
        {
          id: 'autonomy-levels',
          de: {
            title: 'Autonomiestufen in der Praxis \u2014 L0 bis L4',
            body: 'Das Autonomiespektrum von L0 bis L4 ist keine Leiter, die man so schnell wie m\u00F6glich erklimmt \u2014 es ist eine Karte von Risiko und Vertrauen. Eine h\u00F6here Stufe ist nur sicher, wenn die Vertrauensinfrastruktur auf dieser Stufe bereits existiert. Der h\u00E4ufigste Fehler beim Design agentischer Systeme ist das \u00DCberspringen dieser Pr\u00FCfung.\n\nL0 ist die Ausgangsstufe: keine Agenten, nur Menschen. Ein Data Engineer \u00FCberwacht Dashboards, erh\u00E4lt Alerts und untersucht Pipeline-Ausf\u00E4lle manuell. Das ist das kontrollierteste Setup \u2014 und das teuerste an menschlicher Zeit. L0 ist kein Versagenszustand. F\u00FCr seltene, kritische Entscheidungen ist L0 oft das richtige Design.\n\nL1 f\u00FChrt einen Beobachter-Agenten ein. Der Agent \u00FCberwacht Pipeline-Metriken, erkennt Anomalien und schreibt Beobachtungen und Alerts in den Exchange Layer. Er ergreift keine Ma\u00DFnahmen. Seine einzige Aufgabe ist es, die Qualit\u00E4t und Geschwindigkeit des menschlichen Lagebilds zu verbessern. L1 ist risikoarm: Der Agent kann keinen Schaden anrichten, weil er keinen Schreibzugriff auf die Datenpipeline hat. Eine falsche Beobachtung ist leicht zu ignorieren; ein Fehlalarm ist l\u00E4stig, kein Vorfall.\n\nL2 ist der kritische Schwellenwert \u2014 die erste Stufe, auf der der Agent autonom handelt. Er f\u00FChrt vordefinierte Playbooks bei bekannten Fehlermustern aus: er startet eine fehlgeschlagene Task neu, quarantiniert eine korrumpierte Partition oder l\u00F6st einen Backfill aus. L2 erfordert vor dem Einsatz drei Dinge: ein Playbook f\u00FCr jede Aktion, die der Agent ausf\u00FChren kann; ein Audit-Log, das jede Aktion mit ihrer ausl\u00F6senden Bedingung fesh\u00E4lt; und einen Rollback-Mechanismus f\u00FCr jede Aktion. Ohne diese drei ist L2-Autonomie unkontrolliertes Risiko.\n\nL3 und L4 f\u00FChren Reasoning und Multi-Agenten-Koordination ein. Auf L3 behandelt der Agent neuartige Situationen \u2014 Ausf\u00E4lle ohne bestehendes Playbook. Er kann neue dbt-Modelle schreiben, Schema\u00E4nderungen vorschlagen oder Ursachen durch mehrstufiges Reasoning diagnostizieren. Auf L4 koordinieren mehrere spezialisierte Agenten \u00FCber den Exchange Layer, mit Menschen, die an jedem Gate Anweisungen und Genehmigungen schreiben. Reales Versagen auf L3: Ein Agent handelt mit falscher \u00DCberzeugung bei einer neuartigen Situation. Reales Versagen auf L4: Agenten stimmen sich gegenseitig zu und umgehen menschliche Gates.',
            questions: [
              'Welche drei Voraussetzungen m\u00FCssen erf\u00FCllt sein, bevor ein L2-Agent sicher betrieben werden kann?',
              'Warum ist L0 manchmal die richtige Architekturentscheidung \u2014 kein Versagen bei der KI-Einf\u00FChrung?',
              'Was unterscheidet die Versagensweise auf L3 von der auf L2? Was geht jeweils schief?'
            ]
          },
          en: {
            title: 'Autonomy Levels in Practice \u2014 L0 to L4',
            body: 'The autonomy spectrum from L0 to L4 is not a ladder you climb as quickly as possible \u2014 it is a map of risk and trust. Moving to a higher level is only safe when the trust infrastructure at that level is already in place. The most common mistake in agentic system design is skipping this check.\n\nL0 is the baseline: no agents, only humans. A data engineer monitors dashboards, receives alerts, and manually investigates pipeline failures. This is the most controllable setup \u2014 and the most expensive in human time. L0 is not a failure state. For low-volume, high-stakes decisions, L0 is often the correct design.\n\nL1 introduces an observer agent. The agent monitors pipeline metrics, detects anomalies, and writes observations and alerts to the exchange layer. It takes no action. Its only job is to improve the quality and speed of human situational awareness. L1 is low-risk: the agent cannot cause harm because it has no write access to the data pipeline. A bad observation is easily ignored; a false alert is an annoyance, not an incident.\n\nL2 is the critical threshold \u2014 the first level where the agent acts autonomously. The agent executes predefined playbooks in response to known failure patterns: it restarts a failed task, quarantines a corrupt partition, or triggers a backfill. L2 requires three things before it is safe: a playbook for every action the agent can take, an audit log capturing every action with its triggering condition, and a rollback mechanism for every action. Without these three, L2 autonomy is uncontrolled risk.\n\nL3 and L4 introduce reasoning and multi-agent coordination. At L3, the agent handles novel situations \u2014 failures that have no existing playbook. It may write new dbt models, propose schema changes, or diagnose root causes through multi-step reasoning. At L4, multiple specialized agents coordinate via the exchange layer, with humans writing orders and approvals at each gate. Real failure at L3 looks like an agent acting with false confidence on a novel situation. Real failure at L4 looks like agents that agree with each other and bypass human gates.',
            questions: [
              'What are the three prerequisites that must exist before an L2 agent is safe to operate?',
              'Why is L0 sometimes the correct architectural choice \u2014 not a failure to adopt AI?',
              'What distinguishes L3 from L2 failure modes? What goes wrong at each level?'
            ]
          }
        },
        {
          id: 'trust-infrastructure',
          de: {
            title: 'Vertrauensinfrastruktur \u2014 was vor L2 existieren muss',
            body: 'Vertrauensinfrastruktur ist die Menge der Mechanismen, die rechtfertigen, einem Agenten ein bestimmtes Ma\u00DF an Autonomie zu geben. Es geht nicht darum, dem Modell zu vertrauen \u2014 es geht darum, Systeme zu bauen, die das Verhalten des Agenten verifizierbar, umkehrbar und rechenschaftspflichtig machen. Autonomie ohne Vertrauensinfrastruktur ist kein agentisches System \u2014 es ist ein Risiko.\n\nDie Vertrauensgleichung hat drei Zust\u00E4nde. Im Trust Gap \u00FCbersteigt die Autonomie des Agenten die Verifikationsf\u00E4higkeit der Infrastruktur: Der Agent handelt, aber man kann nicht auditieren warum, sauber zur\u00FCcksetzen oder stille Ausf\u00E4lle erkennen. Das ist der gef\u00E4hrlichste Zustand. Im Sweet Spot sind Autonomie und Infrastruktur ausgewogen \u2014 der Agent handelt innerhalb eines Perimeters, den das System verifizieren und Menschen inspizieren k\u00F6nnen. Im Waste Gap \u00FCbersteigt die Infrastruktur die Autonomie \u2014 Schichten von Genehmigungen und Guardrails umh\u00FCllen ein System, das kaum autonom agiert. Das verschwendet Engineering-Aufwand ohne Risikoreduktion.\n\nEin Behavioral Contract definiert, was ein Agent tun darf und was nicht. Er ist das agentenseitige \u00C4quivalent eines Data Contracts. Er spezifiziert: welche Werkzeuge der Agent aufrufen darf, welche Daten er schreiben darf, welche Bedingungen eine Eskalation statt autonomer Aktion ausl\u00F6sen, und welches Ausgabeformat er produzieren muss. Ein Behavioral Contract ist kein System-Prompt \u2014 er ist ein Design-Dokument, das System-Prompt, Tool-Autorisierungsliste und Logging-Konfiguration gemeinsam implementieren.\n\nConfidence Scoring ist der Mechanismus, mit dem ein Agent Unsicherheit \u00FCber seine eigene Ausgabe ausdr\u00FCckt. Ein Agent, der immer handelt ohne Konfidenz auszudr\u00FCcken, ist kein vertrauensw\u00FCrdiger Agent \u2014 er ist ein selbst\u00FCbersch\u00E4tzender. Wenn der Konfidenzwert unter einen Schwellenwert f\u00E4llt, soll er eskalieren: eine Empfehlung in den Exchange Layer schreiben, nicht die Aktion ausf\u00FChren. Die Implementierung erfordert explizites Prompting \u2014 \u201EBewerte deine Konfidenz von 0 bis 1 und erkl\u00E4re deine Unsicherheit\u201C \u2014 und ein System, das den Wert liest und darauf reagiert.\n\nDecision Lineage h\u00E4lt die Reasoning-Kette hinter einer Agenten-Ausgabe fest. F\u00FCr Datenpipelines beantwortet Lineage: Welche Quellzeile hat diesen Output produziert? F\u00FCr Agentenpipelines beantwortet Decision Lineage: Welche Beobachtung, welcher Tool-Aufruf und welcher Reasoning-Schritt haben diese Entscheidung produziert? Die Implementierung bedeutet: Chain-of-Thought-Ausgaben zusammen mit der Aktion speichern, die ausl\u00F6senden Exchange-Log-Eintr\u00E4ge referenzieren, Tool-Call-Inputs und -Outputs aufbewahren. Ohne Decision Lineage l\u00E4sst sich nicht untersuchen, warum ein Agent falsch entschieden hat \u2014 nur dass er es getan hat.',
            questions: [
              'Welche drei Zust\u00E4nde hat die Vertrauensgleichung \u2014 und was ist das Risiko jedes Zustands?',
              'Was ist ein Behavioral Contract und wie unterscheidet er sich von einem System-Prompt?',
              'Warum ist Confidence Scoring wichtig \u2014 und was soll ein Agent tun, wenn seine Konfidenz gering ist?'
            ]
          },
          en: {
            title: 'Trust Infrastructure \u2014 What Must Exist Before L2',
            body: 'Trust infrastructure is the set of mechanisms that justify giving an agent a specific level of autonomy. It is not about trusting the model \u2014 it is about building systems that make the agent\'s behavior verifiable, reversible, and accountable. Autonomy without trust infrastructure is not an agentic system. It is a risk.\n\nThe trust equation has three states. In the trust gap, the agent has more autonomy than the infrastructure can verify \u2014 the agent acts, but you cannot audit why, roll back cleanly, or detect silent failures. This is the most dangerous state. In the sweet spot, autonomy and infrastructure are balanced \u2014 the agent acts within a perimeter the system can verify and humans can inspect. In the waste gap, infrastructure exceeds autonomy \u2014 layers of approvals and guardrails wrap a system that barely acts autonomously. This wastes engineering effort without reducing risk.\n\nA behavioral contract defines what an agent is and is not allowed to do. It is the agent-level equivalent of a data contract. It specifies: which tools the agent may call, which data it may write, what conditions trigger an escalation rather than autonomous action, and what output format it must produce. A behavioral contract is not a system prompt \u2014 it is a design document that the system prompt, the tool authorization list, and the logging configuration together implement.\n\nConfidence scoring is the mechanism by which an agent expresses uncertainty about its own output. An agent that always acts without expressing confidence is not a trustworthy agent \u2014 it is an overconfident one. When an agent\'s confidence score falls below a threshold, it should escalate: write a recommendation to the exchange layer, not execute the action. Implementing confidence scoring requires explicit prompting \u2014 "rate your confidence from 0 to 1 and explain your uncertainty" \u2014 and a downstream system that reads and acts on the score.\n\nDecision lineage captures the reasoning chain behind an agent\'s output. For data pipelines, lineage answers: which source row produced this output? For agent pipelines, decision lineage answers: which observation, tool call, and reasoning step produced this decision? Implementing decision lineage means storing chain-of-thought output alongside the action, referencing the exchange log entries that triggered the reasoning, and preserving tool call inputs and outputs. Without decision lineage, you cannot investigate why an agent made a wrong call \u2014 only that it did.',
            questions: [
              'What are the three states of the trust equation and what is the risk of each?',
              'What is a behavioral contract and how does it differ from a system prompt?',
              'Why is confidence scoring important and what should an agent do when its confidence is low?'
            ]
          }
        },
        {
          id: 'first-agent',
          de: {
            title: 'Den ersten Agenten bauen \u2014 Persona, Tools, Eskalation',
            body: 'Der beste erste Agent ist kein autonomer Entscheider \u2014 er ist ein Beobachter. Er liest den Pipeline-Zustand, schreibt Beobachtungen in den Exchange Layer und h\u00F6rt auf. Keine Aktionen, kein Schreiben in Datenpipelines, keine autonome Ausf\u00FChrung. Dieser Einstieg liefert drei Dinge: eine funktionierende Exchange-Layer-Integration, ein echtes Signal vom Agenten (Beobachtungen, deren Genauigkeit bewertet werden kann) und null Schadensradius, wenn etwas schiefl\u00E4uft.\n\nDie Agenten-Persona wird im System-Prompt definiert. Eine produktionsreife Persona spezifiziert vier Dinge: Rolle und Scope \u2014 zum Beispiel \u201EDu bist der Data Quality Observer der customer_events-Pipeline. Du \u00FCberwachst Row Counts, Null-Raten und Schema-\u00C4nderungen.\u201C; die verf\u00FCgbaren Werkzeuge und ihre Einschr\u00E4nkungen \u2014 \u201EDu darfst get_pipeline_metrics und read_schema aufrufen. Du darfst keine Tabelle schreiben und keinen Job triggern.\u201C; das Ausgabeformat \u2014 \u201ESchreibe alle Befunde als JSON-Beobachtungseintrag gem\u00E4\u00DF Exchange-Schema.\u201C; und den Eskalations-Trigger \u2014 \u201EWenn du eine Anomalie erkennst, die du nicht mit einer Konfidenz \u00FCber 0,8 klassifizieren kannst, schreibe einen Alert \u2014 keine Empfehlung mit vorgeschlagener Aktion.\u201C\n\nTool-Autorisierung ist keine Prompt-Anweisung \u2014 sie ist eine Systemgrenze. Der Agent darf nur die Werkzeuge aufrufen, f\u00FCr die er explizit autorisiert ist. In der Praxis bedeutet das: Die Tool-Liste, die dem LLM zur Inferenzzeit \u00FCbergeben wird, ist die Autorisierungsoberfl\u00E4che. Wenn ein Werkzeug nicht in der Liste steht, kann der Agent es nicht aufrufen \u2014 unabh\u00E4ngig davon, was der System-Prompt sagt. Diese Trennung verhindert, dass Prompt-Injection die tats\u00E4chlichen F\u00E4higkeiten des Agenten erweitert.\n\nDer erste Exchange-Log-Eintrag des neuen Agenten sollte manuell verifiziert werden. Lies die Beobachtung, die er schreibt. Ist der Inhalt korrekt? Ist das Format richtig? Referenziert er die richtige Pipeline und den richtigen Zeitstempel? Bevor automatisiertem Downstream-Processing von Agenten-Output vertraut wird, sind mehrere echte Beispiele manuell zu validieren. Das ist das agentische \u00C4quivalent von Data Quality Testing \u2014 und ebenso nicht verhandelbar.\n\nDer Eskalationspfad muss getestet werden, bevor der Agent in Betrieb geht. Erzeuge absichtlich eine Bedingung, die einen Alert ausl\u00F6sen soll. Pr\u00FCfe, ob der Alert im Exchange Log erscheint. Pr\u00FCfe, ob der richtige Mensch benachrichtigt wird. Pr\u00FCfe, ob der Alert-Eintrag schema-konform ist. Eskalation ist das Sicherheitsventil jedes agentischen Systems \u2014 wenn es im Test nicht funktioniert, funktioniert es nicht, wenn man es am meisten braucht.',
            questions: [
              'Warum ist ein Beobachter-Agent (L1) der empfohlene Einstiegspunkt statt eines f\u00E4higeren autonomen Agenten?',
              'Welche vier Dinge soll eine produktionsreife Agenten-Persona im System-Prompt spezifizieren?',
              'Warum ist Tool-Autorisierung eine Systemgrenze und keine Prompt-Anweisung \u2014 und warum ist diese Unterscheidung wichtig?'
            ]
          },
          en: {
            title: 'Building Your First Agent \u2014 Persona, Tools, Escalation',
            body: 'The best first agent is not an autonomous decision-maker. It is an observer. It reads pipeline state, writes observations to the exchange layer, and stops. No actions, no writes to data pipelines, no autonomous execution. Starting here gives you three things: a working exchange layer integration, a real signal from the agent (observations you can evaluate for accuracy), and zero blast radius when something goes wrong.\n\nThe agent persona is defined in the system prompt. A production-grade persona specifies four things: role and scope \u2014 for example, "You are the Data Quality Observer for the customer_events pipeline. You monitor row counts, null rates, and schema changes."; the tools available and their constraints \u2014 "You may call get_pipeline_metrics and read_schema. You may not write to any table or trigger any job."; the output format \u2014 "Always write your findings as a JSON observation entry conforming to the exchange schema."; and the escalation trigger \u2014 "If you detect an anomaly you cannot classify with confidence above 0.8, write an alert \u2014 do not write a recommendation with a proposed action."\n\nTool authorization is not a prompt instruction \u2014 it is a system boundary. The agent should only be able to call tools it is explicitly authorized to use. In practice, this means the tool list passed to the LLM at inference time is the authorization surface. If a tool is not in the list, the agent cannot call it \u2014 regardless of what the system prompt says. This separation prevents prompt injection from expanding the agent\'s actual capabilities.\n\nThe first exchange log entry from your new agent should be hand-verified. Read the observation it writes. Is the content accurate? Is the format correct? Does it reference the right pipeline and the right timestamp? Before trusting any automated downstream processing of agent output, validate several real examples manually. This is the agent equivalent of data quality testing \u2014 and it is equally non-negotiable.\n\nThe escalation path must be tested before the agent goes live. Deliberately trigger a condition that should cause an alert. Verify that the alert appears in the exchange log. Verify that the right human is notified. Verify that the alert entry is schema-valid. Escalation is the safety valve of any agentic system \u2014 if it does not work in a test, it will not work when you need it most.',
            questions: [
              'Why is an observer agent (L1) the recommended starting point rather than a more capable autonomous agent?',
              'What four things should a production-grade agent persona specify in its system prompt?',
              'Why is tool authorization a system boundary rather than a prompt instruction \u2014 and why does this distinction matter?'
            ]
          }
        }
      ]
    },

    // ── Software Engineering ─────────────────────────────────────
    {
      id: 'software-engineering',
      de: { title: 'Software Engineering', icon: '\u{1F4BB}' },
      en: { title: 'Software Engineering', icon: '\u{1F4BB}' },
      topics: [
        {
          id: 'clean-code',
          de: {
            title: 'Clean Code & SOLID \u2014 Code, der sich selbst erkl\u00E4rt',
            body: 'Clean Code ist kein \u00E4sthetisches Ideal \u2014 es ist ein Engineering-Prinzip. Code wird h\u00E4ufiger gelesen als geschrieben. Jede Funktion, jede Variable, jede Klasse mit einem falschen Namen oder zu vielen Aufgaben erh\u00F6ht die kognitive Last f\u00FCr alle, die diesen Code danach anfassen. Clean Code minimiert diese Last.\n\nDie wichtigste Regel ist Naming: Variablen und Funktionen sollten ihren Zweck vollst\u00E4ndig beschreiben. d ist kein Name. days_since_last_sync ist ein Name. Ein guter Name macht einen Kommentar \u00FCberfl\u00FCssig. Wenn ein Kommentar notwendig ist, um zu erkl\u00E4ren, was Code tut, ist das ein Signal, den Code umzuschreiben, nicht den Kommentar zu verbessern.\n\nFunktionen sollten eine Sache tun und sie gut tun. Eine Funktion mit drei Aufgaben ist drei Funktionen. Wenn man den Zweck einer Funktion nicht in einem Satz ohne das Wort "und" erkl\u00E4ren kann, tut sie zu viel. Seiteneffekte \u2014 Zust\u00E4nde, die au\u00DFerhalb der Funktion ver\u00E4ndert werden \u2014 sind der h\u00E4ufigste Grund f\u00FCr schwer auffindbare Bugs.\n\nDie SOLID-Prinzipien sind f\u00FCnf Leitlinien f\u00FCr objektorientiertes Design. Single Responsibility: eine Klasse hat genau einen Grund zur \u00C4nderung. Open/Closed: Klassen sind offen f\u00FCr Erweiterung, geschlossen f\u00FCr Modifikation. Liskov Substitution: Unterklassen m\u00FCssen dort einsetzbar sein, wo die Oberklasse erwartet wird. Interface Segregation: viele spezifische Interfaces sind besser als ein allgemeines. Dependency Inversion: Module abh\u00E4ngig von Abstraktionen, nicht von konkreten Implementierungen.\n\nF\u00FCr Data Engineers ist SOLID im Kontext von Orchestrierung besonders relevant: Ein Operator, der gleichzeitig extrahiert, transformiert und l\u00E4dt, verletzt Single Responsibility. Eine Pipeline-Klasse, die bei jedem neuen Source-Typ ge\u00E4ndert werden muss, verletzt Open/Closed. Die Prinzipien sind Diagnose-Werkzeuge f\u00FCr schlechtes Design \u2014 keine Dogmen.\n\nRefactoring ist der Prozess, Code zu verbessern, ohne sein Verhalten zu \u00E4ndern. Das Schutzschild ist Tests: Ohne Tests ist jede Umstrukturierung riskant. Clean Code und Tests bedingen einander.',
            questions: [
              'Warum ist ein guter Variablenname wichtiger als ein guter Kommentar?',
              'Erkl\u00E4re das Single Responsibility Principle mit einem Beispiel aus dem Data-Engineering-Kontext.',
              'Was ist ein Seiteneffekt in einer Funktion und warum ist er problematisch?'
            ]
          },
          en: {
            title: 'Clean Code & SOLID \u2014 Code That Explains Itself',
            body: 'Clean code is not an aesthetic ideal \u2014 it is an engineering principle. Code is read far more often than it is written. Every function, variable, and class with a misleading name or too many responsibilities increases the cognitive load for everyone who touches it afterwards. Clean code minimizes this load.\n\nThe most important rule is naming: variables and functions should fully describe their purpose. d is not a name. days_since_last_sync is a name. A good name makes a comment unnecessary. If a comment is needed to explain what code does, that is a signal to rewrite the code, not to improve the comment.\n\nFunctions should do one thing and do it well. A function with three jobs is three functions. If you cannot describe a function\'s purpose in one sentence without the word "and", it is doing too much. Side effects \u2014 state changes outside the function scope \u2014 are the most common source of hard-to-find bugs.\n\nThe SOLID principles are five guidelines for object-oriented design. Single Responsibility: a class has exactly one reason to change. Open/Closed: classes are open for extension, closed for modification. Liskov Substitution: subclasses must be usable wherever the parent class is expected. Interface Segregation: many specific interfaces are better than one general one. Dependency Inversion: modules depend on abstractions, not concrete implementations.\n\nFor data engineers, SOLID is especially relevant in orchestration code: an operator that simultaneously extracts, transforms, and loads violates Single Responsibility. A pipeline class that must be modified every time a new source type is added violates Open/Closed. The principles are diagnostic tools for bad design, not dogmas.\n\nRefactoring is the process of improving code without changing its behavior. The safety net is tests: without tests, any restructuring is risky. Clean code and tests depend on each other.',
            questions: [
              'Why is a good variable name more important than a good comment?',
              'Explain the Single Responsibility Principle with an example from a data engineering context.',
              'What is a side effect in a function and why is it problematic?'
            ]
          }
        },
        {
          id: 'software-testing',
          de: {
            title: 'Software Testing \u2014 Unit, Integration, TDD',
            body: 'Tests sind keine Last am Ende eines Projekts \u2014 sie sind das Fundament, auf dem Weiterentwicklung m\u00F6glich ist. Ohne Tests wird jede Code\u00E4nderung zum Risiko. Mit Tests wird Refactoring zur sicheren T\u00E4tigkeit.\n\nUnit Tests testen eine einzelne Funktion oder Klasse in Isolation. Sie sind schnell (Millisekunden), haben keine externen Abh\u00E4ngigkeiten und schlagen mit einer pr\u00E4zisen Fehlermeldung fehl. Das AAA-Muster strukturiert Tests: Arrange (Testdaten vorbereiten), Act (Code ausf\u00FChren), Assert (Ergebnis pr\u00FCfen). Eine gute Unit-Test-Suite ist eine Spezifikation \u2014 sie beschreibt, was der Code leisten soll.\n\nIntegrationstests pr\u00FCfen das Zusammenspiel mehrerer Komponenten: Datenbankabfragen, API-Aufrufe, Dateisystemoperationen. Sie sind langsamer und haben externe Abh\u00E4ngigkeiten. F\u00FCr Data Engineers sind Integrationstests besonders wichtig: Ein dbt-Modell muss gegen echte Daten das richtige Ergebnis produzieren, nicht nur syntaktisch korrekt sein.\n\nMocks und Stubs ersetzen echte Abh\u00E4ngigkeiten in Unit Tests. Ein Mock gibt vordefinierte Daten zur\u00FCck, ohne eine echte Datenbank zu ben\u00F6tigen. Die Gefahr: Mocks k\u00F6nnen von der Realit\u00E4t abweichen. Wenn sich das Verhalten der echten Abh\u00E4ngigkeit \u00E4ndert, schlagen gemockte Tests nicht fehl \u2014 ein falsches Gef\u00FChl der Sicherheit.\n\nTest-Driven Development (TDD) kehrt die Reihenfolge um: Erst wird der Test geschrieben, der fehlschl\u00E4gt. Dann wird der minimale Code geschrieben, der den Test bestehen l\u00E4sst. Dann wird refaktoriert. TDD ist keine dogmatische Methode, sondern eine Denkdisziplin: Sie zwingt dazu, die Schnittstelle und das erwartete Verhalten zu definieren, bevor die Implementierung beginnt.\n\nCode Coverage misst, welcher Anteil des Codes von Tests ausgef\u00FChrt wird. 100% Coverage ist kein sinnvolles Ziel: Es ist m\u00F6glich, jeden Code-Pfad auszuf\u00FChren, ohne die Korrektheit des Outputs zu pr\u00FCfen. Aussagekr\u00E4ftige Assertions, nicht hohe Coverage-Zahlen, definieren die Qualit\u00E4t einer Test-Suite.',
            questions: [
              'Was ist der Unterschied zwischen einem Unit Test und einem Integrationstest?',
              'Erkl\u00E4re das AAA-Muster und wie es die Struktur von Tests verbessert.',
              'Warum kann eine hohe Code-Coverage-Zahl trotzdem eine schlechte Test-Suite bedeuten?'
            ]
          },
          en: {
            title: 'Software Testing \u2014 Unit, Integration, TDD',
            body: 'Tests are not a burden at the end of a project \u2014 they are the foundation on which ongoing development becomes possible. Without tests, every code change carries risk. With tests, refactoring becomes a safe activity.\n\nUnit tests test a single function or class in isolation. They are fast (milliseconds), have no external dependencies, and fail with a precise error message. The AAA pattern structures tests: Arrange (prepare test data), Act (execute the code), Assert (verify the result). A good unit test suite is a specification \u2014 it describes what the code should do.\n\nIntegration tests check the interaction between multiple components: database queries, API calls, file system operations. They are slower and have external dependencies. For data engineers, integration tests are especially important: a dbt model must produce the right result against real data, not just be syntactically correct.\n\nMocks and stubs replace real dependencies in unit tests. A mock returns predefined data without needing a real database. The danger: mocks can diverge from reality. If the behavior of the real dependency changes, mocked tests will not fail \u2014 creating a false sense of security.\n\nTest-Driven Development (TDD) reverses the order: first write a test that fails, then write the minimal code that makes it pass, then refactor. TDD is not a dogmatic methodology but a thinking discipline: it forces you to define the interface and expected behavior before implementation begins.\n\nCode coverage measures what fraction of the code is executed by tests. One hundred percent coverage is not a meaningful goal: it is possible to execute every code path without checking the correctness of the output. Meaningful assertions, not high coverage numbers, define the quality of a test suite.',
            questions: [
              'What is the difference between a unit test and an integration test?',
              'Explain the AAA pattern and how it improves test structure.',
              'Why can a high code coverage number still indicate a poor test suite?'
            ]
          }
        },
        {
          id: 'api-design',
          de: {
            title: 'REST API Design & OpenAPI \u2014 Schnittstellen als Vertr\u00E4ge',
            body: 'Eine API ist eine Grenze zwischen zwei Systemen. Was diese Grenze definiert \u2014 wie Requests aufgebaut sein m\u00FCssen, welche Antworten zur\u00FCckkommen, welche Fehler m\u00F6glich sind \u2014 ist der Vertrag. Gutes API Design bedeutet: Der Vertrag ist klar, stabil und erweiterbar.\n\nREST ist ein Architekturstil, kein Standard. Die Kernprinzipien: Ressourcen werden durch URLs identifiziert (/users/42, nicht /getUser?id=42). HTTP-Methoden beschreiben die Aktion: GET liest, POST erstellt, PUT/PATCH aktualisiert, DELETE l\u00F6scht. Statuscodes kommunizieren das Ergebnis: 200 OK, 201 Created, 400 Bad Request, 404 Not Found, 422 Unprocessable Entity, 500 Internal Server Error. REST ist zustandslos: Jeder Request enth\u00E4lt alle Informationen, die zur Verarbeitung notwendig sind.\n\nVersionierung verhindert, dass \u00C4nderungen bestehende Clients brechen. Die verbreitetste Strategie ist URL-Versionierung: /api/v1/users vs. /api/v2/users. Breaking Changes \u2014 das Entfernen von Feldern, das \u00C4ndern von Datentypen \u2014 rechtfertigen eine neue Major-Version. Additive \u00C4nderungen \u2014 neue optionale Felder \u2014 sind backward-kompatibel.\n\nOpenAPI (fr\u00FCher Swagger) ist der Standard zur Beschreibung von REST-APIs als maschinenlesbare YAML/JSON-Dokumente. Eine OpenAPI-Spezifikation listet alle Endpoints, Parameter, Request-Bodies und Response-Schemas. Aus dieser Spezifikation k\u00F6nnen automatisch Client-SDKs, Server-Stubs, interaktive Dokumentation und Validierungslogik generiert werden. Design-First bedeutet: Die OpenAPI-Spezifikation wird vor dem Code geschrieben.\n\nF\u00FCr Data Engineers sind APIs relevant als Quelle (REST-Extraktion), als Dienst (ML-Modell als Endpoint) und als Interface f\u00FCr Agenten. Ein Agent, der ein Tool \u00FCber MCP aufruft, interagiert letztendlich mit einer API. Die Qualit\u00E4t dieser API \u2014 Pr\u00E4zision der Fehlermeldungen, Stabilit\u00E4t der Schemas, Konsistenz der Statuscodes \u2014 bestimmt direkt, wie zuverl\u00E4ssig der Agent operieren kann.',
            questions: [
              'Was bedeutet Zustandslosigkeit in REST und warum ist sie ein wichtiges Designprinzip?',
              'Erkl\u00E4re den Unterschied zwischen einer Breaking Change und einer additiven \u00C4nderung in einer API.',
              'Was ist OpenAPI und welche Artefakte k\u00F6nnen aus einer OpenAPI-Spezifikation generiert werden?'
            ]
          },
          en: {
            title: 'REST API Design & OpenAPI \u2014 Interfaces as Contracts',
            body: 'An API is a boundary between two systems. What defines that boundary \u2014 how requests must be structured, what responses come back, what errors are possible \u2014 is the contract. Good API design means the contract is clear, stable, and extensible.\n\nREST is an architectural style, not a standard. The core principles: resources are identified by URLs (/users/42, not /getUser?id=42). HTTP methods describe the action: GET reads, POST creates, PUT/PATCH updates, DELETE removes. Status codes communicate the outcome: 200 OK, 201 Created, 400 Bad Request, 404 Not Found, 422 Unprocessable Entity, 500 Internal Server Error. REST is stateless: each request contains all the information needed for processing.\n\nVersioning prevents changes from breaking existing clients. The most common strategy is URL versioning: /api/v1/users vs. /api/v2/users. Breaking changes \u2014 removing fields, changing data types \u2014 justify a new major version. Additive changes \u2014 new optional fields \u2014 are backward-compatible.\n\nOpenAPI (formerly Swagger) is the standard for describing REST APIs as machine-readable YAML/JSON documents. An OpenAPI specification lists all endpoints, parameters, request bodies, and response schemas. From this specification, client SDKs, server stubs, interactive documentation, and validation logic can be generated automatically. Design-first means the OpenAPI specification is written before the code.\n\nFor data engineers, APIs are relevant as a source (REST extraction), as a service (ML model as an endpoint), and as an interface for agents. An agent calling a tool via MCP is ultimately interacting with an API. The quality of that API \u2014 precision of error messages, stability of schemas, consistency of status codes \u2014 directly determines how reliably the agent can operate.',
            questions: [
              'What does statelessness mean in REST and why is it an important design principle?',
              'Explain the difference between a breaking change and an additive change in an API.',
              'What is OpenAPI and what artifacts can be generated from an OpenAPI specification?'
            ]
          }
        }
      ]
    },

    // ── Data Architecture ────────────────────────────────────────
    {
      id: 'data-architecture',
      de: { title: 'Datenarchitektur', icon: '\u{1F3DB}\uFE0F' },
      en: { title: 'Data Architecture', icon: '\u{1F3DB}\uFE0F' },
      topics: [
        {
          id: 'warehouse-lake-lakehouse',
          de: {
            title: 'Data Warehouse, Data Lake & Lakehouse \u2014 Drei Paradigmen',
            body: 'Die Frage, wo Daten gespeichert und verarbeitet werden, ist keine technische Detail-Entscheidung \u2014 sie ist eine Architekturentscheidung, die bestimmt, welche Analysen m\u00F6glich sind, wer auf Daten zugreifen kann und wie viel die Infrastruktur kostet.\n\nDas Data Warehouse ist das \u00E4lteste der drei Paradigmen. Daten werden vor der Speicherung in ein fixes Schema gebracht \u2014 schema-on-write. Die Transformation findet statt, bevor Daten ins Warehouse laden: ETL (Extract, Transform, Load). Das Ergebnis ist eine hochoptimierte, stark strukturierte Datenbank f\u00FCr analytische Abfragen. Klassische Systeme sind Teradata, Snowflake, BigQuery, Redshift. Warehouses sind schnell f\u00FCr bekannte Abfragen, aber inflexibel: Das Schema zu \u00E4ndern oder neue Quellen anzubinden erfordert signifikanten Aufwand.\n\nDer Data Lake entstand als Antwort auf die Inflexibilit\u00E4t des Warehouses. Daten werden im Rohformat gespeichert \u2014 CSV, JSON, Parquet, Bilder, Logs. Schema-on-read bedeutet: Das Schema wird erst zur Abfragezeit angewendet. Das macht den Lake flexibel und billig. Die Gefahr: Ohne Governance wird ein Data Lake zum Data Swamp \u2014 niemand wei\u00DF, was welche Datei enth\u00E4lt, Daten sind inkonsistent, und Abfragen sind langsam.\n\nDas Lakehouse kombiniert die Flexibilit\u00E4t des Lakes mit der Leistung des Warehouses. Open-Table-Formate wie Apache Iceberg und Delta Lake f\u00FCgen dem Lake ACID-Transaktionen, Schema-Enforcement und optimierte Query-Performance hinzu. Daten bleiben in offenen Formaten auf g\u00FCnstigem Objektspeicher (S3, GCS), verhalten sich aber wie Warehouse-Tabellen: Updates, Deletes, Time Travel, Merge-Operationen sind m\u00F6glich.\n\nDie praktische Entscheidung h\u00E4ngt vom Use Case ab. Warehouses sind ideal f\u00FCr gut definierte, wiederkehrende BI-Reports. Lakes sind ideal f\u00FCr Exploration, ML-Training und unstrukturierte Daten. Lakehouses sind der Kompromiss f\u00FCr Organisationen, die beides wollen \u2014 analytische Performance und die Flexibilit\u00E4t, neue Datentypen schnell anzubinden.',
            questions: [
              'Was ist der Unterschied zwischen schema-on-write und schema-on-read?',
              'Warum wird ein Data Lake ohne Governance zum Data Swamp?',
              'Welches Problem l\u00F6sen Open-Table-Formate wie Apache Iceberg im Lakehouse-Kontext?'
            ]
          },
          en: {
            title: 'Data Warehouse, Data Lake & Lakehouse \u2014 Three Paradigms',
            body: 'The question of where data is stored and processed is not a technical detail decision \u2014 it is an architectural decision that determines which analyses are possible, who can access data, and how much the infrastructure costs.\n\nThe data warehouse is the oldest of the three paradigms. Data is structured into a fixed schema before storage \u2014 schema-on-write. Transformation happens before data is loaded: ETL (Extract, Transform, Load). The result is a highly optimized, strongly structured database for analytical queries. Classic systems are Teradata, Snowflake, BigQuery, and Redshift. Warehouses are fast for known queries but inflexible: changing the schema or onboarding new sources requires significant effort.\n\nThe data lake emerged in response to this inflexibility. Data is stored in raw format \u2014 CSV, JSON, Parquet, images, logs. Schema-on-read means the schema is applied only at query time. This makes the lake flexible and cheap. The danger: without governance, a data lake becomes a data swamp \u2014 nobody knows what each file contains, data is inconsistent, and queries are slow.\n\nThe lakehouse combines the flexibility of the lake with the performance of the warehouse. Open table formats like Apache Iceberg and Delta Lake add ACID transactions, schema enforcement, and optimized query performance to the lake. Data remains in open formats on cheap object storage (S3, GCS) but behaves like warehouse tables: updates, deletes, time travel, merge operations are all possible.\n\nThe practical choice depends on the use case. Warehouses are ideal for well-defined, recurring BI reports. Lakes are ideal for exploration, ML training, and unstructured data. Lakehouses are the compromise for organizations that want both \u2014 analytical performance and the flexibility to onboard new data types quickly.',
            questions: [
              'What is the difference between schema-on-write and schema-on-read?',
              'Why does a data lake without governance become a data swamp?',
              'What problem do open table formats like Apache Iceberg solve in the lakehouse context?'
            ]
          }
        },
        {
          id: 'data-mesh',
          de: {
            title: 'Data Mesh \u2014 Dezentrale Dateneigent\u00FCmerschaft',
            body: 'Data Mesh ist eine Antwort auf ein spezifisches Skalierungsproblem: Je gr\u00F6\u00DFer eine Organisation wird, desto mehr wird das zentrale Data Engineering Team zum Engpass. Jede Fachabteilung muss Requests stellen, wartet auf Pipelines, und das zentrale Team hat keine Fachkenntnisse \u00FCber die Dom\u00E4ne, f\u00FCr die es Daten aufbereitet. Das Ergebnis: langsame Iteration, schlechte Datenqualit\u00E4t, frustrierte Nutzer.\n\nData Mesh, eingef\u00FChrt von Zhamak Dehghani, l\u00F6st dieses Problem durch eine Umkehrung der Eigent\u00FCmerschaft. Anstatt dass ein zentrales Team alle Pipelines baut, werden Daten als Produkte behandelt \u2014 und jedes Dom\u00E4nen-Team ist f\u00FCr seine eigenen Datenprodukte verantwortlich. Das Marketing-Team besitzt die Marketing-Daten, das E-Commerce-Team die Transaktionsdaten. "Data Product Owner" ist keine Metapher: Das Team muss SLAs garantieren, Dokumentation pflegen und sicherstellen, dass die Daten konsumierbar sind.\n\nVier Prinzipien definieren Data Mesh. Dom\u00E4nenorientiertes dezentrales Dateneigentum: Daten geh\u00F6ren dem Team, das sie am besten versteht. Daten als Produkt: Datenprodukte haben Qualit\u00E4tsstandards, Dokumentation und SLAs wie Software-APIs. Selbst-bedienende Infrastruktur-Plattform: Ein zentrales Platform-Team stellt Infrastruktur bereit, damit Dom\u00E4nen-Teams produktiv sein k\u00F6nnen. F\u00F6deriertes Computational Governance: Standards f\u00FCr Qualit\u00E4t und Sicherheit werden zentral definiert, dezentral durchgesetzt.\n\nData Mesh ist kein technisches Framework, es ist ein organisatorisches Muster. Die technische Umsetzung variiert stark: Snowflake mit dbt, Iceberg auf S3, Dataplex auf GCP \u2014 das Tool ist sekund\u00E4r. Die Kernfrage ist: Hat jedes Dom\u00E4nen-Team die F\u00E4higkeit, Verantwortung und den Anreiz, hochqualitative Datenprodukte zu liefern? Das erfordert Kulturwandel, nicht nur neue Software.',
            questions: [
              'Welches Skalierungsproblem l\u00F6st Data Mesh und warum entsteht es bei zentralisierten Datenteams?',
              'Was bedeutet "Daten als Produkt" im Data-Mesh-Kontext?',
              'Warum ist Data Mesh prim\u00E4r ein organisatorisches und kein technisches Muster?'
            ]
          },
          en: {
            title: 'Data Mesh \u2014 Decentralized Data Ownership',
            body: 'Data Mesh is a response to a specific scaling problem: the larger an organization becomes, the more the central data engineering team becomes a bottleneck. Every business unit submits requests, waits for pipelines, and the central team lacks domain knowledge about the data it is processing. The result: slow iteration, poor data quality, frustrated users.\n\nData Mesh, introduced by Zhamak Dehghani, solves this by reversing ownership. Instead of a central team building all pipelines, data is treated as a product \u2014 and each domain team is responsible for its own data products. The marketing team owns the marketing data, the e-commerce team owns the transaction data. "Data product owner" is not a metaphor: the team must guarantee SLAs, maintain documentation, and ensure the data is consumable.\n\nFour principles define Data Mesh. Domain-oriented decentralized data ownership: data belongs to the team that understands it best. Data as a product: data products have quality standards, documentation, and SLAs just like software APIs. Self-serve data infrastructure platform: a central platform team provides tooling so domain teams can be productive without deep infrastructure expertise. Federated computational governance: standards for quality and security are defined centrally but enforced in a decentralized way.\n\nData Mesh is not a technical framework, it is an organizational pattern. The technical implementation varies widely: Snowflake with dbt, Iceberg on S3, Dataplex on GCP \u2014 the tool is secondary. The core question is: does each domain team have the capability, responsibility, and incentive to deliver high-quality data products? That requires culture change, not just new software.',
            questions: [
              'What scaling problem does Data Mesh solve and why does it arise with centralized data teams?',
              'What does "data as a product" mean in the Data Mesh context?',
              'Why is Data Mesh primarily an organizational rather than a technical pattern?'
            ]
          }
        },
        {
          id: 'data-contracts',
          de: {
            title: 'Data Contracts \u2014 Schemas als API-Grenzen',
            body: 'In der Softwareentwicklung sind API-Vertr\u00E4ge selbstverst\u00E4ndlich: Wenn ein Service seine Schnittstelle \u00E4ndert, m\u00FCssen alle Konsumenten informiert werden. In der Datenwelt war diese Selbstverst\u00E4ndlichkeit lange nicht vorhanden. Upstream-Teams \u00E4nderten Tabellenschemas ohne R\u00FCcksprache, und downstream-Pipelines brachen still \u2014 oft erst bemerkt, wenn ein Dashboard falsche Zahlen anzeigte.\n\nData Contracts l\u00F6sen dieses Problem, indem sie den informellen Vertrag zwischen Daten-Produzenten und Konsumenten formalisieren. Ein Data Contract definiert: Schema (Spalten, Datentypen, Nullable-Constraints), Semantik (was bedeutet ein Eintrag in dieser Tabelle wirklich?), Qualit\u00E4tsgarantien (Vollst\u00E4ndigkeit, Frischheit, Null-Raten), SLAs (wann ist die Tabelle verf\u00FCgbar?) und \u00C4nderungsprozesse (wer muss informiert werden, bevor das Schema ge\u00E4ndert wird?).\n\nDie technische Umsetzung erfolgt h\u00E4ufig \u00FCber Schema-Registries. Apache Schema Registry speichert und versioniert Avro-, Protobuf- oder JSON-Schema-Definitionen. Jede Kafka-Nachricht wird gegen das registrierte Schema validiert. Schema-Evolution-Regeln definieren, welche \u00C4nderungen r\u00FCckw\u00E4rtskompatibel sind: Das Hinzuf\u00FCgen eines optionalen Feldes ist kompatibel, das Entfernen eines Pflichtfeldes ist es nicht.\n\nF\u00FCr Batch-Pipelines k\u00F6nnen Data Contracts als YAML-Dateien in Git verwaltet werden \u2014 unterst\u00FCtzt von Tools wie Soda Core und Great Expectations. Das Prinzip: Das Schema der Quelldaten wird explizit dokumentiert, und bei jedem Pipeline-Run werden Rohdaten gegen dieses Schema validiert. Abweichungen erzeugen Fehler, keine stillen Korrumptionen.\n\nData Contracts erfordern kulturelle Ver\u00E4nderungen genauso wie technische. Das Wichtigste ist das Bewusstsein: Daten haben Konsumenten, und Konsumenten haben Erwartungen. Ein Upstream-Team, das sein Schema ohne R\u00FCcksprache \u00E4ndert, bricht die Infrastruktur anderer Teams. Data Contracts machen diese Abh\u00E4ngigkeiten sichtbar.',
            questions: [
              'Welches Problem entsteht, wenn kein formaler Vertrag zwischen Daten-Produzenten und Konsumenten existiert?',
              'Was definiert ein Data Contract und welche Dimensionen deckt er ab?',
              'Was ist eine Schema-Registry und welche Rolle spielt sie in Event-Streaming-Systemen?'
            ]
          },
          en: {
            title: 'Data Contracts \u2014 Schemas as API Boundaries',
            body: 'In software development, API contracts are taken for granted: when a service changes its interface, all consumers must be informed. In the data world, this convention was long absent. Upstream teams changed table schemas without consultation and downstream pipelines broke silently \u2014 often only noticed when a dashboard showed wrong numbers.\n\nData contracts solve this by formalizing the informal agreement between data producers and consumers. A data contract defines: schema (columns, data types, nullable constraints), semantics (what does a row in this table actually represent?), quality guarantees (completeness, freshness, null rates), SLAs (when is the table available?), and change processes (who must be informed before the schema is modified?).\n\nThe technical implementation often uses schema registries. Apache Schema Registry stores and versions Avro, Protobuf, or JSON Schema definitions. Every Kafka message is validated against the registered schema. Schema evolution rules define which changes are backward-compatible: adding an optional field is compatible, removing a required field is not.\n\nFor batch pipelines, data contracts can be managed as YAML files in Git \u2014 supported by tools like Soda Core and Great Expectations. The principle: the schema of source data is explicitly documented, and on every pipeline run, raw data is validated against this schema. Deviations produce errors, not silent corruptions.\n\nData contracts require cultural changes as much as technical ones. The most important shift is awareness: data has consumers, and consumers have expectations. An upstream team that changes its schema without consultation breaks the infrastructure of other teams. Data contracts make these dependencies visible and enforce an explicit change process.',
            questions: [
              'What problem arises when no formal contract exists between data producers and consumers?',
              'What does a data contract define and which dimensions does it cover?',
              'What is a schema registry and what role does it play in event-streaming systems?'
            ]
          }
        },
        {
          id: 'schema-design',
          de: {
            title: 'Schema-Design \u2014 Normalisierung, Denormalisierung & Modellierung',
            body: 'Ein Schema ist nicht nur eine Liste von Tabellen und Spalten \u2014 es ist ein Modell der Realit\u00E4t. Wie dieses Modell aufgebaut ist, entscheidet \u00FCber Schreib-Performance, Lese-Performance, Flexibilit\u00E4t und Wartbarkeit der gesamten Dateninfrastruktur.\n\nNormalisierung strukturiert Daten so, dass jede Information genau einmal gespeichert wird. Die Normalformen definieren Stufen: 1NF eliminiert Wiederholungsgruppen. 2NF stellt sicher, dass alle Nicht-Schl\u00FCssel-Attribute vollst\u00E4ndig vom Prim\u00E4rschl\u00FCssel abh\u00E4ngen. 3NF eliminiert transitive Abh\u00E4ngigkeiten. Normalisierte Schemas sind optimal f\u00FCr OLTP-Systeme: Schreib-Performance ist hoch, Redundanz minimal, Updates einfach.\n\nDenormalisierung ist die bewusste Entscheidung, Redundanz einzuf\u00FChren, um Lese-Performance zu erh\u00F6hen. Daten werden in flachen, breiten Tabellen zusammengef\u00FChrt, statt viele Joins zu ben\u00F6tigen. Das ist der Standard f\u00FCr OLAP-Systeme und Data Warehouses. Die Kosten: bei jedem Update m\u00FCssen mehrere Orte ge\u00E4ndert werden, Inkonsistenzen sind m\u00F6glich.\n\nDimensionale Modellierung nach Ralph Kimball ist das dominierende Schema-Pattern f\u00FCr analytische Systeme. Ein Star Schema besteht aus einer zentralen Faktentabelle (transaktionale Ereignisse: Verk\u00E4ufe, Klicks, Logins) und Dimensionstabellen (Kontext: Kunden, Produkte, Zeit, Geografie). Die Faktentabelle enth\u00E4lt messbare Werte und Fremdschl\u00FCssel. Abfragen ben\u00F6tigen nur eine Ebene von Joins \u2014 einfach und performant.\n\nSlowly Changing Dimensions (SCDs) behandeln das Problem, dass sich Dimensions-Attribute \u00FCber Zeit \u00E4ndern. Ein Kunde \u00E4ndert seine Adresse. Typ 1 \u00FCberschreibt \u2014 keine Historie. Typ 2 speichert jede Version als neue Zeile mit G\u00FCltigkeit\u00FCberbr\u00FCckungen \u2014 volle Historie. Typ 3 f\u00FCgt eine Spalte f\u00FCr den vorherigen Wert hinzu \u2014 einfach, aber nur eine Ebene der Historie.\n\nData Vault ist ein alternatives Muster f\u00FCr gro\u00DFe Unternehmen: Hubs (Gesch\u00E4ftsobjekte), Links (Beziehungen) und Satellites (Attribute und Historie) trennen Struktur von Kontext und erm\u00F6glichen agile Weiterentwicklung ohne Schema-Migrationen.',
            questions: [
              'Was ist der Unterschied zwischen einem OLTP- und einem OLAP-System in Bezug auf Schema-Design?',
              'Erkl\u00E4re den Aufbau eines Star Schemas und warum es f\u00FCr analytische Abfragen geeignet ist.',
              'Was ist eine Slowly Changing Dimension und was ist der Unterschied zwischen Typ 1, 2 und 3?'
            ]
          },
          en: {
            title: 'Schema Design \u2014 Normalization, Denormalization & Modeling',
            body: 'A schema is not just a list of tables and columns \u2014 it is a model of reality. How that model is structured determines the write performance, read performance, flexibility, and maintainability of the entire data infrastructure.\n\nNormalization structures data so that every piece of information is stored exactly once. The normal forms define levels: 1NF eliminates repeating groups. 2NF ensures all non-key attributes fully depend on the primary key. 3NF eliminates transitive dependencies. Normalized schemas are optimal for OLTP systems: write performance is high, redundancy is minimal, updates are simple.\n\nDenormalization is the deliberate decision to introduce redundancy to improve read performance. Data is combined into flat, wide tables instead of requiring many joins. This is the standard for OLAP systems and data warehouses. The cost: every update must be made in multiple places, and inconsistencies are possible.\n\nDimensional modeling by Ralph Kimball is the dominant schema pattern for analytical systems. A star schema consists of a central fact table (transactional events: sales, clicks, logins) and dimension tables (context: customers, products, time, geography). The fact table contains measurable values and foreign keys. Queries require only a single level of joins \u2014 simple and performant.\n\nSlowly Changing Dimensions (SCDs) handle the problem that dimension attributes change over time. A customer changes their address. Type 1 overwrites \u2014 no history. Type 2 stores each version as a new row with validity timestamps \u2014 full history, but more complex queries. Type 3 adds a column for the previous value \u2014 simple, but only one level of history.\n\nData Vault is an alternative pattern for large enterprises: hubs (business objects), links (relationships), and satellites (attributes and history) separate structure from context, enabling agile evolution without schema migrations.',
            questions: [
              'What is the difference between an OLTP and an OLAP system in terms of schema design?',
              'Explain the structure of a star schema and why it is suited for analytical queries.',
              'What is a slowly changing dimension and what is the difference between Type 1, 2, and 3?'
            ]
          }
        }
      ]
    }
  ,
  // ── SQL & Databases ───────────────────────────────────────────
  {
    id: 'sql-databases',
    de: { title: 'SQL & Datenbanken', icon: '🗄️' },
    en: { title: 'SQL & Databases', icon: '🗄️' },
    topics: [
      {
        id: 'window-functions',
        de: {
          title: 'Window-Funktionen & CTEs',
          body: `Window-Funktionen gehören zu den mächtigsten Werkzeugen in SQL. Anders als GROUP BY reduzieren sie die Zeilenzahl nicht – jede Zeile bleibt erhalten, bekommt aber einen berechneten Wert über ein definiertes Fenster von Zeilen.

Die Kernfunktionen lassen sich in drei Gruppen einteilen: Ranking-Funktionen wie ROW_NUMBER(), RANK() und DENSE_RANK() vergeben Platzierungen innerhalb einer Partition. Offset-Funktionen wie LAG() und LEAD() greifen auf Werte der vorherigen bzw. nächsten Zeile zu – ideal für Zeitreihenvergleiche. Aggregatfunktionen wie SUM(), AVG() oder COUNT() können ebenfalls als Window-Funktionen eingesetzt werden, um laufende Summen oder gleitende Durchschnitte zu berechnen.

Die OVER()-Klausel steuert das Verhalten: PARTITION BY definiert die Gruppe, ORDER BY die Reihenfolge, und ROWS/RANGE BETWEEN legt den Rahmen fest. Beispiel: SUM(umsatz) OVER (PARTITION BY region ORDER BY datum ROWS BETWEEN 6 PRECEDING AND CURRENT ROW) berechnet einen 7-Tage-Rollingumsatz pro Region.

Common Table Expressions (CTEs) mit dem WITH-Schlüsselwort machen komplexe Abfragen lesbar. Anstatt Subqueries zu verschachteln, gibt man jedem Zwischenschritt einen Namen. Rekursive CTEs ermöglichen Hierarchieabfragen – etwa Organigramme oder Stücklisten – indem eine Base-Case-Abfrage und ein rekursiver Teil kombiniert werden.

Zusammen bilden Window-Funktionen und CTEs die Grundlage für analytische SQL-Abfragen: Cohort-Analysen, Retention-Berechnungen, Lücken in Zeitreihen finden, Rankings pro Kategorie und Session-Analysen aus Klick-Logs.`,
          questions: [
            'Erkläre den Unterschied zwischen ROW_NUMBER(), RANK() und DENSE_RANK() anhand eines konkreten Beispiels.',
            'Wie würdest du mit LAG() einen Monatsvergleich (aktueller Monat vs. Vormonat) berechnen?',
            'Wann ist eine rekursive CTE der richtige Ansatz, und welche Abbruchbedingung muss sie immer haben?'
          ]
        },
        en: {
          title: 'Window Functions & CTEs',
          body: `Window functions are among the most powerful tools in SQL. Unlike GROUP BY, they do not reduce row count — every row is preserved but receives a computed value over a defined window of rows.

Core functions fall into three groups: ranking functions like ROW_NUMBER(), RANK(), and DENSE_RANK() assign positions within a partition. Offset functions like LAG() and LEAD() access values from previous or next rows — ideal for time-series comparisons. Aggregate functions like SUM(), AVG(), or COUNT() can also be used as window functions to compute running totals or moving averages.

The OVER() clause controls behavior: PARTITION BY defines the group, ORDER BY sets the order, and ROWS/RANGE BETWEEN defines the frame. Example: SUM(revenue) OVER (PARTITION BY region ORDER BY date ROWS BETWEEN 6 PRECEDING AND CURRENT ROW) computes a 7-day rolling revenue per region.

Common Table Expressions (CTEs) with the WITH keyword make complex queries readable. Instead of nesting subqueries, you name each intermediate step. Recursive CTEs enable hierarchy queries — org charts, bill-of-materials — by combining a base case query with a recursive part.

Together, window functions and CTEs form the foundation of analytical SQL: cohort analysis, retention calculations, finding gaps in time series, per-category rankings, and session analysis from click logs.`,
          questions: [
            'Explain the difference between ROW_NUMBER(), RANK(), and DENSE_RANK() with a concrete example.',
            'How would you use LAG() to compute a month-over-month comparison?',
            'When is a recursive CTE the right approach, and what termination condition must it always have?'
          ]
        }
      },
      {
        id: 'query-optimization',
        de: {
          title: 'Query-Optimierung',
          body: `Eine langsame Abfrage zu beschleunigen beginnt mit dem Ausführungsplan. EXPLAIN ANALYZE (PostgreSQL) oder EXPLAIN FORMAT=JSON (MySQL) zeigt, wie der Query-Planer die Abfrage ausführt: welche Indizes genutzt werden, wo Full-Table-Scans stattfinden, wie viele Zeilen geschätzt vs. tatsächlich verarbeitet werden.

Indizes sind das wichtigste Instrument. Ein B-Tree-Index beschleunigt Gleichheits- und Bereichsabfragen auf einer oder mehreren Spalten. Composite Indexes müssen in der richtigen Reihenfolge definiert werden – die selektivste Spalte zuerst. Partial Indexes auf häufig gefilterte Teilmengen sparen Platz. Covering Indexes enthalten alle Spalten einer Abfrage, sodass kein Table-Heap-Zugriff mehr nötig ist.

Partitionierung teilt große Tabellen physisch auf – nach Datum, Region oder Hash. Range-Partitioning ist typisch für Zeitreihendaten: Abfragen, die nur einen Monat betreffen, scannen nur die entsprechende Partition. Partition Pruning geschieht automatisch, wenn die WHERE-Klausel die Partitionsspalte filtert.

Weitere Optimierungsansätze: Materialisierte Views für teure Aggregationen, die sich selten ändern. JOIN-Reihenfolge durch Hints oder Rewrite beeinflussen. N+1-Probleme in ORMs durch eager loading oder Batch-Abfragen lösen. Statistiken mit ANALYZE aktuell halten, damit der Planer gute Schätzungen macht.

Das Ziel ist nicht immer die schnellste Abfrage, sondern die richtige Balance zwischen Lese- und Schreibperformance, Wartbarkeit und Infrastrukturkosten.`,
          questions: [
            'Welche Informationen liefert EXPLAIN ANALYZE, und wie erkennst du einen Full-Table-Scan?',
            'Erkläre, wann ein Composite Index sinnvoll ist und welche Spaltenreihenfolge du wählen würdest.',
            'Was ist Partition Pruning und warum muss die WHERE-Klausel die Partitionsspalte direkt referenzieren?'
          ]
        },
        en: {
          title: 'Query Optimization',
          body: `Speeding up a slow query starts with the execution plan. EXPLAIN ANALYZE (PostgreSQL) or EXPLAIN FORMAT=JSON (MySQL) shows how the query planner executes the query: which indexes are used, where full-table scans occur, how many rows were estimated vs. actually processed.

Indexes are the primary tool. A B-tree index accelerates equality and range queries on one or more columns. Composite indexes must be defined in the right order — most selective column first. Partial indexes on frequently filtered subsets save space. Covering indexes include all columns in a query, eliminating table-heap access entirely.

Partitioning physically splits large tables — by date, region, or hash. Range partitioning is typical for time-series data: queries touching only one month scan only that partition. Partition pruning happens automatically when the WHERE clause filters on the partition column.

Further optimization approaches: materialized views for expensive aggregations that change infrequently. Influence JOIN order through hints or rewrites. Solve N+1 problems in ORMs via eager loading or batch queries. Keep statistics current with ANALYZE so the planner makes accurate estimates.

The goal is not always the fastest possible query, but the right balance between read and write performance, maintainability, and infrastructure cost.`,
          questions: [
            'What information does EXPLAIN ANALYZE provide, and how do you identify a full-table scan?',
            'Explain when a composite index is useful and what column order you would choose.',
            'What is partition pruning and why must the WHERE clause reference the partition column directly?'
          ]
        }
      },
      {
        id: 'database-migrations',
        de: {
          title: 'Datenbank-Migrationen',
          body: `Schema-Änderungen an einer Produktionsdatenbank sind riskant. Migrationstools wie Flyway und Liquibase bringen Versionskontrolle in das Schema: Jede Änderung wird als nummerierte Migrationsdatei gespeichert (V001__create_users.sql), in einer Metadatatabelle protokolliert und nur einmal ausgeführt.

Das Kernprinzip ist Append-Only: Migrationen werden nie bearbeitet, nur neue hinzugefügt. Eine fehlerhafte Migration wird durch eine Korrekturmigration gefolgt von einer weiteren Korrektur zurückgesetzt – nicht durch Bearbeitung der Original-Migration.

Expand-Contract ist das Muster für zero-downtime Migrationen. Statt eine Spalte umzubenennen (breaking change), läuft man drei Schritte: Expand (neue Spalte hinzufügen), Migrate (Daten kopieren, Code aktualisieren), Contract (alte Spalte entfernen). Jeder Schritt ist einzeln deploybar und rückgängig zu machen.

Gefährliche Operationen, die in PostgreSQL auf großen Tabellen zu langen Locks führen: ADD COLUMN NOT NULL DEFAULT, CREATE INDEX (ohne CONCURRENTLY), DROP COLUMN. Sichere Alternativen: CREATE INDEX CONCURRENTLY, ADD COLUMN nullable zuerst dann befüllen, dann NOT NULL constraint setzen.

In CI/CD-Pipelines werden Migrationen automatisch getestet: gegen eine leere Datenbank (Greenfield), gegen einen Snapshot der Produktionsdatenbank (Brownfield), und idealerweise mit einem Rollback-Test.`,
          questions: [
            'Was ist das Expand-Contract-Muster und warum ist es für zero-downtime Deployments notwendig?',
            'Warum sollte eine bereits ausgeführte Migrationsdatei nie bearbeitet werden?',
            'Welche PostgreSQL-Operationen verursachen lange Locks und wie umgehst du das?'
          ]
        },
        en: {
          title: 'Database Migrations',
          body: `Schema changes on a production database are risky. Migration tools like Flyway and Liquibase bring version control to schemas: each change is stored as a numbered migration file (V001__create_users.sql), recorded in a metadata table, and executed exactly once.

The core principle is append-only: migrations are never edited, only new ones are added. A faulty migration is addressed by a corrective migration — not by editing the original.

Expand-Contract is the pattern for zero-downtime migrations. Instead of renaming a column (a breaking change), you run three steps: Expand (add new column), Migrate (copy data, update code), Contract (remove old column). Each step is independently deployable and reversible.

Dangerous operations that cause long locks on large PostgreSQL tables: ADD COLUMN NOT NULL DEFAULT, CREATE INDEX (without CONCURRENTLY), DROP COLUMN. Safe alternatives: CREATE INDEX CONCURRENTLY, ADD COLUMN nullable first then backfill, then add the NOT NULL constraint.

In CI/CD pipelines, migrations are tested automatically: against an empty database (greenfield), against a snapshot of production (brownfield), and ideally with a rollback test.`,
          questions: [
            'What is the Expand-Contract pattern and why is it necessary for zero-downtime deployments?',
            'Why should an already-executed migration file never be edited?',
            'Which PostgreSQL operations cause long locks and how do you work around them?'
          ]
        }
      },
      {
        id: 'duckdb-analytical-sql',
        de: {
          title: 'DuckDB & Analytisches SQL',
          body: `DuckDB ist eine eingebettete analytische Datenbank, die direkt in Python, R oder als CLI läuft – ohne Server. Ihr Kernvorteil: Spaltenorientierte Verarbeitung, die analytische Abfragen über Millionen Zeilen im Arbeitsspeicher in Millisekunden erledigt.

DuckDB liest Parquet, CSV und JSON direkt aus dem Dateisystem oder S3, ohne Import: SELECT * FROM read_parquet('s3://bucket/data/*.parquet'). Die Arrow-Integration erlaubt zero-copy Datenaustausch mit Pandas und Polars.

Besondere SQL-Erweiterungen: PIVOT und UNPIVOT für Kreuztabellen. ASOF JOIN für zeitbasierte Joins (z. B. letzte bekannte Kurswert vor einem Ereignis). Struct- und List-Typen für semi-strukturierte Daten. EXCLUDE und REPLACE in SELECT * für weniger Tipparbeit.

DuckLake (ab DuckDB 1.5) ist ein offenes Lakehouse-Katalogformat: Tabellen werden als Parquet-Dateien gespeichert, der Katalog verwaltet Transaktionen, Versionierung und Schema-Evolution. Es ersetzt Apache Iceberg und Delta Lake als leichtgewichtige Alternative für kleinere Teams.

Python UDFs ermöglichen benutzerdefinierte Funktionen direkt in SQL-Abfragen: CREATE FUNCTION normalize(x DOUBLE) AS (x - mean) / stddev. Ideal für Feature Engineering in ML-Pipelines direkt in der Datenbank.

DuckDB eignet sich für lokale Analyse, ETL-Skripte, dbt-Entwicklung ohne Warehouse-Kosten, und als schnelle Abfrage-Engine über Data Lakes.`,
          questions: [
            'Welche Vorteile bietet DuckDB gegenüber einem klassischen OLAP-Warehouse für lokale Entwicklung?',
            'Erkläre, wie DuckDB Parquet-Dateien direkt abfragen kann, ohne sie zu importieren.',
            'Was ist ein ASOF JOIN und wann ist er einem regulären LEFT JOIN vorzuziehen?'
          ]
        },
        en: {
          title: 'DuckDB & Analytical SQL',
          body: `DuckDB is an embedded analytical database that runs directly in Python, R, or as a CLI — no server required. Its core advantage: columnar processing that handles analytical queries over millions of rows in memory in milliseconds.

DuckDB reads Parquet, CSV, and JSON directly from the filesystem or S3 without importing: SELECT * FROM read_parquet('s3://bucket/data/*.parquet'). The Arrow integration enables zero-copy data exchange with Pandas and Polars.

Special SQL extensions: PIVOT and UNPIVOT for cross-tabulations. ASOF JOIN for time-based joins (e.g., last known price before an event). Struct and List types for semi-structured data. EXCLUDE and REPLACE in SELECT * for less typing.

DuckLake (from DuckDB 1.5) is an open lakehouse catalog format: tables are stored as Parquet files, the catalog manages transactions, versioning, and schema evolution. It replaces Apache Iceberg and Delta Lake as a lightweight alternative for smaller teams.

Python UDFs enable custom functions directly in SQL queries: CREATE FUNCTION normalize(x DOUBLE) AS (x - mean) / stddev. Ideal for feature engineering in ML pipelines directly in the database.

DuckDB is well-suited for local analysis, ETL scripts, dbt development without warehouse costs, and as a fast query engine over data lakes.`,
          questions: [
            'What advantages does DuckDB offer over a classical OLAP warehouse for local development?',
            'Explain how DuckDB can query Parquet files directly without importing them.',
            'What is an ASOF JOIN and when should you prefer it over a regular LEFT JOIN?'
          ]
        }
      }
    ]
  },
  // ── Data Pipelines Deep Dive ──────────────────────────────────
  {
    id: 'pipeline-deep-dive',
    de: { title: 'Pipelines: Deep Dive', icon: '⚙️' },
    en: { title: 'Pipelines: Deep Dive', icon: '⚙️' },
    topics: [
      {
        id: 'etl-elt-patterns',
        de: {
          title: 'ETL vs. ELT & Designmuster',
          body: `ETL (Extract-Transform-Load) transformiert Daten bevor sie ins Zielsystem geladen werden – historisch notwendig, als Warehouses teuer und langsam waren. ELT (Extract-Load-Transform) lädt zuerst rohe Daten ins Warehouse und transformiert dort mit SQL – heute der Standard, weil Cloud-Warehouses günstig skalieren.

Push vs. Pull: In einem Pull-Modell fragt das Zielsystem aktiv Quellen ab (Batch). In einem Push-Modell schicken Quellen Daten aktiv (Events, Webhooks). Pull ist einfacher zu implementieren; Push reduziert Latenz und Lastspitzen.

Idempotenz ist das wichtigste Designprinzip: Eine Pipeline, die zweimal ausgeführt wird, muss dasselbe Ergebnis liefern wie eine einmalige Ausführung. Techniken: Upserts statt Inserts (INSERT ... ON CONFLICT DO UPDATE), Staging-Tabellen mit Truncate-and-Load, inkrementelle Modelle mit dbt (is_incremental()).

Partielle Ausfälle und Retry-Logik: Pipelines müssen mit Netzwerkfehlern, API-Rate-Limits und transienten Datenbankfehlern umgehen. Exponentielles Backoff mit Jitter verhindert, dass alle Retries gleichzeitig treffen. Dead Letter Queues fangen dauerhaft fehlgeschlagene Records auf.

Late-arriving data ist ein klassisches Problem in Event-basierten Systemen: Ein Event mit Timestamp gestern trifft heute ein. Strategien: Event-Time vs. Processing-Time trennen, Watermarks definieren (wie lange wartest du auf verspätete Events?), und Re-processing ermöglichen.`,
          questions: [
            'Was ist der Unterschied zwischen ETL und ELT, und warum ist ELT heute dominanter?',
            'Erkläre Idempotenz in Pipelines und nenne zwei konkrete Techniken, um sie sicherzustellen.',
            'Was ist Late-arriving data und welche Strategie verwendest du, um damit umzugehen?'
          ]
        },
        en: {
          title: 'ETL vs. ELT & Design Patterns',
          body: `ETL (Extract-Transform-Load) transforms data before loading it into the target system — historically necessary when warehouses were expensive and slow. ELT (Extract-Load-Transform) loads raw data into the warehouse first and transforms there with SQL — today the standard, because cloud warehouses scale cheaply.

Push vs. Pull: In a pull model, the target system actively queries sources (batch). In a push model, sources actively send data (events, webhooks). Pull is simpler to implement; push reduces latency and load spikes.

Idempotency is the most important design principle: a pipeline run twice must produce the same result as running once. Techniques: upserts instead of inserts (INSERT ... ON CONFLICT DO UPDATE), staging tables with truncate-and-load, incremental models in dbt (is_incremental()).

Partial failures and retry logic: pipelines must handle network errors, API rate limits, and transient database errors. Exponential backoff with jitter prevents all retries hitting simultaneously. Dead letter queues capture persistently failed records.

Late-arriving data is a classic problem in event-based systems: an event timestamped yesterday arrives today. Strategies: separate event-time from processing-time, define watermarks (how long to wait for late events), and enable re-processing.`,
          questions: [
            'What is the difference between ETL and ELT, and why is ELT more dominant today?',
            'Explain idempotency in pipelines and name two concrete techniques to ensure it.',
            'What is late-arriving data and what strategy do you use to handle it?'
          ]
        }
      },
      {
        id: 'data-quality-expectations',
        de: {
          title: 'Datenqualität & Expectations',
          body: `Datenqualität ist nicht ein einmaliges Projekt, sondern kontinuierliche Überwachung. Das Kernkonzept: Expectations (Erwartungen) sind maschinenlesbare Assertions über Daten – "Spalte user_id darf nicht null sein", "Werte in status liegen in {'active','inactive'}", "Zeilenzahl liegt zwischen 1000 und 100000".

Great Expectations (GX) ist das bekannteste Framework: Ein Expectation Suite ist eine Sammlung von Expectations für einen Datensatz. Ein Checkpoint führt die Suite gegen aktuelle Daten aus und erzeugt einen Data Docs Report. Expectations können aus bestehenden Daten automatisch abgeleitet werden (Profiling), müssen aber manuell verifiziert werden.

Soda Core bietet ähnliche Funktionalität mit deklarativer YAML-Syntax, besser integriert in Cloud-Pipelines. Soda Checks Language (SodaCL) macht Checks lesbar: checks for orders: - row_count > 0 - missing_count(user_id) = 0.

Quarantine Pattern: Datensätze, die Qualitätsprüfungen nicht bestehen, werden nicht verworfen, sondern in eine Quarantäne-Tabelle verschoben. Dort können sie analysiert, manuell korrigiert und reingeladen werden. Das verhindert Datenverlust und ermöglicht Nachverfolgung.

Contract Validation ist die Integration von Datenqualität in die Pipeline-Architektur: Produzenten verpflichten sich zu einem Schema und Qualitätsniveau; Konsumenten können sich darauf verlassen. Tools: dbt contracts, Great Expectations als CI-Schritt, custom Schema Registry.`,
          questions: [
            'Was ist eine Expectation im Kontext von Great Expectations, und wie unterscheidet sie sich von einem normalen SQL-Test?',
            'Erkläre das Quarantine Pattern – warum ist es besser, als fehlerhafte Daten einfach zu verwerfen?',
            'Wie integrierst du Datenqualitätsprüfungen in eine CI/CD-Pipeline?'
          ]
        },
        en: {
          title: 'Data Quality & Expectations',
          body: `Data quality is not a one-time project but continuous monitoring. The core concept: expectations are machine-readable assertions about data — "column user_id must not be null", "values in status are in {'active','inactive'}", "row count is between 1000 and 100000".

Great Expectations (GX) is the most well-known framework: an Expectation Suite is a collection of expectations for a dataset. A Checkpoint runs the suite against current data and generates a Data Docs report. Expectations can be automatically inferred from existing data (profiling) but must be manually verified.

Soda Core offers similar functionality with declarative YAML syntax, better integrated into cloud pipelines. Soda Checks Language (SodaCL) makes checks readable: checks for orders: - row_count > 0 - missing_count(user_id) = 0.

Quarantine Pattern: records that fail quality checks are not discarded but moved to a quarantine table. There they can be analyzed, manually corrected, and reloaded. This prevents data loss and enables tracking.

Contract validation integrates data quality into pipeline architecture: producers commit to a schema and quality level; consumers can rely on it. Tools: dbt contracts, Great Expectations as a CI step, custom Schema Registry.`,
          questions: [
            'What is an Expectation in the context of Great Expectations, and how does it differ from a regular SQL test?',
            'Explain the Quarantine Pattern — why is it better than simply discarding invalid records?',
            'How do you integrate data quality checks into a CI/CD pipeline?'
          ]
        }
      },
      {
        id: 'spark-fundamentals',
        de: {
          title: 'Apache Spark Grundlagen',
          body: `Apache Spark ist die Standardlösung für verteilte Datenverarbeitung im Petabyte-Bereich. Spark verteilt Berechnungen über einen Cluster: ein Driver-Prozess koordiniert, Worker-Nodes führen Tasks aus.

RDDs (Resilient Distributed Datasets) sind die unterste Abstraktionsschicht – selten direkt genutzt. DataFrames (strukturiert, schematisiert) und Datasets (typsicher in Scala/Java) sind die modernen APIs. PySpark gibt Data Engineers Python-Zugang zur vollen Spark-Power.

Transformations sind lazy: Operationen wie filter(), select(), join() werden nicht sofort ausgeführt – Spark baut einen DAG (Directed Acyclic Graph). Erst eine Action wie show(), collect() oder write() triggert die Ausführung. Das ermöglicht Optimierung durch den Catalyst-Optimizer.

Partitionierung ist entscheidend für Performance. Zu wenige Partitionen: Parallelismus ungenutzt. Zu viele: Overhead durch Task-Scheduling. Faustregel: 128–256 MB pro Partition. Shuffles – das Neuverteilen von Daten über Partitionsgrenzen hinweg (bei Joins, groupBy) – sind der häufigste Performance-Killer.

Optimierungsstrategien: Broadcast-Joins für kleine Tabellen (spark.sql.autoBroadcastJoinThreshold). Cache/Persist für mehrfach genutzte DataFrames. Predicate Pushdown und Column Pruning über Parquet-Quellen. Adaptive Query Execution (AQE) für dynamische Optimierung zur Laufzeit. Salting bei skewed Keys in Joins.`,
          questions: [
            'Was ist der Unterschied zwischen einer Transformation und einer Action in Spark, und warum ist Spark lazy?',
            'Erkläre, was ein Shuffle ist und warum er ein Performance-Problem darstellen kann.',
            'Wann würdest du einen Broadcast-Join verwenden und wie konfigurierst du ihn?'
          ]
        },
        en: {
          title: 'Apache Spark Fundamentals',
          body: `Apache Spark is the standard solution for distributed data processing at petabyte scale. Spark distributes computation across a cluster: a driver process coordinates, worker nodes execute tasks.

RDDs (Resilient Distributed Datasets) are the lowest-level abstraction — rarely used directly. DataFrames (structured, schematized) and Datasets (type-safe in Scala/Java) are the modern APIs. PySpark gives data engineers Python access to full Spark power.

Transformations are lazy: operations like filter(), select(), join() are not executed immediately — Spark builds a DAG (Directed Acyclic Graph). Only an action like show(), collect(), or write() triggers execution. This enables optimization by the Catalyst optimizer.

Partitioning is critical for performance. Too few partitions: parallelism unused. Too many: overhead from task scheduling. Rule of thumb: 128–256 MB per partition. Shuffles — redistributing data across partition boundaries (in joins, groupBy) — are the most common performance killer.

Optimization strategies: broadcast joins for small tables (spark.sql.autoBroadcastJoinThreshold). Cache/persist for DataFrames used multiple times. Predicate pushdown and column pruning over Parquet sources. Adaptive Query Execution (AQE) for dynamic runtime optimization. Salting for skewed keys in joins.`,
          questions: [
            'What is the difference between a transformation and an action in Spark, and why is Spark lazy?',
            'Explain what a shuffle is and why it can be a performance problem.',
            'When would you use a broadcast join and how do you configure it?'
          ]
        }
      },
      {
        id: 'change-data-capture',
        de: {
          title: 'Change Data Capture (CDC)',
          body: `Change Data Capture erfasst jede Änderung in einer Quelldatenbank (INSERT, UPDATE, DELETE) und leitet sie weiter – in Echtzeit, ohne die Quelle zu belasten.

Log-basiertes CDC ist die robusteste Methode: Datenbanken schreiben jede Änderung in ein Write-Ahead Log (WAL) bzw. Binlog (MySQL) für Recovery-Zwecke. Debezium liest dieses Log und sendet strukturierte Change Events an Kafka. Jedes Event enthält Before- und After-Images der geänderten Zeile, den Operationstyp und Metadaten.

Debezium Connectors existieren für PostgreSQL (via Replication Slot), MySQL (via Binlog), MongoDB (via Change Streams), Oracle und SQL Server. Die Einrichtung erfordert spezifische Datenbankberechtigungen und Konfiguration der Replikation.

Kafka als CDC-Backbone: Change Events landen in Kafka-Topics (ein Topic pro Tabelle, typischerweise). Downstream-Systeme konsumieren asynchron – ein Data Warehouse Sink (z. B. via Kafka Connect JDBC Sink oder Debezium Server) materialisiert Änderungen im Ziel.

Herausforderungen: Schema Evolution – wenn sich das Quellschema ändert, müssen Change Events und Konsumenten damit umgehen. Debezium + Confluent Schema Registry mit Avro löst das mit Schema Compatibility Checks. Initial Snapshot – beim ersten Start muss der aktuelle Stand der Quelltabelle vollständig gelesen werden, bevor inkrementelle Changes beginnen.

Anwendungsfälle: Near-realtime Data Warehouse Sync, Event Sourcing, Cache Invalidation, Audit Logs, Microservice-Synchronisation.`,
          questions: [
            'Was ist der Unterschied zwischen Query-basiertem CDC (polling) und Log-basiertem CDC?',
            'Welche Rolle spielt Kafka in einer Debezium-basierten CDC-Architektur?',
            'Was ist das Initial Snapshot Problem bei CDC und wie löst Debezium es?'
          ]
        },
        en: {
          title: 'Change Data Capture (CDC)',
          body: `Change Data Capture records every change in a source database (INSERT, UPDATE, DELETE) and forwards it — in real time, without burdening the source.

Log-based CDC is the most robust method: databases write every change to a Write-Ahead Log (WAL) or Binlog (MySQL) for recovery purposes. Debezium reads this log and sends structured change events to Kafka. Each event contains before- and after-images of the changed row, the operation type, and metadata.

Debezium connectors exist for PostgreSQL (via replication slot), MySQL (via Binlog), MongoDB (via Change Streams), Oracle, and SQL Server. Setup requires specific database permissions and replication configuration.

Kafka as CDC backbone: change events land in Kafka topics (one topic per table, typically). Downstream systems consume asynchronously — a data warehouse sink (e.g., via Kafka Connect JDBC Sink or Debezium Server) materializes changes at the destination.

Challenges: schema evolution — when the source schema changes, change events and consumers must handle it. Debezium + Confluent Schema Registry with Avro solves this with schema compatibility checks. Initial snapshot — on first start, the current state of the source table must be fully read before incremental changes begin.

Use cases: near-real-time data warehouse sync, event sourcing, cache invalidation, audit logs, microservice synchronization.`,
          questions: [
            'What is the difference between query-based CDC (polling) and log-based CDC?',
            'What role does Kafka play in a Debezium-based CDC architecture?',
            'What is the initial snapshot problem in CDC and how does Debezium solve it?'
          ]
        }
      }
    ]
  },
  // ── BI & Reporting ────────────────────────────────────────────
  {
    id: 'bi-reporting',
    de: { title: 'BI & Reporting', icon: '📊' },
    en: { title: 'BI & Reporting', icon: '📊' },
    topics: [
      {
        id: 'semantic-layer',
        de: {
          title: 'Semantic Layer & Metriken',
          body: `Ein Semantic Layer ist eine Abstraktionsschicht zwischen rohen Datenmodellen und BI-Tools. Er übersetzt technische Datenstrukturen in Businessbegriffe und stellt sicher, dass "Umsatz" überall gleich berechnet wird – unabhängig davon, welches Dashboard oder welcher Analyst die Zahl abfragt.

Ohne Semantic Layer entstehen Metrik-Inseln: Jedes Dashboard berechnet Umsatz leicht anders. Wenn jemand fragt "warum zeigt Dashboard A 1,2 Mio und Dashboard B 1,3 Mio?", beginnt die Fehlersuche in SQL – oft stundenlang.

dbt Metrics (dbt Semantic Layer) definiert Metriken als Code im dbt-Projekt: measure, dimension, filters. MetricFlow übernimmt die Kompilierung zur Laufzeit in SQL, abhängig von der angefragten Aggregationsebene. Ein Downstream-Tool (Tableau, Looker, Mode) sendet semantische Abfragen, nicht rohe SQL.

LookML (Looker) ist ein eigenes Semantic-Layer-System: Explores verbinden Views (Tabellen), Measures und Dimensions können abgeleitet werden, Drill-Paths definieren Navigation. Vorteil: starke Governance. Nachteil: proprietär.

Cube.dev und AtScale sind Open-Source- bzw. kommerzielle Semantic Layer, die mehrere BI-Tools gleichzeitig bedienen – "headless BI". Die Idee: ein zentrales Modell, viele Konsumenten.

Der wichtigste Effekt: Business Users bauen eigene Berichte ohne SQL-Kenntnisse, weil der Semantic Layer die richtigen Aggregationen sicherstellt.`,
          questions: [
            'Was ist das Hauptproblem, das ein Semantic Layer löst, und warum entstehen Metrik-Inseln ohne ihn?',
            'Wie definiert dbt Semantic Layer eine Metrik, und was ist die Rolle von MetricFlow?',
            'Was ist "Headless BI" und welche Vorteile hat es gegenüber einem einzelnen BI-Tool?'
          ]
        },
        en: {
          title: 'Semantic Layer & Metrics',
          body: `A semantic layer is an abstraction layer between raw data models and BI tools. It translates technical data structures into business terms and ensures that "revenue" is calculated the same way everywhere — regardless of which dashboard or analyst queries the number.

Without a semantic layer, metric islands emerge: every dashboard calculates revenue slightly differently. When someone asks "why does Dashboard A show 1.2M and Dashboard B show 1.3M?", the investigation begins in SQL — often for hours.

dbt Metrics (dbt Semantic Layer) defines metrics as code in the dbt project: measure, dimension, filters. MetricFlow compiles to SQL at runtime depending on the requested aggregation level. A downstream tool (Tableau, Looker, Mode) sends semantic queries, not raw SQL.

LookML (Looker) is its own semantic layer system: Explores connect Views (tables), Measures and Dimensions can be derived, Drill-Paths define navigation. Advantage: strong governance. Disadvantage: proprietary.

Cube.dev and AtScale are open-source and commercial semantic layers that serve multiple BI tools simultaneously — "headless BI". The idea: one central model, many consumers.

The most important effect: business users build their own reports without SQL knowledge, because the semantic layer ensures correct aggregations.`,
          questions: [
            'What is the main problem a semantic layer solves, and why do metric islands emerge without one?',
            'How does dbt Semantic Layer define a metric, and what is the role of MetricFlow?',
            'What is "Headless BI" and what advantages does it have over a single BI tool?'
          ]
        }
      },
      {
        id: 'dashboard-design',
        de: {
          title: 'Dashboard-Design & Datenmodellierung für BI',
          body: `Ein gutes Dashboard beantwortet eine spezifische Frage, nicht alle Fragen. Der häufigste Fehler: ein Dashboard mit 40 Metriken, das niemanden informiert, weil keine Priorität erkennbar ist. Dashboard-Design beginnt mit der Kernfrage: "Welche Entscheidung soll diese Seite ermöglichen?"

Grain (Granularität) ist das fundamentale Konzept: Auf welcher Ebene aggregiert das Dashboard? User-Level? Tag? Produkt-Kategorie? Jede Visualisierung sollte denselben Grain haben oder explizit eine Aggregation darüber sein. Grain-Fehler entstehen durch Fan-Out: ein LEFT JOIN auf eine n-zu-m-Beziehung multipliziert Zeilen, verdoppelt Summen.

Pre-Aggregation: Für Dashboards mit hohem Traffic werden Ergebnisse materialisiert (dbt-Modelle, materialisierte Views, oder aggregierte Tabellen). Live-Query vs. Cached: Live gibt aktuelle Zahlen, ist aber langsam und teuer. Cached ist schnell, aber muss regelmäßig aktualisiert werden.

Slowly Changing Dimensions (SCDs) in BI: Wenn ein Kunde seine Region ändert, soll der historische Umsatz der alten Region zugeordnet bleiben (SCD Typ 2) oder der neuen (Typ 1)? Diese Entscheidung wird im Datenmodell getroffen, nicht im Dashboard-Tool.

Row-Level Security (RLS): Dashboards in Unternehmensumgebungen müssen oft nach Benutzer filtern – ein Verkäufer sieht nur seine Region. RLS wird im BI-Tool (Tableau, Power BI) oder im Semantic Layer konfiguriert, selten in der Quelldatenbank.`,
          questions: [
            'Was ist "Grain" in der Datenmodellierung für BI, und wie entsteht ein Fan-Out-Fehler?',
            'Wann würdest du Pre-Aggregation verwenden, und was sind die Trade-offs gegenüber Live-Queries?',
            'Was ist der Unterschied zwischen SCD Typ 1 und Typ 2, und welche Auswirkung hat die Wahl auf historische Berichte?'
          ]
        },
        en: {
          title: 'Dashboard Design & Data Modeling for BI',
          body: `A good dashboard answers a specific question, not all questions. The most common mistake: a dashboard with 40 metrics that informs no one because no priority is visible. Dashboard design starts with the core question: "What decision should this page enable?"

Grain (granularity) is the fundamental concept: at what level does the dashboard aggregate? User level? Day? Product category? Every visualization should share the same grain or be an explicit aggregation above it. Grain errors come from fan-out: a LEFT JOIN on an n-to-m relationship multiplies rows, doubling sums.

Pre-aggregation: for high-traffic dashboards, results are materialized (dbt models, materialized views, or aggregated tables). Live query vs. cached: live gives current numbers but is slow and expensive. Cached is fast but must be refreshed regularly.

Slowly Changing Dimensions (SCDs) in BI: when a customer changes their region, should historical revenue remain attributed to the old region (SCD Type 2) or the new one (Type 1)? This decision is made in the data model, not in the dashboard tool.

Row-Level Security (RLS): dashboards in enterprise environments often need to filter by user — a salesperson sees only their region. RLS is configured in the BI tool (Tableau, Power BI) or the semantic layer, rarely in the source database.`,
          questions: [
            'What is "grain" in data modeling for BI, and how does a fan-out error occur?',
            'When would you use pre-aggregation, and what are the trade-offs versus live queries?',
            'What is the difference between SCD Type 1 and Type 2, and how does the choice affect historical reports?'
          ]
        }
      },
      {
        id: 'bi-tool-integration',
        de: {
          title: 'BI-Tool Integration Patterns',
          body: `BI-Tools verbinden sich mit Datensystemen auf unterschiedliche Arten, und die Wahl des Verbindungsmusters bestimmt Performance, Aktualität und Kosten.

Direct Query (Live Connection): Das BI-Tool sendet SQL bei jeder Interaktion direkt an das Warehouse. Vorteile: immer aktuelle Daten, kein Datenduplikat. Nachteile: jede Dashboard-Interaktion erzeugt Warehouse-Kosten, langsam bei komplexen Abfragen, skaliert schlecht bei vielen gleichzeitigen Benutzern.

Import Mode (In-Memory): Daten werden in den In-Memory-Store des BI-Tools geladen (z. B. Power BI's Vertipaq Engine). Vorteile: extrem schnell, keine Warehouse-Kosten pro Query. Nachteile: Daten sind zum Refresh-Zeitpunkt eingefroren, Datengröße begrenzt durch RAM.

Hybrid: Aggregierte Tabellen werden importiert (für Dashboards), Detaildaten werden live abgefragt (für Drill-Down). Komplexer zu konfigurieren, aber oft der pragmatische Kompromiss.

Caching-Strategien: Query Result Cache (Warehouse-seitig, z. B. Snowflake), BI-Tool-seitiger Cache, CDN-Cache für statische Dashboard-Screenshots. Cache-Invalidierung: entweder TTL-basiert oder trigger-basiert nach dbt-Job-Abschluss.

Reverse ETL schließt den Kreis: Aggregierte Daten aus dem Warehouse werden zurück in operative Systeme geschrieben – z. B. Lead-Scores in CRM, Customer Segments in Marketing Automation. Tools: Census, Hightouch, Airbyte.`,
          questions: [
            'Was ist der Unterschied zwischen Direct Query und Import Mode in BI-Tools, und wann würdest du welchen bevorzugen?',
            'Erkläre den Begriff "Reverse ETL" und nenne einen konkreten Anwendungsfall.',
            'Wie kannst du den BI-Cache nach einem dbt-Job-Abschluss automatisch invalidieren?'
          ]
        },
        en: {
          title: 'BI Tool Integration Patterns',
          body: `BI tools connect to data systems in different ways, and the choice of connection pattern determines performance, freshness, and cost.

Direct Query (Live Connection): the BI tool sends SQL directly to the warehouse on every interaction. Advantages: always current data, no data duplication. Disadvantages: every dashboard interaction generates warehouse costs, slow for complex queries, scales poorly with many concurrent users.

Import Mode (In-Memory): data is loaded into the BI tool's in-memory store (e.g., Power BI's Vertipaq Engine). Advantages: extremely fast, no per-query warehouse costs. Disadvantages: data is frozen at refresh time, data size limited by RAM.

Hybrid: aggregated tables are imported (for dashboards), detail data is queried live (for drill-down). More complex to configure, but often the pragmatic compromise.

Caching strategies: query result cache (warehouse-side, e.g., Snowflake), BI-tool-side cache, CDN cache for static dashboard screenshots. Cache invalidation: either TTL-based or trigger-based after a dbt job completes.

Reverse ETL closes the loop: aggregated data from the warehouse is written back to operational systems — e.g., lead scores into CRM, customer segments into marketing automation. Tools: Census, Hightouch, Airbyte.`,
          questions: [
            'What is the difference between Direct Query and Import Mode in BI tools, and when would you prefer each?',
            'Explain the term "Reverse ETL" and give a concrete use case.',
            'How can you automatically invalidate the BI cache after a dbt job completes?'
          ]
        }
      }
    ]
  },
  // ── Python for Data Engineering ───────────────────────────────
  {
    id: 'python-de',
    de: { title: 'Python für Data Engineers', icon: '🐍' },
    en: { title: 'Python for Data Engineers', icon: '🐍' },
    topics: [
      {
        id: 'pandas-polars',
        de: {
          title: 'Pandas & Polars: Data Wrangling',
          body: `Pandas ist die Standardbibliothek für tabellarische Daten in Python. Der DataFrame ist das zentrale Objekt: eine Tabelle mit benannten Spalten und einem Index. Kernoperationen: loc/iloc für Selektion, groupby().agg() für Aggregationen, merge() für Joins, apply() für zeilenweise Funktionen.

Pandas-Fallstricke: Object-Dtype für Strings ist ineffizient – besser pd.StringDtype() oder Kategorien. Chaining mit .copy() verhindert SettingWithCopyWarning. Method Chaining mit pipe() und assign() macht Code lesbarer. Große Datensätze: Pandas lädt alles in RAM – bei >1 GB wird es kritisch.

Polars ist der moderne Ersatz für performance-kritische Anwendungen: Lazy Evaluation per default, SIMD-Parallelisierung, keine Index-Konzept-Overhead. Die API ist ähnlich, aber expliziter: pl.col("name") statt df["name"]. Polars-Ausdrücke werden in einen Query-Plan kompiliert und optimiert.

Wann Polars statt Pandas: große Dateien (>500 MB), viele parallele Transformationen, oder wenn Laufzeit kritisch ist. Wann Pandas: bestehende Codebase, starkes Ökosystem (sklearn, matplotlib), kleinere Datensätze.

Speichereffizienz: Datentypen explizit setzen (uint8 statt int64 für kleine Integer), Kategorien für niedrig-kardinalitäre Strings, Chunked Reading (pd.read_csv(chunksize=...)) für sehr große Dateien.`,
          questions: [
            'Was ist der Unterschied zwischen loc und iloc in Pandas, und wann verwendest du welches?',
            'Warum ist Polars für große Datensätze oft schneller als Pandas, und was ist der Kern-Unterschied in der Ausführungsstrategie?',
            'Was ist SettingWithCopyWarning und wie vermeidest du es?'
          ]
        },
        en: {
          title: 'Pandas & Polars: Data Wrangling',
          body: `Pandas is the standard library for tabular data in Python. The DataFrame is the central object: a table with named columns and an index. Core operations: loc/iloc for selection, groupby().agg() for aggregations, merge() for joins, apply() for row-wise functions.

Pandas pitfalls: Object dtype for strings is inefficient — better to use pd.StringDtype() or categories. Chaining with .copy() prevents SettingWithCopyWarning. Method chaining with pipe() and assign() makes code more readable. Large datasets: Pandas loads everything into RAM — critical above 1 GB.

Polars is the modern replacement for performance-critical applications: lazy evaluation by default, SIMD parallelization, no index concept overhead. The API is similar but more explicit: pl.col("name") instead of df["name"]. Polars expressions are compiled into a query plan and optimized.

When to use Polars over Pandas: large files (>500 MB), many parallel transformations, or when runtime is critical. When to use Pandas: existing codebase, strong ecosystem (sklearn, matplotlib), smaller datasets.

Memory efficiency: set data types explicitly (uint8 instead of int64 for small integers), categories for low-cardinality strings, chunked reading (pd.read_csv(chunksize=...)) for very large files.`,
          questions: [
            'What is the difference between loc and iloc in Pandas, and when do you use each?',
            'Why is Polars often faster than Pandas for large datasets, and what is the core difference in execution strategy?',
            'What is SettingWithCopyWarning and how do you avoid it?'
          ]
        }
      },
      {
        id: 'cli-data-tools',
        de: {
          title: 'CLI-Tools & Shell-Integration',
          body: `Data Engineers arbeiten täglich mit der Kommandozeile. Python-CLI-Tools mit typer oder click transformieren wiederverwendbare Skripte in professionelle Kommandozeilenwerkzeuge mit --help, Typvalidierung und Subcommands.

typer nutzt Python Type Hints: def main(input: Path, output: Path, verbose: bool = False) wird automatisch zu einem CLI-Befehl mit Argument-Parsing. typer.run(main) reicht für einfache Tools; für komplexere wird ein app-Objekt mit @app.command() genutzt.

stdin/stdout-Pipelines: Unix-Prinzip "do one thing well". Ein Tool liest von stdin, transformiert, schreibt nach stdout: cat data.csv | python clean.py | python validate.py > output.csv. In Python: sys.stdin für Eingabe, sys.stdout für Ausgabe, sys.stderr für Logs (niemals nach stdout loggen, das bricht Pipes).

subprocess für Shell-Integration: subprocess.run(["dbt", "run"], capture_output=True, check=True) ruft externe Prozesse auf. check=True wirft CalledProcessError bei Fehler. Niemals shell=True mit User-Input – das öffnet Command-Injection-Lücken.

Konfiguration: Umgebungsvariablen mit os.environ.get() oder python-dotenv. Konfigurationsdateien mit tomllib (Python 3.11+) oder yaml. Argparse als Fallback für Standardbibliothek ohne Dependencies.

Paketierung mit pyproject.toml und [project.scripts] macht Python-Tools installierbar: pip install . und dann direct per Befehlsname ausführbar.`,
          questions: [
            'Warum solltest du bei CLI-Tools, die in Pipes verwendet werden, niemals nach stdout loggen?',
            'Was ist der Sicherheitsrisiko bei subprocess mit shell=True, und wie vermeidest du ihn?',
            'Erkläre, wie typer aus Python Type Hints ein CLI-Interface ableitet.'
          ]
        },
        en: {
          title: 'CLI Tools & Shell Integration',
          body: `Data engineers work with the command line daily. Python CLI tools with typer or click transform reusable scripts into professional command-line utilities with --help, type validation, and subcommands.

typer uses Python type hints: def main(input: Path, output: Path, verbose: bool = False) automatically becomes a CLI command with argument parsing. typer.run(main) is sufficient for simple tools; more complex ones use an app object with @app.command().

stdin/stdout pipelines: Unix principle "do one thing well". A tool reads from stdin, transforms, writes to stdout: cat data.csv | python clean.py | python validate.py > output.csv. In Python: sys.stdin for input, sys.stdout for output, sys.stderr for logs (never log to stdout — it breaks pipes).

subprocess for shell integration: subprocess.run(["dbt", "run"], capture_output=True, check=True) calls external processes. check=True raises CalledProcessError on failure. Never use shell=True with user input — it opens command injection vulnerabilities.

Configuration: environment variables with os.environ.get() or python-dotenv. Configuration files with tomllib (Python 3.11+) or yaml. argparse as fallback for standard library without dependencies.

Packaging with pyproject.toml and [project.scripts] makes Python tools installable: pip install . and then executable directly by command name.`,
          questions: [
            'Why should you never log to stdout in CLI tools that are used in pipes?',
            'What is the security risk with subprocess and shell=True, and how do you avoid it?',
            'Explain how typer derives a CLI interface from Python type hints.'
          ]
        }
      },
      {
        id: 'api-connectors',
        de: {
          title: 'API-Konnektoren & Pagination',
          body: `REST-APIs sind die häufigste Datenquelle für Ingestion-Pipelines. Ein robuster API-Konnektor behandelt Pagination, Rate Limiting, Fehler und Schema-Änderungen.

Pagination-Muster: Offset/Limit (?page=2&limit=100) – einfach, aber ineffizient bei großen Datensätzen (Deep Pagination Problem). Cursor-basiert (?cursor=abc123) – effizient und konsistent, da Cursor auf eine spezifische Stelle im Datensatz zeigt. Link-Header (RFC 5988) – der Response enthält Next-Links: while next_url := response.headers.get('X-Next-Page'): ...

Rate Limiting: APIs begrenzen Anfragen pro Zeiteinheit (z. B. 100 Requests/Minute). Lösung: X-RateLimit-Remaining Header lesen, bei 0 warten bis X-RateLimit-Reset. Exponentielles Backoff bei 429-Fehlern: 1s, 2s, 4s, 8s... mit Jitter.

httpx statt requests für moderne Python-APIs: async-fähig, HTTP/2-Support, besseres Timeout-Handling. asyncio + httpx.AsyncClient für parallele API-Calls: async with httpx.AsyncClient() as client: tasks = [fetch(client, url) for url in urls]; await asyncio.gather(*tasks).

Schema-Robustheit: APIs ändern ihr Schema. Defensive Parsing: explizit .get() statt ["-Zugriff, TypedDicts oder Pydantic-Models für Validierung, Logging unbekannter Felder statt Exception.

Authentifizierung: OAuth2 (Authorization Code, Client Credentials), API Keys (Header vs. Query Parameter), JWT Bearer Tokens. Secrets niemals hardcoden – immer aus Umgebungsvariablen oder Secret Manager.`,
          questions: [
            'Was ist das Deep Pagination Problem bei Offset-Pagination, und wie löst Cursor-Pagination es?',
            'Wie implementierst du Exponential Backoff mit Jitter für Rate Limiting?',
            'Warum ist httpx für API-Konnektoren oft besser als requests, und was ermöglicht die Async-Unterstützung?'
          ]
        },
        en: {
          title: 'API Connectors & Pagination',
          body: `REST APIs are the most common data source for ingestion pipelines. A robust API connector handles pagination, rate limiting, errors, and schema changes.

Pagination patterns: Offset/Limit (?page=2&limit=100) — simple but inefficient for large datasets (deep pagination problem). Cursor-based (?cursor=abc123) — efficient and consistent, as the cursor points to a specific position in the dataset. Link Header (RFC 5988) — the response contains Next links: while next_url := response.headers.get('X-Next-Page'): ...

Rate limiting: APIs limit requests per time unit (e.g., 100 requests/minute). Solution: read X-RateLimit-Remaining header, wait until X-RateLimit-Reset when 0. Exponential backoff on 429 errors: 1s, 2s, 4s, 8s... with jitter.

httpx over requests for modern Python APIs: async-capable, HTTP/2 support, better timeout handling. asyncio + httpx.AsyncClient for parallel API calls: async with httpx.AsyncClient() as client: tasks = [fetch(client, url) for url in urls]; await asyncio.gather(*tasks).

Schema robustness: APIs change their schema. Defensive parsing: use .get() explicitly instead of [] access, TypedDicts or Pydantic models for validation, log unknown fields instead of raising exceptions.

Authentication: OAuth2 (Authorization Code, Client Credentials), API keys (Header vs. Query Parameter), JWT Bearer Tokens. Never hardcode secrets — always from environment variables or Secret Manager.`,
          questions: [
            'What is the deep pagination problem with offset pagination, and how does cursor pagination solve it?',
            'How do you implement exponential backoff with jitter for rate limiting?',
            'Why is httpx often better than requests for API connectors, and what does async support enable?'
          ]
        }
      },
      {
        id: 'testing-data-code',
        de: {
          title: 'Testing von Datenpipeline-Code',
          body: `Testen von Datenpipelines unterscheidet sich von klassischem Unit Testing: Daten sind mutable, externe Systeme (APIs, Datenbanken) spielen eine Rolle, und nicht-deterministische Outputs (z.B. durch Timestamps) müssen behandelt werden.

pytest ist der Standard-Test-Runner. Fixtures injizieren Abhängigkeiten: @pytest.fixture def sample_df(): return pd.DataFrame({"id": [1,2,3], "value": [10,20,30]}). Scope-Parameter (session, module, function) steuern Wiederverwendung. conftest.py enthält gemeinsame Fixtures.

Pandas Testing: pd.testing.assert_frame_equal(result, expected, check_like=True) vergleicht DataFrames mit flexibler Spalten-Reihenfolge. check_dtype=False für typ-tolerante Vergleiche. reset_index() vor dem Vergleich, wenn Index nicht relevant.

HTTP-Mocking mit responses oder respx (für httpx): @responses.activate def test_fetch(): responses.add(responses.GET, "https://api.example.com/data", json={"items": []}, status=200). Kein echter HTTP-Call, vollständige Kontrolle über Response.

Integration Tests gegen echte Datenbanken: pytest-postgresql startet eine temporäre PostgreSQL-Instanz. DuckDB als In-Memory-Ersatz für SQLite/PostgreSQL in Tests – kein Setup, vollständiges SQL. Docker-basierte Testumgebungen mit testcontainers-python für komplexere Setups.

Parametrisierung: @pytest.mark.parametrize("input,expected", [(df1, result1), (df2, result2)]) testet dieselbe Logik mit mehreren Datensätzen. Ideal für Edge-Cases: leere DataFrames, null-Werte, doppelte IDs.`,
          questions: [
            'Was ist der Unterschied zwischen einem Unit Test und einem Integration Test im Kontext von Datenpipelines?',
            'Wie verwendest du pytest Fixtures, um einen DataFrame für mehrere Tests wiederzuverwenden?',
            'Warum ist DuckDB ein guter Ersatz für eine echte Datenbank in Tests?'
          ]
        },
        en: {
          title: 'Testing Data Pipeline Code',
          body: `Testing data pipelines differs from classical unit testing: data is mutable, external systems (APIs, databases) are involved, and non-deterministic outputs (e.g., from timestamps) must be handled.

pytest is the standard test runner. Fixtures inject dependencies: @pytest.fixture def sample_df(): return pd.DataFrame({"id": [1,2,3], "value": [10,20,30]}). Scope parameters (session, module, function) control reuse. conftest.py contains shared fixtures.

Pandas testing: pd.testing.assert_frame_equal(result, expected, check_like=True) compares DataFrames with flexible column ordering. check_dtype=False for type-tolerant comparisons. reset_index() before comparison when the index is not relevant.

HTTP mocking with responses or respx (for httpx): @responses.activate def test_fetch(): responses.add(responses.GET, "https://api.example.com/data", json={"items": []}, status=200). No real HTTP call, full control over the response.

Integration tests against real databases: pytest-postgresql starts a temporary PostgreSQL instance. DuckDB as an in-memory replacement for SQLite/PostgreSQL in tests — no setup, full SQL. Docker-based test environments with testcontainers-python for more complex setups.

Parametrization: @pytest.mark.parametrize("input,expected", [(df1, result1), (df2, result2)]) tests the same logic with multiple datasets. Ideal for edge cases: empty DataFrames, null values, duplicate IDs.`,
          questions: [
            'What is the difference between a unit test and an integration test in the context of data pipelines?',
            'How do you use pytest fixtures to reuse a DataFrame across multiple tests?',
            'Why is DuckDB a good substitute for a real database in tests?'
          ]
        }
      }
    ]
  },
  // ── Observability & DevOps ────────────────────────────────────
  {
    id: 'observability-devops',
    de: { title: 'Observability & DevOps', icon: '📡' },
    en: { title: 'Observability & DevOps', icon: '📡' },
    topics: [
      {
        id: 'pipeline-observability',
        de: {
          title: 'Pipeline-Observability',
          body: `Eine Pipeline, die still versagt, ist schlimmer als eine Pipeline, die laut scheitert. Observability bedeutet: aus den Outputs eines Systems (Logs, Metriken, Traces) auf seinen internen Zustand schließen können.

Die drei Säulen: Logs (Was ist passiert?), Metriken (Wie ist der Zustand?), Traces (Wie floss eine Anfrage durch das System?). In Datenpipelines ergänzt man oft eine vierte Säule: Data Quality Checks (Sind die Daten korrekt?).

Strukturiertes Logging: JSON-Logs statt Freitext. Jedes Log-Ereignis enthält Felder: timestamp, level, pipeline_id, run_id, record_count, duration_ms, error. Das macht Logs maschinell durchsuchbar. Python: structlog oder logging mit custom Formatter.

OpenTelemetry (OTel) ist der Open Standard für Instrumentation. Ein Span repräsentiert eine Einheit Arbeit (z.B. ein dbt-Modell, ein Spark-Job). Spans werden zu Traces zusammengefasst, die den gesamten Weg einer Pipeline-Ausführung zeigen. OTel-Daten fließen in Backends wie Jaeger, Tempo, oder Datadog.

Prometheus + Grafana für Metriken: Gauges für aktuelle Zustände (aktive Jobs), Counters für kumulative Ereignisse (verarbeitete Records), Histograms für Laufzeitverteilungen. Alerting-Regeln: Latenz > 5 Min → Slack-Alert. Record count drop > 20% → PagerDuty.

Airflow-spezifisch: SLA Misses, Sensor Timeouts, Zombie-Tasks. dbt-spezifisch: Model Freshness (zuletzt ausgeführt vor X Stunden), Source Freshness, Test-Failures als blocking vs. non-blocking.`,
          questions: [
            'Was sind die drei Säulen der Observability, und wie ergänzen sie sich gegenseitig?',
            'Was ist strukturiertes Logging und warum ist es Freitext-Logging überlegen?',
            'Erkläre, was ein OpenTelemetry-Span ist und wie Spans zu einem Trace zusammengefasst werden.'
          ]
        },
        en: {
          title: 'Pipeline Observability',
          body: `A pipeline that fails silently is worse than one that fails loudly. Observability means: being able to infer the internal state of a system from its outputs (logs, metrics, traces).

The three pillars: Logs (What happened?), Metrics (What is the state?), Traces (How did a request flow through the system?). In data pipelines, a fourth pillar is often added: data quality checks (Are the data correct?).

Structured logging: JSON logs instead of free text. Every log event contains fields: timestamp, level, pipeline_id, run_id, record_count, duration_ms, error. This makes logs machine-searchable. Python: structlog or logging with custom formatter.

OpenTelemetry (OTel) is the open standard for instrumentation. A span represents a unit of work (e.g., a dbt model, a Spark job). Spans are assembled into traces showing the complete path of a pipeline execution. OTel data flows into backends like Jaeger, Tempo, or Datadog.

Prometheus + Grafana for metrics: gauges for current states (active jobs), counters for cumulative events (processed records), histograms for runtime distributions. Alerting rules: latency > 5 min → Slack alert. Record count drop > 20% → PagerDuty.

Airflow-specific: SLA misses, sensor timeouts, zombie tasks. dbt-specific: model freshness (last run more than X hours ago), source freshness, test failures as blocking vs. non-blocking.`,
          questions: [
            'What are the three pillars of observability, and how do they complement each other?',
            'What is structured logging and why is it superior to free-text logging?',
            'Explain what an OpenTelemetry span is and how spans are assembled into a trace.'
          ]
        }
      },
      {
        id: 'cicd-data',
        de: {
          title: 'CI/CD für Datenpipelines',
          body: `CI/CD (Continuous Integration / Continuous Deployment) für Datenpipelines geht über klassisches Softwaretesting hinaus: Schema-Änderungen, Datenmigration und Qualitätschecks müssen in die Pipeline integriert werden.

dbt CI: Bei jedem Pull Request wird dbt slim ci ausgeführt – dbt baut nur die geänderten Modelle und ihre Downstream-Dependencies. Das spart Zeit und vermeidet vollständige Runs. dbt-Tests (not_null, unique, relationships, custom) werden als Teil des CI-Prozesses ausgeführt. Fehlende Tests sind ein CI-Blocker.

Schema-Migrations in CI: Flyway/Liquibase Migrations werden automatisch gegen eine Test-Datenbank ausgeführt. Greenfield-Test: Migration gegen leere DB. Brownfield-Test: Migration gegen einen Snapshot der Produktionsdaten (anonymisiert). Rollback-Test: Kann die Migration rückgängig gemacht werden?

GitHub Actions / GitLab CI für Data-Pipelines: Typische Schritte: lint (sqlfluff, ruff), unit tests (pytest), dbt compile, dbt test auf Staging-Environment, Integration Tests, Deploy. Secrets als CI-Variables (nie im Code).

Staging-Environments: Statt direkt in Production zu deployen, gibt es eine Staging-Umgebung mit realen (anonymisierten) Daten. dbt nutzt targets: dbt run --target staging vs. dbt run --target prod. Airflow nutzt variable-basierte Environments.

Feature Flags für Datenpipelines: Neue Tabellen oder Transformationen werden hinter einem Flag aktiviert, bevor Konsumenten migriert sind – vermeidet Breaking Changes.`,
          questions: [
            'Was ist dbt Slim CI und warum ist es effizienter als ein vollständiger dbt-Run in CI?',
            'Erkläre den Unterschied zwischen einem Greenfield- und einem Brownfield-Migrationstest.',
            'Wie verwendest du dbt targets, um zwischen Staging- und Production-Umgebungen zu unterscheiden?'
          ]
        },
        en: {
          title: 'CI/CD for Data Pipelines',
          body: `CI/CD (Continuous Integration / Continuous Deployment) for data pipelines goes beyond classical software testing: schema changes, data migration, and quality checks must be integrated into the pipeline.

dbt CI: on every pull request, dbt slim ci is run — dbt builds only the changed models and their downstream dependencies. This saves time and avoids full runs. dbt tests (not_null, unique, relationships, custom) are run as part of the CI process. Missing tests are a CI blocker.

Schema migrations in CI: Flyway/Liquibase migrations are automatically run against a test database. Greenfield test: migration against an empty DB. Brownfield test: migration against a snapshot of production data (anonymized). Rollback test: can the migration be reversed?

GitHub Actions / GitLab CI for data pipelines: typical steps: lint (sqlfluff, ruff), unit tests (pytest), dbt compile, dbt test on staging environment, integration tests, deploy. Secrets as CI variables (never in code).

Staging environments: instead of deploying directly to production, a staging environment exists with real (anonymized) data. dbt uses targets: dbt run --target staging vs. dbt run --target prod. Airflow uses variable-based environments.

Feature flags for data pipelines: new tables or transformations are activated behind a flag before consumers are migrated — avoids breaking changes.`,
          questions: [
            'What is dbt Slim CI and why is it more efficient than a full dbt run in CI?',
            'Explain the difference between a greenfield and brownfield migration test.',
            'How do you use dbt targets to distinguish between staging and production environments?'
          ]
        }
      },
      {
        id: 'terraform-data-infra',
        de: {
          title: 'Terraform für Dateninfrastruktur',
          body: `Infrastructure as Code (IaC) mit Terraform macht Dateninfrastruktur reproduzierbar, versionierbar und prüfbar. Statt Snowflake-Warehouses, S3-Buckets oder Airflow-Connections per UI zu erstellen, werden sie als .tf-Dateien deklariert.

Kernkonzepte: Providers (AWS, GCP, Snowflake, dbt Cloud) stellen Resources bereit. Resources deklarieren den Soll-Zustand: resource "snowflake_warehouse" "transform" { name = "transform_wh"; warehouse_size = "x-small"; auto_suspend = 60 }. terraform apply bringt den Ist-Zustand in den Soll-Zustand.

State Management: Terraform speichert den aktuellen Zustand in einer terraform.tfstate-Datei. Im Team muss dieser State geteilt werden – Remote Backend (S3 + DynamoDB Lock, Terraform Cloud). Niemals State-Datei manuell bearbeiten.

Module für Wiederverwendung: Ein Data-Lake-Modul kapselt S3-Bucket, IAM-Policies, KMS-Keys und CloudTrail-Logging in einem wiederverwendbaren Block. module "raw_layer" { source = "./modules/data-lake-layer"; layer_name = "raw"; retention_days = 90 }.

Typische Data-Engineering-Ressourcen in Terraform: Cloud Storage (S3, GCS, ADLS), Datenbanken (RDS, Cloud SQL), Warehouse-Konfiguration (Snowflake, BigQuery), Airflow-Connections und Variables via Terraform Provider, Kafka Topics, IAM Roles und Policies.

GitOps-Workflow: terraform plan in CI zeigt Änderungen als PR-Kommentar. terraform apply nur nach Approval durch Review. Drift Detection: regelmäßige Runs erkennen manuelle Änderungen an der Infrastruktur.`,
          questions: [
            'Was ist der Unterschied zwischen terraform plan und terraform apply?',
            'Warum braucht Terraform ein Remote Backend im Team, und welches Problem löst der State-Lock?',
            'Erkläre, wie Terraform-Module die Wiederverwendbarkeit von Infrastruktur-Code verbessern.'
          ]
        },
        en: {
          title: 'Terraform for Data Infrastructure',
          body: `Infrastructure as Code (IaC) with Terraform makes data infrastructure reproducible, versionable, and auditable. Instead of creating Snowflake warehouses, S3 buckets, or Airflow connections via UI, they are declared as .tf files.

Core concepts: Providers (AWS, GCP, Snowflake, dbt Cloud) supply resources. Resources declare the desired state: resource "snowflake_warehouse" "transform" { name = "transform_wh"; warehouse_size = "x-small"; auto_suspend = 60 }. terraform apply brings the actual state to the desired state.

State management: Terraform stores the current state in a terraform.tfstate file. In a team, this state must be shared — Remote Backend (S3 + DynamoDB Lock, Terraform Cloud). Never manually edit the state file.

Modules for reuse: a data lake module encapsulates S3 bucket, IAM policies, KMS keys, and CloudTrail logging in a reusable block. module "raw_layer" { source = "./modules/data-lake-layer"; layer_name = "raw"; retention_days = 90 }.

Typical data engineering resources in Terraform: cloud storage (S3, GCS, ADLS), databases (RDS, Cloud SQL), warehouse configuration (Snowflake, BigQuery), Airflow connections and variables via Terraform provider, Kafka topics, IAM roles and policies.

GitOps workflow: terraform plan in CI shows changes as a PR comment. terraform apply only after approval by review. Drift detection: regular runs detect manual changes to infrastructure.`,
          questions: [
            'What is the difference between terraform plan and terraform apply?',
            'Why does Terraform need a remote backend in a team, and what problem does the state lock solve?',
            'Explain how Terraform modules improve the reusability of infrastructure code.'
          ]
        }
      },
      {
        id: 'kubernetes-data',
        de: {
          title: 'Kubernetes für Daten-Workloads',
          body: `Kubernetes (K8s) ist die Standard-Plattform für containerisierte Daten-Workloads. Airflow KubernetesExecutor startet jeden Task als eigenen Pod – vollständige Isolation, dynamische Ressourcen, automatisches Cleanup. Spark on Kubernetes ersetzt YARN als Cluster-Manager.

Kernkonzepte für Data Engineers: Pods (kleinste deploybare Einheit, ein oder mehrere Container), Deployments (verwalten ReplicaSets für stateless Apps), Jobs (run-to-completion, ideal für Batch-Jobs), CronJobs (geplante Jobs ohne Airflow).

Resource Requests und Limits sind kritisch für Daten-Workloads: resources: requests: memory: "4Gi" cpu: "2" limits: memory: "8Gi" cpu: "4". Requests reservieren Ressourcen auf einem Node; Limits sind die Obergrenze. Bei Überschreitung: OOMKilled (Memory), CPU-Throttling.

Persistent Volumes für Stateful Workloads: Spark benötigt lokalen Scratch-Space für Shuffles. PersistentVolumeClaims (PVC) binden Storage-Klassen. StorageClass-Parameter steuern Performance (z.B. gp3 für AWS EBS).

Helm für Deployment: Airflow, Spark, Kafka, und die meisten Data-Tools haben offizielle Helm Charts. helm install airflow apache-airflow/airflow -f values.yaml. Values-Overrides für Environment-spezifische Konfiguration.

Namespace-Isolation: Data Engineering bekommt eigene Namespaces (data-dev, data-prod). RBAC (Role-Based Access Control) beschränkt, welche Teams welche Ressourcen sehen und ändern können. NetworkPolicies isolieren Netzwerkverkehr zwischen Namespaces.`,
          questions: [
            'Was ist der Unterschied zwischen einem Kubernetes Job und einem Deployment, und wann nutzt du welches für Datenpipelines?',
            'Erkläre den Unterschied zwischen Resource Requests und Limits in Kubernetes.',
            'Warum ist der KubernetesExecutor für Airflow oft dem CeleryExecutor überlegen?'
          ]
        },
        en: {
          title: 'Kubernetes for Data Workloads',
          body: `Kubernetes (K8s) is the standard platform for containerized data workloads. Airflow KubernetesExecutor starts each task as its own pod — complete isolation, dynamic resources, automatic cleanup. Spark on Kubernetes replaces YARN as the cluster manager.

Core concepts for data engineers: Pods (smallest deployable unit, one or more containers), Deployments (manage ReplicaSets for stateless apps), Jobs (run-to-completion, ideal for batch jobs), CronJobs (scheduled jobs without Airflow).

Resource requests and limits are critical for data workloads: resources: requests: memory: "4Gi" cpu: "2" limits: memory: "8Gi" cpu: "4". Requests reserve resources on a node; limits are the upper bound. On exceeding: OOMKilled (memory), CPU throttling.

Persistent Volumes for stateful workloads: Spark needs local scratch space for shuffles. PersistentVolumeClaims (PVC) bind storage classes. StorageClass parameters control performance (e.g., gp3 for AWS EBS).

Helm for deployment: Airflow, Spark, Kafka, and most data tools have official Helm charts. helm install airflow apache-airflow/airflow -f values.yaml. Values overrides for environment-specific configuration.

Namespace isolation: data engineering gets its own namespaces (data-dev, data-prod). RBAC (Role-Based Access Control) restricts which teams can see and modify which resources. NetworkPolicies isolate network traffic between namespaces.`,
          questions: [
            'What is the difference between a Kubernetes Job and a Deployment, and when do you use each for data pipelines?',
            'Explain the difference between resource requests and limits in Kubernetes.',
            'Why is the KubernetesExecutor for Airflow often superior to the CeleryExecutor?'
          ]
        }
      }
    ]
  },
  // ── Documentation & Governance ────────────────────────────────
  {
    id: 'docs-governance',
    de: { title: 'Dokumentation & Governance', icon: '📝' },
    en: { title: 'Documentation & Governance', icon: '📝' },
    topics: [
      {
        id: 'tdds-adrs',
        de: {
          title: 'TDDs & Architecture Decision Records',
          body: `Technical Design Documents (TDDs) und Architecture Decision Records (ADRs) sind die wichtigsten Dokumentenformate für Data Engineers – nicht Kommentare im Code, sondern eigenständige Dokumente, die Kontext, Alternativen und Entscheidungen festhalten.

Ein TDD beschreibt, was gebaut werden soll, bevor es gebaut wird. Typische Struktur: Problem Statement, Ziele und Nicht-Ziele, Proposed Solution, Alternativen, Trade-offs, Rollout-Plan, offene Fragen. TDDs werden von Peers reviewed – das ist ihr Hauptwert: Feedback einzuholen bevor Code geschrieben wird.

ADRs (Architecture Decision Records) sind kurzere, fokussiertere Dokumente für spezifische Architekturentscheidungen: "Warum DuckDB statt Spark für unsere Analytics-Layer?" Format: Context (Warum musste eine Entscheidung getroffen werden?), Decision (Was wurde entschieden?), Status (Proposed/Accepted/Deprecated), Consequences (Was folgt daraus?).

Datum und Status sind entscheidend: Eine ADR aus 2021 mit Status "Accepted" kann durch eine neue ADR von 2024 mit Status "Supersedes ADR-007" ersetzt werden. Das bewahrt die Geschichte, ohne veraltete Dokumente zu löschen.

Für Data Engineering relevante TDD-Inhalte: Datenmodell-Entscheidungen, Pipeline-Architektur, Tool-Auswahl, Schema-Migration-Strategien, SLA-Definitionen, Monitoring-Ansätze. TDDs leben im selben Repository wie der Code – nicht im Confluence, das niemand liest.

Doc-as-Code: Markdown im Git-Repo, versioniert mit dem Code, reviewed in Pull Requests. Änderungen am Code erfordern Änderungen am TDD. Das stellt Aktualität sicher.`,
          questions: [
            'Was ist der Hauptunterschied zwischen einem TDD und einem ADR?',
            'Warum sollten TDDs im selben Git-Repository wie der Code leben?',
            'Wie verwendest du den Status-Mechanismus von ADRs, um veraltete Entscheidungen zu kennzeichnen, ohne sie zu löschen?'
          ]
        },
        en: {
          title: 'TDDs & Architecture Decision Records',
          body: `Technical Design Documents (TDDs) and Architecture Decision Records (ADRs) are the most important document formats for data engineers — not comments in code, but standalone documents that capture context, alternatives, and decisions.

A TDD describes what will be built before it is built. Typical structure: Problem Statement, Goals and Non-Goals, Proposed Solution, Alternatives, Trade-offs, Rollout Plan, Open Questions. TDDs are reviewed by peers — that is their primary value: gathering feedback before code is written.

ADRs (Architecture Decision Records) are shorter, more focused documents for specific architectural decisions: "Why DuckDB instead of Spark for our analytics layer?" Format: Context (Why did a decision need to be made?), Decision (What was decided?), Status (Proposed/Accepted/Deprecated), Consequences (What follows from this?).

Date and status are critical: an ADR from 2021 with status "Accepted" can be replaced by a new ADR from 2024 with status "Supersedes ADR-007". This preserves history without deleting outdated documents.

Relevant TDD content for data engineering: data model decisions, pipeline architecture, tool selection, schema migration strategies, SLA definitions, monitoring approaches. TDDs live in the same repository as the code — not in Confluence that nobody reads.

Doc-as-Code: Markdown in a Git repo, versioned with the code, reviewed in pull requests. Changes to code require changes to the TDD. This ensures currency.`,
          questions: [
            'What is the main difference between a TDD and an ADR?',
            'Why should TDDs live in the same Git repository as the code?',
            'How do you use the ADR status mechanism to mark outdated decisions without deleting them?'
          ]
        }
      },
      {
        id: 'data-dictionary-lineage',
        de: {
          title: 'Data Dictionary & Lineage',
          body: `Ein Data Dictionary ist die Dokumentation aller Datentabellen, Spalten, Datentypen, Beschreibungen und Ownership-Informationen. Ohne es: Data Engineers verbringen Stunden damit, herauszufinden, was eine Spalte bedeutet, wer sie befüllt und ob sie vertrauenswürdig ist.

In dbt ist Dokumentation First-Class: Spalten-Beschreibungen in schema.yml werden in dbt docs compile zu einer durchsuchbaren Website mit Lineage-Graph. {{ doc("column_name") }} erlaubt Wiederverwendung von Beschreibungen. Tests in schema.yml dokumentieren gleichzeitig Qualitätsanforderungen.

Column-Level Lineage zeigt, woher eine Spalte stammt: revenue in mart_sales kommt aus amount in stg_orders, kommt aus transaction_value in raw.transactions. Tools: dbt (built-in Lineage Graph), OpenMetadata, DataHub, Atlan. Diese Information ist kritisch für Impact Analysis: "Welche Downstream-Modelle brechen, wenn ich raw.transactions ändere?"

Data Catalogs (OpenMetadata, DataHub, Alation) zentralisieren Discovery, Lineage und Governance: automatisches Crawling von Warehouse-Metadaten, manuelle Dokumentation, Tags für Sensitivity-Level (PII, Confidential), Ownership-Zuweisung, Freshness-Monitoring.

PII-Management in der Dokumentation: Sensible Spalten müssen als PII getaggt sein. Downstream-Verarbeitung (Anonymisierung, Pseudonymisierung, Zugriffskontrollen) wird durch diese Tags gesteuert. DSGVO/GDPR erfordert, zu wissen, wo personenbezogene Daten fließen.

Freshness SLAs: Wann wurde eine Tabelle zuletzt aktualisiert? dbt source freshness checked das automatisch gegen konfigurierte Thresholds. Ein Alert wenn raw.users seit mehr als 24h nicht aktualisiert wurde ist besser als ein Report mit veralteten Daten.`,
          questions: [
            'Was ist Column-Level Lineage und warum ist sie für Impact Analysis wichtig?',
            'Wie dokumentiert dbt Spalten und wie wird diese Dokumentation für Consumer sichtbar?',
            'Warum ist das Taggen von PII-Spalten im Data Dictionary eine technische und rechtliche Notwendigkeit?'
          ]
        },
        en: {
          title: 'Data Dictionary & Lineage',
          body: `A data dictionary is the documentation of all data tables, columns, data types, descriptions, and ownership information. Without it: data engineers spend hours figuring out what a column means, who populates it, and whether it can be trusted.

In dbt, documentation is first-class: column descriptions in schema.yml are compiled by dbt docs compile into a searchable website with a lineage graph. {{ doc("column_name") }} allows reuse of descriptions. Tests in schema.yml simultaneously document quality requirements.

Column-level lineage shows where a column comes from: revenue in mart_sales comes from amount in stg_orders, comes from transaction_value in raw.transactions. Tools: dbt (built-in lineage graph), OpenMetadata, DataHub, Atlan. This information is critical for impact analysis: "Which downstream models break if I change raw.transactions?"

Data catalogs (OpenMetadata, DataHub, Alation) centralize discovery, lineage, and governance: automatic crawling of warehouse metadata, manual documentation, tags for sensitivity level (PII, Confidential), ownership assignment, freshness monitoring.

PII management in documentation: sensitive columns must be tagged as PII. Downstream processing (anonymization, pseudonymization, access controls) is governed by these tags. GDPR requires knowing where personal data flows.

Freshness SLAs: when was a table last updated? dbt source freshness checks this automatically against configured thresholds. An alert when raw.users has not been updated in more than 24 hours is better than a report with stale data.`,
          questions: [
            'What is column-level lineage and why is it important for impact analysis?',
            'How does dbt document columns and how is this documentation made visible to consumers?',
            'Why is tagging PII columns in the data dictionary both a technical and legal necessity?'
          ]
        }
      },
      {
        id: 'runbooks',
        de: {
          title: 'Runbooks & Incident Response',
          body: `Ein Runbook ist eine schriftliche Anleitung, die beschreibt, was zu tun ist, wenn etwas schiefläuft – bevor der Incident passiert. Das wichtigste an einem Runbook: Es muss von jemandem ausgeführt werden können, der das System nicht kennt, um 3 Uhr morgens.

Struktur eines Datenpipeline-Runbooks: Symptom (Was zeigt das Alert?), Impact (Wer ist betroffen?), Diagnose-Schritte (Welche Checks, in welcher Reihenfolge?), Lösungsschritte (Wie behebst du das Problem?), Eskalation (An wen und wann?), Post-Mortem-Link.

Häufige Datenpipeline-Incidents mit Runbook-Wert: Pipeline fehlgeschlagen (Airflow DAG Failed), Datenqualitätscheck schlägt an (Great Expectations Failure), Tabelle nicht rechtzeitig befüllt (SLA Miss), Quelldaten fehlen (Source Freshness Alert), Datenbank überlastet (high query latency).

Diagnose-Schritte müssen präzise sein: Nicht "Check the logs" sondern "Run: SELECT * FROM airflow.task_instance WHERE dag_id='sales_pipeline' AND execution_date > NOW()-INTERVAL '24h' ORDER BY start_date DESC LIMIT 10". Konkrete Queries, Dashboards-Links, CLI-Befehle.

Post-Mortems schließen den Kreislauf: Nach einem schweren Incident wird dokumentiert, was passierte, warum es passierte (Root Cause, nicht Blame), was kurzfristig getan wurde, und welche systemischen Fixes den Incident in Zukunft verhindern. Blameless Culture: Menschen machen keine Fehler, Systeme erlauben sie.

Runbooks leben im selben Repo wie die Pipeline-Code (docs/runbooks/), sind versioniert, und werden bei jedem Deploy-Review geprüft: "Hat sich etwas geändert, das das Runbook veraltet macht?"`,
          questions: [
            'Was ist die wichtigste Eigenschaft eines guten Runbooks, und warum?',
            'Beschreibe die Struktur eines Runbooks für einen SLA-Miss in einer Datenpipeline.',
            'Was ist eine Blameless Post-Mortem-Kultur, und welchen Effekt hat sie auf die Systemqualität?'
          ]
        },
        en: {
          title: 'Runbooks & Incident Response',
          body: `A runbook is a written guide describing what to do when something goes wrong — before the incident happens. The most important thing about a runbook: it must be executable by someone unfamiliar with the system at 3 AM.

Structure of a data pipeline runbook: Symptom (What does the alert show?), Impact (Who is affected?), Diagnostic steps (Which checks, in which order?), Resolution steps (How do you fix the problem?), Escalation (To whom and when?), Post-mortem link.

Common data pipeline incidents worth documenting in runbooks: pipeline failed (Airflow DAG Failed), data quality check triggered (Great Expectations Failure), table not populated on time (SLA miss), source data missing (Source Freshness Alert), database overloaded (high query latency).

Diagnostic steps must be precise: not "Check the logs" but "Run: SELECT * FROM airflow.task_instance WHERE dag_id='sales_pipeline' AND execution_date > NOW()-INTERVAL '24h' ORDER BY start_date DESC LIMIT 10". Concrete queries, dashboard links, CLI commands.

Post-mortems close the loop: after a serious incident, document what happened, why it happened (root cause, not blame), what was done short-term, and which systemic fixes will prevent the incident in future. Blameless culture: people don't make mistakes, systems allow them.

Runbooks live in the same repo as the pipeline code (docs/runbooks/), are versioned, and checked at every deploy review: "Has anything changed that makes the runbook outdated?"`,
          questions: [
            'What is the most important quality of a good runbook, and why?',
            'Describe the structure of a runbook for an SLA miss in a data pipeline.',
            'What is a blameless post-mortem culture, and what effect does it have on system quality?'
          ]
        }
      },
      {
        id: 'data-governance-frameworks',
        de: {
          title: 'Data Governance Frameworks',
          body: `Data Governance ist der organisatorische Rahmen, der sicherstellt, dass Daten vertrauenswürdig, zugänglich, konsistent und compliant sind. Ohne Governance: Silos, widersprüchliche Definitionen, Compliance-Risiken, Vertrauensverlust in Daten.

Kernkomponenten: Data Ownership (Wer ist verantwortlich für welche Daten?), Data Stewardship (Wer pflegt Qualität und Dokumentation?), Access Control (Wer darf welche Daten sehen?), Data Quality (Wie wird Qualität gemessen und sichergestellt?), Compliance (GDPR, CCPA, Branchenregulierung).

Data Owner vs. Data Steward: Der Data Owner ist typischerweise eine Business-Rolle – verantwortlich für die strategische Nutzung der Daten. Der Data Steward ist eine technische oder analytische Rolle – verantwortlich für Qualität, Dokumentation und Klassifizierung. Beide Rollen sind nötig; eine Person kann nicht beides sein.

Data Classification: Daten werden nach Sensitivity klassifiziert: Public, Internal, Confidential, Restricted (PII, Health, Financial). Die Klassifikation steuert Zugriffskontrollen, Retentionsregeln, Verschlüsselungsanforderungen und Audit-Logging.

GDPR-relevante technische Maßnahmen: Right to be Forgotten → Soft-Delete mit Purge-Mechanismus. Data Minimization → nur notwendige Felder persistieren. Purpose Limitation → Daten nur für dokumentierten Zweck verwenden. Data Lineage → nachweisen können, woher PII-Daten kommen und wohin sie fließen.

Federated Governance (Data Mesh): In einem Data Mesh gibt es keine zentrale Governance-Gruppe. Stattdessen: Zentrales Self-Serve-Platform-Team setzt Standards; Domain-Teams setzen sie in ihren Data Products um. Governance wird durch Tooling (Schema Registry, Data Catalog) erzwungen, nicht durch Bürokratie.`,
          questions: [
            'Was ist der Unterschied zwischen einem Data Owner und einem Data Steward?',
            'Erkläre die vier Datenschutz-Prinzipien der DSGVO, die direkte technische Konsequenzen für Data Engineers haben.',
            'Wie unterscheidet sich Federated Governance im Data Mesh von klassischer zentralisierter Governance?'
          ]
        },
        en: {
          title: 'Data Governance Frameworks',
          body: `Data governance is the organizational framework that ensures data is trustworthy, accessible, consistent, and compliant. Without governance: silos, contradictory definitions, compliance risks, and loss of trust in data.

Core components: Data Ownership (who is responsible for which data?), Data Stewardship (who maintains quality and documentation?), Access Control (who may see which data?), Data Quality (how is quality measured and ensured?), Compliance (GDPR, CCPA, industry regulation).

Data Owner vs. Data Steward: the Data Owner is typically a business role — responsible for the strategic use of data. The Data Steward is a technical or analytical role — responsible for quality, documentation, and classification. Both roles are necessary; one person cannot be both.

Data Classification: data is classified by sensitivity: Public, Internal, Confidential, Restricted (PII, Health, Financial). Classification governs access controls, retention rules, encryption requirements, and audit logging.

GDPR-relevant technical measures: Right to be Forgotten → soft-delete with purge mechanism. Data Minimization → persist only necessary fields. Purpose Limitation → use data only for the documented purpose. Data Lineage → be able to prove where PII data comes from and where it flows.

Federated Governance (Data Mesh): in a Data Mesh there is no central governance group. Instead: a central self-serve platform team sets standards; domain teams implement them in their data products. Governance is enforced through tooling (Schema Registry, Data Catalog), not bureaucracy.`,
          questions: [
            'What is the difference between a Data Owner and a Data Steward?',
            'Explain four GDPR privacy principles that have direct technical consequences for data engineers.',
            'How does federated governance in Data Mesh differ from classical centralized governance?'
          ]
        }
      }
    ]
  }
]
};

// ── Boot ─────────────────────────────────────────────────────────
function boot() {
  applyI18n();
  renderHome();
  showScreen('home');
}

boot();
