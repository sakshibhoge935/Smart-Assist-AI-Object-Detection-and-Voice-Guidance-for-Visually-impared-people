import type { DirectionZone, ProximityBand } from '../types/smartAssist.ts';

/**
 * Typical real-world object heights (in meters) used strictly for rough
 * monocular proximity heuristics when the full object fits inside the frame.
 * Never treated as safety-critical metric measurements.
 */
const REFERENCE_HEIGHT_METERS: Record<string, number> = {
  person: 1.68,
  car: 1.5,
  bus: 3.0,
  truck: 2.8,
  motorcycle: 1.15,
  bicycle: 1.05,
  chair: 0.88,
  'dining table': 0.76,
  couch: 0.85,
  bench: 0.82,
  bottle: 0.24,
  'cell phone': 0.15,
  laptop: 0.24,
  backpack: 0.46,
  handbag: 0.34,
  suitcase: 0.65,
  dog: 0.55,
  cat: 0.3,
  'traffic light': 0.85,
  'stop sign': 0.75,
  'potted plant': 0.6,
  tv: 0.55,
  cup: 0.11,
};

export interface DistanceEstimate {
  direction: DirectionZone;
  proximity: ProximityBand;
  approxMeters: number | null;
  metricReliable: boolean;
  distanceLabel: string;
}

export function estimateObjectSpatialInfo(
  objectName: string,
  bbox: [number, number, number, number],
  frameWidth: number,
  frameHeight: number,
): DistanceEstimate {
  const [x, y, w, h] = bbox;
  const centerX = x + w / 2;
  const normCenterX = frameWidth > 0 ? centerX / frameWidth : 0.5;

  let direction: DirectionZone = 'ahead';
  if (normCenterX < 0.35) {
    direction = 'left';
  } else if (normCenterX > 0.65) {
    direction = 'right';
  }

  const heightRatio = frameHeight > 0 ? h / frameHeight : 0;
  const areaRatio = frameWidth > 0 && frameHeight > 0 ? (w * h) / (frameWidth * frameHeight) : 0;

  // Check whether vertical edges are clipped by the camera frame
  const isClippedVertically = y <= frameHeight * 0.03 || y + h >= frameHeight * 0.97;
  const refHeight = REFERENCE_HEIGHT_METERS[objectName.toLowerCase()];

  // Assume ~58-degree vertical FOV typical of laptop webcams => focalPixels ~ frameHeight / (2 * tan(29 deg))
  const focalPixels = frameHeight / (2 * Math.tan((29 * Math.PI) / 180));

  let approxMeters: number | null = null;
  let metricReliable = false;

  if (refHeight && !isClippedVertically && h >= frameHeight * 0.08) {
    const rawMeters = (refHeight * focalPixels) / Math.max(1, h);
    if (rawMeters >= 0.4 && rawMeters <= 18) {
      approxMeters = Math.round(rawMeters * 2) / 2; // round to nearest 0.5m to avoid false precision
      metricReliable = true;
    }
  }

  let proximity: ProximityBand = 'Far';
  if (metricReliable && approxMeters !== null) {
    if (approxMeters <= 1.5) proximity = 'Very near';
    else if (approxMeters <= 3.0) proximity = 'Near';
    else if (approxMeters <= 6.0) proximity = 'Medium distance';
    else proximity = 'Far';
  } else {
    // Fallback strictly to relative visual occupancy
    if (heightRatio >= 0.62 || areaRatio >= 0.28) proximity = 'Very near';
    else if (heightRatio >= 0.36 || areaRatio >= 0.11) proximity = 'Near';
    else if (heightRatio >= 0.18 || areaRatio >= 0.035) proximity = 'Medium distance';
    else proximity = 'Far';
  }

  const distanceLabel =
    metricReliable && approxMeters !== null
      ? `${proximity} (~${approxMeters.toFixed(approxMeters % 1 === 0 ? 0 : 1)} m)`
      : `${proximity} (approx. proximity only)`;

  return {
    direction,
    proximity,
    approxMeters,
    metricReliable,
    distanceLabel,
  };
}
