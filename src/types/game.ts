// ============================================================================
// Core Types for Three Kingdoms Card Battle PWA (三国杀·群雄逐鹿)
// Pure data-driven, serializable types shared across Engine, AI, Gallery & UI
// ============================================================================

export type Suit = 'spade' | 'heart' | 'club' | 'diamond';
export type CardColor = 'red' | 'black';
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;

export type CardCategory = 'basic' | 'trick' | 'delayed_trick' | 'equip';
export type EquipSlot = 'weapon' | 'armor' | 'horse_minus' | 'horse_plus' | 'treasure';

export type CardKey =
  // Basic (6)
  | 'slash'
  | 'fire_slash'
  | 'thunder_slash'
  | 'dodge'
  | 'peach'
  | 'wine'
  // Normal Trick (10)
  | 'duel'
  | 'dismantle'
  | 'snatch'
  | 'ex_nihilo'
  | 'barbarians'
  | 'archery'
  | 'peach_garden'
  | 'harvest'
  | 'collateral'
  | 'nullification'
  // Delayed Trick (3)
  | 'indulgence'
  | 'lightning'
  | 'supply_shortage'
  // Weapons (11)
  | 'crossbow'
  | 'double_swords'
  | 'qinggang'
  | 'green_dragon'
  | 'serpent_spear'
  | 'axe'
  | 'halberd'
  | 'kylin_bow'
  | 'guding_blade'
  | 'ice_sword'
  | 'zhuque_fan'
  // Armors (4)
  | 'bagua'
  | 'renwang_shield'
  | 'vine_armor'
  | 'silver_lion'
  // Horses (7)
  | 'chitu'
  | 'dayuan'
  | 'zixing'
  | 'dilu'
  | 'jueying'
  | 'zhuahuang'
  | 'hualiu';

export type DamageElement = 'normal' | 'fire' | 'thunder';
export type DeckMode = 'standard' | 'ex_junzheng';
export type GameMode = 'duel_2p' | 'identity_4p' | 'identity_5p' | 'identity_6p' | 'identity_7p' | 'identity_8p' | 'tutorial';

export type Identity = 'lord' | 'loyalist' | 'rebel' | 'renegade';
export type Faction = 'wei' | 'shu' | 'wu' | 'qun';
export type Gender = 'male' | 'female';
export type AIDifficulty = 'novice' | 'normal' | 'advanced' | 'expert' | 'master';

export type Phase = 'start' | 'judge' | 'draw' | 'play' | 'discard' | 'end';

export type HeroRoleTag = '输出' | '防御' | '控制' | '辅助' | '摸牌' | '爆发' | '回复' | '综合';
export type SkillType = 'active' | 'trigger' | 'compulsory' | 'lord' | 'limited';

export type HeroId =
  // Wei (7)
  | 'caocao'
  | 'simayi'
  | 'xiahoudun'
  | 'zhangliao'
  | 'xuchu'
  | 'guojia'
  | 'zhenji'
  // Shu (7)
  | 'liubei'
  | 'guanyu'
  | 'zhangfei'
  | 'zhugeliang'
  | 'zhaoyun'
  | 'machao'
  | 'huangyueying'
  // Wu (8)
  | 'sunquan'
  | 'ganning'
  | 'lumeng'
  | 'huanggai'
  | 'zhouyu'
  | 'daqiao'
  | 'luxun'
  | 'sunshangxiang'
  // Qun (3)
  | 'huatuo'
  | 'lvbu'
  | 'diaochan';

export type SkillId =
  | 'jianxiong'
  | 'hujia'
  | 'fankui'
  | 'guicai'
  | 'ganglie'
  | 'tuxi'
  | 'luoyi'
  | 'tiandu'
  | 'yiji'
  | 'luoshen'
  | 'qingguo'
  | 'rende'
  | 'jijiang'
  | 'wusheng'
  | 'paoxiao'
  | 'guanxing'
  | 'kongcheng'
  | 'longdan'
  | 'mashu'
  | 'tieqi'
  | 'jizhi'
  | 'qicai'
  | 'zhiheng'
  | 'jiuyuan'
  | 'qixi'
  | 'keji'
  | 'kurou'
  | 'yingzi'
  | 'fanjian'
  | 'guose'
  | 'liuli'
  | 'qianxun'
  | 'lianying'
  | 'jieyin'
  | 'xiaoji'
  | 'qingnang'
  | 'jijiu'
  | 'wushuang'
  | 'lijian'
  | 'biyue';

