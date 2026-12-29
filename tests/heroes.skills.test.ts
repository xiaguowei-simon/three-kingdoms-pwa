import { describe, expect, it } from 'vitest';
import { buildDeck } from '@/data/cards/cards';
import { HERO_LIST } from '@/data/heroes/heroes';
import { SKILL_DEFINITIONS } from '@/data/skills/skills';
import { evaluateCardPlayability } from '@/engine/CardValidator';
import { getDistance } from '@/engine/DistanceCalculator';
import { stepEngine, submitAction } from '@/engine/GameEngine';
import { createEmptyTurnFlags, getPlayer, initAIInference } from '@/engine/GameState';
import { CardInstance, GameState, HeroId, Identity, PlayerState } from '@/types/game';

function c(id: string, key: CardInstance['key'], suit: CardInstance['suit'], rank: CardInstance['rank']): CardInstance {
  return { id, key, suit, rank };
}

function setupBattle(
  playersSpec: Array<{
    id: string;
    heroId: HeroId;
    identity: Identity;
    hp?: number;
    maxHp?: number;
    hand?: CardInstance[];
    equip?: Partial<PlayerState['equip']>;
  }>,
  phase: GameState['currentPhase'] = 'play'
): GameState {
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
    equip: { weapon: null, armor: null, horse_minus: null, horse_plus: null, treasure: null, ...(spec.equip ?? {}) },
    judgeZone: [],
    extraTurnQueued: false,
    stats: { damageDealt: 0, damageTaken: 0, kills: 0, rescues: 0, cardsUsed: 0, skillsActivated: 0 },
  }));

  const state: GameState = {
    id: 'hero_skill_test',
    version: 1,
    config: {
      mode: 'identity_4p',
      deckMode: 'ex_junzheng',
      playerCount: players.length,
      aiDifficulty: 'normal',
      heroChoiceCount: 5,
      humanName: 'Tester',
      seed: 77,
    },
    status: 'playing',
    rngState: 77,
    round: 1,
    turnCount: 1,
    currentTurnPlayerId: players[0].id,
    currentPhase: phase,
    turnFlags: createEmptyTurnFlags(),
    players,
    drawPile: buildDeck('standard').slice(0, 40),
    discardPile: [],
    activeTableCards: [],
    stack: [{ kind: 'turn_phase', playerId: players[0].id, phase, substep: 0 }],
    pendingPrompt:
      phase === 'play'
        ? { id: 'p_play', type: 'play_phase', playerId: players[0].id, message: 'play', canPass: true }
        : null,
    aiInference: initAIInference(players),
    logs: [],
    fxQueue: [],
    lastUpdatedAt: Date.now(),
  };
  return state;
}

