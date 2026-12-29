import { create } from 'zustand';
import { chooseAIAction } from '@/ai/AIPlayer';
import { TUTORIAL_LESSONS } from '@/data/tutorials/tutorials';
import { stepEngine, submitAction } from '@/engine/GameEngine';
import { createInitialGameState, getPlayer, selectHumanHeroAndStart } from '@/engine/GameState';
import {
  appendMatchRecord,
  clearMatchRecords,
  clearSavedGameState,
  loadMatchRecords,
  loadSavedGameState,
  loadSettings,
  saveGameState,
  saveSettings,
} from '@/storage/storage';
import {
  GameConfig,
  GameState,
  HeroId,
  MatchRecord,
  PlayerAction,
  UserSettings,
} from '@/types/game';
import { soundEngine } from '@/utils/sound';

export type AppRoute =
  | 'home'
  | 'setup'
  | 'board'
  | 'multiplayer'
  | 'heroes'
  | 'cards'
  | 'tutorial'
  | 'stats'
  | 'settings';

interface GameStoreState {
  route: AppRoute;
  game: GameState | null;
  hasSavedGame: boolean;
  settings: UserSettings;
  matches: MatchRecord[];
  lastError: string | null;
  recordedGameId: string | null;
  aiThinking: boolean;

  navigate: (route: AppRoute) => void;
  startNewGame: (config: GameConfig) => void;
  startPracticeWithHero: (heroId: HeroId) => void;
  startTutorialLesson: (lessonId: string) => void;
  selectHero: (heroId: HeroId) => void;
  resumeSavedGame: () => void;
  abandonGame: () => void;
  clearSave: () => void;
  dispatchHumanAction: (action: PlayerAction) => boolean;
  stepAIOnce: () => void;
  updateSettings: (patch: Partial<UserSettings>) => void;
  toggleFavoriteHero: (heroId: HeroId) => void;
  resetMatches: () => void;
  clearError: () => void;
}

const initialSettings = loadSettings();
soundEngine.enabled = initialSettings.soundEnabled;
soundEngine.volume = initialSettings.soundVolume;

