import React, { useRef } from 'react';
import { CARD_DEFINITIONS, formatRank, getCardColor, SUIT_SYMBOL } from '@/data/cards/cards';
import { CardInstance } from '@/types/game';
import { CardKeyIcon } from '@/components/common/Artwork';

interface GameCardProps {
  card: CardInstance;
  selected?: boolean;
  disabled?: boolean;
  recommended?: boolean;
  compact?: boolean;
  reason?: string;
  onClick?: () => void;
  onLongPress?: () => void;
  onDragPlay?: () => void;
}

const CATEGORY_LABEL: Record<string, string> = {
  basic: '基本',
  trick: '锦囊',
  delayed_trick: '延时',
  equip: '装备',
};

export const GameCard: React.FC<GameCardProps> = ({
  card,
  selected = false,
  disabled = false,
  recommended = false,
  compact = false,
  reason,
  onClick,
  onLongPress,
  onDragPlay,
}) => {
  const def = CARD_DEFINITIONS[card.key];
  const isRed = getCardColor(card.suit) === 'red';
  const suitColor = isRed ? '#B22E26' : '#1E1A16';

  const timerRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const longPressedRef = useRef(false);

  const handlePointerDown = (e: React.PointerEvent) => {
    longPressedRef.current = false;
    startYRef.current = e.clientY;
    if (onLongPress) {
      timerRef.current = window.setTimeout(() => {
        longPressedRef.current = true;
        onLongPress();
      }, 480);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    // Drag upward > 48px triggers quick drag-to-play if enabled!
    if (
      !disabled &&
      onDragPlay &&
      startYRef.current !== null &&
      startYRef.current - e.clientY > 48 &&
      !longPressedRef.current
    ) {
      onDragPlay();
    }
    startYRef.current = null;
  };

  const handlePointerCancel = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startYRef.current = null;
  };

  const handleClick = () => {
    if (longPressedRef.current) {
      longPressedRef.current = false;
      return;
    }
    onClick?.();
  };

  const classes = [
    'game-card',
    selected ? 'game-card--selected' : '',
    disabled ? 'game-card--disabled' : '',
    recommended ? 'game-card--recommended' : '',
    compact ? 'game-card--compact' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type="button"
      className={classes}
      onClick={handleClick}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onPointerLeave={handlePointerCancel}
      title={reason || `${def.name}：${def.effect}`}
      aria-label={`${SUIT_SYMBOL[card.suit]}${formatRank(card.rank)} ${def.name}`}
      aria-pressed={selected}
    >
      {/* Top row: Suit + Rank + Category tag */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', width: '100%' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.05, color: suitColor }}>
          <span className="tabular" style={{ fontSize: compact ? 11 : 12, fontWeight: 800 }}>
            {formatRank(card.rank)}
          </span>
          <span style={{ fontSize: compact ? 11 : 13 }}>{SUIT_SYMBOL[card.suit]}</span>
        </div>
        <span
          style={{
            fontSize: 9,
            fontWeight: 700,
            padding: '1px 4px',
            borderRadius: 4,
            background: 'rgba(130, 96, 48, 0.16)',
            color: '#6B4E23',
          }}
        >
          {CATEGORY_LABEL[def.category]}
        </span>
      </div>

      {/* Center Emblem */}
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flex: 1 }}>
        <CardKeyIcon cardKey={card.key} category={def.category} size={compact ? 18 : 24} />
      </div>

      {/* Bottom Name & Range */}
      <div style={{ width: '100%', textAlign: 'center' }}>
        <div
          className="serif"
          style={{
            fontSize: def.name.length >= 4 ? (compact ? 11 : 12) : compact ? 13 : 15,
            fontWeight: 800,
            color: '#1C1612',
            lineHeight: 1.15,
            letterSpacing: '-0.02em',
          }}
        >
          {def.name}
        </div>
        {def.weaponRange && (
          <div className="tabular" style={{ fontSize: 9, color: '#74572C', fontWeight: 700 }}>
            范围 {def.weaponRange}
          </div>
        )}
        {def.distanceMod && (
          <div className="tabular" style={{ fontSize: 9, color: '#2A5B44', fontWeight: 700 }}>
            距离 {def.distanceMod > 0 ? `+${def.distanceMod}` : def.distanceMod}
          </div>
        )}
      </div>
    </button>
  );
};
