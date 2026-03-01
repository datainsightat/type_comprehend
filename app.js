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

  // questions
  questionsTitle: $('questions-title'),
  questionsIntro: $('questions-intro'),
  questionsList:  $('questions-list'),
  btnNext:        $('btn-next-topic'),
};

// ── i18n strings ────────────────────────────────────────────────
const i18n = {
  de: {
    homeTitle:       'KI-Curriculum',
    homeSubtitle:    'Wähle eine Kategorie und starte dein Typing-Training.',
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
  },
  en: {
    homeTitle:       'AI Curriculum',
    homeSubtitle:    'Choose a category and start your typing practice.',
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
  state.currentIdx = idx;
  state.typed      = '';
  state.startTime  = null;
  state.finished   = false;
  state.score      = null;

  clearInterval(state.timerHandle);
  state.timerHandle = null;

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

  renderTextDisplay('');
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

  const accuracy  = totalTyped > 0 ? Math.round((correct / totalTyped) * 100) : 100;
  const elapsed   = state.startTime ? (Date.now() - state.startTime) / 60000 : 0;
  const wpm       = elapsed > 0 ? Math.round((totalTyped / 5) / elapsed) : 0;
  const seconds   = state.startTime ? Math.round((Date.now() - state.startTime) / 1000) : 0;
  const progress_ = Math.round((totalTyped / expected.length) * 100);

  return { wpm, accuracy, seconds, progress: progress_ };
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ── Input handler ────────────────────────────────────────────────
function onInput(e) {
  if (state.finished) {
    els.typingInput.value = state.typed;
    return;
  }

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

  renderTextDisplay(typed);
  updateLiveStats(typed);

  if (typed.length === expected.length) {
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
  updateProgressBar();

  setTimeout(() => showScoreCard(st, isNewBest), 600);
}

function showScoreCard(st, isNewBest) {
  els.scoreTitle.textContent    = t('scoreTitle');
  els.scoreWpm.textContent      = st.wpm;
  els.scoreAcc.textContent      = st.accuracy + '%';
  els.scoreTime.textContent     = formatTime(st.seconds);
  els.bestScoreNote.textContent = isNewBest ? t('newBest') : '';

  const labels = t('scoreLabels');
  $('score-wpm-label').textContent = labels[0];
  $('score-acc-label').textContent = labels[1];
  $('score-time-label').textContent = labels[2];

  showScreen('score');
  setTimeout(() => showQuestionsScreen(), 2000);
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
