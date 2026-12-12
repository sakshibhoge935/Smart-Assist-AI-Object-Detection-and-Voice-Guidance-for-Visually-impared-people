import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  CloudDetectedObject,
  CloudDetectionResponse,
  CurrencyRecognitionResult,
  MedicineRecognitionResult,
  OcrResult,
  SceneAnalysisResult,
  SupportedLanguage,
  VoiceCommandResult,
  VoiceIntentType,
} from '../types/smartAssist.ts';

let cachedAi: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

// When primary model hits free-tier 429, route directly to fallback for 10 minutes
let primaryQuotaBlockedUntil = 0;

function isQuotaExhaustedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('Quota exceeded') ||
    msg.includes('quota')
  );
}

export function parseGeminiHttpError(
  err: unknown,
  fallbackMessage: string,
): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);

  if (isQuotaExhaustedError(err)) {
    return {
      status: 429,
      message:
        'Cloud AI rate or daily free-tier quota was reached. On-device object detection remains active; you can select a billing-enabled key in Settings > Secrets for higher cloud quota.',
    };
  }

  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('403') ||
    raw.includes('GEMINI_API_KEY is not configured')
  ) {
    return {
      status: 403,
      message:
        'Cloud AI API key is missing or invalid. Please check your Gemini API key in Settings > Secrets.',
    };
  }

  if (raw.includes('404') || raw.includes('NOT_FOUND')) {
    return {
      status: 502,
      message: 'Cloud AI model temporarily unavailable. Please try again.',
    };
  }

  // Never leak raw JSON error envelopes to the UI or speech synthesis
  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string } };
      const inner = parsed?.error?.message?.split('\n')[0]?.trim();
      if (inner && inner.length < 220) {
        return { status: 502, message: inner };
      }
    } catch {
      // ignore JSON parse failure
    }
    return { status: 502, message: fallbackMessage };
  }

  return {
    status: 502,
    message: raw && raw.length < 220 ? raw : fallbackMessage,
  };
}

async function generateJsonWithFallback(params: {
  contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
  systemInstruction: string;
  responseSchema: Record<string, unknown>;
}): Promise<string> {
  const ai = getAiClient();
  const useFallbackFirst = Date.now() < primaryQuotaBlockedUntil;
  const modelsToTry = useFallbackFirst
    ? [FALLBACK_MODEL]
    : [PRIMARY_MODEL, FALLBACK_MODEL];

  let lastError: unknown = null;

  for (const model of modelsToTry) {
    try {
      const config: Record<string, unknown> = {
        systemInstruction: params.systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: params.responseSchema,
      };
      // gemini-4-hydrogen supports ThinkingLevel.LOW; gemini-3.5-flash-lite defaults to MINIMAL
      if (model === PRIMARY_MODEL) {
        config['thinkingConfig'] = { thinkingLevel: ThinkingLevel.LOW };
      }

      const response = await ai.models.generateContent({
        model,
        contents: params.contents,
        config: config as Parameters<GoogleGenAI['models']['generateContent']>[0]['config'],
      });
      return (response.text ?? '{}').trim();
    } catch (err) {
      lastError = err;
      if (model === PRIMARY_MODEL && isQuotaExhaustedError(err)) {
        primaryQuotaBlockedUntil = Date.now() + 10 * 60 * 1000;
        continue;
      }
      throw err;
    }
  }

  throw lastError ?? new Error('Cloud AI request failed.');
}

const LANGUAGE_DIRECTIVES: Record<SupportedLanguage, string> = {
  'en-IN': 'Respond in clear, natural English suitable for text-to-speech voice guidance.',
  'hi-IN':
    'Respond in clear, natural Hindi (Devanagari script) suitable for text-to-speech voice guidance.',
  'mr-IN':
    'Respond in clear, natural Marathi (Devanagari script) suitable for text-to-speech voice guidance.',
  'ta-IN':
    'Respond in clear, natural Tamil (Tamil script) suitable for text-to-speech voice guidance.',
  'te-IN':
    'Respond in clear, natural Telugu (Telugu script) suitable for text-to-speech voice guidance.',
  'kn-IN':
    'Respond in clear, natural Kannada (Kannada script) suitable for text-to-speech voice guidance.',
  'gu-IN':
    'Respond in clear, natural Gujarati (Gujarati script) suitable for text-to-speech voice guidance.',
  'bn-IN':
    'Respond in clear, natural Bengali (Bengali script) suitable for text-to-speech voice guidance.',
  'es-ES':
    'Respond in clear, natural Spanish suitable for text-to-speech voice guidance.',
  'fr-FR':
    'Respond in clear, natural French suitable for text-to-speech voice guidance.',
};

function languageDirective(language?: SupportedLanguage): string {
  return LANGUAGE_DIRECTIVES[language ?? 'en-IN'] ?? LANGUAGE_DIRECTIVES['en-IN'];
}

export interface SceneDescribeInput {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  includeFacialExpression: boolean;
  focusMode?: 'general' | 'person' | 'object' | 'front' | 'left' | 'right';
  detectedObjectsSummary?: string;
  language?: SupportedLanguage;
}

/**
 * High-accuracy Cloud 2D Object Detection using Gemini Vision normalized bounding boxes.
 * Detects objects that lightweight on-device COCO models miss (doors, staircases, steps,
 * desks, signboards, glasses, narrow passages, potholes, bags, bottles, people, vehicles)
 * with tight, non-overlapping [ymin, xmin, ymax, xmax] (0-1000) coordinates.
 */
