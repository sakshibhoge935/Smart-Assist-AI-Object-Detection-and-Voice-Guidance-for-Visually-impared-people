export type DirectionZone = 'left' | 'ahead' | 'right';

export type ProximityBand = 'Very near' | 'Near' | 'Medium distance' | 'Far';

export type HazardSeverity = 'critical' | 'warning' | 'caution' | 'normal';

export type AlertPriority = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type AlertSource =
  | 'hazard'
  | 'detection'
  | 'scene'
  | 'ocr'
  | 'medicine'
  | 'currency'
  | 'document'
  | 'qa'
  | 'finder'
  | 'utility'
  | 'sos'
  | 'reminder'
  | 'navigation'
  | 'command';

export type ProcessingMode = 'hybrid' | 'edge_only';

export type DetectionSource = 'edge' | 'cloud' | 'fused';

export type ActiveFeatureMode =
  | 'live_detection'
  | 'find_object'
  | 'precision_scan'
  | 'describe_scene'
  | 'read_sign'
  | 'read_document'
  | 'medicine'
  | 'currency'
  | 'visual_qa'
  | 'navigation';

export type HapticPatternId =
  | 'single_short'
  | 'double_tap'
  | 'triple_fast'
  | 'long_hold'
  | 'heartbeat'
  | 'rapid_sos'
  | 'off';

export type HapticPatternPreset =
  | 'pulse_cadence'
  | 'urgent_burst'
  | 'gentle_taps'
  | 'morse_distinct'
  | 'custom';

export type HapticIntensity = 'subtle' | 'standard' | 'strong';

export interface HapticPreferences {
  preset: HapticPatternPreset;
  intensity: HapticIntensity;
  distancePatterns: {
    veryNear: HapticPatternId;
    near: HapticPatternId;
    medium: HapticPatternId;
    far: HapticPatternId;
  };
  severityPatterns: {
    critical: HapticPatternId;
    warning: HapticPatternId;
    caution: HapticPatternId;
  };
}

export type VoiceEngineMode = 'auto' | 'ai_natural' | 'browser';

export type AiVoicePersona = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type VoiceInputMode = 'auto' | 'browser' | 'ai_mic';

export type SupportedLanguage =
  | 'en-IN'
  | 'hi-IN'
  | 'mr-IN'
  | 'ta-IN'
  | 'te-IN'
  | 'kn-IN'
  | 'gu-IN'
  | 'bn-IN'
  | 'ml-IN'
  | 'pa-IN'
  | 'ur-IN'
  | 'es-ES'
  | 'fr-FR'
  | 'de-DE'
  | 'ar-SA';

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

export interface MedicineRecognitionResult {
  detected: boolean;
  medicineName: string;
  activeIngredients: string | null;
  dosageInfo: string | null;
  expiryDate: string | null;
  expiryStatus: 'valid' | 'expired' | 'unclear';
  usageSummary: string;
  warnings: string;
  spokenSummary: string;
  timestamp: string;
}

export interface CurrencyItem {
  currency: string;
  denomination: number;
  count: number;
  form: 'note' | 'coin';
  confidence: 'high' | 'medium';
}

export interface CurrencyRecognitionResult {
  detected: boolean;
  currencyCode: string | null;
  totalAmount: number | null;
  items: CurrencyItem[];
  spokenSummary: string;
  timestamp: string;
}

export interface DocumentReadResult {
  detected: boolean;
  documentType:
    | 'document'
    | 'menu'
    | 'food_product'
    | 'receipt'
    | 'label'
    | 'unknown';
  title: string;
  extractedText: string;
  expiryOrDate: string | null;
  allergensOrWarnings: string | null;
  keyPoints: string[];
  spokenSummary: string;
  timestamp: string;
}

export interface VisualQaResult {
  question: string;
  answer: string;
  confidence: 'high' | 'medium' | 'low';
  safetyNote: string | null;
  timestamp: string;
}

export type LightLevelCategory = 'dark' | 'dim' | 'normal' | 'bright';

export interface LightLevelReading {
  percentage: number; // 0 to 100
  category: LightLevelCategory;
  label: string;
  guidance: string;
  measuredAt: number;
}

export type HorizontalGuidance = 'far_left' | 'left' | 'center' | 'right' | 'far_right';
export type VerticalGuidance = 'top' | 'middle' | 'bottom';

export interface FindObjectApiResult {
  found: boolean;
  targetQuery: string;
  matchedLabel: string;
  confidence: number;
  box2d: [number, number, number, number] | null; // [ymin, xmin, ymax, xmax] 0-1000
  horizontalZone: HorizontalGuidance;
  verticalZone: VerticalGuidance;
  proximity: ProximityBand;
  approxMeters: number | null;
  landmarkHint: string | null;
  guidanceSpeech: string;
  timestamp: string;
}

