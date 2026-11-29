import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Ban,
  BookmarkPlus,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { AuthorizedRoute, TruckProfile } from '../types';
import { TruckIllustration } from './TruckIllustration';
import { PWAInstallButton } from './PWAInstallButton';

interface TruckSelectorProps {
  trucks: TruckProfile[];
  selectedTruck: TruckProfile;
  authorizedRoutes: AuthorizedRoute[];
  onSelectPreset: (truck: TruckProfile) => void;
  onUpdateField: (
    field: keyof Pick<TruckProfile, 'height' | 'width' | 'length' | 'weight' | 'axles'>,
    value: number
  ) => void;
  onSaveCustomTruck: (name: string) => void;
  onLaunchAuthorizedRoute: (authRoute: AuthorizedRoute) => void;
  onConfirm: () => void;
}

export const TruckSelector: React.FC<TruckSelectorProps> = ({
  trucks,
  selectedTruck,
  authorizedRoutes,
  onSelectPreset,
  onUpdateField,
  onSaveCustomTruck,
  onLaunchAuthorizedRoute,
  onConfirm,
}) => {
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [customUnitName, setCustomUnitName] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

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
    <div className="min-h-[100dvh] w-full bg-[#11131A] text-slate-100 flex flex-col">
      {/* Cabecera compacta estilo cabina con botón PWA */}
      <header className="sticky top-0 z-20 bg-[#151822]/95 backdrop-blur-md border-b border-slate-800/80 px-4 lg:px-8 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
            <Compass className="w-4 h-4 text-emerald-400" />
          </div>
          <span className="font-bold tracking-tight text-base text-white whitespace-nowrap">
            RutaXL Carga
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline text-xs font-medium text-slate-400 whitespace-nowrap">
            Normativa SCT · NOM-012
          </span>
          <PWAInstallButton />
        </div>
      </header>

      {/* Contenido principal Mobile-First con expansión limpia en tablet/escritorio */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 lg:px-8 pt-5 pb-28 lg:pb-10">
        <div className="mb-5 lg:mb-7">
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-white text-balance">
            Seleccionar Unidad / Ruta Segura
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Elige el perfil de tu camión y verifica dimensiones reales para evitar puentes bajos y vías restringidas.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Columna izquierda — Cuadrícula de camiones predefinidos y de flotilla */}
          <section className="lg:col-span-7 space-y-5" aria-label="Perfiles de camiones">
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              {trucks.map((truck) => {
                const isSelected = selectedTruck.id === truck.id;
                const isFullRestricted = Boolean(truck.restrictedToETAndA);

                return (
                  <button
                    key={truck.id}
                    type="button"
                    onClick={() => onSelectPreset(truck)}
                    aria-pressed={isSelected}
                    className={`relative text-left rounded-2xl p-3.5 sm:p-5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 active:scale-[0.985] min-h-[168px] sm:min-h-[188px] flex flex-col justify-between cursor-pointer ${
                      isSelected
                        ? 'bg-[#1D2430] border-2 border-emerald-500 shadow-[0_0_0_1px_rgba(34,197,94,0.25),0_12px_28px_rgba(0,0,0,0.4)]'
                        : 'bg-[#1A1E29] border border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <div>
                      <h2 className="text-sm sm:text-base font-semibold text-white leading-snug truncate">
                        {truck.name}
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5 font-mono truncate">
                        {truck.sctClass} · {truck.axles} ejes{truck.isCustom ? ' · Flotilla' : ''}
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
                          className="w-6 h-6 text-emerald-400 shrink-0"
                          aria-label="Unidad seleccionada"
                        />
                      ) : isFullRestricted ? (
                        <Ban
                          className="w-5 h-5 text-orange-400 shrink-0"
                          aria-label="Restringido a carreteras ET y A"
                        />
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Nota normativa para la unidad seleccionada */}
            <div
              className={`rounded-xl p-3.5 border flex items-start gap-3 ${
                selectedTruck.restrictedToETAndA
                  ? 'bg-orange-500/10 border-orange-500/35 text-orange-200'
                  : 'bg-[#181C26] border-slate-800 text-slate-300'
              }`}
            >
              {selectedTruck.restrictedToETAndA ? (
                <AlertTriangle className="w-5 h-5 text-orange-400 shrink-0 mt-0.5" />
              ) : (
                <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              )}
              <div className="text-xs sm:text-sm leading-relaxed">
                <p className="font-semibold text-white">
                  {selectedTruck.restrictedToETAndA
                    ? 'Restricción Federal NOM-012 (Doble Remolque)'
                    : `Perfil Activo: ${selectedTruck.name}`}
                </p>
                <p className="text-slate-300 mt-0.5">
                  {selectedTruck.restrictionNote ||
                    'Se aplicarán filtros automáticos de altura, peso por eje y radios de giro.'}
                </p>
              </div>
            </div>

            {/* Etapa 3: Rutas Autorizadas asignadas por el dueño de la flotilla */}
            {authorizedRoutes.length > 0 && (
              <div className="bg-[#171B24] border border-slate-800/90 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-emerald-400" />
                    <h2 className="text-sm font-semibold text-white">
                      Rutas Autorizadas por Flotilla
                    </h2>
                  </div>
                  <span className="text-xs text-slate-400 font-mono">
                    {authorizedRoutes.length} activas
                  </span>
                </div>

                <div className="divide-y divide-slate-800/80">
                  {authorizedRoutes.slice(0, 3).map((authRoute) => (
                    <button
                      key={authRoute.id}
                      type="button"
                      onClick={() => onLaunchAuthorizedRoute(authRoute)}
                      className="w-full text-left py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 hover:bg-[#1E2432]/70 rounded-lg px-2 -mx-2 transition-colors cursor-pointer min-h-[56px]"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {authRoute.title}
                        </p>
                        <p className="text-xs text-slate-400 truncate mt-0.5">
                          {authRoute.code} · {authRoute.assignedDriver}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-emerald-400 whitespace-nowrap shrink-0">
                        Cargar ruta
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Columna derecha — Campos editables de dimensiones + Guardar en Flotilla + CTA */}
          <section
            className="lg:col-span-5 bg-[#171B24] border border-slate-800/90 rounded-2xl p-4 sm:p-5"
            aria-label="Ajuste de dimensiones de la unidad"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm sm:text-base font-semibold text-white">
                Ajustar medidas de la unidad
              </h2>
              <button
                type="button"
                onClick={() => setShowSaveForm((prev) => !prev)}
                className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 flex items-center gap-1.5 min-h-[36px] px-2 rounded-lg hover:bg-emerald-500/10 transition-colors cursor-pointer whitespace-nowrap"
              >
                <BookmarkPlus className="w-4 h-4" />
                <span>Guardar unidad</span>
              </button>
            </div>

            {showSaveForm && (
              <form
                onSubmit={handleSaveUnit}
                className="mb-4 p-3 rounded-xl bg-[#11141C] border border-slate-700 space-y-2.5"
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
                    className="flex-1 min-w-0 h-11 px-3 rounded-lg bg-[#1A1F2B] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Guardar
                  </button>
                </div>
              </form>
            )}

            {savedNotice && (
              <p className="mb-3 text-xs text-emerald-300 font-medium">{savedNotice}</p>
            )}

            <div className="grid grid-cols-2 gap-3.5">
              {/* Altura */}
              <div className="relative">
                <label
                  htmlFor="truck-height"
                  className="absolute -top-2 left-3 px-1.5 bg-[#171B24] text-xs font-medium text-slate-400"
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
                  className="w-full h-13 px-3.5 pt-1 rounded-xl bg-[#11141C] border border-slate-700 text-white font-mono text-lg font-semibold tabular-nums focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-colors"
                />
              </div>

              {/* Ancho */}
              <div className="relative">
                <label
                  htmlFor="truck-width"
                  className="absolute -top-2 left-3 px-1.5 bg-[#171B24] text-xs font-medium text-slate-400"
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
                  className="w-full h-13 px-3.5 pt-1 rounded-xl bg-[#11141C] border border-slate-700 text-white font-mono text-lg font-semibold tabular-nums focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-colors"
                />
              </div>

              {/* Peso Bruto */}
              <div className="relative">
                <label
                  htmlFor="truck-weight"
                  className="absolute -top-2 left-3 px-1.5 bg-[#171B24] text-xs font-medium text-slate-400"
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
                  className="w-full h-13 px-3.5 pt-1 rounded-xl bg-[#11141C] border border-slate-700 text-white font-mono text-lg font-semibold tabular-nums focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-colors"
                />
              </div>

              {/* Ejes */}
              <div className="relative">
                <label
                  htmlFor="truck-axles"
                  className="absolute -top-2 left-3 px-1.5 bg-[#171B24] text-xs font-medium text-slate-400"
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
                  className="w-full h-13 px-3.5 pt-1 rounded-xl bg-[#11141C] border border-slate-700 text-white font-mono text-lg font-semibold tabular-nums focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-colors"
                />
              </div>

              {/* Largo total */}
              <div className="relative col-span-2">
                <label
                  htmlFor="truck-length"
                  className="absolute -top-2 left-3 px-1.5 bg-[#171B24] text-xs font-medium text-slate-400"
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
                  className="w-full h-13 px-3.5 pt-1 rounded-xl bg-[#11141C] border border-slate-700 text-white font-mono text-lg font-semibold tabular-nums focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-colors"
                />
              </div>
            </div>

            {/* Botón CTA en escritorio */}
            <div className="hidden lg:block mt-6">
              <button
                type="button"
                onClick={onConfirm}
                className="w-full min-h-[54px] px-5 rounded-xl bg-[#1EA463] hover:bg-[#199458] active:scale-[0.99] text-white font-semibold text-base transition-all shadow-lg shadow-emerald-950/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                Confirmar Unidad y Buscar Destino
              </button>
            </div>
          </section>
        </div>
      </main>

      {/* Botón CTA fijo en zona de pulgar para móvil */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 p-4 bg-gradient-to-t from-[#11131A] via-[#11131A]/95 to-transparent">
        <button
          type="button"
          onClick={onConfirm}
          className="w-full min-h-[54px] px-5 rounded-xl bg-[#1EA463] hover:bg-[#199458] active:scale-[0.985] text-white font-semibold text-base transition-all shadow-lg shadow-black/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
        >
          Confirmar Unidad y Buscar Destino
        </button>
      </div>
    </div>
  );
};
