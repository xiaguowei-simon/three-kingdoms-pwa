import { CARD_DEFINITIONS, getCardColor, isSlashCard } from '@/data/cards/cards';
import { getHero } from '@/data/heroes/heroes';
import {
  canUseMoreSlash,
  canUseSerpentSpear,
  evaluateCardPlayability,
  getPlayPhaseActiveSkills,
} from '@/engine/CardValidator';
import { isInAttackRange } from '@/engine/DistanceCalculator';
import { getAllPlayerCardCount, getEquippedCards, getPlayer } from '@/engine/GameState';
import {
  AIDifficulty,
  CardInstance,
  GameState,
  PendingPrompt,
  PlayerAction,
  Suit,
} from '@/types/game';
import { evaluateCardKeepValue } from './AICardValue';
import { evaluateHostility } from './AIIdentity';
import { scoreAttackTarget, scoreHelpTarget } from './AITargeting';

const DIFFICULTY_LEVEL: Record<AIDifficulty, number> = {
  novice: 1,
  normal: 2,
  advanced: 3,
  expert: 4,
  master: 5,
};

/**
 * Compute a strictly legal PlayerAction for an AI player facing `state.pendingPrompt`.
 * Uses ONLY publicly visible state + own hand + own identity. Never cheats!
 */
export function chooseAIAction(
  state: GameState,
  playerId: string,
  difficulty: AIDifficulty = 'normal'
): PlayerAction {
  const prompt = state.pendingPrompt;
  if (!prompt || prompt.playerId !== playerId) {
    return { type: 'pass' };
  }

  const level = DIFFICULTY_LEVEL[difficulty] ?? 2;
  const player = getPlayer(state, playerId);

  switch (prompt.type) {
    case 'play_phase':
      return decidePlayPhase(state, playerId, level);

    case 'discard_phase':
      return decideDiscard(state, playerId, prompt, level);

    case 'respond_dodge':
      return decideRespondDodge(state, playerId, prompt, level);

    case 'respond_slash':
      return decideRespondSlash(state, playerId, prompt, level);

    case 'respond_peach':
      return decideRespondPeach(state, playerId, prompt, level);

    case 'respond_nullification':
      return decideNullification(state, playerId, prompt, level);

    case 'choose_yes_no':
      return decideYesNo(state, playerId, prompt, level);

    case 'choose_card_from_player':
      return decidePickCardFromPlayer(state, playerId, prompt, level);

    case 'choose_harvest_card':
      return decideHarvest(state, playerId, prompt, level);

    case 'choose_guanxing':
      return decideGuanxing(state, playerId, prompt, level);

    case 'choose_suit':
      return decideFanjianSuit(state, playerId, level);

    case 'choose_cards':
      return decideChooseCards(state, playerId, prompt, level);

    case 'choose_target':
      return decideChooseTarget(state, playerId, prompt, level);

    case 'choose_yiji_give':
      return decideYijiGive(state, playerId, prompt, level);

    case 'choose_double_swords': {
      if (player.hand.length <= 1 && level >= 2) {
        return { type: 'choose_double_swords', choice: 'source_draw' };
      }
      return { type: 'choose_double_swords', choice: player.hand.length >= 3 ? 'discard' : 'source_draw' };
    }
  }
}

// ============================================================================
// Play Phase Planner (Scales cleanly from Novice -> Master)
// ============================================================================

interface CandidatePlay {
  score: number;
  action: PlayerAction;
}

