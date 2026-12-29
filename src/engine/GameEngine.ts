import { rebalanceBeliefsAfterReveal, recordPublicAction } from '@/ai/AIIdentity';
import { CARD_DEFINITIONS, formatRank, getCardColor, isSlashCard, SUIT_NAME, SUIT_SYMBOL } from '@/data/cards/cards';
import { getHero } from '@/data/heroes/heroes';
import { IDENTITY_INFO } from '@/data/identities/identities';
import {
  CardInstance,
  CardKey,
  DamageElement,
  GameState,
  PendingPrompt,
  PlayerAction,
  ResolutionFrame,
  Suit,
} from '@/types/game';
import { nextInt } from '@/utils/rng';
import {
  canUseSerpentSpear,
  evaluateCardPlayability,
  getDodgeResponseCardIds,
  getPeachResponseCardIds,
  getSlashResponseCardIds,
} from './CardValidator';
import { getAlivePlayers, getAlivePlayersFrom, isInAttackRange } from './DistanceCalculator';
import {
  addLog,
  createEmptyTurnFlags,
  drawCards,
  drawOneFromDeck,
  equipCard,
  getAllPlayerCardCount,
  getEquippedCards,
  getPlayer,
  getPlayerDisplayName,
  moveCardsToDiscard,
  pushFx,
  removeCardFromPlayer,
} from './GameState';
import { executeActivePlaySkill } from './SkillExecutor';
import { checkVictory } from './VictoryChecker';

let promptSeq = 0;
function nextPromptId(tag: string): string {
  promptSeq += 1;
  return `prm_${tag}_${promptSeq}`;
}

function flushTableCards(state: GameState, cards: CardInstance[]): void {
  const stillOnTable = removeFromActiveTable(state, cards);
  moveCardsToDiscard(state, stillOnTable);
}

function removeFromActiveTable(state: GameState, cards: CardInstance[]): CardInstance[] {
  const ids = new Set(cards.map((c) => c.id));
  const kept: CardInstance[] = [];
  state.activeTableCards = state.activeTableCards.filter((c) => {
    if (ids.has(c.id)) {
      kept.push(c);
      return false;
    }
    return true;
  });
  return kept;
}

function checkAndFinishGame(state: GameState): boolean {
  const res = checkVictory(state);
  if (!res) return false;
  state.status = 'finished';
  state.result = res;
  state.stack = [];
  state.pendingPrompt = null;
  for (const p of state.players) {
    p.identityRevealed = true;
  }
  addLog(state, 'system', `【胜负已分】${res.reason}`);
  state.lastUpdatedAt = Date.now();
  return true;
}

/** Check if Huang Yueying triggers 集智 when using a non-delayed trick card */
function maybeTriggerJizhi(state: GameState, playerId: string, effectiveKey: CardKey): void {
  const p = getPlayer(state, playerId);
  if (!p.alive || p.heroId !== 'huangyueying') return;
  const def = CARD_DEFINITIONS[effectiveKey];
  if (def.category === 'trick') {
    const drawn = drawCards(state, playerId, 1, true);
    if (drawn.length > 0) {
      p.stats.skillsActivated += 1;
      addLog(state, 'skill', `${getPlayerDisplayName(state, playerId)} 发动【集智】，摸了一张牌。`, playerId);
      pushFx(state, { type: 'skill', sourceId: playerId, label: '集智' });
    }
  }
}

/** Push a Nullification check frame ONLY if at least one alive player holds a Nullification */
function pushNullificationIfAny(
  state: GameState,
  trickName: string,
  targetName: string,
  parentCallback: Extract<ResolutionFrame, { kind: 'nullification' }>['parentCallback']
): boolean {
  const hasAny = state.players.some(
    (p) => p.alive && p.hand.some((c) => c.key === 'nullification')
  );
  if (!hasAny) {
    state.lastNullified = false;
    return false;
  }
  const order = getAlivePlayersFrom(state, state.currentTurnPlayerId).map((p) => p.id);
  state.lastNullified = false;
  state.stack.push({
    kind: 'nullification',
    trickName,
    targetName,
    isCountering: false,
    currentlyNullified: false,
    askerOrder: order,
    askerIndex: 0,
    parentCallback,
  });
  return true;
}

function advanceToNextTurn(state: GameState, finishedPlayerId: string): void {
  if (checkAndFinishGame(state)) return;

  const finishedPlayer = getPlayer(state, finishedPlayerId);
  let nextPlayerId: string | null = null;

  if (finishedPlayer.alive && finishedPlayer.extraTurnQueued) {
    finishedPlayer.extraTurnQueued = false;
    nextPlayerId = finishedPlayer.id;
  } else {
    const alive = getAlivePlayers(state);
    if (alive.length === 0) return;
    // Find next alive seat clockwise after finishedPlayer.seatIndex
    const sorted = alive.slice().sort((a, b) => a.seatIndex - b.seatIndex);
    const next = sorted.find((p) => p.seatIndex > finishedPlayer.seatIndex) ?? sorted[0];
    nextPlayerId = next.id;
    // Increment round when wrapping around to Lord (or first seat)
    const lord = state.players.find((p) => p.identity === 'lord') ?? sorted[0];
    if (nextPlayerId === lord.id || next.seatIndex <= finishedPlayer.seatIndex) {
      state.round += 1;
    }
  }

  state.turnCount += 1;
  state.currentTurnPlayerId = nextPlayerId;
  state.currentPhase = 'start';
  state.turnFlags = createEmptyTurnFlags();
  state.stack = [{ kind: 'turn_phase', playerId: nextPlayerId, phase: 'start', substep: 0 }];
  addLog(
    state,
    'phase',
    `—— 第 ${state.turnCount} 回合：${getPlayerDisplayName(state, nextPlayerId)} 行动 ——`,
    nextPlayerId
  );
}

/**
 * Core deterministic stepping loop: advances synchronous frames on `state.stack`
 * until `state.status === 'finished'` OR `state.pendingPrompt` is set for human/AI input.
 */
export function stepEngine(state: GameState): GameState {
  if (state.status !== 'playing') return state;
  if (state.pendingPrompt) return state;

  let guard = 0;
  const MAX_STEPS = 450;

  while (state.status === 'playing' && !state.pendingPrompt && guard < MAX_STEPS) {
    guard += 1;

    if (checkAndFinishGame(state)) break;

    if (state.stack.length === 0) {
      advanceToNextTurn(state, state.currentTurnPlayerId);
      continue;
    }

    const frame = state.stack[state.stack.length - 1];
    processTopFrame(state, frame);
  }

  state.lastUpdatedAt = Date.now();
  return state;
}

function processTopFrame(state: GameState, frame: ResolutionFrame): void {
  switch (frame.kind) {
    case 'turn_phase':
      stepTurnPhase(state, frame);
      return;
    case 'use_card':
      stepUseCard(state, frame);
      return;
    case 'slash_target':
      stepSlashTarget(state, frame);
      return;
    case 'nullification':
      stepNullification(state, frame);
      return;
    case 'judge':
      stepJudge(state, frame);
      return;
    case 'damage':
      stepDamage(state, frame);
      return;
    case 'dying':
      stepDying(state, frame);
      return;
    case 'death':
      stepDeath(state, frame);
      return;
    case 'duel':
      stepDuel(state, frame);
      return;
    case 'harvest':
      stepHarvest(state, frame);
      return;
    case 'collateral':
      stepCollateral(state, frame);
      return;
    case 'delayed_trick_resolve':
      stepDelayedTrick(state, frame);
      return;
    case 'pick_card_from_player':
      stepPickCardFromPlayer(state, frame);
      return;
    case 'skill_luoshen':
      stepSkillLuoshen(state, frame);
      return;
    case 'skill_guanxing':
      stepSkillGuanxing(state, frame);
      return;
    case 'skill_tuxi':
      stepSkillTuxi(state, frame);
      return;
    case 'skill_ganglie':
      stepSkillGanglie(state, frame);
      return;
    case 'skill_yiji':
      stepSkillYiji(state, frame);
      return;
    case 'skill_fanjian':
      stepSkillFanjian(state, frame);
      return;
    case 'skill_jijiang':
      stepSkillJijiang(state, frame);
      return;
    case 'skill_hujia':
      stepSkillHujia(state, frame);
      return;
  }
}

// ============================================================================
// 1. Turn Phase Progression
// ============================================================================

