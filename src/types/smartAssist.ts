export type DirectionZone = 'left' | 'ahead' | 'right';

export type ProximityBand = 'Very near' | 'Near' | 'Medium distance' | 'Far';

export type HazardSeverity = 'critical' | 'warning' | 'caution' | 'normal';

export type AlertPriority = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type AlertSource =
  | 'hazard'
  | 'detection'
  | 'scene'
  | 'ocr'
  | 'navigation'
  | 'command';

export type ProcessingMode = 'hybrid' | 'edge_only';

export type DetectionSource = 'edge' | 'cloud' | 'fused';

export interface CloudDetectedObject {
  objectName: string;
  confidence: number;
  box2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] normalized 0-1000
  dominantColor: string | null;
  proximity: ProximityBand;
  approxMeters: number | null;
  hazardLevel: HazardSeverity;
  note?: string;
}

export interface CloudDetectionResponse {
  objects: CloudDetectedObject[];
  pathwayStatus: 'clear' | 'partially_obstructed' | 'obstructed' | 'unclear';
  timestamp: string;
}

export interface TrackedDetection {
  trackId: number;
  objectName: string;
  confidence: number;
  bbox: [number, number, number, number]; // [x, y, width, height] in source frame pixels
  direction: DirectionZone;
  proximity: ProximityBand;
  approxMeters: number | null;
  distanceLabel: string;
  metricReliable: boolean;
  dominantColor: string | null;
  isApproaching: boolean;
  areaGrowthRate: number;
  hazardLevel: HazardSeverity;
  source: DetectionSource;
  firstSeenAt: number;
  lastSeenAt: number;
  framesSeen: number;
  isNew: boolean;
}

export interface PersonObservation {
  position: string;
  clothing: string;
  holding: string;
  activity: string;
  apparentExpression: string | null;
}

export interface HazardObservation {
  type: string;
  direction: string;
  severity: 'critical' | 'warning' | 'caution';
  warning: string;
}

export interface TextObservation {
  text: string;
  category:
    | 'signboard'
    | 'shop_name'
    | 'bus_route'
    | 'room_number'
    | 'building_name'
    | 'direction_board'
    | 'printed_text';
  confidence: 'high' | 'medium';
}

export interface SceneAnalysisResult {
  sceneSummary: string;
  pathwayStatus: 'clear' | 'partially_obstructed' | 'obstructed' | 'unclear';
  peopleCount: number;
  people: PersonObservation[];
  hazards: HazardObservation[];
  readableText: TextObservation[];
  priorityAlert: string | null;
  environmentNote: string;
  timestamp: string;
}

export interface OcrResult {
  spokenSummary: string;
  items: TextObservation[];
  timestamp: string;
}

export interface VoiceAlertItem {
  id: string;
  message: string;
  priority: AlertPriority;
  source: AlertSource;
  timestamp: string;
}

export type VoiceIntentType =
  | 'start'
  | 'stop'
  | 'describe_scene'
  | 'check_front'
  | 'check_left'
  | 'check_right'
  | 'read_sign'
  | 'identify_person'
  | 'describe_object'
  | 'repeat_last'
  | 'navigate_home'
  | 'navigate_destination'
  | 'find_nearest'
  | 'stop_navigation'
  | 'unknown';

export interface VoiceCommandResult {
  intent: VoiceIntentType;
  spokenResponse: string;
  destination?: string;
  searchQuery?: string;
}

export interface SmartAssistSettings {
  confidenceThreshold: number;
  detectionIntervalMs: number;
  autoSceneIntervalSec: number;
  processingMode: ProcessingMode;
  enableSpatialAudio: boolean;
  enableFacialExpression: boolean;
  enableAutoScene: boolean;
  saveHistoryToDb: boolean;
  voiceEnabled: boolean;
  speechRate: number;
  speechVolume: number;
}

export interface StoredDetectionRow {
  detectionId: number;
  objectName: string;
  confidence: number;
  direction: string;
  estimatedDistance: string;
  dominantColor: string | null;
  hazardLevel: string;
  detectedAt: string;
}

export interface StoredAlertRow {
  alertId: number;
  alertMessage: string;
  alertPriority: number;
  createdAt: string;
}

export interface StoredNavigationRow {
  navigationId: number;
  sourceLocation: string;
  destination: string;
  routeStatus: string;
  distanceSummary: string | null;
  createdAt: string;
}

export interface HistoryPayload {
  detections: StoredDetectionRow[];
  alerts: StoredAlertRow[];
  navigations: StoredNavigationRow[];
}

export interface WalkingStep {
  instruction: string;
  distanceText: string;
  distanceMeters: number;
  maneuver?: string;
  endLocation?: { lat: number; lng: number };
}

export interface ActiveNavigationRoute {
  navigationId?: number;
  originLabel: string;
  destinationName: string;
  destinationAddress: string;
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  totalDistanceText: string;
  totalDurationText: string;
  steps: WalkingStep[];
  currentStepIndex: number;
}
