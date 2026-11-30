import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppView,
  AuthorizedRoute,
  DestinationOption,
  IncidentReport,
  IncidentType,
  LatLng,
  OriginOption,
  predefinedTrucks,
  PreTripChecklist,
  RouteResult,
  RoutingMode,
  TripRecord,
  TruckProfile,
  UserProfile,
} from './types';
import {
  computeTruckRoutes,
  DEFAULT_ORIGIN,
  hasHereApiKey,
  MEXICAN_DESTINATIONS,
  MEXICAN_ORIGINS,
  simulatedRoutingAlternatives,
  speakSpanish,
} from './utils/routing';
import {
  computeBearingDegrees,
  computePolylineBearing,
  computeRemainingKmFromIndex,
  findClosestPolylinePoint,
  haversineMeters,
} from './utils/geo';
import {
  deleteAuthorizedRoute,
  deleteTripRecord,
  deleteTruckProfile,
  fetchAuthorizedRoutes,
  fetchCompanyDrivers,
  fetchRoadReports,
  fetchTripHistory,
  fetchTruckProfiles,
  finishTripRecord,
  getCurrentUserProfile,
  insertRoadReport,
  onAuthSessionChange,
  readActiveTripSession,
  resolveRoadReport,
  saveActiveTripSession,
  saveAuthorizedRoute,
  signOutUser,
  startTripRecord,
  subscribeToAuthorizedRoutes,
  subscribeToRoadReports,
  updateAuthorizedRouteStatus,
  updateUserProfile,
  upsertTruckProfile,
} from './lib/supabase';
import { reverseGeocodeHere } from './services/hereApi';
import { AuthScreen } from './components/AuthScreen';
import { TruckSelector } from './components/TruckSelector';
import { MapView } from './components/MapView';
import { FinishTripPayload, NavigationOverlay } from './components/NavigationOverlay';
import { TripHistoryView } from './components/TripHistoryView';
import { OfflineIndicator } from './components/PWAInstallButton';

const ROUTE_LOADED_VOICE_MESSAGE =
  'Ruta cargada. Verifique dimensiones de su unidad y restricciones de peso antes de iniciar';

const GUEST_PROFILE: UserProfile = {
  id: 'guest-local',
  email: '',
  fullName: 'Operador Invitado',
  role: 'operador',
  companyName: 'Independiente',
  economicNumber: '',
  licenseType: 'Federal Tipo B',
  isGuest: true,
};

const SPLASH_LOGO_URL = 'https://daloocomercializadora.com.mx/rutapesadalogo.png';