export async function detectObjectsWithGemini(
  imageBase64: string,
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp',
): Promise<CloudDetectionResponse> {
  const systemInstruction = `You are a precision 2D object and obstacle detector for Smart Assist, an assistive vision system for visually impaired people.
Locate the most important, clearly visible physical objects and obstacles in the image with tight, accurate 2D bounding boxes.

Strict accuracy rules:
1. Return box_2d as [ymin, xmin, ymax, xmax] scaled from 0 to 1000 (integers). Ensure ymin < ymax and xmin < xmax, tightly hugging each distinct object.
2. Detect up to 10 of the most salient, actionable objects (prioritize people, vehicles, bicycles, motorcycles, chairs, tables/desks, doors, staircases/steps, signboards, laptops, mobile phones, bottles, bags, animals, traffic lights, and floor obstacles).
3. Do NOT output duplicate or heavily overlapping boxes for the same physical object, and do NOT box empty walls/ceilings/sky/floors unless there is a specific hazard (like stairs, steps, or a pothole).
4. Use clean, concise singular object names (e.g., "person", "chair", "door", "staircase", "laptop", "mobile phone", "bottle", "backpack", "car", "signboard", "table").
5. NEVER include skin tone, race, or colour words in objectName (for example, NEVER output "brown man", "black person", "white woman", "brown chair", etc. — always output plain neutral names like "person", "chair", "table").
6. Set approxMeters to an approximate number (e.g., 1.5, 2.5) ONLY if visual cues reasonably support a rough estimate; otherwise set approxMeters to null. Never invent false precision.
7. Set hazardLevel to "critical" only for immediate very-near path obstacles or approaching hazards; "warning" for nearby vehicles/stairs/steps; "caution" for near obstacles ahead; "normal" otherwise.`;

  const rawText = await generateJsonWithFallback({
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        },
        {
          text: 'Detect all clearly visible salient objects and obstacles with tight [ymin, xmin, ymax, xmax] (0-1000) bounding boxes.',
        },
      ],
    },
    systemInstruction,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        pathwayStatus: {
          type: Type.STRING,
          enum: ['clear', 'partially_obstructed', 'obstructed', 'unclear'],
        },
        objects: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              objectName: { type: Type.STRING },
              confidence: { type: Type.NUMBER },
              box_2d: {
                type: Type.ARRAY,
                items: { type: Type.INTEGER },
                description: '[ymin, xmin, ymax, xmax] normalized 0 to 1000',
              },
              proximity: {
                type: Type.STRING,
                enum: ['Very near', 'Near', 'Medium distance', 'Far'],
              },
              approxMeters: { type: Type.NUMBER, nullable: true },
              hazardLevel: {
                type: Type.STRING,
                enum: ['critical', 'warning', 'caution', 'normal'],
              },
            },
            required: [
              'objectName',
              'confidence',
              'box_2d',
              'proximity',
              'hazardLevel',
            ],
          },
        },
      },
      required: ['pathwayStatus', 'objects'],
    },
  });
  const parsed = JSON.parse(rawText) as {
    pathwayStatus?: 'clear' | 'partially_obstructed' | 'obstructed' | 'unclear';
    objects?: Array<{
      objectName?: string;
      confidence?: number;
      box_2d?: number[];
      proximity?: 'Very near' | 'Near' | 'Medium distance' | 'Far';
      approxMeters?: number | null;
      hazardLevel?: 'critical' | 'warning' | 'caution' | 'normal';
    }>;
  };

  const COLOR_PREFIX_REGEX =
    /^(red|orange|yellow|green|blue|brown|black|white|grey|gray|dark|light|tan|beige|pink|purple)\s+/i;

  const objects: CloudDetectedObject[] = (Array.isArray(parsed.objects) ? parsed.objects : [])
    .filter((item) => Array.isArray(item.box_2d) && item.box_2d.length === 4)
    .map((item) => {
      const rawBox = item.box_2d!;
      const ymin = Math.max(0, Math.min(995, Math.round(rawBox[0] ?? 0)));
      const xmin = Math.max(0, Math.min(995, Math.round(rawBox[1] ?? 0)));
      const ymax = Math.max(ymin + 5, Math.min(1000, Math.round(rawBox[2] ?? 1000)));
      const xmax = Math.max(xmin + 5, Math.min(1000, Math.round(rawBox[3] ?? 1000)));

      const cleanedName = (item.objectName ?? 'object')
        .trim()
        .toLowerCase()
        .replace(COLOR_PREFIX_REGEX, '')
        .slice(0, 40);

      return {
        objectName: cleanedName || 'object',
        confidence: Math.max(0.5, Math.min(0.99, Number(item.confidence) || 0.85)),
        box2d: [ymin, xmin, ymax, xmax] as [number, number, number, number],
        dominantColor: null,
        proximity: item.proximity ?? 'Medium distance',
        approxMeters:
          typeof item.approxMeters === 'number' &&
          item.approxMeters >= 0.3 &&
          item.approxMeters <= 25
            ? Math.round(item.approxMeters * 2) / 2
            : null,
        hazardLevel: item.hazardLevel ?? 'normal',
      };
    })
    .filter((o) => {
      const h = o.box2d[2] - o.box2d[0];
      const w = o.box2d[3] - o.box2d[1];
      const areaFrac = (h * w) / 1_000_000;
      return h >= 25 && w >= 25 && areaFrac >= 0.004 && areaFrac <= 0.94;
    })
    .slice(0, 10);

  return {
    objects,
    pathwayStatus: parsed.pathwayStatus ?? 'unclear',
    timestamp: new Date().toISOString(),
  };
}

