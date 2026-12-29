import React, { useState } from 'react';
import { getDefaultIdentities, IDENTITY_INFO, MODE_DESCRIPTIONS } from '@/data/identities/identities';
import { useGameStore } from '@/store/gameStore';
import { AIDifficulty, DeckMode, GameMode } from '@/types/game';
import { ArrowLeft, Play } from 'lucide-react';

const MODES: GameMode[] = [
  'duel_2p',
  'identity_4p',
  'identity_5p',
  'identity_6p',
  'identity_7p',
  'identity_8p',
];

const DIFFICULTIES: { id: AIDifficulty; name: string; desc: string }[] = [
  { id: 'novice', name: '新手', desc: '基础规则出牌，适合初学演练' },
  { id: 'normal', name: '普通', desc: '辨识敌我、留桃保命、发动技能' },
  { id: 'advanced', name: '进阶', desc: '手牌价值评估、身份推断与技能联动' },
  { id: 'expert', name: '高手', desc: '动态阵营博弈、防具克制与关键无懈' },
  { id: 'master', name: '宗师', desc: '爆发节奏规划、全局局势评估与精准控场' },
];

export const GameSetupPage: React.FC = () => {
  const { settings, navigate, startNewGame } = useGameStore();
  const [mode, setMode] = useState<GameMode>('identity_5p');
  const [deckMode, setDeckMode] = useState<DeckMode>(settings.defaultDeckMode);
  const [difficulty, setDifficulty] = useState<AIDifficulty>(settings.defaultDifficulty);
  const [heroChoiceCount, setHeroChoiceCount] = useState<number>(5);

  const modeInfo = MODE_DESCRIPTIONS[mode];
  const identities = getDefaultIdentities(modeInfo.playerCount, mode);
  const idCounts = identities.reduce<Record<string, number>>((acc, id) => {
    acc[id] = (acc[id] || 0) + 1;
    return acc;
  }, {});

  const handleLaunch = () => {
    startNewGame({
      mode,
      deckMode,
      playerCount: modeInfo.playerCount,
      aiDifficulty: difficulty,
      heroChoiceCount,
      humanName: settings.playerName,
    });
  };

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg-canvas)', paddingBottom: 'calc(84px + env(safe-area-inset-bottom, 0px))' }}>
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
        <h1 className="serif" style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
          单机对战配置
        </h1>
      </header>

      <main style={{ maxWidth: 780, margin: '0 auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Game Mode */}
        <section>
          <h2 className="serif" style={{ margin: '0 0 10px', fontSize: 16, color: '#E2BC76' }}>
            1. 选择模式与人数
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 8 }}>
            {MODES.map((m) => {
              const info = MODE_DESCRIPTIONS[m];
              const active = mode === m;
              return (
                <button
                  key={m}
                  type="button"
                  className="pressable"
                  onClick={() => setMode(m)}
                  style={{
                    textAlign: 'left',
                    padding: 12,
                    borderRadius: 12,
                    background: active ? 'rgba(200,157,84,0.16)' : 'var(--bg-surface)',
                    border: `${active ? '1.5px' : '1px'} solid ${active ? '#E2BC76' : 'var(--hairline)'}`,
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>
                    {info.name}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.4 }}>
                    {info.summary}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Identity distribution preview */}
          <div
            style={{
              marginTop: 10,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'var(--bg-surface)',
              border: '1px solid var(--hairline)',
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              fontSize: 12,
            }}
          >
            <span style={{ color: 'var(--text-secondary)' }}>当前身份配置：</span>
            {(['lord', 'loyalist', 'rebel', 'renegade'] as const)
              .filter((id) => idCounts[id])
              .map((id) => (
                <span
                  key={id}
                  className="tabular"
                  style={{
                    padding: '2px 8px',
                    borderRadius: 6,
                    background: `${IDENTITY_INFO[id].color}28`,
                    border: `1px solid ${IDENTITY_INFO[id].color}88`,
                    color: '#F2ECE1',
                    fontWeight: 600,
                  }}
                >
                  {IDENTITY_INFO[id].name} × {idCounts[id]}
                </span>
              ))}
          </div>
        </section>

        {/* Deck Mode */}
        <section>
          <h2 className="serif" style={{ margin: '0 0 10px', fontSize: 16, color: '#E2BC76' }}>
            2. 选择牌堆
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {[
              { id: 'standard' as DeckMode, title: '标准牌堆（108 张）', desc: '经典标风基础牌、锦囊与标准装备' },
              { id: 'ex_junzheng' as DeckMode, title: '军争牌堆（151 张）', desc: '追加火杀、雷杀、酒、兵粮寸断、藤甲、白银狮子、古锭刀、朱雀羽扇' },
            ].map((d) => (
              <button
                key={d.id}
                type="button"
                className="pressable"
                onClick={() => setDeckMode(d.id)}
                style={{
                  textAlign: 'left',
                  padding: 12,
                  borderRadius: 12,
                  background: deckMode === d.id ? 'rgba(200,157,84,0.16)' : 'var(--bg-surface)',
                  border: `${deckMode === d.id ? '1.5px' : '1px'} solid ${deckMode === d.id ? '#E2BC76' : 'var(--hairline)'}`,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 14 }}>{d.title}</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>{d.desc}</div>
              </button>
            ))}
          </div>
        </section>

        {/* AI Difficulty */}
        <section>
          <h2 className="serif" style={{ margin: '0 0 10px', fontSize: 16, color: '#E2BC76' }}>
            3. AI 对手难度
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 8 }}>
            {DIFFICULTIES.map((d) => (
              <button
                key={d.id}
                type="button"
                className="pressable"
                onClick={() => setDifficulty(d.id)}
                style={{
                  textAlign: 'left',
                  padding: 10,
                  borderRadius: 12,
                  background: difficulty === d.id ? 'rgba(200,157,84,0.16)' : 'var(--bg-surface)',
                  border: `${difficulty === d.id ? '1.5px' : '1px'} solid ${difficulty === d.id ? '#E2BC76' : 'var(--hairline)'}`,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 14 }}>{d.name}</div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 3 }}>{d.desc}</div>
              </button>
            ))}
          </div>
        </section>

        {/* Hero Candidate Count */}
        <section>
          <h2 className="serif" style={{ margin: '0 0 10px', fontSize: 16, color: '#E2BC76' }}>
            4. 选将候选数量
          </h2>
          <div style={{ display: 'flex', gap: 8 }}>
            {[3, 5, 7].map((cnt) => (
              <button
                key={cnt}
                type="button"
                className="pressable"
                onClick={() => setHeroChoiceCount(cnt)}
                style={{
                  flex: 1,
                  minHeight: 44,
                  borderRadius: 10,
                  background: heroChoiceCount === cnt ? 'rgba(200,157,84,0.2)' : 'var(--bg-surface)',
                  border: `1px solid ${heroChoiceCount === cnt ? '#E2BC76' : 'var(--hairline)'}`,
                  fontWeight: 700,
                }}
              >
                {cnt} 选 1
              </button>
            ))}
          </div>
        </section>
      </main>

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
          onClick={handleLaunch}
        >
          <Play size={17} fill="currentColor" />
          发牌定身份 · 进入点将台
        </button>
      </div>
    </div>
  );
};
