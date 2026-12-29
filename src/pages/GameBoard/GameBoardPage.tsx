import React, { useEffect, useMemo, useState } from 'react';
import { getMostLikelyIdentityLabel } from '@/ai/AIIdentity';
import { getAssistantSuggestion } from '@/ai/Assistant';
import { CARD_DEFINITIONS, getCardColor } from '@/data/cards/cards';
import { getHero } from '@/data/heroes/heroes';
import { IDENTITY_INFO } from '@/data/identities/identities';
import { SKILL_DEFINITIONS } from '@/data/skills/skills';
import { TUTORIAL_LESSONS } from '@/data/tutorials/tutorials';
import {
  canUseSerpentSpear,
  evaluateCardPlayability,
  getPlayPhaseActiveSkills,
  getTargetInvalidReason,
} from '@/engine/CardValidator';
import { getAttackRange, getDistance } from '@/engine/DistanceCalculator';
import { getVisibleGameState, SanitizedPlayerView } from '@/engine/GameState';
import { useGameStore } from '@/store/gameStore';
import { CardInstance, Phase, SkillId } from '@/types/game';
import { HeroSelectView } from '@/components/board/HeroSelectView';
import { PlayerSeat } from '@/components/board/PlayerSeat';
import { GameCard } from '@/components/cards/GameCard';
import { HeroEmblem, IdentityBadge } from '@/components/common/Artwork';
import {
  BattleLogDrawer,
  CardInspectModal,
  PlayerInspectModal,
  PromptModal,
} from '@/components/dialogs/PromptModal';
import {
  AlertCircle,
  BookOpen,
  Compass,
  Flag,
  Heart,
  HelpCircle,
  Home,
  Layers,
  RotateCcw,
  ScrollText,
  Shield,
  Sparkles,
  Sword,
  Trophy,
} from 'lucide-react';

const PHASE_LABELS: Record<Phase, string> = {
  start: '准备阶段',
  judge: '判定阶段',
  draw: '摸牌阶段',
  play: '出牌阶段',
  discard: '弃牌阶段',
  end: '结束阶段',
};

