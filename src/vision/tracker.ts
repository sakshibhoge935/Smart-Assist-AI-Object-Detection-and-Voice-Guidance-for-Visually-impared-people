import type {
  AlertPriority,
  CloudDetectedObject,
  DetectionSource,
  DirectionZone,
  HazardSeverity,
  ProximityBand,
  SupportedLanguage,
  TrackedDetection,
} from '../types/smartAssist.ts';
import { formatTrackerAlert } from '../i18n/translations.ts';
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
  source: DetectionSource;
  firstSeenAt: number;
  lastSeenAt: number;
  framesSeen: number;
  areaHistory: Array<{ time: number; area: number }>;
  dominantColor: string | null;
  lastColorAt: number;
  lastAnnouncedAt: number;
  lastAnnouncedProximity: string | null;
  cloudProximity: ProximityBand | null;
  cloudMeters: number | null;
  cloudHazard: HazardSeverity | null;
}

export interface HazardAlertCandidate {
  message: string;
  priority: AlertPriority;
  source: 'hazard' | 'detection';
  direction: DirectionZone;
  severity: HazardSeverity;
  proximity: ProximityBand;
  trackId: number;
}

const VEHICLE_CLASSES = new Set(['car', 'bus', 'truck', 'motorcycle', 'bicycle']);
const OBSTACLE_CLASSES = new Set([
  'person',
  'chair',
  'dining table',
  'table',
  'desk',
  'couch',
  'sofa',
  'bench',
  'door',
  'staircase',
  'stairs',
  'step',
  'pothole',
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
  'obstacle',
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

export class MultiFrameObjectTracker {
  private tracks: InternalTrack[] = [];
  private nextTrackId = 1;
  private readonly maxEdgeMissedMs = 1500;
  private readonly maxCloudTtlMs = 4500;

  reset(): void {
    this.tracks = [];
    this.nextTrackId = 1;
  }

  /**
   * Fuses high-accuracy Cloud Gemini Vision 2D boxes (normalized 0-1000) into active tracks.
   * Updates matching Edge tracks with higher-precision labels/boxes or inserts Cloud-only objects
   * (doors, staircases, tables, signboards, obstacles) without creating overlapping duplicates.
   */
  ingestCloudDetections(
    cloudObjects: CloudDetectedObject[],
    frameWidth: number,
    frameHeight: number,
    language: SupportedLanguage = 'en-IN',
    now = Date.now(),
  ): {
    detections: TrackedDetection[];
    alertCandidates: HazardAlertCandidate[];
  } {
    const alertCandidates: HazardAlertCandidate[] = [];

    // Remove expired cloud-only tracks before merging fresh cloud detections
    this.tracks = this.tracks.filter(
      (t) => t.source !== 'cloud' || now - t.lastSeenAt <= 1200,
    );

    for (const obj of cloudObjects) {
      const [ymin, xmin, ymax, xmax] = obj.box2d;
      const bbox: [number, number, number, number] = [
        (xmin / 1000) * frameWidth,
        (ymin / 1000) * frameHeight,
        Math.max(8, ((xmax - xmin) / 1000) * frameWidth),
        Math.max(8, ((ymax - ymin) / 1000) * frameHeight),
      ];

      // Look for an overlapping existing track to refine/fuse
      let bestMatch: InternalTrack | null = null;
      let bestIoU = 0;
      for (const track of this.tracks) {
        const iou = computeIoU(track.bbox, bbox);
        if (iou > 0.35 && iou > bestIoU) {
          bestIoU = iou;
          bestMatch = track;
        }
      }

      const area = bbox[2] * bbox[3];
      let track: InternalTrack;

      if (bestMatch) {
        track = bestMatch;
        track.objectName = obj.objectName;
        // Blend smoothly toward high-accuracy Cloud bounding box
        track.bbox = [
          track.bbox[0] * 0.2 + bbox[0] * 0.8,
          track.bbox[1] * 0.2 + bbox[1] * 0.8,
          track.bbox[2] * 0.2 + bbox[2] * 0.8,
          track.bbox[3] * 0.2 + bbox[3] * 0.8,
        ];
        track.confidence = Math.max(track.confidence, obj.confidence);
        track.source = 'fused';
        track.lastSeenAt = now;
        track.framesSeen += 1;
        track.dominantColor = null;
        track.cloudProximity = obj.proximity;
        track.cloudMeters = obj.approxMeters;
        track.cloudHazard = obj.hazardLevel;
        track.areaHistory.push({ time: now, area });
        if (track.areaHistory.length > 8) track.areaHistory.shift();
      } else {
        track = {
          trackId: this.nextTrackId++,
          objectName: obj.objectName,
          bbox,
          confidence: obj.confidence,
          source: 'cloud',
          firstSeenAt: now,
          lastSeenAt: now,
          framesSeen: 2, // Cloud precision detections are already vetted
          areaHistory: [{ time: now, area }],
          dominantColor: null,
          lastColorAt: now,
          lastAnnouncedAt: 0,
          lastAnnouncedProximity: null,
          cloudProximity: obj.proximity,
          cloudMeters: obj.approxMeters,
          cloudHazard: obj.hazardLevel,
        };
        this.tracks.push(track);
      }

      // Generate urgent alerts for cloud-identified hazards like stairs, steps, doors, or critical obstacles
      const centerX = bbox[0] + bbox[2] / 2;
      const direction: DirectionZone =
        centerX / Math.max(1, frameWidth) < 0.35
          ? 'left'
          : centerX / Math.max(1, frameWidth) > 0.65
            ? 'right'
            : 'ahead';

      const msSinceAnnounced = now - track.lastAnnouncedAt;
      if (obj.hazardLevel === 'critical' && msSinceAnnounced > 6000) {
        track.lastAnnouncedAt = now;
        alertCandidates.push({
          priority: 1,
          source: 'hazard',
          direction,
          severity: 'critical',
          proximity: obj.proximity,
          trackId: track.trackId,
          message: formatTrackerAlert(
            'critical_close',
            obj.objectName,
            direction,
            obj.approxMeters,
            language,
          ),
        });
      } else if (
        (obj.objectName.includes('stair') ||
          obj.objectName.includes('step') ||
          obj.objectName.includes('pothole')) &&
        msSinceAnnounced > 8500
      ) {
        track.lastAnnouncedAt = now;
        alertCandidates.push({
          priority: 2,
          source: 'hazard',
          direction,
          severity: 'warning',
          proximity: obj.proximity,
          trackId: track.trackId,
          message: formatTrackerAlert(
            'stairs_hazard',
            obj.objectName,
            direction,
            obj.approxMeters,
            language,
          ),
        });
      }
    }

    const detections = this.buildOutputs(frameWidth, frameHeight, now);
    alertCandidates.sort((a, b) => a.priority - b.priority);
    return { detections, alertCandidates };
  }

  update(
    rawDetections: RawDetection[],
    _ctx: CanvasRenderingContext2D | null,
    frameWidth: number,
    frameHeight: number,
    language: SupportedLanguage = 'en-IN',
    now = Date.now(),
  ): {
    detections: TrackedDetection[];
    alertCandidates: HazardAlertCandidate[];
  } {
    const matchedTrackIds = new Set<number>();
    const alertCandidates: HazardAlertCandidate[] = [];

    const sorted = [...rawDetections].sort((a, b) => b.score - a.score);

    for (const det of sorted) {
      let bestTrack: InternalTrack | null = null;
      let bestScore = 0;

      for (const track of this.tracks) {
        if (matchedTrackIds.has(track.trackId)) continue;
        const iou = computeIoU(track.bbox, det.bbox);
        const sameClass = track.objectName === det.class;
        // Allow edge detection to match an overlapping cloud/fused track even if name is more specific (e.g. dining table vs table)
        if (!sameClass && !(track.source !== 'edge' && iou > 0.45)) continue;

        const cx1 = track.bbox[0] + track.bbox[2] / 2;
        const cy1 = track.bbox[1] + track.bbox[3] / 2;
        const cx2 = det.bbox[0] + det.bbox[2] / 2;
        const cy2 = det.bbox[1] + det.bbox[3] / 2;
        const normDist = Math.hypot(cx1 - cx2, cy1 - cy2) / Math.max(1, frameWidth);

        const matchScore = iou > 0.2 ? iou + 0.5 : normDist < 0.14 ? 0.45 - normDist : 0;
        if (matchScore > bestScore) {
          bestScore = matchScore;
          bestTrack = track;
        }
      }

      const area = det.bbox[2] * det.bbox[3];
      let track: InternalTrack;

      if (bestTrack && bestScore > 0.2) {
        track = bestTrack;
        matchedTrackIds.add(track.trackId);
        // Stronger EMA smoothing (0.45 old + 0.55 new) to keep boxes rock-steady and neat
        track.bbox = [
          track.bbox[0] * 0.45 + det.bbox[0] * 0.55,
          track.bbox[1] * 0.45 + det.bbox[1] * 0.55,
          track.bbox[2] * 0.45 + det.bbox[2] * 0.55,
          track.bbox[3] * 0.45 + det.bbox[3] * 0.55,
        ];
        track.confidence = Math.max(det.score, track.source === 'fused' ? track.confidence * 0.98 : det.score);
        track.lastSeenAt = now;
        track.framesSeen += 1;
        track.areaHistory.push({ time: now, area });
        if (track.areaHistory.length > 8) {
          track.areaHistory.shift();
        }
      } else {
        track = {
          trackId: this.nextTrackId++,
          objectName: det.class,
          bbox: det.bbox,
          confidence: det.score,
          source: 'edge',
          firstSeenAt: now,
          lastSeenAt: now,
          framesSeen: 1,
          areaHistory: [{ time: now, area }],
          dominantColor: null,
          lastColorAt: 0,
          lastAnnouncedAt: 0,
          lastAnnouncedProximity: null,
          cloudProximity: null,
          cloudMeters: null,
          cloudHazard: null,
        };
        this.tracks.push(track);
        matchedTrackIds.add(track.trackId);
      }
    }

    // Prune stale tracks (Edge tracks expire after 1.5s; Cloud-only tracks live up to 4.5s between cloud refreshes)
    this.tracks = this.tracks.filter((t) => {
      const age = now - t.lastSeenAt;
      return t.source === 'cloud' ? age <= this.maxCloudTtlMs : age <= this.maxEdgeMissedMs;
    });

    const detections = this.buildOutputs(frameWidth, frameHeight, now);

    // Event-driven alert generation across active tracks
    for (const det of detections) {
      const track = this.tracks.find((t) => t.trackId === det.trackId);
      if (!track || track.framesSeen < 2) continue;

      const msSinceAnnounced = now - track.lastAnnouncedAt;
      const proximityEscalated =
        track.lastAnnouncedProximity !== null &&
        track.lastAnnouncedProximity !== det.proximity &&
        (det.proximity === 'Very near' || det.proximity === 'Near');

      const isVehicle = VEHICLE_CLASSES.has(det.objectName);
      const isObstacle = OBSTACLE_CLASSES.has(det.objectName);

      if (det.hazardLevel === 'critical' && (msSinceAnnounced > 5500 || proximityEscalated)) {
        track.lastAnnouncedAt = now;
        track.lastAnnouncedProximity = det.proximity;
        alertCandidates.push({
          priority: 1,
          source: 'hazard',
          direction: det.direction,
          severity: 'critical',
          proximity: det.proximity,
          trackId: track.trackId,
          message: formatTrackerAlert(
            'critical_close',
            det.objectName,
            det.direction,
            det.metricReliable ? det.approxMeters : null,
            language,
          ),
        });
      } else if (isVehicle && det.isApproaching && msSinceAnnounced > 6500) {
        track.lastAnnouncedAt = now;
        track.lastAnnouncedProximity = det.proximity;
        alertCandidates.push({
          priority: 2,
          source: 'hazard',
          direction: det.direction,
          severity: 'warning',
          proximity: det.proximity,
          trackId: track.trackId,
          message: formatTrackerAlert(
            'vehicle_approaching',
            det.objectName,
            det.direction,
            det.metricReliable ? det.approxMeters : null,
            language,
          ),
        });
      } else if (det.objectName === 'traffic light' && msSinceAnnounced > 14000) {
        track.lastAnnouncedAt = now;
        track.lastAnnouncedProximity = det.proximity;
        alertCandidates.push({
          priority: 2,
          source: 'hazard',
          direction: det.direction,
          severity: 'warning',
          proximity: det.proximity,
          trackId: track.trackId,
          message: formatTrackerAlert(
            'traffic_light',
            det.objectName,
            det.direction,
            null,
            language,
          ),
        });
      } else if (
        det.hazardLevel === 'caution' &&
        isObstacle &&
        det.direction === 'ahead' &&
        msSinceAnnounced > 9500
      ) {
        track.lastAnnouncedAt = now;
        track.lastAnnouncedProximity = det.proximity;
        alertCandidates.push({
          priority: 3,
          source: 'hazard',
          direction: det.direction,
          severity: 'caution',
          proximity: det.proximity,
          trackId: track.trackId,
          message: formatTrackerAlert(
            'obstacle_slow',
            det.objectName,
            det.direction,
            det.metricReliable ? det.approxMeters : null,
            language,
          ),
        });
      } else if (track.lastAnnouncedAt === 0 && det.confidence >= 0.6) {
        track.lastAnnouncedAt = now;
        track.lastAnnouncedProximity = det.proximity;
        alertCandidates.push({
          priority: det.objectName === 'person' ? 5 : 6,
          source: 'detection',
          direction: det.direction,
          severity: det.hazardLevel,
          proximity: det.proximity,
          trackId: track.trackId,
          message: formatTrackerAlert(
            'object_detected',
            det.objectName,
            det.direction,
            det.metricReliable ? det.approxMeters : null,
            language,
          ),
        });
      }
    }

    alertCandidates.sort((a, b) => a.priority - b.priority);
    return { detections, alertCandidates };
  }

  private buildOutputs(
    frameWidth: number,
    frameHeight: number,
    now: number,
  ): TrackedDetection[] {
    const rawOutputs: TrackedDetection[] = [];

    for (const track of this.tracks) {
      let areaGrowthRate = 0;
      let isApproaching = false;
      if (track.areaHistory.length >= 3) {
        const oldest = track.areaHistory[0];
        const newest = track.areaHistory[track.areaHistory.length - 1];
        const dtSec = (newest.time - oldest.time) / 1000;
        if (dtSec >= 0.45 && oldest.area > 0) {
          areaGrowthRate = (newest.area - oldest.area) / oldest.area / dtSec;
          if (areaGrowthRate > 0.25 && newest.area / Math.max(1, frameWidth * frameHeight) > 0.03) {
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

      const proximity = track.cloudProximity ?? spatial.proximity;
      const approxMeters = track.cloudMeters ?? spatial.approxMeters;
      const metricReliable = track.cloudMeters !== null ? true : spatial.metricReliable;
      const distanceLabel =
        metricReliable && approxMeters !== null
          ? `${proximity} (~${approxMeters.toFixed(approxMeters % 1 === 0 ? 0 : 1)} m)`
          : `${proximity} (proximity only)`;

      const isVehicle = VEHICLE_CLASSES.has(track.objectName);
      const isObstacle = OBSTACLE_CLASSES.has(track.objectName);
      let hazardLevel: HazardSeverity = track.cloudHazard ?? 'normal';

      if (proximity === 'Very near' && spatial.direction === 'ahead' && isObstacle) {
        hazardLevel = 'critical';
      } else if (isVehicle && (isApproaching || proximity === 'Very near' || proximity === 'Near')) {
        hazardLevel = hazardLevel === 'critical' ? 'critical' : 'warning';
      } else if (proximity === 'Near' && spatial.direction === 'ahead' && isObstacle && hazardLevel === 'normal') {
        hazardLevel = 'caution';
      } else if (
        (track.objectName === 'traffic light' || track.objectName === 'stop sign') &&
        hazardLevel === 'normal'
      ) {
        hazardLevel = 'caution';
      }

      rawOutputs.push({
        trackId: track.trackId,
        objectName: track.objectName,
        confidence: track.confidence,
        bbox: track.bbox,
        direction: spatial.direction,
        proximity,
        approxMeters,
        distanceLabel,
        metricReliable,
        dominantColor: track.dominantColor,
        isApproaching,
        areaGrowthRate,
        hazardLevel,
        source: track.source,
        firstSeenAt: track.firstSeenAt,
        lastSeenAt: track.lastSeenAt,
        framesSeen: track.framesSeen,
        isNew: now - track.firstSeenAt < 1000,
      });
    }

    // Final cross-source NMS pass so overlapping boxes never clutter the viewport
    const severityRank: Record<HazardSeverity, number> = {
      critical: 0,
      warning: 1,
      caution: 2,
      normal: 3,
    };
    const sourceRank: Record<DetectionSource, number> = {
      fused: 0,
      cloud: 1,
      edge: 2,
    };

    rawOutputs.sort(
      (a, b) =>
        severityRank[a.hazardLevel] - severityRank[b.hazardLevel] ||
        sourceRank[a.source] - sourceRank[b.source] ||
        b.confidence - a.confidence,
    );

    const neatResults: TrackedDetection[] = [];
    for (const item of rawOutputs) {
      const overlaps = neatResults.some(
        (existing) => computeIoU(existing.bbox, item.bbox) > 0.58,
      );
      if (!overlaps) {
        neatResults.push(item);
      }
      if (neatResults.length >= 10) break;
    }

    return neatResults;
  }
}