function stepTurnPhase(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'turn_phase' }>
): void {
  const player = getPlayer(state, frame.playerId);
  if (!player.alive) {
    state.stack.pop();
    advanceToNextTurn(state, frame.playerId);
    return;
  }

  state.currentPhase = frame.phase;

  switch (frame.phase) {
    case 'start': {
      if (frame.substep === 0) {
        frame.substep = 1;
        // 诸葛亮【观星】
        if (player.heroId === 'zhugeliang') {
          const count = Math.min(5, getAlivePlayers(state).length);
          const cards: CardInstance[] = [];
          for (let i = 0; i < count; i++) {
            const c = drawOneFromDeck(state);
            if (c) cards.push(c);
          }
          if (cards.length > 0) {
            state.stack.push({
              kind: 'skill_guanxing',
              playerId: player.id,
              cards,
              step: 'prompt',
            });
            return;
          }
        }
        // 甄姬【洛神】
        if (player.heroId === 'zhenji') {
          state.stack.push({
            kind: 'skill_luoshen',
            playerId: player.id,
            step: 'ask',
          });
          return;
        }
      }
      frame.phase = 'judge';
      frame.substep = 0;
      return;
    }

    case 'judge': {
      if (state.turnFlags.skipJudge || player.judgeZone.length === 0) {
        frame.phase = 'draw';
        frame.substep = 0;
        return;
      }
      // LIFO: last placed delayed trick resolves first
      const slot = player.judgeZone.pop()!;
      state.stack.push({
        kind: 'delayed_trick_resolve',
        playerId: player.id,
        slot,
        step: 'check_nullify',
      });
      return;
    }

    case 'draw': {
      if (state.turnFlags.skipDraw) {
        addLog(state, 'phase', `${getPlayerDisplayName(state, player.id)} 跳过了摸牌阶段。`, player.id);
        frame.phase = 'play';
        frame.substep = 0;
        return;
      }

      if (frame.substep === 0) {
        frame.substep = 1;
        // 张辽【突袭】
        if (player.heroId === 'zhangliao') {
          const targets = state.players.filter(
            (p) => p.alive && p.id !== player.id && p.hand.length > 0
          );
          if (targets.length > 0) {
            state.stack.push({
              kind: 'skill_tuxi',
              playerId: player.id,
              step: 'ask',
              pickedTargetIds: [],
            });
            return;
          }
        }
        // 许褚【裸衣】
        if (player.heroId === 'xuchu') {
          state.pendingPrompt = {
            id: nextPromptId('luoyi'),
            type: 'choose_yes_no',
            playerId: player.id,
            message: '是否发动【裸衣】？（少摸一张牌，本回合【杀】与【决斗】伤害 +1）',
            skillOrEquipName: '裸衣',
            canPass: true,
          };
          return;
        }
      }

      if (!state.turnFlags.skipDraw) {
        let count = 2;
        if (player.heroId === 'zhouyu') {
          count += 1; // 英姿
          player.stats.skillsActivated += 1;
          addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 发动【英姿】，多摸一张牌。`, player.id);
          pushFx(state, { type: 'skill', sourceId: player.id, label: '英姿' });
        }
        if (state.turnFlags.luoyiActive) {
          count = Math.max(0, count - 1);
        }
        drawCards(state, player.id, count);
      }
      frame.phase = 'play';
      frame.substep = 0;
      return;
    }

    case 'play': {
      if (state.turnFlags.skipPlay) {
        addLog(state, 'phase', `${getPlayerDisplayName(state, player.id)} 跳过了出牌阶段。`, player.id);
        frame.phase = 'discard';
        frame.substep = 0;
        return;
      }

      state.pendingPrompt = {
        id: nextPromptId('play'),
        type: 'play_phase',
        playerId: player.id,
        message: '出牌阶段：请选择要使用的卡牌、发动的技能，或点击“结束出牌”。',
        canPass: true,
      };
      return;
    }

    case 'discard': {
      if (state.turnFlags.skipDiscard) {
        frame.phase = 'end';
        frame.substep = 0;
        return;
      }
      // 吕蒙【克己】
      if (
        player.heroId === 'lumeng' &&
        !state.turnFlags.playedOrDisposedSlash &&
        frame.substep === 0
      ) {
        frame.substep = 1;
        if (player.hand.length > Math.max(0, player.hp)) {
          player.stats.skillsActivated += 1;
          state.turnFlags.skipDiscard = true;
          addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 发动【克己】，跳过弃牌阶段。`, player.id);
          pushFx(state, { type: 'skill', sourceId: player.id, label: '克己' });
          frame.phase = 'end';
          frame.substep = 0;
          return;
        }
      }

      const maxHand = Math.max(0, player.hp);
      const excess = player.hand.length - maxHand;
      if (excess <= 0) {
        frame.phase = 'end';
        frame.substep = 0;
        return;
      }

      state.pendingPrompt = {
        id: nextPromptId('discard'),
        type: 'discard_phase',
        playerId: player.id,
        message: `弃牌阶段：手牌上限为 ${maxHand}，请弃置 ${excess} 张手牌。`,
        minCards: excess,
        maxCards: excess,
        allowedCardIds: player.hand.map((c) => c.id),
        canPass: false,
      };
      return;
    }

    case 'end': {
      // 貂蝉【闭月】
      if (player.heroId === 'diaochan' && frame.substep === 0) {
        frame.substep = 1;
        const drawn = drawCards(state, player.id, 1, true);
        if (drawn.length > 0) {
          player.stats.skillsActivated += 1;
          addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 发动【闭月】，回合结束时摸了一张牌。`, player.id);
          pushFx(state, { type: 'skill', sourceId: player.id, label: '闭月' });
        }
      }
      state.stack.pop();
      advanceToNextTurn(state, player.id);
      return;
    }
  }
}

// ============================================================================
// 2. Card Resolution
// ============================================================================

function stepUseCard(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'use_card' }>
): void {
  const source = getPlayer(state, frame.sourceId);
  const key = frame.effectiveKey;

  if (frame.step === 'init') {
    maybeTriggerJizhi(state, frame.sourceId, key);

    // Basic cards
    if (isSlashCard(key)) {
      frame.step = 'resolve_target';
      return;
    }

    if (key === 'peach') {
      if (source.alive && source.hp < source.maxHp) {
        source.hp = Math.min(source.maxHp, source.hp + 1);
        addLog(state, 'heal', `${getPlayerDisplayName(state, source.id)} 使用【桃】，回复 1 点体力。`, source.id);
        pushFx(state, { type: 'heal', targetId: source.id, label: '+1', amount: 1 });
      }
      flushTableCards(state, frame.tableCards);
      state.stack.pop();
      return;
    }

    if (key === 'wine') {
      state.turnFlags.wineUsedCount += 1;
      state.turnFlags.wineBuffActive = true;
      addLog(state, 'card', `${getPlayerDisplayName(state, source.id)} 使用【酒】，本回合下一张【杀】伤害 +1。`, source.id);
      pushFx(state, { type: 'skill', sourceId: source.id, label: '酒意' });
      flushTableCards(state, frame.tableCards);
      state.stack.pop();
      return;
    }

    // Special complex tricks
    if (key === 'duel') {
      const targetId = frame.targets[0];
      state.stack.pop();
      const target = getPlayer(state, targetId);
      state.stack.push({
        kind: 'duel',
        sourceId: source.id,
        targetId,
        currentResponderId: targetId,
        otherId: source.id,
        card: frame.card,
        requiredSlashes: source.heroId === 'lvbu' ? 2 : 1,
        slashesPlayed: 0,
        damageBoost: state.turnFlags.luoyiActive ? 1 : 0,
        step: 'check_nullify',
      });
      // Keep table card on activeTableCards until duel ends
      if (!target.alive) {
        flushTableCards(state, frame.tableCards);
        state.stack.pop();
      }
      return;
    }

    if (key === 'harvest') {
      state.stack.pop();
      const targets = getAlivePlayersFrom(state, source.id).map((p) => p.id);
      flushTableCards(state, frame.tableCards);
      state.stack.push({
        kind: 'harvest',
        sourceId: source.id,
        targets,
        targetIndex: 0,
        revealedCards: [],
        step: 'init',
      });
      return;
    }

    if (key === 'collateral') {
      const [holderId, victimId] = frame.targets;
      state.stack.pop();
      flushTableCards(state, frame.tableCards);
      state.stack.push({
        kind: 'collateral',
        sourceId: source.id,
        holderId,
        victimId,
        card: frame.card,
        step: 'check_nullify',
      });
      return;
    }

    // Standard target-by-target tricks (ex_nihilo, dismantle, snatch, barbarians, archery, peach_garden)
    frame.step = 'check_nullify';
    return;
  }

  // Target loop finished
  if (frame.targetIndex >= frame.targets.length) {
    flushTableCards(state, frame.tableCards);
    state.stack.pop();
    return;
  }

  const targetId = frame.targets[frame.targetIndex];
  const target = getPlayer(state, targetId);
  if (!target.alive) {
    frame.targetIndex += 1;
    frame.step = isSlashCard(key) ? 'resolve_target' : 'check_nullify';
    return;
  }

  // Slash target resolution
  if (isSlashCard(key)) {
    const element: DamageElement =
      key === 'fire_slash'
        ? 'fire'
        : key === 'thunder_slash'
        ? 'thunder'
        : 'normal';

    frame.targetIndex += 1;
    state.stack.push({
      kind: 'slash_target',
      sourceId: source.id,
      targetId,
      card: frame.card,
      element,
      damageAmount: 1 + (frame.damageBoost ?? 0),
      ignoreArmor: source.equip.weapon?.key === 'qinggang',
      unblockable: false,
      requiredDodges: source.heroId === 'lvbu' ? 2 : 1,
      dodgedCount: 0,
      step: 'start',
      tableCards: frame.tableCards,
    });
    return;
  }

  // Trick Nullification Window
  if (frame.step === 'check_nullify') {
    frame.step = 'resolve_target';
    // Vine Armor (藤甲) ignores Barbarians & Archery before nullification
    if (
      (key === 'barbarians' || key === 'archery') &&
      target.equip.armor?.key === 'vine_armor'
    ) {
      addLog(
        state,
        'card',
        `${getPlayerDisplayName(state, targetId)} 装备【藤甲】，【${CARD_DEFINITIONS[key].name}】对其无效。`,
        targetId
      );
      frame.targetIndex += 1;
      frame.step = 'check_nullify';
      return;
    }

    if (
      pushNullificationIfAny(
        state,
        CARD_DEFINITIONS[key].name,
        getPlayerDisplayName(state, targetId),
        'use_card'
      )
    ) {
      return;
    }
  }

  // Resolve Trick Effect on current target
  if (frame.step === 'resolve_target') {
    const wasNullified = state.lastNullified;
    state.lastNullified = false;
    frame.targetIndex += 1;
    frame.step = 'check_nullify';

    if (wasNullified) {
      addLog(
        state,
        'card',
        `【${CARD_DEFINITIONS[key].name}】对 ${getPlayerDisplayName(state, targetId)} 的效果被【无懈可击】抵消。`,
        targetId
      );
      return;
    }

    switch (key) {
      case 'ex_nihilo': {
        drawCards(state, targetId, 2);
        return;
      }
      case 'peach_garden': {
        if (target.hp < target.maxHp) {
          target.hp = Math.min(target.maxHp, target.hp + 1);
          addLog(state, 'heal', `${getPlayerDisplayName(state, targetId)} 因【桃园结义】回复 1 点体力。`, targetId);
          pushFx(state, { type: 'heal', targetId, label: '+1', amount: 1 });
        }
        return;
      }
      case 'dismantle': {
        if (getAllPlayerCardCount(target, true, true, true) > 0) {
          state.stack.push({
            kind: 'pick_card_from_player',
            actorId: source.id,
            targetId,
            mode: 'discard',
            includeHand: true,
            includeEquip: true,
            includeJudge: true,
            reason: '过河拆桥',
          });
        }
        return;
      }
      case 'snatch': {
        if (getAllPlayerCardCount(target, true, true, true) > 0) {
          state.stack.push({
            kind: 'pick_card_from_player',
            actorId: source.id,
            targetId,
            mode: 'obtain',
            includeHand: true,
            includeEquip: true,
            includeJudge: true,
            reason: '顺手牵羊',
          });
        }
        return;
      }
      case 'barbarians': {
        const slashIds = getSlashResponseCardIds(target);
        const canSpear = canUseSerpentSpear(state, targetId, false);
        const canJijiang =
          target.heroId === 'liubei' &&
          target.identity === 'lord' &&
          state.players.some((p) => p.alive && p.id !== targetId && getHero(p.heroId).faction === 'shu');

        if (slashIds.length === 0 && !canSpear && !canJijiang) {
          // Immediately take 1 damage
          state.stack.push({
            kind: 'damage',
            sourceId: source.id,
            targetId,
            amount: 1,
            element: 'normal',
            card: frame.card,
            tableCards: frame.tableCards,
            step: 'modify',
            actualDamage: 1,
            yijiRemaining: 0,
          });
          return;
        }
        state.pendingPrompt = {
          id: nextPromptId('resp_slash_nm'),
          type: 'respond_slash',
          playerId: targetId,
          message: `响应【南蛮入侵】：请打出一张【杀】，否则受到 ${getPlayerDisplayName(state, source.id)} 的 1 点伤害。`,
          allowedCardIds: slashIds,
          requiredCount: 1,
          canPass: true,
          sourcePlayerId: source.id,
          triggerCard: frame.card,
        };
        return;
      }
      case 'archery': {
        // Bagua check first if wearing Bagua
        if (target.equip.armor?.key === 'bagua') {
          state.pendingPrompt = {
            id: nextPromptId('bagua_archery'),
            type: 'choose_yes_no',
            playerId: targetId,
            message: '响应【万箭齐发】：是否发动【八卦阵】进行判定？',
            skillOrEquipName: '八卦阵',
            canPass: true,
            sourcePlayerId: source.id,
            triggerCard: frame.card,
          };
          // Rewind targetIndex slightly by pushing a tiny marker? Simpler: handle directly in submitAction for archery bagua!
          // Let's keep it clean: set a temporary tag in detail
          state.pendingPrompt.detail = `archery_bagua|${source.id}|${targetId}`;
          return;
        }
        promptArcheryDodge(state, source.id, targetId, frame.card, frame.tableCards);
        return;
      }
    }
  }
}

function promptArcheryDodge(
  state: GameState,
  sourceId: string,
  targetId: string,
  card: CardInstance,
  tableCards: CardInstance[]
): void {
  const target = getPlayer(state, targetId);
  const dodgeIds = getDodgeResponseCardIds(target);
  const canHujia =
    target.heroId === 'caocao' &&
    target.identity === 'lord' &&
    state.players.some((p) => p.alive && p.id !== targetId && getHero(p.heroId).faction === 'wei');

  if (dodgeIds.length === 0 && !canHujia) {
    state.stack.push({
      kind: 'damage',
      sourceId,
      targetId,
      amount: 1,
      element: 'normal',
      card,
      tableCards,
      step: 'modify',
      actualDamage: 1,
      yijiRemaining: 0,
    });
    return;
  }

  state.pendingPrompt = {
    id: nextPromptId('resp_dodge_wj'),
    type: 'respond_dodge',
    playerId: targetId,
    message: `响应【万箭齐发】：请打出一张【闪】，否则受到 ${getPlayerDisplayName(state, sourceId)} 的 1 点伤害。`,
    detail: `archery|${sourceId}`,
    allowedCardIds: dodgeIds,
    requiredCount: 1,
    canPass: true,
    sourcePlayerId: sourceId,
    triggerCard: card,
  };
}

// ============================================================================
// 3. Slash vs Single Target Resolution (All Weapons, Armors & Skills)
// ============================================================================

function stepSlashTarget(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'slash_target' }>
): void {
  const source = getPlayer(state, frame.sourceId);
  const target = getPlayer(state, frame.targetId);

  if (!target.alive) {
    state.stack.pop();
    return;
  }

  switch (frame.step) {
    case 'start': {
      // 朱雀羽扇: allow converting normal slash to fire slash
      if (
        source.equip.weapon?.key === 'zhuque_fan' &&
        frame.element === 'normal'
      ) {
        frame.step = 'double_swords';
        state.pendingPrompt = {
          id: nextPromptId('zhuque'),
          type: 'choose_yes_no',
          playerId: source.id,
          message: `是否发动【朱雀羽扇】，将此【杀】转为【火杀】攻击 ${getPlayerDisplayName(state, target.id)}？`,
          skillOrEquipName: '朱雀羽扇',
          detail: 'slash_zhuque',
          canPass: true,
        };
        return;
      }
      frame.step = 'double_swords';
      return;
    }

    case 'double_swords': {
      frame.step = 'tieqi';
      // 雌雄双股剑: opposite gender
      if (
        source.equip.weapon?.key === 'double_swords' &&
        getHero(source.heroId).gender !== getHero(target.heroId).gender
      ) {
        if (target.hand.length === 0) {
          drawCards(state, source.id, 1);
          addLog(state, 'skill', `${getPlayerDisplayName(state, source.id)} 触发【雌雄双股剑】，摸了一张牌。`, source.id);
        } else {
          state.pendingPrompt = {
            id: nextPromptId('double_swords'),
            type: 'choose_double_swords',
            playerId: target.id,
            message: `【雌雄双股剑】：请选择弃置一张手牌，或令 ${getPlayerDisplayName(state, source.id)} 摸一张牌。`,
            sourcePlayerId: source.id,
            canPass: false,
          };
          return;
        }
      }
      return;
    }

    case 'tieqi': {
      frame.step = 'liuli';
      // 马超【铁骑】
      if (source.heroId === 'machao') {
        state.pendingPrompt = {
          id: nextPromptId('tieqi'),
          type: 'choose_yes_no',
          playerId: source.id,
          message: `是否发动【铁骑】？（判定为红色则 ${getPlayerDisplayName(state, target.id)} 不能使用【闪】）`,
          skillOrEquipName: '铁骑',
          detail: 'slash_tieqi',
          canPass: true,
        };
        return;
      }
      return;
    }

    case 'liuli': {
      frame.step = 'armor_check';
      // 大乔【流离】
      if (target.heroId === 'daqiao' && getAllPlayerCardCount(target, true, true, false) > 0) {
        const redirectTargets = state.players
          .filter(
            (p) =>
              p.alive &&
              p.id !== target.id &&
              p.id !== source.id &&
              isInAttackRange(state, target.id, p.id)
          )
          .map((p) => p.id);
        if (redirectTargets.length > 0) {
          state.pendingPrompt = {
            id: nextPromptId('liuli'),
            type: 'choose_target',
            playerId: target.id,
            message: '是否发动【流离】？（弃置 1 张牌并将此【杀】转移给攻击范围内另一名角色）',
            detail: 'liuli_redirect',
            allowedTargetIds: redirectTargets,
            canPass: true,
            sourcePlayerId: source.id,
          };
          return;
        }
      }
      return;
    }

    case 'armor_check': {
      frame.step = 'bagua_check';
      if (!frame.ignoreArmor && target.equip.armor) {
        const armorKey = target.equip.armor.key;
        // 仁王盾: black slash invalid
        if (armorKey === 'renwang_shield' && getCardColor(frame.card.suit) === 'black') {
          addLog(
            state,
            'card',
            `${getPlayerDisplayName(state, target.id)} 的【仁王盾】抵挡了黑色【杀】！`,
            target.id
          );
          state.stack.pop();
          return;
        }
        // 藤甲: normal slash invalid
        if (armorKey === 'vine_armor' && frame.element === 'normal') {
          addLog(
            state,
            'card',
            `${getPlayerDisplayName(state, target.id)} 的【藤甲】抵挡了普通【杀】！`,
            target.id
          );
          state.stack.pop();
          return;
        }
      }
      return;
    }

    case 'bagua_check': {
      if (frame.unblockable) {
        frame.step = 'hit_ice_sword';
        return;
      }
      frame.step = 'wait_dodge';
      if (!frame.ignoreArmor && target.equip.armor?.key === 'bagua') {
        state.pendingPrompt = {
          id: nextPromptId('bagua_slash'),
          type: 'choose_yes_no',
          playerId: target.id,
          message: '是否发动【八卦阵】进行判定以抵消【杀】？',
          skillOrEquipName: '八卦阵',
          detail: 'slash_bagua',
          canPass: true,
          sourcePlayerId: source.id,
        };
        return;
      }
      return;
    }

    case 'wait_dodge': {
      if (frame.dodgedCount >= frame.requiredDodges) {
        frame.step = 'after_dodge_axe';
        return;
      }
      const dodgeIds = getDodgeResponseCardIds(target);
      const canHujia =
        target.heroId === 'caocao' &&
        target.identity === 'lord' &&
        state.players.some((p) => p.alive && p.id !== target.id && getHero(p.heroId).faction === 'wei');

      if (dodgeIds.length === 0 && !canHujia) {
        frame.step = 'hit_ice_sword';
        return;
      }
      const remain = frame.requiredDodges - frame.dodgedCount;
      state.pendingPrompt = {
        id: nextPromptId('resp_dodge_slash'),
        type: 'respond_dodge',
        playerId: target.id,
        message: `${getPlayerDisplayName(state, source.id)} 对你使用了【${CARD_DEFINITIONS[frame.card.key].name}】，请使用【闪】抵消（还需 ${remain} 张）。`,
        detail: 'slash_dodge',
        allowedCardIds: dodgeIds,
        requiredCount: remain,
        canPass: true,
        sourcePlayerId: source.id,
        triggerCard: frame.card,
      };
      return;
    }

    case 'after_dodge_axe': {
      frame.step = 'after_dodge_green_dragon';
      // 贯石斧: discard 2 other cards (excluding axe itself) to force hit
      if (source.alive && source.equip.weapon?.key === 'axe') {
        const discardable = [
          ...source.hand,
          ...getEquippedCards(source).filter((c) => c.id !== source.equip.weapon?.id),
        ];
        if (discardable.length >= 2) {
          state.pendingPrompt = {
            id: nextPromptId('axe'),
            type: 'choose_cards',
            playerId: source.id,
            message: '【杀】被闪避！是否发动【贯石斧】弃置 2 张牌强行命中？',
            detail: 'weapon_axe',
            minCards: 2,
            maxCards: 2,
            allowedCardIds: discardable.map((c) => c.id),
            canPass: true,
            skillOrEquipName: '贯石斧',
          };
          return;
        }
      }
      return;
    }

    case 'after_dodge_green_dragon': {
      // 青龙偃月刀: may play another Slash on the same target
      if (source.alive && target.alive && source.equip.weapon?.key === 'green_dragon') {
        const slashIds = getSlashResponseCardIds(source);
        if (slashIds.length > 0) {
          frame.step = 'done';
          state.pendingPrompt = {
            id: nextPromptId('green_dragon'),
            type: 'respond_slash',
            playerId: source.id,
            message: `【青龙偃月刀】：是否对 ${getPlayerDisplayName(state, target.id)} 追击使用一张【杀】？`,
            detail: `green_dragon|${target.id}`,
            allowedCardIds: slashIds,
            requiredCount: 1,
            canPass: true,
          };
          return;
        }
      }
      state.stack.pop();
      return;
    }

    case 'hit_ice_sword': {
      frame.step = 'hit_kylin_bow';
      // 寒冰剑: prevent damage and discard up to 2 cards from target
      if (
        source.alive &&
        source.equip.weapon?.key === 'ice_sword' &&
        getAllPlayerCardCount(target, true, true, false) > 0
      ) {
        state.pendingPrompt = {
          id: nextPromptId('ice_sword'),
          type: 'choose_yes_no',
          playerId: source.id,
          message: `是否发动【寒冰剑】，防止对 ${getPlayerDisplayName(state, target.id)} 的伤害并改为弃置其至多两张牌？`,
          skillOrEquipName: '寒冰剑',
          detail: 'weapon_ice_sword',
          canPass: true,
        };
        return;
      }
      return;
    }

    case 'hit_kylin_bow': {
      frame.step = 'deal_damage';
      // 麒麟弓: discard 1 horse of target
      if (
        source.alive &&
        source.equip.weapon?.key === 'kylin_bow' &&
        (target.equip.horse_minus || target.equip.horse_plus)
      ) {
        state.pendingPrompt = {
          id: nextPromptId('kylin_bow'),
          type: 'choose_yes_no',
          playerId: source.id,
          message: `是否发动【麒麟弓】，弃置 ${getPlayerDisplayName(state, target.id)} 的一张坐骑牌？`,
          skillOrEquipName: '麒麟弓',
          detail: 'weapon_kylin_bow',
          canPass: true,
        };
        return;
      }
      return;
    }

    case 'deal_damage': {
      let dmg = frame.damageAmount;
      // 古锭刀: +1 damage if target has 0 hand cards
      if (source.alive && source.equip.weapon?.key === 'guding_blade' && target.hand.length === 0) {
        dmg += 1;
        addLog(
          state,
          'skill',
          `${getPlayerDisplayName(state, source.id)} 触发【古锭刀】，目标无手牌伤害 +1！`,
          source.id
        );
      }
      // Clear silver lion reduction if 青釭剑 ignores armor
      state.stack.pop();
      state.stack.push({
        kind: 'damage',
        sourceId: source.id,
        targetId: target.id,
        amount: dmg,
        element: frame.element,
        card: frame.card,
        tableCards: frame.tableCards,
        step: 'modify',
        actualDamage: dmg,
        yijiRemaining: 0,
      });
      // Tag if Qinggang ignored armor
      if (frame.ignoreArmor) {
        const top = state.stack[state.stack.length - 1];
        if (top.kind === 'damage') {
          // Silver Lion is armor — Qinggang bypasses it; handle via flag in element check?
          // Let's check source weapon === qinggang inside stepDamage directly!
        }
      }
      return;
    }

    case 'done': {
      state.stack.pop();
      return;
    }
  }
}

// ============================================================================
// 4. Multi-Layer Nullification Stack
// ============================================================================

function stepNullification(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'nullification' }>
): void {
  while (frame.askerIndex < frame.askerOrder.length) {
    const pid = frame.askerOrder[frame.askerIndex];
    const p = getPlayer(state, pid);
    frame.askerIndex += 1;
    if (!p.alive) continue;
    const nulliCards = p.hand.filter((c) => c.key === 'nullification');
    if (nulliCards.length === 0) continue;

    state.pendingPrompt = {
      id: nextPromptId('nulli'),
      type: 'respond_nullification',
      playerId: pid,
      message: frame.isCountering
        ? `当前【无懈可击】正在生效（${frame.currentlyNullified ? '将抵消' : '将恢复'}【${frame.trickName}】），是否反制打出【无懈可击】？`
        : `【${frame.trickName}】即将对 ${frame.targetName} 生效，是否使用【无懈可击】抵消？`,
      allowedCardIds: nulliCards.map((c) => c.id),
      canPass: true,
    };
    return;
  }

  // Everyone passed -> finalize nullification result
  state.lastNullified = frame.currentlyNullified;
  state.stack.pop();
}

// ============================================================================
// 5. Judge Stack (Sima Yi Guicai + Guo Jia Tiandu)
// ============================================================================

function stepJudge(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'judge' }>
): void {
  const owner = getPlayer(state, frame.playerId);

  if (frame.step === 'flip') {
    const card = drawOneFromDeck(state);
    if (!card) {
      state.lastJudgeCard = undefined;
      state.stack.pop();
      return;
    }
    frame.judgeCard = card;
    state.activeTableCards.push(card);
    addLog(
      state,
      'judge',
      `${getPlayerDisplayName(state, owner.id)} 翻出判定牌：【${SUIT_SYMBOL[card.suit]}${formatRank(card.rank)} ${CARD_DEFINITIONS[card.key].name}】。`,
      owner.id
    );
    pushFx(state, {
      type: 'judge',
      targetId: owner.id,
      label: `${SUIT_SYMBOL[card.suit]}${formatRank(card.rank)}`,
      card,
    });
    frame.guicaiOrder = getAlivePlayersFrom(state, state.currentTurnPlayerId)
      .filter((p) => p.heroId === 'simayi' && p.hand.length > 0)
      .map((p) => p.id);
    frame.guicaiIndex = 0;
    frame.step = 'guicai';
    return;
  }

  if (frame.step === 'guicai') {
    const order = frame.guicaiOrder ?? [];
    const idx = frame.guicaiIndex ?? 0;
    if (idx < order.length) {
      const simaId = order[idx];
      frame.guicaiIndex = idx + 1;
      const sima = getPlayer(state, simaId);
      if (sima.alive && sima.hand.length > 0 && frame.judgeCard) {
        state.pendingPrompt = {
          id: nextPromptId('guicai'),
          type: 'choose_cards',
          playerId: simaId,
          message: `【鬼才】：${getPlayerDisplayName(state, owner.id)} 判定牌为 ${SUIT_SYMBOL[frame.judgeCard.suit]}${formatRank(frame.judgeCard.rank)}，是否打出一张手牌改判？`,
          detail: 'skill_guicai',
          minCards: 1,
          maxCards: 1,
          allowedCardIds: sima.hand.map((c) => c.id),
          canPass: true,
          skillOrEquipName: '鬼才',
        };
        return;
      }
    }
    frame.step = 'tiandu';
    return;
  }

  if (frame.step === 'tiandu') {
    frame.step = 'finish';
    if (owner.alive && owner.heroId === 'guojia' && frame.judgeCard) {
      const obtained = removeFromActiveTable(state, [frame.judgeCard]);
      if (obtained.length > 0) {
        owner.hand.push(obtained[0]);
        owner.stats.skillsActivated += 1;
        addLog(
          state,
          'skill',
          `${getPlayerDisplayName(state, owner.id)} 发动【天妒】，获得了判定牌【${CARD_DEFINITIONS[obtained[0].key].name}】。`,
          owner.id
        );
        pushFx(state, { type: 'skill', sourceId: owner.id, label: '天妒' });
      }
    }
    return;
  }

  // finish
  if (frame.judgeCard) {
    state.lastJudgeCard = frame.judgeCard;
    // Discard judge card if still on active table (not taken by Tiandu or Luoshen)
    const remaining = removeFromActiveTable(state, [frame.judgeCard]);
    if (remaining.length > 0) {
      moveCardsToDiscard(state, remaining);
    }
  }
  const finalCard = frame.judgeCard;
  const reason = frame.reason;
  state.stack.pop();

  // Apply immediate judge outcomes to underlying slash_target frame
  const under = state.stack[state.stack.length - 1];
  if (finalCard && under?.kind === 'slash_target') {
    if (reason === 'tieqi') {
      if (getCardColor(finalCard.suit) === 'red') {
        under.unblockable = true;
        addLog(
          state,
          'skill',
          `【铁骑】判定为红色！${getPlayerDisplayName(state, under.targetId)} 不能使用【闪】响应此【杀】！`,
          under.sourceId
        );
      } else {
        addLog(state, 'skill', `【铁骑】判定为黑色，未触发强中。`, under.sourceId);
      }
    } else if (reason === 'bagua') {
      if (getCardColor(finalCard.suit) === 'red') {
        under.dodgedCount += 1;
        addLog(
          state,
          'card',
          `【八卦阵】判定为红色，视为 ${getPlayerDisplayName(state, under.targetId)} 使用了一张【闪】！`,
          under.targetId
        );
      } else {
        addLog(state, 'card', `【八卦阵】判定为黑色，未生效。`, under.targetId);
      }
    }
  }
}

// ============================================================================
// 6. Damage, After-Damage Skills, Dying & Death
// ============================================================================

function stepDamage(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'damage' }>
): void {
  const target = getPlayer(state, frame.targetId);
  const source = frame.sourceId ? getPlayer(state, frame.sourceId) : null;

  if (!target.alive) {
    state.stack.pop();
    return;
  }

  switch (frame.step) {
    case 'modify': {
      let dmg = frame.amount;
      const ignoredArmor =
        source?.equip.weapon?.key === 'qinggang' &&
        frame.card &&
        isSlashCard(frame.card.key);

      if (!ignoredArmor && target.equip.armor) {
        if (target.equip.armor.key === 'vine_armor' && frame.element === 'fire') {
          dmg += 1;
          addLog(state, 'damage', `${getPlayerDisplayName(state, target.id)} 装备【藤甲】，受到火焰伤害 +1！`, target.id);
        }
        if (target.equip.armor.key === 'silver_lion' && dmg > 1) {
          dmg = 1;
          addLog(state, 'card', `${getPlayerDisplayName(state, target.id)} 触发【白银狮子】，将伤害减至 1 点。`, target.id);
        }
      }
      frame.actualDamage = Math.max(0, dmg);
      frame.step = 'apply';
      return;
    }

    case 'apply': {
      if (frame.actualDamage <= 0) {
        state.stack.pop();
        return;
      }
      target.hp -= frame.actualDamage;
      target.stats.damageTaken += frame.actualDamage;
      if (source) {
        source.stats.damageDealt += frame.actualDamage;
        recordPublicAction(state, source.id, target.id, 'attack');
      }
      const elemLabel =
        frame.element === 'fire' ? '火焰' : frame.element === 'thunder' ? '雷电' : '';
      addLog(
        state,
        'damage',
        `${getPlayerDisplayName(state, target.id)} 受到 ${source ? getPlayerDisplayName(state, source.id) + ' 造成的 ' : ''}${frame.actualDamage} 点${elemLabel}伤害（体力 ${target.hp}/${target.maxHp}）。`,
        source?.id,
        [target.id]
      );
      pushFx(state, {
        type: 'damage',
        sourceId: source?.id,
        targetId: target.id,
        label: `-${frame.actualDamage}`,
        amount: frame.actualDamage,
        element: frame.element,
      });

      frame.yijiRemaining = target.heroId === 'guojia' ? frame.actualDamage : 0;

      // Dying check occurs BEFORE after-damage skills!
      if (target.hp <= 0) {
        frame.step = 'after_jianxiong';
        const askerOrder = getAlivePlayersFrom(state, state.currentTurnPlayerId).map((p) => p.id);
        state.stack.push({
          kind: 'dying',
          dyingPlayerId: target.id,
          killerId: frame.sourceId,
          askerOrder,
          askerIndex: 0,
          step: 'ask_peach',
        });
        return;
      }
      frame.step = 'after_jianxiong';
      return;
    }

    case 'after_jianxiong': {
      frame.step = 'after_fankui';
      if (!target.alive) {
        state.stack.pop();
        return;
      }
      // 曹操【奸雄】
      if (target.heroId === 'caocao' && frame.tableCards && frame.tableCards.length > 0) {
        const available = frame.tableCards.filter((tc) =>
          state.activeTableCards.some((ac) => ac.id === tc.id)
        );
        if (available.length > 0) {
          state.pendingPrompt = {
            id: nextPromptId('jianxiong'),
            type: 'choose_yes_no',
            playerId: target.id,
            message: `是否发动【奸雄】，获得对你造成伤害的【${CARD_DEFINITIONS[available[0].key].name}】？`,
            skillOrEquipName: '奸雄',
            detail: 'skill_jianxiong',
            canPass: true,
          };
          return;
        }
      }
      return;
    }

    case 'after_fankui': {
      frame.step = 'after_ganglie';
      if (!target.alive) {
        state.stack.pop();
        return;
      }
      // 司马懿【反馈】
      if (
        target.heroId === 'simayi' &&
        source &&
        source.alive &&
        source.id !== target.id &&
        getAllPlayerCardCount(source, true, true, false) > 0
      ) {
        state.pendingPrompt = {
          id: nextPromptId('fankui'),
          type: 'choose_yes_no',
          playerId: target.id,
          message: `是否发动【反馈】，获得 ${getPlayerDisplayName(state, source.id)} 的一张牌？`,
          skillOrEquipName: '反馈',
          detail: 'skill_fankui',
          canPass: true,
        };
        return;
      }
      return;
    }

    case 'after_ganglie': {
      frame.step = 'after_yiji';
      if (!target.alive) {
        state.stack.pop();
        return;
      }
      // 夏侯惇【刚烈】
      if (target.heroId === 'xiahoudun' && source && source.alive && source.id !== target.id) {
        state.pendingPrompt = {
          id: nextPromptId('ganglie'),
          type: 'choose_yes_no',
          playerId: target.id,
          message: `是否对 ${getPlayerDisplayName(state, source.id)} 发动【刚烈】？`,
          skillOrEquipName: '刚烈',
          detail: 'skill_ganglie',
          canPass: true,
        };
        return;
      }
      return;
    }

    case 'after_yiji': {
      if (!target.alive) {
        state.stack.pop();
        return;
      }
      // 郭嘉【遗计】
      if (target.heroId === 'guojia' && frame.yijiRemaining > 0) {
        frame.yijiRemaining -= 1;
        const cards: CardInstance[] = [];
        for (let i = 0; i < 2; i++) {
          const c = drawOneFromDeck(state);
          if (c) cards.push(c);
        }
        if (cards.length > 0) {
          target.stats.skillsActivated += 1;
          addLog(state, 'skill', `${getPlayerDisplayName(state, target.id)} 发动【遗计】，观看并分配 ${cards.length} 张牌。`, target.id);
          pushFx(state, { type: 'skill', sourceId: target.id, label: '遗计' });
          state.stack.push({
            kind: 'skill_yiji',
            playerId: target.id,
            cards,
          });
          return;
        }
      }
      const hasParentUseCard = state.stack.some((f) => f.kind === 'use_card');
      if (!hasParentUseCard && frame.tableCards && frame.tableCards.length > 0) {
        flushTableCards(state, frame.tableCards);
      }
      state.stack.pop();
      return;
    }

    default: {
      state.stack.pop();
      return;
    }
  }
}

function stepDying(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'dying' }>
): void {
  const dying = getPlayer(state, frame.dyingPlayerId);
  if (!dying.alive || dying.hp > 0) {
    state.stack.pop();
    return;
  }

  if (frame.step === 'ask_peach') {
    if (frame.askerIndex === 0) {
      addLog(state, 'damage', `${getPlayerDisplayName(state, dying.id)} 进入濒死状态！请求各角色救援。`, dying.id);
      pushFx(state, { type: 'dying', targetId: dying.id, label: '濒死求桃' });
    }

    while (frame.askerIndex < frame.askerOrder.length) {
      const askerId = frame.askerOrder[frame.askerIndex];
      const asker = getPlayer(state, askerId);
      if (!asker.alive) {
        frame.askerIndex += 1;
        continue;
      }
      const peachIds = getPeachResponseCardIds(state, asker, dying.id);
      if (peachIds.length === 0) {
        frame.askerIndex += 1;
        continue;
      }

      const isSelf = askerId === dying.id;
      state.pendingPrompt = {
        id: nextPromptId('peach'),
        type: 'respond_peach',
        playerId: askerId,
        dyingPlayerId: dying.id,
        allowWine: isSelf,
        message: isSelf
          ? `你已濒死（体力 ${dying.hp}），是否使用【桃】或【酒】自救？`
          : `${getPlayerDisplayName(state, dying.id)} 濒死求救（体力 ${dying.hp}），是否使用【桃】救援？`,
        allowedCardIds: peachIds,
        canPass: true,
      };
      return;
    }

    frame.step = 'resolve_death';
    return;
  }

  if (frame.step === 'resolve_death') {
    state.stack.pop();
    if (dying.hp <= 0) {
      state.stack.push({
        kind: 'death',
        victimId: dying.id,
        killerId: frame.killerId,
      });
    }
  }
}

function stepDeath(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'death' }>
): void {
  const victim = getPlayer(state, frame.victimId);
  const killer = frame.killerId ? getPlayer(state, frame.killerId) : null;

  state.stack.pop();
  if (!victim.alive) return;

  victim.alive = false;
  victim.identityRevealed = true;
  if (killer && killer.id !== victim.id) {
    killer.stats.kills += 1;
  }

  const idName = IDENTITY_INFO[victim.identity].name;
  addLog(
    state,
    'death',
    `${getPlayerDisplayName(state, victim.id)} 阵亡！亮明身份为【${idName}】！`,
    killer?.id,
    [victim.id]
  );
  pushFx(state, { type: 'death', targetId: victim.id, label: `阵亡 · ${idName}` });

  rebalanceBeliefsAfterReveal(state, victim.id);

  // Immediately check victory BEFORE kill rewards/penalties
  if (checkAndFinishGame(state)) return;

  // Discard all victim's cards cleanly
  const toDiscard: CardInstance[] = [
    ...victim.hand,
    ...getEquippedCards(victim),
    ...victim.judgeZone.map((j) => j.card),
  ];
  victim.hand = [];
  victim.equip = { weapon: null, armor: null, horse_minus: null, horse_plus: null, treasure: null };
  victim.judgeZone = [];
  moveCardsToDiscard(state, toDiscard);

  // Classic Identity Mode Kill Rewards & Penalties
  if (state.config.mode !== 'duel_2p' && state.config.mode !== 'tutorial' && killer && killer.alive) {
    if (victim.identity === 'rebel') {
      drawCards(state, killer.id, 3, true);
      addLog(state, 'identity', `${getPlayerDisplayName(state, killer.id)} 击杀反贼，奖励摸 3 张牌！`, killer.id);
    } else if (victim.identity === 'loyalist' && killer.identity === 'lord') {
      const lost: CardInstance[] = [...killer.hand, ...getEquippedCards(killer)];
      killer.hand = [];
      killer.equip = { weapon: null, armor: null, horse_minus: null, horse_plus: null, treasure: null };
      moveCardsToDiscard(state, lost);
      addLog(
        state,
        'identity',
        `主公 ${getPlayerDisplayName(state, killer.id)} 误杀忠臣！弃置全部手牌与装备牌！`,
        killer.id
      );
    }
  }
}

// ============================================================================
// 7. Duel, Harvest, Collateral, Delayed Tricks & PickCard
// ============================================================================

function stepDuel(state: GameState, frame: Extract<ResolutionFrame, { kind: 'duel' }>): void {
  const source = getPlayer(state, frame.sourceId);
  const target = getPlayer(state, frame.targetId);

  if (!source.alive || !target.alive) {
    flushTableCards(state, [frame.card]);
    state.stack.pop();
    return;
  }

  if (frame.step === 'check_nullify') {
    frame.step = 'ask_slash';
    if (
      pushNullificationIfAny(
        state,
        '决斗',
        getPlayerDisplayName(state, target.id),
        'duel'
      )
    ) {
      return;
    }
  }

  if (state.lastNullified) {
    state.lastNullified = false;
    addLog(state, 'card', `【决斗】被【无懈可击】抵消。`, target.id);
    flushTableCards(state, [frame.card]);
    state.stack.pop();
    return;
  }

  const responder = getPlayer(state, frame.currentResponderId);
  const slashIds = getSlashResponseCardIds(responder);
  const canSpear = canUseSerpentSpear(state, responder.id, false);
  const canJijiang =
    responder.heroId === 'liubei' &&
    responder.identity === 'lord' &&
    state.players.some((p) => p.alive && p.id !== responder.id && getHero(p.heroId).faction === 'shu');

  const remain = frame.requiredSlashes - frame.slashesPlayed;
  if (slashIds.length === 0 && !canSpear && !canJijiang) {
    // Responder loses duel!
    const dmg = 1 + (frame.otherId === frame.sourceId ? frame.damageBoost : 0);
    const tableCards = frame.card.id.startsWith('virtual_') ? [] : [frame.card];
    state.stack.pop();
    state.stack.push({
      kind: 'damage',
      sourceId: frame.otherId,
      targetId: responder.id,
      amount: dmg,
      element: 'normal',
      card: frame.card,
      tableCards,
      step: 'modify',
      actualDamage: dmg,
      yijiRemaining: 0,
    });
    return;
  }

  state.pendingPrompt = {
    id: nextPromptId('duel_slash'),
    type: 'respond_slash',
    playerId: responder.id,
    message: `【决斗】：请打出一张【杀】（本轮还需 ${remain} 张），否则受到 ${getPlayerDisplayName(state, frame.otherId)} 的伤害。`,
    detail: 'duel',
    allowedCardIds: slashIds,
    requiredCount: remain,
    canPass: true,
    sourcePlayerId: frame.otherId,
    triggerCard: frame.card,
  };
}

function stepHarvest(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'harvest' }>
): void {
  if (frame.step === 'init') {
    const aliveCount = frame.targets.filter((id) => getPlayer(state, id).alive).length;
    for (let i = 0; i < aliveCount; i++) {
      const c = drawOneFromDeck(state);
      if (c) frame.revealedCards.push(c);
    }
    addLog(
      state,
      'card',
      `【五谷丰登】亮出 ${frame.revealedCards.length} 张牌，各角色依次挑选。`,
      frame.sourceId
    );
    frame.step = 'check_nullify';
    return;
  }

  if (frame.targetIndex >= frame.targets.length || frame.revealedCards.length === 0) {
    moveCardsToDiscard(state, frame.revealedCards);
    frame.revealedCards = [];
    state.stack.pop();
    return;
  }

  const targetId = frame.targets[frame.targetIndex];
  const target = getPlayer(state, targetId);
  if (!target.alive) {
    frame.targetIndex += 1;
    frame.step = 'check_nullify';
    return;
  }

  if (frame.step === 'check_nullify') {
    frame.step = 'pick';
    if (
      pushNullificationIfAny(
        state,
        '五谷丰登',
        getPlayerDisplayName(state, targetId),
        'harvest_target'
      )
    ) {
      return;
    }
  }

  if (state.lastNullified) {
    state.lastNullified = false;
    addLog(state, 'card', `【五谷丰登】对 ${getPlayerDisplayName(state, targetId)} 被【无懈可击】抵消。`, targetId);
    frame.targetIndex += 1;
    frame.step = 'check_nullify';
    return;
  }

  state.pendingPrompt = {
    id: nextPromptId('harvest'),
    type: 'choose_harvest_card',
    playerId: targetId,
    message: '【五谷丰登】：请选择一张亮出的牌收入手牌。',
    harvestCards: frame.revealedCards,
    canPass: false,
  };
}

function stepCollateral(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'collateral' }>
): void {
  const source = getPlayer(state, frame.sourceId);
  const holder = getPlayer(state, frame.holderId);
  const victim = getPlayer(state, frame.victimId);

  if (!holder.alive || !holder.equip.weapon) {
    state.stack.pop();
    return;
  }

  if (frame.step === 'check_nullify') {
    frame.step = 'ask_slash';
    if (
      pushNullificationIfAny(
        state,
        '借刀杀人',
        getPlayerDisplayName(state, holder.id),
        'collateral'
      )
    ) {
      return;
    }
  }

  if (state.lastNullified) {
    state.lastNullified = false;
    addLog(state, 'card', `【借刀杀人】被【无懈可击】抵消。`, holder.id);
    state.stack.pop();
    return;
  }

  const slashIds = victim.alive ? getSlashResponseCardIds(holder) : [];
  if (slashIds.length === 0 && !canUseSerpentSpear(state, holder.id, false)) {
    // Hand over weapon to source
    if (source.alive && holder.equip.weapon) {
      const removed = removeCardFromPlayer(state, holder.id, holder.equip.weapon.id);
      if (removed) {
        source.hand.push(removed.card);
        addLog(
          state,
          'card',
          `${getPlayerDisplayName(state, holder.id)} 未出【杀】，将武器【${CARD_DEFINITIONS[removed.card.key].name}】交给 ${getPlayerDisplayName(state, source.id)}。`,
          holder.id,
          [source.id]
        );
      }
    }
    state.stack.pop();
    return;
  }

  state.pendingPrompt = {
    id: nextPromptId('collateral'),
    type: 'respond_slash',
    playerId: holder.id,
    message: `【借刀杀人】：请对 ${getPlayerDisplayName(state, victim.id)} 使用一张【杀】，否则将武器交给 ${getPlayerDisplayName(state, source.id)}。`,
    detail: 'collateral',
    allowedCardIds: slashIds,
    requiredCount: 1,
    canPass: true,
    sourcePlayerId: source.id,
  };
}

function stepDelayedTrick(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'delayed_trick_resolve' }>
): void {
  const player = getPlayer(state, frame.playerId);
  const trickName = CARD_DEFINITIONS[frame.slot.trickKey].name;

  if (frame.step === 'check_nullify') {
    frame.step = 'judge';
    if (
      pushNullificationIfAny(
        state,
        trickName,
        getPlayerDisplayName(state, player.id),
        'delayed_trick'
      )
    ) {
      return;
    }
  }

  if (frame.step === 'judge') {
    if (state.lastNullified) {
      state.lastNullified = false;
      addLog(state, 'card', `延时锦囊【${trickName}】被【无懈可击】抵消！`, player.id);
      if (frame.slot.trickKey === 'lightning') {
        passLightningToNextSeat(state, player.id, frame.slot);
      } else {
        moveCardsToDiscard(state, [frame.slot.card]);
      }
      state.stack.pop();
      return;
    }
    frame.step = 'apply';
    state.stack.push({
      kind: 'judge',
      playerId: player.id,
      reason: frame.slot.trickKey,
      step: 'flip',
    });
    return;
  }

  // Apply judge result
  const judgeCard = state.lastJudgeCard;
  state.lastJudgeCard = undefined;
  state.stack.pop();

  if (!judgeCard) {
    moveCardsToDiscard(state, [frame.slot.card]);
    return;
  }

  if (frame.slot.trickKey === 'indulgence') {
    moveCardsToDiscard(state, [frame.slot.card]);
    if (judgeCard.suit !== 'heart') {
      state.turnFlags.skipPlay = true;
      addLog(
        state,
        'judge',
        `【乐不思蜀】判定为 ${SUIT_NAME[judgeCard.suit]}，${getPlayerDisplayName(state, player.id)} 将跳过本回合出牌阶段！`,
        player.id
      );
    } else {
      addLog(state, 'judge', `【乐不思蜀】判定为红桃，天不绝人，未生效！`, player.id);
    }
  } else if (frame.slot.trickKey === 'supply_shortage') {
    moveCardsToDiscard(state, [frame.slot.card]);
    if (judgeCard.suit !== 'club') {
      state.turnFlags.skipDraw = true;
      addLog(
        state,
        'judge',
        `【兵粮寸断】判定为 ${SUIT_NAME[judgeCard.suit]}，${getPlayerDisplayName(state, player.id)} 将跳过本回合摸牌阶段！`,
        player.id
      );
    } else {
      addLog(state, 'judge', `【兵粮寸断】判定为梅花，粮草充足，未生效！`, player.id);
    }
  } else if (frame.slot.trickKey === 'lightning') {
    const struck = judgeCard.suit === 'spade' && judgeCard.rank >= 2 && judgeCard.rank <= 9;
    if (struck) {
      moveCardsToDiscard(state, [frame.slot.card]);
      addLog(
        state,
        'judge',
        `轰隆！【闪电】判定为 ♠${formatRank(judgeCard.rank)}，${getPlayerDisplayName(state, player.id)} 遭到 3 点雷电伤害！`,
        player.id
      );
      state.stack.push({
        kind: 'damage',
        sourceId: null,
        targetId: player.id,
        amount: 3,
        element: 'thunder',
        card: frame.slot.card,
        step: 'modify',
        actualDamage: 3,
        yijiRemaining: 0,
      });
    } else {
      addLog(
        state,
        'judge',
        `【闪电】判定安全（${SUIT_SYMBOL[judgeCard.suit]}${formatRank(judgeCard.rank)}），转移至下家判定区。`,
        player.id
      );
      passLightningToNextSeat(state, player.id, frame.slot);
    }
  }
}

function passLightningToNextSeat(
  state: GameState,
  fromPlayerId: string,
  slot: { card: CardInstance; trickKey: 'indulgence' | 'lightning' | 'supply_shortage' }
): void {
  const ordered = getAlivePlayersFrom(state, fromPlayerId);
  const next = ordered.slice(1).find((p) => !p.judgeZone.some((j) => j.trickKey === 'lightning'));
  if (next) {
    next.judgeZone.push(slot);
  } else {
    // Only self alive or everyone has lightning -> keep on self if alive
    const self = getPlayer(state, fromPlayerId);
    if (self.alive && !self.judgeZone.some((j) => j.trickKey === 'lightning')) {
      self.judgeZone.push(slot);
    } else {
      moveCardsToDiscard(state, [slot.card]);
    }
  }
}

function stepPickCardFromPlayer(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'pick_card_from_player' }>
): void {
  const target = getPlayer(state, frame.targetId);
  if (
    !target.alive ||
    getAllPlayerCardCount(target, frame.includeHand, frame.includeEquip, frame.includeJudge) === 0
  ) {
    state.stack.pop();
    return;
  }

  state.pendingPrompt = {
    id: nextPromptId('pick_card'),
    type: 'choose_card_from_player',
    playerId: frame.actorId,
    targetPlayerId: frame.targetId,
    includeHand: frame.includeHand,
    includeEquip: frame.includeEquip,
    includeJudge: frame.includeJudge,
    message: `【${frame.reason}】：请选择要${frame.mode === 'obtain' ? '获得' : '弃置'}的 ${getPlayerDisplayName(state, frame.targetId)} 的一张牌。`,
    canPass: false,
  };
}

// ============================================================================
// 8. Multi-step Skill Frames (Luoshen, Guanxing, Tuxi, Ganglie, Yiji, Fanjian, Jijiang, Hujia)
// ============================================================================

function stepSkillLuoshen(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'skill_luoshen' }>
): void {
  const player = getPlayer(state, frame.playerId);
  if (!player.alive) {
    state.stack.pop();
    return;
  }
  if (frame.step === 'ask') {
    state.pendingPrompt = {
      id: nextPromptId('luoshen'),
      type: 'choose_yes_no',
      playerId: player.id,
      message: '是否发动【洛神】？（判定为黑色则获得该牌并可继续判定）',
      skillOrEquipName: '洛神',
      detail: 'skill_luoshen',
      canPass: true,
    };
    return;
  }
  if (frame.step === 'judge') {
    frame.step = 'after_judge';
    state.stack.push({
      kind: 'judge',
      playerId: player.id,
      reason: 'luoshen',
      step: 'flip',
    });
    return;
  }
  // after_judge
  const card = state.lastJudgeCard;
  state.lastJudgeCard = undefined;
  if (card && getCardColor(card.suit) === 'black') {
    // Move judge card from discardPile (where judge placed it) to Zhen Ji's hand
    const idx = state.discardPile.findIndex((c) => c.id === card.id);
    if (idx !== -1) {
      const [taken] = state.discardPile.splice(idx, 1);
      player.hand.push(taken);
    }
    addLog(
      state,
      'skill',
      `${getPlayerDisplayName(state, player.id)} 【洛神】判定为黑色【${CARD_DEFINITIONS[card.key].name}】，收入手牌！`,
      player.id
    );
    frame.step = 'ask';
    return;
  }
  addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 【洛神】判定为红色，结束发动。`, player.id);
  state.stack.pop();
}

function stepSkillGuanxing(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'skill_guanxing' }>
): void {
  if (frame.step === 'prompt') {
    state.pendingPrompt = {
      id: nextPromptId('guanxing'),
      type: 'choose_guanxing',
      playerId: frame.playerId,
      message: '【观星】：请安排牌堆顶与牌堆底的卡牌顺序。',
      guanxingCards: frame.cards,
      canPass: false,
    };
    return;
  }
  state.stack.pop();
}

function stepSkillTuxi(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'skill_tuxi' }>
): void {
  const player = getPlayer(state, frame.playerId);
  if (!player.alive) {
    state.stack.pop();
    return;
  }
  const candidates = state.players
    .filter(
      (p) =>
        p.alive &&
        p.id !== player.id &&
        p.hand.length > 0 &&
        !frame.pickedTargetIds.includes(p.id)
    )
    .map((p) => p.id);

  if (frame.step === 'ask') {
    if (candidates.length === 0) {
      state.stack.pop();
      return;
    }
    state.pendingPrompt = {
      id: nextPromptId('tuxi_ask'),
      type: 'choose_yes_no',
      playerId: player.id,
      message: '是否发动【突袭】？（放弃摸牌，改为抽取至多两名其他角色各一张手牌）',
      skillOrEquipName: '突袭',
      detail: 'skill_tuxi',
      canPass: true,
    };
    return;
  }

  if (frame.pickedTargetIds.length >= 2 || candidates.length === 0) {
    state.stack.pop();
    return;
  }

  state.pendingPrompt = {
    id: nextPromptId('tuxi_pick'),
    type: 'choose_target',
    playerId: player.id,
    message: `【突袭】：请选择第 ${frame.pickedTargetIds.length + 1} 名要抽取手牌的角色（可取消结束）。`,
    detail: 'tuxi_target',
    allowedTargetIds: candidates,
    canPass: frame.pickedTargetIds.length > 0,
  };
}

