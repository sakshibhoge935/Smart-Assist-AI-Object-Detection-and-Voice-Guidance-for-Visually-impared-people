import React, { useEffect, useRef, useState } from 'react';
import {
  Banknote,
  Camera,
  CameraOff,
  Crosshair,
  Eye,
  FileText,
  ImageUp,
  Mic,
  MicOff,
  Pill,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  ProcessingMode,
  SupportedLanguage,
  TrackedDetection,
} from '../types/smartAssist.ts';
import {
  getTranslations,
  translateObjectName,
  translateProximity,
} from '../i18n/translations.ts';

interface WebcamStageProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isRunning: boolean;
  isModelLoading: boolean;
  isPrecisionScanning: boolean;
  isDescribing: boolean;
  isReadingText: boolean;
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
  onStartStop: () => void;
  onToggleVoice: () => void;
  onRepeatLast: () => void;
  onPrecisionScan: () => void;
  onDescribeScene: () => void;
  onReadSignboard: () => void;
  onIdentifyMedicine: () => void;
  onIdentifyCurrency: () => void;
  onToggleVoiceCommand: () => void;
  onUploadImage: (file: File) => void;
  onClearUploadedImage: () => void;
}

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
  onStartStop,
  onToggleVoice,
  onRepeatLast,
  onPrecisionScan,
  onDescribeScene,
  onReadSignboard,
  onIdentifyMedicine,
  onIdentifyCurrency,
  onToggleVoiceCommand,
  onUploadImage,
  onClearUploadedImage,
}: WebcamStageProps) {
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadedImgRef = useRef<HTMLImageElement | null>(null);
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

      const strokeColor = HAZARD_STROKE[det.hazardLevel];

      // 1. Subtle inner translucent border
      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.globalAlpha = det.hazardLevel === 'critical' ? 0.85 : 0.45;
      ctx.lineWidth = Math.max(1.5, 1.5 * scaleFactor);
      ctx.strokeRect(x, y, w, h);

      // Soft tint fill only for critical/warning hazards
      if (det.hazardLevel === 'critical' || det.hazardLevel === 'warning') {
        ctx.fillStyle = strokeColor;
        ctx.globalAlpha = det.hazardLevel === 'critical' ? 0.12 : 0.06;
        ctx.fillRect(x, y, w, h);
      }
      ctx.restore();

      // 2. Crisp corner-bracket reticle for neat precision framing
      const cornerLen = Math.max(
        10 * scaleFactor,
        Math.min(24 * scaleFactor, w * 0.24, h * 0.24),
      );
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = Math.max(2.5, (det.hazardLevel === 'critical' ? 3.5 : 2.8) * scaleFactor);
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
      const label = `${capitalized} ${confPct}% · ${distShort}${approachTag}`;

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
  }, [detections, isRunning, language, mediaDims, t.movingCloser, uploadedImageUrl, videoRef]);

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
          disabled={isPrecisionScanning || (!isRunning && !uploadedImageUrl)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-blue-500/40 bg-blue-500/10 px-3.5 py-2 text-sm font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-500/20 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Crosshair className="h-4 w-4" aria-hidden="true" />
          {isPrecisionScanning ? t.scanning : t.precisionScan}
        </button>

        <button
          type="button"
          onClick={onDescribeScene}
          disabled={isDescribing || (!isRunning && !uploadedImageUrl)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Eye className="h-4 w-4" aria-hidden="true" />
          {isDescribing ? t.analyzing : t.describeScene}
        </button>

        <button
          type="button"
          onClick={onReadSignboard}
          disabled={isReadingText || (!isRunning && !uploadedImageUrl)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
          {isReadingText ? t.reading : t.readText}
        </button>

        <button
          type="button"
          onClick={onIdentifyMedicine}
          disabled={isScanningMedicine || (!isRunning && !uploadedImageUrl)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Pill className="h-4 w-4" aria-hidden="true" />
          {isScanningMedicine ? t.scanning : t.medicine}
        </button>

        <button
          type="button"
          onClick={onIdentifyCurrency}
          disabled={isScanningCurrency || (!isRunning && !uploadedImageUrl)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Banknote className="h-4 w-4" aria-hidden="true" />
          {isScanningCurrency ? t.counting : t.currency}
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
    </section>
  );
}
