import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleDot,
  ClipboardList,
  Coins,
  Flame,
  History,
  Info,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Square,
  Trash2,
  Truck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AuthorizedRoute,
  DestinationOption,
  IncidentReport,
  LatLng,
  OriginOption,
  PreTripChecklist,
  RouteResult,
  RoutingMode,
  TruckProfile,
  UserProfile,
} from '../types';
import {
  formatDuration,
  hasHereApiKey,
  MEXICAN_DESTINATIONS,
  MEXICAN_ORIGINS,
} from '../utils/routing';
import {
  getHereTruckMetadata,
  HerePlaceSuggestion,
  searchHerePlaces,
} from '../services/hereApi';
import { LeafletMap } from './LeafletMap';

interface MapViewProps {
  user: UserProfile;
  companyDrivers: UserProfile[];
  truck: TruckProfile;
  origin: LatLng;
  liveGpsCoords: LatLng;
  selectedOrigin: OriginOption;
  gpsSource: 'gps' | 'simulated';
  gpsNotice: string | null;
  selectedDestination: DestinationOption | null;
  route: RouteResult | null;
  routes: RouteResult[];
  selectedRouteIndex: number;
  avoidTolls: boolean;
  routingMode: RoutingMode;
  isCalculatingRoute: boolean;
  incidents: IncidentReport[];
  authorizedRoutes: AuthorizedRoute[];
  voiceEnabled: boolean;
  onChangeRoutingMode: (mode: RoutingMode) => void;
  onToggleAvoidTolls: () => void;
  onSelectRouteIndex: (index: number) => void;
  onSelectOrigin: (orig: OriginOption) => void;
  onSelectDestination: (dest: DestinationOption | null) => void;
  onLaunchAuthorizedRoute: (authRoute: AuthorizedRoute) => void;
  onAuthorizeCurrentRoute: (driverName: string) => void;
  onToggleAuthorizedRouteStatus: (routeId: string, nextStatus: AuthorizedRoute['status']) => void;
  onDeleteAuthorizedRoute: (routeId: string) => void;
  onResolveIncident: (incidentId: string) => void;
  onOpenHistory: () => void;
  onToggleVoice: () => void;
  onReplayVoice: () => void;
  onBackToUnit: () => void;
  onStartNavigation: (checklist?: PreTripChecklist) => void;
  onRecenterGps: () => void;
}