function stepSkillGanglie(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'skill_ganglie' }>
): void {
  const source = getPlayer(state, frame.sourceId);
  const target = getPlayer(state, frame.targetId);
  if (!target.alive) {
    state.stack.pop();
    return;
  }
  if (frame.step === 'judge') {
    frame.step = 'after_judge';
    state.stack.push({
      kind: 'judge',
      playerId: source.id,
      reason: 'ganglie',
      step: 'flip',
    });
    return;
  }
  if (frame.step === 'after_judge') {
    const card = state.lastJudgeCard;
    state.lastJudgeCard = undefined;
    if (!card || card.suit === 'heart') {
      addLog(state, 'skill', `【刚烈】判定为红桃，未触发效果。`, source.id);
      state.stack.pop();
      return;
    }
    if (target.hand.length < 2) {
      state.stack.pop();
      state.stack.push({
        kind: 'damage',
        sourceId: source.id,
        targetId: target.id,
        amount: 1,
        element: 'normal',
        step: 'modify',
        actualDamage: 1,
        yijiRemaining: 0,
      });
      return;
    }
    frame.step = 'ask_discard';
    state.pendingPrompt = {
      id: nextPromptId('ganglie_disc'),
      type: 'choose_cards',
      playerId: target.id,
      message: `【刚烈】生效！请弃置 2 张手牌，或点击跳过承受 1 点伤害。`,
      detail: 'ganglie_discard',
      minCards: 2,
      maxCards: 2,
      allowedCardIds: target.hand.map((c) => c.id),
      canPass: true,
    };
  }
}

