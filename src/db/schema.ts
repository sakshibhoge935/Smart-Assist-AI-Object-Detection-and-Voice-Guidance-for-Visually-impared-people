import { relations } from 'drizzle-orm';
import { integer, pgTable, real, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  userId: serial('user_id').primaryKey(),
  uid: text('uid').notNull().unique(),
  username: text('username').notNull(),
  email: text('email').notNull(),
  homeAddress: text('home_address'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const detectionHistory = pgTable('detection_history', {
  detectionId: serial('detection_id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.userId, { onDelete: 'cascade' })
    .notNull(),
  objectName: text('object_name').notNull(),
  confidence: real('confidence').notNull(),
  direction: text('direction').notNull(),
  estimatedDistance: text('estimated_distance').notNull(),
  dominantColor: text('dominant_color'),
  hazardLevel: text('hazard_level').notNull().default('normal'),
  detectedAt: timestamp('detected_at').defaultNow().notNull(),
});

export const voiceAlerts = pgTable('voice_alerts', {
  alertId: serial('alert_id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.userId, { onDelete: 'cascade' })
    .notNull(),
  alertMessage: text('alert_message').notNull(),
  alertPriority: integer('alert_priority').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const navigationHistory = pgTable('navigation_history', {
  navigationId: serial('navigation_id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.userId, { onDelete: 'cascade' })
    .notNull(),
  sourceLocation: text('source_location').notNull(),
  destination: text('destination').notNull(),
  routeStatus: text('route_status').notNull(),
  distanceSummary: text('distance_summary'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  detections: many(detectionHistory),
  alerts: many(voiceAlerts),
  navigations: many(navigationHistory),
}));

export const detectionHistoryRelations = relations(detectionHistory, ({ one }) => ({
  user: one(users, {
    fields: [detectionHistory.userId],
    references: [users.userId],
  }),
}));

export const voiceAlertsRelations = relations(voiceAlerts, ({ one }) => ({
  user: one(users, {
    fields: [voiceAlerts.userId],
    references: [users.userId],
  }),
}));

export const navigationHistoryRelations = relations(navigationHistory, ({ one }) => ({
  user: one(users, {
    fields: [navigationHistory.userId],
    references: [users.userId],
  }),
}));
