import { buildDeck } from '@/data/cards/cards';
import { getHero, HERO_LIST } from '@/data/heroes/heroes';
import { getDefaultIdentities } from '@/data/identities/identities';
import {
  CardInstance,
  EquipSlot,
  GameConfig,
  GameLogEntry,
  GameState,
  HeroId,
  Identity,
  PlayerState,
  TurnFlags,
  VisualEffectEvent,
} from '@/types/game';
import { createSeed, shuffleInPlace } from '@/utils/rng';

const AI_NAMES = [
  '谋士·荀攸',
  '虎将·典韦',
  '儒将·鲁肃',
  '名士·庞统',
  '先锋·徐晃',
  '都督·陆抗',
  '豪杰·太史慈',
];

export function createEmptyTurnFlags(): TurnFlags {
  return {
    slashUsedCount: 0,
    wineUsedCount: 0,
    wineBuffActive: false,
    luoyiActive: false,
    playedOrDisposedSlash: false,
    rendeGivenCount: 0,
    rendeHealedThisTurn: false,
    usedOnceSkills: [],
    skipJudge: false,
    skipDraw: false,
    skipPlay: false,
    skipDiscard: false,
  };
}

let logSeq = 0;
let fxSeq = 0;

export function addLog(
  state: GameState,
  type: GameLogEntry['type'],
  text: string,
  actorId?: string,
  targetIds?: string[]
): void {
  logSeq += 1;
  state.logs.push({
    id: `log_${state.turnCount}_${logSeq}`,
    turn: state.turnCount,
    round: state.round,
    timestamp: Date.now(),
    type,
    actorId,
    targetIds,
    text,
  });
  // Keep recent 400 log entries to avoid unbounded memory
  if (state.logs.length > 400) {
    state.logs.splice(0, state.logs.length - 400);
  }
}

export function pushFx(
  state: GameState,
  fx: Omit<VisualEffectEvent, 'id' | 'createdAt'>
): void {
  fxSeq += 1;
  state.fxQueue.push({
    ...fx,
    id: `fx_${fxSeq}_${Date.now()}`,
    createdAt: Date.now(),
  });
  if (state.fxQueue.length > 24) {
    state.fxQueue.splice(0, state.fxQueue.length - 24);
  }
}

export function getPlayer(state: GameState, playerId: string): PlayerState {
  const found = state.players.find((p) => p.id === playerId);
  if (!found) {
    throw new Error(`Player not found: ${playerId}`);
  }
  return found;
}

export function getPlayerDisplayName(state: GameState, playerId: string): string {
  const p = state.players.find((x) => x.id === playerId);
  if (!p) return '未知角色';
  const hero = getHero(p.heroId);
  return p.isHuman ? `${hero.name}(你)` : hero.name;
}

export function initAIInference(players: PlayerState[]): GameState['aiInference'] {
  const nonLords = players.filter((p) => p.identity !== 'lord');
  const totalNonLord = Math.max(1, nonLords.length);
  const loyalCount = nonLords.filter((p) => p.identity === 'loyalist').length;
  const rebelCount = nonLords.filter((p) => p.identity === 'rebel').length;
  const renegadeCount = nonLords.filter((p) => p.identity === 'renegade').length;

  const beliefs: GameState['aiInference']['beliefs'] = {};
  for (const p of nonLords) {
    beliefs[p.id] = {
      loyalist: loyalCount / totalNonLord,
      rebel: rebelCount / totalNonLord,
      renegade: renegadeCount / totalNonLord,
      hostilityToLord: 0,
      helpToLord: 0,
    };
  }
  return { beliefs };
}

/**
 * Create a new game in hero_select phase with shuffled identities and candidate hero pools.
 */