export async function analyzeSceneFrame(
  input: SceneDescribeInput,
): Promise<SceneAnalysisResult> {

  const focusGuidance =
    input.focusMode === 'person'
      ? 'Focus specifically on any visible people: their approximate position, clothing colors, objects held, visible activities, and interactions.'
      : input.focusMode === 'object'
        ? 'Focus specifically on the most prominent nearby object(s): type, visible color, position, and whether it obstructs the path.'
        : input.focusMode === 'front'
          ? 'Focus primarily on what is directly in front of the camera and whether the immediate path ahead appears clear or obstructed.'
          : input.focusMode === 'left'
            ? 'Focus primarily on what is visible on the left side of the camera view.'
            : input.focusMode === 'right'
              ? 'Focus primarily on what is visible on the right side of the camera view.'
              : 'Provide a clear, practical overview of the surroundings for a visually impaired listener.';

  const expressionInstruction = input.includeFacialExpression
    ? 'If a face is clearly visible with adequate lighting, report ONLY an apparent visible expression phrased cautiously (e.g., "appears happy", "appears neutral", or "unclear"). NEVER assert actual internal emotions or mental state.'
    : 'Facial expression analysis is DISABLED. Set apparentExpression to null for every person.';

  const systemInstruction = `You are Smart Assist, an assistive vision-language module helping a visually impaired person understand their live webcam surroundings.
${languageDirective(input.language)}

Strict safety and honesty rules:
1. Keep spoken descriptions concise, calm, concrete, and directly useful (2-4 short sentences for sceneSummary).
2. NEVER hallucinate or guess details that are blurry, occluded, or poorly lit; explicitly say the detail is unclear.
3. NEVER claim that a road or intersection is safe to cross. If vehicles, traffic lights, or streets are visible, remind the user to stop and check traffic.
4. Do NOT fabricate exact metric distances; use approximate terms only when visual cues clearly support them (e.g., "very close", "a few steps ahead", "roughly two to three metres ahead") or say distance is uncertain.
5. Identify potential hazards carefully: obstacles blocking the walking path, approaching vehicles/motorcycles/bicycles, stairs/steps, potholes/uneven surfaces, closed doors, narrow passages, and low hanging objects.
6. Do NOT make unsupported assumptions about a person's identity, intentions, or unseen activities. NEVER mention skin tone, complexion, race, or attach colour adjectives to people (never say "brown man", "black woman", "white person", etc.). Refer to people neutrally (e.g., "a person") and focus on position, posture, held objects, and visible actions.
7. ${expressionInstruction}
8. For readableText, only include clearly legible text (shop names, signboards, bus route numbers, room numbers, building names, direction boards). Omit blurry or uncertain text completely.
9. ${focusGuidance}`;

  const detectionContext = input.detectedObjectsSummary
    ? `Live object detector context (verify visually against the image before mentioning): ${input.detectedObjectsSummary}`
    : 'Analyze the camera frame directly.';

  const rawText = await generateJsonWithFallback({
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: input.mimeType,
            data: input.imageBase64,
          },
        },
        {
          text: `${detectionContext}\nReturn a structured assistive scene report.`,
        },
      ],
    },
    systemInstruction,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        sceneSummary: {
          type: Type.STRING,
          description:
            'Concise 2-4 sentence spoken description of objects, people, clothing colors, background, and pathway clearance.',
        },
        pathwayStatus: {
          type: Type.STRING,
          enum: ['clear', 'partially_obstructed', 'obstructed', 'unclear'],
        },
        peopleCount: {
          type: Type.INTEGER,
        },
        people: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              position: { type: Type.STRING },
              clothing: { type: Type.STRING },
              holding: { type: Type.STRING },
              activity: { type: Type.STRING },
              apparentExpression: { type: Type.STRING, nullable: true },
            },
            required: ['position', 'clothing', 'holding', 'activity'],
          },
        },
        hazards: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              type: { type: Type.STRING },
              direction: { type: Type.STRING },
              severity: {
                type: Type.STRING,
                enum: ['critical', 'warning', 'caution'],
              },
              warning: { type: Type.STRING },
            },
            required: ['type', 'direction', 'severity', 'warning'],
          },
        },
        readableText: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              text: { type: Type.STRING },
              category: {
                type: Type.STRING,
                enum: [
                  'signboard',
                  'shop_name',
                  'bus_route',
                  'room_number',
                  'building_name',
                  'direction_board',
                  'printed_text',
                ],
              },
              confidence: {
                type: Type.STRING,
                enum: ['high', 'medium'],
              },
            },
            required: ['text', 'category', 'confidence'],
          },
        },
        priorityAlert: {
          type: Type.STRING,
          nullable: true,
          description:
            'Short immediate warning ONLY if an urgent obstacle, stairs, or approaching vehicle is clearly visible; otherwise null.',
        },
        environmentNote: {
          type: Type.STRING,
          description:
            'Brief note on lighting, indoor/outdoor setting, or visibility limitations.',
        },
      },
      required: [
        'sceneSummary',
        'pathwayStatus',
        'peopleCount',
        'people',
        'hazards',
        'readableText',
        'environmentNote',
      ],
    },
  });
  const parsed = JSON.parse(rawText) as Omit<SceneAnalysisResult, 'timestamp'>;

  return {
    sceneSummary: parsed.sceneSummary || 'Unable to describe the scene clearly.',
    pathwayStatus: parsed.pathwayStatus || 'unclear',
    peopleCount: typeof parsed.peopleCount === 'number' ? parsed.peopleCount : 0,
    people: Array.isArray(parsed.people)
      ? parsed.people.map((p) => ({
          ...p,
          apparentExpression: input.includeFacialExpression
            ? (p.apparentExpression ?? null)
            : null,
        }))
      : [],
    hazards: Array.isArray(parsed.hazards) ? parsed.hazards : [],
    readableText: Array.isArray(parsed.readableText) ? parsed.readableText : [],
    priorityAlert: parsed.priorityAlert ?? null,
    environmentNote: parsed.environmentNote || '',
    timestamp: new Date().toISOString(),
  };
}

