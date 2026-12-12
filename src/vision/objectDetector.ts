import * as tf from '@tensorflow/tfjs';
import * as cocoSsd from '@tensorflow-models/coco-ssd';
import type { RawDetection } from './tracker.ts';

let modelPromise: Promise<cocoSsd.ObjectDetection> | null = null;
let loadedModel: cocoSsd.ObjectDetection | null = null;

function boxIoU(
  a: [number, number, number, number],
  b: [number, number, number, number],
): number {
  const x1 = Math.max(a[0], b[0]);
  const y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[0] + a[2], b[0] + b[2]);
  const y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const inter = interW * interH;
  const union = a[2] * a[3] + b[2] * b[3] - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Applies Non-Maximum Suppression (NMS) and removes tiny noisy artifacts or
 * heavily overlapping duplicate detections so boxes stay crisp and accurate.
 */
function filterAndSuppressDetections(
  raw: RawDetection[],
  frameWidth: number,
  frameHeight: number,
): RawDetection[] {
  const frameArea = Math.max(1, frameWidth * frameHeight);
  const cleaned = raw
    .map((d) => {
      const x = Math.max(0, d.bbox[0]);
      const y = Math.max(0, d.bbox[1]);
      const w = Math.max(1, Math.min(frameWidth - x, d.bbox[2]));
      const h = Math.max(1, Math.min(frameHeight - y, d.bbox[3]));
      return { ...d, bbox: [x, y, w, h] as [number, number, number, number] };
    })
    .filter((d) => {
      const areaFrac = (d.bbox[2] * d.bbox[3]) / frameArea;
      // Filter microscopic noise and full-frame false boxes (except close-up person)
      if (areaFrac < 0.005) return false;
      if (areaFrac > 0.93 && d.class !== 'person') return false;
      return true;
    })
    .sort((a, b) => b.score - a.score);

  const kept: RawDetection[] = [];
  for (const candidate of cleaned) {
    let suppressed = false;
    for (const existing of kept) {
      const iou = boxIoU(candidate.bbox, existing.bbox);
      const sameClass = candidate.class === existing.class;
      // Strict same-class NMS (0.45) + cross-class duplicate suppression (0.72)
      if ((sameClass && iou > 0.45) || (!sameClass && iou > 0.72)) {
        suppressed = true;
        break;
      }
    }
    if (!suppressed) {
      kept.push(candidate);
    }
    if (kept.length >= 12) break;
  }

  return kept;
}

export async function loadObjectDetector(): Promise<cocoSsd.ObjectDetection> {
  if (loadedModel) return loadedModel;
  if (!modelPromise) {
    modelPromise = (async () => {
      try {
        await tf.ready();
      } catch {
        await tf.setBackend('cpu');
        await tf.ready();
      }
      // Full mobilenet_v2 provides substantially better recall & tighter boxes than lite_mobilenet_v2
      const model = await cocoSsd.load({ base: 'mobilenet_v2' });
      loadedModel = model;
      return model;
    })();
  }
  try {
    return await modelPromise;
  } catch (err) {
    modelPromise = null;
    throw err;
  }
}

export async function detectObjectsInFrame(
  source: HTMLVideoElement | HTMLCanvasElement,
  minConfidence = 0.48,
): Promise<RawDetection[]> {
  const model = await loadObjectDetector();
  const predictions = await model.detect(source, 20, minConfidence);
  const frameWidth =
    source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const frameHeight =
    source instanceof HTMLVideoElement ? source.videoHeight : source.height;

  const mapped: RawDetection[] = predictions.map((p) => ({
    class: p.class,
    score: p.score,
    bbox: p.bbox,
  }));

  return filterAndSuppressDetections(mapped, frameWidth, frameHeight);
}
