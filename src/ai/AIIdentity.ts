import { GameState, Identity, IdentityBelief } from '@/types/game';

/**
 * Independent AI Identity Inference Module (Section 15).
 * Strictly observes PUBLIC game actions ONLY — never inspects hidden `player.identity`.
 */

function clampProb(v: number): number {
  return Math.max(0.02, Math.min(0.96, v));
}

function normalizeBelief(b: IdentityBelief, remainLoyalist: number, remainRebel: number, remainRenegade: number): void {
  if (remainLoyalist <= 0) b.loyalist = 0;
  if (remainRebel <= 0) b.rebel = 0;
  if (remainRenegade <= 0) b.renegade = 0;
  const sum = b.loyalist + b.rebel + b.renegade;
  if (sum <= 0.0001) {
    const total = Math.max(1, remainLoyalist + remainRebel + remainRenegade);
    b.loyalist = remainLoyalist / total;
    b.rebel = remainRebel / total;
    b.renegade = remainRenegade / total;
    return;
  }
  b.loyalist /= sum;
  b.rebel /= sum;
  b.renegade /= sum;
}

/** Count how many unrevealed identities of each type could still exist (based strictly on config + revealed deaths) */
export function getRemainingHiddenIdentityCounts(state: GameState): {
  loyalist: number;
  rebel: number;
  renegade: number;
} {
  // Publicly known total counts per playerCount
  const n = state.players.length;
  let totalLoyalist = n >= 7 ? 2 : n >= 4 ? 1 : 0;
  let totalRebel = n === 2 ? 1 : n === 4 ? 1 : n === 5 ? 2 : n === 6 || n === 7 ? 3 : 4;
  let totalRenegade = n >= 4 ? 1 : 0;

  // Subtract publicly revealed (dead) identities
  for (const p of state.players) {
    if (!p.identityRevealed || p.identity === 'lord') continue;
    if (p.identity === 'loyalist') totalLoyalist = Math.max(0, totalLoyalist - 1);
    if (p.identity === 'rebel') totalRebel = Math.max(0, totalRebel - 1);
    if (p.identity === 'renegade') totalRenegade = Math.max(0, totalRenegade - 1);
  }
  return { loyalist: totalLoyalist, rebel: totalRebel, renegade: totalRenegade };
}

/** Record a publicly observable hostile or helpful action and update Bayesian beliefs */
export function recordPublicAction(
  state: GameState,
  actorId: string,
  targetId: string,
  actionType: 'attack' | 'control' | 'rescue' | 'heal' | 'give_card'
): void {
  if (actorId === targetId) return;
  const actor = state.players.find((p) => p.id === actorId);
  const target = state.players.find((p) => p.id === targetId);
  if (!actor || !target || actor.identityRevealed) return;

  const belief = state.aiInference.beliefs[actorId];
  if (!belief) return;

  const remain = getRemainingHiddenIdentityCounts(state);
  const targetIsLord = target.identity === 'lord' && target.identityRevealed;
  const targetBelief = state.aiInference.beliefs[targetId];
  const targetLikelyRebel =
    (target.identityRevealed && target.identity === 'rebel') ||
    (!target.identityRevealed && targetBelief && targetBelief.rebel > 0.62);
  const targetLikelyLoyalist =
    (target.identityRevealed && target.identity === 'loyalist') ||
    (!target.identityRevealed && targetBelief && targetBelief.loyalist > 0.62);

  if (actionType === 'attack' || actionType === 'control') {
    const weight = actionType === 'attack' ? 1 : 0.65;
    if (targetIsLord) {
      belief.hostilityToLord += weight;
      belief.rebel = clampProb(belief.rebel + 0.28 * weight);
      belief.loyalist = clampProb(belief.loyalist - 0.26 * weight);
      belief.renegade = clampProb(belief.renegade + 0.04 * weight);
    } else if (targetLikelyRebel) {
      belief.helpToLord += weight * 0.7;
      belief.loyalist = clampProb(belief.loyalist + 0.16 * weight);
      belief.renegade = clampProb(belief.renegade + 0.08 * weight);
      belief.rebel = clampProb(belief.rebel - 0.18 * weight);
    } else if (targetLikelyLoyalist) {
      belief.rebel = clampProb(belief.rebel + 0.15 * weight);
      belief.loyalist = clampProb(belief.loyalist - 0.14 * weight);
    }
  } else {
    // rescue / heal / give_card
    const weight = actionType === 'rescue' ? 1.2 : 0.75;
    if (targetIsLord) {
      belief.helpToLord += weight;
      belief.loyalist = clampProb(belief.loyalist + 0.26 * weight);
      belief.renegade = clampProb(belief.renegade + 0.08 * weight);
      belief.rebel = clampProb(belief.rebel - 0.3 * weight);
    } else if (targetLikelyRebel) {
      belief.rebel = clampProb(belief.rebel + 0.2 * weight);
      belief.loyalist = clampProb(belief.loyalist - 0.18 * weight);
    } else if (targetLikelyLoyalist) {
      belief.loyalist = clampProb(belief.loyalist + 0.14 * weight);
      belief.rebel = clampProb(belief.rebel - 0.12 * weight);
    }
  }

  normalizeBelief(belief, remain.loyalist, remain.rebel, remain.renegade);
}