export default function App() {
  const [view, setView] = useState<AppView>('auth');
  const [previousView, setPreviousView] = useState<'select' | 'map'>('select');
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [isPasswordRecoveryMode, setIsPasswordRecoveryMode] = useState<boolean>(false);
  const isPasswordRecoveryRef = useRef<boolean>(false);
  const [showSplash, setShowSplash] = useState<boolean>(true);

  useEffect(() => {
    const timer = setTimeout(() => setShowSplash(false), 1200);
    return () => clearTimeout(timer);
  }, []);

  const activeUser = currentUser || GUEST_PROFILE;

  // Perfiles de camión sincronizados con Supabase (`truck_profiles`) y respaldo local
  const [trucks, setTrucks] = useState<TruckProfile[]>(predefinedTrucks);
  const [selectedTruck, setSelectedTruck] = useState<TruckProfile>(predefinedTrucks[1]);
  const editSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Geolocalización real del operador + punto ancla para no recalcular HERE por ruido GPS (<150m)
  const [gpsCoords, setGpsCoords] = useState<LatLng>(DEFAULT_ORIGIN);
  const [gpsRouteAnchor, setGpsRouteAnchor] = useState<LatLng>(DEFAULT_ORIGIN);
  const hasRealGpsAnchorRef = useRef<boolean>(false);
  const [gpsSource, setGpsSource] = useState<'gps' | 'simulated'>('simulated');
  const [gpsPlaceLabel, setGpsPlaceLabel] = useState<string | null>(null);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const lastGeocodedRef = useRef<string>('');

  // Inicia en "Mi ubicación GPS actual" sin destino predeterminado hasta que el usuario asigne su viaje
  const [selectedOrigin, setSelectedOrigin] = useState<OriginOption>(MEXICAN_ORIGINS[0]);
  const [selectedDestination, setSelectedDestination] = useState<DestinationOption | null>(null);
  const [routingMode, setRoutingMode] = useState<RoutingMode>(hasHereApiKey ? 'here' : 'demo');
  const [avoidTolls, setAvoidTolls] = useState<boolean>(false);
  const [isCalculatingRoute, setIsCalculatingRoute] = useState<boolean>(false);
  const pendingVoiceAnnounceRef = useRef<boolean>(false);
  const resumeRequestIdRef = useRef<number>(0);

  const activeOriginCoords: LatLng = selectedOrigin.isCurrentGps
    ? gpsCoords
    : selectedOrigin.coords;

  const routingOriginCoords: LatLng = selectedOrigin.isCurrentGps
    ? gpsRouteAnchor
    : selectedOrigin.coords;

  const activeOriginName =
    selectedOrigin.isCurrentGps && gpsPlaceLabel
      ? `Mi ubicación · ${gpsPlaceLabel}`
      : selectedOrigin.name;

  // Rutas alternas y ruta seleccionada (vacías hasta que el usuario asigne un destino)
  const [routes, setRoutes] = useState<RouteResult[]>([]);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState<number>(0);
  const route: RouteResult | null = routes[selectedRouteIndex] || routes[0] || null;

  // Reportes en carretera (`road_reports`), rutas autorizadas (`authorized_routes`) e historial (`trip_history`)
  const [incidents, setIncidents] = useState<IncidentReport[]>([]);
  const [authorizedRoutes, setAuthorizedRoutes] = useState<AuthorizedRoute[]>([]);
  const [companyDrivers, setCompanyDrivers] = useState<UserProfile[]>([]);
  const [tripHistory, setTripHistory] = useState<TripRecord[]>([]);
  const [activeTrip, setActiveTrip] = useState<TripRecord | null>(null);

  // Estado de navegación activa
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [maneuverStepIndex, setManeuverStepIndex] = useState<number>(0);
  const [truckProgressIndex, setTruckProgressIndex] = useState<number>(0);
  const [speedKmh, setSpeedKmh] = useState<number>(82);
  const [hasRealSpeed, setHasRealSpeed] = useState<boolean>(false);
  const [gpsHeadingDeg, setGpsHeadingDeg] = useState<number | null>(null);
  const [gpsAccuracyMeters, setGpsAccuracyMeters] = useState<number | null>(null);
  const prevGpsForHeadingRef = useRef<LatLng | null>(null);
  const [isOffRoute, setIsOffRoute] = useState<boolean>(false);
  const [hasArrivedDestination, setHasArrivedDestination] = useState<boolean>(false);
  const [proximityAlert, setProximityAlert] = useState<string | null>(null);

  // Control de anuncios únicos y recálculo automático por desvío
  const announcedManeuverIdsRef = useRef<Set<string>>(new Set());
  const announcedProximityIdsRef = useRef<Set<string>>(new Set());
  const offRouteAnnouncedRef = useRef<boolean>(false);
  const offRouteStreakRef = useRef<number>(0);
  const lastAutoRecalcAtRef = useRef<number>(0);
  const isRecalculatingRef = useRef<boolean>(false);
  const recalcAbortRef = useRef<AbortController | null>(null);
  const arrivalAnnouncedRef = useRef<boolean>(false);
  const arrivalStreakRef = useRef<number>(0);
  const proximityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 1. Verificar sesión de usuario al iniciar (Supabase Auth o respaldo local)
  useEffect(() => {
    let active = true;
    const hasRecoveryUrlHash =
      typeof window !== 'undefined' && window.location.hash.includes('type=recovery');

    if (hasRecoveryUrlHash) {
      isPasswordRecoveryRef.current = true;
      setIsPasswordRecoveryMode(true);
    }

    getCurrentUserProfile().then((profile) => {
      if (!active) return;
      if (isPasswordRecoveryRef.current) {
        if (profile) setCurrentUser(profile);
        setView('auth');
      } else if (profile) {
        setCurrentUser(profile);
        setView('select');
      } else {
        setView('auth');
      }
      setIsAuthChecking(false);
    });

    const unsubAuth = onAuthSessionChange((profile, event) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        if (profile) setCurrentUser(profile);
        isPasswordRecoveryRef.current = true;
        setIsPasswordRecoveryMode(true);
        setView('auth');
        return;
      }
      if (profile) {
        setCurrentUser(profile);
        setView((prev) => (prev === 'auth' && !isPasswordRecoveryRef.current ? 'select' : prev));
      }
    });

    return () => {
      active = false;
      unsubAuth();
    };
  }, []);

  // 2. Cargar datos de flotilla, reportes, operadores e historial para el usuario activo
  useEffect(() => {
    if (isAuthChecking || !currentUser) return;
    let active = true;

    Promise.all([
      fetchTruckProfiles(currentUser),
      fetchRoadReports(),
      fetchAuthorizedRoutes(),
      fetchTripHistory(currentUser),
      currentUser.role === 'admin_flotilla' && !currentUser.isGuest
        ? fetchCompanyDrivers(currentUser)
        : Promise.resolve([]),
    ]).then(([truckData, loadedReports, loadedRoutes, loadedTrips, loadedDrivers]) => {
      if (!active) return;
      setTrucks(truckData.trucks);
      setSelectedTruck(truckData.selectedTruck);
      setIncidents(loadedReports);
      setAuthorizedRoutes(loadedRoutes);
      setTripHistory(loadedTrips);
      setCompanyDrivers(loadedDrivers);

      // Restaurar viaje en curso persistido (o el último viaje en_curso sin cerrar)
      const persisted = readActiveTripSession();
      const validPersisted =
        persisted &&
        persisted.status === 'en_curso' &&
        (currentUser.isGuest || persisted.userId === currentUser.id)
          ? persisted
          : null;
      const ongoingFromHistory = loadedTrips.find((t) => t.status === 'en_curso') || null;
      const recovered = validPersisted || ongoingFromHistory;
      if (recovered) {
        setActiveTrip((prev) => prev || recovered);
      }
    });

    const unsubscribeReports = subscribeToRoadReports(
      (incomingReport) => {
        setIncidents((prev) => {
          if (prev.some((r) => r.id === incomingReport.id)) return prev;
          return [incomingReport, ...prev];
        });
      },
      (deletedId) => {
        setIncidents((prev) => prev.filter((r) => r.id !== deletedId));
      }
    );

    const unsubscribeRoutes = subscribeToAuthorizedRoutes(
      (incomingRoute) => {
        const belongsToUserOrCompany =
          !incomingRoute.companyName ||
          incomingRoute.userId === currentUser.id ||
          (currentUser.companyName &&
            currentUser.companyName !== 'Independiente' &&
            incomingRoute.companyName === currentUser.companyName);
        if (!belongsToUserOrCompany) return;

        setAuthorizedRoutes((prev) => {
          const exists = prev.some((r) => r.id === incomingRoute.id);
          return exists
            ? prev.map((r) => (r.id === incomingRoute.id ? incomingRoute : r))
            : [incomingRoute, ...prev];
        });
      },
      (deletedId) => {
        setAuthorizedRoutes((prev) => prev.filter((r) => r.id !== deletedId));
      }
    );

    return () => {
      active = false;
      unsubscribeReports();
      unsubscribeRoutes();
    };
  }, [currentUser, isAuthChecking]);

  useEffect(() => {
    return () => {
      if (editSaveTimerRef.current) clearTimeout(editSaveTimerRef.current);
      if (proximityTimerRef.current) clearTimeout(proximityTimerRef.current);
      recalcAbortRef.current?.abort();
    };
  }, []);

  const applyGpsPosition = useCallback((pos: GeolocationPosition) => {
    const nextCoords: LatLng = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
    };
    setGpsCoords(nextCoords);
    setGpsSource('gps');
    setGpsNotice(null);

    if (typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)) {
      setGpsAccuracyMeters(pos.coords.accuracy);
    }

    // Actualizar ancla de ruteo solo la primera vez o si el vehículo se movió >150m
    setGpsRouteAnchor((prevAnchor) => {
      if (!hasRealGpsAnchorRef.current) {
        hasRealGpsAnchorRef.current = true;
        return nextCoords;
      }
      if (haversineMeters(prevAnchor, nextCoords) > 150) {
        return nextCoords;
      }
      return prevAnchor;
    });

    const rawSpeedMs =
      typeof pos.coords.speed === 'number' && !Number.isNaN(pos.coords.speed) && pos.coords.speed >= 0
        ? pos.coords.speed
        : null;

    if (rawSpeedMs !== null) {
      setHasRealSpeed(true);
      setSpeedKmh(Math.round(rawSpeedMs * 3.6));
    }

    // Calcular rumbo real (heading GPS del dispositivo o rumbo geodésico entre 2 lecturas >= 7m)
    const prevHeadingPt = prevGpsForHeadingRef.current;
    const movedMeters = prevHeadingPt ? haversineMeters(prevHeadingPt, nextCoords) : 0;

    if (
      typeof pos.coords.heading === 'number' &&
      !Number.isNaN(pos.coords.heading) &&
      pos.coords.heading >= 0 &&
      ((rawSpeedMs !== null && rawSpeedMs >= 1.4) || movedMeters >= 6)
    ) {
      setGpsHeadingDeg(pos.coords.heading);
      prevGpsForHeadingRef.current = nextCoords;
    } else if (!prevHeadingPt) {
      prevGpsForHeadingRef.current = nextCoords;
    } else if (movedMeters >= 7) {
      setGpsHeadingDeg(computeBearingDegrees(prevHeadingPt, nextCoords));
      prevGpsForHeadingRef.current = nextCoords;
    }

    // Reverse geocoding con HERE solo cuando la posición cambia > ~500m
    const coarseKey = `${nextCoords.lat.toFixed(2)},${nextCoords.lng.toFixed(2)}`;
    if (lastGeocodedRef.current !== coarseKey) {
      lastGeocodedRef.current = coarseKey;
      void reverseGeocodeHere(nextCoords).then((label) => {
        if (label) setGpsPlaceLabel(label);
      });
    }
  }, []);

  const handleGpsError = useCallback((err: GeolocationPositionError) => {
    setGpsSource('simulated');
    if (err.code === err.PERMISSION_DENIED) {
      setGpsNotice(
        'Permiso de ubicación bloqueado. Actívalo en el navegador o abre la app en una pestaña propia para usar tu GPS real.'
      );
    } else if (err.code === err.TIMEOUT) {
      setGpsNotice('No se obtuvo señal GPS a tiempo. Toca el botón de ubicación para reintentar.');
    } else {
      setGpsNotice('Ubicación GPS no disponible en este dispositivo; usando ubicación de respaldo.');
    }
  }, []);

  // Geolocalización inicial y manual (al tocar botón recentrar)
  const requestGeolocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsCoords(DEFAULT_ORIGIN);
      setGpsSource('simulated');
      setGpsNotice('Este navegador no soporta geolocalización.');
      return;
    }

    navigator.geolocation.getCurrentPosition(applyGpsPosition, handleGpsError, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 15000,
    });
  }, [applyGpsPosition, handleGpsError]);

  // Seguimiento GPS continuo con watchPosition
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;

    const watchId = navigator.geolocation.watchPosition(applyGpsPosition, handleGpsError, {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 5000,
    });

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [applyGpsPosition, handleGpsError]);

  // Fuente única de cálculo de rutas (solo calcula cuando el usuario ya asignó un destino)
  useEffect(() => {
    if (view !== 'map') return;

    if (!selectedDestination) {
      setRoutes([]);
      setSelectedRouteIndex(0);
      setIsCalculatingRoute(false);
      return;
    }

    const controller = new AbortController();
    let isCurrent = true;

    const runRouteCalculation = async () => {
      setIsCalculatingRoute(true);
      try {
        const calculatedList = await computeTruckRoutes(
          routingOriginCoords,
          selectedDestination,
          selectedTruck,
          routingMode,
          activeOriginName,
          { avoidTolls, signal: controller.signal }
        );

        if (!isCurrent) return;
        setRoutes(calculatedList);
        setSelectedRouteIndex(0);
        setIsCalculatingRoute(false);

        if (pendingVoiceAnnounceRef.current) {
          pendingVoiceAnnounceRef.current = false;
          const primary = calculatedList[0];
          if (voiceEnabled && primary) {
            if (primary.safe) {
              speakSpanish(ROUTE_LOADED_VOICE_MESSAGE, true);
            } else if (primary.alertMessage) {
              speakSpanish(primary.alertMessage, true);
            }
          }
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        if (isCurrent) setIsCalculatingRoute(false);
      }
    };

    void runRouteCalculation();

    return () => {
      isCurrent = false;
      controller.abort();
    };
  }, [
    view,
    routingOriginCoords.lat,
    routingOriginCoords.lng,
    selectedOrigin.id,
    selectedDestination?.id,
    selectedDestination?.coords.lat,
    selectedDestination?.coords.lng,
    selectedTruck.id,
    selectedTruck.height,
    selectedTruck.width,
    selectedTruck.length,
    selectedTruck.weight,
    selectedTruck.axles,
    selectedTruck.hazmat,
    routingMode,
    avoidTolls,
  ]);

  const handleRecalculateFromGps = useCallback(
    async (isAutomatic = false) => {
      if (!selectedDestination || isRecalculatingRef.current) return;
      isRecalculatingRef.current = true;
      lastAutoRecalcAtRef.current = Date.now();
      recalcAbortRef.current?.abort();
      const controller = new AbortController();
      recalcAbortRef.current = controller;

      setGpsRouteAnchor(gpsCoords);
      setIsCalculatingRoute(true);

      if (isAutomatic && voiceEnabled && !offRouteAnnouncedRef.current) {
        offRouteAnnouncedRef.current = true;
        speakSpanish('Desvío detectado. Recalculando ruta automáticamente.', true);
      }

      try {
        const recalculated = await computeTruckRoutes(
          gpsCoords,
          selectedDestination,
          selectedTruck,
          routingMode,
          activeOriginName,
          { avoidTolls, signal: controller.signal }
        );
        if (controller.signal.aborted) return;

        setRoutes(recalculated);
        setSelectedRouteIndex(0);
        setTruckProgressIndex(0);
        setManeuverStepIndex(0);
        setIsOffRoute(false);
        setHasArrivedDestination(false);
        offRouteStreakRef.current = 0;
        offRouteAnnouncedRef.current = false;
        arrivalStreakRef.current = 0;
        arrivalAnnouncedRef.current = false;
        announcedManeuverIdsRef.current.clear();

        if (voiceEnabled) {
          const primary = recalculated[0];
          if (primary && !primary.safe && primary.alertMessage) {
            speakSpanish(`Ruta recalculada. Atención: ${primary.alertMessage}`, true);
          } else {
            speakSpanish('Ruta recalculada desde su ubicación actual.', true);
          }
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
      } finally {
        isRecalculatingRef.current = false;
        setIsCalculatingRoute(false);
      }
    },
    [
      gpsCoords,
      selectedDestination,
      selectedTruck,
      routingMode,
      activeOriginName,
      avoidTolls,
      voiceEnabled,
    ]
  );

  // Navegación GPS real: avance automático, cambio de maniobra, desvío y recálculo automático, llegada precisa (<=45m) y alertas de proximidad (<1km)
  useEffect(() => {
    if (view !== 'navigate' || gpsSource !== 'gps' || !route || !route.polyline.length) return;

    const { index: closestIdx, distanceMeters } = findClosestPolylinePoint(
      gpsCoords,
      route.polyline
    );

    // 0) Detección precisa de llegada al destino (radio estricto 25–45 m + distancia restante sobre ruta <= 60 m + 2 lecturas confirmadas)
    const polylineEnd = route.polyline[route.polyline.length - 1];
    const distToDestPin = haversineMeters(gpsCoords, route.destination.coords);
    const distToRouteEnd = polylineEnd
      ? haversineMeters(gpsCoords, { lat: polylineEnd[0], lng: polylineEnd[1] })
      : distToDestPin;
    const directDistToDest = Math.min(distToDestPin, distToRouteEnd);
    const remainingRoadMeters = computeRemainingKmFromIndex(route.polyline, closestIdx) * 1000;
    const arrivalRadiusM = Math.min(45, Math.max(25, (gpsAccuracyMeters ?? 15) * 1.15));
    const hasReliableAccuracy = gpsAccuracyMeters === null || gpsAccuracyMeters <= 60;
    const isSlowOrAtPin = !hasRealSpeed || speedKmh <= 25 || directDistToDest <= 20;

    if (
      hasReliableAccuracy &&
      directDistToDest <= arrivalRadiusM &&
      remainingRoadMeters <= 60 &&
      isSlowOrAtPin
    ) {
      arrivalStreakRef.current += 1;
      if (arrivalStreakRef.current >= 2 && !arrivalAnnouncedRef.current) {
        arrivalAnnouncedRef.current = true;
        setHasArrivedDestination(true);
        if (voiceEnabled) {
          speakSpanish('Has llegado a tu destino.', true);
        }
      }
    } else {
      arrivalStreakRef.current = 0;
      if (directDistToDest > Math.max(85, arrivalRadiusM * 2) && arrivalAnnouncedRef.current) {
        arrivalAnnouncedRef.current = false;
        setHasArrivedDestination(false);
      }
    }

    // 1) Detección exacta de desvío sobre segmento + recálculo automático (estilo Google Maps)
    const offRouteThresholdM = Math.max(75, Math.min(140, (gpsAccuracyMeters ?? 25) * 1.6));
    const AUTO_RECALC_COOLDOWN_MS = 12000;

    if (distanceMeters > offRouteThresholdM) {
      setIsOffRoute(true);
      offRouteStreakRef.current += 1;

      const now = Date.now();
      const cooldownElapsed = now - lastAutoRecalcAtRef.current >= AUTO_RECALC_COOLDOWN_MS;
      const shouldAutoRecalc =
        !isRecalculatingRef.current &&
        cooldownElapsed &&
        (offRouteStreakRef.current >= 2 || distanceMeters > offRouteThresholdM * 1.5);

      if (shouldAutoRecalc) {
        void handleRecalculateFromGps(true);
      } else if (!offRouteAnnouncedRef.current && !isRecalculatingRef.current) {
        offRouteAnnouncedRef.current = true;
        if (voiceEnabled) {
          speakSpanish('Desvío detectado. Recalculando ruta automáticamente.', true);
        }
      }
    } else {
      setIsOffRoute(false);
      offRouteStreakRef.current = 0;
      offRouteAnnouncedRef.current = false;
      setTruckProgressIndex(closestIdx);

      // 2) Auto-avance de maniobra y aviso de voz ~350m antes
      if (route.maneuvers.length > 0) {
        let nextStepIdx = route.maneuvers.length - 1;
        for (let i = 0; i < route.maneuvers.length; i++) {
          const offset =
            typeof route.maneuvers[i].polylineOffset === 'number'
              ? route.maneuvers[i].polylineOffset!
              : Math.round(
                  (i / Math.max(1, route.maneuvers.length - 1)) * (route.polyline.length - 1)
                );
          if (offset >= closestIdx) {
            nextStepIdx = i;
            break;
          }
        }
        setManeuverStepIndex(nextStepIdx);

        const upcoming = route.maneuvers[nextStepIdx];
        if (upcoming && !announcedManeuverIdsRef.current.has(upcoming.id)) {
          const targetOffset =
            typeof upcoming.polylineOffset === 'number'
              ? Math.min(upcoming.polylineOffset, route.polyline.length - 1)
              : Math.min(
                  route.polyline.length - 1,
                  Math.round(
                    (nextStepIdx / Math.max(1, route.maneuvers.length - 1)) *
                      (route.polyline.length - 1)
                  )
                );
          const targetPt = route.polyline[targetOffset];
          const distToManeuver = haversineMeters(gpsCoords, {
            lat: targetPt[0],
            lng: targetPt[1],
          });
          if (distToManeuver <= 350) {
            announcedManeuverIdsRef.current.add(upcoming.id);
            if (voiceEnabled) {
              speakSpanish(upcoming.instruction, true);
            }
          }
        }
      }
    }

    // 3) Alertas de proximidad (< 1,000 m) para reportes comunitarios y casetas
    const triggerProximity = (id: string, bannerText: string, voiceText: string) => {
      if (announcedProximityIdsRef.current.has(id)) return;
      announcedProximityIdsRef.current.add(id);
      setProximityAlert(bannerText);
      if (proximityTimerRef.current) clearTimeout(proximityTimerRef.current);
      proximityTimerRef.current = setTimeout(() => setProximityAlert(null), 6500);
      if (voiceEnabled) {
        speakSpanish(voiceText, true);
      }
    };

    for (const inc of incidents) {
      const dist = haversineMeters(gpsCoords, inc.coords);
      if (dist <= 1000) {
        const metersRounded = Math.max(50, Math.round(dist / 50) * 50);
        triggerProximity(
          `inc-${inc.id}`,
          `${inc.label} a ${metersRounded} m${inc.comment ? ` · ${inc.comment}` : ''}`,
          `Atención, a ${metersRounded} metros: ${inc.label}. ${inc.comment || ''}`
        );
        break;
      }
    }

    for (const toll of route.tollPoints) {
      const dist = haversineMeters(gpsCoords, toll.coords);
      if (dist <= 1000) {
        const metersRounded = Math.max(50, Math.round(dist / 50) * 50);
        triggerProximity(
          `toll-${toll.id}`,
          `Caseta próxima (${metersRounded} m): ${toll.name} · ~$${toll.estimatedCostMXN} MXN`,
          `Próxima plaza de cobro a ${metersRounded} metros: ${toll.name}.`
        );
        break;
      }
    }
  }, [
    view,
    gpsSource,
    gpsCoords,
    gpsAccuracyMeters,
    hasRealSpeed,
    speedKmh,
    route,
    incidents,
    voiceEnabled,
    handleRecalculateFromGps,
  ]);

  const announceRoute = useCallback(
    (isSafe: boolean, alertMsg?: string) => {
      if (!voiceEnabled) return;
      if (isSafe) {
        speakSpanish(ROUTE_LOADED_VOICE_MESSAGE, true);
      } else if (alertMsg) {
        speakSpanish(alertMsg, true);
      }
    },
    [voiceEnabled]
  );

  // Handlers de autenticación y perfil
  const handleAuthenticated = (user: UserProfile) => {
    setCurrentUser(user);
    setView('select');
  };

  const handleContinueAsGuest = () => {
    setCurrentUser(GUEST_PROFILE);
    setView('select');
  };

  const handleSignOut = async () => {
    await signOutUser();
    saveActiveTripSession(null);
    isPasswordRecoveryRef.current = false;
    setCurrentUser(null);
    setActiveTrip(null);
    setSelectedDestination(null);
    setRoutes([]);
    setSelectedRouteIndex(0);
    setTrucks(predefinedTrucks);
    setSelectedTruck(predefinedTrucks[1]);
    setTripHistory([]);
    setAuthorizedRoutes([]);
    setCompanyDrivers([]);
    setIsPasswordRecoveryMode(false);
    setView('auth');
  };

  const handleUpdateProfile = async (updates: Partial<UserProfile>) => {
    if (!currentUser || currentUser.isGuest) return;
    const saved = await updateUserProfile({ ...updates, id: currentUser.id });
    if (saved) {
      setCurrentUser(saved);
    }
  };

  const handleOpenHistory = (from: 'select' | 'map') => {
    setPreviousView(from);
    setView('history');
  };

  // Al seleccionar una unidad: guardar selección en Supabase (`truck_profiles` + `profiles.default_truck_id`)
  const handleSelectPreset = (truck: TruckProfile) => {
    const chosen = { ...truck };
    setSelectedTruck(chosen);
    void upsertTruckProfile(chosen, true, activeUser);
  };

  // Al editar medidas de una unidad: actualizar lista y guardar en Supabase con debounce
  const handleUpdateField = (
    field: keyof Pick<TruckProfile, 'height' | 'width' | 'length' | 'weight' | 'axles'>,
    value: number
  ) => {
    setSelectedTruck((prev) => {
      const updated = { ...prev, [field]: value };
      setTrucks((list) => list.map((t) => (t.id === updated.id ? updated : t)));

      if (editSaveTimerRef.current) {
        clearTimeout(editSaveTimerRef.current);
      }
      editSaveTimerRef.current = setTimeout(() => {
        void upsertTruckProfile(updated, true, activeUser);
      }, 450);

      return updated;
    });
  };

  // Activar/desactivar Carga Peligrosa (HAZMAT) en el perfil activo
  const handleToggleHazmat = (enabled: boolean) => {
    setSelectedTruck((prev) => {
      const updated = { ...prev, hazmat: enabled };
      setTrucks((list) => list.map((t) => (t.id === updated.id ? updated : t)));
      void upsertTruckProfile(updated, true, activeUser);
      return updated;
    });
  };

  // Crear nueva unidad personalizada en Supabase (`truck_profiles`)
  const handleSaveCustomTruck = async (name: string) => {
    const created: TruckProfile = {
      ...selectedTruck,
      id: `custom-${Date.now()}`,
      name,
      shortName: name,
      companyName: activeUser.companyName || 'Mi Flotilla',
      userId: activeUser.isGuest ? undefined : activeUser.id,
      isCustom: true,
    };
    const saved = await upsertTruckProfile(created, true, activeUser);
    setTrucks((prev) => [...prev, saved]);
    setSelectedTruck(saved);
  };

  // Eliminar una unidad personalizada de la flotilla
  const handleDeleteCustomTruck = async (truckId: string) => {
    await deleteTruckProfile(truckId, activeUser);
    setTrucks((prev) => {
      const remaining = prev.filter((t) => t.id !== truckId);
      if (selectedTruck.id === truckId) {
        const fallback = remaining[1] || remaining[0] || predefinedTrucks[1];
        setSelectedTruck(fallback);
        void upsertTruckProfile(fallback, true, activeUser);
      }
      return remaining;
    });
  };

  const handleConfirmUnit = () => {
    void upsertTruckProfile(selectedTruck, true, activeUser);
    pendingVoiceAnnounceRef.current = Boolean(selectedDestination);
    setView('map');
  };

  const handleSelectOrigin = (orig: OriginOption) => {
    setSelectedOrigin(orig);
    if (orig.isCurrentGps) {
      setGpsRouteAnchor(gpsCoords);
    }
  };

  const handleSelectDestination = (dest: DestinationOption | null) => {
    pendingVoiceAnnounceRef.current = Boolean(dest);
    setSelectedDestination(dest);
    if (!dest) {
      setRoutes([]);
      setSelectedRouteIndex(0);
    }
  };

  const handleToggleAvoidTolls = () => {
    setAvoidTolls((prev) => !prev);
  };

  const handleLaunchAuthorizedRoute = (authRoute: AuthorizedRoute) => {
    const foundTruck = trucks.find((t) => t.id === authRoute.assignedTruckId) || selectedTruck;

    const foundOrigin: OriginOption =
      MEXICAN_ORIGINS.find((o) => o.id === authRoute.originId) ||
      (authRoute.originCoords
        ? {
            id: authRoute.originId,
            name: authRoute.originName || authRoute.title.split(' → ')[0] || 'Origen asignado',
            region: 'Ruta Autorizada · Flotilla',
            coords: authRoute.originCoords,
          }
        : MEXICAN_ORIGINS[0]);

    const foundDest: DestinationOption =
      MEXICAN_DESTINATIONS.find((d) => d.id === authRoute.destinationId) ||
      (authRoute.destinationCoords
        ? {
            id: authRoute.destinationId,
            name:
              authRoute.destinationName ||
              authRoute.title.split(' → ')[1] ||
              'Destino asignado',
            region: 'Ruta Autorizada · Flotilla',
            highwayCode: authRoute.destinationRequiresUrbanCDMX
              ? 'Zona Urbana CDMX · Autorizada'
              : 'Corredor Autorizado · HERE',
            coords: authRoute.destinationCoords,
            requiresUrbanCDMX: Boolean(authRoute.destinationRequiresUrbanCDMX),
            roadClassification: authRoute.destinationRequiresUrbanCDMX ? 'URBANA' : 'ET',
            description: authRoute.notes || authRoute.title,
          }
        : MEXICAN_DESTINATIONS[0]);

    setSelectedTruck(foundTruck);
    void upsertTruckProfile(foundTruck, true, activeUser);
    setSelectedOrigin(foundOrigin);
    setSelectedDestination(foundDest);
    pendingVoiceAnnounceRef.current = true;
    setView('map');
  };

  const handleAuthorizeCurrentRoute = async (driverName: string) => {
    if (!selectedDestination || !route) return;
    const newAuthRoute: AuthorizedRoute = {
      id: `auth-${Date.now()}`,
      code: `RT-${Math.floor(100 + Math.random() * 899)}`,
      title: `${activeOriginName.split(' (')[0]} → ${selectedDestination.name.split(' (')[0]}`,
      originId: selectedOrigin.id,
      originName: activeOriginName,
      originCoords: activeOriginCoords,
      destinationId: selectedDestination.id,
      destinationName: selectedDestination.name,
      destinationCoords: selectedDestination.coords,
      destinationRequiresUrbanCDMX: selectedDestination.requiresUrbanCDMX,
      assignedTruckId: selectedTruck.id,
      assignedDriver: driverName,
      companyName: activeUser.companyName,
      notes: `${selectedTruck.shortName} · ${route.highwaySummary}`,
      status: 'Activa',
    };
    const saved = await saveAuthorizedRoute(newAuthRoute, activeUser);
    setAuthorizedRoutes((prev) => {
      const exists = prev.some((r) => r.id === saved.id);
      return exists ? prev.map((r) => (r.id === saved.id ? saved : r)) : [saved, ...prev];
    });
  };

  const handleToggleAuthorizedRouteStatus = async (
    routeId: string,
    nextStatus: AuthorizedRoute['status']
  ) => {
    setAuthorizedRoutes((prev) =>
      prev.map((r) => (r.id === routeId ? { ...r, status: nextStatus } : r))
    );
    await updateAuthorizedRouteStatus(routeId, nextStatus);
  };

  const handleDeleteAuthorizedRoute = async (routeId: string) => {
    setAuthorizedRoutes((prev) => prev.filter((r) => r.id !== routeId));
    await deleteAuthorizedRoute(routeId);
  };

  // Iniciar navegación + abrir registro automático de viaje en `trip_history`
  const handleStartNavigation = async (checklist?: PreTripChecklist) => {
    if (!selectedDestination || !route || !route.safe) return;

    announcedManeuverIdsRef.current.clear();
    announcedProximityIdsRef.current.clear();
    offRouteAnnouncedRef.current = false;
    offRouteStreakRef.current = 0;
    lastAutoRecalcAtRef.current = 0;
    arrivalAnnouncedRef.current = false;
    arrivalStreakRef.current = 0;
    setIsOffRoute(false);
    setHasArrivedDestination(false);
    setProximityAlert(null);
    setManeuverStepIndex(0);
    setTruckProgressIndex(0);
    if (!hasRealSpeed) {
      setSpeedKmh(selectedTruck.weight > 50 ? 74 : 82);
    }

    const checklistDone = Boolean(
      checklist &&
        checklist.brakesAirOk &&
        checklist.lightsTiresOk &&
        checklist.heightVerified &&
        checklist.cartaPorteReady
    );

    const newTrip: TripRecord = {
      id: `trip-${Date.now()}`,
      userId: activeUser.id,
      driverName: activeUser.fullName,
      companyName: activeUser.companyName || 'Independiente',
      economicNumber: activeUser.economicNumber || '',
      originId: selectedOrigin.id,
      originName: activeOriginName,
      originCoords: activeOriginCoords,
      destinationId: selectedDestination.id,
      destinationName: selectedDestination.name,
      destinationCoords: selectedDestination.coords,
      destinationRequiresUrbanCDMX: selectedDestination.requiresUrbanCDMX,
      truckId: selectedTruck.id,
      truckName: selectedTruck.name,
      truckHeight: selectedTruck.height,
      truckWeight: selectedTruck.weight,
      truckAxles: selectedTruck.axles,
      isHazmat: Boolean(selectedTruck.hazmat),
      avoidTolls,
      plannedDistanceKm: route.distanceKm,
      actualDistanceKm: 0,
      plannedDurationMinutes: route.durationMinutes,
      actualDurationMinutes: 0,
      estimatedTollsMXN: route.estimatedTollsMXN,
      actualTollsMXN: route.estimatedTollsMXN,
      dieselCostMXN: 0,
      otherExpensesMXN: 0,
      status: 'en_curso',
      notes: '',
      checklistCompleted: checklistDone,
      checklist,
      startedAt: new Date().toISOString(),
    };

    setActiveTrip(newTrip);
    saveActiveTripSession(newTrip);
    setTripHistory((prev) => [newTrip, ...prev]);
    void startTripRecord(newTrip, activeUser);

    setView('navigate');
    if (voiceEnabled && route.maneuvers[0]) {
      announcedManeuverIdsRef.current.add(route.maneuvers[0].id);
      speakSpanish(
        `Iniciando navegación hacia ${route.destination.name}. ${route.maneuvers[0].instruction}.`,
        true
      );
    }
  };

  // Cálculo real de km y minutos restantes según polilínea recorrida
  const activePolyline = route?.polyline || [];
  const activeManeuvers = route?.maneuvers || [];

  const totalPolylineKm = useMemo(
    () => computeRemainingKmFromIndex(activePolyline, 0),
    [activePolyline]
  );

  const rawRemainingKm = useMemo(
    () => computeRemainingKmFromIndex(activePolyline, truckProgressIndex),
    [activePolyline, truckProgressIndex]
  );

  const remainingFraction =
    totalPolylineKm > 0.1
      ? Math.min(1, Math.max(0, rawRemainingKm / totalPolylineKm))
      : activePolyline.length > 1
        ? 1 - truckProgressIndex / (activePolyline.length - 1)
        : 1;

  const remainingKm = Math.max(
    0,
    totalPolylineKm > 0.5
      ? Math.round(rawRemainingKm)
      : Math.round((route?.distanceKm ?? 0) * remainingFraction)
  );

  const remainingMinutes = Math.max(
    1,
    Math.round((route?.durationMinutes ?? 1) * remainingFraction)
  );

  // Distancia dinámica en metros hasta la siguiente maniobra activa
  const distanceToNextManeuverMeters = useMemo(() => {
    if (!activePolyline.length || !activeManeuvers.length) return null;
    const safeStepIdx = Math.min(maneuverStepIndex, activeManeuvers.length - 1);
    const currentStep = activeManeuvers[safeStepIdx];
    const targetIdx =
      typeof currentStep?.polylineOffset === 'number'
        ? Math.min(currentStep.polylineOffset, activePolyline.length - 1)
        : Math.min(
            activePolyline.length - 1,
            Math.round(
              (safeStepIdx / Math.max(1, activeManeuvers.length - 1)) * (activePolyline.length - 1)
            )
          );

    const targetPt = activePolyline[targetIdx];
    if (!targetPt) return null;

    if (targetIdx <= truckProgressIndex) {
      if (gpsSource === 'gps') {
        return Math.round(haversineMeters(gpsCoords, { lat: targetPt[0], lng: targetPt[1] }));
      }
      return Math.max(0, Math.round((currentStep.distanceKm || 0) * 1000));
    }

    let meters = 0;
    const startIdx = Math.max(0, Math.min(truckProgressIndex, activePolyline.length - 1));
    if (gpsSource === 'gps') {
      const startPt = activePolyline[startIdx];
      if (startPt) {
        meters += haversineMeters(gpsCoords, { lat: startPt[0], lng: startPt[1] });
      }
    }
    for (let i = startIdx; i < targetIdx; i++) {
      const a = activePolyline[i];
      const b = activePolyline[i + 1];
      if (a && b) {
        meters += haversineMeters({ lat: a[0], lng: a[1] }, { lat: b[0], lng: b[1] });
      }
    }
    return Math.round(meters);
  }, [activePolyline, activeManeuvers, maneuverStepIndex, truckProgressIndex, gpsSource, gpsCoords]);

  // Cerrar viaje y guardar gastos, duración real y notas en `trip_history`
  const handleFinishTrip = async (payload: FinishTripPayload) => {
    const nowIso = new Date().toISOString();
    const startedMs = activeTrip ? new Date(activeTrip.startedAt).getTime() : Date.now();
    const elapsedMinutes = Math.max(1, Math.round((Date.now() - startedMs) / 60000));
    const plannedKm = route?.distanceKm ?? activeTrip?.plannedDistanceKm ?? 0;
    const coveredKm =
      payload.status === 'completado'
        ? plannedKm
        : Math.max(1, Math.round(plannedKm - remainingKm));

    if (activeTrip) {
      const completedTrip: TripRecord = {
        ...activeTrip,
        status: payload.status,
        actualDistanceKm: coveredKm,
        actualDurationMinutes: elapsedMinutes,
        actualTollsMXN: payload.actualTollsMXN,
        dieselCostMXN: payload.dieselCostMXN,
        otherExpensesMXN: payload.otherExpensesMXN,
        notes: payload.notes,
        finishedAt: nowIso,
      };

      const saved = await finishTripRecord(completedTrip, activeUser);
      setTripHistory((prev) => {
        const exists = prev.some((t) => t.id === saved.id);
        return exists ? prev.map((t) => (t.id === saved.id ? saved : t)) : [saved, ...prev];
      });
    }

    setActiveTrip(null);
    saveActiveTripSession(null);
    setSelectedDestination(null);
    setRoutes([]);
    setSelectedRouteIndex(0);
    setHasArrivedDestination(false);
    setPreviousView('map');
    setView('history');

    if (voiceEnabled) {
      speakSpanish('Viaje guardado en tu bitácora.', true);
    }
  };

  // Reanudar un viaje "en_curso" después de recargar la app o volver desde historial/inicio
  const handleResumeOngoingTrip = async (trip: TripRecord) => {
    const foundTruck = trucks.find((t) => t.id === trip.truckId) || selectedTruck;
    const restoredOrigin: OriginOption =
      MEXICAN_ORIGINS.find((o) => o.id === trip.originId) || {
        id: trip.originId,
        name: trip.originName,
        region: 'Viaje en curso',
        coords: trip.originCoords,
      };
    const restoredDest: DestinationOption =
      MEXICAN_DESTINATIONS.find((d) => d.id === trip.destinationId) || {
        id: trip.destinationId,
        name: trip.destinationName,
        region: 'Viaje en curso',
        highwayCode: trip.destinationRequiresUrbanCDMX
          ? 'Zona Urbana CDMX · En curso'
          : 'Corredor Federal · En curso',
        coords: trip.destinationCoords,
        requiresUrbanCDMX: trip.destinationRequiresUrbanCDMX,
        roadClassification: trip.destinationRequiresUrbanCDMX ? 'URBANA' : 'ET',
        description: trip.destinationName,
      };

    setSelectedTruck(foundTruck);
    setSelectedOrigin(restoredOrigin);
    setSelectedDestination(restoredDest);
    setAvoidTolls(trip.avoidTolls);
    setActiveTrip(trip);
    saveActiveTripSession(trip);

    announcedManeuverIdsRef.current.clear();
    announcedProximityIdsRef.current.clear();
    offRouteAnnouncedRef.current = false;
    offRouteStreakRef.current = 0;
    lastAutoRecalcAtRef.current = 0;
    arrivalAnnouncedRef.current = false;
    arrivalStreakRef.current = 0;
    setIsOffRoute(false);
    setHasArrivedDestination(false);
    setManeuverStepIndex(0);
    setTruckProgressIndex(0);

    const startCoords = gpsSource === 'gps' ? gpsCoords : trip.originCoords;
    // Cargar inmediatamente la ruta del viaje reanudado para evitar mostrar una ruta previa mientras HERE responde
    const immediatePreview = simulatedRoutingAlternatives(
      startCoords,
      restoredDest,
      foundTruck,
      trip.originName,
      trip.avoidTolls
    );
    setRoutes(immediatePreview);
    setSelectedRouteIndex(0);

    const reqId = ++resumeRequestIdRef.current;
    setIsCalculatingRoute(true);
    setView('navigate');
    try {
      const recalculated = await computeTruckRoutes(
        startCoords,
        restoredDest,
        foundTruck,
        routingMode,
        trip.originName,
        { avoidTolls: trip.avoidTolls }
      );
      if (resumeRequestIdRef.current !== reqId) return;
      setRoutes(recalculated);
      setSelectedRouteIndex(0);
      if (voiceEnabled) {
        speakSpanish(`Reanudando viaje hacia ${restoredDest.name}.`, true);
      }
    } finally {
      if (resumeRequestIdRef.current === reqId) {
        setIsCalculatingRoute(false);
      }
    }
  };

  // Cerrar directamente un viaje "en_curso" huérfano desde la bitácora
  const handleCloseOngoingTrip = async (trip: TripRecord, payload: FinishTripPayload) => {
    const nowIso = new Date().toISOString();
    const startedMs = new Date(trip.startedAt).getTime();
    const elapsedMinutes = Math.max(1, Math.round((Date.now() - startedMs) / 60000));
    const completedTrip: TripRecord = {
      ...trip,
      status: payload.status,
      actualDistanceKm:
        payload.status === 'completado'
          ? trip.plannedDistanceKm
          : Math.max(1, trip.actualDistanceKm || Math.round(trip.plannedDistanceKm * 0.5)),
      actualDurationMinutes: elapsedMinutes,
      actualTollsMXN: payload.actualTollsMXN,
      dieselCostMXN: payload.dieselCostMXN,
      otherExpensesMXN: payload.otherExpensesMXN,
      notes: payload.notes,
      finishedAt: nowIso,
    };

    const saved = await finishTripRecord(completedTrip, activeUser);
    setTripHistory((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
    if (activeTrip?.id === trip.id) {
      setActiveTrip(null);
      saveActiveTripSession(null);
    }
  };

  // Repetir un viaje del historial con un toque
  const handleRepeatTrip = (trip: TripRecord) => {
    const foundTruck = trucks.find((t) => t.id === trip.truckId) || selectedTruck;
    const restoredOrigin: OriginOption =
      MEXICAN_ORIGINS.find((o) => o.id === trip.originId) || {
        id: trip.originId,
        name: trip.originName,
        region: 'Historial de viajes',
        coords: trip.originCoords,
      };

    const restoredDest: DestinationOption =
      MEXICAN_DESTINATIONS.find((d) => d.id === trip.destinationId) || {
        id: trip.destinationId,
        name: trip.destinationName,
        region: 'Historial de viajes',
        highwayCode: trip.destinationRequiresUrbanCDMX
          ? 'Zona Urbana CDMX · Historial'
          : 'Corredor Frecuente · HERE',
        coords: trip.destinationCoords,
        requiresUrbanCDMX: trip.destinationRequiresUrbanCDMX,
        roadClassification: trip.destinationRequiresUrbanCDMX ? 'URBANA' : 'ET',
        description: trip.destinationName,
      };

    setSelectedTruck(foundTruck);
    setSelectedOrigin(restoredOrigin);
    setSelectedDestination(restoredDest);
    setAvoidTolls(trip.avoidTolls);
    pendingVoiceAnnounceRef.current = true;
    setView('map');
  };

  const handleDeleteTrip = async (tripId: string) => {
    setTripHistory((prev) => prev.filter((t) => t.id !== tripId));
    if (activeTrip?.id === tripId) {
      setActiveTrip(null);
      saveActiveTripSession(null);
    }
    await deleteTripRecord(tripId);
  };

  // Rumbo activo para mantener el camino siempre vertical (Rumbo Arriba): GPS real en movimiento o rumbo de la polilínea
  const activeHeadingDeg = useMemo(() => {
    const polylineBearing = computePolylineBearing(activePolyline, truckProgressIndex, 80);
    if (gpsSource === 'gps' && gpsHeadingDeg !== null && (speedKmh >= 5 || isOffRoute)) {
      return gpsHeadingDeg;
    }
    if (polylineBearing !== null) return polylineBearing;
    return gpsHeadingDeg ?? 0;
  }, [activePolyline, truckProgressIndex, gpsSource, gpsHeadingDeg, speedKmh, isOffRoute]);

  const handleAdvanceStep = useCallback(() => {
    if (!route) return;
    if (route.maneuvers.length > 1) {
      setManeuverStepIndex((prevStep) => {
        const nextStep = (prevStep + 1) % route.maneuvers.length;
        const maneuver = route.maneuvers[nextStep];
        if (
          typeof maneuver?.polylineOffset === 'number' &&
          maneuver.polylineOffset < route.polyline.length
        ) {
          setTruckProgressIndex(maneuver.polylineOffset);
        } else {
          const scaledIdx = Math.min(
            route.polyline.length - 1,
            Math.round(
              (nextStep / Math.max(1, route.maneuvers.length - 1)) * (route.polyline.length - 1)
            )
          );
          setTruckProgressIndex(scaledIdx);
        }
        if (voiceEnabled && maneuver?.instruction) {
          speakSpanish(maneuver.instruction, true);
        }
        return nextStep;
      });
      return;
    }

    setTruckProgressIndex((prev) => {
      const next = prev + 1;
      if (next >= route.polyline.length) return 0;
      return next;
    });
  }, [route, voiceEnabled]);

  useEffect(() => {
    if (view !== 'navigate' || hasRealSpeed) return;
    const baseSpeed = selectedTruck.weight > 50 ? 74 : 82;
    const interval = setInterval(() => {
      setSpeedKmh(baseSpeed + Math.floor(Math.random() * 5) - 2);
    }, 2800);
    return () => clearInterval(interval);
  }, [view, selectedTruck.weight, hasRealSpeed]);

  // Al enviar un reporte vial: firmar con nombre/económico real del operador e insertar en Supabase
  const handleSubmitIncident = async (type: IncidentType, label: string, comment: string) => {
    const currentPoint =
      gpsSource === 'gps'
        ? ([gpsCoords.lat, gpsCoords.lng] as [number, number])
        : activePolyline[Math.min(truckProgressIndex, Math.max(0, activePolyline.length - 1))] || [
            activeOriginCoords.lat,
            activeOriginCoords.lng,
          ];

    const now = new Date();
    const timestamp = `${now.getHours().toString().padStart(2, '0')}:${now
      .getMinutes()
      .toString()
      .padStart(2, '0')}`;

    const reporterDisplay = activeUser.isGuest
      ? selectedTruck.shortName
      : `${activeUser.fullName}${activeUser.economicNumber ? ` (${activeUser.economicNumber})` : ''}`;

    const newIncident: IncidentReport = {
      id: `rep-${Date.now()}`,
      type,
      label,
      comment,
      coords: { lat: currentPoint[0], lng: currentPoint[1] },
      timestamp,
      reportedBy: reporterDisplay,
      userId: activeUser.isGuest ? undefined : activeUser.id,
    };

    const saved = await insertRoadReport(newIncident, activeUser);
    setIncidents((prev) => {
      if (prev.some((r) => r.id === saved.id)) return prev;
      return [saved, ...prev];
    });

    if (voiceEnabled) {
      speakSpanish(`Reporte de ${label} registrado en el mapa.`, true);
    }
  };

  // Marcar reporte comunitario como "Ya no está / Resuelto"
  const handleResolveIncident = async (incidentId: string) => {
    setIncidents((prev) => prev.filter((inc) => inc.id !== incidentId));
    await resolveRoadReport(incidentId);
  };

  const ongoingTrip = useMemo(
    () => activeTrip || tripHistory.find((t) => t.status === 'en_curso') || null,
    [activeTrip, tripHistory]
  );

  if (showSplash || isAuthChecking) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#0E1820] flex flex-col items-center justify-center px-6">
        <img
          src={SPLASH_LOGO_URL}
          alt="Ruta Pesada"
          className="w-32 sm:w-36 h-auto object-contain select-none"
        />
        <div className="mt-5 w-28 h-1 rounded-full bg-[#1A2C3A] overflow-hidden">
          <div className="h-full w-2/3 rounded-full bg-[#7ED21B] animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <>
      <OfflineIndicator />

      {view === 'auth' && (
        <AuthScreen
          isPasswordRecoveryMode={isPasswordRecoveryMode}
          onPasswordRecoveryComplete={() => {
            isPasswordRecoveryRef.current = false;
            setIsPasswordRecoveryMode(false);
            setView(currentUser ? 'select' : 'auth');
          }}
          onAuthenticated={handleAuthenticated}
          onContinueAsGuest={handleContinueAsGuest}
        />
      )}

      {view === 'select' && (
        <TruckSelector
          user={activeUser}
          trucks={trucks}
          selectedTruck={selectedTruck}
          authorizedRoutes={authorizedRoutes}
          tripsCount={tripHistory.length}
          ongoingTrip={ongoingTrip}
          onResumeOngoingTrip={handleResumeOngoingTrip}
          onSelectPreset={handleSelectPreset}
          onUpdateField={handleUpdateField}
          onToggleHazmat={handleToggleHazmat}
          onSaveCustomTruck={handleSaveCustomTruck}
          onDeleteCustomTruck={handleDeleteCustomTruck}
          onLaunchAuthorizedRoute={handleLaunchAuthorizedRoute}
          onOpenHistory={() => handleOpenHistory('select')}
          onOpenAuth={() => setView('auth')}
          onConfirm={handleConfirmUnit}
        />
      )}

      {view === 'map' && (
        <MapView
          user={activeUser}
          companyDrivers={companyDrivers}
          truck={selectedTruck}
          origin={activeOriginCoords}
          liveGpsCoords={gpsCoords}
          selectedOrigin={{ ...selectedOrigin, name: activeOriginName }}
          gpsSource={gpsSource}
          gpsNotice={gpsNotice}
          selectedDestination={selectedDestination}
          route={route}
          routes={routes}
          selectedRouteIndex={selectedRouteIndex}
          avoidTolls={avoidTolls}
          routingMode={routingMode}
          isCalculatingRoute={isCalculatingRoute}
          incidents={incidents}
          authorizedRoutes={authorizedRoutes}
          voiceEnabled={voiceEnabled}
          onChangeRoutingMode={setRoutingMode}
          onToggleAvoidTolls={handleToggleAvoidTolls}
          onSelectRouteIndex={setSelectedRouteIndex}
          onSelectOrigin={handleSelectOrigin}
          onSelectDestination={handleSelectDestination}
          onLaunchAuthorizedRoute={handleLaunchAuthorizedRoute}
          onAuthorizeCurrentRoute={handleAuthorizeCurrentRoute}
          onToggleAuthorizedRouteStatus={handleToggleAuthorizedRouteStatus}
          onDeleteAuthorizedRoute={handleDeleteAuthorizedRoute}
          onResolveIncident={handleResolveIncident}
          onOpenHistory={() => handleOpenHistory('map')}
          onToggleVoice={() => setVoiceEnabled((v) => !v)}
          onReplayVoice={() => {
            if (route) announceRoute(route.safe, route.alertMessage);
          }}
          onBackToUnit={() => setView('select')}
          onStartNavigation={handleStartNavigation}
          onRecenterGps={requestGeolocation}
        />
      )}

      {view === 'navigate' && route && (
        <NavigationOverlay
          origin={activeOriginCoords}
          liveGpsCoords={gpsCoords}
          gpsSource={gpsSource}
          route={route}
          incidents={incidents}
          truckProgressIndex={truckProgressIndex}
          maneuverStepIndex={maneuverStepIndex}
          headingDeg={activeHeadingDeg}
          speedKmh={speedKmh}
          remainingKm={remainingKm}
          remainingMinutes={remainingMinutes}
          voiceEnabled={voiceEnabled}
          isOffRoute={isOffRoute}
          isRecalculating={isCalculatingRoute}
          distanceToNextManeuverMeters={distanceToNextManeuverMeters}
          proximityAlert={proximityAlert}
          tripStartedAt={activeTrip?.startedAt ?? null}
          hasArrivedDestination={hasArrivedDestination}
          onToggleVoice={() => setVoiceEnabled((v) => !v)}
          onAdvanceStep={handleAdvanceStep}
          onRecalculateFromGps={() => void handleRecalculateFromGps(false)}
          onRecenterGps={requestGeolocation}
          onFinishTrip={handleFinishTrip}
          onSubmitIncident={handleSubmitIncident}
        />
      )}

      {view === 'history' && (
        <TripHistoryView
          user={activeUser}
          trips={tripHistory}
          onBack={() => setView(previousView)}
          onRepeatTrip={handleRepeatTrip}
          onResumeTrip={handleResumeOngoingTrip}
          onCloseOngoingTrip={handleCloseOngoingTrip}
          onDeleteTrip={handleDeleteTrip}
          onUpdateProfile={handleUpdateProfile}
          onSignOut={handleSignOut}
          onGoToAuth={() => setView('auth')}
        />
      )}
    </>
  );
}
