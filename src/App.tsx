import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertTriangle,
  Eye,
  FileText,
  LogIn,
  LogOut,
  Navigation,
  Send,
  Users,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import { VoiceGuidanceEngine } from './assistance/voiceEngine.ts';
import { SpatialAudioEngine } from './assistance/spatialAudio.ts';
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
import { HistoryPanel } from './components/HistoryPanel.tsx';
import { SettingsPanel } from './components/SettingsPanel.tsx';
import type {
  ActiveNavigationRoute,
  AlertPriority,
  AlertSource,
  CloudDetectionResponse,
  HistoryPayload,
  OcrResult,
  SceneAnalysisResult,
  SmartAssistSettings,
  TrackedDetection,
  VoiceAlertItem,
  VoiceCommandResult,
} from './types/smartAssist.ts';

type AppView = 'vision' | 'navigation' | 'history' | 'settings';

const DEFAULT_SETTINGS: SmartAssistSettings = {
  confidenceThreshold: 0.45,
  detectionIntervalMs: 320,
  autoSceneIntervalSec: 25,
  processingMode: 'hybrid',
  enableSpatialAudio: true,
  enableFacialExpression: false,
  enableAutoScene: false,
  saveHistoryToDb: true,
  voiceEnabled: true,
  speechRate: 1.05,
  speechVolume: 1.0,
};

const SETTINGS_STORAGE_KEY = 'smart_assist_settings_v2';
const HOME_STORAGE_KEY = 'smart_assist_home_address_v1';
const THEME_STORAGE_KEY = 'smart_assist_theme_v1';

const PRIORITY_NAMES: Record<AlertPriority, string> = {
  1: 'Urgent Hazard',
  2: 'Traffic / Vehicle',
  3: 'Path Obstacle',
  4: 'Navigation',
  5: 'Person / Activity',
  6: 'Surroundings',
  7: 'Expression',
};

