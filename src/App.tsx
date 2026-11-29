import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppView,
  AuthorizedRoute,
  DestinationOption,
  IncidentReport,
  IncidentType,
  LatLng,
  OriginOption,
  predefinedTrucks,
  RouteResult,
  RoutingMode,
  TruckProfile,
} from './types';
import {
  computeTruckRoute,
  DEFAULT_ORIGIN,
  hasHereApiKey,
  MEXICAN_DESTINATIONS,
  MEXICAN_ORIGINS,
  simulatedRouting,
  speakSpanish,
} from './utils/routing';
import {
  fetchAuthorizedRoutes,
  fetchRoadReports,
  fetchTruckProfiles,
  insertRoadReport,
  saveAuthorizedRoute,
  subscribeToRoadReports,
  upsertTruckProfile,
} from './lib/supabase';
import { reverseGeocodeHere } from './services/hereApi';
import { TruckSelector } from './components/TruckSelector';
import { MapView } from './components/MapView';
import { NavigationOverlay } from './components/NavigationOverlay';
import { OfflineIndicator } from './components/PWAInstallButton';

const ROUTE_LOADED_VOICE_MESSAGE =
  'Ruta cargada. Verifique dimensiones de su unidad y restricciones de peso antes de iniciar';

export default function App() {
  const [view, setView] = useState<AppView>('select');

  // Perfiles de camión sincronizados con Supabase (`truck_profiles`) y respaldo local
  const [trucks, setTrucks] = useState<TruckProfile[]>(predefinedTrucks);
  const [selectedTruck, setSelectedTruck] = useState<TruckProfile>(predefinedTrucks[1]);
  const editSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Origen / Destino + HERE Routing API v8 o Modo Simulación / Demo
  const [gpsCoords, setGpsCoords] = useState<LatLng>(DEFAULT_ORIGIN);
  const [gpsSource, setGpsSource] = useState<'gps' | 'simulated'>('simulated');
  const [gpsPlaceLabel, setGpsPlaceLabel] = useState<string | null>(null);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const lastGeocodedRef = useRef<string>('');

  // Inicia en "Mi ubicación GPS actual" para usar la posición real del operador
  const [selectedOrigin, setSelectedOrigin] = useState<OriginOption>(MEXICAN_ORIGINS[0]);
  const [selectedDestination, setSelectedDestination] = useState<DestinationOption>(
    MEXICAN_DESTINATIONS[0]
  );
  const [routingMode, setRoutingMode] = useState<RoutingMode>(hasHereApiKey ? 'here' : 'demo');
  const [isCalculatingRoute, setIsCalculatingRoute] = useState<boolean>(false);

  const activeOriginCoords: LatLng = selectedOrigin.isCurrentGps
    ? gpsCoords
    : selectedOrigin.coords;

  const activeOriginName =
    selectedOrigin.isCurrentGps && gpsPlaceLabel
      ? `Mi ubicación · ${gpsPlaceLabel}`
      : selectedOrigin.name;

  const [route, setRoute] = useState<RouteResult>(() =>
    simulatedRouting(
      DEFAULT_ORIGIN,
      MEXICAN_DESTINATIONS[0],
      predefinedTrucks[1],
      MEXICAN_ORIGINS[0].name
    )
  );

  // Reportes en carretera (`road_reports`) y rutas autorizadas (`authorized_routes`)
  const [incidents, setIncidents] = useState<IncidentReport[]>([]);
  const [authorizedRoutes, setAuthorizedRoutes] = useState<AuthorizedRoute[]>([]);

  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [maneuverStepIndex, setManeuverStepIndex] = useState<number>(0);
  const [truckProgressIndex, setTruckProgressIndex] = useState<number>(0);
  const [speedKmh, setSpeedKmh] = useState<number>(82);
  const [hasRealSpeed, setHasRealSpeed] = useState<boolean>(false);

  // Cargar `truck_profiles`, `road_reports` y `authorized_routes` desde Supabase (con respaldo local)
  useEffect(() => {
    let active = true;
    Promise.all([fetchTruckProfiles(), fetchRoadReports(), fetchAuthorizedRoutes()]).then(
      ([truckData, loadedReports, loadedRoutes]) => {
        if (!active) return;
        setTrucks(truckData.trucks);
        setSelectedTruck(truckData.selectedTruck);
        setIncidents(loadedReports);
        setAuthorizedRoutes(loadedRoutes);
      }
    );

    const unsubscribe = subscribeToRoadReports((incomingReport) => {
      setIncidents((prev) => {
        if (prev.some((r) => r.id === incomingReport.id)) return prev;
        return [incomingReport, ...prev];
      });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (editSaveTimerRef.current) {
        clearTimeout(editSaveTimerRef.current);
      }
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

    if (typeof pos.coords.speed === 'number' && !Number.isNaN(pos.coords.speed) && pos.coords.speed >= 0) {
      setHasRealSpeed(true);
      setSpeedKmh(Math.round(pos.coords.speed * 3.6));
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

  // Recalcular ruta (HERE Routing API v8 o Modo Simulación / Demo)
  const recalculateRoute = useCallback(
    async (
      origCoords: LatLng,
      origName: string,
      dest: DestinationOption,
      truckProfile: TruckProfile,
      mode: RoutingMode,
      shouldAnnounce: boolean
    ) => {
      setIsCalculatingRoute(true);
      const calculated = await computeTruckRoute(
        origCoords,
        dest,
        truckProfile,
        mode,
        origName
      );
      setRoute(calculated);
      setIsCalculatingRoute(false);

      if (shouldAnnounce && voiceEnabled) {
        if (calculated.safe) {
          speakSpanish(ROUTE_LOADED_VOICE_MESSAGE, true);
        } else if (calculated.alertMessage) {
          speakSpanish(calculated.alertMessage, true);
        }
      }
    },
    [voiceEnabled]
  );

  // Sincronizar ruta al cambiar origen, destino, camión o modo estando en mapa
  useEffect(() => {
    if (view !== 'map') return;
    recalculateRoute(
      activeOriginCoords,
      selectedOrigin.name,
      selectedDestination,
      selectedTruck,
      routingMode,
      false
    );
  }, [
    view,
    activeOriginCoords.lat,
    activeOriginCoords.lng,
    selectedOrigin.name,
    selectedDestination,
    selectedTruck,
    routingMode,
    recalculateRoute,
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

  // Al seleccionar una unidad: guardar selección en Supabase (`truck_profiles`)
  const handleSelectPreset = (truck: TruckProfile) => {
    const chosen = { ...truck };
    setSelectedTruck(chosen);
    void upsertTruckProfile(chosen, true);
  };

  // Al editar medidas de una unidad: actualizar lista y guardar en Supabase (`truck_profiles`) con debounce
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
        void upsertTruckProfile(updated, true);
      }, 450);

      return updated;
    });
  };

  // Al crear una nueva unidad personalizada: insertar en Supabase (`truck_profiles`)
  const handleSaveCustomTruck = async (name: string) => {
    const created: TruckProfile = {
      ...selectedTruck,
      id: `custom-${Date.now()}`,
      name,
      shortName: name,
      companyName: 'Mi Flotilla',
      isCustom: true,
    };
    const saved = await upsertTruckProfile(created, true);
    setTrucks((prev) => [...prev, saved]);
    setSelectedTruck(saved);
  };

  const handleConfirmUnit = () => {
    void upsertTruckProfile(selectedTruck, true);
    setView('map');
    recalculateRoute(
      activeOriginCoords,
      selectedOrigin.name,
      selectedDestination,
      selectedTruck,
      routingMode,
      true
    );
  };

  const handleSelectOrigin = (orig: OriginOption) => {
    setSelectedOrigin(orig);
    const coords = orig.isCurrentGps ? gpsCoords : orig.coords;
    recalculateRoute(coords, orig.name, selectedDestination, selectedTruck, routingMode, false);
  };

  const handleSelectDestination = (dest: DestinationOption) => {
    setSelectedDestination(dest);
    recalculateRoute(
      activeOriginCoords,
      selectedOrigin.name,
      dest,
      selectedTruck,
      routingMode,
      true
    );
  };

  const handleLaunchAuthorizedRoute = (authRoute: AuthorizedRoute) => {
    const foundTruck = trucks.find((t) => t.id === authRoute.assignedTruckId) || selectedTruck;
    const foundOrigin =
      MEXICAN_ORIGINS.find((o) => o.id === authRoute.originId) || MEXICAN_ORIGINS[0];
    const foundDest =
      MEXICAN_DESTINATIONS.find((d) => d.id === authRoute.destinationId) ||
      MEXICAN_DESTINATIONS[0];

    setSelectedTruck(foundTruck);
    void upsertTruckProfile(foundTruck, true);
    setSelectedOrigin(foundOrigin);
    setSelectedDestination(foundDest);
    setView('map');

    const coords = foundOrigin.isCurrentGps ? gpsCoords : foundOrigin.coords;
    recalculateRoute(coords, foundOrigin.name, foundDest, foundTruck, routingMode, true);
  };

  const handleAuthorizeCurrentRoute = async (driverName: string) => {
    const newAuthRoute: AuthorizedRoute = {
      id: `auth-${Date.now()}`,
      code: `RT-${Math.floor(100 + Math.random() * 899)}`,
      title: `${selectedOrigin.name.split(' (')[0]} → ${selectedDestination.name.split(' (')[0]}`,
      originId: selectedOrigin.id,
      destinationId: selectedDestination.id,
      assignedTruckId: selectedTruck.id,
      assignedDriver: driverName,
      notes: `${selectedTruck.shortName} · ${route.highwaySummary}`,
      status: 'Activa',
    };
    const saved = await saveAuthorizedRoute(newAuthRoute);
    setAuthorizedRoutes((prev) => [saved, ...prev]);
  };

  const handleStartNavigation = () => {
    if (!route.safe) return;
    setManeuverStepIndex(0);
    setTruckProgressIndex(0);
    setSpeedKmh(selectedTruck.weight > 45 ? 74 : 82);
    setView('navigate');
    if (voiceEnabled && route.maneuvers[0]) {
      speakSpanish(
        `Iniciando navegación hacia ${route.destination.name}. ${route.maneuvers[0].instruction}.`,
        true
      );
    }
  };

  const handleAdvanceStep = useCallback(() => {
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
  }, [route.maneuvers, route.polyline.length, voiceEnabled]);

  useEffect(() => {
    if (view !== 'navigate' || hasRealSpeed) return;
    const baseSpeed = selectedTruck.weight > 50 ? 74 : 82;
    const interval = setInterval(() => {
      setSpeedKmh(baseSpeed + Math.floor(Math.random() * 5) - 2);
    }, 2800);
    return () => clearInterval(interval);
  }, [view, selectedTruck.weight, hasRealSpeed]);

  // Al enviar un reporte vial: insertar en Supabase (`road_reports`) con lat, lng, tipo, comentario y fecha/hora
  const handleSubmitIncident = async (type: IncidentType, label: string, comment: string) => {
    const currentPoint =
      gpsSource === 'gps' && truckProgressIndex === 0
        ? ([gpsCoords.lat, gpsCoords.lng] as [number, number])
        : route.polyline[Math.min(truckProgressIndex, route.polyline.length - 1)] || [
            activeOriginCoords.lat,
            activeOriginCoords.lng,
          ];

    const now = new Date();
    const timestamp = `${now.getHours().toString().padStart(2, '0')}:${now
      .getMinutes()
      .toString()
      .padStart(2, '0')}`;

    const newIncident: IncidentReport = {
      id: `rep-${Date.now()}`,
      type,
      label,
      comment,
      coords: { lat: currentPoint[0], lng: currentPoint[1] },
      timestamp,
      reportedBy: selectedTruck.shortName,
    };

    const saved = await insertRoadReport(newIncident);
    setIncidents((prev) => {
      if (prev.some((r) => r.id === saved.id)) return prev;
      return [saved, ...prev];
    });

    if (voiceEnabled) {
      speakSpanish(`Reporte de ${label} registrado en el mapa.`, true);
    }
  };

  const progressFraction =
    route.polyline.length > 1 ? truckProgressIndex / (route.polyline.length - 1) : 0;
  const remainingKm = Math.max(1, Math.round(route.distanceKm * (1 - progressFraction * 0.85)));
  const remainingMinutes = Math.max(
    5,
    Math.round(route.durationMinutes * (1 - progressFraction * 0.85))
  );

  return (
    <>
      <OfflineIndicator />

      {view === 'select' && (
        <TruckSelector
          trucks={trucks}
          selectedTruck={selectedTruck}
          authorizedRoutes={authorizedRoutes}
          onSelectPreset={handleSelectPreset}
          onUpdateField={handleUpdateField}
          onSaveCustomTruck={handleSaveCustomTruck}
          onLaunchAuthorizedRoute={handleLaunchAuthorizedRoute}
          onConfirm={handleConfirmUnit}
        />
      )}

      {view === 'map' && (
        <MapView
          truck={selectedTruck}
          origin={activeOriginCoords}
          liveGpsCoords={gpsCoords}
          selectedOrigin={{ ...selectedOrigin, name: activeOriginName }}
          gpsSource={gpsSource}
          gpsNotice={gpsNotice}
          selectedDestination={selectedDestination}
          route={route}
          routingMode={routingMode}
          isCalculatingRoute={isCalculatingRoute}
          incidents={incidents}
          authorizedRoutes={authorizedRoutes}
          voiceEnabled={voiceEnabled}
          onChangeRoutingMode={setRoutingMode}
          onSelectOrigin={handleSelectOrigin}
          onSelectDestination={handleSelectDestination}
          onLaunchAuthorizedRoute={handleLaunchAuthorizedRoute}
          onAuthorizeCurrentRoute={handleAuthorizeCurrentRoute}
          onToggleVoice={() => setVoiceEnabled((v) => !v)}
          onReplayVoice={() => announceRoute(route.safe, route.alertMessage)}
          onBackToUnit={() => setView('select')}
          onStartNavigation={handleStartNavigation}
          onRecenterGps={requestGeolocation}
        />
      )}

      {view === 'navigate' && (
        <NavigationOverlay
          origin={activeOriginCoords}
          liveGpsCoords={gpsCoords}
          gpsSource={gpsSource}
          route={route}
          incidents={incidents}
          truckProgressIndex={truckProgressIndex}
          maneuverStepIndex={maneuverStepIndex}
          speedKmh={speedKmh}
          remainingKm={remainingKm}
          remainingMinutes={remainingMinutes}
          voiceEnabled={voiceEnabled}
          onToggleVoice={() => setVoiceEnabled((v) => !v)}
          onAdvanceStep={handleAdvanceStep}
          onRecenterGps={requestGeolocation}
          onExitNavigation={() => setView('map')}
          onSubmitIncident={handleSubmitIncident}
        />
      )}
    </>
  );
}
