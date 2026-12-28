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

  function getLocalDateStr(offsetDays = 0, baseDate = null) {
    const d = baseDate ? new Date(baseDate.getTime()) : new Date();
    d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseLocalDateStr(str) {
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function ensureStreakFields(profile) {
    if (typeof profile.dailyStreak !== 'number') profile.dailyStreak = 0;
    if (typeof profile.streakFreezes !== 'number') profile.streakFreezes = 0;
    if (typeof profile.lastFreezeAwardStreak !== 'number') profile.lastFreezeAwardStreak = 0;
    if (!Array.isArray(profile.activeDates)) {
      profile.activeDates = profile.lastActiveDate ? [profile.lastActiveDate] : [];
    }
    if (!Array.isArray(profile.frozenDates)) profile.frozenDates = [];
  }

  function checkDailyStreak(profile) {
    ensureStreakFields(profile);
    if (!profile.lastActiveDate || profile.dailyStreak === 0) {
      return;
    }

    const today = getLocalDateStr(0);
    const yesterday = getLocalDateStr(-1);

    if (profile.lastActiveDate === today || profile.lastActiveDate === yesterday) {
      return;
    }

    // Walk missed days between lastActiveDate + 1 and yesterday
    const start = parseLocalDateStr(profile.lastActiveDate);
    const yestDate = parseLocalDateStr(yesterday);
    let cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);

    // Safety cap of 60 days
    let steps = 0;
    while (cursor <= yestDate && steps < 60) {
      steps++;
      const ds = getLocalDateStr(0, cursor);
      const covered = profile.activeDates.includes(ds) || profile.frozenDates.includes(ds);
      if (!covered) {
        if (profile.streakFreezes > 0) {
          profile.streakFreezes -= 1;
          profile.frozenDates.push(ds);
        } else {
          profile.dailyStreak = 0;
          return;
        }
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    if (steps >= 60) {
      profile.dailyStreak = 0;
    }
  }

  function recordDailyStreak(profile) {
    ensureStreakFields(profile);
    checkDailyStreak(profile);

    const today = getLocalDateStr(0);
    if (!profile.activeDates.includes(today)) {
      profile.activeDates.push(today);
    }

    if (profile.lastActiveDate === today) {
      return { streakUpdated: false, freezeAwarded: false };
    }

    const yesterday = getLocalDateStr(-1);
    const hadStreakAlive =
      profile.dailyStreak > 0 &&
      (profile.lastActiveDate === yesterday || profile.frozenDates.includes(yesterday));

    if (hadStreakAlive) {
      profile.dailyStreak += 1;
    } else {
      profile.dailyStreak = 1;
    }

    profile.lastActiveDate = today;

    let freezeAwarded = false;
    if (
      profile.dailyStreak > 0 &&
      profile.dailyStreak % 7 === 0 &&
      profile.lastFreezeAwardStreak !== profile.dailyStreak
    ) {
      profile.streakFreezes = Math.min(3, (profile.streakFreezes || 0) + 1);
      profile.lastFreezeAwardStreak = profile.dailyStreak;
      freezeAwarded = true;
    }

    return { streakUpdated: true, freezeAwarded };
  }

  function isDoneToday(profile) {
    return profile && profile.lastActiveDate === getLocalDateStr(0);
  }

  function createDefaultState() {
    return {
      activeProfileId: null,
      installDismissed: false,
      parentPin: '7777',
      reminderTime: '18:00',
      notificationsEnabled: false,
      voiceName: '',
      speechRate: 0.9,
      githubToken: '',
      githubGistId: '0725a58dfbb5e364d93aa4cb48dc1079',
      lastBackupAt: null,
      defaultsCleaned: true,
      defaultsCleanedV2: true,
      profiles: []
    };
  }

  function migrateState(parsed) {
    if (!parsed || !Array.isArray(parsed.profiles)) {
      return createDefaultState();
    }

    if (!parsed.defaultsCleanedV2) {
      const defaultNames = ['Старший (10 лет)', 'Младший (7 лет)'];
      parsed.profiles = parsed.profiles.filter((p) => !defaultNames.includes(p.name));
      parsed.defaultsCleaned = true;
      parsed.defaultsCleanedV2 = true;
    }

    if (!parsed.parentPin) parsed.parentPin = '7777';
    if (!parsed.reminderTime) parsed.reminderTime = '18:00';
    if (typeof parsed.notificationsEnabled !== 'boolean') parsed.notificationsEnabled = false;
    if (typeof parsed.voiceName !== 'string') parsed.voiceName = '';
    if (typeof parsed.speechRate !== 'number') parsed.speechRate = 0.9;
    if (typeof parsed.githubToken !== 'string') parsed.githubToken = '';
    if (!parsed.githubGistId) parsed.githubGistId = '0725a58dfbb5e364d93aa4cb48dc1079';
    if (typeof parsed.lastBackupAt === 'undefined') parsed.lastBackupAt = null;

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

  function saveToIDB(state) {
    try {
      if (!('indexedDB' in window)) return;
      const req = indexedDB.open('wordquest_db', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(JSON.stringify(state), STORAGE_KEY);
      };
    } catch (e) {}
  }

  function restoreFromIDB(callback) {
    try {
      if (!('indexedDB' in window)) { callback(null); return; }
      const req = indexedDB.open('wordquest_db', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('kv', 'readonly');
        const getReq = tx.objectStore('kv').get(STORAGE_KEY);
        getReq.onsuccess = () => {
          if (getReq.result) {
            try {
              const parsed = migrateState(JSON.parse(getReq.result));
              callback(parsed);
            } catch (e) { callback(null); }
          } else {
            callback(null);
          }
        };
        getReq.onerror = () => callback(null);
      };
      req.onerror = () => callback(null);
    } catch (e) { callback(null); }
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Could not save state to localStorage', e);
    }
    saveToIDB(state);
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
    restoreFromIDB,
    encodeDeckForUrl,
    decodeDeckFromUrl,
    parseBulkWords
  };
})(window);
