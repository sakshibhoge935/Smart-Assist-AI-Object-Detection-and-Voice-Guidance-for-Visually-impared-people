import type {
  HapticIntensity,
  HapticPatternId,
  HapticPatternPreset,
  HapticPreferences,
  HazardSeverity,
  ProximityBand,
} from '../types/smartAssist.ts';

export interface HapticPatternMeta {
  id: HapticPatternId;
  label: string;
  rhythmCue: string;
  pulsesMs: number[];
}

export const HAPTIC_PATTERNS: Record<HapticPatternId, HapticPatternMeta> = {
  single_short: {
    id: 'single_short',
    label: 'Single Tap',
    rhythmCue: '•',
    pulsesMs: [70],
  },
  double_tap: {
    id: 'double_tap',
    label: 'Double Tap',
    rhythmCue: '• •',
    pulsesMs: [100, 75, 100],
  },
  triple_fast: {
    id: 'triple_fast',
    label: 'Triple Rapid Pulse',
    rhythmCue: '• • •',
    pulsesMs: [95, 55, 95, 55, 115],
  },
  long_hold: {
    id: 'long_hold',
    label: 'Long Buzz',
    rhythmCue: '———',
    pulsesMs: [280],
  },
  heartbeat: {
    id: 'heartbeat',
    label: 'Heartbeat Thump',
    rhythmCue: '• —  •',
    pulsesMs: [100, 60, 180, 130, 100],
  },
  rapid_sos: {
    id: 'rapid_sos',
    label: 'Urgent Alarm Burst',
    rhythmCue: '— — —',
    pulsesMs: [160, 65, 160, 65, 240],
  },
  off: {
    id: 'off',
    label: 'Off',
    rhythmCue: 'Off',
    pulsesMs: [],
  },
};

export const HAPTIC_PATTERN_LIST: HapticPatternMeta[] = Object.values(HAPTIC_PATTERNS);

export interface HapticPresetDefinition {
  id: Exclude<HapticPatternPreset, 'custom'>;
  label: string;
  description: string;
  distancePatterns: HapticPreferences['distancePatterns'];
  severityPatterns: HapticPreferences['severityPatterns'];
}

export const HAPTIC_PRESETS: HapticPresetDefinition[] = [
  {
    id: 'pulse_cadence',
    label: 'Distance Cadence',
    description: 'More pulses as obstacles get closer; urgent bursts for critical hazards.',
    distancePatterns: {
      veryNear: 'triple_fast',
      near: 'double_tap',
      medium: 'single_short',
      far: 'off',
    },
    severityPatterns: {
      critical: 'rapid_sos',
      warning: 'double_tap',
      caution: 'single_short',
    },
  },
  {
    id: 'urgent_burst',
    label: 'High-Contrast Outdoor',
    description: 'Stronger long holds and bursts designed for busy streets or thick pockets.',
    distancePatterns: {
      veryNear: 'rapid_sos',
      near: 'heartbeat',
      medium: 'double_tap',
      far: 'single_short',
    },
    severityPatterns: {
      critical: 'rapid_sos',
      warning: 'long_hold',
      caution: 'double_tap',
    },
  },
  {
    id: 'gentle_taps',
    label: 'Gentle Indoor',
    description: 'Minimal soft taps for quiet rooms; alerts only on close obstacles and hazards.',
    distancePatterns: {
      veryNear: 'double_tap',
      near: 'single_short',
      medium: 'off',
      far: 'off',
    },
    severityPatterns: {
      critical: 'heartbeat',
      warning: 'double_tap',
      caution: 'single_short',
    },
  },
  {
    id: 'morse_distinct',
    label: 'Distinct Tactile Codes',
    description: 'Unique rhythm signature for every distance band and hazard level.',
    distancePatterns: {
      veryNear: 'long_hold',
      near: 'triple_fast',
      medium: 'double_tap',
      far: 'single_short',
    },
    severityPatterns: {
      critical: 'rapid_sos',
      warning: 'heartbeat',
      caution: 'long_hold',
    },
  },
];

export const DEFAULT_HAPTIC_PREFERENCES: HapticPreferences = {
  preset: 'pulse_cadence',
  intensity: 'standard',
  distancePatterns: { ...HAPTIC_PRESETS[0].distancePatterns },
  severityPatterns: { ...HAPTIC_PRESETS[0].severityPatterns },
};

const INTENSITY_MULTIPLIER: Record<HapticIntensity, number> = {
  subtle: 0.65,
  standard: 1.0,
  strong: 1.4,
};

export function scalePatternForIntensity(
  patternId: HapticPatternId,
  intensity: HapticIntensity,
): number[] {
  const base = HAPTIC_PATTERNS[patternId]?.pulsesMs ?? [];
  if (base.length === 0) return [];
  const mult = INTENSITY_MULTIPLIER[intensity] ?? 1.0;
  // Scale vibration-on segments (even indices), keep pause gaps crisp
  return base.map((ms, idx) =>
    idx % 2 === 0 ? Math.max(30, Math.round(ms * mult)) : ms,
  );
}