function decidePlayPhase(state: GameState, playerId: string, level: number): PlayerAction {
  const player = getPlayer(state, playerId);
  const candidates: CandidatePlay[] = [];
  const diffWeight = 0.4 + level * 0.2;

  // 1. Evaluate active skills (Normal+ uses skills strategically)
  const activeSkills = getPlayPhaseActiveSkills(state, playerId);
  for (const sk of activeSkills) {
    if (!sk.usable) continue;

    if (sk.skillId === 'zhiheng' && level >= 2) {
      // Discard low-value cards to cycle deck
      const lowCards = player.hand
        .filter((c) => evaluateCardKeepValue(state, player, c) < (level >= 4 ? 64 : 56))
        .map((c) => c.id);
      if (lowCards.length > 0) {
        candidates.push({
          score: 78 + lowCards.length * 4,
          action: { type: 'activate_skill', skillId: 'zhiheng', cardIds: lowCards },
        });
      }
    }

    if (sk.skillId === 'kurou' && level >= 2) {
      // Huang Gai: Kurou safely when HP >= 3 (or HP == 2 with Peach or Crossbow at Expert/Master)
      const hasPeach = player.hand.some((c) => c.key === 'peach');
      const hasCrossbow = player.equip.weapon?.key === 'crossbow';
      if (player.hp >= 3 || (player.hp === 2 && (hasPeach || (hasCrossbow && level >= 4)))) {
        candidates.push({
          score: 74,
          action: { type: 'activate_skill', skillId: 'kurou' },
        });
      }
    }

    if (sk.skillId === 'qingnang' && level >= 2) {
      const injured = state.players
        .filter((p) => p.alive && p.hp < p.maxHp)
        .map((p) => ({
          id: p.id,
          s: p.id === playerId ? 45 + (p.maxHp - p.hp) * 15 : scoreHelpTarget(state, playerId, p.id),
        }))
        .sort((a, b) => b.s - a.s);
      if (injured[0] && injured[0].s > 12 && player.hand.length > 0) {
        const worstCard = pickLowestValueCards(state, player, player.hand, 1)[0];
        candidates.push({
          score: 82 + injured[0].s * 0.3,
          action: {
            type: 'activate_skill',
            skillId: 'qingnang',
            cardIds: [worstCard.id],
            targetIds: [injured[0].id],
          },
        });
      }
    }

    if (sk.skillId === 'jieyin' && level >= 2 && player.hand.length >= 2) {
      const injuredMales = state.players
        .filter((p) => p.alive && p.id !== playerId && getHero(p.heroId).gender === 'male' && p.hp < p.maxHp)
        .map((p) => ({ id: p.id, s: scoreHelpTarget(state, playerId, p.id) }))
        .sort((a, b) => b.s - a.s);
      const selfInjured = player.hp < player.maxHp;
      if (injuredMales[0] && (injuredMales[0].s > 10 || (selfInjured && injuredMales[0].s > -15))) {
        const twoCards = pickLowestValueCards(state, player, player.hand, 2).map((c) => c.id);
        candidates.push({
          score: 76 + (selfInjured ? 18 : 0),
          action: {
            type: 'activate_skill',
            skillId: 'jieyin',
            cardIds: twoCards,
            targetIds: [injuredMales[0].id],
          },
        });
      }
    }

    if (sk.skillId === 'rende' && level >= 2) {
      const allies = state.players
        .filter((p) => p.alive && p.id !== playerId)
        .map((p) => ({ id: p.id, s: scoreHelpTarget(state, playerId, p.id) }))
        .filter((x) => x.s > 8)
        .sort((a, b) => b.s - a.s);
      const needHeal = player.hp < player.maxHp && !state.turnFlags.rendeHealedThisTurn;
      const excessHand = player.hand.length > Math.max(1, player.hp);
      if (allies[0] && (needHeal && player.hand.length >= 2 || excessHand)) {
        const giveCount = needHeal ? Math.min(2, player.hand.length) : 1;
        const giveCards = pickLowestValueCards(state, player, player.hand, giveCount).map((c) => c.id);
        candidates.push({
          score: needHeal ? 80 : 48,
          action: {
            type: 'activate_skill',
            skillId: 'rende',
            cardIds: giveCards,
            targetIds: [allies[0].id],
          },
        });
      }
    }

    if (sk.skillId === 'fanjian' && level >= 2 && player.hand.length > 0) {
      const best = pickBestEnemy(state, playerId, state.players.filter((p) => p.alive && p.id !== playerId).map((p) => p.id), diffWeight);
      if (best && best.score > 10) {
        candidates.push({
          score: 64 + best.score * 0.25,
          action: { type: 'activate_skill', skillId: 'fanjian', targetIds: [best.id] },
        });
      }
    }

    if (sk.skillId === 'lijian' && level >= 2) {
      const males = state.players
        .filter((p) => p.alive && p.id !== playerId && getHero(p.heroId).gender === 'male')
        .map((p) => ({ id: p.id, s: scoreAttackTarget(state, playerId, p.id, diffWeight) }))
        .sort((a, b) => b.s - a.s);
      if (males.length >= 2 && males[0].s > 10) {
        const allDrop = [...player.hand, ...getEquippedCards(player)];
        const drop = pickLowestValueCards(state, player, allDrop, 1)[0];
        if (drop) {
          candidates.push({
            score: 72 + males[0].s * 0.2,
            action: {
              type: 'activate_skill',
              skillId: 'lijian',
              cardIds: [drop.id],
              targetIds: [males[1].id, males[0].id],
            },
          });
        }
      }
    }

    if (sk.skillId === 'qixi' && level >= 2) {
      const blackCards = player.hand.filter((c) => getCardColor(c.suit) === 'black' && c.key !== 'peach' && c.key !== 'nullification');
      const targets = state.players
        .filter((p) => p.alive && p.id !== playerId && getAllPlayerCardCount(p, true, true, true) > 0)
        .map((p) => p.id);
      const best = pickBestEnemy(state, playerId, targets, diffWeight);
      if (blackCards.length > 0 && best && best.score > 12) {
        const chosen = pickLowestValueCards(state, player, blackCards, 1)[0];
        candidates.push({
          score: 63 + best.score * 0.2,
          action: { type: 'activate_skill', skillId: 'qixi', cardIds: [chosen.id], targetIds: [best.id] },
        });
      }
    }

    if (sk.skillId === 'guose' && level >= 2) {
      const diamonds = player.hand.filter((c) => c.suit === 'diamond' && c.key !== 'peach');
      const targets = state.players
        .filter((p) => p.alive && p.id !== playerId && p.heroId !== 'luxun' && !p.judgeZone.some((j) => j.trickKey === 'indulgence'))
        .map((p) => p.id);
      const best = pickBestEnemy(state, playerId, targets, diffWeight);
      if (diamonds.length > 0 && best && best.score > 14) {
        const chosen = pickLowestValueCards(state, player, diamonds, 1)[0];
        candidates.push({
          score: 70 + best.score * 0.2,
          action: { type: 'activate_skill', skillId: 'guose', cardIds: [chosen.id], targetIds: [best.id] },
        });
      }
    }

    if ((sk.skillId === 'wusheng' || sk.skillId === 'longdan') && canUseMoreSlash(state, player)) {
      const pool =
        sk.skillId === 'wusheng'
          ? player.hand.filter((c) => getCardColor(c.suit) === 'red' && c.key !== 'peach')
          : player.hand.filter((c) => c.key === 'dodge');
      const keepReserve = sk.skillId === 'longdan' && pool.length <= 1 && player.hp <= 2;
      if (pool.length > 0 && !keepReserve) {
        const targets = state.players
          .filter((t) => t.alive && t.id !== playerId && isInAttackRange(state, playerId, t.id) && !(t.heroId === 'zhugeliang' && t.hand.length === 0))
          .map((t) => t.id);
        const best = pickBestEnemy(state, playerId, targets, diffWeight);
        if (best && best.score > 12) {
          const chosen = pickLowestValueCards(state, player, pool, 1)[0];
          candidates.push({
            score: 52 + best.score * 0.3,
            action: { type: 'activate_skill', skillId: sk.skillId, cardIds: [chosen.id], targetIds: [best.id] },
          });
        }
      }
    }

    if (sk.skillId === 'jijiang' && level >= 2) {
      const targets = state.players
        .filter((t) => t.alive && t.id !== playerId && isInAttackRange(state, playerId, t.id) && !(t.heroId === 'zhugeliang' && t.hand.length === 0))
        .map((t) => t.id);
      const best = pickBestEnemy(state, playerId, targets, diffWeight);
      if (best && best.score > 14) {
        candidates.push({
          score: 50 + best.score * 0.25,
          action: { type: 'activate_skill', skillId: 'jijiang', targetIds: [best.id] },
        });
      }
    }
  }

  // 2. Evaluate hand cards
  const hasUsableSlash = player.hand.some(
    (c) => isSlashCard(c.key) && evaluateCardPlayability(state, playerId, c).usable
  );

  for (const card of player.hand) {
    const play = evaluateCardPlayability(state, playerId, card);
    if (!play.usable) continue;

    const key = card.key;
    const def = CARD_DEFINITIONS[key];

    // Draw cards FIRST (Ex Nihilo) — Master/Expert always prioritize drawing before decisions
    if (key === 'ex_nihilo') {
      candidates.push({
        score: 96,
        action: { type: 'play_card', cardId: card.id, targetIds: [] },
      });
      continue;
    }

    // Peach
    if (key === 'peach') {
      candidates.push({
        score: player.hp <= 2 ? 95 : 85,
        action: { type: 'play_card', cardId: card.id, targetIds: [] },
      });
      continue;
    }

    // Equip
    if (def.category === 'equip' && def.equipSlot) {
      const existing = player.equip[def.equipSlot];
      const isXiaoji = player.heroId === 'sunshangxiang';
      const isSilverHeal = existing?.key === 'silver_lion' && player.hp < player.maxHp;
      if (!existing || isXiaoji || isSilverHeal) {
        candidates.push({
          score: !existing ? 84 : 78,
          action: { type: 'play_card', cardId: card.id, targetIds: [] },
        });
      } else if (def.equipSlot === 'weapon' && (def.weaponRange ?? 1) > (CARD_DEFINITIONS[existing.key].weaponRange ?? 1)) {
        candidates.push({
          score: 56,
          action: { type: 'play_card', cardId: card.id, targetIds: [] },
        });
      }
      continue;
    }

    // Wine (only play before Slash if we actually have a usable Slash!)
    if (key === 'wine') {
      if (hasUsableSlash && (level >= 2 || player.hp >= 3)) {
        candidates.push({
          score: level >= 4 ? 71 : 66,
          action: { type: 'play_card', cardId: card.id, targetIds: [] },
        });
      }
      continue;
    }

    // Peach Garden
    if (key === 'peach_garden') {
      let net = 0;
      for (const p of state.players) {
        if (!p.alive || p.hp >= p.maxHp) continue;
        net += p.id === playerId ? 1.2 : -evaluateHostility(state, playerId, p.id);
      }
      if (net > (level >= 3 ? 0.4 : -0.2)) {
        candidates.push({
          score: 72 + net * 10,
          action: { type: 'play_card', cardId: card.id, targetIds: [] },
        });
      }
      continue;
    }

    // Harvest
    if (key === 'harvest') {
      candidates.push({
        score: 62,
        action: { type: 'play_card', cardId: card.id, targetIds: [] },
      });
      continue;
    }

    // AOE (Barbarians / Archery)
    if (key === 'barbarians' || key === 'archery') {
      let net = 0;
      for (const p of state.players) {
        if (!p.alive || p.id === playerId) continue;
        const h = evaluateHostility(state, playerId, p.id);
        net += h * (p.hp <= 1 ? 1.8 : 1.0);
      }
      if (net > (level >= 3 ? 0.3 : -0.5)) {
        candidates.push({
          score: 68 + net * 8,
          action: { type: 'play_card', cardId: card.id, targetIds: [] },
        });
      }
      continue;
    }

    // Snatch / Dismantle / Indulgence / Supply Shortage
    if (
      key === 'snatch' ||
      key === 'dismantle' ||
      key === 'indulgence' ||
      key === 'supply_shortage'
    ) {
      // Check if an ally has Indulgence/Lightning in judge zone to rescue!
      if ((key === 'dismantle' || key === 'snatch') && level >= 3) {
        const allyWithTrap = play.validTargetIds.find((tid) => {
          const t = getPlayer(state, tid);
          return evaluateHostility(state, playerId, tid) < -0.2 && t.judgeZone.length > 0;
        });
        if (allyWithTrap) {
          candidates.push({
            score: 76,
            action: { type: 'play_card', cardId: card.id, targetIds: [allyWithTrap] },
          });
          continue;
        }
      }

      const best = pickBestEnemy(state, playerId, play.validTargetIds, diffWeight);
      if (best && (best.score > 5 || level === 1)) {
        const base = key === 'snatch' ? 80 : key === 'indulgence' || key === 'supply_shortage' ? 75 : 69;
        candidates.push({
          score: base + best.score * 0.25,
          action: { type: 'play_card', cardId: card.id, targetIds: [best.id] },
        });
      }
      continue;
    }

    // Collateral
    if (key === 'collateral' && play.collateralVictims) {
      let bestPair: { holder: string; victim: string; s: number } | null = null;
      for (const holder of play.validTargetIds) {
        const holderScore = scoreAttackTarget(state, playerId, holder, diffWeight);
        for (const victim of play.collateralVictims[holder] ?? []) {
          const victimScore = scoreAttackTarget(state, playerId, victim, diffWeight);
          const total = holderScore * 0.5 + victimScore * 0.7;
          if (!bestPair || total > bestPair.s) {
            bestPair = { holder, victim, s: total };
          }
        }
      }
      if (bestPair && bestPair.s > 10) {
        candidates.push({
          score: 64 + bestPair.s * 0.2,
          action: { type: 'play_card', cardId: card.id, targetIds: [bestPair.holder, bestPair.victim] },
        });
      }
      continue;
    }

    // Duel
    if (key === 'duel') {
      const mySlashes = player.hand.filter((c) => isSlashCard(c.key)).length;
      if (mySlashes >= 1 || player.heroId === 'lvbu' || level === 1) {
        const best = pickBestEnemy(state, playerId, play.validTargetIds, diffWeight);
        if (best && best.score > 10) {
          candidates.push({
            score: 60 + best.score * 0.3 + (state.turnFlags.luoyiActive ? 15 : 0),
            action: { type: 'play_card', cardId: card.id, targetIds: [best.id] },
          });
        }
      }
      continue;
    }

    // Slash (normal / fire / thunder)
    if (isSlashCard(key)) {
      // Lv Meng Keji check: if Lv Meng has many cards and no lethal, consider holding slash to skip discard
      if (player.heroId === 'lumeng' && level >= 3 && player.hand.length > player.hp + 1 && !state.turnFlags.wineBuffActive) {
        const lowEnemy = play.validTargetIds.some((tid) => getPlayer(state, tid).hp === 1);
        if (!lowEnemy) continue;
      }

      const ranked = play.validTargetIds
        .map((tid) => {
          const t = getPlayer(state, tid);
          let s = scoreAttackTarget(state, playerId, tid, diffWeight);
          const ignoreArmor = player.equip.weapon?.key === 'qinggang';
          if (!ignoreArmor && t.equip.armor) {
            if (t.equip.armor.key === 'renwang_shield' && getCardColor(card.suit) === 'black') s -= 120;
            if (t.equip.armor.key === 'vine_armor' && key === 'slash') s -= 120;
            if (t.equip.armor.key === 'vine_armor' && key === 'fire_slash') s += 45;
          }
          return { id: tid, score: s };
        })
        .sort((a, b) => b.score - a.score);

      const best = ranked[0];
      if (best && (best.score > 5 || level === 1)) {
        const targets =
          play.maxTargets > 1
            ? ranked.filter((r) => r.score > 0).slice(0, play.maxTargets).map((r) => r.id)
            : [best.id];
        const burstBonus =
          (state.turnFlags.wineBuffActive ? 22 : 0) + (state.turnFlags.luoyiActive ? 16 : 0);
        candidates.push({
          score: 58 + best.score * 0.35 + burstBonus,
          action: { type: 'play_card', cardId: card.id, targetIds: targets },
        });
      }
      continue;
    }

    // Lightning (only play if desperate or has Sima Yi/Zhuge Liang)
    if (key === 'lightning' && (player.heroId === 'simayi' || player.heroId === 'zhugeliang')) {
      candidates.push({
        score: 46,
        action: { type: 'play_card', cardId: card.id, targetIds: [] },
      });
    }
  }

  // 3. Serpent Spear synthesis if no normal slash was found
  if (canUseSerpentSpear(state, playerId, true) && player.hand.length >= 3 && level >= 2) {
    const validTargets = state.players
      .filter((t) => t.alive && t.id !== playerId && isInAttackRange(state, playerId, t.id) && !(t.heroId === 'zhugeliang' && t.hand.length === 0))
      .map((t) => t.id);
    const best = pickBestEnemy(state, playerId, validTargets, diffWeight);
    if (best && best.score > 25) {
      const twoLow = pickLowestValueCards(state, player, player.hand, 2);
      if (twoLow.length === 2) {
        candidates.push({
          score: 48 + best.score * 0.25,
          action: {
            type: 'play_card',
            cardId: twoLow[0].id,
            extraCardIds: [twoLow[1].id],
            asCardKey: 'slash',
            targetIds: [best.id],
          },
        });
      }
    }
  }

  if (candidates.length === 0) {
    return { type: 'end_play_phase' };
  }

  candidates.sort((a, b) => b.score - a.score);
  // Novice occasionally picks second-best move for natural difficulty curve
  if (level === 1 && candidates.length > 1 && state.rngState % 4 === 0) {
    return candidates[1].action;
  }
  return candidates[0].action;
}

