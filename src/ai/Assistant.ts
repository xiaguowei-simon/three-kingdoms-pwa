import { CARD_DEFINITIONS } from '@/data/cards/cards';
import { getHero } from '@/data/heroes/heroes';
import { SKILL_DEFINITIONS } from '@/data/skills/skills';
import { getPlayer } from '@/engine/GameState';
import { GameState } from '@/types/game';
import { chooseAIAction } from './AIPlayer';

export interface AssistantSuggestion {
  title: string;
  detail: string;
  recommendedCardIds?: string[];
  recommendedTargetIds?: string[];
}

/**
 * Beginner assistant (Section 17).
 * Strictly operates on legally visible info — never reveals hidden identities!
 */
export function getAssistantSuggestion(
  state: GameState,
  humanId: string
): AssistantSuggestion | null {
  const prompt = state.pendingPrompt;
  if (!prompt || prompt.playerId !== humanId || state.status !== 'playing') {
    return null;
  }

  if (prompt.tutorialHint) {
    return {
      title: '教学指引',
      detail: prompt.tutorialHint,
    };
  }

  const action = chooseAIAction(state, humanId, 'expert');
  const human = getPlayer(state, humanId);
  const nameOf = (id: string) => getHero(getPlayer(state, id).heroId).name;

  switch (action.type) {
    case 'play_card': {
      const card = human.hand.find((c) => c.id === action.cardId);
      const cardName = card ? CARD_DEFINITIONS[action.asCardKey ?? card.key].name : '手牌';
      const targetStr =
        action.targetIds.length > 0
          ? `，目标推荐：${action.targetIds.map(nameOf).join('、')}`
          : '';
      return {
        title: `推荐使用【${cardName}】`,
        detail: `建议打出【${cardName}】${targetStr}，有助于扩大当前局面优势。`,
        recommendedCardIds: [action.cardId, ...(action.extraCardIds ?? [])],
        recommendedTargetIds: action.targetIds,
      };
    }
    case 'activate_skill': {
      const sk = SKILL_DEFINITIONS[action.skillId];
      const targetStr =
        action.targetIds && action.targetIds.length > 0
          ? `，指定 ${action.targetIds.map(nameOf).join('、')}`
          : '';
      return {
        title: `建议发动【${sk.name}】`,
        detail: `当前时机发动【${sk.name}】${targetStr}收益较高。`,
        recommendedCardIds: action.cardIds,
        recommendedTargetIds: action.targetIds,
      };
    }
    case 'end_play_phase':
      return {
        title: '建议结束出牌',
        detail: '当前手牌适合保留防御（如闪、桃或无懈可击），可点击“结束出牌”进入弃牌阶段。',
      };
    case 'discard_cards': {
      const names = action.cardIds
        .map((id) => human.hand.find((c) => c.id === id))
        .filter(Boolean)
        .map((c) => `【${CARD_DEFINITIONS[c!.key].name}】`)
        .join('、');
      return {
        title: '推荐弃牌方案',
        detail: `建议优先弃置价值较低的牌：${names}，保留桃、闪与关键锦囊。`,
        recommendedCardIds: action.cardIds,
      };
    }
    case 'respond_cards': {
      if (action.asSkillId) {
        return {
          title: `建议发动【${SKILL_DEFINITIONS[action.asSkillId].name}】`,
          detail: '可请求同势力队友协助响应，节省自身手牌。',
        };
      }
      const names = action.cardIds
        .map((id) => human.hand.find((c) => c.id === id))
        .filter(Boolean)
        .map((c) => `【${CARD_DEFINITIONS[c!.key].name}】`)
        .join('、');
      return {
        title: '建议响应出牌',
        detail: `建议打出 ${names || '响应牌'} 以避免承受伤害或保护友方。`,
        recommendedCardIds: action.cardIds,
      };
    }
    case 'choose_yes_no':
      return {
        title: action.yes ? '建议选择：发动 / 是' : '建议选择：跳过 / 否',
        detail: action.yes ? '当前发动此效果利大于弊。' : '当前保留资源或跳过更为稳妥。',
      };
    case 'pass':
      return {
        title: '建议跳过 / 保留手牌',
        detail: '当前无需消耗关键响应牌，直接跳过即可。',
      };
    default:
      return {
        title: '操作提示',
        detail: prompt.message,
      };
  }
}
