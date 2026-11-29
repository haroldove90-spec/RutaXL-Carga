import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Ban,
  BookmarkPlus,
  CheckCircle2,
  ClipboardCheck,
  Flame,
  History,
  Navigation,
  Scale,
  ShieldCheck,
  Trash2,
  UserCircle2,
} from 'lucide-react';
import { AuthorizedRoute, TripRecord, TruckProfile, UserProfile } from '../types';
import { TruckIllustration } from './TruckIllustration';
import { PWAInstallButton } from './PWAInstallButton';

interface TruckSelectorProps {
  user: UserProfile;
  trucks: TruckProfile[];
  selectedTruck: TruckProfile;
  authorizedRoutes: AuthorizedRoute[];
  tripsCount: number;
  ongoingTrip: TripRecord | null;
  onResumeOngoingTrip: (trip: TripRecord) => void;
  onSelectPreset: (truck: TruckProfile) => void;
  onUpdateField: (
    field: keyof Pick<TruckProfile, 'height' | 'width' | 'length' | 'weight' | 'axles'>,
    value: number
  ) => void;
  onToggleHazmat: (enabled: boolean) => void;
  onSaveCustomTruck: (name: string) => void;
  onDeleteCustomTruck: (truckId: string) => void;
  onLaunchAuthorizedRoute: (authRoute: AuthorizedRoute) => void;
  onOpenHistory: () => void;
  onOpenAuth: () => void;
  onConfirm: () => void;
}

const LOGO_URL = 'https://daloocomercializadora.com.mx/rutapesadalogo.png';

