import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUp,
  CheckCircle2,
  Construction,
  CornerUpLeft,
  CornerUpRight,
  GitMerge,
  Minimize2,
  ParkingSquare,
  Plus,
  RefreshCw,
  ShieldAlert,
  StepForward,
  TriangleAlert,
  Truck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  IncidentReport,
  IncidentType,
  LatLng,
  ManeuverStep,
  RouteResult,
} from '../types';
import { formatEtaTime } from '../utils/routing';
import { LeafletMap } from './LeafletMap';

interface NavigationOverlayProps {
  origin: LatLng;
  liveGpsCoords: LatLng;
  gpsSource: 'gps' | 'simulated';
  route: RouteResult;
  incidents: IncidentReport[];
  truckProgressIndex: number;
  maneuverStepIndex: number;
  speedKmh: number;
  remainingKm: number;
  remainingMinutes: number;
  voiceEnabled: boolean;
  isOffRoute: boolean;
  proximityAlert: string | null;
  onToggleVoice: () => void;
  onAdvanceStep: () => void;
  onRecalculateFromGps: () => void;
  onRecenterGps: () => void;
  onExitNavigation: () => void;
  onSubmitIncident: (type: IncidentType, label: string, comment: string) => void;
}

const INCIDENT_OPTIONS: {
  type: IncidentType;
  label: string;
  buttonTitle: string;
  circleClass: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    type: 'reten',
    label: 'Retén / Guardia',
    buttonTitle: 'Retén',
    circleClass: 'bg-[#FACC15] text-[#171923]',
    icon: ShieldAlert,
  },
  {
    type: 'accidente',
    label: 'Accidente Vial',
    buttonTitle: 'Accidente',
    circleClass: 'bg-[#F59E0B] text-[#171923]',
    icon: AlertOctagon,
  },
  {
    type: 'bloqueo',
    label: 'Cierre de Vía',
    buttonTitle: 'Cierre',
    circleClass: 'bg-[#EF4444] text-white',
    icon: Construction,
  },
  {
    type: 'puente_bajo',
    label: 'Puente Bajo',
    buttonTitle: 'Puente Bajo',
    circleClass: 'bg-[#F97316] text-[#171923]',
    icon: TriangleAlert,
  },
  {
    type: 'calle_estrecha',
    label: 'Calle Estrecha',
    buttonTitle: 'Calle Estrecha',
    circleClass: 'bg-[#FDE047] text-[#171923]',
    icon: Minimize2,
  },
  {
    type: 'paradero_seguro',
    label: 'Paradero Seguro',
    buttonTitle: 'Paradero Seguro',
    circleClass: 'bg-[#22C55E] text-[#052E16]',
    icon: ParkingSquare,
  },
];

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

