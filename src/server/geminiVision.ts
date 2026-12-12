import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AiVoicePersona,
  CloudDetectedObject,
  CloudDetectionResponse,
  CurrencyRecognitionResult,
  DocumentReadResult,
  FindObjectApiResult,
  MedicineRecognitionResult,
  OcrResult,
  SceneAnalysisResult,
  SupportedLanguage,
  VisualQaResult,
  VoiceCommandResult,
  VoiceIntentType,
} from '../types/smartAssist.ts';

let cachedAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;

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

// speechMetadata and speechConfig require v1beta (SDK 3.0+ defaults to v1).
function getTtsAiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedTtsAi) {
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsAi;
}

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

// When primary model hits free-tier 429, route directly to fallback for 10 minutes
let primaryQuotaBlockedUntil = 0;

export function isQuotaExhaustedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('Quota exceeded') ||
    msg.includes('quota')
  );
}

function parseModelJson<T>(rawText: string, fallback: T): T {
  const trimmed = rawText.trim();
  if (!trimmed) return fallback;
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced) as T;
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(unfenced.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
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

const LANGUAGE_NAMES: Record<SupportedLanguage, string> = {
  'en-IN': 'English',
  'hi-IN': 'Hindi',
  'mr-IN': 'Marathi',
  'ta-IN': 'Tamil',
  'te-IN': 'Telugu',
  'kn-IN': 'Kannada',
  'gu-IN': 'Gujarati',
  'bn-IN': 'Bengali',
  'ml-IN': 'Malayalam',
  'pa-IN': 'Punjabi',
  'ur-IN': 'Urdu',
  'es-ES': 'Spanish',
  'fr-FR': 'French',
  'de-DE': 'German',
  'ar-SA': 'Arabic',
};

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
  'ml-IN':
    'Respond in clear, natural Malayalam (Malayalam script) suitable for text-to-speech voice guidance.',
  'pa-IN':
    'Respond in clear, natural Punjabi (Gurmukhi script) suitable for text-to-speech voice guidance.',
  'ur-IN':
    'Respond in clear, natural Urdu (Urdu script) suitable for text-to-speech voice guidance.',
  'es-ES':
    'Respond in clear, natural Spanish suitable for text-to-speech voice guidance.',
  'fr-FR':
    'Respond in clear, natural French suitable for text-to-speech voice guidance.',
  'de-DE':
    'Respond in clear, natural German suitable for text-to-speech voice guidance.',
  'ar-SA':
    'Respond in clear, natural Arabic suitable for text-to-speech voice guidance.',
};

function languageDirective(language?: SupportedLanguage): string {
  return LANGUAGE_DIRECTIVES[language ?? 'en-IN'] ?? LANGUAGE_DIRECTIVES['en-IN'];
}

const TTS_SERVER_CACHE_LIMIT = 80;
const ttsServerCache = new Map<string, string>();
let ttsQuotaBlockedUntil = 0;

function extractRetryDelaySeconds(err: unknown): number {
  const msg = err instanceof Error ? err.message : String(err);
  const retryDelayMatch = msg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (retryDelayMatch?.[1]) {
    return Math.max(15, Math.min(120, Math.ceil(Number(retryDelayMatch[1]))));
  }
  const pleaseRetryMatch = msg.match(/Please retry in\s+(\d+(?:\.\d+)?)s/i);
  if (pleaseRetryMatch?.[1]) {
    return Math.max(15, Math.min(120, Math.ceil(Number(pleaseRetryMatch[1]))));
  }
  return 60;
}

export type SynthesizeSpeechResult =
  | { audioBase64: string; mimeType: 'audio/wav'; cached?: boolean }
  | { fallbackToBrowser: true; retryAfterSec: number; reason: string };

/**
 * Generates natural multilingual speech audio (WAV, 24kHz mono 16-bit) using Gemini 3.8 Flash Lite TTS.
 * Includes server-side LRU caching and automatic rate-limit cooldown fallback so free-tier RPM limits
 * never produce errors or interrupt voice guidance.
 */
export async function synthesizeSpeechWithGemini(params: {
  text: string;
  language: SupportedLanguage;
  voiceName: AiVoicePersona;
}): Promise<SynthesizeSpeechResult> {
  const trimmedText = params.text.trim().slice(0, 600);
  const cacheKey = `${params.language}|${params.voiceName}|${trimmedText}`;

  const cachedAudio = ttsServerCache.get(cacheKey);
  if (cachedAudio) {
    return {
      audioBase64: cachedAudio,
      mimeType: 'audio/wav',
      cached: true,
    };
  }

  const now = Date.now();
  if (now < ttsQuotaBlockedUntil) {
    return {
      fallbackToBrowser: true,
      retryAfterSec: Math.max(5, Math.ceil((ttsQuotaBlockedUntil - now) / 1000)),
      reason: 'quota_cooldown',
    };
  }

  const ttsAi = getTtsAiClient();
  const langName = LANGUAGE_NAMES[params.language] ?? 'English';

  try {
    const response = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: trimmedText,
              speechMetadata: {
                style: `Clear, calm, friendly assistive voice guide speaking natural ${langName}`,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: params.voiceName },
          },
        },
      },
    });

    const base64Audio =
      response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      return {
        fallbackToBrowser: true,
        retryAfterSec: 15,
        reason: 'empty_audio',
      };
    }

    if (ttsServerCache.size >= TTS_SERVER_CACHE_LIMIT) {
      const oldestKey = ttsServerCache.keys().next().value;
      if (oldestKey) ttsServerCache.delete(oldestKey);
    }
    ttsServerCache.set(cacheKey, base64Audio);

    return {
      audioBase64: base64Audio,
      mimeType: 'audio/wav',
    };
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      const retrySec = extractRetryDelaySeconds(err) + 3;
      ttsQuotaBlockedUntil = Date.now() + retrySec * 1000;
      return {
        fallbackToBrowser: true,
        retryAfterSec: retrySec,
        reason: 'rate_limit',
      };
    }
    throw err;
  }
}

/**
 * High-accuracy multilingual audio transcription using Gemini 3.5 Transcribe.
 * Allows listening in Marathi, Hindi, and all 15 selected languages even on browsers
 * whose built-in Web Speech API lacks regional language support.
 */
export async function transcribeVoiceCommandAudio(params: {
  audioBase64: string;
  mimeType: string;
  language: SupportedLanguage;
}): Promise<{ transcript: string }> {
  const ai = getAiClient();
  const langName = LANGUAGE_NAMES[params.language] ?? 'English';
  const promptText = `Transcribe this short spoken voice command for an assistive app. The user's selected language is ${langName} (${params.language}); they may speak in ${langName} or mix with English. Output ONLY the exact spoken words in clean text with no extra commentary or quotation marks. If no speech is audible, return an empty string.`;

  const modelsToTry = ['gemini-3.5-transcribe', FALLBACK_MODEL];
  let lastError: unknown = null;

  for (const model of modelsToTry) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: params.mimeType,
                data: params.audioBase64,
              },
            },
            {
              text: promptText,
            },
          ],
        },
      });
      const transcript = (response.text ?? '').trim().replace(/^["']|["']$/g, '');
      return { transcript };
    } catch (err) {
      lastError = err;
      if (model === 'gemini-3.5-transcribe') {
        continue;
      }
      throw err;
    }
  }

  throw lastError ?? new Error('Unable to transcribe audio right now.');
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
  const parsed = parseModelJson<{
    pathwayStatus?: 'clear' | 'partially_obstructed' | 'obstructed' | 'unclear';
    objects?: Array<{
      objectName?: string;
      confidence?: number;
      box_2d?: number[];
      proximity?: 'Very near' | 'Near' | 'Medium distance' | 'Far';
      approxMeters?: number | null;
      hazardLevel?: 'critical' | 'warning' | 'caution' | 'normal';
    }>;
  }>(rawText, {});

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
  const parsed = parseModelJson<Partial<Omit<SceneAnalysisResult, 'timestamp'>>>(rawText, {});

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
  const parsed = parseModelJson<Partial<Omit<OcrResult, 'timestamp'>>>(rawText, {});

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
  const parsed = parseModelJson<Partial<Omit<MedicineRecognitionResult, 'timestamp'>>>(
    rawText,
    {},
  );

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
  const parsed = parseModelJson<Partial<Omit<CurrencyRecognitionResult, 'timestamp'>>>(
    rawText,
    {},
  );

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
 * Full-Page Document, Menu, Receipt & Packaged Food/Product Reader.
 * Reads multi-line documents, bills, menus, or packaged grocery items including
 * best-before/expiry dates and allergen/ingredient highlights.
 */
