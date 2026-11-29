import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Coins,
  Download,
  Flag,
  Flame,
  LogOut,
  MapPin,
  Navigation,
  RotateCcw,
  Route,
  Search,
  Trash2,
  Truck,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { TripRecord, TripStatus, UserProfile } from '../types';
import { formatDuration } from '../utils/routing';
import { exportTripsToCsv } from '../utils/exportCsv';
import { FinishTripPayload } from './NavigationOverlay';

interface TripHistoryViewProps {
  user: UserProfile;
  trips: TripRecord[];
  onBack: () => void;
  onRepeatTrip: (trip: TripRecord) => void;
  onResumeTrip: (trip: TripRecord) => void;
  onCloseOngoingTrip: (trip: TripRecord, payload: FinishTripPayload) => Promise<void>;
  onDeleteTrip: (tripId: string) => void;
  onUpdateProfile: (updates: Partial<UserProfile>) => Promise<void>;
  onSignOut: () => void;
  onGoToAuth: () => void;
}

export const TripHistoryView: React.FC<TripHistoryViewProps> = ({
  user,
  trips,
  onBack,
  onRepeatTrip,
  onResumeTrip,
  onCloseOngoingTrip,
  onDeleteTrip,
  onUpdateProfile,
  onSignOut,
  onGoToAuth,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | TripStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showProfileEditor, setShowProfileEditor] = useState(false);
  const [confirmDeleteTripId, setConfirmDeleteTripId] = useState<string | null>(null);

  // Modal de cierre para viajes que quedaron "en_curso"
  const [closingTrip, setClosingTrip] = useState<TripRecord | null>(null);
  const [closeStatus, setCloseStatus] = useState<'completado' | 'cancelado'>('completado');
  const [closeTolls, setCloseTolls] = useState('0');
  const [closeDiesel, setCloseDiesel] = useState('0');
  const [closeOther, setCloseOther] = useState('0');
  const [closeNotes, setCloseNotes] = useState('');

  const [editFullName, setEditFullName] = useState(user.fullName);
  const [editCompany, setEditCompany] = useState(user.companyName);
  const [editEco, setEditEco] = useState(user.economicNumber);
  const [editLicense, setEditLicense] = useState(user.licenseType);
  const [profileSavedMsg, setProfileSavedMsg] = useState(false);

  // Mantener sincronizados los campos del editor de perfil al cambiar de usuario
  useEffect(() => {
    setEditFullName(user.fullName);
    setEditCompany(user.companyName);
    setEditEco(user.economicNumber);
    setEditLicense(user.licenseType);
  }, [user.id, user.fullName, user.companyName, user.economicNumber, user.licenseType]);

  const isAdmin = user.role === 'admin_flotilla';

  const filteredTrips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trips.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.originName.toLowerCase().includes(q) ||
        t.destinationName.toLowerCase().includes(q) ||
        t.driverName.toLowerCase().includes(q) ||
        t.truckName.toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q)
      );
    });
  }, [trips, statusFilter, searchQuery]);

  const kpis = useMemo(() => {
    const totalTrips = filteredTrips.length;
    const totalKm = Math.round(
      filteredTrips.reduce((sum, t) => sum + (t.actualDistanceKm || t.plannedDistanceKm || 0), 0)
    );
    const totalMinutes = filteredTrips.reduce(
      (sum, t) => sum + (t.actualDurationMinutes || t.plannedDurationMinutes || 0),
      0
    );
    const totalExpenses = Math.round(
      filteredTrips.reduce(
        (sum, t) =>
          sum +
          Number(t.actualTollsMXN || 0) +
          Number(t.dieselCostMXN || 0) +
          Number(t.otherExpensesMXN || 0),
        0
      )
    );
    return { totalTrips, totalKm, totalMinutes, totalExpenses };
  }, [filteredTrips]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateProfile({
      fullName: editFullName.trim() || user.fullName,
      companyName: editCompany.trim() || 'Independiente',
      economicNumber: editEco.trim(),
      licenseType: editLicense.trim(),
    });
    setProfileSavedMsg(true);
    setTimeout(() => {
      setProfileSavedMsg(false);
      setShowProfileEditor(false);
    }, 1200);
  };

  const openCloseTripModal = (trip: TripRecord) => {
    setClosingTrip(trip);
    setCloseStatus('completado');
    setCloseTolls(String(trip.actualTollsMXN || trip.estimatedTollsMXN || 0));
    setCloseDiesel(String(trip.dieselCostMXN || 0));
    setCloseOther(String(trip.otherExpensesMXN || 0));
    setCloseNotes(trip.notes || '');
  };

  const handleSubmitCloseOngoing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closingTrip) return;
    const parseMoney = (val: string) => {
      const n = parseFloat(val);
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
    };
    const target = closingTrip;
    setClosingTrip(null);
    await onCloseOngoingTrip(target, {
      status: closeStatus,
      actualTollsMXN: parseMoney(closeTolls),
      dieselCostMXN: parseMoney(closeDiesel),
      otherExpensesMXN: parseMoney(closeOther),
      notes: closeNotes.trim(),
    });
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#0E1820] text-slate-100 flex flex-col">
      {/* Cabecera */}
      <header className="sticky top-0 z-20 bg-[#14222D]/95 backdrop-blur-md border-b border-[#243949] px-4 lg:px-8 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Volver"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-[#1A2C3A] hover:bg-[#243949] text-slate-100 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-white truncate">
              {isAdmin ? 'Historial de Flotilla' : 'Mi Bitácora de Viajes'}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={filteredTrips.length === 0}
            onClick={() =>
              exportTripsToCsv(
                filteredTrips,
                isAdmin
                  ? `ruta-pesada-flotilla-${user.companyName.toLowerCase().replace(/\s+/g, '-')}`
                  : 'ruta-pesada-bitacora'
              )
            }
            className="min-h-[40px] px-3 rounded-xl bg-[#7ED21B]/15 hover:bg-[#7ED21B]/25 disabled:opacity-40 border border-[#7ED21B]/50 text-[#7ED21B] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">Exportar CSV</span>
          </button>

          {user.isGuest ? (
            <button
              type="button"
              onClick={onGoToAuth}
              className="min-h-[40px] px-3 rounded-xl bg-[#7ED21B] hover:bg-[#6EC012] text-[#0E1820] text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              Iniciar Sesión
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              className="min-w-[40px] min-h-[40px] px-3 rounded-xl bg-[#1A2C3A] hover:bg-[#E97F35]/20 border border-[#243949] hover:border-[#E97F35]/60 text-slate-200 hover:text-[#FDBE20] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 lg:px-8 py-5 space-y-5 pb-12">
        {/* Tarjeta de perfil del operador / administrador */}
        <section className="bg-[#14222D] border border-[#243949] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#7ED21B]/15 border border-[#7ED21B]/40 text-[#7ED21B] flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-bold text-white truncate">
                {user.fullName}{' '}
                {user.economicNumber && (
                  <span className="text-[#FDBE20] font-mono text-xs">
                    ({user.economicNumber})
                  </span>
                )}
              </p>
              <p className="text-xs text-slate-400 truncate">
                {isAdmin ? 'Administrador de Flotilla' : 'Operador'} · {user.companyName} ·{' '}
                {user.licenseType}
              </p>
            </div>
          </div>

          {!user.isGuest && (
            <button
              type="button"
              onClick={() => setShowProfileEditor((v) => !v)}
              className="min-h-[38px] px-3.5 rounded-xl bg-[#1A2C3A] hover:bg-[#243949] border border-[#243949] text-xs font-semibold text-slate-100 whitespace-nowrap self-start sm:self-center cursor-pointer"
            >
              {showProfileEditor ? 'Cerrar edición' : 'Editar perfil'}
            </button>
          )}
        </section>

        {/* Editor rápido de perfil */}
        {showProfileEditor && !user.isGuest && (
          <form
            onSubmit={handleSaveProfile}
            className="bg-[#14222D] border border-[#243949] rounded-2xl p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Nombre completo</label>
                <input
                  type="text"
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0E1820] border border-[#243949] text-sm text-white focus:outline-none focus:border-[#7ED21B]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Empresa / Flotilla</label>
                <input
                  type="text"
                  value={editCompany}
                  onChange={(e) => setEditCompany(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0E1820] border border-[#243949] text-sm text-white focus:outline-none focus:border-[#7ED21B]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">No. Económico / Placas</label>
                <input
                  type="text"
                  value={editEco}
                  onChange={(e) => setEditEco(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0E1820] border border-[#243949] text-sm text-white focus:outline-none focus:border-[#7ED21B]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Licencia Federal</label>
                <input
                  type="text"
                  value={editLicense}
                  onChange={(e) => setEditLicense(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0E1820] border border-[#243949] text-sm text-white focus:outline-none focus:border-[#7ED21B]"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-3">
              {profileSavedMsg && (
                <span className="text-xs text-[#7ED21B] font-semibold">Perfil actualizado</span>
              )}
              <button
                type="submit"
                className="min-h-[42px] px-4 rounded-xl bg-[#7ED21B] hover:bg-[#6EC012] text-[#0E1820] text-xs font-bold cursor-pointer"
              >
                Guardar cambios
              </button>
            </div>
          </form>
        )}

        {/* Resumen KPIs */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Resumen de operación">
          <div className="bg-[#14222D] border border-[#243949] rounded-2xl p-3.5">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Route className="w-4 h-4 text-[#7ED21B]" />
              <span>Viajes</span>
            </div>
            <p className="text-2xl font-bold text-white font-mono tabular-nums mt-1">
              {kpis.totalTrips}
            </p>
          </div>

          <div className="bg-[#14222D] border border-[#243949] rounded-2xl p-3.5">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <MapPin className="w-4 h-4 text-[#7ED21B]" />
              <span>Kilómetros</span>
            </div>
            <p className="text-2xl font-bold text-white font-mono tabular-nums mt-1">
              {kpis.totalKm.toLocaleString('es-MX')} km
            </p>
          </div>

          <div className="bg-[#14222D] border border-[#243949] rounded-2xl p-3.5">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Clock className="w-4 h-4 text-[#FDBE20]" />
              <span>Tiempo en ruta</span>
            </div>
            <p className="text-2xl font-bold text-white font-mono tabular-nums mt-1">
              {formatDuration(kpis.totalMinutes)}
            </p>
          </div>

          <div className="bg-[#14222D] border border-[#243949] rounded-2xl p-3.5">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Coins className="w-4 h-4 text-[#E97F35]" />
              <span>Gastos totales</span>
            </div>
            <p className="text-2xl font-bold text-white font-mono tabular-nums mt-1">
              ${kpis.totalExpenses.toLocaleString('es-MX')}
            </p>
          </div>
        </section>

        {/* Barra de filtros y búsqueda */}
        <section className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#14222D] border border-[#243949]">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'completado', label: 'Completados' },
                { id: 'en_curso', label: 'En curso' },
                { id: 'cancelado', label: 'Cancelados' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`min-h-[38px] px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-[#7ED21B] text-[#0E1820]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar destino, origen u operador..."
              className="w-full h-11 pl-9 pr-3 rounded-xl bg-[#14222D] border border-[#243949] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#7ED21B]"
            />
          </div>
        </section>

        {/* Lista de viajes */}
        <section className="space-y-3" aria-label="Listado de rutas realizadas">
          {filteredTrips.map((trip) => {
            const totalCost =
              Number(trip.actualTollsMXN || 0) +
              Number(trip.dieselCostMXN || 0) +
              Number(trip.otherExpensesMXN || 0);

            const startedFormatted = new Date(trip.startedAt).toLocaleString('es-MX', {
              day: '2-digit',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            });

            const isConfirmingDelete = confirmDeleteTripId === trip.id;

            return (
              <article
                key={trip.id}
                className={`bg-[#14222D] rounded-2xl p-4 space-y-3 border ${
                  trip.status === 'en_curso' ? 'border-[#FDBE20]/70' : 'border-[#243949]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {trip.status === 'completado' ? (
                        <CheckCircle2 className="w-4 h-4 text-[#7ED21B] shrink-0" />
                      ) : trip.status === 'cancelado' ? (
                        <XCircle className="w-4 h-4 text-[#E97F35] shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 text-[#FDBE20] shrink-0" />
                      )}
                      <h2 className="text-sm sm:text-base font-bold text-white leading-snug">
                        {trip.originName.split(' (')[0]} → {trip.destinationName.split(' (')[0]}
                      </h2>
                    </div>
                    <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                      {startedFormatted} · {trip.driverName}
                      {trip.economicNumber ? ` (${trip.economicNumber})` : ''}
                    </p>
                  </div>

                  {isConfirmingDelete ? (
                    <div className="flex items-center gap-1 bg-[#0E1820] border border-[#E97F35] rounded-xl p-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteTripId(null);
                          onDeleteTrip(trip.id);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[#E97F35] text-[#0E1820] text-xs font-bold cursor-pointer"
                      >
                        Borrar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTripId(null)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#1A2C3A] text-slate-200 text-xs font-semibold cursor-pointer"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteTripId(trip.id)}
                      aria-label="Eliminar registro de viaje"
                      className="w-9 h-9 rounded-xl bg-[#0E1820] hover:bg-red-600/20 border border-[#243949] hover:border-red-500/40 text-slate-400 hover:text-red-300 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Datos de unidad y métricas */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono tabular-nums bg-[#0E1820] border border-[#243949] rounded-xl p-3">
                  <div>
                    <span className="text-slate-400 font-sans block">Unidad</span>
                    <span className="text-white font-semibold truncate block">
                      {trip.truckName}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-sans block">Distancia / Tiempo</span>
                    <span className="text-white font-semibold">
                      {trip.actualDistanceKm || trip.plannedDistanceKm} km ·{' '}
                      {formatDuration(trip.actualDurationMinutes || trip.plannedDurationMinutes)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-sans block">Casetas / Diésel</span>
                    <span className="text-white font-semibold">
                      ${trip.actualTollsMXN} / ${trip.dieselCostMXN}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-sans block">Total Gastos</span>
                    <span className="text-[#FDBE20] font-semibold">
                      ${totalCost.toLocaleString('es-MX')} MXN
                    </span>
                  </div>
                </div>

                {/* Metadatos adicionales + Acciones (Reanudar/Cerrar si está en curso, o Repetir) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                  <div className="text-xs text-slate-300 space-y-1 min-w-0">
                    <div className="flex items-center gap-3 flex-wrap text-slate-400">
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Truck className="w-3.5 h-3.5" />
                        {trip.truckHeight.toFixed(2)}m · {trip.truckWeight}t · {trip.truckAxles} ejes
                      </span>
                      {trip.isHazmat && (
                        <span className="inline-flex items-center gap-1 text-[#E97F35] font-semibold">
                          <Flame className="w-3.5 h-3.5" />
                          HAZMAT
                        </span>
                      )}
                      {trip.checklistCompleted && (
                        <span className="text-[#7ED21B] font-medium">Checklist pre-viaje OK</span>
                      )}
                    </div>
                    {trip.notes && (
                      <p className="text-slate-300 leading-relaxed">{trip.notes}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {trip.status === 'en_curso' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onResumeTrip(trip)}
                          className="min-h-[42px] px-3.5 rounded-xl bg-[#7ED21B] hover:bg-[#6EC012] text-[#0E1820] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Navigation className="w-4 h-4" />
                          <span>Reanudar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openCloseTripModal(trip)}
                          className="min-h-[42px] px-3.5 rounded-xl bg-[#E97F35]/20 hover:bg-[#E97F35]/30 border border-[#E97F35]/60 text-[#FDBE20] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Flag className="w-4 h-4" />
                          <span>Cerrar viaje</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRepeatTrip(trip)}
                        className="min-h-[42px] px-4 rounded-xl bg-[#7ED21B]/15 hover:bg-[#7ED21B]/25 border border-[#7ED21B]/50 text-[#7ED21B] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>Repetir ruta</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}

          {filteredTrips.length === 0 && (
            <div className="bg-[#14222D] border border-[#243949] rounded-2xl p-8 text-center space-y-2">
              <p className="text-base font-semibold text-white">
                Aún no hay viajes registrados en tu bitácora
              </p>
              <p className="text-sm text-slate-400">
                Cada vez que inicies y finalices una navegación en Ruta Pesada, el recorrido, tiempo y gastos quedarán guardados aquí automáticamente.
              </p>
            </div>
          )}
        </section>
      </main>

      {/* Modal para cerrar viaje que quedó en_curso desde la Bitácora */}
      {closingTrip && (
        <div
          className="fixed inset-0 z-[750] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="close-ongoing-title"
        >
          <form
            onSubmit={handleSubmitCloseOngoing}
            className="w-full sm:max-w-md bg-[#14222D] border-t sm:border border-[#243949] rounded-t-3xl sm:rounded-3xl p-5 pb-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <Flag className="w-5 h-5 text-[#7ED21B] shrink-0" />
                <h2 id="close-ongoing-title" className="text-base font-bold text-white truncate">
                  Cerrar Viaje Pendiente
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setClosingTrip(null)}
                aria-label="Cancelar"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-[#1A2C3A] text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-300 truncate">
              {closingTrip.originName.split(' (')[0]} → {closingTrip.destinationName.split(' (')[0]}
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCloseStatus('completado')}
                className={`min-h-[44px] rounded-xl border text-xs font-bold cursor-pointer ${
                  closeStatus === 'completado'
                    ? 'bg-[#7ED21B]/20 border-[#7ED21B] text-[#7ED21B]'
                    : 'bg-[#0E1820] border-[#243949] text-slate-300'
                }`}
              >
                Completado
              </button>
              <button
                type="button"
                onClick={() => setCloseStatus('cancelado')}
                className={`min-h-[44px] rounded-xl border text-xs font-bold cursor-pointer ${
                  closeStatus === 'cancelado'
                    ? 'bg-[#E97F35]/20 border-[#E97F35] text-[#FDBE20]'
                    : 'bg-[#0E1820] border-[#243949] text-slate-300'
                }`}
              >
                Cancelado
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Casetas ($MXN)</label>
                <input
                  type="number"
                  min="0"
                  value={closeTolls}
                  onChange={(e) => setCloseTolls(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0E1820] border border-[#243949] text-white font-mono text-sm focus:outline-none focus:border-[#7ED21B]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Diésel ($MXN)</label>
                <input
                  type="number"
                  min="0"
                  value={closeDiesel}
                  onChange={(e) => setCloseDiesel(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0E1820] border border-[#243949] text-white font-mono text-sm focus:outline-none focus:border-[#7ED21B]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Otros ($MXN)</label>
                <input
                  type="number"
                  min="0"
                  value={closeOther}
                  onChange={(e) => setCloseOther(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0E1820] border border-[#243949] text-white font-mono text-sm focus:outline-none focus:border-[#7ED21B]"
                />
              </div>
            </div>

            <textarea
              rows={2}
              value={closeNotes}
              onChange={(e) => setCloseNotes(e.target.value)}
              placeholder="Notas de entrega (opcional)"
              className="w-full rounded-xl bg-[#0E1820] border border-[#243949] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#7ED21B] resize-none"
            />

            <button
              type="submit"
              className="w-full min-h-[50px] rounded-xl bg-[#7ED21B] hover:bg-[#6EC012] text-[#0E1820] font-bold text-sm cursor-pointer"
            >
              Guardar Cierre de Viaje
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
