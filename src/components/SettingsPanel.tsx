import React, { useState } from 'react';
import { Moon, Save, Sun } from 'lucide-react';
import type { SmartAssistSettings } from '../types/smartAssist.ts';

interface SettingsPanelProps {
  settings: SmartAssistSettings;
  onChange: (next: SmartAssistSettings) => void;
  homeAddress: string;
  onSaveHomeAddress: (address: string) => Promise<void>;
  isDarkTheme: boolean;
  onToggleTheme: () => void;
  isAuthenticated: boolean;
}

const VOICE_COMMAND_EXAMPLES = [
  ['"Start Smart Assist"', 'Activate webcam detection and voice guidance'],
  ['"Stop Smart Assist"', 'Stop camera processing and release webcam'],
  ['"Describe my surroundings"', 'Run detailed scene, person, and hazard analysis'],
  ['"What is in front of me?"', 'Report objects and pathway clearance directly ahead'],
  ['"What is on my left?"', 'Report visible objects on the left side'],
  ['"Read the signboard"', 'Extract readable signboards, shop names, or bus numbers'],
  ['"Identify the person"', 'Describe visible people, clothing, held objects, and activity'],
  ['"Repeat the last instruction"', 'Repeat the most recent spoken announcement'],
  ['"I want to go home"', 'Start walking navigation to your saved Home address'],
  ['"Find the nearest hospital"', 'Locate the closest hospital and compute walking route'],
];

const KEYBOARD_SHORTCUTS = [
  ['Space', 'Start / Stop Smart Assist'],
  ['P', 'Run Cloud Precision Object Scan'],
  ['D', 'Describe full surroundings'],
  ['T', 'Read visible signboard or text (OCR)'],
  ['V', 'Listen for a spoken voice command'],
  ['R', 'Repeat last spoken message'],
  ['M', 'Toggle Voice Guidance On / Off'],
];

export function SettingsPanel({
  settings,
  onChange,
  homeAddress,
  onSaveHomeAddress,
  isDarkTheme,
  onToggleTheme,
  isAuthenticated,
}: SettingsPanelProps) {
  const [draftHome, setDraftHome] = useState(homeAddress);
  const [savingHome, setSavingHome] = useState(false);
  const [homeSavedMsg, setHomeSavedMsg] = useState<string | null>(null);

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
      {/* Left Column: Audio, AI Vision & Storage Controls */}
      <div className="lg:col-span-7 space-y-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Voice &amp; Accessibility Preferences
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Tune spoken output speed, 3D spatial audio cues, contrast theme, and saved Home address.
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
                  Light Mode
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  Dark Mode
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <div className="flex items-center justify-between text-sm mb-1.5">
                <label
                  htmlFor="speech-rate-range"
                  className="font-medium text-slate-800 dark:text-slate-200"
                >
                  Speech Rate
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
                  htmlFor="speech-volume-range"
                  className="font-medium text-slate-800 dark:text-slate-200"
                >
                  Voice Volume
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

          <label className="flex items-start justify-between gap-4 pt-2 border-t border-slate-200 dark:border-slate-800 cursor-pointer">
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
                placeholder="e.g., 120 Market St, San Francisco, CA"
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
                  Save Detection &amp; Alert History to Account
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Stores object detections, voice alerts, and navigation sessions when signed in. Disable for zero history logging.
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
      </div>

      {/* Right Column: Voice Commands, Keyboard Shortcuts & Safety Scope */}
      <div className="lg:col-span-5 space-y-6">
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

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Supported Voice Commands
          </h3>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {VOICE_COMMAND_EXAMPLES.map(([cmd, meaning]) => (
              <div key={cmd} className="py-2 space-y-0.5">
                <p className="font-semibold text-slate-900 dark:text-slate-100">{cmd}</p>
                <p className="text-slate-600 dark:text-slate-400">{meaning}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 space-y-2">
          <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
            Important Safety Notice &amp; Known Limitations
          </h3>
          <p className="text-xs text-amber-900/90 dark:text-amber-100/90 leading-relaxed">
            Smart Assist is an assistive prototype designed to supplement environmental awareness. It cannot guarantee safe navigation, cannot measure exact real-world distances with a single uncalibrated webcam, and must never replace a white cane, guide dog, or human assistance—especially when crossing roads or encountering stairs.
          </p>
        </section>
      </div>
    </div>
  );
}
