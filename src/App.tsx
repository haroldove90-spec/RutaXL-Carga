import { useCallback, useEffect, useState } from 'react';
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
  createCommunityReport,
  fetchAuthorizedRoutes,
  fetchCommunityReports,
  fetchFleetTrucks,
  saveAuthorizedRoute,
  saveCustomFleetTruck,
} from './lib/supabase';
import { TruckSelector } from './components/TruckSelector';
import { MapView } from './components/MapView';
import { NavigationOverlay } from './components/NavigationOverlay';
import { OfflineIndicator } from './components/PWAInstallButton';

const ROUTE_LOADED_VOICE_MESSAGE =
  'Ruta cargada. Verifique dimensiones de su unidad y restricciones de peso antes de iniciar';

export default function App() {
  const [view, setView] = useState<AppView>('select');

  // Etapa 1 y 3: Catálogo de camiones predefinidos + flotilla guardada (Supabase / localStorage)
  const [trucks, setTrucks] = useState<TruckProfile[]>(predefinedTrucks);
  const [selectedTruck, setSelectedTruck] = useState<TruckProfile>(predefinedTrucks[1]);

  // Etapa 2: Origen/Destino + Modo Simulación Demo vs HERE Routing API v8
  const [gpsCoords, setGpsCoords] = useState<LatLng>(DEFAULT_ORIGIN);
  const [gpsSource, setGpsSource] = useState<'gps' | 'simulated'>('simulated');
  const [selectedOrigin, setSelectedOrigin] = useState<OriginOption>(MEXICAN_ORIGINS[0]);
  const [selectedDestination, setSelectedDestination] = useState<DestinationOption>(
    MEXICAN_DESTINATIONS[0]
  );
  const [routingMode, setRoutingMode] = useState<RoutingMode>(hasHereApiKey ? 'here' : 'demo');
  const [isCalculatingRoute, setIsCalculatingRoute] = useState<boolean>(false);

  const activeOriginCoords: LatLng = selectedOrigin.isCurrentGps
    ? gpsCoords
    : selectedOrigin.coords;

  const [route, setRoute] = useState<RouteResult>(() =>
    simulatedRouting(DEFAULT_ORIGIN, MEXICAN_DESTINATIONS[0], predefinedTrucks[1], MEXICAN_ORIGINS[0].name)
  );

  // Etapa 3: Reportes comunitarios y rutas autorizadas por flotilla
  const [incidents, setIncidents] = useState<IncidentReport[]>([]);
  const [authorizedRoutes, setAuthorizedRoutes] = useState<AuthorizedRoute[]>([]);

  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [truckProgressIndex, setTruckProgressIndex] = useState<number>(0);
  const [speedKmh, setSpeedKmh] = useState<number>(82);

  // Cargar datos iniciales de flotilla, reportes comunitarios y rutas autorizadas
  useEffect(() => {
    let active = true;
    Promise.all([fetchFleetTrucks(), fetchCommunityReports(), fetchAuthorizedRoutes()]).then(
      ([loadedTrucks, loadedReports, loadedRoutes]) => {
        if (!active) return;
        setTrucks(loadedTrucks);
        setIncidents(loadedReports);
        setAuthorizedRoutes(loadedRoutes);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  // Geolocalización nativa del navegador
  const requestGeolocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsCoords(DEFAULT_ORIGIN);
      setGpsSource('simulated');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const inMexicoBounds =
          latitude >= 14.5 && latitude <= 32.8 && longitude >= -118.5 && longitude <= -86.5;
        if (inMexicoBounds) {
          setGpsCoords({ lat: latitude, lng: longitude });
          setGpsSource('gps');
        } else {
          setGpsCoords(DEFAULT_ORIGIN);
          setGpsSource('simulated');
        }
      },
      () => {
        setGpsCoords(DEFAULT_ORIGIN);
        setGpsSource('simulated');
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 60000 }
    );
  }, []);

  useEffect(() => {
    requestGeolocation();
  }, [requestGeolocation]);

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

  const handleSelectPreset = (truck: TruckProfile) => {
    setSelectedTruck({ ...truck });
  };

  const handleUpdateField = (
    field: keyof Pick<TruckProfile, 'height' | 'width' | 'length' | 'weight' | 'axles'>,
    value: number
  ) => {
    setSelectedTruck((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleSaveCustomTruck = async (name: string) => {
    const saved = await saveCustomFleetTruck({
      ...selectedTruck,
      id: `custom-${Date.now()}`,
      name,
      shortName: name,
      companyName: 'Mi Flotilla',
      isCustom: true,
    });
    setTrucks((prev) => [...prev, saved]);
    setSelectedTruck(saved);
  };

  const handleConfirmUnit = () => {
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

  const [maneuverStepIndex, setManeuverStepIndex] = useState<number>(0);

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
        if (typeof maneuver?.polylineOffset === 'number' && maneuver.polylineOffset < route.polyline.length) {
          setTruckProgressIndex(maneuver.polylineOffset);
        } else {
          const scaledIdx = Math.min(
            route.polyline.length - 1,
            Math.round((nextStep / Math.max(1, route.maneuvers.length - 1)) * (route.polyline.length - 1))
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
    if (view !== 'navigate') return;
    const baseSpeed = selectedTruck.weight > 50 ? 74 : 82;
    const interval = setInterval(() => {
      setSpeedKmh(baseSpeed + Math.floor(Math.random() * 5) - 2);
    }, 2800);
    return () => clearInterval(interval);
  }, [view, selectedTruck.weight]);

  const handleSubmitIncident = async (type: IncidentType, label: string, comment: string) => {
    const currentPoint =
      route.polyline[Math.min(truckProgressIndex, route.polyline.length - 1)] || [
        activeOriginCoords.lat,
        activeOriginCoords.lng,
      ];

    const now = new Date();
    const timestamp = `${now.getHours().toString().padStart(2, '0')}:${now
      .getMinutes()
      .toString()
      .padStart(2, '0')}`;

    const newIncident: IncidentReport = {
      id: `inc-${Date.now()}`,
      type,
      label,
      comment,
      coords: { lat: currentPoint[0], lng: currentPoint[1] },
      timestamp,
      reportedBy: `${selectedTruck.shortName}`,
    };

    const saved = await createCommunityReport(newIncident);
    setIncidents((prev) => [saved, ...prev]);

    if (voiceEnabled) {
      speakSpanish(`Reporte comunitario de ${label} guardado en el mapa.`, true);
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
          selectedOrigin={selectedOrigin}
          gpsSource={gpsSource}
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
          onExitNavigation={() => setView('map')}
          onSubmitIncident={handleSubmitIncident}
        />
      )}
    </>
  );
}
