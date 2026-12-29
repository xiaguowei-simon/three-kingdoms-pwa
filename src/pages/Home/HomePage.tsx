import React from 'react';
import { useGameStore } from '@/store/gameStore';
import { HomeHeroArtwork } from '@/components/common/Artwork';
import {
  BarChart3,
  BookOpen,
  Download,
  GraduationCap,
  Layers,
  Play,
  RotateCw,
  Settings,
  Swords,
  Users,
  Wifi,
} from 'lucide-react';

interface HomePageProps {
  canInstallPWA: boolean;
  onInstallPWA: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({ canInstallPWA, onInstallPWA }) => {
  const {
    settings,
    matches,
    hasSavedGame,
    navigate,
    resumeSavedGame,
    startNewGame,
  } = useGameStore();

  const totalGames = matches.length;
  const totalWins = matches.filter((m) => m.won).length;
  const winRate = totalGames > 0 ? Math.round((totalWins / totalGames) * 100) : 0;

  const quickStart = () => {
    startNewGame({
      mode: 'identity_5p',
      deckMode: settings.defaultDeckMode,
      playerCount: 5,
      aiDifficulty: settings.defaultDifficulty,
      heroChoiceCount: 5,
      humanName: settings.playerName,
    });
  };

  const navEntries = [
    { id: 'setup' as const, label: '单机对战', desc: '2-8 人身份场配置', icon: Swords },
    { id: 'multiplayer' as const, label: '多人联机', desc: '独立联机模块（待接入）', icon: Wifi },
    { id: 'heroes' as const, label: '武将图鉴', desc: '25 位经典标准武将', icon: Users },
    { id: 'cards' as const, label: '卡牌图鉴', desc: '标准与军争全牌库', icon: Layers },
    { id: 'tutorial' as const, label: '游戏教学', desc: '12 课零基础互动实战', icon: GraduationCap },
    { id: 'stats' as const, label: '战绩统计', desc: '身份胜率与历史战报', icon: BarChart3 },
    { id: 'settings' as const, label: '游戏设置', desc: '难度、动画、音效与存档', icon: Settings },
  ];

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg-canvas)',
        paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))',
      }}
    >
      {/* Top Player Identity & Stats Header */}
      <header
        className="glass-bar safe-top hairline-b"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 10,
          paddingLeft: 16,
          paddingRight: 16,
          paddingBottom: 10,
        }}
      >
        <div
          style={{
            maxWidth: 880,
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          {/* Logo */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              className="serif"
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: 'linear-gradient(155deg, #B93B32 0%, #7F211A 100%)',
                border: '1px solid rgba(226,188,118,0.55)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 20,
                fontWeight: 800,
                color: '#F4EDE0',
              }}
            >
              殺
            </div>
            <div>
              <div className="serif" style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.1 }}>
                三国杀·群雄逐鹿
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                经典身份场策略卡牌 · 离线 PWA
              </div>
            </div>
          </div>

          {/* Player Mini Profile */}
          <button
            type="button"
            className="pressable"
            onClick={() => navigate('stats')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '5px 10px',
              borderRadius: 10,
              background: 'var(--bg-surface)',
              border: '1px solid var(--hairline)',
              textAlign: 'right',
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                {settings.playerName}
              </div>
              <div className="tabular" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                {totalWins} 胜 / {totalGames} 局 · {winRate}%
              </div>
            </div>
            <div
              className="serif"
              style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                background: 'rgba(200,157,84,0.2)',
                border: '1px solid rgba(200,157,84,0.5)',
                color: '#E2BC76',
                fontSize: 14,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {(settings.playerName || '主')[0]}
            </div>
          </button>
        </div>
      </header>

      <main
        style={{
          maxWidth: 880,
          width: '100%',
          margin: '0 auto',
          padding: '16px 16px 0',
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
        }}
      >
        {/* Centerpiece Hero Artwork (Signature Element) */}
        <section
          style={{
            position: 'relative',
            borderRadius: 18,
            overflow: 'hidden',
            border: '1px solid var(--hairline-strong)',
            background: 'var(--bg-surface)',
          }}
        >
          <HomeHeroArtwork />

          <div
            style={{
              padding: '14px 16px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              background: 'var(--bg-surface)',
              borderTop: '1px solid var(--hairline)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h1 className="serif" style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>
                  点将出征，运筹帷幄
                </h1>
                <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                  25 位经典标准武将 · 军争/标准双牌堆 · 5 档本地博弈 AI · 零联网完全离线游玩
                </p>
              </div>
              {canInstallPWA && (
                <button
                  type="button"
                  className="btn-secondary pressable"
                  style={{ minHeight: 38, fontSize: 12 }}
                  onClick={onInstallPWA}
                >
                  <Download size={14} />
                  安装到桌面
                </button>
              )}
            </div>

            {/* Primary CTA Buttons (Thumb-reachable) */}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-primary pressable"
                style={{ flex: '2 1 180px' }}
                onClick={quickStart}
              >
                <Play size={17} fill="currentColor" />
                快速开始（5 人身份场）
              </button>

              {hasSavedGame && (
                <button
                  type="button"
                  className="btn-bronze pressable"
                  style={{ flex: '1 1 140px' }}
                  onClick={resumeSavedGame}
                >
                  <RotateCw size={16} />
                  继续对局
                </button>
              )}

              <button
                type="button"
                className="btn-secondary pressable"
                style={{ flex: '1 1 130px' }}
                onClick={() => navigate('setup')}
              >
                <Swords size={16} />
                自定义开局
              </button>
            </div>
          </div>
        </section>

        {/* Lobby Entries Grid */}
        <section aria-label="游戏大厅功能入口">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))',
              gap: 10,
            }}
          >
            {navEntries.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className="pressable"
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--hairline)',
                    borderRadius: 14,
                    padding: '14px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 8,
                    textAlign: 'left',
                    minHeight: 92,
                  }}
                >
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 9,
                      background: 'rgba(200, 157, 84, 0.14)',
                      color: '#E2BC76',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon size={18} />
                  </div>
                  <div>
                    <div className="serif" style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                      {item.label}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Compact Tutorial Progress Strip */}
        <section
          style={{
            padding: '12px 14px',
            borderRadius: 14,
            background: 'var(--bg-surface)',
            border: '1px solid var(--hairline)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BookOpen size={18} color="#C89D54" />
            <div>
              <div style={{ fontSize: 14, fontWeight: 600 }}>初次接触三国杀？</div>
              <div className="tabular" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                已完成 {settings.completedTutorials.length} / 12 节互动实战教学
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn-secondary pressable"
            style={{ minHeight: 38, fontSize: 13 }}
            onClick={() => navigate('tutorial')}
          >
            前往新手学院
          </button>
        </section>
      </main>
    </div>
  );
};
