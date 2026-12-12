import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  addEmergencyContact,
  clearHistoryForUser,
  clearRemindersForUser,
  createReminder,
  deleteEmergencyContact,
  deleteReminder,
  getEmergencyContactsForUid,
  getMedicineScansForUid,
  getOrCreateUser,
  getRecentDetectionsForUid,
  getRecentNavigationsForUid,
  getRecentVoiceAlertsForUid,
  getRemindersForUid,
  recordDetections,
  recordMedicineScan,
  recordNavigationSession,
  recordVoiceAlert,
  updateNavigationStatus,
  updateReminderCompleted,
  updateUserHomeAddress,
  type DetectionInsertInput,
} from './src/db/repository.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  analyzeSceneFrame,
  answerVisualQuestionFromFrame,
  detectObjectsWithGemini,
  extractReadableTextFromFrame,
  findSpecificObjectInFrame,
  identifyCurrencyFromFrame,
  identifyMedicineFromFrame,
  isQuotaExhaustedError,
  parseGeminiHttpError,
  parseVoiceCommandWithGemini,
  readDocumentOrProductFromFrame,
  synthesizeSpeechWithGemini,
  transcribeVoiceCommandAudio,
} from './src/server/geminiVision.ts';
import type { AiVoicePersona, SupportedLanguage } from './src/types/smartAssist.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
]);
const ALLOWED_VOICE_NAMES = new Set<AiVoicePersona>([
  'Kore',
  'Puck',
  'Charon',
  'Fenrir',
  'Zephyr',
]);
const ALLOWED_LANGUAGES = new Set<SupportedLanguage>([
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
]);
const MAX_BASE64_LENGTH = 5 * 1024 * 1024; // ~3.7MB payload

interface RuntimeAssistStatus {
  active: boolean;
  startedAt: string | null;
  activeNavigationDestination: string | null;
  activeNavigationId: number | null;
}

const runtimeStatus: RuntimeAssistStatus = {
  active: false,
  startedAt: null,
  activeNavigationDestination: null,
  activeNavigationId: null,
};

function parseLanguage(raw: unknown): SupportedLanguage {
  if (typeof raw === 'string' && ALLOWED_LANGUAGES.has(raw as SupportedLanguage)) {
    return raw as SupportedLanguage;
  }
  return 'en-IN';
}

