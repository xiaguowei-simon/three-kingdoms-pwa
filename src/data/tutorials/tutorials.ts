import { buildDeck } from '@/data/cards/cards';
import { createEmptyTurnFlags, initAIInference } from '@/engine/GameState';
import { CardInstance, GameState, HeroId, Identity, PlayerState } from '@/types/game';

export interface TutorialLesson {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  objective: string;
  conceptNotes: string[];
  hint: string;
  buildScenario: (playerName: string) => GameState;
}

function makeCard(id: string, key: CardInstance['key'], suit: CardInstance['suit'], rank: CardInstance['rank']): CardInstance {
  return { id, key, suit, rank };
}

function makeBaseTutorialState(opts: {
  id: string;
  playerName: string;
  humanHero: HeroId;
  humanHp: number;
  humanMaxHp: number;
  humanHand: CardInstance[];
  humanEquip?: Partial<PlayerState['equip']>;
  humanIdentity?: Identity;
  aiHero: HeroId;
  aiHp: number;
  aiMaxHp: number;
  aiHand: CardInstance[];
  aiEquip?: Partial<PlayerState['equip']>;
  aiIdentity?: Identity;
  extraPlayers?: PlayerState[];
  topDeck?: CardInstance[];
  hint: string;
}): GameState {
  const human: PlayerState = {
    id: 'p_human',
    name: opts.playerName || '主公',
    seatIndex: 0,
    isHuman: true,
    identity: opts.humanIdentity ?? 'lord',
    identityRevealed: true,
    heroId: opts.humanHero,
    hp: opts.humanHp,
    maxHp: opts.humanMaxHp,
    alive: true,
    hand: opts.humanHand,
    equip: {
      weapon: null,
      armor: null,
      horse_minus: null,
      horse_plus: null,
      treasure: null,
      ...(opts.humanEquip ?? {}),
    },
    judgeZone: [],
    extraTurnQueued: false,
    stats: { damageDealt: 0, damageTaken: 0, kills: 0, rescues: 0, cardsUsed: 0, skillsActivated: 0 },
  };

  const ai: PlayerState = {
    id: 'p_ai_1',
    name: '教官·演武木人',
    seatIndex: 1,
    isHuman: false,
    aiDifficulty: 'novice',
    identity: opts.aiIdentity ?? 'rebel',
    identityRevealed: true,
    heroId: opts.aiHero,
    hp: opts.aiHp,
    maxHp: opts.aiMaxHp,
    alive: true,
    hand: opts.aiHand,
    equip: {
      weapon: null,
      armor: null,
      horse_minus: null,
      horse_plus: null,
      treasure: null,
      ...(opts.aiEquip ?? {}),
    },
    judgeZone: [],
    extraTurnQueued: false,
    stats: { damageDealt: 0, damageTaken: 0, kills: 0, rescues: 0, cardsUsed: 0, skillsActivated: 0 },
  };

  const players = [human, ai, ...(opts.extraPlayers ?? [])];
  const baseDeck = buildDeck('standard').slice(0, 40);
  const drawPile = [...(opts.topDeck ?? []), ...baseDeck];

  return {
    id: `tut_${opts.id}_${Date.now()}`,
    version: 1,
    config: {
      mode: 'tutorial',
      deckMode: 'standard',
      playerCount: players.length,
      aiDifficulty: 'novice',
      heroChoiceCount: 3,
      humanName: opts.playerName || '主公',
      seed: 1001,
      tutorialId: opts.id,
    },
    status: 'playing',
    rngState: 1001,
    round: 1,
    turnCount: 1,
    currentTurnPlayerId: 'p_human',
    currentPhase: 'play',
    turnFlags: createEmptyTurnFlags(),
    players,
    drawPile,
    discardPile: [],
    activeTableCards: [],
    stack: [{ kind: 'turn_phase', playerId: 'p_human', phase: 'play', substep: 0 }],
    pendingPrompt: {
      id: `tut_prompt_${opts.id}`,
      type: 'play_phase',
      playerId: 'p_human',
      message: `教学实战：${opts.hint}`,
      canPass: true,
      tutorialHint: opts.hint,
    },
    aiInference: initAIInference(players),
    logs: [
      {
        id: 'log_tut_0',
        turn: 1,
        round: 1,
        timestamp: Date.now(),
        type: 'system',
        text: `进入教学关：${opts.hint}`,
      },
    ],
    fxQueue: [],
    lastUpdatedAt: Date.now(),
  };
}

