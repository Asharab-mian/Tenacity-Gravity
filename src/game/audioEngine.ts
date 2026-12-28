/**
 * Minimal synthesized Web Audio cues for the Rising Ground rescue.
 *
 * Everything is generated procedurally (no external audio files or CDNs) and
 * stays silent until a user gesture unlocks the AudioContext. The global mute
 * button controls the shared master gain.
 */

const MASTER_VOLUME = 0.16;

const RISE_NOTES = [261.63, 329.63, 392.0, 493.88, 587.33] as const; // C major add9 lift
const LOCK_NOTES = [523.25, 659.25, 783.99, 1046.5] as const; // warm settle chime

export class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;
  private disposed = false;

  setMuted(value: boolean): void {
    this.muted = value;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(
        value ? 0 : MASTER_VOLUME,
        this.ctx.currentTime,
        0.03,
      );
    }
  }

  /** Creates/resumes the AudioContext from a user gesture (key/pointer press). */
  unlock(): void {
    if (this.disposed || this.muted) return;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Autoplay policy can still block until the next gesture.
      });
    }
  }

  /** Warm ascending arpeggio chord while the Rising Ground block lifts up. */
  playPillarRise(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const start = ctx.currentTime + 0.02;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, start);
    filter.frequency.exponentialRampToValueAtTime(2600, start + 0.85);
    filter.Q.value = 0.6;
    filter.connect(this.master as GainNode);

    RISE_NOTES.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = start + index * 0.085;
      osc.type = index % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.008, t0 + 0.9);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.34 / (1 + index * 0.22), t0 + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.95);
      osc.connect(gain);
      gain.connect(filter);
      osc.start(t0);
      osc.stop(t0 + 1.02);
    });

    // Soft upward air whoosh under the chord.
    const sweep = ctx.createOscillator();
    const sweepGain = ctx.createGain();
    sweep.type = 'sine';
    sweep.frequency.setValueAtTime(130, start);
    sweep.frequency.exponentialRampToValueAtTime(520, start + 0.86);
    sweepGain.gain.setValueAtTime(0.0001, start);
    sweepGain.gain.exponentialRampToValueAtTime(0.12, start + 0.35);
    sweepGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.92);
    sweep.connect(sweepGain);
    sweepGain.connect(this.master as GainNode);
    sweep.start(start);
    sweep.stop(start + 0.98);
  }

  /** Bright, gentle settle chime when the block locks flush with the ground. */
  playPillarLock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const start = ctx.currentTime + 0.01;
    LOCK_NOTES.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = start + index * 0.045;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.26 / (1 + index * 0.25), t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55);
      osc.connect(gain);
      gain.connect(this.master as GainNode);
      osc.start(t0);
      osc.stop(t0 + 0.6);
    });
  }

  /** Soft two-note nudge tone for the gentle walk-off rewind. */
  playNudge(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const start = ctx.currentTime + 0.01;
    const notes = [329.63, 440] as const;
    notes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = start + index * 0.11;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.15, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
      osc.connect(gain);
      gain.connect(this.master as GainNode);
      osc.start(t0);
      osc.stop(t0 + 0.28);
    });
  }

  /**
   * Warm, uplifting victory chord sequence (soft C-major pad swell + rising
   * bell arpeggio) fired once as the Markhor gazes up at the summit sun.
   */
  playFinaleChord(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Autoplay policy can still block until the next gesture.
      });
    }
    const start = ctx.currentTime + 0.03;

    // Sustained warm pad: C3 G3 C4 E4 G4 swelling under a soft lowpass.
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(680, start);
    padFilter.frequency.exponentialRampToValueAtTime(2100, start + 1.25);
    padFilter.Q.value = 0.5;
    padFilter.connect(this.master as GainNode);

    const padNotes = [130.81, 196.0, 261.63, 329.63, 392.0] as const;
    padNotes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const peak = 0.16 / (1 + index * 0.26);
      osc.type = index < 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.55 + index * 0.09);
      gain.gain.setValueAtTime(peak, start + 2.5);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 4.2);
      osc.connect(gain);
      gain.connect(padFilter);
      osc.start(start);
      osc.stop(start + 4.35);
    });

    // Ascending bell-like arpeggio: C5 E5 G5 C6 with a soft octave shimmer.
    const arpNotes = [523.25, 659.25, 783.99, 1046.5] as const;
    arpNotes.forEach((freq, index) => {
      const t0 = start + 0.6 + index * 0.17;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.2 / (1 + index * 0.2), t0 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.35);
      osc.connect(gain);
      gain.connect(this.master as GainNode);
      osc.start(t0);
      osc.stop(t0 + 1.42);

      const shimmer = ctx.createOscillator();
      const shimmerGain = ctx.createGain();
      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(freq * 2, t0);
      shimmerGain.gain.setValueAtTime(0.0001, t0);
      shimmerGain.gain.exponentialRampToValueAtTime(0.045, t0 + 0.04);
      shimmerGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
      shimmer.connect(shimmerGain);
      shimmerGain.connect(this.master as GainNode);
      shimmer.start(t0);
      shimmer.stop(t0 + 0.96);
    });
  }

  dispose(): void {
    this.disposed = true;
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => {
        // Ignore close failures during unmount.
      });
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed || this.muted) return null;
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined' || typeof window.AudioContext === 'undefined') {
      return null;
    }
    try {
      const ctx = new window.AudioContext();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : MASTER_VOLUME;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      return ctx;
    } catch {
      return null;
    }
  }
}
