(() => {
  const api = 'https://api.neocrime-group.com/convoy-test';
  const english = document.documentElement.lang === 'en';
  const translate = (uk, en) => english ? en : uk;
  const start = document.querySelector('#convoy-start');
  const login = document.querySelector('#convoy-login');
  const status = document.querySelector('#convoy-status');
  const form = document.querySelector('#convoy-test');
  const identity = document.querySelector('#convoy-identity');
  const nickname = document.querySelector('#convoy-nickname');
  const questions = document.querySelector('#convoy-questions');
  const submit = form.querySelector('button[type="submit"]');
  let token;
  let quiz;
  let submission;

  function showLogin() {
    login.hidden = false;
    status.textContent = translate('Увійди через Discord на сторінці заявки й повернися сюди.', 'Sign in with Discord on the application page, then return here.');
  }

  function apiRequest(path, options = {}) {
    return fetch(api + path + (english ? '?lang=en' : ''), {
      ...options,
      headers: { ...options.headers, Authorization: 'Bearer ' + token }
    });
  }

  function renderQuestion(item, index) {
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = (index + 1) + '. ' + item.question;
    fieldset.append(legend);
    item.options.forEach((option, choice) => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'question-' + index;
      input.value = String(choice);
      input.required = true;
      label.append(input, document.createTextNode(option));
      fieldset.append(label);
    });
    return fieldset;
  }

  start.addEventListener('click', async () => {
    try {
      token = localStorage.getItem('neocrime_apply_token');
    } catch {
      token = null;
    }
    if (!token) {
      showLogin();
      return;
    }
    start.disabled = true;
    login.hidden = true;
    status.textContent = translate('Перевіряємо обліковий запис Discord…', 'Checking your Discord account…');
    try {
      const response = await apiRequest('/questions');
      if (response.status === 401) {
        showLogin();
        return;
      }
      if (!response.ok) throw new Error('Failed to load quiz');
      quiz = await response.json();
      questions.replaceChildren(...quiz.questions.map(renderQuestion));
      identity.textContent = 'Discord: ' + quiz.username;
      status.textContent = '';
      form.hidden = false;
      start.hidden = true;
      nickname.focus();
    } catch {
      status.textContent = translate('Не вдалося завантажити тест. Спробуй ще раз.', 'The test could not be loaded. Try again.');
    } finally {
      start.disabled = false;
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!submission) {
      if (!nickname.value.trim()) {
        status.textContent = translate('Вкажи свій ігровий нікнейм.', 'Enter your in-game nickname.');
        nickname.focus();
        return;
      }
      const fields = new FormData(form);
      submission = {
        attempt_id: crypto.randomUUID(),
        version: quiz.version,
        nickname: nickname.value.trim(),
        answers: quiz.questions.map((_, index) => Number(fields.get('question-' + index)))
      };
      nickname.readOnly = true;
      questions.querySelectorAll('fieldset').forEach(fieldset => {
        fieldset.disabled = true;
      });
    }
    submit.disabled = true;
    status.textContent = translate('Записуємо відповіді…', 'Saving your answers…');
    try {
      const response = await apiRequest('/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(submission)
      });
      if (response.status === 401) {
        showLogin();
        return;
      }
      if (response.status === 409) {
        status.textContent = translate('Онови сторінку та відкрий тест знову.', 'Refresh the page and reopen the test.');
        return;
      }
      if (!response.ok) throw new Error('Could not submit quiz');
      form.hidden = true;
      status.textContent = translate('Відповіді записано.', 'Your answers have been recorded.');
      status.focus();
    } catch {
      status.textContent = translate('Не вдалося підтвердити відправлення. Натисни «Повторити відправлення».', 'Could not confirm submission. Select “Retry submission”.');
      submit.textContent = translate('Повторити відправлення', 'Retry submission');
    } finally {
      submit.disabled = false;
    }
  });
})();
