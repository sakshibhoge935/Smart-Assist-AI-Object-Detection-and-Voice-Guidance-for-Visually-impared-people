import type {
  AlertPriority,
  HazardSeverity,
  TrackedDetection,
} from '../types/smartAssist.ts';
import { extractDominantColor } from './colorAnalysis.ts';
import { estimateObjectSpatialInfo } from './distanceEstimator.ts';

export interface RawDetection {
  class: string;
  score: number;
  bbox: [number, number, number, number];
}

interface InternalTrack {
  trackId: number;
  objectName: string;
  bbox: [number, number, number, number];
  confidence: number;
  firstSeenAt: number;
  lastSeenAt: number;
  framesSeen: number;
  areaHistory: Array<{ time: number; area: number }>;
  dominantColor: string | null;
  lastColorAt: number;
  lastAnnouncedAt: number;
  lastAnnouncedProximity: string | null;
}

export interface HazardAlertCandidate {
  message: string;
  priority: AlertPriority;
  source: 'hazard' | 'detection';
  trackId: number;
}

const VEHICLE_CLASSES = new Set(['car', 'bus', 'truck', 'motorcycle', 'bicycle']);
const OBSTACLE_CLASSES = new Set([
  'person',
  'chair',
  'dining table',
  'couch',
  'bench',
  'suitcase',
  'backpack',
  'potted plant',
  'bicycle',
  'motorcycle',
  'car',
  'bus',
  'truck',
  'dog',
  'fire hydrant',
]);

function computeIoU(
  a: [number, number, number, number],
  b: [number, number, number, number],
): number {
  const x1 = Math.max(a[0], b[0]);
  const y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[0] + a[2], b[0] + b[2]);
  const y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const interArea = interW * interH;
  const unionArea = a[2] * a[3] + b[2] * b[3] - interArea;
  return unionArea > 0 ? interArea / unionArea : 0;
}

function directionPhrase(dir: 'left' | 'ahead' | 'right'): string {
  if (dir === 'left') return 'on your left';
  if (dir === 'right') return 'on your right';
  return 'in front of you';
}

function articleFor(word: string): string {
  return /^[aeiou]/i.test(word) ? 'an' : 'a';
}

export class MultiFrameObjectTracker {
  private tracks: InternalTrack[] = [];
  private nextTrackId = 1;
  private readonly maxMissedMs = 1800;

  reset(): void {
    this.tracks = [];
    this.nextTrackId = 1;
  }