export function createInitialGameState(config: GameConfig): GameState {
  const rngHolder = { rngState: createSeed(config.seed) };
  const playerCount = config.mode === 'duel_2p' ? 2 : Math.max(2, Math.min(8, config.playerCount));
  const identities: Identity[] = config.identityDistribution
    ? [...config.identityDistribution]
    : getDefaultIdentities(playerCount, config.mode);

  shuffleInPlace(identities, rngHolder);

  // Place human at seat 0; rotate identities so seats are natural while still random
  const players: PlayerState[] = [];
  for (let i = 0; i < playerCount; i++) {
    const id = i === 0 ? 'p_human' : `p_ai_${i}`;
    const identity = identities[i] ?? 'rebel';
    players.push({
      id,
      name: i === 0 ? config.humanName || '主公玩家' : AI_NAMES[(i - 1) % AI_NAMES.length],
      seatIndex: i,
      isHuman: i === 0,
      aiDifficulty: i === 0 ? undefined : config.aiDifficulty,
      identity,
      identityRevealed: identity === 'lord',
      heroId: 'caocao', // placeholder until hero_select finishes
      hp: 4,
      maxHp: 4,
      alive: true,
      hand: [],
      equip: {
        weapon: null,
        armor: null,
        horse_minus: null,
        horse_plus: null,
        treasure: null,
      },
      judgeZone: [],
      extraTurnQueued: false,
      stats: {
        damageDealt: 0,
        damageTaken: 0,
        kills: 0,
        rescues: 0,
        cardsUsed: 0,
        skillsActivated: 0,
      },
    });
  }

  const lord = players.find((p) => p.identity === 'lord') ?? players[0];
  const allHeroIds = shuffleInPlace(
    HERO_LIST.map((h) => h.id),
    rngHolder
  );
  const choiceCount = Math.max(3, Math.min(8, config.heroChoiceCount || 5));

  // Lord gets classic lord heroes prioritized + random fill
  const preferredLords: HeroId[] = ['caocao', 'liubei', 'sunquan'];
  const lordPool: HeroId[] = [];
  for (const lh of preferredLords) {
    if (lordPool.length < Math.min(3, choiceCount)) {
      lordPool.push(lh);
    }
  }
  for (const h of allHeroIds) {
    if (lordPool.length >= choiceCount) break;
    if (!lordPool.includes(h)) lordPool.push(h);
  }

  let lordHeroId: HeroId | undefined;
  let stage: 'lord_pick' | 'player_pick' = 'lord_pick';
  const assignedHeroes: Record<string, HeroId> = {};

  // If AI is lord, AI immediately chooses a hero so human sees the public Lord hero!
  if (!lord.isHuman) {
    lordHeroId = lordPool[0];
    assignedHeroes[lord.id] = lordHeroId;
    stage = 'player_pick';
  }

  const remainingForHuman = allHeroIds.filter((h) => h !== lordHeroId);
  const humanCandidates = lord.isHuman
    ? lordPool
    : remainingForHuman.slice(0, choiceCount);

  const deck = shuffleInPlace(buildDeck(config.deckMode), rngHolder);

  const state: GameState = {
    id: `game_${Date.now()}_${rngHolder.rngState}`,
    version: 1,
    config: { ...config, playerCount },
    status: 'hero_select',
    rngState: rngHolder.rngState,
    round: 1,
    turnCount: 0,
    currentTurnPlayerId: lord.id,
    currentPhase: 'start',
    turnFlags: createEmptyTurnFlags(),
    players,
    drawPile: deck,
    discardPile: [],
    activeTableCards: [],
    stack: [],
    pendingPrompt: null,
    heroSelection: {
      lordId: lord.id,
      lordCandidates: lordPool,
      lordHeroId,
      humanCandidates,
      assignedHeroes,
      stage,
    },
    aiInference: initAIInference(players),
    logs: [],
    fxQueue: [],
    lastUpdatedAt: Date.now(),
  };

  addLog(
    state,
    'system',
    `对局创建完成（${playerCount} 人场 · ${config.deckMode === 'ex_junzheng' ? '军争牌堆' : '标准牌堆'}）。主公为 ${lord.name}。`
  );
  if (lordHeroId) {
    addLog(state, 'identity', `主公 ${lord.name} 选择了武将【${getHero(lordHeroId).name}】。`, lord.id);
  }

  return state;
}