export const MapView: React.FC<MapViewProps> = ({
  user,
  companyDrivers,
  truck,
  origin,
  liveGpsCoords,
  selectedOrigin,
  gpsSource,
  gpsNotice,
  selectedDestination,
  route,
  routes,
  selectedRouteIndex,
  avoidTolls,
  routingMode,
  isCalculatingRoute,
  incidents,
  authorizedRoutes,
  voiceEnabled,
  onChangeRoutingMode,
  onToggleAvoidTolls,
  onSelectRouteIndex,
  onSelectOrigin,
  onSelectDestination,
  onLaunchAuthorizedRoute,
  onAuthorizeCurrentRoute,
  onToggleAuthorizedRouteStatus,
  onDeleteAuthorizedRoute,
  onResolveIncident,
  onOpenHistory,
  onToggleVoice,
  onReplayVoice,
  onBackToUnit,
  onStartNavigation,
  onRecenterGps,
}) => {
  const [originQuery, setOriginQuery] = useState('');
  const [destinationQuery, setDestinationQuery] = useState('');
  const [activeField, setActiveField] = useState<'origin' | 'destination' | null>(null);
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);

  // Resultados en vivo de HERE Autosuggest / Geocoding API v1
  const [hereResults, setHereResults] = useState<HerePlaceSuggestion[]>([]);
  const [isSearchingHere, setIsSearchingHere] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [showFleetDrawer, setShowFleetDrawer] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'routes' | 'reports'>('routes');
  const [driverInput, setDriverInput] = useState(
    user.role === 'operador' && !user.isGuest
      ? `${user.fullName}${user.economicNumber ? ` (${user.economicNumber})` : ''}`
      : ''
  );
  const [confirmDeleteRouteId, setConfirmDeleteRouteId] = useState<string | null>(null);
  const [showHereConfigModal, setShowHereConfigModal] = useState(false);
  const [showRouteDetails, setShowRouteDetails] = useState(false);

  // Modal opcional de Checklist pre-viaje (10 segundos)
  const [showChecklistModal, setShowChecklistModal] = useState(false);
  const [checklist, setChecklist] = useState<PreTripChecklist>({
    brakesAirOk: true,
    lightsTiresOk: true,
    heightVerified: true,
    cartaPorteReady: true,
  });

  const activeQuery = activeField === 'origin' ? originQuery : destinationQuery;
  const hereMeta = useMemo(() => getHereTruckMetadata(truck), [truck]);
  const isTopBarExpanded = isSearchExpanded || activeField !== null;

  const sortedAuthorizedRoutes = useMemo(
    () =>
      [...authorizedRoutes].sort((a, b) => {
        if (a.status === 'Activa' && b.status !== 'Activa') return -1;
        if (a.status !== 'Activa' && b.status === 'Activa') return 1;
        return 0;
      }),
    [authorizedRoutes]
  );

  // Búsqueda real con HERE Autosuggest / Geocoding API v1 (con debounce de 320ms)
  useEffect(() => {
    if (!activeField || !hasHereApiKey || activeQuery.trim().length < 2) {
      setHereResults([]);
      setIsSearchingHere(false);
      setSearchError(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearchingHere(true);
      setSearchError(null);
      try {
        const suggestions = await searchHerePlaces(activeQuery, origin, controller.signal);
        setHereResults(suggestions);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setSearchError('No se pudo consultar HERE Autosuggest. Verifica VITE_HERE_API_KEY.');
          setHereResults([]);
        }
      } finally {
        setIsSearchingHere(false);
      }
    }, 320);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [activeField, activeQuery, origin.lat, origin.lng]);

  const filteredOrigins = useMemo(() => {
    const q = originQuery.trim().toLowerCase();
    if (!q) return MEXICAN_ORIGINS;
    return MEXICAN_ORIGINS.filter(
      (o) => o.name.toLowerCase().includes(q) || o.region.toLowerCase().includes(q)
    );
  }, [originQuery]);

  const filteredDestinations = useMemo(() => {
    const q = destinationQuery.trim().toLowerCase();
    if (!q) return MEXICAN_DESTINATIONS;
    return MEXICAN_DESTINATIONS.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.region.toLowerCase().includes(q) ||
        d.highwayCode.toLowerCase().includes(q)
    );
  }, [destinationQuery]);

  const collapseSearchBar = () => {
    setOriginQuery('');
    setDestinationQuery('');
    setHereResults([]);
    setActiveField(null);
    setIsSearchExpanded(false);
  };

  const handlePickOrigin = (orig: OriginOption) => {
    onSelectOrigin(orig);
    collapseSearchBar();
  };

  const handlePickDestination = (dest: DestinationOption) => {
    onSelectDestination(dest);
    collapseSearchBar();
  };

  const handlePickHerePlace = (place: HerePlaceSuggestion) => {
    if (activeField === 'origin') {
      handlePickOrigin({
        id: place.id,
        name: place.title,
        region: place.subtitle,
        coords: place.coords,
      });
    } else {
      handlePickDestination({
        id: place.id,
        name: place.title,
        region: place.subtitle,
        highwayCode: place.isUrbanCDMX ? 'Zona Urbana CDMX · HERE' : 'Red Carretera México · HERE',
        coords: place.coords,
        requiresUrbanCDMX: place.isUrbanCDMX,
        roadClassification: place.isUrbanCDMX ? 'URBANA' : 'ET',
        description: place.addressLabel,
      });
    }
  };

  const handleModeClick = (nextMode: RoutingMode) => {
    onChangeRoutingMode(nextMode);
    if (nextMode === 'here' && !hasHereApiKey) {
      setShowHereConfigModal(true);
    }
  };

  const handleSaveAuthRoute = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = driverInput.trim() || user.fullName || 'Operador asignado';
    onAuthorizeCurrentRoute(cleaned);
    if (user.role === 'admin_flotilla') {
      setDriverInput('');
    }
  };

  const toggleChecklistItem = (key: keyof PreTripChecklist) => {
    setChecklist((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const compactOriginLabel = selectedOrigin.name.replace(/^Mi ubicación · /, '');

  return (
    <div className="relative h-[100dvh] w-full bg-[#0E1820] overflow-hidden flex flex-col">
      {/* Barra superior flotante colapsable para maximizar el área visible del mapa */}
      <header className="absolute top-0 left-0 right-0 z-[500] p-2.5 sm:p-4 pointer-events-none">
        <div className="max-w-xl lg:max-w-md pointer-events-auto space-y-2">
          {!isTopBarExpanded ? (
            /* Modo compacto de 1 fila (~52px) que deja el mapa libre */
            <div className="bg-[#14222D]/95 backdrop-blur-md border border-[#243949] rounded-2xl p-1.5 shadow-2xl flex items-center gap-1.5">
              <button
                type="button"
                onClick={onBackToUnit}
                aria-label="Cambiar unidad"
                className="w-10 h-10 rounded-xl bg-[#1A2C3A] hover:bg-[#243949] text-slate-100 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              {/* Resumen táctil de Origen → Destino: tocar para asignar o editar ruta */}
              <button
                type="button"
                onClick={() => {
                  setIsSearchExpanded(true);
                  if (!selectedDestination) {
                    setActiveField('destination');
                  }
                }}
                aria-label="Asignar o editar origen, destino y opciones de ruta"
                className="flex-1 min-w-0 h-10 px-2.5 rounded-xl bg-[#0E1820] hover:bg-[#13212C] border border-[#243949] text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-300 leading-tight">
                    <span className="w-2 h-2 rounded-full bg-[#FDBE20] shrink-0" />
                    <span className="truncate">{compactOriginLabel}</span>
                    <span
                      className={`ml-auto font-mono text-[9px] font-bold px-1 rounded shrink-0 ${
                        routingMode === 'here'
                          ? 'bg-[#FDBE20]/20 text-[#FDBE20]'
                          : 'bg-[#7ED21B]/20 text-[#7ED21B]'
                      }`}
                    >
                      {routingMode === 'here' ? 'HERE' : 'DEMO'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-bold leading-tight mt-0.5">
                    <Search className="w-3 h-3 text-[#7ED21B] shrink-0" />
                    <span className={`truncate ${selectedDestination ? 'text-white' : 'text-[#7ED21B]'}`}>
                      {selectedDestination ? selectedDestination.name : 'Asignar destino del viaje...'}
                    </span>
                  </div>
                </div>
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={onOpenHistory}
                aria-label="Bitácora e historial de viajes"
                title="Bitácora de viajes"
                className="w-10 h-10 rounded-xl bg-[#1A2C3A] hover:bg-[#243949] text-[#7ED21B] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <History className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowFleetDrawer(true)}
                aria-label="Flotilla y reportes comunitarios"
                title="Rutas autorizadas y reportes"
                className="w-10 h-10 rounded-xl bg-[#1A2C3A] hover:bg-[#243949] text-slate-100 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <ClipboardList className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (voiceEnabled) {
                    onReplayVoice();
                  } else {
                    onToggleVoice();
                  }
                }}
                aria-label={voiceEnabled ? 'Repetir alerta de voz' : 'Activar guía de voz'}
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                  voiceEnabled
                    ? 'bg-[#7ED21B]/15 text-[#7ED21B] border border-[#7ED21B]/45 hover:bg-[#7ED21B]/25'
                    : 'bg-[#1A2C3A] text-slate-400 hover:text-white'
                }`}
              >
                {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            </div>
          ) : (
            /* Modo expandido para editar Origen, Destino, HERE v8 / Demo y Evitar casetas sin recortes */
            <div className="bg-[#14222D]/98 backdrop-blur-md border border-[#243949] rounded-2xl p-2.5 shadow-2xl space-y-2">
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={onBackToUnit}
                  aria-label="Cambiar unidad"
                  className="w-10 h-10 rounded-xl bg-[#1A2C3A] hover:bg-[#243949] text-slate-100 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>

                {/* Selector ancho completo HERE v8 / Demo (nunca se recorta) */}
                <div className="flex items-center p-1 rounded-xl bg-[#0E1820] border border-[#243949] flex-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => handleModeClick('here')}
                    className={`flex-1 min-h-[34px] px-2.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      routingMode === 'here'
                        ? 'bg-[#FDBE20] text-[#0E1820]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    HERE v8
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeClick('demo')}
                    className={`flex-1 min-h-[34px] px-2.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      routingMode === 'demo'
                        ? 'bg-[#7ED21B] text-[#0E1820]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Demo
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowHereConfigModal(true)}
                  aria-label="Parámetros HERE API"
                  title="Parámetros HERE Truck v8"
                  className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                    hasHereApiKey
                      ? 'bg-[#FDBE20]/15 text-[#FDBE20] border border-[#FDBE20]/40 hover:bg-[#FDBE20]/25'
                      : 'bg-[#1A2C3A] text-[#E97F35] hover:bg-[#243949]'
                  }`}
                >
                  <Info className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={collapseSearchBar}
                  aria-label="Ocultar buscador para ver el mapa"
                  className="w-10 h-10 rounded-xl bg-[#1A2C3A] hover:bg-[#243949] text-slate-200 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Buscadores reales de Origen y Destino */}
              <div className="space-y-1.5">
                <div className="relative">
                  <CircleDot className="w-4 h-4 text-[#FDBE20] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={activeField === 'origin' ? originQuery : selectedOrigin.name}
                    onFocus={() => {
                      setActiveField('origin');
                      setOriginQuery('');
                    }}
                    onChange={(e) => {
                      setOriginQuery(e.target.value);
                      setActiveField('origin');
                    }}
                    placeholder="Origen: ciudad, parque industrial o dirección..."
                    aria-label="Buscar origen"
                    className="w-full h-10 pl-9 pr-8 rounded-xl bg-[#0E1820] border border-[#243949] text-sm font-medium text-white placeholder:text-slate-500 focus:outline-none focus:border-[#FDBE20] truncate"
                  />
                  {activeField === 'origin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setOriginQuery('');
                        setActiveField(null);
                      }}
                      aria-label="Limpiar búsqueda de origen"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-[#7ED21B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={
                      activeField === 'destination'
                        ? destinationQuery
                        : selectedDestination?.name || ''
                    }
                    onFocus={() => {
                      setActiveField('destination');
                      setDestinationQuery('');
                    }}
                    onChange={(e) => {
                      setDestinationQuery(e.target.value);
                      setActiveField('destination');
                    }}
                    placeholder="Destino: CEDIS, parque industrial o dirección..."
                    aria-label="Buscar destino"
                    className="w-full h-10 pl-9 pr-8 rounded-xl bg-[#0E1820] border border-[#243949] text-sm font-medium text-white placeholder:text-slate-500 focus:outline-none focus:border-[#7ED21B] truncate"
                  />
                  {(activeField === 'destination' || selectedDestination) && (
                    <button
                      type="button"
                      onClick={() => {
                        setDestinationQuery('');
                        if (activeField === 'destination') {
                          setActiveField(null);
                        } else {
                          onSelectDestination(null);
                          setActiveField('destination');
                        }
                      }}
                      aria-label="Limpiar destino"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Opciones rápidas: Evitar casetas + HAZMAT */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={avoidTolls}
                  onClick={onToggleAvoidTolls}
                  className={`min-h-[36px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    avoidTolls
                      ? 'bg-[#FDBE20]/20 border-[#FDBE20] text-[#FDBE20]'
                      : 'bg-[#0E1820] border-[#243949] text-slate-300 hover:border-[#324E63]'
                  }`}
                >
                  <Coins className="w-3.5 h-3.5 shrink-0" />
                  <span>{avoidTolls ? 'Evitando casetas' : 'Evitar casetas'}</span>
                </button>

                {truck.hazmat ? (
                  <button
                    type="button"
                    onClick={onBackToUnit}
                    className="min-h-[36px] px-2.5 rounded-xl bg-[#E97F35]/15 border border-[#E97F35]/60 text-[#E97F35] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Flame className="w-3.5 h-3.5 shrink-0" />
                    <span>HAZMAT</span>
                  </button>
                ) : !hasHereApiKey ? (
                  <button
                    type="button"
                    onClick={() => setShowHereConfigModal(true)}
                    className="text-[#FDBE20] hover:text-[#FFE07D] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ml-auto"
                  >
                    Activar HERE Key
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={collapseSearchBar}
                    className="text-[#7ED21B] text-xs font-bold whitespace-nowrap cursor-pointer ml-auto px-1"
                  >
                    Listo
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Indicadores discretos activos cuando la barra está colapsada (sin tapar el mapa) */}
          {!isTopBarExpanded && (avoidTolls || truck.hazmat) && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {avoidTolls && (
                <button
                  type="button"
                  onClick={onToggleAvoidTolls}
                  className="px-2.5 py-1 rounded-lg bg-[#14222D]/95 border border-[#FDBE20]/60 text-[#FDBE20] text-[11px] font-bold flex items-center gap-1 shadow-lg cursor-pointer"
                >
                  <Coins className="w-3 h-3" />
                  <span>Sin casetas ×</span>
                </button>
              )}
              {truck.hazmat && (
                <button
                  type="button"
                  onClick={onBackToUnit}
                  className="px-2.5 py-1 rounded-lg bg-[#14222D]/95 border border-[#E97F35]/60 text-[#E97F35] text-[11px] font-bold flex items-center gap-1 shadow-lg cursor-pointer"
                >
                  <Flame className="w-3 h-3" />
                  <span>HAZMAT</span>
                </button>
              )}
            </div>
          )}

          {/* Lista desplegable unificada: Resultados HERE Autosuggest en vivo + Corredores frecuentes */}
          {activeField && (
            <div className="bg-[#14222D]/98 backdrop-blur-md border border-[#243949] rounded-2xl shadow-2xl overflow-hidden max-h-[48vh] overflow-y-auto">
              <div className="px-3.5 py-2 border-b border-[#243949] flex items-center justify-between text-xs text-slate-400">
                <span>
                  {activeField === 'origin' ? 'Seleccionar origen en México' : 'Seleccionar destino en México'}
                </span>
                <span className="font-mono text-[#FDBE20]">
                  {hasHereApiKey ? 'HERE Autosuggest MX' : gpsSource === 'gps' ? 'GPS Activo' : 'Demo MX'}
                </span>
              </div>

              {isSearchingHere && (
                <div className="px-4 py-3.5 flex items-center gap-2.5 text-xs text-[#FDBE20] border-b border-[#243949]">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Buscando direcciones y parques industriales en HERE México...</span>
                </div>
              )}

              {searchError && (
                <div className="px-4 py-2.5 text-xs text-[#FDBE20] bg-[#E97F35]/15 border-b border-[#E97F35]/35">
                  {searchError}
                </div>
              )}

              {/* Resultados reales de HERE Autosuggest / Geocoding */}
              {hereResults.length > 0 && (
                <div>
                  <div className="px-3.5 py-1.5 text-[11px] font-semibold text-[#FDBE20] bg-[#0E1820] border-b border-[#243949]">
                    Resultados reales en México (HERE Geocoding)
                  </div>
                  <ul className="divide-y divide-[#243949]">
                    {hereResults.map((place) => (
                      <li key={place.id}>
                        <button
                          type="button"
                          onClick={() => handlePickHerePlace(place)}
                          className="w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#1A2C3A] transition-colors cursor-pointer min-h-[52px]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <MapPin
                                className={`w-4 h-4 shrink-0 ${
                                  place.isUrbanCDMX ? 'text-[#E97F35]' : 'text-[#7ED21B]'
                                }`}
                              />
                              <span className="text-sm font-semibold text-white truncate">
                                {place.title}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400 mt-0.5 pl-6 truncate">
                              {place.addressLabel}
                            </p>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Corredores y patios frecuentes */}
              <div>
                <div className="px-3.5 py-1.5 text-[11px] font-semibold text-slate-400 bg-[#0E1820] border-b border-[#243949]">
                  {activeField === 'origin' ? 'Puntos de partida frecuentes' : 'Corredores logísticos frecuentes'}
                </div>
                <ul className="divide-y divide-[#243949]">
                  {activeField === 'origin'
                    ? filteredOrigins.map((orig) => (
                        <li key={orig.id}>
                          <button
                            type="button"
                            onClick={() => handlePickOrigin(orig)}
                            className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer min-h-[48px] ${
                              orig.id === selectedOrigin.id ? 'bg-[#FDBE20]/12' : 'hover:bg-[#1A2C3A]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white truncate">{orig.name}</p>
                              <p className="text-xs text-slate-400 truncate">{orig.region}</p>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                          </button>
                        </li>
                      ))
                    : filteredDestinations.map((dest) => {
                        const isActive = selectedDestination ? dest.id === selectedDestination.id : false;
                        return (
                          <li key={dest.id}>
                            <button
                              type="button"
                              onClick={() => handlePickDestination(dest)}
                              className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer min-h-[52px] ${
                                isActive ? 'bg-[#7ED21B]/12' : 'hover:bg-[#1A2C3A]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <MapPin
                                    className={`w-4 h-4 shrink-0 ${
                                      dest.requiresUrbanCDMX ? 'text-[#E97F35]' : 'text-[#7ED21B]'
                                    }`}
                                  />
                                  <span className="text-sm font-semibold text-white truncate">
                                    {dest.name}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-400 mt-0.5 pl-6 truncate">
                                  {dest.region} · {dest.highwayCode}
                                </p>
                              </div>
                              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                            </button>
                          </li>
                        );
                      })}
                </ul>
              </div>
            </div>
          )}

          {/* Aviso claro si el navegador o iframe bloqueó el permiso de ubicación GPS */}
          {gpsNotice && !activeField && (
            <div className="bg-[#14222D]/95 backdrop-blur-md border border-[#FDBE20]/50 rounded-xl px-3 py-2 text-xs text-slate-100 flex items-center justify-between gap-2 shadow-xl">
              <span className="leading-snug">{gpsNotice}</span>
              <button
                type="button"
                onClick={onRecenterGps}
                className="font-bold text-[#FDBE20] hover:text-[#FFE07D] underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Reintentar GPS
              </button>
            </div>
          )}

          {/* Aviso de error de API HERE si falló la solicitud */}
          {route?.apiError && !activeField && (
            <div className="bg-[#23180C]/95 backdrop-blur-md border border-[#E97F35] rounded-xl px-3 py-2 text-xs text-[#FDBE20] flex items-center justify-between gap-2 shadow-xl">
              <span className="leading-snug">{route.apiError}</span>
              <button
                type="button"
                onClick={() => setShowHereConfigModal(true)}
                className="font-bold text-[#FDBE20] underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Revisar
              </button>
            </div>
          )}

          {/* Alerta crítica si la ruta no es segura (NOM-012 Full o restricción crítica HERE) */}
          {route && !route.safe && route.alertMessage && !activeField && (
            <div
              role="alert"
              className="bg-[#281314]/95 backdrop-blur-md border-2 border-[#E97F35] rounded-2xl p-3.5 shadow-2xl"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 text-[#E97F35] shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-bold text-white leading-snug">
                    {route.alertMessage}
                  </p>
                  {route.alternateSuggestion && (
                    <p className="text-[11px] sm:text-xs text-slate-200/90 mt-1 leading-relaxed">
                      {route.alternateSuggestion}
                    </p>
                  )}
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handlePickDestination(MEXICAN_DESTINATIONS[0])}
                      className="min-h-[36px] px-3 rounded-xl bg-[#E97F35] hover:bg-[#D76E25] text-[#0E1820] font-bold text-xs transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Usar Corredor Federal ET
                    </button>
                    <button
                      type="button"
                      onClick={onBackToUnit}
                      className="min-h-[36px] px-3 rounded-xl bg-[#1A2C3A] hover:bg-[#243949] border border-[#243949] text-slate-100 font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Cambiar Unidad
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Contenedor del mapa: flex-1 min-h-0 garantiza que ocupe todo el espacio libre sin empujar el botón inferior fuera de pantalla */}
      <div className="relative flex-1 min-h-0 w-full">
        <LeafletMap
          center={origin}
          liveGpsCoords={liveGpsCoords}
          gpsSource={gpsSource}
          route={route}
          alternateRoutes={routes}
          activeRouteIndex={selectedRouteIndex}
          onSelectRouteIndex={onSelectRouteIndex}
          incidents={incidents}
          isNavigating={false}
          onRecenter={onRecenterGps}
        />
      </div>

      {/* Panel inferior compacto: pide asignar destino si aún no hay viaje, o muestra resumen + "Iniciar Navegación" */}
      <section
        aria-label="Resumen de ruta segura"
        className="shrink-0 relative lg:absolute lg:bottom-4 lg:left-4 lg:w-[430px] z-[480] bg-[#14222D]/98 backdrop-blur-md border-t lg:border border-[#243949] lg:rounded-2xl px-3.5 pt-2.5 pb-3.5 sm:px-4 sm:py-3.5 shadow-2xl"
      >
        {!selectedDestination || !route ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-[#7ED21B]/15 text-[#7ED21B] border border-[#7ED21B]/45 flex items-center justify-center shrink-0">
                  {isCalculatingRoute ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <MapPin className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white leading-tight truncate">
                    {isCalculatingRoute ? 'Calculando ruta segura...' : 'Asigna tu viaje para iniciar'}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate font-mono tabular-nums mt-0.5">
                    {truck.shortName} · {truck.height.toFixed(2)}m · {truck.weight}t · {truck.axles} ejes
                  </p>
                </div>
              </div>

              {authorizedRoutes.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerTab('routes');
                    setShowFleetDrawer(true);
                  }}
                  className="text-xs font-bold text-[#FDBE20] hover:text-[#FFE07D] flex items-center gap-1 whitespace-nowrap cursor-pointer min-h-[34px] px-2.5 rounded-lg bg-[#0E1820] border border-[#243949] shrink-0"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>Flotilla ({authorizedRoutes.length})</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setIsSearchExpanded(true);
                setActiveField('destination');
              }}
              className="w-full min-h-[48px] sm:min-h-[52px] rounded-xl bg-[#7ED21B] hover:bg-[#6EC012] active:scale-[0.985] text-[#0E1820] font-bold text-base flex items-center justify-center gap-2 shadow-lg shadow-black/45 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDBE20]"
            >
              <Search className="w-5 h-5" />
              <span>Asignar Destino</span>
            </button>
          </div>
        ) : (
          <>
            {/* Selector compacto de rutas alternas */}
            {routes.length > 1 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 mb-2">
                {routes.map((opt, idx) => {
                  const isSelected = idx === selectedRouteIndex;
                  return (
                    <button
                      key={opt.id || idx}
                      type="button"
                      onClick={() => onSelectRouteIndex(idx)}
                      className={`rounded-xl px-2.5 py-1.5 text-left border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#7ED21B]/15 border-[#7ED21B] text-white'
                          : 'bg-[#0E1820] border-[#243949] text-slate-300 hover:border-[#324E63]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-semibold truncate text-slate-300">
                          {opt.routeLabel || `Ruta ${idx + 1}`}
                        </span>
                        <span className="text-[10px] font-mono tabular-nums text-[#FDBE20] shrink-0">
                          {opt.tollsCount > 0 ? `$${opt.estimatedTollsMXN}` : 'Libre'}
                        </span>
                      </div>
                      <p className="text-xs font-mono tabular-nums font-bold text-white truncate">
                        {formatDuration(opt.durationMinutes)} · {opt.distanceKm} km
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Resumen principal en una sola fila compacta */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                    route.safe
                      ? 'bg-[#7ED21B]/20 text-[#7ED21B] border border-[#7ED21B]/50'
                      : 'bg-[#E97F35]/20 text-[#E97F35] border border-[#E97F35]/60'
                  }`}
                >
                  {isCalculatingRoute ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Truck className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-bold text-white font-mono tabular-nums">
                    {isCalculatingRoute ? (
                      <span className="font-sans text-xs text-[#FDBE20]">Calculando ruta segura...</span>
                    ) : (
                      <>
                        <span>{route.distanceKm} km</span>
                        <span className="text-slate-500">·</span>
                        <span>{formatDuration(route.durationMinutes)}</span>
                        <span className="text-slate-500">·</span>
                        <span className="text-[#FDBE20] truncate">
                          {route.tollsCount > 0 ? `$${route.estimatedTollsMXN}` : 'Sin casetas'}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 truncate font-mono tabular-nums">
                    {route.safe ? 'Segura' : 'Restringida'} · {truck.shortName} ({truck.height.toFixed(2)}m · {truck.weight}t)
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowRouteDetails((v) => !v)}
                className="text-xs font-bold text-[#FDBE20] hover:text-[#FFE07D] flex items-center gap-1 whitespace-nowrap cursor-pointer min-h-[34px] px-2 rounded-lg bg-[#0E1820] border border-[#243949] shrink-0"
              >
                <span>Detalles ({route.maneuvers.length})</span>
                {showRouteDetails ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {/* Bloque desplegable de desglose, alertas de puentes/gálibos y maniobras paso a paso */}
            {showRouteDetails && (
              <div className="mt-2.5 space-y-2">
                <div className="rounded-xl bg-[#0E1820] border border-[#243949] px-3 py-2 text-xs text-slate-200 font-mono tabular-nums space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400 font-sans">Proveedor / Ejes:</span>
                    <span className="font-semibold text-white">
                      {route.provider === 'here-v8' ? 'HERE Truck v8' : 'Demo MX'} · {truck.axles} ejes
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400 font-sans">Casetas estimadas:</span>
                    <span className="font-semibold text-[#FDBE20]">
                      {route.tollsCount > 0
                        ? `${route.tollsCount} ($${route.estimatedTollsMXN} MXN)`
                        : 'Sin casetas detectadas'}
                    </span>
                  </div>
                </div>

                {route.avoidedRestrictions.length > 0 && (
                  <div className="rounded-xl bg-[#23180C]/80 border border-[#E97F35]/40 px-3 py-2 space-y-1">
                    {route.avoidedRestrictions.slice(0, 2).map((alert) => (
                      <div key={alert.id} className="flex items-center gap-2 text-xs text-[#FDBE20]">
                        <AlertTriangle className="w-3.5 h-3.5 text-[#E97F35] shrink-0" />
                        <span className="truncate">{alert.title}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="max-h-32 overflow-y-auto rounded-xl bg-[#0E1820] border border-[#243949] divide-y divide-[#243949]">
                  {route.maneuvers.map((step, idx) => (
                    <div key={step.id} className="px-3 py-1.5 text-xs">
                      <p className="font-semibold text-slate-100 leading-snug">
                        {idx + 1}. {step.instruction}
                      </p>
                      <p className="text-slate-400 mt-0.5 font-mono tabular-nums text-[11px]">
                        {step.subInstruction}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Botón principal SIEMPRE visible sin scroll en cualquier pantalla móvil */}
            <button
              type="button"
              disabled={!route.safe || isCalculatingRoute}
              onClick={() => setShowChecklistModal(true)}
              className={`mt-2.5 w-full min-h-[48px] sm:min-h-[52px] rounded-xl font-bold text-base flex items-center justify-center gap-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDBE20] ${
                route.safe && !isCalculatingRoute
                  ? 'bg-[#7ED21B] hover:bg-[#6EC012] active:scale-[0.985] text-[#0E1820] shadow-lg shadow-black/45 cursor-pointer'
                  : 'bg-[#1A2C3A] text-slate-500 border border-[#243949] cursor-not-allowed'
              }`}
            >
              <Navigation className="w-5 h-5" />
              <span>{route.safe ? 'Iniciar Navegación' : 'Ruta bloqueada para unidad'}</span>
            </button>
          </>
        )}
      </section>

      {/* Modal opcional de Checklist Pre-Viaje (10 segundos) antes de iniciar navegación */}
      {showChecklistModal && (
        <div
          className="fixed inset-0 z-[770] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="checklist-modal-title"
        >
          <div className="w-full sm:max-w-md bg-[#14222D] border-t sm:border border-[#243949] rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl space-y-4">
            <div className="w-10 h-1.5 bg-[#243949] rounded-full mx-auto sm:hidden" />

            <div className="flex items-center justify-between">
              <div>
                <h2 id="checklist-modal-title" className="text-lg font-bold text-white">
                  Checklist Rápido Pre-Viaje
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Queda registrado en tu bitácora del viaje ({truck.shortName})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowChecklistModal(false)}
                aria-label="Cerrar checklist"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-[#1A2C3A] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {(
                [
                  {
                    key: 'brakesAirOk',
                    label: 'Presión de aire, frenos y acoplamiento revisados',
                  },
                  {
                    key: 'lightsTiresOk',
                    label: 'Llantas, luces de gálibo y espejos en orden',
                  },
                  {
                    key: 'heightVerified',
                    label: `Altura real verificada (${truck.height.toFixed(2)}m · ${truck.weight}t)`,
                  },
                  {
                    key: 'cartaPorteReady',
                    label: 'Licencia federal y Carta Porte / documentos a bordo',
                  },
                ] as const
              ).map((item) => {
                const checked = checklist[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => toggleChecklistItem(item.key)}
                    className={`w-full min-h-[50px] px-3.5 py-2.5 rounded-xl border flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      checked
                        ? 'bg-[#7ED21B]/12 border-[#7ED21B]/60 text-white'
                        : 'bg-[#0E1820] border-[#243949] text-slate-300'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="w-5 h-5 text-[#7ED21B] shrink-0" />
                    ) : (
                      <Square className="w-5 h-5 text-slate-500 shrink-0" />
                    )}
                    <span className="text-sm font-medium leading-snug">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowChecklistModal(false);
                  onStartNavigation(checklist);
                }}
                className="w-full min-h-[52px] rounded-xl bg-[#7ED21B] hover:bg-[#6EC012] text-[#0E1820] font-bold text-base flex items-center justify-center gap-2 cursor-pointer"
              >
                <Navigation className="w-5 h-5" />
                <span>Confirmar e Iniciar Viaje</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowChecklistModal(false);
                  onStartNavigation(undefined);
                }}
                className="w-full min-h-[44px] rounded-xl bg-[#1A2C3A] hover:bg-[#243949] text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Omitir checklist e iniciar directo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal discreto de instrucciones de configuración para HERE Technologies */}
      {showHereConfigModal && (
        <div
          className="fixed inset-0 z-[760] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="here-config-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#14222D] border border-[#243949] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 id="here-config-title" className="text-base font-bold text-white">
                Conexión HERE Technologies (v8)
              </h2>
              <button
                type="button"
                onClick={() => setShowHereConfigModal(false)}
                aria-label="Cerrar instrucciones"
                className="w-9 h-9 rounded-lg bg-[#1A2C3A] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs sm:text-sm text-slate-300 space-y-2.5 leading-relaxed">
              <p>
                {hasHereApiKey
                  ? 'Variable VITE_HERE_API_KEY detectada. Las búsquedas en México y rutas para camión usan HERE en tiempo real.'
                  : 'Para activar direcciones reales en México y rutas HERE Routing API v8 con tu cuenta gratuita:'}
              </p>

              <ol className="space-y-1.5 text-xs text-slate-300 list-decimal pl-4">
                <li>
                  Crea una REST API Key en <span className="text-white font-semibold">platform.here.com</span> (plan Freemium).
                </li>
                <li>
                  Define <span className="font-mono text-[#7ED21B]">VITE_HERE_API_KEY="tu_api_key"</span> en tu archivo <span className="font-mono text-white">.env</span> local o en las variables de entorno del servidor (Vercel).
                </li>
                <li>
                  Reinicia el servidor de desarrollo y selecciona <span className="text-[#FDBE20] font-semibold">HERE v8</span> arriba del mapa.
                </li>
              </ol>

              {/* Parámetros reales de la unidad actual que se envían a router.hereapi.com/v8/routes */}
              <div className="rounded-xl bg-[#0E1820] border border-[#243949] p-3 font-mono text-[11px] text-slate-300 space-y-1">
                <p className="text-[#FDBE20] font-semibold">Parámetros enviados para {truck.shortName}:</p>
                <p>transportMode=truck · lang=es-MX · alternatives=2</p>
                <p>
                  truck[type]={hereMeta.truckType} · truck[trailerCount]={hereMeta.trailerCount}
                </p>
                <p>
                  truck[height]={Math.round(truck.height * 100)} cm · truck[width]=
                  {Math.round(truck.width * 100)} cm
                </p>
                <p>
                  truck[length]={Math.round(truck.length * 100)} cm · truck[grossWeight]=
                  {Math.round(truck.weight * 1000)} kg
                </p>
                <p>truck[axleCount]={Math.max(2, Math.round(truck.axles))}</p>
                {hereMeta.hazardousGoods && (
                  <p className="text-[#E97F35]">
                    truck[shippedHazardousGoods]={hereMeta.hazardousGoods}
                  </p>
                )}
                {avoidTolls && (
                  <p className="text-[#FDBE20]">avoid[features]=tollRoad</p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowHereConfigModal(false)}
              className="w-full min-h-[46px] rounded-xl bg-[#7ED21B] hover:bg-[#6EC012] text-[#0E1820] font-bold text-sm transition-colors cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      {/* Drawer / Modal de Flotilla: Rutas Autorizadas + Reportes Comunitarios */}
      {showFleetDrawer && (
        <div
          className="fixed inset-0 z-[720] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fleet-drawer-title"
        >
          <div className="w-full sm:max-w-lg max-h-[84vh] bg-[#14222D] border-t sm:border border-[#243949] rounded-t-3xl sm:rounded-3xl p-5 flex flex-col shadow-2xl">
            <div className="w-10 h-1.5 bg-[#243949] rounded-full mx-auto mb-3 sm:hidden" />

            <div className="flex items-center justify-between mb-4">
              <h2 id="fleet-drawer-title" className="text-lg font-bold text-white">
                Centro de Flotilla y Comunidad
              </h2>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteRouteId(null);
                  setShowFleetDrawer(false);
                }}
                aria-label="Cerrar panel"
                className="min-w-[42px] min-h-[42px] rounded-xl bg-[#1A2C3A] text-slate-200 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0E1820] border border-[#243949] mb-4">
              <button
                type="button"
                onClick={() => setDrawerTab('routes')}
                className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  drawerTab === 'routes'
                    ? 'bg-[#7ED21B] text-[#0E1820]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Rutas Autorizadas ({authorizedRoutes.length})
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('reports')}
                className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  drawerTab === 'reports'
                    ? 'bg-[#E97F35] text-[#0E1820]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Reportes en Ruta ({incidents.length})
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-0.5">
              {drawerTab === 'routes' ? (
                <>
                  {selectedDestination && route ? (
                    <form
                      onSubmit={handleSaveAuthRoute}
                      className="p-3.5 rounded-xl bg-[#0E1820] border border-[#243949] space-y-2.5"
                    >
                      <p className="text-xs font-semibold text-slate-200">
                        {user.role === 'admin_flotilla'
                          ? `Asignar ruta actual (${compactOriginLabel.split(' (')[0]} → ${selectedDestination.name.split(' (')[0]})`
                          : `Guardar ruta favorita (${compactOriginLabel.split(' (')[0]} → ${selectedDestination.name.split(' (')[0]})`}
                      </p>

                      {user.role === 'admin_flotilla' && companyDrivers.length > 0 && (
                        <select
                          aria-label="Seleccionar operador de la empresa"
                          value=""
                          onChange={(e) => {
                            if (e.target.value) setDriverInput(e.target.value);
                          }}
                          className="w-full h-10 px-3 rounded-lg bg-[#14222D] border border-[#243949] text-xs font-semibold text-slate-200 focus:outline-none focus:border-[#FDBE20]"
                        >
                          <option value="">Elegir operador registrado de {user.companyName}...</option>
                          {companyDrivers.map((drv) => {
                            const label = `${drv.fullName}${drv.economicNumber ? ` (${drv.economicNumber})` : ''}`;
                            return (
                              <option key={drv.id} value={label}>
                                {label}
                              </option>
                            );
                          })}
                        </select>
                      )}

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={driverInput}
                          onChange={(e) => setDriverInput(e.target.value)}
                          placeholder="Nombre del operador (ej. Luis Pérez Eco-08)"
                          className="flex-1 min-w-0 h-11 px-3 rounded-lg bg-[#14222D] border border-[#243949] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#7ED21B]"
                        />
                        <button
                          type="submit"
                          className="min-h-[44px] px-3.5 rounded-lg bg-[#7ED21B] hover:bg-[#6EC012] text-[#0E1820] text-xs font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>{user.role === 'admin_flotilla' ? 'Asignar' : 'Guardar'}</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-[#0E1820] border border-[#243949] text-xs text-slate-300 leading-relaxed">
                      Asigna primero un destino en el mapa para guardar o despachar una nueva ruta, o activa una ruta autorizada de la lista.
                    </div>
                  )}

                  <div className="space-y-2.5">
                    {sortedAuthorizedRoutes.map((ar) => {
                      const isCompleted = ar.status === 'Completada';
                      const canManage =
                        user.role === 'admin_flotilla' ||
                        !ar.userId ||
                        ar.userId === user.id;
                      const isConfirmingDelete = confirmDeleteRouteId === ar.id;

                      return (
                        <div
                          key={ar.id}
                          className={`p-3.5 rounded-xl border space-y-2.5 ${
                            isCompleted
                              ? 'bg-[#0E1820] border-[#243949] opacity-80'
                              : 'bg-[#1A2C3A] border-[#243949]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="text-sm font-semibold text-white truncate">{ar.title}</p>
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                    isCompleted
                                      ? 'bg-slate-700/60 text-slate-300'
                                      : 'bg-[#7ED21B]/20 text-[#7ED21B]'
                                  }`}
                                >
                                  {ar.status}
                                </span>
                              </div>
                              <p className="text-xs text-slate-400 mt-0.5 truncate">
                                {ar.code} · {ar.assignedDriver}
                              </p>
                              {ar.notes && (
                                <p className="text-xs text-slate-300 mt-1 line-clamp-2">{ar.notes}</p>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                onLaunchAuthorizedRoute(ar);
                                setShowFleetDrawer(false);
                              }}
                              className="min-h-[38px] px-3 rounded-xl bg-[#7ED21B]/15 hover:bg-[#7ED21B]/25 border border-[#7ED21B]/50 text-[#7ED21B] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Activar
                            </button>
                          </div>

                          {canManage && (
                            <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-[#243949]/70">
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleAuthorizedRouteStatus(
                                    ar.id,
                                    isCompleted ? 'Activa' : 'Completada'
                                  )
                                }
                                className="min-h-[34px] px-2.5 rounded-lg bg-[#0E1820] hover:bg-[#14222D] border border-[#243949] text-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                {isCompleted ? (
                                  <>
                                    <RotateCcw className="w-3.5 h-3.5 text-[#FDBE20]" />
                                    <span>Reactivar</span>
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#7ED21B]" />
                                    <span>Completar</span>
                                  </>
                                )}
                              </button>

                              {isConfirmingDelete ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onDeleteAuthorizedRoute(ar.id);
                                      setConfirmDeleteRouteId(null);
                                    }}
                                    className="min-h-[34px] px-2.5 rounded-lg bg-[#E97F35] text-[#0E1820] text-[11px] font-bold cursor-pointer"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteRouteId(null)}
                                    className="min-h-[34px] px-2 rounded-lg bg-[#0E1820] border border-[#243949] text-slate-300 text-[11px] font-semibold cursor-pointer"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteRouteId(ar.id)}
                                  aria-label={`Eliminar ruta ${ar.code}`}
                                  className="min-h-[34px] px-2.5 rounded-lg bg-[#0E1820] hover:bg-[#E97F35]/20 border border-[#243949] text-slate-400 hover:text-[#E97F35] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Eliminar</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="space-y-2.5">
                  {incidents.map((inc) => (
                    <div
                      key={inc.id}
                      className="p-3.5 rounded-xl bg-[#1A2C3A] border border-[#243949] space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-sm font-bold text-white block">{inc.label}</span>
                          <span className="text-xs font-mono text-slate-400">
                            {inc.reportedBy || 'Operador'} · {inc.timestamp}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onResolveIncident(inc.id)}
                          className="min-h-[36px] px-2.5 rounded-lg bg-[#7ED21B]/15 hover:bg-[#7ED21B]/25 border border-[#7ED21B]/50 text-[#7ED21B] text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Ya no está</span>
                        </button>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {inc.comment || 'Incidencia reportada en carretera.'}
                      </p>
                    </div>
                  ))}
                  {incidents.length === 0 && (
                    <p className="text-sm text-slate-400 text-center py-6">
                      Sin reportes activos en este corredor.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
