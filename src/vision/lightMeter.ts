import type {
  FindObjectApiResult,
  FinderRadarLock,
  LightLevelCategory,
  LightLevelReading,
  ProximityBand,
  SupportedLanguage,
  TrackedDetection,
} from '../types/smartAssist.ts';

/**
 * Samples average perceptual luminance (Rec. 709) directly from an already drawn canvas
 * context with zero external calls (works 100% offline).
 */
export function measureAmbientLightFromCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): LightLevelReading | null {
  if (width <= 0 || height <= 0) return null;

  try {
    // Sample a centered 60% grid across the frame to avoid dark bezel edges
    const startX = Math.floor(width * 0.15);
    const startY = Math.floor(height * 0.15);
    const sampleW = Math.max(8, Math.floor(width * 0.7));
    const sampleH = Math.max(8, Math.floor(height * 0.7));
    const imageData = ctx.getImageData(startX, startY, sampleW, sampleH);
    const data = imageData.data;

    // Stride every 8 pixels for fast sub-millisecond computation
    let lumaSum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 32) {
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      lumaSum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      count++;
    }

    if (count === 0) return null;
    const avgLuma = lumaSum / count; // 0..255
    const percentage = Math.max(0, Math.min(100, Math.round((avgLuma / 255) * 100)));

    let category: LightLevelCategory;
    let label: string;
    let guidance: string;

    if (percentage < 18) {
      category = 'dark';
      label = 'Pitch Dark';
      guidance = 'Very little light detected. Room lights appear off.';
    } else if (percentage < 38) {
      category = 'dim';
      label = 'Dim / Low Light';
      guidance = 'Lighting is dim. Turn on a light or use Screen Torch for reading labels.';
    } else if (percentage < 72) {
      category = 'normal';
      label = 'Normal Indoor';
      guidance = 'Good indoor lighting for navigation and reading.';
    } else {
      category = 'bright';
      label = 'Bright Light';
      guidance = 'Bright light detected. Room lights appear on or you are in daylight.';
    }

    return {
      percentage,
      category,
      label,
      guidance,
      measuredAt: Date.now(),
    };
  } catch {
    return null;
  }
}

export function formatLightReadingSpeech(
  reading: LightLevelReading,
  language: SupportedLanguage,
): string {
  if (language === 'hi-IN') {
    const desc =
      reading.category === 'dark'
        ? 'बहुत अंधेरा है। कमरे की लाइट बंद लगती है।'
        : reading.category === 'dim'
          ? 'रोशनी कम है। लेबल पढ़ने के लिए लाइट या स्क्रीन टॉर्च चालू करें।'
          : reading.category === 'normal'
            ? 'अच्छी सामान्य रोशनी है।'
            : 'तेज़ रोशनी है। कमरे की लाइट चालू है या दिन का उजाला है।';
    return `कमरे की रोशनी ${reading.percentage} प्रतिशत है। ${desc}`;
  }
  if (language === 'mr-IN') {
    const desc =
      reading.category === 'dark'
        ? 'खूप अंधार आहे. खोलीतील दिवा बंद दिसत आहे.'
        : reading.category === 'dim'
          ? 'प्रकाश कमी आहे. लेबल वाचण्यासाठी दिवा किंवा स्क्रीन टॉर्च सुरू करा.'
          : reading.category === 'normal'
            ? 'चांगला सामान्य प्रकाश आहे.'
            : 'भरपूर उजेड आहे. दिवा चालू आहे किंवा दिवसाचा प्रकाश आहे.';
    return `प्रकाशाची पातळी ${reading.percentage} टक्के आहे. ${desc}`;
  }
  return `Ambient lighting is ${reading.label} at ${reading.percentage} percent. ${reading.guidance}`;
}

