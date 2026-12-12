import type {
  AiVoicePersona,
  AlertPriority,
  AlertSource,
  SupportedLanguage,
  VoiceAlertItem,
  VoiceEngineMode,
} from '../types/smartAssist.ts';

export interface AiVoicePersonaMeta {
  id: AiVoicePersona;
  label: string;
  styleTag: string;
  description: string;
}

export const AI_VOICE_PERSONAS: AiVoicePersonaMeta[] = [
  {
    id: 'Kore',
    label: 'Kore',
    styleTag: 'Clear Female',
    description: 'Crisp, calm, high-clarity guidance voice across all languages.',
  },
  {
    id: 'Puck',
    label: 'Puck',
    styleTag: 'Warm Friendly',
    description: 'Upbeat, natural conversational tone for daily assistance.',
  },
  {
    id: 'Charon',
    label: 'Charon',
    styleTag: 'Deep Calm Male',
    description: 'Steady, lower-pitched reassuring voice for outdoor navigation.',
  },
  {
    id: 'Fenrir',
    label: 'Fenrir',
    styleTag: 'Bold Expressive',
    description: 'Strong, clear projection that cuts through busy street noise.',
  },
  {
    id: 'Zephyr',
    label: 'Zephyr',
    styleTag: 'Soft Gentle',
    description: 'Light, soothing voice ideal for quiet indoor reading and OCR.',
  },
];

export interface BrowserVoiceInfo {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
}

interface QueuedAnnouncement {
  id: string;
  message: string;
  priority: AlertPriority;
  source: AlertSource;
  queuedAt: number;
  overrideEngine?: VoiceEngineMode;
  overridePersona?: AiVoicePersona;
  overrideBrowserVoiceURI?: string;
}

export class VoiceGuidanceEngine {
  private enabled = true;
  private rate = 1.05;
  private pitch = 1.0;
  private volume = 1.0;
  private language: SupportedLanguage = 'en-IN';
  private voiceEngine: VoiceEngineMode = 'auto';
  private aiVoicePersona: AiVoicePersona = 'Kore';
  private browserVoiceURI = '';

  private queue: QueuedAnnouncement[] = [];
  private activePriority: AlertPriority | null = null;
  private isSpeaking = false;
  private lastEndedAt = 0;
  private lastMessage: string | null = null;
  private recentSpoken = new Map<string, number>();
  private onSpokenCallback: ((item: VoiceAlertItem) => void) | null = null;

  private cachedVoices: SpeechSynthesisVoice[] = [];
  private voiceListeners = new Set<() => void>();
  private activeAudio: HTMLAudioElement | null = null;
  private activeFetchController: AbortController | null = null;
  private ttsAudioCache = new Map<string, string>(); // key -> data:audio/wav;base64,...
  private aiTtsCooldownUntil = 0;
  private lastUncachedAiTtsAt = 0;

  constructor() {
    if (this.isBrowserTtsSupported()) {
      const refresh = () => {
        this.cachedVoices = window.speechSynthesis.getVoices();
        for (const cb of this.voiceListeners) {
          cb();
        }
      };
      refresh();
      window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
    }
  }

  isBrowserTtsSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  isSupported(): boolean {
    return typeof window !== 'undefined' && (this.isBrowserTtsSupported() || typeof Audio !== 'undefined');
  }

  subscribeVoicesChanged(cb: () => void): () => void {
    this.voiceListeners.add(cb);
    return () => {
      this.voiceListeners.delete(cb);
    };
  }

  getAvailableBrowserVoices(): BrowserVoiceInfo[] {
    if (!this.isBrowserTtsSupported()) return [];
    const live = window.speechSynthesis.getVoices();
    const list = live.length > 0 ? live : this.cachedVoices;
    return list.map((v) => ({
      voiceURI: v.voiceURI,
      name: v.name,
      lang: v.lang,
      localService: v.localService,
    }));
  }

  hasNativeBrowserVoiceForLanguage(lang: SupportedLanguage): boolean {
    return this.pickVoiceForLanguage(lang, '', false) !== null;
  }