export async function readDocumentOrProductFromFrame(
  imageBase64: string,
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp',
  language?: SupportedLanguage,
): Promise<DocumentReadResult> {
  const todayIso = new Date().toISOString().slice(0, 10);
  const systemInstruction = `You are the Smart Assist Document and Packaged Product Reader for a visually impaired user.
${languageDirective(language)}
Today's reference date is ${todayIso}.

Strict accuracy rules:
1. Classify what is visible as one of: "document", "menu", "food_product", "receipt", "label", or "unknown".
2. Read all clearly legible printed text accurately in reading order into extractedText (up to ~1200 characters). NEVER fabricate blurred or cut-off words.
3. For packaged food or grocery products, explicitly check for Best Before / Expiry / Use By date (put in expiryOrDate, and note if expired compared to ${todayIso}) and common allergens or dietary warnings (nuts, dairy, gluten, soy, veg/non-veg mark, etc.) in allergensOrWarnings.
4. For receipts, bills, letters, or menus, capture the key totals, dates, headings, or main items into keyPoints (up to 5 concise bullets).
5. Create a clear, natural spokenSummary (2-4 sentences) that reads the most important information aloud first.
6. If no readable document, menu, or product label is visible, set detected to false and tell the user clearly in spokenSummary to hold the page or package steady in good lighting.`;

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
          text: 'Read this document, page, menu, receipt, or packaged product label thoroughly and summarize the key details aloud.',
        },
      ],
    },
    systemInstruction,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        detected: { type: Type.BOOLEAN },
        documentType: {
          type: Type.STRING,
          enum: ['document', 'menu', 'food_product', 'receipt', 'label', 'unknown'],
        },
        title: { type: Type.STRING },
        extractedText: { type: Type.STRING },
        expiryOrDate: { type: Type.STRING, nullable: true },
        allergensOrWarnings: { type: Type.STRING, nullable: true },
        keyPoints: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        spokenSummary: { type: Type.STRING },
      },
      required: [
        'detected',
        'documentType',
        'title',
        'extractedText',
        'keyPoints',
        'spokenSummary',
      ],
    },
  });

  const parsed = parseModelJson<Partial<Omit<DocumentReadResult, 'timestamp'>>>(
    rawText,
    {},
  );

  return {
    detected: Boolean(parsed.detected),
    documentType: parsed.documentType ?? 'unknown',
    title: parsed.title || 'Document / Product Scan',
    extractedText: parsed.extractedText || '',
    expiryOrDate: parsed.expiryOrDate ?? null,
    allergensOrWarnings: parsed.allergensOrWarnings ?? null,
    keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.slice(0, 6) : [],
    spokenSummary:
      parsed.spokenSummary ||
      'No readable document, menu, or product label could be read clearly. Please hold the item steady in good light.',
    timestamp: new Date().toISOString(),
  };
}

/**
 * Ask Camera Anything (Visual Q&A) for visually impaired users.
 * Answers custom natural-language questions about the live camera frame with strict honesty and safety rules.
 */
