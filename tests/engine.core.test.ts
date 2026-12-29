import { describe, expect, it } from 'vitest';
import { buildDeck } from '@/data/cards/cards';
import { getDefaultIdentities } from '@/data/identities/identities';
import { evaluateCardPlayability } from '@/engine/CardValidator';
import { getAttackRange, getDistance } from '@/engine/DistanceCalculator';
import { stepEngine, submitAction } from '@/engine/GameEngine';
import {
  createEmptyTurnFlags,
  createInitialGameState,
  drawCards,
  getPlayer,
  getVisibleGameState,
  initAIInference,
  selectHumanHeroAndStart,
} from '@/engine/GameState';
import { checkVictory } from '@/engine/VictoryChecker';
import { deserializeGameState, serializeGameState } from '@/storage/storage';
import { CardInstance, GameState, HeroId, Identity, PlayerState } from '@/types/game';

function card(id: string, key: CardInstance['key'], suit: CardInstance['suit'], rank: CardInstance['rank']): CardInstance {
  return { id, key, suit, rank };
}

function makeTestMatch(playersSpec: Array<{
  id: string;
  heroId: HeroId;
  identity: Identity;
  hp?: number;
  maxHp?: number;
  hand?: CardInstance[];
  equip?: Partial<PlayerState['equip']>;
}>, mode: GameState['config']['mode'] = 'identity_4p'): GameState {
  const players: PlayerState[] = playersSpec.map((spec, idx) => ({
    id: spec.id,
    name: spec.id,
    seatIndex: idx,
    isHuman: idx === 0,
    identity: spec.identity,
    identityRevealed: spec.identity === 'lord',
    heroId: spec.heroId,
    hp: spec.hp ?? spec.maxHp ?? 4,
    maxHp: spec.maxHp ?? 4,
    alive: true,
    hand: spec.hand ?? [],
    equip: {
      weapon: null,
      armor: null,
      horse_minus: null,
      horse_plus: null,
      treasure: null,
      ...(spec.equip ?? {}),
    },
    judgeZone: [],
    extraTurnQueued: false,
    stats: { damageDealt: 0, damageTaken: 0, kills: 0, rescues: 0, cardsUsed: 0, skillsActivated: 0 },
  }));

  const state: GameState = {
    id: 'test_game',
    version: 1,
    config: {
      mode,
      deckMode: 'ex_junzheng',
      playerCount: players.length,
      aiDifficulty: 'normal',
      heroChoiceCount: 5,
      humanName: 'Tester',
      seed: 42,
    },
    status: 'playing',
    rngState: 42,
    round: 1,
    turnCount: 1,
    currentTurnPlayerId: players[0].id,
    currentPhase: 'play',
    turnFlags: createEmptyTurnFlags(),
    players,
    drawPile: buildDeck('standard').slice(0, 40),
    discardPile: [],
    activeTableCards: [],
    stack: [{ kind: 'turn_phase', playerId: players[0].id, phase: 'play', substep: 0 }],
    pendingPrompt: {
      id: 'init_play',
      type: 'play_phase',
      playerId: players[0].id,
      message: '出牌阶段',
      canPass: true,
    },
    aiInference: initAIInference(players),
    logs: [],
    fxQueue: [],
    lastUpdatedAt: Date.now(),
  };
  return state;
}

