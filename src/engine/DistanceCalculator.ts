import { CARD_DEFINITIONS } from '@/data/cards/cards';
import { GameState, PlayerState } from '@/types/game';

/** Get ordered living players clockwise by seatIndex */
export function getAlivePlayers(state: GameState): PlayerState[] {
  return state.players
    .filter((p) => p.alive)
    .sort((a, b) => a.seatIndex - b.seatIndex);
}

/** Get living players starting clockwise from a given playerId */
export function getAlivePlayersFrom(state: GameState, startPlayerId: string): PlayerState[] {
  const alive = getAlivePlayers(state);
  if (alive.length === 0) return [];
  const idx = alive.findIndex((p) => p.id === startPlayerId);
  if (idx === -1) return alive;
  return [...alive.slice(idx), ...alive.slice(0, idx)];
}

/** Compute seat distance between two living players (minimum clockwise/counter-clockwise steps) */
export function getSeatDistance(state: GameState, fromId: string, toId: string): number {
  if (fromId === toId) return 0;
  const alive = getAlivePlayers(state);
  const fromIdx = alive.findIndex((p) => p.id === fromId);
  const toIdx = alive.findIndex((p) => p.id === toId);
  if (fromIdx === -1 || toIdx === -1) return 99;
  const n = alive.length;
  const diff = Math.abs(fromIdx - toIdx);
  return Math.min(diff, n - diff);
}

/** Compute effective distance from `fromId` to `toId`, factoring horses and Ma Chao's Mashu */
export function getDistance(state: GameState, fromId: string, toId: string): number {
  if (fromId === toId) return 0;
  const from = state.players.find((p) => p.id === fromId);
  const to = state.players.find((p) => p.id === toId);
  if (!from || !to || !from.alive || !to.alive) return 99;

  let dist = getSeatDistance(state, fromId, toId);

  // Offensive (-1) horse
  if (from.equip.horse_minus) {
    dist -= 1;
  }
  // Ma Chao's compulsory skill: 马术 (-1)
  if (from.heroId === 'machao') {
    dist -= 1;
  }
  // Target's Defensive (+1) horse
  if (to.equip.horse_plus) {
    dist += 1;
  }

  return Math.max(1, dist);
}

/** Compute player's current weapon attack range (default 1 without weapon) */
export function getAttackRange(player: PlayerState): number {
  if (!player.equip.weapon) return 1;
  const def = CARD_DEFINITIONS[player.equip.weapon.key];
  return def.weaponRange ?? 1;
}

/** Whether `toId` is within `fromId`'s attack range */
export function isInAttackRange(state: GameState, fromId: string, toId: string): boolean {
  if (fromId === toId) return false;
  const from = state.players.find((p) => p.id === fromId);
  const to = state.players.find((p) => p.id === toId);
  if (!from || !to || !from.alive || !to.alive) return false;
  return getDistance(state, fromId, toId) <= getAttackRange(from);
}

/** Whether `fromId` can use distance-1 tricks (Snatch / Supply Shortage) on `toId` */
export function isInTrickDistance1(state: GameState, fromId: string, toId: string): boolean {
  if (fromId === toId) return false;
  const from = state.players.find((p) => p.id === fromId);
  if (!from || !from.alive) return false;
  // Huang Yueying's compulsory skill: 奇才 (no distance limit for tricks)
  if (from.heroId === 'huangyueying') return true;
  return getDistance(state, fromId, toId) <= 1;
}