/**
 * Vibro-Tactile / Haptic Feedback Engine (PDF DFD Level 1 & UML OutputGenerator 4.0)
 * Uses the browser Web Vibration API where supported (Android/mobile/wearables),
 * silently no-oping on desktop browsers without vibration hardware.
 */
export class HapticFeedbackEngine {
  private enabled = true;
  private preferences: HapticPreferences = DEFAULT_HAPTIC_PREFERENCES;
  private lastTriggeredAt = 0;

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  }

  configure(options: { enabled?: boolean; preferences?: HapticPreferences }): void {
    if (typeof options.enabled === 'boolean') {
      this.enabled = options.enabled;
      if (!this.enabled) {
        this.cancel();
      }
    }
    if (options.preferences) {
      this.preferences = options.preferences;
    }
  }

  cancel(): void {
    if (this.isSupported()) {
      try {
        navigator.vibrate(0);
      } catch {
        // ignore
      }
    }
  }

  private resolveDistancePattern(proximity: ProximityBand): HapticPatternId {
    switch (proximity) {
      case 'Very near':
        return this.preferences.distancePatterns.veryNear;
      case 'Near':
        return this.preferences.distancePatterns.near;
      case 'Medium distance':
        return this.preferences.distancePatterns.medium;
      case 'Far':
        return this.preferences.distancePatterns.far;
    }
  }

  private resolveSeverityPattern(severity: Exclude<HazardSeverity, 'normal'>): HapticPatternId {
    switch (severity) {
      case 'critical':
        return this.preferences.severityPatterns.critical;
      case 'warning':
        return this.preferences.severityPatterns.warning;
      case 'caution':
        return this.preferences.severityPatterns.caution;
    }
  }

  private vibratePattern(patternId: HapticPatternId): number[] {
    const scaled = scalePatternForIntensity(patternId, this.preferences.intensity);
    if (scaled.length === 0 || !this.isSupported()) return scaled;
    try {
      navigator.vibrate(scaled);
    } catch {
      // ignore hardware restriction errors
    }
    return scaled;
  }

  /**
   * Triggers distinct vibration for either hazard severity (critical/warning/caution)
   * or obstacle proximity distance (Very near, Near, Medium distance, Far).
   */
  triggerObstacle(severity: HazardSeverity, proximity?: ProximityBand): void {
    if (!this.enabled || !this.isSupported()) return;

    const patternId =
      severity !== 'normal'
        ? this.resolveSeverityPattern(severity)
        : proximity
          ? this.resolveDistancePattern(proximity)
          : 'off';

    if (patternId === 'off') return;

    const now = Date.now();
    const cooldown =
      severity === 'critical'
        ? 1400
        : severity === 'warning' || proximity === 'Very near'
          ? 2200
          : 3000;
    if (now - this.lastTriggeredAt < cooldown) return;
    this.lastTriggeredAt = now;

    this.vibratePattern(patternId);
  }

  triggerHazard(severity: HazardSeverity): void {
    this.triggerObstacle(severity);
  }

  /**
   * Immediately previews any configured pattern from Settings (bypasses cooldown)
   * and returns the millisecond pulse array so desktop UI can also show a visual pulse.
   */
  previewPattern(patternId: HapticPatternId, intensity?: HapticIntensity): number[] {
    const scaled = scalePatternForIntensity(
      patternId,
      intensity ?? this.preferences.intensity,
    );
    if (scaled.length > 0 && this.isSupported()) {
      try {
        navigator.vibrate(scaled);
      } catch {
        // ignore
      }
    }
    return scaled;
  }

  triggerCommandAck(): void {
    if (!this.enabled || !this.isSupported()) return;
    try {
      navigator.vibrate(40);
    } catch {
      // ignore
    }
  }

  triggerFinderRadar(closeness: number, isCentered: boolean): void {
    if (!this.enabled || !this.isSupported()) return;
    try {
      if (isCentered && closeness >= 0.55) {
        navigator.vibrate([55, 50, 85]);
      } else if (isCentered) {
        navigator.vibrate([45, 55, 45]);
      } else {
        navigator.vibrate(35);
      }
    } catch {
      // ignore
    }
  }

  triggerReminder(): void {
    if (!this.enabled || !this.isSupported()) return;
    try {
      navigator.vibrate([140, 100, 140, 100, 140]);
    } catch {
      // ignore
    }
  }

  triggerSos(): void {
    if (!this.enabled || !this.isSupported()) return;
    try {
      // International Morse SOS (... --- ...)
      navigator.vibrate([
        100, 60, 100, 60, 100, 180,
        260, 60, 260, 60, 260, 180,
        100, 60, 100, 60, 100,
      ]);
    } catch {
      // ignore
    }
  }
}
