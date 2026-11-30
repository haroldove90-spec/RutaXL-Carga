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
  headingDeg?: number;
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

function formatManeuverDistanceCompact(meters: number | null): string | null {
  if (meters === null || !Number.isFinite(meters) || meters < 0) return null;
  if (meters < 1000) {
    const rounded = Math.max(10, Math.round(meters / 10) * 10);
    return `${rounded} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatRemainingDuration(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} min`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function compactManeuverInstruction(raw: string): string {
  return raw
    .replace(/\.\s*(Siga|Continúe|Continue)\s+durante\s+[^.]+\.?/gi, '')
    .replace(/\bAvenida\b/g, 'Av.')
    .replace(/\bBoulevard\b/g, 'Blvd.')
    .replace(/\bCalzada\b/g, 'Calz.')
    .replace(/\bPeriférico\b/g, 'Perif.')
    .replace(/\bCarretera\b/g, 'Carr.')
    .replace(/\s+/g, ' ')
    .trim();
}

export const NavigationOverlay: React.FC<NavigationOverlayProps> = ({
  origin,
  liveGpsCoords,
  gpsSource,
  route,
  incidents,
  truckProgressIndex,
  maneuverStepIndex,
  headingDeg = 0,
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
  const [isBannerExpanded, setIsBannerExpanded] = useState(false);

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
  const [arrivalBannerDismissed, setArrivalBannerDismissed] = useState(false);

  useEffect(() => {
    setActualTollsInput(String(route.estimatedTollsMXN || 0));
  }, [route.estimatedTollsMXN]);

  // Restablecer aviso de llegada si el vehículo se aleja o inicia otro destino
  useEffect(() => {
    if (!hasArrivedDestination) {
      setArrivalBannerDismissed(false);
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
  const nextManeuver: ManeuverStep | null = route.maneuvers[maneuverIndex + 1] || null;

  const compactDistance =
    formatManeuverDistanceCompact(distanceToNextManeuverMeters) ||
    (currentManeuver.distanceKm > 0
      ? currentManeuver.distanceKm < 1
        ? `${Math.max(10, Math.round(currentManeuver.distanceKm * 1000))} m`
        : `${currentManeuver.distanceKm.toFixed(1)} km`
      : null);

  const displayedInstruction = isBannerExpanded
    ? currentManeuver.instruction
    : compactManeuverInstruction(currentManeuver.instruction);

  // Cálculo del arco compacto del velocímetro (0–110 km/h)
  const maxSpeed = 110;
  const speedRatio = Math.min(1, Math.max(0, speedKmh / maxSpeed));
  const arcRadius = 24;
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
    const cls = 'w-6 h-6 sm:w-7 sm:h-7 text-[#0E1820] shrink-0';
    if (dir === 'left') return <CornerUpLeft className={cls} strokeWidth={2.9} />;
    if (dir === 'right') return <CornerUpRight className={cls} strokeWidth={2.9} />;
    if (dir === 'merge') return <GitMerge className={cls} strokeWidth={2.9} />;
    return <ArrowUp className={cls} strokeWidth={2.9} />;
  };

  return (
    <div className="relative h-[100dvh] w-full bg-[#0E1820] overflow-hidden">
      {/* Mapa de navegación a pantalla completa con auto-giro vertical */}
      <div className="absolute inset-0">
        <LeafletMap
          center={origin}
          liveGpsCoords={liveGpsCoords}
          gpsSource={gpsSource}
          route={route}
          incidents={incidents}
          isNavigating={true}
          truckProgressIndex={truckProgressIndex}
          headingDeg={headingDeg}
          onRecenter={onRecenterGps}
        />
      </div>

      {/* Tarjeta superior compacta de próxima maniobra (minimiza obstrucción sobre el mapa) */}
      <header className="absolute top-0 left-0 right-0 z-[500] px-2.5 pt-2.5 sm:px-4 sm:pt-3 pointer-events-none space-y-1.5">
        <div className="max-w-lg mx-auto lg:mx-0 pointer-events-auto rounded-2xl overflow-hidden shadow-2xl border border-[#7ED21B]/50">
          <div className="bg-[#7ED21B] px-3 py-2 sm:px-3.5 sm:py-2.5 flex items-center gap-2.5">
            {/* Flecha + distancia directa en bloque compacto */}
            <button
              type="button"
              onClick={() => setIsBannerExpanded((prev) => !prev)}
              aria-label="Expandir o contraer indicación"
              className="flex flex-col items-center justify-center min-w-[54px] shrink-0 cursor-pointer text-left"
            >
              {renderDirectionIcon(currentManeuver.direction)}
              {compactDistance && (
                <span className="font-mono text-[11px] font-extrabold text-[#0E1820] leading-none mt-0.5 tabular-nums whitespace-nowrap">
                  {compactDistance}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsBannerExpanded((prev) => !prev)}
              className="flex-1 min-w-0 text-left cursor-pointer"
            >
              <p
                className={`font-sans text-[15px] sm:text-base font-extrabold text-[#0E1820] leading-snug tracking-tight ${
                  isBannerExpanded ? '' : 'line-clamp-2'
                }`}
              >
                {displayedInstruction}
              </p>
            </button>

            <button
              type="button"
              onClick={onToggleVoice}
              aria-label={voiceEnabled ? 'Silenciar voz' : 'Activar voz'}
              className="min-w-[40px] min-h-[40px] rounded-xl bg-[#0E1820]/15 hover:bg-[#0E1820]/25 text-[#0E1820] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              {voiceEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>
          </div>

          {/* Franja inferior ultradelgada con siguiente maniobra / vía (sin píldoras) */}
          <div className="bg-[#14222D]/95 px-3 py-1 text-[11px] text-slate-200 flex items-center justify-between gap-2">
            <span className="truncate">
              {nextManeuver
                ? `Luego: ${compactManeuverInstruction(nextManeuver.instruction)}`
                : currentManeuver.subInstruction}
            </span>
            <span className="font-mono text-[#FDBE20] font-semibold whitespace-nowrap shrink-0">
              {currentManeuver.exitLabel}
            </span>
          </div>
        </div>

        {/* Aviso compacto y no bloqueante al llegar exactamente al destino */}
        {hasArrivedDestination && !arrivalBannerDismissed && (
          <div
            role="status"
            className="max-w-lg mx-auto lg:mx-0 pointer-events-auto bg-[#122618]/95 backdrop-blur-md border border-[#7ED21B] rounded-xl px-3 py-2 shadow-xl flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Flag className="w-4 h-4 text-[#7ED21B] shrink-0" />
              <p className="text-xs font-bold text-[#ECFCCB] truncate">
                Has llegado a tu destino
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setFinishStatus('completado');
                  setIsFinishModalOpen(true);
                }}
                className="min-h-[32px] px-2.5 rounded-lg bg-[#7ED21B] hover:bg-[#8BE025] text-[#0E1820] text-xs font-extrabold whitespace-nowrap cursor-pointer"
              >
                Finalizar viaje
              </button>
              <button
                type="button"
                onClick={() => setArrivalBannerDismissed(true)}
                aria-label="Cerrar aviso de llegada"
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Alerta compacta de desvío + recálculo automático en curso */}
        {(isOffRoute || isRecalculating) && (
          <div
            role="alert"
            className="max-w-lg mx-auto lg:mx-0 pointer-events-auto bg-[#281314]/95 backdrop-blur-md border border-[#E97F35] rounded-xl px-3 py-2 shadow-xl flex items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2 min-w-0">
              {isRecalculating ? (
                <Loader2 className="w-4 h-4 text-[#FDBE20] animate-spin shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-[#E97F35] shrink-0" />
              )}
              <p className="text-xs font-semibold text-white truncate">
                {isRecalculating
                  ? 'Desvío detectado · Recalculando ruta automáticamente...'
                  : 'Fuera de ruta · Recálculo automático activo'}
              </p>
            </div>
            {!isRecalculating && (
              <button
                type="button"
                onClick={onRecalculateFromGps}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#E97F35] hover:bg-[#D76E25] text-[#0E1820] text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Recalcular</span>
              </button>
            )}
          </div>
        )}

        {/* Alerta de pausa obligatoria NOM-087 al cumplir 5h continuas */}
        {isNom87RestDue && (
          <div
            role="alert"
            className="max-w-lg mx-auto lg:mx-0 pointer-events-auto bg-[#14222D]/95 backdrop-blur-md border border-[#FDBE20] rounded-xl px-3 py-2 shadow-xl flex items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Coffee className="w-4 h-4 text-[#FDBE20] shrink-0" />
              <p className="text-xs font-semibold text-[#FDBE20] truncate">
                Pausa NOM-087 (5h) · Descansa 30 min en paradero seguro
              </p>
            </div>
            <button
              type="button"
              onClick={handleRegisterRestBreak}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#FDBE20] hover:bg-[#ECA90E] text-[#0E1820] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ya descansé
            </button>
          </div>
        )}

        {/* Alerta de proximidad (< 1 km) de reporte comunitario o caseta */}
        {proximityAlert && (
          <div
            role="status"
            className="max-w-lg mx-auto lg:mx-0 pointer-events-auto bg-[#14222D]/95 backdrop-blur-md border border-[#E97F35] text-[#FDBE20] rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-2 shadow-xl"
          >
            <TriangleAlert className="w-4 h-4 text-[#E97F35] shrink-0" />
            <span className="leading-snug truncate">{proximityAlert}</span>
          </div>
        )}

        {confirmationToast && (
          <div className="max-w-lg mx-auto lg:mx-0 pointer-events-auto bg-[#14222D]/95 border border-[#7ED21B]/60 text-[#D9F99D] rounded-xl px-3 py-2 text-xs font-medium flex items-center gap-2 shadow-xl">
            <CheckCircle2 className="w-4 h-4 text-[#7ED21B] shrink-0" />
            <span className="truncate">{confirmationToast}</span>
          </div>
        )}
      </header>

      {/* Botón flotante naranja (FAB) con ícono "+" para reportar incidencias — alineado sobre Brújula y Recentrar */}
      <button
        type="button"
        onClick={() => setIsReportModalOpen(true)}
        aria-label="Reportar incidencia vial"
        className="fixed right-3.5 bottom-[244px] sm:bottom-[250px] lg:bottom-[132px] lg:right-6 z-[520] w-13 h-13 rounded-full bg-[#E97F35] hover:bg-[#D76E25] active:scale-95 text-[#0E1820] shadow-[0_8px_24px_rgba(233,127,53,0.45)] border-2 border-[#FDBE20] flex items-center justify-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FDBE20]"
      >
        <Plus className="w-7 h-7" strokeWidth={3} />
      </button>

      {/* Barra inferior compacta de telemetría en cabina (libera >75% del mapa) */}
      <footer className="absolute bottom-0 left-0 right-0 z-[500] px-2.5 pb-2.5 pt-1 sm:px-4 sm:pb-3 pointer-events-none">
        <div className="max-w-lg mx-auto lg:mx-0 lg:w-[440px] pointer-events-auto bg-[#14222D]/95 backdrop-blur-md border border-[#243949] rounded-2xl px-3 py-2 shadow-2xl space-y-1.5">
          {/* Fila 1: Velocímetro compacto + ETA/Distancia + Acciones */}
          <div className="flex items-center justify-between gap-2.5">
            {/* Mini velocímetro circular de alta lectura */}
            <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
              <svg
                viewBox="0 0 60 60"
                className="w-14 h-14 -rotate-[225deg]"
                aria-hidden="true"
              >
                <circle
                  cx="30"
                  cy="30"
                  r={arcRadius}
                  fill="none"
                  stroke="#243949"
                  strokeWidth="4.5"
                  strokeDasharray={`${visibleArcLength} ${arcCircumference}`}
                  strokeLinecap="round"
                />
                <circle
                  cx="30"
                  cy="30"
                  r={arcRadius}
                  fill="none"
                  stroke={speedKmh > 85 ? '#ef4444' : '#E97F35'}
                  strokeWidth="4.5"
                  strokeDasharray={`${visibleArcLength} ${arcCircumference}`}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="round"
                  className="transition-all duration-300"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center pt-0.5">
                <span className="font-display text-xl font-bold text-white leading-none tabular-nums">
                  {speedKmh}
                </span>
                <span className="text-[9px] text-slate-300 font-medium leading-none mt-0.5">
                  km/h
                </span>
              </div>
            </div>

            {/* ETA + distancia y tiempo restante */}
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-2xl sm:text-[26px] font-bold text-white leading-none tabular-nums">
                  {formatEtaTime(remainingMinutes)}
                </span>
                <span className="text-[11px] font-semibold text-[#FDBE20]">ETA</span>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-300 font-mono tabular-nums truncate">
                <Truck className="w-3.5 h-3.5 text-[#7ED21B] shrink-0" aria-hidden="true" />
                <span>{remainingKm} km</span>
                <span aria-hidden="true">·</span>
                <span>{formatRemainingDuration(remainingMinutes)}</span>
              </div>
            </div>

            {/* Botones de cabina (Avanzar tramo + Finalizar) */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onAdvanceStep}
                title="Simular siguiente tramo"
                aria-label="Avanzar al siguiente tramo"
                className="min-w-[42px] min-h-[42px] rounded-xl bg-[#1A2C3A] hover:bg-[#243949] border border-[#243949] text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
              >
                <StepForward className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setIsFinishModalOpen(true)}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#E97F35]/20 hover:bg-[#E97F35]/30 border border-[#E97F35]/60 text-[#FDBE20] font-bold text-xs sm:text-sm whitespace-nowrap cursor-pointer transition-colors"
              >
                Finalizar
              </button>
            </div>
          </div>

          {/* Fila 2: Línea ultradelgada NOM-087 + modo GPS/SIM (texto limpio sin cápsulas) */}
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#243949]/80 text-[11px]">
            <span className="flex items-center gap-1.5 text-slate-300 font-mono tabular-nums min-w-0 truncate">
              <Clock
                className={`w-3.5 h-3.5 shrink-0 ${
                  isNom87RestDue ? 'text-[#FDBE20]' : 'text-[#7ED21B]'
                }`}
              />
              <span className="truncate">
                NOM-087 · {formatDrivingTimer(drivingMinutes)} / 05:00
              </span>
              <span aria-hidden="true" className="text-slate-500">
                ·
              </span>
              <span
                className={`font-bold ${
                  gpsSource === 'gps' ? 'text-[#7ED21B]' : 'text-[#FDBE20]'
                }`}
              >
                {gpsSource === 'gps' ? 'GPS' : 'SIM'}
              </span>
            </span>
            <button
              type="button"
              onClick={handleRegisterRestBreak}
              className="text-[11px] font-bold text-[#FDBE20] hover:text-[#FFE07D] cursor-pointer whitespace-nowrap shrink-0"
            >
              Pausa 30m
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
