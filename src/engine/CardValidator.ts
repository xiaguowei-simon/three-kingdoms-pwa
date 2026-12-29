import { CARD_DEFINITIONS, getCardColor, isSlashCard } from '@/data/cards/cards';
import { getHero } from '@/data/heroes/heroes';
import {
  CardInstance,
  CardKey,
  GameState,
  PlayerState,
  SkillId,
} from '@/types/game';
import {
  getAttackRange,
  getDistance,
  isInAttackRange,
  isInTrickDistance1,
} from './DistanceCalculator';
import { getAllPlayerCardCount, getEquippedCards, getPlayer } from './GameState';

export interface CardPlayability {
  usable: boolean;
  reason?: string;
  needsTarget: boolean;
  minTargets: number;
  maxTargets: number;
  validTargetIds: string[];
  /** For collateral (借刀杀人): map from weapon holder ID -> valid victim IDs */
  collateralVictims?: Record<string, string[]>;
}

export function canUseMoreSlash(state: GameState, player: PlayerState): boolean {
  if (player.heroId === 'zhangfei') return true; // 咆哮
  if (player.equip.weapon?.key === 'crossbow') return true; // 诸葛连弩
  return state.turnFlags.slashUsedCount < 1;
}

/**
 * Evaluate whether `player` can play `card` (optionally transformed as `asCardKey`) during their Play Phase,
 * returning valid targets and a human-readable Chinese reason if unusable.
 */