function stepSkillYiji(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'skill_yiji' }>
): void {
  if (frame.cards.length === 0) {
    state.stack.pop();
    return;
  }
  state.pendingPrompt = {
    id: nextPromptId('yiji'),
    type: 'choose_yiji_give',
    playerId: frame.playerId,
    message: '【遗计】：请将这些牌分配给任意角色（包括自己）。',
    yijiCards: frame.cards,
    allowedTargetIds: getAlivePlayers(state).map((p) => p.id),
    canPass: false,
  };
}

function stepSkillFanjian(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'skill_fanjian' }>
): void {
  const source = getPlayer(state, frame.sourceId);
  const target = getPlayer(state, frame.targetId);
  if (!source.alive || !target.alive || source.hand.length === 0) {
    state.stack.pop();
    return;
  }
  if (frame.step === 'ask_suit') {
    state.pendingPrompt = {
      id: nextPromptId('fanjian_suit'),
      type: 'choose_suit',
      playerId: target.id,
      message: `【反间】：请猜测即将从 ${getPlayerDisplayName(state, source.id)} 手中抽到的牌的花色（猜错受 1 点伤害）。`,
      canPass: false,
    };
    return;
  }

  // Reveal random card from Zhou Yu's hand
  const idx = nextInt(state, source.hand.length);
  const card = source.hand[idx];
  const removed = removeCardFromPlayer(state, source.id, card.id);
  state.stack.pop();
  if (!removed) return;

  target.hand.push(removed.card);
  const guessed = frame.chosenSuit ?? 'spade';
  const hit = removed.card.suit !== guessed;
  addLog(
    state,
    'skill',
    `【反间】${getPlayerDisplayName(state, target.id)} 猜测 ${SUIT_NAME[guessed]}，抽中【${SUIT_SYMBOL[removed.card.suit]}${formatRank(removed.card.rank)} ${CARD_DEFINITIONS[removed.card.key].name}】——${hit ? '猜错受伤！' : '猜中免伤！'}`,
    source.id,
    [target.id]
  );

  if (hit) {
    state.stack.push({
      kind: 'damage',
      sourceId: source.id,
      targetId: target.id,
      amount: 1,
      element: 'normal',
      step: 'modify',
      actualDamage: 1,
      yijiRemaining: 0,
    });
  }
}

