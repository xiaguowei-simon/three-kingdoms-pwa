import { GameMode, Identity } from '@/types/game';

export interface IdentityInfo {
  id: Identity;
  name: string;
  shortName: string;
  camp: string;
  objective: string;
  beginnerTip: string;
  color: string;
}

export const IDENTITY_INFO: Record<Identity, IdentityInfo> = {
  lord: {
    id: 'lord',
    name: '主公',
    shortName: '主',
    camp: '主忠阵营',
    objective: '消灭所有反贼与内奸，并保持自己存活。',
    beginnerTip: '身份全场公开，4人及以上模式额外获得1点体力上限。注意辨别忠奸，切忌误杀忠臣（误杀需弃置全部手牌与装备）。',
    color: '#D1A03E',
  },
  loyalist: {
    id: 'loyalist',
    name: '忠臣',
    shortName: '忠',
    camp: '主忠阵营',
    objective: '不惜代价保护主公存活，协助消灭所有反贼和内奸。',
    beginnerTip: '尽早通过协助主公、打击反贼表明立场，同时留好桃与无懈可击保护主公度过爆发回合。',
    color: '#4277AC',
  },
  rebel: {
    id: 'rebel',
    name: '反贼',
    shortName: '反',
    camp: '反贼阵营',
    objective: '击杀主公即可全员获胜（除非场上仅剩内奸与主公单挑）。',
    beginnerTip: '集中火力压制主公血线或清除强力忠臣；任意角色击杀反贼可立即摸 3 张牌，注意保护残血同伴。',
    color: '#C43E35',
  },
  renegade: {
    id: 'renegade',
    name: '内奸',
    shortName: '内',
    camp: '独立阵营',
    objective: '消灭除主公外的所有其他角色，最后单挑击败主公。',
    beginnerTip: '核心策略是“控场平衡”：前期助弱抑强、保存实力，切勿让主公过早阵亡，待局势明朗后收割残局。',
    color: '#8A5699',
  },
};

/** Default identity distribution per player count (matches spec Section 4) */
export function getDefaultIdentities(playerCount: number, mode: GameMode): Identity[] {
  if (mode === 'duel_2p' || playerCount === 2) {
    return ['lord', 'rebel'];
  }
  switch (playerCount) {
    case 4:
      return ['lord', 'loyalist', 'rebel', 'renegade'];
    case 5:
      return ['lord', 'loyalist', 'rebel', 'rebel', 'renegade'];
    case 6:
      return ['lord', 'loyalist', 'rebel', 'rebel', 'rebel', 'renegade'];
    case 7:
      return ['lord', 'loyalist', 'loyalist', 'rebel', 'rebel', 'rebel', 'renegade'];
    case 8:
    default:
      return ['lord', 'loyalist', 'loyalist', 'rebel', 'rebel', 'rebel', 'rebel', 'renegade'];
  }
}

export const MODE_DESCRIPTIONS: Record<
  GameMode,
  { name: string; playerCount: number; summary: string; isStandardIdentity: boolean }
> = {
  duel_2p: {
    name: '2 人练习对战',
    playerCount: 2,
    summary: '简化单挑练习规则（1 主公 vs 1 反贼，无额外主公血量），快速上手熟悉出牌与技能。',
    isStandardIdentity: false,
  },
  identity_4p: {
    name: '4 人标准身份场',
    playerCount: 4,
    summary: '1 主公 · 1 忠臣 · 1 反贼 · 1 内奸，节奏紧凑明快。',
    isStandardIdentity: true,
  },
  identity_5p: {
    name: '5 人经典身份场',
    playerCount: 5,
    summary: '1 主公 · 1 忠臣 · 2 反贼 · 1 内奸，最经典均衡的博弈格局。',
    isStandardIdentity: true,
  },
  identity_6p: {
    name: '6 人身份场',
    playerCount: 6,
    summary: '1 主公 · 1 忠臣 · 3 反贼 · 1 内奸，反贼攻势凶猛，考验控场。',
    isStandardIdentity: true,
  },
  identity_7p: {
    name: '7 人身份场',
    playerCount: 7,
    summary: '1 主公 · 2 忠臣 · 3 反贼 · 1 内奸，多阵营联合作战。',
    isStandardIdentity: true,
  },
  identity_8p: {
    name: '8 人军争大场',
    playerCount: 8,
    summary: '1 主公 · 2 忠臣 · 4 反贼 · 1 内奸，完整身份局史诗混战。',
    isStandardIdentity: true,
  },
  tutorial: {
    name: '互动教学关',
    playerCount: 2,
    summary: '固定场景与引导提示，零基础循序掌握全部核心规则。',
    isStandardIdentity: false,
  },
};