function loadSavedSettings(): SmartAssistSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SmartAssistSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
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

  // --- Scene Understanding & OCR State ---
  const [sceneResult, setSceneResult] = useState<SceneAnalysisResult | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);
  const [isDescribing, setIsDescribing] = useState(false);
  const [isReadingText, setIsReadingText] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // --- Voice Guidance & Voice Commands State ---
  const [recentAlerts, setRecentAlerts] = useState<VoiceAlertItem[]>([]);
  const [isListening, setIsListening] = useState(false);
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
  const speechControllerRef = useRef<ReturnType<
    typeof createSpeechRecognitionController
  > | null>(null);

  const settingsRef = useRef(settings);
  const userRef = useRef(user);
  const detectionsRef = useRef(detections);
  const isRunningRef = useRef(isRunning);
  const isOnlineRef = useRef(isOnline);
  const uploadedUrlRef = useRef(uploadedImageUrl);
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
    });
    spatialAudioRef.current.configure({
      enabled: settings.enableSpatialAudio && settings.voiceEnabled,
      volume: settings.speechVolume,
    });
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
      } else {
        setHistory({ detections: [], alerts: [], navigations: [] });
      }
    });
    return () => unsub();
  }, [fetchHistory]);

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
      if (!frame) return;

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
        const { detections: fused, alertCandidates } =
          trackerRef.current.ingestCloudDetections(
            payload.objects,
            frame.frameWidth,
            frame.frameHeight,
          );

        setDetections(fused);
        detectionsRef.current = fused;

        if (alertCandidates.length > 0) {
          const top = alertCandidates[0];
          spatialAudioRef.current.playDirectionalCue(top.direction, top.severity);
          speak(top.message, top.priority, top.source);
        } else if (announceSummary) {
          if (fused.length === 0) {
            speak('No distinct obstacles or objects detected clearly.', 6, 'detection', true);
          } else {
            const topThree = fused
              .slice(0, 3)
              .map(
                (d) =>
                  `${d.dominantColor ? `${d.dominantColor} ` : ''}${d.objectName} ${d.direction === 'ahead' ? 'ahead' : `on your ${d.direction}`}`,
              )
              .join(', ');
            speak(`Precision scan detected: ${topThree}.`, 6, 'detection', true);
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
      speak(
        'Smart Assist started. Loading object detection.',
        4,
        'command',
        true,
      );

      await loadObjectDetector();
      setIsModelLoading(false);
      speak('Object detection is active.', 6, 'command');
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
      speak('Smart Assist stopped.', 4, 'command', true);
    } else {
      void startCamera();
    }
  }, [speak, startCamera, stopCamera]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      voiceEngineRef.current.stopAll();
    };
  }, []);

  // --- Module 2, 5, 6, 7: Detailed Multimodal Scene Understanding ---
  const describeScene = useCallback(
    async (
      focusMode: 'general' | 'person' | 'object' | 'front' | 'left' | 'right' = 'general',
    ) => {
      const frame = captureCurrentFrame();
      if (!frame) {
        speak(
          'Camera is not active. Start Smart Assist or upload a photo first.',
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
            `${d.dominantColor ? `${d.dominantColor} ` : ''}${d.objectName} (${d.direction}, ${d.distanceLabel}, ${Math.round(d.confidence * 100)}%)`,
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
          }),
        });

        const payload = (await res.json()) as SceneAnalysisResult & { error?: string };
        if (!res.ok) {
          throw new Error(payload.error || 'Scene analysis failed.');
        }

        setSceneResult(payload);

        if (payload.priorityAlert) {
          spatialAudioRef.current.playDirectionalCue('ahead', 'critical');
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

  // --- Module 8: Focused Signboard & Bus Route OCR ---
  const readSignboard = useCallback(async () => {
    const frame = captureCurrentFrame();
    if (!frame) {
      speak(
        'Camera is not active. Start Smart Assist or upload a photo first.',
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

  // --- Real-Time Edge Detection Loop (MobileNetV2 + NMS + Tracker + Spatial Audio) ---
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
          );

          setDetections(tracked);

          if (alertCandidates.length > 0) {
            const topAlert = alertCandidates[0];
            spatialAudioRef.current.playDirectionalCue(
              topAlert.direction,
              topAlert.severity,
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
              dominantColor: d.dominantColor,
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

  // --- Hybrid Edge + Cloud Precision Loop (periodic Gemini 2D box fusion when online) ---
  useEffect(() => {
    if (!isRunning || settings.processingMode !== 'hybrid' || !isOnline) return;

    // Trigger an initial Cloud precision scan shortly after webcam starts, then every 4.2s
    const initialTimer = window.setTimeout(() => {
      if (isRunningRef.current) {
        void runCloudPrecisionScan(false);
      }
    }, 1400);

    const intervalId = window.setInterval(() => {
      if (isRunningRef.current && settingsRef.current.processingMode === 'hybrid' && isOnlineRef.current) {
        void runCloudPrecisionScan(false);
      }
    }, 4200);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [isOnline, isRunning, runCloudPrecisionScan, settings.processingMode]);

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

  // --- Uploaded Static Photo Analysis (runs Edge COCO-SSD + Cloud 2D Precision Fusion + Scene Description) ---
  const handleUploadImage = useCallback(
    async (file: File) => {
      stopCamera();
      setAiError(null);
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

          // 1. Run Edge MobileNetV2 COCO-SSD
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
          );
          setDetections(tracked);
          detectionsRef.current = tracked;

          // 2. Immediately fuse Cloud 2D Precision boxes + detailed Scene Understanding in parallel when online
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

  // --- Module 10: Voice Command Execution ---
  const executeVoiceCommand = useCallback(
    async (transcript: string) => {
      const trimmed = transcript.trim();
      if (!trimmed) return;

      setCommandFeedback(`Heard: "${trimmed}"`);
      try {
        const res = await fetch('/api/voice-command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ transcript: trimmed }),
        });
        const result = (await res.json()) as VoiceCommandResult & { error?: string };
        if (!res.ok) {
          throw new Error(result.error || 'Could not process voice command.');
        }

        setCommandFeedback(result.spokenResponse);

        switch (result.intent) {
          case 'start':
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
          case 'describe_scene':
            speak(result.spokenResponse, 5, 'command', true);
            await describeScene('general');
            break;
          case 'check_front':
            if (detectionsRef.current.some((d) => d.direction === 'ahead')) {
              const frontItems = detectionsRef.current
                .filter((d) => d.direction === 'ahead')
                .slice(0, 3)
                .map(
                  (d) =>
                    `${d.dominantColor ? `${d.dominantColor} ` : ''}${d.objectName} (${d.proximity.toLowerCase()})`,
                )
                .join(', ');
              speak(`In front of you: ${frontItems}.`, 5, 'command', true);
            } else {
              await describeScene('front');
            }
            break;
          case 'check_left':
            if (detectionsRef.current.some((d) => d.direction === 'left')) {
              const leftItems = detectionsRef.current
                .filter((d) => d.direction === 'left')
                .slice(0, 3)
                .map(
                  (d) =>
                    `${d.dominantColor ? `${d.dominantColor} ` : ''}${d.objectName} (${d.proximity.toLowerCase()})`,
                )
                .join(', ');
              speak(`On your left: ${leftItems}.`, 5, 'command', true);
            } else {
              await describeScene('left');
            }
            break;
          case 'check_right':
            if (detectionsRef.current.some((d) => d.direction === 'right')) {
              const rightItems = detectionsRef.current
                .filter((d) => d.direction === 'right')
                .slice(0, 3)
                .map(
                  (d) =>
                    `${d.dominantColor ? `${d.dominantColor} ` : ''}${d.objectName} (${d.proximity.toLowerCase()})`,
                )
                .join(', ');
              speak(`On your right: ${rightItems}.`, 5, 'command', true);
            } else {
              await describeScene('right');
            }
            break;
          case 'read_sign':
            speak(result.spokenResponse, 5, 'command', true);
            await readSignboard();
            break;
          case 'identify_person':
            speak(result.spokenResponse, 5, 'command', true);
            await describeScene('person');
            break;
          case 'describe_object':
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
                'No home address is saved yet. Open Settings to save your home address first.',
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
    [describeScene, homeAddress, readSignboard, speak, startCamera, stopCamera],
  );

  const executeVoiceCommandRef = useRef(executeVoiceCommand);
  useEffect(() => {
    executeVoiceCommandRef.current = executeVoiceCommand;
  }, [executeVoiceCommand]);

  const handleToggleVoiceCommand = useCallback(() => {
    if (!speechControllerRef.current) {
      speechControllerRef.current = createSpeechRecognitionController({
        onTranscript: (text) => {
          void executeVoiceCommandRef.current(text);
        },
        onListeningChange: (listening) => setIsListening(listening),
        onError: (msg) => {
          setCommandFeedback(msg);
          speak(msg, 5, 'command', true);
        },
      });
    }
    speechControllerRef.current.start();
  }, [speak]);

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
                ['vision', 'Live Vision'],
                ['navigation', 'Navigation'],
                ['history', 'History'],
                ['settings', 'Settings'],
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
                Sign out
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                disabled={authBusy}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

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
                  Walking to {activeRoute.destinationName} · {activeRoute.totalDistanceText}
                </p>
                {activeRoute.steps[activeRoute.currentStepIndex] && (
                  <p className="text-xs text-slate-700 dark:text-slate-300 truncate">
                    Next: {activeRoute.steps[activeRoute.currentStepIndex].instruction}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('navigation')}
              className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Route
            </button>
          </div>
        )}

        {/* LIVE VISION WORKSPACE (kept mounted while navigating so camera AI keeps analyzing) */}
        <div className={activeView === 'vision' ? 'block' : 'hidden'}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 7 Cols: Webcam Feed + Scene Understanding + OCR */}
            <div className="lg:col-span-7 space-y-6">
              <WebcamStage
                videoRef={videoRef}
                isRunning={isRunning}
                isModelLoading={isModelLoading}
                isPrecisionScanning={isPrecisionScanning}
                isDescribing={isDescribing}
                isReadingText={isReadingText}
                isListening={isListening}
                voiceEnabled={settings.voiceEnabled}
                isOnline={isOnline}
                processingMode={settings.processingMode}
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
                    speak('No previous announcement to repeat yet.', 4, 'command', true);
                  }
                }}
                onPrecisionScan={() => void runCloudPrecisionScan(true)}
                onDescribeScene={() => void describeScene('general')}
                onReadSignboard={() => void readSignboard()}
                onToggleVoiceCommand={handleToggleVoiceCommand}
                onUploadImage={(file) => void handleUploadImage(file)}
                onClearUploadedImage={() => {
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

              {/* Detailed Scene Understanding, People & OCR Panel */}
              <section
                aria-label="Detailed scene understanding and text recognition"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3.5">
                  <div className="flex items-center gap-2">
                    <Eye className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Scene Understanding &amp; Text Reader
                    </h2>
                  </div>
                  {sceneResult && (
                    <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                      Pathway:{' '}
                      <strong className="font-semibold text-slate-800 dark:text-slate-200 capitalize">
                        {sceneResult.pathwayStatus.replace('_', ' ')}
                      </strong>
                      {' · '}
                      {sceneResult.peopleCount}{' '}
                      {sceneResult.peopleCount === 1 ? 'person' : 'people'}
                    </span>
                  )}
                </div>

                {!sceneResult && !ocrResult ? (
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Select <strong className="text-slate-900 dark:text-slate-100">Precision Scan</strong> (key <kbd className="font-mono-tabular">P</kbd>) to refine object bounding boxes, <strong className="text-slate-900 dark:text-slate-100">Describe Scene</strong> (key <kbd className="font-mono-tabular">D</kbd>) for full spoken surroundings analysis, or <strong className="text-slate-900 dark:text-slate-100">Read Signboard</strong> (key <kbd className="font-mono-tabular">T</kbd>) to read visible signs and bus numbers.
                  </p>
                ) : (
                  <div className="space-y-4">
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

            {/* Right 5 Cols: Voice Command Bar + Live Detections Table + Recent Voice Alerts */}
            <div className="lg:col-span-5 space-y-6">
              <section
                aria-label="Voice and text command input"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Voice &amp; Quick Commands
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {speechSupported ? 'Mic or type' : 'Text input mode'}
                  </span>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!commandInput.trim()) return;
                    const cmd = commandInput;
                    setCommandInput('');
                    void executeVoiceCommand(cmd);
                  }}
                  className="flex gap-2"
                >
                  <label htmlFor="voice-command-input" className="sr-only">
                    Type a Smart Assist command
                  </label>
                  <input
                    id="voice-command-input"
                    type="text"
                    value={commandInput}
                    onChange={(e) => setCommandInput(e.target.value)}
                    placeholder='Try "What is in front of me?" or "Find the nearest hospital"'
                    className="flex-1 min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    aria-label="Run command"
                    className="inline-flex min-h-[42px] min-w-[44px] items-center justify-center rounded-lg bg-blue-600 px-3.5 text-white hover:bg-blue-500 transition-colors shrink-0 cursor-pointer"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                  </button>
                </form>
                {commandFeedback && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {commandFeedback}
                  </p>
                )}
              </section>

              {/* Current Live Object Detections Table */}
              <section
                aria-label="Current detected objects"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
              >
                <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Live Tracked Objects
                  </h2>
                  <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                    {detections.length} active
                  </span>
                </div>

                {detections.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    {isRunning
                      ? 'Scanning live camera feed. Detected objects with direction, colour, and proximity will appear here.'
                      : 'Start Smart Assist or analyze a photo to see Hybrid Edge + Cloud object tracking.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-2.5 px-4 font-medium">Object</th>
                          <th className="py-2.5 px-2 font-medium">Zone</th>
                          <th className="py-2.5 px-2 font-medium">Proximity</th>
                          <th className="py-2.5 px-4 font-medium text-right">Conf.</th>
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
                                {det.dominantColor ? `${det.dominantColor} ` : ''}
                                {det.objectName}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {det.source === 'fused'
                                  ? 'Edge + Cloud'
                                  : det.source === 'cloud'
                                    ? 'Cloud Precision'
                                    : 'Edge Local'}
                                {det.isApproaching ? ' · Approaching' : ''}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 capitalize text-slate-700 dark:text-slate-300">
                              {det.direction}
                            </td>
                            <td className="py-2.5 px-2 text-slate-700 dark:text-slate-300">
                              {det.distanceLabel}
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
                    Recent Voice Alerts
                  </h2>
                  <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                    {recentAlerts.length} logged
                  </span>
                </div>

                {recentAlerts.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Automatic voice warnings, object announcements, and navigation cues appear here as they are spoken.
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[290px] overflow-y-auto">
                    {recentAlerts.slice(0, 15).map((alert) => (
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

        {/* NAVIGATION TAB (kept mounted with CSS hidden so active map, GPS, and polylines persist across tab switches) */}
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

        {/* HISTORY TAB */}
        {activeView === 'history' && (
          <HistoryPanel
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
            homeAddress={homeAddress}
            onSaveHomeAddress={handleSaveHomeAddress}
            isDarkTheme={isDarkTheme}
            onToggleTheme={() => setIsDarkTheme((prev) => !prev)}
            isAuthenticated={Boolean(user)}
          />
        )}
      </main>

      {/* Quiet Accessible Safety Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-4 px-4 sm:px-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="mx-auto max-w-[1440px] flex flex-wrap items-center justify-between gap-3">
          <span>
            Smart Assist is an assistive prototype and does not replace a white cane, guide dog, or human assistance.
          </span>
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
