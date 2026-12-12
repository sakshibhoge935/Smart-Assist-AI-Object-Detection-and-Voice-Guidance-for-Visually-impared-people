import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  BookOpenText,
  Camera,
  CameraOff,
  CheckCircle2,
  Crosshair,
  Eye,
  FileText,
  Flashlight,
  ImageUp,
  Mic,
  MicOff,
  Pill,
  Play,
  Radar,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ActiveFeatureMode,
  FinderRadarLock,
  LightLevelReading,
  ProcessingMode,
  SupportedLanguage,
  TrackedDetection,
} from '../types/smartAssist.ts';
import {
  getTranslations,
  translateObjectName,
  translateProximity,
} from '../i18n/translations.ts';
import { matchesFindTarget } from '../vision/lightMeter.ts';

interface WebcamStageProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isRunning: boolean;
  isModelLoading: boolean;
  isPrecisionScanning: boolean;
  isDescribing: boolean;
  isReadingText: boolean;
  isReadingDocument: boolean;
  isScanningMedicine: boolean;
  isScanningCurrency: boolean;
  isListening: boolean;
  voiceEnabled: boolean;
  isOnline: boolean;
  processingMode: ProcessingMode;
  language: SupportedLanguage;
  cameraError: string | null;
  detections: TrackedDetection[];
  uploadedImageUrl: string | null;
  lightReading: LightLevelReading | null;
  screenTorchOn: boolean;
  findTargetObject: string | null;
  finderLock: FinderRadarLock | null;
  isDeepFinding: boolean;
  finderStatusText: string | null;
  finderSonarEnabled: boolean;
  finderAutoScanEnabled: boolean;
  activeFeature: ActiveFeatureMode;
  onReturnToLiveDetection: () => void;
  onStartStop: () => void;
  onToggleVoice: () => void;
  onRepeatLast: () => void;
  onPrecisionScan: () => void;
  onDescribeScene: () => void;
  onReadSignboard: () => void;
  onReadDocument: () => void;
  onIdentifyMedicine: () => void;
  onIdentifyCurrency: () => void;
  onToggleScreenTorch: () => void;
  onCheckLighting: () => void;
  onSetFindTarget: (target: string | null) => void;
  onRunDeepObjectFind: () => void;
  onToggleFinderSonar: () => void;
  onToggleFinderAutoScan: () => void;
  onConfirmObjectFound: () => void;
  onToggleVoiceCommand: () => void;
  onUploadImage: (file: File) => void;
  onClearUploadedImage: () => void;
}

const QUICK_FIND_ITEMS = [
  'Keys',
  'Phone',
  'Bottle',
  'Glasses',
  'Wallet',
  'Bag',
  'Chair',
  'Door',
  'Medicine',
  'Cup',
];

const ACTIVE_FEATURE_LABELS: Record<ActiveFeatureMode, string> = {
  live_detection: 'Live Obstacle Detection',
  find_object: 'Find My Object Radar',
  precision_scan: 'Cloud Precision Scan',
  describe_scene: 'Describe Scene',
  read_sign: 'Signboard & Text OCR',
  read_document: 'Document & Product Reader',
  medicine: 'Medicine Recognition',
  currency: 'Currency Counter',
  visual_qa: 'Visual Q&A',
  navigation: 'Walking Navigation',
};

const HAZARD_STROKE: Record<TrackedDetection['hazardLevel'], string> = {
  critical: '#ef4444',
  warning: '#f59e0b',
  caution: '#eab308',
  normal: '#38bdf8',
};

interface LabelRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function rectsOverlap(a: LabelRect, b: LabelRect): boolean {
  return !(a.x2 <= b.x1 || a.x1 >= b.x2 || a.y2 <= b.y1 || a.y1 >= b.y2);
}

