import type { SupportedLanguage, VoiceInputMode } from '../types/smartAssist.ts';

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
  maxAlternatives: number;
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

export function isAiMicRecordingSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] ?? '' : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio clip.'));
    reader.readAsDataURL(blob);
  });
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported?.(mime)) {
      return mime;
    }
  }
  return 'audio/webm';
}

export function createSpeechRecognitionController(handlers: {
  onTranscript: (transcript: string) => void;
  onInterimTranscript?: (transcript: string) => void;
  onListeningChange: (listening: boolean) => void;
  onTranscribingChange?: (transcribing: boolean) => void;
  onError: (message: string) => void;
  shouldIgnoreInput?: () => boolean;
}) {
  let recognition: SpeechRecognitionInstance | null = null;
  let active = false;
  let desiredContinuous = false;
  let currentLang: SupportedLanguage = 'en-IN';
  let inputMode: VoiceInputMode = 'auto';
  let restartTimer: number | null = null;

  // MediaRecorder state for AI Multilingual Mic (supports Marathi, Hindi, and all 15 languages on any browser)
  let mediaRecorder: MediaRecorder | null = null;
  let mediaStream: MediaStream | null = null;
  let audioChunks: Blob[] = [];
  let recordMaxTimer: number | null = null;
  let isRecordingAiMic = false;

  const clearRestartTimer = () => {
    if (restartTimer !== null) {
      window.clearTimeout(restartTimer);
      restartTimer = null;
    }
  };

  const clearRecordTimer = () => {
    if (recordMaxTimer !== null) {
      window.clearTimeout(recordMaxTimer);
      recordMaxTimer = null;
    }
  };

  const releaseMediaTracks = () => {
    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => track.stop());
      mediaStream = null;
    }
  };

  const stopAiMicRecording = () => {
    clearRecordTimer();
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      try {
        mediaRecorder.stop();
      } catch {
        // ignore
      }
    } else {
      isRecordingAiMic = false;
      releaseMediaTracks();
      handlers.onListeningChange(false);
    }
  };

  const launchAiMicRecording = async () => {
    if (!isAiMicRecordingSupported()) {
      handlers.onError(
        'Microphone recording is unavailable in this browser. Type your command below.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStream = stream;
      audioChunks = [];
      const mimeType = pickSupportedAudioMime();
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, { mimeType });
      } catch {
        recorder = new MediaRecorder(stream);
      }
      mediaRecorder = recorder;
      isRecordingAiMic = true;
      handlers.onListeningChange(true);

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          audioChunks.push(event.data);
        }
      };

      recorder.onerror = () => {
        isRecordingAiMic = false;
        clearRecordTimer();
        releaseMediaTracks();
        handlers.onListeningChange(false);
        handlers.onTranscribingChange?.(false);
        handlers.onError('Could not record voice command right now.');
      };

      recorder.onstop = async () => {
        isRecordingAiMic = false;
        clearRecordTimer();
        releaseMediaTracks();
        handlers.onListeningChange(false);

        const blob = new Blob(audioChunks, { type: mimeType.split(';')[0] || 'audio/webm' });
        audioChunks = [];
        if (blob.size < 600) {
          return;
        }

        handlers.onTranscribingChange?.(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: blob.type || 'audio/webm',
              language: currentLang,
            }),
          });
          const payload = (await res.json().catch(() => ({}))) as {
            transcript?: string;
            error?: string;
          };
          if (!res.ok) {
            throw new Error(payload.error || 'Voice transcription failed.');
          }
          const spoken = payload.transcript?.trim();
          if (spoken) {
            handlers.onTranscript(spoken);
          } else {
            handlers.onError('No speech detected. Please speak again.');
          }
        } catch (err) {
          handlers.onError(
            err instanceof Error ? err.message : 'Unable to transcribe spoken command.',
          );
        } finally {
          handlers.onTranscribingChange?.(false);
        }
      };

      recorder.start();
      // Auto-stop after 6 seconds so user does not have to tap Stop again
      recordMaxTimer = window.setTimeout(() => {
        stopAiMicRecording();
      }, 6000);
    } catch (err) {
      isRecordingAiMic = false;
      releaseMediaTracks();
      handlers.onListeningChange(false);
      const denied = err instanceof DOMException && err.name === 'NotAllowedError';
      handlers.onError(
        denied
          ? 'Microphone permission was denied. Allow microphone access or type a command.'
          : 'Unable to access microphone right now.',
      );
    }
  };

  const launchBrowserRecognition = () => {
    if (!isSpeechRecognitionSupported()) {
      if (inputMode === 'auto' && isAiMicRecordingSupported()) {
        void launchAiMicRecording();
        return;
      }
      handlers.onError(
        'Speech recognition is not supported in this browser. Switch Voice Listening to AI Multilingual Mic or type a command.',
      );
      return;
    }

    const w = window as unknown as Record<string, unknown>;
    const Ctor = (w['SpeechRecognition'] ||
      w['webkitSpeechRecognition']) as SpeechRecognitionConstructor;

    const instance = new Ctor();
    instance.continuous = desiredContinuous;
    instance.interimResults = true;
    instance.maxAlternatives = 3;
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
      // If browser SpeechRecognition does not support the selected language (e.g., Marathi/regional),
      // seamlessly fall back to AI Multilingual Mic recording in 'auto' mode.
      if (
        (event.error === 'language-not-supported' || event.error === 'network') &&
        inputMode === 'auto' &&
        isAiMicRecordingSupported() &&
        !desiredContinuous
      ) {
        void launchAiMicRecording();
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
            launchBrowserRecognition();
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
    inputMode?: VoiceInputMode;
  }) => {
    const langChanged = Boolean(options.language && options.language !== currentLang);
    if (options.language) {
      currentLang = options.language;
    }
    if (options.inputMode) {
      inputMode = options.inputMode;
    }
    if (typeof options.continuous === 'boolean') {
      desiredContinuous = options.continuous;
      if (desiredContinuous && !active && !isRecordingAiMic) {
        launchBrowserRecognition();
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
        restartTimer = window.setTimeout(() => launchBrowserRecognition(), 250);
      }
    }
  };

  const start = () => {
    clearRestartTimer();
    if (isRecordingAiMic) {
      stopAiMicRecording();
      return;
    }
    if (active && recognition) {
      desiredContinuous = false;
      try {
        recognition.stop();
      } catch {
        // ignore
      }
      return;
    }
    if (inputMode === 'ai_mic') {
      void launchAiMicRecording();
    } else {
      launchBrowserRecognition();
    }
  };

  const stop = () => {
    desiredContinuous = false;
    clearRestartTimer();
    if (isRecordingAiMic) {
      stopAiMicRecording();
    }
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
