import type { DirectionZone, HazardSeverity } from '../types/smartAssist.ts';

/**
 * 3D Binaural Spatial Audio Cue Engine using Web Audio API StereoPannerNode.
 * Pans subtle directional warning tones to Left (-0.85), Center (0), or Right (+0.85)
 * so earphone/bone-conduction headphone users immediately perceive obstacle direction.
 */
export class SpatialAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.35;
  private lastPlayedByDir = new Map<string, number>();

  configure(options: { enabled?: boolean; volume?: number }): void {
    if (typeof options.enabled === 'boolean') {
      this.enabled = options.enabled;
    }
    if (typeof options.volume === 'number') {
      this.volume = Math.max(0.05, Math.min(0.6, options.volume * 0.45));
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playDirectionalCue(direction: DirectionZone, severity: HazardSeverity): void {
    if (!this.enabled || severity === 'normal') return;

    const nowMs = Date.now();
    const key = `${direction}:${severity}`;
    const cooldownMs = severity === 'critical' ? 2200 : 4500;
    const prev = this.lastPlayedByDir.get(key) ?? 0;
    if (nowMs - prev < cooldownMs) return;
    this.lastPlayedByDir.set(key, nowMs);

    const ctx = this.ensureContext();
    if (!ctx) return;

    const panValue = direction === 'left' ? -0.85 : direction === 'right' ? 0.85 : 0;
    const baseFreq =
      severity === 'critical' ? 880 : severity === 'warning' ? 660 : 520;
    const pulses = severity === 'critical' ? 2 : 1;

    for (let i = 0; i < pulses; i++) {
      const startTime = ctx.currentTime + i * 0.13;
      const duration = severity === 'critical' ? 0.09 : 0.11;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = severity === 'critical' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(baseFreq + i * 110, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(this.volume, startTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(panValue, startTime);
        osc.connect(gain);
        gain.connect(panner);
        panner.connect(ctx.destination);
      } else {
        osc.connect(gain);
        gain.connect(ctx.destination);
      }

      osc.start(startTime);
      osc.stop(startTime + duration + 0.02);
    }
  }

  /**
   * Continuous binaural Geiger/sonar ping for "Find My Object Radar".
   * - panX: -1 (far left) to +1 (far right), smoothly panned in stereo
   * - closeness: 0 (far) to 1 (very near), raises tone pitch as you approach
   * - isCentered: plays a crisp harmonic double-chime when locked straight ahead
   */
  playFinderSonarPing(panX: number, closeness: number, isCentered: boolean): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const clampedPan = Math.max(-0.92, Math.min(0.92, panX));
    const clampedClose = Math.max(0, Math.min(1, closeness));
    const baseFreq = Math.round(460 + clampedClose * 420); // 460 Hz -> 880 Hz

    const notes = isCentered ? [baseFreq, Math.round(baseFreq * 1.498)] : [baseFreq];
    notes.forEach((freq, idx) => {
      const startTime = ctx.currentTime + idx * 0.085;
      const duration = isCentered ? 0.095 : 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isCentered ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, startTime);

      const peakVol = Math.min(0.55, this.volume * (isCentered ? 1.05 : 0.85));
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(peakVol, startTime + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(clampedPan, startTime);
        osc.connect(gain);
        gain.connect(panner);
        panner.connect(ctx.destination);
      } else {
        osc.connect(gain);
        gain.connect(ctx.destination);
      }

      osc.start(startTime);
      osc.stop(startTime + duration + 0.02);
    });
  }

  /**
   * Warm ascending confirmation chime when the user finds their target object.
   */
  playFinderSuccessChime(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const freqs = [523.25, 659.25, 783.99];
    freqs.forEach((freq, idx) => {
      const startTime = ctx.currentTime + idx * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startTime);
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(this.volume, startTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + 0.16);
    });
  }
}