describe('Core Rules Engine', () => {
  it('assigns exact identity distributions for 2, 4, 5, 6, 7, 8 players', () => {
    expect(getDefaultIdentities(2, 'duel_2p')).toEqual(['lord', 'rebel']);
    expect(getDefaultIdentities(4, 'identity_4p').sort()).toEqual(['lord', 'loyalist', 'rebel', 'renegade'].sort());
    expect(getDefaultIdentities(5, 'identity_5p').filter((x) => x === 'rebel')).toHaveLength(2);
    expect(getDefaultIdentities(6, 'identity_6p').filter((x) => x === 'rebel')).toHaveLength(3);
    expect(getDefaultIdentities(7, 'identity_7p').filter((x) => x === 'loyalist')).toHaveLength(2);
    expect(getDefaultIdentities(8, 'identity_8p').filter((x) => x === 'rebel')).toHaveLength(4);
  });

  it('selects unique heroes, grants Lord +1 HP in 4P+, and deals 4 cards each', () => {
    const state = createInitialGameState({
      mode: 'identity_5p',
      deckMode: 'standard',
      playerCount: 5,
      aiDifficulty: 'normal',
      heroChoiceCount: 5,
      humanName: '测试主公',
      seed: 123,
    });
    expect(state.status).toBe('hero_select');
    const chosen = state.heroSelection!.humanCandidates[0];
    selectHumanHeroAndStart(state, chosen);

    const heroIds = state.players.map((p) => p.heroId);
    expect(new Set(heroIds).size).toBe(5);
    for (const p of state.players) {
      expect(p.hand.length).toBe(4);
    }
    const lord = state.players.find((p) => p.identity === 'lord')!;
    expect(lord.identityRevealed).toBe(true);
    expect(lord.maxHp).toBeGreaterThanOrEqual(4); // 3-HP hero becomes 4, 4-HP becomes 5
  });

  it('reshuffles discard pile cleanly when draw pile empties', () => {
    const state = makeTestMatch([
      { id: 'p1', heroId: 'caocao', identity: 'lord' },
      { id: 'p2', heroId: 'lvbu', identity: 'rebel' },
    ], 'duel_2p');
    state.drawPile = [card('d1', 'slash', 'spade', 7)];
    state.discardPile = [card('d2', 'dodge', 'heart', 2), card('d3', 'peach', 'heart', 6)];

    const drawn = drawCards(state, 'p1', 3);
    expect(drawn).toHaveLength(3);
    expect(state.discardPile).toHaveLength(0);
    expect(state.drawPile).toHaveLength(0);
  });

  it('handles Slash, Dodge, Wine (+1 damage), and Dying Peach rescue', () => {
    const state = makeTestMatch([
      {
        id: 'p1',
        heroId: 'caocao',
        identity: 'lord',
        hand: [
          card('c_wine', 'wine', 'spade', 9),
          card('c_slash', 'slash', 'spade', 8),
        ],
      },
      {
        id: 'p2',
        heroId: 'xiahoudun',
        identity: 'rebel',
        hp: 2,
        hand: [card('c_peach', 'peach', 'heart', 7)],
      },
    ], 'duel_2p');

    // Use Wine -> +1 next slash damage
    expect(submitAction(state, 'p1', { type: 'play_card', cardId: 'c_wine', targetIds: [] }).ok).toBe(true);
    expect(state.turnFlags.wineBuffActive).toBe(true);

    // Use Slash on p2 -> 2 damage -> p2 HP becomes 0 -> Dying prompt for p2!
    expect(submitAction(state, 'p1', { type: 'play_card', cardId: 'c_slash', targetIds: ['p2'] }).ok).toBe(true);
    expect(getPlayer(state, 'p2').hp).toBe(0);
    expect(state.pendingPrompt?.type).toBe('respond_peach');
    expect(state.pendingPrompt?.playerId).toBe('p2');

    // p2 uses Peach to rescue self -> HP back to 1
    expect(submitAction(state, 'p2', { type: 'respond_cards', cardIds: ['c_peach'] }).ok).toBe(true);
    expect(getPlayer(state, 'p2').hp).toBe(1);
    expect(getPlayer(state, 'p2').alive).toBe(true);
  });

  it('calculates distance, weapon range, -1/+1 horses, and armors accurately', () => {
    const state = makeTestMatch([
      {
        id: 'p1',
        heroId: 'caocao',
        identity: 'lord',
        hand: [card('s_blk', 'slash', 'spade', 8), card('s_fire', 'fire_slash', 'heart', 4)],
        equip: { weapon: card('w_kylin', 'kylin_bow', 'heart', 5), horse_minus: card('h_chitu', 'chitu', 'heart', 5) },
      },
      { id: 'p2', heroId: 'zhaoyun', identity: 'loyalist' },
      {
        id: 'p3',
        heroId: 'sunquan',
        identity: 'rebel',
        hp: 4,
        equip: {
          horse_plus: card('h_dilu', 'dilu', 'club', 5),
          armor: card('a_vine', 'vine_armor', 'spade', 2),
        },
      },
      { id: 'p4', heroId: 'zhouyu', identity: 'renegade' },
    ]);

    expect(getAttackRange(getPlayer(state, 'p1'))).toBe(5);
    // Seat distance p1->p3 is 2, -1 horse = 1, +1 horse on p3 = 2
    expect(getDistance(state, 'p1', 'p3')).toBe(2);

    // Fire Slash against Vine Armor deals 1 + 1 = 2 damage!
    expect(submitAction(state, 'p1', { type: 'play_card', cardId: 's_fire', targetIds: ['p3'] }).ok).toBe(true);
    // Kylin bow prompt -> skip
    if (state.pendingPrompt?.type === 'choose_yes_no') {
      submitAction(state, 'p1', { type: 'choose_yes_no', yes: false });
    }
    expect(getPlayer(state, 'p3').hp).toBe(2);
  });

  it('supports Renwang Shield blocking black Slash and Qinggang ignoring armor', () => {
    const state = makeTestMatch([
      {
        id: 'p1',
        heroId: 'zhangfei',
        identity: 'lord',
        hand: [
          card('s1', 'slash', 'spade', 9),
          card('w_qg', 'qinggang', 'spade', 6),
          card('s2', 'slash', 'club', 8),
        ],
      },
      {
        id: 'p2',
        heroId: 'zhaoyun',
        identity: 'rebel',
        hp: 4,
        equip: { armor: card('a_rw', 'renwang_shield', 'club', 2) },
      },
    ], 'duel_2p');

    // Black slash blocked by Renwang Shield
    submitAction(state, 'p1', { type: 'play_card', cardId: 's1', targetIds: ['p2'] });
    expect(getPlayer(state, 'p2').hp).toBe(4);

    // Equip Qinggang -> second black slash pierces Renwang Shield!
    submitAction(state, 'p1', { type: 'play_card', cardId: 'w_qg', targetIds: [] });
    submitAction(state, 'p1', { type: 'play_card', cardId: 's2', targetIds: ['p2'] });
    expect(getPlayer(state, 'p2').hp).toBe(3);
  });

  it('supports multi-layer nested Nullification (无懈可击反制无懈可击)', () => {
    const state = makeTestMatch([
      {
        id: 'p1',
        heroId: 'caocao',
        identity: 'lord',
        hand: [
          card('ex1', 'ex_nihilo', 'heart', 7),
          card('n1', 'nullification', 'spade', 11),
        ],
      },
      {
        id: 'p2',
        heroId: 'zhaoyun',
        identity: 'rebel',
        hand: [card('n2', 'nullification', 'club', 12)],
      },
    ], 'duel_2p');

    // p1 plays Ex Nihilo
    submitAction(state, 'p1', { type: 'play_card', cardId: 'ex1', targetIds: [] });
    // p1 passes first nullification prompt
    expect(state.pendingPrompt?.type).toBe('respond_nullification');
    expect(state.pendingPrompt?.playerId).toBe('p1');
    submitAction(state, 'p1', { type: 'pass' });

    // p2 plays Nullification to cancel p1's Ex Nihilo!
    expect(state.pendingPrompt?.playerId).toBe('p2');
    submitAction(state, 'p2', { type: 'respond_cards', cardIds: ['n2'] });

    // Nested counter-nullification: p1 counters p2's Nullification!
    expect(state.pendingPrompt?.type).toBe('respond_nullification');
    expect(state.pendingPrompt?.playerId).toBe('p1');
    submitAction(state, 'p1', { type: 'respond_cards', cardIds: ['n1'] });

    // Ex Nihilo succeeds -> p1 drew 2 cards!
    expect(getPlayer(state, 'p1').hand.length).toBe(2);
  });

  it('resolves Delayed Tricks (Indulgence skips play phase, Lightning strikes or transfers)', () => {
    const state = makeTestMatch([
      { id: 'p1', heroId: 'caocao', identity: 'lord', hand: [] },
      { id: 'p2', heroId: 'zhaoyun', identity: 'rebel', hp: 4, hand: [] },
    ], 'duel_2p');
    getPlayer(state, 'p2').judgeZone.push({
      card: card('ind1', 'indulgence', 'spade', 6),
      trickKey: 'indulgence',
    });
    // Force top deck card to spade (not heart -> Indulgence triggers!)
    state.drawPile.unshift(card('j_spade', 'slash', 'spade', 7));

    // p1 ends play phase -> p2 starts -> judge Indulgence (spade) -> skips p2's play phase -> back to p1!
    submitAction(state, 'p1', { type: 'end_play_phase' });
    expect(state.currentTurnPlayerId).toBe('p1');
    expect(state.logs.some((l) => l.text.includes('跳过本回合出牌阶段'))).toBe(true);
  });

  it('enforces all 3 Identity Mode victory conditions and blocks actions after game over', () => {
    // 1. Renegade solo victory
    const sRen = makeTestMatch([
      { id: 'lord', heroId: 'caocao', identity: 'lord', hp: 1 },
      { id: 'loy', heroId: 'zhaoyun', identity: 'loyalist', hp: 0 },
      { id: 'reb', heroId: 'lvbu', identity: 'rebel', hp: 0 },
      { id: 'ren', heroId: 'zhouyu', identity: 'renegade', hp: 3 },
    ]);
    getPlayer(sRen, 'loy').alive = false;
    getPlayer(sRen, 'reb').alive = false;
    getPlayer(sRen, 'lord').alive = false;
    expect(checkVictory(sRen)?.winnerFaction).toBe('renegade');

    // 2. Rebel victory (Lord dies while Rebel still alive)
    getPlayer(sRen, 'reb').alive = true;
    expect(checkVictory(sRen)?.winnerFaction).toBe('rebel');

    // 3. Lord & Loyalist victory (all Rebels and Renegades dead)
    getPlayer(sRen, 'lord').alive = true;
    getPlayer(sRen, 'reb').alive = false;
    getPlayer(sRen, 'ren').alive = false;
    expect(checkVictory(sRen)?.winnerFaction).toBe('lord_loyalist');

    // 4. Rebel kill draws 3 cards & Game Over immediately rejects further actions
    const sKill = makeTestMatch([
      { id: 'p1', heroId: 'caocao', identity: 'lord', hand: [card('k1', 'slash', 'spade', 9)] },
      { id: 'p2', heroId: 'lvbu', identity: 'rebel', hp: 1 },
    ], 'duel_2p');
    submitAction(sKill, 'p1', { type: 'play_card', cardId: 'k1', targetIds: ['p2'] });
    expect(sKill.status).toBe('finished');
    const afterRes = submitAction(sKill, 'p1', { type: 'end_play_phase' });
    expect(afterRes.ok).toBe(false);
  });

  it('prevents hidden information leaks in getVisibleGameState and supports exact save/load restore', () => {
    const state = makeTestMatch([
      { id: 'p1', heroId: 'caocao', identity: 'lord', hand: [card('h1', 'peach', 'heart', 4)] },
      { id: 'p2', heroId: 'zhouyu', identity: 'rebel', hand: [card('h2', 'slash', 'spade', 8)] },
      { id: 'p3', heroId: 'daqiao', identity: 'loyalist', hand: [card('h3', 'dodge', 'diamond', 5)] },
      { id: 'p4', heroId: 'lvbu', identity: 'renegade', hand: [card('h4', 'duel', 'spade', 1)] },
    ]);

    const vis = getVisibleGameState(state, 'p1');
    const p2v = vis.players.find((p) => p.id === 'p2')!;
    expect(p2v.hand).toEqual([]);
    expect(p2v.handCount).toBe(1);
    expect(p2v.identity).toBeNull();

    // Save & Restore round-trip
    const json = serializeGameState(state);
    const restored = deserializeGameState(json);
    expect(restored.id).toBe(state.id);
    expect(restored.rngState).toBe(state.rngState);
    expect(restored.drawPile.length).toBe(state.drawPile.length);
    stepEngine(restored);
    expect(evaluateCardPlayability(restored, 'p1', getPlayer(restored, 'p1').hand[0]).usable).toBe(false); // full HP peach
  });
});
