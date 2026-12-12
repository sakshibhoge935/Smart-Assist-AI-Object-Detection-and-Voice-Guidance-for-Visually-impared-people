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
  ChevronLeft,
  ChevronRight,
  Compass,
  Home,
  Landmark,
  LocateFixed,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  Square,
  TrainFront,
  Volume2,
} from 'lucide-react';
import type {
  ActiveNavigationRoute,
  AlertPriority,
  NearbyNavigationPoi,
  NearbyPoiCategory,
  SupportedLanguage,
  WalkingStep,
} from '../types/smartAssist.ts';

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
  language: SupportedLanguage;
  announceLandmarks: boolean;
  announceTransit: boolean;
  announcementRadiusMeters: number;
  nearbyScanRequestId: number;
  onToggleLandmarks: (enabled: boolean) => void;
  onToggleTransit: (enabled: boolean) => void;
  onRouteComputed: (route: ActiveNavigationRoute) => void;
  onStopNavigation: () => void;
  onSpeakNavigation: (message: string) => void;
  onSpeakPoi: (
    message: string,
    direction: 'left' | 'ahead' | 'right',
    priority?: AlertPriority,
  ) => void;
  onStepIndexChange: (index: number) => void;
}

interface MapPolylineLike {
  setOptions: (options: Record<string, unknown>) => void;
  setMap: (map: unknown) => void;
}

interface LatLngLike {
  lat: number | (() => number);
  lng: number | (() => number);
}

interface PlaceSuggestionItem {
  id: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
}

function readLatLng(loc: LatLngLike | null | undefined): { lat: number; lng: number } | null {
  if (!loc) return null;
  const lat = typeof loc.lat === 'function' ? loc.lat() : loc.lat;
  const lng = typeof loc.lng === 'function' ? loc.lng() : loc.lng;
  if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)) {
    return { lat, lng };
  }
  return null;
}

function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinDLng * sinDLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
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

const TRANSIT_PRIMARY_TYPES = [
  'transit_station',
  'bus_station',
  'bus_stop',
  'subway_station',
  'train_station',
  'light_rail_station',
] as const;

const LANDMARK_PRIMARY_TYPES = [
  'tourist_attraction',
  'historical_landmark',
  'monument',
  'museum',
  'park',
  'library',
  'hospital',
  'university',
  'city_hall',
  'place_of_worship',
] as const;

const TRANSIT_TYPE_SET = new Set<string>(TRANSIT_PRIMARY_TYPES);