export async function extractReadableTextFromFrame(
  imageBase64: string,
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp',
  language?: SupportedLanguage,
): Promise<OcrResult> {
  const systemInstruction = `You are an assistive OCR reader for a visually impaired user.
${languageDirective(language)}
Read clearly visible text in the image such as shop names, signboards, room numbers, building names, direction boards, bus route numbers, bus destination boards, and important printed notices.
Rules:
1. Only extract text that is genuinely legible. Do NOT guess or fabricate blurred, cut-off, or unreadable words.
2. If no clear text is visible, return an empty items array and set spokenSummary to a clear message stating no readable text or signboard is visible right now.
3. Keep spokenSummary natural and brief.`;

  const rawText = await generateJsonWithFallback({
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        },
        {
          text: 'Extract any clearly readable signs, labels, bus numbers, or printed text.',
        },
      ],
    },
    systemInstruction,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        spokenSummary: { type: Type.STRING },
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              text: { type: Type.STRING },
              category: {
                type: Type.STRING,
                enum: [
                  'signboard',
                  'shop_name',
                  'bus_route',
                  'room_number',
                  'building_name',
                  'direction_board',
                  'printed_text',
                ],
              },
              confidence: {
                type: Type.STRING,
                enum: ['high', 'medium'],
              },
            },
            required: ['text', 'category', 'confidence'],
          },
        },
      },
      required: ['spokenSummary', 'items'],
    },
  });
  const parsed = JSON.parse(rawText) as Omit<OcrResult, 'timestamp'>;

  return {
    spokenSummary:
      parsed.spokenSummary || 'No clearly readable text or signboard is visible right now.',
    items: Array.isArray(parsed.items) ? parsed.items : [],
    timestamp: new Date().toISOString(),
  };
}

/**
 * PDF Module 4 (Slide 16): Medicine Recognition
 * Reads medicine strips, bottles, or cartons aloud with expiry check and medical safety disclaimer.
 */
export async function identifyMedicineFromFrame(
  imageBase64: string,
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp',
  language?: SupportedLanguage,
): Promise<MedicineRecognitionResult> {
  const todayIso = new Date().toISOString().slice(0, 10);

  const systemInstruction = `You are the Smart Assist Medicine Recognition module helping a visually impaired user read medicine strips, bottles, or boxes.
${languageDirective(language)}
Today's reference date is ${todayIso}.

Strict medical safety rules:
1. Only report a medicine name, active ingredients, strength/dosage, or expiry date if clearly printed and legible. NEVER guess blurry medicine names or numbers.
2. If no medicine strip, bottle, or carton is visible, set detected to false and explain clearly in spokenSummary to hold the medicine label closer in good lighting.
3. If an expiry date is clearly visible and earlier than ${todayIso}, set expiryStatus to "expired" and explicitly warn DO NOT TAKE THIS MEDICINE. If future, set "valid". If not visible/unclear, set "unclear".
4. Keep usageSummary brief and factual (general common purpose if the medicine is clearly identified, or "Not printed on visible label").
5. ALWAYS include a brief reminder in warnings and spokenSummary to confirm dosage with a doctor, pharmacist, or caregiver before taking any medication.`;

  const rawText = await generateJsonWithFallback({
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        },
        {
          text: 'Inspect this image for any medicine package, strip, or bottle and read all clearly legible medicine details.',
        },
      ],
    },
    systemInstruction,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        detected: { type: Type.BOOLEAN },
        medicineName: { type: Type.STRING },
        activeIngredients: { type: Type.STRING, nullable: true },
        dosageInfo: { type: Type.STRING, nullable: true },
        expiryDate: { type: Type.STRING, nullable: true },
        expiryStatus: {
          type: Type.STRING,
          enum: ['valid', 'expired', 'unclear'],
        },
        usageSummary: { type: Type.STRING },
        warnings: { type: Type.STRING },
        spokenSummary: { type: Type.STRING },
      },
      required: [
        'detected',
        'medicineName',
        'expiryStatus',
        'usageSummary',
        'warnings',
        'spokenSummary',
      ],
    },
  });
  const parsed = JSON.parse(rawText) as Omit<MedicineRecognitionResult, 'timestamp'>;

  return {
    detected: Boolean(parsed.detected),
    medicineName: parsed.medicineName || 'No medicine detected',
    activeIngredients: parsed.activeIngredients ?? null,
    dosageInfo: parsed.dosageInfo ?? null,
    expiryDate: parsed.expiryDate ?? null,
    expiryStatus: parsed.expiryStatus ?? 'unclear',
    usageSummary: parsed.usageSummary || 'Not visible on the label.',
    warnings:
      parsed.warnings ||
      'Always verify medicine name, expiry date, and dosage with a doctor or pharmacist.',
    spokenSummary:
      parsed.spokenSummary ||
      'No medicine label could be read clearly. Please hold the medicine closer to the camera in good lighting.',
    timestamp: new Date().toISOString(),
  };
}

/**
 * PDF Module 4 (Slide 16): Currency Note & Coin Recognition
 * Identifies visible banknotes/coins (INR, USD, EUR, GBP, etc.) and totals multiple visible bills.
 */