export interface CardDefinition {
  key: CardKey;
  name: string;
  category: CardCategory;
  equipSlot?: EquipSlot;
  weaponRange?: number;
  distanceMod?: number; // -1 for offensive horse, +1 for defensive horse
  element?: DamageElement;
  effect: string;
  usageCondition: string;
  timing: string;
  targetDesc: string;
  distanceDesc: string;
  synergies: string;
  counters: string;
  standardCount: number;
  junzhengCount: number;
}

export interface CardInstance {
  id: string; // Unique instance id e.g. 'std_001'
  key: CardKey;
  suit: Suit;
  rank: Rank;
  virtualFrom?: string[]; // Underlying card ids when transformed by skill (e.g. 武圣, 龙胆, 国色)
}

export interface SkillDefinition {
  id: SkillId;
  name: string;
  type: SkillType;
  heroId: HeroId;
  timing: string;
  description: string;
  tips: string;
}

export interface HeroDefinition {
  id: HeroId;
  name: string;
  title: string;
  faction: Faction;
  maxHp: number;
  gender: Gender;
  roles: HeroRoleTag[];
  difficulty: 1 | 2 | 3 | 4 | 5;
  beginnerRating: 1 | 2 | 3 | 4 | 5;
  skills: SkillId[];
  synergies: string[];
  monogram: string; // Single classical character for emblem
  quote: string;
}

export interface EquipmentZone {
  weapon: CardInstance | null;
  armor: CardInstance | null;
  horse_minus: CardInstance | null;
  horse_plus: CardInstance | null;
  treasure: CardInstance | null;
}

export interface DelayedTrickSlot {
  card: CardInstance;
  trickKey: 'indulgence' | 'lightning' | 'supply_shortage';
}

export interface TurnFlags {
  slashUsedCount: number;
  wineUsedCount: number;
  wineBuffActive: boolean;
  luoyiActive: boolean;
  playedOrDisposedSlash: boolean;
  rendeGivenCount: number;
  rendeHealedThisTurn: boolean;
  usedOnceSkills: SkillId[];
  skipJudge: boolean;
  skipDraw: boolean;
  skipPlay: boolean;
  skipDiscard: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  seatIndex: number;
  isHuman: boolean;
  aiDifficulty?: AIDifficulty;
  identity: Identity;
  identityRevealed: boolean;
  heroId: HeroId;
  hp: number;
  maxHp: number;
  alive: boolean;
  hand: CardInstance[];
  equip: EquipmentZone;
  judgeZone: DelayedTrickSlot[];
  /** Number of chained damage/extra states for extensibility */
  extraTurnQueued: boolean;
  /** Per-game stats for this player */
  stats: {
    damageDealt: number;
    damageTaken: number;
    kills: number;
    rescues: number;
    cardsUsed: number;
    skillsActivated: number;
  };
}

export interface GameLogEntry {
  id: string;
  turn: number;
  round: number;
  timestamp: number;
  type: 'phase' | 'card' | 'skill' | 'damage' | 'heal' | 'death' | 'identity' | 'judge' | 'system';
  actorId?: string;
  targetIds?: string[];
  text: string;
}

export interface VisualEffectEvent {
  id: string;
  type: 'card_play' | 'damage' | 'heal' | 'skill' | 'dying' | 'death' | 'judge' | 'equip';
  sourceId?: string;
  targetId?: string;
  label: string;
  amount?: number;
  element?: DamageElement;
  card?: CardInstance;
  createdAt: number;
}

export interface IdentityBelief {
  loyalist: number;
  rebel: number;
  renegade: number;
  hostilityToLord: number;
  helpToLord: number;
}

