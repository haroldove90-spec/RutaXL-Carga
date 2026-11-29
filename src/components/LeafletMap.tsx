import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { LocateFixed } from 'lucide-react';
import { IncidentReport, LatLng, RouteResult } from '../types';
import { HERE_API_KEY, isHereApiConfigured } from '../services/hereApi';

interface LeafletMapProps {
  center: LatLng;
  liveGpsCoords?: LatLng | null;
  gpsSource?: 'gps' | 'simulated';
  route: RouteResult | null;
  alternateRoutes?: RouteResult[];
  activeRouteIndex?: number;
  onSelectRouteIndex?: (index: number) => void;
  incidents: IncidentReport[];
  isNavigating: boolean;
  truckProgressIndex?: number;
  onRecenter?: () => void;
}

export const LeafletMap: React.FC<LeafletMapProps> = ({
  center,
  liveGpsCoords = null,
  gpsSource = 'simulated',
  route,
  alternateRoutes = [],
  activeRouteIndex = 0,
  onSelectRouteIndex,
  incidents,
  isNavigating,
  truckProgressIndex = 0,
  onRecenter,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  // Capas separadas para evitar parpadeo: la ruta e incidencias no se redibujan cuando cambia el GPS
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const incidentsLayerRef = useRef<L.LayerGroup | null>(null);
  const truckLayerRef = useRef<L.LayerGroup | null>(null);

  // Control de auto-seguimiento: si el operador arrastra el mapa, se pausa hasta tocar Recentrar
  const [isFollowing, setIsFollowing] = useState(true);
  const isFollowingRef = useRef(true);
  const lastFittedRouteKeyRef = useRef<string>('');
  const wasNavigatingRef = useRef<boolean>(false);

  const setFollowingState = (next: boolean) => {
    isFollowingRef.current = next;
    setIsFollowing(next);
  };

  // Inicializar mapa Leaflet usando HERE Map Tile API v3 (logistics.night) con respaldo oscuro de OpenStreetMap
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom: 12,
      zoomControl: false,
      attributionControl: true,
    });

    const addOsmDarkFallback = () => {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
        className: 'osm-dark-tiles',
      }).addTo(map);
    };

    if (isHereApiConfigured) {
      let fallbackActivated = false;
      const hereTiles = L.tileLayer(
        `https://maps.hereapi.com/v3/base/mc/{z}/{x}/{y}/png?style=logistics.night&lang=es&apiKey=${encodeURIComponent(
          HERE_API_KEY
        )}`,
        {
          attribution: '&copy; HERE Technologies · Logistics Night',
          maxZoom: 19,
        }
      );

      hereTiles.on('tileerror', () => {
        if (fallbackActivated) return;
        fallbackActivated = true;
        map.removeLayer(hereTiles);
        addOsmDarkFallback();
      });

      hereTiles.addTo(map);
    } else {
      addOsmDarkFallback();
    }

    routeLayerRef.current = L.layerGroup().addTo(map);
    incidentsLayerRef.current = L.layerGroup().addTo(map);
    truckLayerRef.current = L.layerGroup().addTo(map);

    map.on('dragstart', () => {
      setFollowingState(false);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      routeLayerRef.current = null;
      incidentsLayerRef.current = null;
      truckLayerRef.current = null;
    };
  }, []);

  // Re-activar seguimiento al iniciar navegación
  useEffect(() => {
    if (isNavigating && !wasNavigatingRef.current) {
      setFollowingState(true);
    }
    wasNavigatingRef.current = isNavigating;
  }, [isNavigating]);

  // CAPA 1: Ruta principal, rutas alternas clicables, casetas, restricciones evitadas y destino
  useEffect(() => {
    const map = mapRef.current;
    const group = routeLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Dibujar primero rutas alternas inactivas detrás de la ruta seleccionada (solo en vista de mapa)
    if (!isNavigating && alternateRoutes.length > 1) {
      alternateRoutes.forEach((altRoute, idx) => {
        if (idx === activeRouteIndex || !altRoute.polyline.length) return;
        const altLine = L.polyline(altRoute.polyline, {
          color: '#64748b',
          weight: 5,
          opacity: 0.65,
          dashArray: '8 8',
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(group);

        if (onSelectRouteIndex) {
          altLine.on('click', () => onSelectRouteIndex(idx));
        }
      });
    }

    if (route && route.polyline.length > 0) {
      const glowColor = !route.safe
        ? '#ef4444'
        : isNavigating
          ? '#06b6d4'
          : '#22c55e';

      const mainColor = !route.safe
        ? '#f87171'
        : isNavigating
          ? '#38bdf8'
          : '#22c55e';

      L.polyline(route.polyline, {
        color: glowColor,
        weight: 12,
        opacity: 0.24,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(group);

      const routeLine = L.polyline(route.polyline, {
        color: mainColor,
        weight: 5,
        opacity: 0.96,
        dashArray: !route.safe ? '10 10' : undefined,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(group);

      // Marcadores de casetas
      route.tollPoints.forEach((toll) => {
        const tollIcon = L.divIcon({
          html: `<div style="width:26px;height:26px;border-radius:8px;background:#2563eb;border:2px solid #93c5fd;display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;box-shadow:0 4px 12px rgba(0,0,0,0.45);">$</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
        L.marker([toll.coords.lat, toll.coords.lng], { icon: tollIcon })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.4;"><strong>${toll.name}</strong><br/><span style="color:#94a3b8;">Estimado: $${toll.estimatedCostMXN} MXN</span></div>`
          )
          .addTo(group);
      });

      // Marcadores de puentes bajos / restricciones evitadas
      route.avoidedRestrictions.forEach((rest) => {
        const bg = rest.severity === 'danger' ? '#dc2626' : '#f97316';
        const warnIcon = L.divIcon({
          html: `<div style="width:28px;height:28px;border-radius:9999px;background:${bg};border:2px solid #fef08a;display:flex;align-items:center;justify-content:center;color:#fff;font-size:13px;font-weight:800;box-shadow:0 4px 14px rgba(0,0,0,0.5);">!</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        L.marker([rest.coords.lat, rest.coords.lng], { icon: warnIcon })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.4;"><strong>${rest.title}</strong><br/><span style="color:#fdba74;">${rest.limitLabel}</span><br/><span style="color:#94a3b8;">${rest.location}</span></div>`
          )
          .addTo(group);
      });

      // Marcador de destino
      const destCoords = route.polyline[route.polyline.length - 1];
      const destIcon = L.divIcon({
        html: `<div style="display:flex;flex-direction:column;align-items:center;">
          <div style="padding:3px 8px;border-radius:6px;background:#111827;border:1px solid #334155;color:#f8fafc;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.5);margin-bottom:4px;">${route.destination.name.split(' (')[0]}</div>
          <div style="width:14px;height:14px;border-radius:9999px;background:#22c55e;border:3px solid #ffffff;box-shadow:0 0 12px rgba(34,197,94,0.8);"></div>
        </div>`,
        iconSize: [140, 42],
        iconAnchor: [70, 35],
      });
      L.marker(destCoords, { icon: destIcon }).addTo(group);

      // Ajustar encuadre solo cuando cambia la ruta en vista de planificación
      if (!isNavigating) {
        const first = route.polyline[0];
        const last = route.polyline[route.polyline.length - 1];
        const routeSignature = `${route.id || ''}-${route.polyline.length}-${first[0].toFixed(4)},${first[1].toFixed(4)}-${last[0].toFixed(4)},${last[1].toFixed(4)}`;
        if (lastFittedRouteKeyRef.current !== routeSignature) {
          lastFittedRouteKeyRef.current = routeSignature;
          const bounds = routeLine.getBounds();
          map.fitBounds(bounds, {
            paddingTopLeft: [40, 150],
            paddingBottomRight: [40, 240],
            maxZoom: 13,
          });
        }
      }
    }
  }, [route, alternateRoutes, activeRouteIndex, isNavigating, onSelectRouteIndex]);

  // CAPA 2: Reportes comunitarios en carretera (independiente del movimiento del camión)
  useEffect(() => {
    const group = incidentsLayerRef.current;
    if (!group) return;

    group.clearLayers();

    incidents.forEach((inc) => {
      const colorMap: Record<IncidentReport['type'], { bg: string; text: string }> = {
        puente_bajo: { bg: '#f97316', text: '#111827' },
        calle_estrecha: { bg: '#facc15', text: '#111827' },
        bloqueo: { bg: '#ef4444', text: '#ffffff' },
        paradero_seguro: { bg: '#22c55e', text: '#052e16' },
        reten: { bg: '#eab308', text: '#111827' },
        accidente: { bg: '#f59e0b', text: '#111827' },
      };
      const palette = colorMap[inc.type] || { bg: '#f97316', text: '#111827' };
      const incIcon = L.divIcon({
        html: `<div style="padding:4px 9px;border-radius:9999px;background:${palette.bg};color:${palette.text};font-size:11px;font-weight:800;white-space:nowrap;border:2px solid #111827;box-shadow:0 4px 12px rgba(0,0,0,0.55);">${inc.label}</div>`,
        iconSize: [120, 28],
        iconAnchor: [60, 14],
      });
      L.marker([inc.coords.lat, inc.coords.lng], { icon: incIcon })
        .bindPopup(
          `<div style="font-size:12px;line-height:1.4;"><strong>${inc.label}</strong><br/><span style="color:#cbd5e1;">${inc.comment || 'Reportado en cabina'}</span><br/><span style="color:#94a3b8;">${inc.reportedBy || 'Operador'} · ${inc.timestamp}</span></div>`
        )
        .addTo(group);
    });
  }, [incidents]);

  // CAPA 3: Posición dinámica del camión, tramo inmediato en verde y punto GPS en vivo (sin parpadeo)
  useEffect(() => {
    const map = mapRef.current;
    const group = truckLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (route && route.polyline.length > 0) {
      // En navegación activa, traza el tramo inmediato en verde brillante sobre cian
      if (isNavigating && route.safe && route.polyline.length >= 2) {
        const clampedIdx = Math.min(truckProgressIndex, route.polyline.length - 2);
        const segmentEnd = Math.min(route.polyline.length, clampedIdx + 15);
        const immediateSegment = route.polyline.slice(clampedIdx, segmentEnd);
        L.polyline(immediateSegment, {
          color: '#22c55e',
          weight: 6,
          opacity: 1,
          lineCap: 'round',
        }).addTo(group);
      }

      const useLiveGpsMarker = isNavigating && gpsSource === 'gps' && Boolean(liveGpsCoords);

      const truckPoint: [number, number] = useLiveGpsMarker && liveGpsCoords
        ? [liveGpsCoords.lat, liveGpsCoords.lng]
        : isNavigating
          ? route.polyline[Math.min(truckProgressIndex, route.polyline.length - 1)]
          : route.polyline[0];

      const truckIcon = L.divIcon({
        html: isNavigating
          ? `<div style="width:38px;height:38px;border-radius:9999px;background:#2563eb;border:3px solid #ffffff;display:flex;align-items:center;justify-content:center;box-shadow:0 0 18px rgba(37,99,235,0.85);">
               <svg width="20" height="20" viewBox="0 0 24 24" fill="white"><path d="M12 2L19 21L12 17L5 21L12 2Z"/></svg>
             </div>`
          : `<div style="width:38px;height:38px;border-radius:9999px;background:#2563eb;border:3px solid #93c5fd;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 18px rgba(0,0,0,0.6);">
               <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>
             </div>`,
        iconSize: [38, 38],
        iconAnchor: [19, 19],
      });
      L.marker(truckPoint, { icon: truckIcon }).addTo(group);

      // Si el usuario tiene GPS real distinto al origen elegido, muestra también su punto azul real
      if (!isNavigating && gpsSource === 'gps' && liveGpsCoords) {
        const distFromOrigin =
          Math.abs(liveGpsCoords.lat - route.polyline[0][0]) +
          Math.abs(liveGpsCoords.lng - route.polyline[0][1]);
        if (distFromOrigin > 0.002) {
          const liveDot = L.divIcon({
            html: `<div style="width:18px;height:18px;border-radius:9999px;background:#38bdf8;border:3px solid #ffffff;box-shadow:0 0 14px rgba(56,189,248,0.9);"></div>`,
            iconSize: [18, 18],
            iconAnchor: [9, 9],
          });
          L.marker([liveGpsCoords.lat, liveGpsCoords.lng], { icon: liveDot })
            .bindPopup('<div style="font-size:12px;"><strong>Tu ubicación GPS actual</strong></div>')
            .addTo(group);
        }
      }

      if (isNavigating && isFollowingRef.current) {
        const currentZoom = map.getZoom();
        if (currentZoom < 14) {
          map.setView(truckPoint, 15, { animate: true, duration: 0.45 });
        } else {
          map.panTo(truckPoint, { animate: true, duration: 0.45 });
        }
      }
    } else {
      const gpsIcon = L.divIcon({
        html: `<div style="width:20px;height:20px;border-radius:9999px;background:#3b82f6;border:3px solid #ffffff;box-shadow:0 0 16px rgba(59,130,246,0.9);"></div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });
      L.marker([center.lat, center.lng], { icon: gpsIcon }).addTo(group);
    }
  }, [route, isNavigating, truckProgressIndex, liveGpsCoords, gpsSource, center]);

  useEffect(() => {
    const timer = setTimeout(() => {
      mapRef.current?.invalidateSize();
    }, 150);
    return () => clearTimeout(timer);
  }, [isNavigating]);

  const handleRecenterClick = () => {
    setFollowingState(true);
    if (mapRef.current) {
      if (gpsSource === 'gps' && liveGpsCoords) {
        mapRef.current.setView([liveGpsCoords.lat, liveGpsCoords.lng], isNavigating ? 16 : 14, {
          animate: true,
        });
      } else if (isNavigating && route) {
        const pt = route.polyline[Math.min(truckProgressIndex, route.polyline.length - 1)];
        mapRef.current.setView(pt, 15, { animate: true });
      } else {
        mapRef.current.setView([center.lat, center.lng], 13, { animate: true });
      }
    }
    onRecenter?.();
  };

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Botón flotante para recentrar GPS y reanudar seguimiento automático */}
      <button
        type="button"
        onClick={handleRecenterClick}
        aria-label={
          isNavigating && !isFollowing
            ? 'Reanudar seguimiento GPS'
            : 'Centrar en ubicación GPS actual'
        }
        className={`absolute right-4 z-[450] w-12 h-12 rounded-full flex items-center justify-center shadow-xl active:scale-95 transition-all cursor-pointer ${
          isNavigating && !isFollowing
            ? 'bg-sky-600 border-2 border-sky-300 text-white'
            : 'bg-[#1C212E]/95 border border-slate-700 text-slate-100 hover:text-white hover:border-slate-500'
        } ${isNavigating ? 'bottom-56 lg:bottom-8' : 'bottom-6'}`}
      >
        <LocateFixed className="w-5 h-5" />
      </button>
    </div>
  );
};
