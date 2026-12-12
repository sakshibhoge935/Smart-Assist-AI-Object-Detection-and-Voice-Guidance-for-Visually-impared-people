import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertOctagon,
  AlertTriangle,
  Banknote,
  Eye,
  FileText,
  Globe,
  LogIn,
  LogOut,
  Mic,
  MicOff,
  Navigation,
  Pill,
  Radio,
  Send,
  Users,
} from 'lucide-react';
import {
  detectBrowserLanguage,
  getLanguageOption,
  getTranslations,
  LANGUAGE_OPTIONS,
  translateDirectionPhrase,
  translateDirectionShort,
  translateObjectName,
  translateProximity,
} from './i18n/translations.ts';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import { VoiceGuidanceEngine } from './assistance/voiceEngine.ts';
import { SpatialAudioEngine } from './assistance/spatialAudio.ts';
import {
  DEFAULT_HAPTIC_PREFERENCES,
  HapticFeedbackEngine,
} from './assistance/hapticEngine.ts';
import {
  createSpeechRecognitionController,
  isSpeechRecognitionSupported,
} from './assistance/speechCommands.ts';
import { detectObjectsInFrame, loadObjectDetector } from './vision/objectDetector.ts';
import { MultiFrameObjectTracker } from './vision/tracker.ts';
import { WebcamStage } from './components/WebcamStage.tsx';
import {
  NavigationPanel,
  type NavigationRequest,
} from './components/NavigationPanel.tsx';
import { SafetyToolsPanel } from './components/SafetyToolsPanel.tsx';
import { HistoryPanel } from './components/HistoryPanel.tsx';
import { SettingsPanel } from './components/SettingsPanel.tsx';
import type {
  ActiveNavigationRoute,
  AlertPriority,
  AlertSource,
  CloudDetectionResponse,
  CurrencyRecognitionResult,
  EmergencyContactItem,
  HapticIntensity,
  HapticPatternId,
  HistoryPayload,
  MedicineRecognitionResult,
  OcrResult,
  ReminderItem,
  SceneAnalysisResult,
  SmartAssistSettings,
  StoredMedicineScanRow,
  SupportedLanguage,
  TrackedDetection,
  VoiceAlertItem,
  VoiceCommandResult,
} from './types/smartAssist.ts';

type AppView = 'vision' | 'navigation' | 'safety' | 'history' | 'settings';

const DEFAULT_SETTINGS: SmartAssistSettings = {
  confidenceThreshold: 0.45,
  detectionIntervalMs: 320,
  autoSceneIntervalSec: 25,
  processingMode: 'hybrid',
  language: 'en-IN',
  continuousListening: false,
  enableSpatialAudio: true,
  enableHaptics: true,
  haptics: DEFAULT_HAPTIC_PREFERENCES,
  enableFacialExpression: false,
  enableAutoScene: false,
  saveHistoryToDb: true,
  voiceEnabled: true,
  speechRate: 1.05,
  speechVolume: 1.0,
};

const SETTINGS_STORAGE_KEY = 'smart_assist_settings_v3';
const HOME_STORAGE_KEY = 'smart_assist_home_address_v1';
const THEME_STORAGE_KEY = 'smart_assist_theme_v1';
const CONTACTS_STORAGE_KEY = 'smart_assist_contacts_v1';
const REMINDERS_STORAGE_KEY = 'smart_assist_reminders_v1';
const MEDICINE_SCANS_STORAGE_KEY = 'smart_assist_medicine_scans_v1';

const PRIORITY_NAMES: Record<AlertPriority, string> = {
  1: 'Urgent Hazard / SOS',
  2: 'Traffic / Vehicle',
  3: 'Path Obstacle',
  4: 'Navigation / Reminder',
  5: 'Person / Activity',
  6: 'Surroundings',
  7: 'Expression',
};

function loadSavedSettings(): SmartAssistSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_SETTINGS,
        language: detectBrowserLanguage(),
      };
    }
    const parsed = JSON.parse(raw) as Partial<SmartAssistSettings>;
    const mergedHaptics = {
      ...DEFAULT_HAPTIC_PREFERENCES,
      ...(parsed.haptics ?? {}),
      distancePatterns: {
        ...DEFAULT_HAPTIC_PREFERENCES.distancePatterns,
        ...(parsed.haptics?.distancePatterns ?? {}),
      },
      severityPatterns: {
        ...DEFAULT_HAPTIC_PREFERENCES.severityPatterns,
        ...(parsed.haptics?.severityPatterns ?? {}),
      },
    };
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      haptics: mergedHaptics,
      language: parsed.language ?? detectBrowserLanguage(),
      // Always start with microphone inactive until explicitly enabled by user gesture
      continuousListening: false,
    };
  } catch {
    return {
      ...DEFAULT_SETTINGS,
      language: detectBrowserLanguage(),
    };
  }
}

function loadLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  // --- Navigation, Network & Theme ---
  const [activeView, setActiveView] = useState<AppView>('vision');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });

  // --- Google Maps Quota Banner State (Case A Demo Key Defense) ---
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // --- Auth & Account ---
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [homeAddress, setHomeAddress] = useState<string>(() => {
    try {
      return localStorage.getItem(HOME_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });

  // --- Settings ---
  const [settings, setSettings] = useState<SmartAssistSettings>(loadSavedSettings);

  // --- Live Vision State ---
  const [isRunning, setIsRunning] = useState(false);
  const [isModelLoading, setIsModelLoading] = useState(false);
  const [isPrecisionScanning, setIsPrecisionScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detections, setDetections] = useState<TrackedDetection[]>([]);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);

  // --- Scene Understanding, OCR, Medicine & Currency State ---
  const [sceneResult, setSceneResult] = useState<SceneAnalysisResult | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);
  const [medicineResult, setMedicineResult] = useState<MedicineRecognitionResult | null>(null);
  const [currencyResult, setCurrencyResult] = useState<CurrencyRecognitionResult | null>(null);
  const [isDescribing, setIsDescribing] = useState(false);
  const [isReadingText, setIsReadingText] = useState(false);
  const [isScanningMedicine, setIsScanningMedicine] = useState(false);
  const [isScanningCurrency, setIsScanningCurrency] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // --- Safety, Emergency SOS, Contacts, Reminders & Medicine Log ---
  const [contacts, setContacts] = useState<EmergencyContactItem[]>(() =>
    loadLocalJson<EmergencyContactItem[]>(CONTACTS_STORAGE_KEY, []),
  );
  const [reminders, setReminders] = useState<ReminderItem[]>(() =>
    loadLocalJson<ReminderItem[]>(REMINDERS_STORAGE_KEY, []),
  );
  const [medicineScans, setMedicineScans] = useState<StoredMedicineScanRow[]>(() =>
    loadLocalJson<StoredMedicineScanRow[]>(MEDICINE_SCANS_STORAGE_KEY, []),
  );
  const [sosActive, setSosActive] = useState(false);
  const [sosLocationText, setSosLocationText] = useState<string | null>(null);
  const [sosMapsLink, setSosMapsLink] = useState<string | null>(null);
  const [sosTimestamp, setSosTimestamp] = useState<string | null>(null);

  // --- Voice Guidance & Voice Commands State ---
  const [recentAlerts, setRecentAlerts] = useState<VoiceAlertItem[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [commandInput, setCommandInput] = useState('');
  const [commandFeedback, setCommandFeedback] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  // --- Walking Navigation State ---
  const [activeRoute, setActiveRoute] = useState<ActiveNavigationRoute | null>(null);
  const [pendingNavRequest, setPendingNavRequest] = useState<NavigationRequest | null>(
    null,
  );

  // --- PostgreSQL History State ---
  const [history, setHistory] = useState<HistoryPayload>({
    detections: [],
    alerts: [],
    navigations: [],
  });
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // --- Refs ---
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackerRef = useRef(new MultiFrameObjectTracker());
  const voiceEngineRef = useRef(new VoiceGuidanceEngine());
  const spatialAudioRef = useRef(new SpatialAudioEngine());
  const hapticEngineRef = useRef(new HapticFeedbackEngine());
  const speechControllerRef = useRef<ReturnType<
    typeof createSpeechRecognitionController
  > | null>(null);

  const settingsRef = useRef(settings);
  const userRef = useRef(user);
  const detectionsRef = useRef(detections);
  const isRunningRef = useRef(isRunning);
  const isOnlineRef = useRef(isOnline);
  const uploadedUrlRef = useRef(uploadedImageUrl);
  const activeRouteRef = useRef(activeRoute);
  const contactsRef = useRef(contacts);
  const remindersRef = useRef(reminders);
  const announcedReminderIdsRef = useRef<Set<number>>(new Set());
  const uploadedFileDataRef = useRef<{
    base64: string;
    naturalWidth: number;
    naturalHeight: number;
  } | null>(null);
  const lastDbPersistAtRef = useRef<number>(0);
  const precisionInFlightRef = useRef<boolean>(false);

  useEffect(() => {
    settingsRef.current = settings;
    voiceEngineRef.current.configure({
      enabled: settings.voiceEnabled,
      rate: settings.speechRate,
      volume: settings.speechVolume,
      language: settings.language,
    });
    spatialAudioRef.current.configure({
      enabled: settings.enableSpatialAudio && settings.voiceEnabled,
      volume: settings.speechVolume,
    });
    hapticEngineRef.current.configure({
      enabled: settings.enableHaptics,
      preferences: settings.haptics,
    });
    if (typeof document !== 'undefined') {
      document.documentElement.lang = settings.language;
    }
    if (speechControllerRef.current) {
      speechControllerRef.current.configure({
        language: settings.language,
        continuous: settings.continuousListening,
      });
    }
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    detectionsRef.current = detections;
  }, [detections]);

  useEffect(() => {
    isRunningRef.current = isRunning;
  }, [isRunning]);

  useEffect(() => {
    isOnlineRef.current = isOnline;
  }, [isOnline]);

  useEffect(() => {
    uploadedUrlRef.current = uploadedImageUrl;
  }, [uploadedImageUrl]);

  useEffect(() => {
    activeRouteRef.current = activeRoute;
  }, [activeRoute]);

  useEffect(() => {
    contactsRef.current = contacts;
    try {
      localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(contacts));
    } catch {
      // ignore
    }
  }, [contacts]);

  useEffect(() => {
    remindersRef.current = reminders;
    try {
      localStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(reminders));
    } catch {
      // ignore
    }
  }, [reminders]);

  useEffect(() => {
    try {
      localStorage.setItem(MEDICINE_SCANS_STORAGE_KEY, JSON.stringify(medicineScans.slice(0, 25)));
    } catch {
      // ignore
    }
  }, [medicineScans]);

  // Monitor browser online/offline state for Dynamic Edge/Cloud Router
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Apply Tailwind v4 .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDarkTheme) {
      root.classList.add('dark');
      document.body.className = 'bg-slate-950 text-slate-100 antialiased';
    } else {
      root.classList.remove('dark');
      document.body.className = 'bg-slate-50 text-slate-900 antialiased';
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDarkTheme ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDarkTheme]);

  // Listen to global Google Maps quota-exceeded event
  useEffect(() => {
    const handler = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const speak = useCallback(
    (
      message: string,
      priority: AlertPriority,
      source: AlertSource,
      force = false,
    ) => {
      voiceEngineRef.current.enqueue(message, priority, source, force);
    },
    [],
  );

  const handleSelectLanguage = useCallback(
    (lang: SupportedLanguage) => {
      setSettings((prev) => ({ ...prev, language: lang }));
      voiceEngineRef.current.configure({ language: lang });
      if (speechControllerRef.current) {
        speechControllerRef.current.configure({
          language: lang,
          continuous: settingsRef.current.continuousListening,
        });
      }
      const opt = getLanguageOption(lang);
      speak(opt.switchedAnnouncement, 4, 'command', true);
    },
    [speak],
  );

  // Wire voice engine spoken callback once
  useEffect(() => {
    voiceEngineRef.current.setOnSpoken((item) => {
      setRecentAlerts((prev) => [item, ...prev].slice(0, 40));
      setLiveAnnouncement(item.message);

      if (userRef.current && settingsRef.current.saveHistoryToDb) {
        void authFetch('/api/alerts', {
          method: 'POST',
          body: JSON.stringify({
            alertMessage: item.message,
            alertPriority: item.priority,
          }),
        }).catch((err) => {
          console.error('Failed to persist voice alert:', err);
        });
      }
    });
  }, []);

  const fetchHistory = useCallback(async () => {
    if (!userRef.current) return;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await authFetch('/api/history');
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Unable to load saved history.');
      }
      const data = (await res.json()) as HistoryPayload;
      setHistory(data);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : 'Unable to load saved history.',
      );
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const syncSafetyDataFromDb = useCallback(async () => {
    if (!userRef.current) return;
    try {
      const [contactsRes, remindersRes, medRes] = await Promise.all([
        authFetch('/api/emergency-contacts'),
        authFetch('/api/reminders'),
        authFetch('/api/medicine-scans'),
      ]);
      if (contactsRes.ok) {
        const data = (await contactsRes.json()) as { contacts?: EmergencyContactItem[] };
        if (Array.isArray(data.contacts)) setContacts(data.contacts);
      }
      if (remindersRes.ok) {
        const data = (await remindersRes.json()) as { reminders?: ReminderItem[] };
        if (Array.isArray(data.reminders)) setReminders(data.reminders);
      }
      if (medRes.ok) {
        const data = (await medRes.json()) as { scans?: StoredMedicineScanRow[] };
        if (Array.isArray(data.scans)) setMedicineScans(data.scans);
      }
    } catch (err) {
      console.error('Safety data sync failed:', err);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      userRef.current = nextUser;
      if (nextUser) {
        try {
          const res = await authFetch('/api/profile');
          if (res.ok) {
            const profile = (await res.json()) as { homeAddress?: string | null };
            if (profile.homeAddress) {
              setHomeAddress(profile.homeAddress);
              try {
                localStorage.setItem(HOME_STORAGE_KEY, profile.homeAddress);
              } catch {
                // ignore
              }
            }
          }
        } catch (err) {
          console.error('Profile sync failed:', err);
        }
        void fetchHistory();
        void syncSafetyDataFromDb();
      } else {
        setHistory({ detections: [], alerts: [], navigations: [] });
      }
    });
    return () => unsub();
  }, [fetchHistory, syncSafetyDataFromDb]);

  // Background due-reminder scheduler (checks every 5 seconds)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      for (const rem of remindersRef.current) {
        if (rem.completed || !rem.dueAt) continue;
        if (announcedReminderIdsRef.current.has(rem.reminderId)) continue;
        const dueMs = Date.parse(rem.dueAt);
        if (!Number.isNaN(dueMs) && dueMs <= now) {
          announcedReminderIdsRef.current.add(rem.reminderId);
          hapticEngineRef.current.triggerReminder();
          spatialAudioRef.current.playDirectionalCue('ahead', 'caution');
          speak(`Reminder: ${rem.title}.`, 4, 'reminder', true);
        }
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [speak]);

  const handleSignIn = useCallback(async () => {
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Sign in failed:', err);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthBusy(true);
    try {
      await logOut();
    } catch (err) {
      console.error('Sign out failed:', err);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSaveHomeAddress = useCallback(async (address: string) => {
    setHomeAddress(address);
    try {
      localStorage.setItem(HOME_STORAGE_KEY, address);
    } catch {
      // ignore
    }
    if (userRef.current) {
      const res = await authFetch('/api/profile/home', {
        method: 'PUT',
        body: JSON.stringify({ homeAddress: address || null }),
      });
      if (!res.ok) {
        throw new Error('Failed to save home address');
      }
    }
  }, []);

  // --- Emergency Contacts & Reminders Handlers ---
  const handleAddContact = useCallback(
    async (input: {
      name: string;
      relationship: string;
      phoneNumber: string;
      isPrimary: boolean;
    }) => {
      if (userRef.current) {
        const res = await authFetch('/api/emergency-contacts', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        if (res.ok) {
          await syncSafetyDataFromDb();
          speak(`Saved emergency contact ${input.name}.`, 4, 'command', true);
          return;
        }
      }
      const nextId = Date.now();
      setContacts((prev) => {
        const cleared = input.isPrimary ? prev.map((c) => ({ ...c, isPrimary: false })) : prev;
        return [
          {
            contactId: nextId,
            name: input.name,
            relationship: input.relationship,
            phoneNumber: input.phoneNumber,
            isPrimary: input.isPrimary,
            createdAt: new Date().toISOString(),
          },
          ...cleared,
        ];
      });
      speak(`Saved emergency contact ${input.name}.`, 4, 'command', true);
    },
    [speak, syncSafetyDataFromDb],
  );

  const handleDeleteContact = useCallback(async (contactId: number) => {
    setContacts((prev) => prev.filter((c) => c.contactId !== contactId));
    if (userRef.current) {
      void authFetch(`/api/emergency-contacts/${contactId}`, { method: 'DELETE' }).catch(
        () => {},
      );
    }
  }, []);

  const handleAddReminder = useCallback(
    async (title: string, minutesFromNow: number | null) => {
      const dueDate =
        minutesFromNow && minutesFromNow > 0
          ? new Date(Date.now() + minutesFromNow * 60_000).toISOString()
          : null;

      if (userRef.current) {
        try {
          const res = await authFetch('/api/reminders', {
            method: 'POST',
            body: JSON.stringify({ title, dueAt: dueDate }),
          });
          if (res.ok) {
            const data = (await res.json()) as { reminder?: ReminderItem };
            if (data.reminder) {
              setReminders((prev) => [data.reminder!, ...prev]);
              return;
            }
          }
        } catch {
          // fallback to local
        }
      }

      setReminders((prev) => [
        {
          reminderId: Date.now(),
          title,
          dueAt: dueDate,
          completed: false,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    },
    [],
  );

  const handleToggleReminder = useCallback(
    async (reminderId: number, completed: boolean) => {
      setReminders((prev) =>
        prev.map((r) => (r.reminderId === reminderId ? { ...r, completed } : r)),
      );
      if (userRef.current) {
        void authFetch(`/api/reminders/${reminderId}`, {
          method: 'PATCH',
          body: JSON.stringify({ completed }),
        }).catch(() => {});
      }
    },
    [],
  );

  const handleDeleteReminder = useCallback(async (reminderId: number) => {
    setReminders((prev) => prev.filter((r) => r.reminderId !== reminderId));
    if (userRef.current) {
      void authFetch(`/api/reminders/${reminderId}`, { method: 'DELETE' }).catch(() => {});
    }
  }, []);

  const handleClearReminders = useCallback(async () => {
    setReminders([]);
    announcedReminderIdsRef.current.clear();
    if (userRef.current) {
      void authFetch('/api/reminders', { method: 'DELETE' }).catch(() => {});
    }
  }, []);

  // --- Emergency SOS Trigger (PDF Slide 16 & 17) ---
  const triggerEmergencySos = useCallback(() => {
    setActiveView('safety');
    setSosActive(true);
    setSosTimestamp(new Date().toISOString());
    hapticEngineRef.current.triggerSos();
    spatialAudioRef.current.playDirectionalCue('ahead', 'critical');

    const primary =
      contactsRef.current.find((c) => c.isPrimary) ?? contactsRef.current[0] ?? null;
    const contactNote = primary
      ? `Primary contact ${primary.name} is ready to call or message.`
      : 'No emergency contact is saved yet. Add a contact in Safety and SOS.';

    speak(
      `Emergency SOS activated. Fetching your GPS location now. ${contactNote}`,
      1,
      'sos',
      true,
    );

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude.toFixed(5);
          const lng = pos.coords.longitude.toFixed(5);
          const locText = `Latitude ${lat}, Longitude ${lng}`;
          const link = `https://maps.google.com/?q=${lat},${lng}`;
          setSosLocationText(locText);
          setSosMapsLink(link);
          speak(
            `SOS location captured at ${locText}. Tap Call or SMS Location to alert your contact.`,
            1,
            'sos',
            true,
          );
        },
        () => {
          setSosLocationText('GPS unavailable — share your nearby landmark verbally.');
          setSosMapsLink(null);
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 },
      );
    } else {
      setSosLocationText('GPS unavailable on this device.');
      setSosMapsLink(null);
    }
  }, [speak]);

  const captureCurrentFrame = useCallback((): {
    imageBase64: string;
    mimeType: 'image/jpeg';
    frameWidth: number;
    frameHeight: number;
  } | null => {
    if (uploadedUrlRef.current && uploadedFileDataRef.current) {
      return {
        imageBase64: uploadedFileDataRef.current.base64,
        mimeType: 'image/jpeg',
        frameWidth: uploadedFileDataRef.current.naturalWidth,
        frameHeight: uploadedFileDataRef.current.naturalHeight,
      };
    }

    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) {
      return null;
    }

    if (!captureCanvasRef.current) {
      captureCanvasRef.current = document.createElement('canvas');
    }
    const canvas = captureCanvasRef.current;
    const maxDim = 768;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const base64 = dataUrl.split(',')[1] ?? '';
    return base64
      ? {
          imageBase64: base64,
          mimeType: 'image/jpeg',
          frameWidth: video.videoWidth,
          frameHeight: video.videoHeight,
        }
      : null;
  }, []);

  // --- Cloud Precision 2D Object Detection (Hybrid Edge + Cloud Fusion) ---
  const runCloudPrecisionScan = useCallback(
    async (announceSummary = false) => {
      if (precisionInFlightRef.current || !isOnlineRef.current) return;
      const frame = captureCurrentFrame();
      if (!frame) {
        if (announceSummary) {
          speak('Camera is not active. Say "Start Smart Assist" first.', 4, 'command', true);
        }
        return;
      }

      precisionInFlightRef.current = true;
      setIsPrecisionScanning(true);
      try {
        const res = await fetch('/api/detect-objects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: frame.imageBase64,
            mimeType: frame.mimeType,
          }),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errBody.error || 'Precision object scan unavailable.');
        }

        const payload = (await res.json()) as CloudDetectionResponse;
        const activeLang = settingsRef.current.language;
        const langT = getTranslations(activeLang);
        const { detections: fused, alertCandidates } =
          trackerRef.current.ingestCloudDetections(
            payload.objects,
            frame.frameWidth,
            frame.frameHeight,
            activeLang,
          );

        setDetections(fused);
        detectionsRef.current = fused;

        if (alertCandidates.length > 0) {
          const top = alertCandidates[0];
          spatialAudioRef.current.playDirectionalCue(top.direction, top.severity);
          hapticEngineRef.current.triggerObstacle(top.severity, top.proximity);
          speak(top.message, top.priority, top.source);
        } else if (announceSummary) {
          if (fused.length === 0) {
            speak(langT.msgNoObstacles, 6, 'detection', true);
          } else {
            const topThree = fused
              .slice(0, 3)
              .map(
                (d) =>
                  `${translateObjectName(d.objectName, activeLang)} ${translateDirectionPhrase(d.direction, activeLang)}`,
              )
              .join(', ');
            speak(`${langT.msgPrecisionDetected}: ${topThree}.`, 6, 'detection', true);
          }
        }
      } catch (err) {
        if (announceSummary) {
          const msg =
            err instanceof Error ? err.message : 'Unable to complete precision scan.';
          setAiError(msg);
        }
      } finally {
        precisionInFlightRef.current = false;
        setIsPrecisionScanning(false);
      }
    },
    [captureCurrentFrame, speak],
  );

  // Stop webcam cleanly and release hardware tracks
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    trackerRef.current.reset();
    setIsRunning(false);
    setDetections([]);
    void fetch('/api/stop', { method: 'POST' }).catch(() => {});
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setAiError(null);
    if (uploadedUrlRef.current) {
      URL.revokeObjectURL(uploadedUrlRef.current);
    }
    setUploadedImageUrl(null);
    uploadedFileDataRef.current = null;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      const msg =
        'Camera access is unavailable in this browser. You can still upload a photo using "Analyze Photo".';
      setCameraError(msg);
      speak(msg, 4, 'command', true);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment',
          width: { ideal: 960 },
          height: { ideal: 600 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setIsRunning(true);
      setIsModelLoading(true);
      void fetch('/api/start', { method: 'POST' }).catch(() => {});
      const startT = getTranslations(settingsRef.current.language);
      speak(startT.msgStarted, 4, 'command', true);

      await loadObjectDetector();
      setIsModelLoading(false);
      speak(startT.msgDetectionActive, 6, 'command');
    } catch (err) {
      stopCamera();
      const msg =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Webcam permission was denied. Allow camera access or use "Analyze Photo" to test with an image.'
          : 'Unable to open the webcam. Check that no other app is using it, or use "Analyze Photo".';
      setCameraError(msg);
      speak(msg, 3, 'command', true);
    }
  }, [speak, stopCamera]);

  const handleStartStop = useCallback(() => {
    if (isRunningRef.current) {
      stopCamera();
      speak(getTranslations(settingsRef.current.language).msgStopped, 4, 'command', true);
    } else {
      void startCamera();
    }
  }, [speak, startCamera, stopCamera]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (uploadedUrlRef.current) {
        URL.revokeObjectURL(uploadedUrlRef.current);
      }
      speechControllerRef.current?.stop();
      voiceEngineRef.current.stopAll();
    };
  }, []);

  // --- Detailed Multimodal Scene Understanding ---
  const describeScene = useCallback(
    async (
      focusMode: 'general' | 'person' | 'object' | 'front' | 'left' | 'right' = 'general',
    ) => {
      const frame = captureCurrentFrame();
      if (!frame) {
        speak(
          'Camera is not active. Say "Start Smart Assist" or upload a photo first.',
          4,
          'command',
          true,
        );
        return;
      }

      setIsDescribing(true);
      setAiError(null);

      const detectedSummary = detectionsRef.current
        .slice(0, 8)
        .map(
          (d) =>
            `${d.objectName} (${d.direction}, ${d.distanceLabel}, ${Math.round(d.confidence * 100)}%)`,
        )
        .join('; ');

      try {
        const res = await fetch('/api/describe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: frame.imageBase64,
            mimeType: frame.mimeType,
            includeFacialExpression: settingsRef.current.enableFacialExpression,
            focusMode,
            detectedObjectsSummary: detectedSummary,
            language: settingsRef.current.language,
          }),
        });

        const payload = (await res.json()) as SceneAnalysisResult & { error?: string };
        if (!res.ok) {
          throw new Error(payload.error || 'Scene analysis failed.');
        }

        setSceneResult(payload);

        if (payload.priorityAlert) {
          spatialAudioRef.current.playDirectionalCue('ahead', 'critical');
          hapticEngineRef.current.triggerHazard('critical');
          speak(payload.priorityAlert, 1, 'hazard', true);
        }

        const spokenPriority: AlertPriority = focusMode === 'person' ? 5 : 6;
        speak(payload.sceneSummary, spokenPriority, 'scene', true);

        if (settingsRef.current.enableFacialExpression && payload.people.length > 0) {
          const expr = payload.people.find((p) => p.apparentExpression)?.apparentExpression;
          if (expr && expr.toLowerCase() !== 'unclear') {
            speak(`Apparent facial expression: ${expr}.`, 7, 'scene');
          }
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to analyze the scene right now.';
        setAiError(message);
        speak(`Scene description unavailable. ${message}`, 5, 'command', true);
      } finally {
        setIsDescribing(false);
      }
    },
    [captureCurrentFrame, speak],
  );

  // --- Focused Signboard & Bus Route OCR ---
  const readSignboard = useCallback(async () => {
    const frame = captureCurrentFrame();
    if (!frame) {
      speak(
        'Camera is not active. Say "Start Smart Assist" or upload a photo first.',
        4,
        'command',
        true,
      );
      return;
    }

    setIsReadingText(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: frame.imageBase64,
          mimeType: frame.mimeType,
          language: settingsRef.current.language,
        }),
      });
      const payload = (await res.json()) as OcrResult & { error?: string };
      if (!res.ok) {
        throw new Error(payload.error || 'Text recognition failed.');
      }
      setOcrResult(payload);
      speak(payload.spokenSummary, 6, 'ocr', true);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to read visible text right now.';
      setAiError(message);
      speak(`Text recognition failed. ${message}`, 5, 'command', true);
    } finally {
      setIsReadingText(false);
    }
  }, [captureCurrentFrame, speak]);

  // --- PDF Module 4: Medicine Label & Expiry Recognition ---
  const identifyMedicine = useCallback(async () => {
    const frame = captureCurrentFrame();
    if (!frame) {
      speak(
        'Camera is not active. Say "Start Smart Assist" or upload a photo of the medicine first.',
        4,
        'command',
        true,
      );
      return;
    }

    setIsScanningMedicine(true);
    setAiError(null);
    try {
      const res = await fetch('/api/medicine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: frame.imageBase64,
          mimeType: frame.mimeType,
          language: settingsRef.current.language,
        }),
      });
      const payload = (await res.json()) as MedicineRecognitionResult & { error?: string };
      if (!res.ok) {
        throw new Error(payload.error || 'Medicine recognition failed.');
      }
      setMedicineResult(payload);

      if (payload.expiryStatus === 'expired') {
        hapticEngineRef.current.triggerHazard('critical');
        spatialAudioRef.current.playDirectionalCue('ahead', 'critical');
        speak(payload.spokenSummary, 1, 'medicine', true);
      } else {
        speak(payload.spokenSummary, 5, 'medicine', true);
      }

      if (payload.detected) {
        const localEntry: StoredMedicineScanRow = {
          scanId: Date.now(),
          medicineName: payload.medicineName,
          dosageInfo: payload.dosageInfo,
          expiryDate: payload.expiryDate,
          usageSummary: payload.usageSummary,
          warnings: payload.warnings,
          scannedAt: payload.timestamp,
        };
        setMedicineScans((prev) => [localEntry, ...prev].slice(0, 25));

        if (userRef.current && settingsRef.current.saveHistoryToDb) {
          void authFetch('/api/medicine-scans', {
            method: 'POST',
            body: JSON.stringify({
              medicineName: payload.medicineName,
              dosageInfo: payload.dosageInfo,
              expiryDate: payload.expiryDate,
              usageSummary: payload.usageSummary,
              warnings: payload.warnings,
            }),
          }).catch(() => {});
        }
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to identify medicine right now.';
      setAiError(message);
      speak(`Medicine scan failed. ${message}`, 5, 'command', true);
    } finally {
      setIsScanningMedicine(false);
    }
  }, [captureCurrentFrame, speak]);

  // --- PDF Module 4: Currency Note & Coin Recognition ---
  const identifyCurrency = useCallback(async () => {
    const frame = captureCurrentFrame();
    if (!frame) {
      speak(
        'Camera is not active. Say "Start Smart Assist" or upload a photo of the currency first.',
        4,
        'command',
        true,
      );
      return;
    }

    setIsScanningCurrency(true);
    setAiError(null);
    try {
      const res = await fetch('/api/currency', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: frame.imageBase64,
          mimeType: frame.mimeType,
          language: settingsRef.current.language,
        }),
      });
      const payload = (await res.json()) as CurrencyRecognitionResult & { error?: string };
      if (!res.ok) {
        throw new Error(payload.error || 'Currency recognition failed.');
      }
      setCurrencyResult(payload);
      speak(payload.spokenSummary, 5, 'currency', true);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to identify currency right now.';
      setAiError(message);
      speak(`Currency scan failed. ${message}`, 5, 'command', true);
    } finally {
      setIsScanningCurrency(false);
    }
  }, [captureCurrentFrame, speak]);

  // --- Real-Time Edge Detection Loop (MobileNetV2 + NMS + Tracker + Spatial Audio + Haptics) ---
  useEffect(() => {
    if (!isRunning) return;

    let stopped = false;
    let timerId: number | null = null;
    const sampleCanvas = document.createElement('canvas');

    const runDetectionTick = async () => {
      if (stopped || !isRunningRef.current) return;

      const video = videoRef.current;
      if (video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        try {
          const raw = await detectObjectsInFrame(
            video,
            settingsRef.current.confidenceThreshold,
          );
          if (stopped) return;

          sampleCanvas.width = video.videoWidth;
          sampleCanvas.height = video.videoHeight;
          const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, video.videoWidth, video.videoHeight);
          }

          const { detections: tracked, alertCandidates } = trackerRef.current.update(
            raw,
            ctx,
            video.videoWidth,
            video.videoHeight,
            settingsRef.current.language,
          );

          setDetections(tracked);

          if (alertCandidates.length > 0) {
            const topAlert = alertCandidates[0];
            spatialAudioRef.current.playDirectionalCue(
              topAlert.direction,
              topAlert.severity,
            );
            hapticEngineRef.current.triggerObstacle(
              topAlert.severity,
              topAlert.proximity,
            );
            speak(topAlert.message, topAlert.priority, topAlert.source);
          }

          const now = Date.now();
          if (
            userRef.current &&
            settingsRef.current.saveHistoryToDb &&
            tracked.length > 0 &&
            now - lastDbPersistAtRef.current > 8000
          ) {
            lastDbPersistAtRef.current = now;
            const toPersist = tracked.slice(0, 6).map((d) => ({
              objectName: d.objectName,
              confidence: d.confidence,
              direction: d.direction,
              estimatedDistance: d.distanceLabel,
              dominantColor: null,
              hazardLevel: d.hazardLevel,
            }));
            void authFetch('/api/detections', {
              method: 'POST',
              body: JSON.stringify({ detections: toPersist }),
            }).catch((err) => {
              console.error('Detection persistence failed:', err);
            });
          }
        } catch (err) {
          console.error('Detection frame error:', err);
        }
      }

      if (!stopped) {
        timerId = window.setTimeout(
          runDetectionTick,
          Math.max(180, settingsRef.current.detectionIntervalMs),
        );
      }
    };

    timerId = window.setTimeout(runDetectionTick, 250);

    return () => {
      stopped = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [isRunning, speak]);

  // Cloud 2D Precision Scan runs on-demand (Precision Scan button, P shortcut,
  // "Precision scan" voice command, or photo upload) so continuous webcam tracking
  // stays fast on-device without exhausting cloud API quota.

  // --- Optional Periodic Selective Scene Narration ---
  useEffect(() => {
    if (!isRunning || !settings.enableAutoScene) return;
    const intervalMs = Math.max(15000, settings.autoSceneIntervalSec * 1000);
    const id = window.setInterval(() => {
      if (isRunningRef.current && !isDescribing) {
        void describeScene('general');
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [
    describeScene,
    isDescribing,
    isRunning,
    settings.autoSceneIntervalSec,
    settings.enableAutoScene,
  ]);

  // --- Uploaded Static Photo Analysis ---
  const handleUploadImage = useCallback(
    async (file: File) => {
      stopCamera();
      setAiError(null);
      if (uploadedUrlRef.current) {
        URL.revokeObjectURL(uploadedUrlRef.current);
      }
      const objectUrl = URL.createObjectURL(file);
      setUploadedImageUrl(objectUrl);

      const img = new Image();
      img.onload = async () => {
        try {
          const canvas = document.createElement('canvas');
          const maxDim = 900;
          const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
          canvas.width = Math.round(img.naturalWidth * scale);
          canvas.height = Math.round(img.naturalHeight * scale);
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          const base64 = dataUrl.split(',')[1] ?? '';
          uploadedFileDataRef.current = base64
            ? {
                base64,
                naturalWidth: img.naturalWidth,
                naturalHeight: img.naturalHeight,
              }
            : null;

          setIsModelLoading(true);
          const raw = await detectObjectsInFrame(
            canvas,
            settingsRef.current.confidenceThreshold,
          );
          setIsModelLoading(false);

          trackerRef.current.reset();
          const invScale = 1 / scale;
          const fullCanvas = document.createElement('canvas');
          fullCanvas.width = img.naturalWidth;
          fullCanvas.height = img.naturalHeight;
          const fullCtx = fullCanvas.getContext('2d', { willReadFrequently: true });
          fullCtx?.drawImage(img, 0, 0);

          const scaledRaw = raw.map((d) => ({
            ...d,
            bbox: [
              d.bbox[0] * invScale,
              d.bbox[1] * invScale,
              d.bbox[2] * invScale,
              d.bbox[3] * invScale,
            ] as [number, number, number, number],
          }));

          const { detections: tracked } = trackerRef.current.update(
            scaledRaw,
            fullCtx,
            img.naturalWidth,
            img.naturalHeight,
            settingsRef.current.language,
          );
          setDetections(tracked);
          detectionsRef.current = tracked;

          if (isOnlineRef.current) {
            await Promise.all([
              settingsRef.current.processingMode === 'hybrid'
                ? runCloudPrecisionScan(false)
                : Promise.resolve(),
              describeScene('general'),
            ]);
          }
        } catch (err) {
          setIsModelLoading(false);
          setAiError(
            err instanceof Error ? err.message : 'Unable to process uploaded image.',
          );
        }
      };
      img.src = objectUrl;
    },
    [describeScene, runCloudPrecisionScan, stopCamera],
  );

  // --- Full-App Voice Command Execution (ALL 36 Intents!) ---
  const executeVoiceCommand = useCallback(
    async (transcript: string) => {
      const trimmed = transcript.trim();
      if (!trimmed) return;

      hapticEngineRef.current.triggerCommandAck();
      setCommandFeedback(`Heard: "${trimmed}"`);
      try {
        const res = await fetch('/api/voice-command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            transcript: trimmed,
            language: settingsRef.current.language,
          }),
        });
        const result = (await res.json()) as VoiceCommandResult & { error?: string };
        if (!res.ok) {
          throw new Error(result.error || 'Could not process voice command.');
        }

        setCommandFeedback(result.spokenResponse);

        switch (result.intent) {
          case 'start':
            setActiveView('vision');
            if (!isRunningRef.current) {
              await startCamera();
            } else {
              speak('Smart Assist is already running.', 4, 'command', true);
            }
            break;
          case 'stop':
            stopCamera();
            speak('Smart Assist stopped.', 4, 'command', true);
            break;
          case 'precision_scan':
            setActiveView('vision');
            speak(result.spokenResponse, 5, 'command', true);
            await runCloudPrecisionScan(true);
            break;
          case 'describe_scene':
            setActiveView('vision');
            speak(result.spokenResponse, 5, 'command', true);
            await describeScene('general');
            break;
          case 'check_front': {
            setActiveView('vision');
            const activeLang = settingsRef.current.language;
            const langT = getTranslations(activeLang);
            if (detectionsRef.current.some((d) => d.direction === 'ahead')) {
              const frontItems = detectionsRef.current
                .filter((d) => d.direction === 'ahead')
                .slice(0, 3)
                .map(
                  (d) =>
                    `${translateObjectName(d.objectName, activeLang)} (${translateProximity(d.proximity, activeLang)})`,
                )
                .join(', ');
              speak(`${langT.msgFrontPrefix}: ${frontItems}.`, 5, 'command', true);
            } else {
              await describeScene('front');
            }
            break;
          }
          case 'check_left': {
            setActiveView('vision');
            const activeLang = settingsRef.current.language;
            const langT = getTranslations(activeLang);
            if (detectionsRef.current.some((d) => d.direction === 'left')) {
              const leftItems = detectionsRef.current
                .filter((d) => d.direction === 'left')
                .slice(0, 3)
                .map(
                  (d) =>
                    `${translateObjectName(d.objectName, activeLang)} (${translateProximity(d.proximity, activeLang)})`,
                )
                .join(', ');
              speak(`${langT.msgLeftPrefix}: ${leftItems}.`, 5, 'command', true);
            } else {
              await describeScene('left');
            }
            break;
          }
          case 'check_right': {
            setActiveView('vision');
            const activeLang = settingsRef.current.language;
            const langT = getTranslations(activeLang);
            if (detectionsRef.current.some((d) => d.direction === 'right')) {
              const rightItems = detectionsRef.current
                .filter((d) => d.direction === 'right')
                .slice(0, 3)
                .map(
                  (d) =>
                    `${translateObjectName(d.objectName, activeLang)} (${translateProximity(d.proximity, activeLang)})`,
                )
                .join(', ');
              speak(`${langT.msgRightPrefix}: ${rightItems}.`, 5, 'command', true);
            } else {
              await describeScene('right');
            }
            break;
          }
          case 'read_sign':
            setActiveView('vision');
            speak(result.spokenResponse, 5, 'command', true);
            await readSignboard();
            break;
          case 'identify_medicine':
            setActiveView('vision');
            speak(result.spokenResponse, 5, 'command', true);
            await identifyMedicine();
            break;
          case 'identify_currency':
            setActiveView('vision');
            speak(result.spokenResponse, 5, 'command', true);
            await identifyCurrency();
            break;
          case 'identify_person':
            setActiveView('vision');
            speak(result.spokenResponse, 5, 'command', true);
            await describeScene('person');
            break;
          case 'describe_object':
            setActiveView('vision');
            speak(result.spokenResponse, 5, 'command', true);
            await describeScene('object');
            break;
          case 'repeat_last':
            if (!voiceEngineRef.current.repeatLast()) {
              speak('No previous announcement to repeat yet.', 4, 'command', true);
            }
            break;
          case 'navigate_home':
            if (!homeAddress.trim()) {
              setActiveView('settings');
              speak(
                'No home address is saved yet. Save your home address in Settings first.',
                4,
                'navigation',
                true,
              );
            } else {
              setActiveView('navigation');
              speak(result.spokenResponse, 4, 'navigation', true);
              setPendingNavRequest({
                id: Date.now(),
                kind: 'destination',
                query: homeAddress,
              });
            }
            break;
          case 'navigate_destination':
            if (result.destination) {
              setActiveView('navigation');
              speak(result.spokenResponse, 4, 'navigation', true);
              setPendingNavRequest({
                id: Date.now(),
                kind: 'destination',
                query: result.destination,
              });
            } else {
              speak('Please say the destination you want to walk to.', 4, 'navigation', true);
            }
            break;
          case 'find_nearest':
            if (result.searchQuery) {
              setActiveView('navigation');
              speak(result.spokenResponse, 4, 'navigation', true);
              setPendingNavRequest({
                id: Date.now(),
                kind: 'nearest',
                query: result.searchQuery,
              });
            }
            break;
          case 'stop_navigation':
            setActiveRoute(null);
            speak('Walking navigation stopped.', 4, 'navigation', true);
            break;
          case 'next_step': {
            const route = activeRouteRef.current;
            if (!route || route.steps.length === 0) {
              speak('No walking route is active right now.', 4, 'navigation', true);
            } else if (route.currentStepIndex >= route.steps.length - 1) {
              speak(
                `You are on the final step to ${route.destinationName}.`,
                4,
                'navigation',
                true,
              );
            } else {
              const nextIdx = route.currentStepIndex + 1;
              setActiveRoute({ ...route, currentStepIndex: nextIdx });
              const st = route.steps[nextIdx];
              speak(
                `Step ${nextIdx + 1}: ${st.instruction} for ${st.distanceText}.`,
                4,
                'navigation',
                true,
              );
            }
            break;
          }
          case 'previous_step': {
            const route = activeRouteRef.current;
            if (!route || route.steps.length === 0) {
              speak('No walking route is active right now.', 4, 'navigation', true);
            } else {
              const prevIdx = Math.max(0, route.currentStepIndex - 1);
              setActiveRoute({ ...route, currentStepIndex: prevIdx });
              const st = route.steps[prevIdx];
              speak(
                `Step ${prevIdx + 1}: ${st.instruction} for ${st.distanceText}.`,
                4,
                'navigation',
                true,
              );
            }
            break;
          }
          case 'repeat_step': {
            const route = activeRouteRef.current;
            const st = route?.steps[route.currentStepIndex];
            if (!route || !st) {
              speak('No active walking step to repeat.', 4, 'navigation', true);
            } else {
              speak(
                `Current step ${route.currentStepIndex + 1}: ${st.instruction} for ${st.distanceText}.`,
                4,
                'navigation',
                true,
              );
            }
            break;
          }
          case 'where_am_i':
            if (typeof navigator !== 'undefined' && navigator.geolocation) {
              speak('Checking your GPS position now.', 4, 'navigation', true);
              navigator.geolocation.getCurrentPosition(
                (pos) => {
                  speak(
                    `Your current GPS coordinates are latitude ${pos.coords.latitude.toFixed(4)} and longitude ${pos.coords.longitude.toFixed(4)}.`,
                    4,
                    'navigation',
                    true,
                  );
                },
                () => {
                  speak(
                    'GPS location is currently blocked or unavailable in this browser.',
                    4,
                    'navigation',
                    true,
                  );
                },
                { enableHighAccuracy: true, timeout: 7000 },
              );
            } else {
              speak('Geolocation is not supported on this device.', 4, 'navigation', true);
            }
            break;
          case 'trigger_sos':
            triggerEmergencySos();
            break;
          case 'add_reminder':
            if (result.reminderTitle) {
              await handleAddReminder(
                result.reminderTitle,
                result.reminderMinutes ?? null,
              );
              speak(result.spokenResponse, 4, 'reminder', true);
            } else {
              speak(
                'Please say what you want to be reminded about, for example: Remind me to take medicine in 10 minutes.',
                4,
                'reminder',
                true,
              );
            }
            break;
          case 'list_reminders': {
            const activeRems = remindersRef.current.filter((r) => !r.completed);
            if (activeRems.length === 0) {
              speak('You have no active reminders right now.', 4, 'reminder', true);
            } else {
              const summary = activeRems
                .slice(0, 5)
                .map((r, i) => `${i + 1}: ${r.title}`)
                .join('. ');
              speak(
                `You have ${activeRems.length} active ${activeRems.length === 1 ? 'reminder' : 'reminders'}. ${summary}.`,
                4,
                'reminder',
                true,
              );
            }
            break;
          }
          case 'clear_reminders':
            await handleClearReminders();
            speak('All reminders have been cleared.', 4, 'reminder', true);
            break;
          case 'open_tab':
            if (result.tab) {
              setActiveView(result.tab);
              if (result.tab === 'history' && userRef.current) {
                void fetchHistory();
              }
              speak(result.spokenResponse, 4, 'command', true);
            }
            break;
          case 'set_processing_mode':
            if (result.processingMode) {
              setSettings((prev) => ({
                ...prev,
                processingMode: result.processingMode!,
              }));
              speak(result.spokenResponse, 4, 'command', true);
            }
            break;
          case 'set_language':
            if (result.language) {
              setSettings((prev) => ({ ...prev, language: result.language! }));
              voiceEngineRef.current.configure({ language: result.language });
              speak(result.spokenResponse, 4, 'command', true);
            }
            break;
          case 'set_speech_rate':
            setSettings((prev) => {
              const delta = result.direction === 'down' ? -0.15 : 0.15;
              const nextRate = Math.max(0.7, Math.min(1.5, Number((prev.speechRate + delta).toFixed(2))));
              return { ...prev, speechRate: nextRate };
            });
            speak(result.spokenResponse, 4, 'command', true);
            break;
          case 'set_volume':
            setSettings((prev) => {
              const delta = result.direction === 'down' ? -0.2 : 0.2;
              const nextVol = Math.max(0.15, Math.min(1.0, Number((prev.speechVolume + delta).toFixed(2))));
              return { ...prev, speechVolume: nextVol };
            });
            speak(result.spokenResponse, 4, 'command', true);
            break;
          case 'toggle_voice': {
            const enable = result.direction !== 'off';
            if (enable) {
              setSettings((prev) => ({ ...prev, voiceEnabled: true }));
              voiceEngineRef.current.configure({ enabled: true });
              speak('Voice guidance enabled.', 4, 'command', true);
            } else {
              speak('Muting voice output.', 4, 'command', true);
              window.setTimeout(() => {
                setSettings((prev) => ({ ...prev, voiceEnabled: false }));
              }, 900);
            }
            break;
          }
          case 'toggle_spatial_audio':
            setSettings((prev) => ({
              ...prev,
              enableSpatialAudio: result.direction !== 'off',
            }));
            speak(result.spokenResponse, 4, 'command', true);
            break;
          case 'toggle_haptics':
            setSettings((prev) => ({
              ...prev,
              enableHaptics: result.direction !== 'off',
            }));
            speak(result.spokenResponse, 4, 'command', true);
            break;
          case 'toggle_theme':
            setIsDarkTheme(result.direction !== 'light');
            speak(result.spokenResponse, 4, 'command', true);
            break;
          case 'toggle_continuous_listening': {
            const turnOn = result.direction !== 'off';
            setSettings((prev) => ({ ...prev, continuousListening: turnOn }));
            speak(result.spokenResponse, 4, 'command', true);
            break;
          }
          case 'help':
            speak(result.spokenResponse, 4, 'command', true);
            break;
          default:
            speak(result.spokenResponse, 6, 'command', true);
            break;
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to process that voice command.';
        setCommandFeedback(msg);
        speak(msg, 5, 'command', true);
      }
    },
    [
      describeScene,
      fetchHistory,
      handleAddReminder,
      handleClearReminders,
      homeAddress,
      identifyCurrency,
      identifyMedicine,
      readSignboard,
      runCloudPrecisionScan,
      speak,
      startCamera,
      stopCamera,
      triggerEmergencySos,
    ],
  );

  const executeVoiceCommandRef = useRef(executeVoiceCommand);
  useEffect(() => {
    executeVoiceCommandRef.current = executeVoiceCommand;
  }, [executeVoiceCommand]);

  const ensureSpeechController = useCallback(() => {
    if (!speechControllerRef.current) {
      speechControllerRef.current = createSpeechRecognitionController({
        onTranscript: (text) => {
          setInterimTranscript('');
          void executeVoiceCommandRef.current(text);
        },
        onInterimTranscript: (interim) => {
          setInterimTranscript(interim);
        },
        onListeningChange: (listening) => setIsListening(listening),
        onError: (msg) => {
          setCommandFeedback(msg);
          speak(msg, 5, 'command', true);
        },
        shouldIgnoreInput: () => voiceEngineRef.current.isSpeakingOrCoolingDown(),
      });
      speechControllerRef.current.configure({
        language: settingsRef.current.language,
        continuous: settingsRef.current.continuousListening,
      });
    }
    return speechControllerRef.current;
  }, [speak]);

  const handleToggleVoiceCommand = useCallback(() => {
    const controller = ensureSpeechController();
    if (isListening) {
      setSettings((prev) =>
        prev.continuousListening ? { ...prev, continuousListening: false } : prev,
      );
      controller.stop();
    } else {
      controller.configure({
        language: settingsRef.current.language,
        continuous: settingsRef.current.continuousListening,
      });
      controller.start();
    }
  }, [ensureSpeechController, isListening]);

  // Keep speech controller synchronized if continuousListening is toggled via Settings or voice command
  useEffect(() => {
    if (settings.continuousListening && isSpeechRecognitionSupported()) {
      const controller = ensureSpeechController();
      controller.configure({
        language: settings.language,
        continuous: true,
      });
    } else if (speechControllerRef.current) {
      speechControllerRef.current.configure({
        language: settings.language,
        continuous: false,
      });
    }
  }, [ensureSpeechController, settings.continuousListening, settings.language]);

  const handleToggleContinuousListening = useCallback(() => {
    const controller = ensureSpeechController();
    setSettings((prev) => {
      const next = !prev.continuousListening;
      controller.configure({ language: prev.language, continuous: next });
      speak(
        next
          ? 'Hands-free continuous voice listening is now active. Say any command anytime.'
          : 'Hands-free continuous voice listening paused.',
        4,
        'command',
        true,
      );
      return { ...prev, continuousListening: next };
    });
  }, [ensureSpeechController, speak]);

  // --- Navigation Callbacks + PostgreSQL Logging ---
  const handleRouteComputed = useCallback(
    async (route: ActiveNavigationRoute) => {
      let persistedNavId: number | undefined;
      if (userRef.current && settingsRef.current.saveHistoryToDb) {
        try {
          const res = await authFetch('/api/navigation/start', {
            method: 'POST',
            body: JSON.stringify({
              sourceLocation: route.originLabel,
              destination: route.destinationName,
              distanceSummary: `${route.totalDistanceText} (${route.totalDurationText})`,
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as {
              navigation?: { navigationId: number };
            };
            persistedNavId = data.navigation?.navigationId;
          }
        } catch (err) {
          console.error('Failed to log navigation start:', err);
        }
      }

      const routeWithId: ActiveNavigationRoute = {
        ...route,
        navigationId: persistedNavId,
      };
      setActiveRoute(routeWithId);

      const firstStep = route.steps[0];
      const summarySpeech = firstStep
        ? `Navigation: Walking route to ${route.destinationName} is ${route.totalDistanceText}. First step: ${firstStep.instruction} for ${firstStep.distanceText}.`
        : `Navigation: Walking route to ${route.destinationName} is ${route.totalDistanceText}.`;
      speak(summarySpeech, 4, 'navigation', true);
    },
    [speak],
  );

  const handleStopNavigation = useCallback(() => {
    const navId = activeRoute?.navigationId;
    setActiveRoute(null);
    if (userRef.current && navId) {
      void authFetch('/api/navigation/stop', {
        method: 'POST',
        body: JSON.stringify({ navigationId: navId, status: 'stopped' }),
      }).catch(() => {});
    }
    speak('Navigation stopped.', 4, 'navigation', true);
  }, [activeRoute, speak]);

  // --- Global Keyboard Shortcuts ---
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        handleStartStop();
      } else if (key === 'p') {
        e.preventDefault();
        void runCloudPrecisionScan(true);
      } else if (key === 'd') {
        e.preventDefault();
        void describeScene('general');
      } else if (key === 't') {
        e.preventDefault();
        void readSignboard();
      } else if (key === 'b') {
        e.preventDefault();
        void identifyMedicine();
      } else if (key === 'c') {
        e.preventDefault();
        void identifyCurrency();
      } else if (key === 'r') {
        e.preventDefault();
        if (!voiceEngineRef.current.repeatLast()) {
          speak('No previous announcement yet.', 4, 'command', true);
        }
      } else if (key === 'v') {
        e.preventDefault();
        handleToggleVoiceCommand();
      } else if (key === 'm') {
        e.preventDefault();
        setSettings((prev) => ({ ...prev, voiceEnabled: !prev.voiceEnabled }));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    describeScene,
    handleStartStop,
    handleToggleVoiceCommand,
    identifyCurrency,
    identifyMedicine,
    readSignboard,
    runCloudPrecisionScan,
    speak,
  ]);

  const handleClearHistory = useCallback(async () => {
    if (!userRef.current) return;
    try {
      const res = await authFetch('/api/history', { method: 'DELETE' });
      if (res.ok) {
        setHistory({ detections: [], alerts: [], navigations: [] });
      }
    } catch (err) {
      console.error('Failed to clear history:', err);
    }
  }, []);

  const speechSupported = isSpeechRecognitionSupported();
  const t = getTranslations(settings.language);
  const currentLangOption = getLanguageOption(settings.language);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Screen-reader live region for assistive announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Required Google Maps Platform Demo Quota Banner (Case A) */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveView('vision')}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Smart Assist
          </button>

          <nav
            aria-label="Main workspace sections"
            className="flex items-center gap-6 text-sm font-medium overflow-x-auto"
          >
            {(
              [
                ['vision', t.navVision],
                ['navigation', t.navNavigation],
                ['safety', t.navSafety],
                ['history', t.navHistory],
                ['settings', t.navSettings],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setActiveView(key);
                  if (key === 'history' && user) {
                    void fetchHistory();
                  }
                }}
                aria-current={activeView === key ? 'page' : undefined}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeView === key
                    ? 'border-blue-600 dark:border-blue-400 text-slate-900 dark:text-white'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                disabled={authBusy}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                {t.signOut}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                disabled={authBusy}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                {t.signIn}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Global Hands-Free Voice Command & Language Bar (accessible across ALL tabs) */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleToggleVoiceCommand}
            aria-pressed={isListening}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isListening
                ? 'bg-blue-600 text-white hover:bg-blue-500'
                : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {isListening ? (
              <>
                <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                {t.listening} ({currentLangOption.native})
              </>
            ) : (
              <>
                <Mic className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                {t.speakCommand}
              </>
            )}
          </button>

          {speechSupported && (
            <button
              type="button"
              onClick={handleToggleContinuousListening}
              aria-pressed={settings.continuousListening}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                settings.continuousListening
                  ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              {settings.continuousListening ? t.handsFreeOn : t.handsFree}
            </button>
          )}

          {/* Quick Adaptive Language Switcher */}
          <div className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 shrink-0">
            <Globe className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <label htmlFor="quick-language-select" className="sr-only">
              {t.languageLabel}
            </label>
            <select
              id="quick-language-select"
              value={settings.language}
              onChange={(e) => handleSelectLanguage(e.target.value as SupportedLanguage)}
              className="bg-transparent text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer pr-1"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option
                  key={opt.code}
                  value={opt.code}
                  className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {opt.native} ({opt.label})
                </option>
              ))}
            </select>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!commandInput.trim()) return;
              const cmd = commandInput;
              setCommandInput('');
              void executeVoiceCommand(cmd);
            }}
            className="flex-1 min-w-[220px] flex gap-2"
          >
            <label htmlFor="global-voice-command-input" className="sr-only">
              Speak or type any Smart Assist voice command
            </label>
            <input
              id="global-voice-command-input"
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              placeholder={t.commandPlaceholder}
              className="flex-1 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
            />
            <button
              type="submit"
              aria-label="Run voice command"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-blue-600 px-3 text-white hover:bg-blue-500 transition-colors shrink-0 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>

          <button
            type="button"
            onClick={triggerEmergencySos}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <AlertOctagon className="h-3.5 w-3.5" aria-hidden="true" />
            {t.sos}
          </button>
        </div>

        {(interimTranscript || commandFeedback) && (
          <div className="mx-auto max-w-[1440px] px-4 sm:px-6 pb-2 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between gap-4">
            <span className="truncate">
              {interimTranscript ? `${t.hearing}: "${interimTranscript}"` : commandFeedback}
            </span>
            <span className="text-[11px] text-slate-500 whitespace-nowrap hidden sm:inline">
              {t.helpHint}
            </span>
          </div>
        )}
      </div>

      {/* Main Content Container */}
      <main className="flex-1 mx-auto w-full max-w-[1440px] px-4 sm:px-6 py-6 space-y-6">
        {/* Active Walking Route Strip (visible on non-Navigation tabs while walking) */}
        {activeRoute && activeView !== 'navigation' && (
          <div className="rounded-xl border border-blue-500/40 bg-blue-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Navigation
                className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {t.walkingTo} {activeRoute.destinationName} · {activeRoute.totalDistanceText}
                </p>
                {activeRoute.steps[activeRoute.currentStepIndex] && (
                  <p className="text-xs text-slate-700 dark:text-slate-300 truncate">
                    {t.nextLabel}: {activeRoute.steps[activeRoute.currentStepIndex].instruction}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('navigation')}
              className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.openRoute}
            </button>
          </div>
        )}

        {/* LIVE VISION WORKSPACE */}
        <div className={activeView === 'vision' ? 'block' : 'hidden'}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 7 Cols: Webcam Feed + Scene / OCR / Medicine / Currency Results */}
            <div className="lg:col-span-7 space-y-6">
              <WebcamStage
                videoRef={videoRef}
                isRunning={isRunning}
                isModelLoading={isModelLoading}
                isPrecisionScanning={isPrecisionScanning}
                isDescribing={isDescribing}
                isReadingText={isReadingText}
                isScanningMedicine={isScanningMedicine}
                isScanningCurrency={isScanningCurrency}
                isListening={isListening}
                voiceEnabled={settings.voiceEnabled}
                isOnline={isOnline}
                processingMode={settings.processingMode}
                language={settings.language}
                cameraError={cameraError}
                detections={detections}
                uploadedImageUrl={uploadedImageUrl}
                onStartStop={handleStartStop}
                onToggleVoice={() =>
                  setSettings((prev) => ({
                    ...prev,
                    voiceEnabled: !prev.voiceEnabled,
                  }))
                }
                onRepeatLast={() => {
                  if (!voiceEngineRef.current.repeatLast()) {
                    speak(t.msgNoPrevious, 4, 'command', true);
                  }
                }}
                onPrecisionScan={() => void runCloudPrecisionScan(true)}
                onDescribeScene={() => void describeScene('general')}
                onReadSignboard={() => void readSignboard()}
                onIdentifyMedicine={() => void identifyMedicine()}
                onIdentifyCurrency={() => void identifyCurrency()}
                onToggleVoiceCommand={handleToggleVoiceCommand}
                onUploadImage={(file) => void handleUploadImage(file)}
                onClearUploadedImage={() => {
                  if (uploadedUrlRef.current) {
                    URL.revokeObjectURL(uploadedUrlRef.current);
                  }
                  setUploadedImageUrl(null);
                  uploadedFileDataRef.current = null;
                  setDetections([]);
                }}
              />

              {aiError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-800 dark:text-red-200 flex items-start gap-2.5"
                >
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{aiError}</span>
                </div>
              )}

              {/* Detailed Scene, OCR, Medicine & Currency Recognition Panel */}
              <section
                aria-label="Scene understanding, text, medicine, and currency recognition"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3.5">
                  <div className="flex items-center gap-2">
                    <Eye className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      {t.scenePanelTitle}
                    </h2>
                  </div>
                  {sceneResult && (
                    <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                      {t.pathway}:{' '}
                      <strong className="font-semibold text-slate-800 dark:text-slate-200 capitalize">
                        {sceneResult.pathwayStatus.replace('_', ' ')}
                      </strong>
                      {' · '}
                      {sceneResult.peopleCount}{' '}
                      {sceneResult.peopleCount === 1 ? 'person' : 'people'}
                    </span>
                  )}
                </div>

                {!sceneResult && !ocrResult && !medicineResult && !currencyResult ? (
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {t.scenePanelEmpty}
                  </p>
                ) : (
                  <div className="space-y-4">
                    {/* Medicine Recognition Output (PDF Module 4) */}
                    {medicineResult && (
                      <div
                        className={`rounded-lg border p-3.5 space-y-1.5 ${
                          medicineResult.expiryStatus === 'expired'
                            ? 'border-red-500/50 bg-red-500/10'
                            : 'border-blue-500/40 bg-blue-500/5'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                            <Pill className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                            <span>Medicine Recognition: {medicineResult.medicineName}</span>
                          </div>
                          <span
                            className={`text-[11px] font-semibold uppercase ${
                              medicineResult.expiryStatus === 'expired'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            Expiry: {medicineResult.expiryDate || medicineResult.expiryStatus}
                          </span>
                        </div>
                        <p className="text-sm text-slate-900 dark:text-slate-100">
                          {medicineResult.spokenSummary}
                        </p>
                        {medicineResult.dosageInfo && (
                          <p className="text-xs text-slate-700 dark:text-slate-300">
                            Dosage / Strength: {medicineResult.dosageInfo}
                          </p>
                        )}
                        <p className="text-[11px] text-amber-800 dark:text-amber-200">
                          {medicineResult.warnings}
                        </p>
                      </div>
                    )}

                    {/* Currency Recognition Output (PDF Module 4) */}
                    {currencyResult && (
                      <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                            <Banknote className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                            <span>Currency Recognition</span>
                          </div>
                          {currencyResult.totalAmount !== null && (
                            <span className="text-xs font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-300">
                              Total: {currencyResult.currencyCode ?? ''} {currencyResult.totalAmount}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-slate-900 dark:text-slate-100">
                          {currencyResult.spokenSummary}
                        </p>
                        {currencyResult.items.length > 0 && (
                          <ul className="space-y-0.5 text-xs text-slate-700 dark:text-slate-300">
                            {currencyResult.items.map((item, idx) => (
                              <li key={idx}>
                                {item.count} × {item.currency} {item.denomination} ({item.form}, {item.confidence})
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {/* Detailed Scene Output */}
                    {sceneResult && (
                      <div className="space-y-3">
                        <p className="text-sm leading-relaxed text-slate-900 dark:text-slate-100">
                          {sceneResult.sceneSummary}
                        </p>

                        {sceneResult.hazards.length > 0 && (
                          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-1.5">
                            <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                              Identified Hazards
                            </p>
                            <ul className="space-y-1 text-xs text-amber-900 dark:text-amber-100">
                              {sceneResult.hazards.map((h, i) => (
                                <li key={`${h.type}-${i}`}>
                                  <span className="font-semibold capitalize">{h.type}</span> ({h.direction}): {h.warning}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {sceneResult.people.length > 0 && (
                          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                              <Users className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Visible People &amp; Activities</span>
                            </div>
                            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                              {sceneResult.people.map((person, idx) => (
                                <div key={idx} className="py-2 space-y-0.5 text-slate-700 dark:text-slate-300">
                                  <p>
                                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                                      Person {idx + 1}:
                                    </span>{' '}
                                    {person.position} · {person.activity}
                                  </p>
                                  <p className="text-slate-600 dark:text-slate-400">
                                    Clothing: {person.clothing} · Holding: {person.holding}
                                    {settings.enableFacialExpression && person.apparentExpression
                                      ? ` · Apparent expression: ${person.apparentExpression}`
                                      : ''}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {sceneResult.environmentNote && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {sceneResult.environmentNote}
                          </p>
                        )}
                      </div>
                    )}

                    {/* OCR Text Output */}
                    {(ocrResult || (sceneResult && sceneResult.readableText.length > 0)) && (
                      <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Recognized Text &amp; Signboards</span>
                        </div>
                        {ocrResult && (
                          <p className="text-sm text-slate-900 dark:text-slate-100">
                            {ocrResult.spokenSummary}
                          </p>
                        )}
                        <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                          {(ocrResult?.items.length
                            ? ocrResult.items
                            : sceneResult?.readableText ?? []
                          ).map((item, idx) => (
                            <li key={`${item.text}-${idx}`} className="flex items-center justify-between gap-3">
                              <span className="font-medium text-slate-900 dark:text-slate-100">
                                &ldquo;{item.text}&rdquo;
                              </span>
                              <span className="text-slate-500 dark:text-slate-400 capitalize whitespace-nowrap">
                                {item.category.replace('_', ' ')} · {item.confidence}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>

            {/* Right 5 Cols: Live Tracked Objects + Recent Voice Alerts */}
            <div className="lg:col-span-5 space-y-6">
              {/* Current Live Object Detections Table */}
              <section
                aria-label="Current detected objects"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
              >
                <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t.liveTrackedObjects}
                  </h2>
                  <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                    {detections.length} {t.activeCount}
                  </span>
                </div>

                {detections.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    {isRunning ? t.noDetectionsScanning : t.noDetectionsIdle}
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-[290px] overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-2.5 px-4 font-medium">{t.colObject}</th>
                          <th className="py-2.5 px-2 font-medium">{t.colZone}</th>
                          <th className="py-2.5 px-2 font-medium">{t.colProximity}</th>
                          <th className="py-2.5 px-4 font-medium text-right">{t.colConf}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {detections.map((det) => (
                          <tr
                            key={det.trackId}
                            className={
                              det.hazardLevel === 'critical'
                                ? 'bg-red-500/10'
                                : det.hazardLevel === 'warning'
                                  ? 'bg-amber-500/10'
                                  : ''
                            }
                          >
                            <td className="py-2.5 px-4">
                              <div className="font-medium text-slate-900 dark:text-slate-100 capitalize">
                                {translateObjectName(det.objectName, settings.language)}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {det.source === 'fused'
                                  ? 'Edge + Cloud'
                                  : det.source === 'cloud'
                                    ? 'Cloud Precision'
                                    : 'Edge Local'}
                                {det.isApproaching ? ` · ${t.movingCloser}` : ''}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-slate-700 dark:text-slate-300">
                              {translateDirectionShort(det.direction, settings.language)}
                            </td>
                            <td className="py-2.5 px-2 text-slate-700 dark:text-slate-300">
                              {det.metricReliable && det.approxMeters !== null
                                ? `${translateProximity(det.proximity, settings.language)} (~${det.approxMeters} m)`
                                : translateProximity(det.proximity, settings.language)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono-tabular text-slate-700 dark:text-slate-200">
                              {Math.round(det.confidence * 100)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Recent Voice Alerts Timeline */}
              <section
                aria-label="Recent voice alerts"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
              >
                <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t.recentVoiceAlerts}
                  </h2>
                  <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                    {recentAlerts.length} {t.loggedCount}
                  </span>
                </div>

                {recentAlerts.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    {t.noAlertsYet}
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
                    {recentAlerts.slice(0, 18).map((alert) => (
                      <li key={alert.id} className="px-4 py-3 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                          <span
                            className={
                              alert.priority <= 2
                                ? 'font-semibold text-red-700 dark:text-red-400'
                                : alert.priority === 3
                                  ? 'font-semibold text-amber-700 dark:text-amber-300'
                                  : ''
                            }
                          >
                            P{alert.priority} · {PRIORITY_NAMES[alert.priority]}
                          </span>
                          <span>
                            {new Date(alert.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-slate-900 dark:text-slate-100">
                          {alert.message}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </div>

        {/* NAVIGATION TAB (kept mounted with CSS hidden so active map, GPS, and polylines persist) */}
        <div className={activeView === 'navigation' ? 'block' : 'hidden'}>
          <NavigationPanel
            pendingRequest={pendingNavRequest}
            homeAddress={homeAddress}
            activeRoute={activeRoute}
            onRouteComputed={(route) => void handleRouteComputed(route)}
            onStopNavigation={handleStopNavigation}
            onSpeakNavigation={(msg) => speak(msg, 4, 'navigation', true)}
            onStepIndexChange={(idx) =>
              setActiveRoute((prev) =>
                prev ? { ...prev, currentStepIndex: idx } : null,
              )
            }
          />
        </div>

        {/* SAFETY, SOS, REMINDERS & MEDICINE LOG TAB */}
        {activeView === 'safety' && (
          <SafetyToolsPanel
            contacts={contacts}
            reminders={reminders}
            medicineScans={medicineScans}
            sosActive={sosActive}
            sosLocationText={sosLocationText}
            sosMapsLink={sosMapsLink}
            sosTimestamp={sosTimestamp}
            isAuthenticated={Boolean(user)}
            onTriggerSos={triggerEmergencySos}
            onCancelSos={() => {
              setSosActive(false);
              hapticEngineRef.current.cancel();
              speak('Emergency SOS alert dismissed.', 4, 'sos', true);
            }}
            onAddContact={handleAddContact}
            onDeleteContact={handleDeleteContact}
            onAddReminder={handleAddReminder}
            onToggleReminder={handleToggleReminder}
            onDeleteReminder={handleDeleteReminder}
            onSpeakText={(txt) => speak(txt, 5, 'command', true)}
          />
        )}

        {/* HISTORY TAB */}
        {activeView === 'history' && (
          <HistoryPanel
            language={settings.language}
            isAuthenticated={Boolean(user)}
            isLoading={historyLoading}
            error={historyError}
            history={history}
            saveHistoryEnabled={settings.saveHistoryToDb}
            onSignIn={() => void handleSignIn()}
            onRefresh={() => void fetchHistory()}
            onClearHistory={() => void handleClearHistory()}
          />
        )}

        {/* SETTINGS TAB */}
        {activeView === 'settings' && (
          <SettingsPanel
            settings={settings}
            onChange={setSettings}
            onSelectLanguage={handleSelectLanguage}
            homeAddress={homeAddress}
            onSaveHomeAddress={handleSaveHomeAddress}
            isDarkTheme={isDarkTheme}
            onToggleTheme={() => setIsDarkTheme((prev) => !prev)}
            isAuthenticated={Boolean(user)}
            hapticsSupported={hapticEngineRef.current.isSupported()}
            onTestHapticPattern={(
              patternId: HapticPatternId,
              intensityOverride?: HapticIntensity,
            ) =>
              hapticEngineRef.current.previewPattern(
                patternId,
                intensityOverride ?? settings.haptics.intensity,
              )
            }
          />
        )}
      </main>

      {/* Quiet Accessible Safety Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-4 px-4 sm:px-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="mx-auto max-w-[1440px] flex flex-wrap items-center justify-between gap-3">
          <span>{t.footerDisclaimer}</span>
          <span>
            Maps powered by Google Maps Platform ·{' '}
            <a
              href="https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-slate-800 dark:hover:text-slate-200"
            >
              Google Maps Terms
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}