export async function identifyCurrencyFromFrame(
  imageBase64: string,
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp',
  language?: SupportedLanguage,
): Promise<CurrencyRecognitionResult> {
  const systemInstruction = `You are the Smart Assist Currency Recognition module helping a visually impaired user identify banknotes and coins.
${languageDirective(language)}

Strict accuracy rules:
1. Identify all clearly visible currency notes or coins (including Indian Rupees ₹10, ₹20, ₹50, ₹100, ₹200, ₹500, ₹2000 as well as USD, EUR, GBP, etc.).
2. Count each distinct denomination accurately and compute totalAmount if all visible currency belongs to the same currency code; otherwise set totalAmount to null.
3. NEVER guess blurry, folded, or obscured currency notes. If no currency is clearly visible, set detected to false, items to [], and tell the user clearly to flatten the note in good light.
4. Make spokenSummary concise and unmistakable (e.g., "This is a 500 Indian rupee note." or "I see two 100 rupee notes and one 50 rupee note, totaling 250 Indian rupees.").`;

  const rawText = await generateJsonWithFallback({
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        },
        {
          text: 'Identify any currency notes or coins visible in this image and calculate the total value if clear.',
        },
      ],
    },
    systemInstruction,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        detected: { type: Type.BOOLEAN },
        currencyCode: { type: Type.STRING, nullable: true },
        totalAmount: { type: Type.NUMBER, nullable: true },
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              currency: { type: Type.STRING },
              denomination: { type: Type.NUMBER },
              count: { type: Type.INTEGER },
              form: { type: Type.STRING, enum: ['note', 'coin'] },
              confidence: { type: Type.STRING, enum: ['high', 'medium'] },
            },
            required: ['currency', 'denomination', 'count', 'form', 'confidence'],
          },
        },
        spokenSummary: { type: Type.STRING },
      },
      required: ['detected', 'items', 'spokenSummary'],
    },
  });
  const parsed = JSON.parse(rawText) as Omit<CurrencyRecognitionResult, 'timestamp'>;

  return {
    detected: Boolean(parsed.detected),
    currencyCode: parsed.currencyCode ?? null,
    totalAmount: typeof parsed.totalAmount === 'number' ? parsed.totalAmount : null,
    items: Array.isArray(parsed.items) ? parsed.items : [],
    spokenSummary:
      parsed.spokenSummary ||
      'No currency note or coin could be identified clearly. Please flatten the note in good light.',
    timestamp: new Date().toISOString(),
  };
}

/**
 * Fast local regex router for zero-latency voice commands covering EVERY Smart Assist feature
 * (English + common Hindi/Marathi phrases). Unmatched natural sentences fall back to Gemini.
 */
