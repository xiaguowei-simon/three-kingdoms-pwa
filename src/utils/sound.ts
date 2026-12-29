// Procedural Web Audio sound synthesizer — 100% original, zero external audio assets, graceful mute fallback

class SoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;
  public volume = 0.5;

  private ensureCtx(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playTone(freq: number, endFreq: number, duration: number, type: OscillatorType, gainScale = 0.25) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    gain.gain.setValueAtTime(this.volume * gainScale, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playCard() {
    this.playTone(320, 180, 0.08, 'triangle', 0.22);
  }

  playSlash() {
    this.playTone(540, 110, 0.14, 'sawtooth', 0.24);
  }

  playDodge() {
    this.playTone(420, 740, 0.11, 'sine', 0.2);
  }

  playHeal() {
    this.playTone(440, 660, 0.18, 'sine', 0.22);
    setTimeout(() => this.playTone(554, 880, 0.22, 'sine', 0.18), 70);
  }

  playDamage() {
    this.playTone(160, 58, 0.22, 'square', 0.26);
  }

  playSkill() {
    this.playTone(392, 587, 0.16, 'triangle', 0.22);
    setTimeout(() => this.playTone(587, 784, 0.2, 'triangle', 0.18), 80);
  }

  playEquip() {
    this.playTone(280, 420, 0.12, 'triangle', 0.2);
  }

  playDeath() {
    this.playTone(220, 75, 0.42, 'sawtooth', 0.25);
  }

  playVictory() {
    [392, 494, 587, 784].forEach((f, idx) => {
      setTimeout(() => this.playTone(f, f * 1.02, 0.24, 'triangle', 0.2), idx * 95);
    });
  }

  playDefeat() {
    [330, 294, 247, 196].forEach((f, idx) => {
      setTimeout(() => this.playTone(f, f * 0.96, 0.28, 'sine', 0.2), idx * 110);
    });
  }
}

export const soundEngine = new SoundEngine();