export function evaluateCardPlayability(
  state: GameState,
  playerId: string,
  card: CardInstance,
  asCardKey?: CardKey
): CardPlayability {
  const player = getPlayer(state, playerId);
  const key = asCardKey ?? card.key;
  const def = CARD_DEFINITIONS[key];

  if (state.status !== 'playing') {
    return { usable: false, reason: '对局未在进行中', needsTarget: false, minTargets: 0, maxTargets: 0, validTargetIds: [] };
  }
  if (!player.alive) {
    return { usable: false, reason: '角色已阵亡', needsTarget: false, minTargets: 0, maxTargets: 0, validTargetIds: [] };
  }
  if (
    state.pendingPrompt?.type !== 'play_phase' ||
    state.pendingPrompt.playerId !== playerId
  ) {
    return { usable: false, reason: '当前处于响应阶段', needsTarget: false, minTargets: 0, maxTargets: 0, validTargetIds: [] };
  }

  const others = state.players.filter((p) => p.alive && p.id !== playerId);

  // === 基本牌 ===
  if (isSlashCard(key)) {
    if (!canUseMoreSlash(state, player)) {
      return {
        usable: false,
        reason: '本回合已经使用过【杀】',
        needsTarget: true,
        minTargets: 1,
        maxTargets: 1,
        validTargetIds: [],
      };
    }
    const validTargetIds = others
      .filter((t) => {
        if (!isInAttackRange(state, playerId, t.id)) return false;
        // 诸葛亮【空城】不能成为杀的目标
        if (t.heroId === 'zhugeliang' && t.hand.length === 0) return false;
        return true;
      })
      .map((t) => t.id);

    if (validTargetIds.length === 0) {
      return {
        usable: false,
        reason: `攻击范围（${getAttackRange(player)}）内没有合法目标`,
        needsTarget: true,
        minTargets: 1,
        maxTargets: 1,
        validTargetIds: [],
      };
    }

    // 方天画戟: last hand card slash can target up to 3 targets
    const isHalberdBonus =
      player.equip.weapon?.key === 'halberd' &&
      player.hand.length === 1 &&
      player.hand[0].id === card.id;

    return {
      usable: true,
      needsTarget: true,
      minTargets: 1,
      maxTargets: isHalberdBonus ? Math.min(3, validTargetIds.length) : 1,
      validTargetIds,
    };
  }

  if (key === 'dodge') {
    return {
      usable: false,
      reason: '【闪】仅能在响应【杀】或【万箭齐发】时使用',
      needsTarget: false,
      minTargets: 0,
      maxTargets: 0,
      validTargetIds: [],
    };
  }

  if (key === 'peach') {
    if (player.hp >= player.maxHp) {
      return {
        usable: false,
        reason: '当前体力已满，无需使用【桃】',
        needsTarget: false,
        minTargets: 0,
        maxTargets: 0,
        validTargetIds: [],
      };
    }
    return { usable: true, needsTarget: false, minTargets: 0, maxTargets: 0, validTargetIds: [playerId] };
  }

  if (key === 'wine') {
    if (state.turnFlags.wineUsedCount >= 1) {
      return {
        usable: false,
        reason: '本回合出牌阶段已经使用过【酒】',
        needsTarget: false,
        minTargets: 0,
        maxTargets: 0,
        validTargetIds: [],
      };
    }
    return { usable: true, needsTarget: false, minTargets: 0, maxTargets: 0, validTargetIds: [playerId] };
  }

  // === 普通锦囊 ===
  if (key === 'nullification') {
    return {
      usable: false,
      reason: '【无懈可击】仅能在锦囊牌生效前响应使用',
      needsTarget: false,
      minTargets: 0,
      maxTargets: 0,
      validTargetIds: [],
    };
  }

  if (key === 'ex_nihilo' || key === 'peach_garden' || key === 'harvest') {
    return { usable: true, needsTarget: false, minTargets: 0, maxTargets: 0, validTargetIds: [playerId] };
  }

  if (key === 'barbarians' || key === 'archery') {
    if (others.length === 0) {
      return { usable: false, reason: '当前没有其他存活角色', needsTarget: false, minTargets: 0, maxTargets: 0, validTargetIds: [] };
    }
    return { usable: true, needsTarget: false, minTargets: 0, maxTargets: 0, validTargetIds: others.map((o) => o.id) };
  }

  if (key === 'duel') {
    const validTargetIds = others
      .filter((t) => !(t.heroId === 'zhugeliang' && t.hand.length === 0))
      .map((t) => t.id);
    if (validTargetIds.length === 0) {
      return { usable: false, reason: '当前没有可决斗的目标（空城不可指定）', needsTarget: true, minTargets: 1, maxTargets: 1, validTargetIds: [] };
    }
    return { usable: true, needsTarget: true, minTargets: 1, maxTargets: 1, validTargetIds };
  }

  if (key === 'dismantle') {
    const validTargetIds = others
      .filter((t) => getAllPlayerCardCount(t, true, true, true) > 0)
      .map((t) => t.id);
    if (validTargetIds.length === 0) {
      return { usable: false, reason: '没有可拆牌的目标（其他角色区域均无牌）', needsTarget: true, minTargets: 1, maxTargets: 1, validTargetIds: [] };
    }
    return { usable: true, needsTarget: true, minTargets: 1, maxTargets: 1, validTargetIds };
  }

  if (key === 'snatch') {
    const validTargetIds = others
      .filter((t) => {
        if (t.heroId === 'luxun') return false; // 谦逊
        if (!isInTrickDistance1(state, playerId, t.id)) return false;
        return getAllPlayerCardCount(t, true, true, true) > 0;
      })
      .map((t) => t.id);
    if (validTargetIds.length === 0) {
      return {
        usable: false,
        reason: '距离 1 以内没有可顺手牵羊的合法目标',
        needsTarget: true,
        minTargets: 1,
        maxTargets: 1,
        validTargetIds: [],
      };
    }
    return { usable: true, needsTarget: true, minTargets: 1, maxTargets: 1, validTargetIds };
  }

  if (key === 'collateral') {
    const collateralVictims: Record<string, string[]> = {};
    const validHolders: string[] = [];
    for (const holder of others) {
      if (!holder.equip.weapon) continue;
      const victims = state.players
        .filter(
          (v) =>
            v.alive &&
            v.id !== holder.id &&
            isInAttackRange(state, holder.id, v.id) &&
            !(v.heroId === 'zhugeliang' && v.hand.length === 0)
        )
        .map((v) => v.id);
      if (victims.length > 0) {
        validHolders.push(holder.id);
        collateralVictims[holder.id] = victims;
      }
    }
    if (validHolders.length === 0) {
      return {
        usable: false,
        reason: '场上没有装备武器且攻击范围内有目标的其他角色',
        needsTarget: true,
        minTargets: 2,
        maxTargets: 2,
        validTargetIds: [],
      };
    }
    return {
      usable: true,
      needsTarget: true,
      minTargets: 2,
      maxTargets: 2,
      validTargetIds: validHolders,
      collateralVictims,
    };
  }

  // === 延时锦囊 ===
  if (key === 'indulgence') {
    const validTargetIds = others
      .filter((t) => {
        if (t.heroId === 'luxun') return false; // 谦逊
        if (t.judgeZone.some((j) => j.trickKey === 'indulgence')) return false;
        return true;
      })
      .map((t) => t.id);
    if (validTargetIds.length === 0) {
      return { usable: false, reason: '没有可放置【乐不思蜀】的目标', needsTarget: true, minTargets: 1, maxTargets: 1, validTargetIds: [] };
    }
    return { usable: true, needsTarget: true, minTargets: 1, maxTargets: 1, validTargetIds };
  }

  if (key === 'supply_shortage') {
    const validTargetIds = others
      .filter((t) => {
        if (!isInTrickDistance1(state, playerId, t.id)) return false;
        if (t.judgeZone.some((j) => j.trickKey === 'supply_shortage')) return false;
        return true;
      })
      .map((t) => t.id);
    if (validTargetIds.length === 0) {
      return { usable: false, reason: '距离 1 以内没有可放置【兵粮寸断】的目标', needsTarget: true, minTargets: 1, maxTargets: 1, validTargetIds: [] };
    }
    return { usable: true, needsTarget: true, minTargets: 1, maxTargets: 1, validTargetIds };
  }

  if (key === 'lightning') {
    if (player.judgeZone.some((j) => j.trickKey === 'lightning')) {
      return { usable: false, reason: '你的判定区已有【闪电】', needsTarget: false, minTargets: 0, maxTargets: 0, validTargetIds: [] };
    }
    return { usable: true, needsTarget: false, minTargets: 0, maxTargets: 0, validTargetIds: [playerId] };
  }

  // === 装备牌 ===
  if (def.category === 'equip') {
    return { usable: true, needsTarget: false, minTargets: 0, maxTargets: 0, validTargetIds: [playerId] };
  }

  return { usable: false, reason: '暂不可使用此牌', needsTarget: false, minTargets: 0, maxTargets: 0, validTargetIds: [] };
}