function stepSkillJijiang(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'skill_jijiang' }>
): void {
  while (frame.askerIndex < frame.askerOrder.length) {
    const allyId = frame.askerOrder[frame.askerIndex];
    frame.askerIndex += 1;
    const ally = getPlayer(state, allyId);
    if (!ally.alive) continue;
    const slashIds = getSlashResponseCardIds(ally);
    if (slashIds.length === 0) continue;

    state.pendingPrompt = {
      id: nextPromptId('jijiang'),
      type: 'respond_slash',
      playerId: allyId,
      message: `【激将】：是否替主公 ${getPlayerDisplayName(state, frame.lordId)} 打出一张【杀】？`,
      detail: 'jijiang_ally',
      allowedCardIds: slashIds,
      requiredCount: 1,
      canPass: true,
      sourcePlayerId: frame.lordId,
    };
    return;
  }

  addLog(state, 'skill', `无人响应【激将】。`, frame.lordId);
  state.stack.pop();
}

function stepSkillHujia(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'skill_hujia' }>
): void {
  while (frame.askerIndex < frame.askerOrder.length) {
    const allyId = frame.askerOrder[frame.askerIndex];
    frame.askerIndex += 1;
    const ally = getPlayer(state, allyId);
    if (!ally.alive) continue;
    const dodgeIds = getDodgeResponseCardIds(ally);
    if (dodgeIds.length === 0) continue;

    state.pendingPrompt = {
      id: nextPromptId('hujia'),
      type: 'respond_dodge',
      playerId: allyId,
      message: `【护驾】：是否替主公 ${getPlayerDisplayName(state, frame.lordId)} 打出一张【闪】？`,
      detail: 'hujia_ally',
      allowedCardIds: dodgeIds,
      requiredCount: 1,
      canPass: true,
      sourcePlayerId: frame.lordId,
    };
    return;
  }

  addLog(state, 'skill', `无人响应【护驾】。`, frame.lordId);
  state.stack.pop();
}

// ============================================================================
// 9. Unified Player / AI Action Submission & Strict Validation
// ============================================================================

export function submitAction(
  state: GameState,
  playerId: string,
  action: PlayerAction
): { ok: boolean; error?: string; state: GameState } {
  if (state.status !== 'playing') {
    return { ok: false, error: '游戏已结束，无法继续操作', state };
  }
  const prompt = state.pendingPrompt;
  if (!prompt) {
    return { ok: false, error: '当前没有等待中的操作请求', state };
  }
  if (prompt.playerId !== playerId) {
    return { ok: false, error: '当前不是该角色的操作时机', state };
  }

  const player = getPlayer(state, playerId);
  if (!player.alive) {
    return { ok: false, error: '阵亡角色不能行动', state };
  }

  const handled = handlePromptAction(state, prompt, action);
  if (!handled.ok) {
    return { ok: false, error: handled.error ?? '操作不合法', state };
  }

  // Clear prompt only if handler didn't replace it with a follow-up prompt
  if (state.pendingPrompt?.id === prompt.id) {
    state.pendingPrompt = null;
  }

  stepEngine(state);
  return { ok: true, state };
}

