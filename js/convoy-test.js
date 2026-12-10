(() => {
  'use strict';

  const api = 'https://api.neocrime-group.com/convoy-test';
  const english = document.documentElement.lang === 'en';
  const translate = (uk, en) => english ? en : uk;
  const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const $ = (selector) => document.querySelector(selector);

  const rulesView = $('#rules-view');
  const testView = $('#test-view');
  const gate = $('#convoy-login');
  const status = $('#convoy-status');
  const retry = $('#convoy-retry');
  const form = $('#convoy-test');
  const identity = $('#convoy-identity');
  const stage = $('#convoy-questions');
  const segsBox = $('#convoy-segments');
  const counter = $('#convoy-counter');
  const hint = $('#convoy-hint');
  const prevBtn = $('#convoy-prev');
  const nextBtn = $('#convoy-next');
  const submitBtn = $('#convoy-submit');
  const doneBox = $('#convoy-done');
  const heroTitle = $('#hero-title');
  const accBox = $('#convoy-account');
  const accIn = $('#convoy-account-in');
  const accOut = $('#convoy-account-out');
  const accAvatar = $('#convoy-avatar');
  const accName = $('#convoy-account-name');
  const accId = $('#convoy-account-id');
  const accLogout = $('#convoy-logout');
  const accMsg = $('#convoy-account-msg');
  const TOKEN_KEY = 'neocrime_apply_token';
  const SESSION_API = 'https://api.neocrime-group.com/apply';
  if (!rulesView || !testView || !form) return;

  const text = {
    loading: translate('Перевіряємо обліковий запис Discord…', 'Checking your Discord account…'),
    loadFail: translate('Не вдалося завантажити тест. Спробуй ще раз.', 'The test could not be loaded. Try again.'),
    saving: translate('Записуємо відповіді…', 'Saving your answers…'),
    submitFail: translate('Не вдалося підтвердити відправлення. Натисни «Повторити відправлення».', 'Could not confirm submission. Select “Retry submission”.'),
    stale: translate('Онови сторінку та відкрий тест знову.', 'Refresh the page and reopen the test.'),
    retrySubmit: translate('Повторити відправлення', 'Retry submission'),
    send: translate('Надіслати відповіді', 'Submit answers'),
    resume: translate('Продовжити тест', 'Resume test'),
    finished: translate('Тест пройдено', 'Test completed'),
    start: translate('Пройти тестування', 'Take the test'),
    logoutFail: translate('Не вдалося вийти. Спробуй ще раз.', 'Could not sign out. Try again.'),
    question: translate('Питання ', 'Question '),
    unanswered: translate('Без відповіді: ', 'Unanswered: '),
    answered: translate('Відповідей: ', 'Answered: ')
  };

  let token = null;
  let quiz = null;
  let answers = [];
  let current = 0;
  let submission = null;
  let locked = false;
  let sending = false;
  let loading = false;
  let done = false;

  const total = () => quiz ? quiz.questions.length : 0;

  /* ---------- допоміжне ---------- */

  const ARROW = '<svg class="cv-arrow cv-arrow-fwd" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="shaft" d="M4 12h15"/><path class="head" d="M13 6l6 6-6 6"/></svg>';

  function addArrow(button) {
    if (button && !button.querySelector('.cv-arrow')) button.insertAdjacentHTML('beforeend', ARROW);
  }
  document.querySelectorAll('.btn-hero:not(.no-arrow)').forEach(addArrow);

  function readToken() {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  }

  function apiRequest(path, options = {}) {
    return fetch(api + path + (english ? '?lang=en' : ''), {
      ...options,
      headers: { ...options.headers, Authorization: 'Bearer ' + token }
    });
  }

  function newAttemptId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  }

  function setStatus(message, kind, withRetry) {
    status.textContent = message || '';
    status.className = 'cv-status' + (message && kind ? ' is-' + kind : '');
    retry.hidden = !(message && withRetry);
  }

  function setStartLabels(label) {
    document.querySelectorAll('[data-convoy-start] .cv-label').forEach((el) => {
      el.textContent = label;
    });
  }

  function refreshStartLabels() {
    if (done) setStartLabels(text.finished);
    else if (quiz && answers.some((a) => a !== null)) setStartLabels(text.resume);
  }

  /* ---------- перемикання «правила ⇄ тест» ---------- */

  function revealView(el) {
    el.hidden = false;
    el.classList.add('is-entering');
    setTimeout(() => el.classList.remove('is-entering'), 750);
  }

  function showView(name) {
    const toTest = name === 'test';
    const from = toTest ? rulesView : testView;
    const to = toTest ? testView : rulesView;
    document.body.classList.toggle('test-mode', toTest);
    if (heroTitle) heroTitle.textContent = toTest ? heroTitle.dataset.test : heroTitle.dataset.rules;
    if (!from.hidden) {
      from.classList.add('is-leaving');
      setTimeout(() => {
        from.hidden = true;
        from.classList.remove('is-leaving');
        revealView(to);
      }, REDUCED ? 0 : 240);
    } else if (to.hidden) {
      revealView(to);
    }
    window.scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' });
  }

  const backBar = testView.querySelector('.cv-bar [data-convoy-back]');

  function pane(name) {
    if (backBar) backBar.hidden = name === 'form' || name === 'done';
    gate.hidden = name !== 'gate';
    form.hidden = name !== 'form';
    doneBox.hidden = name !== 'done';
    identity.hidden = !quiz || name === 'gate';
  }

  function showGate() {
    pane('gate');
    setStatus('');
    const title = gate.querySelector('h3');
    if (title) title.focus({ preventScroll: true });
  }

  /* ---------- завантаження тесту ---------- */

  function adopt(fresh) {
    const same = quiz && quiz.version === fresh.version && quiz.questions.length === fresh.questions.length;
    quiz = fresh;
    if (!same) {
      answers = fresh.questions.map(() => null);
      current = 0;
      submission = null;
      locked = false;
    }
  }

  async function loadQuiz() {
    if (loading) return;
    token = readToken();
    if (!token) {
      showGate();
      return;
    }
    loading = true;
    pane('none');
    setStatus(text.loading, 'loading');
    try {
      const response = await apiRequest('/questions');
      if (response.status === 401) {
        showGate();
        return;
      }
      if (!response.ok) throw new Error('Failed to load quiz');
      adopt(await response.json());
      identity.querySelector('span').textContent = 'Discord: ' + quiz.username;
      setStatus('');
      buildSegments();
      pane('form');
      renderQuestion('init');
      updateUI();
      stage.querySelector('h3').focus({ preventScroll: true });
    } catch {
      setStatus(text.loadFail, 'error', true);
    } finally {
      loading = false;
    }
  }

  function startTest() {
    showView('test');
    if (done) {
      pane('done');
      return;
    }
    if (quiz && token && readToken() === token) {
      setStatus('');
      pane('form');
      updateUI();
      return;
    }
    loadQuiz();
  }

  /* ---------- відображення ---------- */

  function buildSegments() {
    segsBox.replaceChildren(...quiz.questions.map((_, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cv-seg';
      button.setAttribute('aria-label', text.question + (index + 1));
      button.addEventListener('click', () => go(index));
      return button;
    }));
  }

  function renderQuestion(direction) {
    const item = quiz.questions[current];
    const card = document.createElement('div');
    card.className = 'cv-q' + (direction ? ' from-' + direction : '');

    const title = document.createElement('h3');
    title.id = 'convoy-question-title';
    title.tabIndex = -1;
    title.textContent = item.question;

    const group = document.createElement('div');
    group.className = 'cv-options';
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-labelledby', title.id);

    item.options.forEach((label, index) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'cv-option';
      option.setAttribute('role', 'radio');
      option.style.setProperty('--i', String(index));
      const selected = answers[current] === index;
      option.classList.toggle('is-selected', selected);
      option.setAttribute('aria-checked', String(selected));
      option.disabled = locked;

      const key = document.createElement('span');
      key.className = 'cv-key';
      key.textContent = String.fromCharCode(65 + index);
      const body = document.createElement('span');
      body.className = 'cv-text';
      body.textContent = label;
      const tick = document.createElement('span');
      tick.className = 'cv-tick';
      tick.setAttribute('aria-hidden', 'true');
      tick.innerHTML = '<i class="fa-solid fa-check"></i>';
      option.append(key, body, tick);
      option.addEventListener('click', () => pick(index));
      group.append(option);
    });

    card.append(title, group);
    stage.replaceChildren(card);
  }

  function updateUI() {
    if (!quiz) return;
    const count = total();
    const last = current === count - 1;
    const missing = [];
    answers.forEach((value, index) => { if (value === null) missing.push(index); });

    counter.innerHTML = '<b>' + (current + 1) + '</b> / ' + count;
    segsBox.querySelectorAll('.cv-seg').forEach((button, index) => {
      button.classList.toggle('is-done', answers[index] !== null);
      button.classList.toggle('is-current', index === current);
      if (index === current) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
      button.disabled = locked;
    });

    prevBtn.disabled = current === 0 || locked;
    nextBtn.hidden = last;
    submitBtn.hidden = !last;
    nextBtn.disabled = answers[current] === null;
    submitBtn.disabled = sending || (!locked && missing.length > 0);

    hint.replaceChildren();
    if (last && missing.length && !locked) {
      hint.append(text.unanswered);
      missing.slice(0, 8).forEach((index) => {
        const jump = document.createElement('button');
        jump.type = 'button';
        jump.textContent = '№' + (index + 1);
        jump.addEventListener('click', () => go(index));
        hint.append(jump);
      });
      if (missing.length > 8) hint.append('…');
    } else {
      hint.append(text.answered + (count - missing.length) + ' / ' + count);
    }
    refreshStartLabels();
  }

  function keepInView() {
    const rect = stage.getBoundingClientRect();
    if (rect.top < 90) {
      window.scrollTo({ top: window.scrollY + rect.top - 110, behavior: REDUCED ? 'auto' : 'smooth' });
    }
  }

  function go(index, direction) {
    if (!quiz || index < 0 || index >= total() || index === current) return;
    const way = direction || (index > current ? 'next' : 'prev');
    current = index;
    renderQuestion(way);
    updateUI();
    stage.querySelector('h3').focus({ preventScroll: true });
    keepInView();
  }

  function pick(index) {
    if (locked || !quiz) return;
    answers[current] = index;
    stage.querySelectorAll('.cv-option').forEach((button, i) => {
      button.classList.toggle('is-selected', i === index);
      button.setAttribute('aria-checked', String(i === index));
    });
    updateUI();
  }

  /* ---------- відправлення ---------- */

  function finish() {
    done = true;
    locked = true;
    setStatus('');
    pane('done');
    setStartLabels(text.finished);
    const title = doneBox.querySelector('h3');
    if (title) title.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' });
  }

  async function submitAnswers(event) {
    event.preventDefault();
    if (sending || !quiz || answers.some((value) => value === null)) return;
    if (!submission) {
      submission = {
        attempt_id: newAttemptId(),
        version: quiz.version,
        answers: answers.slice()
      };
      locked = true;
      stage.querySelectorAll('.cv-option').forEach((button) => { button.disabled = true; });
    }
    sending = true;
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="cv-spin"></span>';
    submitBtn.append(text.send);
    updateUI();
    setStatus(text.saving, 'loading');
    try {
      const response = await apiRequest('/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(submission)
      });
      if (response.status === 401) {
        showGate();
        return;
      }
      if (response.status === 409) {
        setStatus(text.stale, 'error');
        return;
      }
      if (!response.ok) throw new Error('Could not submit quiz');
      finish();
    } catch {
      setStatus(text.submitFail, 'error');
      submitBtn.textContent = text.retrySubmit;
      addArrow(submitBtn);
    } finally {
      sending = false;
      if (!done) {
        submitBtn.disabled = false;
        if (submitBtn.querySelector('.cv-spin')) { submitBtn.textContent = text.send; addArrow(submitBtn); }
      }
      updateUI();
    }
  }

  /* ---------- події ---------- */

  document.querySelectorAll('[data-convoy-start]').forEach((button) => button.addEventListener('click', startTest));
  document.querySelectorAll('[data-convoy-back]').forEach((button) => button.addEventListener('click', () => showView('rules')));
  $('#convoy-recheck').addEventListener('click', () => {
    token = readToken();
    if (!token) {
      setStatus(translate('Входу ще не знайдено. Увійди через Discord і натисни ще раз.', 'No sign-in found yet. Sign in with Discord and try again.'), 'error');
      return;
    }
    setStatus('');
    loadQuiz();
  });
  retry.addEventListener('click', loadQuiz);
  prevBtn.addEventListener('click', () => go(current - 1, 'prev'));
  nextBtn.addEventListener('click', () => go(current + 1, 'next'));
  form.addEventListener('submit', submitAnswers);

  document.addEventListener('keydown', (event) => {
    if (testView.hidden || form.hidden || locked || !quiz) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName || '')) return;
    const options = stage.querySelectorAll('.cv-option').length;
    let index = -1;
    if (/^[1-9]$/.test(event.key)) index = Number(event.key) - 1;
    else if (/^[a-i]$/i.test(event.key)) index = event.key.toLowerCase().charCodeAt(0) - 97;
    if (index >= 0 && index < options) {
      event.preventDefault();
      pick(index);
    } else if (event.key === 'ArrowRight' && answers[current] !== null && current < total() - 1) {
      go(current + 1, 'next');
    } else if (event.key === 'ArrowLeft' && current > 0) {
      go(current - 1, 'prev');
    }
  });

  /* ---------- активний Discord-профіль (як на сторінці заявки) ---------- */

  let accToken;
  let accRequest = 0;

  function showAccount(state, session) {
    if (!accBox) return;
    accBox.hidden = state === 'none';
    accIn.hidden = state !== 'in';
    accOut.hidden = state !== 'out';
    accMsg.hidden = true;
    if (state === 'in') {
      if (session.avatar_url) accAvatar.src = session.avatar_url;
      else accAvatar.removeAttribute('src');
      accName.textContent = session.username || 'Discord';
      accId.textContent = session.discord_id ? 'ID: ' + session.discord_id : '';
    }
  }

  function resetState() {
    quiz = null;
    answers = [];
    current = 0;
    submission = null;
    locked = false;
    done = false;
    token = null;
    stage.replaceChildren();
    segsBox.replaceChildren();
    identity.hidden = true;
    setStartLabels(text.start);
  }

  async function refreshAccount() {
    if (!accBox) return;
    const saved = readToken();
    if (accToken !== saved) {
      resetState();
      if (!testView.hidden) {
        pane('none');
        token = saved;
        if (saved) loadQuiz(); else showGate();
      }
    }
    accToken = saved;
    if (!saved) {
      showAccount('out');
      return;
    }
    const id = ++accRequest;
    try {
      const response = await fetch(SESSION_API + '/session?token=' + encodeURIComponent(saved));
      const data = await response.json().catch(() => ({}));
      if (id !== accRequest) return;
      if (!response.ok || data.status !== 'success') {
        try { localStorage.removeItem(TOKEN_KEY); } catch {}
        accToken = null;
        resetState();
        showAccount('out');
        return;
      }
      showAccount('in', data);
    } catch {
      if (id === accRequest && accIn.hidden) showAccount('none');
    }
  }

  if (accLogout) {
    accLogout.addEventListener('click', async () => {
      const saved = readToken();
      accLogout.disabled = true;
      accMsg.hidden = true;
      try {
        if (saved) {
          const response = await fetch(SESSION_API + '/logout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: saved })
          });
          if (!response.ok) throw new Error('Logout failed');
        }
        try { localStorage.removeItem(TOKEN_KEY); } catch {}
        accToken = null;
        accRequest++;
        resetState();
        showAccount('out');
      } catch {
        accMsg.textContent = text.logoutFail;
        accMsg.hidden = false;
      } finally {
        accLogout.disabled = false;
      }
    });
    // повернувся з вкладки входу / змінив акаунт в іншій вкладці
    window.addEventListener('storage', (event) => {
      if (event.key === TOKEN_KEY || event.key === null) refreshAccount();
    });
    window.addEventListener('focus', () => { if (readToken() !== accToken) refreshAccount(); });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && readToken() !== accToken) refreshAccount();
    });
    refreshAccount();
  }

  /* ---------- spotlight + ripple (як в index.html) ---------- */

  const SPOT = '.btn-hero,.rule-card,.cv-cta,.cv-option';
  document.addEventListener('pointermove', (event) => {
    const el = event.target.closest && event.target.closest(SPOT);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', (event.clientX - rect.left) + 'px');
    el.style.setProperty('--my', (event.clientY - rect.top) + 'px');
  }, { passive: true });

  document.addEventListener('pointerdown', (event) => {
    const button = event.target.closest && event.target.closest('.btn-hero');
    if (!button || button.disabled) return;
    const rect = button.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 2.2;
    const ripple = document.createElement('span');
    ripple.className = 'btn-ripple';
    ripple.style.cssText = 'width:' + size + 'px;height:' + size + 'px;left:' + (event.clientX - rect.left - size / 2) + 'px;top:' + (event.clientY - rect.top - size / 2) + 'px';
    button.appendChild(ripple);
    setTimeout(() => ripple.remove(), 700);
  });
})();