export function WebcamStage({
  videoRef,
  isRunning,
  isModelLoading,
  isPrecisionScanning,
  isDescribing,
  isReadingText,
  isReadingDocument,
  isScanningMedicine,
  isScanningCurrency,
  isListening,
  voiceEnabled,
  isOnline,
  processingMode,
  language,
  cameraError,
  detections,
  uploadedImageUrl,
  lightReading,
  screenTorchOn,
  findTargetObject,
  finderLock,
  isDeepFinding,
  finderStatusText,
  finderSonarEnabled,
  finderAutoScanEnabled,
  activeFeature,
  onReturnToLiveDetection,
  onStartStop,
  onToggleVoice,
  onRepeatLast,
  onPrecisionScan,
  onDescribeScene,
  onReadSignboard,
  onReadDocument,
  onIdentifyMedicine,
  onIdentifyCurrency,
  onToggleScreenTorch,
  onCheckLighting,
  onSetFindTarget,
  onRunDeepObjectFind,
  onToggleFinderSonar,
  onToggleFinderAutoScan,
  onConfirmObjectFound,
  onToggleVoiceCommand,
  onUploadImage,
  onClearUploadedImage,
}: WebcamStageProps) {
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadedImgRef = useRef<HTMLImageElement | null>(null);
  const [findDraft, setFindDraft] = useState('');
  const [mediaDims, setMediaDims] = useState<{ width: number; height: number }>({
    width: 640,
    height: 480,
  });
  const t = getTranslations(language);

  // Keep canvas coordinate dimensions synced with video metadata changes
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const syncVideoDims = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        setMediaDims({ width: video.videoWidth, height: video.videoHeight });
      }
    };
    video.addEventListener('loadedmetadata', syncVideoDims);
    video.addEventListener('resize', syncVideoDims);
    syncVideoDims();
    return () => {
      video.removeEventListener('loadedmetadata', syncVideoDims);
      video.removeEventListener('resize', syncVideoDims);
    };
  }, [isRunning, videoRef]);

  // Draw crisp, neat corner-bracket bounding boxes with anti-collision label placement
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const video = videoRef.current;
    const img = uploadedImgRef.current;

    let sourceW = mediaDims.width;
    let sourceH = mediaDims.height;

    if (uploadedImageUrl && img && img.naturalWidth > 0) {
      sourceW = img.naturalWidth;
      sourceH = img.naturalHeight;
    } else if (!uploadedImageUrl && video && video.videoWidth > 0) {
      sourceW = video.videoWidth;
      sourceH = video.videoHeight;
    }

    if (canvas.width !== sourceW || canvas.height !== sourceH) {
      canvas.width = sourceW;
      canvas.height = sourceH;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!isRunning && !uploadedImageUrl) return;

    // Scale stroke and typography smoothly to frame resolution so boxes look neat on any webcam or photo
    const scaleFactor = Math.max(0.85, Math.min(2.2, sourceW / 760));
    const fontSize = Math.round(13 * scaleFactor);
    const labelHeight = Math.round(24 * scaleFactor);
    const padX = Math.round(8 * scaleFactor);
    const placedLabels: LabelRect[] = [];

    for (const det of detections) {
      const [rawX, rawY, rawW, rawH] = det.bbox;
      const x = Math.max(1, Math.min(sourceW - 4, rawX));
      const y = Math.max(1, Math.min(sourceH - 4, rawY));
      const w = Math.max(4, Math.min(sourceW - x - 1, rawW));
      const h = Math.max(4, Math.min(sourceH - y - 1, rawH));

      const isFindMatch = matchesFindTarget(det.objectName, findTargetObject);
      const strokeColor = isFindMatch ? '#10b981' : HAZARD_STROKE[det.hazardLevel];

      // 1. Subtle inner translucent border
      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.globalAlpha = isFindMatch ? 0.95 : det.hazardLevel === 'critical' ? 0.85 : 0.45;
      ctx.lineWidth = Math.max(1.5, (isFindMatch ? 2.5 : 1.5) * scaleFactor);
      ctx.strokeRect(x, y, w, h);

      // Soft tint fill for matched finder targets or critical/warning hazards
      if (isFindMatch || det.hazardLevel === 'critical' || det.hazardLevel === 'warning') {
        ctx.fillStyle = strokeColor;
        ctx.globalAlpha = isFindMatch ? 0.16 : det.hazardLevel === 'critical' ? 0.12 : 0.06;
        ctx.fillRect(x, y, w, h);
      }
      ctx.restore();

      // 2. Crisp corner-bracket reticle for neat precision framing
      const cornerLen = Math.max(
        10 * scaleFactor,
        Math.min(24 * scaleFactor, w * 0.24, h * 0.24),
      );
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = Math.max(
        2.5,
        (isFindMatch ? 4.2 : det.hazardLevel === 'critical' ? 3.5 : 2.8) * scaleFactor,
      );
      ctx.lineCap = 'square';

      ctx.beginPath();
      // Top-left
      ctx.moveTo(x, y + cornerLen);
      ctx.lineTo(x, y);
      ctx.lineTo(x + cornerLen, y);
      // Top-right
      ctx.moveTo(x + w - cornerLen, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w, y + cornerLen);
      // Bottom-left
      ctx.moveTo(x, y + h - cornerLen);
      ctx.lineTo(x, y + h);
      ctx.lineTo(x + cornerLen, y + h);
      // Bottom-right
      ctx.moveTo(x + w - cornerLen, y + h);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x + w, y + h - cornerLen);
      ctx.stroke();

      // 3. Concise, anti-collision localized label tag (never attaches skin/object colour prefixes)
      const localizedName = translateObjectName(det.objectName, language);
      const capitalized = localizedName.replace(/^[a-z]/, (c) => c.toUpperCase());
      const confPct = Math.round(det.confidence * 100);
      const distShort =
        det.metricReliable && det.approxMeters !== null
          ? `~${det.approxMeters}m`
          : translateProximity(det.proximity, language);
      const approachTag = det.isApproaching ? ` · ${t.movingCloser}` : '';
      const targetPrefix = isFindMatch ? 'TARGET · ' : '';
      const label = `${targetPrefix}${capitalized} ${confPct}% · ${distShort}${approachTag}`;

      ctx.font = `600 ${fontSize}px "Public Sans", system-ui, sans-serif`;
      const textWidth = ctx.measureText(label).width;
      const boxW = Math.min(sourceW - 6, textWidth + padX * 2 + 5 * scaleFactor);

      const labelX = Math.max(3, Math.min(x, sourceW - boxW - 3));
      let labelY = y >= labelHeight + 4 ? y - labelHeight - 3 : y + 4;

      // Shift vertically if colliding with an already placed label
      let candidateRect: LabelRect = {
        x1: labelX,
        y1: labelY,
        x2: labelX + boxW,
        y2: labelY + labelHeight,
      };
      let attempts = 0;
      while (
        attempts < 5 &&
        placedLabels.some((r) => rectsOverlap(r, candidateRect))
      ) {
        labelY += labelHeight + 3;
        if (labelY + labelHeight > sourceH - 4) {
          labelY = Math.max(3, y - (attempts + 2) * (labelHeight + 3));
        }
        candidateRect = {
          x1: labelX,
          y1: labelY,
          x2: labelX + boxW,
          y2: labelY + labelHeight,
        };
        attempts++;
      }
      placedLabels.push(candidateRect);

      // Rounded label backdrop
      const radius = Math.round(4 * scaleFactor);
      ctx.fillStyle = 'rgba(9, 13, 22, 0.88)';
      ctx.beginPath();
      ctx.roundRect(labelX, labelY, boxW, labelHeight, radius);
      ctx.fill();

      // Thin accent left indicator inside label
      ctx.fillStyle = strokeColor;
      ctx.fillRect(labelX, labelY + 2, Math.max(3, 3.5 * scaleFactor), labelHeight - 4);

      ctx.fillStyle = '#f8fafc';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, labelX + padX + 3 * scaleFactor, labelY + labelHeight / 2);
    }

    // 4. Precision Find My Object Radar Overlay: Center aiming reticle + target vector + AI Finder box
    if (findTargetObject) {
      const midX = sourceW / 2;
      const midY = sourceH / 2;
      const crossR = Math.round(18 * scaleFactor);

      ctx.save();
      ctx.strokeStyle = finderLock?.isCentered
        ? 'rgba(16, 185, 129, 0.9)'
        : 'rgba(248, 250, 252, 0.45)';
      ctx.lineWidth = Math.max(1.5, 1.8 * scaleFactor);
      ctx.beginPath();
      ctx.arc(midX, midY, crossR, 0, Math.PI * 2);
      ctx.moveTo(midX - crossR - 8 * scaleFactor, midY);
      ctx.lineTo(midX - crossR * 0.4, midY);
      ctx.moveTo(midX + crossR * 0.4, midY);
      ctx.lineTo(midX + crossR + 8 * scaleFactor, midY);
      ctx.moveTo(midX, midY - crossR - 8 * scaleFactor);
      ctx.lineTo(midX, midY - crossR * 0.4);
      ctx.moveTo(midX, midY + crossR * 0.4);
      ctx.lineTo(midX, midY + crossR + 8 * scaleFactor);
      ctx.stroke();

      if (finderLock && finderLock.box2dNorm) {
        const [ymin, xmin, ymax, xmax] = finderLock.box2dNorm;
        const tx = Math.max(2, Math.round((xmin / 1000) * sourceW));
        const ty = Math.max(2, Math.round((ymin / 1000) * sourceH));
        const tw = Math.max(10, Math.round(((xmax - xmin) / 1000) * sourceW));
        const th = Math.max(10, Math.round(((ymax - ymin) / 1000) * sourceH));
        const tCenterX = tx + tw / 2;
        const tCenterY = ty + th / 2;

        // Dashed vector line from viewport center to locked target center
        ctx.setLineDash([6 * scaleFactor, 5 * scaleFactor]);
        ctx.strokeStyle = finderLock.isCentered ? '#10b981' : '#34d399';
        ctx.lineWidth = Math.max(2, 2.2 * scaleFactor);
        ctx.beginPath();
        ctx.moveTo(midX, midY);
        ctx.lineTo(tCenterX, tCenterY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Center target dot
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(tCenterX, tCenterY, Math.max(4, 5 * scaleFactor), 0, Math.PI * 2);
        ctx.fill();

        // If target was located by AI Deep Finder (not already drawn by edge detector), draw its dedicated lock box!
        if (finderLock.source === 'ai_finder') {
          ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
          ctx.fillRect(tx, ty, tw, th);

          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = Math.max(2.5, 3.2 * scaleFactor);
          ctx.strokeRect(tx, ty, tw, th);

          // Crisp corner accents
          const cLen = Math.max(12 * scaleFactor, Math.min(26 * scaleFactor, tw * 0.28, th * 0.28));
          ctx.lineWidth = Math.max(3.5, 4.4 * scaleFactor);
          ctx.strokeStyle = '#34d399';
          ctx.beginPath();
          ctx.moveTo(tx, ty + cLen);
          ctx.lineTo(tx, ty);
          ctx.lineTo(tx + cLen, ty);
          ctx.moveTo(tx + tw - cLen, ty);
          ctx.lineTo(tx + tw, ty);
          ctx.lineTo(tx + tw, ty + cLen);
          ctx.moveTo(tx, ty + th - cLen);
          ctx.lineTo(tx, ty + th);
          ctx.lineTo(tx + cLen, ty + th);
          ctx.moveTo(tx + tw - cLen, ty + th);
          ctx.lineTo(tx + tw, ty + th);
          ctx.lineTo(tx + tw, ty + th - cLen);
          ctx.stroke();

          // AI Lock Label Pill
          const lockLabel = `AI TARGET · ${finderLock.matchedLabel.toUpperCase()} (${Math.round(finderLock.confidence * 100)}%)`;
          ctx.font = `700 ${fontSize}px "Public Sans", system-ui, sans-serif`;
          const lw = Math.min(sourceW - 10, ctx.measureText(lockLabel).width + padX * 2);
          const lx = Math.max(4, Math.min(tx, sourceW - lw - 4));
          const ly = ty >= labelHeight + 6 ? ty - labelHeight - 4 : ty + 4;
          ctx.fillStyle = '#065f46';
          ctx.beginPath();
          ctx.roundRect(lx, ly, lw, labelHeight, Math.round(4 * scaleFactor));
          ctx.fill();
          ctx.fillStyle = '#ecfdf5';
          ctx.textBaseline = 'middle';
          ctx.fillText(lockLabel, lx + padX, ly + labelHeight / 2);
        }
      }
      ctx.restore();
    }
  }, [
    detections,
    findTargetObject,
    finderLock,
    isRunning,
    language,
    mediaDims,
    t.movingCloser,
    uploadedImageUrl,
    videoRef,
  ]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadImage(file);
      e.target.value = '';
    }
  };

  const routerStatusText =
    processingMode === 'edge_only' || !isOnline ? t.edgeLocal : t.hybridMode;

  return (
    <section
      aria-label="Live camera detection viewport"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
    >
      {/* Video / Image Viewport with 1:1 Pixel-Aligned Canvas Wrapper */}
      <div className="relative aspect-[16/10] w-full bg-slate-950 overflow-hidden flex items-center justify-center">
        <div
          className={`relative inline-flex items-center justify-center max-h-full max-w-full ${
            isRunning || uploadedImageUrl ? 'flex' : 'hidden'
          }`}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            aria-label="Live webcam feed"
            className={`max-h-[480px] max-w-full w-auto h-auto block ${
              uploadedImageUrl || !isRunning ? 'hidden' : 'block'
            }`}
          />

          {uploadedImageUrl && (
            <img
              ref={uploadedImgRef}
              src={uploadedImageUrl}
              alt="Uploaded frame for assistive analysis"
              referrerPolicy="no-referrer"
              onLoad={(e) => {
                const target = e.currentTarget;
                if (target.naturalWidth > 0 && target.naturalHeight > 0) {
                  setMediaDims({
                    width: target.naturalWidth,
                    height: target.naturalHeight,
                  });
                }
              }}
              className="max-h-[480px] max-w-full w-auto h-auto block"
            />
          )}

          {/* 1:1 overlay locked directly to the rendered video/image rectangle */}
          <canvas
            ref={overlayCanvasRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full"
          />
        </div>

        {/* Idle / Camera Unavailable State */}
        {!isRunning && !uploadedImageUrl && (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center bg-slate-950">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-300">
              {cameraError ? (
                <CameraOff className="h-7 w-7 text-amber-400" aria-hidden="true" />
              ) : (
                <Camera className="h-7 w-7 text-blue-400" aria-hidden="true" />
              )}
            </div>
            <h2 className="text-lg font-semibold text-white">
              {cameraError ? t.webcamUnavailable : t.cameraStandby}
            </h2>
            <p className="mt-2 max-w-md text-sm text-slate-300 leading-relaxed">
              {cameraError ? cameraError : t.cameraStandbyDesc}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onStartStop}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                {t.startSmartAssist}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ImageUp className="h-4 w-4" aria-hidden="true" />
                {t.analyzePhoto}
              </button>
            </div>
          </div>
        )}

        {/* Measured Bottom Scrim Overlay when active */}
        {(isRunning || uploadedImageUrl) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-4 py-2.5 flex items-center justify-between gap-4 text-xs text-slate-100">
            <div className="flex items-center gap-2 min-w-0 truncate">
              <span className="font-medium">
                {uploadedImageUrl
                  ? t.photoAnalysis
                  : isModelLoading
                    ? t.loadingDetector
                    : routerStatusText}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {detections.length}{' '}
                {detections.length === 1 ? t.objectsSingular : t.objectsPlural}
              </span>
              {lightReading && isRunning && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-mono-tabular ${
                      lightReading.category === 'dark' || lightReading.category === 'dim'
                        ? 'text-amber-300'
                        : 'text-slate-200'
                    }`}
                  >
                    Light: {lightReading.label} ({lightReading.percentage}%)
                  </span>
                </>
              )}
              {isPrecisionScanning && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-blue-300">{t.refiningBoxes}</span>
                </>
              )}
            </div>
            {uploadedImageUrl && (
              <button
                type="button"
                onClick={onClearUploadedImage}
                className="pointer-events-auto rounded-md bg-slate-900/90 border border-slate-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.returnToWebcam}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Hidden File Input for photo testing fallback */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Upload an image frame for assistive vision analysis"
      />

      {/* Active Feature Strip (One Assistive Feature Active at a Time) */}
      {activeFeature !== 'live_detection' && (
        <div className="border-t border-blue-500/30 bg-blue-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs text-slate-900 dark:text-slate-100">
            <span className="font-semibold text-blue-700 dark:text-blue-300">
              Active Feature:
            </span>
            <span className="font-medium">{ACTIVE_FEATURE_LABELS[activeFeature]}</span>
            <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
              · Other background alerts paused so features never overlap
            </span>
          </div>
          <button
            type="button"
            onClick={onReturnToLiveDetection}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-blue-500/50 bg-white dark:bg-slate-900 px-3 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Return to Live Detection
          </button>
        </div>
      )}

      {/* Primary Assistive Control Bar */}
      <div className="border-t border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onStartStop}
          aria-pressed={isRunning}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isRunning
              ? 'bg-red-600 text-white hover:bg-red-500'
              : 'bg-blue-600 text-white hover:bg-blue-500'
          }`}
        >
          {isRunning ? (
            <>
              <Square className="h-4 w-4" aria-hidden="true" />
              {t.stopAssist}
            </>
          ) : (
            <>
              <Play className="h-4 w-4" aria-hidden="true" />
              {t.startAssist}
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleVoice}
          aria-pressed={voiceEnabled}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            voiceEnabled
              ? 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700'
              : 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
          }`}
        >
          {voiceEnabled ? (
            <>
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              {t.voiceOn}
            </>
          ) : (
            <>
              <VolumeX className="h-4 w-4" aria-hidden="true" />
              {t.voiceOff}
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onPrecisionScan}
          aria-pressed={activeFeature === 'precision_scan'}
          disabled={isPrecisionScanning || (!isRunning && !uploadedImageUrl)}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeFeature === 'precision_scan'
              ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-500'
              : 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-500/20'
          }`}
        >
          <Crosshair className="h-4 w-4" aria-hidden="true" />
          {isPrecisionScanning ? t.scanning : t.precisionScan}
        </button>

        <button
          type="button"
          onClick={onDescribeScene}
          aria-pressed={activeFeature === 'describe_scene'}
          disabled={isDescribing || (!isRunning && !uploadedImageUrl)}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeFeature === 'describe_scene'
              ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-500'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Eye className="h-4 w-4" aria-hidden="true" />
          {isDescribing ? t.analyzing : t.describeScene}
        </button>

        <button
          type="button"
          onClick={onReadSignboard}
          aria-pressed={activeFeature === 'read_sign'}
          disabled={isReadingText || (!isRunning && !uploadedImageUrl)}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeFeature === 'read_sign'
              ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-500'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
          {isReadingText ? t.reading : t.readText}
        </button>

        <button
          type="button"
          onClick={onReadDocument}
          aria-pressed={activeFeature === 'read_document'}
          disabled={isReadingDocument || (!isRunning && !uploadedImageUrl)}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeFeature === 'read_document'
              ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-500'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <BookOpenText className="h-4 w-4" aria-hidden="true" />
          {isReadingDocument ? 'Reading...' : 'Read Document / Product'}
        </button>

        <button
          type="button"
          onClick={onIdentifyMedicine}
          aria-pressed={activeFeature === 'medicine'}
          disabled={isScanningMedicine || (!isRunning && !uploadedImageUrl)}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeFeature === 'medicine'
              ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-500'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Pill className="h-4 w-4" aria-hidden="true" />
          {isScanningMedicine ? t.scanning : t.medicine}
        </button>

        <button
          type="button"
          onClick={onIdentifyCurrency}
          aria-pressed={activeFeature === 'currency'}
          disabled={isScanningCurrency || (!isRunning && !uploadedImageUrl)}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeFeature === 'currency'
              ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-500'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Banknote className="h-4 w-4" aria-hidden="true" />
          {isScanningCurrency ? t.counting : t.currency}
        </button>

        <button
          type="button"
          onClick={onCheckLighting}
          disabled={!isRunning && !uploadedImageUrl}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Sun className="h-4 w-4" aria-hidden="true" />
          Check Light
        </button>

        <button
          type="button"
          onClick={onToggleScreenTorch}
          aria-pressed={screenTorchOn}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            screenTorchOn
              ? 'border-amber-500 bg-amber-500/20 text-amber-800 dark:text-amber-200'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Flashlight className="h-4 w-4" aria-hidden="true" />
          {screenTorchOn ? 'Torch On' : 'Screen Torch'}
        </button>

        <button
          type="button"
          onClick={onToggleVoiceCommand}
          aria-pressed={isListening}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isListening
              ? 'border-blue-500 bg-blue-600 text-white hover:bg-blue-500'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          {isListening ? (
            <>
              <MicOff className="h-4 w-4" aria-hidden="true" />
              {t.listening}...
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" aria-hidden="true" />
              {t.voiceCommand}
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onRepeatLast}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {t.repeatLast}
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer ml-auto"
        >
          <ImageUp className="h-4 w-4" aria-hidden="true" />
          {t.testPhoto}
        </button>
      </div>

      {/* Find My Object — Upgraded Directional Radar & Sonar HUD */}
      <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 px-4 py-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Radar
              className={`h-4 w-4 ${
                finderLock
                  ? 'text-emerald-500 animate-pulse'
                  : findTargetObject
                    ? 'text-blue-500 animate-spin'
                    : 'text-emerald-600 dark:text-emerald-400'
              }`}
              aria-hidden="true"
            />
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Find My Object Radar
            </span>
            {findTargetObject && (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                Target: {findTargetObject}
                <button
                  type="button"
                  onClick={() => onSetFindTarget(null)}
                  aria-label="Stop searching for object"
                  className="hover:text-emerald-950 dark:hover:text-white cursor-pointer"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = findDraft.trim();
              if (!clean) return;
              onSetFindTarget(clean);
              setFindDraft('');
            }}
            className="flex items-center gap-1.5"
          >
            <label htmlFor="find-object-input" className="sr-only">
              Find any object in camera view
            </label>
            <input
              id="find-object-input"
              type="text"
              value={findDraft}
              onChange={(e) => setFindDraft(e.target.value)}
              placeholder="Find keys, wallet, glasses, charger..."
              className="w-48 sm:w-60 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
            />
            <button
              type="submit"
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Find
            </button>
          </form>
        </div>

        {/* Active Radar Lock & Directional Guidance HUD */}
        {findTargetObject && (
          <div
            role="status"
            aria-live="polite"
            className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
              finderLock?.isCentered
                ? 'border-emerald-500 bg-emerald-500/12'
                : finderLock
                  ? 'border-emerald-500/50 bg-emerald-500/8'
                  : 'border-blue-500/35 bg-blue-500/5'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                    finderLock?.isCentered
                      ? 'bg-emerald-600 text-white'
                      : finderLock
                        ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border border-emerald-500/40'
                        : 'bg-blue-500/15 text-blue-800 dark:text-blue-200 border border-blue-500/30'
                  }`}
                >
                  {isDeepFinding
                    ? 'Deep AI Scanning...'
                    : finderLock?.isCentered
                      ? 'Locked · Centered'
                      : finderLock
                        ? 'Target Located'
                        : 'Scanning View'}
                </span>
                {finderLock && (
                  <span className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300">
                    {finderLock.source === 'ai_finder' ? 'AI Precision' : 'Live Edge'} ·{' '}
                    {Math.round(finderLock.confidence * 100)}% ·{' '}
                    {finderLock.approxMeters !== null
                      ? `~${finderLock.approxMeters} m`
                      : finderLock.proximity}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={onRunDeepObjectFind}
                  disabled={isDeepFinding || (!isRunning && !uploadedImageUrl)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-500/10 px-2.5 py-1 text-xs font-semibold text-blue-800 dark:text-blue-200 hover:bg-blue-500/20 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  {isDeepFinding ? 'Scanning...' : 'Deep AI Scan'}
                </button>
                <button
                  type="button"
                  onClick={onToggleFinderSonar}
                  aria-pressed={finderSonarEnabled}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    finderSonarEnabled
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {finderSonarEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Sonar {finderSonarEnabled ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={onToggleFinderAutoScan}
                  aria-pressed={finderAutoScanEnabled}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    finderAutoScanEnabled
                      ? 'border-blue-500/50 bg-blue-500/15 text-blue-800 dark:text-blue-200'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Auto-Scan {finderAutoScanEnabled ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={onConfirmObjectFound}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Found It!
                </button>
              </div>
            </div>

            {/* Visual Left · Center · Right Directional Alignment Bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                  Left
                </span>
                <span
                  className={
                    finderLock?.isCentered
                      ? 'font-bold text-emerald-700 dark:text-emerald-300'
                      : ''
                  }
                >
                  Center Aim Zone
                </span>
                <span className="inline-flex items-center gap-1">
                  Right
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </span>
              </div>
              <div className="relative h-3.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                {/* Center target zone highlight */}
                <div
                  className="absolute inset-y-0 left-[41%] w-[18%] bg-emerald-500/25 border-x border-emerald-500/50"
                  aria-hidden="true"
                />
                {finderLock && (
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-950 shadow transition-all duration-200"
                    style={{
                      left: `${Math.max(4, Math.min(96, ((finderLock.panX + 1) / 2) * 100))}%`,
                    }}
                    aria-hidden="true"
                  />
                )}
              </div>
            </div>

            {/* Guidance Text, Closeness Bar & Landmark Clue */}
            {finderLock ? (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                <div className="sm:col-span-8 space-y-1">
                  <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                    {finderLock.horizontalInstruction}
                    {finderLock.verticalInstruction
                      ? ` · ${finderLock.verticalInstruction}`
                      : ''}
                  </p>
                  {finderLock.landmarkHint && (
                    <p className="text-xs text-emerald-900 dark:text-emerald-200">
                      Location clue: {finderLock.landmarkHint}
                    </p>
                  )}
                </div>
                <div className="sm:col-span-4 space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
                    <span>Proximity signal</span>
                    <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-300">
                      {finderLock.closeness >= 0.8
                        ? 'Very Hot'
                        : finderLock.closeness >= 0.55
                          ? 'Warm'
                          : 'Detected'}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all duration-200"
                      style={{ width: `${Math.round(finderLock.closeness * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {finderStatusText ||
                  `Pan the camera slowly left, right, or slightly downward to locate ${findTargetObject}. Tap "Deep AI Scan" anytime for small items like keys, wallet, or glasses.`}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">
            Quick locate:
          </span>
          {QUICK_FIND_ITEMS.map((item) => {
            const active =
              findTargetObject?.toLowerCase() === item.toLowerCase();
            return (
              <button
                key={item}
                type="button"
                onClick={() => onSetFindTarget(active ? null : item)}
                aria-pressed={active}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'border-emerald-500 bg-emerald-600 text-white'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {item}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