export interface FinderRadarLock {
  targetQuery: string;
  matchedLabel: string;
  source: 'edge' | 'ai_finder';
  confidence: number;
  /** Normalized horizontal center -1 (far left) to +1 (far right) */
  panX: number;
  /** Normalized vertical center -1 (top) to +1 (bottom) */
  panY: number;
  /** 0 to 1 closeness score derived from box area / proximity */
  closeness: number;
  isCentered: boolean;
  horizontalInstruction: string;
  verticalInstruction: string | null;
  proximity: ProximityBand;
  approxMeters: number | null;
  landmarkHint: string | null;
  guidanceSpeech: string;
  /** Pixel-space bbox [x, y, w, h] if locked from AI or edge */
  bboxPixels: [number, number, number, number] | null;
  /** Normalized 0..1000 [ymin, xmin, ymax, xmax] for resolution-independent canvas drawing */
  box2dNorm: [number, number, number, number] | null;
  updatedAt: number;
}

export interface EmergencyContactItem {
  contactId: number;
  name: string;
  relationship: string;
  phoneNumber: string;
  isPrimary: boolean;
  createdAt?: string;
}

export interface ReminderItem {
  reminderId: number;
  title: string;
  dueAt: string | null;
  completed: boolean;
  createdAt?: string;
}

export interface StoredMedicineScanRow {
  scanId: number;
  medicineName: string;
  dosageInfo: string | null;
  expiryDate: string | null;
  usageSummary: string;
  warnings: string | null;
  scannedAt: string;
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
  | 'precision_scan'
  | 'describe_scene'
  | 'check_front'
  | 'check_left'
  | 'check_right'
  | 'read_sign'
  | 'read_document'
  | 'ask_vision'
  | 'find_object'
  | 'stop_find_object'
  | 'check_lighting'
  | 'toggle_screen_torch'
  | 'tell_time'
  | 'check_battery'
  | 'daily_briefing'
  | 'identify_medicine'
  | 'identify_currency'
  | 'identify_person'
  | 'describe_object'
  | 'repeat_last'
  | 'navigate_home'
  | 'navigate_destination'
  | 'find_nearest'
  | 'stop_navigation'
  | 'next_step'
  | 'previous_step'
  | 'repeat_step'
  | 'where_am_i'
  | 'announce_nearby_pois'
  | 'toggle_landmark_alerts'
  | 'trigger_sos'
  | 'add_reminder'
  | 'list_reminders'
  | 'clear_reminders'
  | 'open_tab'
  | 'set_processing_mode'
  | 'set_language'
  | 'set_speech_rate'
  | 'set_volume'
  | 'toggle_voice'
  | 'toggle_spatial_audio'
  | 'toggle_haptics'
  | 'toggle_theme'
  | 'toggle_continuous_listening'
  | 'help'
  | 'unknown';

export interface VoiceCommandResult {
  intent: VoiceIntentType;
  spokenResponse: string;
  destination?: string;
  searchQuery?: string;
  targetObject?: string;
  visualQuestion?: string;
  tab?: 'vision' | 'navigation' | 'safety' | 'history' | 'settings';
  processingMode?: ProcessingMode;
  language?: SupportedLanguage;
  reminderTitle?: string;
  reminderMinutes?: number;
  direction?: 'up' | 'down' | 'on' | 'off' | 'dark' | 'light';
}

export interface SmartAssistSettings {
  confidenceThreshold: number;
  detectionIntervalMs: number;
  autoSceneIntervalSec: number;
  processingMode: ProcessingMode;
  language: SupportedLanguage;
  continuousListening: boolean;
  enableSpatialAudio: boolean;
  enableHaptics: boolean;
  haptics: HapticPreferences;
  enableFacialExpression: boolean;
  enableAutoScene: boolean;
  saveHistoryToDb: boolean;
  voiceEnabled: boolean;
  voiceEngine: VoiceEngineMode;
  aiVoicePersona: AiVoicePersona;
  browserVoiceURI: string;
  voiceInputMode: VoiceInputMode;
  speechRate: number;
  speechPitch: number;
  speechVolume: number;
  announceNearbyLandmarks: boolean;
  announceNearbyTransit: boolean;
  nearbyAnnouncementRadiusMeters: number;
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

export type NearbyPoiCategory = 'transit' | 'landmark';

export interface NearbyNavigationPoi {
  id: string;
  name: string;
  category: NearbyPoiCategory;
  primaryTypeLabel: string;
  location: { lat: number; lng: number };
  distanceMeters: number;
  relativeDirection: 'ahead' | 'left' | 'right' | 'nearby';
  announced: boolean;
}
