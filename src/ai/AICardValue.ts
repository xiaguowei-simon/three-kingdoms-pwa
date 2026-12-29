import { CARD_DEFINITIONS, getCardColor, isSlashCard } from '@/data/cards/cards';
import { CardInstance, GameState, PlayerState } from '@/types/game';

/**
 * Evaluate how valuable keeping a card in hand is for `player` (higher = more valuable to keep).
 */
export function evaluateCardKeepValue(
  state: GameState,
  player: PlayerState,
  card: CardInstance
): number {
  const lowHp = player.hp <= 2;
  const key = card.key;
  let score = 35;

  switch (key) {
    case 'peach':
      score = lowHp ? 105 : 88;
      break;
    case 'wine':
      score = lowHp ? 82 : 60;
      break;
    case 'nullification':
      score = 78;
      break;
    case 'dodge':
      score = lowHp ? 76 : 58;
      break;
    case 'ex_nihilo':
      score = 84;
      break;
    case 'indulgence':
    case 'supply_shortage':
      score = 72;
      break;
    case 'snatch':
      score = 74;
      break;
    case 'dismantle':
      score = 65;
      break;
    case 'duel':
      score = 56;
      break;
    case 'barbarians':
    case 'archery':
      score = 62;
      break;
    case 'peach_garden':
      score = lowHp ? 74 : 45;
      break;
    case 'harvest':
      score = 48;
      break;
    case 'collateral':
      score = 42;
      break;
    case 'lightning':
      score = 22;
      break;
    case 'slash':
      score = 46;
      break;
    case 'fire_slash':
    case 'thunder_slash':
      score = 54;
      break;
    default: {
      const def = CARD_DEFINITIONS[key];
      if (def.category === 'equip') {
        if (def.equipSlot === 'armor') score = player.equip.armor ? 26 : 68;
        else if (def.equipSlot === 'horse_plus') score = player.equip.horse_plus ? 24 : 66;
        else if (def.equipSlot === 'horse_minus') score = player.equip.horse_minus ? 22 : 54;
        else if (def.equipSlot === 'weapon') {
          score = key === 'crossbow' ? 68 : player.equip.weapon ? 20 : 52;
        }
      }
      break;
    }
  }

  // Hero-specific card valuation bonuses
  if (player.heroId === 'zhenji' && getCardColor(card.suit) === 'black') score += 20;
  if (player.heroId === 'guanyu' && getCardColor(card.suit) === 'red') score += 12;
  if (player.heroId === 'huatuo' && getCardColor(card.suit) === 'red') score += 24;
  if (player.heroId === 'daqiao' && card.suit === 'diamond') score += 18;
  if (player.heroId === 'ganning' && getCardColor(card.suit) === 'black') score += 14;
  if (player.heroId === 'zhangfei' && isSlashCard(key)) score += 18;
  if (player.heroId === 'huangyueying' && CARD_DEFINITIONS[key].category === 'trick') score += 20;
  if (player.heroId === 'sunshangxiang' && CARD_DEFINITIONS[key].category === 'equip') score += 22;

  // Duplicate excess slashes are worth less unless Zhang Fei or Crossbow
  if (isSlashCard(key) && player.heroId !== 'zhangfei' && player.equip.weapon?.key !== 'crossbow') {
    const slashCount = player.hand.filter((c) => isSlashCard(c.key)).length;
    if (slashCount > 2) score -= 12;
  }

  void state;
  return score;
}
