import React, { useMemo, useState } from 'react';
import { HERO_LIST } from '@/data/heroes/heroes';
import { SKILL_DEFINITIONS } from '@/data/skills/skills';
import { useGameStore } from '@/store/gameStore';
import { Faction, HeroDefinition, HeroRoleTag, SkillType } from '@/types/game';
import { FactionPill, HeroEmblem } from '@/components/common/Artwork';
import { ArrowLeft, Heart, Play, Search, Star, X } from 'lucide-react';

const ROLES: HeroRoleTag[] = ['输出', '防御', '控制', '辅助', '摸牌', '爆发', '回复', '综合'];
const SKILL_TYPE_LABELS: Record<SkillType, string> = {
  active: '主动技',
  trigger: '触发技',
  compulsory: '锁定技',
  lord: '主公技',
  limited: '限定技',
};

export const HeroGalleryPage: React.FC = () => {
  const { settings, navigate, toggleFavoriteHero, startPracticeWithHero } = useGameStore();
  const [query, setQuery] = useState('');
  const [faction, setFaction] = useState<Faction | 'all' | 'fav'>('all');
  const [hpFilter, setHpFilter] = useState<'all' | '3' | '4'>('all');
  const [roleFilter, setRoleFilter] = useState<HeroRoleTag | 'all'>('all');
  const [skillTypeFilter, setSkillTypeFilter] = useState<SkillType | 'all'>('all');
  const [selectedHero, setSelectedHero] = useState<HeroDefinition | null>(null);

  const favSet = useMemo(() => new Set(settings.favoriteHeroes), [settings.favoriteHeroes]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return HERO_LIST.filter((h) => {
      if (faction === 'fav' && !favSet.has(h.id)) return false;
      if (faction !== 'all' && faction !== 'fav' && h.faction !== faction) return false;
      if (hpFilter !== 'all' && String(h.maxHp) !== hpFilter) return false;
      if (roleFilter !== 'all' && !h.roles.includes(roleFilter)) return false;
      if (
        skillTypeFilter !== 'all' &&
        !h.skills.some((sid) => SKILL_DEFINITIONS[sid].type === skillTypeFilter)
      ) {
        return false;
      }
      if (q) {
        const hay = [
          h.name,
          h.title,
          ...h.skills.map((sid) => SKILL_DEFINITIONS[sid].name + SKILL_DEFINITIONS[sid].description),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [query, faction, hpFilter, roleFilter, skillTypeFilter, favSet]);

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
          gap: 10,
        }}
      >
        <button type="button" className="btn-ghost pressable" onClick={() => navigate('home')}>
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 className="serif" style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
            武将图鉴
          </h1>
          <div className="tabular" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            共 {HERO_LIST.length} 位经典标准版武将 · 与规则引擎共用数据源
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 920, margin: '0 auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Search & Filters */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={16}
              color="#7C7265"
              style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }}
            />
            <input
              type="search"
              placeholder="搜索武将名、称号或技能关键词…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ width: '100%', paddingLeft: 36 }}
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {(
              [
                ['all', '全势力'],
                ['wei', '魏'],
                ['shu', '蜀'],
                ['wu', '吴'],
                ['qun', '群'],
                ['fav', '已收藏'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="pressable"
                onClick={() => setFaction(key)}
                style={filterChip(faction === key)}
              >
                {label}
              </button>
            ))}

            <select
              value={hpFilter}
              onChange={(e) => setHpFilter(e.target.value as 'all' | '3' | '4')}
              style={{ padding: '4px 8px', fontSize: 12 }}
            >
              <option value="all">全部体力</option>
              <option value="3">3 体力</option>
              <option value="4">4 体力</option>
            </select>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as HeroRoleTag | 'all')}
              style={{ padding: '4px 8px', fontSize: 12 }}
            >
              <option value="all">全部定位</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <select
              value={skillTypeFilter}
              onChange={(e) => setSkillTypeFilter(e.target.value as SkillType | 'all')}
              style={{ padding: '4px 8px', fontSize: 12 }}
            >
              <option value="all">全部技能类型</option>
              <option value="active">主动技</option>
              <option value="trigger">触发技</option>
              <option value="compulsory">锁定技</option>
              <option value="lord">主公技</option>
            </select>
          </div>
        </div>

        {/* Hero Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
            gap: 10,
          }}
        >
          {filtered.map((h) => {
            const isFav = favSet.has(h.id);
            return (
              <div
                key={h.id}
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--hairline)',
                  borderRadius: 14,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <HeroEmblem heroId={h.id} size={46} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        className="serif"
                        onClick={() => setSelectedHero(h)}
                        style={{ fontSize: 17, fontWeight: 700, color: 'var(--text-primary)' }}
                      >
                        {h.name}
                      </button>
                      <FactionPill faction={h.faction} />
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                      {h.title} · {h.maxHp} 体力
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost pressable"
                    aria-label="收藏武将"
                    onClick={() => toggleFavoriteHero(h.id)}
                  >
                    <Star size={16} fill={isFav ? '#E2BC76' : 'transparent'} color={isFav ? '#E2BC76' : '#7C7265'} />
                  </button>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {h.roles.map((r) => (
                    <span
                      key={r}
                      style={{
                        fontSize: 11,
                        padding: '1px 6px',
                        borderRadius: 5,
                        background: 'var(--bg-elevated)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {r}
                    </span>
                  ))}
                </div>

                <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                  {h.skills.map((sid) => `【${SKILL_DEFINITIONS[sid].name}】`).join(' ')}
                </div>

                <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 4 }}>
                  <button
                    type="button"
                    className="btn-secondary pressable"
                    style={{ flex: 1, minHeight: 36, fontSize: 12 }}
                    onClick={() => setSelectedHero(h)}
                  >
                    查看详情
                  </button>
                  <button
                    type="button"
                    className="btn-bronze pressable"
                    style={{ flex: 1, minHeight: 36, fontSize: 12 }}
                    onClick={() => startPracticeWithHero(h.id)}
                  >
                    <Play size={12} fill="currentColor" />
                    演武练习
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </main>

      {/* Hero Detail Modal */}
      {selectedHero && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedHero(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            background: 'rgba(10,8,7,0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            className="glass-bar sheet-enter"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 480,
              maxHeight: '86dvh',
              overflowY: 'auto',
              borderRadius: 20,
              border: '1px solid var(--hairline-strong)',
              padding: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <HeroEmblem heroId={selectedHero.id} size={56} />
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="serif" style={{ fontSize: 22, fontWeight: 800 }}>
                    {selectedHero.name}
                  </span>
                  <FactionPill faction={selectedHero.faction} />
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {selectedHero.title} · <Heart size={12} fill="#C43E35" color="#C43E35" /> {selectedHero.maxHp} 体力 · 新手推荐 {selectedHero.beginnerRating}/5
                </div>
              </div>
              <button type="button" className="btn-ghost" onClick={() => setSelectedHero(null)}>
                <X size={18} />
              </button>
            </div>

            <blockquote
              className="serif"
              style={{
                margin: 0,
                padding: '8px 12px',
                borderLeft: '2px solid var(--accent-bronze)',
                background: 'rgba(200,157,84,0.08)',
                borderRadius: 6,
                fontSize: 13,
                color: '#E2BC76',
              }}
            >
              “{selectedHero.quote}”
            </blockquote>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {selectedHero.skills.map((sid) => {
                const sk = SKILL_DEFINITIONS[sid];
                return (
                  <div
                    key={sid}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      background: 'var(--bg-elevated)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <strong className="serif" style={{ color: '#E2BC76', fontSize: 15 }}>
                        【{sk.name}】
                      </strong>
                      <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                        {SKILL_TYPE_LABELS[sk.type]} · {sk.timing}
                      </span>
                    </div>
                    <div style={{ fontSize: 13, lineHeight: 1.55 }}>{sk.description}</div>
                    <div style={{ fontSize: 12, color: '#9AC7AE' }}>实战技巧：{sk.tips}</div>
                  </div>
                );
              })}
            </div>

            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              常见配合：{selectedHero.synergies.join('、')}
            </div>

            <button
              type="button"
              className="btn-primary pressable"
              onClick={() => {
                const id = selectedHero.id;
                setSelectedHero(null);
                startPracticeWithHero(id);
              }}
            >
              <Play size={16} fill="currentColor" />
              使用【{selectedHero.name}】进入练习模式
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

function filterChip(active: boolean): React.CSSProperties {
  return {
    padding: '5px 11px',
    borderRadius: 8,
    background: active ? 'rgba(200,157,84,0.24)' : 'var(--bg-surface)',
    border: `1px solid ${active ? '#E2BC76' : 'var(--hairline)'}`,
    color: active ? '#F2ECE1' : 'var(--text-secondary)',
    fontSize: 12,
    fontWeight: active ? 700 : 500,
  };
}
