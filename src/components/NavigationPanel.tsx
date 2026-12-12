import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  ChevronRight,
  Compass,
  Home,
  LocateFixed,
  Navigation,
  Search,
  Square,
  Volume2,
} from 'lucide-react';
import type { ActiveNavigationRoute, WalkingStep } from '../types/smartAssist.ts';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';

export interface NavigationRequest {
  id: number;
  kind: 'destination' | 'nearest';
  query: string;
}

interface NavigationPanelProps {
  pendingRequest: NavigationRequest | null;
  homeAddress: string;
  activeRoute: ActiveNavigationRoute | null;
  onRouteComputed: (route: ActiveNavigationRoute) => void;
  onStopNavigation: () => void;
  onSpeakNavigation: (message: string) => void;
  onStepIndexChange: (index: number) => void;
}

interface ResolvedPlace {
  name: string;
  address: string;
  location: { lat: number; lng: number };
}

function formatDistanceText(meters: number): string {
  if (meters >= 1000) {
    return `approximately ${(meters / 1000).toFixed(1)} kilometres`;
  }
  const rounded = Math.max(5, Math.round(meters / 5) * 5);
  return `approximately ${rounded} metres`;
}

function formatDurationText(durationMillis: number): string {
  const mins = Math.max(1, Math.round(durationMillis / 60000));
  return `${mins} min`;
}

function isQuotaError(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return (
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('429') ||
    text.includes('Quota')
  );
}

interface MapPolylineLike {
  setOptions: (options: Record<string, unknown>) => void;
  setMap: (map: unknown) => void;
}

/**
 * Child mounted inside <GoogleMap> to compute walking routes via modern
 * google.maps.routes.Route.computeRoutes and resolve place searches via
 * google.maps.places.Place.searchByText (zero legacy DirectionsService / PlacesService).
 */
