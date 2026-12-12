import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  detectionHistory,
  navigationHistory,
  users,
  voiceAlerts,
} from './schema.ts';

export interface DetectionInsertInput {
  objectName: string;
  confidence: number;
  direction: string;
  estimatedDistance: string;
  dominantColor?: string | null;
  hazardLevel?: string;
}

export async function getOrCreateUser(uid: string, email: string, username?: string) {
  const safeUsername = (username?.trim() || email.split('@')[0] || 'Smart Assist User').slice(0, 80);
  const safeEmail = (email || `${uid}@users.local`).slice(0, 160);
  try {
    const result = await db
      .insert(users)
      .values({ uid, email: safeEmail, username: safeUsername })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: safeEmail, username: safeUsername },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to synchronize user profile.', { cause: error });
  }
}

export async function updateUserHomeAddress(uid: string, homeAddress: string | null) {
  try {
    const result = await db
      .update(users)
      .set({ homeAddress: homeAddress ? homeAddress.slice(0, 240) : null })
      .where(eq(users.uid, uid))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to update user home address:', error);
    throw new Error('Unable to save home address.', { cause: error });
  }
}

export async function recordDetections(userId: number, items: DetectionInsertInput[]) {
  if (items.length === 0) return [];
  try {
    const rows = items.slice(0, 15).map((item) => ({
      userId,
      objectName: item.objectName.slice(0, 80),
      confidence: Math.max(0, Math.min(1, Number(item.confidence) || 0)),
      direction: item.direction.slice(0, 40),
      estimatedDistance: item.estimatedDistance.slice(0, 80),
      dominantColor: item.dominantColor ? item.dominantColor.slice(0, 40) : null,
      hazardLevel: (item.hazardLevel || 'normal').slice(0, 30),
    }));
    return await db.insert(detectionHistory).values(rows).returning();
  } catch (error) {
    console.error('Failed to insert detection history:', error);
    throw new Error('Unable to save detection records.', { cause: error });
  }
}

export async function getRecentDetectionsForUid(uid: string, limit = 40) {
  const safeLimit = Math.max(1, Math.min(100, limit));
  try {
    return await db
      .select({
        detectionId: detectionHistory.detectionId,
        objectName: detectionHistory.objectName,
        confidence: detectionHistory.confidence,
        direction: detectionHistory.direction,
        estimatedDistance: detectionHistory.estimatedDistance,
        dominantColor: detectionHistory.dominantColor,
        hazardLevel: detectionHistory.hazardLevel,
        detectedAt: detectionHistory.detectedAt,
      })
      .from(detectionHistory)
      .innerJoin(users, eq(detectionHistory.userId, users.userId))
      .where(eq(users.uid, uid))
      .orderBy(desc(detectionHistory.detectedAt))
      .limit(safeLimit);
  } catch (error) {
    console.error('Failed to query detection history:', error);
    throw new Error('Unable to load detection history.', { cause: error });
  }
}

export async function recordVoiceAlert(
  userId: number,
  alertMessage: string,
  alertPriority: number,
) {
  try {
    const clampedPriority = Math.max(1, Math.min(7, Math.round(alertPriority)));
    const result = await db
      .insert(voiceAlerts)
      .values({
        userId,
        alertMessage: alertMessage.slice(0, 400),
        alertPriority: clampedPriority,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to insert voice alert:', error);
    throw new Error('Unable to save voice alert.', { cause: error });
  }
}

export async function getRecentVoiceAlertsForUid(uid: string, limit = 40) {
  const safeLimit = Math.max(1, Math.min(100, limit));
  try {
    return await db
      .select({
        alertId: voiceAlerts.alertId,
        alertMessage: voiceAlerts.alertMessage,
        alertPriority: voiceAlerts.alertPriority,
        createdAt: voiceAlerts.createdAt,
      })
      .from(voiceAlerts)
      .innerJoin(users, eq(voiceAlerts.userId, users.userId))
      .where(eq(users.uid, uid))
      .orderBy(desc(voiceAlerts.createdAt))
      .limit(safeLimit);
  } catch (error) {
    console.error('Failed to query voice alerts:', error);
    throw new Error('Unable to load voice alerts.', { cause: error });
  }
}

export async function recordNavigationSession(
  userId: number,
  sourceLocation: string,
  destination: string,
  routeStatus: string,
  distanceSummary?: string | null,
) {
  try {
    const result = await db
      .insert(navigationHistory)
      .values({
        userId,
        sourceLocation: sourceLocation.slice(0, 180),
        destination: destination.slice(0, 240),
        routeStatus: routeStatus.slice(0, 40),
        distanceSummary: distanceSummary ? distanceSummary.slice(0, 80) : null,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to insert navigation session:', error);
    throw new Error('Unable to save navigation record.', { cause: error });
  }
}

export async function updateNavigationStatus(
  userId: number,
  navigationId: number,
  routeStatus: string,
) {
  try {
    const existing = await db
      .select({ userId: navigationHistory.userId })
      .from(navigationHistory)
      .where(eq(navigationHistory.navigationId, navigationId))
      .limit(1);
    if (!existing[0] || existing[0].userId !== userId) {
      return null;
    }
    const result = await db
      .update(navigationHistory)
      .set({ routeStatus: routeStatus.slice(0, 40) })
      .where(eq(navigationHistory.navigationId, navigationId))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to update navigation status:', error);
    throw new Error('Unable to update navigation status.', { cause: error });
  }
}

export async function getRecentNavigationsForUid(uid: string, limit = 30) {
  const safeLimit = Math.max(1, Math.min(100, limit));
  try {
    return await db
      .select({
        navigationId: navigationHistory.navigationId,
        sourceLocation: navigationHistory.sourceLocation,
        destination: navigationHistory.destination,
        routeStatus: navigationHistory.routeStatus,
        distanceSummary: navigationHistory.distanceSummary,
        createdAt: navigationHistory.createdAt,
      })
      .from(navigationHistory)
      .innerJoin(users, eq(navigationHistory.userId, users.userId))
      .where(eq(users.uid, uid))
      .orderBy(desc(navigationHistory.createdAt))
      .limit(safeLimit);
  } catch (error) {
    console.error('Failed to query navigation history:', error);
    throw new Error('Unable to load navigation history.', { cause: error });
  }
}

export async function clearHistoryForUser(userId: number) {
  try {
    await db.delete(detectionHistory).where(eq(detectionHistory.userId, userId));
    await db.delete(voiceAlerts).where(eq(voiceAlerts.userId, userId));
    await db.delete(navigationHistory).where(eq(navigationHistory.userId, userId));
  } catch (error) {
    console.error('Failed to clear user history:', error);
    throw new Error('Unable to clear stored history.', { cause: error });
  }
}
