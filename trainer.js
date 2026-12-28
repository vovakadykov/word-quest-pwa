(function (global) {
  let audioCtx = null;

  function getAudioCtx() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(type) {
    try {
      const ctx = getAudioCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === 'success') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, now); // C5
        osc.frequency.setValueAtTime(659.25, now + 0.08); // E5
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.start(now);
        osc.stop(now + 0.25);
      } else {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.setValueAtTime(190, now + 0.1);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.start(now);
        osc.stop(now + 0.25);
      }
    } catch (e) {}
  }

  function scoreVoice(v) {
    let score = 0;
    const name = (v.name || '').toLowerCase();
    if (v.lang === 'en-US') score += 20;
    else if (v.lang === 'en-GB') score += 15;
    if (name.includes('premium')) score += 100;
    if (name.includes('enhanced')) score += 80;
    if (name.includes('natural')) score += 75;
    if (name.includes('siri')) score += 60;
    if (name.includes('google')) score += 50;
    if (name.includes('samantha') || name.includes('ava') || name.includes('zoe') || name.includes('daniel')) score += 30;
    if (v.localService) score += 5;
    return score;
  }

  function getEnglishVoices() {
    if (!('speechSynthesis' in window)) return [];
    const voices = window.speechSynthesis.getVoices() || [];
    return voices
      .filter((v) => v.lang && v.lang.toLowerCase().startsWith('en'))
      .sort((a, b) => scoreVoice(b) - scoreVoice(a));
  }

  function speak(text, options = {}) {
    try {
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-US';
      utter.rate = typeof options.rate === 'number' ? options.rate : 0.9;
      const enVoices = getEnglishVoices();
      let chosen = null;
      if (options.voiceName) {
        chosen = enVoices.find((v) => v.name === options.voiceName) || null;
      }
      if (!chosen && enVoices.length > 0) {
        chosen = enVoices[0];
      }
      if (chosen) {
        utter.voice = chosen;
        utter.lang = chosen.lang;
      }
      window.speechSynthesis.speak(utter);
    } catch (e) {}
  }

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function launchConfetti(canvas) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ['#5B5CE6', '#34D399', '#FBBF24', '#F43F5E', '#38BDF8'];
    const pieces = Array.from({ length: 70 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * -canvas.height * 0.4,
      w: 8 + Math.random() * 6,
      h: 6 + Math.random() * 6,
      vy: 3 + Math.random() * 4,
      vx: (Math.random() - 0.5) * 3,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.2,
      color: colors[Math.floor(Math.random() * colors.length)]
    }));

    let frame = 0;
    function tick() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const p of pieces) {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        if (p.y < canvas.height + 20) alive = true;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      frame++;
      if (alive && frame < 140) {
        requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    requestAnimationFrame(tick);
  }

  function createSession(deck) {
    const words = shuffle(deck.words);
    const queue = words.map((word) => ({ word, stage: 1 }));
    return {
      deck,
      queue,
      current: null,
      completedSteps: 0,
      attempts: 0,
      correctAttempts: 0,
      earnedStars: 0,
      skipSpeaking: false,
      locked: false
    };
  }

  function buildChoiceOptions(targetWord, deckWords, fallbackList) {
    const pool = deckWords
      .filter((w) => w.id !== targetWord.id)
      .map((w) => w.ru);

    const uniqueDistractors = [];
    for (const item of shuffle(pool)) {
      if (item.toLowerCase() !== targetWord.ru.toLowerCase() && !uniqueDistractors.includes(item)) {
        uniqueDistractors.push(item);
      }
      if (uniqueDistractors.length === 3) break;
    }

    if (uniqueDistractors.length < 3) {
      for (const fb of shuffle(fallbackList)) {
        if (fb.toLowerCase() !== targetWord.ru.toLowerCase() && !uniqueDistractors.includes(fb)) {
          uniqueDistractors.push(fb);
        }
        if (uniqueDistractors.length === 3) break;
      }
    }

    return shuffle([targetWord.ru, ...uniqueDistractors]);
  }

  function normalizeAnswer(str) {
    return str.trim().replace(/[.,!?;:'"()-]/g, '').replace(/\s+/g, ' ').toLowerCase();
  }

  function phoneticKey(str) {
    return normalizeAnswer(str)
      .replace(/ph/g, 'f')
      .replace(/th/g, 's')
      .replace(/ck/g, 'k')
      .replace(/qu/g, 'kw')
      .replace(/c/g, 'k')
      .replace(/v/g, 'w')
      .replace(/ee|ea|ie|y/g, 'i')
      .replace(/oo/g, 'u')
      .replace(/ae|ai|ay|ei/g, 'e')
      .replace(/ou|ow/g, 'o')
      .replace(/(.)\1+/g, '$1');
  }

  function levenshtein(a, b) {
    const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) dp[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        dp[i][j] = a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
      }
    }
    return dp[a.length][b.length];
  }

  function isSpokenMatch(alternatives, targetRaw) {
    const target = normalizeAnswer(targetRaw);
    const targetPhon = phoneticKey(target);
    for (const alt of alternatives) {
      const spoken = normalizeAnswer(alt);
      if (!spoken) continue;
      if (spoken === target) return true;
      if (spoken.split(' ').includes(target)) return true;
      const spokenPhon = phoneticKey(spoken);
      if (spokenPhon === targetPhon) return true;
      const maxLen = Math.max(spoken.length, target.length);
      if (maxLen > 0 && 1 - levenshtein(spoken, target) / maxLen >= 0.65) return true;
      const maxPhonLen = Math.max(spokenPhon.length, targetPhon.length);
      if (maxPhonLen >= 3 && levenshtein(spokenPhon, targetPhon) <= 1) return true;
    }
    return false;
  }

  function supportsSpeechRecognition() {
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  function listenEnglish(onResult, onError) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      onError('Распознавание речи не поддерживается в этом браузере');
      return null;
    }
    const rec = new SR();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 5;
    rec.onresult = (e) => {
      const alts = [];
      if (e.results && e.results[0]) {
        for (let i = 0; i < e.results[0].length; i++) {
          alts.push(e.results[0][i].transcript);
        }
      }
      onResult(alts);
    };
    rec.onerror = (e) => {
      onError(e.error || 'Ошибка микрофона');
    };
    try {
      rec.start();
    } catch (err) {
      onError('Не удалось запустить микрофон');
    }
    return rec;
  }

  global.WQTrainer = {
    getEnglishVoices,
    speak,
    playTone,
    shuffle,
    launchConfetti,
    createSession,
    buildChoiceOptions,
    normalizeAnswer,
    isSpokenMatch,
    supportsSpeechRecognition,
    listenEnglish
  };
})(window);
