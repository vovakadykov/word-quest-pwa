(function (global) {
  const STORAGE_KEY = 'wordquest_state_v1';

  const FALLBACK_TRANSLATIONS = [
    'яблоко', 'собака', 'кошка', 'солнце', 'дом', 'книга', 'вода', 'дерево',
    'машина', 'птица', 'рыба', 'мяч', 'звезда', 'луна', 'цветок', 'школа',
    'друг', 'молоко', 'хлеб', 'город', 'дождь', 'снег', 'время', 'рука'
  ];

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function getLocalDateStr(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function checkDailyStreak(profile) {
    if (typeof profile.dailyStreak !== 'number') {
      profile.dailyStreak = 0;
    }
    if (!profile.lastActiveDate) {
      profile.dailyStreak = 0;
      return;
    }
    const today = getLocalDateStr(0);
    const yesterday = getLocalDateStr(-1);
    if (profile.lastActiveDate !== today && profile.lastActiveDate !== yesterday) {
      profile.dailyStreak = 0;
    }
  }

  function recordDailyStreak(profile) {
    const today = getLocalDateStr(0);
    const yesterday = getLocalDateStr(-1);
    checkDailyStreak(profile);
    if (profile.lastActiveDate === today) {
      return false; // already counted today
    }
    if (profile.lastActiveDate === yesterday) {
      profile.dailyStreak = (profile.dailyStreak || 0) + 1;
    } else {
      profile.dailyStreak = 1;
    }
    profile.lastActiveDate = today;
    return true;
  }

  function isDoneToday(profile) {
    return profile && profile.lastActiveDate === getLocalDateStr(0);
  }

  function createDefaultState() {
    return {
      activeProfileId: null,
      installDismissed: false,
      parentPin: null,
      reminderTime: '18:00',
      notificationsEnabled: false,
      defaultsCleaned: true,
      profiles: []
    };
  }

  function migrateState(parsed) {
    if (!parsed || !Array.isArray(parsed.profiles)) {
      return createDefaultState();
    }

    // One-time cleanup: remove untouched default profiles if user added their own
    if (!parsed.defaultsCleaned) {
      const defaultNames = ['Старший (10 лет)', 'Младший (7 лет)'];
      const hasCustom = parsed.profiles.some((p) => !defaultNames.includes(p.name));
      if (hasCustom) {
        parsed.profiles = parsed.profiles.filter(
          (p) => !(defaultNames.includes(p.name) && (p.stars || 0) === 0)
        );
      } else {
        // Even if no custom profile yet, remove untouched defaults so user starts clean
        parsed.profiles = parsed.profiles.filter(
          (p) => !(defaultNames.includes(p.name) && (p.stars || 0) === 0)
        );
      }
      parsed.defaultsCleaned = true;
    }

    if (typeof parsed.parentPin === 'undefined') parsed.parentPin = null;
    if (!parsed.reminderTime) parsed.reminderTime = '18:00';
    if (typeof parsed.notificationsEnabled !== 'boolean') parsed.notificationsEnabled = false;

    parsed.profiles.forEach((p) => {
      if (!Array.isArray(p.decks)) p.decks = [];
      if (typeof p.stars !== 'number') p.stars = 0;
      checkDailyStreak(p);
    });

    if (parsed.profiles.length > 0) {
      const exists = parsed.profiles.some((p) => p.id === parsed.activeProfileId);
      if (!exists) parsed.activeProfileId = parsed.profiles[0].id;
    } else {
      parsed.activeProfileId = null;
    }

    return parsed;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const fresh = createDefaultState();
        saveState(fresh);
        return fresh;
      }
      const parsed = JSON.parse(raw);
      const migrated = migrateState(parsed);
      saveState(migrated);
      return migrated;
    } catch (e) {
      return createDefaultState();
    }
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Could not save state to localStorage', e);
    }
  }

  function encodeDeckForUrl(deck) {
    const payload = {
      t: deck.title,
      w: deck.words.map((w) => [w.en, w.ru])
    };
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeDeckFromUrl(encoded) {
    try {
      let b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const json = new TextDecoder().decode(bytes);
      const payload = JSON.parse(json);
      if (!payload || !Array.isArray(payload.w)) return null;
      return {
        title: String(payload.t || 'Импортированный набор').slice(0, 50),
        words: payload.w
          .filter((pair) => Array.isArray(pair) && pair[0] && pair[1])
          .map((pair) => ({
            id: uid(),
            en: String(pair[0]).trim(),
            ru: String(pair[1]).trim(),
            mastered: false
          }))
      };
    } catch (e) {
      return null;
    }
  }

  function parseBulkWords(text) {
    const lines = text.split(/\r?\n/);
    const result = [];
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const match = line.match(/^(.+?)\s*(?:\t|—|–|-|=|:)\s*(.+)$/);
      if (match) {
        const en = match[1].trim();
        const ru = match[2].trim();
        if (en && ru) {
          result.push({ id: uid(), en, ru, mastered: false });
        }
      }
    }
    return result;
  }

  global.WQStore = {
    uid,
    FALLBACK_TRANSLATIONS,
    getLocalDateStr,
    checkDailyStreak,
    recordDailyStreak,
    isDoneToday,
    loadState,
    saveState,
    encodeDeckForUrl,
    decodeDeckFromUrl,
    parseBulkWords
  };
})(window);