export interface AIInferenceState {
  /** Beliefs keyed by playerId (only for unrevealed non-lord players) */
  beliefs: Record<string, IdentityBelief>;
}

// ============================================================================
// Pending Prompt & Action Contract (Unified for Human & AI)
// ============================================================================

export type PromptType =
  | 'play_phase'
  | 'discard_phase'
  | 'respond_dodge'
  | 'respond_slash'
  | 'respond_peach'
  | 'respond_nullification'
  | 'choose_yes_no'
  | 'choose_card_from_player'
  | 'choose_harvest_card'
  | 'choose_guanxing'
  | 'choose_suit'
  | 'choose_cards'
  | 'choose_target'
  | 'choose_yiji_give'
  | 'choose_double_swords';

export interface PendingPrompt {
  id: string;
  type: PromptType;
  playerId: string;
  message: string;
  detail?: string;
  /** For discard / choose_cards */
  minCards?: number;
  maxCards?: number;
  /** Allowed card IDs or suit/color filter */
  allowedCardIds?: string[];
  /** Allowed target player IDs */
  allowedTargetIds?: string[];
  /** For choose_card_from_player */
  targetPlayerId?: string;
  includeHand?: boolean;
  includeEquip?: boolean;
  includeJudge?: boolean;
  /** For harvest */
  harvestCards?: CardInstance[];
  /** For guanxing */
  guanxingCards?: CardInstance[];
  /** For yiji */
  yijiCards?: CardInstance[];
  /** For yes/no skill/equipment triggers */
  skillOrEquipName?: string;
  /** For respond_peach */
  dyingPlayerId?: string;
  allowWine?: boolean;
  /** For respond_dodge / respond_slash */
  requiredCount?: number;
  /** Can the player cancel/pass? */
  canPass: boolean;
  /** Source / card context */
  sourcePlayerId?: string;
  triggerCard?: CardInstance;
  /** Optional tutorial hint */
  tutorialHint?: string;
}

export type PlayerAction =
  | { type: 'end_play_phase' }
  | {
      type: 'play_card';
      cardId: string;
      targetIds: string[];
      extraCardIds?: string[];
      asCardKey?: CardKey;
    }
  | {
      type: 'activate_skill';
      skillId: SkillId;
      cardIds?: string[];
      targetIds?: string[];
      extraData?: Record<string, unknown>;
    }
  | { type: 'discard_cards'; cardIds: string[] }
  | {
      type: 'respond_cards';
      cardIds: string[];
      asSkillId?: SkillId;
      useEquip?: CardKey;
    }
  | { type: 'pass' }
  | { type: 'choose_yes_no'; yes: boolean }
  | {
      type: 'choose_card_from_player';
      zone: 'hand' | 'equip' | 'judge';
      cardId?: string; // for equip/judge; for hand, index or omitted picks blind slot
      handIndex?: number;
    }
  | { type: 'choose_harvest_card'; cardId: string }
  | { type: 'choose_guanxing'; topCardIds: string[]; bottomCardIds: string[] }
  | { type: 'choose_suit'; suit: Suit }
  | { type: 'choose_target'; targetId: string }
  | { type: 'choose_yiji_give'; targetId: string; cardIds: string[] }
  | { type: 'choose_double_swords'; choice: 'discard' | 'source_draw' };

// ============================================================================
// Serializable Resolution Stack Frames
// ============================================================================

