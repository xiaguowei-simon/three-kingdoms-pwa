import React, { useMemo, useState } from 'react';
import { CARD_LIST } from '@/data/cards/cards';
import { useGameStore } from '@/store/gameStore';
import { CardDefinition } from '@/types/game';
import { CardKeyIcon } from '@/components/common/Artwork';
import { ArrowLeft, Search, X } from 'lucide-react';

type CardTab = 'all' | 'basic' | 'trick' | 'delayed_trick' | 'weapon' | 'armor' | 'horse' | 'treasure';

const TABS: { id: CardTab; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'basic', label: '基本牌' },
  { id: 'trick', label: '普通锦囊' },
  { id: 'delayed_trick', label: '延时锦囊' },
  { id: 'weapon', label: '武器' },
  { id: 'armor', label: '防具' },
  { id: 'horse', label: '坐骑' },
  { id: 'treasure', label: '宝物(预留)' },
];

export const CardGalleryPage: React.FC = () => {
  const { navigate } = useGameStore();
  const [tab, setTab] = useState<CardTab>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<CardDefinition | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CARD_LIST.filter((c) => {
      if (tab === 'basic' && c.category !== 'basic') return false;
      if (tab === 'trick' && c.category !== 'trick') return false;
      if (tab === 'delayed_trick' && c.category !== 'delayed_trick') return false;
      if (tab === 'weapon' && c.equipSlot !== 'weapon') return false;
      if (tab === 'armor' && c.equipSlot !== 'armor') return false;
      if (tab === 'horse' && c.equipSlot !== 'horse_minus' && c.equipSlot !== 'horse_plus') return false;
      if (tab === 'treasure' && c.equipSlot !== 'treasure') return false;
      if (q && !(c.name + c.effect + c.synergies).toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tab, query]);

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
            卡牌图鉴
          </h1>
          <div className="tabular" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            共 {CARD_LIST.length} 种标准与军争卡牌 · 点击查看完整结算说明
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 920, margin: '0 auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ position: 'relative' }}>
          <Search
            size={16}
            color="#7C7265"
            style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            type="search"
            placeholder="搜索卡牌名称、效果或配合…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ width: '100%', paddingLeft: 36 }}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className="pressable"
              onClick={() => setTab(t.id)}
              style={{
                padding: '6px 11px',
                borderRadius: 8,
                background: tab === t.id ? 'rgba(200,157,84,0.24)' : 'var(--bg-surface)',
                border: `1px solid ${tab === t.id ? '#E2BC76' : 'var(--hairline)'}`,
                color: tab === t.id ? '#F2ECE1' : 'var(--text-secondary)',
                fontSize: 12,
                fontWeight: tab === t.id ? 700 : 500,
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'treasure' ? (
          <div
            style={{
              padding: 20,
              borderRadius: 14,
              background: 'var(--bg-surface)',
              border: '1px solid var(--hairline)',
              color: 'var(--text-secondary)',
              fontSize: 13,
            }}
          >
            宝物装备槽位（如木牛流马等）已在 <code>EquipmentZone.treasure</code> 与数据接口中预留，第一版聚焦标准版 + 军争篇核心装备，后续扩展可直接注册生效。
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
              gap: 10,
            }}
          >
            {filtered.map((c) => (
              <button
                key={c.key}
                type="button"
                className="pressable"
                onClick={() => setSelected(c)}
                style={{
                  textAlign: 'left',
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
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 9,
                      background: 'var(--card-paper)',
                      border: '1px solid #9d7d47',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <CardKeyIcon cardKey={c.key} category={c.category} size={20} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div className="serif" style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                      {c.name}
                    </div>
                    <div className="tabular" style={{ fontSize: 11, color: '#E2BC76' }}>
                      标准 {c.standardCount} 张 · 军争 {c.junzhengCount} 张
                    </div>
                  </div>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {c.effect}
                </div>
              </button>
            ))}
          </div>
        )}
      </main>

      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSelected(null)}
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
              maxWidth: 440,
              borderRadius: 20,
              border: '1px solid var(--hairline-strong)',
              padding: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div className="serif" style={{ fontSize: 22, fontWeight: 800, color: '#E2BC76' }}>
                【{selected.name}】
              </div>
              <button type="button" className="btn-ghost" onClick={() => setSelected(null)}>
                <X size={18} />
              </button>
            </div>
            <div style={{ fontSize: 14, lineHeight: 1.6 }}>{selected.effect}</div>
            <div className="hairline-t" style={{ paddingTop: 10, fontSize: 13, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div><strong>使用时机：</strong>{selected.timing}</div>
              <div><strong>使用条件：</strong>{selected.usageCondition}</div>
              <div><strong>目标要求：</strong>{selected.targetDesc}</div>
              <div><strong>距离限制：</strong>{selected.distanceDesc}</div>
              <div><strong>常见配合：</strong>{selected.synergies}</div>
              <div><strong>克制方式：</strong>{selected.counters}</div>
              <div className="tabular">
                <strong>牌堆数量：</strong>标准牌堆 {selected.standardCount} 张 / 军争牌堆 {selected.junzhengCount} 张
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