// ============================================================================
// Response & Special Prompt Decisions
// ============================================================================

function decideDiscard(
  state: GameState,
  playerId: string,
  prompt: PendingPrompt,
  level: number
): PlayerAction {
  const player = getPlayer(state, playerId);
  const count = prompt.minCards ?? 0;
  if (level === 1) {
    return { type: 'discard_cards', cardIds: player.hand.slice(0, count).map((c) => c.id) };
  }
  const drop = pickLowestValueCards(state, player, player.hand, count).map((c) => c.id);
  return { type: 'discard_cards', cardIds: drop };
}

function decideRespondDodge(
  state: GameState,
  playerId: string,
  prompt: PendingPrompt,
  level: number
): PlayerAction {
  const player = getPlayer(state, playerId);
  const allowed = prompt.allowedCardIds ?? [];

  // Hujia ally: help Lord only if we are Loyalist (or Renegade keeping Lord alive)
  if (prompt.detail === 'hujia_ally' && prompt.sourcePlayerId) {
    const h = evaluateHostility(state, playerId, prompt.sourcePlayerId);
    if (h < -0.1 && allowed.length > 0) {
      return { type: 'respond_cards', cardIds: [allowed[0]] };
    }
    return { type: 'pass' };
  }

  // Cao Cao Lord: try Hujia first if Wei allies exist!
  if (
    player.heroId === 'caocao' &&
    player.identity === 'lord' &&
    level >= 2 &&
    state.players.some((p) => p.alive && p.id !== playerId && getHero(p.heroId).faction === 'wei')
  ) {
    if (allowed.length === 0 || level >= 3) {
      return { type: 'respond_cards', cardIds: [], asSkillId: 'hujia' };
    }
  }

  if (allowed.length === 0) return { type: 'pass' };

  // Expert/Master: Guo Jia or Cao Cao at high HP may intentionally take 1 dmg to trigger Yiji/Jianxiong
  if (
    level >= 4 &&
    (player.heroId === 'guojia' || player.heroId === 'caocao') &&
    player.hp >= 3 &&
    prompt.triggerCard?.key === 'barbarians'
  ) {
    return { type: 'pass' };
  }

  // Prefer actual Dodge over skill-converted high-value cards
  const actualDodge = player.hand.find((c) => c.key === 'dodge' && allowed.includes(c.id));
  if (actualDodge) {
    return { type: 'respond_cards', cardIds: [actualDodge.id] };
  }
  const pool = [...player.hand, ...getEquippedCards(player)].filter((c) => allowed.includes(c.id));
  const best = pickLowestValueCards(state, player, pool, 1)[0];
  return best ? { type: 'respond_cards', cardIds: [best.id] } : { type: 'pass' };
}