function WalkingRouteEngine({
  originLat,
  originLng,
  requestId,
  requestKind,
  requestQuery,
  onResolved,
  onError,
  onLoadingChange,
}: {
  originLat: number;
  originLng: number;
  requestId: number;
  requestKind: 'destination' | 'nearest' | '';
  requestQuery: string;
  onResolved: (route: ActiveNavigationRoute) => void;
  onError: (msg: string) => void;
  onLoadingChange: (loading: boolean) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const placesLib = useMapsLibrary('places');

  const polylinesRef = useRef<MapPolylineLike[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightKeyRef = useRef<string | null>(null);

  const onResolvedRef = useRef(onResolved);
  const onErrorRef = useRef(onError);
  const onLoadingRef = useRef(onLoadingChange);

  useEffect(() => {
    onResolvedRef.current = onResolved;
    onErrorRef.current = onError;
    onLoadingRef.current = onLoadingChange;
  });

  useEffect(() => {
    if (!requestQuery || !requestKind || requestId === 0) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      return;
    }

    if (!map || !routesLib || !placesLib) {
      return;
    }

    const requestKey = `${requestId}:${requestKind}:${requestQuery}:${originLat.toFixed(4)},${originLng.toFixed(4)}`;
    if (lastFetchedKeyRef.current === requestKey || inFlightKeyRef.current === requestKey) {
      return;
    }

    let cancelled = false;
    inFlightKeyRef.current = requestKey;
    onLoadingRef.current(true);
    onErrorRef.current('');

    const run = async () => {
      try {
        // 1. Resolve destination via Places API (New) Place.searchByText
        const searchQuery =
          requestKind === 'nearest' ? `${requestQuery} near me` : requestQuery;

        const searchResult = await placesLib.Place.searchByText({
          textQuery: searchQuery,
          fields: ['displayName', 'formattedAddress', 'location'],
          locationBias: {
            center: { lat: originLat, lng: originLng },
            radius: requestKind === 'nearest' ? 5000 : 25000,
          },
          maxResultCount: 3,
        });

        if (cancelled) return;

        const firstPlace = searchResult.places?.[0];
        if (!firstPlace || !firstPlace.location) {
          lastFetchedKeyRef.current = requestKey;
          inFlightKeyRef.current = null;
          onLoadingRef.current(false);
          onErrorRef.current(
            `Could not find "${requestQuery}". Try a more specific place name or street address.`,
          );
          return;
        }

        const resolved: ResolvedPlace = {
          name: firstPlace.displayName || requestQuery,
          address: firstPlace.formattedAddress || requestQuery,
          location: {
            lat: firstPlace.location.lat(),
            lng: firstPlace.location.lng(),
          },
        };

        // 2. Compute walking route using modern Route.computeRoutes (WALKING mode)
        // Doc: https://developers.google.com/maps/documentation/javascript/routes?utm_campaign=gmp_mcp_codeassist_v1_aistudio
        const { routes } = await routesLib.Route.computeRoutes({
          origin: { lat: originLat, lng: originLng },
          destination: resolved.location,
          travelMode: 'WALKING',
          fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
        });

        if (cancelled) return;

        lastFetchedKeyRef.current = requestKey;
        inFlightKeyRef.current = null;
        onLoadingRef.current(false);

        if (!routes || routes.length === 0) {
          onErrorRef.current(`No walking route was found to ${resolved.name}.`);
          return;
        }

        const primaryRoute = routes[0];

        // Clear old polylines before drawing new ones
        polylinesRef.current.forEach((p) => p.setMap(null));
        polylinesRef.current = [];

        const newPolylines = primaryRoute.createPolylines() as MapPolylineLike[];
        newPolylines.forEach((polyline: MapPolylineLike) => {
          polyline.setOptions({
            strokeColor: '#2563eb',
            strokeOpacity: 0.95,
            strokeWeight: 6,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }

        // Extract turn-by-turn walking steps cleanly
        const rawSteps: unknown[] = primaryRoute.legs?.[0]?.steps ?? [];
        const steps: WalkingStep[] = rawSteps
          .map((step: unknown): WalkingStep => {
            const rawStep = (step ?? {}) as Record<string, unknown>;
            const navInstruction = rawStep['instructions'] as string | undefined;
            const nestedNav = rawStep['navigationInstruction'] as
              | { instructions?: string; maneuver?: string }
              | undefined;
            const instructionText = (
              navInstruction ||
              nestedNav?.instructions ||
              'Continue along the walking path'
            )
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
            const distMeters = Number(rawStep['distanceMeters'] ?? 0);
            const maneuver =
              (rawStep['maneuver'] as string | undefined) || nestedNav?.maneuver;
            return {
              instruction: instructionText,
              distanceMeters: distMeters,
              distanceText: formatDistanceText(distMeters),
              maneuver,
            };
          })
          .filter((s: WalkingStep) => s.instruction.length > 0);

        const totalMeters = primaryRoute.distanceMeters ?? 0;
        const totalMillis = primaryRoute.durationMillis ?? 0;

        onResolvedRef.current({
          destinationName: resolved.name,
          destinationAddress: resolved.address,
          origin: { lat: originLat, lng: originLng },
          destination: resolved.location,
          totalDistanceText: formatDistanceText(totalMeters),
          totalDurationText: formatDurationText(totalMillis),
          steps:
            steps.length > 0
              ? steps
              : [
                  {
                    instruction: `Walk toward ${resolved.name}`,
                    distanceMeters: totalMeters,
                    distanceText: formatDistanceText(totalMeters),
                  },
                ],
          currentStepIndex: 0,
        });
      } catch (err: unknown) {
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        inFlightKeyRef.current = null;
        onLoadingRef.current(false);
        console.error('Walking navigation error:', err);
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          onErrorRef.current(
            'Google Maps quota reached. Please check your Maps API quota before requesting another route.',
          );
        } else {
          onErrorRef.current(
            err instanceof Error
              ? err.message
              : 'Unable to calculate walking route right now. Check your network connection.',
          );
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, placesLib, originLat, originLng, requestId, requestKind, requestQuery]);

  // Remove polylines on unmount
  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

export function NavigationPanel({
  pendingRequest,
  homeAddress,
  activeRoute,
  onRouteComputed,
  onStopNavigation,
  onSpeakNavigation,
  onStepIndexChange,
}: NavigationPanelProps) {
  const [destinationInput, setDestinationInput] = useState('');
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [locationStatus, setLocationStatus] = useState<
    'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable'
  >('idle');
  const [locationError, setLocationError] = useState<string | null>(null);
  const [routeError, setRouteError] = useState<string>('');
  const [isComputing, setIsComputing] = useState(false);

  const [activeRequest, setActiveRequest] = useState<{
    id: number;
    kind: 'destination' | 'nearest' | '';
    query: string;
  }>({ id: 0, kind: '', query: '' });

  const requestCurrentLocation = useCallback((): Promise<{
    lat: number;
    lng: number;
  } | null> => {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        setLocationStatus('unavailable');
        setLocationError(
          'Browser geolocation is not available on this device. Walking navigation requires real GPS coordinates.',
        );
        resolve(null);
        return;
      }

      setLocationStatus('requesting');
      setLocationError(null);

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          };
          setUserLocation(coords);
          setLocationStatus('granted');
          resolve(coords);
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            setLocationStatus('denied');
            setLocationError(
              'Location permission was denied. Please enable location access in your browser settings to calculate walking routes.',
            );
            onSpeakNavigation(
              'Navigation error: Location permission was denied. Please allow location access to start walking navigation.',
            );
          } else {
            setLocationStatus('unavailable');
            setLocationError(
              'Unable to determine your current GPS location right now. Check GPS signal or network.',
            );
            onSpeakNavigation(
              'Navigation error: Unable to obtain your current GPS location right now.',
            );
          }
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 },
      );
    });
  }, [onSpeakNavigation]);

  const triggerNavigation = useCallback(
    async (kind: 'destination' | 'nearest', query: string) => {
      const trimmed = query.trim();
      if (!trimmed) return;
      setRouteError('');

      let coords = userLocation;
      if (!coords) {
        coords = await requestCurrentLocation();
      }
      if (!coords) return;

      setActiveRequest({
        id: Date.now(),
        kind,
        query: trimmed,
      });
    },
    [requestCurrentLocation, userLocation],
  );

  // React to voice-command navigation requests from App.tsx
  const handledExternalIdRef = useRef<number>(0);
  useEffect(() => {
    if (!pendingRequest || pendingRequest.id === handledExternalIdRef.current) return;
    handledExternalIdRef.current = pendingRequest.id;
    setDestinationInput(pendingRequest.query);
    void triggerNavigation(pendingRequest.kind, pendingRequest.query);
  }, [pendingRequest, triggerNavigation]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void triggerNavigation('destination', destinationInput);
  };

  const handleStop = () => {
    setActiveRequest({ id: 0, kind: '', query: '' });
    setRouteError('');
    onStopNavigation();
  };

  const currentStep = activeRoute?.steps[activeRoute.currentStepIndex] ?? null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: Destination Controls & Map */}
      <div className="lg:col-span-7 space-y-5">
        <section
          aria-label="Walking destination search"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Walking Navigation
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Enter or speak a destination. Camera obstacle detection continues running alongside route guidance.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void requestCurrentLocation()}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LocateFixed className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              {locationStatus === 'requesting'
                ? 'Locating...'
                : userLocation
                  ? 'Refresh GPS'
                  : 'Get Location'}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
            <label htmlFor="nav-destination-input" className="sr-only">
              Destination name or address
            </label>
            <input
              id="nav-destination-input"
              type="text"
              value={destinationInput}
              onChange={(e) => setDestinationInput(e.target.value)}
              placeholder="Enter destination (e.g., City Hospital, Central Station)"
              className="flex-1 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={isComputing || !destinationInput.trim() || !MAPS_API_KEY}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
              {isComputing ? 'Routing...' : 'Start Walking Route'}
            </button>
          </form>

          {/* Quick Accessible Destination Shortcuts */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!homeAddress.trim()) {
                  setRouteError(
                    'No Home address is saved yet. Add your Home address in Settings to use "Go Home".',
                  );
                  onSpeakNavigation(
                    'No home address is saved yet. Open Settings to save your home address.',
                  );
                  return;
                }
                setDestinationInput(homeAddress);
                void triggerNavigation('destination', homeAddress);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              Go Home
            </button>
            <button
              type="button"
              onClick={() => void triggerNavigation('nearest', 'hospital')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Nearest Hospital
            </button>
            <button
              type="button"
              onClick={() => void triggerNavigation('nearest', 'pharmacy')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Nearest Pharmacy
            </button>
            <button
              type="button"
              onClick={() => void triggerNavigation('nearest', 'bus stop')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Nearest Bus Stop
            </button>
          </div>

          {locationError && (
            <div
              role="alert"
              className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-800 dark:text-amber-200"
            >
              {locationError}
            </div>
          )}

          {routeError && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-800 dark:text-red-200"
            >
              {routeError}
            </div>
          )}

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Location access is requested only with your consent. Walking directions are powered by Google Maps Platform and are separate from camera obstacle alerts. Do not rely solely on this prototype to cross roads safely.
          </p>
        </section>

        {/* Interactive Google Map */}
        <section
          aria-label="Walking route map"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
        >
          {!MAPS_API_KEY ? (
            <div className="h-[360px] flex flex-col items-center justify-center p-6 text-center bg-slate-100 dark:bg-slate-950">
              <Compass className="h-8 w-8 text-slate-400 mb-3" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Google Maps API key is not configured
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                Enable Google Maps in project settings to display interactive walking routes and step-by-step navigation.
              </p>
            </div>
          ) : (
            <div className="h-[380px] w-full">
              <APIProvider apiKey={MAPS_API_KEY} libraries={['routes', 'places']}>
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  defaultCenter={userLocation ?? { lat: 37.7749, lng: -122.4194 }}
                  defaultZoom={15}
                  gestureHandling="greedy"
                  className="h-full w-full"
                >
                  {userLocation && (
                    <AdvancedMarker position={userLocation} title="Your current location">
                      <Pin
                        background="#2563eb"
                        borderColor="#ffffff"
                        glyphColor="#ffffff"
                      />
                    </AdvancedMarker>
                  )}

                  {activeRoute && (
                    <AdvancedMarker
                      position={activeRoute.destination}
                      title={activeRoute.destinationName}
                    >
                      <Pin
                        background="#dc2626"
                        borderColor="#ffffff"
                        glyphColor="#ffffff"
                      />
                    </AdvancedMarker>
                  )}

                  {userLocation && (
                    <WalkingRouteEngine
                      originLat={userLocation.lat}
                      originLng={userLocation.lng}
                      requestId={activeRequest.id}
                      requestKind={activeRequest.kind}
                      requestQuery={activeRequest.query}
                      onResolved={onRouteComputed}
                      onError={setRouteError}
                      onLoadingChange={setIsComputing}
                    />
                  )}
                </GoogleMap>
              </APIProvider>
            </div>
          )}
        </section>
      </div>

      {/* Right Column: Active Route Summary & Step-by-Step Walking Instructions */}
      <div className="lg:col-span-5">
        <section
          aria-label="Turn-by-turn walking directions"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 h-full flex flex-col"
        >
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Route Instructions
            </h3>
            {activeRoute && (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-500/20 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                Stop Route
              </button>
            )}
          </div>

          {!activeRoute ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
              <Navigation className="h-8 w-8 text-slate-400 mb-3" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                No active walking route
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-xs leading-relaxed">
                Search for a destination or say &ldquo;I want to go home&rdquo; or &ldquo;Find the nearest hospital&rdquo; to begin voice-guided walking directions.
              </p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col pt-4 space-y-4">
              <div className="space-y-1">
                <p className="text-base font-semibold text-slate-900 dark:text-white">
                  {activeRoute.destinationName}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeRoute.destinationAddress}
                </p>
                <div className="pt-1 flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 font-mono-tabular">
                  <span>{activeRoute.totalDistanceText}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeRoute.totalDurationText} walk</span>
                </div>
              </div>

              {/* Highlighted Current Step */}
              {currentStep && (
                <div className="rounded-lg border border-blue-500/40 bg-blue-500/10 p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs text-blue-700 dark:text-blue-300 font-mono-tabular">
                    <span>
                      Step {activeRoute.currentStepIndex + 1} of {activeRoute.steps.length}
                    </span>
                    <span>{currentStep.distanceText}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white leading-relaxed">
                    {currentStep.instruction}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onSpeakNavigation(
                          `Navigation: ${currentStep.instruction} for ${currentStep.distanceText}.`,
                        )
                      }
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Speak Step
                    </button>
                    {activeRoute.currentStepIndex < activeRoute.steps.length - 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextIdx = activeRoute.currentStepIndex + 1;
                          onStepIndexChange(nextIdx);
                          const nextStep = activeRoute.steps[nextIdx];
                          if (nextStep) {
                            onSpeakNavigation(
                              `Navigation: ${nextStep.instruction} for ${nextStep.distanceText}.`,
                            );
                          }
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Next Step
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Full Steps List */}
              <ol className="flex-1 overflow-y-auto max-h-[300px] divide-y divide-slate-200 dark:divide-slate-800">
                {activeRoute.steps.map((step, idx) => {
                  const isCurrent = idx === activeRoute.currentStepIndex;
                  return (
                    <li key={`${idx}-${step.instruction.slice(0, 24)}`}>
                      <button
                        type="button"
                        onClick={() => {
                          onStepIndexChange(idx);
                          onSpeakNavigation(
                            `Navigation: ${step.instruction} for ${step.distanceText}.`,
                          );
                        }}
                        className={`w-full text-left py-2.5 px-2 transition-colors flex items-start justify-between gap-3 cursor-pointer ${
                          isCurrent
                            ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-white'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <span className="text-xs leading-relaxed">
                          <span className="font-mono-tabular text-slate-500 mr-2">
                            {idx + 1}.
                          </span>
                          {step.instruction}
                        </span>
                        <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                          {step.distanceText}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
