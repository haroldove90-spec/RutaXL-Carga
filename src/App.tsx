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
  RouteResult,
  RoutingMode,
  TruckProfile,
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
  computeRemainingKmFromIndex,
  findClosestPolylinePoint,
  haversineMeters,
} from './utils/geo';
import {
  deleteTruckProfile,
  fetchAuthorizedRoutes,
  fetchRoadReports,
  fetchTruckProfiles,
  insertRoadReport,
  resolveRoadReport,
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

  // Geolocalización real del operador + punto ancla para no recalcular HERE por ruido GPS (<150m)
  const [gpsCoords, setGpsCoords] = useState<LatLng>(DEFAULT_ORIGIN);
  const [gpsRouteAnchor, setGpsRouteAnchor] = useState<LatLng>(DEFAULT_ORIGIN);
  const hasRealGpsAnchorRef = useRef<boolean>(false);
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
  const [avoidTolls, setAvoidTolls] = useState<boolean>(false);
  const [isCalculatingRoute, setIsCalculatingRoute] = useState<boolean>(false);
  const pendingVoiceAnnounceRef = useRef<boolean>(false);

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

  // Rutas alternas y ruta seleccionada
  const [routes, setRoutes] = useState<RouteResult[]>(() =>
    simulatedRoutingAlternatives(
      DEFAULT_ORIGIN,
      MEXICAN_DESTINATIONS[0],
      predefinedTrucks[1],
      MEXICAN_ORIGINS[0].name,
      false
    )
  );
  const [selectedRouteIndex, setSelectedRouteIndex] = useState<number>(0);
  const route = routes[selectedRouteIndex] || routes[0];

  // Reportes en carretera (`road_reports`) y rutas autorizadas (`authorized_routes`)
  const [incidents, setIncidents] = useState<IncidentReport[]>([]);
  const [authorizedRoutes, setAuthorizedRoutes] = useState<AuthorizedRoute[]>([]);

  // Estado de navegación activa
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [maneuverStepIndex, setManeuverStepIndex] = useState<number>(0);
  const [truckProgressIndex, setTruckProgressIndex] = useState<number>(0);
  const [speedKmh, setSpeedKmh] = useState<number>(82);
  const [hasRealSpeed, setHasRealSpeed] = useState<boolean>(false);
  const [isOffRoute, setIsOffRoute] = useState<boolean>(false);
  const [proximityAlert, setProximityAlert] = useState<string | null>(null);

  // Control de anuncios únicos por sesión de navegación
  const announcedManeuverIdsRef = useRef<Set<string>>(new Set());
  const announcedProximityIdsRef = useRef<Set<string>>(new Set());
  const offRouteAnnouncedRef = useRef<boolean>(false);
  const proximityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

    const unsubscribe = subscribeToRoadReports(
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

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (editSaveTimerRef.current) clearTimeout(editSaveTimerRef.current);
      if (proximityTimerRef.current) clearTimeout(proximityTimerRef.current);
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

    if (
      typeof pos.coords.speed === 'number' &&
      !Number.isNaN(pos.coords.speed) &&
      pos.coords.speed >= 0
    ) {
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

  // Fuente única de cálculo de rutas (elimina llamadas duplicadas y cancela solicitudes viejas con AbortController)
  useEffect(() => {
    if (view !== 'map') return;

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
    selectedDestination.id,
    selectedDestination.coords.lat,
    selectedDestination.coords.lng,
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

  // Navegación GPS real: avance automático sobre polilínea, cambio de maniobra, fuera de ruta (>180m) y alertas de proximidad (<1km)
  useEffect(() => {
    if (view !== 'navigate' || gpsSource !== 'gps' || !route.polyline.length) return;

    const { index: closestIdx, distanceMeters } = findClosestPolylinePoint(
      gpsCoords,
      route.polyline
    );

    // 1) Detección de desvío / fuera de ruta (>180 metros)
    if (distanceMeters > 180) {
      setIsOffRoute(true);
      if (!offRouteAnnouncedRef.current) {
        offRouteAnnouncedRef.current = true;
        if (voiceEnabled) {
          speakSpanish('Fuera de ruta. Presione recalcular para trazar una nueva ruta.', true);
        }
      }
    } else {
      setIsOffRoute(false);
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
  }, [view, gpsSource, gpsCoords, route, incidents, voiceEnabled]);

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

  // Activar/desactivar Carga Peligrosa (HAZMAT) en el perfil activo
  const handleToggleHazmat = (enabled: boolean) => {
    setSelectedTruck((prev) => {
      const updated = { ...prev, hazmat: enabled };
      setTrucks((list) => list.map((t) => (t.id === updated.id ? updated : t)));
      void upsertTruckProfile(updated, true);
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
      companyName: 'Mi Flotilla',
      isCustom: true,
    };
    const saved = await upsertTruckProfile(created, true);
    setTrucks((prev) => [...prev, saved]);
    setSelectedTruck(saved);
  };

  // Eliminar una unidad personalizada de la flotilla
  const handleDeleteCustomTruck = async (truckId: string) => {
    await deleteTruckProfile(truckId);
    setTrucks((prev) => {
      const remaining = prev.filter((t) => t.id !== truckId);
      if (selectedTruck.id === truckId) {
        const fallback = remaining[1] || remaining[0] || predefinedTrucks[1];
        setSelectedTruck(fallback);
        void upsertTruckProfile(fallback, true);
      }
      return remaining;
    });
  };

  const handleConfirmUnit = () => {
    void upsertTruckProfile(selectedTruck, true);
    pendingVoiceAnnounceRef.current = true;
    setView('map');
  };

  const handleSelectOrigin = (orig: OriginOption) => {
    setSelectedOrigin(orig);
    if (orig.isCurrentGps) {
      setGpsRouteAnchor(gpsCoords);
    }
  };

  const handleSelectDestination = (dest: DestinationOption) => {
    pendingVoiceAnnounceRef.current = true;
    setSelectedDestination(dest);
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
    void upsertTruckProfile(foundTruck, true);
    setSelectedOrigin(foundOrigin);
    setSelectedDestination(foundDest);
    pendingVoiceAnnounceRef.current = true;
    setView('map');
  };

  const handleAuthorizeCurrentRoute = async (driverName: string) => {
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
      notes: `${selectedTruck.shortName} · ${route.highwaySummary}`,
      status: 'Activa',
    };
    const saved = await saveAuthorizedRoute(newAuthRoute);
    setAuthorizedRoutes((prev) => [saved, ...prev]);
  };

  const handleStartNavigation = () => {
    if (!route.safe) return;
    announcedManeuverIdsRef.current.clear();
    announcedProximityIdsRef.current.clear();
    offRouteAnnouncedRef.current = false;
    setIsOffRoute(false);
    setProximityAlert(null);
    setManeuverStepIndex(0);
    setTruckProgressIndex(0);
    if (!hasRealSpeed) {
      setSpeedKmh(selectedTruck.weight > 45 ? 74 : 82);
    }
    setView('navigate');
    if (voiceEnabled && route.maneuvers[0]) {
      announcedManeuverIdsRef.current.add(route.maneuvers[0].id);
      speakSpanish(
        `Iniciando navegación hacia ${route.destination.name}. ${route.maneuvers[0].instruction}.`,
        true
      );
    }
  };

  const handleRecalculateFromGps = async () => {
    setGpsRouteAnchor(gpsCoords);
    setIsCalculatingRoute(true);
    try {
      const recalculated = await computeTruckRoutes(
        gpsCoords,
        selectedDestination,
        selectedTruck,
        routingMode,
        activeOriginName,
        { avoidTolls }
      );
      setRoutes(recalculated);
      setSelectedRouteIndex(0);
      setTruckProgressIndex(0);
      setManeuverStepIndex(0);
      setIsOffRoute(false);
      offRouteAnnouncedRef.current = false;
      announcedManeuverIdsRef.current.clear();
      if (voiceEnabled) {
        speakSpanish('Ruta recalculada desde su ubicación actual.', true);
      }
    } finally {
      setIsCalculatingRoute(false);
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
      gpsSource === 'gps'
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

  // Marcar reporte comunitario como "Ya no está / Resuelto"
  const handleResolveIncident = async (incidentId: string) => {
    setIncidents((prev) => prev.filter((inc) => inc.id !== incidentId));
    await resolveRoadReport(incidentId);
  };

  // Cálculo real de km y minutos restantes según polilínea recorrida
  const totalPolylineKm = useMemo(
    () => computeRemainingKmFromIndex(route.polyline, 0),
    [route.polyline]
  );

  const rawRemainingKm = useMemo(
    () => computeRemainingKmFromIndex(route.polyline, truckProgressIndex),
    [route.polyline, truckProgressIndex]
  );

  const remainingFraction =
    totalPolylineKm > 0.1
      ? Math.min(1, Math.max(0, rawRemainingKm / totalPolylineKm))
      : route.polyline.length > 1
        ? 1 - truckProgressIndex / (route.polyline.length - 1)
        : 1;

  const remainingKm = Math.max(
    0,
    totalPolylineKm > 0.5
      ? Math.round(rawRemainingKm)
      : Math.round(route.distanceKm * remainingFraction)
  );

  const remainingMinutes = Math.max(
    1,
    Math.round(route.durationMinutes * remainingFraction)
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
          onToggleHazmat={handleToggleHazmat}
          onSaveCustomTruck={handleSaveCustomTruck}
          onDeleteCustomTruck={handleDeleteCustomTruck}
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
          onResolveIncident={handleResolveIncident}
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
          isOffRoute={isOffRoute}
          proximityAlert={proximityAlert}
          onToggleVoice={() => setVoiceEnabled((v) => !v)}
          onAdvanceStep={handleAdvanceStep}
          onRecalculateFromGps={handleRecalculateFromGps}
          onRecenterGps={requestGeolocation}
          onExitNavigation={() => setView('map')}
          onSubmitIncident={handleSubmitIncident}
        />
      )}
    </>
  );
}