/** Return the specific Chinese reason why a target cannot be selected for a card */
export function getTargetInvalidReason(
  state: GameState,
  playerId: string,
  card: CardInstance,
  targetId: string,
  asCardKey?: CardKey
): string | null {
  const key = asCardKey ?? card.key;
  const target = getPlayer(state, targetId);
  if (!target.alive) return '该角色已阵亡';
  if (targetId === playerId) return '不能指定自己';

  if (isSlashCard(key)) {
    if (target.heroId === 'zhugeliang' && target.hand.length === 0) {
      return '目标处于【空城】状态，不可成为【杀】的目标';
    }
    const dist = getDistance(state, playerId, targetId);
    const range = getAttackRange(getPlayer(state, playerId));
    if (dist > range) {
      return `目标距离为 ${dist}，超出攻击范围（${range}）`;
    }
  }
  if (key === 'duel' && target.heroId === 'zhugeliang' && target.hand.length === 0) {
    return '目标处于【空城】状态，不可成为【决斗】的目标';
  }
  if (key === 'snatch') {
    if (target.heroId === 'luxun') return '目标拥有【谦逊】，不可成为【顺手牵羊】目标';
    if (!isInTrickDistance1(state, playerId, targetId)) return '目标距离大于 1';
    if (getAllPlayerCardCount(target, true, true, true) === 0) return '目标没有任何牌';
  }
  if (key === 'dismantle' && getAllPlayerCardCount(target, true, true, true) === 0) {
    return '目标没有任何牌';
  }
  if (key === 'indulgence') {
    if (target.heroId === 'luxun') return '目标拥有【谦逊】，不可成为【乐不思蜀】目标';
    if (target.judgeZone.some((j) => j.trickKey === 'indulgence')) return '目标判定区已有【乐不思蜀】';
  }
  if (key === 'supply_shortage') {
    if (!isInTrickDistance1(state, playerId, targetId)) return '目标距离大于 1';
    if (target.judgeZone.some((j) => j.trickKey === 'supply_shortage')) return '目标判定区已有【兵粮寸断】';
  }
  return null;
}

export interface ActiveSkillAvailability {
  skillId: SkillId;
  usable: boolean;
  reason?: string;
}

