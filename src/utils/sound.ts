// Gentle synthesized Web Audio feedback for ink-wash cultivation actions
class InkAudioEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playChime(freq = 528, duration = 0.28, gainPeak = 0.06) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.01, now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playPentatonicAscend() {
    const notes = [392, 440, 523.25, 659.25, 783.99];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playChime(n, 0.35, 0.05), idx * 75);
    });
  }

  public playThunder(success: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (success) {
      this.playPentatonicAscend();
    } else {
      this.playChime(196, 0.45, 0.08);
      setTimeout(() => this.playChime(146.83, 0.5, 0.07), 120);
    }
  }
}

export const inkAudio = new InkAudioEngine();