  /**
   * Returns true while TTS (Browser or Neural AI Audio) is speaking or within 450ms after finishing,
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
    pitch?: number;
    volume?: number;
    language?: SupportedLanguage;
    voiceEngine?: VoiceEngineMode;
    aiVoicePersona?: AiVoicePersona;
    browserVoiceURI?: string;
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
    if (typeof options.pitch === 'number') {
      this.pitch = Math.max(0.6, Math.min(1.5, options.pitch));
    }
    if (typeof options.volume === 'number') {
      this.volume = Math.max(0, Math.min(1, options.volume));
    }
    if (options.language) {
      this.language = options.language;
    }
    if (options.voiceEngine) {
      this.voiceEngine = options.voiceEngine;
    }
    if (options.aiVoicePersona) {
      this.aiVoicePersona = options.aiVoicePersona;
    }
    if (typeof options.browserVoiceURI === 'string') {
      this.browserVoiceURI = options.browserVoiceURI;
    }
  }

  getLastMessage(): string | null {
    return this.lastMessage;
  }

  private stopActivePlayback(): void {
    if (this.activeFetchController) {
      this.activeFetchController.abort();
      this.activeFetchController = null;
    }
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.src = '';
      } catch {
        // ignore
      }
      this.activeAudio = null;
    }
    if (this.isBrowserTtsSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  stopAll(): void {
    this.queue = [];
    this.isSpeaking = false;
    this.activePriority = null;
    this.lastEndedAt = Date.now();
    this.stopActivePlayback();
  }

  repeatLast(): boolean {
    if (!this.lastMessage) return false;
    this.enqueue(this.lastMessage, 4, 'command', true);
    return true;
  }

  /**
   * Immediately previews a voice sample in Settings (interrupting current playback,
   * bypassing cooldown, and optionally testing a newly clicked engine/persona/browser voice).
   */
  previewVoice(
    sampleText: string,
    overrides?: {
      voiceEngine?: VoiceEngineMode;
      aiVoicePersona?: AiVoicePersona;
      browserVoiceURI?: string;
    },
  ): void {
    const clean = sampleText.trim();
    if (!clean) return;
    this.stopAll();
    const item: QueuedAnnouncement = {
      id: `preview-${Date.now()}`,
      message: clean,
      priority: 4,
      source: 'command',
      queuedAt: Date.now(),
      overrideEngine: overrides?.voiceEngine,
      overridePersona: overrides?.aiVoicePersona,
      overrideBrowserVoiceURI: overrides?.browserVoiceURI,
    };
    this.queue.unshift(item);
    void this.processNext(true);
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
    const normalizedKey = `${this.language}:${clean.toLowerCase()}`;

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
      this.stopActivePlayback();
      this.isSpeaking = false;
      this.activePriority = null;
      this.queue.unshift(item);
      void this.processNext();
      return;
    }

    if (this.queue.length >= 4) {
      this.queue = this.queue.filter((q) => q.priority <= 3);
    }

    this.queue.push(item);
    this.queue.sort((a, b) => a.priority - b.priority || a.queuedAt - b.queuedAt);

