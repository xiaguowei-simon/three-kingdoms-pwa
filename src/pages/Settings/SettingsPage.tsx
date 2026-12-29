import React from 'react';
import { useGameStore } from '@/store/gameStore';
import { AIDifficulty, DeckMode, UserSettings } from '@/types/game';
import { ArrowLeft, Trash2 } from 'lucide-react';

export const SettingsPage: React.FC = () => {
  const { settings, hasSavedGame, navigate, updateSettings, clearSave } = useGameStore();

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg-canvas)', paddingBottom: 'calc(28px + env(safe-area-inset-bottom, 0px))' }}>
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
          游戏设置
        </h1>
      </header>

      <main style={{ maxWidth: 680, margin: '0 auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Player Name */}
        <SettingCard title="玩家资料">
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
            <span style={{ color: 'var(--text-secondary)' }}>玩家昵称</span>
            <input
              type="text"
              maxLength={16}
              value={settings.playerName}
              onChange={(e) => updateSettings({ playerName: e.target.value })}
            />
          </label>
        </SettingCard>

        {/* Controls & Gameplay */}
        <SettingCard title="操作与辅助">
          <Row label="出牌操作模式">
            <select
              value={settings.playMode}
              onChange={(e) => updateSettings({ playMode: e.target.value as UserSettings['playMode'] })}
            >
              <option value="click_confirm">点击选牌再确认</option>
              <option value="drag">支持上滑拖动出牌</option>
              <option value="quick">单目标快速出牌</option>
            </select>
          </Row>

          <Row label="AI 行动速度">
            <select
              value={settings.aiSpeed}
              onChange={(e) => updateSettings({ aiSpeed: e.target.value as UserSettings['aiSpeed'] })}
            >
              <option value="slow">较慢（便于观战）</option>
              <option value="normal">标准节奏</option>
              <option value="fast">快速推进</option>
            </select>
          </Row>

          <ToggleRow
            label="开启新手出牌辅助提示"
            desc="基于合法可见信息推荐出牌、目标与弃牌"
            checked={settings.showAssistant}
            onChange={(v) => updateSettings({ showAssistant: v })}
          />

          <ToggleRow
            label="显示身份概率辅助推断"
            desc="仅根据公开攻防行为估算，绝不泄露真实隐藏身份"
            checked={settings.showAIInferenceHint}
            onChange={(v) => updateSettings({ showAIInferenceHint: v })}
          />
        </SettingCard>

        {/* Audio & Animation */}
        <SettingCard title="动画与音效">
          <ToggleRow
            label="启用战场动画"
            checked={settings.animationEnabled}
            onChange={(v) => updateSettings({ animationEnabled: v })}
          />
          <ToggleRow
            label="快速动画模式"
            checked={settings.fastAnimation}
            onChange={(v) => updateSettings({ fastAnimation: v })}
          />
          <ToggleRow
            label="启用本地合成音效"
            desc="使用 Web Audio 本地实时合成，离线可用"
            checked={settings.soundEnabled}
            onChange={(v) => updateSettings({ soundEnabled: v })}
          />
          <Row label={`音量 (${Math.round(settings.soundVolume * 100)}%)`}>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.soundVolume}
              onChange={(e) => updateSettings({ soundVolume: Number(e.target.value) })}
              style={{ width: 150, padding: 0 }}
            />
          </Row>
        </SettingCard>

        {/* Defaults & Save */}
        <SettingCard title="默认对局与本地存档">
          <Row label="默认牌堆">
            <select
              value={settings.defaultDeckMode}
              onChange={(e) => updateSettings({ defaultDeckMode: e.target.value as DeckMode })}
            >
              <option value="standard">标准牌堆</option>
              <option value="ex_junzheng">军争牌堆</option>
            </select>
          </Row>
          <Row label="默认 AI 难度">
            <select
              value={settings.defaultDifficulty}
              onChange={(e) => updateSettings({ defaultDifficulty: e.target.value as AIDifficulty })}
            >
              <option value="novice">新手</option>
              <option value="normal">普通</option>
              <option value="advanced">进阶</option>
              <option value="expert">高手</option>
              <option value="master">宗师</option>
            </select>
          </Row>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6 }}>
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              当前自动存档：{hasSavedGame ? '有未完成对局' : '无'}
            </span>
            <button
              type="button"
              className="btn-secondary pressable"
              disabled={!hasSavedGame}
              onClick={() => {
                clearSave();
              }}
            >
              <Trash2 size={14} />
              清除自动存档
            </button>
          </div>
        </SettingCard>
      </main>
    </div>
  );
};

const SettingCard: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section
    style={{
      background: 'var(--bg-surface)',
      border: '1px solid var(--hairline)',
      borderRadius: 14,
      padding: 16,
      display: 'flex',
      flexDirection: 'column',
      gap: 12,
    }}
  >
    <h2 className="serif" style={{ margin: 0, fontSize: 16, color: '#E2BC76' }}>
      {title}
    </h2>
    {children}
  </section>
);

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
    <span style={{ fontSize: 13 }}>{label}</span>
    {children}
  </div>
);

const ToggleRow: React.FC<{
  label: string;
  desc?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, desc, checked, onChange }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
    <div>
      <div style={{ fontSize: 13 }}>{label}</div>
      {desc && <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>{desc}</div>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="pressable"
      onClick={() => onChange(!checked)}
      style={{
        width: 48,
        height: 28,
        borderRadius: 99,
        padding: 3,
        background: checked ? '#C89D54' : '#332C25',
        display: 'flex',
        alignItems: 'center',
        justifyContent: checked ? 'flex-end' : 'flex-start',
        flexShrink: 0,
      }}
    >
      <span
        style={{
          width: 22,
          height: 22,
          borderRadius: '50%',
          background: '#F4EDE0',
          display: 'block',
        }}
      />
    </button>
  </div>
);
