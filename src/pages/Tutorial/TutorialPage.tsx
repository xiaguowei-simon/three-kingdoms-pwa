import React from 'react';
import { TUTORIAL_LESSONS } from '@/data/tutorials/tutorials';
import { useGameStore } from '@/store/gameStore';
import { ArrowLeft, CheckCircle2, Play } from 'lucide-react';

export const TutorialPage: React.FC = () => {
  const { settings, navigate, startTutorialLesson } = useGameStore();
  const completed = new Set(settings.completedTutorials);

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
          <div>
            <h1 className="serif" style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
              新手学院 · 互动教学
            </h1>
            <div className="tabular" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              已通关 {completed.size} / {TUTORIAL_LESSONS.length} 课（每课均为可实际出牌的演武场景）
            </div>
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 820, margin: '0 auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {TUTORIAL_LESSONS.map((lesson) => {
          const isDone = completed.has(lesson.id);
          return (
            <article
              key={lesson.id}
              style={{
                background: 'var(--bg-surface)',
                border: `1px solid ${isDone ? 'rgba(76,154,111,0.5)' : 'var(--hairline)'}`,
                borderRadius: 14,
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <h2 className="serif" style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                      {lesson.title}
                    </h2>
                    {isDone && <CheckCircle2 size={16} color="#5CA37E" />}
                  </div>
                  <div style={{ fontSize: 12, color: '#E2BC76', marginTop: 2 }}>{lesson.subtitle}</div>
                </div>
                <button
                  type="button"
                  className={isDone ? 'btn-secondary pressable' : 'btn-primary pressable'}
                  style={{ minHeight: 38, padding: '6px 14px', fontSize: 13, flexShrink: 0 }}
                  onClick={() => startTutorialLesson(lesson.id)}
                >
                  <Play size={14} fill="currentColor" />
                  {isDone ? '重温演练' : '开始实战'}
                </button>
              </div>

              <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                <strong>本课目标：</strong>
                {lesson.objective}
              </div>

              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                {lesson.conceptNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </article>
          );
        })}
      </main>
    </div>
  );
};