export async function answerVisualQuestionFromFrame(
  imageBase64: string,
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp',
  question: string,
  language?: SupportedLanguage,
): Promise<VisualQaResult> {
  const cleanQuestion = question.trim().slice(0, 300);
  const systemInstruction = `You are Smart Assist Visual Q&A, answering a visually impaired user's direct question about what is currently in front of their camera.
${languageDirective(language)}

Strict honesty and safety rules:
1. Answer the user's question directly, concisely, and practically (1-3 short spoken sentences).
2. If the answer cannot be seen clearly due to blur, framing, or low lighting, set confidence to "low" and state honestly what is unclear or suggest how to adjust the camera.
3. NEVER claim that a road, traffic signal, or intersection is safe to cross. If the question involves traffic, crossing, fire, stoves, knives, or hazards, include a cautious safetyNote.
4. NEVER mention skin tone, complexion, race, or attach colour adjectives to people (never say "brown man", "black person", "white woman", etc.). Refer to people neutrally (e.g., "a person").`;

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
          text: `User question about this camera view: "${cleanQuestion}"`,
        },
      ],
    },
    systemInstruction,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        answer: { type: Type.STRING },
        confidence: {
          type: Type.STRING,
          enum: ['high', 'medium', 'low'],
        },
        safetyNote: { type: Type.STRING, nullable: true },
      },
      required: ['answer', 'confidence'],
    },
  });

  const parsed = parseModelJson<Partial<Omit<VisualQaResult, 'question' | 'timestamp'>>>(
    rawText,
    {},
  );

  return {
    question: cleanQuestion,
    answer:
      parsed.answer ||
      'I could not see clearly enough to answer that question. Please point the camera steadily toward the subject.',
    confidence: parsed.confidence ?? 'low',
    safetyNote: parsed.safetyNote ?? null,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Dedicated Targeted 2D Object Finder for "Find My Object Radar".
 * Searches specifically for the exact user-requested item (including small or non-COCO items
 * like keys, wallet, glasses, medicine strip, charger, door, watch, shoes, cane, remote, etc.)
 * and returns tight [ymin, xmin, ymax, xmax] (0-1000) coordinates, directional aiming guidance,
 * and a contextual landmark clue (e.g. "on the table next to the laptop").
 */
export async function findSpecificObjectInFrame(
  imageBase64: string,
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp',
  targetObject: string,
  language?: SupportedLanguage,
): Promise<FindObjectApiResult> {
  const cleanTarget = targetObject.trim().slice(0, 60);
  const systemInstruction = `You are Smart Assist's Precision Object Finder Radar helping a visually impaired user locate a specific item: "${cleanTarget}".
${languageDirective(language)}

Strict accuracy and aiming rules:
1. Carefully inspect the ENTIRE frame (including tables, floors, counters, hands, shelves, corners, and edges) for "${cleanTarget}" or its closest natural equivalent (e.g., "keys" = house/car keys/keychain; "glasses" = eyeglasses/spectacles/sunglasses; "phone" = smartphone/mobile; "bag" = backpack/handbag/purse; "cup" = mug/glass; "medicine" = pill strip/bottle/box).
2. If you genuinely see the target object clearly, set found = true, return a tight integer box_2d [ymin, xmin, ymax, xmax] scaled 0 to 1000, and compute:
   - horizontalZone: "far_left" (center x < 220), "left" (220-400), "center" (400-600), "right" (600-780), or "far_right" (> 780).
   - verticalZone: "top" (center y < 330), "middle" (330-670), or "bottom" (> 670).
   - landmarkHint: a short concrete spatial clue of what it is resting on or next to (e.g., "on the desk to the right of the laptop", "on the floor near the door").
   - guidanceSpeech: 1-2 short, unmistakable spoken directions telling the user how to aim or reach (e.g., "Found your keys slightly to your right, near, on the desk beside the mug.").
3. NEVER hallucinate or guess if the target object is NOT clearly visible. If not visible, set found = false, box_2d = null, confidence = 0, and give a brief helpful guidanceSpeech suggesting how to scan (e.g., "I don't see your keys in this view. Slowly pan left or right, or tilt slightly down toward surfaces.").
4. NEVER mention skin tone, race, or attach colour adjectives to people.`;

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
          text: `Locate "${cleanTarget}" in this camera frame and provide tight 0-1000 bounding box coordinates and step-by-step directional guidance.`,
        },
      ],
    },
    systemInstruction,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        found: { type: Type.BOOLEAN },
        matchedLabel: { type: Type.STRING },
        confidence: { type: Type.NUMBER },
        box_2d: {
          type: Type.ARRAY,
          items: { type: Type.INTEGER },
          nullable: true,
          description: '[ymin, xmin, ymax, xmax] normalized 0 to 1000 when found is true',
        },
        horizontalZone: {
          type: Type.STRING,
          enum: ['far_left', 'left', 'center', 'right', 'far_right'],
        },
        verticalZone: {
          type: Type.STRING,
          enum: ['top', 'middle', 'bottom'],
        },
        proximity: {
          type: Type.STRING,
          enum: ['Very near', 'Near', 'Medium distance', 'Far'],
        },
        approxMeters: { type: Type.NUMBER, nullable: true },
        landmarkHint: { type: Type.STRING, nullable: true },
        guidanceSpeech: { type: Type.STRING },
      },
      required: [
        'found',
        'matchedLabel',
        'confidence',
        'horizontalZone',
        'verticalZone',
        'proximity',
        'guidanceSpeech',
      ],
    },
  });

  const parsed = parseModelJson<{
    found?: boolean;
    matchedLabel?: string;
    confidence?: number;
    box_2d?: number[] | null;
    horizontalZone?: FindObjectApiResult['horizontalZone'];
    verticalZone?: FindObjectApiResult['verticalZone'];
    proximity?: FindObjectApiResult['proximity'];
    approxMeters?: number | null;
    landmarkHint?: string | null;
    guidanceSpeech?: string;
  }>(rawText, {});

  let box2d: [number, number, number, number] | null = null;
  if (parsed.found && Array.isArray(parsed.box_2d) && parsed.box_2d.length === 4) {
    const ymin = Math.max(0, Math.min(990, Math.round(parsed.box_2d[0] ?? 0)));
    const xmin = Math.max(0, Math.min(990, Math.round(parsed.box_2d[1] ?? 0)));
    const ymax = Math.max(ymin + 10, Math.min(1000, Math.round(parsed.box_2d[2] ?? 1000)));
    const xmax = Math.max(xmin + 10, Math.min(1000, Math.round(parsed.box_2d[3] ?? 1000)));
    box2d = [ymin, xmin, ymax, xmax];
  }

  // Derive horizontal/vertical zone directly from box2d when available so UI & audio are 100% consistent
  let horizontalZone: FindObjectApiResult['horizontalZone'] = parsed.horizontalZone ?? 'center';
  let verticalZone: FindObjectApiResult['verticalZone'] = parsed.verticalZone ?? 'middle';
  if (box2d) {
    const cx = (box2d[1] + box2d[3]) / 2;
    const cy = (box2d[0] + box2d[2]) / 2;
    horizontalZone =
      cx < 220
        ? 'far_left'
        : cx < 400
          ? 'left'
          : cx <= 600
            ? 'center'
            : cx <= 780
              ? 'right'
              : 'far_right';
    verticalZone = cy < 330 ? 'top' : cy <= 670 ? 'middle' : 'bottom';
  }

  const found = Boolean(parsed.found && (box2d !== null || (parsed.confidence ?? 0) >= 0.45));

  return {
    found,
    targetQuery: cleanTarget,
    matchedLabel: (parsed.matchedLabel || cleanTarget).trim().slice(0, 50),
    confidence: found
      ? Math.max(0.45, Math.min(0.99, Number(parsed.confidence) || 0.85))
      : 0,
    box2d: found ? box2d : null,
    horizontalZone,
    verticalZone,
    proximity: parsed.proximity ?? 'Medium distance',
    approxMeters:
      typeof parsed.approxMeters === 'number' &&
      parsed.approxMeters >= 0.2 &&
      parsed.approxMeters <= 20
        ? Math.round(parsed.approxMeters * 2) / 2
        : null,
    landmarkHint: found && parsed.landmarkHint ? parsed.landmarkHint.trim().slice(0, 140) : null,
    guidanceSpeech:
      parsed.guidanceSpeech ||
      (found
        ? `Found ${cleanTarget} ${horizontalZone.replace('_', ' ')}.`
        : `${cleanTarget} is not visible in this view. Slowly pan the camera left or right.`),
    timestamp: new Date().toISOString(),
  };
}

const FAST_REPLIES: Record<
  string,
  Partial<Record<SupportedLanguage, string>> & { 'en-IN': string }
