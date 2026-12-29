import React from 'react';
import { CARD_DEFINITIONS } from '@/data/cards/cards';
import { getHero } from '@/data/heroes/heroes';
import { IDENTITY_INFO } from '@/data/identities/identities';
import { SanitizedPlayerView } from '@/engine/GameState';
import { Identity } from '@/types/game';
import { HeroEmblem, IdentityBadge } from '@/components/common/Artwork';
import { Shield, Sword, Compass, Clock, Layers } from 'lucide-react';

interface PlayerSeatProps {
  player: SanitizedPlayerView;
  distance: number;
  isCurrentTurn: boolean;
  isSelectableTarget: boolean;
  isSelectedTarget: boolean;
  isRecommendedTarget?: boolean;
  invalidReason?: string | null;
  compact?: boolean;
  inferenceHint?: { identity: Identity; confidence: number } | null;
  onClick: () => void;
}

export const PlayerSeat: React.FC<PlayerSeatProps> = ({
  player,
  distance,
  isCurrentTurn,
  isSelectableTarget,
  isSelectedTarget,
  isRecommendedTarget = false,
  invalidReason,
  compact = false,
  inferenceHint,
  onClick,
}) => {
  const hero = getHero(player.heroId);
  const dead = !player.alive;

  const borderColor = isSelectedTarget
    ? '#E2BC76'
    : isSelectableTarget
    ? '#D95248'
    : isCurrentTurn
    ? 'rgba(200, 157, 84, 0.72)'
    : 'rgba(200, 157, 84, 0.18)';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`pressable ${isCurrentTurn && !dead ? 'seat-active' : ''}`}
      title={invalidReason || `${hero.name} · 距离 ${distance}`}
      style={{
        width: compact ? 118 : 152,
        padding: compact ? '6px 8px' : '8px 10px',
        borderRadius: 12,
        background: dead
          ? 'rgba(24, 21, 18, 0.65)'
          : isSelectedTarget
          ? 'rgba(185, 59, 50, 0.24)'
          : 'var(--bg-surface)',
        border: `${isSelectedTarget || isSelectableTarget ? '1.5px' : '1px'} solid ${borderColor}`,
        boxShadow: isRecommendedTarget ? '0 0 0 2px #52b788' : undefined,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        textAlign: 'left',
        opacity: dead ? 0.58 : 1,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Top row: Portrait + Name + Identity */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <HeroEmblem heroId={player.heroId} size={compact ? 30 : 36} dead={dead} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 3 }}>
            <span
              className="serif"
              style={{
                fontSize: compact ? 12 : 14,
                fontWeight: 700,
                color: dead ? '#8C8174' : '#F2ECE1',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {hero.name}
            </span>
            <IdentityBadge identity={player.identity} compact />
          </div>

          {/* HP beads row */}
          <div
            className="tabular"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 2,
              marginTop: 3,
              fontSize: 10,
              color: 'var(--text-secondary)',
            }}
          >
            {Array.from({ length: Math.min(5, player.maxHp) }).map((_, i) => (
              <span
                key={i}
                style={{
                  width: compact ? 6 : 7,
                  height: compact ? 6 : 7,
                  borderRadius: '50%',
                  background:
                    i < player.hp
                      ? player.hp === 1
                        ? '#D95248'
                        : '#4C9A6F'
                      : 'rgba(255,255,255,0.14)',
                  display: 'inline-block',
                  flexShrink: 0,
                }}
              />
            ))}
            <span style={{ marginLeft: 3, fontSize: 10 }}>
              {player.hp}/{player.maxHp}
            </span>
          </div>
        </div>
      </div>

      {/* Hand count & Distance row (cleanly separated so nothing ever overflows) */}
      <div
        className="tabular"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 11,
          color: 'var(--text-secondary)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }} title="手牌数">
          <Layers size={10} />
          手牌 {player.handCount}
        </span>
        {!dead && (
          <span style={{ color: '#C89D54', fontWeight: 600 }} title="与你距离">
            距 {distance}
          </span>
        )}
      </div>

      {/* Equipment & Judge Zone Summary */}
      {(player.equip.weapon ||
        player.equip.armor ||
        player.equip.horse_minus ||
        player.equip.horse_plus ||
        player.judgeZone.length > 0) && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 3,
            fontSize: 10,
            lineHeight: 1.2,
          }}
        >
          {player.equip.weapon && (
            <span style={tagStyle('#7C5620')}>
              <Sword size={9} />
              {CARD_DEFINITIONS[player.equip.weapon.key].name.slice(0, 3)}
            </span>
          )}
          {player.equip.armor && (
            <span style={tagStyle('#2D4F7C')}>
              <Shield size={9} />
              {CARD_DEFINITIONS[player.equip.armor.key].name.slice(0, 3)}
            </span>
          )}
          {player.equip.horse_minus && (
            <span style={tagStyle('#2A5B44')}>
              <Compass size={9} />
              -1
            </span>
          )}
          {player.equip.horse_plus && (
            <span style={tagStyle('#2A5B44')}>
              <Compass size={9} />
              +1
            </span>
          )}
          {player.judgeZone.map((j) => (
            <span key={j.card.id} style={tagStyle('#9C352C')}>
              <Clock size={9} />
              {CARD_DEFINITIONS[j.trickKey].name.slice(0, 1)}
            </span>
          ))}
        </div>
      )}

      {/* Optional AI Inference Hint (strictly off by default unless user enables in Settings) */}
      {!dead && !player.identity && inferenceHint && (
        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
          推测：{IDENTITY_INFO[inferenceHint.identity].name} {Math.round(inferenceHint.confidence * 100)}%
        </div>
      )}

      {dead && (
        <div style={{ fontSize: 10, color: '#B93B32', fontWeight: 700, textAlign: 'center' }}>
          已阵亡
        </div>
      )}
    </button>
  );
};

function tagStyle(bg: string): React.CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 2,
    padding: '1px 4px',
    borderRadius: 4,
    background: `${bg}44`,
    border: `1px solid ${bg}aa`,
    color: '#EDE4D3',
  };
}
