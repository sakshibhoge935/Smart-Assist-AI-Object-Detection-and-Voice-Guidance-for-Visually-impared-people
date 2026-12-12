import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  clearHistoryForUser,
  getOrCreateUser,
  getRecentDetectionsForUid,
  getRecentNavigationsForUid,
  getRecentVoiceAlertsForUid,
  recordDetections,
  recordNavigationSession,
  recordVoiceAlert,
  updateNavigationStatus,
  updateUserHomeAddress,
  type DetectionInsertInput,
} from './src/db/repository.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  analyzeSceneFrame,
  detectObjectsWithGemini,
  extractReadableTextFromFrame,
  parseVoiceCommandWithGemini,
} from './src/server/geminiVision.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BASE64_LENGTH = 5 * 1024 * 1024; // ~3.7MB image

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

  // Strip optional data URI prefix safely
  const cleaned = rawImage.includes(',') ? rawImage.split(',')[1] ?? '' : rawImage;
  if (!cleaned || cleaned.length > MAX_BASE64_LENGTH) return null;
  return { imageBase64: cleaned, mimeType };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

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
      console.error('Cloud 2D object detection failed:', error);
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to run cloud object detection right now.';
      res.status(502).json({ error: message });
    }
  });

  // --- Module 2, 5, 6, 7, 8: Detailed Multimodal Scene Understanding ---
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

    try {
      const result = await analyzeSceneFrame({
        imageBase64: validated.imageBase64,
        mimeType: validated.mimeType,
        includeFacialExpression,
        focusMode,
        detectedObjectsSummary,
      });
      res.json(result);
    } catch (error) {
      console.error('Scene description failed:', error);
      const message =
        error instanceof Error ? error.message : 'Unable to analyze camera scene right now.';
      res.status(502).json({ error: message });
    }
  });

  // --- Module 8: Dedicated Signboard & Bus Route OCR ---
  app.post('/api/ocr', async (req, res) => {
    const validated = validateImagePayload(req.body);
    if (!validated) {
      res.status(400).json({ error: 'A valid camera frame image is required.' });
      return;
    }

    try {
      const result = await extractReadableTextFromFrame(
        validated.imageBase64,
        validated.mimeType,
      );
      res.json(result);
    } catch (error) {
      console.error('OCR extraction failed:', error);
      const message =
        error instanceof Error ? error.message : 'Unable to read text from the camera view.';
      res.status(502).json({ error: message });
    }
  });

  // --- Module 10: Voice Command Intent Processing ---
  app.post('/api/voice-command', async (req, res) => {
    const transcript =
      typeof req.body?.transcript === 'string' ? req.body.transcript.trim() : '';
    if (!transcript) {
      res.status(400).json({ error: 'Voice command transcript is required.' });
      return;
    }

    try {
      const result = await parseVoiceCommandWithGemini(transcript);
      res.json(result);
    } catch (error) {
      console.error('Voice command parsing failed:', error);
      res.status(502).json({
        error:
          error instanceof Error
            ? error.message
            : 'Could not process voice command right now.',
      });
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

  // --- Module 12: PostgreSQL Detection History ---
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

  // --- Module 12: PostgreSQL Voice Alerts ---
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

  // --- Module 11 & 12: Navigation Session Persistence ---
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