export type ResolutionFrame =
  | {
      kind: 'turn_phase';
      playerId: string;
      phase: Phase;
      substep: number;
    }
  | {
      kind: 'use_card';
      sourceId: string;
      card: CardInstance;
      effectiveKey: CardKey;
      targets: string[];
      targetIndex: number;
      step: 'init' | 'check_nullify' | 'resolve_target' | 'done';
      nullified?: boolean;
      extraTargetId?: string; // For collateral (借刀杀人) victim
      sourceWeaponCard?: CardInstance;
      /** Track cards still on table for 奸雄 / cleanup */
      tableCards: CardInstance[];
      damageBoost?: number;
    }
  | {
      kind: 'slash_target';
      sourceId: string;
      targetId: string;
      card: CardInstance;
      element: DamageElement;
      damageAmount: number;
      ignoreArmor: boolean;
      unblockable: boolean;
      requiredDodges: number;
      dodgedCount: number;
      step:
        | 'start'
        | 'double_swords'
        | 'tieqi'
        | 'liuli'
        | 'armor_check'
        | 'bagua_check'
        | 'wait_dodge'
        | 'after_dodge_axe'
        | 'after_dodge_green_dragon'
        | 'hit_ice_sword'
        | 'hit_kylin_bow'
        | 'deal_damage'
        | 'done';
      tableCards: CardInstance[];
    }
  | {
      kind: 'nullification';
      trickName: string;
      targetName: string;
      isCountering: boolean;
      currentlyNullified: boolean;
      askerOrder: string[];
      askerIndex: number;
      parentCallback: 'use_card' | 'delayed_trick' | 'harvest_target' | 'duel' | 'collateral';
    }
  | {
      kind: 'judge';
      playerId: string;
      reason:
        | 'indulgence'
        | 'lightning'
        | 'supply_shortage'
        | 'bagua'
        | 'ganglie'
        | 'luoshen'
        | 'tieqi';
      step: 'flip' | 'guicai' | 'tiandu' | 'finish';
      judgeCard?: CardInstance;
      guicaiOrder?: string[];
      guicaiIndex?: number;
    }
  | {
      kind: 'damage';
      sourceId: string | null;
      targetId: string;
      amount: number;
      element: DamageElement;
      card?: CardInstance;
      tableCards?: CardInstance[];
      step: 'modify' | 'apply' | 'after_jianxiong' | 'after_fankui' | 'after_ganglie' | 'after_yiji' | 'check_dying' | 'done';
      actualDamage: number;
      yijiRemaining: number;
    }
  | {
      kind: 'dying';
      dyingPlayerId: string;
      killerId: string | null;
      askerOrder: string[];
      askerIndex: number;
      step: 'ask_peach' | 'resolve_death' | 'done';
    }
  | {
      kind: 'death';
      victimId: string;
      killerId: string | null;
    }
  | {
      kind: 'duel';
      sourceId: string;
      targetId: string;
      currentResponderId: string;
      otherId: string;
      card: CardInstance;
      requiredSlashes: number;
      slashesPlayed: number;
      damageBoost: number;
      step: 'check_nullify' | 'ask_slash' | 'done';
      nullified?: boolean;
    }
  | {
      kind: 'harvest';
      sourceId: string;
      targets: string[];
      targetIndex: number;
      revealedCards: CardInstance[];
      step: 'init' | 'check_nullify' | 'pick' | 'cleanup';
      nullified?: boolean;
    }
  | {
      kind: 'collateral';
      sourceId: string;
      holderId: string;
      victimId: string;
      card: CardInstance;
      step: 'check_nullify' | 'ask_slash' | 'done';
      nullified?: boolean;
    }
  | {
      kind: 'delayed_trick_resolve';
      playerId: string;
      slot: DelayedTrickSlot;
      step: 'check_nullify' | 'judge' | 'apply';
      nullified?: boolean;
      judgeResult?: CardInstance;
    }
  | {
      kind: 'pick_card_from_player';
      actorId: string;
      targetId: string;
      mode: 'discard' | 'obtain';
      includeHand: boolean;
      includeEquip: boolean;
      includeJudge: boolean;
      reason: string;
      remainingPicks?: number;
    }
  | {
      kind: 'skill_luoshen';
      playerId: string;
      step: 'ask' | 'judge' | 'after_judge';
      lastJudgeCard?: CardInstance;
    }
  | {
      kind: 'skill_guanxing';
      playerId: string;
      cards: CardInstance[];
      step: 'prompt' | 'done';
    }
  | {
      kind: 'skill_tuxi';
      playerId: string;
      step: 'ask' | 'pick_targets';
      pickedTargetIds: string[];
    }
  | {
      kind: 'skill_ganglie';
      sourceId: string; // Xiahou Dun
      targetId: string; // Damager
      step: 'judge' | 'after_judge' | 'ask_discard';
      judgeResult?: CardInstance;
    }
  | {
      kind: 'skill_yiji';
      playerId: string;
      cards: CardInstance[];
    }
  | {
      kind: 'skill_fanjian';
      sourceId: string;
      targetId: string;
      step: 'ask_suit' | 'reveal';
      chosenSuit?: Suit;
    }
  | {
      kind: 'skill_jijiang';
      lordId: string;
      purpose: 'respond_slash' | 'use_slash';
      askerOrder: string[];
      askerIndex: number;
      targetId?: string;
    }
  | {
      kind: 'skill_hujia';
      lordId: string;
      askerOrder: string[];
      askerIndex: number;
    };