export const GameBoardPage: React.FC = () => {
  const {
    game,
    settings,
    lastError,
    selectHero,
    dispatchHumanAction,
    stepAIOnce,
    abandonGame,
    navigate,
    startNewGame,
    startTutorialLesson,
    clearError,
  } = useGameStore();

  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [selectedTargetIds, setSelectedTargetIds] = useState<string[]>([]);
  const [activeSkillMode, setActiveSkillMode] = useState<SkillId | 'serpent_spear' | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [inspectPlayer, setInspectPlayer] = useState<SanitizedPlayerView | null>(null);
  const [inspectCard, setInspectCard] = useState<CardInstance | null>(null);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);

  // Reset local selection whenever pendingPrompt changes
  const promptId = game?.pendingPrompt?.id;
  useEffect(() => {
    setSelectedCardIds([]);
    setSelectedTargetIds([]);
    setActiveSkillMode(null);
  }, [promptId]);

  // Automatic AI loop with smooth, non-blocking pacing
  useEffect(() => {
    if (!game || game.status !== 'playing' || !game.pendingPrompt) return;
    const actor = game.players.find((p) => p.id === game.pendingPrompt?.playerId);
    if (!actor || actor.isHuman) return;

    const delay =
      settings.aiSpeed === 'fast' ? 220 : settings.aiSpeed === 'slow' ? 950 : 520;
    const timer = window.setTimeout(() => {
      stepAIOnce();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [game, settings.aiSpeed, stepAIOnce]);

  // Auto-dismiss error / info toasts
  useEffect(() => {
    if (!lastError) return;
    const t = window.setTimeout(() => clearError(), 2800);
    return () => window.clearTimeout(t);
  }, [lastError, clearError]);

  useEffect(() => {
    if (!feedbackToast) return;
    const t = window.setTimeout(() => setFeedbackToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [feedbackToast]);

  const human = game?.players.find((p) => p.isHuman) ?? null;

  const visible = useMemo(() => {
    if (!game || !human) return null;
    return getVisibleGameState(game, human.id);
  }, [game, human]);

  const assistant = useMemo(() => {
    if (!game || !human || !settings.showAssistant) return null;
    return getAssistantSuggestion(game, human.id);
  }, [game, human, settings.showAssistant]);

  if (!game || !human || !visible) {
    return (
      <div style={{ padding: 32, textAlign: 'center' }}>
        <p>当前没有进行中的对局。</p>
        <button type="button" className="btn-primary pressable" onClick={() => navigate('home')}>
          返回大厅
        </button>
      </div>
    );
  }

  if (game.status === 'hero_select') {
    return (
      <HeroSelectView
        game={game}
        onSelectHero={selectHero}
        onCancel={() => navigate('home')}
      />
    );
  }

  const humanView = visible.players.find((p) => p.id === human.id)!;
  const opponents = visible.players.filter((p) => p.id !== human.id);
  const prompt = visible.pendingPrompt;
  const isHumanTurnPrompt = Boolean(prompt && prompt.playerId === human.id);
  const isPlayPhase = isHumanTurnPrompt && prompt?.type === 'play_phase';

  const selectedCard =
    selectedCardIds.length === 1
      ? humanView.hand.find((c) => c.id === selectedCardIds[0]) ?? null
      : null;

  const selectedPlayability =
    isPlayPhase && selectedCard && !activeSkillMode
      ? evaluateCardPlayability(game, human.id, selectedCard)
      : null;

  const activeSkills = isPlayPhase ? getPlayPhaseActiveSkills(game, human.id) : [];
  const spearAvailable = isPlayPhase && canUseSerpentSpear(game, human.id, true);

  // Determine which opponents are currently legal targets for current selection / skill / prompt
  const computeSelectableTargetIds = (): string[] => {
    if (!isHumanTurnPrompt || !prompt) return [];
    if (prompt.type === 'choose_target') return prompt.allowedTargetIds ?? [];
    if (!isPlayPhase) return [];

    if (activeSkillMode === 'serpent_spear') {
      return opponents
        .filter((o) => o.alive && getDistance(game, human.id, o.id) <= getAttackRange(human) && !(o.heroId === 'zhugeliang' && o.handCount === 0))
        .map((o) => o.id);
    }
    if (activeSkillMode) {
      switch (activeSkillMode) {
        case 'rende':
        case 'fanjian':
          return opponents.filter((o) => o.alive).map((o) => o.id);
        case 'wusheng':
        case 'longdan':
        case 'jijiang':
          return opponents
            .filter((o) => o.alive && getDistance(game, human.id, o.id) <= getAttackRange(human) && !(o.heroId === 'zhugeliang' && o.handCount === 0))
            .map((o) => o.id);
        case 'qixi':
          return opponents
            .filter((o) => o.alive && (o.handCount > 0 || o.equip.weapon || o.equip.armor || o.equip.horse_minus || o.equip.horse_plus || o.judgeZone.length > 0))
            .map((o) => o.id);
        case 'guose':
          return opponents
            .filter((o) => o.alive && o.heroId !== 'luxun' && !o.judgeZone.some((j) => j.trickKey === 'indulgence'))
            .map((o) => o.id);
        case 'jieyin':
          return opponents
            .filter((o) => o.alive && getHero(o.heroId).gender === 'male' && o.hp < o.maxHp)
            .map((o) => o.id);
        case 'qingnang':
          return visible.players.filter((p) => p.alive && p.hp < p.maxHp).map((p) => p.id);
        case 'lijian':
          return opponents.filter((o) => o.alive && getHero(o.heroId).gender === 'male').map((o) => o.id);
        default:
          return [];
      }
    }

    if (selectedPlayability?.usable && selectedPlayability.needsTarget) {
      if (selectedCard?.key === 'collateral' && selectedTargetIds.length === 1) {
        return selectedPlayability.collateralVictims?.[selectedTargetIds[0]] ?? [];
      }
      return selectedPlayability.validTargetIds;
    }
    return [];
  };

  const selectableTargetIds = computeSelectableTargetIds();

  // Check if a hand card can be selected right now
  const isCardSelectable = (card: CardInstance): { ok: boolean; reason?: string } => {
    if (!isHumanTurnPrompt || !prompt) return { ok: false, reason: '等待其他角色行动' };

    if (prompt.type === 'discard_phase' || prompt.type === 'choose_cards') {
      const ok = !prompt.allowedCardIds || prompt.allowedCardIds.includes(card.id);
      return { ok, reason: ok ? undefined : '不可选择此牌' };
    }
    if (
      prompt.type === 'respond_dodge' ||
      prompt.type === 'respond_slash' ||
      prompt.type === 'respond_peach' ||
      prompt.type === 'respond_nullification'
    ) {
      if (prompt.type === 'respond_slash' && canUseSerpentSpear(game, human.id, false)) {
        return { ok: true };
      }
      const ok = Boolean(prompt.allowedCardIds?.includes(card.id));
      return { ok, reason: ok ? undefined : '当前响应阶段无法使用此牌' };
    }
    if (isPlayPhase) {
      if (activeSkillMode === 'serpent_spear') return { ok: true };
      if (activeSkillMode) {
        if (activeSkillMode === 'wusheng') {
          return getCardColor(card.suit) === 'red' ? { ok: true } : { ok: false, reason: '武圣需选择红色牌' };
        }
        if (activeSkillMode === 'longdan') {
          return card.key === 'dodge' ? { ok: true } : { ok: false, reason: '龙胆需选择【闪】' };
        }
        if (activeSkillMode === 'qixi') {
          return getCardColor(card.suit) === 'black' ? { ok: true } : { ok: false, reason: '奇袭需选择黑色牌' };
        }
        if (activeSkillMode === 'guose') {
          return card.suit === 'diamond' ? { ok: true } : { ok: false, reason: '国色需选择方块牌' };
        }
        if (['rende', 'zhiheng', 'jieyin', 'qingnang', 'lijian'].includes(activeSkillMode)) {
          return { ok: true };
        }
        return { ok: false, reason: '当前技能无需选牌' };
      }
      const p = evaluateCardPlayability(game, human.id, card);
      return { ok: p.usable, reason: p.reason };
    }
    return { ok: false };
  };

  // Click handler for hand cards
  const handleCardClick = (card: CardInstance) => {
    const check = isCardSelectable(card);
    if (!check.ok) {
      if (check.reason) setFeedbackToast(check.reason);
      return;
    }

    // Play phase normal card click
    if (isPlayPhase && !activeSkillMode) {
      const play = evaluateCardPlayability(game, human.id, card);
      if (selectedCardIds.includes(card.id)) {
        // Clicking already-selected self-target card confirms immediately (Section 11)!
        if (!play.needsTarget) {
          dispatchHumanAction({ type: 'play_card', cardId: card.id, targetIds: [] });
          return;
        }
        if (play.validTargetIds.length === 1 && play.minTargets === 1) {
          dispatchHumanAction({ type: 'play_card', cardId: card.id, targetIds: [play.validTargetIds[0]] });
          return;
        }
        setSelectedCardIds([]);
        setSelectedTargetIds([]);
        return;
      }

      // Quick play mode: auto-play self-target or single-target cards on 1 click!
      if (settings.playMode === 'quick') {
        if (!play.needsTarget) {
          dispatchHumanAction({ type: 'play_card', cardId: card.id, targetIds: [] });
          return;
        }
        if (play.validTargetIds.length === 1 && play.minTargets === 1) {
          dispatchHumanAction({ type: 'play_card', cardId: card.id, targetIds: [play.validTargetIds[0]] });
          return;
        }
      }

      setSelectedCardIds([card.id]);
      setSelectedTargetIds(
        play.needsTarget && play.validTargetIds.length === 1 && play.minTargets === 1
          ? [play.validTargetIds[0]]
          : []
      );
      return;
    }

    // Multi-card selection (discard / choose_cards / active skill / serpent spear)
    const maxNeed = (() => {
      if (prompt?.type === 'discard_phase' || prompt?.type === 'choose_cards') return prompt.maxCards ?? 1;
      if (activeSkillMode === 'serpent_spear' || activeSkillMode === 'jieyin') return 2;
      if (activeSkillMode === 'rende' || activeSkillMode === 'zhiheng') return humanView.hand.length;
      if (prompt?.type === 'respond_slash' && canUseSerpentSpear(game, human.id, false) && !prompt.allowedCardIds?.includes(card.id)) {
        return 2;
      }
      return 1;
    })();

    setSelectedCardIds((prev) => {
      if (prev.includes(card.id)) return prev.filter((id) => id !== card.id);
      if (maxNeed === 1) return [card.id];
      if (prev.length >= maxNeed) return [...prev.slice(1), card.id];
      return [...prev, card.id];
    });
  };

  // Drag-up quick play
  const handleCardDragPlay = (card: CardInstance) => {
    if (!isPlayPhase || activeSkillMode) return;
    const play = evaluateCardPlayability(game, human.id, card);
    if (!play.usable) return;
    if (!play.needsTarget) {
      dispatchHumanAction({ type: 'play_card', cardId: card.id, targetIds: [] });
    } else if (play.validTargetIds.length === 1 && play.minTargets === 1) {
      dispatchHumanAction({ type: 'play_card', cardId: card.id, targetIds: [play.validTargetIds[0]] });
    } else {
      setSelectedCardIds([card.id]);
      setFeedbackToast('请点击上方高亮的目标角色');
    }
  };

  // Click handler for opponent seats
  const handleOpponentClick = (opp: SanitizedPlayerView) => {
    if (isHumanTurnPrompt && prompt?.type === 'choose_target') {
      if (selectableTargetIds.includes(opp.id)) {
        dispatchHumanAction({ type: 'choose_target', targetId: opp.id });
      } else {
        setFeedbackToast('无法选择该角色');
      }
      return;
    }

    if (isPlayPhase && (selectedCard || activeSkillMode)) {
      if (selectableTargetIds.includes(opp.id)) {
        const maxT =
          activeSkillMode === 'lijian'
            ? 2
            : selectedPlayability?.maxTargets ?? 1;
        setSelectedTargetIds((prev) => {
          if (prev.includes(opp.id)) return prev.filter((x) => x !== opp.id);
          if (maxT === 1) return [opp.id];
          if (prev.length >= maxT) return [...prev.slice(1), opp.id];
          return [...prev, opp.id];
        });
        return;
      } else if (selectedCard) {
        const reason = getTargetInvalidReason(game, human.id, selectedCard, opp.id);
        if (reason) {
          setFeedbackToast(reason);
          return;
        }
      }
    }

    // Otherwise open player inspector
    setInspectPlayer(opp);
  };

  // Confirm primary action button
  const canConfirmAction = (): boolean => {
    if (!isHumanTurnPrompt || !prompt) return false;

    if (prompt.type === 'discard_phase' || prompt.type === 'choose_cards') {
      return selectedCardIds.length >= (prompt.minCards ?? 1) && selectedCardIds.length <= (prompt.maxCards ?? 99);
    }
    if (
      prompt.type === 'respond_dodge' ||
      prompt.type === 'respond_slash' ||
      prompt.type === 'respond_peach' ||
      prompt.type === 'respond_nullification'
    ) {
      if (selectedCardIds.length === 1 && prompt.allowedCardIds?.includes(selectedCardIds[0])) return true;
      if (prompt.type === 'respond_slash' && selectedCardIds.length === 2 && canUseSerpentSpear(game, human.id, false)) {
        return true;
      }
      return false;
    }
    if (isPlayPhase) {
      if (activeSkillMode === 'serpent_spear') {
        return selectedCardIds.length === 2 && selectedTargetIds.length === 1;
      }
      if (activeSkillMode) {
        switch (activeSkillMode) {
          case 'kurou':
            return true;
          case 'zhiheng':
            return selectedCardIds.length >= 1;
          case 'rende':
            return selectedCardIds.length >= 1 && selectedTargetIds.length === 1;
          case 'fanjian':
          case 'jijiang':
            return selectedTargetIds.length === 1;
          case 'wusheng':
          case 'longdan':
          case 'qixi':
          case 'guose':
            return selectedCardIds.length === 1 && selectedTargetIds.length === 1;
          case 'jieyin':
            return selectedCardIds.length === 2 && selectedTargetIds.length === 1;
          case 'qingnang':
            return selectedCardIds.length === 1 && selectedTargetIds.length === 1;
          case 'lijian':
            return selectedCardIds.length === 1 && selectedTargetIds.length === 2;
          default:
            return false;
        }
      }
      if (selectedCard && selectedPlayability?.usable) {
        if (!selectedPlayability.needsTarget) return true;
        return (
          selectedTargetIds.length >= selectedPlayability.minTargets &&
          selectedTargetIds.length <= selectedPlayability.maxTargets
        );
      }
    }
    return false;
  };

  const handleConfirm = () => {
    if (!prompt) return;

    if (prompt.type === 'discard_phase' || prompt.type === 'choose_cards') {
      dispatchHumanAction({ type: 'discard_cards', cardIds: selectedCardIds });
      return;
    }
    if (
      prompt.type === 'respond_dodge' ||
      prompt.type === 'respond_slash' ||
      prompt.type === 'respond_peach' ||
      prompt.type === 'respond_nullification'
    ) {
      const useSpear =
        prompt.type === 'respond_slash' &&
        selectedCardIds.length === 2 &&
        canUseSerpentSpear(game, human.id, false);
      dispatchHumanAction({
        type: 'respond_cards',
        cardIds: selectedCardIds,
        useEquip: useSpear ? 'serpent_spear' : undefined,
      });
      return;
    }

    if (isPlayPhase) {
      if (activeSkillMode === 'serpent_spear') {
        dispatchHumanAction({
          type: 'play_card',
          cardId: selectedCardIds[0],
          extraCardIds: [selectedCardIds[1]],
          asCardKey: 'slash',
          targetIds: selectedTargetIds,
        });
        return;
      }
      if (activeSkillMode) {
        dispatchHumanAction({
          type: 'activate_skill',
          skillId: activeSkillMode,
          cardIds: selectedCardIds,
          targetIds: selectedTargetIds,
        });
        return;
      }
      if (selectedCard) {
        dispatchHumanAction({
          type: 'play_card',
          cardId: selectedCard.id,
          targetIds: selectedTargetIds,
        });
      }
    }
  };

  const latestFx = visible.fxQueue[visible.fxQueue.length - 1];
  const latestLog = visible.logs[visible.logs.length - 1];
  const currentActor = visible.players.find((p) => p.id === visible.currentTurnPlayerId);
  const currentActorHero = currentActor ? getHero(currentActor.heroId) : null;
  const humanHero = getHero(humanView.heroId);

  const animClass = !settings.animationEnabled
    ? 'no-anim'
    : settings.fastAnimation
    ? 'fast-anim'
    : '';

  const nextTutorialLesson = (() => {
    if (game.config.mode !== 'tutorial' || !game.config.tutorialId) return null;
    const idx = TUTORIAL_LESSONS.findIndex((l) => l.id === game.config.tutorialId);
    return idx >= 0 && idx + 1 < TUTORIAL_LESSONS.length ? TUTORIAL_LESSONS[idx + 1] : null;
  })();

  return (
    <div className={`board-shell ${animClass}`}>
      {/* TOP STATUS BAR */}
      <header
        className="glass-bar safe-top hairline-b"
        style={{
          paddingLeft: 12,
          paddingRight: 12,
          paddingBottom: 8,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <button
            type="button"
            className="btn-ghost pressable"
            style={{ padding: '4px 8px', minHeight: 34 }}
            onClick={() => navigate('home')}
            title="返回大厅（对局自动保存）"
          >
            <Home size={16} />
          </button>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="tabular" style={{ fontSize: 12, color: '#E2BC76', fontWeight: 700 }}>
                第 {visible.round} 轮
              </span>
              <span style={{ fontSize: 12, color: 'var(--text-primary)', fontWeight: 600 }}>
                {currentActorHero?.name}
                {currentActor?.isHuman ? '(你)' : ''}
              </span>
              <span
                style={{
                  fontSize: 11,
                  padding: '1px 7px',
                  borderRadius: 99,
                  background: 'rgba(200,157,84,0.18)',
                  color: '#E2BC76',
                }}
              >
                {PHASE_LABELS[visible.currentPhase]}
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn-ghost pressable"
            style={{ minHeight: 34, padding: '4px 9px', border: '1px solid var(--hairline)' }}
            onClick={() => setShowLog(true)}
          >
            <ScrollText size={14} />
            <span>战报</span>
          </button>
          <button
            type="button"
            className="btn-ghost pressable"
            style={{ minHeight: 34, padding: '4px 8px' }}
            onClick={() => {
              if (window.confirm('确定放弃本局并返回大厅吗？')) {
                abandonGame();
              }
            }}
            title="放弃本局"
          >
            <Flag size={14} />
          </button>
        </div>
      </header>

      {/* OPPONENTS RING */}
      <section className="board-opponents" aria-label="其他角色">
        {opponents.map((opp) => {
          const dist = getDistance(game, human.id, opp.id);
          const isSel = selectedTargetIds.includes(opp.id);
          const isValidT = selectableTargetIds.includes(opp.id);
          const isRecT = Boolean(assistant?.recommendedTargetIds?.includes(opp.id));
          const inf =
            settings.showAIInferenceHint && !opp.identity
              ? getMostLikelyIdentityLabel(game, opp.id)
              : null;

          return (
            <PlayerSeat
              key={opp.id}
              player={opp}
              distance={dist}
              isCurrentTurn={visible.currentTurnPlayerId === opp.id}
              isSelectableTarget={isValidT}
              isSelectedTarget={isSel}
              isRecommendedTarget={isRecT}
              compact={opponents.length >= 4}
              inferenceHint={inf}
              onClick={() => handleOpponentClick(opp)}
            />
          );
        })}
      </section>

      {/* CENTER STAGE: DECK, DISCARD, LATEST FX, PROMPT & ASSISTANT */}
      <section className="board-center-stage">
        {/* Deck & Discard counters */}
        <div
          className="tabular"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            fontSize: 12,
            color: 'var(--text-secondary)',
            marginBottom: 6,
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Layers size={14} color="#C89D54" />
            牌堆 <strong style={{ color: '#F2ECE1' }}>{visible.drawPileCount}</strong>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            弃牌 <strong style={{ color: '#F2ECE1' }}>{visible.discardPileCount}</strong>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Sword size={13} color="#C89D54" />
            攻击范围 <strong style={{ color: '#E2BC76' }}>{getAttackRange(human)}</strong>
          </span>
        </div>

        {/* Active Table Card / Latest FX */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 54 }}>
          {visible.activeTableCards.slice(-2).map((c) => (
            <GameCard key={c.id} card={c} compact onClick={() => setInspectCard(c)} />
          ))}
          {visible.activeTableCards.length === 0 && visible.topDiscardCard && (
            <div style={{ opacity: 0.72, transform: 'scale(0.84)' }}>
              <GameCard
                card={visible.topDiscardCard}
                compact
                onClick={() => setInspectCard(visible.topDiscardCard!)}
              />
            </div>
          )}
          {latestFx && (
            <div
              key={latestFx.id}
              className="fx-banner serif"
              style={{
                padding: '6px 14px',
                borderRadius: 99,
                background:
                  latestFx.type === 'damage' || latestFx.type === 'death' || latestFx.type === 'dying'
                    ? 'rgba(185, 59, 50, 0.88)'
                    : latestFx.type === 'heal'
                    ? 'rgba(42, 91, 68, 0.9)'
                    : 'rgba(200, 157, 84, 0.25)',
                border: '1px solid rgba(226, 188, 118, 0.5)',
                color: '#FAF3E6',
                fontSize: 15,
                fontWeight: 700,
              }}
            >
              {latestFx.label}
            </div>
          )}
        </div>

        {/* Live status / Prompt banner */}
        <div
          style={{
            marginTop: 6,
            maxWidth: 560,
            width: '100%',
            padding: '7px 12px',
            borderRadius: 10,
            background: isHumanTurnPrompt
              ? 'rgba(200, 157, 84, 0.14)'
              : 'rgba(255, 255, 255, 0.04)',
            border: `1px solid ${isHumanTurnPrompt ? 'rgba(200,157,84,0.45)' : 'var(--hairline)'}`,
            fontSize: 13,
            textAlign: 'center',
            color: isHumanTurnPrompt ? '#F4ECE0' : 'var(--text-secondary)',
          }}
        >
          {isHumanTurnPrompt && prompt
            ? activeSkillMode
              ? activeSkillMode === 'serpent_spear'
                ? '【丈八蛇矛】：请选择 2 张手牌和 1 名攻击范围内的目标'
                : `【${SKILL_DEFINITIONS[activeSkillMode].name}】：${SKILL_DEFINITIONS[activeSkillMode].description}`
              : prompt.message
            : latestLog?.text ?? '等待行动…'}
        </div>

        {/* Beginner Assistant Hint */}
        {assistant && isHumanTurnPrompt && (
          <div
            style={{
              marginTop: 5,
              maxWidth: 560,
              width: '100%',
              padding: '5px 10px',
              borderRadius: 8,
              background: 'rgba(42, 91, 68, 0.22)',
              border: '1px solid rgba(82, 183, 136, 0.35)',
              fontSize: 12,
              color: '#BCE6CE',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <HelpCircle size={14} style={{ flexShrink: 0 }} />
            <span>
              <strong>{assistant.title}：</strong>
              {assistant.detail}
            </span>
          </div>
        )}

        {/* Toast feedback for errors / invalid reasons */}
        {(lastError || feedbackToast) && (
          <div
            style={{
              position: 'absolute',
              top: 4,
              padding: '6px 14px',
              borderRadius: 99,
              background: 'rgba(185, 59, 50, 0.94)',
              color: '#FAF4E8',
              fontSize: 12,
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              zIndex: 15,
            }}
          >
            <AlertCircle size={14} />
            {lastError || feedbackToast}
          </div>
        )}
      </section>

      {/* BOTTOM HUMAN CONTROL AREA */}
      <section
        className="glass-bar safe-bottom hairline-t"
        style={{
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Human Hero Status + Equipment + Skills Strip */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            padding: '8px 12px 4px',
          }}
        >
          {/* Self identity & HP */}
          <button
            type="button"
            className="pressable"
            onClick={() => setInspectPlayer(humanView)}
            style={{ display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left' }}
          >
            <HeroEmblem heroId={humanView.heroId} size={40} dead={!humanView.alive} />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="serif" style={{ fontSize: 15, fontWeight: 700 }}>
                  {humanHero.name}
                </span>
                <IdentityBadge identity={humanView.identity} compact />
              </div>
              <div className="tabular" style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2, fontSize: 12 }}>
                {Array.from({ length: humanView.maxHp }).map((_, i) => (
                  <Heart
                    key={i}
                    size={12}
                    fill={i < humanView.hp ? (humanView.hp === 1 ? '#D95248' : '#4C9A6F') : 'transparent'}
                    color={i < humanView.hp ? (humanView.hp === 1 ? '#D95248' : '#4C9A6F') : '#5B5248'}
                  />
                ))}
                <span style={{ color: 'var(--text-secondary)', marginLeft: 4 }}>
                  {humanView.hp}/{humanView.maxHp}
                </span>
                {visible.turnFlags.wineBuffActive && visible.currentTurnPlayerId === human.id && (
                  <span style={{ color: '#D880B8', fontWeight: 700, fontSize: 11 }}>· 酒意+1</span>
                )}
              </div>
            </div>
          </button>

          {/* Self Equipment Pills */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, fontSize: 11 }}>
            {humanView.equip.weapon && (
              <button
                type="button"
                onClick={() => setInspectCard(humanView.equip.weapon!)}
                style={equipChip('#7C5620')}
              >
                <Sword size={11} />
                {CARD_DEFINITIONS[humanView.equip.weapon.key].name}
              </button>
            )}
            {humanView.equip.armor && (
              <button
                type="button"
                onClick={() => setInspectCard(humanView.equip.armor!)}
                style={equipChip('#2D4F7C')}
              >
                <Shield size={11} />
                {CARD_DEFINITIONS[humanView.equip.armor.key].name}
              </button>
            )}
            {humanView.equip.horse_minus && (
              <span style={equipChip('#2A5B44')}>
                <Compass size={11} />
                {CARD_DEFINITIONS[humanView.equip.horse_minus.key].name}(-1)
              </span>
            )}
            {humanView.equip.horse_plus && (
              <span style={equipChip('#2A5B44')}>
                <Compass size={11} />
                {CARD_DEFINITIONS[humanView.equip.horse_plus.key].name}(+1)
              </span>
            )}
            {humanView.judgeZone.map((j) => (
              <span key={j.card.id} style={equipChip('#9C352C')}>
                判定:{CARD_DEFINITIONS[j.trickKey].name}
              </span>
            ))}
          </div>

          {/* Active Skills Bar */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {activeSkills.map((sk) => {
              const def = SKILL_DEFINITIONS[sk.skillId];
              const isActive = activeSkillMode === sk.skillId;
              return (
                <button
                  key={sk.skillId}
                  type="button"
                  disabled={!sk.usable}
                  className="pressable"
                  title={sk.reason || def.description}
                  onClick={() => {
                    if (sk.skillId === 'kurou') {
                      dispatchHumanAction({ type: 'activate_skill', skillId: 'kurou' });
                      return;
                    }
                    setSelectedCardIds([]);
                    setSelectedTargetIds([]);
                    setActiveSkillMode(isActive ? null : sk.skillId);
                  }}
                  style={{
                    minHeight: 34,
                    padding: '4px 11px',
                    borderRadius: 8,
                    background: isActive ? '#C89D54' : 'rgba(200, 157, 84, 0.16)',
                    color: isActive ? '#17120D' : '#E2BC76',
                    border: '1px solid rgba(200, 157, 84, 0.45)',
                    fontSize: 12,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Sparkles size={12} />
                  {def.name}
                </button>
              );
            })}

            {spearAvailable && (
              <button
                type="button"
                className="pressable"
                onClick={() => {
                  setSelectedCardIds([]);
                  setSelectedTargetIds([]);
                  setActiveSkillMode(activeSkillMode === 'serpent_spear' ? null : 'serpent_spear');
                }}
                style={{
                  minHeight: 34,
                  padding: '4px 10px',
                  borderRadius: 8,
                  background: activeSkillMode === 'serpent_spear' ? '#C89D54' : 'rgba(200, 157, 84, 0.16)',
                  color: activeSkillMode === 'serpent_spear' ? '#17120D' : '#E2BC76',
                  border: '1px solid rgba(200, 157, 84, 0.45)',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                丈八蛇矛
              </button>
            )}

            {/* Self-heal option when Qingnang is active */}
            {activeSkillMode === 'qingnang' && humanView.hp < humanView.maxHp && (
              <button
                type="button"
                className="pressable"
                onClick={() => setSelectedTargetIds([human.id])}
                style={{
                  minHeight: 34,
                  padding: '4px 10px',
                  borderRadius: 8,
                  background: selectedTargetIds.includes(human.id) ? '#2A5B44' : 'var(--bg-elevated)',
                  color: '#F2ECE1',
                  border: '1px solid #4C9A6F',
                  fontSize: 12,
                }}
              >
                治疗自己
              </button>
            )}

            {/* Lord skills during responses (Hujia / Jijiang) */}
            {isHumanTurnPrompt && prompt?.type === 'respond_dodge' && humanView.heroId === 'caocao' && humanView.identity === 'lord' && (
              <button
                type="button"
                className="btn-bronze pressable"
                style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
                onClick={() => dispatchHumanAction({ type: 'respond_cards', cardIds: [], asSkillId: 'hujia' })}
              >
                发动【护驾】
              </button>
            )}
            {isHumanTurnPrompt && prompt?.type === 'respond_slash' && humanView.heroId === 'liubei' && humanView.identity === 'lord' && (
              <button
                type="button"
                className="btn-bronze pressable"
                style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
                onClick={() => dispatchHumanAction({ type: 'respond_cards', cardIds: [], asSkillId: 'jijiang' })}
              >
                发动【激将】
              </button>
            )}
          </div>
        </div>

        {/* HAND CARDS TRAY */}
        <div className="board-hand-tray" aria-label="我的手牌">
          {humanView.hand.length === 0 ? (
            <div style={{ width: '100%', textAlign: 'center', fontSize: 13, color: 'var(--text-muted)', padding: '24px 0' }}>
              当前无手牌{humanView.heroId === 'zhugeliang' ? '（空城保护中）' : ''}
            </div>
          ) : (
            humanView.hand.map((card) => {
              const check = isCardSelectable(card);
              const isSel = selectedCardIds.includes(card.id);
              const isRec = Boolean(assistant?.recommendedCardIds?.includes(card.id));

              return (
                <GameCard
                  key={card.id}
                  card={card}
                  selected={isSel}
                  disabled={!check.ok}
                  recommended={isRec}
                  reason={check.reason}
                  onClick={() => handleCardClick(card)}
                  onLongPress={() => setInspectCard(card)}
                  onDragPlay={settings.playMode !== 'click_confirm' ? () => handleCardDragPlay(card) : undefined}
                />
              );
            })
          )}
        </div>

        {/* ACTION BUTTONS ROW */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            padding: '4px 12px 6px',
          }}
        >
          {isHumanTurnPrompt && prompt && (
            <>
              {(prompt.type === 'play_phase' ||
                prompt.type === 'discard_phase' ||
                prompt.type === 'choose_cards' ||
                prompt.type === 'respond_dodge' ||
                prompt.type === 'respond_slash' ||
                prompt.type === 'respond_peach' ||
                prompt.type === 'respond_nullification') && (
                <button
                  type="button"
                  className="btn-primary pressable"
                  style={{ flex: 1, maxWidth: 200 }}
                  disabled={!canConfirmAction()}
                  onClick={handleConfirm}
                >
                  {prompt.type === 'discard_phase'
                    ? `弃置 (${selectedCardIds.length}/${prompt.minCards ?? 0})`
                    : activeSkillMode
                    ? '确认发动'
                    : '确认出牌'}
                </button>
              )}

              {(selectedCardIds.length > 0 || activeSkillMode) && (
                <button
                  type="button"
                  className="btn-secondary pressable"
                  onClick={() => {
                    setSelectedCardIds([]);
                    setSelectedTargetIds([]);
                    setActiveSkillMode(null);
                  }}
                >
                  取消选择
                </button>
              )}

              {isPlayPhase && (
                <button
                  type="button"
                  className="btn-bronze pressable"
                  onClick={() => dispatchHumanAction({ type: 'end_play_phase' })}
                >
                  结束出牌
                </button>
              )}

              {!isPlayPhase && prompt.canPass && (
                <button
                  type="button"
                  className="btn-secondary pressable"
                  onClick={() => dispatchHumanAction({ type: 'pass' })}
                >
                  跳过 / 放弃
                </button>
              )}
            </>
          )}
          {!isHumanTurnPrompt && visible.status === 'playing' && (
            <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '10px 0' }}>
              对手思考决策中…
            </div>
          )}
        </div>
      </section>

      {/* SPECIAL INTERACTIVE PROMPT MODAL */}
      {isHumanTurnPrompt && prompt && (
        <PromptModal prompt={prompt} visible={visible} onAction={dispatchHumanAction} />
      )}

      {/* PLAYER & CARD INSPECTORS */}
      {inspectPlayer && (
        <PlayerInspectModal
          player={inspectPlayer}
          distance={getDistance(game, human.id, inspectPlayer.id)}
          onClose={() => setInspectPlayer(null)}
        />
      )}
      {inspectCard && <CardInspectModal card={inspectCard} onClose={() => setInspectCard(null)} />}

      {/* BATTLE LOG DRAWER */}
      {showLog && (
        <BattleLogDrawer
          logs={visible.logs}
          players={visible.players}
          onClose={() => setShowLog(false)}
        />
      )}

      {/* VICTORY / DEFEAT OVERLAY */}
      {visible.status === 'finished' && visible.result && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            background: 'rgba(10, 8, 7, 0.82)',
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
              borderRadius: 20,
              border: `1.5px solid ${visible.result.humanWon ? '#E2BC76' : '#B93B32'}`,
              padding: 22,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              textAlign: 'center',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <Trophy size={42} color={visible.result.humanWon ? '#E2BC76' : '#8C7E70'} />
            </div>
            <h2
              className="serif"
              style={{
                margin: 0,
                fontSize: 28,
                color: visible.result.humanWon ? '#E2BC76' : '#D95248',
              }}
            >
              {visible.result.humanWon ? '大获全胜' : '兵败垂成'}
            </h2>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-primary)' }}>
              {visible.result.reason}
            </p>

            {/* All Revealed Identities */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
                gap: 6,
                textAlign: 'left',
              }}
            >
              {visible.players.map((p) => (
                <div
                  key={p.id}
                  style={{
                    padding: '6px 8px',
                    borderRadius: 8,
                    background: 'var(--bg-elevated)',
                    fontSize: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>
                    {getHero(p.heroId).name}
                    {p.isHuman ? '(你)' : ''}
                  </span>
                  <IdentityBadge identity={p.identity} compact />
                </div>
              ))}
            </div>

            <div className="tabular" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              共 {visible.result.rounds} 轮 · {visible.result.turns} 回合 · 造成伤害{' '}
              {humanView.stats.damageDealt} · 击杀 {humanView.stats.kills} · 发动技能{' '}
              {humanView.stats.skillsActivated}
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
              {nextTutorialLesson ? (
                <button
                  type="button"
                  className="btn-primary pressable"
                  onClick={() => startTutorialLesson(nextTutorialLesson.id)}
                >
                  <BookOpen size={16} />
                  进入下一课
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary pressable"
                  onClick={() => startNewGame(game.config)}
                >
                  <RotateCcw size={16} />
                  再来一局
                </button>
              )}
              <button
                type="button"
                className="btn-secondary pressable"
                onClick={() => setShowLog(true)}
              >
                <ScrollText size={16} />
                查看战报
              </button>
              <button
                type="button"
                className="btn-secondary pressable"
                onClick={() => navigate('home')}
              >
                <Home size={16} />
                返回大厅
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

function equipChip(color: string): React.CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 3,
    padding: '2px 7px',
    borderRadius: 6,
    background: `${color}44`,
    border: `1px solid ${color}bb`,
    color: '#F2ECE1',
    fontSize: 11,
  };
}