/** Check which active play-phase skills a player can currently activate */
export function getPlayPhaseActiveSkills(
  state: GameState,
  playerId: string
): ActiveSkillAvailability[] {
  const player = getPlayer(state, playerId);
  if (!player.alive) return [];
  const isPlayPhase =
    state.pendingPrompt?.type === 'play_phase' && state.pendingPrompt.playerId === playerId;
  const usedOnce = new Set(state.turnFlags.usedOnceSkills);
  const others = state.players.filter((p) => p.alive && p.id !== playerId);
  const allOwnCards = [...player.hand, ...getEquippedCards(player)];
  const result: ActiveSkillAvailability[] = [];

  const push = (skillId: SkillId, usable: boolean, reason?: string) => {
    result.push({
      skillId,
      usable: isPlayPhase && usable,
      reason: isPlayPhase ? reason : '仅限自己出牌阶段发动',
    });
  };

  switch (player.heroId) {
    case 'liubei': {
      push('rende', player.hand.length > 0 && others.length > 0, player.hand.length === 0 ? '没有可给出的手牌' : undefined);
      if (player.identity === 'lord') {
        const hasShuAlly = others.some((o) => getHero(o.heroId).faction === 'shu');
        const hasSlashTarget = others.some(
          (t) => isInAttackRange(state, playerId, t.id) && !(t.heroId === 'zhugeliang' && t.hand.length === 0)
        );
        push(
          'jijiang',
          canUseMoreSlash(state, player) && hasShuAlly && hasSlashTarget,
          !hasShuAlly
            ? '场上没有其他蜀势力角色'
            : !canUseMoreSlash(state, player)
            ? '本回合已经使用过【杀】'
            : '攻击范围内无合法目标'
        );
      }
      break;
    }
    case 'guanyu': {
      const hasRed = allOwnCards.some((c) => getCardColor(c.suit) === 'red');
      const canSlash = canUseMoreSlash(state, player);
      const hasTarget = others.some(
        (t) => isInAttackRange(state, playerId, t.id) && !(t.heroId === 'zhugeliang' && t.hand.length === 0)
      );
      push(
        'wusheng',
        hasRed && canSlash && hasTarget,
        !hasRed ? '没有红色牌可转化' : !canSlash ? '本回合已出过【杀】' : '攻击范围内无目标'
      );
      break;
    }
    case 'zhaoyun': {
      const hasDodge = player.hand.some((c) => c.key === 'dodge');
      const canSlash = canUseMoreSlash(state, player);
      const hasTarget = others.some(
        (t) => isInAttackRange(state, playerId, t.id) && !(t.heroId === 'zhugeliang' && t.hand.length === 0)
      );
      push(
        'longdan',
        hasDodge && canSlash && hasTarget,
        !hasDodge ? '手牌中没有【闪】' : !canSlash ? '本回合已出过【杀】' : '攻击范围内无目标'
      );
      break;
    }
    case 'sunquan': {
      push(
        'zhiheng',
        !usedOnce.has('zhiheng') && allOwnCards.length > 0,
        usedOnce.has('zhiheng') ? '该技能本回合已经发动' : '没有可弃置的牌'
      );
      break;
    }
    case 'ganning': {
      const hasBlack = allOwnCards.some((c) => getCardColor(c.suit) === 'black');
      const hasTarget = others.some((o) => getAllPlayerCardCount(o, true, true, true) > 0);
      push('qixi', hasBlack && hasTarget, !hasBlack ? '没有黑色牌' : '没有有牌的目标');
      break;
    }
    case 'huanggai': {
      push('kurou', player.hp > 0, undefined);
      break;
    }
    case 'zhouyu': {
      push(
        'fanjian',
        !usedOnce.has('fanjian') && player.hand.length > 0 && others.length > 0,
        usedOnce.has('fanjian') ? '该技能本回合已经发动' : '需要至少 1 张手牌'
      );
      break;
    }
    case 'daqiao': {
      const hasDiamond = allOwnCards.some((c) => c.suit === 'diamond');
      const hasTarget = others.some(
        (o) => o.heroId !== 'luxun' && !o.judgeZone.some((j) => j.trickKey === 'indulgence')
      );
      push('guose', hasDiamond && hasTarget, !hasDiamond ? '没有方块牌' : '没有可贴乐不思蜀的目标');
      break;
    }
    case 'sunshangxiang': {
      const hasMaleInjured = others.some(
        (o) => getHero(o.heroId).gender === 'male' && o.hp < o.maxHp
      );
      push(
        'jieyin',
        !usedOnce.has('jieyin') && player.hand.length >= 2 && hasMaleInjured,
        usedOnce.has('jieyin')
          ? '该技能本回合已经发动'
          : player.hand.length < 2
          ? '需要弃置 2 张手牌'
          : '场上没有已受伤的男性角色'
      );
      break;
    }
    case 'huatuo': {
      const hasInjured = state.players.some((p) => p.alive && p.hp < p.maxHp);
      push(
        'qingnang',
        !usedOnce.has('qingnang') && player.hand.length >= 1 && hasInjured,
        usedOnce.has('qingnang')
          ? '该技能本回合已经发动'
          : player.hand.length < 1
          ? '需要至少 1 张手牌'
          : '场上没有已受伤的角色'
      );
      break;
    }
    case 'diaochan': {
      const males = others.filter((o) => getHero(o.heroId).gender === 'male');
      push(
        'lijian',
        !usedOnce.has('lijian') && allOwnCards.length >= 1 && males.length >= 2,
        usedOnce.has('lijian')
          ? '该技能本回合已经发动'
          : allOwnCards.length < 1
          ? '需要弃置 1 张牌'
          : '需要至少两名其他男性角色'
      );
      break;
    }
    default:
      break;
  }

  return result;
}

