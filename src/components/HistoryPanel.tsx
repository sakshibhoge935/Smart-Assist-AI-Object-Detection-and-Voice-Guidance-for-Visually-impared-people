import React, { useMemo, useState } from 'react';
import { LogIn, RefreshCw, Search, Trash2 } from 'lucide-react';
import type { HistoryPayload } from '../types/smartAssist.ts';

interface HistoryPanelProps {
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  history: HistoryPayload;
  saveHistoryEnabled: boolean;
  onSignIn: () => void;
  onRefresh: () => void;
  onClearHistory: () => void;
}

type HistoryTab = 'detections' | 'alerts' | 'navigation';

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

const PRIORITY_LABEL: Record<number, string> = {
  1: 'P1 · Collision / Hazard',
  2: 'P2 · Vehicle / Crossing',
  3: 'P3 · Path Obstacle',
  4: 'P4 · Navigation',
  5: 'P5 · Person / Activity',
  6: 'P6 · Surroundings',
  7: 'P7 · Expression',
};

export function HistoryPanel({
  isAuthenticated,
  isLoading,
  error,
  history,
  saveHistoryEnabled,
  onSignIn,
  onRefresh,
  onClearHistory,
}: HistoryPanelProps) {
  const [activeTab, setActiveTab] = useState<HistoryTab>('detections');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const query = searchQuery.trim().toLowerCase();

  const filteredDetections = useMemo(() => {
    if (!query) return history.detections;
    return history.detections.filter(
      (d) =>
        d.objectName.toLowerCase().includes(query) ||
        d.direction.toLowerCase().includes(query) ||
        (d.dominantColor ?? '').toLowerCase().includes(query) ||
        d.estimatedDistance.toLowerCase().includes(query),
    );
  }, [history.detections, query]);

  const filteredAlerts = useMemo(() => {
    if (!query) return history.alerts;
    return history.alerts.filter((a) =>
      a.alertMessage.toLowerCase().includes(query),
    );
  }, [history.alerts, query]);

  const filteredNavigations = useMemo(() => {
    if (!query) return history.navigations;
    return history.navigations.filter(
      (n) =>
        n.destination.toLowerCase().includes(query) ||
        n.sourceLocation.toLowerCase().includes(query) ||
        n.routeStatus.toLowerCase().includes(query),
    );
  }, [history.navigations, query]);

  if (!isAuthenticated) {
    return (
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center max-w-xl mx-auto my-8">
        <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
          Sign in to View Saved History
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          Sign in with your Google account to save and review your detection logs, voice alert timeline, and walking navigation history securely across sessions.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LogIn className="h-4 w-4" aria-hidden="true" />
          Sign in with Google
        </button>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      {/* Header & Controls */}
      <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Activity &amp; Detection History
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {saveHistoryEnabled
              ? 'History recording is enabled in Settings.'
              : 'History recording is currently paused in Settings.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <label htmlFor="history-search" className="sr-only">
              Filter history records
            </label>
            <input
              id="history-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter records..."
              className="min-h-[40px] w-52 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-1.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>

          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-1.5 text-sm font-medium text-red-700 dark:text-red-300 hover:bg-red-500/20 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Clear All
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmClear(false);
                  onClearHistory();
                }}
                className="inline-flex min-h-[40px] items-center rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Confirm Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Segmented Filter Tabs */}
      <div className="px-5 pt-4 flex items-center gap-1 border-b border-slate-200 dark:border-slate-800">
        {(
          [
            ['detections', `Detections (${history.detections.length})`],
            ['alerts', `Voice Alerts (${history.alerts.length})`],
            ['navigation', `Navigation (${history.navigations.length})`],
          ] as const
        ).map(([tabKey, label]) => (
          <button
            key={tabKey}
            type="button"
            onClick={() => setActiveTab(tabKey)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === tabKey
                ? 'border-blue-600 dark:border-blue-400 text-blue-700 dark:text-blue-300'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="m-5 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* Table Content */}
      <div className="overflow-x-auto">
        {isLoading ? (
          <div className="p-6 space-y-3" aria-busy="true">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-10 rounded-md bg-slate-100 dark:bg-slate-800/70 animate-pulse"
              />
            ))}
          </div>
        ) : activeTab === 'detections' ? (
          filteredDetections.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No detection records found yet. Start Smart Assist on the Live Vision tab to record detected objects.
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3 px-5 font-medium">Object</th>
                  <th className="py-3 px-4 font-medium">Colour</th>
                  <th className="py-3 px-4 font-medium">Direction</th>
                  <th className="py-3 px-4 font-medium">Proximity / Distance</th>
                  <th className="py-3 px-4 font-medium text-right">Confidence</th>
                  <th className="py-3 px-5 font-medium text-right">Detected At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredDetections.map((row) => (
                  <tr
                    key={row.detectionId}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-2.5 px-5 font-medium text-slate-900 dark:text-slate-100 capitalize">
                      {row.objectName}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 capitalize">
                      {row.dominantColor ?? 'Unclear'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 capitalize">
                      {row.direction}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                      {row.estimatedDistance}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular text-slate-700 dark:text-slate-200">
                      {Math.round(row.confidence * 100)}%
                    </td>
                    <td className="py-2.5 px-5 text-right font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                      {formatTimestamp(row.detectedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : activeTab === 'alerts' ? (
          filteredAlerts.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No saved voice alerts yet. Spoken hazards, scene descriptions, and navigation cues appear here.
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3 px-5 font-medium">Priority</th>
                  <th className="py-3 px-4 font-medium">Spoken Message</th>
                  <th className="py-3 px-5 font-medium text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredAlerts.map((row) => (
                  <tr
                    key={row.alertId}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-2.5 px-5 font-mono-tabular text-xs whitespace-nowrap text-slate-700 dark:text-slate-300">
                      {PRIORITY_LABEL[row.alertPriority] ?? `P${row.alertPriority}`}
                    </td>
                    <td className="py-2.5 px-4 text-slate-900 dark:text-slate-100">
                      {row.alertMessage}
                    </td>
                    <td className="py-2.5 px-5 text-right font-mono-tabular text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatTimestamp(row.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : filteredNavigations.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No navigation sessions recorded yet. Start a walking route on the Navigation tab to log trips.
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3 px-5 font-medium">Destination</th>
                <th className="py-3 px-4 font-medium">Origin</th>
                <th className="py-3 px-4 font-medium">Distance</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-5 font-medium text-right">Started</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredNavigations.map((row) => (
                <tr
                  key={row.navigationId}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <td className="py-2.5 px-5 font-medium text-slate-900 dark:text-slate-100">
                    {row.destination}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 font-mono-tabular text-xs">
                    {row.sourceLocation}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                    {row.distanceSummary ?? '—'}
                  </td>
                  <td className="py-2.5 px-4 capitalize text-slate-700 dark:text-slate-300">
                    {row.routeStatus}
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono-tabular text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {formatTimestamp(row.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
