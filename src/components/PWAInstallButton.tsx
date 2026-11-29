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
        aria-label="Instalar Ruta Pesada"
        title="Instalar App"
        className="min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-[#7ED21B]/15 hover:bg-[#7ED21B]/25 border border-[#7ED21B]/45 text-[#7ED21B] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">Instalar App</span>
        <span className="sm:hidden">App</span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-[800] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#14222D] border border-[#243949] p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#7ED21B]/15 border border-[#7ED21B]/40 flex items-center justify-center text-[#7ED21B]">
                  <Smartphone className="w-5 h-5" />
                </div>
                <h3 id="pwa-install-title" className="text-base font-bold text-white">
                  Instalar Ruta Pesada
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Cerrar instrucciones"
                className="w-9 h-9 rounded-lg bg-[#1A2C3A] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono text-[#7ED21B] font-bold">1.</span>
                  <span>
                    Toca el botón <strong className="text-white inline-flex items-center gap-1">Compartir <Share className="w-3.5 h-3.5 inline" /></strong> en la barra inferior de Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono text-[#7ED21B] font-bold">2.</span>
                  <span>
                    Desliza hacia abajo y selecciona <strong className="text-white">Agregar a inicio</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono text-[#7ED21B] font-bold">3.</span>
                  <span>
                    Toca <strong className="text-white">Agregar</strong> para abrir Ruta Pesada en pantalla completa sin navegador.
                  </span>
                </li>
              </ol>
            ) : (
              <div className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
                <p>
                  Instala <strong className="text-white">Ruta Pesada</strong> en el celular de cabina para usarlo como app nativa y con caché offline de rutas:
                </p>
                <p className="text-xs text-slate-300 bg-[#0E1820] border border-[#243949] rounded-xl p-3">
                  En Chrome / Edge móvil: abre el menú superior (<strong className="text-white">⋮</strong>) y elige <strong className="text-[#7ED21B]">Instalar aplicación</strong> o <strong className="text-[#7ED21B]">Agregar a pantalla principal</strong>.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="mt-4 w-full min-h-[44px] rounded-xl bg-[#7ED21B] hover:bg-[#6EC012] text-[#0E1820] font-bold text-sm transition-colors cursor-pointer"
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
      className="fixed top-16 left-1/2 -translate-x-1/2 z-[750] flex items-center gap-2 rounded-xl bg-[#FDBE20] text-[#0E1820] px-3.5 py-2 text-xs font-bold shadow-2xl whitespace-nowrap"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Sin señal celular · Usando rutas y mapa en caché</span>
    </div>
  );
};
