import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleDot,
  ClipboardList,
  Coins,
  Flame,
  Info,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  Search,
  ShieldAlert,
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
  RouteResult,
  RoutingMode,
  TruckProfile,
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
  truck: TruckProfile;
  origin: LatLng;
  liveGpsCoords: LatLng;
  selectedOrigin: OriginOption;
  gpsSource: 'gps' | 'simulated';
  gpsNotice: string | null;
  selectedDestination: DestinationOption;
  route: RouteResult;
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
  onSelectDestination: (dest: DestinationOption) => void;
  onLaunchAuthorizedRoute: (authRoute: AuthorizedRoute) => void;
  onAuthorizeCurrentRoute: (driverName: string) => void;
  onResolveIncident: (incidentId: string) => void;
  onToggleVoice: () => void;
  onReplayVoice: () => void;
  onBackToUnit: () => void;
  onStartNavigation: () => void;
  onRecenterGps: () => void;
}

export const MapView: React.FC<MapViewProps> = ({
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
  onResolveIncident,
  onToggleVoice,
  onReplayVoice,
  onBackToUnit,
  onStartNavigation,
  onRecenterGps,
}) => {
  const [originQuery, setOriginQuery] = useState('');
  const [destinationQuery, setDestinationQuery] = useState('');
  const [activeField, setActiveField] = useState<'origin' | 'destination' | null>(null);

  // Resultados en vivo de HERE Autosuggest / Geocoding API v1
  const [hereResults, setHereResults] = useState<HerePlaceSuggestion[]>([]);
  const [isSearchingHere, setIsSearchingHere] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [showFleetDrawer, setShowFleetDrawer] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'routes' | 'reports'>('routes');
  const [driverInput, setDriverInput] = useState('');
  const [showHereConfigModal, setShowHereConfigModal] = useState(false);
  const [showManeuversPreview, setShowManeuversPreview] = useState(false);

  const activeQuery = activeField === 'origin' ? originQuery : destinationQuery;
  const hereMeta = useMemo(() => getHereTruckMetadata(truck), [truck]);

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

  const handlePickOrigin = (orig: OriginOption) => {
    onSelectOrigin(orig);
    setOriginQuery('');
    setHereResults([]);
    setActiveField(null);
  };

  const handlePickDestination = (dest: DestinationOption) => {
    onSelectDestination(dest);
    setDestinationQuery('');
    setHereResults([]);
    setActiveField(null);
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
    const cleaned = driverInput.trim() || 'Operador asignado';
    onAuthorizeCurrentRoute(cleaned);
    setDriverInput('');
  };

  return (
    <div className="relative h-[100dvh] w-full bg-[#11131A] overflow-hidden flex flex-col">
      {/* Barra superior flotante: Origen / Destino con HERE Autosuggest + Modo Demo/HERE + Evitar casetas */}
      <header className="absolute top-0 left-0 right-0 z-[500] p-3 sm:p-4 pointer-events-none">
        <div className="max-w-xl lg:max-w-md pointer-events-auto space-y-2">
          <div className="bg-[#181C27]/95 backdrop-blur-md border border-slate-700/80 rounded-2xl p-2.5 shadow-2xl space-y-2">
            {/* Fila de controles */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onBackToUnit}
                aria-label="Cambiar unidad"
                className="min-w-[42px] min-h-[42px] rounded-xl bg-[#222837] hover:bg-[#2C3346] text-slate-100 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              {/* Selector interactivo Modo Demo / HERE API v8 */}
              <div className="flex items-center p-1 rounded-xl bg-[#11141C] border border-slate-800 flex-1 min-w-0">
                <button
                  type="button"
                  onClick={() => handleModeClick('here')}
                  className={`flex-1 min-h-[34px] px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap truncate cursor-pointer ${
                    routingMode === 'here'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  HERE API v8
                </button>
                <button
                  type="button"
                  onClick={() => handleModeClick('demo')}
                  className={`flex-1 min-h-[34px] px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap truncate cursor-pointer ${
                    routingMode === 'demo'
                      ? 'bg-[#1EA463] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Modo Demo
                </button>
              </div>

              {/* Botón discreto de configuración HERE */}
              <button
                type="button"
                onClick={() => setShowHereConfigModal(true)}
                aria-label="Instrucciones de configuración HERE API"
                title="Configuración HERE API Key"
                className={`min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                  hasHereApiKey
                    ? 'bg-sky-500/15 text-sky-400 border border-sky-500/35 hover:bg-sky-500/25'
                    : 'bg-[#222837] text-amber-300 hover:bg-[#2C3346]'
                }`}
              >
                <Info className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => setShowFleetDrawer(true)}
                aria-label="Flotilla y reportes comunitarios"
                className="min-w-[42px] min-h-[42px] rounded-xl bg-[#222837] hover:bg-[#2C3346] text-slate-100 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <ClipboardList className="w-5 h-5" />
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
                className={`min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                  voiceEnabled
                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/35 hover:bg-emerald-500/25'
                    : 'bg-[#222837] text-slate-400 hover:text-white'
                }`}
              >
                {voiceEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
              </button>
            </div>

            {/* Buscador real de Origen (HERE Autosuggest + accesos rápidos) */}
            <div className="space-y-1.5">
              <div className="relative">
                <CircleDot className="w-4 h-4 text-sky-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                  placeholder="Origen: ciudad, parque industrial o dirección en México..."
                  aria-label="Buscar origen"
                  className="w-full h-10 pl-9 pr-8 rounded-xl bg-[#11141C] border border-slate-800 text-sm font-medium text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500 truncate"
                />
                {activeField === 'origin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setOriginQuery('');
                      setActiveField(null);
                    }}
                    aria-label="Cerrar búsqueda de origen"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Buscador real de Destino (HERE Autosuggest + accesos rápidos) */}
              <div className="relative">
                <Search className="w-4 h-4 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={activeField === 'destination' ? destinationQuery : selectedDestination.name}
                  onFocus={() => {
                    setActiveField('destination');
                    setDestinationQuery('');
                  }}
                  onChange={(e) => {
                    setDestinationQuery(e.target.value);
                    setActiveField('destination');
                  }}
                  placeholder="Destino: CEDIS, parque industrial o dirección en México..."
                  aria-label="Buscar destino"
                  className="w-full h-11 pl-9 pr-8 rounded-xl bg-[#11141C] border border-slate-700/80 text-sm font-medium text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 truncate"
                />
                {activeField === 'destination' && (
                  <button
                    type="button"
                    onClick={() => {
                      setDestinationQuery('');
                      setActiveField(null);
                    }}
                    aria-label="Cerrar búsqueda de destino"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Opciones rápidas de ruteo pesado: Evitar casetas + indicador HAZMAT activo */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                role="switch"
                aria-checked={avoidTolls}
                onClick={onToggleAvoidTolls}
                className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  avoidTolls
                    ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                    : 'bg-[#11141C] border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                <Coins className="w-3.5 h-3.5 shrink-0" />
                <span>{avoidTolls ? 'Evitando casetas' : 'Evitar casetas'}</span>
              </button>

              {truck.hazmat && (
                <button
                  type="button"
                  onClick={onBackToUnit}
                  className="min-h-[36px] px-2.5 rounded-xl bg-orange-500/15 border border-orange-500/40 text-orange-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Flame className="w-3.5 h-3.5 shrink-0" />
                  <span>HAZMAT Activo</span>
                </button>
              )}

              {!hasHereApiKey && !truck.hazmat && (
                <button
                  type="button"
                  onClick={() => setShowHereConfigModal(true)}
                  className="text-sky-400 hover:text-sky-300 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ml-auto"
                >
                  Activar HERE Key
                </button>
              )}
            </div>
          </div>

          {/* Lista desplegable unificada: Resultados HERE Autosuggest en vivo + Corredores frecuentes */}
          {activeField && (
            <div className="bg-[#181C27]/98 backdrop-blur-md border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden max-h-[50vh] overflow-y-auto">
              <div className="px-3.5 py-2 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400">
                <span>
                  {activeField === 'origin' ? 'Seleccionar origen en México' : 'Seleccionar destino en México'}
                </span>
                <span className="font-mono">
                  {hasHereApiKey ? 'HERE Autosuggest MX' : gpsSource === 'gps' ? 'GPS Activo' : 'Demo MX'}
                </span>
              </div>

              {isSearchingHere && (
                <div className="px-4 py-3.5 flex items-center gap-2.5 text-xs text-sky-300 border-b border-slate-800/80">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Buscando direcciones y parques industriales en HERE México...</span>
                </div>
              )}

              {searchError && (
                <div className="px-4 py-2.5 text-xs text-amber-300 bg-amber-500/10 border-b border-amber-500/20">
                  {searchError}
                </div>
              )}

              {/* Resultados reales de HERE Autosuggest / Geocoding */}
              {hereResults.length > 0 && (
                <div>
                  <div className="px-3.5 py-1.5 text-[11px] font-semibold text-sky-400 bg-[#121621] border-b border-slate-800/80">
                    Resultados reales en México (HERE Geocoding)
                  </div>
                  <ul className="divide-y divide-slate-800/80">
                    {hereResults.map((place) => (
                      <li key={place.id}>
                        <button
                          type="button"
                          onClick={() => handlePickHerePlace(place)}
                          className="w-full text-left px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-[#212736] transition-colors cursor-pointer min-h-[56px]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <MapPin
                                className={`w-4 h-4 shrink-0 ${
                                  place.isUrbanCDMX ? 'text-orange-400' : 'text-sky-400'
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
                <div className="px-3.5 py-1.5 text-[11px] font-semibold text-slate-400 bg-[#121621] border-b border-slate-800/80">
                  {activeField === 'origin' ? 'Puntos de partida frecuentes' : 'Corredores logísticos frecuentes'}
                </div>
                <ul className="divide-y divide-slate-800/80">
                  {activeField === 'origin'
                    ? filteredOrigins.map((orig) => (
                        <li key={orig.id}>
                          <button
                            type="button"
                            onClick={() => handlePickOrigin(orig)}
                            className={`w-full text-left px-3.5 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer min-h-[52px] ${
                              orig.id === selectedOrigin.id ? 'bg-sky-500/15' : 'hover:bg-[#212736]'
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
                        const isActive = dest.id === selectedDestination.id;
                        return (
                          <li key={dest.id}>
                            <button
                              type="button"
                              onClick={() => handlePickDestination(dest)}
                              className={`w-full text-left px-3.5 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer min-h-[56px] ${
                                isActive ? 'bg-emerald-500/12' : 'hover:bg-[#212736]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <MapPin
                                    className={`w-4 h-4 shrink-0 ${
                                      dest.requiresUrbanCDMX ? 'text-orange-400' : 'text-emerald-400'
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
          {gpsNotice && (
            <div className="bg-[#1B2233]/95 backdrop-blur-md border border-sky-500/45 rounded-xl px-3.5 py-2.5 text-xs text-sky-100 flex items-center justify-between gap-2 shadow-xl">
              <span className="leading-snug">{gpsNotice}</span>
              <button
                type="button"
                onClick={onRecenterGps}
                className="font-semibold text-sky-300 hover:text-sky-200 underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Reintentar GPS
              </button>
            </div>
          )}

          {/* Aviso de error de API HERE si falló la solicitud */}
          {route.apiError && (
            <div className="bg-amber-950/90 backdrop-blur-md border border-amber-500/60 rounded-xl px-3.5 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-2 shadow-xl">
              <span className="leading-snug">{route.apiError}</span>
              <button
                type="button"
                onClick={() => setShowHereConfigModal(true)}
                className="font-semibold text-amber-300 underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Revisar
              </button>
            </div>
          )}

          {/* Alerta crítica si la ruta no es segura (NOM-012 Full o restricción crítica HERE) */}
          {!route.safe && route.alertMessage && (
            <div
              role="alert"
              className="bg-[#2B1215]/95 backdrop-blur-md border-2 border-red-500 rounded-2xl p-4 shadow-2xl"
            >
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-6 h-6 text-red-400 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-red-200 leading-snug">
                    {route.alertMessage}
                  </p>
                  {route.alternateSuggestion && (
                    <p className="text-xs text-red-100/85 mt-1.5 leading-relaxed">
                      {route.alternateSuggestion}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handlePickDestination(MEXICAN_DESTINATIONS[0])}
                      className="min-h-[40px] px-3.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold text-xs transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Usar Corredor Federal ET
                    </button>
                    <button
                      type="button"
                      onClick={onBackToUnit}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#1F2430] hover:bg-[#2A3142] border border-slate-700 text-slate-100 font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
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

      {/* Contenedor del mapa */}
      <div className="relative flex-1 min-h-[64vh] w-full">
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

      {/* Panel inferior de resumen de ruta, selector de rutas alternas, avisos y maniobras */}
      <section
        aria-label="Resumen de ruta segura"
        className="relative lg:absolute lg:bottom-5 lg:left-4 lg:w-[440px] z-[480] bg-[#181C27]/98 backdrop-blur-md border-t lg:border border-slate-700/80 lg:rounded-2xl px-4 pt-3 pb-5 shadow-2xl"
      >
        <div className="w-10 h-1 bg-slate-700 rounded-full mx-auto mb-3 lg:hidden" />

        {/* Pestañas de comparación de rutas alternas (HERE alternatives=2 / Demo) */}
        {routes.length > 1 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 mb-3">
            {routes.map((opt, idx) => {
              const isSelected = idx === selectedRouteIndex;
              return (
                <button
                  key={opt.id || idx}
                  type="button"
                  onClick={() => onSelectRouteIndex(idx)}
                  className={`rounded-xl px-2.5 py-2 text-left border transition-colors cursor-pointer min-h-[52px] ${
                    isSelected
                      ? 'bg-emerald-500/15 border-emerald-500 text-white'
                      : 'bg-[#11141C] border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <p className="text-[11px] font-semibold truncate">
                    {opt.routeLabel || `Ruta ${idx + 1}`}
                  </p>
                  <p className="text-xs font-mono tabular-nums font-bold text-white mt-0.5 truncate">
                    {formatDuration(opt.durationMinutes)} · {opt.distanceKm} km
                  </p>
                  <p className="text-[10px] font-mono tabular-nums text-slate-400 truncate">
                    {opt.tollsCount > 0 ? `$${opt.estimatedTollsMXN} MXN` : 'Sin casetas'}
                  </p>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                route.safe
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                  : 'bg-red-500/20 text-red-400 border border-red-500/40'
              }`}
            >
              {isCalculatingRoute ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Truck className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white truncate">
                {isCalculatingRoute
                  ? 'Calculando con HERE Truck v8...'
                  : route.safe
                    ? `Ruta Segura · ${truck.shortName}`
                    : `Ruta Restringida · ${truck.shortName}`}
              </h2>
              <p className="text-xs text-slate-400 truncate font-mono tabular-nums">
                {truck.height.toFixed(2)}m · {truck.weight}t · {truck.axles} ejes ·{' '}
                {route.provider === 'here-v8' ? 'HERE v8' : 'Demo'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowManeuversPreview((v) => !v)}
            className="text-xs font-semibold text-sky-400 hover:text-sky-300 flex items-center gap-1 whitespace-nowrap cursor-pointer min-h-[36px] px-1.5"
          >
            <span>Maniobras ({route.maneuvers.length})</span>
            {showManeuversPreview ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Vista previa desplegable de maniobras en español (lang=es-MX) */}
        {showManeuversPreview && (
          <div className="mt-3 max-h-36 overflow-y-auto rounded-xl bg-[#11141C] border border-slate-800 divide-y divide-slate-800/80">
            {route.maneuvers.map((step, idx) => (
              <div key={step.id} className="px-3 py-2 text-xs">
                <p className="font-semibold text-slate-100 leading-snug">
                  {idx + 1}. {step.instruction}
                </p>
                <p className="text-slate-400 mt-0.5 font-mono tabular-nums">
                  {step.subInstruction}
                </p>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 space-y-1 text-sm text-slate-200 font-mono tabular-nums">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 font-sans">Distancia:</span>
            <span className="font-semibold text-white">{route.distanceKm} km</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400 font-sans">Tiempo estimado (pesado):</span>
            <span className="font-semibold text-white">
              {formatDuration(route.durationMinutes)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400 font-sans">Casetas:</span>
            <span className="font-semibold text-white">
              {route.tollsCount > 0
                ? `${route.tollsCount} (estimado $${route.estimatedTollsMXN} MXN)`
                : 'Sin casetas detectadas'}
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={!route.safe || isCalculatingRoute}
          onClick={onStartNavigation}
          className={`mt-4 w-full min-h-[52px] rounded-xl font-semibold text-base flex items-center justify-center gap-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
            route.safe && !isCalculatingRoute
              ? 'bg-[#1EA463] hover:bg-[#199458] active:scale-[0.985] text-white shadow-lg shadow-emerald-950/50 cursor-pointer'
              : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
          }`}
        >
          <Navigation className="w-5 h-5" />
          <span>{route.safe ? 'Iniciar Navegación' : 'Ruta bloqueada para unidad'}</span>
        </button>

        {/* Avisos / Restricciones evitadas o detectadas por HERE */}
        {route.avoidedRestrictions.length > 0 && (
          <div className="mt-3 pt-2.5 border-t border-slate-800 space-y-1.5">
            {route.avoidedRestrictions.slice(0, 2).map((alert) => (
              <div
                key={alert.id}
                className="flex items-center gap-2 text-xs text-amber-300"
              >
                <AlertTriangle className="w-4 h-4 text-orange-400 shrink-0" />
                <span className="truncate">{alert.title}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal discreto de instrucciones de configuración para HERE Technologies */}
      {showHereConfigModal && (
        <div
          className="fixed inset-0 z-[760] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="here-config-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#181C27] border border-slate-700 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 id="here-config-title" className="text-base font-bold text-white">
                Conexión HERE Technologies (v8)
              </h2>
              <button
                type="button"
                onClick={() => setShowHereConfigModal(false)}
                aria-label="Cerrar instrucciones"
                className="w-9 h-9 rounded-lg bg-[#242A3A] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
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
                  Define <span className="font-mono text-emerald-300">VITE_HERE_API_KEY="tu_api_key"</span> en tu archivo <span className="font-mono text-white">.env</span> local o en las variables de entorno de Vercel / AI Studio Secrets.
                </li>
                <li>
                  Reinicia el servidor de desarrollo y selecciona <span className="text-sky-300 font-semibold">HERE API v8</span> arriba del mapa.
                </li>
              </ol>

              {/* Parámetros reales de la unidad actual que se envían a router.hereapi.com/v8/routes */}
              <div className="rounded-xl bg-[#11141C] border border-slate-800 p-3 font-mono text-[11px] text-slate-300 space-y-1">
                <p className="text-sky-400 font-semibold">Parámetros enviados para {truck.shortName}:</p>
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
                  <p className="text-orange-300">
                    truck[shippedHazardousGoods]={hereMeta.hazardousGoods}
                  </p>
                )}
                {avoidTolls && (
                  <p className="text-amber-300">avoid[features]=tollRoad</p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowHereConfigModal(false)}
              className="w-full min-h-[46px] rounded-xl bg-[#1EA463] hover:bg-[#199458] text-white font-semibold text-sm transition-colors cursor-pointer"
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
          <div className="w-full sm:max-w-lg max-h-[84vh] bg-[#181C27] border-t sm:border border-slate-700 rounded-t-3xl sm:rounded-3xl p-5 flex flex-col shadow-2xl">
            <div className="w-10 h-1.5 bg-slate-600 rounded-full mx-auto mb-3 sm:hidden" />

            <div className="flex items-center justify-between mb-4">
              <h2 id="fleet-drawer-title" className="text-lg font-bold text-white">
                Centro de Flotilla y Comunidad
              </h2>
              <button
                type="button"
                onClick={() => setShowFleetDrawer(false)}
                aria-label="Cerrar panel"
                className="min-w-[42px] min-h-[42px] rounded-xl bg-[#242A3A] text-slate-200 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#11141C] border border-slate-800 mb-4">
              <button
                type="button"
                onClick={() => setDrawerTab('routes')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  drawerTab === 'routes'
                    ? 'bg-[#1EA463] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Rutas Autorizadas ({authorizedRoutes.length})
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('reports')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  drawerTab === 'reports'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Reportes en Ruta ({incidents.length})
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-0.5">
              {drawerTab === 'routes' ? (
                <>
                  <form
                    onSubmit={handleSaveAuthRoute}
                    className="p-3.5 rounded-xl bg-[#11141C] border border-slate-800 space-y-2.5"
                  >
                    <p className="text-xs font-semibold text-slate-200">
                      Autorizar ruta actual ({selectedOrigin.name.split(' (')[0]} →{' '}
                      {selectedDestination.name.split(' (')[0]})
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={driverInput}
                        onChange={(e) => setDriverInput(e.target.value)}
                        placeholder="Nombre del operador (ej. Luis Pérez Eco-08)"
                        className="flex-1 min-w-0 h-11 px-3 rounded-lg bg-[#1A1F2B] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="submit"
                        className="min-h-[44px] px-3.5 rounded-lg bg-[#1EA463] hover:bg-[#199458] text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Asignar</span>
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2.5">
                    {authorizedRoutes.map((ar) => (
                      <div
                        key={ar.id}
                        className="p-3.5 rounded-xl bg-[#1F2534] border border-slate-800 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">{ar.title}</p>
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
                          className="min-h-[40px] px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Activar
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="space-y-2.5">
                  {incidents.map((inc) => (
                    <div
                      key={inc.id}
                      className="p-3.5 rounded-xl bg-[#1F2534] border border-slate-800 space-y-2"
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
                          className="min-h-[36px] px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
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