function decideRespondSlash(
  state: GameState,
  playerId: string,
  prompt: PendingPrompt,
  level: number
): PlayerAction {
  const player = getPlayer(state, playerId);
  const allowed = prompt.allowedCardIds ?? [];

  if (prompt.detail === 'jijiang_ally' && prompt.sourcePlayerId) {
    const h = evaluateHostility(state, playerId, prompt.sourcePlayerId);
    if (h < -0.1 && allowed.length > 0) {
      return { type: 'respond_cards', cardIds: [allowed[0]] };
    }
    return { type: 'pass' };
  }

  if (prompt.detail?.startsWith('green_dragon|')) {
    const targetId = prompt.detail.split('|')[1];
    if (allowed.length > 0 && evaluateHostility(state, playerId, targetId) > 0) {
      return { type: 'respond_cards', cardIds: [allowed[0]] };
    }
    return { type: 'pass' };
  }

  if (allowed.length > 0) {
    const realSlash = player.hand.find((c) => isSlashCard(c.key) && allowed.includes(c.id));
    if (realSlash) return { type: 'respond_cards', cardIds: [realSlash.id] };
    const pool = [...player.hand, ...getEquippedCards(player)].filter((c) => allowed.includes(c.id));
    const lowest = pickLowestValueCards(state, player, pool, 1)[0];
    if (lowest) return { type: 'respond_cards', cardIds: [lowest.id] };
  }

  if (canUseSerpentSpear(state, playerId, false) && player.hand.length >= 2 && (player.hp <= 2 || level >= 3)) {
    const two = pickLowestValueCards(state, player, player.hand, 2).map((c) => c.id);
    return { type: 'respond_cards', cardIds: two, useEquip: 'serpent_spear' };
  }

  return { type: 'pass' };
}

