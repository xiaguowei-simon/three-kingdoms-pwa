import React, { useMemo, useState } from 'react';
import { getHero } from '@/data/heroes/heroes';
import { IDENTITY_INFO, MODE_DESCRIPTIONS } from '@/data/identities/identities';
import { useGameStore } from '@/store/gameStore';
import { HeroId, Identity, MatchRecord } from '@/types/game';
import { HeroEmblem, IdentityBadge } from '@/components/common/Artwork';
import { ArrowLeft, Trash2 } from 'lucide-react';

export const StatisticsPage: React.FC = () => {
  const { matches, navigate, resetMatches } = useGameStore();
  const [selectedMatch, setSelectedMatch] = useState<MatchRecord | null>(null);

  const summary = useMemo(() => {
    const total = matches.length;
    const wins = matches.filter((m) => m.won).length;
    const losses = total - wins;
    const rate = total > 0 ? Math.round((wins / total) * 100) : 0;

    const byId: Record<Identity, { total: number; wins: number }> = {
      lord: { total: 0, wins: 0 },
      loyalist: { total: 0, wins: 0 },
      rebel: { total: 0, wins: 0 },
      renegade: { total: 0, wins: 0 },
    };
    const byHero: Record<string, { total: number; wins: number }> = {};

    let kills = 0;
    let rescues = 0;
    let dmgDealt = 0;
    let dmgTaken = 0;
    let cardsUsed = 0;
    let skillsActivated = 0;

    for (const m of matches) {
      byId[m.humanIdentity].total += 1;
      if (m.won) byId[m.humanIdentity].wins += 1;
      if (!byHero[m.humanHeroId]) byHero[m.humanHeroId] = { total: 0, wins: 0 };
      byHero[m.humanHeroId].total += 1;
      if (m.won) byHero[m.humanHeroId].wins += 1;
      kills += m.kills;
      rescues += m.rescues;
      dmgDealt += m.damageDealt;
      dmgTaken += m.damageTaken;
      cardsUsed += m.cardsUsed;
      skillsActivated += m.skillsActivated;
    }

    const heroRanking = Object.entries(byHero)
      .map(([hid, s]) => ({ heroId: hid as HeroId, ...s }))
      .sort((a, b) => b.total - a.total);

    return {
      total,
      wins,
      losses,
      rate,
      byId,
      heroRanking,
      kills,
      rescues,
      dmgDealt,
      dmgTaken,
      cardsUsed,
      skillsActivated,
    };
  }, [matches]);

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg-canvas)', paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))' }}>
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button type="button" className="btn-ghost pressable" onClick={() => navigate('home')}>
            <ArrowLeft size={18} />
          </button>
          <h1 className="serif" style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
            战绩统计
          </h1>
        </div>
        {matches.length > 0 && (
          <button
            type="button"
            className="btn-ghost pressable"
            onClick={() => {
              if (window.confirm('确定清空本地所有战绩记录吗？')) resetMatches();
            }}
          >
            <Trash2 size={15} />
            清空记录
          </button>
        )}
      </header>

      <main style={{ maxWidth: 860, margin: '0 auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Overall Overview */}
        <section
          className="tabular"
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--hairline)',
            borderRadius: 14,
            padding: 16,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))',
            gap: 12,
          }}
        >
          <StatItem label="总对局" value={`${summary.total}`} />
          <StatItem label="总胜场" value={`${summary.wins}`} highlight />
          <StatItem label="总败场" value={`${summary.losses}`} />
          <StatItem label="总胜率" value={`${summary.rate}%`} highlight />
          <StatItem label="累计击杀" value={`${summary.kills}`} />
          <StatItem label="累计救援" value={`${summary.rescues}`} />
          <StatItem label="造成伤害" value={`${summary.dmgDealt}`} />
          <StatItem label="承受伤害" value={`${summary.dmgTaken}`} />
          <StatItem label="使用卡牌" value={`${summary.cardsUsed}`} />
          <StatItem label="发动技能" value={`${summary.skillsActivated}`} />
        </section>

        {/* Per-Identity Win Rate */}
        <section
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--hairline)',
            borderRadius: 14,
            padding: 16,
          }}
        >
          <h2 className="serif" style={{ margin: '0 0 12px', fontSize: 16, color: '#E2BC76' }}>
            各身份胜率
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
            {(['lord', 'loyalist', 'rebel', 'renegade'] as Identity[]).map((id) => {
              const s = summary.byId[id];
              const pct = s.total > 0 ? Math.round((s.wins / s.total) * 100) : 0;
              return (
                <div
                  key={id}
                  className="tabular"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--bg-elevated)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <IdentityBadge identity={id} />
                    <strong style={{ color: '#E2BC76' }}>{pct}%</strong>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {s.wins} 胜 / {s.total} 局
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Most Used Heroes */}
        {summary.heroRanking.length > 0 && (
          <section
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--hairline)',
              borderRadius: 14,
              padding: 16,
            }}
          >
            <h2 className="serif" style={{ margin: '0 0 12px', fontSize: 16, color: '#E2BC76' }}>
              常用武将与胜率
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {summary.heroRanking.slice(0, 8).map((item) => {
                const h = getHero(item.heroId);
                const pct = Math.round((item.wins / item.total) * 100);
                return (
                  <div
                    key={item.heroId}
                    className="tabular"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '6px 10px',
                      borderRadius: 10,
                      background: 'var(--bg-elevated)',
                      fontSize: 12,
                    }}
                  >
                    <HeroEmblem heroId={item.heroId} size={30} />
                    <div>
                      <div style={{ fontWeight: 700 }}>{h.name}</div>
                      <div style={{ color: 'var(--text-secondary)' }}>
                        {item.total} 场 · {pct}% 胜
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Recent 20 Matches */}
        <section
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--hairline)',
            borderRadius: 14,
            padding: 16,
          }}
        >
          <h2 className="serif" style={{ margin: '0 0 12px', fontSize: 16, color: '#E2BC76' }}>
            最近 20 场对局记录
          </h2>
          {matches.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '12px 0' }}>
              暂无战绩记录。完成任意一场单机对局后将自动记录到本地。
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {matches.slice(0, 20).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="pressable"
                  onClick={() => setSelectedMatch(selectedMatch?.id === m.id ? null : m)}
                  style={{
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--bg-elevated)',
                    borderLeft: `3px solid ${m.won ? '#4C9A6F' : '#B93B32'}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong style={{ color: m.won ? '#66B28B' : '#D95248', fontSize: 13 }}>
                        {m.won ? '胜' : '败'}
                      </strong>
                      <span className="serif" style={{ fontWeight: 700 }}>
                        {getHero(m.humanHeroId).name}
                      </span>
                      <IdentityBadge identity={m.humanIdentity} compact />
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {MODE_DESCRIPTIONS[m.mode]?.name ?? `${m.playerCount}人场`}
                      </span>
                    </div>
                    <span className="tabular" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {new Date(m.date).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  {selectedMatch?.id === m.id && (
                    <div className="tabular" style={{ fontSize: 12, color: 'var(--text-secondary)', borderTop: '1px solid var(--hairline)', paddingTop: 6 }}>
                      <div>结果：{m.reason}</div>
                      <div>
                        回合数：{m.turns} · 造成伤害 {m.damageDealt} · 承受伤害 {m.damageTaken} · 击杀 {m.kills} · 救援 {m.rescues} · 出牌 {m.cardsUsed} · 技能 {m.skillsActivated}
                      </div>
                      <div>
                        身份：{IDENTITY_INFO[m.humanIdentity].name} · 牌堆：{m.deckMode === 'ex_junzheng' ? '军争' : '标准'}
                      </div>
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

const StatItem: React.FC<{ label: string; value: string; highlight?: boolean }> = ({
  label,
  value,
  highlight,
}) => (
  <div>
    <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{label}</div>
    <div
      className="serif"
      style={{
        fontSize: 22,
        fontWeight: 800,
        color: highlight ? '#E2BC76' : 'var(--text-primary)',
        marginTop: 2,
      }}
    >
      {value}
    </div>
  </div>
);