    if (!this.isSpeaking) {
      void this.processNext();
    }
  }

  private pickVoiceForLanguage(
    lang: SupportedLanguage,
    preferredURI: string,
    allowScriptFallback = false,
  ): SpeechSynthesisVoice | null {
    if (!this.isBrowserTtsSupported()) return null;
    const liveVoices = window.speechSynthesis.getVoices();
    const voices = liveVoices.length > 0 ? liveVoices : this.cachedVoices;
    if (!voices.length) return null;

    if (preferredURI) {
      const explicit = voices.find((v) => v.voiceURI === preferredURI);
      if (explicit) return explicit;
    }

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

    // Script-family fallback for browser TTS when exact regional OS voice is absent
    // (e.g. Marathi uses the same Devanagari script as Hindi, so hi-IN reads Marathi cleanly).
    if (allowScriptFallback) {
      if (prefix === 'mr') {
        const hiMatches = voices.filter((v) => v.lang.toLowerCase().startsWith('hi'));
        const preferredHi =
          hiMatches.find((v) => /google|natural|neural/i.test(v.name)) ?? hiMatches[0];
        if (preferredHi) return preferredHi;
      } else if (prefix === 'ur') {
        const arMatches = voices.filter((v) => v.lang.toLowerCase().startsWith('ar'));
        if (arMatches[0]) return arMatches[0];
      }
    }

    return null;
  }

  private shouldUseAiNaturalVoice(
    engine: VoiceEngineMode,
    persona: AiVoicePersona,
    browserVoiceURI: string,
    item: QueuedAnnouncement,
  ): boolean {
    if (engine === 'browser') return false;

    const cacheKey = `${this.language}|${persona}|${item.message}`;
    if (this.ttsAudioCache.has(cacheKey)) {
      return true;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return false;
    }

    // During a rate-limit cooldown, immediately use browser speech without failing requests
    if (Date.now() < this.aiTtsCooldownUntil) {
      return false;
    }

    const isRapidLiveAlert = item.source === 'detection' || item.source === 'hazard';

    if (engine === 'ai_natural') {
      // Preserve RPM budget during rapid live-camera object alerts by spacing uncached live calls
      if (isRapidLiveAlert && Date.now() - this.lastUncachedAiTtsAt < 20000) {
        return false;
      }
      return true;
    }

    // 'auto' mode: if user explicitly picked a browser voice, honor it;
    // otherwise use native browser voice when available for the selected language,
    // and automatically upgrade to Gemini Neural TTS when the device lacks a voice
    // for Marathi, Hindi, or other selected regional languages.
    if (browserVoiceURI) {
      return false;
    }
    if (this.hasNativeBrowserVoiceForLanguage(this.language)) {
      return false;
    }
    // In Smart Auto mode, keep rapid real-time detection alerts snappy on browser speech when
    // another AI TTS request was made recently, preserving quota for scene/OCR/voice commands.
    if (isRapidLiveAlert && Date.now() - this.lastUncachedAiTtsAt < 22000) {
      return false;
    }
    return true;
  }

  private finishCurrentAndContinue(): void {
    this.isSpeaking = false;
    this.activePriority = null;
    this.lastEndedAt = Date.now();
    void this.processNext();
  }

  private speakWithBrowser(item: QueuedAnnouncement, browserVoiceURI: string): void {
    if (!this.isBrowserTtsSupported()) {
      this.finishCurrentAndContinue();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(item.message);
    utterance.rate = this.rate;
    utterance.pitch = this.pitch;
    utterance.volume = this.volume;
    utterance.lang = this.language;
    const matchedVoice = this.pickVoiceForLanguage(this.language, browserVoiceURI, true);
    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }

    utterance.onend = () => {
      this.finishCurrentAndContinue();
    };
    utterance.onerror = () => {
      this.finishCurrentAndContinue();
    };

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      this.finishCurrentAndContinue();
    }
  }

  private async speakWithAiNatural(
    item: QueuedAnnouncement,
    persona: AiVoicePersona,
    fallbackBrowserURI: string,
  ): Promise<void> {
    const cacheKey = `${this.language}|${persona}|${item.message}`;
    let dataUrl = this.ttsAudioCache.get(cacheKey);

    if (!dataUrl) {
      const controller = new AbortController();
      this.activeFetchController = controller;
      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            text: item.message,
            language: this.language,
            voiceName: persona,
          }),
        });
        if (res.status === 429) {
          this.aiTtsCooldownUntil = Date.now() + 60_000;
          this.activeFetchController = null;
          this.speakWithBrowser(item, fallbackBrowserURI);
          return;
        }
        if (!res.ok) {
          throw new Error(`TTS HTTP ${res.status}`);
        }
        const payload = (await res.json()) as {
          audioBase64?: string;
          mimeType?: string;
          fallbackToBrowser?: boolean;
          retryAfterSec?: number;
        };
        if (payload.fallbackToBrowser || !payload.audioBase64) {
          if (payload.retryAfterSec && payload.retryAfterSec > 0) {
            this.aiTtsCooldownUntil = Date.now() + payload.retryAfterSec * 1000;
          }
          this.activeFetchController = null;
          this.speakWithBrowser(item, fallbackBrowserURI);
          return;
        }
        this.lastUncachedAiTtsAt = Date.now();
        dataUrl = `data:${payload.mimeType || 'audio/wav'};base64,${payload.audioBase64}`;
        if (this.ttsAudioCache.size >= 40) {
          const oldestKey = this.ttsAudioCache.keys().next().value;
          if (oldestKey) this.ttsAudioCache.delete(oldestKey);
        }
        this.ttsAudioCache.set(cacheKey, dataUrl);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        // Seamless fallback to local browser speech synthesis
        this.activeFetchController = null;
        this.speakWithBrowser(item, fallbackBrowserURI);
        return;
      } finally {
        if (this.activeFetchController === controller) {
          this.activeFetchController = null;
        }
      }
    }

    try {
      const audio = new Audio(dataUrl);
      audio.volume = this.volume;
      audio.playbackRate = Math.max(0.75, Math.min(1.5, this.rate));
      this.activeAudio = audio;

      audio.onended = () => {
        if (this.activeAudio === audio) this.activeAudio = null;
        this.finishCurrentAndContinue();
      };
      audio.onerror = () => {
        if (this.activeAudio === audio) this.activeAudio = null;
        this.speakWithBrowser(item, fallbackBrowserURI);
      };

      await audio.play();
    } catch {
      this.activeAudio = null;
      this.speakWithBrowser(item, fallbackBrowserURI);
    }
  }

  private async processNext(allowWhenMuted = false): Promise<void> {
    if ((!this.enabled && !allowWhenMuted) || !this.isSupported()) {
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

    const engine = next.overrideEngine ?? this.voiceEngine;
    const persona = next.overridePersona ?? this.aiVoicePersona;
    const browserURI =
      next.overrideBrowserVoiceURI !== undefined
        ? next.overrideBrowserVoiceURI
        : this.browserVoiceURI;

    if (this.shouldUseAiNaturalVoice(engine, persona, browserURI, next)) {
      await this.speakWithAiNatural(next, persona, browserURI);
    } else {
      this.speakWithBrowser(next, browserURI);
    }
  }
}