export interface GameConfig {
  mode: GameMode;
  deckMode: DeckMode;
  playerCount: number;
  aiDifficulty: AIDifficulty;
  heroChoiceCount: number; // 3, 5, etc.
  humanName: string;
  seed?: number;
  /** Custom identity counts override if provided */
  identityDistribution?: Identity[];
  /** Tutorial lesson id if in tutorial mode */
  tutorialId?: string;
}

export interface HeroSelectionState {
  lordId: string;
  lordCandidates: HeroId[];
  lordHeroId?: HeroId;
  humanCandidates: HeroId[];
  humanSelectedHeroId?: HeroId;
  assignedHeroes: Record<string, HeroId>;
  stage: 'lord_pick' | 'player_pick' | 'complete';
}

export interface GameResult {
  winnerFaction: 'lord_loyalist' | 'rebel' | 'renegade' | 'player_duel';
  winnerIds: string[];
  humanWon: boolean;
  reason: string;
  turns: number;
  rounds: number;
  finishedAt: number;
}

export interface GameState {
  id: string;
  version: number;
  config: GameConfig;
  status: 'hero_select' | 'playing' | 'finished';
  rngState: number;
  round: number;
  turnCount: number;
  currentTurnPlayerId: string;
  currentPhase: Phase;
  turnFlags: TurnFlags;
  players: PlayerState[];
  drawPile: CardInstance[];
  discardPile: CardInstance[];
  /** Cards currently in active resolution (not in hand, draw, or discard) */
  activeTableCards: CardInstance[];
  stack: ResolutionFrame[];
  pendingPrompt: PendingPrompt | null;
  heroSelection?: HeroSelectionState;
  aiInference: AIInferenceState;
  logs: GameLogEntry[];
  fxQueue: VisualEffectEvent[];
  result?: GameResult;
  /** Last judge result cached for frame handoff */
  lastJudgeCard?: CardInstance;
  /** Last nullification result cached for frame handoff */
  lastNullified?: boolean;
  /** Safety counter to guarantee termination */
  lastUpdatedAt: number;
}

export interface UserSettings {
  playerName: string;
  animationEnabled: boolean;
  fastAnimation: boolean;
  soundEnabled: boolean;
  soundVolume: number; // 0..1
  aiSpeed: 'slow' | 'normal' | 'fast';
  playMode: 'click_confirm' | 'drag' | 'quick';
  showAssistant: boolean;
  showAIInferenceHint: boolean;
  defaultDeckMode: DeckMode;
  defaultDifficulty: AIDifficulty;
  favoriteHeroes: HeroId[];
  completedTutorials: string[];
}

export interface MatchRecord {
  id: string;
  date: number;
  mode: GameMode;
  playerCount: number;
  deckMode: DeckMode;
  aiDifficulty: AIDifficulty;
  humanHeroId: HeroId;
  humanIdentity: Identity;
  won: boolean;
  winnerFaction: GameResult['winnerFaction'];
  reason: string;
  turns: number;
  damageDealt: number;
  damageTaken: number;
  kills: number;
  rescues: number;
  cardsUsed: number;
  skillsActivated: number;
}