export const TruckSelector: React.FC<TruckSelectorProps> = ({
  user,
  trucks,
  selectedTruck,
  authorizedRoutes,
  tripsCount,
  ongoingTrip,
  onResumeOngoingTrip,
  onSelectPreset,
  onUpdateField,
  onToggleHazmat,
  onSaveCustomTruck,
  onDeleteCustomTruck,
  onLaunchAuthorizedRoute,
  onOpenHistory,
  onOpenAuth,
  onConfirm,
}) => {
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [customUnitName, setCustomUnitName] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [confirmDeleteTruckId, setConfirmDeleteTruckId] = useState<string | null>(null);

  const prioritizedRoutes = useMemo(() => {
    const activeFirst = [...authorizedRoutes].sort((a, b) => {
      const aActive = a.status === 'Activa' ? 1 : 0;
      const bActive = b.status === 'Activa' ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      if (user.isGuest || user.role === 'admin_flotilla') return 0;
      const nameKey = user.fullName.trim().toLowerCase();
      const ecoKey = user.economicNumber.trim().toLowerCase();
      const aMatch =
        (nameKey && a.assignedDriver.toLowerCase().includes(nameKey)) ||
        (ecoKey && a.assignedDriver.toLowerCase().includes(ecoKey));
      const bMatch =
        (nameKey && b.assignedDriver.toLowerCase().includes(nameKey)) ||
        (ecoKey && b.assignedDriver.toLowerCase().includes(ecoKey));
      return Number(bMatch) - Number(aMatch);
    });
    return activeFirst;
  }, [authorizedRoutes, user]);

  const handleNumericChange = (
    field: keyof Pick<TruckProfile, 'height' | 'width' | 'length' | 'weight' | 'axles'>,
    raw: string
  ) => {
    const parsed = parseFloat(raw);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      onUpdateField(field, parsed);
    }
  };

  const handleSaveUnit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customUnitName.trim();
    if (!cleaned) return;
    onSaveCustomTruck(cleaned);
    setCustomUnitName('');
    setShowSaveForm(false);
    setSavedNotice(`Unidad "${cleaned}" guardada en flotilla.`);
    setTimeout(() => setSavedNotice(null), 3200);
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#0E1820] text-slate-100 flex flex-col">
      {/* Cabecera compacta estilo cabina con logo sin encapsular, Bitácora, Cuenta y PWA */}
      <header className="sticky top-0 z-20 bg-[#14222D]/95 backdrop-blur-md border-b border-[#243949] px-3 sm:px-4 lg:px-8 h-16 flex items-center justify-between gap-2">
        <img
          src={LOGO_URL}
          alt="Ruta Pesada"
          className="h-8 sm:h-10 w-auto object-contain shrink-0"
        />

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenHistory}
            aria-label="Bitácora de viajes"
            title="Bitácora de viajes"
            className="min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-[#1A2C3A] hover:bg-[#243949] border border-[#243949] text-slate-100 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <History className="w-4 h-4 text-[#7ED21B] shrink-0" />
            <span className="hidden sm:inline">Bitácora</span>
            {tripsCount > 0 && (
              <span className="font-mono text-[#7ED21B] tabular-nums">({tripsCount})</span>
            )}
          </button>

          <button
            type="button"
            onClick={user.isGuest ? onOpenAuth : onOpenHistory}
            className="min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-[#1A2C3A] hover:bg-[#243949] border border-[#243949] text-slate-100 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer max-w-[116px] sm:max-w-[200px]"
          >
            <UserCircle2 className="w-4 h-4 text-[#FDBE20] shrink-0" />
            <span className="truncate">
              {user.isGuest ? 'Entrar' : user.fullName.split(' ')[0]}
            </span>
          </button>

          <PWAInstallButton />
        </div>
      </header>

      {/* Contenido principal Mobile-First con expansión limpia en tablet/escritorio */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 lg:px-8 pt-5 pb-28 lg:pb-10">
        {/* Banner de viaje en curso pendiente (recuperación tras recarga o cierre) */}
        {ongoingTrip && (
          <div className="mb-5 rounded-2xl bg-[#14222D] border-2 border-[#FDBE20] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wide text-[#FDBE20]">
                Viaje en curso detectado
              </p>
              <p className="text-sm sm:text-base font-bold text-white truncate mt-0.5">
                {ongoingTrip.originName.split(' (')[0]} → {ongoingTrip.destinationName.split(' (')[0]}
              </p>
              <p className="text-xs text-slate-400 truncate">
                {ongoingTrip.truckName} · {ongoingTrip.plannedDistanceKm} km planeados
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onResumeOngoingTrip(ongoingTrip)}
                className="min-h-[42px] px-4 rounded-xl bg-[#7ED21B] hover:bg-[#6EC012] text-[#0E1820] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Navigation className="w-4 h-4" />
                <span>Reanudar viaje</span>
              </button>
              <button
                type="button"
                onClick={onOpenHistory}
                className="min-h-[42px] px-3 rounded-xl bg-[#1A2C3A] hover:bg-[#243949] border border-[#243949] text-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Cerrar en Bitácora
              </button>
            </div>
          </div>
        )}

        <div className="mb-5 lg:mb-7 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-white text-balance">
              Seleccionar Unidad / Ruta Segura
            </h1>
            <p className="text-sm text-slate-300/80 mt-1">
              {user.role === 'admin_flotilla'
                ? `Panel Admin · ${user.companyName} — Configura unidades y despacha rutas seguras.`
                : user.isGuest
                  ? 'Elige el perfil de tu camión y verifica dimensiones reales para evitar puentes bajos.'
                  : `${user.fullName}${user.economicNumber ? ` · ${user.economicNumber}` : ''} — Tu unidad predeterminada está lista.`}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Columna izquierda — Cuadrícula de camiones predefinidos y de flotilla */}
          <section className="lg:col-span-7 space-y-5" aria-label="Perfiles de camiones">
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              {trucks.map((truck) => {
                const isSelected = selectedTruck.id === truck.id;
                const isFullRestricted = Boolean(truck.restrictedToETAndA);
                const isConfirmingDelete = confirmDeleteTruckId === truck.id;

                return (
                  <div key={truck.id} className="relative">
                    <button
                      type="button"
                      onClick={() => onSelectPreset(truck)}
                      aria-pressed={isSelected}
                      className={`w-full text-left rounded-2xl p-3.5 sm:p-5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7ED21B] active:scale-[0.985] min-h-[168px] sm:min-h-[188px] flex flex-col justify-between cursor-pointer ${
                        isSelected
                          ? 'bg-[#1A2C3A] border-2 border-[#7ED21B] shadow-[0_0_0_1px_rgba(126,210,27,0.28),0_12px_28px_rgba(0,0,0,0.45)]'
                          : 'bg-[#14222D] border border-[#243949] hover:border-[#324E63]'
                      }`}
                    >
                      <div className={truck.isCustom ? 'pr-8' : ''}>
                        <h2 className="text-sm sm:text-base font-semibold text-white leading-snug truncate">
                          {truck.name}
                        </h2>
                        <p className="text-xs text-slate-400 mt-0.5 font-mono truncate">
                          {truck.sctClass} · {truck.axles} ejes
                          {truck.hazmat ? ' · HAZMAT' : truck.isCustom ? ' · Flotilla' : ''}
                        </p>
                      </div>

                      <div className="my-2.5 flex items-center justify-center">
                        <TruckIllustration
                          type={truck.visualType}
                          selected={isSelected}
                          className="w-full max-w-[170px] h-12 sm:h-14"
                        />
                      </div>

                      <div className="flex items-end justify-between gap-2 pt-1">
                        <div className="space-y-1 text-xs sm:text-sm font-mono tabular-nums text-slate-200">
                          <div className="flex items-center gap-1.5">
                            <ArrowDownUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{truck.height.toFixed(2)}m alto</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Scale className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{truck.weight}t</span>
                          </div>
                        </div>

                        {isSelected ? (
                          <CheckCircle2
                            className="w-6 h-6 text-[#7ED21B] shrink-0"
                            aria-label="Unidad seleccionada"
                          />
                        ) : isFullRestricted ? (
                          <Ban
                            className="w-5 h-5 text-[#E97F35] shrink-0"
                            aria-label="Restringido a carreteras ET y A"
                          />
                        ) : null}
                      </div>
                    </button>

                    {/* Botón con confirmación en 2 toques para eliminar unidades personalizadas */}
                    {truck.isCustom &&
                      (isConfirmingDelete ? (
                        <div className="absolute top-2 right-2 z-10 flex items-center gap-1 bg-[#0E1820] border border-[#E97F35] rounded-xl p-1 shadow-xl">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteTruckId(null);
                              onDeleteCustomTruck(truck.id);
                            }}
                            className="px-2 py-1 rounded-lg bg-[#E97F35] text-[#0E1820] text-[11px] font-bold cursor-pointer"
                          >
                            Borrar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTruckId(null)}
                            className="px-2 py-1 rounded-lg bg-[#1A2C3A] text-slate-200 text-[11px] font-semibold cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTruckId(truck.id)}
                          aria-label={`Eliminar unidad ${truck.name}`}
                          title="Eliminar unidad de flotilla"
                          className="absolute top-2.5 right-2.5 w-9 h-9 rounded-xl bg-[#0E1820]/90 hover:bg-red-600/25 border border-[#243949] hover:border-red-500/50 text-slate-400 hover:text-red-300 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ))}
                  </div>
                );
              })}
            </div>

            {/* Nota normativa para la unidad seleccionada */}
            <div
              className={`rounded-xl p-3.5 border flex items-start gap-3 ${
                selectedTruck.restrictedToETAndA || selectedTruck.hazmat
                  ? 'bg-[#E97F35]/12 border-[#E97F35]/50 text-[#FDBE20]'
                  : 'bg-[#14222D] border-[#243949] text-slate-300'
              }`}
            >
              {selectedTruck.restrictedToETAndA || selectedTruck.hazmat ? (
                <AlertTriangle className="w-5 h-5 text-[#E97F35] shrink-0 mt-0.5" />
              ) : (
                <ShieldCheck className="w-5 h-5 text-[#7ED21B] shrink-0 mt-0.5" />
              )}
              <div className="text-xs sm:text-sm leading-relaxed">
                <p className="font-semibold text-white">
                  {selectedTruck.restrictedToETAndA
                    ? 'Restricción Federal NOM-012 (Doble Remolque)'
                    : selectedTruck.hazmat
                      ? 'Carga Peligrosa Activa · NOM-002-SCT'
                      : `Perfil Activo: ${selectedTruck.name}`}
                </p>
                <p className="text-slate-300 mt-0.5">
                  {selectedTruck.hazmat
                    ? 'Se evitarán túneles con restricción de materiales peligrosos y zonas urbanas sensibles.'
                    : selectedTruck.restrictionNote ||
                      'Se aplicarán filtros automáticos de altura, peso por eje y radios de giro.'}
                </p>
              </div>
            </div>

            {/* Rutas Autorizadas asignadas por el dueño de la flotilla */}
            {prioritizedRoutes.length > 0 && (
              <div className="bg-[#14222D] border border-[#243949] rounded-2xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-[#7ED21B]" />
                    <h2 className="text-sm font-semibold text-white">
                      {user.role === 'admin_flotilla'
                        ? 'Rutas Autorizadas de la Flotilla'
                        : 'Mis Rutas Asignadas y Autorizadas'}
                    </h2>
                  </div>
                  <span className="text-xs text-[#FDBE20] font-mono">
                    {prioritizedRoutes.filter((r) => r.status === 'Activa').length} activas
                  </span>
                </div>

                <div className="divide-y divide-[#243949]">
                  {prioritizedRoutes.slice(0, 3).map((authRoute) => (
                    <button
                      key={authRoute.id}
                      type="button"
                      onClick={() => onLaunchAuthorizedRoute(authRoute)}
                      className="w-full text-left py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 hover:bg-[#1A2C3A]/80 rounded-lg px-2 -mx-2 transition-colors cursor-pointer min-h-[56px]"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {authRoute.title}
                        </p>
                        <p className="text-xs text-slate-400 truncate mt-0.5">
                          {authRoute.code} · {authRoute.assignedDriver}
                          {authRoute.status === 'Completada' ? ' · Completada' : ''}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-bold whitespace-nowrap shrink-0 ${
                          authRoute.status === 'Completada' ? 'text-slate-400' : 'text-[#7ED21B]'
                        }`}
                      >
                        Cargar ruta
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Columna derecha — Campos editables de dimensiones + HAZMAT + Guardar en Flotilla + CTA */}
          <section
            className="lg:col-span-5 bg-[#14222D] border border-[#243949] rounded-2xl p-4 sm:p-5"
            aria-label="Ajuste de dimensiones de la unidad"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm sm:text-base font-semibold text-white">
                Ajustar medidas de la unidad
              </h2>
              <button
                type="button"
                onClick={() => setShowSaveForm((prev) => !prev)}
                className="text-xs font-semibold text-[#7ED21B] hover:text-[#9BE83E] flex items-center gap-1.5 min-h-[36px] px-2 rounded-lg hover:bg-[#7ED21B]/10 transition-colors cursor-pointer whitespace-nowrap"
              >
                <BookmarkPlus className="w-4 h-4" />
                <span>Guardar unidad</span>
              </button>
            </div>

            {showSaveForm && (
              <form
                onSubmit={handleSaveUnit}
                className="mb-4 p-3 rounded-xl bg-[#0E1820] border border-[#243949] space-y-2.5"
              >
                <label htmlFor="custom-truck-name" className="block text-xs font-medium text-slate-300">
                  Nombre / Económico de la empresa
                </label>
                <div className="flex gap-2">
                  <input
                    id="custom-truck-name"
                    type="text"
                    value={customUnitName}
                    onChange={(e) => setCustomUnitName(e.target.value)}
                    placeholder="Ej. Kenworth T680 Eco-14"
                    className="flex-1 min-w-0 h-11 px-3 rounded-lg bg-[#14222D] border border-[#243949] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#7ED21B]"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-3.5 rounded-lg bg-[#7ED21B] hover:bg-[#6EC012] text-[#0E1820] text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    Guardar
                  </button>
                </div>
              </form>
            )}

            {savedNotice && (
              <p className="mb-3 text-xs text-[#7ED21B] font-medium">{savedNotice}</p>
            )}

            <div className="grid grid-cols-2 gap-3.5">
              {/* Altura */}
              <div className="relative">
                <label
                  htmlFor="truck-height"
                  className="absolute -top-2 left-3 px-1.5 bg-[#14222D] text-xs font-medium text-slate-400"
                >
                  Altura (m)
                </label>
                <input
                  id="truck-height"
                  type="number"
                  step="0.05"
                  min="2.0"
                  max="5.0"
                  value={selectedTruck.height}
                  onChange={(e) => handleNumericChange('height', e.target.value)}
                  className="w-full h-13 px-3.5 pt-1 rounded-xl bg-[#0E1820] border border-[#243949] text-white font-mono text-lg font-semibold tabular-nums focus:outline-none focus:border-[#7ED21B] focus:ring-1 focus:ring-[#7ED21B] transition-colors"
                />
              </div>

              {/* Ancho */}
              <div className="relative">
                <label
                  htmlFor="truck-width"
                  className="absolute -top-2 left-3 px-1.5 bg-[#14222D] text-xs font-medium text-slate-400"
                >
                  Ancho (m)
                </label>
                <input
                  id="truck-width"
                  type="number"
                  step="0.1"
                  min="1.8"
                  max="3.5"
                  value={selectedTruck.width}
                  onChange={(e) => handleNumericChange('width', e.target.value)}
                  className="w-full h-13 px-3.5 pt-1 rounded-xl bg-[#0E1820] border border-[#243949] text-white font-mono text-lg font-semibold tabular-nums focus:outline-none focus:border-[#7ED21B] focus:ring-1 focus:ring-[#7ED21B] transition-colors"
                />
              </div>

              {/* Peso Bruto */}
              <div className="relative">
                <label
                  htmlFor="truck-weight"
                  className="absolute -top-2 left-3 px-1.5 bg-[#14222D] text-xs font-medium text-slate-400"
                >
                  Peso Bruto (t)
                </label>
                <input
                  id="truck-weight"
                  type="number"
                  step="0.5"
                  min="3.5"
                  max="90"
                  value={selectedTruck.weight}
                  onChange={(e) => handleNumericChange('weight', e.target.value)}
                  className="w-full h-13 px-3.5 pt-1 rounded-xl bg-[#0E1820] border border-[#243949] text-white font-mono text-lg font-semibold tabular-nums focus:outline-none focus:border-[#7ED21B] focus:ring-1 focus:ring-[#7ED21B] transition-colors"
                />
              </div>

              {/* Ejes */}
              <div className="relative">
                <label
                  htmlFor="truck-axles"
                  className="absolute -top-2 left-3 px-1.5 bg-[#14222D] text-xs font-medium text-slate-400"
                >
                  Ejes
                </label>
                <input
                  id="truck-axles"
                  type="number"
                  step="1"
                  min="2"
                  max="11"
                  value={selectedTruck.axles}
                  onChange={(e) => handleNumericChange('axles', e.target.value)}
                  className="w-full h-13 px-3.5 pt-1 rounded-xl bg-[#0E1820] border border-[#243949] text-white font-mono text-lg font-semibold tabular-nums focus:outline-none focus:border-[#7ED21B] focus:ring-1 focus:ring-[#7ED21B] transition-colors"
                />
              </div>

              {/* Largo total */}
              <div className="relative col-span-2">
                <label
                  htmlFor="truck-length"
                  className="absolute -top-2 left-3 px-1.5 bg-[#14222D] text-xs font-medium text-slate-400"
                >
                  Largo Total (m)
                </label>
                <input
                  id="truck-length"
                  type="number"
                  step="0.5"
                  min="5"
                  max="35"
                  value={selectedTruck.length}
                  onChange={(e) => handleNumericChange('length', e.target.value)}
                  className="w-full h-13 px-3.5 pt-1 rounded-xl bg-[#0E1820] border border-[#243949] text-white font-mono text-lg font-semibold tabular-nums focus:outline-none focus:border-[#7ED21B] focus:ring-1 focus:ring-[#7ED21B] transition-colors"
                />
              </div>

              {/* Selector táctil Carga Peligrosa (HAZMAT / NOM-002-SCT) */}
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(selectedTruck.hazmat)}
                onClick={() => onToggleHazmat(!selectedTruck.hazmat)}
                className={`col-span-2 min-h-[56px] px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                  selectedTruck.hazmat
                    ? 'bg-[#E97F35]/15 border-[#E97F35] text-white'
                    : 'bg-[#0E1820] border-[#243949] hover:border-[#324E63] text-slate-200'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Flame
                    className={`w-5 h-5 shrink-0 ${
                      selectedTruck.hazmat ? 'text-[#E97F35]' : 'text-slate-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-tight truncate">
                      Carga Peligrosa (HAZMAT)
                    </p>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      Evita túneles restringidos y zonas urbanas (NOM-002)
                    </p>
                  </div>
                </div>
                <div
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                    selectedTruck.hazmat ? 'bg-[#E97F35] justify-end' : 'bg-[#243949] justify-start'
                  }`}
                >
                  <div className="w-5 h-5 rounded-full bg-white shadow" />
                </div>
              </button>
            </div>

            {/* Botón CTA en escritorio */}
            <div className="hidden lg:block mt-6">
              <button
                type="button"
                onClick={onConfirm}
                className="w-full min-h-[54px] px-5 rounded-xl bg-[#7ED21B] hover:bg-[#6EC012] active:scale-[0.99] text-[#0E1820] font-bold text-base transition-all shadow-lg shadow-black/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDBE20]"
              >
                Confirmar Unidad y Buscar Destino
              </button>
            </div>
          </section>
        </div>
      </main>

      {/* Botón CTA fijo en zona de pulgar para móvil */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 p-4 bg-gradient-to-t from-[#0E1820] via-[#0E1820]/95 to-transparent">
        <button
          type="button"
          onClick={onConfirm}
          className="w-full min-h-[54px] px-5 rounded-xl bg-[#7ED21B] hover:bg-[#6EC012] active:scale-[0.985] text-[#0E1820] font-bold text-base transition-all shadow-lg shadow-black/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDBE20]"
        >
          Confirmar Unidad y Buscar Destino
        </button>
      </div>
    </div>
  );
};
