import React, { useEffect, useRef, useState } from 'react';
import {
  Globe,
  Landmark,
  Mic,
  Moon,
  RotateCcw,
  Save,
  Sun,
  TrainFront,
  Vibrate,
  Volume2,
} from 'lucide-react';
import type {
  AiVoicePersona,
  HapticIntensity,
  HapticPatternId,
  HapticPreferences,
  SmartAssistSettings,
  SupportedLanguage,
  VoiceEngineMode,
  VoiceInputMode,
} from '../types/smartAssist.ts';
import {
  DEFAULT_HAPTIC_PREFERENCES,
  HAPTIC_PATTERNS,
  HAPTIC_PATTERN_LIST,
  HAPTIC_PRESETS,
} from '../assistance/hapticEngine.ts';
import {
  AI_VOICE_PERSONAS,
  type BrowserVoiceInfo,
} from '../assistance/voiceEngine.ts';
import {
  detectBrowserLanguage,
  getLanguageOption,
  getTranslations,
  LANGUAGE_OPTIONS,
} from '../i18n/translations.ts';

interface SettingsPanelProps {
  settings: SmartAssistSettings;
  onChange: (next: SmartAssistSettings) => void;
  onSelectLanguage: (lang: SupportedLanguage) => void;
  homeAddress: string;
  onSaveHomeAddress: (address: string) => Promise<void>;
  isDarkTheme: boolean;
  onToggleTheme: () => void;
  isAuthenticated: boolean;
  hapticsSupported: boolean;
  onTestHapticPattern: (
    patternId: HapticPatternId,
    intensityOverride?: HapticIntensity,
  ) => number[];
  browserVoices: BrowserVoiceInfo[];
  hasNativeVoiceForLanguage: boolean;
  speechRecognitionSupported: boolean;
  aiMicSupported: boolean;
  onPreviewVoice: (overrides?: {
    voiceEngine?: VoiceEngineMode;
    aiVoicePersona?: AiVoicePersona;
    browserVoiceURI?: string;
  }) => void;
}

const DISTANCE_PATTERN_ROWS: Array<{
  key: keyof HapticPreferences['distancePatterns'];
  label: string;
  rangeHint: string;
  dotClass: string;
}> = [
  {
    key: 'veryNear',
    label: 'Very near obstacle',
    rangeHint: 'Under 1 m — immediate reach',
    dotClass: 'bg-red-500',
  },
  {
    key: 'near',
    label: 'Near obstacle',
    rangeHint: '1 – 2 m — approaching closely',
    dotClass: 'bg-amber-500',
  },
  {
    key: 'medium',
    label: 'Medium distance',
    rangeHint: '2 – 4 m — ahead in path',
    dotClass: 'bg-blue-500',
  },
  {
    key: 'far',
    label: 'Far object',
    rangeHint: 'Over 4 m — background awareness',
    dotClass: 'bg-slate-400',
  },
];

const SEVERITY_PATTERN_ROWS: Array<{
  key: keyof HapticPreferences['severityPatterns'];
  label: string;
  hint: string;
  dotClass: string;
}> = [
  {
    key: 'critical',
    label: 'Critical hazard',
    hint: 'Imminent collision, very close vehicle, or expired medicine',
    dotClass: 'bg-red-600',
  },
  {
    key: 'warning',
    label: 'Warning',
    hint: 'Vehicles, staircases, or moving hazards nearby',
    dotClass: 'bg-amber-500',
  },
  {
    key: 'caution',
    label: 'Caution',
    hint: 'Static obstacles or path obstructions ahead',
    dotClass: 'bg-sky-500',
  },
];

const INTENSITY_OPTIONS: Array<{
  id: HapticIntensity;
  label: string;
  hint: string;
}> = [
  { id: 'subtle', label: 'Subtle', hint: '65% pulse duration' },
  { id: 'standard', label: 'Standard', hint: 'Balanced rhythm' },
  { id: 'strong', label: 'Strong', hint: '140% pulse duration' },
];