/**
 * Complete hero selection for human & remaining AI players, apply Lord +1 HP rule (4+ players),
 * deal 4 starting cards to everyone, and push the Lord's first turn frame!
 */
export function selectHumanHeroAndStart(state: GameState, chosenHeroId: HeroId): GameState {
  if (state.status !== 'hero_select' || !state.heroSelection) return state;

  const human = state.players.find((p) => p.isHuman)!;
  const lord = state.players.find((p) => p.identity === 'lord') ?? state.players[0];

  const used = new Set<HeroId>(Object.values(state.heroSelection.assignedHeroes));
  if (used.has(chosenHeroId)) {
    throw new Error(`Hero already selected: ${chosenHeroId}`);
  }

  state.heroSelection.assignedHeroes[human.id] = chosenHeroId;
  state.heroSelection.humanSelectedHeroId = chosenHeroId;
  used.add(chosenHeroId);
  if (human.id === lord.id) {
    state.heroSelection.lordHeroId = chosenHeroId;
  }

  const remainingPool = shuffleInPlace(
    HERO_LIST.map((h) => h.id).filter((id) => !used.has(id)),
    state
  );

  for (const p of state.players) {
    if (!state.heroSelection.assignedHeroes[p.id]) {
      const picked = remainingPool.shift()!;
      state.heroSelection.assignedHeroes[p.id] = picked;
      used.add(picked);
    }
    const hid = state.heroSelection.assignedHeroes[p.id];
    const heroDef = getHero(hid);
    const isStandardLordBonus =
      p.identity === 'lord' &&
      state.config.mode !== 'duel_2p' &&
      state.config.mode !== 'tutorial' &&
      state.players.length >= 4;
    p.heroId = hid;
    p.maxHp = heroDef.maxHp + (isStandardLordBonus ? 1 : 0);
    p.hp = p.maxHp;
  }

  state.heroSelection.stage = 'complete';
  state.status = 'playing';

  // Deal 4 initial cards to each player in clockwise order starting from Lord
  const order = state.players
    .slice()
    .sort((a, b) => a.seatIndex - b.seatIndex);
  const lordIdx = order.findIndex((p) => p.id === lord.id);
  const orderedFromLord =
    lordIdx >= 0 ? [...order.slice(lordIdx), ...order.slice(0, lordIdx)] : order;

  for (const p of orderedFromLord) {
    drawCards(state, p.id, 4, true);
  }

  addLog(
    state,
    'system',
    `全员选将完毕！每人分发 4 张起始手牌，由主公【${getHero(lord.heroId).name}】率先行动。`,
    lord.id
  );

  state.currentTurnPlayerId = lord.id;
  state.turnCount = 1;
  state.round = 1;
  state.currentPhase = 'start';
  state.turnFlags = createEmptyTurnFlags();
  state.stack = [{ kind: 'turn_phase', playerId: lord.id, phase: 'start', substep: 0 }];
  state.lastUpdatedAt = Date.now();
  return state;
}

/**
 * Draw `count` cards from drawPile, automatically reshuffling discardPile if depleted.
 */
export function drawCards(
  state: GameState,
  playerId: string,
  count: number,
  silent = false
): CardInstance[] {
  const player = getPlayer(state, playerId);
  const drawn: CardInstance[] = [];

  for (let i = 0; i < count; i++) {
    const card = drawOneFromDeck(state);
    if (!card) break;
    player.hand.push(card);
    drawn.push(card);
  }

  if (!silent && drawn.length > 0) {
    addLog(
      state,
      'card',
      `${getPlayerDisplayName(state, playerId)} 摸了 ${drawn.length} 张牌。`,
      playerId
    );
  }
  return drawn;
}

