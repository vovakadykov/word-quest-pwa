(function () {
  const Store = window.WQStore;
  const Trainer = window.WQTrainer;

  let state = Store.loadState();
  let currentDeckId = null;
  let session = null;
  let selectedAvatar = '🦁';
  let onboardingAvatar = '🦁';
  let pendingIncomingDeck = null;
  let pendingPinCallback = null;
  let parentModeActive = false;
  let childSelectedAvatar = '🦁';
  let calYear = new Date().getFullYear();
  let calMonth = new Date().getMonth();

  function speakWord(text) {
    Trainer.speak(text, {
      voiceName: state.voiceName || '',
      rate: typeof state.speechRate === 'number' ? state.speechRate : 0.9
    });
  }

  // Letters stage state
  let letterTarget = '';
  let letterChars = [];
  let letterAnswer = [];

  const $ = (id) => document.getElementById(id);

  function getActiveProfile() {
    if (!state.profiles || state.profiles.length === 0) return null;
    return state.profiles.find((p) => p.id === state.activeProfileId) || state.profiles[0];
  }

  function getDeck(deckId) {
    const profile = getActiveProfile();
    if (!profile) return null;
    return profile.decks.find((d) => d.id === deckId) || null;
  }

  function save() {
    Store.saveState(state);
    renderHeader();
  }

  // Navigation
  function showView(viewId) {
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    $(viewId).classList.add('active');
    const hideHeader = viewId === 'view-trainer' || viewId === 'view-onboarding';
    $('main-header').classList.toggle('hidden', hideHeader);
  }

  // Header
  function renderHeader() {
    const profile = getActiveProfile();
    if (!profile) return;
    Store.checkDailyStreak(profile);
    $('profile-avatar').textContent = profile.avatar;
    $('profile-name').textContent = profile.name;
    $('header-stars').textContent = profile.stars || 0;
    $('header-streak').textContent = profile.dailyStreak || 0;
  }

  // Install Banner (show on iOS Safari when not standalone)
  function checkInstallBanner() {
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    if (!isStandalone && !state.installDismissed && isIOS) {
      $('ios-install-banner').classList.remove('hidden');
    }
  }

  // Home View
  function renderHome() {
    $('parent-mode-banner').classList.toggle('hidden', !parentModeActive);
    $('new-deck-btn').classList.toggle('hidden', !parentModeActive);
    $('import-btn').classList.toggle('hidden', !parentModeActive);
    $('empty-new-deck-btn').classList.toggle('hidden', !parentModeActive);
    const profile = getActiveProfile();
    if (!profile) {
      showView('view-onboarding');
      return;
    }

    Store.checkDailyStreak(profile);
    const doneToday = Store.isDoneToday(profile);
    const streakDays = profile.dailyStreak || 0;
    const streakBanner = $('streak-banner');
    streakBanner.classList.toggle('done-today', doneToday);
    const freezeInfo = (profile.streakFreezes || 0) > 0 ? ` • ❄️ ${profile.streakFreezes}` : '';
    $('streak-title').textContent = `Ударный режим: ${streakDays} ${pluralDays(streakDays)}${freezeInfo}`;
    $('streak-sub').textContent = doneToday
      ? 'Сегодняшняя цель выполнена! Нажми, чтобы открыть календарь'
      : 'Пройди тренировку сегодня! Нажми для календаря и заморозок';

    // Train all decks button
    const totalWords = profile.decks.reduce((acc, d) => acc + d.words.length, 0);
    const trainAllBtn = $('train-all-btn');
    if (totalWords > 0) {
      trainAllBtn.classList.remove('hidden');
      $('train-all-count').textContent = `${totalWords} ${pluralWords(totalWords)}`;
    } else {
      trainAllBtn.classList.add('hidden');
    }

    const list = $('decks-list');
    const empty = $('empty-decks');
    list.innerHTML = '';

    if (profile.decks.length === 0) {
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');

    profile.decks.forEach((deck) => {
      const total = deck.words.length;
      const mastered = deck.words.filter((w) => w.mastered).length;
      const pct = total > 0 ? Math.round((mastered / total) * 100) : 0;

      const card = document.createElement('div');
      card.className = 'deck-card';
      card.innerHTML = `
        <div class="deck-card-top">
          <div>
            <h3 class="deck-card-title">${escapeHtml(deck.title)}</h3>
            <div class="deck-card-meta">${total} ${pluralWords(total)} • выучено ${mastered}</div>
          </div>
          <button class="btn btn-ghost btn-sm share-btn" type="button" aria-label="Поделиться">📤</button>
        </div>
        <div class="deck-progress-bar">
          <div class="deck-progress-fill" style="width: ${pct}%"></div>
        </div>
        <div class="deck-card-actions">
          <button class="btn btn-primary btn-play" type="button" ${total === 0 ? 'disabled' : ''}>▶ Учить</button>
          <button class="btn btn-ghost btn-edit" type="button">${parentModeActive ? '✏️ Слова' : '📖 Слова'}</button>
        </div>
      `;

      card.querySelector('.btn-play').addEventListener('click', () => startTraining(deck.id));
      card.querySelector('.btn-edit').addEventListener('click', () => openDeckEditor(deck.id));
      card.querySelector('.share-btn').addEventListener('click', () => openShareModal(deck));
      list.appendChild(card);
    });
  }

  // Deck Editor View
  function openDeckEditor(deckId) {
    currentDeckId = deckId;
    const deck = getDeck(deckId);
    if (!deck) return;
    const titleInput = $('deck-title-input');
    titleInput.value = deck.title;
    titleInput.readOnly = !parentModeActive;
    $('add-word-card').classList.toggle('hidden', !parentModeActive);
    $('delete-deck-btn').classList.toggle('hidden', !parentModeActive);
    renderDeckWords();
    showView('view-deck');
  }

  function renderDeckWords() {
    const deck = getDeck(currentDeckId);
    if (!deck) return;
    const list = $('words-list');
    list.innerHTML = '';
    $('words-count-label').textContent = `Слова (${deck.words.length})`;
    $('start-from-editor-btn').disabled = deck.words.length === 0;

    deck.words.forEach((word) => {
      const row = document.createElement('div');
      row.className = 'word-row';
      row.innerHTML = `
        <button class="icon-btn speak-word-btn" type="button" aria-label="Послушать">🔊</button>
        <div class="word-info">
          <div class="word-en">${escapeHtml(word.en)}</div>
          <div class="word-ru">${escapeHtml(word.ru)}</div>
        </div>
        <span class="word-mastery ${word.mastered ? 'mastered' : ''}">
          ${word.mastered ? '★ Выучено' : 'В процессе'}
        </span>
        ${parentModeActive ? '<button class="icon-btn del-word-btn" type="button" aria-label="Удалить">✕</button>' : ''}
      `;

      row.querySelector('.speak-word-btn').addEventListener('click', () => speakWord(word.en));
      const delBtn = row.querySelector('.del-word-btn');
      if (delBtn) {
        delBtn.addEventListener('click', () => {
          deck.words = deck.words.filter((w) => w.id !== word.id);
          save();
          renderDeckWords();
        });
      }
      list.appendChild(row);
    });
  }

  function createNewDeck() {
    const profile = getActiveProfile();
    if (!profile) return;
    const num = profile.decks.length + 1;
    const deck = {
      id: Store.uid(),
      title: `Набор ${num}`,
      createdAt: Date.now(),
      words: []
    };
    profile.decks.unshift(deck);
    save();
    openDeckEditor(deck.id);
    setTimeout(() => $('word-en-input').focus(), 100);
  }

  // Trainer Flow
  function startTraining(deckId) {
    const deck = getDeck(deckId);
    if (!deck || deck.words.length === 0) return;
    currentDeckId = deckId;
    beginSessionWithDeck(deck);
  }

  function startAllDecksTraining() {
    const profile = getActiveProfile();
    if (!profile) return;
    const allWords = [];
    profile.decks.forEach((d) => {
      d.words.forEach((w) => allWords.push(w));
    });
    if (allWords.length === 0) return;
    currentDeckId = '__all__';
    beginSessionWithDeck({
      id: '__all__',
      title: 'Все наборы',
      words: allWords
    });
  }

  function beginSessionWithDeck(deck) {
    session = Trainer.createSession(deck);
    session.combo = 0;
    $('exercise-card').classList.remove('hidden');
    $('trainer-complete').classList.add('hidden');
    showView('view-trainer');
    nextExercise();
  }

  function nextExercise() {
    if (!session) return;
    if (session.queue.length === 0) {
      finishSession();
      return;
    }

    session.locked = false;
    session.current = session.queue.shift();
    $('feedback-banner').classList.add('hidden');
    $('feedback-banner').classList.remove('correct', 'wrong');

    updateTrainerProgress();
    renderCurrentStage();
  }

  function updateTrainerProgress() {
    const remaining = session.locked ? session.queue.length : session.queue.length + 1;
    const total = session.completedSteps + remaining;
    const pct = total > 0 ? Math.round((session.completedSteps / total) * 100) : 0;
    $('trainer-progress-fill').style.width = `${pct}%`;
    $('trainer-progress-text').textContent = `${session.completedSteps} / ${total}`;
    $('trainer-streak').textContent = `🔥 ${session.combo || 0}`;
  }

  function renderCurrentStage() {
    const { word, stage } = session.current;
    const totalStages = session.skipSpeaking ? 3 : 4;
    $('stage-choice').classList.add('hidden');
    $('stage-letters').classList.add('hidden');
    $('stage-type').classList.add('hidden');
    $('stage-speak').classList.add('hidden');

    if (stage === 1) {
      $('stage-badge').textContent = `Этап 1 из ${totalStages} • Выбери перевод`;
      $('prompt-main').textContent = word.en;
      $('prompt-sub').textContent = 'Выбери правильный перевод';
      $('stage-choice').classList.remove('hidden');
      speakWord(word.en);
      renderChoiceStage(word);
    } else if (stage === 2) {
      $('stage-badge').textContent = `Этап 2 из ${totalStages} • Собери слово`;
      $('prompt-main').textContent = word.ru;
      $('prompt-sub').textContent = 'Нажимай на буквы по порядку';
      $('stage-letters').classList.remove('hidden');
      speakWord(word.en);
      renderLettersStage(word);
    } else if (stage === 3) {
      $('stage-badge').textContent = `Этап 3 из ${totalStages} • Напиши сам`;
      $('prompt-main').textContent = word.ru;
      $('prompt-sub').textContent = 'Напиши перевод по-английски';
      $('stage-type').classList.remove('hidden');
      speakWord(word.en);
      const input = $('type-input');
      input.value = '';
      input.disabled = false;
      setTimeout(() => input.focus(), 80);
    } else {
      $('stage-badge').textContent = 'Этап 4 из 4 • Скажи по-английски';
      $('prompt-main').textContent = word.ru;
      $('prompt-sub').textContent = 'Нажми на микрофон и произнеси слово';
      $('stage-speak').classList.remove('hidden');
      $('mic-btn').classList.remove('listening');
      $('mic-btn-label').textContent = Trainer.supportsSpeechRecognition()
        ? 'Нажми и скажи'
        : 'Микрофон не поддерживается здесь';
      $('mic-heard').textContent = '';
    }
  }

  function renderChoiceStage(word) {
    const grid = $('choice-options');
    grid.innerHTML = '';
    const options = Trainer.buildChoiceOptions(word, session.deck.words, Store.FALLBACK_TRANSLATIONS);
    options.forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-btn';
      btn.textContent = opt;
      btn.addEventListener('click', () => {
        if (session.locked) return;
        const isCorrect = opt.toLowerCase() === word.ru.toLowerCase();
        btn.classList.add(isCorrect ? 'correct' : 'wrong');
        if (!isCorrect) {
          Array.from(grid.children).forEach((child) => {
            if (child.textContent.toLowerCase() === word.ru.toLowerCase()) {
              child.classList.add('correct');
            }
          });
        }
        handleAnswer(isCorrect, word.ru);
      });
      grid.appendChild(btn);
    });
  }

  function renderLettersStage(word) {
    letterTarget = word.en.trim().replace(/\s+/g, ' ');
    const nonSpace = [];
    for (let i = 0; i < letterTarget.length; i++) {
      if (letterTarget[i] !== ' ') {
        nonSpace.push({ char: letterTarget[i], id: i, used: false });
      }
    }
    letterChars = Trainer.shuffle(nonSpace);
    letterAnswer = [];
    for (let i = 0; i < letterTarget.length; i++) {
      if (letterTarget[i] === ' ') {
        letterAnswer.push({ space: true });
      } else {
        letterAnswer.push(null);
      }
    }
    drawLettersUI();
  }

  function drawLettersUI() {
    const slotsEl = $('letter-slots');
    const bankEl = $('letter-bank');
    slotsEl.innerHTML = '';
    bankEl.innerHTML = '';

    letterAnswer.forEach((slot, idx) => {
      if (slot && slot.space) {
        const sp = document.createElement('div');
        sp.className = 'letter-slot space-slot';
        slotsEl.appendChild(sp);
        return;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'letter-slot';
      btn.textContent = slot ? slot.char : '';
      if (slot) {
        btn.addEventListener('click', () => {
          if (session.locked) return;
          letterChars[slot.bankIndex].used = false;
          letterAnswer[idx] = null;
          drawLettersUI();
        });
      }
      slotsEl.appendChild(btn);
    });

    letterChars.forEach((item, bankIndex) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `letter-tile ${item.used ? 'used' : ''}`;
      btn.textContent = item.char;
      btn.addEventListener('click', () => {
        if (session.locked || item.used) return;
        const emptyIdx = letterAnswer.findIndex((s) => s === null);
        if (emptyIdx === -1) return;
        item.used = true;
        letterAnswer[emptyIdx] = { char: item.char, bankIndex };
        drawLettersUI();

        if (letterAnswer.every((s) => s !== null)) {
          const built = letterAnswer.map((s) => (s.space ? ' ' : s.char)).join('');
          const isCorrect = Trainer.normalizeAnswer(built) === Trainer.normalizeAnswer(letterTarget);
          handleAnswer(isCorrect, letterTarget);
        }
      });
      bankEl.appendChild(btn);
    });
  }

  function handleAnswer(isCorrect, correctText) {
    session.locked = true;
    session.attempts++;
    const profile = getActiveProfile();
    const { word, stage } = session.current;

    const banner = $('feedback-banner');
    const textEl = $('feedback-text');
    banner.classList.remove('hidden', 'correct', 'wrong');

    if (isCorrect) {
      session.correctAttempts++;
      session.completedSteps++;
      session.earnedStars++;
      session.combo = (session.combo || 0) + 1;
      profile.stars = (profile.stars || 0) + 1;
      Trainer.playTone('success');

      const maxStage = session.skipSpeaking ? 3 : 4;
      if (stage < maxStage) {
        const insertAt = Math.min(session.queue.length, 2);
        session.queue.splice(insertAt, 0, { word, stage: stage + 1 });
        textEl.textContent = '✨ Верно! +1 ⭐';
      } else {
        word.mastered = true;
        textEl.textContent = '🌟 Отлично! Слово выучено! +1 ⭐';
      }
      banner.classList.add('correct');
    } else {
      session.combo = 0;
      Trainer.playTone('wrong');
      speakWord(word.en);
      const insertAt = Math.min(session.queue.length, 2);
      session.queue.splice(insertAt, 0, { word, stage });
      textEl.textContent = `Правильно: «${correctText}» — повторим чуть позже!`;
      banner.classList.add('wrong');
    }

    save();
    updateTrainerProgress();
  }

  function finishSession() {
    const profile = getActiveProfile();
    const res = profile ? Store.recordDailyStreak(profile) : { streakUpdated: false, freezeAwarded: false };
    save();

    $('exercise-card').classList.add('hidden');
    $('trainer-complete').classList.remove('hidden');
    $('trainer-progress-fill').style.width = '100%';
    const accuracy = session.attempts > 0 ? Math.round((session.correctAttempts / session.attempts) * 100) : 100;
    $('complete-stars').textContent = `+${session.earnedStars}`;
    $('complete-accuracy').textContent = `${accuracy}%`;
    let summary = `Набор «${session.deck.title}» пройден!`;
    if (res.streakUpdated) {
      summary += ` 🔥 Ударный режим: ${profile.dailyStreak} ${pluralDays(profile.dailyStreak)}!`;
    }
    if (res.freezeAwarded) {
      summary += ' ❄️ Получена заморозка серии!';
    }
    $('complete-summary').textContent = summary;
    Trainer.launchConfetti($('confetti-canvas'));
    Trainer.playTone('success');
  }

  // Streak Calendar Modal
  function openStreakModal() {
    const now = new Date();
    calYear = now.getFullYear();
    calMonth = now.getMonth();
    renderStreakCalendar();
    $('modal-streak').classList.remove('hidden');
  }

  function renderStreakCalendar() {
    const profile = getActiveProfile();
    if (!profile) return;
    Store.checkDailyStreak(profile);
    $('modal-streak-days').textContent = profile.dailyStreak || 0;
    $('modal-freeze-count').textContent = profile.streakFreezes || 0;

    const months = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
    $('cal-month-label').textContent = `${months[calMonth]} ${calYear}`;

    const grid = $('streak-calendar-grid');
    grid.innerHTML = '';

    const firstDay = new Date(calYear, calMonth, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Mon=0 .. Sun=6
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const todayStr = Store.getLocalDateStr(0);
    const activeSet = new Set(profile.activeDates || []);
    const frozenSet = new Set(profile.frozenDates || []);

    for (let i = 0; i < startOffset; i++) {
      const empty = document.createElement('div');
      empty.className = 'cal-day empty';
      grid.appendChild(empty);
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const cell = document.createElement('div');
      cell.className = 'cal-day';
      if (ds === todayStr) cell.classList.add('today');
      if (activeSet.has(ds)) {
        cell.classList.add('active-day');
        cell.textContent = '🔥';
        cell.title = `${d}: тренировка пройдена`;
      } else if (frozenSet.has(ds)) {
        cell.classList.add('frozen-day');
        cell.textContent = '❄️';
        cell.title = `${d}: сработала заморозка`;
      } else {
        cell.textContent = d;
      }
      grid.appendChild(cell);
    }
  }

  // Settings (Voice) Modal
  function populateVoiceSelect() {
    const select = $('voice-select');
    if (!select) return;
    const voices = Trainer.getEnglishVoices();
    select.innerHTML = '';

    const autoOpt = document.createElement('option');
    autoOpt.value = '';
    autoOpt.textContent = voices.length > 0
      ? `Авто (лучший: ${voices[0].name})`
      : 'Авто (системный голос)';
    select.appendChild(autoOpt);

    voices.forEach((v) => {
      const opt = document.createElement('option');
      opt.value = v.name;
      opt.textContent = `${v.name} (${v.lang})`;
      if (state.voiceName === v.name) opt.selected = true;
      select.appendChild(opt);
    });
  }

  function openSettingsModal() {
    const profile = getActiveProfile();
    const profileBox = $('settings-profile-box');
    if (profile) {
      profileBox.classList.remove('hidden');
      childSelectedAvatar = profile.avatar || '🦁';
      $('child-name-input').value = profile.name || '';
      document.querySelectorAll('#child-avatar-picker .avatar-opt').forEach((btn) => {
        btn.classList.toggle('selected', btn.dataset.avatar === childSelectedAvatar);
      });
    } else {
      profileBox.classList.add('hidden');
    }
    populateVoiceSelect();
    const rate = typeof state.speechRate === 'number' ? state.speechRate : 0.9;
    $('speech-rate-range').value = rate;
    $('speech-rate-val').textContent = `${rate}x`;
    $('modal-settings').classList.remove('hidden');
  }

  // Parent PIN Protection
  function requireParentPin(reasonText, onSuccess) {
    if (parentModeActive) {
      onSuccess();
      return;
    }
    pendingPinCallback = () => {
      parentModeActive = true;
      renderHome();
      onSuccess();
    };
    $('pin-prompt-desc').textContent = reasonText;
    $('verify-pin-input').value = '';
    $('pin-error-msg').classList.add('hidden');
    $('modal-pin').classList.remove('hidden');
    setTimeout(() => $('verify-pin-input').focus(), 80);
  }

  // Profiles & Parent Mode Modal
  function openProfilesModal() {
    const list = $('profiles-list');
    list.innerHTML = '';
    const active = getActiveProfile();

    state.profiles.forEach((p) => {
      const row = document.createElement('div');
      row.className = `profile-row ${active && p.id === active.id ? 'active' : ''}`;
      row.innerHTML = `
        <div class="profile-row-left">
          <span style="font-size:24px">${p.avatar}</span>
          <span>${escapeHtml(p.name)}</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <div class="profile-row-stats">🔥 ${p.dailyStreak || 0} • ⭐ ${p.stars || 0}</div>
          <button class="icon-btn del-profile-btn" type="button" title="Удалить профиль">✕</button>
        </div>
      `;
      row.querySelector('.del-profile-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        if (confirm(`Удалить профиль «${p.name}» и все его наборы?`)) {
          state.profiles = state.profiles.filter((item) => item.id !== p.id);
          if (state.activeProfileId === p.id) {
            state.activeProfileId = state.profiles[0] ? state.profiles[0].id : null;
          }
          save();
          if (state.profiles.length === 0) {
            closeModal('modal-profiles');
            showView('view-onboarding');
          } else {
            renderHome();
            openProfilesModal();
          }
        }
      });
      row.addEventListener('click', () => {
        state.activeProfileId = p.id;
        save();
        renderHome();
        showView('view-home');
        closeModal('modal-profiles');
      });
      list.appendChild(row);
    });

    $('set-pin-input').value = '';
    $('github-token-input').value = state.githubToken || '';
    $('github-gist-input').value = state.githubGistId || '';
    $('modal-exit-parent-btn').classList.toggle('hidden', !parentModeActive || state.profiles.length === 0);
    $('github-backup-status').textContent = state.lastBackupAt
      ? `Последний бэкап: ${new Date(state.lastBackupAt).toLocaleString('ru-RU')}`
      : 'Gist уже создан! Сохраните с телефона, чтобы видеть на компьютере.';
    $('modal-profiles').classList.remove('hidden');

    // Auto-restore from GitHub Gist when opening Parent Mode on an empty device
    if (state.profiles.length === 0 && state.githubGistId) {
      loadFromGithubGist(true);
    }
  }

  async function loadFromGithubGist(silent = false) {
    const token = ($('github-token-input').value || state.githubToken || '').trim();
    const gistId = ($('github-gist-input').value || state.githubGistId || '').trim();
    if (!gistId) {
      if (!silent) alert('Укажите Gist ID бэкапа.');
      return;
    }
    state.githubToken = token;
    state.githubGistId = gistId;
    const statusEl = $('github-backup-status');
    statusEl.textContent = '⏳ Загружаю аккаунты с GitHub...';
    try {
      const headers = { 'Accept': 'application/vnd.github+json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch(`https://api.github.com/gists/${gistId}`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const file = data.files && data.files['wordquest-backup.json'];
      if (!file || !file.content) throw new Error('Файл бэкапа не найден в Gist');
      const parsed = JSON.parse(file.content);
      if (!Array.isArray(parsed.profiles)) throw new Error('Неверный формат бэкапа');
      if (parsed.profiles.length === 0) {
        statusEl.textContent = 'ℹ️ В облачном бэкапе пока нет аккаунтов. Сначала нажмите «Сохранить на GitHub» на телефоне, где добавили профили.';
        return;
      }
      state.profiles = parsed.profiles;
      state.activeProfileId = parsed.activeProfileId || parsed.profiles[0].id;
      if (parsed.reminderTime) state.reminderTime = parsed.reminderTime;
      if (typeof parsed.voiceName === 'string') state.voiceName = parsed.voiceName;
      if (typeof parsed.speechRate === 'number') state.speechRate = parsed.speechRate;
      save();
      renderHome();
      openProfilesModal();
      statusEl.textContent = '✅ Все аккаунты и слова восстановлены с GitHub!';
    } catch (err) {
      statusEl.textContent = silent
        ? 'ℹ️ Не удалось автоматически загрузить с GitHub. Нажмите «Восстановить» вручную.'
        : `❌ Ошибка загрузки: ${err.message}`;
    }
  }

  // Reminders Modal & ICS / Web Notifications
  function openRemindersModal() {
    $('reminder-time-input').value = state.reminderTime || '18:00';
    updateNotifStatusText();
    $('modal-reminders').classList.remove('hidden');
  }

  function updateNotifStatusText() {
    const msgEl = $('notif-status-msg');
    if (!('Notification' in window)) {
      msgEl.textContent = 'В этом браузере пуш-уведомления не поддерживаются — используйте кнопку «Добавить в Календарь iPhone».';
      return;
    }
    if (Notification.permission === 'granted') {
      msgEl.textContent = '✅ Уведомления в браузере разрешены.';
    } else if (Notification.permission === 'denied') {
      msgEl.textContent = 'Уведомления заблокированы в настройках браузера.';
    } else {
      msgEl.textContent = 'Нажмите кнопку выше, чтобы разрешить уведомления.';
    }
  }

  function downloadReminderIcs(timeStr) {
    const [hh, mm] = (timeStr || '18:00').split(':').map((x) => parseInt(x, 10));
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const hStr = String(isNaN(hh) ? 18 : hh).padStart(2, '0');
    const mStr = String(isNaN(mm) ? 0 : mm).padStart(2, '0');

    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//WordQuest//DailyStreak//RU',
      'BEGIN:VEVENT',
      `UID:wordquest-daily-${Date.now()}@wordquest`,
      `DTSTAMP:${y}${m}${d}T${hStr}${mStr}00`,
      `DTSTART:${y}${m}${d}T${hStr}${mStr}00`,
      `DTEND:${y}${m}${d}T${hStr}${mStr}00`,
      'RRULE:FREQ=DAILY',
      'SUMMARY:🔥 WordQuest: время учить английские слова!',
      'DESCRIPTION:Пройди короткую тренировку, чтобы сохранить ударный режим в WordQuest.',
      'BEGIN:VALARM',
      'TRIGGER:-PT0M',
      'ACTION:DISPLAY',
      'DESCRIPTION:🔥 Пора в WordQuest, чтобы не потерять ударный режим!',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');

    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wordquest-reminder.ics';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function scheduleInAppReminderCheck() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    setInterval(() => {
      const profile = getActiveProfile();
      if (!profile || Store.isDoneToday(profile)) return;
      const now = new Date();
      const curTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (curTime === (state.reminderTime || '18:00')) {
        const lastNotifKey = 'wq_last_notif_' + profile.id;
        const today = Store.getLocalDateStr(0);
        if (localStorage.getItem(lastNotifKey) !== today) {
          localStorage.setItem(lastNotifKey, today);
          new Notification('🔥 WordQuest: ударный режим!', {
            body: `${profile.name}, пройди тренировку сегодня, чтобы не потерять серию!`
          });
        }
      }
    }, 30000);
  }

  // Share / Import Modal
  function openShareModal(deck) {
    $('share-modal-title').textContent = `Поделиться: ${deck.title}`;
    $('share-modal-desc').textContent = 'Отправь ссылку на телефон ребёнка — набор откроется и сохранится у него.';
    $('share-export-area').classList.remove('hidden');
    $('share-import-area').classList.add('hidden');

    const encoded = Store.encodeDeckForUrl(deck);
    const shareUrl = `${window.location.origin}${window.location.pathname}#deck=${encoded}`;
    const textList = deck.words.map((w) => `${w.en} - ${w.ru}`).join('\n');

    $('native-share-btn').onclick = async () => {
      if (navigator.share) {
        try {
          await navigator.share({
            title: `Набор слов: ${deck.title}`,
            text: `Выучи набор слов «${deck.title}» в WordQuest!`,
            url: shareUrl
          });
        } catch (e) {}
      } else {
        copyText(shareUrl, 'Ссылка скопирована!');
      }
    };

    $('copy-link-btn').onclick = () => copyText(shareUrl, 'Ссылка скопирована!');
    $('copy-text-btn').onclick = () => copyText(textList, 'Список слов скопирован!');

    $('modal-share').classList.remove('hidden');
  }

  function openImportModal() {
    $('share-modal-title').textContent = 'Импорт набора слов';
    $('share-modal-desc').textContent = 'Вставь ссылку от родителя или список слов формата «слово - перевод».';
    $('share-export-area').classList.add('hidden');
    $('share-import-area').classList.remove('hidden');
    $('import-textarea').value = '';
    $('import-title-input').value = '';
    $('modal-share').classList.remove('hidden');
  }

  function checkIncomingUrlDeck() {
    const hash = window.location.hash || '';
    const match = hash.match(/deck=([A-Za-z0-9\-_]+)/);
    if (!match) return;
    const decoded = Store.decodeDeckFromUrl(match[1]);
    if (!decoded || decoded.words.length === 0) return;

    pendingIncomingDeck = decoded;
    $('incoming-desc').textContent = `Набор «${decoded.title}» (${decoded.words.length} ${pluralWords(decoded.words.length)}).`;
    $('incoming-preview').innerHTML = decoded.words
      .map((w) => `<div><strong>${escapeHtml(w.en)}</strong> — ${escapeHtml(w.ru)}</div>`)
      .join('');

    const select = $('incoming-profile-select');
    select.innerHTML = '';
    state.profiles.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `${p.avatar} ${p.name}`;
      if (p.id === state.activeProfileId) opt.selected = true;
      select.appendChild(opt);
    });

    $('modal-incoming').classList.remove('hidden');
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  // Utilities
  function closeModal(id) {
    $(id).classList.add('hidden');
  }

  function copyText(text, msg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => alert(msg)).catch(() => alert(text));
    } else {
      alert(text);
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pluralWords(n) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return 'слово';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 'слова';
    return 'слов';
  }

  function pluralDays(n) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return 'день';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 'дня';
    return 'дней';
  }

  // Event Bindings
  function bindEvents() {
    // Onboarding
    document.querySelectorAll('#onboarding-avatar-picker .avatar-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#onboarding-avatar-picker .avatar-opt').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        onboardingAvatar = btn.dataset.avatar;
      });
    });

    $('onboarding-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('onboarding-name').value.trim();
      if (!name) return;
      const profile = {
        id: Store.uid(),
        name,
        avatar: onboardingAvatar,
        stars: 0,
        dailyStreak: 0,
        lastActiveDate: null,
        decks: []
      };
      state.profiles.push(profile);
      state.activeProfileId = profile.id;
      save();
      renderHome();
      showView('view-home');
    });

    $('onboarding-parent-btn').addEventListener('click', () => {
      requireParentPin('Введите PIN-код родителя, чтобы войти и восстановить аккаунты.', openProfilesModal);
    });

    $('profile-btn').addEventListener('click', () => {
      requireParentPin('Введите PIN-код родителя, чтобы управлять аккаунтами.', openProfilesModal);
    });

    document.querySelectorAll('#child-avatar-picker .avatar-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#child-avatar-picker .avatar-opt').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        childSelectedAvatar = btn.dataset.avatar;
      });
    });

    $('save-child-profile-btn').addEventListener('click', () => {
      const profile = getActiveProfile();
      if (!profile) return;
      const name = $('child-name-input').value.trim();
      if (!name) return;
      profile.avatar = childSelectedAvatar;
      profile.name = name;
      save();
      renderHome();
      alert('Профиль обновлён!');
    });

    $('exit-parent-mode-btn').addEventListener('click', () => {
      parentModeActive = false;
      renderHome();
    });

    $('modal-exit-parent-btn').addEventListener('click', () => {
      parentModeActive = false;
      closeModal('modal-profiles');
      renderHome();
    });

    $('reminder-btn').addEventListener('click', openRemindersModal);
    $('streak-remind-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      openRemindersModal();
    });
    $('header-streak-pill').addEventListener('click', openStreakModal);
    $('streak-banner').addEventListener('click', openStreakModal);
    $('settings-btn').addEventListener('click', openSettingsModal);

    $('cal-prev-btn').addEventListener('click', () => {
      calMonth--;
      if (calMonth < 0) { calMonth = 11; calYear--; }
      renderStreakCalendar();
    });
    $('cal-next-btn').addEventListener('click', () => {
      calMonth++;
      if (calMonth > 11) { calMonth = 0; calYear++; }
      renderStreakCalendar();
    });

    $('voice-select').addEventListener('change', (e) => {
      state.voiceName = e.target.value;
      save();
    });
    $('speech-rate-range').addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      state.speechRate = val;
      $('speech-rate-val').textContent = `${val}x`;
      save();
    });
    $('test-voice-btn').addEventListener('click', () => {
      speakWord("Hello! Let's learn English words together!");
    });
    if ('speechSynthesis' in window && typeof window.speechSynthesis.onvoiceschanged !== 'undefined') {
      window.speechSynthesis.onvoiceschanged = populateVoiceSelect;
    }

    // Backup / Restore
    $('export-backup-btn').addEventListener('click', () => {
      const json = JSON.stringify(state, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `wordquest-backup-${Store.getLocalDateStr(0)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    $('import-backup-btn').addEventListener('click', () => {
      $('import-backup-file').click();
    });

    $('import-backup-file').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed || !Array.isArray(parsed.profiles)) {
            alert('Неверный файл резервной копии.');
            return;
          }
          state = parsed;
          Store.saveState(state);
          renderHeader();
          renderHome();
          showView(state.profiles.length > 0 ? 'view-home' : 'view-onboarding');
          closeModal('modal-settings');
          alert('Резервная копия успешно восстановлена!');
        } catch (err) {
          alert('Не удалось прочитать файл.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    $('train-all-btn').addEventListener('click', startAllDecksTraining);
    $('new-deck-btn').addEventListener('click', createNewDeck);
    $('empty-new-deck-btn').addEventListener('click', createNewDeck);
    $('import-btn').addEventListener('click', openImportModal);

    $('dismiss-install-btn').addEventListener('click', () => {
      state.installDismissed = true;
      save();
      $('ios-install-banner').classList.add('hidden');
    });

    // Deck Editor
    $('back-to-home-btn').addEventListener('click', () => {
      renderHome();
      showView('view-home');
    });

    $('deck-title-input').addEventListener('input', (e) => {
      const deck = getDeck(currentDeckId);
      if (deck) {
        deck.title = e.target.value.trim() || 'Без названия';
        save();
      }
    });

    $('start-from-editor-btn').addEventListener('click', () => startTraining(currentDeckId));
    $('share-deck-btn').addEventListener('click', () => {
      const deck = getDeck(currentDeckId);
      if (deck) openShareModal(deck);
    });

    $('delete-deck-btn').addEventListener('click', () => {
      const deck = getDeck(currentDeckId);
      if (!deck) return;
      requireParentPin(`Введите PIN-код, чтобы удалить набор «${deck.title}».`, () => {
        if (confirm(`Удалить набор «${deck.title}»?`)) {
          const profile = getActiveProfile();
          profile.decks = profile.decks.filter((d) => d.id !== currentDeckId);
          save();
          renderHome();
          showView('view-home');
        }
      });
    });

    $('tab-single-add').addEventListener('click', () => {
      $('tab-single-add').classList.add('active');
      $('tab-bulk-add').classList.remove('active');
      $('add-word-form').classList.remove('hidden');
      $('bulk-add-box').classList.add('hidden');
    });

    $('tab-bulk-add').addEventListener('click', () => {
      $('tab-bulk-add').classList.add('active');
      $('tab-single-add').classList.remove('active');
      $('bulk-add-box').classList.remove('hidden');
      $('add-word-form').classList.add('hidden');
    });

    $('add-word-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const deck = getDeck(currentDeckId);
      if (!deck) return;
      const en = $('word-en-input').value.trim();
      const ru = $('word-ru-input').value.trim();
      if (!en || !ru) return;
      deck.words.push({ id: Store.uid(), en, ru, mastered: false });
      $('word-en-input').value = '';
      $('word-ru-input').value = '';
      $('word-en-input').focus();
      save();
      renderDeckWords();
    });

    $('bulk-add-submit').addEventListener('click', () => {
      const deck = getDeck(currentDeckId);
      if (!deck) return;
      const parsed = Store.parseBulkWords($('bulk-words-textarea').value);
      if (parsed.length === 0) {
        alert('Не удалось распознать слова. Пиши в формате: cat - кот');
        return;
      }
      deck.words.push(...parsed);
      $('bulk-words-textarea').value = '';
      save();
      renderDeckWords();
    });

    // Trainer exit: NO PIN required
    $('exit-trainer-btn').addEventListener('click', () => {
      session = null;
      renderHome();
      showView('view-home');
    });

    $('speak-btn').addEventListener('click', () => {
      if (session && session.current) {
        speakWord(session.current.word.en);
      }
    });

    $('letter-clear-btn').addEventListener('click', () => {
      if (!session || session.locked) return;
      letterChars.forEach((c) => { c.used = false; });
      letterAnswer = letterAnswer.map((s) => (s && s.space ? s : null));
      drawLettersUI();
    });

    $('letter-hint-btn').addEventListener('click', () => {
      if (!session || session.locked) return;
      const emptyIdx = letterAnswer.findIndex((s) => s === null);
      if (emptyIdx === -1) return;
      const neededChar = letterTarget[emptyIdx];
      const bankIdx = letterChars.findIndex((c) => !c.used && c.char.toLowerCase() === neededChar.toLowerCase());
      if (bankIdx === -1) return;
      letterChars[bankIdx].used = true;
      letterAnswer[emptyIdx] = { char: letterChars[bankIdx].char, bankIndex: bankIdx };
      drawLettersUI();
      if (letterAnswer.every((s) => s !== null)) {
        const built = letterAnswer.map((s) => (s.space ? ' ' : s.char)).join('');
        const isCorrect = Trainer.normalizeAnswer(built) === Trainer.normalizeAnswer(letterTarget);
        handleAnswer(isCorrect, letterTarget);
      }
    });

    $('type-hint-btn').addEventListener('click', () => {
      if (!session || !session.current || session.locked) return;
      const target = session.current.word.en.trim();
      const input = $('type-input');
      const cur = input.value;
      const nextLen = Math.min(target.length, cur.length + 1);
      input.value = target.slice(0, nextLen);
      input.focus();
    });

    $('type-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!session || session.locked) return;
      const userVal = Trainer.normalizeAnswer($('type-input').value);
      const targetVal = Trainer.normalizeAnswer(session.current.word.en);
      if (!userVal) return;
      $('type-input').disabled = true;
      handleAnswer(userVal === targetVal, session.current.word.en);
    });

    $('next-step-btn').addEventListener('click', nextExercise);

    // Stage 4: Speaking with loyal fuzzy/phonetic matching
    $('mic-btn').addEventListener('click', () => {
      if (!session || session.locked || !session.current) return;
      const word = session.current.word;
      $('mic-btn').classList.add('listening');
      $('mic-btn-label').textContent = 'Слушаю...';
      $('mic-heard').textContent = '';

      Trainer.listenEnglish(
        (alts) => {
          $('mic-btn').classList.remove('listening');
          $('mic-btn-label').textContent = 'Нажми и скажи';
          const matched = Trainer.isSpokenMatch(alts, word.en);
          $('mic-heard').textContent = alts[0] ? `Услышано: «${alts[0]}»` : '';
          handleAnswer(matched, word.en);
        },
        (err) => {
          $('mic-btn').classList.remove('listening');
          $('mic-btn-label').textContent = 'Нажми и скажи';
          $('mic-heard').textContent = `Не удалось распознать (${err}). Попробуй ещё или пропусти.`;
        }
      );
    });

    $('skip-speak-one-btn').addEventListener('click', () => {
      if (!session || session.locked) return;
      session.completedSteps++;
      nextExercise();
    });

    $('skip-speak-all-btn').addEventListener('click', () => {
      if (!session || session.locked) return;
      session.skipSpeaking = true;
      session.completedSteps++;
      session.queue = session.queue.filter((item) => item.stage !== 4);
      nextExercise();
    });
    $('repeat-session-btn').addEventListener('click', () => {
      if (currentDeckId === '__all__') {
        startAllDecksTraining();
      } else {
        startTraining(currentDeckId);
      }
    });
    $('finish-session-btn').addEventListener('click', () => {
      renderHome();
      showView('view-home');
    });

    // Modals
    document.querySelectorAll('.modal-close, .modal-backdrop').forEach((el) => {
      el.addEventListener('click', (e) => {
        const modal = e.target.closest('.modal');
        if (modal) modal.classList.add('hidden');
      });
    });

    document.querySelectorAll('#avatar-picker .avatar-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#avatar-picker .avatar-opt').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        selectedAvatar = btn.dataset.avatar;
      });
    });

    $('add-profile-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('new-profile-name').value.trim();
      if (!name) return;
      const newProfile = {
        id: Store.uid(),
        name,
        avatar: selectedAvatar,
        stars: 0,
        dailyStreak: 0,
        lastActiveDate: null,
        decks: []
      };
      state.profiles.push(newProfile);
      state.activeProfileId = newProfile.id;
      $('new-profile-name').value = '';
      save();
      renderHome();
      showView('view-home');
      closeModal('modal-profiles');
    });

    // PIN settings & verify
    $('save-pin-btn').addEventListener('click', () => {
      const val = $('set-pin-input').value.trim();
      if (!/^\d{4}$/.test(val)) {
        alert('Введите ровно 4 цифры.');
        return;
      }
      state.parentPin = val;
      save();
      openProfilesModal();
      alert('PIN-код родителя обновлён!');
    });

    // GitHub Gist Cloud Backup & Restore
    $('github-save-btn').addEventListener('click', async () => {
      const token = $('github-token-input').value.trim();
      let gistId = $('github-gist-input').value.trim();
      if (!token) {
        alert('Вставьте GitHub Token (с правом gist). Он сохранится только на вашем телефоне.');
        return;
      }
      state.githubToken = token;
      state.githubGistId = gistId;
      save();

      const backupPayload = {
        profiles: state.profiles,
        activeProfileId: state.activeProfileId,
        reminderTime: state.reminderTime,
        voiceName: state.voiceName,
        speechRate: state.speechRate,
        exportedAt: new Date().toISOString()
      };

      const statusEl = $('github-backup-status');
      statusEl.textContent = '⏳ Сохраняю на GitHub...';
      try {
        const endpoint = gistId
          ? `https://api.github.com/gists/${gistId}`
          : 'https://api.github.com/gists';
        const method = gistId ? 'PATCH' : 'POST';
        const res = await fetch(endpoint, {
          method,
          headers: {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/vnd.github+json',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            description: 'WordQuest Backup (profiles & word decks)',
            public: false,
            files: {
              'wordquest-backup.json': {
                content: JSON.stringify(backupPayload, null, 2)
              }
            }
          })
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        state.githubGistId = data.id;
        state.lastBackupAt = Date.now();
        $('github-gist-input').value = data.id;
        save();
        statusEl.textContent = `✅ Сохранено на GitHub! Gist ID: ${data.id}`;
      } catch (err) {
        statusEl.textContent = `❌ Ошибка GitHub: ${err.message}. Проверьте токен (право gist).`;
      }
    });

    $('github-load-btn').addEventListener('click', () => loadFromGithubGist(false));

    $('pin-verify-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = $('verify-pin-input').value.trim();
      const expected = state.parentPin || '7777';
      if (val === expected) {
        closeModal('modal-pin');
        if (pendingPinCallback) {
          const cb = pendingPinCallback;
          pendingPinCallback = null;
          cb();
        }
      } else {
        $('pin-error-msg').classList.remove('hidden');
        $('verify-pin-input').value = '';
        $('verify-pin-input').focus();
      }
    });

    // Reminders
    $('reminder-time-input').addEventListener('change', (e) => {
      state.reminderTime = e.target.value || '18:00';
      save();
    });

    $('download-ics-btn').addEventListener('click', () => {
      const timeVal = $('reminder-time-input').value || '18:00';
      state.reminderTime = timeVal;
      save();
      downloadReminderIcs(timeVal);
    });

    $('enable-web-notif-btn').addEventListener('click', async () => {
      if (!('Notification' in window)) {
        updateNotifStatusText();
        return;
      }
      const perm = await Notification.requestPermission();
      updateNotifStatusText();
      if (perm === 'granted') {
        state.notificationsEnabled = true;
        save();
        new Notification('WordQuest', { body: 'Напоминания включены! Не забывайте про ударный режим 🔥' });
        scheduleInAppReminderCheck();
      }
    });

    // Import
    $('confirm-import-btn').addEventListener('click', () => {
      const raw = $('import-textarea').value.trim();
      if (!raw) return;
      const urlMatch = raw.match(/deck=([A-Za-z0-9\-_]+)/);
      let newDeck = null;
      if (urlMatch) {
        const decoded = Store.decodeDeckFromUrl(urlMatch[1]);
        if (decoded && decoded.words.length > 0) {
          newDeck = { id: Store.uid(), title: decoded.title, createdAt: Date.now(), words: decoded.words };
        }
      } else {
        const words = Store.parseBulkWords(raw);
        if (words.length > 0) {
          const title = $('import-title-input').value.trim() || 'Импортированный набор';
          newDeck = { id: Store.uid(), title, createdAt: Date.now(), words };
        }
      }

      if (!newDeck) {
        alert('Не удалось распознать ссылку или список слов.');
        return;
      }

      const profile = getActiveProfile();
      if (!profile) return;
      profile.decks.unshift(newDeck);
      save();
      renderHome();
      closeModal('modal-share');
    });

    $('save-incoming-btn').addEventListener('click', () => {
      if (!pendingIncomingDeck) return;
      const targetProfileId = $('incoming-profile-select').value;
      const profile = state.profiles.find((p) => p.id === targetProfileId) || getActiveProfile();
      if (!profile) return;
      profile.decks.unshift({
        id: Store.uid(),
        title: pendingIncomingDeck.title,
        createdAt: Date.now(),
        words: pendingIncomingDeck.words
      });
      state.activeProfileId = profile.id;
      pendingIncomingDeck = null;
      save();
      renderHome();
      closeModal('modal-incoming');
    });
  }

  // Register Service Worker
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Request persistent storage & restore from IndexedDB if localStorage was cleared
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }
  if (state.profiles.length === 0) {
    Store.restoreFromIDB((restored) => {
      if (restored && restored.profiles && restored.profiles.length > 0) {
        state = restored;
        Store.saveState(state);
        renderHeader();
        renderHome();
        showView('view-home');
      }
    });
  }

  // Init
  bindEvents();
  if (state.profiles.length === 0) {
    showView('view-onboarding');
  } else {
    renderHeader();
    renderHome();
    showView('view-home');
  }
  checkInstallBanner();
  checkIncomingUrlDeck();
  scheduleInAppReminderCheck();
})();