const VOICE_COMMAND_GROUPS: Array<{ title: string; items: Array<[string, string]> }> = [
  {
    title: 'Vision, Object Finder & Visual Q&A',
    items: [
      ['"Start Smart Assist" / "Stop Smart Assist"', 'Start or stop webcam detection & alerts'],
      ['"Precision scan"', 'Run high-accuracy Cloud + Edge 2D object scan'],
      ['"Find my bottle / phone / keys / chair"', 'Highlight target object with directional sonar & guidance'],
      ['"Stop finding" / "Found it"', 'Turn off the active Find My Object radar'],
      ['"Ask camera is the door open?"', 'Ask any custom visual question about what is in view'],
      ['"Describe my surroundings"', 'Full scene, people, clothing, and hazard narration'],
      ['"What is in front / on my left / on my right?"', 'Check obstacles in a specific direction'],
      ['"Identify the person"', 'Describe visible people, clothing, and activities'],
    ],
  },
  {
    title: 'Documents, Products, Medicine & Currency',
    items: [
      ['"Read the signboard" / "Read text"', 'Read signs, shop names, room & bus numbers'],
      ['"Read document" / "Read menu" / "Scan food label"', 'Read full pages, bills, menus, or food expiry & allergens'],
      ['"Identify medicine" / "Scan medicine"', 'Read medicine name, dosage, and expiry check'],
      ['"Identify currency" / "How much money is this"', 'Recognize banknotes/coins and total value'],
    ],
  },
  {
    title: 'Walking Navigation & Emergency SOS',
    items: [
      ['"Navigate to <place>" / "I want to go home"', 'Plan walking directions with voice steps'],
      ['"Find the nearest hospital / pharmacy"', 'Locate closest landmark and route there'],
      ['"Next step" / "Previous step" / "Repeat step"', 'Control turn-by-turn steps hands-free'],
      ['"What landmarks or transit are nearby?"', 'Announce nearby bus stops, stations, and landmarks'],
      ['"Enable / disable landmark announcements"', 'Toggle automatic landmark and transit callouts'],
      ['"Where am I?"', 'Announce current GPS coordinates'],
      ['"Emergency SOS" / "I need help"', 'Trigger SOS alarm, vibration, and location share'],
    ],
  },
  {
    title: 'Daily Utilities, Reminders & App Controls',
    items: [
      ['"Check lighting" / "Are the lights on?"', 'Detect ambient room brightness offline from camera'],
      ['"Turn on screen torch" / "Turn off screen torch"', 'Illuminate nearby labels or medicine strips'],
      ['"What time is it?" / "Check battery" / "Daily briefing"', 'Instant spoken time, date, battery, and status report'],
      ['"Remind me to take medicine in 10 minutes"', 'Create a timed voice reminder'],
      ['"Read my reminders" / "Clear reminders"', 'Hear or clear active reminders'],
      ['"Open Navigation / Safety / History / Settings"', 'Switch between any Smart Assist screen'],
      [
        '"Switch to Hindi / Marathi / Tamil / Telugu / Spanish / French"',
        'Adapt interface, voice output, and speech recognition language',
      ],
      ['"Switch to offline mode / hybrid mode"', 'Toggle Edge Local vs Hybrid Edge + Cloud AI'],
      ['"Speak faster / slower" · "Volume up / down"', 'Adjust voice guidance speed and volume'],
      ['"Enable continuous listening" / "Help"', 'Toggle hands-free mic or hear command guide'],
    ],
  },
];

const KEYBOARD_SHORTCUTS = [
  ['Space', 'Start / Stop Smart Assist'],
  ['V', 'Listen for a spoken voice command'],
  ['P', 'Run Cloud Precision Object Scan'],
  ['D', 'Describe full surroundings'],
  ['T', 'Read visible signboard or text (OCR)'],
  ['G', 'Read full Document, Menu, or Product label'],
  ['B', 'Identify Medicine label & expiry'],
  ['C', 'Identify Currency notes & total'],
  ['L', 'Check ambient room lighting level'],
  ['R', 'Repeat last spoken message'],
  ['M', 'Toggle Voice Guidance On / Off'],
];