function handlePromptAction(
  state: GameState,
  prompt: PendingPrompt,
  action: PlayerAction
): { ok: boolean; error?: string } {
  const player = getPlayer(state, prompt.playerId);

  switch (prompt.type) {
    // ------------------------------------------------------------------
    // PLAY PHASE
    // ------------------------------------------------------------------
    case 'play_phase': {
      if (action.type === 'end_play_phase' || action.type === 'pass') {
        const top = state.stack[state.stack.length - 1];
        if (top && top.kind === 'turn_phase' && top.phase === 'play') {
          top.phase = 'discard';
          top.substep = 0;
        }
        addLog(state, 'phase', `${getPlayerDisplayName(state, player.id)} 结束出牌阶段。`, player.id);
        return { ok: true };
      }

      if (action.type === 'activate_skill') {
        const ok = executeActivePlaySkill(state, player.id, action);
        return ok ? { ok: true } : { ok: false, error: '技能发动条件不满足' };
      }

      if (action.type === 'play_card') {
        // Special: Serpent Spear (丈八蛇矛) combining 2 hand cards into 1 Slash
        if (action.asCardKey === 'slash' && action.extraCardIds && action.extraCardIds.length === 1) {
          if (!canUseSerpentSpear(state, player.id, true)) {
            return { ok: false, error: '无法发动丈八蛇矛' };
          }
          const targetId = action.targetIds[0];
          if (!targetId || !isInAttackRange(state, player.id, targetId)) {
            return { ok: false, error: '目标不在攻击范围内' };
          }
          const target = getPlayer(state, targetId);
          if (!target.alive || (target.heroId === 'zhugeliang' && target.hand.length === 0)) {
            return { ok: false, error: '非法目标' };
          }
          const id1 = action.cardId;
          const id2 = action.extraCardIds[0];
          if (id1 === id2) return { ok: false, error: '需选择两张不同手牌' };
          if (!player.hand.some((c) => c.id === id1) || !player.hand.some((c) => c.id === id2)) {
            return { ok: false, error: '手牌不存在' };
          }
          const r1 = removeCardFromPlayer(state, player.id, id1)!;
          const r2 = removeCardFromPlayer(state, player.id, id2)!;
          const color1 = getCardColor(r1.card.suit);
          const color2 = getCardColor(r2.card.suit);
          const virtualSuit: Suit = color1 === 'red' && color2 === 'red' ? 'heart' : 'spade';
          const virtualCard: CardInstance = {
            id: `spear_${r1.card.id}_${r2.card.id}`,
            key: 'slash',
            suit: virtualSuit,
            rank: 1,
            virtualFrom: [r1.card.id, r2.card.id],
          };
          state.turnFlags.slashUsedCount += 1;
          state.turnFlags.playedOrDisposedSlash = true;
          player.stats.cardsUsed += 1;
          recordPublicAction(state, player.id, targetId, 'attack');
          const damageBoost =
            (state.turnFlags.wineBuffActive ? 1 : 0) + (state.turnFlags.luoyiActive ? 1 : 0);
          state.turnFlags.wineBuffActive = false;

          state.activeTableCards.push(r1.card, r2.card);
          addLog(
            state,
            'card',
            `${getPlayerDisplayName(state, player.id)} 发动【丈八蛇矛】，将两张手牌当【杀】对 ${getPlayerDisplayName(state, targetId)} 使用。`,
            player.id,
            [targetId]
          );
          state.stack.push({
            kind: 'use_card',
            sourceId: player.id,
            card: virtualCard,
            effectiveKey: 'slash',
            targets: [targetId],
            targetIndex: 0,
            step: 'init',
            tableCards: [r1.card, r2.card],
            damageBoost,
          });
          return { ok: true };
        }

        const card = player.hand.find((c) => c.id === action.cardId);
        if (!card) return { ok: false, error: '手牌中找不到该牌' };
        const effectiveKey = action.asCardKey ?? card.key;
        const playability = evaluateCardPlayability(state, player.id, card, effectiveKey);
        if (!playability.usable) {
          return { ok: false, error: playability.reason ?? '该牌当前无法使用' };
        }

        // Validate targets
        let finalTargets = [...action.targetIds];
        if (effectiveKey === 'collateral') {
          if (finalTargets.length !== 2) return { ok: false, error: '借刀杀人需要选择 2 个目标' };
          const [holderId, victimId] = finalTargets;
          if (!playability.collateralVictims?.[holderId]?.includes(victimId)) {
            return { ok: false, error: '借刀杀人目标不合法' };
          }
        } else if (playability.needsTarget) {
          if (finalTargets.length < playability.minTargets || finalTargets.length > playability.maxTargets) {
            return { ok: false, error: '目标数量不合法' };
          }
          const unique = new Set(finalTargets);
          if (unique.size !== finalTargets.length) {
            return { ok: false, error: '不能重复选择同一目标' };
          }
          for (const tid of finalTargets) {
            if (!playability.validTargetIds.includes(tid)) {
              return { ok: false, error: '所选目标不合法' };
            }
          }
        } else if (effectiveKey === 'barbarians' || effectiveKey === 'archery') {
          finalTargets = getAlivePlayersFrom(state, player.id)
            .filter((p) => p.id !== player.id)
            .map((p) => p.id);
        } else if (effectiveKey === 'peach_garden' || effectiveKey === 'harvest') {
          finalTargets = getAlivePlayersFrom(state, player.id).map((p) => p.id);
        } else {
          finalTargets = [player.id];
        }

        // Remove card from hand (triggers Lu Xun 连营 if last card!)
        const removed = removeCardFromPlayer(state, player.id, card.id);
        if (!removed) return { ok: false, error: '移除手牌失败' };
        const def = CARD_DEFINITIONS[effectiveKey];
        player.stats.cardsUsed += 1;

        // Equip card
        if (def.category === 'equip' && def.equipSlot) {
          equipCard(state, player.id, removed.card, def.equipSlot);
          addLog(
            state,
            'card',
            `${getPlayerDisplayName(state, player.id)} 装备了【${def.name}】。`,
            player.id
          );
          return { ok: true };
        }

        // Delayed trick placement
        if (def.category === 'delayed_trick') {
          const tid = finalTargets[0];
          const target = getPlayer(state, tid);
          target.judgeZone.push({
            card: removed.card,
            trickKey: effectiveKey as 'indulgence' | 'lightning' | 'supply_shortage',
          });
          if (tid !== player.id) {
            recordPublicAction(state, player.id, tid, 'control');
          }
          addLog(
            state,
            'card',
            `${getPlayerDisplayName(state, player.id)} 对 ${getPlayerDisplayName(state, tid)} 使用了延时锦囊【${def.name}】。`,
            player.id,
            [tid]
          );
          pushFx(state, {
            type: 'card_play',
            sourceId: player.id,
            targetId: tid,
            label: def.name,
            card: removed.card,
          });
          return { ok: true };
        }

        // Slash & Trick execution
        let damageBoost = 0;
        if (isSlashCard(effectiveKey)) {
          state.turnFlags.slashUsedCount += 1;
          state.turnFlags.playedOrDisposedSlash = true;
          if (state.turnFlags.wineBuffActive) {
            damageBoost += 1;
            state.turnFlags.wineBuffActive = false;
          }
          if (state.turnFlags.luoyiActive) {
            damageBoost += 1;
          }
        }

        // Record public action for AI identity inference
        for (const tid of finalTargets) {
          if (tid === player.id) continue;
          if (isSlashCard(effectiveKey) || effectiveKey === 'duel') {
            recordPublicAction(state, player.id, tid, 'attack');
          } else if (effectiveKey === 'dismantle' || effectiveKey === 'snatch' || effectiveKey === 'collateral') {
            recordPublicAction(state, player.id, tid, 'control');
          }
        }

        const targetLabel =
          finalTargets.length === 1 && finalTargets[0] === player.id
            ? ''
            : ` 对 ${finalTargets.map((id) => getPlayerDisplayName(state, id)).join('、')}`;
        addLog(
          state,
          'card',
          `${getPlayerDisplayName(state, player.id)}${targetLabel} 使用了【${def.name}】。`,
          player.id,
          finalTargets
        );
        pushFx(state, {
          type: 'card_play',
          sourceId: player.id,
          targetId: finalTargets[0],
          label: def.name,
          card: removed.card,
        });

        state.activeTableCards.push(removed.card);
        state.stack.push({
          kind: 'use_card',
          sourceId: player.id,
          card: removed.card,
          effectiveKey,
          targets: finalTargets,
          targetIndex: 0,
          step: 'init',
          tableCards: [removed.card],
          damageBoost,
        });
        return { ok: true };
      }

      return { ok: false, error: '出牌阶段不支持此操作' };
    }

    // ------------------------------------------------------------------
    // DISCARD PHASE
    // ------------------------------------------------------------------
    case 'discard_phase': {
      if (action.type !== 'discard_cards') return { ok: false, error: '请选择要弃置的手牌' };
      const needed = prompt.minCards ?? 0;
      if (action.cardIds.length !== needed) {
        return { ok: false, error: `需要弃置恰好 ${needed} 张手牌` };
      }
      const unique = new Set(action.cardIds);
      if (unique.size !== needed) return { ok: false, error: '不能重复选择同一张手牌' };
      for (const cid of action.cardIds) {
        if (!player.hand.some((c) => c.id === cid)) return { ok: false, error: '所选牌不在手牌中' };
      }
      const discarded: CardInstance[] = [];
      for (const cid of action.cardIds) {
        const res = removeCardFromPlayer(state, player.id, cid);
        if (res) discarded.push(res.card);
      }
      moveCardsToDiscard(state, discarded);
      addLog(
        state,
        'card',
        `${getPlayerDisplayName(state, player.id)} 弃置了 ${discarded.length} 张手牌：${discarded.map((c) => `【${CARD_DEFINITIONS[c.key].name}】`).join('')}。`,
        player.id
      );
      const top = state.stack[state.stack.length - 1];
      if (top && top.kind === 'turn_phase' && top.phase === 'discard') {
        top.phase = 'end';
        top.substep = 0;
      }
      return { ok: true };
    }

    // ------------------------------------------------------------------
    // RESPOND DODGE
    // ------------------------------------------------------------------
    case 'respond_dodge': {
      const top = state.stack[state.stack.length - 1];

      // Hujia ally response
      if (prompt.detail === 'hujia_ally' && top?.kind === 'skill_hujia') {
        if (action.type === 'pass') return { ok: true };
        if (action.type === 'respond_cards' && action.cardIds.length === 1) {
          const valid = getDodgeResponseCardIds(player);
          if (!valid.includes(action.cardIds[0])) return { ok: false, error: '该牌不能当作【闪】打出' };
          const rem = removeCardFromPlayer(state, player.id, action.cardIds[0])!;
          moveCardsToDiscard(state, [rem.card]);
          recordPublicAction(state, player.id, top.lordId, 'heal');
          addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 响应【护驾】，替主公打出一张【闪】！`, player.id, [top.lordId]);
          state.stack.pop(); // pop skill_hujia
          const under = state.stack[state.stack.length - 1];
          if (under?.kind === 'slash_target') {
            under.dodgedCount += 1;
          }
          return { ok: true };
        }
        return { ok: false, error: '请打出【闪】或跳过' };
      }

      // Cao Cao invokes Hujia
      if (action.type === 'respond_cards' && action.asSkillId === 'hujia') {
        if (player.heroId !== 'caocao' || player.identity !== 'lord') return { ok: false, error: '无法发动护驾' };
        const weiAllies = getAlivePlayersFrom(state, player.id)
          .filter((p) => p.id !== player.id && getHero(p.heroId).faction === 'wei')
          .map((p) => p.id);
        if (weiAllies.length === 0) return { ok: false, error: '场上没有其他魏势力角色' };
        player.stats.skillsActivated += 1;
        addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 发动主公技【护驾】！`, player.id);
        pushFx(state, { type: 'skill', sourceId: player.id, label: '护驾' });
        state.stack.push({
          kind: 'skill_hujia',
          lordId: player.id,
          askerOrder: weiAllies,
          askerIndex: 0,
        });
        return { ok: true };
      }

      // Archery dodge response
      if (prompt.detail?.startsWith('archery|')) {
        const sourceId = prompt.detail.split('|')[1];
        if (action.type === 'pass') {
          state.stack.push({
            kind: 'damage',
            sourceId,
            targetId: player.id,
            amount: 1,
            element: 'normal',
            card: prompt.triggerCard,
            tableCards: prompt.triggerCard ? [prompt.triggerCard] : [],
            step: 'modify',
            actualDamage: 1,
            yijiRemaining: 0,
          });
          return { ok: true };
        }
        if (action.type === 'respond_cards' && action.cardIds.length === 1) {
          const valid = getDodgeResponseCardIds(player);
          if (!valid.includes(action.cardIds[0])) return { ok: false, error: '该牌不能当作【闪】' };
          const rem = removeCardFromPlayer(state, player.id, action.cardIds[0])!;
          moveCardsToDiscard(state, [rem.card]);
          player.stats.cardsUsed += 1;
          addLog(state, 'card', `${getPlayerDisplayName(state, player.id)} 打出【闪】躲避了【万箭齐发】。`, player.id);
          pushFx(state, { type: 'card_play', sourceId: player.id, label: '闪' });
          return { ok: true };
        }
        return { ok: false, error: '请打出【闪】或放弃响应' };
      }

      // Slash dodge response
      if (top?.kind === 'slash_target') {
        if (action.type === 'pass') {
          top.step = 'hit_ice_sword';
          return { ok: true };
        }
        if (action.type === 'respond_cards' && action.cardIds.length === 1) {
          const valid = getDodgeResponseCardIds(player);
          if (!valid.includes(action.cardIds[0])) return { ok: false, error: '该牌不能当作【闪】使用' };
          const rem = removeCardFromPlayer(state, player.id, action.cardIds[0])!;
          moveCardsToDiscard(state, [rem.card]);
          player.stats.cardsUsed += 1;
          top.dodgedCount += 1;
          const skillNote =
            rem.card.key !== 'dodge'
              ? player.heroId === 'zhenji'
                ? '（倾国）'
                : '（龙胆）'
              : '';
          addLog(
            state,
            'card',
            `${getPlayerDisplayName(state, player.id)} 使用【闪】${skillNote}响应【杀】。`,
            player.id
          );
          pushFx(state, { type: 'card_play', sourceId: player.id, label: '闪' });
          return { ok: true };
        }
      }
      return { ok: false, error: '无效的闪避响应' };
    }

    // ------------------------------------------------------------------
    // RESPOND SLASH (Barbarians, Duel, Collateral, Green Dragon, Jijiang)
    // ------------------------------------------------------------------
    case 'respond_slash': {
      const top = state.stack[state.stack.length - 1];

      // Jijiang ally response
      if (prompt.detail === 'jijiang_ally' && top?.kind === 'skill_jijiang') {
        if (action.type === 'pass') return { ok: true };
        if (action.type === 'respond_cards' && action.cardIds.length === 1) {
          const valid = getSlashResponseCardIds(player);
          if (!valid.includes(action.cardIds[0])) return { ok: false, error: '该牌不能当作【杀】打出' };
          const rem = removeCardFromPlayer(state, player.id, action.cardIds[0])!;
          recordPublicAction(state, player.id, top.lordId, 'heal');
          addLog(
            state,
            'skill',
            `${getPlayerDisplayName(state, player.id)} 响应【激将】，替主公打出一张【杀】！`,
            player.id,
            [top.lordId]
          );
          const { lordId, purpose, targetId } = top;
          state.stack.pop(); // pop skill_jijiang

          if (purpose === 'use_slash' && targetId) {
            state.turnFlags.slashUsedCount += 1;
            state.turnFlags.playedOrDisposedSlash = true;
            state.activeTableCards.push(rem.card);
            state.stack.push({
              kind: 'use_card',
              sourceId: lordId,
              card: rem.card,
              effectiveKey: 'slash',
              targets: [targetId],
              targetIndex: 0,
              step: 'init',
              tableCards: [rem.card],
            });
          } else {
            moveCardsToDiscard(state, [rem.card]);
            const under = state.stack[state.stack.length - 1];
            if (under?.kind === 'duel') {
              advanceDuelAfterSlash(state, under);
            }
          }
          return { ok: true };
        }
        return { ok: false, error: '请打出【杀】或跳过' };
      }

      // Liu Bei invokes Jijiang during response
      if (action.type === 'respond_cards' && action.asSkillId === 'jijiang') {
        if (player.heroId !== 'liubei' || player.identity !== 'lord') return { ok: false, error: '无法发动激将' };
        const shuAllies = getAlivePlayersFrom(state, player.id)
          .filter((p) => p.id !== player.id && getHero(p.heroId).faction === 'shu')
          .map((p) => p.id);
        if (shuAllies.length === 0) return { ok: false, error: '场上没有其他蜀势力角色' };
        player.stats.skillsActivated += 1;
        addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 发动主公技【激将】请求响应！`, player.id);
        state.stack.push({
          kind: 'skill_jijiang',
          lordId: player.id,
          purpose: 'respond_slash',
          askerOrder: shuAllies,
          askerIndex: 0,
        });
        return { ok: true };
      }

      // Green Dragon Blade follow-up slash
      if (prompt.detail?.startsWith('green_dragon|')) {
        const targetId = prompt.detail.split('|')[1];
        if (action.type === 'pass') return { ok: true };
        if (action.type === 'respond_cards' && action.cardIds.length === 1) {
          const valid = getSlashResponseCardIds(player);
          if (!valid.includes(action.cardIds[0])) return { ok: false, error: '该牌不能当作【杀】追击' };
          const rem = removeCardFromPlayer(state, player.id, action.cardIds[0])!;
          player.stats.cardsUsed += 1;
          addLog(
            state,
            'skill',
            `${getPlayerDisplayName(state, player.id)} 发动【青龙偃月刀】，对 ${getPlayerDisplayName(state, targetId)} 追击出一张【杀】！`,
            player.id,
            [targetId]
          );
          state.activeTableCards.push(rem.card);
          state.stack.push({
            kind: 'use_card',
            sourceId: player.id,
            card: rem.card,
            effectiveKey: isSlashCard(rem.card.key) ? rem.card.key : 'slash',
            targets: [targetId],
            targetIndex: 0,
            step: 'init',
            tableCards: [rem.card],
          });
          return { ok: true };
        }
        return { ok: false, error: '请选择【杀】或跳过' };
      }

      // Helper to consume 1 slash (or 2 hand cards via Serpent Spear)
      const consumeSlashResponse = (): CardInstance[] | null => {
        if (action.type !== 'respond_cards') return null;
        if (action.useEquip === 'serpent_spear' && action.cardIds.length === 2) {
          if (!canUseSerpentSpear(state, player.id, false)) return null;
          if (action.cardIds[0] === action.cardIds[1]) return null;
          if (!player.hand.some((c) => c.id === action.cardIds[0]) || !player.hand.some((c) => c.id === action.cardIds[1])) {
            return null;
          }
          const r1 = removeCardFromPlayer(state, player.id, action.cardIds[0])!;
          const r2 = removeCardFromPlayer(state, player.id, action.cardIds[1])!;
          return [r1.card, r2.card];
        }
        if (action.cardIds.length === 1) {
          const valid = getSlashResponseCardIds(player);
          if (!valid.includes(action.cardIds[0])) return null;
          const r = removeCardFromPlayer(state, player.id, action.cardIds[0])!;
          return [r.card];
        }
        return null;
      };

      // Duel
      if (prompt.detail === 'duel' && top?.kind === 'duel') {
        if (action.type === 'pass') {
          const dmg = 1 + (top.otherId === top.sourceId ? top.damageBoost : 0);
          const tableCards = top.card.id.startsWith('virtual_') ? [] : [top.card];
          state.stack.pop();
          state.stack.push({
            kind: 'damage',
            sourceId: top.otherId,
            targetId: player.id,
            amount: dmg,
            element: 'normal',
            card: top.card,
            tableCards,
            step: 'modify',
            actualDamage: dmg,
            yijiRemaining: 0,
          });
          return { ok: true };
        }
        const used = consumeSlashResponse();
        if (!used) return { ok: false, error: '该牌不能作为【杀】响应决斗' };
        moveCardsToDiscard(state, used);
        if (state.currentTurnPlayerId === player.id) state.turnFlags.playedOrDisposedSlash = true;
        addLog(state, 'card', `${getPlayerDisplayName(state, player.id)} 在【决斗】中打出一张【杀】。`, player.id);
        advanceDuelAfterSlash(state, top);
        return { ok: true };
      }

      // Collateral (借刀杀人)
      if (prompt.detail === 'collateral' && top?.kind === 'collateral') {
        if (action.type === 'pass') {
          const source = getPlayer(state, top.sourceId);
          if (source.alive && player.equip.weapon) {
            const rem = removeCardFromPlayer(state, player.id, player.equip.weapon.id);
            if (rem) {
              source.hand.push(rem.card);
              addLog(
                state,
                'card',
                `${getPlayerDisplayName(state, player.id)} 选择交出武器【${CARD_DEFINITIONS[rem.card.key].name}】给 ${getPlayerDisplayName(state, source.id)}。`,
                player.id,
                [source.id]
              );
            }
          }
          state.stack.pop();
          return { ok: true };
        }
        const used = consumeSlashResponse();
        if (!used) return { ok: false, error: '请使用【杀】或选择交出武器' };
        const victimId = top.victimId;
        state.stack.pop();
        state.activeTableCards.push(...used);
        const mainCard = used[0];
        addLog(
          state,
          'card',
          `${getPlayerDisplayName(state, player.id)} 响应【借刀杀人】，对 ${getPlayerDisplayName(state, victimId)} 使用【杀】！`,
          player.id,
          [victimId]
        );
        state.stack.push({
          kind: 'use_card',
          sourceId: player.id,
          card: mainCard,
          effectiveKey: isSlashCard(mainCard.key) ? mainCard.key : 'slash',
          targets: [victimId],
          targetIndex: 0,
          step: 'init',
          tableCards: used,
        });
        return { ok: true };
      }

      // Barbarians (南蛮入侵)
      if (action.type === 'pass') {
        state.stack.push({
          kind: 'damage',
          sourceId: prompt.sourcePlayerId ?? null,
          targetId: player.id,
          amount: 1,
          element: 'normal',
          card: prompt.triggerCard,
          tableCards: prompt.triggerCard ? [prompt.triggerCard] : [],
          step: 'modify',
          actualDamage: 1,
          yijiRemaining: 0,
        });
        return { ok: true };
      }
      const used = consumeSlashResponse();
      if (!used) return { ok: false, error: '该牌不能当作【杀】响应南蛮入侵' };
      moveCardsToDiscard(state, used);
      addLog(state, 'card', `${getPlayerDisplayName(state, player.id)} 打出【杀】抵御了【南蛮入侵】。`, player.id);
      return { ok: true };
    }

    // ------------------------------------------------------------------
    // RESPOND PEACH (DYING)
    // ------------------------------------------------------------------
    case 'respond_peach': {
      const top = state.stack[state.stack.length - 1];
      if (!top || top.kind !== 'dying') return { ok: false, error: '当前不处于濒死结算' };
      const dying = getPlayer(state, top.dyingPlayerId);

      if (action.type === 'pass') {
        top.askerIndex += 1;
        return { ok: true };
      }

      if (action.type === 'respond_cards' && action.cardIds.length === 1) {
        const valid = getPeachResponseCardIds(state, player, dying.id);
        if (!valid.includes(action.cardIds[0])) return { ok: false, error: '该牌不能用于救援' };
        const rem = removeCardFromPlayer(state, player.id, action.cardIds[0])!;
        moveCardsToDiscard(state, [rem.card]);
        player.stats.cardsUsed += 1;
        player.stats.rescues += 1;

        let healAmt = 1;
        // 孙权主公技【救援】: Wu ally using Peach heals +1 extra
        if (
          dying.heroId === 'sunquan' &&
          dying.identity === 'lord' &&
          player.id !== dying.id &&
          getHero(player.heroId).faction === 'wu'
        ) {
          healAmt += 1;
          dying.stats.skillsActivated += 1;
          addLog(state, 'skill', `${getPlayerDisplayName(state, dying.id)} 触发主公技【救援】，额外回复 1 点体力！`, dying.id);
        }

        dying.hp = Math.min(dying.maxHp, dying.hp + healAmt);
        if (player.id !== dying.id) {
          recordPublicAction(state, player.id, dying.id, 'rescue');
        }
        const usedLabel =
          rem.card.key === 'wine'
            ? '【酒】'
            : rem.card.key === 'peach'
            ? '【桃】'
            : '【急救】红牌当【桃】';
        addLog(
          state,
          'heal',
          `${getPlayerDisplayName(state, player.id)} 使用${usedLabel}救援 ${getPlayerDisplayName(state, dying.id)}（回复 ${healAmt} 点，当前 ${dying.hp}/${dying.maxHp}）。`,
          player.id,
          [dying.id]
        );
        pushFx(state, { type: 'heal', targetId: dying.id, label: `+${healAmt}`, amount: healAmt });

        // If dying player is now > 0 HP, exit dying! Otherwise keep asking same player in case they have another peach!
        if (dying.hp > 0) {
          state.stack.pop();
        }
        return { ok: true };
      }

      return { ok: false, error: '请选择救援牌或放弃' };
    }

    // ------------------------------------------------------------------
    // RESPOND NULLIFICATION
    // ------------------------------------------------------------------
    case 'respond_nullification': {
      const top = state.stack[state.stack.length - 1];
      if (!top || top.kind !== 'nullification') return { ok: false, error: '无效的无懈可击响应' };

      if (action.type === 'pass') {
        return { ok: true };
      }
      if (action.type === 'respond_cards' && action.cardIds.length === 1) {
        const card = player.hand.find((c) => c.id === action.cardIds[0] && c.key === 'nullification');
        if (!card) return { ok: false, error: '请选择手牌中的【无懈可击】' };
        const rem = removeCardFromPlayer(state, player.id, card.id)!;
        moveCardsToDiscard(state, [rem.card]);
        player.stats.cardsUsed += 1;

        top.currentlyNullified = !top.currentlyNullified;
        top.isCountering = true;
        // Restart asker order from current player so anyone can counter-nullify!
        top.askerOrder = getAlivePlayersFrom(state, player.id).map((p) => p.id);
        top.askerIndex = 0;

        addLog(
          state,
          'card',
          `${getPlayerDisplayName(state, player.id)} 打出【无懈可击】！（当前【${top.trickName}】状态：${top.currentlyNullified ? '被抵消' : '重新生效'}）`,
          player.id
        );
        pushFx(state, { type: 'card_play', sourceId: player.id, label: '无懈可击', card: rem.card });

        // Huang Yueying 集智 triggers even on Nullification!
        maybeTriggerJizhi(state, player.id, 'nullification');
        return { ok: true };
      }
      return { ok: false, error: '请打出【无懈可击】或跳过' };
    }

    // ------------------------------------------------------------------
    // CHOOSE YES / NO (Trigger Skills & Equipment)
    // ------------------------------------------------------------------
    case 'choose_yes_no': {
      const yes = action.type === 'choose_yes_no' ? action.yes : false;
      const top = state.stack[state.stack.length - 1];

      // 裸衣
      if (prompt.skillOrEquipName === '裸衣') {
        if (yes) {
          state.turnFlags.luoyiActive = true;
          player.stats.skillsActivated += 1;
          addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 发动【裸衣】，本回合少摸 1 张牌，杀与决斗伤害 +1！`, player.id);
          pushFx(state, { type: 'skill', sourceId: player.id, label: '裸衣' });
        }
        return { ok: true };
      }

      // 洛神
      if (prompt.detail === 'skill_luoshen' && top?.kind === 'skill_luoshen') {
        if (yes) {
          player.stats.skillsActivated += 1;
          top.step = 'judge';
        } else {
          state.stack.pop();
        }
        return { ok: true };
      }

      // 突袭
      if (prompt.detail === 'skill_tuxi' && top?.kind === 'skill_tuxi') {
        if (yes) {
          state.turnFlags.skipDraw = true;
          player.stats.skillsActivated += 1;
          top.step = 'pick_targets';
        } else {
          state.stack.pop();
        }
        return { ok: true };
      }

      // 朱雀羽扇
      if (prompt.detail === 'slash_zhuque' && top?.kind === 'slash_target') {
        if (yes) {
          top.element = 'fire';
          addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 发动【朱雀羽扇】，此【杀】转化为【火杀】！`, player.id);
        }
        return { ok: true };
      }

      // 铁骑
      if (prompt.detail === 'slash_tieqi' && top?.kind === 'slash_target') {
        if (yes) {
          player.stats.skillsActivated += 1;
          addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 发动【铁骑】进行判定！`, player.id);
          pushFx(state, { type: 'skill', sourceId: player.id, label: '铁骑' });
          state.stack.push({
            kind: 'judge',
            playerId: player.id,
            reason: 'tieqi',
            step: 'flip',
          });
          // We'll inspect result right after judge pops: let's add a tiny hook in stepJudge or wrap via callback.
          // Even cleaner: resolve Tieqi right after judge in stepEngine via judge finish!
          // Let's handle tieqi result right inside stepJudge finish check below -> actually let's add check in stepSlashTarget!
        }
        return { ok: true };
      }

      // 八卦阵 (Slash)
      if (prompt.detail === 'slash_bagua' && top?.kind === 'slash_target') {
        if (yes) {
          addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 发动【八卦阵】进行判定！`, player.id);
          state.stack.push({
            kind: 'judge',
            playerId: player.id,
            reason: 'bagua',
            step: 'flip',
          });
        }
        return { ok: true };
      }

      // 八卦阵 (Archery)
      if (prompt.detail?.startsWith('archery_bagua|')) {
        const [, sourceId, targetId] = prompt.detail.split('|');
        if (yes) {
          addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 发动【八卦阵】应对【万箭齐发】！`, player.id);
          // Flip judge synchronously via judge frame -> if red dodged, else prompt dodge!
          // Push a virtual slash_target? Better: use judge and handle in post-judge!
          // Let's handle archery bagua cleanly right here using judge card + guicai? We can push judge with reason 'bagua', and store a temporary archery fallback!
          const card = drawOneFromDeck(state);
          if (card) {
            addLog(state, 'judge', `【八卦阵】判定牌：${SUIT_SYMBOL[card.suit]}${formatRank(card.rank)}。`, targetId);
            if (getPlayer(state, targetId).heroId === 'guojia') {
              getPlayer(state, targetId).hand.push(card);
              addLog(state, 'skill', `${getPlayerDisplayName(state, targetId)} 发动【天妒】获得判定牌。`, targetId);
            } else {
              moveCardsToDiscard(state, [card]);
            }
            if (getCardColor(card.suit) === 'red') {
              addLog(state, 'card', `【八卦阵】判定为红色，成功抵消【万箭齐发】！`, targetId);
              return { ok: true };
            }
          }
        }
        promptArcheryDodge(
          state,
          sourceId,
          targetId,
          prompt.triggerCard!,
          prompt.triggerCard ? [prompt.triggerCard] : []
        );
        return { ok: true };
      }

      // 寒冰剑
      if (prompt.detail === 'weapon_ice_sword' && top?.kind === 'slash_target') {
        if (yes) {
          const targetId = top.targetId;
          addLog(
            state,
            'skill',
            `${getPlayerDisplayName(state, player.id)} 发动【寒冰剑】，防止伤害并弃置 ${getPlayerDisplayName(state, targetId)} 至多两张牌！`,
            player.id,
            [targetId]
          );
          state.stack.pop(); // prevent damage completely
          state.stack.push({
            kind: 'pick_card_from_player',
            actorId: player.id,
            targetId,
            mode: 'discard',
            includeHand: true,
            includeEquip: true,
            includeJudge: false,
            reason: '寒冰剑',
            remainingPicks: 2,
          });
        }
        return { ok: true };
      }

      // 麒麟弓
      if (prompt.detail === 'weapon_kylin_bow' && top?.kind === 'slash_target') {
        if (yes) {
          const target = getPlayer(state, top.targetId);
          const horse = target.equip.horse_plus ?? target.equip.horse_minus;
          if (horse) {
            const rem = removeCardFromPlayer(state, target.id, horse.id);
            if (rem) {
              moveCardsToDiscard(state, [rem.card]);
              addLog(
                state,
                'skill',
                `${getPlayerDisplayName(state, player.id)} 发动【麒麟弓】，射落 ${getPlayerDisplayName(state, target.id)} 的【${CARD_DEFINITIONS[rem.card.key].name}】！`,
                player.id,
                [target.id]
              );
            }
          }
        }
        return { ok: true };
      }

      // 奸雄
      if (prompt.detail === 'skill_jianxiong' && top?.kind === 'damage') {
        if (yes && top.tableCards) {
          const obtained = removeFromActiveTable(state, top.tableCards);
          if (obtained.length > 0) {
            player.hand.push(...obtained);
            player.stats.skillsActivated += 1;
            addLog(
              state,
              'skill',
              `${getPlayerDisplayName(state, player.id)} 发动【奸雄】，获得 ${obtained.map((c) => `【${CARD_DEFINITIONS[c.key].name}】`).join('')}！`,
              player.id
            );
            pushFx(state, { type: 'skill', sourceId: player.id, label: '奸雄' });
          }
        }
        return { ok: true };
      }

      // 反馈
      if (prompt.detail === 'skill_fankui' && top?.kind === 'damage' && top.sourceId) {
        if (yes) {
          player.stats.skillsActivated += 1;
          addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 发动【反馈】！`, player.id, [top.sourceId]);
          pushFx(state, { type: 'skill', sourceId: player.id, label: '反馈' });
          state.stack.push({
            kind: 'pick_card_from_player',
            actorId: player.id,
            targetId: top.sourceId,
            mode: 'obtain',
            includeHand: true,
            includeEquip: true,
            includeJudge: false,
            reason: '反馈',
          });
        }
        return { ok: true };
      }

      // 刚烈
      if (prompt.detail === 'skill_ganglie' && top?.kind === 'damage' && top.sourceId) {
        if (yes) {
          player.stats.skillsActivated += 1;
          addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 对 ${getPlayerDisplayName(state, top.sourceId)} 发动【刚烈】！`, player.id, [top.sourceId]);
          pushFx(state, { type: 'skill', sourceId: player.id, label: '刚烈' });
          state.stack.push({
            kind: 'skill_ganglie',
            sourceId: player.id,
            targetId: top.sourceId,
            step: 'judge',
          });
        }
        return { ok: true };
      }

      return { ok: true };
    }

    // ------------------------------------------------------------------
    // CHOOSE CARDS (Guicai, Axe, Ganglie Discard)
    // ------------------------------------------------------------------
    case 'choose_cards': {
      const top = state.stack[state.stack.length - 1];

      if (action.type === 'pass') {
        if (!prompt.canPass) return { ok: false, error: '不能跳过此选择' };
        if (prompt.detail === 'ganglie_discard' && top?.kind === 'skill_ganglie') {
          const sourceId = top.sourceId;
          state.stack.pop();
          state.stack.push({
            kind: 'damage',
            sourceId,
            targetId: player.id,
            amount: 1,
            element: 'normal',
            step: 'modify',
            actualDamage: 1,
            yijiRemaining: 0,
          });
        }
        return { ok: true };
      }

      if (action.type !== 'discard_cards' && action.type !== 'respond_cards') {
        return { ok: false, error: '请选择卡牌' };
      }
      const chosenIds = action.cardIds;
      if (
        (prompt.minCards && chosenIds.length < prompt.minCards) ||
        (prompt.maxCards && chosenIds.length > prompt.maxCards)
      ) {
        return { ok: false, error: '选择卡牌数量不符合要求' };
      }
      for (const cid of chosenIds) {
        if (prompt.allowedCardIds && !prompt.allowedCardIds.includes(cid)) {
          return { ok: false, error: '包含不可选择的卡牌' };
        }
      }

      // 鬼才
      if (prompt.detail === 'skill_guicai' && top?.kind === 'judge') {
        const rem = removeCardFromPlayer(state, player.id, chosenIds[0]);
        if (!rem) return { ok: false, error: '移除手牌失败' };
        if (top.judgeCard) {
          const old = removeFromActiveTable(state, [top.judgeCard]);
          moveCardsToDiscard(state, old);
        }
        top.judgeCard = rem.card;
        state.activeTableCards.push(rem.card);
        player.stats.skillsActivated += 1;
        addLog(
          state,
          'skill',
          `${getPlayerDisplayName(state, player.id)} 发动【鬼才】，将判定牌改为【${SUIT_SYMBOL[rem.card.suit]}${formatRank(rem.card.rank)} ${CARD_DEFINITIONS[rem.card.key].name}】！`,
          player.id
        );
        pushFx(state, { type: 'skill', sourceId: player.id, label: '鬼才' });
        return { ok: true };
      }

      // 贯石斧
      if (prompt.detail === 'weapon_axe' && top?.kind === 'slash_target') {
        const disc: CardInstance[] = [];
        for (const cid of chosenIds) {
          const rem = removeCardFromPlayer(state, player.id, cid);
          if (rem) disc.push(rem.card);
        }
        moveCardsToDiscard(state, disc);
        addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 发动【贯石斧】，弃置两张牌强行命中！`, player.id);
        top.step = 'hit_ice_sword';
        return { ok: true };
      }

      // 刚烈弃牌
      if (prompt.detail === 'ganglie_discard' && top?.kind === 'skill_ganglie') {
        const disc: CardInstance[] = [];
        for (const cid of chosenIds) {
          const rem = removeCardFromPlayer(state, player.id, cid);
          if (rem) disc.push(rem.card);
        }
        moveCardsToDiscard(state, disc);
        addLog(state, 'card', `${getPlayerDisplayName(state, player.id)} 弃置两张手牌抵消【刚烈】伤害。`, player.id);
        state.stack.pop();
        return { ok: true };
      }

      return { ok: true };
    }

    // ------------------------------------------------------------------
    // CHOOSE CARD FROM PLAYER (Dismantle, Snatch, Fankui, Ice Sword)
    // ------------------------------------------------------------------
    case 'choose_card_from_player': {
      const top = state.stack[state.stack.length - 1];
      if (!top || top.kind !== 'pick_card_from_player') return { ok: false, error: '状态异常' };
      if (action.type !== 'choose_card_from_player') return { ok: false, error: '请选择目标区域卡牌' };

      const target = getPlayer(state, top.targetId);
      let picked: CardInstance | null = null;

      if (action.zone === 'hand' && top.includeHand && target.hand.length > 0) {
        const idx =
          typeof action.handIndex === 'number' &&
          action.handIndex >= 0 &&
          action.handIndex < target.hand.length
            ? action.handIndex
            : nextInt(state, target.hand.length);
        const cardId = target.hand[idx].id;
        const rem = removeCardFromPlayer(state, target.id, cardId);
        picked = rem?.card ?? null;
      } else if (action.zone === 'equip' && top.includeEquip && action.cardId) {
        const rem = removeCardFromPlayer(state, target.id, action.cardId);
        picked = rem?.card ?? null;
      } else if (action.zone === 'judge' && top.includeJudge && action.cardId) {
        const rem = removeCardFromPlayer(state, target.id, action.cardId);
        picked = rem?.card ?? null;
      }

      if (!picked) return { ok: false, error: '所选位置没有可抽取的牌' };

      if (top.mode === 'obtain') {
        player.hand.push(picked);
        addLog(
          state,
          'card',
          `${getPlayerDisplayName(state, player.id)} 通过【${top.reason}】获得了 ${getPlayerDisplayName(state, target.id)} 的一张${action.zone === 'hand' ? '手牌' : `【${CARD_DEFINITIONS[picked.key].name}】`}。`,
          player.id,
          [target.id]
        );
      } else {
        moveCardsToDiscard(state, [picked]);
        addLog(
          state,
          'card',
          `${getPlayerDisplayName(state, player.id)} 通过【${top.reason}】弃置了 ${getPlayerDisplayName(state, target.id)} 的【${CARD_DEFINITIONS[picked.key].name}】。`,
          player.id,
          [target.id]
        );
      }

      if (top.remainingPicks && top.remainingPicks > 1) {
        top.remainingPicks -= 1;
      } else {
        state.stack.pop();
      }
      return { ok: true };
    }

    // ------------------------------------------------------------------
    // HARVEST
    // ------------------------------------------------------------------
    case 'choose_harvest_card': {
      const top = state.stack[state.stack.length - 1];
      if (!top || top.kind !== 'harvest') return { ok: false, error: '非五谷丰登状态' };
      if (action.type !== 'choose_harvest_card') return { ok: false, error: '请选择一张牌' };
      const idx = top.revealedCards.findIndex((c) => c.id === action.cardId);
      if (idx === -1) return { ok: false, error: '所选牌已被拿走' };
      const [card] = top.revealedCards.splice(idx, 1);
      player.hand.push(card);
      addLog(
        state,
        'card',
        `${getPlayerDisplayName(state, player.id)} 从【五谷丰登】中选择了【${CARD_DEFINITIONS[card.key].name}】。`,
        player.id
      );
      top.targetIndex += 1;
      top.step = 'check_nullify';
      return { ok: true };
    }

    // ------------------------------------------------------------------
    // GUANXING
    // ------------------------------------------------------------------
    case 'choose_guanxing': {
      const top = state.stack[state.stack.length - 1];
      if (!top || top.kind !== 'skill_guanxing') return { ok: false, error: '非观星状态' };
      if (action.type !== 'choose_guanxing') return { ok: false, error: '请提交观星排列' };
      const cardMap = new Map(top.cards.map((c) => [c.id, c]));
      const allIds = [...action.topCardIds, ...action.bottomCardIds];
      if (allIds.length !== top.cards.length || new Set(allIds).size !== top.cards.length) {
        return { ok: false, error: '观星牌数不完整' };
      }
      const topCards = action.topCardIds.map((id) => cardMap.get(id)!).filter(Boolean);
      const bottomCards = action.bottomCardIds.map((id) => cardMap.get(id)!).filter(Boolean);
      state.drawPile = [...topCards, ...state.drawPile, ...bottomCards];
      player.stats.skillsActivated += 1;
      addLog(
        state,
        'skill',
        `${getPlayerDisplayName(state, player.id)} 发动【观星】，将 ${topCards.length} 张置于牌堆顶，${bottomCards.length} 张置于牌堆底。`,
        player.id
      );
      pushFx(state, { type: 'skill', sourceId: player.id, label: '观星' });
      top.step = 'done';
      return { ok: true };
    }

    // ------------------------------------------------------------------
    // CHOOSE SUIT (Fanjian)
    // ------------------------------------------------------------------
    case 'choose_suit': {
      const top = state.stack[state.stack.length - 1];
      if (!top || top.kind !== 'skill_fanjian') return { ok: false, error: '非反间状态' };
      if (action.type !== 'choose_suit') return { ok: false, error: '请选择一种花色' };
      top.chosenSuit = action.suit;
      top.step = 'reveal';
      return { ok: true };
    }

    // ------------------------------------------------------------------
    // CHOOSE TARGET (Liuli, Tuxi)
    // ------------------------------------------------------------------
    case 'choose_target': {
      const top = state.stack[state.stack.length - 1];
      if (action.type === 'pass') {
        if (!prompt.canPass) return { ok: false, error: '必须选择目标' };
        if (prompt.detail === 'tuxi_target' && top?.kind === 'skill_tuxi') {
          state.stack.pop();
        }
        return { ok: true };
      }
      if (action.type !== 'choose_target') return { ok: false, error: '请选择目标角色' };
      if (prompt.allowedTargetIds && !prompt.allowedTargetIds.includes(action.targetId)) {
        return { ok: false, error: '非法目标' };
      }

      if (prompt.detail === 'liuli_redirect' && top?.kind === 'slash_target') {
        // Discard 1 card (prefer least valuable hand card or first card)
        const cardToDrop = player.hand[0] ?? getEquippedCards(player)[0];
        if (!cardToDrop) return { ok: false, error: '无牌可弃' };
        const rem = removeCardFromPlayer(state, player.id, cardToDrop.id);
        if (rem) moveCardsToDiscard(state, [rem.card]);
        player.stats.skillsActivated += 1;
        top.targetId = action.targetId;
        top.step = 'armor_check';
        recordPublicAction(state, player.id, action.targetId, 'attack');
        addLog(
          state,
          'skill',
          `${getPlayerDisplayName(state, player.id)} 发动【流离】，弃置 1 张牌将【杀】转移给 ${getPlayerDisplayName(state, action.targetId)}！`,
          player.id,
          [action.targetId]
        );
        pushFx(state, { type: 'skill', sourceId: player.id, targetId: action.targetId, label: '流离' });
        return { ok: true };
      }

      if (prompt.detail === 'tuxi_target' && top?.kind === 'skill_tuxi') {
        const target = getPlayer(state, action.targetId);
        if (target.hand.length > 0) {
          const idx = nextInt(state, target.hand.length);
          const rem = removeCardFromPlayer(state, target.id, target.hand[idx].id);
          if (rem) {
            player.hand.push(rem.card);
            top.pickedTargetIds.push(target.id);
            recordPublicAction(state, player.id, target.id, 'control');
            addLog(
              state,
              'skill',
              `${getPlayerDisplayName(state, player.id)} 发动【突袭】，抽取了 ${getPlayerDisplayName(state, target.id)} 的一张手牌。`,
              player.id,
              [target.id]
            );
            pushFx(state, { type: 'skill', sourceId: player.id, targetId: target.id, label: '突袭' });
          }
        }
        return { ok: true };
      }
      return { ok: true };
    }

    // ------------------------------------------------------------------
    // YIJI DISTRIBUTION
    // ------------------------------------------------------------------
    case 'choose_yiji_give': {
      const top = state.stack[state.stack.length - 1];
      if (!top || top.kind !== 'skill_yiji') return { ok: false, error: '非遗计状态' };
      if (action.type !== 'choose_yiji_give') return { ok: false, error: '请选择分配目标与卡牌' };
      const target = getPlayer(state, action.targetId);
      if (!target.alive) return { ok: false, error: '目标已阵亡' };

      const toGive = top.cards.filter((c) => action.cardIds.includes(c.id));
      if (toGive.length === 0) return { ok: false, error: '请至少选择一张牌分配' };
      const giveSet = new Set(toGive.map((c) => c.id));
      top.cards = top.cards.filter((c) => !giveSet.has(c.id));
      target.hand.push(...toGive);
      if (target.id !== player.id) {
        recordPublicAction(state, player.id, target.id, 'give_card');
        addLog(
          state,
          'skill',
          `${getPlayerDisplayName(state, player.id)} 通过【遗计】将 ${toGive.length} 张牌交给 ${getPlayerDisplayName(state, target.id)}。`,
          player.id,
          [target.id]
        );
      } else {
        addLog(state, 'skill', `${getPlayerDisplayName(state, player.id)} 通过【遗计】保留了 ${toGive.length} 张牌。`, player.id);
      }
      return { ok: true };
    }

    // ------------------------------------------------------------------
    // DOUBLE SWORDS
    // ------------------------------------------------------------------
    case 'choose_double_swords': {
      if (action.type !== 'choose_double_swords') return { ok: false, error: '请选择雌雄双股剑选项' };
      const sourceId = prompt.sourcePlayerId!;
      if (action.choice === 'discard' && player.hand.length > 0) {
        const rem = removeCardFromPlayer(state, player.id, player.hand[0].id);
        if (rem) moveCardsToDiscard(state, [rem.card]);
        addLog(state, 'card', `${getPlayerDisplayName(state, player.id)} 因【雌雄双股剑】弃置了一张手牌。`, player.id);
      } else {
        drawCards(state, sourceId, 1);
        addLog(state, 'card', `${getPlayerDisplayName(state, sourceId)} 因【雌雄双股剑】摸了一张牌。`, sourceId);
      }
      return { ok: true };
    }
  }
}

function advanceDuelAfterSlash(
  state: GameState,
  frame: Extract<ResolutionFrame, { kind: 'duel' }>
): void {
  frame.slashesPlayed += 1;
  if (frame.slashesPlayed >= frame.requiredSlashes) {
    // Switch turns in duel
    const nextResponder = frame.otherId;
    const nextOther = frame.currentResponderId;
    frame.currentResponderId = nextResponder;
    frame.otherId = nextOther;
    frame.slashesPlayed = 0;
    const otherPlayer = getPlayer(state, nextOther);
    frame.requiredSlashes = otherPlayer.heroId === 'lvbu' ? 2 : 1;
  }
}

      // Clear empty trailing hook