export function matchFastVoiceCommand(transcript: string): VoiceCommandResult | null {
  const clean = transcript.trim().toLowerCase().replace(/[?.!,।]+$/g, '');

  // --- Tab / Screen Switching (checked first so "Open Safety and SOS" opens the tab instead of firing SOS) ---
  if (/^(open|go to|show|switch to)\s*(live\s*vision|camera\s*tab|home screen|vision)$/.test(clean)) {
    return { intent: 'open_tab', tab: 'vision', spokenResponse: 'Opening Live Vision.' };
  }
  if (/^(open|go to|show|switch to)\s*(navigation|maps|route|walking navigation)$/.test(clean)) {
    return { intent: 'open_tab', tab: 'navigation', spokenResponse: 'Opening Walking Navigation.' };
  }
  if (
    /^(open|go to|show|switch to)\s*(safety(\s*(and|&)\s*sos)?|sos\s*tab|tools|reminders|contacts|emergency contacts)$/.test(
      clean,
    )
  ) {
    return { intent: 'open_tab', tab: 'safety', spokenResponse: 'Opening Safety, SOS, and Tools.' };
  }
  if (/^(open|go to|show|switch to)\s*(history|logs|records|activity)$/.test(clean)) {
    return { intent: 'open_tab', tab: 'history', spokenResponse: 'Opening Detection and Alert History.' };
  }
  if (/^(open|go to|show|switch to)\s*(settings|preferences|options)$/.test(clean)) {
    return { intent: 'open_tab', tab: 'settings', spokenResponse: 'Opening Settings.' };
  }

  // --- Emergency SOS (Priority 1) ---
  if (
    /(emergency|trigger sos|send sos|\bsos\b|call for help|i need help|help me now|मदद|आणीबाणी)/.test(
      clean,
    )
  ) {
    return {
      intent: 'trigger_sos',
      spokenResponse: 'Activating Emergency SOS now.',
    };
  }

  // --- Reminders (checked before medicine/currency so "Remind me to take medicine..." sets a reminder) ---
  if (/(read|list|show|what are)\s*(my\s*)?reminders/.test(clean)) {
    return {
      intent: 'list_reminders',
      spokenResponse: 'Reading your active reminders.',
    };
  }
  if (/(clear|delete|remove)\s*(all\s*)?reminders/.test(clean)) {
    return {
      intent: 'clear_reminders',
      spokenResponse: 'Clearing your reminders.',
    };
  }
  const reminderInMatch = clean.match(
    /(?:remind me to|set a? ?reminder to|add reminder(?: to)?)\s+(.+?)\s+in\s+(\d+)\s*(?:minute|minutes|min|mins)/,
  );
  if (reminderInMatch && reminderInMatch[1]) {
    const mins = Math.max(1, Math.min(1440, Number(reminderInMatch[2]) || 5));
    const title = reminderInMatch[1].trim();
    return {
      intent: 'add_reminder',
      reminderTitle: title,
      reminderMinutes: mins,
      spokenResponse: `Reminder set to ${title} in ${mins} minutes.`,
    };
  }
  const reminderSimpleMatch = clean.match(
    /(?:remind me to|set a? ?reminder to|add reminder(?: to)?)\s+(.+)/,
  );
  if (reminderSimpleMatch && reminderSimpleMatch[1]) {
    const title = reminderSimpleMatch[1].trim();
    return {
      intent: 'add_reminder',
      reminderTitle: title,
      spokenResponse: `Reminder saved: ${title}.`,
    };
  }

  // --- Camera Start / Stop / Precision Scan ---
  if (
    /^(start|begin|enable|activate|open|turn on)\s*(smart\s*assist|camera|detection|assist|vision|live vision)?$/.test(
      clean,
    ) ||
    /(कैमरा शुरू|कॅमेरा सुरू)/.test(clean)
  ) {
    return {
      intent: 'start',
      spokenResponse: 'Starting Smart Assist live vision.',
    };
  }
  if (
    /^(stop|pause|disable|turn off|close)\s*(smart\s*assist|camera|detection|assist|vision)$/.test(
      clean,
    ) ||
    /(कैमरा बंद|कॅमेरा बंद)/.test(clean)
  ) {
    return {
      intent: 'stop',
      spokenResponse: 'Stopping Smart Assist live vision.',
    };
  }
  if (/(precision scan|high accuracy scan|scan objects|detect objects|refine boxes)/.test(clean)) {
    return {
      intent: 'precision_scan',
      spokenResponse: 'Running precision object scan now.',
    };
  }

  // --- Navigation Controls & Steps ---
  if (/(stop|cancel|end)\s*(navigation|route|directions|walking)/.test(clean)) {
    return {
      intent: 'stop_navigation',
      spokenResponse: 'Stopping walking navigation.',
    };
  }
  if (/(next step|next direction|next turn|what is next)/.test(clean)) {
    return {
      intent: 'next_step',
      spokenResponse: 'Moving to the next walking step.',
    };
  }
  if (/(previous step|last step|go back a step|previous direction)/.test(clean)) {
    return {
      intent: 'previous_step',
      spokenResponse: 'Going back to the previous walking step.',
    };
  }
  if (/(repeat step|current step|current direction|read step)/.test(clean)) {
    return {
      intent: 'repeat_step',
      spokenResponse: 'Repeating the current walking step.',
    };
  }
  if (/(where am i|my location|current location|gps location|मेरा लोकेशन|माझे लोकेशन)/.test(clean)) {
    return {
      intent: 'where_am_i',
      spokenResponse: 'Checking your current GPS location.',
    };
  }

  // --- Specialized Recognition: Medicine, Currency, OCR ---
  if (
    /(medicine|tablet|pill|capsule|prescription|expiry|drug|दवा|औषध)/.test(clean)
  ) {
    return {
      intent: 'identify_medicine',
      spokenResponse: 'Scanning medicine label now.',
    };
  }
  if (
    /(currency|money|rupee|rupees|cash|banknote|count notes|which note|how much money|पैसे|नोट|रुपये)/.test(
      clean,
    )
  ) {
    return {
      intent: 'identify_currency',
      spokenResponse: 'Identifying currency notes now.',
    };
  }
  if (
    /(read|what does).*(sign|signboard|text|board|bus|label|notice|poster)/.test(clean) ||
    /^(read text|scan text|ocr|बोर्ड पढ़ो|मजकूर वाचा)$/.test(clean)
  ) {
    return {
      intent: 'read_sign',
      spokenResponse: 'Reading visible text and signboards.',
    };
  }

  // --- Scene Understanding & Directional Checks ---
  if (
    /(describe|what('?s| is) around|my surroundings|full scene|describe scene|आसपास क्या है|आजूबाजूला काय आहे)/.test(
      clean,
    )
  ) {
    return {
      intent: 'describe_scene',
      spokenResponse: 'Analyzing your surroundings now.',
    };
  }
  if (/(what('?s| is) in front|ahead of me|in front of me|सामने क्या है|समोर काय आहे)/.test(clean)) {
    return {
      intent: 'check_front',
      spokenResponse: 'Checking what is in front of you.',
    };
  }
  if (/(what('?s| is) on my left|to my left|left side|बाईं ओर|डाव्या बाजूला)/.test(clean)) {
    return {
      intent: 'check_left',
      spokenResponse: 'Checking your left side.',
    };
  }
  if (/(what('?s| is) on my right|to my right|right side|दाईं ओर|उजव्या बाजूला)/.test(clean)) {
    return {
      intent: 'check_right',
      spokenResponse: 'Checking your right side.',
    };
  }
  if (/(identify|describe|who is).*(person|people|someone)/.test(clean)) {
    return {
      intent: 'identify_person',
      spokenResponse: 'Checking for people in view.',
    };
  }
  if (/(describe|what is).*(object|this|thing)/.test(clean)) {
    return {
      intent: 'describe_object',
      spokenResponse: 'Inspecting the main object ahead.',
    };
  }
  if (/(repeat|say again|last (message|instruction|alert)|दोहराओ|पुन्हा सांगा)/.test(clean)) {
    return {
      intent: 'repeat_last',
      spokenResponse: 'Repeating the last announcement.',
    };
  }

  // --- Processing Mode, Language & Accessibility Controls ---
  if (/(hybrid mode|cloud mode|enable hybrid|online mode)/.test(clean)) {
    return {
      intent: 'set_processing_mode',
      processingMode: 'hybrid',
      spokenResponse: 'Switched to Hybrid Edge and Cloud precision mode.',
    };
  }
  if (/(offline mode|edge mode|local mode|edge only|privacy mode)/.test(clean)) {
    return {
      intent: 'set_processing_mode',
      processingMode: 'edge_only',
      spokenResponse: 'Switched to privacy-first Edge Local offline mode.',
    };
  }
  if (/(switch|change|set|speak|talk|use).*(hindi|हिंदी)|हिंदी बोलो/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'hi-IN',
      spokenResponse: 'भाषा हिंदी में बदल गई है।',
    };
  }
  if (/(switch|change|set|speak|talk|use).*(marathi|मराठी)|मराठीत बोला/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'mr-IN',
      spokenResponse: 'भाषा मराठीमध्ये बदलली आहे.',
    };
  }
  if (/(switch|change|set|speak|talk|use).*(tamil|தமிழ்)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'ta-IN',
      spokenResponse: 'மொழி தமிழுக்கு மாற்றப்பட்டது.',
    };
  }
  if (/(switch|change|set|speak|talk|use).*(telugu|తెలుగు)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'te-IN',
      spokenResponse: 'భాష తెలుగులోకి మార్చబడింది.',
    };
  }
  if (/(switch|change|set|speak|talk|use).*(kannada|ಕನ್ನಡ)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'kn-IN',
      spokenResponse: 'ಭಾಷೆಯನ್ನು ಕನ್ನಡಕ್ಕೆ ಬದಲಾಯಿಸಲಾಗಿದೆ.',
    };
  }
  if (/(switch|change|set|speak|talk|use).*(gujarati|ગુજરાતી)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'gu-IN',
      spokenResponse: 'ભાષા ગુજરાતીમાં બદલાઈ ગઈ છે.',
    };
  }
  if (/(switch|change|set|speak|talk|use).*(bengali|bangla|বাংলা)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'bn-IN',
      spokenResponse: 'ভাষা বাংলায় পরিবর্তন করা হয়েছে।',
    };
  }
  if (/(switch|change|set|speak|talk|use|cambiar).*(spanish|español|espanol)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'es-ES',
      spokenResponse: 'Idioma cambiado a español.',
    };
  }
  if (/(switch|change|set|speak|talk|use|passer).*(french|français|francais)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'fr-FR',
      spokenResponse: 'Langue changée en français.',
    };
  }
  if (/(switch|change|set|speak|talk|use|cambiar|passer).*(english|inglés|anglais)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'en-IN',
      spokenResponse: 'Language switched to English.',
    };
  }
  if (/(speak faster|faster voice|increase speed|speed up)/.test(clean)) {
    return {
      intent: 'set_speech_rate',
      direction: 'up',
      spokenResponse: 'Increasing speech speed.',
    };
  }
  if (/(speak slower|slower voice|decrease speed|slow down)/.test(clean)) {
    return {
      intent: 'set_speech_rate',
      direction: 'down',
      spokenResponse: 'Slowing down speech speed.',
    };
  }
  if (/(volume up|louder|increase volume)/.test(clean)) {
    return {
      intent: 'set_volume',
      direction: 'up',
      spokenResponse: 'Increasing voice volume.',
    };
  }
  if (/(volume down|quieter|decrease volume|softer)/.test(clean)) {
    return {
      intent: 'set_volume',
      direction: 'down',
      spokenResponse: 'Lowering voice volume.',
    };
  }
  if (/(mute voice|voice off|quiet mode|silence voice)/.test(clean)) {
    return {
      intent: 'toggle_voice',
      direction: 'off',
      spokenResponse: 'Voice output muted.',
    };
  }
  if (/(unmute voice|voice on|enable voice)/.test(clean)) {
    return {
      intent: 'toggle_voice',
      direction: 'on',
      spokenResponse: 'Voice guidance is now enabled.',
    };
  }
  if (/(enable|turn on)\s*(spatial audio|3d audio|binaural)/.test(clean)) {
    return {
      intent: 'toggle_spatial_audio',
      direction: 'on',
      spokenResponse: '3D spatial audio cues enabled.',
    };
  }
  if (/(disable|turn off)\s*(spatial audio|3d audio|binaural)/.test(clean)) {
    return {
      intent: 'toggle_spatial_audio',
      direction: 'off',
      spokenResponse: '3D spatial audio cues disabled.',
    };
  }
  if (/(enable|turn on)\s*(vibration|haptics|haptic feedback)/.test(clean)) {
    return {
      intent: 'toggle_haptics',
      direction: 'on',
      spokenResponse: 'Haptic vibration alerts enabled.',
    };
  }
  if (/(disable|turn off)\s*(vibration|haptics|haptic feedback)/.test(clean)) {
    return {
      intent: 'toggle_haptics',
      direction: 'off',
      spokenResponse: 'Haptic vibration alerts disabled.',
    };
  }
  if (/(dark mode|night mode|dark theme)/.test(clean)) {
    return {
      intent: 'toggle_theme',
      direction: 'dark',
      spokenResponse: 'Switched to high-contrast dark mode.',
    };
  }
  if (/(light mode|day mode|light theme)/.test(clean)) {
    return {
      intent: 'toggle_theme',
      direction: 'light',
      spokenResponse: 'Switched to light mode.',
    };
  }
  if (/(enable|turn on|start)\s*(continuous listening|hands free|always listen)/.test(clean)) {
    return {
      intent: 'toggle_continuous_listening',
      direction: 'on',
      spokenResponse: 'Continuous hands-free voice listening enabled.',
    };
  }
  if (/(disable|turn off|stop|pause)\s*(continuous listening|hands free|always listen|listening)/.test(clean)) {
    return {
      intent: 'toggle_continuous_listening',
      direction: 'off',
      spokenResponse: 'Continuous voice listening paused.',
    };
  }
  if (/(^help$|voice commands|what can i say|list commands|command list)/.test(clean)) {
    return {
      intent: 'help',
      spokenResponse:
        'You can say: Start Smart Assist, Describe my surroundings, Read the signboard, Identify medicine, Identify currency, Find the nearest hospital, Remind me to take medicine in 10 minutes, Switch to Hindi or Marathi, or Emergency SOS.',
    };
  }

  // --- Walking Navigation Destinations ---
  if (/(go home|take me home|navigate home|directions home|walk home)/.test(clean)) {
    return {
      intent: 'navigate_home',
      spokenResponse: 'Starting walking navigation home.',
    };
  }

  const nearestMatch = clean.match(
    /(?:find|locate|where is|take me to)\s+(?:the\s+)?(?:nearest|closest|nearby)\s+(.+)/,
  );
  if (nearestMatch && nearestMatch[1]) {
    const query = nearestMatch[1].trim();
    return {
      intent: 'find_nearest',
      searchQuery: query,
      spokenResponse: `Searching for the nearest ${query}.`,
    };
  }

  const navMatch = clean.match(
    /(?:navigate to|directions to|take me to|walk to|go to|i want to go to)\s+(.+)/,
  );
  if (navMatch && navMatch[1]) {
    const destination = navMatch[1].trim();
    if (destination === 'home') {
      return {
        intent: 'navigate_home',
        spokenResponse: 'Starting walking navigation home.',
      };
    }
    return {
      intent: 'navigate_destination',
      destination,
      spokenResponse: `Planning a walking route to ${destination}.`,
    };
  }

  return null;
}

