import { GameState, MatchRecord, UserSettings } from '@/types/game';

const STORAGE_PREFIX = 'tk_pwa_v1_';
const SAVE_KEY = `${STORAGE_PREFIX}autosave`;
const SETTINGS_KEY = `${STORAGE_PREFIX}settings`;
const STATS_KEY = `${STORAGE_PREFIX}matches`;

export const DEFAULT_SETTINGS: UserSettings = {
  playerName: '主公',
  animationEnabled: true,
  fastAnimation: false,
  soundEnabled: true,
  soundVolume: 0.5,
  aiSpeed: 'normal',
  playMode: 'click_confirm',
  showAssistant: true,
  showAIInferenceHint: false,
  defaultDeckMode: 'ex_junzheng',
  defaultDifficulty: 'normal',
  favoriteHeroes: ['caocao', 'liubei', 'sunquan', 'zhugeliang'],
  completedTutorials: [],
};

// Lightweight IndexedDB helper with automatic LocalStorage fallback (works in Node/Vitest & offline PWA)
function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function saveGameState(state: GameState): void {
  if (!hasLocalStorage()) return;
  try {
    const serialized = JSON.stringify(state);
    window.localStorage.setItem(SAVE_KEY, serialized);
  } catch {
    // Ignore quota errors
  }
}

export function loadSavedGameState(): GameState | null {
  if (!hasLocalStorage()) return null;
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameState;
    if (!parsed || !parsed.id || !Array.isArray(parsed.players)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearSavedGameState(): void {
  if (!hasLocalStorage()) return;
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // Ignore
  }
}

export function serializeGameState(state: GameState): string {
  return JSON.stringify(state);
}

export function deserializeGameState(json: string): GameState {
  const parsed = JSON.parse(json) as GameState;
  if (!parsed || !parsed.id || !Array.isArray(parsed.players) || !Array.isArray(parsed.drawPile)) {
    throw new Error('无效的游戏存档格式');
  }
  return parsed;
}

export function loadSettings(): UserSettings {
  if (!hasLocalStorage()) return { ...DEFAULT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: UserSettings): void {
  if (!hasLocalStorage()) return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

export function loadMatchRecords(): MatchRecord[] {
  if (!hasLocalStorage()) return [];
  try {
    const raw = window.localStorage.getItem(STATS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as MatchRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendMatchRecord(record: MatchRecord): MatchRecord[] {
  const current = loadMatchRecords();
  const next = [record, ...current].slice(0, 100);
  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(STATS_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function clearMatchRecords(): void {
  if (!hasLocalStorage()) return;
  try {
    window.localStorage.removeItem(STATS_KEY);
  } catch {
    // Ignore
  }
}