function playFxSound(game: GameState) {
  const latest = game.fxQueue[game.fxQueue.length - 1];
  if (!latest) return;
  switch (latest.type) {
    case 'damage':
      soundEngine.playDamage();
      break;
    case 'heal':
      soundEngine.playHeal();
      break;
    case 'skill':
      soundEngine.playSkill();
      break;
    case 'equip':
      soundEngine.playEquip();
      break;
    case 'death':
      soundEngine.playDeath();
      break;
    case 'card_play':
      if (latest.label.includes('杀')) soundEngine.playSlash();
      else if (latest.label.includes('闪')) soundEngine.playDodge();
      else soundEngine.playCard();
      break;
    default:
      break;
  }
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  route: 'home',
  game: null,
  hasSavedGame: Boolean(loadSavedGameState()),
  settings: initialSettings,
  matches: loadMatchRecords(),
  lastError: null,
  recordedGameId: null,
  aiThinking: false,

  navigate: (route) => set({ route, lastError: null }),

  startNewGame: (config) => {
    const state = createInitialGameState({
      ...config,
      humanName: get().settings.playerName || '主公',
    });
    saveGameState(state);
    set({
      game: { ...state },
      hasSavedGame: true,
      route: 'board',
      lastError: null,
      recordedGameId: null,
    });
  },

  startPracticeWithHero: (heroId) => {
    const settings = get().settings;
    const state = createInitialGameState({
      mode: 'duel_2p',
      deckMode: settings.defaultDeckMode,
      playerCount: 2,
      aiDifficulty: settings.defaultDifficulty,
      heroChoiceCount: 5,
      humanName: settings.playerName || '主公',
    });
    // Ensure chosen hero isn't already taken by AI lord
    if (state.heroSelection && state.heroSelection.lordHeroId === heroId) {
      state.heroSelection.lordHeroId = heroId === 'caocao' ? 'liubei' : 'caocao';
      state.heroSelection.assignedHeroes[state.heroSelection.lordId] = state.heroSelection.lordHeroId;
    }
    selectHumanHeroAndStart(state, heroId);
    stepEngine(state);
    saveGameState(state);
    set({
      game: { ...state },
      hasSavedGame: true,
      route: 'board',
      lastError: null,
      recordedGameId: null,
    });
  },

  startTutorialLesson: (lessonId) => {
    const lesson = TUTORIAL_LESSONS.find((l) => l.id === lessonId);
    if (!lesson) return;
    const state = lesson.buildScenario(get().settings.playerName || '主公');
    set({
      game: { ...state },
      route: 'board',
      lastError: null,
      recordedGameId: null,
    });
  },

  selectHero: (heroId) => {
    const current = get().game;
    if (!current || current.status !== 'hero_select') return;
    const clone: GameState = structuredClone(current);
    selectHumanHeroAndStart(clone, heroId);
    stepEngine(clone);
    saveGameState(clone);
    soundEngine.playSkill();
    set({ game: clone, hasSavedGame: true, lastError: null });
  },

  resumeSavedGame: () => {
    const saved = loadSavedGameState();
    if (!saved) {
      set({ hasSavedGame: false, lastError: '没有可恢复的本地存档' });
      return;
    }
    set({ game: saved, route: 'board', lastError: null });
  },

  abandonGame: () => {
    clearSavedGameState();
    set({ game: null, hasSavedGame: false, route: 'home', lastError: null });
  },

  clearSave: () => {
    clearSavedGameState();
    set({ hasSavedGame: false });
  },

  dispatchHumanAction: (action) => {
    const current = get().game;
    if (!current || current.status !== 'playing') return false;
    const human = current.players.find((p) => p.isHuman);
    if (!human) return false;

    const clone: GameState = structuredClone(current);
    const res = submitAction(clone, human.id, action);
    if (!res.ok) {
      set({ lastError: res.error ?? '操作不合法' });
      return false;
    }

    playFxSound(clone);
    if (clone.config.mode !== 'tutorial') {
      saveGameState(clone);
    }

    finalizeIfFinished(clone, get, set);
    set({ game: clone, hasSavedGame: clone.config.mode !== 'tutorial' ? true : get().hasSavedGame, lastError: null });
    return true;
  },

  stepAIOnce: () => {
    const current = get().game;
    if (!current || current.status !== 'playing' || !current.pendingPrompt) return;
    const actor = getPlayer(current, current.pendingPrompt.playerId);
    if (actor.isHuman) return;

    const clone: GameState = structuredClone(current);
    const action = chooseAIAction(clone, actor.id, actor.aiDifficulty ?? clone.config.aiDifficulty);
    let res = submitAction(clone, actor.id, action);
    // Failsafe fallback so AI NEVER stalls under any edge case
    if (!res.ok) {
      const prompt = clone.pendingPrompt;
      if (prompt?.canPass) {
        res = submitAction(clone, actor.id, { type: 'pass' });
      } else if (prompt?.type === 'discard_phase' && prompt.minCards) {
        const p = getPlayer(clone, actor.id);
        res = submitAction(clone, actor.id, {
          type: 'discard_cards',
          cardIds: p.hand.slice(0, prompt.minCards).map((c) => c.id),
        });
      }
    }

    playFxSound(clone);
    if (clone.config.mode !== 'tutorial') {
      saveGameState(clone);
    }
    finalizeIfFinished(clone, get, set);
    set({ game: clone, aiThinking: false });
  },

  updateSettings: (patch) => {
    const next = { ...get().settings, ...patch };
    saveSettings(next);
    soundEngine.enabled = next.soundEnabled;
    soundEngine.volume = next.soundVolume;
    set({ settings: next });
  },

  toggleFavoriteHero: (heroId) => {
    const favs = get().settings.favoriteHeroes;
    const nextFavs = favs.includes(heroId)
      ? favs.filter((id) => id !== heroId)
      : [...favs, heroId];
    get().updateSettings({ favoriteHeroes: nextFavs });
  },

  resetMatches: () => {
    clearMatchRecords();
    set({ matches: [] });
  },

  clearError: () => set({ lastError: null }),
}));

function finalizeIfFinished(
  state: GameState,
  get: () => GameStoreState,
  set: (partial: Partial<GameStoreState>) => void
) {
  if (state.status !== 'finished' || !state.result) return;
  if (get().recordedGameId === state.id) return;

  if (state.result.humanWon) soundEngine.playVictory();
  else soundEngine.playDefeat();

  // Tutorial completion
  if (state.config.mode === 'tutorial' && state.config.tutorialId && state.result.humanWon) {
    const completed = get().settings.completedTutorials;
    if (!completed.includes(state.config.tutorialId)) {
      get().updateSettings({
        completedTutorials: [...completed, state.config.tutorialId],
      });
    }
    set({ recordedGameId: state.id });
    return;
  }

  // Record match stats & clear autosave since match ended
  clearSavedGameState();
  const human = state.players.find((p) => p.isHuman);
  if (human) {
    const record: MatchRecord = {
      id: state.id,
      date: state.result.finishedAt,
      mode: state.config.mode,
      playerCount: state.config.playerCount,
      deckMode: state.config.deckMode,
      aiDifficulty: state.config.aiDifficulty,
      humanHeroId: human.heroId,
      humanIdentity: human.identity,
      won: state.result.humanWon,
      winnerFaction: state.result.winnerFaction,
      reason: state.result.reason,
      turns: state.result.turns,
      damageDealt: human.stats.damageDealt,
      damageTaken: human.stats.damageTaken,
      kills: human.stats.kills,
      rescues: human.stats.rescues,
      cardsUsed: human.stats.cardsUsed,
      skillsActivated: human.stats.skillsActivated,
    };
    const nextMatches = appendMatchRecord(record);
    set({ matches: nextMatches, recordedGameId: state.id, hasSavedGame: false });
  }
}
