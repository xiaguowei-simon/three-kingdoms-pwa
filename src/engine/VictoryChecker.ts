import { GameResult, GameState } from '@/types/game';

/**
 * Evaluate victory conditions according to classic Identity Mode rules:
 * 1. 2P Practice Duel: whoever survives wins.
 * 2. Standard Identity Mode (4-8 players):
 *    - If Lord dies:
 *      - If ONLY Renegade(s) remain alive -> Renegade wins!
 *      - Otherwise -> Rebels win!
 *    - If Lord is alive and ALL Rebels AND ALL Renegades are dead -> Lord & Loyalists win!
 */
export function checkVictory(state: GameState): GameResult | null {
  if (state.status === 'finished' && state.result) {
    return state.result;
  }

  const alive = state.players.filter((p) => p.alive);
  const lord = state.players.find((p) => p.identity === 'lord');
  const human = state.players.find((p) => p.isHuman);

  if (state.config.mode === 'duel_2p' || state.config.mode === 'tutorial') {
    if (alive.length <= 1) {
      const winner = alive[0];
      const winnerIds = winner ? [winner.id] : [];
      return {
        winnerFaction: 'player_duel',
        winnerIds,
        humanWon: human ? winnerIds.includes(human.id) : false,
        reason: winner ? `${winner.name} 击败对手，赢得演武胜利！` : '双方同归于尽。',
        turns: state.turnCount,
        rounds: state.round,
        finishedAt: Date.now(),
      };
    }
    return null;
  }

  // Standard Identity Mode
  if (!lord || !lord.alive) {
    const aliveNonRenegades = alive.filter((p) => p.identity !== 'renegade');
    const aliveRenegades = alive.filter((p) => p.identity === 'renegade');

    // Renegade solo victory: Lord dead, and ONLY Renegade(s) remain alive (no rebel/loyalist alive)
    if (aliveRenegades.length > 0 && aliveNonRenegades.length === 0) {
      const winnerIds = aliveRenegades.map((p) => p.id);
      return {
        winnerFaction: 'renegade',
        winnerIds,
        humanWon: human ? winnerIds.includes(human.id) : false,
        reason: '主公阵亡且场上仅余内奸，内奸运筹帷幄独吞天下！',
        turns: state.turnCount,
        rounds: state.round,
        finishedAt: Date.now(),
      };
    }

    // Rebels victory
    const rebels = state.players.filter((p) => p.identity === 'rebel');
    const winnerIds = rebels.map((p) => p.id);
    return {
      winnerFaction: 'rebel',
      winnerIds,
      humanWon: human ? winnerIds.includes(human.id) : false,
      reason: '主公阵亡，反贼揭竿而起推翻旧朝，反贼阵营获胜！',
      turns: state.turnCount,
      rounds: state.round,
      finishedAt: Date.now(),
    };
  }

  // Lord is alive: check if all Rebels and Renegades are dead
  const aliveHostiles = alive.filter(
    (p) => p.identity === 'rebel' || p.identity === 'renegade'
  );
  if (aliveHostiles.length === 0) {
    const winners = state.players.filter(
      (p) => p.identity === 'lord' || p.identity === 'loyalist'
    );
    const winnerIds = winners.map((p) => p.id);
    return {
      winnerFaction: 'lord_loyalist',
      winnerIds,
      humanWon: human ? winnerIds.includes(human.id) : false,
      reason: '所有反贼与内奸皆已伏诛，主公与忠臣定鼎中原！',
      turns: state.turnCount,
      rounds: state.round,
      finishedAt: Date.now(),
    };
  }

  return null;
}
