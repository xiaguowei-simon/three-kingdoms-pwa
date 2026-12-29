import React, { useState } from 'react';
import { CARD_DEFINITIONS, formatRank, SUIT_NAME, SUIT_SYMBOL } from '@/data/cards/cards';
import { getHero } from '@/data/heroes/heroes';
import { SKILL_DEFINITIONS } from '@/data/skills/skills';
import { SanitizedPlayerView, VisibleGameState } from '@/engine/GameState';
import { CardInstance, GameLogEntry, PendingPrompt, PlayerAction, Suit } from '@/types/game';
import { GameCard } from '@/components/cards/GameCard';
import { FactionPill, HeroEmblem, IdentityBadge } from '@/components/common/Artwork';
import { ArrowDown, ArrowUp, Check, Layers, X } from 'lucide-react';

interface PromptModalProps {
  prompt: PendingPrompt;
  visible: VisibleGameState;
  onAction: (action: PlayerAction) => void;
}

export const PromptModal: React.FC<PromptModalProps> = ({ prompt, visible, onAction }) => {
  // Guanxing state
  const [gxTop, setGxTop] = useState<string[]>(() => (prompt.guanxingCards ?? []).map((c) => c.id));
  const [gxBottom, setGxBottom] = useState<string[]>([]);

  // Yiji state
  const [yijiTarget, setYijiTarget] = useState<string>(prompt.playerId);
  const [yijiSelected, setYijiSelected] = useState<string[]>(() =>
    prompt.yijiCards?.[0] ? [prompt.yijiCards[0].id] : []
  );

  // Only render modal for special prompts (play_phase / discard_phase / respond_slash / respond_dodge / respond_peach / respond_nullification / choose_cards / choose_target are handled inline on board!)
  const modalTypes: PendingPrompt['type'][] = [
    'choose_yes_no',
    'choose_card_from_player',
    'choose_harvest_card',
    'choose_guanxing',
    'choose_suit',
    'choose_yiji_give',
    'choose_double_swords',
  ];
  if (!modalTypes.includes(prompt.type)) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 40,
        background: 'rgba(10, 8, 7, 0.72)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        className="glass-bar sheet-enter"
        style={{
          width: '100%',
          maxWidth: 460,
          maxHeight: '84dvh',
          overflowY: 'auto',
          borderRadius: 20,
          border: '1px solid var(--hairline-strong)',
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div className="serif" style={{ fontSize: 17, fontWeight: 700, color: '#E2BC76' }}>
          {prompt.skillOrEquipName ? `【${prompt.skillOrEquipName}】` : '战场抉择'}
        </div>
        <div style={{ fontSize: 14, color: 'var(--text-primary)', lineHeight: 1.55 }}>
          {prompt.message}
        </div>

        {/* YES / NO */}
        {prompt.type === 'choose_yes_no' && (
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="btn-primary pressable"
              style={{ flex: 1 }}
              onClick={() => onAction({ type: 'choose_yes_no', yes: true })}
            >
              确认发动
            </button>
            <button
              type="button"
              className="btn-secondary pressable"
              style={{ flex: 1 }}
              onClick={() => onAction({ type: 'choose_yes_no', yes: false })}
            >
              跳过
            </button>
          </div>
        )}

        {/* DOUBLE SWORDS */}
        {prompt.type === 'choose_double_swords' && (
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="btn-bronze pressable"
              style={{ flex: 1 }}
              onClick={() => onAction({ type: 'choose_double_swords', choice: 'discard' })}
            >
              弃置 1 张手牌
            </button>
            <button
              type="button"
              className="btn-secondary pressable"
              style={{ flex: 1 }}
              onClick={() => onAction({ type: 'choose_double_swords', choice: 'source_draw' })}
            >
              令对方摸 1 张牌
            </button>
          </div>
        )}

        {/* CHOOSE SUIT (Fanjian) */}
        {prompt.type === 'choose_suit' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
            {(['spade', 'heart', 'club', 'diamond'] as Suit[]).map((s) => (
              <button
                key={s}
                type="button"
                className="btn-secondary pressable"
                style={{
                  flexDirection: 'column',
                  height: 68,
                  color: s === 'heart' || s === 'diamond' ? '#E35B52' : '#F2ECE1',
                }}
                onClick={() => onAction({ type: 'choose_suit', suit: s })}
              >
                <span style={{ fontSize: 22 }}>{SUIT_SYMBOL[s]}</span>
                <span style={{ fontSize: 12 }}>{SUIT_NAME[s]}</span>
              </button>
            ))}
          </div>
        )}

        {/* HARVEST */}
        {prompt.type === 'choose_harvest_card' && prompt.harvestCards && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
            {prompt.harvestCards.map((c) => (
              <GameCard
                key={c.id}
                card={c}
                onClick={() => onAction({ type: 'choose_harvest_card', cardId: c.id })}
              />
            ))}
          </div>
        )}

        {/* PICK CARD FROM PLAYER (Dismantle / Snatch / Fankui / Ice Sword) */}
        {prompt.type === 'choose_card_from_player' && prompt.targetPlayerId && (() => {
          const target = visible.players.find((p) => p.id === prompt.targetPlayerId);
          if (!target) return null;
          const equips: CardInstance[] = [
            target.equip.weapon,
            target.equip.armor,
            target.equip.horse_minus,
            target.equip.horse_plus,
            target.equip.treasure,
          ].filter(Boolean) as CardInstance[];

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {prompt.includeHand && target.handCount > 0 && (
                <div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 6 }}>
                    暗置手牌（共 {target.handCount} 张，随机/盲抽）
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {Array.from({ length: Math.min(8, target.handCount) }).map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className="pressable"
                        onClick={() =>
                          onAction({ type: 'choose_card_from_player', zone: 'hand', handIndex: idx })
                        }
                        style={{
                          width: 54,
                          height: 76,
                          borderRadius: 8,
                          background: 'linear-gradient(155deg, #3A2C21 0%, #1F1813 100%)',
                          border: '1.5px solid #C89D54',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 4,
                          color: '#E2BC76',
                          fontSize: 11,
                        }}
                      >
                        <Layers size={16} />
                        <span>手牌 {idx + 1}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {prompt.includeEquip && equips.length > 0 && (
                <div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 6 }}>
                    装备区
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {equips.map((c) => (
                      <GameCard
                        key={c.id}
                        card={c}
                        compact
                        onClick={() =>
                          onAction({ type: 'choose_card_from_player', zone: 'equip', cardId: c.id })
                        }
                      />
                    ))}
                  </div>
                </div>
              )}

              {prompt.includeJudge && target.judgeZone.length > 0 && (
                <div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 6 }}>
                    判定区
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {target.judgeZone.map((j) => (
                      <GameCard
                        key={j.card.id}
                        card={j.card}
                        compact
                        onClick={() =>
                          onAction({ type: 'choose_card_from_player', zone: 'judge', cardId: j.card.id })
                        }
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* GUANXING */}
        {prompt.type === 'choose_guanxing' && prompt.guanxingCards && (() => {
          const byId = new Map(prompt.guanxingCards.map((c) => [c.id, c]));
          const moveToBottom = (id: string) => {
            setGxTop((prev) => prev.filter((x) => x !== id));
            setGxBottom((prev) => [...prev, id]);
          };
          const moveToTop = (id: string) => {
            setGxBottom((prev) => prev.filter((x) => x !== id));
            setGxTop((prev) => [...prev, id]);
          };
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <div style={{ fontSize: 12, color: '#E2BC76', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <ArrowUp size={13} /> 置于牌堆顶（点击可移至牌堆底）
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minHeight: 52 }}>
                  {gxTop.map((id) => {
                    const c = byId.get(id)!;
                    return <GameCard key={id} card={c} compact onClick={() => moveToBottom(id)} />;
                  })}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <ArrowDown size={13} /> 置于牌堆底（点击可移回牌堆顶）
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minHeight: 52 }}>
                  {gxBottom.map((id) => {
                    const c = byId.get(id)!;
                    return <GameCard key={id} card={c} compact onClick={() => moveToTop(id)} />;
                  })}
                </div>
              </div>
              <button
                type="button"
                className="btn-primary pressable"
                onClick={() =>
                  onAction({ type: 'choose_guanxing', topCardIds: gxTop, bottomCardIds: gxBottom })
                }
              >
                确认观星排列
              </button>
            </div>
          );
        })()}

        {/* YIJI */}
        {prompt.type === 'choose_yiji_give' && prompt.yijiCards && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
              {prompt.yijiCards.map((c) => {
                const sel = yijiSelected.includes(c.id);
                return (
                  <GameCard
                    key={c.id}
                    card={c}
                    compact
                    selected={sel}
                    onClick={() =>
                      setYijiSelected((prev) =>
                        prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                      )
                    }
                  />
                );
              })}
            </div>
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 6 }}>
                选择接收角色：
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {visible.players
                  .filter((p) => p.alive)
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="pressable"
                      onClick={() => setYijiTarget(p.id)}
                      style={{
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: yijiTarget === p.id ? 'rgba(200,157,84,0.24)' : 'var(--bg-elevated)',
                        border: `1px solid ${yijiTarget === p.id ? '#E2BC76' : 'var(--hairline)'}`,
                        fontSize: 12,
                        color: 'var(--text-primary)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      {yijiTarget === p.id && <Check size={12} color="#E2BC76" />}
                      {getHero(p.heroId).name}
                      {p.isHuman ? '(你)' : ''}
                    </button>
                  ))}
              </div>
            </div>
            <button
              type="button"
              className="btn-primary pressable"
              disabled={yijiSelected.length === 0}
              onClick={() =>
                onAction({ type: 'choose_yiji_give', targetId: yijiTarget, cardIds: yijiSelected })
              }
            >
              分配所选 {yijiSelected.length} 张牌
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/** Inspect any player's public info (hero skills, equip, judge zone, HP, revealed identity) */
export const PlayerInspectModal: React.FC<{
  player: SanitizedPlayerView;
  distance: number;
  onClose: () => void;
}> = ({ player, distance, onClose }) => {
  const hero = getHero(player.heroId);
  const equips = [
    { label: '武器', card: player.equip.weapon },
    { label: '防具', card: player.equip.armor },
    { label: '-1 坐骑', card: player.equip.horse_minus },
    { label: '+1 坐骑', card: player.equip.horse_plus },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'rgba(10,8,7,0.7)',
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
          maxWidth: 420,
          borderRadius: 20,
          border: '1px solid var(--hairline-strong)',
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <HeroEmblem heroId={player.heroId} size={52} dead={!player.alive} />
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="serif" style={{ fontSize: 19, fontWeight: 700 }}>
                {hero.name}
              </span>
              <FactionPill faction={hero.faction} />
              <IdentityBadge identity={player.identity} compact />
            </div>
            <div className="tabular" style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
              {hero.title} · 体力 {player.hp}/{player.maxHp} · 手牌 {player.handCount} · 距离 {distance}
            </div>
          </div>
          <button type="button" className="btn-ghost" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <div className="hairline-t" style={{ paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12, color: '#E2BC76', fontWeight: 700 }}>武将技能</div>
          {hero.skills.map((sid) => {
            const sk = SKILL_DEFINITIONS[sid];
            return (
              <div key={sid} style={{ fontSize: 13, lineHeight: 1.5 }}>
                <strong style={{ color: '#F2ECE1' }}>【{sk.name}】</strong>
                <span style={{ color: 'var(--text-secondary)' }}>{sk.description}</span>
              </div>
            );
          })}
        </div>

        <div className="hairline-t" style={{ paddingTop: 10, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          {equips.map((eq) => (
            <div
              key={eq.label}
              style={{
                padding: '6px 8px',
                borderRadius: 8,
                background: 'var(--bg-elevated)',
                fontSize: 12,
              }}
            >
              <span style={{ color: 'var(--text-muted)' }}>{eq.label}：</span>
              <span style={{ color: eq.card ? '#E2BC76' : 'var(--text-muted)' }}>
                {eq.card
                  ? `${SUIT_SYMBOL[eq.card.suit]}${formatRank(eq.card.rank)} ${CARD_DEFINITIONS[eq.card.key].name}`
                  : '无'}
              </span>
            </div>
          ))}
        </div>

        {player.judgeZone.length > 0 && (
          <div style={{ fontSize: 12, color: '#D95248' }}>
            判定区：{player.judgeZone.map((j) => `【${CARD_DEFINITIONS[j.trickKey].name}】`).join('、')}
          </div>
        )}
      </div>
    </div>
  );
};

/** Inspect a single card's full rules */
export const CardInspectModal: React.FC<{ card: CardInstance; onClose: () => void }> = ({
  card,
  onClose,
}) => {
  const def = CARD_DEFINITIONS[card.key];
  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 55,
        background: 'rgba(10,8,7,0.72)',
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
          maxWidth: 380,
          borderRadius: 20,
          border: '1px solid var(--hairline-strong)',
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="serif" style={{ fontSize: 19, fontWeight: 700, color: '#E2BC76' }}>
            {SUIT_SYMBOL[card.suit]}
            {formatRank(card.rank)} · {def.name}
          </div>
          <button type="button" className="btn-ghost" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>
        <div style={{ fontSize: 14, lineHeight: 1.6 }}>{def.effect}</div>
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
          <div>使用条件：{def.usageCondition}</div>
          <div>距离限制：{def.distanceDesc}</div>
          <div>常见配合：{def.synergies}</div>
          <div>克制方式：{def.counters}</div>
        </div>
      </div>
    </div>
  );
};

/** Collapsible Mobile-Friendly Battle Log Bottom Sheet (Section 18) */
export const BattleLogDrawer: React.FC<{
  logs: GameLogEntry[];
  players: SanitizedPlayerView[];
  onClose: () => void;
}> = ({ logs, players, onClose }) => {
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [actorFilter, setActorFilter] = useState<string>('all');

  const filtered = logs
    .filter((l) => (typeFilter === 'all' ? true : l.type === typeFilter))
    .filter((l) => (actorFilter === 'all' ? true : l.actorId === actorFilter))
    .slice()
    .reverse();

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'rgba(10,8,7,0.62)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      <div
        className="glass-bar sheet-enter safe-bottom"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 680,
          height: '68dvh',
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          borderTop: '1px solid var(--hairline-strong)',
          display: 'flex',
          flexDirection: 'column',
          padding: '14px 16px',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="serif" style={{ fontSize: 17, fontWeight: 700, color: '#E2BC76' }}>
            对局战报（共 {logs.length} 条）
          </div>
          <button type="button" className="btn-ghost" onClick={onClose} aria-label="关闭战报">
            <X size={18} />
          </button>
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            style={{ padding: '6px 10px', fontSize: 13 }}
          >
            <option value="all">全部事件</option>
            <option value="card">出牌记录</option>
            <option value="skill">技能发动</option>
            <option value="damage">伤害与濒死</option>
            <option value="heal">回复与救援</option>
            <option value="identity">身份与击杀</option>
            <option value="judge">判定记录</option>
          </select>
          <select
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
            style={{ padding: '6px 10px', fontSize: 13 }}
          >
            <option value="all">全部角色</option>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {getHero(p.heroId).name}
                {p.isHuman ? '(你)' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="scroll-contain" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {filtered.map((entry) => (
            <div
              key={entry.id}
              style={{
                fontSize: 13,
                padding: '6px 10px',
                borderRadius: 8,
                background: 'rgba(255,255,255,0.03)',
                borderLeft: `2px solid ${
                  entry.type === 'damage' || entry.type === 'death'
                    ? '#C43E35'
                    : entry.type === 'skill'
                    ? '#C89D54'
                    : entry.type === 'heal'
                    ? '#4C9A6F'
                    : 'rgba(200,157,84,0.28)'
                }`,
              }}
            >
              <span className="tabular" style={{ color: 'var(--text-muted)', marginRight: 8, fontSize: 11 }}>
                R{entry.round}·T{entry.turn}
              </span>
              <span>{entry.text}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