function decideRespondPeach(
  state: GameState,
  playerId: string,
  prompt: PendingPrompt,
  level: number
): PlayerAction {
  const allowed = prompt.allowedCardIds ?? [];
  if (allowed.length === 0) return { type: 'pass' };

  const dyingId = prompt.dyingPlayerId!;
  const player = getPlayer(state, playerId);

  // Always save self!
  if (dyingId === playerId) {
    // Prefer Wine over Peach when self-dying
    const wine = player.hand.find((c) => c.key === 'wine' && allowed.includes(c.id));
    if (wine) return { type: 'respond_cards', cardIds: [wine.id] };
    return { type: 'respond_cards', cardIds: [allowed[0]] };
  }

  // Save allies (never save known enemies!)
  const hostility = evaluateHostility(state, playerId, dyingId);
  const dying = getPlayer(state, dyingId);

  // Renegade MUST save Lord if other rebels/loyalists are still alive!
  if (player.identity === 'renegade' && dying.identity === 'lord') {
    const aliveCount = state.players.filter((p) => p.alive).length;
    if (aliveCount > 2) {
      return { type: 'respond_cards', cardIds: [allowed[0]] };
    }
    return { type: 'pass' };
  }

  if (hostility < -0.15 || (level === 1 && dying.identity === 'lord' && player.identity === 'loyalist')) {
    return { type: 'respond_cards', cardIds: [allowed[0]] };
  }

  return { type: 'pass' };
}

