import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  OcrResult,
  SceneAnalysisResult,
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

const MODEL_NAME = 'gemini-4-hydrogen';

export interface SceneDescribeInput {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  includeFacialExpression: boolean;
  focusMode?: 'general' | 'person' | 'object' | 'front' | 'left' | 'right';
  detectedObjectsSummary?: string;
}

export async function analyzeSceneFrame(
  input: SceneDescribeInput,
): Promise<SceneAnalysisResult> {
  const ai = getAiClient();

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

Strict safety and honesty rules:
1. Keep spoken descriptions concise, calm, concrete, and directly useful (2-4 short sentences for sceneSummary).
2. NEVER hallucinate or guess details that are blurry, occluded, or poorly lit; explicitly say the detail is unclear.
3. NEVER claim that a road or intersection is safe to cross. If vehicles, traffic lights, or streets are visible, remind the user to stop and check traffic.
4. Do NOT fabricate exact metric distances; use approximate terms only when visual cues clearly support them (e.g., "very close", "a few steps ahead", "roughly two to three metres ahead") or say distance is uncertain.
5. Identify potential hazards carefully: obstacles blocking the walking path, approaching vehicles/motorcycles/bicycles, stairs/steps, potholes/uneven surfaces, closed doors, narrow passages, and low hanging objects.
6. Do NOT make unsupported assumptions about a person's identity, intentions, or unseen activities. Only describe visible posture, clothing colors, held objects, and clearly visible actions.
7. ${expressionInstruction}
8. For readableText, only include clearly legible text (shop names, signboards, bus route numbers, room numbers, building names, direction boards). Omit blurry or uncertain text completely.
9. ${focusGuidance}`;

  const detectionContext = input.detectedObjectsSummary
    ? `Live object detector context (verify visually against the image before mentioning): ${input.detectedObjectsSummary}`
    : 'Analyze the camera frame directly.';

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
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
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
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
    },
  });

  const rawText = (response.text ?? '{}').trim();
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
): Promise<OcrResult> {
  const ai = getAiClient();

  const systemInstruction = `You are an assistive OCR reader for a visually impaired user.
Read clearly visible text in the image such as shop names, signboards, room numbers, building names, direction boards, bus route numbers, bus destination boards, and important printed notices.
Rules:
1. Only extract text that is genuinely legible. Do NOT guess or fabricate blurred, cut-off, or unreadable words.
2. If no clear text is visible, return an empty items array and set spokenSummary to "No clearly readable text or signboard is visible right now."
3. Keep spokenSummary natural and brief (e.g., "The signboard ahead says City Hospital." or "Bus route number 25 is visible.").`;

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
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
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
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
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as Omit<OcrResult, 'timestamp'>;

  return {
    spokenSummary:
      parsed.spokenSummary || 'No clearly readable text or signboard is visible right now.',
    items: Array.isArray(parsed.items) ? parsed.items : [],
    timestamp: new Date().toISOString(),
  };
}

export function matchFastVoiceCommand(transcript: string): VoiceCommandResult | null {
  const clean = transcript.trim().toLowerCase().replace(/[?.!,]+$/g, '');

  if (/^(start|begin|enable|activate)\s*(smart\s*assist|camera|detection|assist)?$/.test(clean)) {
    return {
      intent: 'start',
      spokenResponse: 'Starting Smart Assist live vision.',
    };
  }
  if (/^(stop|pause|disable|turn off)\s*(smart\s*assist|camera|detection|assist)$/.test(clean)) {
    return {
      intent: 'stop',
      spokenResponse: 'Stopping Smart Assist live vision.',
    };
  }
  if (/(stop|cancel|end)\s*(navigation|route|directions)/.test(clean)) {
    return {
      intent: 'stop_navigation',
      spokenResponse: 'Stopping walking navigation.',
    };
  }
  if (/(repeat|say again|last (message|instruction|alert))/.test(clean)) {
    return {
      intent: 'repeat_last',
      spokenResponse: 'Repeating the last announcement.',
    };
  }
  if (/(describe|what('?s| is) around|my surroundings|full scene|describe scene)/.test(clean)) {
    return {
      intent: 'describe_scene',
      spokenResponse: 'Analyzing your surroundings now.',
    };
  }
  if (/(what('?s| is) in front|ahead of me|in front of me)/.test(clean)) {
    return {
      intent: 'check_front',
      spokenResponse: 'Checking what is in front of you.',
    };
  }
  if (/(what('?s| is) on my left|to my left|left side)/.test(clean)) {
    return {
      intent: 'check_left',
      spokenResponse: 'Checking your left side.',
    };
  }
  if (/(what('?s| is) on my right|to my right|right side)/.test(clean)) {
    return {
      intent: 'check_right',
      spokenResponse: 'Checking your right side.',
    };
  }
  if (/(read|what does).*(sign|signboard|text|board|bus|label)/.test(clean) || clean === 'read text') {
    return {
      intent: 'read_sign',
      spokenResponse: 'Reading visible text and signboards.',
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
  if (/(go home|take me home|navigate home|directions home|walk home)/.test(clean)) {
    return {
      intent: 'navigate_home',
      spokenResponse: 'Starting walking navigation home.',
    };
  }

  const nearestMatch = clean.match(/(?:find|locate|where is|take me to)\s+(?:the\s+)?(?:nearest|closest|nearby)\s+(.+)/);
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
): Promise<VoiceCommandResult> {
  const fastMatch = matchFastVoiceCommand(transcript);
  if (fastMatch) {
    return fastMatch;
  }

  const ai = getAiClient();
  const validIntents: VoiceIntentType[] = [
    'start',
    'stop',
    'describe_scene',
    'check_front',
    'check_left',
    'check_right',
    'read_sign',
    'identify_person',
    'describe_object',
    'repeat_last',
    'navigate_home',
    'navigate_destination',
    'find_nearest',
    'stop_navigation',
    'unknown',
  ];

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: `User voice command: "${transcript.slice(0, 300)}"`,
    config: {
      systemInstruction: `Classify a visually impaired user's spoken command for Smart Assist into one of these intents: ${validIntents.join(', ')}.
If intent is navigate_destination, set destination to the place name or address.
If intent is find_nearest, set searchQuery to the place type (e.g. "hospital", "pharmacy", "bus stop").
If the command doesn't match any supported action, set intent to "unknown" and provide a brief helpful spokenResponse listing 2-3 example commands.`,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          intent: { type: Type.STRING, enum: validIntents },
          spokenResponse: { type: Type.STRING },
          destination: { type: Type.STRING, nullable: true },
          searchQuery: { type: Type.STRING, nullable: true },
        },
        required: ['intent', 'spokenResponse'],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as VoiceCommandResult;
  return {
    intent: parsed.intent || 'unknown',
    spokenResponse:
      parsed.spokenResponse ||
      'Sorry, I did not understand that command. Try saying "Describe my surroundings", "Read the signboard", or "Find the nearest hospital".',
    destination: parsed.destination || undefined,
    searchQuery: parsed.searchQuery || undefined,
  };
}