  update(
    rawDetections: RawDetection[],
    ctx: CanvasRenderingContext2D | null,
    frameWidth: number,
    frameHeight: number,
    now = Date.now(),
  ): {
    detections: TrackedDetection[];
    alertCandidates: HazardAlertCandidate[];
  } {
    const matchedTrackIds = new Set<number>();
    const results: TrackedDetection[] = [];
    const alertCandidates: HazardAlertCandidate[] = [];

    // Sort highest confidence first for stable matching
    const sorted = [...rawDetections].sort((a, b) => b.score - a.score);

    for (const det of sorted) {
      let bestTrack: InternalTrack | null = null;
      let bestScore = 0;

      for (const track of this.tracks) {
        if (matchedTrackIds.has(track.trackId)) continue;
        if (track.objectName !== det.class) continue;

        const iou = computeIoU(track.bbox, det.bbox);
        const cx1 = track.bbox[0] + track.bbox[2] / 2;
        const cy1 = track.bbox[1] + track.bbox[3] / 2;
        const cx2 = det.bbox[0] + det.bbox[2] / 2;
        const cy2 = det.bbox[1] + det.bbox[3] / 2;
        const normDist = Math.hypot(cx1 - cx2, cy1 - cy2) / Math.max(1, frameWidth);

        const matchScore = iou > 0.2 ? iou + 0.5 : normDist < 0.16 ? 0.5 - normDist : 0;
        if (matchScore > bestScore) {
          bestScore = matchScore;
          bestTrack = track;
        }
      }

      const area = det.bbox[2] * det.bbox[3];
      let track: InternalTrack;
      let isNew = false;

      if (bestTrack && bestScore > 0.18) {
        track = bestTrack;
        matchedTrackIds.add(track.trackId);
        // Smooth bounding box slightly for visual stability
        track.bbox = [
          track.bbox[0] * 0.25 + det.bbox[0] * 0.75,
          track.bbox[1] * 0.25 + det.bbox[1] * 0.75,
          track.bbox[2] * 0.25 + det.bbox[2] * 0.75,
          track.bbox[3] * 0.25 + det.bbox[3] * 0.75,
        ];
        track.confidence = det.score;
        track.lastSeenAt = now;
        track.framesSeen += 1;
        track.areaHistory.push({ time: now, area });
        if (track.areaHistory.length > 8) {
          track.areaHistory.shift();
        }
      } else {
        isNew = true;
        track = {
          trackId: this.nextTrackId++,
          objectName: det.class,
          bbox: det.bbox,
          confidence: det.score,
          firstSeenAt: now,
          lastSeenAt: now,
          framesSeen: 1,
          areaHistory: [{ time: now, area }],
          dominantColor: null,
          lastColorAt: 0,
          lastAnnouncedAt: 0,
          lastAnnouncedProximity: null,
        };
        this.tracks.push(track);
        matchedTrackIds.add(track.trackId);
      }

      // Compute dominant colour periodically (every 1.4s per track) to save CPU
      if (ctx && (track.dominantColor === null || now - track.lastColorAt > 1400)) {
        track.dominantColor = extractDominantColor(ctx, track.bbox, frameWidth, frameHeight);
        track.lastColorAt = now;
      }

      // Compute temporal approach rate from area growth over rolling history
      let areaGrowthRate = 0;
      let isApproaching = false;
      if (track.areaHistory.length >= 3) {
        const oldest = track.areaHistory[0];
        const newest = track.areaHistory[track.areaHistory.length - 1];
        const dtSec = (newest.time - oldest.time) / 1000;
        if (dtSec >= 0.45 && oldest.area > 0) {
          areaGrowthRate = (newest.area - oldest.area) / oldest.area / dtSec;
          if (areaGrowthRate > 0.26 && newest.area / (frameWidth * frameHeight) > 0.03) {
            isApproaching = true;
          }
        }
      }

      const spatial = estimateObjectSpatialInfo(
        track.objectName,
        track.bbox,
        frameWidth,
        frameHeight,
      );

      // Risk & hazard classification
      const isVehicle = VEHICLE_CLASSES.has(track.objectName);
      const isObstacle = OBSTACLE_CLASSES.has(track.objectName);
      let hazardLevel: HazardSeverity = 'normal';

      if (spatial.proximity === 'Very near' && spatial.direction === 'ahead' && isObstacle) {
        hazardLevel = 'critical';
      } else if (isVehicle && (isApproaching || spatial.proximity === 'Very near' || spatial.proximity === 'Near')) {
        hazardLevel = 'warning';
      } else if (spatial.proximity === 'Near' && spatial.direction === 'ahead' && isObstacle) {
        hazardLevel = 'caution';
      } else if (track.objectName === 'traffic light' || track.objectName === 'stop sign') {
        hazardLevel = 'caution';
      }

      const trackedItem: TrackedDetection = {
        trackId: track.trackId,
        objectName: track.objectName,
        confidence: track.confidence,
        bbox: track.bbox,
        direction: spatial.direction,
        proximity: spatial.proximity,
        approxMeters: spatial.approxMeters,
        distanceLabel: spatial.distanceLabel,
        metricReliable: spatial.metricReliable,
        dominantColor: track.dominantColor,
        isApproaching,
        areaGrowthRate,
        hazardLevel,
        firstSeenAt: track.firstSeenAt,
        lastSeenAt: track.lastSeenAt,
        framesSeen: track.framesSeen,
        isNew,
      };

      results.push(trackedItem);

      // Event-driven alert generation (avoid repeating the same track continuously)
      const msSinceAnnounced = now - track.lastAnnouncedAt;
      const proximityEscalated =
        track.lastAnnouncedProximity !== null &&
        track.lastAnnouncedProximity !== spatial.proximity &&
        (spatial.proximity === 'Very near' || spatial.proximity === 'Near');

      // Require >= 2 frames seen to suppress single-frame detection flicker
      if (track.framesSeen >= 2) {
        if (hazardLevel === 'critical' && (msSinceAnnounced > 5500 || proximityEscalated)) {
          track.lastAnnouncedAt = now;
          track.lastAnnouncedProximity = spatial.proximity;
          alertCandidates.push({
            priority: 1,
            source: 'hazard',
            trackId: track.trackId,
            message: `Warning! A ${track.objectName} is very close in front of you.`,
          });
        } else if (
          isVehicle &&
          isApproaching &&
          msSinceAnnounced > 6500
        ) {
          track.lastAnnouncedAt = now;
          track.lastAnnouncedProximity = spatial.proximity;
          const colorPart = track.dominantColor ? `${track.dominantColor} ` : '';
          alertCandidates.push({
            priority: 2,
            source: 'hazard',
            trackId: track.trackId,
            message: `Caution! ${articleFor(colorPart || track.objectName)} ${colorPart}${track.objectName} appears to be approaching from your ${spatial.direction === 'ahead' ? 'front' : spatial.direction}. Stop and check traffic.`,
          });
        } else if (
          track.objectName === 'traffic light' &&
          msSinceAnnounced > 14000
        ) {
          track.lastAnnouncedAt = now;
          track.lastAnnouncedProximity = spatial.proximity;
          alertCandidates.push({
            priority: 2,
            source: 'hazard',
            trackId: track.trackId,
            message: 'A traffic light is visible ahead. Stop and check traffic before crossing.',
          });
        } else if (
          hazardLevel === 'caution' &&
          isObstacle &&
          spatial.direction === 'ahead' &&
          msSinceAnnounced > 9500
        ) {
          track.lastAnnouncedAt = now;
          track.lastAnnouncedProximity = spatial.proximity;
          const distNote =
            spatial.metricReliable && spatial.approxMeters !== null
              ? ` approximately ${spatial.approxMeters} metres ahead`
              : ' ahead of you';
          alertCandidates.push({
            priority: 3,
            source: 'hazard',
            trackId: track.trackId,
            message: `Please slow down. A ${track.objectName} is${distNote}.`,
          });
        } else if (
          track.lastAnnouncedAt === 0 &&
          track.confidence >= 0.62
        ) {
          track.lastAnnouncedAt = now;
          track.lastAnnouncedProximity = spatial.proximity;
          const colorPart = track.dominantColor ? `${track.dominantColor} ` : '';
          const phrase = `${articleFor(colorPart || track.objectName)} ${colorPart}${track.objectName}`;
          const distanceSuffix =
            spatial.metricReliable && spatial.approxMeters !== null
              ? `, approximately ${spatial.approxMeters} metres away`
              : '';
          alertCandidates.push({
            priority: track.objectName === 'person' ? 5 : 6,
            source: 'detection',
            trackId: track.trackId,
            message: `There is ${phrase} ${directionPhrase(spatial.direction)}${distanceSuffix}.`,
          });
        }
      }
    }

    // Prune stale tracks no longer visible
    this.tracks = this.tracks.filter((t) => now - t.lastSeenAt <= this.maxMissedMs);

    // Sort detections by urgency (critical -> warning -> caution -> normal, then proximity)
    const severityRank: Record<HazardSeverity, number> = {
      critical: 0,
      warning: 1,
      caution: 2,
      normal: 3,
    };
    results.sort(
      (a, b) =>
        severityRank[a.hazardLevel] - severityRank[b.hazardLevel] ||
        b.confidence - a.confidence,
    );

    // Sort alert candidates by priority (1 highest)
    alertCandidates.sort((a, b) => a.priority - b.priority);

    return { detections: results, alertCandidates };
  }
}
