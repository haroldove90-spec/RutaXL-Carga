import React, { useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUp,
  CheckCircle2,
  Clock,
  Coffee,
  Construction,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  GitMerge,
  Loader2,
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
import { formatEtaTime, speakSpanish } from '../utils/routing';
import { LeafletMap } from './LeafletMap';

export interface FinishTripPayload {
  status: 'completado' | 'cancelado';
  actualTollsMXN: number;
  dieselCostMXN: number;
  otherExpensesMXN: number;
  notes: string;
}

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
  isRecalculating?: boolean;
  distanceToNextManeuverMeters: number | null;
  proximityAlert: string | null;
  tripStartedAt: string | null;
  hasArrivedDestination: boolean;
  onToggleVoice: () => void;
  onAdvanceStep: () => void;
  onRecalculateFromGps: () => void;
  onRecenterGps: () => void;
  onFinishTrip: (payload: FinishTripPayload) => void;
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
    circleClass: 'bg-[#FDBE20] text-[#0E1820]',
    icon: ShieldAlert,
  },
  {
    type: 'accidente',
    label: 'Accidente Vial',
    buttonTitle: 'Accidente',
    circleClass: 'bg-[#E97F35] text-[#0E1820]',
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
    circleClass: 'bg-[#E97F35] text-[#0E1820]',
    icon: TriangleAlert,
  },
  {
    type: 'calle_estrecha',
    label: 'Calle Estrecha',
    buttonTitle: 'Calle Estrecha',
    circleClass: 'bg-[#FDBE20] text-[#0E1820]',
    icon: Minimize2,
  },
  {
    type: 'paradero_seguro',
    label: 'Paradero Seguro',
    buttonTitle: 'Paradero Seguro',
    circleClass: 'bg-[#7ED21B] text-[#0E1820]',
    icon: ParkingSquare,
  },
];

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

const NOM087_LIMIT_MINUTES = 300; // 5 horas continuas de manejo (NOM-087-SCT-2-2017)

function formatDrivingTimer(totalMinutes: number): string {
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
}

