import type {
  AlertPriority,
  AlertSource,
  SupportedLanguage,
  VoiceAlertItem,
} from '../types/smartAssist.ts';

interface QueuedAnnouncement {
  id: string;
  message: string;
  priority: AlertPriority;
  source: AlertSource;
  queuedAt: number;
}

export class VoiceGuidanceEngine {
  private enabled = true;
  private rate = 1.05;
  private volume = 1.0;
  private language: SupportedLanguage = 'en-IN';
  private queue: QueuedAnnouncement[] = [];
  private activePriority: AlertPriority | null = null;
  private isSpeaking = false;
  private lastEndedAt = 0;
  private lastMessage: string | null = null;
  private recentSpoken = new Map<string, number>();
  private onSpokenCallback: ((item: VoiceAlertItem) => void) | null = null;

  isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  /**
   * Returns true while TTS is speaking or within 450ms after finishing,
   * so continuous speech recognition ignores echo from Smart Assist's own voice.
   */
  isSpeakingOrCoolingDown(): boolean {
    return this.isSpeaking || Date.now() - this.lastEndedAt < 450;
  }

  setOnSpoken(cb: (item: VoiceAlertItem) => void): void {
    this.onSpokenCallback = cb;
  }

  configure(options: {
    enabled?: boolean;
    rate?: number;
    volume?: number;
    language?: SupportedLanguage;
  }): void {
    if (typeof options.enabled === 'boolean') {
      this.enabled = options.enabled;
      if (!this.enabled) {
        this.stopAll();
      }
    }
    if (typeof options.rate === 'number') {
      this.rate = Math.max(0.6, Math.min(1.8, options.rate));
    }
    if (typeof options.volume === 'number') {
      this.volume = Math.max(0, Math.min(1, options.volume));
    }
    if (options.language) {
      this.language = options.language;
    }
  }

  getLastMessage(): string | null {
    return this.lastMessage;
  }

  stopAll(): void {
    this.queue = [];
    this.isSpeaking = false;
    this.activePriority = null;
    this.lastEndedAt = Date.now();
    if (this.isSupported()) {
      window.speechSynthesis.cancel();
    }
  }

  repeatLast(): boolean {
    if (!this.lastMessage) return false;
    this.enqueue(this.lastMessage, 4, 'command', true);
    return true;
  }

  enqueue(
    message: string,
    priority: AlertPriority,
    source: AlertSource,
    force = false,
  ): void {
    const clean = message.trim();
    if (!clean) return;

    const now = Date.now();
    const normalizedKey = clean.toLowerCase();

    const cooldownMs = priority <= 2 ? 4000 : priority <= 4 ? 7000 : 12000;
    const lastSpokenAt = this.recentSpoken.get(normalizedKey);
    if (!force && lastSpokenAt && now - lastSpokenAt < cooldownMs) {
      return;
    }

    if (this.recentSpoken.size > 60) {
      for (const [k, ts] of this.recentSpoken.entries()) {
        if (now - ts > 30000) this.recentSpoken.delete(k);
      }
    }

    const item: QueuedAnnouncement = {
      id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
      message: clean,
      priority,
      source,
      queuedAt: now,
    };

    this.lastMessage = clean;
    this.recentSpoken.set(normalizedKey, now);
    this.onSpokenCallback?.({
      id: item.id,
      message: clean,
      priority,
      source,
      timestamp: new Date(now).toISOString(),
    });

    if (!this.enabled || !this.isSupported()) {
      return;
    }

    if (
      this.isSpeaking &&
      this.activePriority !== null &&
      priority <= 2 &&
      priority < this.activePriority
    ) {
      window.speechSynthesis.cancel();
      this.isSpeaking = false;
      this.activePriority = null;
      this.queue.unshift(item);
      this.processNext();
      return;
    }

    if (this.queue.length >= 4) {
      this.queue = this.queue.filter((q) => q.priority <= 3);
    }

    this.queue.push(item);
    this.queue.sort((a, b) => a.priority - b.priority || a.queuedAt - b.queuedAt);

    if (!this.isSpeaking) {
      this.processNext();
    }
  }

  private cachedVoices: SpeechSynthesisVoice[] = [];

  constructor() {
    if (this.isSupported()) {
      const refresh = () => {
        this.cachedVoices = window.speechSynthesis.getVoices();
      };
      refresh();
      window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
    }
  }

  private pickVoiceForLanguage(lang: SupportedLanguage): SpeechSynthesisVoice | null {
    if (!this.isSupported()) return null;
    const liveVoices = window.speechSynthesis.getVoices();
    const voices = liveVoices.length > 0 ? liveVoices : this.cachedVoices;
    if (!voices.length) return null;

    const target = lang.toLowerCase();
    const prefix = target.split('-')[0];

    const exactMatches = voices.filter((v) => v.lang.toLowerCase() === target);
    const preferredExact =
      exactMatches.find((v) => /google|natural|neural/i.test(v.name)) ?? exactMatches[0];
    if (preferredExact) return preferredExact;

    const prefixMatches = voices.filter((v) =>
      v.lang.toLowerCase().startsWith(prefix),
    );
    const preferredPrefix =
      prefixMatches.find((v) => /google|natural|neural/i.test(v.name)) ?? prefixMatches[0];
    if (preferredPrefix) return preferredPrefix;

    return null;
  }

  private processNext(): void {
    if (!this.enabled || !this.isSupported()) {
      this.isSpeaking = false;
      this.activePriority = null;
      return;
    }

    const next = this.queue.shift();
    if (!next) {
      this.isSpeaking = false;
      this.activePriority = null;
      this.lastEndedAt = Date.now();
      return;
    }

    this.isSpeaking = true;
    this.activePriority = next.priority;

    const utterance = new SpeechSynthesisUtterance(next.message);
    utterance.rate = this.rate;
    utterance.volume = this.volume;
    utterance.lang = this.language;
    const matchedVoice = this.pickVoiceForLanguage(this.language);
    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }

    utterance.onend = () => {
      this.isSpeaking = false;
      this.activePriority = null;
      this.lastEndedAt = Date.now();
      this.processNext();
    };

    utterance.onerror = () => {
      this.isSpeaking = false;
      this.activePriority = null;
      this.lastEndedAt = Date.now();
      this.processNext();
    };

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      this.isSpeaking = false;
      this.activePriority = null;
      this.lastEndedAt = Date.now();
    }
  }
}