function validateImagePayload(body: unknown): {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
} | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as Record<string, unknown>;
  const rawImage = record['imageBase64'];
  const rawMime = record['mimeType'];
  if (typeof rawImage !== 'string' || rawImage.length < 32 || rawImage.length > MAX_BASE64_LENGTH) {
    return null;
  }
  const mimeType =
    typeof rawMime === 'string' && ALLOWED_IMAGE_MIMES.has(rawMime)
      ? (rawMime as 'image/jpeg' | 'image/png' | 'image/webp')
      : 'image/jpeg';

  const cleaned = rawImage.includes(',') ? rawImage.split(',')[1] ?? '' : rawImage;
  if (!cleaned || cleaned.length > MAX_BASE64_LENGTH) return null;
  return { imageBase64: cleaned, mimeType };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
      next(err);
    },
  );

  // --- Core Smart Assist Runtime Status Endpoints ---
  app.get('/api/status', (_req, res) => {
    res.json({
      active: runtimeStatus.active,
      startedAt: runtimeStatus.startedAt,
      activeNavigationDestination: runtimeStatus.activeNavigationDestination,
      geminiConfigured: Boolean(process.env['GEMINI_API_KEY']),
      mapsConfigured: Boolean(process.env['VITE_GOOGLE_MAPS_API_KEY']),
    });
  });

  app.post('/api/start', (_req, res) => {
    runtimeStatus.active = true;
    runtimeStatus.startedAt = new Date().toISOString();
    res.json({ status: 'started', startedAt: runtimeStatus.startedAt });
  });

  app.post('/api/stop', (_req, res) => {
    runtimeStatus.active = false;
    runtimeStatus.startedAt = null;
    res.json({ status: 'stopped' });
  });

  // --- Cloud Precision 2D Object Detection (Hybrid Edge + Cloud Router) ---
  app.post('/api/detect-objects', async (req, res) => {
    const validated = validateImagePayload(req.body);
    if (!validated) {
      res.status(400).json({ error: 'A valid camera frame image is required.' });
      return;
    }

    try {
      const result = await detectObjectsWithGemini(
        validated.imageBase64,
        validated.mimeType,
      );
      res.json(result);
    } catch (error) {
      const { status, message } = parseGeminiHttpError(
        error,
        'Unable to run cloud object detection right now.',
      );
      if (isQuotaExhaustedError(error)) {
        console.warn('Cloud 2D object detection rate-limited:', message);
      } else {
        console.warn('Cloud 2D object detection unavailable:', message);
      }
      res.status(status).json({ error: message });
    }
  });

  // --- Detailed Multimodal Scene Understanding ---
  app.post('/api/describe', async (req, res) => {
    const validated = validateImagePayload(req.body);
    if (!validated) {
      res.status(400).json({ error: 'A valid camera frame image is required.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const includeFacialExpression = Boolean(body['includeFacialExpression']);
    const allowedFocus = new Set(['general', 'person', 'object', 'front', 'left', 'right']);
    const focusMode =
      typeof body['focusMode'] === 'string' && allowedFocus.has(body['focusMode'])
        ? (body['focusMode'] as 'general' | 'person' | 'object' | 'front' | 'left' | 'right')
        : 'general';
    const detectedObjectsSummary =
      typeof body['detectedObjectsSummary'] === 'string'
        ? body['detectedObjectsSummary'].slice(0, 500)
        : undefined;
    const language = parseLanguage(body['language']);

    try {
      const result = await analyzeSceneFrame({
        imageBase64: validated.imageBase64,
        mimeType: validated.mimeType,
        includeFacialExpression,
        focusMode,
        detectedObjectsSummary,
        language,
      });
      res.json(result);
    } catch (error) {
      const { status, message } = parseGeminiHttpError(
        error,
        'Unable to analyze camera scene right now.',
      );
      console.warn('Scene description unavailable:', message);
      res.status(status).json({ error: message });
    }
  });

  // --- Dedicated Signboard & Bus Route OCR ---
  app.post('/api/ocr', async (req, res) => {
    const validated = validateImagePayload(req.body);
    if (!validated) {
      res.status(400).json({ error: 'A valid camera frame image is required.' });
      return;
    }

    const language = parseLanguage((req.body as Record<string, unknown>)['language']);
    try {
      const result = await extractReadableTextFromFrame(
        validated.imageBase64,
        validated.mimeType,
        language,
      );
      res.json(result);
    } catch (error) {
      const { status, message } = parseGeminiHttpError(
        error,
        'Unable to read text from the camera view.',
      );
      console.warn('OCR extraction unavailable:', message);
      res.status(status).json({ error: message });
    }
  });

  // --- PDF Module 4: Medicine Label & Expiry Recognition ---
  app.post('/api/medicine', async (req, res) => {
    const validated = validateImagePayload(req.body);
    if (!validated) {
      res.status(400).json({ error: 'A valid camera frame image is required.' });
      return;
    }

    const language = parseLanguage((req.body as Record<string, unknown>)['language']);
    try {
      const result = await identifyMedicineFromFrame(
        validated.imageBase64,
        validated.mimeType,
        language,
      );
      res.json(result);
    } catch (error) {
      const { status, message } = parseGeminiHttpError(
        error,
        'Unable to identify medicine right now.',
      );
      console.warn('Medicine recognition unavailable:', message);
      res.status(status).json({ error: message });
    }
  });

  // --- PDF Module 4: Currency Note & Coin Recognition ---
  app.post('/api/currency', async (req, res) => {
    const validated = validateImagePayload(req.body);
    if (!validated) {
      res.status(400).json({ error: 'A valid camera frame image is required.' });
      return;
    }

    const language = parseLanguage((req.body as Record<string, unknown>)['language']);
    try {
      const result = await identifyCurrencyFromFrame(
        validated.imageBase64,
        validated.mimeType,
        language,
      );
      res.json(result);
    } catch (error) {
      const { status, message } = parseGeminiHttpError(
        error,
        'Unable to identify currency right now.',
      );
      console.warn('Currency recognition unavailable:', message);
      res.status(status).json({ error: message });
    }
  });

  // --- Full-Page Document, Menu, Receipt & Packaged Food/Product Reader ---
  app.post('/api/read-document', async (req, res) => {
    const validated = validateImagePayload(req.body);
    if (!validated) {
      res.status(400).json({ error: 'A valid camera frame image is required.' });
      return;
    }

    const language = parseLanguage((req.body as Record<string, unknown>)['language']);
    try {
      const result = await readDocumentOrProductFromFrame(
        validated.imageBase64,
        validated.mimeType,
        language,
      );
      res.json(result);
    } catch (error) {
      const { status, message } = parseGeminiHttpError(
        error,
        'Unable to read document or product label right now.',
      );
      console.warn('Document reader unavailable:', message);
      res.status(status).json({ error: message });
    }
  });

  // --- Ask Camera Anything (Visual Q&A) ---
  app.post('/api/ask-vision', async (req, res) => {
    const validated = validateImagePayload(req.body);
    if (!validated) {
      res.status(400).json({ error: 'A valid camera frame image is required.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const question =
      typeof body['question'] === 'string' ? body['question'].trim() : '';
    if (!question) {
      res.status(400).json({ error: 'A visual question is required.' });
      return;
    }
    const language = parseLanguage(body['language']);

    try {
      const result = await answerVisualQuestionFromFrame(
        validated.imageBase64,
        validated.mimeType,
        question,
        language,
      );
      res.json(result);
    } catch (error) {
      const { status, message } = parseGeminiHttpError(
        error,
        'Unable to answer your visual question right now.',
      );
      console.warn('Visual Q&A unavailable:', message);
      res.status(status).json({ error: message });
    }
  });

  // --- Dedicated Targeted 2D Object Finder Radar (small/everyday items + landmark hints) ---
  app.post('/api/find-object', async (req, res) => {
    const validated = validateImagePayload(req.body);
    if (!validated) {
      res.status(400).json({ error: 'A valid camera frame image is required.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const targetObject =
      typeof body['targetObject'] === 'string' ? body['targetObject'].trim() : '';
    if (!targetObject) {
      res.status(400).json({ error: 'A target object name is required.' });
      return;
    }
    const language = parseLanguage(body['language']);

    try {
      const result = await findSpecificObjectInFrame(
        validated.imageBase64,
        validated.mimeType,
        targetObject,
        language,
      );
      res.json(result);
    } catch (error) {
      const { status, message } = parseGeminiHttpError(
        error,
        'Unable to search for that object right now.',
      );
      console.warn('Targeted object finder unavailable:', message);
      res.status(status).json({ error: message });
    }
  });

  // --- Voice Command Intent Processing (Full-App Voice Control) ---
  app.post('/api/voice-command', async (req, res) => {
    const transcript =
      typeof req.body?.transcript === 'string' ? req.body.transcript.trim() : '';
    if (!transcript) {
      res.status(400).json({ error: 'Voice command transcript is required.' });
      return;
    }
    const language = parseLanguage(req.body?.language);

    try {
      const result = await parseVoiceCommandWithGemini(transcript, language);
      res.json(result);
    } catch (error) {
      const { status, message } = parseGeminiHttpError(
        error,
        'Could not process voice command right now.',
      );
      console.warn('Voice command parsing unavailable:', message);
      res.status(status).json({ error: message });
    }
  });

  // --- Multilingual Neural Text-to-Speech (Gemini 3.8 Flash Lite TTS) ---
  app.post('/api/tts', async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 600) {
      res.status(400).json({ error: 'Speech text between 1 and 600 characters is required.' });
      return;
    }
    const language = parseLanguage(req.body?.language);
    const rawVoice = req.body?.voiceName;
    const voiceName: AiVoicePersona =
      typeof rawVoice === 'string' && ALLOWED_VOICE_NAMES.has(rawVoice as AiVoicePersona)
        ? (rawVoice as AiVoicePersona)
        : 'Kore';

    try {
      const result = await synthesizeSpeechWithGemini({
        text,
        language,
        voiceName,
      });
      res.json(result);
    } catch (error) {
      const { message } = parseGeminiHttpError(
        error,
        'Natural voice synthesis is temporarily unavailable.',
      );
      console.warn('Gemini TTS fallback to browser voice:', message);
      res.json({
        fallbackToBrowser: true,
        retryAfterSec: 30,
        reason: 'unavailable',
      });
    }
  });

  // --- Multilingual Audio Transcription (Gemini 3.5 Transcribe) ---
  app.post('/api/transcribe', async (req, res) => {
    const rawAudio = req.body?.audioBase64;
    if (
      typeof rawAudio !== 'string' ||
      rawAudio.length < 32 ||
      rawAudio.length > MAX_BASE64_LENGTH
    ) {
      res.status(400).json({ error: 'Valid audio recording data is required.' });
      return;
    }
    const cleaned = rawAudio.includes(',') ? rawAudio.split(',')[1] ?? '' : rawAudio;
    const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.split(';')[0] ?? '' : '';
    const mimeType = ALLOWED_AUDIO_MIMES.has(rawMime) ? rawMime : 'audio/webm';
    const language = parseLanguage(req.body?.language);

    try {
      const result = await transcribeVoiceCommandAudio({
        audioBase64: cleaned,
        mimeType,
        language,
      });
      res.json(result);
    } catch (error) {
      const { status, message } = parseGeminiHttpError(
        error,
        'Unable to transcribe audio right now.',
      );
      console.warn('Audio transcription unavailable:', message);
      res.status(status).json({ error: message });
    }
  });

  // --- Authenticated User Profile & Saved Home Address ---
  app.get('/api/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const user = await getOrCreateUser(uid, email, name);
      res.json({
        userId: user.userId,
        username: user.username,
        email: user.email,
        homeAddress: user.homeAddress,
        createdAt: user.createdAt,
      });
    } catch (error) {
      console.error('Profile fetch failed:', error);
      res.status(500).json({ error: 'Unable to load profile.' });
    }
  });

  app.put('/api/profile/home', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      await getOrCreateUser(uid, email, name);
      const rawAddress = req.body?.homeAddress;
      const homeAddress =
        typeof rawAddress === 'string' && rawAddress.trim().length > 0
          ? rawAddress.trim().slice(0, 240)
          : null;
      const updated = await updateUserHomeAddress(uid, homeAddress);
      res.json({ homeAddress: updated?.homeAddress ?? null });
    } catch (error) {
      console.error('Home address update failed:', error);
      res.status(500).json({ error: 'Unable to save home address.' });
    }
  });

  // --- Emergency Contacts CRUD (PDF Slide 16 & 17) ---
  app.get('/api/emergency-contacts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      await getOrCreateUser(uid, req.user!.email ?? '', req.user!.name as string | undefined);
      const contacts = await getEmergencyContactsForUid(uid);
      res.json({ contacts });
    } catch (error) {
      console.error('Fetching emergency contacts failed:', error);
      res.status(500).json({ error: 'Unable to load emergency contacts.' });
    }
  });

  app.post('/api/emergency-contacts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const user = await getOrCreateUser(
        uid,
        req.user!.email ?? '',
        req.user!.name as string | undefined,
      );
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const relationship =
        typeof req.body?.relationship === 'string' ? req.body.relationship.trim() : 'Family';
      const phoneNumber =
        typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber.trim() : '';
      const isPrimary = Boolean(req.body?.isPrimary);

      if (!name || !phoneNumber) {
        res.status(400).json({ error: 'Contact name and phone number are required.' });
        return;
      }

      const contact = await addEmergencyContact(user.userId, {
        name,
        relationship,
        phoneNumber,
        isPrimary,
      });
      res.status(201).json({ contact });
    } catch (error) {
      console.error('Saving emergency contact failed:', error);
      res.status(500).json({ error: 'Unable to save emergency contact.' });
    }
  });

  app.delete('/api/emergency-contacts/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const user = await getOrCreateUser(
        uid,
        req.user!.email ?? '',
        req.user!.name as string | undefined,
      );
      const contactId = Number(req.params['id']);
      if (!Number.isInteger(contactId) || contactId <= 0) {
        res.status(400).json({ error: 'Invalid contact ID.' });
        return;
      }
      const deleted = await deleteEmergencyContact(user.userId, contactId);
      res.json({ deleted });
    } catch (error) {
      console.error('Deleting emergency contact failed:', error);
      res.status(500).json({ error: 'Unable to delete emergency contact.' });
    }
  });

  // --- Reminders CRUD (PDF Slide 16) ---
  app.get('/api/reminders', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      await getOrCreateUser(uid, req.user!.email ?? '', req.user!.name as string | undefined);
      const items = await getRemindersForUid(uid);
      res.json({ reminders: items });
    } catch (error) {
      console.error('Fetching reminders failed:', error);
      res.status(500).json({ error: 'Unable to load reminders.' });
    }
  });

  app.post('/api/reminders', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const user = await getOrCreateUser(
        uid,
        req.user!.email ?? '',
        req.user!.name as string | undefined,
      );
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      if (!title) {
        res.status(400).json({ error: 'Reminder title is required.' });
        return;
      }
      const rawDue = req.body?.dueAt;
      const parsedDue =
        typeof rawDue === 'string' && !Number.isNaN(Date.parse(rawDue))
          ? new Date(rawDue)
          : null;
      const reminder = await createReminder(user.userId, title, parsedDue);
      res.status(201).json({ reminder });
    } catch (error) {
      console.error('Creating reminder failed:', error);
      res.status(500).json({ error: 'Unable to save reminder.' });
    }
  });

  app.patch('/api/reminders/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const user = await getOrCreateUser(
        uid,
        req.user!.email ?? '',
        req.user!.name as string | undefined,
      );
      const reminderId = Number(req.params['id']);
      if (!Number.isInteger(reminderId) || reminderId <= 0) {
        res.status(400).json({ error: 'Invalid reminder ID.' });
        return;
      }
      const updated = await updateReminderCompleted(
        user.userId,
        reminderId,
        Boolean(req.body?.completed),
      );
      res.json({ reminder: updated });
    } catch (error) {
      console.error('Updating reminder failed:', error);
      res.status(500).json({ error: 'Unable to update reminder.' });
    }
  });

  app.delete('/api/reminders/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const user = await getOrCreateUser(
        uid,
        req.user!.email ?? '',
        req.user!.name as string | undefined,
      );
      const reminderId = Number(req.params['id']);
      if (!Number.isInteger(reminderId) || reminderId <= 0) {
        res.status(400).json({ error: 'Invalid reminder ID.' });
        return;
      }
      const deleted = await deleteReminder(user.userId, reminderId);
      res.json({ deleted });
    } catch (error) {
      console.error('Deleting reminder failed:', error);
      res.status(500).json({ error: 'Unable to delete reminder.' });
    }
  });

  app.delete('/api/reminders', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const user = await getOrCreateUser(
        uid,
        req.user!.email ?? '',
        req.user!.name as string | undefined,
      );
      await clearRemindersForUser(user.userId);
      res.json({ cleared: true });
    } catch (error) {
      console.error('Clearing reminders failed:', error);
      res.status(500).json({ error: 'Unable to clear reminders.' });
    }
  });

  // --- Medicine Scans Persistence (PDF Slide 17) ---
  app.get('/api/medicine-scans', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      await getOrCreateUser(uid, req.user!.email ?? '', req.user!.name as string | undefined);
      const scans = await getMedicineScansForUid(uid, 25);
      res.json({ scans });
    } catch (error) {
      console.error('Fetching medicine scans failed:', error);
      res.status(500).json({ error: 'Unable to load medicine scans.' });
    }
  });

  app.post('/api/medicine-scans', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const user = await getOrCreateUser(
        uid,
        req.user!.email ?? '',
        req.user!.name as string | undefined,
      );
      const medicineName =
        typeof req.body?.medicineName === 'string' ? req.body.medicineName.trim() : '';
      const usageSummary =
        typeof req.body?.usageSummary === 'string' ? req.body.usageSummary.trim() : '';
      if (!medicineName) {
        res.status(400).json({ error: 'medicineName is required.' });
        return;
      }
      const saved = await recordMedicineScan(user.userId, {
        medicineName,
        dosageInfo: typeof req.body?.dosageInfo === 'string' ? req.body.dosageInfo : null,
        expiryDate: typeof req.body?.expiryDate === 'string' ? req.body.expiryDate : null,
        usageSummary: usageSummary || 'Scanned medicine label',
        warnings: typeof req.body?.warnings === 'string' ? req.body.warnings : null,
      });
      res.status(201).json({ scan: saved });
    } catch (error) {
      console.error('Saving medicine scan failed:', error);
      res.status(500).json({ error: 'Unable to save medicine scan.' });
    }
  });

  // --- PostgreSQL Detection History ---
  app.get('/api/detections', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      await getOrCreateUser(uid, email, req.user!.name as string | undefined);
      const limit = Number(req.query['limit']) || 40;
      const rows = await getRecentDetectionsForUid(uid, limit);
      res.json({ detections: rows });
    } catch (error) {
      console.error('Fetching detections failed:', error);
      res.status(500).json({ error: 'Unable to retrieve detections.' });
    }
  });

  app.post('/api/detections', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const user = await getOrCreateUser(uid, email, req.user!.name as string | undefined);
      const items = Array.isArray(req.body?.detections) ? req.body.detections : [];
      const sanitized: DetectionInsertInput[] = items
        .filter(
          (item: unknown): item is Record<string, unknown> =>
            Boolean(item) && typeof item === 'object',
        )
        .map((item: Record<string, unknown>) => ({
          objectName: String(item['objectName'] ?? 'unknown'),
          confidence: Number(item['confidence'] ?? 0),
          direction: String(item['direction'] ?? 'ahead'),
          estimatedDistance: String(item['estimatedDistance'] ?? 'Unknown'),
          dominantColor:
            typeof item['dominantColor'] === 'string' ? item['dominantColor'] : null,
          hazardLevel: String(item['hazardLevel'] ?? 'normal'),
        }));

      const saved = await recordDetections(user.userId, sanitized);
      res.status(201).json({ savedCount: saved.length });
    } catch (error) {
      console.error('Saving detections failed:', error);
      res.status(500).json({ error: 'Unable to store detections.' });
    }
  });

  // --- PostgreSQL Voice Alerts ---
  app.get('/api/alerts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      await getOrCreateUser(uid, email, req.user!.name as string | undefined);
      const limit = Number(req.query['limit']) || 40;
      const rows = await getRecentVoiceAlertsForUid(uid, limit);
      res.json({ alerts: rows });
    } catch (error) {
      console.error('Fetching alerts failed:', error);
      res.status(500).json({ error: 'Unable to retrieve voice alerts.' });
    }
  });

  app.post('/api/alerts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const user = await getOrCreateUser(uid, email, req.user!.name as string | undefined);
      const alertMessage =
        typeof req.body?.alertMessage === 'string' ? req.body.alertMessage.trim() : '';
      const alertPriority = Number(req.body?.alertPriority) || 6;
      if (!alertMessage) {
        res.status(400).json({ error: 'alertMessage is required.' });
        return;
      }
      const saved = await recordVoiceAlert(user.userId, alertMessage, alertPriority);
      res.status(201).json({ alert: saved });
    } catch (error) {
      console.error('Saving voice alert failed:', error);
      res.status(500).json({ error: 'Unable to save voice alert.' });
    }
  });

  // --- Navigation Session Persistence ---
  app.post('/api/navigation/start', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const user = await getOrCreateUser(uid, email, req.user!.name as string | undefined);
      const sourceLocation =
        typeof req.body?.sourceLocation === 'string' && req.body.sourceLocation.trim()
          ? req.body.sourceLocation.trim()
          : 'Current GPS location';
      const destination =
        typeof req.body?.destination === 'string' ? req.body.destination.trim() : '';
      const distanceSummary =
        typeof req.body?.distanceSummary === 'string' ? req.body.distanceSummary.trim() : null;

      if (!destination) {
        res.status(400).json({ error: 'Destination is required.' });
        return;
      }

      const saved = await recordNavigationSession(
        user.userId,
        sourceLocation,
        destination,
        'active',
        distanceSummary,
      );
      runtimeStatus.activeNavigationDestination = destination;
      runtimeStatus.activeNavigationId = saved.navigationId;
      res.status(201).json({ navigation: saved });
    } catch (error) {
      console.error('Navigation start persistence failed:', error);
      res.status(500).json({ error: 'Unable to log navigation session.' });
    }
  });

  app.get('/api/navigation/status', (_req, res) => {
    res.json({
      active: Boolean(runtimeStatus.activeNavigationDestination),
      destination: runtimeStatus.activeNavigationDestination,
      navigationId: runtimeStatus.activeNavigationId,
    });
  });

  app.post('/api/navigation/stop', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const user = await getOrCreateUser(uid, email, req.user!.name as string | undefined);
      const navId = Number(req.body?.navigationId) || runtimeStatus.activeNavigationId;
      const status =
        req.body?.status === 'completed' ? 'completed' : 'stopped';
      if (navId) {
        await updateNavigationStatus(user.userId, navId, status);
      }
      runtimeStatus.activeNavigationDestination = null;
      runtimeStatus.activeNavigationId = null;
      res.json({ status });
    } catch (error) {
      console.error('Navigation stop persistence failed:', error);
      res.status(500).json({ error: 'Unable to update navigation status.' });
    }
  });

  // --- Combined History Retrieval & Clear ---
  app.get('/api/history', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      await getOrCreateUser(uid, email, req.user!.name as string | undefined);
      const [detections, alerts, navigations] = await Promise.all([
        getRecentDetectionsForUid(uid, 50),
        getRecentVoiceAlertsForUid(uid, 50),
        getRecentNavigationsForUid(uid, 30),
      ]);
      res.json({ detections, alerts, navigations });
    } catch (error) {
      console.error('Fetching combined history failed:', error);
      res.status(500).json({ error: 'Unable to load history.' });
    }
  });

  app.delete('/api/history', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const user = await getOrCreateUser(uid, email, req.user!.name as string | undefined);
      await clearHistoryForUser(user.userId);
      res.json({ cleared: true });
    } catch (error) {
      console.error('Clearing history failed:', error);
      res.status(500).json({ error: 'Unable to clear history.' });
    }
  });

  // --- Vite Middleware / Static Production Assets ---
  const isProd = process.env['NODE_ENV'] === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env['PORT']) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Smart Assist server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