const OBJECT_SYNONYMS: Record<string, string[]> = {
  phone: ['cell phone', 'mobile phone', 'smartphone', 'phone', 'telephone'],
  mobile: ['cell phone', 'mobile phone', 'smartphone', 'phone'],
  bottle: ['bottle', 'water bottle', 'flask', 'thermos'],
  cup: ['cup', 'mug', 'glass', 'tumbler', 'wine glass', 'coffee cup'],
  mug: ['cup', 'mug', 'glass', 'coffee cup'],
  bag: ['backpack', 'handbag', 'suitcase', 'bag', 'purse', 'tote'],
  backpack: ['backpack', 'bag', 'handbag'],
  chair: ['chair', 'couch', 'sofa', 'stool', 'bench'],
  seat: ['chair', 'couch', 'sofa', 'bench'],
  table: ['dining table', 'table', 'desk'],
  desk: ['desk', 'table', 'dining table'],
  laptop: ['laptop', 'computer', 'notebook'],
  tv: ['tv', 'television', 'monitor', 'screen'],
  remote: ['remote', 'remote control', 'tv remote'],
  book: ['book', 'notebook', 'magazine'],
  keys: ['keys', 'key', 'keychain', 'car key'],
  wallet: ['wallet', 'purse', 'cardholder'],
  glasses: ['glasses', 'eyeglasses', 'spectacles', 'sunglasses', 'reading glasses'],
  spectacles: ['glasses', 'eyeglasses', 'spectacles', 'sunglasses'],
  medicine: ['medicine', 'pill', 'tablet', 'medicine bottle', 'medicine strip', 'capsule'],
  charger: ['charger', 'cable', 'adapter', 'power bank', 'usb cable'],
  headphones: ['headphones', 'earphones', 'earbuds', 'headset'],
  cane: ['cane', 'walking stick', 'white cane'],
  door: ['door', 'doorway', 'entrance', 'exit'],
  stairs: ['stairs', 'staircase', 'steps'],
  person: ['person', 'man', 'woman', 'child', 'people'],
  watch: ['watch', 'clock', 'wrist watch', 'smartwatch'],
  umbrella: ['umbrella'],
  shoes: ['shoe', 'shoes', 'sneaker', 'boot', 'slipper', 'sandal'],
  keyboard: ['keyboard'],
  mouse: ['mouse', 'computer mouse'],
  scissors: ['scissors'],
  pen: ['pen', 'pencil', 'marker'],
};

/**
 * Checks whether a detected object matches the user's "Find My Object" search target,
 * supporting singular/plural forms and everyday synonyms (e.g., "phone" -> "cell phone").
 */
export function matchesFindTarget(
  detectedName: string,
  targetQuery: string | null,
): boolean {
  if (!targetQuery) return false;
  const det = detectedName.trim().toLowerCase();
  const query = targetQuery.trim().toLowerCase().replace(/^(my|the|a|an)\s+/, '');
  if (!det || !query) return false;

  if (det === query || det.includes(query) || query.includes(det)) {
    return true;
  }

  // Handle simple trailing 's' plurals
  const singularQuery = query.endsWith('s') && query.length > 3 ? query.slice(0, -1) : query;
  const singularDet = det.endsWith('s') && det.length > 3 ? det.slice(0, -1) : det;
  if (
    singularDet === singularQuery ||
    singularDet.includes(singularQuery) ||
    singularQuery.includes(singularDet)
  ) {
    return true;
  }

  const synonyms = OBJECT_SYNONYMS[query] ?? OBJECT_SYNONYMS[singularQuery] ?? [];
  return synonyms.some((syn) => det === syn || det.includes(syn) || syn.includes(det));
}

/**
 * Finds the best matching tracked detection for the active Find My Object query.
 */
export function findBestMatchingDetection(
  detections: TrackedDetection[],
  targetQuery: string | null,
): TrackedDetection | null {
  if (!targetQuery) return null;
  const matches = detections.filter((d) => matchesFindTarget(d.objectName, targetQuery));
  if (matches.length === 0) return null;
  return matches.sort((a, b) => b.confidence - a.confidence)[0] ?? null;
}

function proximityToCloseness(proximity: ProximityBand, areaFrac: number): number {
  const base =
    proximity === 'Very near'
      ? 0.92
      : proximity === 'Near'
        ? 0.72
        : proximity === 'Medium distance'
          ? 0.45
          : 0.22;
  const areaBoost = Math.min(0.15, Math.sqrt(Math.max(0, areaFrac)) * 0.25);
  return Math.max(0.15, Math.min(1, Number((base + areaBoost).toFixed(2))));
}

function describeHorizontalOffset(panX: number): {
  isCentered: boolean;
  instruction: string;
} {
  if (Math.abs(panX) <= 0.18) {
    return { isCentered: true, instruction: 'Centered straight ahead' };
  }
  if (panX < -0.52) {
    return { isCentered: false, instruction: 'Turn left (far left)' };
  }
  if (panX < -0.18) {
    return { isCentered: false, instruction: 'Move slightly left' };
  }
  if (panX > 0.52) {
    return { isCentered: false, instruction: 'Turn right (far right)' };
  }
  return { isCentered: false, instruction: 'Move slightly right' };
}

