import { recordPublicAction } from '@/ai/AIIdentity';
import { CARD_DEFINITIONS, getCardColor } from '@/data/cards/cards';
import { getHero } from '@/data/heroes/heroes';
import { SKILL_DEFINITIONS } from '@/data/skills/skills';
import {
  CardKey,
  GameState,
  PlayerAction,
  SkillId,
} from '@/types/game';
import { getAlivePlayersFrom, isInAttackRange } from './DistanceCalculator';
import {
  addLog,
  drawCards,
  getAllPlayerCardCount,
  getPlayer,
  getPlayerDisplayName,
  moveCardsToDiscard,
  pushFx,
  removeCardFromPlayer,
} from './GameState';
import { canUseMoreSlash } from './CardValidator';

/**
 * Execute an active Play Phase skill validated by the engine.
 * Returns true if executed successfully, false if illegal.
 */
export function executeActivePlaySkill(
  state: GameState,
  playerId: string,
  action: Extract<PlayerAction, { type: 'activate_skill' }>
): boolean {
  const player = getPlayer(state, playerId);
  const { skillId, cardIds = [], targetIds = [] } = action;
  const usedOnce = new Set(state.turnFlags.usedOnceSkills);
  const skillDef = SKILL_DEFINITIONS[skillId];
  if (!skillDef) return false;

  const markActivated = (once = false) => {
    player.stats.skillsActivated += 1;
    if (once && !state.turnFlags.usedOnceSkills.includes(skillId)) {
      state.turnFlags.usedOnceSkills.push(skillId);
    }
    pushFx(state, {
      type: 'skill',
      sourceId: playerId,
      targetId: targetIds[0],
      label: skillDef.name,
    });
  };

  switch (skillId) {
    // === 刘备·仁德 ===
    case 'rende': {
      if (player.heroId !== 'liubei') return false;
      const targetId = targetIds[0];
      if (!targetId || targetId === playerId || cardIds.length === 0) return false;
      const target = getPlayer(state, targetId);
      if (!target.alive) return false;

      const movedCards = [];
      for (const cid of cardIds) {
        if (!player.hand.some((c) => c.id === cid)) return false;
      }
      for (const cid of cardIds) {
        const res = removeCardFromPlayer(state, playerId, cid);
        if (res) movedCards.push(res.card);
      }
      target.hand.push(...movedCards);
      state.turnFlags.rendeGivenCount += movedCards.length;
      markActivated(false);
      recordPublicAction(state, playerId, targetId, 'give_card');

      addLog(
        state,
        'skill',
        `${getPlayerDisplayName(state, playerId)} 发动【仁德】，将 ${movedCards.length} 张牌交给 ${getPlayerDisplayName(state, targetId)}。`,
        playerId,
        [targetId]
      );

      if (
        state.turnFlags.rendeGivenCount >= 2 &&
        !state.turnFlags.rendeHealedThisTurn &&
        player.hp < player.maxHp
      ) {
        state.turnFlags.rendeHealedThisTurn = true;
        player.hp = Math.min(player.maxHp, player.hp + 1);
        addLog(state, 'heal', `${getPlayerDisplayName(state, playerId)} 因【仁德】给出至少 2 张牌，回复 1 点体力。`, playerId);
        pushFx(state, { type: 'heal', targetId: playerId, label: '+1', amount: 1 });
      }
      return true;
    }

    // === 刘备·激将（主动出杀） ===
    case 'jijiang': {
      if (player.heroId !== 'liubei' || player.identity !== 'lord') return false;
      if (!canUseMoreSlash(state, player)) return false;
      const targetId = targetIds[0];
      if (!targetId || !isInAttackRange(state, playerId, targetId)) return false;
      const target = getPlayer(state, targetId);
      if (!target.alive || (target.heroId === 'zhugeliang' && target.hand.length === 0)) return false;

      const shuAllies = getAlivePlayersFrom(state, playerId)
        .filter((p) => p.id !== playerId && getHero(p.heroId).faction === 'shu')
        .map((p) => p.id);
      if (shuAllies.length === 0) return false;

      markActivated(false);
      addLog(
        state,
        'skill',
        `${getPlayerDisplayName(state, playerId)} 发动主公技【激将】，请求蜀势力角色代为出【杀】攻击 ${getPlayerDisplayName(state, targetId)}。`,
        playerId,
        [targetId]
      );

      state.stack.push({
        kind: 'skill_jijiang',
        lordId: playerId,
        purpose: 'use_slash',
        askerOrder: shuAllies,
        askerIndex: 0,
        targetId,
      });
      return true;
    }

    // === 关羽·武圣（红牌当杀） / 赵云·龙胆（闪当杀） ===
    case 'wusheng':
    case 'longdan': {
      if (skillId === 'wusheng' && player.heroId !== 'guanyu') return false;
      if (skillId === 'longdan' && player.heroId !== 'zhaoyun') return false;
      if (!canUseMoreSlash(state, player)) return false;
      const cid = cardIds[0];
      const targetId = targetIds[0];
      if (!cid || !targetId) return false;
      if (!isInAttackRange(state, playerId, targetId)) return false;
      const target = getPlayer(state, targetId);
      if (!target.alive || (target.heroId === 'zhugeliang' && target.hand.length === 0)) return false;

      const removed = removeCardFromPlayer(state, playerId, cid);
      if (!removed) return false;
      if (skillId === 'wusheng' && getCardColor(removed.card.suit) !== 'red') {
        // Restore invalid card
        player.hand.push(removed.card);
        return false;
      }
      if (skillId === 'longdan' && (removed.from !== 'hand' || removed.card.key !== 'dodge')) {
        player.hand.push(removed.card);
        return false;
      }

      markActivated(false);
      state.turnFlags.slashUsedCount += 1;
      state.turnFlags.playedOrDisposedSlash = true;
      player.stats.cardsUsed += 1;
      recordPublicAction(state, playerId, targetId, 'attack');

      const damageBoost =
        (state.turnFlags.wineBuffActive ? 1 : 0) + (state.turnFlags.luoyiActive ? 1 : 0);
      state.turnFlags.wineBuffActive = false;

      addLog(
        state,
        'skill',
        `${getPlayerDisplayName(state, playerId)} 发动【${skillDef.name}】，将【${CARD_DEFINITIONS[removed.card.key].name}】当【杀】对 ${getPlayerDisplayName(state, targetId)} 使用。`,
        playerId,
        [targetId]
      );

      state.activeTableCards.push(removed.card);
      state.stack.push({
        kind: 'use_card',
        sourceId: playerId,
        card: removed.card,
        effectiveKey: 'slash',
        targets: [targetId],
        targetIndex: 0,
        step: 'init',
        tableCards: [removed.card],
        damageBoost,
      });
      return true;
    }

    // === 孙权·制衡 ===
    case 'zhiheng': {
      if (player.heroId !== 'sunquan' || usedOnce.has('zhiheng') || cardIds.length === 0) {
        return false;
      }
      const discarded = [];
      for (const cid of cardIds) {
        const res = removeCardFromPlayer(state, playerId, cid);
        if (res) discarded.push(res.card);
      }
      if (discarded.length === 0) return false;
      moveCardsToDiscard(state, discarded);
      markActivated(true);
      drawCards(state, playerId, discarded.length, true);
      addLog(
        state,
        'skill',
        `${getPlayerDisplayName(state, playerId)} 发动【制衡】，弃置 ${discarded.length} 张牌并摸了 ${discarded.length} 张牌。`,
        playerId
      );
      return true;
    }

    // === 甘宁·奇袭（黑牌当过河拆桥） ===
    case 'qixi': {
      if (player.heroId !== 'ganning') return false;
      const cid = cardIds[0];
      const targetId = targetIds[0];
      if (!cid || !targetId || targetId === playerId) return false;
      const target = getPlayer(state, targetId);
      if (!target.alive || getAllPlayerCardCount(target, true, true, true) === 0) return false;

      const removed = removeCardFromPlayer(state, playerId, cid);
      if (!removed) return false;
      if (getCardColor(removed.card.suit) !== 'black') {
        player.hand.push(removed.card);
        return false;
      }

      markActivated(false);
      player.stats.cardsUsed += 1;
      recordPublicAction(state, playerId, targetId, 'control');
      addLog(
        state,
        'skill',
        `${getPlayerDisplayName(state, playerId)} 发动【奇袭】，将【${CARD_DEFINITIONS[removed.card.key].name}】当【过河拆桥】对 ${getPlayerDisplayName(state, targetId)} 使用。`,
        playerId,
        [targetId]
      );
      state.activeTableCards.push(removed.card);
      state.stack.push({
        kind: 'use_card',
        sourceId: playerId,
        card: removed.card,
        effectiveKey: 'dismantle',
        targets: [targetId],
        targetIndex: 0,
        step: 'init',
        tableCards: [removed.card],
      });
      return true;
    }

    // === 黄盖·苦肉 ===
    case 'kurou': {
      if (player.heroId !== 'huanggai' || !player.alive) return false;
      markActivated(false);
      player.hp -= 1;
      addLog(
        state,
        'skill',
        `${getPlayerDisplayName(state, playerId)} 发动【苦肉】，失去 1 点体力（剩余 ${player.hp}/${player.maxHp}），摸两张牌。`,
        playerId
      );
      pushFx(state, { type: 'damage', targetId: playerId, label: '-1 体力', amount: 1 });

      // Draw 2 cards (if still > 0, draw immediately; if dying, push dying first, then draw if survives)
      if (player.hp <= 0) {
        // Push dying frame; we still draw 2 if survives — in classic rules lose HP triggers dying before drawing
        const askerOrder = getAlivePlayersFrom(state, state.currentTurnPlayerId).map((p) => p.id);
        state.stack.push({
          kind: 'dying',
          dyingPlayerId: playerId,
          killerId: null,
          askerOrder,
          askerIndex: 0,
          step: 'ask_peach',
        });
      }
      // Note: if player survives dying, they draw 2; if hp > 0, draw 2 now
      if (player.hp > 0) {
        drawCards(state, playerId, 2, true);
      }
      return true;
    }

    // === 周瑜·反间 ===
    case 'fanjian': {
      if (player.heroId !== 'zhouyu' || usedOnce.has('fanjian') || player.hand.length === 0) {
        return false;
      }
      const targetId = targetIds[0];
      if (!targetId || targetId === playerId) return false;
      const target = getPlayer(state, targetId);
      if (!target.alive) return false;

      markActivated(true);
      recordPublicAction(state, playerId, targetId, 'attack');
      addLog(
        state,
        'skill',
        `${getPlayerDisplayName(state, playerId)} 对 ${getPlayerDisplayName(state, targetId)} 发动【反间】。`,
        playerId,
        [targetId]
      );
      state.stack.push({
        kind: 'skill_fanjian',
        sourceId: playerId,
        targetId,
        step: 'ask_suit',
      });
      return true;
    }

    // === 大乔·国色（方块当乐不思蜀） ===
    case 'guose': {
      if (player.heroId !== 'daqiao') return false;
      const cid = cardIds[0];
      const targetId = targetIds[0];
      if (!cid || !targetId || targetId === playerId) return false;
      const target = getPlayer(state, targetId);
      if (
        !target.alive ||
        target.heroId === 'luxun' ||
        target.judgeZone.some((j) => j.trickKey === 'indulgence')
      ) {
        return false;
      }
      const removed = removeCardFromPlayer(state, playerId, cid);
      if (!removed) return false;
      if (removed.card.suit !== 'diamond') {
        player.hand.push(removed.card);
        return false;
      }

      markActivated(false);
      player.stats.cardsUsed += 1;
      recordPublicAction(state, playerId, targetId, 'control');
      target.judgeZone.push({ card: removed.card, trickKey: 'indulgence' });
      addLog(
        state,
        'skill',
        `${getPlayerDisplayName(state, playerId)} 发动【国色】，将方块【${CARD_DEFINITIONS[removed.card.key].name}】当【乐不思蜀】置于 ${getPlayerDisplayName(state, targetId)} 的判定区。`,
        playerId,
        [targetId]
      );
      return true;
    }

    // === 孙尚香·结姻 ===
    case 'jieyin': {
      if (player.heroId !== 'sunshangxiang' || usedOnce.has('jieyin') || cardIds.length !== 2) {
        return false;
      }
      const targetId = targetIds[0];
      if (!targetId || targetId === playerId) return false;
      const target = getPlayer(state, targetId);
      if (!target.alive || getHero(target.heroId).gender !== 'male' || target.hp >= target.maxHp) {
        return false;
      }
      for (const cid of cardIds) {
        if (!player.hand.some((c) => c.id === cid)) return false;
      }
      const discarded = [];
      for (const cid of cardIds) {
        const res = removeCardFromPlayer(state, playerId, cid);
        if (res) discarded.push(res.card);
      }
      moveCardsToDiscard(state, discarded);
      markActivated(true);
      recordPublicAction(state, playerId, targetId, 'heal');

      if (player.hp < player.maxHp) {
        player.hp = Math.min(player.maxHp, player.hp + 1);
        pushFx(state, { type: 'heal', targetId: playerId, label: '+1', amount: 1 });
      }
      target.hp = Math.min(target.maxHp, target.hp + 1);
      pushFx(state, { type: 'heal', targetId, label: '+1', amount: 1 });

      addLog(
        state,
        'skill',
        `${getPlayerDisplayName(state, playerId)} 发动【结姻】，弃置两张手牌，与 ${getPlayerDisplayName(state, targetId)} 各回复 1 点体力。`,
        playerId,
        [targetId]
      );
      return true;
    }

    // === 华佗·青囊 ===
    case 'qingnang': {
      if (player.heroId !== 'huatuo' || usedOnce.has('qingnang') || cardIds.length !== 1) {
        return false;
      }
      const targetId = targetIds[0];
      if (!targetId) return false;
      const target = getPlayer(state, targetId);
      if (!target.alive || target.hp >= target.maxHp) return false;
      if (!player.hand.some((c) => c.id === cardIds[0])) return false;

      const removed = removeCardFromPlayer(state, playerId, cardIds[0]);
      if (!removed) return false;
      moveCardsToDiscard(state, [removed.card]);
      markActivated(true);
      if (targetId !== playerId) {
        recordPublicAction(state, playerId, targetId, 'heal');
      }
      target.hp = Math.min(target.maxHp, target.hp + 1);
      pushFx(state, { type: 'heal', targetId, label: '+1', amount: 1 });
      addLog(
        state,
        'skill',
        `${getPlayerDisplayName(state, playerId)} 发动【青囊】，弃置一张手牌，令 ${getPlayerDisplayName(state, targetId)} 回复 1 点体力。`,
        playerId,
        [targetId]
      );
      return true;
    }

    // === 貂蝉·离间 ===
    case 'lijian': {
      if (
        player.heroId !== 'diaochan' ||
        usedOnce.has('lijian') ||
        cardIds.length !== 1 ||
        targetIds.length !== 2
      ) {
        return false;
      }
      const [firstId, secondId] = targetIds;
      if (firstId === secondId || firstId === playerId || secondId === playerId) return false;
      const first = getPlayer(state, firstId);
      const second = getPlayer(state, secondId);
      if (
        !first.alive ||
        !second.alive ||
        getHero(first.heroId).gender !== 'male' ||
        getHero(second.heroId).gender !== 'male'
      ) {
        return false;
      }
      const removed = removeCardFromPlayer(state, playerId, cardIds[0]);
      if (!removed) return false;
      moveCardsToDiscard(state, [removed.card]);
      markActivated(true);
      recordPublicAction(state, playerId, secondId, 'attack');

      addLog(
        state,
        'skill',
        `${getPlayerDisplayName(state, playerId)} 发动【离间】，令 ${getPlayerDisplayName(state, firstId)} 视为对 ${getPlayerDisplayName(state, secondId)} 使用一张不可被无懈可击的【决斗】！`,
        playerId,
        [firstId, secondId]
      );

      // Start Duel directly at ask_slash (cannot be nullified per standard rules!)
      state.stack.push({
        kind: 'duel',
        sourceId: firstId,
        targetId: secondId,
        currentResponderId: secondId,
        otherId: firstId,
        card: { id: `virtual_lijian_${Date.now()}`, key: 'duel' as CardKey, suit: 'spade', rank: 1 },
        requiredSlashes: first.heroId === 'lvbu' ? 2 : 1,
        slashesPlayed: 0,
        damageBoost: 0,
        step: 'ask_slash',
        nullified: false,
      });
      return true;
    }

    default:
      return false;
  }
}