export const NavigationOverlay: React.FC<NavigationOverlayProps> = ({
  origin,
  liveGpsCoords,
  gpsSource,
  route,
  incidents,
  truckProgressIndex,
  maneuverStepIndex,
  speedKmh,
  remainingKm,
  remainingMinutes,
  voiceEnabled,
  isOffRoute,
  proximityAlert,
  onToggleVoice,
  onAdvanceStep,
  onRecalculateFromGps,
  onRecenterGps,
  onExitNavigation,
  onSubmitIncident,
}) => {
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [selectedIncidentType, setSelectedIncidentType] = useState<IncidentType>('puente_bajo');
  const [comment, setComment] = useState('');
  const [confirmationToast, setConfirmationToast] = useState<string | null>(null);

  // Mantener la pantalla encendida en cabina durante navegación activa (Screen Wake Lock API)
  useEffect(() => {
    let sentinel: WakeLockSentinelLike | null = null;
    let isCancelled = false;

    const acquireWakeLock = async () => {
      try {
        const navWithWakeLock = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
        };
        if (navWithWakeLock.wakeLock && !isCancelled) {
          sentinel = await navWithWakeLock.wakeLock.request('screen');
        }
      } catch {
        // Ignorar si el navegador o modo ahorro de energía no permite Wake Lock
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void acquireWakeLock();
      }
    };

    void acquireWakeLock();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isCancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (sentinel) {
        void sentinel.release().catch(() => {});
      }
    };
  }, []);

  const maneuverIndex = Math.min(maneuverStepIndex, Math.max(0, route.maneuvers.length - 1));
  const currentManeuver: ManeuverStep = route.maneuvers[maneuverIndex] || {
    id: 'default',
    instruction: 'Manténgase en carril de carga pesada',
    subInstruction: `Rumbo a ${route.destination.name}`,
    distanceKm: remainingKm,
    direction: 'straight',
    exitLabel: route.highwaySummary,
  };

  // Cálculo del arco del velocímetro (0–110 km/h)
  const maxSpeed = 110;
  const speedRatio = Math.min(1, Math.max(0, speedKmh / maxSpeed));
  const arcRadius = 46;
  const arcCircumference = 2 * Math.PI * arcRadius;
  const visibleArcLength = arcCircumference * 0.75;
  const dashOffset = visibleArcLength * (1 - speedRatio);

  const handleSendReport = (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = INCIDENT_OPTIONS.find((opt) => opt.type === selectedIncidentType)!;
    onSubmitIncident(chosen.type, chosen.buttonTitle, comment.trim());
    setComment('');
    setIsReportModalOpen(false);
    setConfirmationToast(`Reporte comunitario publicado: ${chosen.label}`);
    setTimeout(() => setConfirmationToast(null), 3500);
  };

  const renderDirectionIcon = (dir: ManeuverStep['direction']) => {
    const cls = 'w-10 h-10 sm:w-12 sm:h-12 text-white shrink-0';
    if (dir === 'left') return <CornerUpLeft className={cls} strokeWidth={2.6} />;
    if (dir === 'right') return <CornerUpRight className={cls} strokeWidth={2.6} />;
    if (dir === 'merge') return <GitMerge className={cls} strokeWidth={2.6} />;
    return <ArrowUp className={cls} strokeWidth={2.6} />;
  };

  return (
    <div className="relative h-[100dvh] w-full bg-[#11131A] overflow-hidden">
      {/* Mapa de navegación a pantalla completa */}
      <div className="absolute inset-0">
        <LeafletMap
          center={origin}
          liveGpsCoords={liveGpsCoords}
          gpsSource={gpsSource}
          route={route}
          incidents={incidents}
          isNavigating={true}
          truckProgressIndex={truckProgressIndex}
          onRecenter={onRecenterGps}
        />
      </div>

      {/* Indicador grande de próxima maniobra en la parte superior */}
      <header className="absolute top-0 left-0 right-0 z-[500] p-3 sm:p-4 pointer-events-none space-y-2">
        <div className="max-w-xl mx-auto lg:mx-0 pointer-events-auto rounded-2xl overflow-hidden shadow-2xl border border-emerald-400/30">
          <div className="bg-[#1B8A52] px-4 py-3.5 sm:px-5 sm:py-4 flex items-center gap-3.5">
            {renderDirectionIcon(currentManeuver.direction)}
            <div className="flex-1 min-w-0">
              <p className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight tracking-wide">
                {currentManeuver.instruction}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleVoice}
              aria-label={voiceEnabled ? 'Silenciar voz' : 'Activar voz'}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-black/20 hover:bg-black/30 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              {voiceEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>
          </div>
          <div className="bg-[#13653C] px-4 py-2 text-xs sm:text-sm font-medium text-emerald-50 flex items-center justify-between gap-2">
            <span className="truncate">{currentManeuver.subInstruction}</span>
            <span className="font-mono text-emerald-200 whitespace-nowrap shrink-0">
              {currentManeuver.exitLabel}
            </span>
          </div>
        </div>

        {/* Banner de desvío / fuera de ruta con recálculo de un toque */}
        {isOffRoute && (
          <div
            role="alert"
            className="max-w-xl mx-auto lg:mx-0 pointer-events-auto bg-[#2B1215]/95 backdrop-blur-md border-2 border-red-500 rounded-2xl px-4 py-3 shadow-2xl flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-red-100 leading-tight">Fuera de ruta</p>
                <p className="text-xs text-red-200/85 truncate">
                  Te alejaste del trazo seguro para tu unidad
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onRecalculateFromGps}
              className="min-h-[44px] px-3.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Recalcular</span>
            </button>
          </div>
        )}

        {/* Alerta de proximidad (< 1 km) de reporte comunitario o caseta */}
        {proximityAlert && (
          <div
            role="status"
            className="max-w-xl mx-auto lg:mx-0 pointer-events-auto bg-[#2B1E0D]/95 backdrop-blur-md border border-orange-400/80 text-amber-100 rounded-2xl px-4 py-3 text-sm font-semibold flex items-center gap-2.5 shadow-2xl"
          >
            <TriangleAlert className="w-5 h-5 text-orange-400 shrink-0" />
            <span className="leading-snug">{proximityAlert}</span>
          </div>
        )}

        {confirmationToast && (
          <div className="max-w-xl mx-auto lg:mx-0 pointer-events-auto bg-[#171C28]/95 border border-emerald-500/60 text-emerald-200 rounded-xl px-4 py-2.5 text-sm font-medium flex items-center gap-2 shadow-xl">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>{confirmationToast}</span>
          </div>
        )}
      </header>

      {/* Botón flotante rojo (FAB) con ícono "+" para reportar incidencias */}
      <button
        type="button"
        onClick={() => setIsReportModalOpen(true)}
        aria-label="Reportar incidencia vial"
        className="fixed right-4 bottom-56 sm:bottom-60 lg:bottom-24 lg:right-6 z-[520] w-16 h-16 rounded-full bg-red-600 hover:bg-red-500 active:scale-95 text-white shadow-[0_10px_30px_rgba(220,38,38,0.55)] border-2 border-red-300/60 flex items-center justify-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-400"
      >
        <Plus className="w-8 h-8" strokeWidth={3} />
      </button>

      {/* Panel inferior de telemetría en cabina */}
      <footer className="absolute bottom-0 left-0 right-0 z-[500] p-3 sm:p-4 pointer-events-none">
        <div className="max-w-xl mx-auto lg:mx-0 lg:w-[440px] pointer-events-auto bg-[#151924]/95 backdrop-blur-md border border-slate-700/80 rounded-3xl p-3.5 shadow-2xl space-y-3">
          <div className="grid grid-cols-2 gap-3 items-center">
            {/* Velocímetro circular */}
            <div className="bg-[#1C212F] border border-slate-800 rounded-2xl p-2.5 flex items-center justify-center">
              <div className="relative w-28 h-24 flex items-center justify-center">
                <svg
                  viewBox="0 0 112 112"
                  className="w-28 h-28 -rotate-[225deg]"
                  aria-hidden="true"
                >
                  <circle
                    cx="56"
                    cy="56"
                    r={arcRadius}
                    fill="none"
                    stroke="#334155"
                    strokeWidth="7"
                    strokeDasharray={`${visibleArcLength} ${arcCircumference}`}
                    strokeLinecap="round"
                  />
                  <circle
                    cx="56"
                    cy="56"
                    r={arcRadius}
                    fill="none"
                    stroke={speedKmh > 85 ? '#ef4444' : '#f97316'}
                    strokeWidth="7"
                    strokeDasharray={`${visibleArcLength} ${arcCircumference}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="round"
                    className="transition-all duration-300"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
                  <span className="font-display text-4xl font-bold text-white leading-none tabular-nums">
                    {speedKmh}
                  </span>
                  <span className="text-xs text-slate-400 font-medium mt-0.5">km/h</span>
                  <Truck className="w-4 h-4 text-orange-400 mt-0.5" aria-hidden="true" />
                </div>
              </div>
            </div>

            {/* Tarjeta ETA */}
            <div className="bg-[#1C212F] border border-slate-800 rounded-2xl p-3.5 h-full flex flex-col items-center justify-center text-center">
              <span className="text-xs font-medium text-slate-400">ETA</span>
              <span className="font-display text-4xl font-bold text-white leading-tight tabular-nums mt-0.5">
                {formatEtaTime(remainingMinutes)}
              </span>
              <span className="text-xs text-slate-300 mt-0.5">Llegada estimada</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#212736] border border-slate-700/70 flex items-center justify-between">
              <span className="text-sm font-medium text-slate-300">Restan:</span>
              <span className="font-mono text-base font-bold text-white tabular-nums">
                {remainingKm} km
              </span>
            </div>

            <button
              type="button"
              onClick={onAdvanceStep}
              title="Simular siguiente tramo"
              aria-label="Avanzar al siguiente tramo"
              className="min-w-[48px] min-h-[48px] px-3 rounded-xl bg-[#212736] hover:bg-[#2A3245] border border-slate-700 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
            >
              <StepForward className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={onExitNavigation}
              className="min-h-[48px] px-4 rounded-xl bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 text-red-200 font-semibold text-sm whitespace-nowrap cursor-pointer transition-colors"
            >
              Finalizar
            </button>
          </div>
        </div>
      </footer>

      {/* Modal de Reporte Comunitario en Ruta */}
      {isReportModalOpen && (
        <div
          className="fixed inset-0 z-[700] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-modal-title"
        >
          <form
            onSubmit={handleSendReport}
            className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto bg-[#1B1F2C] border-t sm:border border-slate-700 rounded-t-3xl sm:rounded-3xl p-5 pb-6 shadow-2xl"
          >
            <div className="w-10 h-1.5 bg-slate-600 rounded-full mx-auto mb-3 sm:hidden" />

            <div className="flex items-center justify-between mb-4">
              <h2 id="report-modal-title" className="text-xl font-bold text-white">
                Reporte de Incidencia
              </h2>
              <button
                type="button"
                onClick={() => setIsReportModalOpen(false)}
                aria-label="Cerrar reporte"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-[#262C3D] hover:bg-[#31384D] text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Cuadrícula de 6 botones grandes para cabina */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
              {INCIDENT_OPTIONS.map((option) => {
                const Icon = option.icon;
                const isSelected = selectedIncidentType === option.type;
                return (
                  <button
                    key={option.type}
                    type="button"
                    onClick={() => setSelectedIncidentType(option.type)}
                    className={`rounded-2xl p-3 flex flex-col items-center justify-center gap-2 transition-all cursor-pointer min-h-[112px] ${
                      isSelected
                        ? 'bg-[#283044] ring-2 ring-orange-400 shadow-lg'
                        : 'bg-[#212636] hover:bg-[#272D40] border border-slate-700/60'
                    }`}
                  >
                    <div
                      className={`w-14 h-14 rounded-full flex items-center justify-center shadow-lg ${option.circleClass}`}
                    >
                      <Icon className="w-7 h-7" />
                    </div>
                    <span className="text-xs sm:text-sm font-semibold text-white text-center leading-tight">
                      {option.buttonTitle}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mb-4">
              <label htmlFor="incident-comment" className="sr-only">
                Comentarios adicionales (opcional)
              </label>
              <textarea
                id="incident-comment"
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Comentarios adicionales (ej. gálibo real 3.9m, paradero con vigilancia)"
                className="w-full rounded-xl bg-[#141722] border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-orange-400 resize-none"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[54px] rounded-xl bg-[#F2741F] hover:bg-[#E06512] active:scale-[0.985] text-white font-bold text-base shadow-lg shadow-orange-950/50 transition-all cursor-pointer"
            >
              Enviar Reporte
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