export function SettingsPanel({
  settings,
  onChange,
  onSelectLanguage,
  homeAddress,
  onSaveHomeAddress,
  isDarkTheme,
  onToggleTheme,
  isAuthenticated,
  hapticsSupported,
  onTestHapticPattern,
  browserVoices,
  hasNativeVoiceForLanguage,
  speechRecognitionSupported,
  aiMicSupported,
  onPreviewVoice,
}: SettingsPanelProps) {
  const [draftHome, setDraftHome] = useState(homeAddress);
  const [savingHome, setSavingHome] = useState(false);
  const [homeSavedMsg, setHomeSavedMsg] = useState<string | null>(null);
  const [activePreviewKey, setActivePreviewKey] = useState<string | null>(null);
  const [pulseLit, setPulseLit] = useState(false);
  const previewTimersRef = useRef<number[]>([]);
  const t = getTranslations(settings.language);
  const activeLangOption = getLanguageOption(settings.language);
  const langPrefix = settings.language.split('-')[0]?.toLowerCase() ?? 'en';
  const matchingBrowserVoices = browserVoices.filter((v) =>
    v.lang.toLowerCase().startsWith(langPrefix),
  );
  const otherBrowserVoices = browserVoices.filter(
    (v) => !v.lang.toLowerCase().startsWith(langPrefix),
  );

  const clearPreviewTimers = () => {
    for (const id of previewTimersRef.current) {
      window.clearTimeout(id);
    }
    previewTimersRef.current = [];
  };

  useEffect(() => {
    return () => {
      for (const id of previewTimersRef.current) {
        window.clearTimeout(id);
      }
      previewTimersRef.current = [];
    };
  }, []);

  const triggerPatternPreview = (
    key: string,
    patternId: HapticPatternId,
    intensityOverride?: HapticIntensity,
  ) => {
    clearPreviewTimers();
    const pulses = onTestHapticPattern(patternId, intensityOverride);
    if (pulses.length === 0) {
      setActivePreviewKey(null);
      setPulseLit(false);
      return;
    }

    setActivePreviewKey(key);
    setPulseLit(true);

    let elapsed = 0;
    pulses.forEach((durationMs, idx) => {
      elapsed += durationMs;
      const isEndOfSequence = idx === pulses.length - 1;
      const nextIsVibration = !isEndOfSequence && (idx + 1) % 2 === 0;
      const timerId = window.setTimeout(() => {
        if (isEndOfSequence) {
          setPulseLit(false);
          setActivePreviewKey(null);
        } else {
          setPulseLit(nextIsVibration);
        }
      }, elapsed);
      previewTimersRef.current.push(timerId);
    });
  };

  const applyHapticPreset = (presetId: (typeof HAPTIC_PRESETS)[number]['id']) => {
    const preset = HAPTIC_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    onChange({
      ...settings,
      haptics: {
        ...settings.haptics,
        preset: preset.id,
        distancePatterns: { ...preset.distancePatterns },
        severityPatterns: { ...preset.severityPatterns },
      },
    });
    triggerPatternPreview(`preset:${preset.id}`, preset.distancePatterns.veryNear);
  };

  const updateHapticIntensity = (intensity: HapticIntensity) => {
    onChange({
      ...settings,
      haptics: {
        ...settings.haptics,
        intensity,
      },
    });
    const samplePattern =
      settings.haptics.distancePatterns.near !== 'off'
        ? settings.haptics.distancePatterns.near
        : 'double_tap';
    triggerPatternPreview(`intensity:${intensity}`, samplePattern, intensity);
  };

  const updateDistancePattern = (
    band: keyof HapticPreferences['distancePatterns'],
    patternId: HapticPatternId,
  ) => {
    onChange({
      ...settings,
      haptics: {
        ...settings.haptics,
        preset: 'custom',
        distancePatterns: {
          ...settings.haptics.distancePatterns,
          [band]: patternId,
        },
      },
    });
    if (patternId !== 'off') {
      triggerPatternPreview(`dist:${band}`, patternId);
    }
  };

  const updateSeverityPattern = (
    level: keyof HapticPreferences['severityPatterns'],
    patternId: HapticPatternId,
  ) => {
    onChange({
      ...settings,
      haptics: {
        ...settings.haptics,
        preset: 'custom',
        severityPatterns: {
          ...settings.haptics.severityPatterns,
          [level]: patternId,
        },
      },
    });
    if (patternId !== 'off') {
      triggerPatternPreview(`sev:${level}`, patternId);
    }
  };

  const resetHapticPatterns = () => {
    onChange({
      ...settings,
      haptics: {
        ...DEFAULT_HAPTIC_PREFERENCES,
        distancePatterns: { ...DEFAULT_HAPTIC_PREFERENCES.distancePatterns },
        severityPatterns: { ...DEFAULT_HAPTIC_PREFERENCES.severityPatterns },
      },
    });
    triggerPatternPreview(
      'preset:pulse_cadence',
      DEFAULT_HAPTIC_PREFERENCES.distancePatterns.veryNear,
      DEFAULT_HAPTIC_PREFERENCES.intensity,
    );
  };

  const handleHomeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingHome(true);
    setHomeSavedMsg(null);
    try {
      await onSaveHomeAddress(draftHome.trim());
      setHomeSavedMsg(
        isAuthenticated
          ? 'Saved to your account profile.'
          : 'Saved locally in this browser. Sign in to sync across devices.',
      );
    } catch {
      setHomeSavedMsg('Could not save home address right now.');
    } finally {
      setSavingHome(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: Language, Audio, Haptics, AI Router & Home Address */}
      <div className="lg:col-span-7 space-y-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {t.voiceLanguageTitle}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {t.voiceLanguageDesc}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isDarkTheme ? (
                <>
                  <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  {t.lightMode}
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  {t.darkMode}
                </>
              )}
            </button>
          </div>

          {/* Adaptive 15-Language Selector with Auto-Detect */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {t.selectLanguageLabel} ({LANGUAGE_OPTIONS.length} languages)
              </p>
              <button
                type="button"
                onClick={() => onSelectLanguage(detectBrowserLanguage())}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                {t.autoDetectLanguage}
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {LANGUAGE_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => onSelectLanguage(opt.code)}
                  aria-pressed={settings.language === opt.code}
                  className={`rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                    settings.language === opt.code
                      ? 'border-blue-600 bg-blue-500/10 text-slate-900 dark:text-white'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <p className="text-xs font-semibold truncate">{opt.native}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {opt.label}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* All Voice Types, AI Neural Personas, Device Voices & Multilingual Listening */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Volume2 className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Voice Types &amp; Multilingual Listening
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onPreviewVoice()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                Test Voice ({activeLangOption.native})
              </button>
            </div>

            {/* Speaking Engine Mode */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Voice Output Engine
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    [
                      'auto',
                      'Smart Auto',
                      hasNativeVoiceForLanguage
                        ? `Uses native ${activeLangOption.label} device voice + AI fallback`
                        : `Auto-uses AI Natural voice for fluent ${activeLangOption.label}`,
                    ],
                    [
                      'ai_natural',
                      'AI Natural Voice',
                      'Lifelike neural voices for Marathi, Hindi & all 15 languages',
                    ],
                    [
                      'browser',
                      'Device Voice Only',
                      'Offline system speech synthesis from this device',
                    ],
                  ] as Array<[VoiceEngineMode, string, string]>
                ).map(([modeId, title, desc]) => (
                  <button
                    key={modeId}
                    type="button"
                    onClick={() => {
                      onChange({ ...settings, voiceEngine: modeId });
                      onPreviewVoice({ voiceEngine: modeId });
                    }}
                    aria-pressed={settings.voiceEngine === modeId}
                    className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                      settings.voiceEngine === modeId
                        ? 'border-blue-600 bg-blue-500/10 text-slate-900 dark:text-white'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <p className="text-xs font-semibold">{title}</p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                      {desc}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* AI Natural Voice Personas (5 Styles) */}
            {settings.voiceEngine !== 'browser' && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  AI Natural Voice Persona ({activeLangOption.native})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {AI_VOICE_PERSONAS.map((persona) => {
                    const isSelected = settings.aiVoicePersona === persona.id;
                    return (
                      <button
                        key={persona.id}
                        type="button"
                        onClick={() => {
                          onChange({ ...settings, aiVoicePersona: persona.id });
                          onPreviewVoice({
                            voiceEngine:
                              settings.voiceEngine === 'auto' && hasNativeVoiceForLanguage
                                ? 'ai_natural'
                                : settings.voiceEngine,
                            aiVoicePersona: persona.id,
                          });
                        }}
                        aria-pressed={isSelected}
                        className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-blue-600 bg-blue-500/10 text-slate-900 dark:text-white'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold">{persona.label}</span>
                          <span className="text-[10px] font-medium text-blue-700 dark:text-blue-300">
                            {persona.styleTag}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                          {persona.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Device / Browser System Voice Picker */}
            {settings.voiceEngine !== 'ai_natural' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="browser-voice-select"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                  >
                    Device / Browser Voice
                  </label>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {matchingBrowserVoices.length > 0
                      ? `${matchingBrowserVoices.length} native ${activeLangOption.label} voice${matchingBrowserVoices.length === 1 ? '' : 's'} installed`
                      : `No native ${activeLangOption.label} OS voice — Smart Auto uses AI voice`}
                  </span>
                </div>
                <select
                  id="browser-voice-select"
                  value={settings.browserVoiceURI}
                  onChange={(e) => {
                    const uri = e.target.value;
                    onChange({ ...settings, browserVoiceURI: uri });
                    onPreviewVoice({
                      voiceEngine: uri ? 'browser' : settings.voiceEngine,
                      browserVoiceURI: uri,
                    });
                  }}
                  className="w-full min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 cursor-pointer"
                >
                  <option value="">
                    Auto-select best voice for {activeLangOption.native} ({activeLangOption.label})
                  </option>
                  {matchingBrowserVoices.length > 0 && (
                    <optgroup label={`${activeLangOption.label} Voices on This Device`}>
                      {matchingBrowserVoices.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {otherBrowserVoices.length > 0 && (
                    <optgroup label="All Other Installed Device Voices">
                      {otherBrowserVoices.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
            )}

            {/* Multilingual Voice Listening Engine */}
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-1.5">
                <Mic className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Voice Listening Engine (Currently listening in {activeLangOption.native})
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    [
                      'auto',
                      'Smart Auto',
                      'Instant browser mic in selected language + AI fallback if unsupported',
                    ],
                    [
                      'browser',
                      'Browser Instant',
                      speechRecognitionSupported
                        ? `Live Web Speech API tuned to ${activeLangOption.code}`
                        : 'Not supported in this browser — use AI Mic',
                    ],
                    [
                      'ai_mic',
                      'AI Multilingual Mic',
                      aiMicSupported
                        ? 'High-accuracy Marathi, Hindi & all-language speech recognition'
                        : 'Microphone recording unavailable in this browser',
                    ],
                  ] as Array<[VoiceInputMode, string, string]>
                ).map(([modeId, title, desc]) => (
                  <button
                    key={modeId}
                    type="button"
                    onClick={() => onChange({ ...settings, voiceInputMode: modeId })}
                    aria-pressed={settings.voiceInputMode === modeId}
                    className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                      settings.voiceInputMode === modeId
                        ? 'border-blue-600 bg-blue-500/10 text-slate-900 dark:text-white'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <p className="text-xs font-semibold">{title}</p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                      {desc}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div>
              <div className="flex items-center justify-between text-sm mb-1.5">
                <label
                  htmlFor="speech-rate-range"
                  className="font-medium text-slate-800 dark:text-slate-200"
                >
                  {t.speechRate}
                </label>
                <span className="font-mono-tabular text-xs text-slate-600 dark:text-slate-400">
                  {settings.speechRate.toFixed(2)}x
                </span>
              </div>
              <input
                id="speech-rate-range"
                type="range"
                min={0.7}
                max={1.5}
                step={0.05}
                value={settings.speechRate}
                onChange={(e) =>
                  onChange({ ...settings, speechRate: Number(e.target.value) })
                }
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-sm mb-1.5">
                <label
                  htmlFor="speech-pitch-range"
                  className="font-medium text-slate-800 dark:text-slate-200"
                >
                  Voice Pitch
                </label>
                <span className="font-mono-tabular text-xs text-slate-600 dark:text-slate-400">
                  {settings.speechPitch.toFixed(2)}
                </span>
              </div>
              <input
                id="speech-pitch-range"
                type="range"
                min={0.7}
                max={1.4}
                step={0.05}
                value={settings.speechPitch}
                onChange={(e) =>
                  onChange({ ...settings, speechPitch: Number(e.target.value) })
                }
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-sm mb-1.5">
                <label
                  htmlFor="speech-volume-range"
                  className="font-medium text-slate-800 dark:text-slate-200"
                >
                  {t.voiceVolume}
                </label>
                <span className="font-mono-tabular text-xs text-slate-600 dark:text-slate-400">
                  {Math.round(settings.speechVolume * 100)}%
                </span>
              </div>
              <input
                id="speech-volume-range"
                type="range"
                min={0.1}
                max={1.0}
                step={0.05}
                value={settings.speechVolume}
                onChange={(e) =>
                  onChange({ ...settings, speechVolume: Number(e.target.value) })
                }
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Continuous Hands-Free Voice Listening
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Keeps the microphone active across all tabs with automatic echo suppression while Smart Assist speaks.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.continuousListening}
                onChange={(e) =>
                  onChange({ ...settings, continuousListening: e.target.checked })
                }
                className="mt-1 h-5 w-5 accent-blue-600 rounded cursor-pointer"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  3D Binaural Spatial Audio Cues
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Pans directional obstacle warning tones left, center, or right for earphones and bone-conduction headsets.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.enableSpatialAudio}
                onChange={(e) =>
                  onChange({ ...settings, enableSpatialAudio: e.target.checked })
                }
                className="mt-1 h-5 w-5 accent-blue-600 rounded cursor-pointer"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Vibro-Tactile Haptic Feedback
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Triggers distinct vibration patterns on supported mobile devices for obstacle distance, hazard severity, reminders, and SOS.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.enableHaptics}
                onChange={(e) =>
                  onChange({ ...settings, enableHaptics: e.target.checked })
                }
                className="mt-1 h-5 w-5 accent-blue-600 rounded cursor-pointer"
              />
            </label>

            {/* Haptic Vibration Pattern Configuration */}
            <div
              className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 space-y-4 transition-opacity ${
                settings.enableHaptics ? 'opacity-100' : 'opacity-65'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Vibrate
                    className={`h-4 w-4 transition-transform ${
                      activePreviewKey && pulseLit
                        ? 'text-blue-600 dark:text-blue-400 scale-110'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Haptic Vibration Patterns
                  </h3>
                  {settings.haptics.preset === 'custom' && (
                    <span className="rounded border border-blue-500/40 bg-blue-500/10 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                      Custom
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={resetHapticPatterns}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset Defaults
                </button>
              </div>

              {!settings.enableHaptics && (
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  Vibro-tactile feedback is currently paused. Enable the toggle above to feel patterns during live detection.
                </p>
              )}

              {/* Curated Pattern Presets */}
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Pattern Preset
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {HAPTIC_PRESETS.map((preset) => {
                    const isSelected = settings.haptics.preset === preset.id;
                    const isPulsing = activePreviewKey === `preset:${preset.id}` && pulseLit;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyHapticPreset(preset.id)}
                        aria-pressed={isSelected}
                        className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                          isPulsing
                            ? 'border-blue-500 bg-blue-500/20 text-slate-900 dark:text-white'
                            : isSelected
                              ? 'border-blue-600 bg-blue-500/10 text-slate-900 dark:text-white'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <p className="text-xs font-semibold">{preset.label}</p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                          {preset.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Vibration Intensity */}
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Pulse Strength
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {INTENSITY_OPTIONS.map((opt) => {
                    const isSelected = settings.haptics.intensity === opt.id;
                    const isPulsing = activePreviewKey === `intensity:${opt.id}` && pulseLit;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateHapticIntensity(opt.id)}
                        aria-pressed={isSelected}
                        className={`rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                          isPulsing
                            ? 'border-blue-500 bg-blue-500/20 text-slate-900 dark:text-white'
                            : isSelected
                              ? 'border-blue-600 bg-blue-500/10 text-slate-900 dark:text-white'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <p className="text-xs font-semibold">{opt.label}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {opt.hint}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Obstacle Distance Pattern Mappings */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Obstacle Distance Patterns
                </p>
                <div className="space-y-2">
                  {DISTANCE_PATTERN_ROWS.map((row) => {
                    const selectedPattern = settings.haptics.distancePatterns[row.key];
                    const rowKey = `dist:${row.key}`;
                    const isRowActive = activePreviewKey === rowKey;
                    const isRowPulsing = isRowActive && pulseLit;
                    return (
                      <div
                        key={row.key}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors ${
                          isRowPulsing
                            ? 'border-blue-500 bg-blue-500/15'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2.5 w-2.5 rounded-full shrink-0 ${row.dotClass}`}
                              aria-hidden="true"
                            />
                            <label
                              htmlFor={`haptic-dist-${row.key}`}
                              className="text-xs font-semibold text-slate-900 dark:text-slate-100"
                            >
                              {row.label}
                            </label>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 pl-4.5">
                            {row.rangeHint}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            id={`haptic-dist-${row.key}`}
                            value={selectedPattern}
                            onChange={(e) =>
                              updateDistancePattern(
                                row.key,
                                e.target.value as HapticPatternId,
                              )
                            }
                            aria-label={`${row.label} vibration pattern`}
                            className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs font-medium text-slate-900 dark:text-slate-100 cursor-pointer"
                          >
                            {HAPTIC_PATTERN_LIST.map((pat) => (
                              <option key={pat.id} value={pat.id}>
                                {pat.label} ({pat.rhythmCue})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={selectedPattern === 'off'}
                            onClick={() => triggerPatternPreview(rowKey, selectedPattern)}
                            aria-label={`Test ${row.label} vibration pattern (${HAPTIC_PATTERNS[selectedPattern].label})`}
                            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                              isRowPulsing
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
                            }`}
                          >
                            <Vibrate className="h-3.5 w-3.5" aria-hidden="true" />
                            {isRowActive ? 'Pulsing' : 'Test'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Hazard Severity Pattern Mappings */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Hazard Severity Patterns
                </p>
                <div className="space-y-2">
                  {SEVERITY_PATTERN_ROWS.map((row) => {
                    const selectedPattern = settings.haptics.severityPatterns[row.key];
                    const rowKey = `sev:${row.key}`;
                    const isRowActive = activePreviewKey === rowKey;
                    const isRowPulsing = isRowActive && pulseLit;
                    return (
                      <div
                        key={row.key}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors ${
                          isRowPulsing
                            ? 'border-blue-500 bg-blue-500/15'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2.5 w-2.5 rounded-full shrink-0 ${row.dotClass}`}
                              aria-hidden="true"
                            />
                            <label
                              htmlFor={`haptic-sev-${row.key}`}
                              className="text-xs font-semibold text-slate-900 dark:text-slate-100"
                            >
                              {row.label}
                            </label>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 pl-4.5">
                            {row.hint}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            id={`haptic-sev-${row.key}`}
                            value={selectedPattern}
                            onChange={(e) =>
                              updateSeverityPattern(
                                row.key,
                                e.target.value as HapticPatternId,
                              )
                            }
                            aria-label={`${row.label} vibration pattern`}
                            className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs font-medium text-slate-900 dark:text-slate-100 cursor-pointer"
                          >
                            {HAPTIC_PATTERN_LIST.map((pat) => (
                              <option key={pat.id} value={pat.id}>
                                {pat.label} ({pat.rhythmCue})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={selectedPattern === 'off'}
                            onClick={() => triggerPatternPreview(rowKey, selectedPattern)}
                            aria-label={`Test ${row.label} vibration pattern (${HAPTIC_PATTERNS[selectedPattern].label})`}
                            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                              isRowPulsing
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
                            }`}
                          >
                            <Vibrate className="h-3.5 w-3.5" aria-hidden="true" />
                            {isRowActive ? 'Pulsing' : 'Test'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {!hapticsSupported && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                  This browser does not expose physical vibration hardware — Test buttons display a synchronized visual pulse preview here, while supported mobile devices vibrate physically.
                </p>
              )}
            </div>
          </div>

          {/* Home Address Form */}
          <form
            onSubmit={handleHomeSubmit}
            className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
          >
            <label
              htmlFor="home-address-input"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              Saved Home Address (for &ldquo;I want to go home&rdquo;)
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="home-address-input"
                type="text"
                value={draftHome}
                onChange={(e) => setDraftHome(e.target.value)}
                placeholder="e.g., College Road, Nashik, Maharashtra"
                className="flex-1 min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={savingHome}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {savingHome ? 'Saving...' : 'Save Home'}
              </button>
            </div>
            {homeSavedMsg && (
              <p className="text-xs text-slate-600 dark:text-slate-400">{homeSavedMsg}</p>
            )}
          </form>
        </section>

        {/* AI Processing & Dynamic Router Settings */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Dynamic AI Router &amp; Privacy Controls
          </h2>

          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Detection Processing Mode
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onChange({ ...settings, processingMode: 'hybrid' })}
                className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                  settings.processingMode === 'hybrid'
                    ? 'border-blue-600 bg-blue-500/10 text-slate-900 dark:text-white'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                }`}
              >
                <p className="text-sm font-semibold">Hybrid Edge + Cloud</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Fast local MobileNetV2 tracking fused with high-accuracy Cloud 2D bounding boxes (doors, stairs, signs, obstacles). Auto-falls back offline.
                </p>
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...settings, processingMode: 'edge_only' })}
                className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                  settings.processingMode === 'edge_only'
                    ? 'border-blue-600 bg-blue-500/10 text-slate-900 dark:text-white'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                }`}
              >
                <p className="text-sm font-semibold">Edge Local Only</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Privacy-first on-device detection only. Works completely offline with zero periodic cloud frames.
                </p>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <div className="flex items-center justify-between text-sm mb-1.5">
                <label
                  htmlFor="confidence-range"
                  className="font-medium text-slate-800 dark:text-slate-200"
                >
                  Detection Confidence
                </label>
                <span className="font-mono-tabular text-xs text-slate-600 dark:text-slate-400">
                  {Math.round(settings.confidenceThreshold * 100)}%
                </span>
              </div>
              <input
                id="confidence-range"
                type="range"
                min={0.35}
                max={0.85}
                step={0.05}
                value={settings.confidenceThreshold}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    confidenceThreshold: Number(e.target.value),
                  })
                }
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-sm mb-1.5">
                <label
                  htmlFor="interval-range"
                  className="font-medium text-slate-800 dark:text-slate-200"
                >
                  Edge Frame Interval
                </label>
                <span className="font-mono-tabular text-xs text-slate-600 dark:text-slate-400">
                  {settings.detectionIntervalMs} ms
                </span>
              </div>
              <input
                id="interval-range"
                type="range"
                min={200}
                max={1000}
                step={50}
                value={settings.detectionIntervalMs}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    detectionIntervalMs: Number(e.target.value),
                  })
                }
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Automatic Periodic Scene Understanding
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Selectively runs detailed multimodal narration every {settings.autoSceneIntervalSec}s while Smart Assist is running.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.enableAutoScene}
                onChange={(e) =>
                  onChange({ ...settings, enableAutoScene: e.target.checked })
                }
                className="mt-1 h-5 w-5 accent-blue-600 rounded cursor-pointer"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Optional Apparent Facial Expression Recognition
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Reports only apparent visible expressions when lighting permits. Never infers actual emotional or mental states.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.enableFacialExpression}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    enableFacialExpression: e.target.checked,
                  })
                }
                className="mt-1 h-5 w-5 accent-blue-600 rounded cursor-pointer"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Save Detection, Medicine &amp; Alert History
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Stores object detections, voice alerts, medicine scans, and navigation sessions when signed in.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.saveHistoryToDb}
                onChange={(e) =>
                  onChange({ ...settings, saveHistoryToDb: e.target.checked })
                }
                className="mt-1 h-5 w-5 accent-blue-600 rounded cursor-pointer"
              />
            </label>
          </div>
        </section>

        {/* Walking Navigation: Nearby Landmarks & Public Transit Announcements */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-start gap-2.5">
            <Landmark
              className="h-5 w-5 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Walking Landmarks &amp; Public Transit Alerts
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Automatically announces nearby bus stops, metro/train stations, parks, hospitals, and landmarks as you walk along a route.
              </p>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div className="flex items-start gap-2.5">
                <TrainFront
                  className="h-4 w-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Announce Public Transit Stations
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Calls out bus stops, bus stations, subway/metro stations, and train stations with direction and approximate distance.
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.announceNearbyTransit}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    announceNearbyTransit: e.target.checked,
                  })
                }
                className="mt-1 h-5 w-5 accent-teal-600 rounded cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div className="flex items-start gap-2.5">
                <Landmark
                  className="h-4 w-4 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Announce Notable Landmarks
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Calls out parks, monuments, museums, libraries, hospitals, universities, and civic buildings along your route.
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.announceNearbyLandmarks}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    announceNearbyLandmarks: e.target.checked,
                  })
                }
                className="mt-1 h-5 w-5 accent-violet-600 rounded cursor-pointer shrink-0"
              />
            </label>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              <span>Announcement Detection Radius</span>
              <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                ~{settings.nearbyAnnouncementRadiusMeters} m
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[80, 120, 200].map((radius) => {
                const selected = settings.nearbyAnnouncementRadiusMeters === radius;
                return (
                  <button
                    key={radius}
                    type="button"
                    onClick={() =>
                      onChange({
                        ...settings,
                        nearbyAnnouncementRadiusMeters: radius,
                      })
                    }
                    className={`min-h-[40px] rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:border-blue-500 dark:text-blue-200'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                    }`}
                  >
                    {radius} m {radius === 80 ? '(Close)' : radius === 120 ? '(Balanced)' : '(Wide)'}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Right Column: Full Voice Command Guide, Keyboard Shortcuts & Safety Scope */}
      <div className="lg:col-span-5 space-y-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Complete Voice Command Reference
          </h3>
          <div className="space-y-4">
            {VOICE_COMMAND_GROUPS.map((group) => (
              <div key={group.title} className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  {group.title}
                </p>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {group.items.map(([cmd, meaning]) => (
                    <div key={cmd} className="py-1.5 space-y-0.5">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{cmd}</p>
                      <p className="text-slate-600 dark:text-slate-400">{meaning}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Keyboard Shortcuts
          </h3>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            {KEYBOARD_SHORTCUTS.map(([keyLabel, desc]) => (
              <div key={keyLabel} className="py-2 flex items-center justify-between gap-3">
                <span className="text-slate-700 dark:text-slate-300">{desc}</span>
                <kbd className="rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono-tabular text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {keyLabel}
                </kbd>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 space-y-2">
          <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
            Important Safety Notice &amp; Known Limitations
          </h3>
          <p className="text-xs text-amber-900/90 dark:text-amber-100/90 leading-relaxed">
            Smart Assist is an assistive prototype designed to supplement environmental awareness. It cannot guarantee safe navigation, cannot measure exact real-world distances with a single uncalibrated webcam, and must never replace a white cane, guide dog, human assistance, or professional medical verification.
          </p>
        </section>
      </div>
    </div>
  );
}