/** Re-normalize all beliefs after any player dies and reveals their identity */
export function rebalanceBeliefsAfterReveal(state: GameState, revealedPlayerId: string): void {
  const p = state.players.find((x) => x.id === revealedPlayerId);
  if (p && state.aiInference.beliefs[revealedPlayerId]) {
    const b = state.aiInference.beliefs[revealedPlayerId];
    b.loyalist = p.identity === 'loyalist' ? 1 : 0;
    b.rebel = p.identity === 'rebel' ? 1 : 0;
    b.renegade = p.identity === 'renegade' ? 1 : 0;
  }

  const remain = getRemainingHiddenIdentityCounts(state);
  for (const player of state.players) {
    if (player.identityRevealed || !player.alive) continue;
    const b = state.aiInference.beliefs[player.id];
    if (b) {
      normalizeBelief(b, remain.loyalist, remain.rebel, remain.renegade);
    }
  }
}

/**
 * Estimate the probability distribution of `targetId` from `observerId`'s legal viewpoint!
 * Observer knows their own identity + publicly revealed identities + public belief table.
 */
export function estimateTargetIdentity(
  state: GameState,
  observerId: string,
  targetId: string
): { lord: number; loyalist: number; rebel: number; renegade: number } {
  const target = state.players.find((p) => p.id === targetId);
  if (!target) return { lord: 0, loyalist: 0, rebel: 0, renegade: 0 };

  if (target.identityRevealed || target.id === observerId) {
    return {
      lord: target.identity === 'lord' ? 1 : 0,
      loyalist: target.identity === 'loyalist' ? 1 : 0,
      rebel: target.identity === 'rebel' ? 1 : 0,
      renegade: target.identity === 'renegade' ? 1 : 0,
    };
  }

  const observer = state.players.find((p) => p.id === observerId);
  const remain = getRemainingHiddenIdentityCounts(state);

  // Observer legally subtracts their own unrevealed identity from remaining pool!
  if (observer && !observer.identityRevealed) {
    if (observer.identity === 'loyalist') remain.loyalist = Math.max(0, remain.loyalist - 1);
    if (observer.identity === 'rebel') remain.rebel = Math.max(0, remain.rebel - 1);
    if (observer.identity === 'renegade') remain.renegade = Math.max(0, remain.renegade - 1);
  }

  const raw = state.aiInference.beliefs[targetId] ?? {
    loyalist: 0.33,
    rebel: 0.5,
    renegade: 0.17,
    hostilityToLord: 0,
    helpToLord: 0,
  };

  const copy: IdentityBelief = { ...raw };
  normalizeBelief(copy, remain.loyalist, remain.rebel, remain.renegade);
  return {
    lord: 0,
    loyalist: copy.loyalist,
    rebel: copy.rebel,
    renegade: copy.renegade,
  };
}

/**
 * Compute hostility score (-1 = strong ally, +1 = strong enemy) of `observerId` toward `targetId`
 * strictly from legally visible information!
 */
export function evaluateHostility(
  state: GameState,
  observerId: string,
  targetId: string
): number {
  if (observerId === targetId) return -1;
  const observer = state.players.find((p) => p.id === observerId);
  const target = state.players.find((p) => p.id === targetId);
  if (!observer || !target || !target.alive) return 0;

  if (state.config.mode === 'duel_2p' || state.config.mode === 'tutorial') {
    return 1;
  }

  const est = estimateTargetIdentity(state, observerId, targetId);

  switch (observer.identity) {
    case 'lord':
    case 'loyalist': {
      if (est.lord > 0.99) return -1.5;
      // Want to kill rebels & renegades, protect loyalists
      return est.rebel * 1.1 + est.renegade * 0.75 - est.loyalist * 1.0;
    }
    case 'rebel': {
      if (est.lord > 0.99) return 1.35;
      return est.loyalist * 1.0 + est.renegade * 0.35 - est.rebel * 1.0;
    }
    case 'renegade': {
      const aliveCount = state.players.filter((p) => p.alive).length;
      const lord = state.players.find((p) => p.identity === 'lord');
      // 1v1 endgame: kill the Lord!
      if (aliveCount === 2) return 1.5;
      // Keep Lord alive while other rebels/loyalists exist
      if (est.lord > 0.99) {
        return lord && lord.hp <= 2 ? -0.6 : 0.1;
      }
      // Target whoever side is currently stronger (especially rebels if Lord is weak)
      if (lord && lord.hp <= 2) {
        return est.rebel * 1.1 - est.loyalist * 0.2;
      }
      return est.rebel * 0.7 + est.loyalist * 0.65;
    }
  }
}

export function getMostLikelyIdentityLabel(
  state: GameState,
  targetId: string
): { identity: Identity; confidence: number } | null {
  const b = state.aiInference.beliefs[targetId];
  if (!b) return null;
  const entries: Array<[Identity, number]> = [
    ['rebel', b.rebel],
    ['loyalist', b.loyalist],
    ['renegade', b.renegade],
  ];
  entries.sort((a, bPair) => bPair[1] - a[1]);
  return { identity: entries[0][0], confidence: entries[0][1] };
}