function computeBearingDegrees(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function getRelativePoiDirection(
  origin: { lat: number; lng: number },
  headingDeg: number | null,
  target: { lat: number; lng: number },
): 'ahead' | 'left' | 'right' | 'nearby' {
  if (headingDeg === null) return 'nearby';
  const targetBearing = computeBearingDegrees(origin, target);
  const diff = ((targetBearing - headingDeg + 540) % 360) - 180; // [-180, 180]
  if (Math.abs(diff) <= 42) return 'ahead';
  if (diff > 42 && diff <= 145) return 'right';
  if (diff < -42 && diff >= -145) return 'left';
  return 'nearby';
}

function formatPrimaryTypeFallback(rawType: string | null | undefined): string {
  if (!rawType) return 'Landmark';
  return rawType
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatPoiAnnouncement(
  poi: NearbyNavigationPoi,
  language: SupportedLanguage,
): string {
  const roundedMeters = Math.max(5, Math.round(poi.distanceMeters / 5) * 5);

  if (language === 'mr-IN') {
    const dirPhrase =
      poi.relativeDirection === 'ahead'
        ? 'समोर'
        : poi.relativeDirection === 'left'
          ? 'डाव्या बाजूला'
          : poi.relativeDirection === 'right'
            ? 'उजव्या बाजूला'
            : 'जवळ';
    const prefix = poi.category === 'transit' ? 'जवळचे वाहतूक स्टेशन' : 'जवळचे महत्त्वाचे ठिकाण';
    return `${prefix}: ${poi.name}, ${poi.primaryTypeLabel}, अंदाजे ${roundedMeters} मीटर ${dirPhrase}.`;
  }

  if (language === 'hi-IN') {
    const dirPhrase =
      poi.relativeDirection === 'ahead'
        ? 'आगे'
        : poi.relativeDirection === 'left'
          ? 'बाईं ओर'
          : poi.relativeDirection === 'right'
            ? 'दाईं ओर'
            : 'पास';
    const prefix = poi.category === 'transit' ? 'पास का ट्रांज़िट स्टेशन' : 'पास का प्रमुख स्थान';
    return `${prefix}: ${poi.name}, ${poi.primaryTypeLabel}, लगभग ${roundedMeters} मीटर ${dirPhrase}।`;
  }

  const dirPhrase =
    poi.relativeDirection === 'ahead'
      ? 'ahead'
      : poi.relativeDirection === 'left'
        ? 'on your left'
        : poi.relativeDirection === 'right'
          ? 'on your right'
          : 'nearby';
  const prefix = poi.category === 'transit' ? 'Public transit nearby' : 'Notable landmark nearby';
  return `${prefix}: ${poi.name}, ${poi.primaryTypeLabel}, approximately ${roundedMeters} metres ${dirPhrase}.`;
}

function formatRelativeSideBadge(dir: NearbyNavigationPoi['relativeDirection']): string {
  switch (dir) {
    case 'ahead':
      return 'Ahead';
    case 'left':
      return 'On your left';
    case 'right':
      return 'On your right';
    default:
      return 'Nearby';
  }
}

/**
 * Modern Places API (New) Place.searchNearby monitor for walking navigation.
 * Discovers public transit stations and notable landmarks near the walker's current
 * position or active route step without using any deprecated PlacesService APIs.
 * Doc: https://developers.google.com/maps/documentation/javascript/nearby-search?utm_campaign=gmp_mcp_codeassist_v1_aistudio
 */
function NearbyLandmarksMonitor({
  scanCenter,
  headingDeg,
  isRouteActive,
  routeSessionKey,
  announceLandmarks,
  announceTransit,
  radiusMeters,
  language,
  manualScanTrigger,
  onPoisUpdated,
  onAutoAnnouncePoi,
  onManualSummary,
  onScanningChange,
}: {
  scanCenter: { lat: number; lng: number } | null;
  headingDeg: number | null;
  isRouteActive: boolean;
  routeSessionKey: string;
  announceLandmarks: boolean;
  announceTransit: boolean;
  radiusMeters: number;
  language: SupportedLanguage;
  manualScanTrigger: number;
  onPoisUpdated: (pois: NearbyNavigationPoi[]) => void;
  onAutoAnnouncePoi: (poi: NearbyNavigationPoi) => void;
  onManualSummary: (pois: NearbyNavigationPoi[]) => void;
  onScanningChange: (scanning: boolean) => void;
}) {
  const placesLib = useMapsLibrary('places');

  const announcedIdsRef = useRef<Set<string>>(new Set());
  const lastScanPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastScanAtRef = useRef<number>(0);
  const lastManualTriggerRef = useRef<number>(0);
  const quotaBlockedRef = useRef<boolean>(false);
  const inFlightRef = useRef<boolean>(false);

  const onPoisUpdatedRef = useRef(onPoisUpdated);
  const onAutoAnnouncePoiRef = useRef(onAutoAnnouncePoi);
  const onManualSummaryRef = useRef(onManualSummary);
  const onScanningChangeRef = useRef(onScanningChange);

  useEffect(() => {
    onPoisUpdatedRef.current = onPoisUpdated;
    onAutoAnnouncePoiRef.current = onAutoAnnouncePoi;
    onManualSummaryRef.current = onManualSummary;
    onScanningChangeRef.current = onScanningChange;
  });

  // Reset announced set when starting or stopping a route
  useEffect(() => {
    announcedIdsRef.current.clear();
    lastScanPosRef.current = null;
    lastScanAtRef.current = 0;
    if (!routeSessionKey) {
      onPoisUpdatedRef.current([]);
    }
  }, [routeSessionKey]);

  useEffect(() => {
    const isManual = manualScanTrigger > 0 && manualScanTrigger !== lastManualTriggerRef.current;

    if (!placesLib || !scanCenter) {
      return;
    }
    if (!announceLandmarks && !announceTransit && !isManual) {
      onPoisUpdatedRef.current([]);
      return;
    }
    if (!isRouteActive && !isManual) {
      return;
    }
    if (quotaBlockedRef.current || inFlightRef.current) {
      return;
    }

    // Throttle automatic scans by both movement (>= 85m) and time (>= 25s) to stay quota-friendly
    if (!isManual && lastScanPosRef.current) {
      const movedMeters = haversineMeters(lastScanPosRef.current, scanCenter);
      const elapsedMs = Date.now() - lastScanAtRef.current;
      if (movedMeters < 85 || elapsedMs < 25_000) {
        return;
      }
    }

    if (isManual) {
      lastManualTriggerRef.current = manualScanTrigger;
    }

    const includedPrimaryTypes: string[] = [];
    if (announceTransit || (isManual && !announceLandmarks && !announceTransit)) {
      includedPrimaryTypes.push(...TRANSIT_PRIMARY_TYPES);
    }
    if (announceLandmarks || (isManual && !announceLandmarks && !announceTransit)) {
      includedPrimaryTypes.push(...LANDMARK_PRIMARY_TYPES);
    }

    let cancelled = false;
    inFlightRef.current = true;
    onScanningChangeRef.current(true);

    const runNearbyScan = async () => {
      try {
        const searchRadius = Math.max(100, Math.min(400, radiusMeters + 80));
        const rankPref =
          (
            placesLib as unknown as {
              SearchNearbyRankPreference?: { DISTANCE?: string };
            }
          ).SearchNearbyRankPreference?.DISTANCE ?? 'DISTANCE';

        const searchRequest: Record<string, unknown> = {
          fields: ['id', 'displayName', 'location', 'primaryType', 'primaryTypeDisplayName'],
          locationRestriction: {
            center: { lat: scanCenter.lat, lng: scanCenter.lng },
            radius: searchRadius,
          },
          includedPrimaryTypes,
          maxResultCount: 10,
          rankPreference: rankPref,
          language,
        };

        const searchNearbyFn = (
          placesLib.Place as unknown as {
            searchNearby?: (req: Record<string, unknown>) => Promise<{
              places?: Array<{
                id?: string;
                displayName?: string | null;
                location?: LatLngLike | null;
                primaryType?: string | null;
                primaryTypeDisplayName?: string | null;
              }>;
            }>;
          }
        ).searchNearby;

        if (!searchNearbyFn) {
          return;
        }

        const response = await searchNearbyFn(searchRequest);
        if (cancelled) return;

        lastScanPosRef.current = scanCenter;
        lastScanAtRef.current = Date.now();

        const rawPlaces = response.places ?? [];
        const seenNames = new Set<string>();
        const discovered: NearbyNavigationPoi[] = [];

        for (const place of rawPlaces) {
          const loc = readLatLng(place.location ?? undefined);
          const name = place.displayName?.trim();
          if (!loc || !name) continue;
          const dedupeKey = name.toLowerCase();
          if (seenNames.has(dedupeKey)) continue;
          seenNames.add(dedupeKey);

          const rawType = place.primaryType ?? '';
          const category: NearbyPoiCategory = TRANSIT_TYPE_SET.has(rawType)
            ? 'transit'
            : 'landmark';
          const dist = Math.round(haversineMeters(scanCenter, loc));
          const id = place.id || `${dedupeKey}-${loc.lat.toFixed(4)}`;

          discovered.push({
            id,
            name,
            category,
            primaryTypeLabel:
              place.primaryTypeDisplayName?.trim() || formatPrimaryTypeFallback(rawType),
            location: loc,
            distanceMeters: dist,
            relativeDirection: getRelativePoiDirection(scanCenter, headingDeg, loc),
            announced: announcedIdsRef.current.has(id),
          });
        }

        // Prioritize closest places, with slight boost for public transit within the same band
        discovered.sort((a, b) => a.distanceMeters - b.distanceMeters);

        if (isManual) {
          const topManual = discovered.slice(0, 3);
          topManual.forEach((p) => {
            announcedIdsRef.current.add(p.id);
            p.announced = true;
          });
          onPoisUpdatedRef.current(discovered);
          onManualSummaryRef.current(discovered);
          return;
        }

        // Auto-announce up to 2 unannounced POIs within configured announcement radius
        // (1 closest transit station + 1 closest landmark, so announcements stay focused and clear)
        const withinRange = discovered.filter(
          (p) => p.distanceMeters <= radiusMeters && !announcedIdsRef.current.has(p.id),
        );
        const toAnnounce: NearbyNavigationPoi[] = [];
        const firstTransit = withinRange.find((p) => p.category === 'transit');
        const firstLandmark = withinRange.find((p) => p.category === 'landmark');
        if (firstTransit) toAnnounce.push(firstTransit);
        if (firstLandmark) toAnnounce.push(firstLandmark);

        for (const poi of toAnnounce) {
          announcedIdsRef.current.add(poi.id);
          poi.announced = true;
          onAutoAnnouncePoiRef.current(poi);
        }

        onPoisUpdatedRef.current(discovered);
      } catch (err) {
        if (cancelled) return;
        if (isQuotaError(err)) {
          quotaBlockedRef.current = true;
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        } else {
          console.warn('Nearby landmarks scan unavailable:', err);
        }
      } finally {
        inFlightRef.current = false;
        if (!cancelled) {
          onScanningChangeRef.current(false);
        }
      }
    };

    void runNearbyScan();

    return () => {
      cancelled = true;
    };
  }, [
    placesLib,
    scanCenter,
    headingDeg,
    isRouteActive,
    announceLandmarks,
    announceTransit,
    radiusMeters,
    language,
    manualScanTrigger,
  ]);

  return null;
}

/**
 * Modern Places API (New) Autocomplete fetcher running inside <APIProvider>.
 * Debounced (>=350ms), uses AutocompleteSessionToken, never auto-retries on error.
 */
function DestinationSuggestionsProvider({
  query,
  biasLat,
  biasLng,
  onSuggestions,
}: {
  query: string;
  biasLat: number | null;
  biasLng: number | null;
  onSuggestions: (items: PlaceSuggestionItem[]) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<unknown>(null);
  const lastFetchedRef = useRef<string>('');
  const onSuggestionsRef = useRef(onSuggestions);

  useEffect(() => {
    onSuggestionsRef.current = onSuggestions;
  });

  useEffect(() => {
    const trimmed = query.trim();
    if (!placesLib || trimmed.length < 3) {
      onSuggestionsRef.current([]);
      return;
    }

    const key = `${trimmed.toLowerCase()}|${biasLat?.toFixed(2) ?? 'none'},${biasLng?.toFixed(2) ?? 'none'}`;
    if (lastFetchedRef.current === key) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const libRecord = placesLib as unknown as {
          AutocompleteSessionToken?: new () => unknown;
          AutocompleteSuggestion?: {
            fetchAutocompleteSuggestions: (req: Record<string, unknown>) => Promise<{
              suggestions?: Array<{
                placePrediction?: {
                  placeId?: string;
                  text?: { text?: string };
                  mainText?: { text?: string };
                  secondaryText?: { text?: string };
                };
              }>;
            }>;
          };
        };

        if (!libRecord.AutocompleteSuggestion?.fetchAutocompleteSuggestions) {
          return;
        }

        if (!sessionTokenRef.current && libRecord.AutocompleteSessionToken) {
          sessionTokenRef.current = new libRecord.AutocompleteSessionToken();
        }

        const req: Record<string, unknown> = {
          input: trimmed,
          sessionToken: sessionTokenRef.current,
        };
        if (biasLat !== null && biasLng !== null) {
          req['origin'] = { lat: biasLat, lng: biasLng };
        }

        const res = await libRecord.AutocompleteSuggestion.fetchAutocompleteSuggestions(req);
        if (cancelled) return;
        lastFetchedRef.current = key;

        const items: PlaceSuggestionItem[] = (res.suggestions ?? [])
          .map((s, idx) => {
            const pred = s.placePrediction;
            if (!pred) return null;
            const fullText = pred.text?.text ?? pred.mainText?.text ?? '';
            if (!fullText) return null;
            return {
              id: pred.placeId ?? `${idx}-${fullText}`,
              mainText: pred.mainText?.text ?? fullText,
              secondaryText: pred.secondaryText?.text ?? '',
              fullText,
            };
          })
          .filter((x): x is PlaceSuggestionItem => x !== null)
          .slice(0, 5);

        onSuggestionsRef.current(items);
      } catch (err) {
        if (cancelled) return;
        lastFetchedRef.current = key; // Latch on error — never auto-retry
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onSuggestionsRef.current([]);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, query, biasLat, biasLng]);

  return null;
}

/**
 * Child mounted inside <GoogleMap> to pan to user GPS and compute walking routes via
 * modern google.maps.routes.Route.computeRoutes + Places API (New) Place.searchByText.
 */
function WalkingRouteEngine({
  gpsLat,
  gpsLng,
  manualOriginText,
  hasActiveRoute,
  requestId,
  requestKind,
  requestQuery,
  onResolved,
  onError,
  onLoadingChange,
}: {
  gpsLat: number | null;
  gpsLng: number | null;
  manualOriginText: string;
  hasActiveRoute: boolean;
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

  // Automatically center map on user's live GPS when acquired (unless route bounds are active)
  useEffect(() => {
    if (map && gpsLat !== null && gpsLng !== null && !hasActiveRoute) {
      map.panTo({ lat: gpsLat, lng: gpsLng });
      if ((map.getZoom() ?? 0) < 15) {
        map.setZoom(16);
      }
    }
  }, [map, gpsLat, gpsLng, hasActiveRoute]);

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

    const originKey =
      manualOriginText.trim().length > 0
        ? `addr:${manualOriginText.trim().toLowerCase()}`
        : gpsLat !== null && gpsLng !== null
          ? `gps:${gpsLat.toFixed(4)},${gpsLng.toFixed(4)}`
          : '';

    if (!originKey) {
      return;
    }

    const requestKey = `${requestId}:${requestKind}:${requestQuery}:${originKey}`;
    if (lastFetchedKeyRef.current === requestKey || inFlightKeyRef.current === requestKey) {
      return;
    }

    let cancelled = false;
    inFlightKeyRef.current = requestKey;
    onLoadingRef.current(true);
    onErrorRef.current('');

    const run = async () => {
      try {
        // 1. Resolve starting coordinates (either GPS or manual starting address)
        let originCoords: { lat: number; lng: number } | null =
          gpsLat !== null && gpsLng !== null ? { lat: gpsLat, lng: gpsLng } : null;
        let originLabel =
          originCoords !== null
            ? `GPS (${originCoords.lat.toFixed(4)}, ${originCoords.lng.toFixed(4)})`
            : manualOriginText.trim();

        if (manualOriginText.trim().length > 0) {
          try {
            const originSearch = await placesLib.Place.searchByText({
              textQuery: manualOriginText.trim(),
              fields: ['displayName', 'formattedAddress', 'location'],
              maxResultCount: 1,
            });
            const originPlace = originSearch.places?.[0];
            const parsedOrigin = readLatLng(originPlace?.location as LatLngLike | undefined);
            if (parsedOrigin) {
              originCoords = parsedOrigin;
              originLabel =
                originPlace?.displayName ||
                originPlace?.formattedAddress ||
                manualOriginText.trim();
            }
          } catch {
            // Fall through and let Route.computeRoutes resolve string origin directly if needed
          }
        }

        if (cancelled) return;

        // 2. Resolve destination using Places API (New) Place.searchByText with valid LatLngLiteral locationBias
        let resolvedDestName = requestQuery;
        let resolvedDestAddress = requestQuery;
        let resolvedDestCoords: { lat: number; lng: number } | null = null;

        try {
          const searchQuery =
            requestKind === 'nearest'
              ? manualOriginText.trim().length > 0
                ? `${requestQuery} near ${manualOriginText.trim()}`
                : `${requestQuery} near me`
              : requestQuery;

          const searchReq: Record<string, unknown> = {
            textQuery: searchQuery,
            fields: ['displayName', 'formattedAddress', 'location'],
            maxResultCount: 3,
          };
          if (originCoords) {
            // Official Maps JS SDK LatLngLiteral locationBias format
            searchReq['locationBias'] = {
              lat: originCoords.lat,
              lng: originCoords.lng,
            };
          }

          const searchResult = await placesLib.Place.searchByText(
            searchReq as Parameters<typeof placesLib.Place.searchByText>[0],
          );

          if (cancelled) return;

          type PlaceCandidate = {
            displayName?: string | null;
            formattedAddress?: string | null;
            location?: LatLngLike | null;
          };

          // If searching for "nearest", pick the geographically closest returned place to originCoords
          const rawPlaces = (searchResult.places ?? []) as PlaceCandidate[];
          const candidates = rawPlaces.filter((p: PlaceCandidate) =>
            Boolean(readLatLng(p.location ?? undefined)),
          );

          let chosen: PlaceCandidate | undefined = candidates[0];
          if (requestKind === 'nearest' && originCoords && candidates.length > 1) {
            chosen = candidates.reduce((best: PlaceCandidate, curr: PlaceCandidate) => {
              const bestLoc = readLatLng(best.location ?? undefined)!;
              const currLoc = readLatLng(curr.location ?? undefined)!;
              return haversineMeters(originCoords!, currLoc) <
                haversineMeters(originCoords!, bestLoc)
                ? curr
                : best;
            });
          }

          if (chosen) {
            resolvedDestName = chosen.displayName || requestQuery;
            resolvedDestAddress = chosen.formattedAddress || requestQuery;
            resolvedDestCoords = readLatLng(chosen.location ?? undefined);
          }
        } catch (placeErr) {
          if (isQuotaError(placeErr)) {
            throw placeErr;
          }
          // Non-quota search error: fallback to direct destination string in computeRoutes when not "nearest"
          if (requestKind === 'nearest') {
            throw placeErr;
          }
        }

        if (requestKind === 'nearest' && !resolvedDestCoords) {
          lastFetchedKeyRef.current = requestKey;
          inFlightKeyRef.current = null;
          onLoadingRef.current(false);
          onErrorRef.current(
            `No nearby "${requestQuery}" could be found around your location. Try another place name.`,
          );
          return;
        }

        // 3. Compute walking route using modern Route.computeRoutes (WALKING mode)
        // Doc: https://developers.google.com/maps/documentation/javascript/routes?utm_campaign=gmp_mcp_codeassist_v1_aistudio
        const routeOrigin: string | { lat: number; lng: number } =
          originCoords ?? manualOriginText.trim();
        const routeDestination: string | { lat: number; lng: number } =
          resolvedDestCoords ?? requestQuery;

        const { routes } = await routesLib.Route.computeRoutes({
          origin: routeOrigin,
          destination: routeDestination,
          travelMode: 'WALKING',
          fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
        });

        if (cancelled) return;

        lastFetchedKeyRef.current = requestKey;
        inFlightKeyRef.current = null;
        onLoadingRef.current(false);

        if (!routes || routes.length === 0) {
          onErrorRef.current(
            `No walking route was found to "${resolvedDestName}". Check that both start and destination are within walking range.`,
          );
          return;
        }

        const primaryRoute = routes[0];
        const firstLeg = primaryRoute.legs?.[0] as unknown as Record<string, unknown> | undefined;

        // Clear old polylines before drawing the new route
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

        // Extract final resolved coordinates from leg if origin/dest were strings
        const legStart = readLatLng(firstLeg?.['startLocation'] as LatLngLike | undefined);
        const legEnd = readLatLng(firstLeg?.['endLocation'] as LatLngLike | undefined);
        const finalOrigin = originCoords ?? legStart ?? { lat: 0, lng: 0 };
        const finalDest = resolvedDestCoords ?? legEnd ?? finalOrigin;

        // Extract step-by-step walking maneuvers cleanly
        const rawSteps: unknown[] = Array.isArray(firstLeg?.['steps'])
          ? (firstLeg['steps'] as unknown[])
          : [];

        const steps: WalkingStep[] = rawSteps
          .map((step: unknown): WalkingStep => {
            const rawStep = (step ?? {}) as Record<string, unknown>;
            const directInstructions = rawStep['instructions'] as string | undefined;
            const nestedNav = rawStep['navigationInstruction'] as
              | { instructions?: string; maneuver?: string }
              | undefined;
            const localized = rawStep['localizedValues'] as
              | { distance?: { text?: string } }
              | undefined;

            const instructionText = (
              directInstructions ||
              nestedNav?.instructions ||
              'Continue along the walking path'
            )
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();

            const distMeters = Number(rawStep['distanceMeters'] ?? 0);
            const distText =
              localized?.distance?.text || formatDistanceText(distMeters);
            const maneuver =
              (rawStep['maneuver'] as string | undefined) || nestedNav?.maneuver;
            const endLocation =
              readLatLng(rawStep['endLocation'] as LatLngLike | undefined) ?? undefined;

            return {
              instruction: instructionText,
              distanceMeters: distMeters,
              distanceText: distText,
              maneuver,
              endLocation,
            };
          })
          .filter((s: WalkingStep) => s.instruction.length > 0);

        const totalMeters = primaryRoute.distanceMeters ?? 0;
        const totalMillis = primaryRoute.durationMillis ?? 0;

        onResolvedRef.current({
          originLabel,
          destinationName: resolvedDestName,
          destinationAddress: resolvedDestAddress,
          origin: finalOrigin,
          destination: finalDest,
          totalDistanceText: formatDistanceText(totalMeters),
          totalDurationText: formatDurationText(totalMillis),
          steps:
            steps.length > 0
              ? steps
              : [
                  {
                    instruction: `Walk toward ${resolvedDestName}`,
                    distanceMeters: totalMeters,
                    distanceText: formatDistanceText(totalMeters),
                    endLocation: finalDest,
                  },
                ],
          currentStepIndex: 0,
        });
      } catch (err: unknown) {
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        inFlightKeyRef.current = null;
        onLoadingRef.current(false);
        console.warn('Walking navigation error:', err);
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          onErrorRef.current(
            'Google Maps quota reached. Please check your Maps API quota before requesting another route.',
          );
        } else {
          onErrorRef.current(
            err instanceof Error
              ? err.message
              : 'Unable to calculate walking route right now. Verify both locations and your connection.',
          );
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [
    map,
    routesLib,
    placesLib,
    gpsLat,
    gpsLng,
    manualOriginText,
    requestId,
    requestKind,
    requestQuery,
  ]);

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
  language,
  announceLandmarks,
  announceTransit,
  announcementRadiusMeters,
  nearbyScanRequestId,
  onToggleLandmarks,
  onToggleTransit,
  onRouteComputed,
  onStopNavigation,
  onSpeakNavigation,
  onSpeakPoi,
  onStepIndexChange,
}: NavigationPanelProps) {
  const [originInput, setOriginInput] = useState('');
  const [destinationInput, setDestinationInput] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceSuggestionItem[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [walkingHeadingDeg, setWalkingHeadingDeg] = useState<number | null>(null);
  const prevGpsPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const [locationStatus, setLocationStatus] = useState<
    'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable'
  >('idle');
  const [locationError, setLocationError] = useState<string | null>(null);
  const [routeError, setRouteError] = useState<string>('');
  const [isComputing, setIsComputing] = useState(false);

  const [nearbyPois, setNearbyPois] = useState<NearbyNavigationPoi[]>([]);
  const [isScanningNearby, setIsScanningNearby] = useState(false);
  const [manualScanCounter, setManualScanCounter] = useState(0);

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
          'Browser GPS is unavailable here. Enter a Starting Location below to calculate a walking route.',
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
          setOriginInput(''); // Clear manual override when GPS is refreshed explicitly
          resolve(coords);
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            setLocationStatus('denied');
            setLocationError(
              'GPS permission was denied or blocked by the browser. You can still enter a Starting Location manually below to compute walking directions.',
            );
          } else {
            setLocationStatus('unavailable');
            setLocationError(
              'Could not acquire live GPS signal. Enter a Starting Location below to start walking navigation.',
            );
          }
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
      );
    });
  }, []);

  // Live GPS tracking while walking route is active — auto-advances steps when within 18m
  const activeRouteRef = useRef(activeRoute);
  useEffect(() => {
    activeRouteRef.current = activeRoute;
  }, [activeRoute]);

  useEffect(() => {
    if (!activeRoute || locationStatus !== 'granted' || !('geolocation' in navigator)) {
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const live = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (prevGpsPosRef.current && haversineMeters(prevGpsPosRef.current, live) >= 6) {
          setWalkingHeadingDeg(computeBearingDegrees(prevGpsPosRef.current, live));
          prevGpsPosRef.current = live;
        } else if (!prevGpsPosRef.current) {
          prevGpsPosRef.current = live;
        }
        setUserLocation(live);

        const route = activeRouteRef.current;
        if (!route) return;
        const step = route.steps[route.currentStepIndex];
        if (step?.endLocation) {
          const distToTurn = haversineMeters(live, step.endLocation);
          if (distToTurn <= 18) {
            if (route.currentStepIndex < route.steps.length - 1) {
              const nextIdx = route.currentStepIndex + 1;
              const nextStep = route.steps[nextIdx];
              onStepIndexChange(nextIdx);
              if (nextStep) {
                onSpeakNavigation(
                  `Navigation: ${nextStep.instruction} for ${nextStep.distanceText}.`,
                );
              }
            } else {
              onSpeakNavigation(
                `Navigation: You are arriving at ${route.destinationName}.`,
              );
            }
          }
        }
      },
      () => {
        // Ignore transient GPS watch dropouts
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [activeRoute, locationStatus, onSpeakNavigation, onStepIndexChange]);

  const triggerNavigation = useCallback(
    async (kind: 'destination' | 'nearest', query: string) => {
      const trimmed = query.trim();
      if (!trimmed) return;
      setRouteError('');
      setShowSuggestions(false);

      // Use manual starting location if entered; otherwise acquire GPS
      if (!originInput.trim()) {
        let coords = userLocation;
        if (!coords) {
          coords = await requestCurrentLocation();
        }
        if (!coords) {
          onSpeakNavigation(
            'Navigation notice: GPS is unavailable. Please type a starting location to calculate the walking route.',
          );
          return;
        }
      }

      setActiveRequest({
        id: Date.now(),
        kind,
        query: trimmed,
      });
    },
    [onSpeakNavigation, originInput, requestCurrentLocation, userLocation],
  );

  // React to voice-command navigation requests from App.tsx
  const handledExternalIdRef = useRef<number>(0);
  useEffect(() => {
    if (!pendingRequest || pendingRequest.id === handledExternalIdRef.current) return;
    handledExternalIdRef.current = pendingRequest.id;
    setDestinationInput(pendingRequest.query);
    void triggerNavigation(pendingRequest.kind, pendingRequest.query);
  }, [pendingRequest, triggerNavigation]);

  // React to voice-command nearby landmark/transit announcement requests from App.tsx
  const handledNearbyReqRef = useRef<number>(0);
  const triggerNearbyScan = useCallback(async () => {
    if (!userLocation && !activeRoute) {
      const coords = await requestCurrentLocation();
      if (!coords) {
        onSpeakNavigation(
          'GPS location is unavailable. Start a walking route or enable GPS to hear nearby landmarks and transit stations.',
        );
        return;
      }
    }
    setManualScanCounter((prev) => prev + 1);
  }, [activeRoute, onSpeakNavigation, requestCurrentLocation, userLocation]);

  useEffect(() => {
    if (!nearbyScanRequestId || nearbyScanRequestId === handledNearbyReqRef.current) return;
    handledNearbyReqRef.current = nearbyScanRequestId;
    void triggerNearbyScan();
  }, [nearbyScanRequestId, triggerNearbyScan]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void triggerNavigation('destination', destinationInput);
  };

  const handleStop = () => {
    setActiveRequest({ id: 0, kind: '', query: '' });
    setRouteError('');
    setNearbyPois([]);
    onStopNavigation();
  };

  const currentStep = activeRoute?.steps[activeRoute.currentStepIndex] ?? null;
  const originMarkerPos = activeRoute?.origin ?? userLocation;

  // Determine the active scan center: live GPS when available, or current step/origin on route
  const prevStepEnd =
    activeRoute && activeRoute.currentStepIndex > 0
      ? activeRoute.steps[activeRoute.currentStepIndex - 1]?.endLocation ?? null
      : null;
  const effectiveScanCenter =
    userLocation ?? prevStepEnd ?? activeRoute?.origin ?? null;

  // Estimate walker heading from live GPS movement, or fall back to current route step vector
  const effectiveHeadingDeg =
    walkingHeadingDeg ??
    (effectiveScanCenter && currentStep?.endLocation
      ? computeBearingDegrees(effectiveScanCenter, currentStep.endLocation)
      : activeRoute
        ? computeBearingDegrees(activeRoute.origin, activeRoute.destination)
        : null);

  const routeSessionKey = activeRoute
    ? `${activeRoute.origin.lat.toFixed(4)},${activeRoute.origin.lng.toFixed(4)}->${activeRoute.destinationName}`
    : '';

  const handleAutoAnnouncePoi = useCallback(
    (poi: NearbyNavigationPoi) => {
      const msg = formatPoiAnnouncement(poi, language);
      const spatialDir =
        poi.relativeDirection === 'left' || poi.relativeDirection === 'right'
          ? poi.relativeDirection
          : 'ahead';
      onSpeakPoi(msg, spatialDir, 5);
    },
    [language, onSpeakPoi],
  );

  const handleManualPoiSummary = useCallback(
    (pois: NearbyNavigationPoi[]) => {
      if (pois.length === 0) {
        const emptyMsg =
          language === 'mr-IN'
            ? `अंदाजे ${announcementRadiusMeters} मीटरच्या आत कोणतेही प्रमुख ठिकाण किंवा वाहतूक स्टेशन आढळले नाही.`
            : language === 'hi-IN'
              ? `लगभग ${announcementRadiusMeters} मीटर के भीतर कोई प्रमुख स्थान या ट्रांज़िट स्टेशन नहीं मिला।`
              : `No notable landmarks or public transit stations were found within approximately ${announcementRadiusMeters} metres.`;
        onSpeakNavigation(emptyMsg);
        return;
      }

      const topItems = pois.slice(0, 3);
      const summary = topItems
        .map((poi) => formatPoiAnnouncement(poi, language))
        .join(' ');
      const topDir =
        topItems[0]?.relativeDirection === 'left' || topItems[0]?.relativeDirection === 'right'
          ? topItems[0].relativeDirection
          : 'ahead';
      onSpeakPoi(summary, topDir, 4);
    },
    [announcementRadiusMeters, language, onSpeakNavigation, onSpeakPoi],
  );

  const content = (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: Origin + Destination Controls & Interactive Map */}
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
                Use live GPS or enter a starting location. Camera obstacle alerts keep running while you walk.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void requestCurrentLocation()}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LocateFixed
                className="h-4 w-4 text-blue-600 dark:text-blue-400"
                aria-hidden="true"
              />
              {locationStatus === 'requesting'
                ? 'Locating...'
                : userLocation
                  ? 'GPS Connected'
                  : 'Use Current GPS'}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            {/* Starting Location Row */}
            <div className="relative">
              <label
                htmlFor="nav-origin-input"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Starting Location{' '}
                <span className="font-normal text-slate-500">
                  ({userLocation && !originInput.trim()
                    ? `Using live GPS: ${userLocation.lat.toFixed(4)}, ${userLocation.lng.toFixed(4)}`
                    : 'leave blank for GPS, or type any start address'})
                </span>
              </label>
              <input
                id="nav-origin-input"
                type="text"
                value={originInput}
                onChange={(e) => setOriginInput(e.target.value)}
                placeholder={
                  userLocation
                    ? 'Using live GPS location (or type a different start point)'
                    : 'e.g., Central Station, 100 Main St (used if GPS is unavailable)'
                }
                className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
              />
            </div>

            {/* Destination Row with Modern Places Autocomplete Dropdown */}
            <div className="relative">
              <label
                htmlFor="nav-destination-input"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Destination
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <input
                    id="nav-destination-input"
                    type="text"
                    value={destinationInput}
                    onFocus={() => setShowSuggestions(true)}
                    onBlur={() => window.setTimeout(() => setShowSuggestions(false), 180)}
                    onChange={(e) => {
                      setDestinationInput(e.target.value);
                      setShowSuggestions(true);
                    }}
                    placeholder="Enter destination (e.g., City Hospital, Public Library)"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
                  />

                  {showSuggestions && suggestions.length > 0 && (
                    <ul
                      role="listbox"
                      aria-label="Destination suggestions"
                      className="absolute left-0 right-0 top-full mt-1 z-30 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden"
                    >
                      {suggestions.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setDestinationInput(item.fullText);
                              setShowSuggestions(false);
                              void triggerNavigation('destination', item.fullText);
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-start gap-2.5 cursor-pointer"
                          >
                            <MapPin
                              className="h-4 w-4 text-slate-400 mt-0.5 shrink-0"
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                {item.mainText}
                              </p>
                              {item.secondaryText && (
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                  {item.secondaryText}
                                </p>
                              )}
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isComputing || !destinationInput.trim() || !MAPS_API_KEY}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Navigation className="h-4 w-4" aria-hidden="true" />
                  {isComputing ? 'Routing...' : 'Start Walking Route'}
                </button>
              </div>
            </div>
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
            <div className="h-[380px] flex flex-col items-center justify-center p-6 text-center bg-slate-100 dark:bg-slate-950">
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
              <GoogleMap
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                defaultCenter={userLocation ?? { lat: 37.7749, lng: -122.4194 }}
                defaultZoom={15}
                gestureHandling="greedy"
                className="h-full w-full"
              >
                {originMarkerPos && (
                  <AdvancedMarker
                    position={originMarkerPos}
                    title={activeRoute?.originLabel ?? 'Your current location'}
                  >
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

                {nearbyPois.map((poi) => (
                  <AdvancedMarker
                    key={poi.id}
                    position={poi.location}
                    title={`${poi.name} (${poi.primaryTypeLabel})`}
                  >
                    <Pin
                      background={poi.category === 'transit' ? '#0d9488' : '#7c3aed'}
                      borderColor="#ffffff"
                      glyphColor="#ffffff"
                      glyphText={poi.category === 'transit' ? 'T' : 'L'}
                      scale={0.85}
                    />
                  </AdvancedMarker>
                ))}

                <WalkingRouteEngine
                  gpsLat={userLocation?.lat ?? null}
                  gpsLng={userLocation?.lng ?? null}
                  manualOriginText={originInput}
                  hasActiveRoute={Boolean(activeRoute)}
                  requestId={activeRequest.id}
                  requestKind={activeRequest.kind}
                  requestQuery={activeRequest.query}
                  onResolved={onRouteComputed}
                  onError={setRouteError}
                  onLoadingChange={setIsComputing}
                />
              </GoogleMap>
            </div>
          )}
        </section>
      </div>

      {/* Right Column: Active Route Summary & Step-by-Step Walking Instructions */}
      <div className="lg:col-span-5 space-y-5">
        <section
          aria-label="Turn-by-turn walking directions"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col"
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
                Click &ldquo;Use Current GPS&rdquo; or enter a Starting Location, then choose a destination or say &ldquo;Find the nearest hospital&rdquo;.
              </p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col pt-4 space-y-4">
              <div className="space-y-1">
                <p className="text-base font-semibold text-slate-900 dark:text-white">
                  {activeRoute.destinationName}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  From {activeRoute.originLabel} to {activeRoute.destinationAddress}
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
                    {activeRoute.currentStepIndex > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const prevIdx = activeRoute.currentStepIndex - 1;
                          onStepIndexChange(prevIdx);
                          const prevStep = activeRoute.steps[prevIdx];
                          if (prevStep) {
                            onSpeakNavigation(
                              `Navigation: ${prevStep.instruction} for ${prevStep.distanceText}.`,
                            );
                          }
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        Prev
                      </button>
                    )}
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
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Next Step
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Full Steps List */}
              <ol className="flex-1 overflow-y-auto max-h-[280px] divide-y divide-slate-200 dark:divide-slate-800">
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

        {/* Nearby Notable Landmarks & Public Transit Stations Card */}
        <section
          aria-label="Nearby landmarks and public transit announcements"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Landmark
                  className="h-4 w-4 text-violet-600 dark:text-violet-400"
                  aria-hidden="true"
                />
                Nearby Landmarks &amp; Transit
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Automatically announces stations and notable landmarks within ~{announcementRadiusMeters} m while walking.
              </p>
            </div>
            <button
              type="button"
              disabled={isScanningNearby || !MAPS_API_KEY}
              onClick={() => void triggerNearbyScan()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isScanningNearby ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isScanningNearby ? 'Scanning...' : 'Announce Nearby'}
            </button>
          </div>

          {/* Quick Category Toggles */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={announceTransit}
              onClick={() => onToggleTransit(!announceTransit)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                announceTransit
                  ? 'border-teal-600 bg-teal-600/10 text-teal-800 dark:border-teal-500/60 dark:text-teal-200'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400'
              }`}
            >
              <TrainFront className="h-3.5 w-3.5" aria-hidden="true" />
              Public Transit: {announceTransit ? 'On' : 'Off'}
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={announceLandmarks}
              onClick={() => onToggleLandmarks(!announceLandmarks)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                announceLandmarks
                  ? 'border-violet-600 bg-violet-600/10 text-violet-800 dark:border-violet-500/60 dark:text-violet-200'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
              Landmarks: {announceLandmarks ? 'On' : 'Off'}
            </button>
          </div>

          {nearbyPois.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {!announceLandmarks && !announceTransit
                ? 'Both public transit and landmark announcements are turned off. Enable either switch above or tap "Announce Nearby" to scan on demand.'
                : activeRoute
                  ? 'No notable landmarks or transit stations detected near this segment yet. Tap "Announce Nearby" to refresh.'
                  : 'Start a walking route or tap "Announce Nearby" to hear nearby bus stops, metro stations, parks, and landmarks.'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[240px] overflow-y-auto">
              {nearbyPois.map((poi) => (
                <li
                  key={poi.id}
                  className="py-2.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex items-start gap-2.5">
                    <span
                      className={`mt-0.5 inline-flex h-6 w-6 items-center justify-center rounded-md shrink-0 ${
                        poi.category === 'transit'
                          ? 'bg-teal-600/15 text-teal-700 dark:text-teal-300'
                          : 'bg-violet-600/15 text-violet-700 dark:text-violet-300'
                      }`}
                      aria-hidden="true"
                    >
                      {poi.category === 'transit' ? (
                        <TrainFront className="h-3.5 w-3.5" />
                      ) : (
                        <Landmark className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {poi.name}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        {poi.primaryTypeLabel} · ~{Math.max(5, Math.round(poi.distanceMeters / 5) * 5)} m ·{' '}
                        {formatRelativeSideBadge(poi.relativeDirection)}
                        {poi.announced ? ' · Announced' : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const msg = formatPoiAnnouncement(poi, language);
                      const dir =
                        poi.relativeDirection === 'left' || poi.relativeDirection === 'right'
                          ? poi.relativeDirection
                          : 'ahead';
                      onSpeakPoi(msg, dir, 4);
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                    aria-label={`Speak ${poi.name}`}
                  >
                    <Volume2 className="h-3 w-3" aria-hidden="true" />
                    Speak
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );

  if (!MAPS_API_KEY) {
    return content;
  }

  return (
    <APIProvider apiKey={MAPS_API_KEY} libraries={['routes', 'places']}>
      <DestinationSuggestionsProvider
        query={destinationInput}
        biasLat={userLocation?.lat ?? null}
        biasLng={userLocation?.lng ?? null}
        onSuggestions={setSuggestions}
      />
      <NearbyLandmarksMonitor
        scanCenter={effectiveScanCenter}
        headingDeg={effectiveHeadingDeg}
        isRouteActive={Boolean(activeRoute)}
        routeSessionKey={routeSessionKey}
        announceLandmarks={announceLandmarks}
        announceTransit={announceTransit}
        radiusMeters={announcementRadiusMeters}
        language={language}
        manualScanTrigger={manualScanCounter}
        onPoisUpdated={setNearbyPois}
        onAutoAnnouncePoi={handleAutoAnnouncePoi}
        onManualSummary={handleManualPoiSummary}
        onScanningChange={setIsScanningNearby}
      />
      {content}
    </APIProvider>
  );
}