export async function parseVoiceCommandWithGemini(
  transcript: string,
  language?: SupportedLanguage,
): Promise<VoiceCommandResult> {
  const fastMatch = matchFastVoiceCommand(transcript);
  if (fastMatch) {
    return fastMatch;
  }

  const validIntents: VoiceIntentType[] = [
    'start',
    'stop',
    'precision_scan',
    'describe_scene',
    'check_front',
    'check_left',
    'check_right',
    'read_sign',
    'identify_medicine',
    'identify_currency',
    'identify_person',
    'describe_object',
    'repeat_last',
    'navigate_home',
    'navigate_destination',
    'find_nearest',
    'stop_navigation',
    'next_step',
    'previous_step',
    'repeat_step',
    'where_am_i',
    'trigger_sos',
    'add_reminder',
    'list_reminders',
    'clear_reminders',
    'open_tab',
    'set_processing_mode',
    'set_language',
    'set_speech_rate',
    'set_volume',
    'toggle_voice',
    'toggle_spatial_audio',
    'toggle_haptics',
    'toggle_theme',
    'toggle_continuous_listening',
    'help',
    'unknown',
  ];

  const rawText = await generateJsonWithFallback({
    contents: `User voice command: "${transcript.slice(0, 300)}"`,
    systemInstruction: `Classify a visually impaired user's spoken command (in any supported language: English, Hindi, Marathi, Tamil, Telugu, Kannada, Gujarati, Bengali, Spanish, or French) for Smart Assist into one of these intents: ${validIntents.join(', ')}.
${languageDirective(language)}
Field rules:
- navigate_destination: set destination to place name or address.
- find_nearest: set searchQuery to place type (e.g., "hospital", "pharmacy", "bus stop").
- open_tab: set tab to one of vision, navigation, safety, history, settings.
- set_processing_mode: set processingMode to hybrid or edge_only.
- set_language: set language to one of en-IN, hi-IN, mr-IN, ta-IN, te-IN, kn-IN, gu-IN, bn-IN, es-ES, fr-FR.
- add_reminder: set reminderTitle and optional reminderMinutes (integer).
- set_speech_rate / set_volume: set direction to up or down.
- toggle_voice / toggle_spatial_audio / toggle_haptics / toggle_continuous_listening: set direction to on or off.
- toggle_theme: set direction to dark or light.
- unknown: give a brief helpful spokenResponse listing 2-3 example commands.`,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        intent: { type: Type.STRING, enum: validIntents },
        spokenResponse: { type: Type.STRING },
        destination: { type: Type.STRING, nullable: true },
        searchQuery: { type: Type.STRING, nullable: true },
        tab: {
          type: Type.STRING,
          enum: ['vision', 'navigation', 'safety', 'history', 'settings'],
          nullable: true,
        },
        processingMode: {
          type: Type.STRING,
          enum: ['hybrid', 'edge_only'],
          nullable: true,
        },
        language: {
          type: Type.STRING,
          enum: [
            'en-IN',
            'hi-IN',
            'mr-IN',
            'ta-IN',
            'te-IN',
            'kn-IN',
            'gu-IN',
            'bn-IN',
            'es-ES',
            'fr-FR',
          ],
          nullable: true,
        },
        reminderTitle: { type: Type.STRING, nullable: true },
        reminderMinutes: { type: Type.INTEGER, nullable: true },
        direction: {
          type: Type.STRING,
          enum: ['up', 'down', 'on', 'off', 'dark', 'light'],
          nullable: true,
        },
      },
      required: ['intent', 'spokenResponse'],
    },
  });
  const parsed = JSON.parse(rawText) as VoiceCommandResult;
  return {
    intent: parsed.intent || 'unknown',
    spokenResponse:
      parsed.spokenResponse ||
      'Sorry, I did not understand that command. Say "Help" to hear all voice commands.',
    destination: parsed.destination || undefined,
    searchQuery: parsed.searchQuery || undefined,
    tab: parsed.tab || undefined,
    processingMode: parsed.processingMode || undefined,
    language: parsed.language || undefined,
    reminderTitle: parsed.reminderTitle || undefined,
    reminderMinutes:
      typeof parsed.reminderMinutes === 'number' ? parsed.reminderMinutes : undefined,
    direction: parsed.direction || undefined,
  };
}