function formatManeuverDistance(meters: number | null): string | null {
  if (meters === null || !Number.isFinite(meters) || meters < 0) return null;
  if (meters < 1000) {
    const rounded = Math.max(10, Math.round(meters / 10) * 10);
    return `En ${rounded} m`;
  }
  return `En ${(meters / 1000).toFixed(1)} km`;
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
  isRecalculating = false,
  distanceToNextManeuverMeters,
  proximityAlert,
  tripStartedAt,
  hasArrivedDestination,
  onToggleVoice,
  onAdvanceStep,
  onRecalculateFromGps,
  onRecenterGps,
  onFinishTrip,
  onSubmitIncident,
}) => {
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [selectedIncidentType, setSelectedIncidentType] = useState<IncidentType>('puente_bajo');
  const [comment, setComment] = useState('');
  const [confirmationToast, setConfirmationToast] = useState<string | null>(null);

  // Monitor de horas de conducción continua (NOM-087-SCT-2-2017)
  const [nom87StartMs, setNom87StartMs] = useState<number>(() =>
    tripStartedAt ? new Date(tripStartedAt).getTime() : Date.now()
  );
  const [drivingMinutes, setDrivingMinutes] = useState<number>(0);
  const nom87AlertedRef = useRef<boolean>(false);

  useEffect(() => {
    if (tripStartedAt) {
      const parsed = new Date(tripStartedAt).getTime();
      if (Number.isFinite(parsed)) {
        setNom87StartMs(parsed);
      }
    }
  }, [tripStartedAt]);

  // Modal de cierre rápido de viaje + gastos (casetas, diésel, notas)
  const [isFinishModalOpen, setIsFinishModalOpen] = useState(false);
  const [finishStatus, setFinishStatus] = useState<'completado' | 'cancelado'>('completado');
  const [actualTollsInput, setActualTollsInput] = useState<string>(
    String(route.estimatedTollsMXN || 0)
  );
  const [dieselInput, setDieselInput] = useState<string>('0');
  const [otherExpensesInput, setOtherExpensesInput] = useState<string>('0');
  const [tripNotes, setTripNotes] = useState<string>('');
  const autoOpenedArrivalRef = useRef<boolean>(false);

  useEffect(() => {
    setActualTollsInput(String(route.estimatedTollsMXN || 0));
  }, [route.estimatedTollsMXN]);

  // Abrir modal de cierre automáticamente al llegar al destino (<250m)
  useEffect(() => {
    if (hasArrivedDestination && !autoOpenedArrivalRef.current) {
      autoOpenedArrivalRef.current = true;
      setFinishStatus('completado');
      setIsFinishModalOpen(true);
    }
  }, [hasArrivedDestination]);

  // Temporizador continuo NOM-087
  useEffect(() => {
    const updateElapsed = () => {
      const elapsed = Math.max(0, Math.floor((Date.now() - nom87StartMs) / 60000));
      setDrivingMinutes(elapsed);
      if (elapsed >= NOM087_LIMIT_MINUTES && !nom87AlertedRef.current) {
        nom87AlertedRef.current = true;
        if (voiceEnabled) {
          speakSpanish(
            'Aviso NOM cero ochenta y siete: ha cumplido cinco horas continuas de manejo. Busque un paradero seguro para descansar treinta minutos.',
            true
          );
        }
      }
    };
    updateElapsed();
    const timer = setInterval(updateElapsed, 30000);
    return () => clearInterval(timer);
  }, [nom87StartMs, voiceEnabled]);

  const isNom87RestDue = drivingMinutes >= NOM087_LIMIT_MINUTES;

  const handleRegisterRestBreak = () => {
    setNom87StartMs(Date.now());
    setDrivingMinutes(0);
    nom87AlertedRef.current = false;
    setConfirmationToast('Pausa de descanso NOM-087 registrada. Contador reiniciado.');
    setTimeout(() => setConfirmationToast(null), 3500);
  };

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

  const handleConfirmFinishTrip = (e: React.FormEvent) => {
    e.preventDefault();
    const parseMoney = (val: string) => {
      const n = parseFloat(val);
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
    };
    setIsFinishModalOpen(false);
    onFinishTrip({
      status: finishStatus,
      actualTollsMXN: parseMoney(actualTollsInput),
      dieselCostMXN: parseMoney(dieselInput),
      otherExpensesMXN: parseMoney(otherExpensesInput),
      notes: tripNotes.trim(),
    });
  };

  const renderDirectionIcon = (dir: ManeuverStep['direction']) => {
    const cls = 'w-10 h-10 sm:w-12 sm:h-12 text-[#0E1820] shrink-0';
    if (dir === 'left') return <CornerUpLeft className={cls} strokeWidth={2.8} />;
    if (dir === 'right') return <CornerUpRight className={cls} strokeWidth={2.8} />;
    if (dir === 'merge') return <GitMerge className={cls} strokeWidth={2.8} />;
    return <ArrowUp className={cls} strokeWidth={2.8} />;
  };

  return (
    <div className="relative h-[100dvh] w-full bg-[#0E1820] overflow-hidden">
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

      {/* Indicador grande de próxima maniobra en la parte superior (alto contraste #7ED21B + #0E1820) */}
      <header className="absolute top-0 left-0 right-0 z-[500] p-3 sm:p-4 pointer-events-none space-y-2">
        <div className="max-w-xl mx-auto lg:mx-0 pointer-events-auto rounded-2xl overflow-hidden shadow-2xl border border-[#7ED21B]/50">
          <div className="bg-[#7ED21B] px-4 py-3.5 sm:px-5 sm:py-4 flex items-center gap-3.5">
            {renderDirectionIcon(currentManeuver.direction)}
            <div className="flex-1 min-w-0">
              <p className="font-display text-2xl sm:text-3xl font-bold text-[#0E1820] leading-tight tracking-wide">
                {currentManeuver.instruction}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleVoice}
              aria-label={voiceEnabled ? 'Silenciar voz' : 'Activar voz'}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0E1820]/15 hover:bg-[#0E1820]/25 text-[#0E1820] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              {voiceEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>
          </div>
          <div className="bg-[#14222D] px-4 py-2 text-xs sm:text-sm font-medium text-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {formatManeuverDistance(distanceToNextManeuverMeters) && (
                <span className="font-mono font-bold text-[#7ED21B] bg-[#7ED21B]/15 border border-[#7ED21B]/40 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 tabular-nums">
                  {formatManeuverDistance(distanceToNextManeuverMeters)}
                </span>
              )}
              <span className="truncate">{currentManeuver.subInstruction}</span>
            </div>
            <span className="font-mono text-[#FDBE20] font-semibold whitespace-nowrap shrink-0">
              {currentManeuver.exitLabel}
            </span>
          </div>
        </div>

        {/* Banner de desvío / fuera de ruta con recálculo de un toque */}
        {isOffRoute && (
          <div
            role="alert"
            className="max-w-xl mx-auto lg:mx-0 pointer-events-auto bg-[#281314]/95 backdrop-blur-md border-2 border-[#E97F35] rounded-2xl px-4 py-3 shadow-2xl flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertTriangle className="w-5 h-5 text-[#E97F35] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-white leading-tight">Fuera de ruta</p>
                <p className="text-xs text-slate-200 truncate">
                  Te alejaste del trazo seguro para tu unidad
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isRecalculating}
              onClick={onRecalculateFromGps}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#E97F35] hover:bg-[#D76E25] disabled:opacity-70 text-[#0E1820] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isRecalculating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Recalculando...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  <span>Recalcular</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Alerta de pausa obligatoria NOM-087 al cumplir 5h continuas */}
        {isNom87RestDue && (
          <div
            role="alert"
            className="max-w-xl mx-auto lg:mx-0 pointer-events-auto bg-[#14222D]/95 backdrop-blur-md border-2 border-[#FDBE20] rounded-2xl px-4 py-3 shadow-2xl flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Coffee className="w-5 h-5 text-[#FDBE20] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#FDBE20] leading-tight">
                  Pausa NOM-087 recomendada (5h continuas)
                </p>
                <p className="text-xs text-slate-200 truncate">
                  Detente en un paradero seguro 30 min para descanso
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRegisterRestBreak}
              className="min-h-[40px] px-3 rounded-xl bg-[#FDBE20] hover:bg-[#ECA90E] text-[#0E1820] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ya descansé
            </button>
          </div>
        )}

        {/* Alerta de proximidad (< 1 km) de reporte comunitario o caseta */}
        {proximityAlert && (
          <div
            role="status"
            className="max-w-xl mx-auto lg:mx-0 pointer-events-auto bg-[#14222D]/95 backdrop-blur-md border-2 border-[#E97F35] text-[#FDBE20] rounded-2xl px-4 py-3 text-sm font-semibold flex items-center gap-2.5 shadow-2xl"
          >
            <TriangleAlert className="w-5 h-5 text-[#E97F35] shrink-0" />
            <span className="leading-snug">{proximityAlert}</span>
          </div>
        )}

        {confirmationToast && (
          <div className="max-w-xl mx-auto lg:mx-0 pointer-events-auto bg-[#14222D]/95 border border-[#7ED21B]/60 text-[#D9F99D] rounded-xl px-4 py-2.5 text-sm font-medium flex items-center gap-2 shadow-xl">
            <CheckCircle2 className="w-5 h-5 text-[#7ED21B] shrink-0" />
            <span>{confirmationToast}</span>
          </div>
        )}
      </header>

      {/* Botón flotante naranja (FAB) con ícono "+" para reportar incidencias */}
      <button
        type="button"
        onClick={() => setIsReportModalOpen(true)}
        aria-label="Reportar incidencia vial"
        className="fixed right-4 bottom-[318px] sm:bottom-[324px] lg:bottom-24 lg:right-6 z-[520] w-16 h-16 rounded-full bg-[#E97F35] hover:bg-[#D76E25] active:scale-95 text-[#0E1820] shadow-[0_10px_30px_rgba(233,127,53,0.45)] border-2 border-[#FDBE20] flex items-center justify-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FDBE20]"
      >
        <Plus className="w-8 h-8" strokeWidth={3} />
      </button>

      {/* Panel inferior de telemetría en cabina */}
      <footer className="absolute bottom-0 left-0 right-0 z-[500] p-3 sm:p-4 pointer-events-none">
        <div className="max-w-xl mx-auto lg:mx-0 lg:w-[440px] pointer-events-auto bg-[#14222D]/95 backdrop-blur-md border border-[#243949] rounded-3xl p-3.5 shadow-2xl space-y-2.5">
          <div className="grid grid-cols-2 gap-3 items-center">
            {/* Velocímetro circular */}
            <div className="bg-[#1A2C3A] border border-[#243949] rounded-2xl p-2.5 flex items-center justify-center">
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
                    stroke="#243949"
                    strokeWidth="7"
                    strokeDasharray={`${visibleArcLength} ${arcCircumference}`}
                    strokeLinecap="round"
                  />
                  <circle
                    cx="56"
                    cy="56"
                    r={arcRadius}
                    fill="none"
                    stroke={speedKmh > 85 ? '#ef4444' : '#E97F35'}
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
                  <span className="text-xs text-slate-300 font-medium mt-0.5">km/h</span>
                  <Truck className="w-4 h-4 text-[#E97F35] mt-0.5" aria-hidden="true" />
                </div>
              </div>
            </div>

            {/* Tarjeta ETA */}
            <div className="bg-[#1A2C3A] border border-[#243949] rounded-2xl p-3.5 h-full flex flex-col items-center justify-center text-center">
              <span className="text-xs font-medium text-[#FDBE20]">ETA</span>
              <span className="font-display text-4xl font-bold text-white leading-tight tabular-nums mt-0.5">
                {formatEtaTime(remainingMinutes)}
              </span>
              <span className="text-xs text-slate-300 mt-0.5">Llegada estimada</span>
            </div>
          </div>

          {/* Monitor discreto NOM-087 + señal GPS/SIM */}
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#0E1820] border border-[#243949] text-xs">
            <span className="flex items-center gap-1.5 text-slate-300 font-mono tabular-nums min-w-0 truncate">
              <Clock
                className={`w-3.5 h-3.5 shrink-0 ${
                  isNom87RestDue ? 'text-[#FDBE20]' : 'text-[#7ED21B]'
                }`}
              />
              <span className="truncate">NOM-087 · {formatDrivingTimer(drivingMinutes)} / 05:00</span>
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
                  gpsSource === 'gps'
                    ? 'bg-[#7ED21B]/15 text-[#7ED21B]'
                    : 'bg-[#FDBE20]/15 text-[#FDBE20]'
                }`}
              >
                {gpsSource === 'gps' ? 'GPS' : 'SIM'}
              </span>
              <button
                type="button"
                onClick={handleRegisterRestBreak}
                className="text-[11px] font-bold text-[#FDBE20] hover:text-[#FFE07D] cursor-pointer whitespace-nowrap"
              >
                Pausa 30m
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#1A2C3A] border border-[#243949] flex items-center justify-between">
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
              className="min-w-[48px] min-h-[48px] px-3 rounded-xl bg-[#1A2C3A] hover:bg-[#243949] border border-[#243949] text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
            >
              <StepForward className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setIsFinishModalOpen(true)}
              className="min-h-[48px] px-4 rounded-xl bg-[#E97F35]/20 hover:bg-[#E97F35]/30 border border-[#E97F35]/60 text-[#FDBE20] font-bold text-sm whitespace-nowrap cursor-pointer transition-colors"
            >
              Finalizar
            </button>
          </div>
        </div>
      </footer>

      {/* Modal de Cierre Rápido de Viaje y Registro de Gastos en Bitácora */}
      {isFinishModalOpen && (
        <div
          className="fixed inset-0 z-[750] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="finish-trip-title"
        >
          <form
            onSubmit={handleConfirmFinishTrip}
            className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto bg-[#14222D] border-t sm:border border-[#243949] rounded-t-3xl sm:rounded-3xl p-5 pb-6 shadow-2xl space-y-4"
          >
            <div className="w-10 h-1.5 bg-[#243949] rounded-full mx-auto sm:hidden" />

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Flag className="w-5 h-5 text-[#7ED21B]" />
                <h2 id="finish-trip-title" className="text-lg font-bold text-white">
                  Cerrar Viaje en Bitácora
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsFinishModalOpen(false)}
                aria-label="Seguir navegando"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-[#1A2C3A] text-slate-200 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFinishStatus('completado')}
                className={`min-h-[46px] rounded-xl border text-sm font-bold cursor-pointer transition-colors ${
                  finishStatus === 'completado'
                    ? 'bg-[#7ED21B]/20 border-[#7ED21B] text-[#7ED21B]'
                    : 'bg-[#0E1820] border-[#243949] text-slate-300'
                }`}
              >
                Viaje Completado
              </button>
              <button
                type="button"
                onClick={() => setFinishStatus('cancelado')}
                className={`min-h-[46px] rounded-xl border text-sm font-bold cursor-pointer transition-colors ${
                  finishStatus === 'cancelado'
                    ? 'bg-[#E97F35]/20 border-[#E97F35] text-[#FDBE20]'
                    : 'bg-[#0E1820] border-[#243949] text-slate-300'
                }`}
              >
                Cancelado / Parcial
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="trip-tolls" className="block text-[11px] text-slate-400 mb-1">
                  Casetas ($MXN)
                </label>
                <input
                  id="trip-tolls"
                  type="number"
                  min="0"
                  step="1"
                  value={actualTollsInput}
                  onChange={(e) => setActualTollsInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0E1820] border border-[#243949] text-white font-mono text-sm font-semibold tabular-nums focus:outline-none focus:border-[#7ED21B]"
                />
              </div>

              <div>
                <label htmlFor="trip-diesel" className="block text-[11px] text-slate-400 mb-1">
                  Diésel ($MXN)
                </label>
                <input
                  id="trip-diesel"
                  type="number"
                  min="0"
                  step="1"
                  value={dieselInput}
                  onChange={(e) => setDieselInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0E1820] border border-[#243949] text-white font-mono text-sm font-semibold tabular-nums focus:outline-none focus:border-[#7ED21B]"
                />
              </div>

              <div>
                <label htmlFor="trip-other" className="block text-[11px] text-slate-400 mb-1">
                  Otros ($MXN)
                </label>
                <input
                  id="trip-other"
                  type="number"
                  min="0"
                  step="1"
                  value={otherExpensesInput}
                  onChange={(e) => setOtherExpensesInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0E1820] border border-[#243949] text-white font-mono text-sm font-semibold tabular-nums focus:outline-none focus:border-[#7ED21B]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="trip-notes" className="block text-xs text-slate-400 mb-1">
                Observaciones de entrega / incidencia (opcional)
              </label>
              <textarea
                id="trip-notes"
                rows={2}
                value={tripNotes}
                onChange={(e) => setTripNotes(e.target.value)}
                placeholder="Ej. Descarga sin contratiempos en andén 4"
                className="w-full rounded-xl bg-[#0E1820] border border-[#243949] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#7ED21B] resize-none"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[54px] rounded-xl bg-[#7ED21B] hover:bg-[#6EC012] text-[#0E1820] font-bold text-base shadow-lg shadow-black/45 transition-all cursor-pointer"
            >
              Guardar en Historial y Salir
            </button>
          </form>
        </div>
      )}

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
            className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto bg-[#14222D] border-t sm:border border-[#243949] rounded-t-3xl sm:rounded-3xl p-5 pb-6 shadow-2xl"
          >
            <div className="w-10 h-1.5 bg-[#243949] rounded-full mx-auto mb-3 sm:hidden" />

            <div className="flex items-center justify-between mb-4">
              <h2 id="report-modal-title" className="text-xl font-bold text-white">
                Reporte de Incidencia
              </h2>
              <button
                type="button"
                onClick={() => setIsReportModalOpen(false)}
                aria-label="Cerrar reporte"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-[#1A2C3A] hover:bg-[#243949] text-slate-200 flex items-center justify-center cursor-pointer"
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
                        ? 'bg-[#1A2C3A] ring-2 ring-[#FDBE20] shadow-lg'
                        : 'bg-[#0E1820] hover:bg-[#1A2C3A] border border-[#243949]'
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
                className="w-full rounded-xl bg-[#0E1820] border border-[#243949] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E97F35] resize-none"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[54px] rounded-xl bg-[#E97F35] hover:bg-[#D76E25] active:scale-[0.985] text-[#0E1820] font-bold text-base shadow-lg shadow-black/45 transition-all cursor-pointer"
            >
              Enviar Reporte
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