function decideNullification(
  state: GameState,
  playerId: string,
  prompt: PendingPrompt,
  level: number
): PlayerAction {
  const allowed = prompt.allowedCardIds ?? [];
  if (allowed.length === 0) return { type: 'pass' };
  if (level === 1) return { type: 'pass' };

  const top = state.stack[state.stack.length - 1];
  if (!top || top.kind !== 'nullification') return { type: 'pass' };

  const player = getPlayer(state, playerId);
  const msg = prompt.message;
  const selfName = getHero(player.heroId).name;

  // Nullify harmful tricks targeting self (Indulgence, Supply Shortage, Duel, Snatch, Dismantle, Lightning, AOE at low HP)
  const harmfulToSelf =
    !top.currentlyNullified &&
    msg.includes(selfName) &&
    (msg.includes('乐不思蜀') ||
      msg.includes('兵粮寸断') ||
      msg.includes('闪电') ||
      msg.includes('决斗') ||
      msg.includes('顺手牵羊') ||
      (player.hp <= 2 && (msg.includes('南蛮') || msg.includes('万箭'))));

  if (harmfulToSelf) {
    return { type: 'respond_cards', cardIds: [allowed[0]] };
  }

  // Expert/Master: nullify enemy's Ex Nihilo
  if (level >= 4 && !top.currentlyNullified && msg.includes('无中生有') && !msg.includes(selfName)) {
    const turnHostility = evaluateHostility(state, playerId, state.currentTurnPlayerId);
    if (turnHostility > 0.35) {
      return { type: 'respond_cards', cardIds: [allowed[0]] };
    }
  }

  return { type: 'pass' };
}

function decideYesNo(
  state: GameState,
  playerId: string,
  prompt: PendingPrompt,
  level: number
): PlayerAction {
  const player = getPlayer(state, playerId);

  if (prompt.skillOrEquipName === '裸衣') {
    const hasAttack = player.hand.some((c) => isSlashCard(c.key) || c.key === 'duel');
    return { type: 'choose_yes_no', yes: hasAttack && level >= 2 };
  }
  if (prompt.detail === 'weapon_ice_sword') {
    const top = state.stack[state.stack.length - 1];
    if (top?.kind === 'slash_target') {
      const target = getPlayer(state, top.targetId);
      // Use Ice Sword against sell-blood heroes when not lethal!
      const isSellBlood =
        target.heroId === 'guojia' ||
        target.heroId === 'caocao' ||
        target.heroId === 'simayi' ||
        target.heroId === 'xiahoudun';
      return { type: 'choose_yes_no', yes: isSellBlood && target.hp > top.damageAmount && level >= 3 };
    }
    return { type: 'choose_yes_no', yes: false };
  }
  if (prompt.detail === 'skill_ganglie' || prompt.detail === 'skill_fankui') {
    const top = state.stack[state.stack.length - 1];
    if (top?.kind === 'damage' && top.sourceId) {
      const h = evaluateHostility(state, playerId, top.sourceId);
      return { type: 'choose_yes_no', yes: h > -0.15 };
    }
  }
  // Generally beneficial triggers: Luoshen, Tuxi, Tieqi, Bagua, Jianxiong, Kylin Bow, Zhuque Fan
  return { type: 'choose_yes_no', yes: true };
}

