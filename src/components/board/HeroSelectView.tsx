import React, { useState } from 'react';
import { getHero } from '@/data/heroes/heroes';
import { IDENTITY_INFO } from '@/data/identities/identities';
import { SKILL_DEFINITIONS } from '@/data/skills/skills';
import { GameState, HeroId } from '@/types/game';
import { FactionPill, HeroEmblem, IdentityBadge } from '@/components/common/Artwork';
import { Check, Crown, Heart, ShieldAlert, Star } from 'lucide-react';

interface HeroSelectViewProps {
  game: GameState;
  onSelectHero: (heroId: HeroId) => void;
  onCancel: () => void;
}

export const HeroSelectView: React.FC<HeroSelectViewProps> = ({
  game,
  onSelectHero,
  onCancel,
}) => {
  const human = game.players.find((p) => p.isHuman)!;
  const sel = game.heroSelection!;
  const idInfo = IDENTITY_INFO[human.identity];
  const isLordBonus =
    human.identity === 'lord' &&
    game.config.mode !== 'duel_2p' &&
    game.players.length >= 4;

  const [picked, setPicked] = useState<HeroId>(sel.humanCandidates[0]);
  const lordHero = sel.lordHeroId ? getHero(sel.lordHeroId) : null;

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg-canvas)',
        paddingBottom: 'calc(84px + env(safe-area-inset-bottom, 0px))',
      }}
    >
      {/* Top Bar */}
      <header
        className="glass-bar safe-top hairline-b"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 10,
          paddingLeft: 16,
          paddingRight: 16,
          paddingBottom: 12,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div>
          <h1 className="serif" style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
            点将台 · 选择出战武将
          </h1>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
            {game.players.length} 人场 · {game.config.deckMode === 'ex_junzheng' ? '军争牌堆' : '标准牌堆'}
          </div>
        </div>
        <button type="button" className="btn-secondary pressable" onClick={onCancel}>
          返回
        </button>
      </header>

      <main style={{ maxWidth: 880, width: '100%', margin: '0 auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Secret Identity Reveal Strip */}
        <section
          style={{
            background: 'var(--bg-surface)',
            border: `1px solid ${idInfo.color}66`,
            borderRadius: 16,
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <IdentityBadge identity={human.identity} />
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{idInfo.camp}</span>
              {isLordBonus && (
                <span style={{ fontSize: 12, color: '#E2BC76', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Crown size={13} />
                  主公体力上限 +1
                </span>
              )}
            </div>
            {lordHero && human.identity !== 'lord' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
                <Crown size={13} color="#D1A03E" />
                本局主公已亮将：
                <strong style={{ color: '#F2ECE1' }}>{lordHero.name}</strong>
              </div>
            )}
          </div>
          <div style={{ fontSize: 14, color: 'var(--text-primary)' }}>
            <strong>胜利目标：</strong>
            {idInfo.objective}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', alignItems: 'flex-start', gap: 6 }}>
            <ShieldAlert size={14} style={{ flexShrink: 0, marginTop: 2 }} color="#C89D54" />
            <span>{idInfo.beginnerTip}</span>
          </div>
        </section>

        {/* Candidate Heroes Grid */}
        <section>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 10 }}>
            请从以下 {sel.humanCandidates.length} 位候选武将中选择 1 名（本局不可重复）：
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
              gap: 10,
            }}
          >
            {sel.humanCandidates.map((hid) => {
              const h = getHero(hid);
              const isSelected = picked === hid;
              const effectiveHp = h.maxHp + (isLordBonus ? 1 : 0);

              return (
                <button
                  key={hid}
                  type="button"
                  onClick={() => setPicked(hid)}
                  className="pressable"
                  style={{
                    textAlign: 'left',
                    background: isSelected ? 'rgba(200, 157, 84, 0.14)' : 'var(--bg-surface)',
                    border: `${isSelected ? '1.5px' : '1px'} solid ${
                      isSelected ? 'var(--accent-bronze-bright)' : 'var(--hairline)'
                    }`,
                    borderRadius: 14,
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <HeroEmblem heroId={hid} size={46} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className="serif" style={{ fontSize: 17, fontWeight: 700 }}>
                          {h.name}
                        </span>
                        <FactionPill faction={h.faction} />
                        {isSelected && <Check size={16} color="#E2BC76" style={{ marginLeft: 'auto' }} />}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                        {h.title}
                      </div>
                      <div
                        className="tabular"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          marginTop: 4,
                          fontSize: 12,
                          color: '#E2BC76',
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <Heart size={12} fill="#C43E35" color="#C43E35" />
                          {effectiveHp} 体力
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: 'var(--text-secondary)' }}>
                          难度
                          {Array.from({ length: h.difficulty }).map((_, i) => (
                            <Star key={i} size={10} fill="#C89D54" color="#C89D54" />
                          ))}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Role tags */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {h.roles.map((r) => (
                      <span
                        key={r}
                        style={{
                          fontSize: 11,
                          padding: '1px 7px',
                          borderRadius: 5,
                          background: 'var(--bg-elevated)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {r}
                      </span>
                    ))}
                  </div>

                  {/* Skills */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: '1px solid var(--hairline)', paddingTop: 8 }}>
                    {h.skills.map((sid) => {
                      const sk = SKILL_DEFINITIONS[sid];
                      return (
                        <div key={sid} style={{ fontSize: 12, lineHeight: 1.45 }}>
                          <span style={{ color: '#E2BC76', fontWeight: 700 }}>【{sk.name}】</span>
                          <span style={{ color: 'var(--text-secondary)' }}>{sk.description}</span>
                        </div>
                      );
                    })}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </main>

      {/* Bottom Sticky Confirm Bar */}
      <div
        className="glass-bar safe-bottom hairline-t"
        style={{
          position: 'fixed',
          left: 0,
          right: 0,
          bottom: 0,
          paddingTop: 12,
          paddingLeft: 16,
          paddingRight: 16,
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        <button
          type="button"
          className="btn-primary pressable"
          style={{ width: '100%', maxWidth: 420 }}
          onClick={() => onSelectHero(picked)}
        >
          确认以【{getHero(picked).name}】出征
        </button>
      </div>
    </div>
  );
};