> = {
  open_vision: {
    'en-IN': 'Opening Live Vision.',
    'hi-IN': 'लाइव विज़न खोल रहा हूँ।',
    'mr-IN': 'लाइव्ह व्हिजन उघडत आहे.',
  },
  open_navigation: {
    'en-IN': 'Opening Walking Navigation.',
    'hi-IN': 'पैदल नेविगेशन खोल रहा हूँ।',
    'mr-IN': 'चालण्याचे नेव्हिगेशन उघडत आहे.',
  },
  open_safety: {
    'en-IN': 'Opening Safety, SOS, and Tools.',
    'hi-IN': 'सुरक्षा और SOS टूल खोल रहा हूँ।',
    'mr-IN': 'सुरक्षा आणि SOS साधने उघडत आहे.',
  },
  open_history: {
    'en-IN': 'Opening Detection and Alert History.',
    'hi-IN': 'पहचान और अलर्ट इतिहास खोल रहा हूँ।',
    'mr-IN': 'ओळख आणि इशारे इतिहास उघडत आहे.',
  },
  open_settings: {
    'en-IN': 'Opening Settings.',
    'hi-IN': 'सेटिंग्स खोल रहा हूँ।',
    'mr-IN': 'सेटिंग्ज उघडत आहे.',
  },
  sos: {
    'en-IN': 'Activating Emergency SOS now.',
    'hi-IN': 'इमरजेंसी SOS अभी चालू कर रहा हूँ।',
    'mr-IN': 'इमर्जन्सी SOS आता सुरू करत आहे.',
  },
  start: {
    'en-IN': 'Starting Smart Assist live vision.',
    'hi-IN': 'स्मार्ट असिस्ट लाइव विज़न शुरू कर रहा हूँ।',
    'mr-IN': 'स्मार्ट असिस्ट लाइव्ह व्हिजन सुरू करत आहे.',
  },
  stop: {
    'en-IN': 'Stopping Smart Assist live vision.',
    'hi-IN': 'स्मार्ट असिस्ट रोक रहा हूँ।',
    'mr-IN': 'स्मार्ट असिस्ट थांबवत आहे.',
  },
  precision_scan: {
    'en-IN': 'Running precision object scan now.',
    'hi-IN': 'सटीक वस्तु स्कैन शुरू कर रहा हूँ।',
    'mr-IN': 'अचूक वस्तू स्कॅन सुरू करत आहे.',
  },
  stop_nav: {
    'en-IN': 'Stopping walking navigation.',
    'hi-IN': 'पैदल नेविगेशन रोक रहा हूँ।',
    'mr-IN': 'चालण्याचे नेव्हिगेशन थांबवत आहे.',
  },
  next_step: {
    'en-IN': 'Moving to the next walking step.',
    'hi-IN': 'अगले कदम पर जा रहा हूँ।',
    'mr-IN': 'पुढील पायरीवर जात आहे.',
  },
  prev_step: {
    'en-IN': 'Going back to the previous walking step.',
    'hi-IN': 'पिछले कदम पर जा रहा हूँ।',
    'mr-IN': 'मागील पायरीवर जात आहे.',
  },
  repeat_step: {
    'en-IN': 'Repeating the current walking step.',
    'hi-IN': 'वर्तमान निर्देश दोहरा रहा हूँ।',
    'mr-IN': 'सध्याची पायरी पुन्हा सांगत आहे.',
  },
  where_am_i: {
    'en-IN': 'Checking your current GPS location.',
    'hi-IN': 'आपकी वर्तमान जीपीएस लोकेशन जांच रहा हूँ।',
    'mr-IN': 'तुमचे सध्याचे जीपीएस स्थान तपासत आहे.',
  },
  nearby_pois: {
    'en-IN': 'Checking nearby landmarks and public transit stations.',
    'hi-IN': 'आसपास के प्रमुख स्थान और बस या ट्रेन स्टेशन खोज रहा हूँ।',
    'mr-IN': 'जवळचे महत्त्वाचे ठिकाण आणि बस किंवा रेल्वे स्टेशन तपासत आहे.',
  },
  landmark_alerts_on: {
    'en-IN': 'Nearby landmark and public transit announcements enabled.',
    'hi-IN': 'आसपास के लैंडमार्क और स्टेशन की सूचना चालू कर दी गई है।',
    'mr-IN': 'जवळचे लँडमार्क आणि स्टेशन सूचना सुरू केल्या आहेत.',
  },
  landmark_alerts_off: {
    'en-IN': 'Nearby landmark and public transit announcements paused.',
    'hi-IN': 'आसपास के लैंडमार्क और स्टेशन की सूचना बंद कर दी गई है।',
    'mr-IN': 'जवळचे लँडमार्क आणि स्टेशन सूचना थांबवल्या आहेत.',
  },
  medicine: {
    'en-IN': 'Scanning medicine label now.',
    'hi-IN': 'दवा का लेबल स्कैन कर रहा हूँ।',
    'mr-IN': 'औषधाचे लेबल स्कॅन करत आहे.',
  },
  currency: {
    'en-IN': 'Identifying currency notes now.',
    'hi-IN': 'नोट और पैसे पहचान रहा हूँ।',
    'mr-IN': 'चलनी नोटा ओळखत आहे.',
  },
  read_sign: {
    'en-IN': 'Reading visible text and signboards.',
    'hi-IN': 'सामने लिखा टेक्स्ट और बोर्ड पढ़ रहा हूँ।',
    'mr-IN': 'समोरचा मजकूर आणि फलक वाचत आहे.',
  },
  read_document: {
    'en-IN': 'Reading the document or product label now.',
    'hi-IN': 'दस्तावेज़ या उत्पाद का लेबल पढ़ रहा हूँ।',
    'mr-IN': 'कागदपत्र किंवा उत्पादनाचे लेबल वाचत आहे.',
  },
  ask_vision: {
    'en-IN': 'Checking the camera view to answer your question.',
    'hi-IN': 'आपके प्रश्न का उत्तर देने के लिए कैमरा देख रहा हूँ।',
    'mr-IN': 'तुमच्या प्रश्नाचे उत्तर देण्यासाठी कॅमेरा तपासत आहे.',
  },
  stop_finder: {
    'en-IN': 'Object finder stopped.',
    'hi-IN': 'वस्तु खोजना बंद कर दिया गया है।',
    'mr-IN': 'वस्तू शोधणे थांबवले आहे.',
  },
  check_lighting: {
    'en-IN': 'Checking the room lighting level now.',
    'hi-IN': 'कमरे की रोशनी जांच रहा हूँ।',
    'mr-IN': 'खोलीतील प्रकाश पातळी तपासत आहे.',
  },
  torch_on: {
    'en-IN': 'Turning on the bright screen torch to help illuminate nearby labels.',
    'hi-IN': 'पास के लेबल देखने के लिए स्क्रीन टॉर्च चालू कर रहा हूँ।',
    'mr-IN': 'जवळचे लेबल वाचण्यासाठी स्क्रीन टॉर्च सुरू करत आहे.',
  },
  torch_off: {
    'en-IN': 'Turning off the screen torch.',
    'hi-IN': 'स्क्रीन टॉर्च बंद कर रहा हूँ।',
    'mr-IN': 'स्क्रीन टॉर्च बंद करत आहे.',
  },
  tell_time: {
    'en-IN': 'Checking current time and date.',
    'hi-IN': 'वर्तमान समय और तारीख बता रहा हूँ।',
    'mr-IN': 'सध्याची वेळ आणि तारीख सांगत आहे.',
  },
  check_battery: {
    'en-IN': 'Checking device battery level.',
    'hi-IN': 'बैटरी का स्तर जांच रहा हूँ।',
    'mr-IN': 'बॅटरीची पातळी तपासत आहे.',
  },
  daily_briefing: {
    'en-IN': 'Preparing your quick daily status briefing.',
    'hi-IN': 'आपकी दैनिक स्थिति जानकारी तैयार कर रहा हूँ।',
    'mr-IN': 'तुमची दैनंदिन माहिती तयार करत आहे.',
  },
  describe_scene: {
    'en-IN': 'Analyzing your surroundings now.',
    'hi-IN': 'आपके आसपास का दृश्य जांच रहा हूँ।',
    'mr-IN': 'तुमच्या आजूबाजूचे दृश्य तपासत आहे.',
  },
  check_front: {
    'en-IN': 'Checking what is in front of you.',
    'hi-IN': 'आपके सामने क्या है, देख रहा हूँ।',
    'mr-IN': 'तुमच्या समोर काय आहे ते तपासत आहे.',
  },
  check_left: {
    'en-IN': 'Checking your left side.',
    'hi-IN': 'आपके बाईं ओर देख रहा हूँ।',
    'mr-IN': 'तुमच्या डाव्या बाजूला तपासत आहे.',
  },
  check_right: {
    'en-IN': 'Checking your right side.',
    'hi-IN': 'आपके दाईं ओर देख रहा हूँ।',
    'mr-IN': 'तुमच्या उजव्या बाजूला तपासत आहे.',
  },
  identify_person: {
    'en-IN': 'Checking for people in view.',
    'hi-IN': 'सामने दिखाई देने वाले लोगों की जांच कर रहा हूँ।',
    'mr-IN': 'समोर दिसणाऱ्या व्यक्तींची तपासणी करत आहे.',
  },
  repeat_last: {
    'en-IN': 'Repeating the last announcement.',
    'hi-IN': 'पिछली सूचना दोहरा रहा हूँ।',
    'mr-IN': 'मागील सूचना पुन्हा सांगत आहे.',
  },
  navigate_home: {
    'en-IN': 'Starting walking navigation home.',
    'hi-IN': 'घर के लिए पैदल नेविगेशन शुरू कर रहा हूँ।',
    'mr-IN': 'घरी जाण्यासाठी चालण्याचे नेव्हिगेशन सुरू करत आहे.',
  },
  faster: {
    'en-IN': 'Increasing speech speed.',
    'hi-IN': 'बोलने की गति बढ़ा रहा हूँ।',
    'mr-IN': 'बोलण्याचा वेग वाढवत आहे.',
  },
  slower: {
    'en-IN': 'Slowing down speech speed.',
    'hi-IN': 'बोलने की गति धीमी कर रहा हूँ।',
    'mr-IN': 'बोलण्याचा वेग कमी करत आहे.',
  },
  vol_up: {
    'en-IN': 'Increasing voice volume.',
    'hi-IN': 'आवाज़ बढ़ा रहा हूँ।',
    'mr-IN': 'आवाज वाढवत आहे.',
  },
  vol_down: {
    'en-IN': 'Lowering voice volume.',
    'hi-IN': 'आवाज़ कम कर रहा हूँ।',
    'mr-IN': 'आवाज कमी करत आहे.',
  },
  help: {
    'en-IN':
      'You can say: Start Smart Assist, Find my bottle, Read document, Ask camera if the door is open, Check lighting, What time is it, Check battery, Identify medicine, Identify currency, Go home, or Emergency SOS.',
    'hi-IN':
      'आप कह सकते हैं: स्मार्ट असिस्ट शुरू करो, मेरी बोतल ढूंढो, दस्तावेज़ पढ़ो, रोशनी कितनी है, कितने बजे हैं, बैटरी कितनी है, दवा पहचानो, पैसे गिनो, घर जाना है, या इमरजेंसी SOS।',
    'mr-IN':
      'तुम्ही म्हणू शकता: स्मार्ट असिस्ट सुरू करा, माझी बाटली शोधा, कागदपत्र वाचा, प्रकाश किती आहे, किती वाजले, बॅटरी किती आहे, औषध ओळखा, पैसे मोजा, घरी जायचे आहे, किंवा इमर्जन्सी SOS.',
  },
};

