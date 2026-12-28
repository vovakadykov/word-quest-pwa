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

  function createDefaultState() {
    const p1Id = uid();
    const p2Id = uid();
    return {
      activeProfileId: p1Id,
      installDismissed: false,
      profiles: [
        {
          id: p1Id,
          name: 'Старший (10 лет)',
          avatar: '🦁',
          stars: 0,
          streak: 0,
          decks: [
            {
              id: uid(),
              title: 'Неделя 1: Школа и вещи',
              createdAt: Date.now(),
              words: [
                { id: uid(), en: 'pencil', ru: 'карандаш', mastered: false },
                { id: uid(), en: 'notebook', ru: 'тетрадь', mastered: false },
                { id: uid(), en: 'backpack', ru: 'рюкзак', mastered: false },
                { id: uid(), en: 'teacher', ru: 'учитель', mastered: false },
                { id: uid(), en: 'window', ru: 'окно', mastered: false }
              ]
            }
          ]
        },
        {
          id: p2Id,
          name: 'Младший (7 лет)',
          avatar: '🦄',
          stars: 0,
          streak: 0,
          decks: [
            {
              id: uid(),
              title: 'Неделя 1: Животные',
              createdAt: Date.now(),
              words: [
                { id: uid(), en: 'cat', ru: 'кот', mastered: false },
                { id: uid(), en: 'dog', ru: 'собака', mastered: false },
                { id: uid(), en: 'frog', ru: 'лягушка', mastered: false },
                { id: uid(), en: 'bird', ru: 'птица', mastered: false },
                { id: uid(), en: 'fish', ru: 'рыба', mastered: false }
              ]
            }
          ]
        }
      ]
    };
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
      if (!parsed || !Array.isArray(parsed.profiles) || parsed.profiles.length === 0) {
        const fresh = createDefaultState();
        saveState(fresh);
        return fresh;
      }
      return parsed;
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
      // Split by " - ", " — ", " – ", "=", ":", or tab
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
    loadState,
    saveState,
    encodeDeckForUrl,
    decodeDeckFromUrl,
    parseBulkWords
  };
})(window);