export const TUTORIAL_LESSONS: TutorialLesson[] = [
  {
    id: 'lesson_01',
    order: 1,
    title: '第一课：认识游戏桌面',
    subtitle: '座位、体力、手牌区与摸牌/弃牌堆',
    objective: '打出任意手牌或点击“结束出牌”体验一轮桌面流转，并击败 1 点体力的演武对手。',
    conceptNotes: [
      '屏幕底部为你自己的手牌区、装备区与武将技能面板。',
      '上方环绕排列着其他角色，可点击任意角色头像查看其装备、技能与当前距离。',
      '中央区域显示摸牌堆剩余张数、弃牌堆与最新战况动画。',
    ],
    hint: '现在轮到你出牌！点击底部的【杀】，再点击上方对手完成第一次攻击。',
    buildScenario: (playerName) =>
      makeBaseTutorialState({
        id: 'lesson_01',
        playerName,
        humanHero: 'caocao',
        humanHp: 4,
        humanMaxHp: 4,
        humanHand: [
          makeCard('t1_1', 'slash', 'spade', 9),
          makeCard('t1_2', 'dodge', 'heart', 2),
        ],
        aiHero: 'zhangfei',
        aiHp: 1,
        aiMaxHp: 4,
        aiHand: [],
        hint: '点击手牌【杀】，然后点击上方对手张飞发起攻击，击败对手通关！',
      }),
  },
  {
    id: 'lesson_02',
    order: 2,
    title: '第二课：认识四种身份',
    subtitle: '主公、忠臣、反贼与内奸的胜利条件',
    objective: '理解身份公开规则，保护己方阵营并击杀敌对反贼。',
    conceptNotes: [
      '主公：全场身份公开，消灭所有反贼与内奸获胜。',
      '忠臣：辅助主公存活并清除所有反贼与内奸。',
      '反贼：击杀主公即可全员获胜；任意角色击杀反贼奖励摸 3 张牌。',
      '内奸：最后与主公单挑并击败主公，独自获胜。',
    ],
    hint: '你是主公，对面是残血反贼！使用【杀】或【决斗】击败反贼取得胜利。',
    buildScenario: (playerName) =>
      makeBaseTutorialState({
        id: 'lesson_02',
        playerName,
        humanHero: 'liubei',
        humanHp: 4,
        humanMaxHp: 5,
        humanIdentity: 'lord',
        humanHand: [
          makeCard('t2_1', 'slash', 'heart', 10),
          makeCard('t2_2', 'duel', 'spade', 1),
        ],
        aiHero: 'lvbu',
        aiHp: 2,
        aiMaxHp: 4,
        aiIdentity: 'rebel',
        aiHand: [],
        hint: '先使用【杀】，再使用【决斗】，将 2 血反贼击败以赢得主公胜利！',
      }),
  },
  {
    id: 'lesson_03',
    order: 3,
    title: '第三课：认识基本牌',
    subtitle: '杀、闪、桃与军争酒',
    objective: '先用【桃】回复体力，再用【酒】强化【杀】一击制胜！',
    conceptNotes: [
      '【杀】：核心输出牌，默认每回合出牌阶段限用 1 次。',
      '【闪】：核心防御牌，在成为【杀】或【万箭齐发】目标时响应打出。',
      '【桃】：出牌阶段回血，或任意角色濒死时救命。',
      '【酒】：出牌阶段让本回合下一张【杀】伤害 +1，濒死时可自救。',
    ],
    hint: '你当前受伤（2/4 体力）：先点【桃】回血，再点【酒】，最后用【杀】打出 2 点爆发伤害！',
    buildScenario: (playerName) =>
      makeBaseTutorialState({
        id: 'lesson_03',
        playerName,
        humanHero: 'xuchu',
        humanHp: 2,
        humanMaxHp: 4,
        humanHand: [
          makeCard('t3_1', 'peach', 'heart', 6),
          makeCard('t3_2', 'wine', 'spade', 9),
          makeCard('t3_3', 'slash', 'club', 8),
        ],
        aiHero: 'huanggai',
        aiHp: 2,
        aiMaxHp: 4,
        aiHand: [],
        hint: '先点【桃】回血 → 再点【酒】蓄力 → 最后用【杀】对黄盖造成 2 点伤害！',
      }),
  },
  {
    id: 'lesson_04',
    order: 4,
    title: '第四课：如何使用杀和闪',
    subtitle: '进攻响应与出杀次数限制',
    objective: '对手握有 1 张【闪】，利用【决斗】或【青龙偃月刀】追击打破防御。',
    conceptNotes: [
      '使用【杀】后，对手可打出【闪】抵消伤害。',
      '装备【青龙偃月刀】时，若你的【杀】被【闪】抵消，可立刻追加一张【杀】。',
    ],
    hint: '先装备【青龙偃月刀】，再用【杀】试探对手的【闪】，触发追击再出一张【杀】！',
    buildScenario: (playerName) =>
      makeBaseTutorialState({
        id: 'lesson_04',
        playerName,
        humanHero: 'guanyu',
        humanHp: 4,
        humanMaxHp: 4,
        humanHand: [
          makeCard('t4_1', 'green_dragon', 'spade', 5),
          makeCard('t4_2', 'slash', 'spade', 8),
          makeCard('t4_3', 'slash', 'heart', 10),
        ],
        aiHero: 'zhaoyun',
        aiHp: 1,
        aiMaxHp: 4,
        aiHand: [makeCard('t4_ai1', 'dodge', 'diamond', 6)],
        hint: '先点击装备【青龙偃月刀】，再对赵云使用【杀】，待他出【闪】后按提示追击第二张【杀】！',
      }),
  },
  {
    id: 'lesson_05',
    order: 5,
    title: '第五课：如何使用桃救人',
    subtitle: '濒死求桃与保留防御资源',
    objective: '体验合理控血与【桃】的使用时机。',
    conceptNotes: [
      '满血时无法主动使用【桃】；手牌上限等于当前体力，留【桃】可保命也能救队友。',
      '任意角色体力降至 0 或以下即进入濒死阶段，从当前回合角色起依次询问是否出【桃】。',
    ],
    hint: '先使用【桃】将自身体力从 1 恢复至 2，再用【杀】结束演武！',
    buildScenario: (playerName) =>
      makeBaseTutorialState({
        id: 'lesson_05',
        playerName,
        humanHero: 'huatuo',
        humanHp: 1,
        humanMaxHp: 3,
        humanHand: [
          makeCard('t5_1', 'peach', 'heart', 4),
          makeCard('t5_2', 'peach', 'heart', 8),
          makeCard('t5_3', 'slash', 'spade', 10),
        ],
        aiHero: 'xiahoudun',
        aiHp: 1,
        aiMaxHp: 4,
        aiHand: [],
        hint: '先使用【桃】回复体力脱离险境，然后用【杀】击败对手。',
      }),
  },
  {
    id: 'lesson_06',
    order: 6,
    title: '第六课：锦囊牌的使用',
    subtitle: '无中生有、过河拆桥、顺手牵羊与南蛮入侵',
    objective: '组合使用锦囊牌拆除对手防具并终结对手。',
    conceptNotes: [
      '【无中生有】直接摸两张牌，通常优先于其他出牌使用。',
      '【过河拆桥】可拆掉对手的防具、坐骑或手牌；【顺手牵羊】可将距离 1 以内对手的牌据为己有。',
      '【南蛮入侵】与【万箭齐发】可绕过距离直接压制全场。',
    ],
    hint: '对手穿戴了免疫黑杀的【仁王盾】！先用【过河拆桥】拆掉仁王盾，再用【无中生有】和【杀】终结！',
    buildScenario: (playerName) =>
      makeBaseTutorialState({
        id: 'lesson_06',
        playerName,
        humanHero: 'huangyueying',
        humanHp: 3,
        humanMaxHp: 3,
        humanHand: [
          makeCard('t6_1', 'ex_nihilo', 'heart', 7),
          makeCard('t6_2', 'dismantle', 'spade', 3),
          makeCard('t6_3', 'slash', 'spade', 9),
        ],
        aiHero: 'caocao',
        aiHp: 1,
        aiMaxHp: 4,
        aiHand: [],
        aiEquip: { armor: makeCard('t6_eq', 'renwang_shield', 'club', 2) },
        hint: '先用【过河拆桥】弃置对手装备区的【仁王盾】，再用黑色【杀】即可命中！',
      }),
  },
  {
    id: 'lesson_07',
    order: 7,
    title: '第七课：装备与距离',
    subtitle: '攻击范围、-1 进攻马与 +1 防御马',
    objective: '对手装备了 +1 马【的卢】导致默认攻击范围够不着，先装备武器或 -1 马破局！',
    conceptNotes: [
      '基础距离按座次最短路径计算，无武器时默认攻击范围为 1。',
      '对手装备 +1 防御马时，你到他的距离 +1（变为 2），此时无法直接出【杀】。',
      '装备攻击范围 ≥ 2 的武器或 -1 进攻马即可重新够到目标！',
    ],
    hint: '对手有 +1 马导致当前距离为 2！先点击装备【赤兔】或【青釭剑】，再对其出【杀】！',
    buildScenario: (playerName) =>
      makeBaseTutorialState({
        id: 'lesson_07',
        playerName,
        humanHero: 'zhaoyun',
        humanHp: 4,
        humanMaxHp: 4,
        humanHand: [
          makeCard('t7_1', 'chitu', 'heart', 5),
          makeCard('t7_2', 'slash', 'heart', 10),
        ],
        aiHero: 'sunquan',
        aiHp: 1,
        aiMaxHp: 4,
        aiHand: [],
        aiEquip: { horse_plus: makeCard('t7_eq', 'dilu', 'club', 5) },
        hint: '先装备【赤兔】（距离 -1），你会发现原本灰显的【杀】立刻变为可用，击败对手！',
      }),
  },
  {
    id: 'lesson_08',
    order: 8,
    title: '第八课：完整回合流程',
    subtitle: '准备 → 判定 → 摸牌 → 出牌 → 弃牌 → 结束',
    objective: '使用【乐不思蜀】封锁对手下回合的出牌阶段，体验延时锦囊判定。',
    conceptNotes: [
      '每名角色的回合严格经过 6 个阶段：开始、判定、摸牌、出牌、弃牌、结束。',
      '【乐不思蜀】置于对手判定区，轮到他判定若不为红桃，直接跳过出牌阶段！',
      '弃牌阶段需将手牌弃至不超过当前体力值。',
    ],
    hint: '先对对手贴上【乐不思蜀】，再出【杀】削血并点击“结束出牌”观察判定阶段！',
    buildScenario: (playerName) =>
      makeBaseTutorialState({
        id: 'lesson_08',
        playerName,
        humanHero: 'daqiao',
        humanHp: 3,
        humanMaxHp: 3,
        humanHand: [
          makeCard('t8_1', 'indulgence', 'spade', 6),
          makeCard('t8_2', 'slash', 'diamond', 8),
        ],
        aiHero: 'zhangfei',
        aiHp: 2,
        aiMaxHp: 4,
        aiHand: [makeCard('t8_ai1', 'slash', 'spade', 7)],
        topDeck: [makeCard('t8_top1', 'slash', 'club', 9)],
        hint: '对张飞使用【乐不思蜀】与【杀】，再结束出牌观察他判定失败跳过出牌阶段！',
      }),
  },
  {
    id: 'lesson_09',
    order: 9,
    title: '第九课：武将技能实战',
    subtitle: '主动技、转化技、锁定技与触发技',
    objective: '操作孙权【制衡】或关羽【武圣】体验武将技能扭转战局。',
    conceptNotes: [
      '主动技（如孙权【制衡】、黄盖【苦肉】）：可在出牌阶段点击技能按钮主动发动。',
      '转化技（如关羽【武圣】、甘宁【奇袭】）：将特定颜色/花色牌转化为基本牌或锦囊牌。',
      '锁定技（如张飞【咆哮】、马超【马术】）：满足条件自动生效。',
    ],
    hint: '你现在是关羽，手里没有【杀】但有红桃牌！点击【武圣】技能把红牌当【杀】击破对手！',
    buildScenario: (playerName) =>
      makeBaseTutorialState({
        id: 'lesson_09',
        playerName,
        humanHero: 'guanyu',
        humanHp: 4,
        humanMaxHp: 4,
        humanHand: [
          makeCard('t9_1', 'dodge', 'heart', 2),
          makeCard('t9_2', 'peach', 'diamond', 12),
        ],
        aiHero: 'zhouyu',
        aiHp: 1,
        aiMaxHp: 3,
        aiHand: [],
        hint: '点击下方技能栏【武圣】按钮，选中红桃【闪】转化为【杀】攻击周瑜！',
      }),
  },
  {
    id: 'lesson_10',
    order: 10,
    title: '第十课：濒死与救援',
    subtitle: '华佗急救与濒死求桃顺序',
    objective: '亲手压低对手至濒死并体验濒死结算流程。',
    conceptNotes: [
      '角色体力 ≤ 0 时进入濒死，按当前回合角色起的座次顺序依次询问是否出【桃】。',
      '濒死角色本人可使用【酒】自救；华佗在回合外可将任意红色牌通过【急救】当【桃】救人。',
    ],
    hint: '对手手中藏有 1 张【桃】！你作为张飞（咆哮无限出杀），连续打出两张【杀】彻底击败对手！',
    buildScenario: (playerName) =>
      makeBaseTutorialState({
        id: 'lesson_10',
        playerName,
        humanHero: 'zhangfei',
        humanHp: 4,
        humanMaxHp: 4,
        humanHand: [
          makeCard('t10_1', 'slash', 'spade', 8),
          makeCard('t10_2', 'slash', 'club', 9),
        ],
        aiHero: 'caocao',
        aiHp: 1,
        aiMaxHp: 4,
        aiHand: [makeCard('t10_ai1', 'peach', 'heart', 6)],
        hint: '第一张【杀】逼出曹操的救命【桃】，再借助【咆哮】打出第二张【杀】完成击杀！',
      }),
  },
  {
    id: 'lesson_11',
    order: 11,
    title: '第十一课：身份判断',
    subtitle: '观其行，辨忠奸',
    objective: '在 4 人局中通过观察公开行动分辨队友与敌人，协助主公取胜。',
    conceptNotes: [
      '非主公玩家的身份默认隐藏，不可直接看到。',
      '主动攻击主公、对主公贴乐不思蜀的角色高度疑似反贼；保护主公、打击反贼的则倾向忠臣。',
      '可在“游戏设置”中开启新手辅助推断提示，辅助学习局势判断。',
    ],
    hint: '点击任意卡牌或技能，优先压制敌方角色，切忌误伤同阵营队友！',
    buildScenario: (playerName) => {
      const base = makeBaseTutorialState({
        id: 'lesson_11',
        playerName,
        humanHero: 'zhaoyun',
        humanHp: 4,
        humanMaxHp: 4,
        humanIdentity: 'lord',
        humanHand: [
          makeCard('t11_1', 'slash', 'spade', 9),
          makeCard('t11_2', 'ex_nihilo', 'heart', 8),
          makeCard('t11_3', 'dismantle', 'club', 4),
          makeCard('t11_4', 'dodge', 'diamond', 7),
        ],
        aiHero: 'lvbu',
        aiHp: 2,
        aiMaxHp: 4,
        aiIdentity: 'rebel',
        aiHand: [makeCard('t11_ai1', 'slash', 'spade', 7)],
        hint: '作为主公先过牌扩大优势，再集中火力击杀残血反贼！',
      });
      return base;
    },
  },
  {
    id: 'lesson_12',
    order: 12,
    title: '第十二课：完整演武实战',
    subtitle: '融会贯通，完整单挑对局',
    objective: '运用摸牌、装备、锦囊与武将技能，独立打赢一场完整的 1v1 实战演武！',
    conceptNotes: [
      '合理规划出牌顺序：通常先过牌（无中生有/制衡）→ 装备 → 拆顺控制 → 酒杀爆发。',
      '保留适量【闪】与【桃】应对对手回合的反扑。',
      '通关本课后即可前往首页开启 4~8 人经典身份场！',
    ],
    hint: '这是一场完整 4 血实战：自由运用孙权【制衡】、装备与锦囊击败曹操！',
    buildScenario: (playerName) =>
      makeBaseTutorialState({
        id: 'lesson_12',
        playerName,
        humanHero: 'sunquan',
        humanHp: 4,
        humanMaxHp: 4,
        humanHand: [
          makeCard('t12_1', 'slash', 'spade', 8),
          makeCard('t12_2', 'dodge', 'heart', 2),
          makeCard('t12_3', 'ex_nihilo', 'heart', 9),
          makeCard('t12_4', 'qinggang', 'spade', 6),
        ],
        aiHero: 'caocao',
        aiHp: 3,
        aiMaxHp: 4,
        aiHand: [
          makeCard('t12_ai1', 'slash', 'club', 7),
          makeCard('t12_ai2', 'dodge', 'diamond', 5),
          makeCard('t12_ai3', 'peach', 'heart', 3),
        ],
        hint: '先用【无中生有】摸牌、装备【青釭剑】，结合【制衡】滤牌击败对手！',
      }),
  },
];