/** Pop 1 card from top of drawPile, reshuffling discardPile when empty */
export function drawOneFromDeck(state: GameState): CardInstance | null {
  if (state.drawPile.length === 0) {
    if (state.discardPile.length === 0) {
      return null;
    }
    state.drawPile = shuffleInPlace([...state.discardPile], state);
    state.discardPile = [];
    addLog(state, 'system', `摸牌堆已耗尽，已将弃牌堆 ${state.drawPile.length} 张牌重新洗混。`);
  }
  return state.drawPile.shift() ?? null;
}

/** Remove card from player's hand or equip zone and return it + where it came from */
export function removeCardFromPlayer(
  state: GameState,
  playerId: string,
  cardId: string
): { card: CardInstance; from: 'hand' | EquipSlot | 'judge' } | null {
  const player = getPlayer(state, playerId);
  const handIdx = player.hand.findIndex((c) => c.id === cardId);
  if (handIdx !== -1) {
    const [card] = player.hand.splice(handIdx, 1);
    onAfterLoseHandCard(state, playerId);
    return { card, from: 'hand' };
  }

  const slots: EquipSlot[] = ['weapon', 'armor', 'horse_minus', 'horse_plus', 'treasure'];
  for (const slot of slots) {
    if (player.equip[slot]?.id === cardId) {
      const card = player.equip[slot]!;
      player.equip[slot] = null;
      onAfterLoseEquip(state, playerId, card);
      return { card, from: slot };
    }
  }

  const jIdx = player.judgeZone.findIndex((j) => j.card.id === cardId);
  if (jIdx !== -1) {
    const [slot] = player.judgeZone.splice(jIdx, 1);
    return { card: slot.card, from: 'judge' };
  }

  return null;
}

/** Trigger Lu Xun's 连营 (Lianying) whenever Lu Xun loses his last hand card while alive */
export function onAfterLoseHandCard(state: GameState, playerId: string): void {
  const player = getPlayer(state, playerId);
  if (!player.alive) return;
  if (player.heroId === 'luxun' && player.hand.length === 0) {
    const drawn = drawCards(state, playerId, 1, true);
    if (drawn.length > 0) {
      player.stats.skillsActivated += 1;
      addLog(state, 'skill', `${getPlayerDisplayName(state, playerId)} 发动【连营】，失去最后一张手牌后摸了 1 张牌。`, playerId);
      pushFx(state, { type: 'skill', sourceId: playerId, label: '连营' });
    }
  }
}

/** Trigger Silver Lion heal (+1 HP) and Sun Shangxiang's 枭姬 (+2 cards) on losing equipment */
export function onAfterLoseEquip(state: GameState, playerId: string, card: CardInstance): void {
  const player = getPlayer(state, playerId);
  if (!player.alive) return;

  if (card.key === 'silver_lion' && player.hp < player.maxHp) {
    player.hp = Math.min(player.maxHp, player.hp + 1);
    addLog(state, 'heal', `${getPlayerDisplayName(state, playerId)} 失去【白银狮子】，回复 1 点体力。`, playerId);
    pushFx(state, { type: 'heal', targetId: playerId, label: '+1', amount: 1 });
  }

  if (player.heroId === 'sunshangxiang') {
    const drawn = drawCards(state, playerId, 2, true);
    if (drawn.length > 0) {
      player.stats.skillsActivated += 1;
      addLog(state, 'skill', `${getPlayerDisplayName(state, playerId)} 发动【枭姬】，失去装备牌后摸了 ${drawn.length} 张牌。`, playerId);
      pushFx(state, { type: 'skill', sourceId: playerId, label: '枭姬' });
    }
  }
}