function decidePickCardFromPlayer(
  state: GameState,
  playerId: string,
  prompt: PendingPrompt,
  level: number
): PlayerAction {
  const target = getPlayer(state, prompt.targetPlayerId!);
  const isAlly = evaluateHostility(state, playerId, target.id) < -0.2;

  // If picking from an ally, clear their judge zone trap first!
  if (isAlly && prompt.includeJudge && target.judgeZone.length > 0) {
    return {
      type: 'choose_card_from_player',
      zone: 'judge',
      cardId: target.judgeZone[0].card.id,
    };
  }

  // Otherwise prioritize high-value enemy equipment (armor / +1 horse / crossbow) at Normal+
  if (level >= 2 && prompt.includeEquip) {
    if (target.equip.armor && target.equip.armor.key !== 'silver_lion') {
      return { type: 'choose_card_from_player', zone: 'equip', cardId: target.equip.armor.id };
    }
    if (target.equip.horse_plus) {
      return { type: 'choose_card_from_player', zone: 'equip', cardId: target.equip.horse_plus.id };
    }
    if (target.equip.weapon?.key === 'crossbow') {
      return { type: 'choose_card_from_player', zone: 'equip', cardId: target.equip.weapon.id };
    }
  }

  if (prompt.includeHand && target.hand.length > 0) {
    return { type: 'choose_card_from_player', zone: 'hand', handIndex: 0 };
  }
  if (prompt.includeEquip) {
    const eq = getEquippedCards(target)[0];
    if (eq) return { type: 'choose_card_from_player', zone: 'equip', cardId: eq.id };
  }
  if (prompt.includeJudge && target.judgeZone.length > 0) {
    return { type: 'choose_card_from_player', zone: 'judge', cardId: target.judgeZone[0].card.id };
  }
  return { type: 'choose_card_from_player', zone: 'hand', handIndex: 0 };
}

function decideHarvest(
  state: GameState,
  playerId: string,
  prompt: PendingPrompt,
  level: number
): PlayerAction {
  const player = getPlayer(state, playerId);
  const cards = prompt.harvestCards ?? [];
  if (cards.length === 0) return { type: 'pass' };
  if (level === 1) return { type: 'choose_harvest_card', cardId: cards[0].id };
  const ranked = cards
    .slice()
    .sort((a, b) => evaluateCardKeepValue(state, player, b) - evaluateCardKeepValue(state, player, a));
  return { type: 'choose_harvest_card', cardId: ranked[0].id };
}

function decideGuanxing(
  state: GameState,
  playerId: string,
  prompt: PendingPrompt,
  level: number
): PlayerAction {
  const player = getPlayer(state, playerId);
  const cards = prompt.guanxingCards ?? [];
  const top: CardInstance[] = [];
  const bottom: CardInstance[] = [];

  // Put best 2 cards on top for self draw (and heart first if self has Indulgence!)
  const hasIndulgence = player.judgeZone.some((j) => j.trickKey === 'indulgence');
  const pool = [...cards];

  if (hasIndulgence && level >= 2) {
    const heartIdx = pool.findIndex((c) => c.suit === 'heart');
    if (heartIdx !== -1) {
      top.push(pool.splice(heartIdx, 1)[0]);
    }
  }

  pool.sort((a, b) => evaluateCardKeepValue(state, player, b) - evaluateCardKeepValue(state, player, a));
  while (top.length < Math.min(2 + (hasIndulgence ? 1 : 0), cards.length) && pool.length > 0) {
    top.push(pool.shift()!);
  }
  bottom.push(...pool);

  return {
    type: 'choose_guanxing',
    topCardIds: top.map((c) => c.id),
    bottomCardIds: bottom.map((c) => c.id),
  };
}

function decideFanjianSuit(state: GameState, _playerId: string, _level: number): PlayerAction {
  const suits: Suit[] = ['spade', 'heart', 'club', 'diamond'];
  return { type: 'choose_suit', suit: suits[state.rngState % 4] };
}

