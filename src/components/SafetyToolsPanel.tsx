import React, { useState } from 'react';
import {
  AlertOctagon,
  BatteryCharging,
  Bell,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  Flashlight,
  MessageSquare,
  Phone,
  Pill,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Sun,
  Trash2,
  UserPlus,
  Volume2,
} from 'lucide-react';
import type {
  EmergencyContactItem,
  LightLevelReading,
  ReminderItem,
  StoredMedicineScanRow,
} from '../types/smartAssist.ts';

interface SafetyToolsPanelProps {
  contacts: EmergencyContactItem[];
  reminders: ReminderItem[];
  medicineScans: StoredMedicineScanRow[];
  sosActive: boolean;
  sosLocationText: string | null;
  sosMapsLink: string | null;
  sosTimestamp: string | null;
  isAuthenticated: boolean;
  onTriggerSos: () => void;
  onCancelSos: () => void;
  onAddContact: (input: {
    name: string;
    relationship: string;
    phoneNumber: string;
    isPrimary: boolean;
  }) => Promise<void>;
  onDeleteContact: (contactId: number) => Promise<void>;
  onAddReminder: (title: string, minutesFromNow: number | null) => Promise<void>;
  onToggleReminder: (reminderId: number, completed: boolean) => Promise<void>;
  onDeleteReminder: (reminderId: number) => Promise<void>;
  onSpeakText: (text: string) => void;
  lightReading: LightLevelReading | null;
  screenTorchOn: boolean;
  onTellTime: () => void;
  onCheckBattery: () => void;
  onCheckLighting: () => void;
  onToggleScreenTorch: () => void;
  onDailyBriefing: () => void;
  onQuickFindObject: (target: string) => void;
}

