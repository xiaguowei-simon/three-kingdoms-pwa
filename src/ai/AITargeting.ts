import { evaluateHostility } from './AIIdentity';
import { GameState } from '@/types/game';
import { getPlayer } from '@/engine/GameState';

/**
 * Score how desirable it is for `actorId` to attack/control `targetId`.
 * Strictly uses legally visible info (HP, hand count, equipment, public identity/inference).
 */
export function scoreAttackTarget(
  state: GameState,
  actorId: string,
  targetId: string,
  difficultyWeight = 1
): number {
  const target = getPlayer(state, targetId);
  if (!target.alive) return -999;

  const hostility = evaluateHostility(state, actorId, targetId);
  let score = hostility * 50 * difficultyWeight;

  // Focus fire on low-HP enemies (potential kill!)
  if (hostility > 0.15) {
    if (target.hp === 1) score += 28 * difficultyWeight;
    else if (target.hp === 2) score += 14 * difficultyWeight;
    // Fewer hand cards -> easier to hit
    if (target.hand.length === 0) score += 15 * difficultyWeight;
    else if (target.hand.length <= 2) score += 8 * difficultyWeight;
    // Penalize hitting defensive/counter-damage heroes when better targets exist
    if (target.heroId === 'guojia' || target.heroId === 'caocao' || target.heroId === 'simayi' || target.heroId === 'xiahoudun') {
      if (target.hp > 1) score -= 10 * difficultyWeight;
    }
    // Bonus for hitting fragile high-threat engines
    if (target.heroId === 'huatuo' || target.heroId === 'huangyueying' || target.heroId === 'zhouyu' || target.heroId === 'daqiao') {
      score += 10 * difficultyWeight;
    }
  } else if (hostility < -0.15) {
    // Avoid hurting allies!
    score -= 40 * difficultyWeight;
  }

  return score;
}

/**
 * Score how desirable it is for `actorId` to help/heal/give cards to `targetId`.
 */
export function scoreHelpTarget(
  state: GameState,
  actorId: string,
  targetId: string
): number {
  const target = getPlayer(state, targetId);
  if (!target.alive) return -999;
  const hostility = evaluateHostility(state, actorId, targetId);
  let score = -hostility * 50;
  if (hostility < -0.1) {
    score += (target.maxHp - target.hp) * 14;
    if (target.hp <= 1) score += 30;
    if (target.identity === 'lord') score += 18;
  }
  return score;
}
