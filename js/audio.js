/**
 * K-Go Web Audio API 비자나무 착수음 합성기
 */
class KGoAudio {
  constructor() {
    this.ctx = null;
    this.enabled = localStorage.getItem('kgo_sound') !== 'off';
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    localStorage.setItem('kgo_sound', this.enabled ? 'on' : 'off');
  }

  isEnabled() {
    return this.enabled;
  }

  /**
   * 비자나무 바둑판 위 바둑돌 착수음(짧은 목재 공명 + 타격 트랜지언트)을 생성합니다.
   */
  playStoneSound() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. 타격 클릭 (Short high-frequency transient)
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(1450, now);
    clickOsc.frequency.exponentialRampToValueAtTime(280, now + 0.035);

    clickGain.gain.setValueAtTime(0.32, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    clickOsc.connect(clickGain);
    clickGain.connect(ctx.destination);
    clickOsc.start(now);
    clickOsc.stop(now + 0.045);

    // 2. 비자나무 판 울림 (Warm wooden resonance)
    const woodOsc = ctx.createOscillator();
    const woodGain = ctx.createGain();
    woodOsc.type = 'sine';
    woodOsc.frequency.setValueAtTime(210, now);
    woodOsc.frequency.exponentialRampToValueAtTime(95, now + 0.09);

    woodGain.gain.setValueAtTime(0.22, now);
    woodGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    woodOsc.connect(woodGain);
    woodGain.connect(ctx.destination);
    woodOsc.start(now);
    woodOsc.stop(now + 0.11);
  }
}

window.kgoAudio = new KGoAudio();
