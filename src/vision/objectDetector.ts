import * as tf from '@tensorflow/tfjs';
import * as cocoSsd from '@tensorflow-models/coco-ssd';
import type { RawDetection } from './tracker.ts';

let modelPromise: Promise<cocoSsd.ObjectDetection> | null = null;
let loadedModel: cocoSsd.ObjectDetection | null = null;

export async function loadObjectDetector(): Promise<cocoSsd.ObjectDetection> {
  if (loadedModel) return loadedModel;
  if (!modelPromise) {
    modelPromise = (async () => {
      try {
        await tf.ready();
      } catch {
        // Fallback cleanly to CPU backend if WebGL is unavailable
        await tf.setBackend('cpu');
        await tf.ready();
      }
      const model = await cocoSsd.load({ base: 'lite_mobilenet_v2' });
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
  const predictions = await model.detect(source, 15, minConfidence);
  return predictions.map((p) => ({
    class: p.class,
    score: p.score,
    bbox: p.bbox,
  }));
}