/** Equip a card into player's equip zone, discarding any replaced equipment cleanly */
export function equipCard(state: GameState, playerId: string, card: CardInstance, slot: EquipSlot): void {
  const player = getPlayer(state, playerId);
  const old = player.equip[slot];
  player.equip[slot] = card;
  if (old) {
    state.discardPile.push(old);
    onAfterLoseEquip(state, playerId, old);
  }
  pushFx(state, { type: 'equip', targetId: playerId, label: card.key, card });
}

/** Discard a list of cards directly to discardPile (preventing duplicate card IDs) */
export function moveCardsToDiscard(state: GameState, cards: CardInstance[]): void {
  const existing = new Set(state.discardPile.map((c) => c.id));
  for (const c of cards) {
    if (!existing.has(c.id)) {
      state.discardPile.push(c);
      existing.add(c.id);
    }
  }
}

/** Count total cards in player's hand + equip + judge zone */
export function getAllPlayerCardCount(
  player: PlayerState,
  includeHand = true,
  includeEquip = true,
  includeJudge = false
): number {
  let total = 0;
  if (includeHand) total += player.hand.length;
  if (includeEquip) {
    if (player.equip.weapon) total += 1;
    if (player.equip.armor) total += 1;
    if (player.equip.horse_minus) total += 1;
    if (player.equip.horse_plus) total += 1;
    if (player.equip.treasure) total += 1;
  }
  if (includeJudge) total += player.judgeZone.length;
  return total;
}

/** Get all equipment cards currently worn by player */
export function getEquippedCards(player: PlayerState): CardInstance[] {
  const list: CardInstance[] = [];
  if (player.equip.weapon) list.push(player.equip.weapon);
  if (player.equip.armor) list.push(player.equip.armor);
  if (player.equip.horse_minus) list.push(player.equip.horse_minus);
  if (player.equip.horse_plus) list.push(player.equip.horse_plus);
  if (player.equip.treasure) list.push(player.equip.treasure);
  return list;
}

/**
 * Sanitized view of GameState for a specific viewer (human or AI).
 * Strictly hides other players' hand cards and unrevealed identities!
 */
export interface SanitizedPlayerView extends Omit<PlayerState, 'hand' | 'identity'> {
  handCount: number;
  hand: CardInstance[]; // empty for non-viewer players
  identity: Identity | null; // null if not revealed and not viewer
}

export interface VisibleGameState {
  id: string;
  status: GameState['status'];
  round: number;
  turnCount: number;
  currentTurnPlayerId: string;
  currentPhase: GameState['currentPhase'];
  turnFlags: TurnFlags;
  drawPileCount: number;
  discardPileCount: number;
  topDiscardCard: CardInstance | null;
  activeTableCards: CardInstance[];
  players: SanitizedPlayerView[];
  pendingPrompt: GameState['pendingPrompt'];
  aiInference: GameState['aiInference'];
  logs: GameLogEntry[];
  fxQueue: VisualEffectEvent[];
  result?: GameState['result'];
  config: GameConfig;
}

export function getVisibleGameState(state: GameState, viewerId: string): VisibleGameState {
  return {
    id: state.id,
    status: state.status,
    round: state.round,
    turnCount: state.turnCount,
    currentTurnPlayerId: state.currentTurnPlayerId,
    currentPhase: state.currentPhase,
    turnFlags: state.turnFlags,
    drawPileCount: state.drawPile.length,
    discardPileCount: state.discardPile.length,
    topDiscardCard: state.discardPile[state.discardPile.length - 1] ?? null,
    activeTableCards: state.activeTableCards,
    players: state.players.map((p) => {
      const isSelf = p.id === viewerId;
      const showIdentity = isSelf || p.identityRevealed || state.status === 'finished';
      return {
        ...p,
        handCount: p.hand.length,
        hand: isSelf ? p.hand : [],
        identity: showIdentity ? p.identity : null,
      };
    }),
    pendingPrompt: state.pendingPrompt,
    aiInference: state.aiInference,
    logs: state.logs,
    fxQueue: state.fxQueue,
    result: state.result,
    config: state.config,
  };
}
