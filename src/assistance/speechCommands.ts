import type { SupportedLanguage } from '../types/smartAssist.ts';

interface SpeechRecognitionResultItem {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionResultItem;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w['SpeechRecognition'] || w['webkitSpeechRecognition']);
}

export function createSpeechRecognitionController(handlers: {
  onTranscript: (transcript: string) => void;
  onInterimTranscript?: (transcript: string) => void;
  onListeningChange: (listening: boolean) => void;
  onError: (message: string) => void;
  shouldIgnoreInput?: () => boolean;
}) {
  let recognition: SpeechRecognitionInstance | null = null;
  let active = false;
  let desiredContinuous = false;
  let currentLang: SupportedLanguage = 'en-IN';
  let restartTimer: number | null = null;

  const clearRestartTimer = () => {
    if (restartTimer !== null) {
      window.clearTimeout(restartTimer);
      restartTimer = null;
    }
  };

  const launchInstance = () => {
    if (!isSpeechRecognitionSupported()) {
      handlers.onError(
        'Speech recognition is not supported in this browser. Use the command bar below.',
      );
      return;
    }

    const w = window as unknown as Record<string, unknown>;
    const Ctor = (w['SpeechRecognition'] ||
      w['webkitSpeechRecognition']) as SpeechRecognitionConstructor;

    const instance = new Ctor();
    instance.continuous = desiredContinuous;
    instance.interimResults = true;
    instance.lang = currentLang;

    instance.onstart = () => {
      active = true;
      handlers.onListeningChange(true);
    };

    instance.onresult = (event: SpeechRecognitionEventLike) => {
      // Ignore echo while Smart Assist TTS is speaking
      if (handlers.shouldIgnoreInput?.()) {
        return;
      }

      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const phrase = result?.[0]?.transcript?.trim();
        if (!phrase) continue;
        if (result.isFinal) {
          handlers.onInterimTranscript?.('');
          handlers.onTranscript(phrase);
        } else {
          interim += `${phrase} `;
        }
      }
      if (interim.trim()) {
        handlers.onInterimTranscript?.(interim.trim());
      }
    };

    instance.onerror = (event: SpeechRecognitionErrorEventLike) => {
      active = false;
      handlers.onInterimTranscript?.('');
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        desiredContinuous = false;
        handlers.onListeningChange(false);
        handlers.onError(
          'Microphone permission was denied. Allow microphone access or type a command.',
        );
        return;
      }
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        handlers.onError(`Voice recognition error (${event.error}).`);
      }
      if (!desiredContinuous) {
        handlers.onListeningChange(false);
      }
    };

    instance.onend = () => {
      active = false;
      handlers.onInterimTranscript?.('');
      if (desiredContinuous) {
        clearRestartTimer();
        restartTimer = window.setTimeout(() => {
          if (desiredContinuous && !active) {
            launchInstance();
          }
        }, 400);
      } else {
        handlers.onListeningChange(false);
      }
    };

    recognition = instance;
    try {
      instance.start();
    } catch {
      active = false;
      if (!desiredContinuous) {
        handlers.onListeningChange(false);
        handlers.onError('Unable to start microphone listening right now.');
      }
    }
  };

  const configure = (options: {
    language?: SupportedLanguage;
    continuous?: boolean;
  }) => {
    const langChanged = Boolean(options.language && options.language !== currentLang);
    if (options.language) {
      currentLang = options.language;
    }
    if (typeof options.continuous === 'boolean') {
      desiredContinuous = options.continuous;
      if (desiredContinuous && !active) {
        launchInstance();
        return;
      }
      if (!desiredContinuous && active) {
        stop();
        return;
      }
    }
    if (langChanged && active && recognition) {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
      if (!desiredContinuous) {
        clearRestartTimer();
        restartTimer = window.setTimeout(() => launchInstance(), 250);
      }
    }
  };

  const start = () => {
    clearRestartTimer();
    if (active && recognition) {
      desiredContinuous = false;
      try {
        recognition.stop();
      } catch {
        // ignore
      }
      return;
    }
    launchInstance();
  };

  const stop = () => {
    desiredContinuous = false;
    clearRestartTimer();
    if (recognition && active) {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    }
    active = false;
    handlers.onInterimTranscript?.('');
    handlers.onListeningChange(false);
  };

  return { start, stop, configure };
}