function describeVerticalOffset(panY: number): string | null {
  if (panY < -0.35) return 'Tilt camera slightly up';
  if (panY > 0.35) return 'Tilt camera slightly down';
  return null;
}

/**
 * Builds a unified FinderRadarLock from a live on-device TrackedDetection.
 */
export function buildFinderLockFromEdge(
  det: TrackedDetection,
  targetQuery: string,
  frameW: number,
  frameH: number,
): FinderRadarLock {
  const safeW = Math.max(1, frameW);
  const safeH = Math.max(1, frameH);
  const [x, y, w, h] = det.bbox;
  const cxNorm = Math.max(0, Math.min(1, (x + w / 2) / safeW));
  const cyNorm = Math.max(0, Math.min(1, (y + h / 2) / safeH));
  const panX = Number((cxNorm * 2 - 1).toFixed(2));
  const panY = Number((cyNorm * 2 - 1).toFixed(2));
  const areaFrac = (w * h) / (safeW * safeH);
  const closeness = proximityToCloseness(det.proximity, areaFrac);
  const { isCentered, instruction } = describeHorizontalOffset(panX);
  const verticalInstruction = describeVerticalOffset(panY);

  const ymin = Math.max(0, Math.min(1000, Math.round((y / safeH) * 1000)));
  const xmin = Math.max(0, Math.min(1000, Math.round((x / safeW) * 1000)));
  const ymax = Math.max(ymin + 5, Math.min(1000, Math.round(((y + h) / safeH) * 1000)));
  const xmax = Math.max(xmin + 5, Math.min(1000, Math.round(((x + w) / safeW) * 1000)));

  const distPart =
    det.metricReliable && det.approxMeters !== null
      ? `about ${det.approxMeters} meters away`
      : det.proximity.toLowerCase();

  const guidanceSpeech = isCentered
    ? `Locked on ${targetQuery} straight ahead, ${distPart}.${verticalInstruction ? ` ${verticalInstruction}.` : ''}`
    : `${targetQuery} detected. ${instruction}, ${distPart}.${verticalInstruction ? ` ${verticalInstruction}.` : ''}`;

  return {
    targetQuery,
    matchedLabel: det.objectName,
    source: 'edge',
    confidence: det.confidence,
    panX,
    panY,
    closeness,
    isCentered,
    horizontalInstruction: instruction,
    verticalInstruction,
    proximity: det.proximity,
    approxMeters: det.approxMeters,
    landmarkHint: null,
    guidanceSpeech,
    bboxPixels: det.bbox,
    box2dNorm: [ymin, xmin, ymax, xmax],
    updatedAt: Date.now(),
  };
}

/**
 * Builds a unified FinderRadarLock from the dedicated /api/find-object Gemini Vision response.
 */
export function buildFinderLockFromApi(
  result: FindObjectApiResult,
): FinderRadarLock | null {
  if (!result.found) return null;

  let panX = 0;
  let panY = 0;
  let areaFrac = 0.08;

  if (result.box2d) {
    const [ymin, xmin, ymax, xmax] = result.box2d;
    const cx = (xmin + xmax) / 2000; // 0..1
    const cy = (ymin + ymax) / 2000; // 0..1
    panX = Number((cx * 2 - 1).toFixed(2));
    panY = Number((cy * 2 - 1).toFixed(2));
    areaFrac = ((ymax - ymin) * (xmax - xmin)) / 1_000_000;
  } else {
    panX =
      result.horizontalZone === 'far_left'
        ? -0.75
        : result.horizontalZone === 'left'
          ? -0.4
          : result.horizontalZone === 'right'
            ? 0.4
            : result.horizontalZone === 'far_right'
              ? 0.75
              : 0;
    panY =
      result.verticalZone === 'top'
        ? -0.5
        : result.verticalZone === 'bottom'
          ? 0.5
          : 0;
  }

  const closeness = proximityToCloseness(result.proximity, areaFrac);
  const { isCentered, instruction } = describeHorizontalOffset(panX);
  const verticalInstruction = describeVerticalOffset(panY);

  return {
    targetQuery: result.targetQuery,
    matchedLabel: result.matchedLabel,
    source: 'ai_finder',
    confidence: result.confidence,
    panX,
    panY,
    closeness,
    isCentered,
    horizontalInstruction: instruction,
    verticalInstruction,
    proximity: result.proximity,
    approxMeters: result.approxMeters,
    landmarkHint: result.landmarkHint,
    guidanceSpeech: result.guidanceSpeech,
    bboxPixels: null,
    box2dNorm: result.box2d,
    updatedAt: Date.now(),
  };
}
