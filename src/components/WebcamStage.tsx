import React, { useEffect, useRef } from 'react';
import {
  Camera,
  CameraOff,
  Eye,
  FileText,
  ImageUp,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { TrackedDetection } from '../types/smartAssist.ts';

interface WebcamStageProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isRunning: boolean;
  isModelLoading: boolean;
  isDescribing: boolean;
  isReadingText: boolean;
  isListening: boolean;
  voiceEnabled: boolean;
  cameraError: string | null;
  detections: TrackedDetection[];
  uploadedImageUrl: string | null;
  onStartStop: () => void;
  onToggleVoice: () => void;
  onRepeatLast: () => void;
  onDescribeScene: () => void;
  onReadSignboard: () => void;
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

export function WebcamStage({
  videoRef,
  isRunning,
  isModelLoading,
  isDescribing,
  isReadingText,
  isListening,
  voiceEnabled,
  cameraError,
  detections,
  uploadedImageUrl,
  onStartStop,
  onToggleVoice,
  onRepeatLast,
  onDescribeScene,
  onReadSignboard,
  onToggleVoiceCommand,
  onUploadImage,
  onClearUploadedImage,
}: WebcamStageProps) {
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadedImgRef = useRef<HTMLImageElement | null>(null);

  // Draw crisp, high-contrast bounding boxes onto the overlay canvas whenever detections update
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const video = videoRef.current;
    const img = uploadedImgRef.current;

    let sourceW = 640;
    let sourceH = 480;
    if (uploadedImageUrl && img && img.naturalWidth > 0) {
      sourceW = img.naturalWidth;
      sourceH = img.naturalHeight;
    } else if (video && video.videoWidth > 0) {
      sourceW = video.videoWidth;
      sourceH = video.videoHeight;
    }

    if (canvas.width !== sourceW || canvas.height !== sourceH) {
      canvas.width = sourceW;
      canvas.height = sourceH;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!isRunning && !uploadedImageUrl) return;

    for (const det of detections) {
      const [x, y, w, h] = det.bbox;
      const strokeColor = HAZARD_STROKE[det.hazardLevel];

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = det.hazardLevel === 'critical' ? 4 : 3;
      ctx.strokeRect(x, y, w, h);

      const colorPrefix = det.dominantColor ? `${det.dominantColor} ` : '';
      const confPct = Math.round(det.confidence * 100);
      const approachTag = det.isApproaching ? ' · Approaching' : '';
      const label = `${colorPrefix}${det.objectName} ${confPct}% · ${det.direction} · ${det.proximity}${approachTag}`;

      ctx.font = '600 13px "Public Sans", system-ui, sans-serif';
      const textWidth = ctx.measureText(label).width;
      const boxHeight = 24;
      const labelY = y > boxHeight + 4 ? y - boxHeight - 2 : y + 4;
      const labelX = Math.max(2, Math.min(x, canvas.width - textWidth - 16));

      ctx.fillStyle = 'rgba(9, 13, 22, 0.88)';
      ctx.fillRect(labelX, labelY, textWidth + 14, boxHeight);

      ctx.fillStyle = strokeColor;
      ctx.fillRect(labelX, labelY, 4, boxHeight);

      ctx.fillStyle = '#f8fafc';
      ctx.fillText(label, labelX + 9, labelY + 16);
    }
  }, [detections, isRunning, uploadedImageUrl, videoRef]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadImage(file);
      e.target.value = '';
    }
  };

  return (
    <section
      aria-label="Live camera detection viewport"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
    >
      {/* Video / Image Viewport */}
      <div className="relative aspect-[16/10] w-full bg-slate-950 overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          aria-label="Live webcam feed"
          className={`h-full w-full object-contain ${
            uploadedImageUrl || !isRunning ? 'hidden' : 'block'
          }`}
        />

        {uploadedImageUrl && (
          <img
            ref={uploadedImgRef}
            src={uploadedImageUrl}
            alt="Uploaded frame for assistive analysis"
            referrerPolicy="no-referrer"
            className="h-full w-full object-contain"
          />
        )}

        <canvas
          ref={overlayCanvasRef}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 h-full w-full object-contain ${
            isRunning || uploadedImageUrl ? 'block' : 'hidden'
          }`}
        />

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
              {cameraError ? 'Webcam Unavailable' : 'Camera Standby'}
            </h2>
            <p className="mt-2 max-w-md text-sm text-slate-300 leading-relaxed">
              {cameraError
                ? cameraError
                : 'Select Start Smart Assist to activate real-time object detection, obstacle warnings, colour analysis, and automatic voice guidance.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onStartStop}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                Start Smart Assist
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ImageUp className="h-4 w-4" aria-hidden="true" />
                Analyze Photo
              </button>
            </div>
          </div>
        )}

        {/* Measured Bottom Scrim Overlay when active */}
        {(isRunning || uploadedImageUrl) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-4 py-3 flex items-center justify-between gap-4 text-xs text-slate-100">
            <div className="flex items-center gap-2 min-w-0 truncate">
              <span className="font-medium">
                {uploadedImageUrl
                  ? 'Static Photo Analysis'
                  : isModelLoading
                    ? 'Loading object detection model...'
                    : 'Live Vision Active'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {detections.length} {detections.length === 1 ? 'object' : 'objects'}
              </span>
            </div>
            {uploadedImageUrl && (
              <button
                type="button"
                onClick={onClearUploadedImage}
                className="pointer-events-auto rounded-md bg-slate-900/90 border border-slate-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Return to Webcam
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
              Stop Assist
            </>
          ) : (
            <>
              <Play className="h-4 w-4" aria-hidden="true" />
              Start Assist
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
              Voice On
            </>
          ) : (
            <>
              <VolumeX className="h-4 w-4" aria-hidden="true" />
              Voice Off
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onDescribeScene}
          disabled={isDescribing || (!isRunning && !uploadedImageUrl)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Eye className="h-4 w-4" aria-hidden="true" />
          {isDescribing ? 'Analyzing Scene...' : 'Describe Scene'}
        </button>

        <button
          type="button"
          onClick={onReadSignboard}
          disabled={isReadingText || (!isRunning && !uploadedImageUrl)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
          {isReadingText ? 'Reading Text...' : 'Read Signboard'}
        </button>

        <button
          type="button"
          onClick={onToggleVoiceCommand}
          aria-pressed={isListening}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isListening
              ? 'border-blue-500 bg-blue-600 text-white hover:bg-blue-500'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          {isListening ? (
            <>
              <MicOff className="h-4 w-4" aria-hidden="true" />
              Listening...
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" aria-hidden="true" />
              Voice Command
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onRepeatLast}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Repeat Last
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer ml-auto"
        >
          <ImageUp className="h-4 w-4" aria-hidden="true" />
          Test Photo
        </button>
      </div>
    </section>
  );
}