function decideChooseCards(
  state: GameState,
  playerId: string,
  prompt: PendingPrompt,
  level: number
): PlayerAction {
  const player = getPlayer(state, playerId);
  const allowed = prompt.allowedCardIds ?? [];

  if (prompt.detail === 'skill_guicai') {
    // Only replace judge if beneficial
    const top = state.stack[state.stack.length - 1];
    if (top?.kind === 'judge' && top.judgeCard && level >= 2) {
      const ownerId = top.playerId;
      const isAlly = ownerId === playerId || evaluateHostility(state, playerId, ownerId) < -0.15;
      if (top.reason === 'indulgence') {
        if (isAlly && top.judgeCard.suit !== 'heart') {
          const heart = player.hand.find((c) => c.suit === 'heart' && allowed.includes(c.id));
          if (heart) return { type: 'respond_cards', cardIds: [heart.id] };
        }
        if (!isAlly && top.judgeCard.suit === 'heart') {
          const nonHeart = player.hand.find((c) => c.suit !== 'heart' && allowed.includes(c.id));
          if (nonHeart) return { type: 'respond_cards', cardIds: [nonHeart.id] };
        }
      }
      if (top.reason === 'lightning') {
        const hit = top.judgeCard.suit === 'spade' && top.judgeCard.rank >= 2 && top.judgeCard.rank <= 9;
        if (!isAlly && !hit) {
          const bolt = player.hand.find((c) => c.suit === 'spade' && c.rank >= 2 && c.rank <= 9 && allowed.includes(c.id));
          if (bolt) return { type: 'respond_cards', cardIds: [bolt.id] };
        }
        if (isAlly && hit) {
          const safe = player.hand.find((c) => !(c.suit === 'spade' && c.rank >= 2 && c.rank <= 9) && allowed.includes(c.id));
          if (safe) return { type: 'respond_cards', cardIds: [safe.id] };
        }
      }
    }
    return { type: 'pass' };
  }

  if (prompt.detail === 'weapon_axe') {
    const top = state.stack[state.stack.length - 1];
    if (top?.kind === 'slash_target' && level >= 2) {
      const target = getPlayer(state, top.targetId);
      // Worth discarding 2 cards if lethal or boosted damage >= 2!
      if (target.hp <= top.damageAmount || top.damageAmount >= 2) {
        const pool = [...player.hand, ...getEquippedCards(player)].filter((c) => allowed.includes(c.id));
        const drop = pickLowestValueCards(state, player, pool, 2).map((c) => c.id);
        if (drop.length === 2) return { type: 'discard_cards', cardIds: drop };
      }
    }
    return { type: 'pass' };
  }

  if (prompt.detail === 'ganglie_discard') {
    if (player.hp <= 2 || player.hand.length >= 4) {
      const pool = player.hand.filter((c) => allowed.includes(c.id));
      if (pool.length >= 2) {
        return { type: 'discard_cards', cardIds: pickLowestValueCards(state, player, pool, 2).map((c) => c.id) };
      }
    }
    return { type: 'pass' };
  }

  return { type: 'pass' };
}

function decideChooseTarget(
  state: GameState,
  playerId: string,
  prompt: PendingPrompt,
  level: number
): PlayerAction {
  const allowed = prompt.allowedTargetIds ?? [];
  if (allowed.length === 0) return { type: 'pass' };
  const best = pickBestEnemy(state, playerId, allowed, 0.4 + level * 0.2);
  if (prompt.detail === 'liuli_redirect') {
    if (best && best.score > 0) {
      return { type: 'choose_target', targetId: best.id };
    }
    return { type: 'pass' };
  }
  if (best && (best.score > -5 || !prompt.canPass)) {
    return { type: 'choose_target', targetId: best.id };
  }
  return prompt.canPass ? { type: 'pass' } : { type: 'choose_target', targetId: allowed[0] };
}

function decideYijiGive(
  state: GameState,
  playerId: string,
  prompt: PendingPrompt,
  level: number
): PlayerAction {
  const cards = prompt.yijiCards ?? [];
  const targets = prompt.allowedTargetIds ?? [playerId];
  if (level >= 3) {
    const allies = targets
      .filter((id) => id !== playerId)
      .map((id) => ({ id, s: scoreHelpTarget(state, playerId, id) }))
      .filter((x) => x.s > 18)
      .sort((a, b) => b.s - a.s);
    if (allies[0]) {
      return { type: 'choose_yiji_give', targetId: allies[0].id, cardIds: cards.map((c) => c.id) };
    }
  }
  return { type: 'choose_yiji_give', targetId: playerId, cardIds: cards.map((c) => c.id) };
}

// ============================================================================
// Helpers
// ============================================================================

function pickLowestValueCards(
  state: GameState,
  player: ReturnType<typeof getPlayer>,
  cards: CardInstance[],
  count: number
): CardInstance[] {
  return cards
    .slice()
    .sort((a, b) => evaluateCardKeepValue(state, player, a) - evaluateCardKeepValue(state, player, b))
    .slice(0, count);
}

function pickBestEnemy(
  state: GameState,
  actorId: string,
  candidateIds: string[],
  diffWeight: number
): { id: string; score: number } | null {
  if (candidateIds.length === 0) return null;
  const scored = candidateIds
    .map((id) => ({ id, score: scoreAttackTarget(state, actorId, id, diffWeight) }))
    .sort((a, b) => b.score - a.score);
  return scored[0] ?? null;
}
