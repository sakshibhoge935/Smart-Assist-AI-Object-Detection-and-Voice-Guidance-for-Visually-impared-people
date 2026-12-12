import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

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

export const emergencyContacts = pgTable('emergency_contacts', {
  contactId: serial('contact_id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.userId, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  relationship: text('relationship').notNull().default('Family'),
  phoneNumber: text('phone_number').notNull(),
  isPrimary: boolean('is_primary').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const reminders = pgTable('reminders', {
  reminderId: serial('reminder_id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.userId, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  dueAt: timestamp('due_at'),
  completed: boolean('completed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const medicineScans = pgTable('medicine_scans', {
  scanId: serial('scan_id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.userId, { onDelete: 'cascade' })
    .notNull(),
  medicineName: text('medicine_name').notNull(),
  dosageInfo: text('dosage_info'),
  expiryDate: text('expiry_date'),
  usageSummary: text('usage_summary').notNull(),
  warnings: text('warnings'),
  scannedAt: timestamp('scanned_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  detections: many(detectionHistory),
  alerts: many(voiceAlerts),
  navigations: many(navigationHistory),
  emergencyContacts: many(emergencyContacts),
  reminders: many(reminders),
  medicineScans: many(medicineScans),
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

export const emergencyContactsRelations = relations(emergencyContacts, ({ one }) => ({
  user: one(users, {
    fields: [emergencyContacts.userId],
    references: [users.userId],
  }),
}));

export const remindersRelations = relations(reminders, ({ one }) => ({
  user: one(users, {
    fields: [reminders.userId],
    references: [users.userId],
  }),
}));

export const medicineScansRelations = relations(medicineScans, ({ one }) => ({
  user: one(users, {
    fields: [medicineScans.userId],
    references: [users.userId],
  }),
}));