export function SafetyToolsPanel({
  contacts,
  reminders,
  medicineScans,
  sosActive,
  sosLocationText,
  sosMapsLink,
  sosTimestamp,
  isAuthenticated,
  onTriggerSos,
  onCancelSos,
  onAddContact,
  onDeleteContact,
  onAddReminder,
  onToggleReminder,
  onDeleteReminder,
  onSpeakText,
  lightReading,
  screenTorchOn,
  onTellTime,
  onCheckBattery,
  onCheckLighting,
  onToggleScreenTorch,
  onDailyBriefing,
  onQuickFindObject,
}: SafetyToolsPanelProps) {
  const [contactName, setContactName] = useState('');
  const [contactRel, setContactRel] = useState('Family');
  const [contactPhone, setContactPhone] = useState('');
  const [contactPrimary, setContactPrimary] = useState(false);
  const [contactSaving, setContactSaving] = useState(false);

  const [reminderTitle, setReminderTitle] = useState('');
  const [reminderMins, setReminderMins] = useState('15');
  const [reminderSaving, setReminderSaving] = useState(false);
  const [copiedSos, setCopiedSos] = useState(false);

  const primaryContact = contacts.find((c) => c.isPrimary) ?? contacts[0] ?? null;

  const sosMessageBody = `EMERGENCY SOS from Smart Assist: I need immediate assistance.${
    sosLocationText ? ` My location: ${sosLocationText}.` : ''
  }${sosMapsLink ? ` Map: ${sosMapsLink}` : ''}`;

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactPhone.trim()) return;
    setContactSaving(true);
    try {
      await onAddContact({
        name: contactName.trim(),
        relationship: contactRel.trim() || 'Family',
        phoneNumber: contactPhone.trim(),
        isPrimary: contactPrimary || contacts.length === 0,
      });
      setContactName('');
      setContactPhone('');
      setContactPrimary(false);
    } finally {
      setContactSaving(false);
    }
  };

  const handleReminderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reminderTitle.trim()) return;
    setReminderSaving(true);
    try {
      const parsedMins = Number(reminderMins);
      await onAddReminder(
        reminderTitle.trim(),
        Number.isFinite(parsedMins) && parsedMins > 0 ? parsedMins : null,
      );
      setReminderTitle('');
    } finally {
      setReminderSaving(false);
    }
  };

  const handleCopySosMessage = async () => {
    try {
      await navigator.clipboard.writeText(sosMessageBody);
      setCopiedSos(true);
      onSpeakText('Emergency SOS location message copied to clipboard.');
      window.setTimeout(() => setCopiedSos(false), 2500);
    } catch {
      onSpeakText('Unable to copy to clipboard automatically.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 7 Cols: Emergency SOS & Emergency Contacts */}
      <div className="lg:col-span-7 space-y-6">
        <section
          aria-label="Emergency SOS Assistance"
          className={`rounded-xl border p-5 space-y-4 ${
            sosActive
              ? 'border-red-500 bg-red-500/10'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ShieldAlert
                  className="h-5 w-5 text-red-600 dark:text-red-400"
                  aria-hidden="true"
                />
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Emergency SOS Support
                </h2>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Say &ldquo;Emergency SOS&rdquo; or press the SOS button to trigger urgent audio + vibration alerts and prepare your live GPS location for trusted contacts.
              </p>
            </div>

            {sosActive ? (
              <button
                type="button"
                onClick={onCancelSos}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-semibold text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Dismiss SOS Alert
              </button>
            ) : (
              <button
                type="button"
                onClick={onTriggerSos}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <AlertOctagon className="h-4 w-4" aria-hidden="true" />
                Trigger Emergency SOS
              </button>
            )}
          </div>

          {sosActive && (
            <div className="rounded-lg border border-red-500/50 bg-white dark:bg-slate-950 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-red-700 dark:text-red-400">
                  SOS Active {sosTimestamp ? `· ${new Date(sosTimestamp).toLocaleTimeString()}` : ''}
                </p>
                {sosMapsLink && (
                  <a
                    href={sosMapsLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 underline"
                  >
                    Open GPS Location
                  </a>
                )}
              </div>

              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {sosMessageBody}
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {primaryContact && (
                  <>
                    <a
                      href={`tel:${primaryContact.phoneNumber.replace(/[^+\d]/g, '')}`}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 whitespace-nowrap shrink-0"
                    >
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                      Call {primaryContact.name}
                    </a>
                    <a
                      href={`sms:${primaryContact.phoneNumber.replace(/[^+\d]/g, '')}?body=${encodeURIComponent(sosMessageBody)}`}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap shrink-0"
                    >
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      SMS Location to {primaryContact.name}
                    </a>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopySosMessage()}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {copiedSos ? 'Copied!' : 'Copy SOS Message'}
                </button>
              </div>
            </div>
          )}

          {/* Emergency Contacts List & Form */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Trusted Emergency Contacts
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {isAuthenticated ? 'Synced to PostgreSQL' : 'Saved locally (sign in to sync)'}
              </span>
            </div>

            {contacts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add at least one trusted caregiver or family contact for quick SOS calling and location sharing.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {contacts.map((c) => (
                  <div
                    key={c.contactId}
                    className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {c.name}{' '}
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                          · {c.relationship}
                          {c.isPrimary ? ' · Primary' : ''}
                        </span>
                      </p>
                      <p className="text-xs font-mono-tabular text-slate-600 dark:text-slate-400">
                        {c.phoneNumber}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={`tel:${c.phoneNumber.replace(/[^+\d]/g, '')}`}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                        Call
                      </a>
                      <button
                        type="button"
                        onClick={() => void onDeleteContact(c.contactId)}
                        aria-label={`Remove ${c.name}`}
                        className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={handleContactSubmit}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2"
            >
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Contact name"
                required
                className="sm:col-span-4 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
              />
              <input
                type="text"
                value={contactRel}
                onChange={(e) => setContactRel(e.target.value)}
                placeholder="Relation (e.g. Family)"
                className="sm:col-span-3 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
              />
              <input
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="Phone number"
                required
                className="sm:col-span-3 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={contactSaving}
                className="sm:col-span-2 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                Add
              </button>
              <label className="sm:col-span-12 inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={contactPrimary}
                  onChange={(e) => setContactPrimary(e.target.checked)}
                  className="h-4 w-4 accent-blue-600 rounded cursor-pointer"
                />
                Set as primary SOS contact
              </label>
            </form>
          </div>
        </section>

        {/* Saved Medicine Scans Log (PDF Slide 16 & 17) */}
        <section
          aria-label="Recent medicine scans"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Pill className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Scanned Medicine Log
              </h3>
            </div>
            <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
              {medicineScans.length} saved
            </span>
          </div>

          {medicineScans.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Say &ldquo;Identify medicine&rdquo; or use the Medicine Scan button on Live Vision to read tablet strips, bottles, and expiry dates aloud.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {medicineScans.map((scan) => (
                <div key={scan.scanId} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {scan.medicineName}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        onSpeakText(
                          `${scan.medicineName}. ${scan.dosageInfo ? `Dosage: ${scan.dosageInfo}. ` : ''}${scan.expiryDate ? `Expiry: ${scan.expiryDate}. ` : ''}${scan.usageSummary}`,
                        )
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Read aloud
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {scan.usageSummary}
                  </p>
                  <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                    {scan.dosageInfo ? `Strength/Dosage: ${scan.dosageInfo} · ` : ''}
                    {scan.expiryDate ? `Expiry: ${scan.expiryDate} · ` : ''}
                    {new Date(scan.scannedAt).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Right 5 Cols: Voice Reminders Manager */}
      <div className="lg:col-span-5 space-y-6">
        <section
          aria-label="Voice reminders"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Voice Reminders
              </h2>
            </div>
            <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
              {reminders.filter((r) => !r.completed).length} active
            </span>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Say &ldquo;Remind me to take medicine in 10 minutes&rdquo; or &ldquo;Read my reminders&rdquo; anytime. Due reminders are announced automatically with voice + vibration.
          </p>

          <form onSubmit={handleReminderSubmit} className="space-y-2.5">
            <input
              type="text"
              value={reminderTitle}
              onChange={(e) => setReminderTitle(e.target.value)}
              placeholder="e.g., Take blood pressure tablet"
              required
              className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
            />
            <div className="flex gap-2">
              <div className="flex-1 flex items-center gap-2">
                <label
                  htmlFor="reminder-minutes-input"
                  className="text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap"
                >
                  Remind in (min):
                </label>
                <input
                  id="reminder-minutes-input"
                  type="number"
                  min={0}
                  max={1440}
                  value={reminderMins}
                  onChange={(e) => setReminderMins(e.target.value)}
                  className="w-20 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={reminderSaving}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Reminder
              </button>
            </div>
          </form>

          {reminders.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              No reminders scheduled yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
              {reminders.map((rem) => (
                <li
                  key={rem.reminderId}
                  className="py-2.5 flex items-start justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => void onToggleReminder(rem.reminderId, !rem.completed)}
                    className="flex items-start gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                  >
                    {rem.completed ? (
                      <CheckCircle2
                        className="h-4 w-4 text-emerald-500 mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        className="h-4 w-4 text-slate-400 mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium ${
                          rem.completed
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {rem.title}
                      </p>
                      {rem.dueAt && (
                        <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                          Due: {new Date(rem.dueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteReminder(rem.reminderId)}
                    aria-label={`Delete reminder ${rem.title}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Quick Daily Assist Utilities (Zero-Latency On-Device Voice Helpers) */}
      <section
        aria-label="Quick daily assistive utilities"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Quick Daily Assist Utilities
            </h2>
          </div>
          {lightReading && (
            <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
              Last light check: {lightReading.label} ({lightReading.percentage}%)
            </span>
          )}
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400">
          Instant offline voice utilities for daily independence. Tap any button or ask by voice from any screen.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={onDailyBriefing}
            className="inline-flex min-h-[48px] items-center justify-start gap-2.5 rounded-lg border border-blue-500/40 bg-blue-500/10 px-4 py-2.5 text-sm font-semibold text-blue-800 dark:text-blue-200 hover:bg-blue-500/20 transition-colors cursor-pointer"
          >
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Speak Daily Briefing</span>
          </button>

          <button
            type="button"
            onClick={onTellTime}
            className="inline-flex min-h-[48px] items-center justify-start gap-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <span>Announce Time &amp; Date</span>
          </button>

          <button
            type="button"
            onClick={onCheckBattery}
            className="inline-flex min-h-[48px] items-center justify-start gap-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <BatteryCharging className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <span>Check Battery Level</span>
          </button>

          <button
            type="button"
            onClick={onCheckLighting}
            className="inline-flex min-h-[48px] items-center justify-start gap-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Sun className="h-4 w-4 text-amber-500 shrink-0" aria-hidden="true" />
            <span>Check Room Lighting</span>
          </button>

          <button
            type="button"
            onClick={onToggleScreenTorch}
            aria-pressed={screenTorchOn}
            className={`inline-flex min-h-[48px] items-center justify-start gap-2.5 rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
              screenTorchOn
                ? 'border-amber-500 bg-amber-500/20 text-amber-900 dark:text-amber-200'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Flashlight className="h-4 w-4 text-amber-500 shrink-0" aria-hidden="true" />
            <span>{screenTorchOn ? 'Turn Off Screen Torch' : 'Turn On Screen Torch'}</span>
          </button>

          <button
            type="button"
            onClick={() => onQuickFindObject('Bottle')}
            className="inline-flex min-h-[48px] items-center justify-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm font-medium text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/20 transition-colors cursor-pointer"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Launch Object Finder</span>
          </button>
        </div>
      </section>
    </div>
  );
}
