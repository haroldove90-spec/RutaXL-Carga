import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  MapPin,
  Navigation,
  Search,
  ShieldAlert,
  Truck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DestinationOption,
  IncidentReport,
  LatLng,
  RouteResult,
  TruckProfile,
} from '../types';
import { formatDuration, MEXICAN_DESTINATIONS } from '../utils/routing';
import { LeafletMap } from './LeafletMap';

interface MapViewProps {
  truck: TruckProfile;
  origin: LatLng;
  gpsSource: 'gps' | 'simulated';
  selectedDestination: DestinationOption;
  route: RouteResult;
  incidents: IncidentReport[];
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  onReplayVoice: () => void;
  onSelectDestination: (dest: DestinationOption) => void;
  onBackToUnit: () => void;
  onStartNavigation: () => void;
  onRecenterGps: () => void;
}

export const MapView: React.FC<MapViewProps> = ({
  truck,
  origin,
  gpsSource,
  selectedDestination,
  route,
  incidents,
  voiceEnabled,
  onToggleVoice,
  onReplayVoice,
  onSelectDestination,
  onBackToUnit,
  onStartNavigation,
  onRecenterGps,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const filteredDestinations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return MEXICAN_DESTINATIONS;
    return MEXICAN_DESTINATIONS.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.region.toLowerCase().includes(q) ||
        d.highwayCode.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const handlePickDestination = (dest: DestinationOption) => {
    onSelectDestination(dest);
    setSearchQuery('');
    setIsSearchOpen(false);
  };

  const handleUseSafeAlternate = () => {
    const safeEtDest = MEXICAN_DESTINATIONS[0]; // CEDIS Querétaro (Autopista 57D · Red ET)
    onSelectDestination(safeEtDest);
  };

  return (
    <div className="relative h-[100dvh] w-full bg-[#11131A] overflow-hidden flex flex-col">
      {/* Barra superior flotante de búsqueda de destino y regreso a unidad */}
      <header className="absolute top-0 left-0 right-0 z-[500] p-3 sm:p-4 pointer-events-none">
        <div className="max-w-xl lg:max-w-md pointer-events-auto space-y-2">
          <div className="bg-[#181C27]/95 backdrop-blur-md border border-slate-700/80 rounded-2xl p-2 shadow-2xl flex items-center gap-2">
            <button
              type="button"
              onClick={onBackToUnit}
              aria-label="Cambiar unidad"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#222837] hover:bg-[#2C3346] text-slate-100 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={isSearchOpen ? searchQuery : selectedDestination.name}
                onFocus={() => setIsSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchOpen(true);
                }}
                placeholder="Buscar destino logístico en México..."
                aria-label="Buscar destino"
                className="w-full h-11 pl-9 pr-8 rounded-xl bg-[#11141C] border border-slate-700/80 text-sm font-medium text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 truncate"
              />
              {isSearchOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setIsSearchOpen(false);
                  }}
                  aria-label="Cerrar buscador"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                if (voiceEnabled) {
                  onReplayVoice();
                } else {
                  onToggleVoice();
                }
              }}
              onDoubleClick={onToggleVoice}
              title={voiceEnabled ? 'Repetir alerta de voz' : 'Activar guía de voz'}
              aria-label={voiceEnabled ? 'Repetir alerta de voz' : 'Activar guía de voz'}
              className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                voiceEnabled
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/35 hover:bg-emerald-500/25'
                  : 'bg-[#222837] text-slate-400 hover:text-white'
              }`}
            >
              {voiceEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>
          </div>

          {/* Lista desplegable de destinos simulados */}
          {isSearchOpen && (
            <div className="bg-[#181C27]/98 backdrop-blur-md border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden max-h-[52vh] overflow-y-auto">
              <div className="px-3.5 py-2 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400">
                <span>Destinos frecuentes · Valle de México y Bajío</span>
                <span className="font-mono">{gpsSource === 'gps' ? 'GPS Real' : 'Valle de México'}</span>
              </div>
              <ul className="divide-y divide-slate-800/80">
                {filteredDestinations.map((dest) => {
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
                {filteredDestinations.length === 0 && (
                  <li className="px-4 py-5 text-sm text-slate-400 text-center">
                    No se encontraron destinos con "{searchQuery}".
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* Alerta crítica si la ruta no es segura para Tráiler Full */}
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
                      onClick={handleUseSafeAlternate}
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

      {/* Contenedor del mapa: ocupa ~80% de la pantalla en móvil y pantalla completa en escritorio */}
      <div className="relative flex-1 min-h-[70vh] w-full">
        <LeafletMap
          center={origin}
          route={route}
          incidents={incidents}
          isNavigating={false}
          onRecenter={onRecenterGps}
        />
      </div>

      {/* Panel inferior de resumen de ruta (en escritorio anclado abajo-izquierda para dejar el mapa libre) */}
      <section
        aria-label="Resumen de ruta segura"
        className="relative lg:absolute lg:bottom-5 lg:left-4 lg:w-[420px] z-[480] bg-[#181C27]/98 backdrop-blur-md border-t lg:border border-slate-700/80 lg:rounded-2xl px-4 pt-3 pb-5 shadow-2xl"
      >
        <div className="w-10 h-1 bg-slate-700 rounded-full mx-auto mb-3 lg:hidden" />

        {/* Encabezado de estado y unidad */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                route.safe
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                  : 'bg-red-500/20 text-red-400 border border-red-500/40'
              }`}
            >
              <Truck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white truncate">
                {route.safe
                  ? `Ruta Segura · ${truck.shortName}`
                  : `Ruta Restringida · ${truck.shortName}`}
              </h2>
              <p className="text-xs text-slate-400 truncate font-mono tabular-nums">
                {truck.height.toFixed(2)}m alto · {truck.weight}t · {truck.axles} ejes
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleVoice}
            className="text-xs font-medium text-slate-400 hover:text-slate-200 underline underline-offset-4 whitespace-nowrap cursor-pointer min-h-[36px] px-1"
          >
            {voiceEnabled ? 'Voz: Sí' : 'Voz: No'}
          </button>
        </div>

        {/* Métricas de distancia, tiempo de camión pesado y casetas */}
        <div className="mt-3.5 space-y-1 text-sm text-slate-200 font-mono tabular-nums">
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
              {route.tollsCount} (estimado ${route.estimatedTollsMXN} MXN)
            </span>
          </div>
        </div>

        {/* Botón principal Iniciar Navegación */}
        <button
          type="button"
          disabled={!route.safe}
          onClick={onStartNavigation}
          className={`mt-4 w-full min-h-[52px] rounded-xl font-semibold text-base flex items-center justify-center gap-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
            route.safe
              ? 'bg-[#1EA463] hover:bg-[#199458] active:scale-[0.985] text-white shadow-lg shadow-emerald-950/50 cursor-pointer'
              : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
          }`}
        >
          <Navigation className="w-5 h-5" />
          <span>{route.safe ? 'Iniciar Navegación' : 'Ruta bloqueada para Full'}</span>
        </button>

        {/* Alertas de restricciones evitadas */}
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
    </div>
  );
};