function quickReply(key: keyof typeof FAST_REPLIES, language: SupportedLanguage): string {
  return FAST_REPLIES[key]?.[language] ?? FAST_REPLIES[key]?.['en-IN'] ?? '';
}

/**
 * Fast local regex router for zero-latency voice commands covering EVERY Smart Assist feature
 * across English, Marathi, Hindi (Devanagari & Romanized), and language switching for all 15 languages.
 * Unmatched natural sentences in any language fall back to Gemini.
 */
export function matchFastVoiceCommand(
  transcript: string,
  language: SupportedLanguage = 'en-IN',
): VoiceCommandResult | null {
  const clean = transcript.trim().toLowerCase().replace(/[?.!,।]+$/g, '');

  // --- Language Switching (checked early so switching works from any language!) ---
  if (/(switch|change|set|speak|talk|use|listen|बदलो|बदल|बोलो|बोला|सुनो|ऐका).*(hindi|हिंदी|हिन्दी)|^(हिंदी|हिन्दी|hindi)\s*(बोलो|बोला|में|मध्ये|करो|करा)?$/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'hi-IN',
      spokenResponse: 'भाषा हिंदी में बदल गई है। अब मैं हिंदी में सुनूँगा और बोलूँगा।',
    };
  }
  if (/(switch|change|set|speak|talk|use|listen|बदलो|बदल|बोलो|बोला|सुनो|ऐका).*(marathi|मराठी)|^(मराठी|marathi)\s*(बोला|बोलो|मध्ये|में|करा|करो|त बोला)?$/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'mr-IN',
      spokenResponse: 'भाषा मराठीमध्ये बदलली आहे. आता मी मराठीत ऐकेन आणि बोलेन.',
    };
  }
  if (/(switch|change|set|speak|talk|use|listen|बदलो|बोला).*(tamil|தமிழ்|तमिल|तामिळ)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'ta-IN',
      spokenResponse: 'மொழி தமிழுக்கு மாற்றப்பட்டது. இப்போது தமிழில் கேட்டுப் பேசுவேன்.',
    };
  }
  if (/(switch|change|set|speak|talk|use|listen|बदलो|बोला).*(telugu|తెలుగు|तेलुगु|तेलुगू)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'te-IN',
      spokenResponse: 'భాష తెలుగులోకి మార్చబడింది. ఇప్పుడు తెలుగులో విని మాట్లాడుతాను.',
    };
  }
  if (/(switch|change|set|speak|talk|use|listen|बदलो|बोला).*(kannada|ಕನ್ನಡ|कन्नड़|कन्नड)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'kn-IN',
      spokenResponse: 'ಭಾಷೆಯನ್ನು ಕನ್ನಡಕ್ಕೆ ಬದಲಾಯಿಸಲಾಗಿದೆ. ಈಗ ಕನ್ನಡದಲ್ಲಿ ಕೇಳಿ ಮಾತನಾಡುತ್ತೇನೆ.',
    };
  }
  if (/(switch|change|set|speak|talk|use|listen|बदलो|बोला).*(gujarati|ગુજરાતી|गुजराती)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'gu-IN',
      spokenResponse: 'ભાષા ગુજરાતીમાં બદલાઈ ગઈ છે. હવે હું ગુજરાતીમાં સાંભળીશ અને બોલીશ.',
    };
  }
  if (/(switch|change|set|speak|talk|use|listen|बदलो|बोला).*(bengali|bangla|বাংলা|बंगाली)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'bn-IN',
      spokenResponse: 'ভাষা বাংলায় পরিবর্তন করা হয়েছে। এখন আমি বাংলায় শুনব এবং বলব।',
    };
  }
  if (/(switch|change|set|speak|talk|use|listen|बदलो|बोला).*(malayalam|മലയാളം|मलयालम)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'ml-IN',
      spokenResponse: 'ഭാഷ മലയാളത്തിലേക്ക് മാറ്റി. ഇനി മലയാളത്തിൽ കേൾക്കുകയും സംസാരിക്കുകയും ചെയ്യും.',
    };
  }
  if (/(switch|change|set|speak|talk|use|listen|बदलो|बोला).*(punjabi|ਪੰਜਾਬੀ|पंजाबी)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'pa-IN',
      spokenResponse: 'ਭਾਸ਼ਾ ਪੰਜਾਬੀ ਵਿੱਚ ਬਦਲ ਗਈ ਹੈ। ਹੁਣ ਮੈਂ ਪੰਜਾਬੀ ਵਿੱਚ ਸੁਣਾਂਗਾ ਅਤੇ ਬੋਲਾਂਗਾ।',
    };
  }
  if (/(switch|change|set|speak|talk|use|listen|बदलो|बोला).*(urdu|اردو|उर्दू)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'ur-IN',
      spokenResponse: 'زبان اردو میں تبدیل ہو گئی ہے۔ اب میں اردو میں سنوں گا اور بولوں گا۔',
    };
  }
  if (/(switch|change|set|speak|talk|use|listen|cambiar).*(spanish|español|espanol|स्पेनिश)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'es-ES',
      spokenResponse: 'Idioma cambiado a español. Escuchando y hablando en español.',
    };
  }
  if (/(switch|change|set|speak|talk|use|listen|passer).*(french|français|francais|फ्रेंच)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'fr-FR',
      spokenResponse: 'Langue changée en français. Écoute et parole en français.',
    };
  }
  if (/(switch|change|set|speak|talk|use|listen|wechseln).*(german|deutsch|जर्मन)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'de-DE',
      spokenResponse: 'Sprache auf Deutsch umgestellt. Ich höre und spreche jetzt auf Deutsch.',
    };
  }
  if (/(switch|change|set|speak|talk|use|listen).*(arabic|العربية|अरबी)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'ar-SA',
      spokenResponse: 'تم تغيير اللغة إلى العربية. سأستمع وأتحدث الآن باللغة العربية.',
    };
  }
  if (/(switch|change|set|speak|talk|use|listen|cambiar|passer|बदलो|बोला|बोलो).*(english|inglés|anglais|अंग्रेजी|अंग्रेज़ी|इंग्रजी|इंग्लिश)/.test(clean)) {
    return {
      intent: 'set_language',
      language: 'en-IN',
      spokenResponse: 'Language switched to English. Listening and speaking in English.',
    };
  }

  // --- Tab / Screen Switching ---
  if (
    /^(open|go to|show|switch to)\s*(live\s*vision|camera\s*tab|home screen|vision)$/.test(clean) ||
    /(लाइव विज़न|लाइव्ह व्हिजन|कैमरा खोलो|कॅमेरा उघडा)/.test(clean)
  ) {
    return { intent: 'open_tab', tab: 'vision', spokenResponse: quickReply('open_vision', language) };
  }
  if (
    /^(open|go to|show|switch to)\s*(navigation|maps|route|walking navigation)$/.test(clean) ||
    /(नेविगेशन खोलो|नेव्हिगेशन उघडा|मैप खोलो|नकाशा उघडा)/.test(clean)
  ) {
    return { intent: 'open_tab', tab: 'navigation', spokenResponse: quickReply('open_navigation', language) };
  }
  if (
    /^(open|go to|show|switch to)\s*(safety(\s*(and|&)\s*sos)?|sos\s*tab|tools|reminders|contacts|emergency contacts)$/.test(
      clean,
    ) ||
    /(सुरक्षा खोलो|सुरक्षा उघडा)/.test(clean)
  ) {
    return { intent: 'open_tab', tab: 'safety', spokenResponse: quickReply('open_safety', language) };
  }
  if (
    /^(open|go to|show|switch to)\s*(history|logs|records|activity)$/.test(clean) ||
    /(इतिहास खोलो|इतिहास उघडा|हिस्ट्री खोलो)/.test(clean)
  ) {
    return { intent: 'open_tab', tab: 'history', spokenResponse: quickReply('open_history', language) };
  }
  if (
    /^(open|go to|show|switch to)\s*(settings|preferences|options)$/.test(clean) ||
    /(सेटिंग्स खोलो|सेटिंग्ज उघडा|सेटिंग उघडा)/.test(clean)
  ) {
    return { intent: 'open_tab', tab: 'settings', spokenResponse: quickReply('open_settings', language) };
  }

  // --- Emergency SOS (Priority 1) ---
  if (
    /(emergency|trigger sos|send sos|\bsos\b|call for help|i need help|help me now|मदद करो|बचाओ|इमरजेंसी|आणीबाणी|मदत करा|वाचवा|madad karo|madat kara)/.test(
      clean,
    )
  ) {
    return {
      intent: 'trigger_sos',
      spokenResponse: quickReply('sos', language),
    };
  }

  // --- Reminders ---
  if (/(read|list|show|what are)\s*(my\s*)?reminders|(रिमाइंडर बताओ|रिमाइंडर सांगा)/.test(clean)) {
    return {
      intent: 'list_reminders',
      spokenResponse:
        language === 'hi-IN'
          ? 'आपके रिमाइंडर पढ़ रहा हूँ।'
          : language === 'mr-IN'
            ? 'तुमचे रिमाइंडर वाचत आहे.'
            : 'Reading your active reminders.',
    };
  }
  if (/(clear|delete|remove)\s*(all\s*)?reminders|(रिमाइंडर हटाओ|रिमाइंडर पुसा)/.test(clean)) {
    return {
      intent: 'clear_reminders',
      spokenResponse:
        language === 'hi-IN'
          ? 'सभी रिमाइंडर हटा रहा हूँ।'
          : language === 'mr-IN'
            ? 'सर्व रिमाइंडर पुसत आहे.'
            : 'Clearing your reminders.',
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
    /(कैमरा शुरू|कॅमेरा सुरू|स्मार्ट असिस्ट शुरू|स्मार्ट असिस्ट सुरू|शुरू करो|सुरू करा|चालू करो|चालू करा|shuru karo|suru kara)/.test(
      clean,
    )
  ) {
    return {
      intent: 'start',
      spokenResponse: quickReply('start', language),
    };
  }
  if (
    /^(stop|pause|disable|turn off|close)\s*(smart\s*assist|camera|detection|assist|vision)$/.test(
      clean,
    ) ||
    /(कैमरा बंद|कॅमेरा बंद|स्मार्ट असिस्ट बंद|स्मार्ट असिस्ट थांबवा|बंद करो|बंद करा|थांबवा|रुको|band karo|band kara|thambva)/.test(
      clean,
    )
  ) {
    return {
      intent: 'stop',
      spokenResponse: quickReply('stop', language),
    };
  }
  if (
    /(precision scan|high accuracy scan|scan objects|detect objects|refine boxes|सटीक स्कैन|अचूक स्कॅन|वस्तू ओळखा|वस्तु पहचानो)/.test(
      clean,
    )
  ) {
    return {
      intent: 'precision_scan',
      spokenResponse: quickReply('precision_scan', language),
    };
  }

  // --- Navigation Controls & Steps ---
  if (
    /(stop|cancel|end)\s*(navigation|route|directions|walking)|(नेविगेशन बंद|नेव्हिगेशन थांबवा|रास्ता बंद)/.test(
      clean,
    )
  ) {
    return {
      intent: 'stop_navigation',
      spokenResponse: quickReply('stop_nav', language),
    };
  }
  if (/(next step|next direction|next turn|what is next|अगला कदम|पुढची पायरी|पुढील पायरी)/.test(clean)) {
    return {
      intent: 'next_step',
      spokenResponse: quickReply('next_step', language),
    };
  }
  if (/(previous step|last step|go back a step|previous direction|पिछला कदम|मागील पायरी)/.test(clean)) {
    return {
      intent: 'previous_step',
      spokenResponse: quickReply('prev_step', language),
    };
  }
  if (/(repeat step|current step|current direction|read step|पायरी पुन्हा सांगा|कदम दोहराओ)/.test(clean)) {
    return {
      intent: 'repeat_step',
      spokenResponse: quickReply('repeat_step', language),
    };
  }
  if (
    /(where am i|my location|current location|gps location|मेरा लोकेशन|मैं कहाँ हूँ|मैं कहां हूं|मी कुठे आहे|माझे लोकेशन|mi kuthe aahe|main kahan hoon)/.test(
      clean,
    )
  ) {
    return {
      intent: 'where_am_i',
      spokenResponse: quickReply('where_am_i', language),
    };
  }

  // --- Document / Product Reader, Visual Q&A, Object Finder, Lighting & Daily Utilities ---
  if (
    /(read|scan|check).*(document|page|letter|menu|receipt|bill|food|product|package|packaging|ingredients|allergen|nutrition|best before)/.test(
      clean,
    ) ||
    /(दस्तावेज़ पढ़ो|कागदपत्र वाचा|मेनू पढ़ो|मेनू वाचा|बिल पढ़ो|बिल वाचा|प्रोडक्ट स्कैन|उत्पाद पढ़ो)/.test(
      clean,
    )
  ) {
    return {
      intent: 'read_document',
      spokenResponse: quickReply('read_document', language),
    };
  }
  if (
    /(stop finding|cancel finder|stop object finder|found it|clear target|खोजना बंद|शोधणे थांबवा|सापडले|मिल गया)/.test(
      clean,
    )
  ) {
    return {
      intent: 'stop_find_object',
      spokenResponse: quickReply('stop_finder', language),
    };
  }
  const askCameraMatch = clean.match(
    /^(?:ask camera|ask vision|ask smart assist|check if|tell me if|कैमरे से पूछो|कॅमेराला विचार)\s+(.+)/,
  );
  if (askCameraMatch && askCameraMatch[1]) {
    const question = askCameraMatch[1].trim();
    return {
      intent: 'ask_vision',
      visualQuestion: question,
      spokenResponse: quickReply('ask_vision', language),
    };
  }
  if (
    /(check lighting|light level|ambient light|how bright|is it dark|is the light on|are the lights on|lights on|रोशनी कितनी|लाइट चालू|अंधेरा है|प्रकाश किती|दिवा चालू|अंधार आहे)/.test(
      clean,
    )
  ) {
    return {
      intent: 'check_lighting',
      spokenResponse: quickReply('check_lighting', language),
    };
  }
  if (
    /(turn on|enable|open|start)\s*(screen\s*light|screen\s*torch|flashlight|torch|टॉर्च|फ्लैशलाइट)/.test(
      clean,
    ) ||
    /^(flashlight|torch|screen torch|screen light)\s*(on|चालू|सुरू)?$/.test(clean)
  ) {
    return {
      intent: 'toggle_screen_torch',
      direction: 'on',
      spokenResponse: quickReply('torch_on', language),
    };
  }
  if (
    /(turn off|disable|close|stop)\s*(screen\s*light|screen\s*torch|flashlight|torch|टॉर्च|फ्लैशलाइट)/.test(
      clean,
    ) ||
    /^(flashlight|torch|screen torch|screen light)\s*(off|बंद)$/.test(clean)
  ) {
    return {
      intent: 'toggle_screen_torch',
      direction: 'off',
      spokenResponse: quickReply('torch_off', language),
    };
  }
  if (
    /(what time|current time|tell me the time|what('?s| is) today('?s)? date|what day is it|कितने बजे|समय क्या है|आज की तारीख|किती वाजले|वेळ काय|आजची तारीख)/.test(
      clean,
    )
  ) {
    return {
      intent: 'tell_time',
      spokenResponse: quickReply('tell_time', language),
    };
  }
  if (
    /(battery level|check battery|how much battery|battery percentage|battery status|बैटरी कितनी|बैटरी स्टेटस|बॅटरी किती)/.test(
      clean,
    )
  ) {
    return {
      intent: 'check_battery',
      spokenResponse: quickReply('check_battery', language),
    };
  }
  if (
    /(daily briefing|status briefing|quick briefing|status report|give me a briefing|डेली ब्रीफिंग|संपूर्ण माहिती)/.test(
      clean,
    )
  ) {
    return {
      intent: 'daily_briefing',
      spokenResponse: quickReply('daily_briefing', language),
    };
  }

  // --- Specialized Recognition: Medicine, Currency, OCR ---
  if (
    /(medicine|tablet|pill|capsule|prescription|expiry|drug|दवा|दवाई|गोली|औषध|गोळी|aushadh|dava)/.test(
      clean,
    )
  ) {
    return {
      intent: 'identify_medicine',
      spokenResponse: quickReply('medicine', language),
    };
  }
  if (
    /(currency|money|rupee|rupees|cash|banknote|count notes|which note|how much money|पैसे|नोट|रुपये|रुपए|चलन|paise)/.test(
      clean,
    )
  ) {
    return {
      intent: 'identify_currency',
      spokenResponse: quickReply('currency', language),
    };
  }
  if (
    /(read|what does).*(sign|signboard|text|board|bus|label|notice|poster)/.test(clean) ||
    /^(read text|scan text|ocr)$/.test(clean) ||
    /(बोर्ड पढ़ो|लिखावट पढ़ो|टेक्स्ट पढ़ो|मजकूर वाचा|फलक वाचा|पाटी वाचा|बोर्ड वाचा|majkur vacha|board padho)/.test(
      clean,
    )
  ) {
    return {
      intent: 'read_sign',
      spokenResponse: quickReply('read_sign', language),
    };
  }

  // --- Scene Understanding & Directional Checks ---
  if (
    /(describe|what('?s| is) around|my surroundings|full scene|describe scene|आसपास क्या है|आसपास बताओ|दृश्य बताओ|आजूबाजूला काय आहे|आजूबाजूचे सांगा|दृश्य सांगा|aajubajula kay aahe|aaspas batao|aaspas kya hai)/.test(
      clean,
    )
  ) {
    return {
      intent: 'describe_scene',
      spokenResponse: quickReply('describe_scene', language),
    };
  }
  if (
    /(what('?s| is) in front|ahead of me|in front of me|सामने क्या है|समोर काय आहे|samor kay aahe|samne kya hai)/.test(
      clean,
    )
  ) {
    return {
      intent: 'check_front',
      spokenResponse: quickReply('check_front', language),
    };
  }
  if (
    /(what('?s| is) on my left|to my left|left side|बाईं ओर|बाएं क्या है|डाव्या बाजूला|डावीकडे काय आहे|davikade kay aahe)/.test(
      clean,
    )
  ) {
    return {
      intent: 'check_left',
      spokenResponse: quickReply('check_left', language),
    };
  }
  if (
    /(what('?s| is) on my right|to my right|right side|दाईं ओर|दाएं क्या है|उजव्या बाजूला|उजवीकडे काय आहे|ujvikade kay aahe)/.test(
      clean,
    )
  ) {
    return {
      intent: 'check_right',
      spokenResponse: quickReply('check_right', language),
    };
  }
  if (
    /(identify|describe|who is).*(person|people|someone)|(सामने कौन है|समोर कोण आहे|व्यक्ती ओळखा)/.test(
      clean,
    )
  ) {
    return {
      intent: 'identify_person',
      spokenResponse: quickReply('identify_person', language),
    };
  }
  if (/(describe|what is).*(object|this|thing)/.test(clean)) {
    return {
      intent: 'describe_object',
      spokenResponse: quickReply('check_front', language),
    };
  }
  if (
    /(repeat|say again|last (message|instruction|alert)|दोहराओ|फिर से बोलो|फिर से बताओ|पुन्हा सांगा|परत सांगा|punha sanga|dohrao)/.test(
      clean,
    )
  ) {
    return {
      intent: 'repeat_last',
      spokenResponse: quickReply('repeat_last', language),
    };
  }

  // --- Processing Mode & Accessibility Controls ---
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
  if (/(speak faster|faster voice|increase speed|speed up|तेज बोलो|तेज़ बोलो|वेगाने बोला|जलद बोला)/.test(clean)) {
    return {
      intent: 'set_speech_rate',
      direction: 'up',
      spokenResponse: quickReply('faster', language),
    };
  }
  if (/(speak slower|slower voice|decrease speed|slow down|धीरे बोलो|हळू बोला|सावकाश बोला)/.test(clean)) {
    return {
      intent: 'set_speech_rate',
      direction: 'down',
      spokenResponse: quickReply('slower', language),
    };
  }
  if (/(volume up|louder|increase volume|आवाज़ बढ़ाओ|आवाज बढ़ाओ|आवाज वाढवा)/.test(clean)) {
    return {
      intent: 'set_volume',
      direction: 'up',
      spokenResponse: quickReply('vol_up', language),
    };
  }
  if (/(volume down|quieter|decrease volume|softer|आवाज़ कम करो|आवाज कम करो|आवाज कमी करा)/.test(clean)) {
    return {
      intent: 'set_volume',
      direction: 'down',
      spokenResponse: quickReply('vol_down', language),
    };
  }
  if (/(mute voice|voice off|quiet mode|silence voice|आवाज़ बंद|आवाज बंद)/.test(clean)) {
    return {
      intent: 'toggle_voice',
      direction: 'off',
      spokenResponse:
        language === 'hi-IN'
          ? 'आवाज़ बंद की जा रही है।'
          : language === 'mr-IN'
            ? 'आवाज बंद करत आहे.'
            : 'Voice output muted.',
    };
  }
  if (/(unmute voice|voice on|enable voice|आवाज़ चालू|आवाज सुरू)/.test(clean)) {
    return {
      intent: 'toggle_voice',
      direction: 'on',
      spokenResponse:
        language === 'hi-IN'
          ? 'आवाज़ मार्गदर्शन चालू हो गया है।'
          : language === 'mr-IN'
            ? 'आवाज मार्गदर्शन सुरू झाले आहे.'
            : 'Voice guidance is now enabled.',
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
  if (/(enable|turn on|start)\s*(landmark|transit|station)\s*(alerts|announcements|updates)?/.test(clean)) {
    return {
      intent: 'toggle_landmark_alerts',
      direction: 'on',
      spokenResponse: quickReply('landmark_alerts_on', language),
    };
  }
  if (/(disable|turn off|stop|pause|mute)\s*(landmark|transit|station)\s*(alerts|announcements|updates)?/.test(clean)) {
    return {
      intent: 'toggle_landmark_alerts',
      direction: 'off',
      spokenResponse: quickReply('landmark_alerts_off', language),
    };
  }
  if (
    /(nearby\s*(landmarks?|transit|stations?|bus stops?|metro|stops?)|what\s*(landmarks?|transit|stations?)\s*(are\s*)?(near|nearby|around)|announce\s*(nearby\s*)?(landmarks?|transit|stations?)|आसपास के (लैंडमार्क|स्टेशन|बस स्टॉप)|जवळचे (लँडमार्क|स्टेशन|बस स्टॉप))/.test(
      clean,
    )
  ) {
    return {
      intent: 'announce_nearby_pois',
      spokenResponse: quickReply('nearby_pois', language),
    };
  }
  if (/(^help$|voice commands|what can i say|list commands|command list|मदद|सहायता|मदत|कमांड बताओ|कमांड सांगा)/.test(clean)) {
    return {
      intent: 'help',
      spokenResponse: quickReply('help', language),
    };
  }

  // --- Walking Navigation Destinations ---
  if (
    /(go home|take me home|navigate home|directions home|walk home|घर जाना है|घर ले चलो|घरी जायचे आहे|घरी घेऊन जा|ghari jayche aahe|ghar jana hai)/.test(
      clean,
    )
  ) {
    return {
      intent: 'navigate_home',
      spokenResponse: quickReply('navigate_home', language),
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

  const findObjMatch = clean.match(
    /(?:find|locate|look for|search for|where is|where are)\s+(?:my|the|a|an)\s+(.+)/,
  );
  if (findObjMatch && findObjMatch[1]) {
    const targetObj = findObjMatch[1].trim();
    if (
      targetObj &&
      !/^(home|nearest|closest|nearby|hospital|pharmacy|station|bus stop|atm|bank|restaurant|cafe|park|airport|metro)/.test(
        targetObj,
      )
    ) {
      return {
        intent: 'find_object',
        targetObject: targetObj,
        spokenResponse: `Looking for ${targetObj} in the camera view.`,
      };
    }
  }

  const navMatch = clean.match(
    /(?:navigate to|directions to|take me to|walk to|go to|i want to go to)\s+(.+)/,
  );
  if (navMatch && navMatch[1]) {
    const destination = navMatch[1].trim();
    if (destination === 'home') {
      return {
        intent: 'navigate_home',
        spokenResponse: quickReply('navigate_home', language),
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
  language: SupportedLanguage = 'en-IN',
): Promise<VoiceCommandResult> {
  const fastMatch = matchFastVoiceCommand(transcript, language);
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
    'read_document',
    'ask_vision',
    'find_object',
    'stop_find_object',
    'check_lighting',
    'toggle_screen_torch',
    'tell_time',
    'check_battery',
    'daily_briefing',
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
    'announce_nearby_pois',
    'toggle_landmark_alerts',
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

  let rawText: string;
  try {
    rawText = await generateJsonWithFallback({
      contents: `User voice command: "${transcript.slice(0, 300)}"`,
      systemInstruction: `Classify a visually impaired user's spoken command (in ANY language: English, Hindi, Marathi, Tamil, Telugu, Kannada, Gujarati, Bengali, Malayalam, Punjabi, Urdu, Spanish, French, German, Arabic — including native script or Romanized transliteration) for Smart Assist into one of these intents: ${validIntents.join(', ')}.
${languageDirective(language)}
Field rules:
- navigate_destination: set destination to place name or address.
- find_nearest: set searchQuery to place type (e.g., "hospital", "pharmacy", "bus stop").
- find_object: when the user wants to find a physical everyday object in the camera view (e.g., keys, bottle, phone, chair, bag, glasses, door); set targetObject to the short English object name (e.g., "bottle", "cell phone", "chair", "keys", "backpack").
- stop_find_object: stop looking for the target object.
- read_document: read a full page, letter, receipt, menu, or packaged food product label including expiry/allergens.
- ask_vision: when the user asks any specific visual question about what the camera sees (e.g., "is the door open?", "is the stove on?", "how many chairs are there?"); set visualQuestion to their question.
- check_lighting: check how bright or dark the room is / if lights are on.
- toggle_screen_torch: set direction to on or off to toggle the screen light/flashlight.
- tell_time / check_battery / daily_briefing: on-device time, date, battery, or daily status briefing.
- open_tab: set tab to one of vision, navigation, safety, history, settings.
- set_processing_mode: set processingMode to hybrid or edge_only.
- set_language: set language to one of en-IN, hi-IN, mr-IN, ta-IN, te-IN, kn-IN, gu-IN, bn-IN, ml-IN, pa-IN, ur-IN, es-ES, fr-FR, de-DE, ar-SA.
- add_reminder: set reminderTitle and optional reminderMinutes (integer).
- set_speech_rate / set_volume: set direction to up or down.
- toggle_voice / toggle_spatial_audio / toggle_haptics / toggle_continuous_listening / toggle_landmark_alerts: set direction to on or off.
- announce_nearby_pois: when the user asks what landmarks, bus stops, metro, or transit stations are nearby during walking navigation.
- toggle_theme: set direction to dark or light.
- unknown: give a brief helpful spokenResponse in the target language listing 2-3 example commands.`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          intent: { type: Type.STRING, enum: validIntents },
          spokenResponse: { type: Type.STRING },
          destination: { type: Type.STRING, nullable: true },
          searchQuery: { type: Type.STRING, nullable: true },
          targetObject: { type: Type.STRING, nullable: true },
          visualQuestion: { type: Type.STRING, nullable: true },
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
              'ml-IN',
              'pa-IN',
              'ur-IN',
              'es-ES',
              'fr-FR',
              'de-DE',
              'ar-SA',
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
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      return {
        intent: 'unknown',
        spokenResponse: quickReply('help', language),
      };
    }
    throw err;
  }
  const parsed = parseModelJson<Partial<VoiceCommandResult>>(rawText, {});
  return {
    intent: parsed.intent || 'unknown',
    spokenResponse:
      parsed.spokenResponse ||
      quickReply('help', language) ||
      'Sorry, I did not understand that command. Say "Help" to hear all voice commands.',
    destination: parsed.destination || undefined,
    searchQuery: parsed.searchQuery || undefined,
    targetObject: parsed.targetObject || undefined,
    visualQuestion: parsed.visualQuestion || undefined,
    tab: parsed.tab || undefined,
    processingMode: parsed.processingMode || undefined,
    language: parsed.language || undefined,
    reminderTitle: parsed.reminderTitle || undefined,
    reminderMinutes:
      typeof parsed.reminderMinutes === 'number' ? parsed.reminderMinutes : undefined,
    direction: parsed.direction || undefined,
  };
}
