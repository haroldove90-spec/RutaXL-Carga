import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppView,
  DestinationOption,
  IncidentReport,
  IncidentType,
  LatLng,
  predefinedTrucks,
  TruckProfile,
} from './types';
import {
  DEFAULT_ORIGIN,
  MEXICAN_DESTINATIONS,
  simulatedRouting,
  speakSpanish,
} from './utils/routing';
import { TruckSelector } from './components/TruckSelector';
import { MapView } from './components/MapView';
import { NavigationOverlay } from './components/NavigationOverlay';

const ROUTE_LOADED_VOICE_MESSAGE =
  'Ruta cargada. Verifique dimensiones de su unidad y restricciones de peso antes de iniciar';

export default function App() {
  const [view, setView] = useState<AppView>('select');

  // Inicia seleccionado "Tráiler Sencillo (53')" como en la pantalla de referencia
  const [selectedTruck, setSelectedTruck] = useState<TruckProfile>(predefinedTrucks[1]);

  // Ubicación del usuario vía navigator.geolocation (con respaldo en Valle de México)
  const [userLocation, setUserLocation] = useState<LatLng>(DEFAULT_ORIGIN);
  const [gpsSource, setGpsSource] = useState<'gps' | 'simulated'>('simulated');

  const [selectedDestination, setSelectedDestination] = useState<DestinationOption>(
    MEXICAN_DESTINATIONS[0]
  );

  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [incidents, setIncidents] = useState<IncidentReport[]>([]);

  // Estado de simulación de avance en cabina (Vista C)
  const [truckProgressIndex, setTruckProgressIndex] = useState<number>(0);
  const [speedKmh, setSpeedKmh] = useState<number>(82);

  // Paso 4: Geolocalización nativa del navegador
  const requestGeolocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setUserLocation(DEFAULT_ORIGIN);
      setGpsSource('simulated');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        // Si el usuario está dentro de México usamos su GPS directo; en escritorio remoto conservamos contexto Valle de México si está fuera de cobertura
        const inMexicoBounds =
          latitude >= 14.5 && latitude <= 32.8 && longitude >= -118.5 && longitude <= -86.5;
        if (inMexicoBounds) {
          setUserLocation({ lat: latitude, lng: longitude });
          setGpsSource('gps');
        } else {
          setUserLocation(DEFAULT_ORIGIN);
          setGpsSource('simulated');
        }
      },
      () => {
        setUserLocation(DEFAULT_ORIGIN);
        setGpsSource('simulated');
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 60000 }
    );
  }, []);

  useEffect(() => {
    requestGeolocation();
  }, [requestGeolocation]);

  // Paso 3: Cálculo de ruta simulada
  // TODO: Reemplazar simulatedRouting con HERE Routing API v8 usando truckProfile params
  const route = useMemo(
    () => simulatedRouting(userLocation, selectedDestination, selectedTruck),
    [userLocation, selectedDestination, selectedTruck]
  );

  // Paso 4: Síntesis de voz al cargar la ruta simulada en Vista B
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

  const handleConfirmUnit = () => {
    const calculated = simulatedRouting(userLocation, selectedDestination, selectedTruck);
    setView('map');
    announceRoute(calculated.safe, calculated.alertMessage);
  };

  const handleSelectDestination = (dest: DestinationOption) => {
    setSelectedDestination(dest);
    const calculated = simulatedRouting(userLocation, dest, selectedTruck);
    announceRoute(calculated.safe, calculated.alertMessage);
  };

  const handleStartNavigation = () => {
    if (!route.safe) return;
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
    setTruckProgressIndex((prev) => {
      const next = prev + 1;
      if (next >= route.polyline.length) return 0;
      return next;
    });
  }, [route.polyline.length]);

  // Variación sutil realista de velocidad en cabina mientras se navega
  useEffect(() => {
    if (view !== 'navigate') return;
    const baseSpeed = selectedTruck.weight > 50 ? 74 : 82;
    const interval = setInterval(() => {
      setSpeedKmh(baseSpeed + Math.floor(Math.random() * 5) - 2);
    }, 2800);
    return () => clearInterval(interval);
  }, [view, selectedTruck.weight]);

  const handleSubmitIncident = (type: IncidentType, label: string, comment: string) => {
    const currentPoint =
      route.polyline[Math.min(truckProgressIndex, route.polyline.length - 1)] || [
        userLocation.lat,
        userLocation.lng,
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
    };

    setIncidents((prev) => [newIncident, ...prev]);

    if (voiceEnabled) {
      speakSpanish(`Reporte de ${label} registrado en el mapa para otros operadores.`, true);
    }
  };

  // Cálculo de distancia y tiempo restantes según avance simulado
  const progressFraction =
    route.polyline.length > 1 ? truckProgressIndex / (route.polyline.length - 1) : 0;
  const remainingKm = Math.max(1, Math.round(route.distanceKm * (1 - progressFraction * 0.85)));
  const remainingMinutes = Math.max(
    5,
    Math.round(route.durationMinutes * (1 - progressFraction * 0.85))
  );

  if (view === 'select') {
    return (
      <TruckSelector
        selectedTruck={selectedTruck}
        onSelectPreset={handleSelectPreset}
        onUpdateField={handleUpdateField}
        onConfirm={handleConfirmUnit}
      />
    );
  }

  if (view === 'map') {
    return (
      <MapView
        truck={selectedTruck}
        origin={userLocation}
        gpsSource={gpsSource}
        selectedDestination={selectedDestination}
        route={route}
        incidents={incidents}
        voiceEnabled={voiceEnabled}
        onToggleVoice={() => setVoiceEnabled((v) => !v)}
        onReplayVoice={() => announceRoute(route.safe, route.alertMessage)}
        onSelectDestination={handleSelectDestination}
        onBackToUnit={() => setView('select')}
        onStartNavigation={handleStartNavigation}
        onRecenterGps={requestGeolocation}
      />
    );
  }

  return (
    <NavigationOverlay
      origin={userLocation}
      route={route}
      incidents={incidents}
      truckProgressIndex={truckProgressIndex}
      speedKmh={speedKmh}
      remainingKm={remainingKm}
      remainingMinutes={remainingMinutes}
      voiceEnabled={voiceEnabled}
      onToggleVoice={() => setVoiceEnabled((v) => !v)}
      onAdvanceStep={handleAdvanceStep}
      onExitNavigation={() => setView('map')}
      onSubmitIncident={handleSubmitIncident}
    />
  );
}
