import React, { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="min-h-[38px] px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Instalar App</span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-[800] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#1A1F2C] border border-slate-700 p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400">
                  <Smartphone className="w-5 h-5" />
                </div>
                <h3 id="pwa-install-title" className="text-base font-bold text-white">
                  Instalar RutaXL Carga
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Cerrar instrucciones"
                className="w-9 h-9 rounded-lg bg-[#242A3A] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono text-emerald-400 font-bold">1.</span>
                  <span>
                    Toca el botón <strong className="text-white inline-flex items-center gap-1">Compartir <Share className="w-3.5 h-3.5 inline" /></strong> en la barra inferior de Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono text-emerald-400 font-bold">2.</span>
                  <span>
                    Desliza hacia abajo y selecciona <strong className="text-white">Agregar a inicio</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono text-emerald-400 font-bold">3.</span>
                  <span>
                    Toca <strong className="text-white">Agregar</strong> para abrir RutaXL en pantalla completa sin navegador.
                  </span>
                </li>
              </ol>
            ) : (
              <div className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
                <p>
                  Instala <strong className="text-white">RutaXL Carga</strong> en el celular de cabina para usarlo como app nativa y con caché offline de rutas:
                </p>
                <p className="text-xs text-slate-400 bg-[#12151E] border border-slate-800 rounded-xl p-3">
                  En Chrome / Edge móvil: abre el menú superior (<strong className="text-slate-200">⋮</strong>) y elige <strong className="text-emerald-300">Instalar aplicación</strong> o <strong className="text-emerald-300">Agregar a pantalla principal</strong>.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="mt-4 w-full min-h-[44px] rounded-xl bg-[#1EA463] hover:bg-[#199458] text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed top-16 left-1/2 -translate-x-1/2 z-[750] flex items-center gap-2 rounded-xl bg-amber-500 text-slate-950 px-3.5 py-2 text-xs font-bold shadow-2xl whitespace-nowrap"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Sin señal celular · Usando rutas y mapa en caché</span>
    </div>
  );
};