/** Check if player has Serpent Spear available to synthesize a Slash from 2 hand cards */
export function canUseSerpentSpear(state: GameState, playerId: string, forPlayPhase: boolean): boolean {
  const player = getPlayer(state, playerId);
  if (!player.alive || player.equip.weapon?.key !== 'serpent_spear') return false;
  if (player.hand.length < 2) return false;
  if (forPlayPhase) {
    if (!canUseMoreSlash(state, player)) return false;
    const hasTarget = state.players.some(
      (t) =>
        t.alive &&
        t.id !== playerId &&
        isInAttackRange(state, playerId, t.id) &&
        !(t.heroId === 'zhugeliang' && t.hand.length === 0)
    );
    return hasTarget;
  }
  return true;
}

/** Cards usable as a Slash response (normal slash, fire/thunder slash, Guan Yu red cards, Zhao Yun dodge) */
export function getSlashResponseCardIds(player: PlayerState): string[] {
  const ids: string[] = [];
  for (const c of player.hand) {
    if (isSlashCard(c.key)) ids.push(c.id);
    else if (player.heroId === 'guanyu' && getCardColor(c.suit) === 'red') ids.push(c.id);
    else if (player.heroId === 'zhaoyun' && c.key === 'dodge') ids.push(c.id);
  }
  if (player.heroId === 'guanyu') {
    for (const eq of getEquippedCards(player)) {
      if (getCardColor(eq.suit) === 'red') ids.push(eq.id);
    }
  }
  return ids;
}

/** Cards usable as a Dodge response (dodge, Zhen Ji black hand, Zhao Yun slash) */
export function getDodgeResponseCardIds(player: PlayerState): string[] {
  const ids: string[] = [];
  for (const c of player.hand) {
    if (c.key === 'dodge') ids.push(c.id);
    else if (player.heroId === 'zhenji' && getCardColor(c.suit) === 'black') ids.push(c.id);
    else if (player.heroId === 'zhaoyun' && isSlashCard(c.key)) ids.push(c.id);
  }
  return ids;
}

/** Cards usable as a Peach (or Wine if self-dying, or Hua Tuo Jijiu red card off-turn) */
export function getPeachResponseCardIds(
  state: GameState,
  player: PlayerState,
  dyingPlayerId: string
): string[] {
  const ids: string[] = [];
  const isSelf = player.id === dyingPlayerId;
  const isOffTurn = state.currentTurnPlayerId !== player.id;

  for (const c of player.hand) {
    if (c.key === 'peach') ids.push(c.id);
    else if (isSelf && c.key === 'wine') ids.push(c.id);
    else if (player.heroId === 'huatuo' && isOffTurn && getCardColor(c.suit) === 'red') {
      ids.push(c.id);
    }
  }
  if (player.heroId === 'huatuo' && isOffTurn) {
    for (const eq of getEquippedCards(player)) {
      if (getCardColor(eq.suit) === 'red') ids.push(eq.id);
    }
  }
  return ids;
}