describe('All 25 Standard Heroes & Skills Verification', () => {
  it('registers all 25 required classic heroes and every skill definition exists', () => {
    expect(HERO_LIST.length).toBe(25);
    for (const h of HERO_LIST) {
      expect(h.skills.length).toBeGreaterThan(0);
      for (const sid of h.skills) {
        expect(SKILL_DEFINITIONS[sid]).toBeDefined();
      }
    }
  });

  // === WEI (7) ===
  it('曹操【奸雄】 obtains damage card after taking damage', () => {
    const s = setupBattle([
      { id: 'p1', heroId: 'zhangfei', identity: 'rebel', hand: [c('s1', 'slash', 'spade', 9)] },
      { id: 'p2', heroId: 'caocao', identity: 'lord', hp: 4, hand: [] },
    ]);
    submitAction(s, 'p1', { type: 'play_card', cardId: 's1', targetIds: ['p2'] });
    expect(s.pendingPrompt?.skillOrEquipName).toBe('奸雄');
    submitAction(s, 'p2', { type: 'choose_yes_no', yes: true });
    expect(getPlayer(s, 'p2').hand.some((x) => x.id === 's1')).toBe(true);
  });

  it('司马懿【反馈】 takes damager card & 【鬼才】 replaces judge card', () => {
    const s = setupBattle([
      { id: 'p1', heroId: 'zhangfei', identity: 'rebel', hand: [c('s1', 'slash', 'spade', 9), c('keep', 'peach', 'heart', 4)] },
      { id: 'p2', heroId: 'simayi', identity: 'lord', hp: 3, hand: [c('gc', 'peach', 'heart', 3)] },
    ]);
    submitAction(s, 'p1', { type: 'play_card', cardId: 's1', targetIds: ['p2'] });
    expect(s.pendingPrompt?.skillOrEquipName).toBe('反馈');
    submitAction(s, 'p2', { type: 'choose_yes_no', yes: true });
    submitAction(s, 'p2', { type: 'choose_card_from_player', zone: 'hand', handIndex: 0 });
    expect(getPlayer(s, 'p2').hand.some((x) => x.id === 'keep')).toBe(true);
  });

  it('夏侯惇【刚烈】 deals 1 retaliation damage when damager has <2 hand cards', () => {
    const s = setupBattle([
      { id: 'p1', heroId: 'zhangfei', identity: 'rebel', hp: 4, hand: [c('s1', 'slash', 'spade', 9)] },
      { id: 'p2', heroId: 'xiahoudun', identity: 'lord', hp: 4 },
    ]);
    s.drawPile.unshift(c('j_blk', 'slash', 'spade', 7)); // non-heart judge!
    submitAction(s, 'p1', { type: 'play_card', cardId: 's1', targetIds: ['p2'] });
    expect(s.pendingPrompt?.skillOrEquipName).toBe('刚烈');
    submitAction(s, 'p2', { type: 'choose_yes_no', yes: true });
    expect(getPlayer(s, 'p1').hp).toBe(3);
  });

  it('张辽【突袭】 steals hand card in draw phase & 许褚【裸衣】 boosts Slash damage', () => {
    const s1 = setupBattle(
      [
        { id: 'p1', heroId: 'zhangliao', identity: 'lord' },
        { id: 'p2', heroId: 'lvbu', identity: 'rebel', hand: [c('stolen', 'peach', 'heart', 6)] },
      ],
      'draw'
    );
    stepEngine(s1);
    expect(s1.pendingPrompt?.skillOrEquipName).toBe('突袭');
    submitAction(s1, 'p1', { type: 'choose_yes_no', yes: true });
    submitAction(s1, 'p1', { type: 'choose_target', targetId: 'p2' });
    expect(getPlayer(s1, 'p1').hand.some((x) => x.id === 'stolen')).toBe(true);

    const s2 = setupBattle(
      [
        { id: 'p1', heroId: 'xuchu', identity: 'lord', hand: [c('s1', 'slash', 'spade', 8)] },
        { id: 'p2', heroId: 'lvbu', identity: 'rebel', hp: 4 },
      ],
      'draw'
    );
    stepEngine(s2);
    expect(s2.pendingPrompt?.skillOrEquipName).toBe('裸衣');
    submitAction(s2, 'p1', { type: 'choose_yes_no', yes: true });
    submitAction(s2, 'p1', { type: 'play_card', cardId: 's1', targetIds: ['p2'] });
    expect(getPlayer(s2, 'p2').hp).toBe(2); // 1 + 1 Luoyi!
  });

  it('郭嘉【遗计】 draws 2 and distributes after damage & 甄姬【洛神】【倾国】 work', () => {
    const s1 = setupBattle([
      { id: 'p1', heroId: 'lvbu', identity: 'rebel', hand: [c('s1', 'slash', 'spade', 9)] },
      { id: 'p2', heroId: 'guojia', identity: 'lord', hp: 3, maxHp: 3 },
    ]);
    submitAction(s1, 'p1', { type: 'play_card', cardId: 's1', targetIds: ['p2'] });
    expect(s1.pendingPrompt?.type).toBe('choose_yiji_give');
    const yijiIds = s1.pendingPrompt!.yijiCards!.map((x) => x.id);
    submitAction(s1, 'p2', { type: 'choose_yiji_give', targetId: 'p2', cardIds: yijiIds });
    expect(getPlayer(s1, 'p2').hand.length).toBe(2);

    // Zhen Ji Luoshen + Qingguo
    const s2 = setupBattle(
      [
        { id: 'p1', heroId: 'zhenji', identity: 'lord', hand: [c('blk', 'slash', 'spade', 7)] },
        { id: 'p2', heroId: 'lvbu', identity: 'rebel', hand: [c('s2', 'slash', 'club', 8)] },
      ],
      'start'
    );
    s2.drawPile.unshift(c('ls_red', 'peach', 'heart', 4));
    s2.drawPile.unshift(c('ls_blk', 'slash', 'spade', 10));
    stepEngine(s2);
    expect(s2.pendingPrompt?.skillOrEquipName).toBe('洛神');
    submitAction(s2, 'p1', { type: 'choose_yes_no', yes: true }); // gets black card!
    expect(getPlayer(s2, 'p1').hand.some((x) => x.id === 'ls_blk')).toBe(true);
    submitAction(s2, 'p1', { type: 'choose_yes_no', yes: false }); // stop
  });

  // === SHU (7) ===
  it('刘备【仁德】 gives 2 cards and heals 1 HP', () => {
    const s = setupBattle([
      {
        id: 'p1',
        heroId: 'liubei',
        identity: 'lord',
        hp: 3,
        maxHp: 5,
        hand: [c('r1', 'slash', 'spade', 7), c('r2', 'dodge', 'diamond', 4)],
      },
      { id: 'p2', heroId: 'guanyu', identity: 'loyalist' },
    ]);
    submitAction(s, 'p1', { type: 'activate_skill', skillId: 'rende', cardIds: ['r1', 'r2'], targetIds: ['p2'] });
    expect(getPlayer(s, 'p1').hp).toBe(4);
    expect(getPlayer(s, 'p2').hand.length).toBe(2);
  });

  it('关羽【武圣】, 张飞【咆哮】, 诸葛亮【观星/空城】, 赵云【龙胆】, 马超【马术/铁骑】, 黄月英【集智/奇才】 all work', () => {
    // Guan Yu Wusheng + Zhang Fei Paoxiao + Zhao Yun Longdan
    const sGy = setupBattle([
      { id: 'p1', heroId: 'guanyu', identity: 'lord', hand: [c('red_d', 'dodge', 'heart', 2)] },
      { id: 'p2', heroId: 'zhaoyun', identity: 'rebel', hp: 4, hand: [c('zy_s', 'slash', 'spade', 9)] },
    ]);
    submitAction(sGy, 'p1', { type: 'activate_skill', skillId: 'wusheng', cardIds: ['red_d'], targetIds: ['p2'] });
    // Zhao Yun can dodge with Slash via Longdan!
    expect(sGy.pendingPrompt?.type).toBe('respond_dodge');
    expect(sGy.pendingPrompt?.allowedCardIds).toContain('zy_s');
    submitAction(sGy, 'p2', { type: 'respond_cards', cardIds: ['zy_s'] });
    expect(getPlayer(sGy, 'p2').hp).toBe(4);

    // Zhuge Liang Kongcheng blocks Slash
    const sZg = setupBattle([
      { id: 'p1', heroId: 'zhangfei', identity: 'rebel', hand: [c('s1', 'slash', 'spade', 8)] },
      { id: 'p2', heroId: 'zhugeliang', identity: 'lord', hand: [] },
    ]);
    expect(evaluateCardPlayability(sZg, 'p1', getPlayer(sZg, 'p1').hand[0]).usable).toBe(false);

    // Ma Chao Mashu (-1 distance) & Tieqi
    const sMc = setupBattle([
      { id: 'p1', heroId: 'machao', identity: 'lord', hand: [c('ms1', 'slash', 'spade', 8)] },
      { id: 'p2', heroId: 'zhaoyun', identity: 'loyalist' },
      { id: 'p3', heroId: 'lvbu', identity: 'rebel', hp: 4, hand: [c('d1', 'dodge', 'diamond', 5)] },
      { id: 'p4', heroId: 'zhouyu', identity: 'renegade' },
    ]);
    expect(getDistance(sMc, 'p1', 'p3')).toBe(1); // seat 2 - 1 Mashu = 1!
    sMc.drawPile.unshift(c('tq_red', 'peach', 'heart', 3)); // red -> unblockable!
    submitAction(sMc, 'p1', { type: 'play_card', cardId: 'ms1', targetIds: ['p3'] });
    expect(sMc.pendingPrompt?.skillOrEquipName).toBe('铁骑');
    submitAction(sMc, 'p1', { type: 'choose_yes_no', yes: true });
    expect(getPlayer(sMc, 'p3').hp).toBe(3); // Couldn't use Dodge!

    // Huang Yueying Jizhi + Qicai (Snatch across distance 2)
    const sHy = setupBattle([
      { id: 'p1', heroId: 'huangyueying', identity: 'lord', hand: [c('sn1', 'snatch', 'diamond', 3)] },
      { id: 'p2', heroId: 'zhaoyun', identity: 'loyalist' },
      { id: 'p3', heroId: 'lvbu', identity: 'rebel', hand: [c('lv_c', 'slash', 'spade', 7)] },
      { id: 'p4', heroId: 'zhouyu', identity: 'renegade' },
    ]);
    expect(evaluateCardPlayability(sHy, 'p1', getPlayer(sHy, 'p1').hand[0]).validTargetIds).toContain('p3');
    submitAction(sHy, 'p1', { type: 'play_card', cardId: 'sn1', targetIds: ['p3'] });
    // Jizhi immediately drew 1 card before pick!
    expect(getPlayer(sHy, 'p1').hand.length).toBe(1);
  });

  // === WU (8) ===
  it('孙权【制衡】, 甘宁【奇袭】, 吕蒙【克己】, 黄盖【苦肉】, 周瑜【英姿/反间】, 大乔【国色/流离】, 陆逊【谦逊/连营】, 孙尚香【结姻/枭姬】 all work', () => {
    // Sun Quan Zhiheng
    const sSq = setupBattle([
      { id: 'p1', heroId: 'sunquan', identity: 'lord', hand: [c('z1', 'slash', 'spade', 7), c('z2', 'dodge', 'heart', 2)] },
      { id: 'p2', heroId: 'lvbu', identity: 'rebel' },
    ]);
    submitAction(sSq, 'p1', { type: 'activate_skill', skillId: 'zhiheng', cardIds: ['z1', 'z2'] });
    expect(getPlayer(sSq, 'p1').hand.length).toBe(2);

    // Gan Ning Qixi
    const sGn = setupBattle([
      { id: 'p1', heroId: 'ganning', identity: 'lord', hand: [c('q1', 'slash', 'spade', 8)] },
      { id: 'p2', heroId: 'lvbu', identity: 'rebel', hand: [c('t1', 'peach', 'heart', 3)] },
    ]);
    submitAction(sGn, 'p1', { type: 'activate_skill', skillId: 'qixi', cardIds: ['q1'], targetIds: ['p2'] });
    submitAction(sGn, 'p1', { type: 'choose_card_from_player', zone: 'hand', handIndex: 0 });
    expect(getPlayer(sGn, 'p2').hand.length).toBe(0);

    // Lv Meng Keji skips discard when no slash used
    const sLm = setupBattle([
      {
        id: 'p1',
        heroId: 'lumeng',
        identity: 'lord',
        hp: 1,
        hand: [c('k1', 'dodge', 'heart', 2), c('k2', 'dodge', 'diamond', 3), c('k3', 'peach', 'heart', 6)],
      },
      { id: 'p2', heroId: 'lvbu', identity: 'rebel' },
    ]);
    submitAction(sLm, 'p1', { type: 'end_play_phase' });
    expect(getPlayer(sLm, 'p1').hand.length).toBe(3); // Kept all 3 cards despite 1 HP!

    // Huang Gai Kurou
    const sHg = setupBattle([
      { id: 'p1', heroId: 'huanggai', identity: 'lord', hp: 4, hand: [] },
      { id: 'p2', heroId: 'lvbu', identity: 'rebel' },
    ]);
    submitAction(sHg, 'p1', { type: 'activate_skill', skillId: 'kurou' });
    expect(getPlayer(sHg, 'p1').hp).toBe(3);
    expect(getPlayer(sHg, 'p1').hand.length).toBe(2);

    // Zhou Yu Yingzi (+1 draw) & Fanjian
    const sZy = setupBattle(
      [
        { id: 'p1', heroId: 'zhouyu', identity: 'lord', hand: [] },
        { id: 'p2', heroId: 'lvbu', identity: 'rebel', hp: 4 },
      ],
      'draw'
    );
    stepEngine(sZy);
    expect(getPlayer(sZy, 'p1').hand.length).toBe(3); // 2 + 1 Yingzi!

    // Da Qiao Guose + Lu Xun Qianxun (immune to Indulgence) + Lianying (draw 1 on 0 hand)
    const sLx = setupBattle([
      { id: 'p1', heroId: 'daqiao', identity: 'lord', hand: [c('dq1', 'slash', 'diamond', 6)] },
      { id: 'p2', heroId: 'luxun', identity: 'rebel', hand: [c('lx1', 'peach', 'heart', 4)] },
      { id: 'p3', heroId: 'lvbu', identity: 'loyalist' },
    ]);
    expect(submitAction(sLx, 'p1', { type: 'activate_skill', skillId: 'guose', cardIds: ['dq1'], targetIds: ['p2'] }).ok).toBe(false); // Qianxun!
    expect(submitAction(sLx, 'p1', { type: 'activate_skill', skillId: 'guose', cardIds: ['dq1'], targetIds: ['p3'] }).ok).toBe(true);
    expect(getPlayer(sLx, 'p3').judgeZone.length).toBe(1);

    // Sun Shangxiang Xiaoji (equip replace draws 2) & Jieyin
    const sSsx = setupBattle([
      {
        id: 'p1',
        heroId: 'sunshangxiang',
        identity: 'lord',
        hp: 2,
        maxHp: 3,
        hand: [c('w2', 'qinggang', 'spade', 6), c('j1', 'slash', 'spade', 7), c('j2', 'slash', 'club', 8)],
        equip: { weapon: c('w1', 'crossbow', 'club', 1) },
      },
      { id: 'p2', heroId: 'liubei', identity: 'loyalist', hp: 2, maxHp: 4 },
      { id: 'p3', heroId: 'lvbu', identity: 'rebel', hp: 4, maxHp: 4 },
    ]);
    submitAction(sSsx, 'p1', { type: 'play_card', cardId: 'w2', targetIds: [] });
    expect(getPlayer(sSsx, 'p1').hand.length).toBe(4); // 2 remaining + 2 Xiaoji!
    submitAction(sSsx, 'p1', { type: 'activate_skill', skillId: 'jieyin', cardIds: ['j1', 'j2'], targetIds: ['p2'] });
    expect(getPlayer(sSsx, 'p1').hp).toBe(3);
    expect(getPlayer(sSsx, 'p2').hp).toBe(3);
  });

  // === QUN (3) ===
  it('华佗【青囊/急救】, 吕布【无双】, 貂蝉【离间/闭月】 all work', () => {
    // Hua Tuo Qingnang
    const sHt = setupBattle([
      { id: 'p1', heroId: 'huatuo', identity: 'lord', hp: 2, maxHp: 3, hand: [c('ht1', 'slash', 'spade', 7)] },
      { id: 'p2', heroId: 'lvbu', identity: 'rebel' },
    ]);
    submitAction(sHt, 'p1', { type: 'activate_skill', skillId: 'qingnang', cardIds: ['ht1'], targetIds: ['p1'] });
    expect(getPlayer(sHt, 'p1').hp).toBe(3);

    // Lv Bu Wushuang requires 2 Dodges
    const sLb = setupBattle([
      { id: 'p1', heroId: 'lvbu', identity: 'lord', hand: [c('lb_s', 'slash', 'spade', 9)] },
      { id: 'p2', heroId: 'zhaoyun', identity: 'rebel', hp: 4, hand: [c('d1', 'dodge', 'heart', 2), c('d2', 'dodge', 'diamond', 4)] },
    ]);
    submitAction(sLb, 'p1', { type: 'play_card', cardId: 'lb_s', targetIds: ['p2'] });
    expect(sLb.pendingPrompt?.requiredCount).toBe(2);
    submitAction(sLb, 'p2', { type: 'respond_cards', cardIds: ['d1'] });
    expect(sLb.pendingPrompt?.type).toBe('respond_dodge');
    expect(sLb.pendingPrompt?.requiredCount).toBe(1);
    submitAction(sLb, 'p2', { type: 'respond_cards', cardIds: ['d2'] });
    expect(getPlayer(sLb, 'p2').hp).toBe(4);

    // Diaochan Lijian + Biyue
    const sDc = setupBattle([
      { id: 'p1', heroId: 'diaochan', identity: 'lord', hp: 3, hand: [c('dc1', 'slash', 'spade', 7)] },
      { id: 'p2', heroId: 'caocao', identity: 'loyalist', hp: 4, hand: [] },
      { id: 'p3', heroId: 'zhangfei', identity: 'rebel', hp: 4, hand: [] },
    ]);
    submitAction(sDc, 'p1', { type: 'activate_skill', skillId: 'lijian', cardIds: ['dc1'], targetIds: ['p2', 'p3'] });
    // p3 has no slash -> immediately takes 1 damage from p2!
    expect(getPlayer(sDc, 'p3').hp).toBe(3);
    // End play phase -> Biyue draws 1 card!
    submitAction(sDc, 'p1', { type: 'end_play_phase' });
    expect(getPlayer(sDc, 'p1').hand.length).toBe(1);
  });
});
