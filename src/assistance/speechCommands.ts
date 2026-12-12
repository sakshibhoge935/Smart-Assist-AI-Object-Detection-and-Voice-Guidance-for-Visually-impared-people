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
  onListeningChange: (listening: boolean) => void;
  onError: (message: string) => void;
}) {
  let recognition: SpeechRecognitionInstance | null = null;
  let active = false;

  const start = () => {
    if (!isSpeechRecognitionSupported()) {
      handlers.onError('Speech recognition is not supported in this browser. Use the command input below.');
      return;
    }

    if (active && recognition) {
      recognition.stop();
      return;
    }

    const w = window as unknown as Record<string, unknown>;
    const Ctor = (w['SpeechRecognition'] ||
      w['webkitSpeechRecognition']) as SpeechRecognitionConstructor;

    const instance = new Ctor();
    instance.continuous = false;
    instance.interimResults = false;
    instance.lang = 'en-US';

    instance.onstart = () => {
      active = true;
      handlers.onListeningChange(true);
    };

    instance.onresult = (event: SpeechRecognitionEventLike) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result?.isFinal && result[0]?.transcript) {
          handlers.onTranscript(result[0].transcript.trim());
        }
      }
    };

    instance.onerror = (event: SpeechRecognitionErrorEventLike) => {
      active = false;
      handlers.onListeningChange(false);
      if (event.error === 'not-allowed') {
        handlers.onError('Microphone permission was denied. Allow microphone access or type a command.');
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        handlers.onError(`Voice recognition error (${event.error}). Try again or type a command.`);
      }
    };

    instance.onend = () => {
      active = false;
      handlers.onListeningChange(false);
    };

    recognition = instance;
    try {
      instance.start();
    } catch {
      active = false;
      handlers.onListeningChange(false);
      handlers.onError('Unable to start microphone listening right now.');
    }
  };

  const stop = () => {
    if (recognition && active) {
      try {
        recognition.stop();
      } catch {
        // ignore already-stopped errors
      }
    }
    active = false;
    handlers.onListeningChange(false);
  };

  return { start, stop };
}
